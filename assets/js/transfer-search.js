(function () {
  "use strict";

  var config = window.TTE_CONFIG || {};

  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function todayISO() {
    var now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 10);
  }

  function nowLocalDateTimeValue() {
    var now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  }

  function formatMoney(value) {
    var sym = config.currencySymbol || "â‚¬";
    var n = Number(value);
    if (isNaN(n)) return "â€”";
    return sym + n;
  }

  function formatDateTime(date, time) {
    if (!date || !time) return "â€”";
    try {
      var d = new Date(date + "T" + time + ":00");
      if (!isNaN(d.getTime())) {
        return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
      }
    } catch (e) {}
    return date + " Â· " + time;
  }

  function parseParams() {
    var p = new URLSearchParams(window.location.search);
    return {
      from: (p.get("from") || p.get("pickup") || "").trim(),
      to: (p.get("to") || p.get("dropoff") || "").trim(),
      date: (p.get("date") || "").trim(),
      time: (p.get("time") || "").trim(),
      passengers: parseInt(p.get("passengers") || p.get("pax") || "0", 10),
      luggage: (p.get("luggage") || "").trim(),
      vehicle: (p.get("vehicle") || "").trim(),
      category: (p.get("category") || "All").trim(),
      types: (p.get("types") || "").trim(),
      minPrice: (p.get("minPrice") || "").trim(),
      maxPrice: (p.get("maxPrice") || "").trim()
    };
  }

  function setParams(params) {
    var p = new URLSearchParams();
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v === undefined || v === null || v === "") return;
      p.set(k, String(v));
    });
    var url = window.location.pathname + (p.toString() ? "?" + p.toString() : "");
    window.history.replaceState({}, "", url);
  }

  function showFormError(form, message) {
    var el = qs("[data-transfer-error]", form.closest(".quick-card") || form.parentElement || document);
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.hidden = true;
    }
  }

  function buildLocationDatalist(datalist) {
    if (!datalist || datalist.children.length) return;
    var booking = window.TTE_BOOKING;
    var locs = booking && booking.locations ? booking.locations : [];
    locs.forEach(function (loc) {
      if (!loc || loc.key === "other") return;
      var opt = document.createElement("option");
      var label = loc.fallback || loc.key;
      try {
        if (booking && typeof booking.formatPrice === "function") {
          /* location labels are translated elsewhere; fallback is fine for datalist */
        }
      } catch (e) {}
      // try translated label if i18n ready
      if (window.TTE_I18N && typeof window.TTE_I18N.t === "function" && loc.labelKey) {
        label = window.TTE_I18N.t(loc.labelKey, loc.fallback);
      }
      opt.value = label;
      datalist.appendChild(opt);
    });
  }

  function initHomeSearchForm() {
    var form = qs("[data-transfer-search-form]");
    if (!form || form.dataset.initialised === "true") return;
    form.dataset.initialised = "true";

    buildLocationDatalist(qs("#transfer-locations"));

    var params = new URLSearchParams(window.location.search);
    var from = params.get("from") || params.get("pickup");
    var to = params.get("to") || params.get("dropoff") || params.get("destination");
    var date = params.get("date");
    var time = params.get("time");
    var pax = params.get("passengers") || params.get("pax");
    var luggage = params.get("luggage");

    if (from && qs('[name="from"]', form)) qs('[name="from"]', form).value = from;
    if (to && qs('[name="to"]', form)) qs('[name="to"]', form).value = to;
    if (pax && qs('[name="passengers"]', form)) {
      var n = parseInt(pax, 10);
      if (n >= 1 && n <= 16) qs('[name="passengers"]', form).value = String(n);
    }
    if (luggage && qs('[name="luggage"]', form)) qs('[name="luggage"]', form).value = luggage;

    var dateInput = qs('[name="date"]', form);
    var timeInput = qs('[name="time"]', form);
    var datetimeInput = qs('[name="datetime"]', form);

    if (datetimeInput) {
      datetimeInput.min = nowLocalDateTimeValue();
      if (date && time) {
        var combined = date + "T" + time;
        if (combined >= datetimeInput.min) datetimeInput.value = combined;
      }
      if (datetimeInput.value && datetimeInput.min && datetimeInput.value < datetimeInput.min) {
        datetimeInput.value = "";
      }
    } else {
      if (time && timeInput) timeInput.value = time;
      if (dateInput) {
        dateInput.min = todayISO();
        if (date && date >= todayISO()) dateInput.value = date;
        if (dateInput.value && dateInput.value < todayISO()) dateInput.value = "";
      }
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      showFormError(form, "");

      var from = (qs('[name="from"]', form).value || "").trim();
      var to = (qs('[name="to"]', form).value || "").trim();
      var dateValue = "";
      var timeValue = "";

      if (qs('[name="datetime"]', form)) {
        var dt = (qs('[name="datetime"]', form).value || "").trim();
        if (dt && dt.indexOf("T") !== -1) {
          var parts = dt.split("T");
          dateValue = parts[0] || "";
          timeValue = (parts[1] || "").slice(0, 5);
        }
      } else {
        dateValue = (qs('[name="date"]', form) ? qs('[name="date"]', form).value : "").trim();
        timeValue = (qs('[name="time"]', form) ? qs('[name="time"]', form).value : "").trim();
      }

      var passengers = parseInt(qs('[name="passengers"]', form).value, 10);
      var luggage = (qs('[name="luggage"]', form) ? qs('[name="luggage"]', form).value : "").toString().trim();

      if (!from || !to) {
        showFormError(form, "Please enter both pickup and drop-off locations.");
        return;
      }
      if (from.toLowerCase() === to.toLowerCase()) {
        showFormError(form, "Pickup and drop-off locations must be different.");
        return;
      }
      if (!dateValue || !timeValue) {
        showFormError(form, "Please choose a valid pickup date and time.");
        return;
      }
      if (dateValue < todayISO()) {
        showFormError(form, "Please choose a valid pickup date and time.");
        return;
      }
      if (!passengers || passengers < 1 || passengers > 16) {
        showFormError(form, "Please select between 1 and 16 passengers.");
        return;
      }

      var submitParams = new URLSearchParams();
      submitParams.set("from", from);
      submitParams.set("to", to);
      submitParams.set("date", dateValue);
      submitParams.set("time", timeValue);
      submitParams.set("passengers", String(passengers));
      if (luggage) submitParams.set("luggage", luggage);
      window.location.href = "results.html?" + submitParams.toString();
    });
  }

  function finalPrice(vehicle) {
    if (!vehicle) return null;
    var p = Number(vehicle.price) || 0;
    var d = Number(vehicle.discount) || 0;
    return Math.max(0, p - d);
  }

  function renderVehicleCard(vehicle, selectedId) {
    var price = finalPrice(vehicle);
    var isSelected = vehicle.id === selectedId;
    var fees = Array.isArray(vehicle.includedFees) ? vehicle.includedFees.join(" Â· ") : "";
    var name = vehicle.name + (vehicle.similar ? " or similar" : "");
    var discountHtml = vehicle.discount ? '<span class="vehicle-card__discount">Save ' + formatMoney(vehicle.discount) + '</span>' : '';
    var originalHtml = vehicle.discount ? '<span class="vehicle-card__price-old">' + formatMoney(vehicle.price) + '</span>' : '';

    var card = document.createElement("article");
    card.className = "vehicle-card" + (isSelected ? " is-selected" : "");
    card.setAttribute("data-vehicle-id", vehicle.id);
    card.innerHTML =
      '<div class="vehicle-card__media"><img src="' + vehicle.image + '" alt="' + name.replace(/"/g, '&quot;') + '" loading="lazy" decoding="async"></div>' +
      '<div class="vehicle-card__body">' +
        '<div class="vehicle-card__badges"><span class="badge">' + vehicle.category + '</span><span class="badge badge--muted">' + vehicle.type + '</span></div>' +
        '<h3 class="vehicle-card__title">' + name + '</h3>' +
        '<p class="vehicle-card__desc">' + (vehicle.description || "") + '</p>' +
      '</div>' +
      '<div class="vehicle-card__side">' +
        '<div class="vehicle-card__pricing">' + discountHtml + originalHtml + '<span class="vehicle-card__price">' + formatMoney(price) + '</span><span class="vehicle-card__price-note">Max ' + vehicle.maxPassengers + ' passengers</span></div>' +
        '<button class="btn btn--primary vehicle-card__select" type="button" data-select-vehicle="' + vehicle.id + '">' + (isSelected ? "Selected" : "Select vehicle") + '</button>' +
      '</div>';
    return card;
  }

  function initResultsPage() {
    var page = qs("[data-results-page]");
    if (!page || page.dataset.initialised === "true") return;
    page.dataset.initialised = "true";

    var state = parseParams();
    var data = window.TTE_TRANSFER_DATA || { vehicles: [], estimateRoute: function () { return {}; } };
    var allVehicles = Array.isArray(data.vehicles) ? data.vehicles.slice() : [];

    var listEl = qs("[data-results-list]", page);
    var emptyEl = qs("[data-results-empty]", page);
    var loadingEl = qs("[data-results-loading]", page);
    var errorEl = qs("[data-results-error]", page);
    var countEl = qs("[data-results-count]", page);

    function hasRequiredSearch() {
      return state.from && state.to && state.date && state.time && state.passengers >= 1 && state.passengers <= 16;
    }

    function showError(message) {
      if (errorEl) { errorEl.textContent = message; errorEl.hidden = false; }
      if (loadingEl) loadingEl.hidden = true;
      if (listEl) listEl.innerHTML = "";
      if (emptyEl) emptyEl.hidden = true;
      if (countEl) countEl.textContent = "0 vehicles available";
    }

    if (loadingEl) loadingEl.hidden = false;
    if (errorEl) errorEl.hidden = true;

    if (!hasRequiredSearch()) {
      showError("Missing or invalid search details. Please start a new availability search from the homepage.");
      // keep summary minimal
      updateSummaryHeader();
      wireControls(function () {}, function () {});
      return;
    }

    if (state.from.toLowerCase() === state.to.toLowerCase()) {
      showError("Pickup and drop-off locations must be different. Please edit your search.");
      updateSummaryHeader();
      wireControls(function () {}, function () {});
      return;
    }

    function getSelectedTypes() {
      return qsa("[data-type-filter]:checked", page).map(function (el) { return el.value; });
    }

    function getFilters() {
      var activeCatBtn = qs(".results-cats .chip.is-active", page);
      var category = activeCatBtn ? activeCatBtn.getAttribute("data-cat-filter") : "All";
      var min = qs("[data-price-min]", page) ? qs("[data-price-min]", page).value : "";
      var max = qs("[data-price-max]", page) ? qs("[data-price-max]", page).value : "";
      return {
        category: category || "All",
        types: getSelectedTypes(),
        minPrice: min !== "" ? Number(min) : null,
        maxPrice: max !== "" ? Number(max) : null
      };
    }

    function capacityMatches(vehicle) {
      return Number(vehicle.maxPassengers) >= Number(state.passengers);
    }

    function applyFilters(vehicles) {
      var f = getFilters();
      return vehicles.filter(function (v) {
        if (!capacityMatches(v)) return false;
        if (f.category && f.category !== "All" && v.category !== f.category) return false;
        if (f.types && f.types.length && f.types.indexOf(v.type) === -1) return false;
        var price = finalPrice(v);
        if (f.minPrice !== null && !isNaN(f.minPrice) && price < f.minPrice) return false;
        if (f.maxPrice !== null && !isNaN(f.maxPrice) && price > f.maxPrice) return false;
        return true;
      });
    }

    function baseAvailable() {
      return allVehicles.filter(capacityMatches);
    }

    function updateSummaryHeader() {
      var pickupEl = qs("[data-results-pickup]", page);
      var dropEl = qs("[data-results-dropoff]", page);
      var dtEl = qs("[data-results-datetime]", page);
      var paxEl = qs("[data-results-passengers]", page);
      var lugEl = qs("[data-results-luggage]", page);
      if (pickupEl) pickupEl.textContent = state.from || "â€”";
      if (dropEl) dropEl.textContent = state.to || "â€”";
      if (dtEl) dtEl.textContent = formatDateTime(state.date, state.time);
      if (paxEl) paxEl.textContent = state.passengers ? (state.passengers + (state.passengers === 1 ? " passenger" : " passengers")) : "â€”";
      if (lugEl) lugEl.textContent = state.luggage ? (state.luggage + " item(s)") : "Not specified";

      var est = (typeof data.estimateRoute === "function") ? data.estimateRoute(state.from, state.to) : {};
      var routeEl = qs("[data-summary-route]", page);
    }

    function baseAvailable() {
      return allVehicles.filter(capacityMatches);
    }

    var detailState = {
      signboard: "",
      meetGreet: true,
      infant: 0,
      child: 0,
      booster: 0,
      showMore: false,
      paymentMethod: "virement"
    };

    var CHILD_SEAT_PRICES = { infant: 10, child: 10, booster: 8 };
    var CHILD_SEATS = [
      { key: "infant", name: "Infant Seat", age: "0–1 yrs", price: CHILD_SEAT_PRICES.infant },
      { key: "child", name: "Child Seat", age: "1–4 yrs", price: CHILD_SEAT_PRICES.child },
      { key: "booster", name: "Booster Seat", age: "4–8 yrs", price: CHILD_SEAT_PRICES.booster }
    ];

    function getSelectedVehicle() {
      for (var i = 0; i < allVehicles.length; i++) {
        if (allVehicles[i].id === state.vehicle) return allVehicles[i];
      }
      return null;
    }

    function extrasTotal() {
      return (detailState.infant * CHILD_SEAT_PRICES.infant) + (detailState.child * CHILD_SEAT_PRICES.child) + (detailState.booster * CHILD_SEAT_PRICES.booster);
    }

    function totalPrice(vehicle) {
      return finalPrice(vehicle) + extrasTotal();
    }

    function escapeHtml(str) {
      return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    function updateSummaryHeader() {
      var pickupEl = qs("[data-results-pickup]", page);
      var dropEl = qs("[data-results-dropoff]", page);
      var dtEl = qs("[data-results-datetime]", page);
      var paxEl = qs("[data-results-passengers]", page);
      var lugEl = qs("[data-results-luggage]", page);
      if (pickupEl) pickupEl.textContent = state.from || "—";
      if (dropEl) dropEl.textContent = state.to || "—";
      if (dtEl) dtEl.textContent = formatDateTime(state.date, state.time);
      if (paxEl) paxEl.textContent = state.passengers ? (state.passengers + (state.passengers === 1 ? " passenger" : " passengers")) : "—";
      if (lugEl) lugEl.textContent = state.luggage ? (state.luggage + " item(s)") : "Not specified";

      var est = (typeof data.estimateRoute === "function") ? data.estimateRoute(state.from, state.to) : {};
      var routeEl = qs("[data-summary-route]", page);
      var distEl = qs("[data-summary-distance]", page);
      var durEl = qs("[data-summary-duration]", page);
      var spaxEl = qs("[data-summary-pax]", page);
      if (routeEl) routeEl.textContent = (state.from && state.to) ? (state.from + " → " + state.to) : "—";
      if (distEl) distEl.textContent = est.distance || "Not available";
      if (durEl) durEl.textContent = est.duration || "Not available";
      if (spaxEl) spaxEl.textContent = state.passengers ? (state.passengers + (state.passengers === 1 ? " passenger" : " passengers")) : "—";

      var edit = qs("[data-results-edit]", page);
      if (edit) {
        var p = new URLSearchParams();
        if (state.from) p.set("from", state.from);
        if (state.to) p.set("to", state.to);
        if (state.date) p.set("date", state.date);
        if (state.time) p.set("time", state.time);
        if (state.passengers) p.set("passengers", String(state.passengers));
        if (state.luggage) p.set("luggage", state.luggage);
        edit.href = "index.html?" + p.toString() + "#transfer-search";
      }
    }

    function renderVehicleDetail(vehicle) {
      var detailEl = qs("[data-vehicle-detail]", page);
      if (!detailEl) return;
      if (!vehicle) { detailEl.hidden = true; detailEl.innerHTML = ""; return; }
      detailEl.hidden = false;

      var base = finalPrice(vehicle);
      var total = totalPrice(vehicle);
      var name = vehicle.name + (vehicle.similar ? " or similar" : "");
      var included = Array.isArray(vehicle.includedFees) ? vehicle.includedFees : [];
      var discountPct = (vehicle.discount && vehicle.price) ? Math.round((Number(vehicle.discount) / Number(vehicle.price)) * 100) : 0;
      var discountBadge = vehicle.discount ? '<span class="vehicle-detail__discount">Save ' + discountPct + '% (' + formatMoney(vehicle.discount) + ')</span>' : '';
      var oldPrice = vehicle.discount ? '<span class="vehicle-detail__oldprice">' + formatMoney(vehicle.price) + '</span>' : '';
      var models = vehicle.models || (vehicle.name + " or similar models");
      var freeWait = vehicle.freeWaiting || "60 min airport pickup";
      var compat = Number(state.passengers) <= Number(vehicle.maxPassengers)
        ? '<span style="color:#1f7a57;font-weight:600">Compatible with your group (' + state.passengers + ' passenger' + (state.passengers === 1 ? '' : 's') + ')</span>'
        : '<span style="color:#c65348;font-weight:600">Not compatible with your group</span>';

      var feesHtml = included.map(function (f) {
        return '<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 12 4 4 10-10"/></svg><span>' + escapeHtml(f) + '</span></li>';
      }).join('');

      var seatsHtml = CHILD_SEATS.map(function (seat) {
        var qty = detailState[seat.key] || 0;
        var selected = qty > 0;
        var control = selected
          ? '<div class="qty" data-seat-qty="' + seat.key + '"><button type="button" class="qty__btn" data-seat-dec="' + seat.key + '" aria-label="Decrease ' + seat.name + '">−</button><span class="qty__val">' + qty + '</span><button type="button" class="qty__btn" data-seat-inc="' + seat.key + '" aria-label="Increase ' + seat.name + '">+</button></div>'
          : '<button type="button" class="child-seat__add" data-seat-inc="' + seat.key + '" aria-label="Add ' + seat.name + '">+</button>';
        return '' +
          '<div class="child-seat' + (selected ? ' is-selected' : '') + '">' +
            '<div class="child-seat__top">' +
              '<div class="child-seat__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 10V7a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3"/><path d="M5 10h12v4a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M8 16v3M16 16v3"/></svg></div>' +
              '<div><p class="child-seat__name">' + seat.name + '</p><p class="child-seat__age">' + seat.age + '</p></div>' +
            '</div>' +
            '<div class="child-seat__bottom"><span class="child-seat__price">' + formatMoney(seat.price) + ' / item</span>' + control + '</div>' +
          '</div>';
      }).join('');

      var signboardError = (detailState._signboardError || "");
      var signboardClass = signboardError ? " has-error" : "";

      detailEl.innerHTML = '' +
        '<button type="button" class="vehicle-detail__back" data-detail-back><svg class="icon" viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px"><path d="M19 12H5M12 5l-7 7 7 7"/></svg><span>Back to vehicles</span></button>' +
        '<div class="vehicle-detail__card">' +
          '<div class="vehicle-detail__top">' +
            '<div class="vehicle-detail__media"><img src="' + escapeHtml(vehicle.image) + '" alt="' + escapeHtml(name) + '"></div>' +
            '<div class="vehicle-detail__main">' +
              '<div class="vehicle-detail__badges"><span class="vehicle-detail__badge">' + escapeHtml(vehicle.category) + '</span><span class="vehicle-detail__badge vehicle-detail__badge--muted">' + escapeHtml(vehicle.type) + '</span></div>' +
              '<h2 class="vehicle-detail__name">' + escapeHtml(name) + '</h2>' +
              '<p class="vehicle-detail__models">' + escapeHtml(models) + '</p>' +
              '' +
            '</div>' +
            '<div class="vehicle-detail__pricebox">' +
              discountBadge + oldPrice +
              '<span class="vehicle-detail__total" data-detail-total>' + formatMoney(total) + '</span>' +
              '<span class="vehicle-detail__total-label">Total price · all included fees</span>' +
              '<ul class="vehicle-detail__fees">' + feesHtml + '</ul>' +
            '</div>' +
          '</div>' +

          '<div class="detail-section">' +
            '<p class="detail-section__title">Airport service</p>' +
            '<div class="service-option is-selected" role="group" aria-label="Airport Meet &amp; Greet">' +
              '<span class="service-option__radio" aria-hidden="true"></span>' +
              '<div class="service-option__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="3"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg></div>' +
              '<div class="service-option__body">' +
                '<div class="service-option__row"><span class="service-option__name">Airport Meet &amp; Greet</span><span class="service-option__price is-free">Free</span></div>' +
                '<p class="service-option__desc">Your driver will wait in the arrivals hall with a signboard and assist with your luggage.</p>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="detail-section">' +
            '<p class="detail-section__title">Payment method</p>' +
            '<div class="child-seats" style="grid-template-columns:repeat(2,minmax(0,1fr));">' +
              '<button type="button" class="child-seat' + (detailState.paymentMethod === "virement" ? ' is-selected' : '') + '" data-payment-method="virement" style="text-align:left;cursor:pointer;">' +
                '<div class="child-seat__top"><div class="child-seat__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 7h18v10H3z"/><path d="M7 12h4m-2-2v4M16 12h.01"/></svg></div><div><p class="child-seat__name">Virement</p><p class="child-seat__age">Bank transfer</p></div></div>' +
              '</button>' +
              '<button type="button" class="child-seat' + (detailState.paymentMethod === "cash" ? ' is-selected' : '') + '" data-payment-method="cash" style="text-align:left;cursor:pointer;">' +
                '<div class="child-seat__top"><div class="child-seat__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M17 9V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><rect x="7" y="11" width="14" height="8" rx="2"/><circle cx="14" cy="15" r="1.2"/></svg></div><div><p class="child-seat__name">Cash</p><p class="child-seat__age">Pay the driver directly</p></div></div>' +
              '</button>' +
            '</div>' +
          '</div>' +

          '<div class="detail-section">' +
            '<div class="signboard-field">' +
              '<label for="signboard-name">SIGNBOARD NAME <span style="color:#c65348">*</span></label>' +
              '<input id="signboard-name" name="signboardName" type="text" class="' + signboardClass.trim() + '" placeholder="e.g. Mr. Ahmed Al Falasi" value="' + escapeHtml(detailState.signboard) + '" autocomplete="name" required>' +
              '<p class="signboard-field__note">The name to display on your driver\'s pickup sign.</p>' +
            '</div>' +
          '</div>' +

          '' +

          '<div class="detail-footer">' +
            '<p class="detail-footer__error" data-detail-error' + (signboardError ? '' : ' hidden') + '>' + escapeHtml(signboardError) + '</p>' +
            '<button type="button" class="detail-footer__continue" data-detail-continue><span>Continue</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' +
          '</div>' +
        '</div>';
    }

    function updateSelectionSummary(filtered) {
      var selected = getSelectedVehicle();
      // if selected is filtered out by passengers (invalid), clear it
      if (selected && !capacityMatches(selected)) {
        selected = null;
        state.vehicle = "";
      }
      var vehicleEl = qs("[data-summary-vehicle]", page);
      var totalEl = qs("[data-summary-total]", page);
      var noteEl = qs("[data-summary-total-note]", page);
      var promptEl = qs("[data-summary-prompt]", page);
      var continueEl = qs("[data-summary-continue]", page);

      if (selected) {
        if (vehicleEl) vehicleEl.textContent = selected.name + (selected.similar ? " or similar" : "");
        if (totalEl) totalEl.textContent = formatMoney(totalPrice(selected));
        if (noteEl) noteEl.textContent = "one way · " + selected.category;
        if (promptEl) promptEl.hidden = true;
        if (continueEl) {
          continueEl.classList.remove("is-disabled");
          continueEl.setAttribute("aria-disabled", "false");
          continueEl.href = buildBookUrl(selected);
        }
      } else {
        if (vehicleEl) vehicleEl.textContent = "Choose a vehicle";
        if (totalEl) totalEl.textContent = "—";
        if (noteEl) noteEl.textContent = "one way";
        if (promptEl) promptEl.hidden = false;
        if (continueEl) {
          continueEl.classList.add("is-disabled");
          continueEl.setAttribute("aria-disabled", "true");
          continueEl.href = "book.html";
        }
      }
      return selected;
    }

    function buildBookUrl(selected) {
      var p = new URLSearchParams();
      p.set("pickup", state.from);
      p.set("destination", state.to);
      p.set("date", state.date);
      p.set("time", state.time);
      p.set("pax", String(state.passengers));
      if (state.luggage) p.set("luggage", state.luggage);
      p.set("vehicleId", selected.id);
      p.set("vehicleLabel", selected.name + (selected.similar ? " or similar" : ""));
      p.set("price", String(totalPrice(selected)));
      p.set("basePrice", String(finalPrice(selected)));
      if (detailState.signboard) p.set("signboard", detailState.signboard);
      p.set("meetGreet", detailState.meetGreet ? "1" : "0");
      p.set("paymentMethod", detailState.paymentMethod || "virement");
      if (detailState.infant) p.set("infantSeats", String(detailState.infant));
      if (detailState.child) p.set("childSeats", String(detailState.child));
      if (detailState.booster) p.set("boosterSeats", String(detailState.booster));
      return "book.html?" + p.toString();
    }

    function persistState() {
      var f = getFilters();
      setParams({
        from: state.from,
        to: state.to,
        date: state.date,
        time: state.time,
        passengers: state.passengers,
        luggage: state.luggage,
        vehicle: state.vehicle,
        category: f.category !== "All" ? f.category : "",
        types: f.types && f.types.length ? f.types.join(",") : "",
        minPrice: f.minPrice !== null && !isNaN(f.minPrice) ? f.minPrice : "",
        maxPrice: f.maxPrice !== null && !isNaN(f.maxPrice) ? f.maxPrice : ""
      });
    }

    function render() {
      if (loadingEl) loadingEl.hidden = true;
      if (errorEl) errorEl.hidden = true;

      var filtered = applyFilters(allVehicles);
      var totalForPassengers = baseAvailable().length;

      if (listEl) listEl.innerHTML = "";
      if (countEl) {
        countEl.textContent = filtered.length + (filtered.length === 1 ? " vehicle available" : " vehicles available");
      }

      var selected = updateSelectionSummary(filtered);

      if (filtered.length === 0) {
        if (emptyEl) {
          emptyEl.hidden = false;
          var h = qs("h3", emptyEl);
          var p = qs("p", emptyEl);
          if (totalForPassengers === 0) {
            if (h) h.textContent = "No vehicles available for this passenger count";
            if (p) p.textContent = "We don't have vehicles that can accommodate " + state.passengers + " passenger(s). Try a smaller group or contact us for a custom option.";
          } else {
            if (h) h.textContent = "No vehicles match your filters";
            if (p) p.textContent = "Try changing the category, vehicle type, or price range to see available options.";
          }
        }
        var detailEl0 = qs("[data-vehicle-detail]", page);
        if (detailEl0) { detailEl0.hidden = true; detailEl0.innerHTML = ""; }
      } else {
        if (emptyEl) emptyEl.hidden = true;
        filtered.forEach(function (v) {
          listEl.appendChild(renderVehicleCard(v, selected ? selected.id : ""));
        });
        renderVehicleDetail(selected);
      }

      updateSelectionSummary(filtered);
      persistState();
    }

    function wireControls(onChange, onSelect) {
      qsa("[data-cat-filter]", page).forEach(function (btn) {
        btn.addEventListener("click", function () {
          qsa("[data-cat-filter]", page).forEach(function (b) { b.classList.remove("is-active"); });
          btn.classList.add("is-active");
          onChange();
        });
      });
      qsa("[data-type-filter], [data-price-min], [data-price-max]", page).forEach(function (el) {
        el.addEventListener("change", onChange);
        el.addEventListener("input", function () {
          if (el.hasAttribute("data-price-min") || el.hasAttribute("data-price-max")) onChange();
        });
      });
      var clear = qs("[data-filters-clear]", page);
      if (clear) clear.addEventListener("click", function () {
        qsa("[data-type-filter]", page).forEach(function (el) { el.checked = false; });
        var min = qs("[data-price-min]", page); if (min) min.value = "";
        var max = qs("[data-price-max]", page); if (max) max.value = "";
        onChange();
      });

      page.addEventListener("click", function (event) {
        var back = event.target.closest("[data-detail-back]");
        if (back) {
          state.vehicle = "";
          render();
          var list = qs("[data-results-list]", page);
          if (list) list.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        var more = event.target.closest("[data-detail-more]");
        if (more) {
          detailState.showMore = !detailState.showMore;
          renderVehicleDetail(getSelectedVehicle());
          return;
        }
        var pm = event.target.closest("[data-payment-method]");
        if (pm) {
          detailState.paymentMethod = pm.getAttribute("data-payment-method") || "virement";
          detailState._signboardError = "";
          renderVehicleDetail(getSelectedVehicle());
          updateSelectionSummary();
          return;
        }
        var inc = event.target.closest("[data-seat-inc]");
        if (inc) {
          var k = inc.getAttribute("data-seat-inc");
          if (detailState[k] !== undefined && detailState[k] < 10) { detailState[k]++; renderVehicleDetail(getSelectedVehicle()); updateSelectionSummary(); persistState(); }
          return;
        }
        var dec = event.target.closest("[data-seat-dec]");
        if (dec) {
          var k2 = dec.getAttribute("data-seat-dec");
          if (detailState[k2] !== undefined && detailState[k2] > 0) { detailState[k2]--; renderVehicleDetail(getSelectedVehicle()); updateSelectionSummary(); persistState(); }
          return;
        }
        var cont = event.target.closest("[data-detail-continue]");
        if (cont) {
          var selected = getSelectedVehicle();
          if (!selected) return;
          var input = qs("#signboard-name", page);
          var name = input ? input.value.trim() : detailState.signboard.trim();
          detailState.signboard = name;
          if (!name) {
            detailState._signboardError = "Please enter the signboard name before continuing.";
            renderVehicleDetail(selected);
            var err = qs("[data-detail-error]", page);
            if (err) err.hidden = false;
            var inp = qs("#signboard-name", page);
            if (inp) { inp.classList.add("has-error"); inp.focus(); }
            return;
          }
          if (!detailState.paymentMethod) {
            detailState._signboardError = "Please select a payment method before continuing.";
            renderVehicleDetail(selected);
            var err2 = qs("[data-detail-error]", page);
            if (err2) err2.hidden = false;
            return;
          }
          detailState._signboardError = "";
          window.location.href = buildBookUrl(selected);
          return;
        }
        var btn = event.target.closest("[data-select-vehicle]");
        var card = event.target.closest(".vehicle-card[data-vehicle-id]");
        var vehicleId = btn ? (btn.getAttribute("data-select-vehicle") || "") : (card ? (card.getAttribute("data-vehicle-id") || "") : "");
        if (!vehicleId) return;
        state.vehicle = vehicleId;
        onSelect();
        window.setTimeout(function () {
          var detail = qs("[data-vehicle-detail]", page);
          if (detail && !detail.hidden) detail.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 50);
      });

      page.addEventListener("input", function (event) {
        if (event.target && event.target.id === "signboard-name") {
          detailState.signboard = event.target.value;
          detailState._signboardError = "";
          var err = qs("[data-detail-error]", page);
          if (err) { err.textContent = ""; err.hidden = true; }
          event.target.classList.remove("has-error");
        }
      });

      var toggle = qs("[data-results-filter-toggle]", page);
      var filters = qs("[data-results-filters]", page);
      var close = qs("[data-results-filters-close]", page);
      if (toggle && filters) {
        toggle.addEventListener("click", function () {
          var open = filters.classList.toggle("is-open");
          toggle.setAttribute("aria-expanded", open ? "true" : "false");
        });
      }
      if (close && filters && toggle) {
        close.addEventListener("click", function () {
          filters.classList.remove("is-open");
          toggle.setAttribute("aria-expanded", "false");
        });
      }
    }

    // hydrate filters from URL
    if (state.category && state.category !== "All") {
      qsa("[data-cat-filter]", page).forEach(function (b) {
        b.classList.toggle("is-active", b.getAttribute("data-cat-filter") === state.category);
      });
    }
    if (state.types) {
      var tset = state.types.split(",").map(function (s) { return s.trim(); });
      qsa("[data-type-filter]", page).forEach(function (el) { el.checked = tset.indexOf(el.value) !== -1; });
    }
    if (state.minPrice) { var minEl = qs("[data-price-min]", page); if (minEl) minEl.value = state.minPrice; }
    if (state.maxPrice) { var maxEl = qs("[data-price-max]", page); if (maxEl) maxEl.value = state.maxPrice; }

    updateSummaryHeader();
    wireControls(render, render);

    // simulate brief loading state for UX
    window.setTimeout(function () {
      render();
    }, 120);
  }

  document.addEventListener("DOMContentLoaded", function () {
    initHomeSearchForm();
    initResultsPage();
  });
})();
