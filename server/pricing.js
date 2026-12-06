/* Server-side pricing mirror.
   IMPORTANT: Keep in sync with assets/js/booking.js route matrix.
   Amounts are calculated/validated server-side; frontend values are never trusted. */
"use strict";

const CURRENCY_SYMBOLS = { EUR: "€", MAD: "MAD ", USD: "$" };

const VEHICLES = [
  { key: "sedan", min: 1, max: 4 },
  { key: "minivan", min: 5, max: 7 },
  { key: "van", min: 8, max: 14 },
  { key: "coach", min: 15, max: 40 }
];

const ROUTES = {};
function routeKey(a, b) { return [a, b].sort().join("|"); }
function addRoute(a, b, prices) { ROUTES[routeKey(a, b)] = prices; }

// [sedan, minivan, van, coach] - EUR, one-way, whole vehicle
addRoute("essaouira", "marrakech", [90, 130, 170, 240]);
addRoute("essaouira", "marrakech-airport", [100, 140, 180, 250]);
addRoute("essaouira", "agadir", [90, 130, 170, 240]);
addRoute("essaouira", "agadir-airport", [100, 140, 180, 250]);
addRoute("essaouira", "taghazout", [110, 150, 190, 260]);
addRoute("essaouira", "imsouane", [70, 100, 140, 200]);
addRoute("essaouira", "casablanca", [190, 250, 320, 420]);
addRoute("essaouira", "casablanca-airport", [200, 260, 330, 430]);
addRoute("essaouira", "agafay", [110, 150, 190, 260]);
addRoute("essaouira", "ouarzazate", [250, 320, 400, 510]);
addRoute("essaouira", "taroudant", [120, 150, 190, 250]);
addRoute("essaouira", "safi", [100, 130, 170, 230]);
addRoute("essaouira", "el-jadida", [140, 180, 230, 300]);
addRoute("essaouira", "rabat", [250, 310, 390, 500]);
addRoute("essaouira", "essaouira-airport", [25, 35, 45, 60]);
addRoute("marrakech", "marrakech-airport", [20, 30, 40, 55]);
addRoute("agadir", "agadir-airport", [20, 30, 40, 55]);
addRoute("casablanca", "casablanca-airport", [35, 45, 60, 80]);
addRoute("marrakech", "agadir", [180, 230, 290, 380]);
addRoute("marrakech", "casablanca", [220, 280, 350, 450]);
addRoute("marrakech", "imsouane", [160, 200, 260, 340]);
addRoute("marrakech", "taghazout", [190, 240, 300, 390]);
addRoute("marrakech", "agafay", [60, 80, 100, 130]);
addRoute("marrakech", "ouarzazate", [190, 240, 300, 390]);
addRoute("agadir", "taghazout", [40, 55, 70, 95]);
addRoute("agadir", "imsouane", [60, 80, 100, 130]);
addRoute("agadir", "taroudant", [70, 90, 120, 160]);
addRoute("taghazout", "imsouane", [50, 70, 90, 120]);
addRoute("casablanca", "rabat", [90, 120, 150, 200]);
addRoute("casablanca", "el-jadida", [90, 120, 150, 200]);

function vehicleByKey(key) { return VEHICLES.find(v => v.key === key) || null; }
function getRoutePrice(from, to, vehicleKey) {
  if (!from || !to || from === "other" || to === "other" || from === to) return null;
  const prices = ROUTES[routeKey(from, to)];
  const vehicle = vehicleByKey(vehicleKey);
  if (!prices || !vehicle) return null;
  const idx = VEHICLES.indexOf(vehicle);
  return typeof prices[idx] === "number" ? prices[idx] : null;
}

function computeAmount({ pickup, destination, vehicle, passengers, paymentOption, depositPercent }) {
  const vehicleDef = vehicleByKey(vehicle);
  if (!vehicleDef) return { error: "Invalid vehicle selection." };
  const pax = Number(passengers);
  if (!Number.isInteger(pax) || pax < 1 || pax > 40) return { error: "Invalid passenger count." };
  if (pax < vehicleDef.min || pax > vehicleDef.max) return { error: "Vehicle does not match passenger count." };

  const total = getRoutePrice(pickup, destination, vehicle);
  if (total === null) return { error: "Route price is not available for online payment. Please contact us for a quote." };

  const pct = paymentOption === "deposit" ? Math.min(100, Math.max(1, Number(depositPercent) || 30)) : 100;
  const amountDue = paymentOption === "deposit" ? Math.round(total * (pct / 100) * 100) / 100 : total;
  const balance = Math.round((total - amountDue) * 100) / 100;
  return { total, amountDue, balance, depositPercent: pct, currency: "EUR" };
}

module.exports = { VEHICLES, ROUTES, getRoutePrice, computeAmount };
