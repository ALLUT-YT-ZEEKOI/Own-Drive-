/* ==========================================================================
   OwnDrive · custom pickers
   Replaces the browser's plain pop-ups in the booking forms with:
   - a dropdown list for cities
   - a time grid (morning / afternoon / evening)
   - a month calendar that shows the trip range, with quick picks
   On phones each one opens as a bottom sheet.

   The original <select> / <input type="date"> stay in the form, hidden, and
   remain the source of truth: script.js keeps reading and setting them as
   before. Their value / disabled setters are wrapped so the visible button
   always shows the current value, and picking fires 'input' + 'change'.
   ========================================================================== */
(() => {
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const sheetMQ = window.matchMedia('(max-width: 640px)');

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (v) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
  const todayISO = iso(new Date());
  const thisYear = new Date().getFullYear();
  const dateText = (v) => {
    if (!v) return 'Pick a date';
    const d = parseISO(v);
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (d.getFullYear() !== thisYear) opts.year = 'numeric';
    return d.toLocaleDateString('en-IN', opts);
  };
  const longDate = (d) => d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const ICON = {
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  };

  // Label text for a native control (its <label>, aria-label or a nearby legend)
  const labelOf = (el) => {
    // Read the label without the controls it may wrap (their option text would leak in)
    const l = el.labels && el.labels[0];
    let raw = el.getAttribute('aria-label') || '';
    if (!raw && l) {
      const c = l.cloneNode(true);
      c.querySelectorAll('select, input, button, svg').forEach((n) => n.remove());
      raw = c.textContent;
    }
    return raw.replace(/\(optional\)/i, '').replace(/\s+/g, ' ').trim() || 'Choose';
  };

  /* ---------- Wrap a native control with a visible button ---------- */
  const enhanced = new Map(); // native -> trigger button

  function enhance(native) {
    if (enhanced.has(native)) return;
    const isDate = native.type === 'date';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pk-btn${isDate ? ' pk-btn--date' : ''}`;
    btn.setAttribute('aria-haspopup', isDate ? 'dialog' : 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = `<span class="pk-btn__text"></span><span class="pk-btn__chev">${ICON.chev}</span>`;
    native.insertAdjacentElement('afterend', btn);
    native.classList.add('pk-native');
    native.tabIndex = -1;
    native.setAttribute('aria-hidden', 'true');
    enhanced.set(native, btn);

    const refresh = () => {
      const text = isDate ? dateText(native.value) : (native.selectedOptions[0]?.text || '');
      $('.pk-btn__text', btn).textContent = text;
      btn.disabled = native.disabled;
      btn.setAttribute('aria-label', `${labelOf(native)}: ${text}`);
    };

    // Keep the button in step when script.js sets value / disabled directly
    const proto = Object.getPrototypeOf(native);
    ['value', 'disabled', 'selectedIndex'].forEach((prop) => {
      const desc = Object.getOwnPropertyDescriptor(proto, prop);
      if (!desc || !desc.set) return;
      Object.defineProperty(native, prop, {
        configurable: true,
        get() { return desc.get.call(this); },
        set(v) { desc.set.call(this, v); refresh(); },
      });
    });
    native.addEventListener('change', refresh);
    // script.js may call .focus() on the native (validation): send it to the button
    native.addEventListener('focus', () => btn.focus({ preventScroll: true }));
    // a click on its <label> lands on the native: open the picker instead
    native.addEventListener('click', (e) => { e.preventDefault(); if (!native.disabled) open(native); });

    btn.addEventListener('click', () => (current && current.native === native ? close() : open(native)));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(native); }
    });
    refresh();
  }

  /* ---------- The shared panel ---------- */
  let current = null; // { native, btn, panel, backdrop, onKey, onDown, onMove }

  function commit(native, value) {
    native.value = value;
    native.dispatchEvent(new Event('input', { bubbles: true }));
    native.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function close({ focus = true } = {}) {
    if (!current) return;
    const { btn, panel, backdrop } = current;
    btn.setAttribute('aria-expanded', 'false');
    btn.closest('.fbox, .sfield__box')?.classList.remove('pk-open');
    document.removeEventListener('keydown', current.onKey, true);
    document.removeEventListener('pointerdown', current.onDown, true);
    window.removeEventListener('scroll', current.onMove, true);
    window.removeEventListener('resize', current.onResize);
    document.documentElement.classList.remove('pk-lock');
    panel.classList.add('is-closing');
    backdrop?.classList.add('is-closing');
    setTimeout(() => { panel.remove(); backdrop?.remove(); }, 180);
    current = null;
    if (focus) btn.focus({ preventScroll: true });
  }

  function open(native) {
    if (native.disabled) return;
    close({ focus: false });
    const btn = enhanced.get(native);
    const sheet = sheetMQ.matches;
    const kind = native.type === 'date' ? 'date' : native.hasAttribute('data-times') ? 'time' : 'list';

    const panel = document.createElement('div');
    panel.className = `pk pk--${kind}${sheet ? ' pk--sheet' : ''}`;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', labelOf(native));
    if (sheet) {
      panel.innerHTML = `<div class="pk__head"><span class="pk__grab" aria-hidden="true"></span><p class="pk__title">${labelOf(native)}</p><button type="button" class="pk__x" aria-label="Close">${ICON.close}</button></div>`;
      $('.pk__x', panel).addEventListener('click', () => close());
    }
    const body = document.createElement('div');
    body.className = 'pk__body';
    panel.appendChild(body);

    let backdrop = null;
    if (sheet) {
      backdrop = document.createElement('div');
      backdrop.className = 'pk-backdrop';
      backdrop.addEventListener('click', () => close());
      document.body.appendChild(backdrop);
      document.documentElement.classList.add('pk-lock');
    }
    document.body.appendChild(panel);

    current = { native, btn, panel, backdrop };
    btn.setAttribute('aria-expanded', 'true');
    btn.closest('.fbox, .sfield__box')?.classList.add('pk-open');

    if (kind === 'date') buildCalendar(native, body);
    else buildList(native, body, kind);

    const place = () => { if (!sheet) position(panel, btn); };
    if (!sheet) makeRoom(panel, btn);
    place();

    current.onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab' && !sheet) close(); // back on the field, so Tab carries on from there
    };
    current.onDown = (e) => {
      if (!panel.contains(e.target) && !btn.contains(e.target) && !(backdrop && backdrop.contains(e.target))) close({ focus: false });
    };
    current.onMove = (e) => { if (!panel.contains(e.target)) place(); };
    current.onResize = () => close({ focus: false });
    document.addEventListener('keydown', current.onKey, true);
    document.addEventListener('pointerdown', current.onDown, true);
    window.addEventListener('scroll', current.onMove, true);
    window.addEventListener('resize', current.onResize);
  }

  // If the panel won't fit under the field, scroll the page up (never past the
  // sticky header) so it can open downwards instead of covering the field.
  function makeRoom(panel, btn) {
    const anchor = btn.closest('.sfield__half, .sfield__box, .fbox__cell, .fbox') || btn;
    const r = anchor.getBoundingClientRect();
    const need = Math.min(panel.offsetHeight, 460) - (window.innerHeight - r.bottom - 20);
    if (need <= 0) return;
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 80;
    const room = r.top - header - 16;
    const by = Math.min(need, room);
    if (by <= 0) return;
    if (window.odLenis) window.odLenis.scrollTo(window.scrollY + by, { immediate: true, force: true });
    else window.scrollBy({ top: by, behavior: 'instant' });
  }

  // Drop down under the field (or above it when there is no room below)
  function position(panel, btn) {
    const anchor = btn.closest('.sfield__half, .sfield__box, .fbox__cell, .fbox') || btn;
    const r = anchor.getBoundingClientRect();
    const minW = panel.classList.contains('pk--list') ? Math.max(r.width, 220) : 0;
    if (minW) panel.style.width = `${Math.min(minW, window.innerWidth - 24)}px`;
    panel.style.maxHeight = '';
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const gap = 8;
    const below = window.innerHeight - r.bottom - gap - 12;
    const above = r.top - gap - 12;
    let top;
    if (h <= below || below >= above) {
      top = r.bottom + gap;
      if (h > below) panel.style.maxHeight = `${Math.max(below, 160)}px`;
      panel.classList.remove('is-up');
    } else {
      const ph = Math.min(h, above);
      if (h > above) panel.style.maxHeight = `${above}px`;
      top = r.top - gap - ph;
      panel.classList.add('is-up');
    }
    const left = Math.min(Math.max(12, r.left), window.innerWidth - w - 12);
    panel.style.top = `${Math.round(top)}px`;
    panel.style.left = `${Math.round(left)}px`;
  }

  /* ---------- City list / time grid ---------- */
  function buildList(native, body, kind) {
    const opts = Array.from(native.options);
    const wrap = document.createElement('div');
    wrap.setAttribute('role', 'listbox');
    wrap.setAttribute('aria-label', labelOf(native));
    wrap.className = kind === 'time' ? 'pk-times' : 'pk-list';

    const makeOpt = (o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.dataset.value = o.value;
      const sel = o.value === native.value;
      b.setAttribute('aria-selected', String(sel));
      b.className = `pk-opt${sel ? ' is-sel' : ''}`;
      b.disabled = o.disabled;
      b.innerHTML = kind === 'time'
        ? `<span>${o.text}</span>`
        : `<span class="pk-opt__ico">${ICON.pin}</span><span class="pk-opt__txt">${o.text}</span><span class="pk-opt__check">${ICON.check}</span>`;
      b.addEventListener('click', () => { commit(native, o.value); close(); });
      return b;
    };

    if (kind === 'time') {
      const groups = [
        ['Morning', (h) => h < 12],
        ['Afternoon', (h) => h >= 12 && h < 17],
        ['Evening', (h) => h >= 17],
      ];
      groups.forEach(([name, test]) => {
        const list = opts.filter((o) => test(Number(o.value.split(':')[0])));
        if (!list.length) return;
        const g = document.createElement('div');
        g.className = 'pk-times__group';
        g.innerHTML = `<p class="pk-times__label">${name}</p>`;
        const grid = document.createElement('div');
        grid.className = 'pk-times__grid';
        list.forEach((o) => grid.appendChild(makeOpt(o)));
        g.appendChild(grid);
        wrap.appendChild(g);
      });
    } else {
      opts.forEach((o) => wrap.appendChild(makeOpt(o)));
    }
    body.appendChild(wrap);

    // Arrow keys move between options
    const all = () => $$('.pk-opt:not(:disabled)', wrap);
    wrap.addEventListener('keydown', (e) => {
      const items = all();
      const i = items.indexOf(document.activeElement);
      const cols = kind === 'time' ? (sheetMQ.matches ? 4 : 3) : 1;
      let n = null;
      if (e.key === 'ArrowDown') n = i + cols;
      else if (e.key === 'ArrowUp') n = i - cols;
      else if (e.key === 'ArrowRight' && cols > 1) n = i + 1;
      else if (e.key === 'ArrowLeft' && cols > 1) n = i - 1;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = items.length - 1;
      if (n === null) return;
      e.preventDefault();
      items[Math.min(Math.max(n, 0), items.length - 1)]?.focus();
    });
    requestAnimationFrame(() => {
      const sel = $('.pk-opt.is-sel', wrap) || all()[0];
      sel?.focus({ preventScroll: true });
      sel?.scrollIntoView({ block: 'nearest' });
    });
  }

  /* ---------- Calendar ---------- */
  function buildCalendar(native, body) {
    const form = native.form;
    const fromEl = form && $('[data-date-from]', form);
    const toEl = form && $('[data-date-to]', form);
    const isTo = native === toEl;
    const min = native.min || todayISO;
    const max = native.max || iso(addMonths(new Date(), 12));
    const start = fromEl?.value || '';
    const end = toEl?.value || '';
    let focusISO = native.value && native.value >= min ? native.value : min;
    let view = parseISO(focusISO);
    view.setDate(1);

    const cal = document.createElement('div');
    cal.className = 'pk-cal';
    body.appendChild(cal);

    const quick = isTo && start
      ? [['+1 day', iso(addDays(parseISO(start), 1))], ['+2 days', iso(addDays(parseISO(start), 2))], ['1 week', iso(addDays(parseISO(start), 7))], ['1 month', iso(addMonths(parseISO(start), 1))]]
      : (() => {
        const t = new Date();
        const sat = addDays(t, ((6 - t.getDay() + 7) % 7) || 7);
        return [['Today', iso(t)], ['Tomorrow', iso(addDays(t, 1))], ['This weekend', iso(sat)]];
      })();

    const render = () => {
      const y = view.getFullYear();
      const m = view.getMonth();
      const first = new Date(y, m, 1);
      const days = new Date(y, m + 1, 0).getDate();
      const prevOK = iso(new Date(y, m, 0)) >= min;
      const nextOK = iso(new Date(y, m + 1, 1)) <= max;
      let cells = '';
      for (let i = 0; i < first.getDay(); i += 1) cells += '<span class="pk-day pk-day--blank"></span>';
      for (let d = 1; d <= days; d += 1) {
        const v = iso(new Date(y, m, d));
        const off = v < min || v > max;
        const cls = ['pk-day'];
        if (v === todayISO) cls.push('is-today');
        if (v === native.value) cls.push('is-sel');
        if (start && end && v > start && v < end) cls.push('in-range');
        if (start && end && start < end) {
          if (v === start) cls.push('is-start');
          if (v === end) cls.push('is-end');
        }
        if (isTo && v === start) cls.push('is-anchor');
        cls.push(`dow-${new Date(y, m, d).getDay()}`);
        cells += `<button type="button" class="${cls.join(' ')}" data-iso="${v}" tabindex="${v === focusISO ? 0 : -1}" ${off ? 'disabled' : ''} aria-label="${longDate(new Date(y, m, d))}" ${v === native.value ? 'aria-pressed="true"' : ''}><span>${d}</span></button>`;
      }
      cal.innerHTML = `
        <div class="pk-cal__head">
          <button type="button" class="pk-cal__nav" data-nav="-1" aria-label="Previous month" ${prevOK ? '' : 'disabled'}>${ICON.left}</button>
          <p class="pk-cal__month" aria-live="polite">${MONTHS[m]} <span>${y}</span></p>
          <button type="button" class="pk-cal__nav" data-nav="1" aria-label="Next month" ${nextOK ? '' : 'disabled'}>${ICON.right}</button>
        </div>
        <div class="pk-cal__dow" aria-hidden="true"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div>
        <div class="pk-cal__grid">${cells}</div>
        <div class="pk-cal__quick">${quick.map(([t, v]) => `<button type="button" class="pk-chip${v === native.value ? ' is-sel' : ''}" data-quick="${v}" ${v < min || v > max ? 'disabled' : ''}>${t}</button>`).join('')}</div>`;
    };

    const focusDay = (v) => {
      focusISO = v;
      const d = parseISO(v);
      if (d.getMonth() !== view.getMonth() || d.getFullYear() !== view.getFullYear()) {
        view = new Date(d.getFullYear(), d.getMonth(), 1);
        render();
      } else {
        $$('.pk-day[data-iso]', cal).forEach((b) => { b.tabIndex = b.dataset.iso === v ? 0 : -1; });
      }
      $(`.pk-day[data-iso="${v}"]`, cal)?.focus({ preventScroll: true });
    };

    cal.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) {
        view = addMonths(view, Number(nav.dataset.nav));
        const firstOK = iso(view) < min ? min : iso(view);
        focusISO = firstOK;
        render();
        $(`[data-nav="${nav.dataset.nav}"]`, cal)?.focus({ preventScroll: true });
        if (current && !sheetMQ.matches) position(current.panel, current.btn);
        return;
      }
      const day = e.target.closest('.pk-day[data-iso]');
      const q = e.target.closest('[data-quick]');
      const v = day?.dataset.iso || q?.dataset.quick;
      if (!v || (day && day.disabled) || (q && q.disabled)) return;
      commit(native, v);
      close();
    });

    // Return date: preview the trip length while hovering
    if (isTo && start) {
      cal.addEventListener('pointerover', (e) => {
        const day = e.target.closest('.pk-day[data-iso]:not(:disabled)');
        $$('.pk-day', cal).forEach((b) => b.classList.toggle('in-preview', !!day && b.dataset.iso > start && b.dataset.iso < day.dataset.iso));
      });
      cal.addEventListener('pointerleave', () => $$('.pk-day.in-preview', cal).forEach((b) => b.classList.remove('in-preview')));
    }

    cal.addEventListener('keydown', (e) => {
      const day = e.target.closest('.pk-day[data-iso]');
      if (!day) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      let next = null;
      if (step) next = iso(addDays(parseISO(day.dataset.iso), step));
      else if (e.key === 'PageUp') next = iso(addMonths(parseISO(day.dataset.iso), -1));
      else if (e.key === 'PageDown') next = iso(addMonths(parseISO(day.dataset.iso), 1));
      if (!next) return;
      e.preventDefault();
      if (next < min) next = min;
      if (next > max) next = max;
      focusDay(next);
    });

    render();
    requestAnimationFrame(() => $(`.pk-day[data-iso="${focusISO}"]`, cal)?.focus({ preventScroll: true }));
  }

  /* ---------- Go ---------- */
  $$('.search select, .search input[type="date"], .bform select, .bform input[type="date"], .bk-edit select, .bk-edit input[type="date"], .trip-edit select, .trip-edit input[type="date"]').forEach(enhance);
})();
