/* Payment gateway adapter.
   IMPORTANT: This does NOT simulate payments. It builds a real hosted-checkout redirect
   using credentials/endpoints you provide via environment variables.

   You MUST configure the official Payzone E-Com or NAPS ePay endpoint URLs and the
   signature/verification fields exactly as required by your merchant documentation.
   If configuration is missing, the server refuses to create a payment session. */
"use strict";
const crypto = require("crypto");

function env(name) { return (process.env[name] || "").trim(); }

function getGatewayName() {
  const g = env("PAYMENT_GATEWAY").toUpperCase();
  return (g === "NAPS" || g === "PAYZONE") ? g : "PAYZONE";
}

function getConfig() {
  const gateway = getGatewayName();
  if (gateway === "NAPS") {
    return {
      gateway,
      merchantId: env("NAPS_MERCHANT_ID"),
      accessCode: env("NAPS_ACCESS_CODE"),
      secretKey: env("NAPS_SECRET_KEY"),
      paymentUrl: env("NAPS_PAYMENT_URL"),
      verifyUrl: env("NAPS_VERIFY_URL"),
      currency: env("NAPS_CURRENCY") || "MAD"
    };
  }
  return {
    gateway: "PAYZONE",
    merchantId: env("PAYZONE_MERCHANT_ID"),
    apiKey: env("PAYZONE_API_KEY"),
    secretKey: env("PAYZONE_SECRET_KEY"),
    paymentUrl: env("PAYZONE_PAYMENT_URL"),
    verifyUrl: env("PAYZONE_VERIFY_URL"),
    currency: env("PAYZONE_CURRENCY") || "MAD"
  };
}

function isConfigured(cfg) {
  if (!cfg.paymentUrl || !cfg.merchantId) return false;
  if (cfg.gateway === "NAPS") return !!(cfg.accessCode && cfg.secretKey);
  return !!(cfg.apiKey && cfg.secretKey);
}

function hmacSha256(secret, message) {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

/* Build hosted checkout redirect.
   Field names/signature MUST be aligned with your gateway's official documentation.
   We pass the common fields; adjust mapping in this function per your merchant docs. */
function createCheckoutSession({ booking, returnUrl, cancelUrl, callbackUrl }) {
  const cfg = getConfig();
  if (!isConfigured(cfg)) {
    return { error: "Payment gateway is not configured. Set gateway credentials and URLs in server environment variables." };
  }

  const amount = Number(booking.amountDue).toFixed(2);
  const currency = booking.currency || cfg.currency || "MAD";
  const orderId = booking.reference;
  const transactionRef = booking.id;

  // Common hosted-checkout payload. Confirm exact field names with official gateway docs.
  const fields = {
    merchantId: cfg.merchantId,
    accessCode: cfg.accessCode || cfg.apiKey || "",
    orderId,
    transactionRef,
    amount,
    currency,
    description: `Taxi Tours Essaouira ${booking.paymentOption === "deposit" ? "deposit" : "payment"} ${orderId}`,
    customerName: booking.fullname || "",
    customerEmail: booking.email || "",
    customerPhone: booking.phone || "",
    returnUrl,
    cancelUrl,
    callbackUrl
  };

  // Signature: HMAC-SHA256 over stable string. Replace/adjust per official gateway spec.
  const signBase = [fields.merchantId, fields.orderId, fields.amount, fields.currency, fields.transactionRef].join("|");
  fields.signature = hmacSha256(cfg.secretKey, signBase);

  return { url: cfg.paymentUrl, method: "POST", fields, gateway: cfg.gateway };
}

/* Verify callback/webhook. MUST be implemented per official gateway signature spec.
   We reject unverifiable callbacks when secret is configured. */
function verifyCallback(payload) {
  const cfg = getConfig();
  if (!isConfigured(cfg)) return { ok: false, reason: "Gateway not configured" };
  const signature = String(payload.signature || payload.hash || "");
  const orderId = String(payload.orderId || payload.order_id || payload.reference || "");
  const amount = String(payload.amount || "");
  const currency = String(payload.currency || "");
  const status = String(payload.status || payload.paymentStatus || "");
  const txRef = String(payload.transactionRef || payload.transaction_id || payload.txn_id || "");
  const signBase = [cfg.merchantId, orderId, amount, currency, txRef, status].join("|");
  const expected = hmacSha256(cfg.secretKey, signBase);
  const ok = signature && expected && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  return { ok, orderId, amount, currency, status, transactionRef: txRef, raw: payload };
}

function normalizeStatus(rawStatus) {
  const s = String(rawStatus || "").toLowerCase();
  if (["paid", "success", "succeeded", "captured", "approved", "ok"].includes(s)) return "paid";
  if (["cancelled", "canceled", "cancel"].includes(s)) return "cancelled";
  if (["pending", "processing", "in_progress"].includes(s)) return "pending";
  if (["failed", "declined", "error", "refused"].includes(s)) return "failed";
  return "pending";
}

module.exports = { getConfig, isConfigured, createCheckoutSession, verifyCallback, normalizeStatus, getGatewayName };
