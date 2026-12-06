/* Frontend payment integration.
   - Displays full/deposit amounts (display only; server recalculates/validates).
   - Creates payment session via server.
   - Redirects to gateway hosted checkout.
   - Polls server-verified status on return page. */
(function () {
  "use strict";

  var DEPOSIT_PERCENT = 30;

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function money(value) {
    var n = Number(value);
    if (isNaN(n)) return "—";
    return "€" + n.toFixed(n % 1 === 0 ? 0 : 2);
  }

  function getSelectedPaymentOption(form) {
    var checked = qs('input[name="paymentOption"]:checked', form);
    return checked ? checked.value : "full";
  }

  function getRoutePrice(form) {
    var B = window.TTE_BOOKING;
    if (!B || typeof B.getRoutePrice !== "function") return null;
    var from = (qs('[name="pickup"]', form) || {}).value || "";
    var to = (qs('[name="destination"]', form) || {}).value || "";
    var vehicle = (qs('input[name="vehicle"]:checked', form) || {}).value || "";
    if (!from || !to || !vehicle) return null;
    return B.getRoutePrice(from, to, vehicle);
  }

  function updatePaymentUI(form) {
    if (!form) return;
    var total = getRoutePrice(form);
    var option = getSelectedPaymentOption(form);
    var deposit = total === null ? null : Math.round(total * (DEPOSIT_PERCENT / 100) * 100) / 100;
    var due = total === null ? null : (option === "deposit" ? deposit : total);
    var balance = (total === null || due === null) ? null : Math.round((total - due) * 100) / 100;

    var fullEl = qs('[data-pay-full]', form); if (fullEl) fullEl.textContent = money(total);
    var depEl = qs('[data-pay-deposit]', form); if (depEl) depEl.textContent = money(deposit);
    var totalEl = qs('[data-payment-total]', form); if (totalEl) totalEl.textContent = money(total);
    var dueEl = qs('[data-payment-due]', form); if (dueEl) dueEl.textContent = money(due);
    var balEl = qs('[data-payment-balance]', form); if (balEl) balEl.textContent = money(balance);

    qsa('.payment-option', form).forEach(function (opt) {
      var radio = qs('input[name="paymentOption"]', opt);
      opt.classList.toggle('is-selected', !!(radio && radio.checked));
    });
  }

  function showPaymentError(form, message) {
    var el = qs('[data-payment-error]', form);
    if (!el) return;
    el.textContent = message || "";
    el.hidden = !message;
    if (message) el.style.display = "block";
  }

  async function createPayment(form, request) {
    var payload = {
      pickup: request.pickup,
      destination: request.destination,
      date: request.date,
      time: request.time,
      passengers: request.passengers,
      vehicle: request.vehicle,
      fullname: request.fullname,
      email: request.email,
      phone: request.phone,
      notes: request.notes || "",
      paymentOption: getSelectedPaymentOption(form),
      consent: !!(qs('[name="consent"]', form) && qs('[name="consent"]', form).checked)
    };

    var res = await fetch("/api/payments/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    var data = await res.json().catch(function () { return null; });
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || "Unable to start secure payment. Please try again or contact us on WhatsApp.");
    }
    return data;
  }

  function redirectToGateway(checkout) {
    if (!checkout || !checkout.url) throw new Error("Missing payment gateway URL.");
    var form = document.createElement("form");
    form.method = (checkout.method || "POST").toUpperCase();
    form.action = checkout.url;
    form.style.display = "none";
    var fields = checkout.fields || {};
    Object.keys(fields).forEach(function (key) {
      var input = document.createElement("input");
      input.type = "hidden";
      input.name = key;
      input.value = String(fields[key] == null ? "" : fields[key]);
      form.appendChild(input);
    });
    document.body.appendChild(form);
    form.submit();
  }

  function setBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = busy;
    btn.textContent = busy ? "Redirecting to secure payment..." : "Proceed to secure payment";
  }

  async function handleSubmit(form, helpers) {
    showPaymentError(form, "");
    var invalid = helpers.validateBooking(form);
    if (invalid.length) {
      var first = form.querySelector('[name="' + invalid[0] + '"]');
      if (first && typeof first.focus === "function") first.focus();
      return;
    }

    // Ensure route is priced (server will also validate)
    var total = getRoutePrice(form);
    if (total === null) {
      showPaymentError(form, "Online payment is not available for this route/vehicle. Please contact us on WhatsApp for a quote.");
      return;
    }

    var request = helpers.collectRequest(form);
    request.paymentOption = getSelectedPaymentOption(form);
    helpers.saveRequest(request);

    var btn = qs('[data-payment-submit]', form);
    setBusy(btn, true);
    try {
      var result = await createPayment(form, request);
      redirectToGateway(result.checkout);
    } catch (err) {
      console.error(err);
      showPaymentError(form, err.message || "Payment could not be started.");
      setBusy(btn, false);
    }
  }

  function initBookingPayment() {
    var form = qs("[data-booking-form]");
    if (!form || !qs("[data-payment-options]", form)) return;
    updatePaymentUI(form);
    form.addEventListener("change", function () { updatePaymentUI(form); });
    form.addEventListener("input", function () { updatePaymentUI(form); });
    // Also update after booking.js recalculates
    document.addEventListener("tte:languagechange", function () { updatePaymentUI(form); });
    window.setTimeout(function () { updatePaymentUI(form); }, 50);
  }

  async function initReturnPage() {
    var page = qs("[data-payment-status-page]");
    if (!page) return;
    var params = new URLSearchParams(window.location.search);
    var id = params.get("booking") || "";
    var cancelled = params.get("cancelled") === "1";
    var msg = qs("[data-payment-status-message]", page);
    var card = qs("[data-payment-status-card]", page);

    function show(message) { if (msg) msg.textContent = message; }

    if (!id) { show("Missing booking reference."); return; }

    async function loadStatus() {
      var res = await fetch("/api/payments/status?booking=" + encodeURIComponent(id), { headers: { "Accept": "application/json" } });
      var data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || "Could not load payment status.");
      return data.booking;
    }

    function render(booking) {
      if (msg) msg.hidden = true;
      if (card) card.hidden = false;
      var status = booking.paymentStatus;
      var title = status === "paid" ? "Booking confirmed" : status === "cancelled" ? "Payment cancelled" : status === "failed" ? "Payment failed" : "Payment pending";
      var text = status === "paid"
        ? "Thank you. Your payment was confirmed and your booking request has been received."
        : status === "cancelled"
          ? "Your payment was cancelled. No payment has been confirmed."
          : status === "failed"
            ? "Your payment could not be confirmed. No booking has been marked as paid."
            : "Your payment is still pending confirmation. This page will update when the server confirms it.";
      var note = status === "paid"
        ? "A confirmation record was created. If you need help, contact us on WhatsApp with your reference."
        : "If you were charged but do not see confirmation, contact us with your reference and we will verify it.";

      qs("[data-payment-status-title]", page).textContent = title;
      qs("[data-payment-status-text]", page).textContent = text;
      qs("[data-payment-status-note]", page).textContent = note;
      qs("[data-ps-ref]", page).textContent = booking.reference || "—";
      qs("[data-ps-route]", page).textContent = (booking.pickup || "—") + " → " + (booking.destination || "—");
      qs("[data-ps-datetime]", page).textContent = (booking.date || "—") + " " + (booking.time || "");
      qs("[data-ps-vehicle]", page).textContent = booking.vehicle || "—";
      qs("[data-ps-pax]", page).textContent = booking.passengers ? String(booking.passengers) : "—";
      qs("[data-ps-total]", page).textContent = money(booking.total);
      qs("[data-ps-paid]", page).textContent = money(booking.amountDue);
      qs("[data-ps-balance]", page).textContent = money(booking.balance);
      qs("[data-ps-status]", page).textContent = status;
    }

    try {
      if (cancelled) show("Payment cancelled. Checking final status…");
      var attempts = 0;
      var maxAttempts = 10;
      async function poll() {
        attempts++;
        var booking = await loadStatus();
        render(booking);
        if (booking.paymentStatus === "pending" && attempts < maxAttempts) {
          if (msg) { msg.hidden = false; msg.textContent = "Waiting for secure payment confirmation…"; }
          setTimeout(poll, 3000);
        }
      }
      await poll();
    } catch (e) {
      console.error(e);
      show("Could not verify payment status. Please contact us with your booking reference.");
    }
  }

  window.TTE_PAYMENT = { handleSubmit: handleSubmit, updatePaymentUI: updatePaymentUI };

  document.addEventListener("DOMContentLoaded", function () {
    initBookingPayment();
    initReturnPage();
  });
})();
