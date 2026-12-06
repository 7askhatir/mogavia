/* Minimal JSON file store for bookings/payments. Suitable for small deployments.
   For high traffic, replace with a real database. */
"use strict";
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const FILE = path.join(DATA_DIR, "bookings.json");

function ensure() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, "[]", "utf8");
}
function readAll() { ensure(); try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; } }
function writeAll(items) { ensure(); fs.writeFileSync(FILE, JSON.stringify(items, null, 2), "utf8"); }

function create(booking) {
  const items = readAll();
  items.unshift(booking);
  writeAll(items);
  return booking;
}
function findById(id) { return readAll().find(b => b.id === id) || null; }
function findByReference(ref) { return readAll().find(b => b.reference === ref) || null; }
function findByGatewayRef(gateway, ref) {
  return readAll().find(b => b.gateway === gateway && b.gatewayTransactionRef === ref) || null;
}
function update(id, patch) {
  const items = readAll();
  const i = items.findIndex(b => b.id === id);
  if (i === -1) return null;
  items[i] = { ...items[i], ...patch, updatedAt: new Date().toISOString() };
  writeAll(items);
  return items[i];
}

module.exports = { create, findById, findByReference, findByGatewayRef, update, readAll };
