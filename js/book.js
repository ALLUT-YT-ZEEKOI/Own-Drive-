/* ==========================================================================
   OwnDrive · booking page (book.html)
   One page: car + trip → km plan → details → WhatsApp message to OwnDrive.
   ========================================================================== */
(() => {
  'use strict';

  /* ---------- Rates (edit here) ----------
     NOTE: every price below is a PLACEHOLDER. Replace with OwnDrive's real
     rates before going live. `perDay` is the daily rental for each km plan. */
  const PLANS = [
    { id: 'p100', kmPerDay: 100, tag: 'Around town' },
    { id: 'p150', kmPerDay: 150, tag: 'Most popular' },
    { id: 'p250', kmPerDay: 250, tag: 'Best value' },
  ];
  const CARS = {
    Swift:  { type: 'Hatchback', seats: 5, gear: 'Manual', fuel: 'Petrol', photo: '1699064321414-91dcb16ac292', pos: '50% 60%', bestFor: 'City', feel: 'Easy in town', cut: 'swift-3q.png', cutSize: [320, 175], extraKm: 8, perDay: { p100: 1400, p150: 1650, p250: 2000 } },
    Baleno: { type: 'Premium hatchback', seats: 5, gear: 'Manual', fuel: 'Petrol', photo: '1580274455191-1c62238fa333', pos: '50% 60%', bestFor: 'Highway', feel: 'Roomy & comfortable', cut: 'baleno.webp', cutSize: [532, 364], extraKm: 9, perDay: { p100: 1600, p150: 1850, p250: 2250 } },
    Seltos: { type: 'SUV', seats: 5, gear: 'Manual', fuel: 'Petrol', photo: '1699325974549-fd06639650aa', pos: '50% 62%', bestFor: 'Hills', feel: 'Higher, sturdier ride', cut: 'seltos.webp', cutSize: [1100, 622], cutFacesLeft: true, extraKm: 12, perDay: { p100: 2500, p150: 2800, p250: 3300 } },
    Ertiga: { type: '7-seater MPV', seats: 7, gear: 'Manual', fuel: 'Petrol', photo: '1696315072523-1bd90867944b', pos: '50% 62%', bestFor: 'Family', feel: 'Room for everyone', cut: 'ertiga.webp', cutSize: [1100, 552], extraKm: 11, perDay: { p100: 2200, p150: 2500, p250: 2950 } },
  };
  const DEPOSIT = 5000;

  /* Promo codes: the same offers as the "Special offers" section on index.html */
  const PROMOS = {
    FIRST500: { check: (b) => b.days >= 2 || 'Needs a booking of 2 days or more.', off: () => 500 },
    HOME30: { check: (b) => b.days >= 30 || 'Needs a booking of 30 days or more.', off: (b) => b.rental * 0.15 },
    WEEKDAY10: {
      check: (b) => (b.days >= 2 && [1, 2, 3, 4].includes(b.start.getDay())) || 'Pick up Monday to Thursday, 2 days or more.',
      off: (b) => b.rental * 0.10,
    },
    FAMILY7: { check: (b) => (b.car.seats >= 7 && b.days >= 3) || 'For 7-seaters booked 3 days or more.', off: () => 1000 },
    HILLS12: { check: (b) => (b.days >= 3 && b.start.getDay() === 5) || 'For Friday pick-ups of 3 days or more.', off: (b) => b.rental * 0.12 },
  };

  const root = $('[data-bk]');
  if (!root) return;

  function $(s, c = document) { return c.querySelector(s); }
  function $$(s, c = document) { return Array.from(c.querySelectorAll(s)); }
  const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  const dayLabel = (d) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const timeLabel = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();

  /* ---------- Trip from the URL ---------- */
  const q = new URLSearchParams(location.search);
  const TRIP_KEYS = ['city', 'drop', 'from', 'fromTime', 'to', 'toTime'];
  const trip = Object.fromEntries(TRIP_KEYS.map((k) => [k, q.get(k) || '']));
  if (!trip.drop) trip.drop = trip.city;
  const toDate = (day, time) => new Date(`${day}T${time || '10:00'}`);
  let start = toDate(trip.from, trip.fromTime);
  let end = toDate(trip.to, trip.toTime);
  const carName = q.get('car');
  const car = CARS[carName];
  if (!trip.city || !car || !(end > start)) { location.replace('index.html#search'); return; }

  let hours = 0;
  let days = 1;

  const state = { plan: 'p150', promo: '' };
  const form = $('[data-bk-form]');
  const f = form.elements;

  /* ---------- Car details ---------- */
  const put = (k, v) => $$(`[data-bk-text="${k}"]`).forEach((el) => { el.textContent = v; });
  put('car', carName);
  put('type', car.type);
  put('seats', car.seats);
  put('bestFor', car.bestFor);
  put('feel', car.feel);
  /* Same photos as the fleet cards on index.html (placeholders until OwnDrive's own photos are in) */
  const photo = (w) => `https://images.unsplash.com/photo-${car.photo}?auto=format&fit=crop&q=75&w=${w}`;
  $$('[data-bk-photo]').forEach((img) => {
    const big = img.width > 100;
    img.src = photo(big ? 900 : 200);
    if (big) { img.srcset = [480, 720, 960].map((w) => `${photo(w)} ${w}w`).join(', '); img.sizes = '(max-width: 720px) 90vw, 380px'; }
    img.style.objectPosition = car.pos;
    img.alt = big ? `Placeholder photo of the ${carName}` : '';
  });
  const chip = (icon, text) => `<li><svg class="icon" aria-hidden="true"><use href="#i-${icon}"/></svg>${text}</li>`;
  $('[data-bk-chips]').innerHTML = [
    chip('car', car.gear), chip('wallet', car.fuel),
  ].join('');
  put('extra', `${inr(car.extraKm)}/km`);
  put('deposit', inr(DEPOSIT));

  /* ---------- Km plans (prices depend on the trip length) ---------- */
  const MAX_KM = Math.max(...PLANS.map((p) => p.kmPerDay));
  const renderPlans = () => { $('[data-bk-plans]').innerHTML = PLANS.map((p) => `
    <label class="bk-plan">
      <input type="radio" name="plan" value="${p.id}"${p.id === state.plan ? ' checked' : ''}>
      <span class="bk-plan__ui">
        <span class="bk-plan__top">${p.tag ? `<span class="bk-plan__tag">${p.tag}</span>` : ''}<span class="bk-plan__check" aria-hidden="true"><svg class="icon"><use href="#i-check"/></svg></span></span>
        <span class="bk-plan__km">${p.kmPerDay}<small>km/day</small></span>
        <span class="bk-plan__road" aria-hidden="true" style="--fill:${Math.round((p.kmPerDay / MAX_KM) * 100)}%"><i></i><img class="bk-plan__car${car.cutFacesLeft ? ' is-flip' : ''}" src="assets/images/cars/${car.cut}" alt="" width="${car.cutSize[0]}" height="${car.cutSize[1]}" decoding="async"></span>
        <span class="bk-plan__inc">${(p.kmPerDay * days).toLocaleString('en-IN')} km included</span>
        <span class="bk-plan__price"><b>${inr(car.perDay[p.id] * days)}</b>${days > 1 ? `<small>${inr(car.perDay[p.id])}/day</small>` : '<small>for your trip</small>'}</span>
      </span>
    </label>`).join(''); };

  /* ---------- Price ---------- */
  const bill = () => {
    const plan = PLANS.find((p) => p.id === state.plan);
    const rental = car.perDay[plan.id] * days;
    const b = { car, days, start, rental, plan };
    const promo = PROMOS[state.promo];
    const ok = promo && promo.check(b) === true;
    const discount = ok ? Math.min(rental, Math.round(promo.off(b))) : 0;
    return { ...b, km: plan.kmPerDay * days, discount, total: rental - discount, promoError: promo && !ok ? promo.check(b) : '' };
  };

  const promoInput = $('[data-bk-promo]');
  const promoMsg = $('[data-bk-promo-msg]');
  const render = () => {
    const b = bill();
    put('planLine', `${b.plan.kmPerDay} km/day × ${days} day${days > 1 ? 's' : ''}`);
    put('km', `${b.km.toLocaleString('en-IN')} km`);
    put('rental', inr(b.rental));
    put('promo', state.promo);
    put('discount', `- ${inr(b.discount)}`);
    $('[data-bk-discount-row]').hidden = !b.discount;
    put('total', inr(b.total));
    if (state.promo) {
      promoMsg.textContent = b.discount ? `${state.promo} applied. You save ${inr(b.discount)}.` : b.promoError;
      promoMsg.classList.toggle('is-ok', !!b.discount);
    }
    return b;
  };

  form.addEventListener('change', (e) => {
    if (e.target.name === 'plan') { state.plan = e.target.value; render(); }
  });

  const applyPromo = () => {
    const code = promoInput.value.trim().toUpperCase();
    promoInput.value = code;
    if (!code) { state.promo = ''; promoMsg.textContent = ''; render(); return; }
    if (!PROMOS[code]) {
      state.promo = '';
      render();
      promoMsg.textContent = "That code isn't valid.";
      promoMsg.classList.remove('is-ok');
      return;
    }
    state.promo = code;
    render();
  };
  $('[data-bk-apply]').addEventListener('click', applyPromo);
  promoInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(); } });

  /* ---------- Details: checks ---------- */
  const showError = (input, msg) => {
    const field = input.closest('.field');
    field.classList.toggle('has-error', !!msg);
    $('.field__err', field).textContent = msg || '';
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  };
  const checkDetails = () => {
    const rules = [
      [f.phone, f.phone.value.replace(/\D/g, '').length >= 10 ? '' : 'Add a 10-digit mobile number.'],
      [f.name, f.name.value.trim() ? '' : 'Tell us your name.'],
      [f.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim()) ? '' : 'Add a valid email address.'],
    ];
    let first = null;
    rules.forEach(([input, msg]) => { showError(input, msg); if (msg && !first) first = input; });
    return first;
  };
  ['phone', 'name', 'email'].forEach((n) => f[n].addEventListener('input', () => {
    if (f[n].closest('.field').classList.contains('has-error')) checkDetails();
  }));

  /* ---------- Review ---------- */
  const reviewRows = (b) => [
    ['Car', `${carName} · ${car.type}`],
    ['Pick-up', `${trip.city}, ${dayLabel(start)} at ${timeLabel(start)}`],
    ['Drop-off', `${trip.drop}, ${dayLabel(end)} at ${timeLabel(end)}`],
    ['Km plan', `${b.plan.kmPerDay} km/day · ${b.km} km included · ${inr(car.extraKm)}/km extra`],
    ['Estimated total', `${inr(b.total)}${b.discount ? ` (${state.promo}, ${inr(b.discount)} off)` : ''}`],
    ['Refundable deposit', inr(DEPOSIT)],
    ['Name', f.name.value.trim()],
    ['Phone', f.phone.value.trim()],
    ['Email', f.email.value.trim()],
    ...(f.notes.value.trim() ? [['Notes', f.notes.value.trim()]] : []),
  ];

  /* ---------- Send on WhatsApp ---------- */
  const waNumber = () => ($('[data-contact^="wa"]')?.href.match(/wa\.me\/(\d+)/) || [])[1] || '919847012345';
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = checkDetails();
    if (bad) {
      bad.closest('.bk-sec').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      bad.focus({ preventScroll: true });
      return;
    }
    const b = render();
    const lines = ['Hi OwnDrive! I would like to book a car.', '', ...reviewRows(b).map(([k, v]) => `${k}: ${v}`)];
    window.open(`https://wa.me/${waNumber()}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
    const done = $('[data-bk-done]');
    done.hidden = false;
    done.focus({ preventScroll: true });
    done.scrollIntoView({ block: 'nearest' });
  });

  /* Mobile dock steps aside while the summary's own button is on screen */
  const dock = $('[data-bk-dock]');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => dock.classList.toggle('is-hidden', e.isIntersecting))
      .observe($('.bk-send'));
  }

  /* ---------- Trip: show it, and edit it in place ---------- */
  const applyTrip = () => {
    start = toDate(trip.from, trip.fromTime);
    end = toDate(trip.to, trip.toTime);
    hours = Math.round((end - start) / 3600000);
    days = Math.max(1, Math.ceil(hours / 24));
    const tripQuery = new URLSearchParams(Object.fromEntries(TRIP_KEYS.map((k) => [k, trip[k]]))).toString();
    $('[data-bk-back]').href = `cars.html?${tripQuery}`;
    put('city', trip.city);
    put('drop', trip.drop);
    put('startDay', dayLabel(start));
    put('startTime', timeLabel(start));
    put('endDay', dayLabel(end));
    put('endTime', timeLabel(end));
    const d = Math.floor(hours / 24);
    const h = hours % 24;
    put('duration', [d && `${d} day${d > 1 ? 's' : ''}`, h && `${h} hr`].filter(Boolean).join(' ') || '1 day');
    renderPlans();
    render();
  };

  const tripCard = $('[data-bk-trip]');
  const view = $('[data-bk-trip-view]');
  const edit = $('[data-bk-edit]');
  const e = edit.elements;
  const openBtn = $('[data-bk-edit-open]');
  const editErr = $('[data-bk-edit-err]');
  const saved = $('[data-bk-trip-saved]');
  const setEditing = (on) => {
    edit.hidden = !on;
    tripCard.classList.toggle('is-editing', on);
    openBtn.setAttribute('aria-expanded', String(on));
  };
  const pad = (n) => String(n).padStart(2, '0');
  const todayISO = (() => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; })();
  const setSelect = (sel, v) => { if (Array.from(sel.options).some((o) => o.value === v)) sel.value = v; };

  openBtn.addEventListener('click', () => {
    setSelect(e.city, trip.city);
    setSelect(e.drop, trip.drop);
    e.from.value = trip.from;
    e.to.min = trip.from;
    e.to.value = trip.to;
    setSelect(e.fromTime, trip.fromTime || '10:00');
    setSelect(e.toTime, trip.toTime || '10:00');
    editErr.textContent = '';
    saved.textContent = '';
    setEditing(true);
    edit.querySelector('.pk-btn, select')?.focus();
  });
  $('[data-bk-edit-cancel]').addEventListener('click', () => { setEditing(false); openBtn.focus(); });
  document.addEventListener('pointerdown', (ev) => {
    if (edit.hidden || tripCard.contains(ev.target) || ev.target.closest('.pk, .pk-backdrop')) return;
    setEditing(false);
  });
  edit.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !document.querySelector('.pk')) { setEditing(false); openBtn.focus(); }
  });
  edit.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const s = toDate(e.from.value, e.fromTime.value);
    const t = toDate(e.to.value, e.toTime.value);
    let msg = '';
    if (!e.from.value || !e.to.value) msg = 'Pick your pick-up and return dates.';
    else if (e.from.value < todayISO) msg = 'Pick-up date has already passed.';
    else if (!(t > s)) msg = 'Return needs to be after pick-up.';
    editErr.textContent = msg;
    if (msg) return;
    Object.assign(trip, {
      city: e.city.value, drop: e.drop.value,
      from: e.from.value, fromTime: e.fromTime.value,
      to: e.to.value, toTime: e.toTime.value,
    });
    applyTrip();
    // Keep the address in step, so a refresh or the back link keeps the new trip
    history.replaceState(null, '', `book.html?${new URLSearchParams({ car: carName, ...trip })}`);
    setEditing(false);
    saved.textContent = 'Trip updated. Prices below are refreshed.';
    openBtn.focus();
  });

  applyTrip();
})();
