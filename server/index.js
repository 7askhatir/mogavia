/* Minimal secure payment backend for Taxi Tours Essaouira.
   - Serves the static website
   - Creates server-side payment sessions
   - Verifies gateway callbacks/webhooks
   - Stores booking/payment status
   No payment is marked paid from a browser redirect alone. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");
const store = require("./store");
const pricing = require("./pricing");
const gateway = require("./gateway");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const BASE = (process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const DEPOSIT_PERCENT = Math.min(100, Math.max(1, Number(process.env.DEPOSIT_PERCENT || 30)));

function loadEnvFile() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]]) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
loadEnvFile();

const MIME = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".png":"image/png", ".webp":"image/webp", ".ico":"image/x-icon", ".txt":"text/plain; charset=utf-8", ".xml":"application/xml; charset=utf-8" };

function send(res, status, body, headers={}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": buf.length, ...headers });
  res.end(buf);
}
function json(res, status, obj) { send(res, status, JSON.stringify(obj)); }
function bad(res, status, message) { json(res, status, { ok:false, error: message }); }

function readBody(req, limit=1024*1024) {
  return new Promise((resolve, reject) => {
    let data = ""; let size = 0;
    req.on("data", chunk => { size += chunk.length; if (size > limit) { reject(new Error("Body too large")); req.destroy(); return; } data += chunk; });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}
async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return null; }
}
async function readForm(req) {
  const raw = await readBody(req);
  const params = new URLSearchParams(raw);
  const obj = {}; for (const [k,v] of params.entries()) obj[k]=v; return obj;
}

function uid() { return crypto.randomBytes(16).toString("hex"); }
function makeReference() {
  const d = new Date();
  const stamp = String(d.getFullYear()).slice(2) + String(d.getMonth()+1).padStart(2,"0") + String(d.getDate()).padStart(2,"0");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TTE-${stamp}-${rand}`;
}

function sanitize(str, max=200) { return String(str || "").trim().slice(0, max); }
function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v||"").trim()); }
function isPhone(v) { return String(v||"").replace(/[^\d]/g,"").length >= 7; }

function calcServerAmount(input) {
  return pricing.computeAmount({
    pickup: sanitize(input.pickup, 60),
    destination: sanitize(input.destination, 60),
    vehicle: sanitize(input.vehicle, 30),
    passengers: Number(input.passengers),
    paymentOption: input.paymentOption === "deposit" ? "deposit" : "full",
    depositPercent: DEPOSIT_PERCENT
  });
}

async function notifyBooking(booking, event) {
  // Preserve/extend existing notification channels. Best-effort; never fails the payment flow.
  const text = [
    `Taxi Tours Essaouira - ${event}`,
    `Ref: ${booking.reference}`,
    `Route: ${booking.pickup} -> ${booking.destination}`,
    `Date: ${booking.date} ${booking.time}`,
    `Passengers: ${booking.passengers}`,
    `Vehicle: ${booking.vehicle}`,
    `Name: ${booking.fullname}`,
    `Phone: ${booking.phone}`,
    `Email: ${booking.email}`,
    `Total: ${booking.total} ${booking.currency}`,
    `Paid now: ${booking.amountDue} ${booking.currency}`,
    `Remaining: ${booking.balance} ${booking.currency}`,
    `Payment: ${booking.paymentStatus}`,
    `Gateway: ${booking.gateway || "-"}`
  ].join("\n");

  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (token && chatId) {
    try {
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text })
      });
    } catch (e) { console.error("Telegram notify failed", e.message); }
  }

  // Email notification hook: configure SMTP/service in production.
  // Intentionally not faking email delivery without real SMTP config.
  if (process.env.SMTP_HOST && process.env.BOOKING_NOTIFY_EMAIL) {
    console.log("[notify] Email notification configured but SMTP transport not bundled. Configure a mailer.", booking.reference);
  }
}

function publicBooking(booking) {
  return {
    id: booking.id,
    reference: booking.reference,
    pickup: booking.pickup,
    destination: booking.destination,
    date: booking.date,
    time: booking.time,
    passengers: booking.passengers,
    vehicle: booking.vehicle,
    fullname: booking.fullname,
    total: booking.total,
    amountDue: booking.amountDue,
    balance: booking.balance,
    currency: booking.currency,
    paymentOption: booking.paymentOption,
    depositPercent: booking.depositPercent,
    paymentStatus: booking.paymentStatus,
    gateway: booking.gateway,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt
  };
}

async function handleCreatePayment(req, res) {
  const body = await readJson(req);
  if (body === null) return bad(res, 400, "Invalid JSON body.");

  const pickup = sanitize(body.pickup, 60);
  const destination = sanitize(body.destination, 60);
  const vehicle = sanitize(body.vehicle, 30);
  const date = sanitize(body.date, 20);
  const time = sanitize(body.time, 20);
  const passengers = Number(body.passengers);
  const fullname = sanitize(body.fullname, 120);
  const email = sanitize(body.email, 160);
  const phone = sanitize(body.phone, 60);
  const notes = sanitize(body.notes, 1000);
  const paymentOption = body.paymentOption === "deposit" ? "deposit" : "full";
  const consent = body.consent === true;

  if (!pickup || !destination) return bad(res, 400, "Pickup and destination are required.");
  if (pickup === destination) return bad(res, 400, "Pickup and destination must be different.");
  if (!date || !time) return bad(res, 400, "Date and time are required.");
  if (fullname.length < 2) return bad(res, 400, "Full name is required.");
  if (!isEmail(email)) return bad(res, 400, "A valid email is required.");
  if (!isPhone(phone)) return bad(res, 400, "A valid phone number is required.");
  if (!consent) return bad(res, 400, "Consent is required.");

  const amount = calcServerAmount({ pickup, destination, vehicle, passengers, paymentOption });
  if (amount.error) return bad(res, 400, amount.error);

  // Idempotency: prevent duplicate pending checkout for same customer+route+slot+amount.
  const recent = store.readAll().find(b =>
    b.paymentStatus === "pending" &&
    b.email === email && b.pickup === pickup && b.destination === destination &&
    b.date === date && b.time === time && b.vehicle === vehicle &&
    b.amountDue === amount.amountDue && b.paymentOption === paymentOption &&
    (Date.now() - new Date(b.createdAt).getTime() < 15 * 60 * 1000)
  );
  if (recent && recent.checkoutUrl) {
    return json(res, 200, { ok:true, booking: publicBooking(recent), checkout: { url: recent.checkoutUrl, method: recent.checkoutMethod, fields: recent.checkoutFields } });
  }

  const booking = {
    id: uid(),
    reference: makeReference(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    pickup, destination, date, time, passengers: Number(passengers),
    vehicle, fullname, email, phone, notes,
    total: amount.total,
    amountDue: amount.amountDue,
    balance: amount.balance,
    currency: amount.currency,
    paymentOption,
    depositPercent: amount.depositPercent,
    paymentStatus: "pending",
    gateway: gateway.getGatewayName(),
    gatewayTransactionRef: null,
    checkoutUrl: null,
    checkoutMethod: null,
    checkoutFields: null,
    paidAt: null,
    events: []
  };

  const returnUrl = `${BASE}/payment-return.html?booking=${encodeURIComponent(booking.id)}`;
  const cancelUrl = `${BASE}/payment-return.html?booking=${encodeURIComponent(booking.id)}&cancelled=1`;
  const callbackUrl = `${BASE}/api/payments/webhook`;
  const session = gateway.createCheckoutSession({ booking, returnUrl, cancelUrl, callbackUrl });
  if (session.error) return bad(res, 503, session.error);

  booking.checkoutUrl = session.url;
  booking.checkoutMethod = session.method;
  booking.checkoutFields = session.fields;
  booking.events.push({ at: new Date().toISOString(), type: "checkout_created", status: "pending" });
  store.create(booking);

  json(res, 200, { ok:true, booking: publicBooking(booking), checkout: { url: session.url, method: session.method, fields: session.fields } });
}

async function handleWebhook(req, res) {
  const contentType = String(req.headers["content-type"] || "");
  const payload = contentType.includes("application/json") ? await readJson(req) : await readForm(req);
  if (!payload) return bad(res, 400, "Invalid payload.");

  const verification = gateway.verifyCallback(payload);
  if (!verification.ok) {
    console.warn("Payment callback rejected", verification.reason || "signature mismatch");
    return bad(res, 400, "Invalid payment callback signature.");
  }

  const booking = store.findById(String(payload.transactionRef || verification.transactionRef || ""))
    || store.findByReference(String(payload.orderId || verification.orderId || ""));
  if (!booking) return bad(res, 404, "Booking not found.");

  // Prevent duplicate/conflicting confirmations.
  const nextStatus = gateway.normalizeStatus(verification.status || payload.status);
  if (booking.paymentStatus === "paid") {
    return json(res, 200, { ok:true, duplicate:true, booking: publicBooking(booking) });
  }

  // Validate amount/currency match server-side record.
  const paidAmount = Number(verification.amount || payload.amount || 0);
  if (paidAmount && Math.round(paidAmount * 100) !== Math.round(Number(booking.amountDue) * 100)) {
    store.update(booking.id, { paymentStatus: "failed", events: [...(booking.events||[]), { at:new Date().toISOString(), type:"amount_mismatch", payload }] });
    return bad(res, 400, "Payment amount mismatch.");
  }

  const patch = {
    paymentStatus: nextStatus,
    gatewayTransactionRef: String(verification.transactionRef || payload.transactionRef || payload.txn_id || ""),
    gatewayRawStatus: String(verification.status || payload.status || ""),
    events: [...(booking.events||[]), { at:new Date().toISOString(), type:"gateway_callback", status: nextStatus }]
  };
  if (nextStatus === "paid") patch.paidAt = new Date().toISOString();
  const updated = store.update(booking.id, patch);

  if (nextStatus === "paid") await notifyBooking(updated, "Payment confirmed");
  if (nextStatus === "failed" || nextStatus === "cancelled") await notifyBooking(updated, `Payment ${nextStatus}`);

  json(res, 200, { ok:true, booking: publicBooking(updated) });
}

async function handleStatus(req, res, url) {
  const id = sanitize(url.searchParams.get("booking"), 120);
  if (!id) return bad(res, 400, "Missing booking id.");
  const booking = store.findById(id) || store.findByReference(id);
  if (!booking) return bad(res, 404, "Booking not found.");
  json(res, 200, { ok:true, booking: publicBooking(booking) });
}

function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const safe = path.normalize(pathname).replace(/^([\\/])+/, "");
  const filePath = path.join(ROOT, safe);
  if (!filePath.startsWith(ROOT)) return bad(res, 403, "Forbidden");
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Content-Length": data.length });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, BASE);
    if (req.method === "POST" && url.pathname === "/api/payments/create") return await handleCreatePayment(req, res);
    if (req.method === "POST" && url.pathname === "/api/payments/webhook") return await handleWebhook(req, res);
    if (req.method === "GET" && url.pathname === "/api/payments/status") return await handleStatus(req, res, url);
    if (req.method === "GET" || req.method === "HEAD") return serveStatic(req, res, url);
    return bad(res, 405, "Method not allowed.");
  } catch (e) {
    console.error(e);
    return bad(res, 500, "Server error.");
  }
});

server.listen(PORT, () => {
  console.log(`Taxi Tours Essaouira server running on ${BASE}`);
  console.log(`Payment gateway: ${gateway.getGatewayName()} configured=${gateway.isConfigured(gateway.getConfig())}`);
});
