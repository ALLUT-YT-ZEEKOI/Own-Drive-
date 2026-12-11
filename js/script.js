/* ==========================================================================
   OwnDrive · interactions
   Booking flow: Search (city, dates, times) → pick a car ("Rent now")
                 → confirm details → WhatsApp message to OwnDrive.
   Vanilla JS, no dependencies. Every effect respects prefers-reduced-motion.
   ========================================================================== */
(() => {
  'use strict';

  /* ---------- Contact details (edit here: applied site-wide) ----------
     NOTE: these are the placeholder details shown in the brand book.
     Replace with the real OwnDrive number and email before going live. */
  const CONTACT = {
    phoneDisplay: '+91 98470 12345',
    phoneE164: '+919847012345',
    whatsapp: '919847012345',
    email: 'hello@owndrive.in',
  };

  /* Booking hours offered in the time pickers */
  const HOURS = { open: 6, close: 22, stepMinutes: 30, defaultTime: '10:00' };

  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  let reduced = reduceMQ.matches;
  reduceMQ.addEventListener?.('change', (e) => { reduced = e.matches; });

  root.classList.add('js');

  /* ---------- Apply contact details ---------- */
  $$('[data-contact="tel"]').forEach((a) => { a.href = `tel:${CONTACT.phoneE164}`; });
  $$('[data-contact="wa"]').forEach((a) => { a.href = `https://wa.me/${CONTACT.whatsapp}`; });
  $$('[data-contact="wa-today"]').forEach((a) => {
    a.href = `https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent('Hi OwnDrive! I need a car today.')}`;
  });
  $$('[data-contact="mail"]').forEach((a) => { a.href = `mailto:${CONTACT.email}`; });
  $$('[data-contact-label="phone"]').forEach((el) => { el.textContent = CONTACT.phoneDisplay; });
  $$('[data-contact-label="email"]').forEach((el) => { el.textContent = CONTACT.email; });
  $$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

  /* ---------- Split headings into words for staggered reveals ---------- */
  function splitWords(el) {
    let index = 0;
    const walk = (node) => {
      Array.from(node.childNodes).forEach((child) => {
        if (child.nodeType === 3) {
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span');
            w.className = 'w';
            w.setAttribute('aria-hidden', 'true');
            const inner = document.createElement('span');
            inner.className = 'w__in';
            inner.style.setProperty('--wi', index++);
            inner.textContent = part;
            w.appendChild(inner);
            frag.appendChild(w);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1) {
          walk(child);
        }
      });
    };
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    walk(el);
  }
  $$('[data-split]').forEach(splitWords);

  /* ---------- Hero entrance ---------- */
  const markLoaded = () => {
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-loaded')));
    setTimeout(() => root.classList.add('is-loaded'), 250); // background tabs pause rAF
  };
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]).then(markLoaded);
  } else {
    window.addEventListener('load', markLoaded);
  }

  /* ---------- Reveal on scroll (IntersectionObserver) ---------- */
  const revealTargets = [...$$('[data-reveal]'), ...$$('[data-split]')];
  if ('IntersectionObserver' in window && !reduced) {
    const reveal = (el) => { el.classList.add('is-in'); io.unobserve(el); };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        // Reveal on entry, and anything already scrolled past (after a jump link)
        if (!entry.isIntersecting && entry.boundingClientRect.bottom >= 0) return;
        reveal(entry.target);
        // Items in a sideways-scrolling row (phone carousels) never cross the viewport
        // vertically on their own, so they reveal together with the first one.
        const row = entry.target.parentElement;
        if (row && row.scrollWidth > row.clientWidth + 1) {
          $$(':scope > [data-reveal]:not(.is-in)', row).forEach(reveal);
        }
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    revealTargets.forEach((el) => io.observe(el));
  } else {
    revealTargets.forEach((el) => el.classList.add('is-in'));
  }

  /* ---------- Smooth scrolling (Lenis, js/vendor/lenis.min.js) ----------
     Eased, inertial scrolling for mouse wheels and trackpads; anchor links glide.
     Touch screens keep native scrolling. Reduced motion: native scrolling, instant jumps.
     Pickers, the mobile menu and text areas scroll on their own (see `prevent`). */
  const header = $('[data-header]');
  const headerOffset = () => (header ? header.offsetHeight : 0) + 16;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const lenis = !reduced && typeof window.Lenis === 'function'
    ? new window.Lenis({
      lerp: 0.1,                 // lower = glidier, higher = snappier
      wheelMultiplier: 1.2,      // a little more travel per wheel notch
      smoothWheel: true,
      syncTouch: false,          // phones keep their own native momentum
      gestureOrientation: 'vertical',
      prevent: (node) => !!node.matches?.('.pk, [data-mmenu], textarea, select'),
    })
    : null;
  if (lenis) {
    const raf = (time) => { lenis.raf(time); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    window.odLenis = lenis; // pickers.js uses this to make room for a dropdown
  }

  // While the page scrolls itself (anchor links, "Rent now"), the header stays put
  let autoScrollUntil = 0;
  const smooth = {
    set locked(on) { if (lenis) { if (on) lenis.stop(); else lenis.start(); } },
    to(y) {
      y = clamp(y, 0, document.documentElement.scrollHeight - window.innerHeight);
      if (reduced) { autoScrollUntil = performance.now() + 300; window.scrollTo(0, y); return; }
      if (lenis) {
        const duration = clamp(Math.abs(y - window.scrollY) * 0.5, 500, 1400);
        autoScrollUntil = performance.now() + duration + 200;
        lenis.scrollTo(y, { duration: duration / 1000, easing: easeInOut });
      } else {
        autoScrollUntil = performance.now() + 1200;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }
    },
  };
  const scrollToEl = (el) => {
    if (!el) return;
    smooth.to(el === document.body ? 0 : el.getBoundingClientRect().top + window.scrollY - headerOffset());
  };

  // Anchor links (runs after any element-specific click handlers below)
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented) return;
    const id = a.getAttribute('href');
    const target = id === '#' || id === '#top' ? document.body : document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    closeMenu(false);
    scrollToEl(target);
    if (target !== document.body && !a.hasAttribute('data-pick-car')) {
      if (!target.hasAttribute('tabindex') && !/^(FORM|INPUT|SELECT|BUTTON)$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
    history.replaceState(null, '', id === '#top' ? location.pathname : id);
  });

  /* ---------- Header: shadow + hide on scroll down ---------- */
  let lastY = window.scrollY;
  const updateHeader = (y) => {
    if (!header) return;
    header.classList.toggle('is-scrolled', y > 12);
    if (root.classList.contains('menu-open') || performance.now() < autoScrollUntil) header.classList.remove('is-hidden');
    else if (y > lastY + 2 && y > 480) header.classList.add('is-hidden');
    else if (y < lastY - 2 || y < 480) header.classList.remove('is-hidden');
    lastY = y;
  };

  /* ---------- Mobile menu ---------- */
  const burger = $('[data-burger]');
  const mmenu = $('[data-mmenu]');
  if (mmenu) mmenu.inert = true;

  function openMenu() {
    root.classList.add('menu-open');
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', 'Close menu');
    mmenu.setAttribute('aria-hidden', 'false');
    mmenu.inert = false;
    smooth.locked = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('a', mmenu)?.focus({ preventScroll: true }), 350);
  }
  function closeMenu(returnFocus = true) {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Open menu');
    mmenu.setAttribute('aria-hidden', 'true');
    mmenu.inert = true;
    smooth.locked = false;
    document.body.style.overflow = '';
    if (returnFocus) burger.focus({ preventScroll: true });
  }
  burger?.addEventListener('click', () => (root.classList.contains('menu-open') ? closeMenu() : openMenu()));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
    if (e.key !== 'Tab' || !root.classList.contains('menu-open')) return;
    const focusables = [burger, ...$$('a, button', mmenu)];
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  window.addEventListener('resize', () => { if (window.innerWidth > 1024) closeMenu(false); });

  /* ---------- Active nav link ---------- */
  const navLinks = $$('.nav__link');
  if ('IntersectionObserver' in window) {
    const navIO = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        navLinks.forEach((l) => l.classList.toggle('is-current', l.getAttribute('href') === `#${entry.target.id}`));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    navLinks.map((l) => $(l.getAttribute('href'))).filter(Boolean).forEach((s) => navIO.observe(s));
  }

  /* ---------- Scroll-driven effects (one rAF loop) ---------- */
  const progressBar = $('.progress__bar');
  const parallaxEls = $$('[data-parallax]');
  const mbar = $('[data-mbar]');
  const searchEl = $('#search');
  const footer = $('.footer');
  let ticking = false;

  function onFrame() {
    ticking = false;
    const y = window.scrollY;
    const vh = window.innerHeight;
    const max = document.documentElement.scrollHeight - vh;

    updateHeader(y);
    if (progressBar) progressBar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;

    if (!reduced) {
      parallaxEls.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        const speed = parseFloat(el.dataset.parallax) || 0;
        el.style.transform = `translate3d(0, ${((r.top + r.height / 2 - vh / 2) * speed).toFixed(1)}px, 0)`;
      });
    }

    if (mbar && searchEl) {
      const pastSearch = searchEl.getBoundingClientRect().bottom < 0;
      const nearFooter = footer && footer.getBoundingClientRect().top < vh - 40;
      mbar.classList.toggle('is-visible', pastSearch && !nearFooter);
    }
  }
  const requestFrame = () => { if (!ticking) { ticking = true; requestAnimationFrame(onFrame); } };
  // With Lenis, update in the same frame it moves the page (no one-frame lag)
  if (lenis) lenis.on('scroll', onFrame);
  else window.addEventListener('scroll', requestFrame, { passive: true });
  window.addEventListener('resize', requestFrame);
  onFrame();

  /* ---------- Hero banner carousel ----------
     Autoplays (paused on hover, focus, hidden tab, off-screen, reduced motion),
     dots show progress, arrows + keyboard + swipe to navigate. */
  const banner = $('[data-banner]');
  if (banner) {
    const slides = $$('[data-slide]', banner);
    const dots = $$('[data-dot]', banner);
    const count = $('[data-count]', banner);
    const arts = $$('[data-slide-art]', banner); // the car on the orange stage, one per slide
    const DURATION = 6500;
    let index = 0;
    let timer = 0;
    const holds = new Set(); // reasons to pause: hover, focus, hidden, offscreen
    banner.style.setProperty('--dur', `${DURATION}ms`);

    const restartClock = () => {
      clearTimeout(timer);
      banner.classList.remove('is-ticking');
      void banner.offsetWidth; // restart the progress animation
      if (reduced || slides.length < 2) return;
      banner.classList.add('is-ticking');
      banner.classList.toggle('is-paused', holds.size > 0);
      if (!holds.size) timer = setTimeout(() => show(index + 1), DURATION);
    };
    const show = (i) => {
      index = (i + slides.length) % slides.length;
      slides.forEach((s, n) => {
        const on = n === index;
        s.classList.toggle('is-active', on);
        s.setAttribute('aria-hidden', String(!on));
        s.inert = !on;
      });
      dots.forEach((d, n) => {
        d.classList.toggle('is-active', n === index);
        d.setAttribute('aria-current', n === index ? 'true' : 'false');
      });
      // Outgoing car drives off to the right, the new one drives in from the left
      arts.forEach((a, n) => {
        const was = a.classList.contains('is-active');
        a.classList.toggle('is-active', n === index);
        if (was && n !== index) {
          a.classList.add('is-out');
          setTimeout(() => a.classList.remove('is-out'), 900);
        }
      });
      if (count) count.textContent = String(index + 1).padStart(2, '0');
      banner.dispatchEvent(new CustomEvent('od:slide', { detail: index }));
      restartClock();
    };
    const hold = (reason, on) => {
      const had = holds.size;
      if (on) holds.add(reason); else holds.delete(reason);
      if (!had && holds.size) { clearTimeout(timer); banner.classList.add('is-paused'); }
      if (had && !holds.size) restartClock();
    };

    dots.forEach((d) => d.addEventListener('click', () => show(+d.dataset.dot)));
    $('[data-prev]', banner)?.addEventListener('click', () => show(index - 1));
    $('[data-next]', banner)?.addEventListener('click', () => show(index + 1));
    banner.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') show(index - 1);
      if (e.key === 'ArrowRight') show(index + 1);
    });
    if (finePointer) {
      banner.addEventListener('pointerenter', () => hold('hover', true));
      banner.addEventListener('pointerleave', () => hold('hover', false));
    }
    banner.addEventListener('focusin', () => hold('focus', true));
    banner.addEventListener('focusout', (e) => { if (!banner.contains(e.relatedTarget)) hold('focus', false); });
    document.addEventListener('visibilitychange', () => hold('hidden', document.hidden));
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([en]) => hold('offscreen', !en.isIntersecting), { threshold: 0.15 }).observe(banner);
    }

    // Swipe on touch screens
    let sx = 0;
    let sy = 0;
    banner.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    banner.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
    }, { passive: true });

    show(0);
  }

  /* ---------- How it works: scroll timeline ----------
     The rail fills as the section scrolls through the viewport (eased, so it
     glides rather than jumps). Each step lights up when the fill reaches its
     node; earlier steps then show a tick. Horizontal on desktop, vertical on phones. */
  const drive = $('[data-drive]');
  if (drive) {
    const steps = $$('[data-step]', drive);
    const nodes = steps.map((st) => $('.tstep__node', st));
    const vertical = window.matchMedia('(max-width: 720px)');
    let at = []; // each node's position along the rail, 0..1
    let target = 0;
    let p = -1;
    let raf = 0;

    const measure = () => {
      const box = drive.getBoundingClientRect();
      const c = nodes.map((n) => {
        const r = n.getBoundingClientRect();
        return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
      });
      const first = c[0];
      const last = c[c.length - 1];
      const len = vertical.matches ? last.y - first.y : last.x - first.x;
      drive.style.setProperty('--rx', `${first.x}px`);
      drive.style.setProperty('--ry', `${first.y}px`);
      drive.style.setProperty('--rl', `${Math.max(len, 0)}px`);
      at = c.map((pt) => (len > 0 ? (vertical.matches ? pt.y - first.y : pt.x - first.x) / len : 0));
    };

    const paint = (v) => {
      p = v;
      drive.style.setProperty('--p', v.toFixed(4));
      drive.style.setProperty('--head', v > 0.005 && v < 0.995 ? '1' : '0');
      const lit = at.map((a) => v >= a - 0.002);
      steps.forEach((st, i) => {
        st.classList.toggle('is-on', lit[i]);
        st.classList.toggle('is-done', lit[i] && !!lit[i + 1]);
      });
    };

    // Starts when the rail reaches 80% down the screen and is done about half a screen later
    const readTarget = () => {
      const vh = window.innerHeight;
      const r = drive.getBoundingClientRect();
      const startY = vertical.matches ? r.top + 60 : r.top;
      const span = vertical.matches ? Math.max(r.height * 0.75, vh * 0.35) : vh * 0.45;
      target = Math.min(1, Math.max(0, (vh * 0.8 - startY) / span));
    };

    // Time-based easing: settles in about half a second whatever the frame rate
    let last = 0;
    const tick = (now) => {
      raf = 0;
      const dt = last ? Math.min(now - last, 100) : 16;
      last = now;
      const k = 1 - Math.exp(-dt / 140);
      const next = Math.abs(target - p) < 0.002 ? target : p + (target - p) * k;
      paint(next);
      if (next !== target) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    const onScroll = () => {
      readTarget();
      if (reduceMQ.matches) { paint(target > 0 ? 1 : 0); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    };

    measure();
    paint(0);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => { measure(); paint(Math.max(p, 0)); onScroll(); });
    window.addEventListener('load', () => { measure(); onScroll(); });
  }

  /* ---------- Special offers carousel ----------
     Native scroll-snap track; arrows step one card and disable at the ends.
     Code chips copy the coupon to the clipboard. */
  const offerTrack = $('[data-offers-track]');
  if (offerTrack) {
    const prev = $('[data-offers-prev]');
    const next = $('[data-offers-next]');
    const step = () => {
      const card = offerTrack.firstElementChild;
      const gap = parseFloat(getComputedStyle(offerTrack).columnGap) || 0;
      return card ? card.getBoundingClientRect().width + gap : offerTrack.clientWidth;
    };
    const syncArrows = () => {
      const max = offerTrack.scrollWidth - offerTrack.clientWidth - 2;
      if (prev) prev.disabled = offerTrack.scrollLeft <= 2;
      if (next) next.disabled = offerTrack.scrollLeft >= max;
    };
    prev?.addEventListener('click', () => offerTrack.scrollBy({ left: -step(), behavior: reduced ? 'auto' : 'smooth' }));
    next?.addEventListener('click', () => offerTrack.scrollBy({ left: step(), behavior: reduced ? 'auto' : 'smooth' }));
    offerTrack.addEventListener('scroll', syncArrows, { passive: true });
    window.addEventListener('resize', syncArrows);
    syncArrows();

    $$('[data-copy]', offerTrack).forEach((btn) => {
      const label = btn.querySelector('span');
      btn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(btn.dataset.copy); } catch { return; }
        btn.classList.add('is-copied');
        if (label) label.textContent = 'Copied';
        setTimeout(() => { btn.classList.remove('is-copied'); if (label) label.textContent = 'Code'; }, 1800);
      });
    });
  }

  /* ---------- Magnetic buttons ---------- */
  if (finePointer) {
    $$('[data-magnetic]').forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        if (reduced) return;
        const r = btn.getBoundingClientRect();
        btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.16}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`;
      });
      btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
    });
  }

  /* ---------- Who it's for: expanding cards ---------- */
  const whoCards = $$('[data-who-card]');
  const activateWho = (card) => whoCards.forEach((c) => c.classList.toggle('is-active', c === card));
  whoCards.forEach((card) => {
    card.addEventListener('mouseenter', () => { if (window.innerWidth > 1024 && !root.classList.contains('lenis-scrolling')) activateWho(card); });
    card.addEventListener('focusin', () => activateWho(card));
    card.addEventListener('click', () => activateWho(card));
  });

  /* ---------- Accordion ---------- */
  $$('[data-accordion]').forEach((acc) => {
    $$('.acc__btn', acc).forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = btn.closest('.acc');
        const open = !item.classList.contains('is-open');
        $$('.acc', acc).forEach((other) => {
          other.classList.remove('is-open');
          $('.acc__btn', other).setAttribute('aria-expanded', 'false');
        });
        item.classList.toggle('is-open', open);
        btn.setAttribute('aria-expanded', String(open));
      });
    });
  });

  /* ==========================================================================
     BOOKING FLOW
     ========================================================================== */
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const parseISO = (v) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = new Date();
  const todayISO = iso(today);

  const timeLabel = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${pad(m)}\u00a0${h < 12 ? 'AM' : 'PM'}`;
  };
  const dateLabel = (v) => (v ? parseISO(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
  const dateLabelLong = (v) => (v ? parseISO(v).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '');

  // Fill every time picker
  $$('[data-times]').forEach((sel) => {
    for (let mins = HOURS.open * 60; mins <= HOURS.close * 60; mins += HOURS.stepMinutes) {
      const v = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
      sel.add(new Option(timeLabel(v), v, false, v === HOURS.defaultTime));
    }
  });

  // Date minimums + keep "return" on or after "pick-up" in every form
  $$('form').forEach((form) => {
    const from = $('[data-date-from]', form);
    const to = $('[data-date-to]', form);
    if (!from || !to) return;
    from.min = todayISO;
    to.min = todayISO;
    from.addEventListener('change', () => {
      to.min = from.value || todayISO;
      if (from.value && (!to.value || to.value < from.value)) to.value = iso(addDays(parseISO(from.value), 1));
    });
  });

  const search = $('[data-search]');
  const bform = $('[data-bform]');
  const tripBar = $('[data-trip]');
  const tripText = $('[data-trip-text]');
  const trip = {}; // the current search, shared by fleet + confirm form

  const setValue = (form, name, value) => {
    const el = form?.elements[name];
    if (!el || value == null) return;
    el.value = value;
    form.dispatchEvent(new Event('od:sync'));
  };

  /* --- Search widget --- */
  if (search) {
    const f = search.elements;
    // Sensible defaults: tomorrow 10:00 → day after 10:00
    f.from.value = iso(addDays(today, 1));
    f.to.value = iso(addDays(today, 2));
    f.to.min = f.from.value;

    const sameCity = $('[data-same-city]', search);
    const syncDrop = () => {
      f.drop.disabled = sameCity.checked;
      if (sameCity.checked) f.drop.value = f.city.value;
      search.classList.toggle('is-oneway', !sameCity.checked);
    };
    sameCity.addEventListener('change', () => {
      if (!sameCity.checked && f.drop.value === f.city.value) {
        f.drop.value = Array.from(f.drop.options).find((o) => o.value !== f.city.value)?.value || f.drop.value;
      }
      syncDrop();
      if (!sameCity.checked) f.drop.focus();
    });
    f.city.addEventListener('change', syncDrop);
    syncDrop();

    $('[data-swap]', search)?.addEventListener('click', () => {
      if (sameCity.checked) { sameCity.checked = false; }
      const a = f.city.value;
      f.city.value = f.drop.value === a ? (Array.from(f.city.options).find((o) => o.value !== a)?.value || a) : f.drop.value;
      f.drop.value = a;
      syncDrop();
    });

    const err = $('[data-search-err]', search);
    search.addEventListener('submit', (e) => {
      e.preventDefault();
      const start = new Date(`${f.from.value}T${f.fromTime.value}`);
      const end = new Date(`${f.to.value}T${f.toTime.value}`);
      let msg = '';
      if (!f.from.value || !f.to.value) msg = 'Pick your pick-up and return dates.';
      else if (f.from.value < todayISO) msg = 'Pick-up date has already passed.';
      else if (end <= start) msg = 'Return needs to be after pick-up.';
      err.textContent = msg;
      if (msg) return;

      Object.assign(trip, {
        city: f.city.value,
        drop: sameCity.checked ? f.city.value : f.drop.value,
        from: f.from.value, fromTime: f.fromTime.value,
        to: f.to.value, toTime: f.toTime.value,
        type: f.carType?.value || 'any',
      });
      location.href = `cars.html?${tripParams()}`;
    });
  }

  const TRIP_KEYS = ['city', 'drop', 'from', 'fromTime', 'to', 'toTime'];
  const tripParams = (extra = {}) => new URLSearchParams({ ...Object.fromEntries(TRIP_KEYS.map((k) => [k, trip[k] || ''])), ...extra }).toString();

  // A trip passed in the URL (from the search, or back from the cars page)
  const params = new URLSearchParams(location.search);
  if (params.get('city') && params.get('from') && params.get('to')) {
    TRIP_KEYS.forEach((k) => { trip[k] = params.get(k) || ''; });
    if (!trip.drop) trip.drop = trip.city;
    trip.type = 'any';
  }

  /* --- Cars page: list the cars for the searched trip --- */
  const results = $('[data-results]');
  if (results && !trip.city) location.replace('index.html#search');
  else if (results) {
    showTrip();
    const cards = $$('.car', results);
    $('[data-results-count]', results).textContent = `${cards.length} car${cards.length === 1 ? '' : 's'} available`;
    const refreshLinks = () => $$('[data-pick-car]', results).forEach((a) => { a.href = `book.html?${tripParams({ car: a.dataset.pickCar })}`; });
    refreshLinks();

    // "Change" edits the trip here instead of leaving the page
    const editBtn = $('[data-trip-edit]', results);
    const editForm = $('[data-trip-edit-form]', results);
    if (editBtn && editForm) {
      const ef = editForm.elements;
      const editErr = $('[data-trip-edit-err]', editForm);
      const setOpen = (on) => {
        editForm.hidden = !on;
        editBtn.setAttribute('aria-expanded', String(on));
      };
      editBtn.addEventListener('click', () => {
        if (!editForm.hidden) { setOpen(false); return; }
        ef.city.value = trip.city;
        ef.drop.value = trip.drop;
        ef.from.value = trip.from;
        ef.to.min = trip.from || todayISO;
        ef.to.value = trip.to;
        ef.fromTime.value = trip.fromTime;
        ef.toTime.value = trip.toTime;
        editErr.textContent = '';
        setOpen(true);
        editForm.querySelector('.pk-btn')?.focus();
      });
      $('[data-trip-edit-cancel]', editForm).addEventListener('click', () => { setOpen(false); editBtn.focus(); });
      document.addEventListener('pointerdown', (ev) => {
        if (editForm.hidden || editForm.contains(ev.target) || editBtn.contains(ev.target) || ev.target.closest('.pk, .pk-backdrop')) return;
        setOpen(false);
      });
      editForm.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && !document.querySelector('.pk')) { setOpen(false); editBtn.focus(); }
      });
      editForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const start = new Date(`${ef.from.value}T${ef.fromTime.value}`);
        const end = new Date(`${ef.to.value}T${ef.toTime.value}`);
        let msg = '';
        if (!ef.from.value || !ef.to.value) msg = 'Pick your pick-up and return dates.';
        else if (ef.from.value < todayISO) msg = 'Pick-up date has already passed.';
        else if (end <= start) msg = 'Return needs to be after pick-up.';
        editErr.textContent = msg;
        if (msg) return;
        Object.assign(trip, {
          city: ef.city.value, drop: ef.drop.value,
          from: ef.from.value, fromTime: ef.fromTime.value,
          to: ef.to.value, toTime: ef.toTime.value,
        });
        showTrip();
        refreshLinks();
        history.replaceState(null, '', `cars.html?${tripParams()}`);
        setOpen(false);
        editBtn.focus();
      });
    }
  }

  const CAR_TYPES = { any: 'Any car', hatchback: 'Hatchback', suv: 'SUV', mpv: '7-seater' };

  function showTrip() {
    if (!tripBar || !trip.city) return;
    const route = trip.city === trip.drop ? trip.city : `${trip.city} → ${trip.drop}`;
    const days = Math.max(1, Math.ceil((new Date(`${trip.to}T${trip.toTime}`) - new Date(`${trip.from}T${trip.fromTime}`)) / 86400000));
    const type = trip.type && trip.type !== 'any' ? ` · ${CAR_TYPES[trip.type]}` : '';
    tripText.textContent = `${route} · ${dateLabel(trip.from)}, ${timeLabel(trip.fromTime)} → ${dateLabel(trip.to)}, ${timeLabel(trip.toTime)} · ${days} day${days > 1 ? 's' : ''}${type}`;
    tripBar.hidden = false;
  }

  function applyTripToBooking() {
    if (!bform || !trip.city) return;
    ['city', 'drop', 'from', 'fromTime', 'to', 'toTime'].forEach((k) => setValue(bform, k, trip[k]));
    bform.elements.to.min = trip.from;
    const days = (parseISO(trip.to) - parseISO(trip.from)) / 86400000;
    setValue(bform, 'plan', days >= 20 ? 'Month-long (NRI)' : days >= 2 ? 'Weekend' : 'A day or two');
    const carForType = { suv: 'Seltos', mpv: 'Ertiga' }[trip.type];
    if (carForType) setValue(bform, 'car', carForType);
  }

  /* --- Plans: pre-set sensible dates, then go to the search --- */
  // The dates each plan fills in
  const planRange = (plan) => {
    let start = addDays(today, 1);
    let len = 1;
    if (plan === 'Weekend') {
      const toSat = (6 - today.getDay() + 7) % 7 || 7;
      start = addDays(today, toSat);
      len = 2;
    } else if (plan === 'Month-long (NRI)') {
      len = 30;
    }
    return { start, len, end: addDays(start, len) };
  };

  $$('[data-pick-plan]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!search) return;
      const f = search.elements;
      const plan = btn.dataset.pickPlan;
      const { start, end } = planRange(plan);
      f.from.value = iso(start);
      f.to.value = iso(end);
      f.to.min = f.from.value;
      setValue(bform, 'plan', plan);
    });
  });

  /* --- Location cards: choose the city in the search --- */
  $$('[data-pick-city]').forEach((link) => {
    link.addEventListener('click', () => {
      if (!search) return;
      search.elements.city.value = link.dataset.pickCity;
      search.elements.city.dispatchEvent(new Event('change'));
    });
  });

  /* --- Fleet: "Rent now" → confirm form with car + trip filled in --- */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-car]');
    if (!btn) return;
    if (!trip.city && search) {
      // No search yet: carry over whatever is in the widget
      const f = search.elements;
      Object.assign(trip, {
        city: f.city.value, drop: f.drop.disabled ? f.city.value : f.drop.value,
        from: f.from.value, fromTime: f.fromTime.value, to: f.to.value, toTime: f.toTime.value,
      });
      applyTripToBooking();
    }
    setValue(bform, 'car', btn.dataset.pickCar);
    // Trip and car are filled in: jump the confirm form to its last step
    bform?.dispatchEvent(new CustomEvent('od:goto', { detail: 3 }));
    setTimeout(() => $('#bf-name')?.focus({ preventScroll: true }), reduced ? 0 : 1000);
  });

  /* --- Confirm form → WhatsApp --- */
  if (bform) {
    const f = bform.elements;
    if (!f.from.value) { f.from.value = iso(addDays(today, 1)); f.to.value = iso(addDays(today, 2)); }

    const showError = (input, msg) => {
      const field = input.closest('.field');
      field.classList.toggle('has-error', !!msg);
      const err = $('.field__err', field);
      if (err) err.textContent = msg || '';
      input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    };
    // Checks per step: [input, error message or '']
    const checks = {
      1: () => {
        let toMsg = f.to.value ? '' : 'Pick a return date.';
        if (!toMsg && new Date(`${f.to.value}T${f.toTime.value}`) <= new Date(`${f.from.value}T${f.fromTime.value}`)) toMsg = 'Return needs to be after pick-up.';
        return [[f.from, f.from.value ? '' : 'Pick a pick-up date.'], [f.to, toMsg]];
      },
      3: () => [
        [f.name, f.name.value.trim() ? '' : 'Tell us your name.'],
        [f.phone, f.phone.value.replace(/\D/g, '').length >= 8 ? '' : 'Add a phone number we can reach.'],
      ],
    };
    const validateStep = (s) => {
      let firstBad = null;
      (checks[s] ? checks[s]() : []).forEach(([input, msg]) => { showError(input, msg); if (msg && !firstBad) firstBad = input; });
      return firstBad;
    };
    const stepOf = (el) => Number(el.closest('[data-step]')?.dataset.step || 1);

    // One step at a time
    const STEPS = 3;
    const NEXT_LABELS = { 1: 'Next: Car & plan', 2: 'Next: About you' };
    const panels = $$('[data-step]', bform);
    const tabs = $$('[data-goto]', bform);
    const bar = $('[data-step-bar]', bform);
    const prevBtn = $('[data-step-prev]', bform);
    const nextBtn = $('[data-step-next]', bform);
    const sendBtn = $('.bform__send', bform);
    let step = 1;
    const goStep = (n, { focus = true } = {}) => {
      step = Math.min(Math.max(n, 1), STEPS);
      panels.forEach((p) => {
        const on = Number(p.dataset.step) === step;
        p.classList.toggle('is-active', on);
        p.toggleAttribute('inert', !on);
        p.setAttribute('aria-hidden', on ? 'false' : 'true');
      });
      tabs.forEach((t) => {
        const s = Number(t.dataset.goto);
        t.classList.toggle('is-done', s < step);
        if (s === step) t.setAttribute('aria-current', 'step'); else t.removeAttribute('aria-current');
      });
      if (bar) bar.style.transform = `scaleX(${step / STEPS})`;
      prevBtn.classList.toggle('is-off', step === 1);
      nextBtn.hidden = step === STEPS;
      sendBtn.hidden = step !== STEPS;
      $('[data-next-label]', nextBtn).textContent = NEXT_LABELS[step] || '';
      if (focus) {
        $('.bpanel.is-active .bpanel__title', bform)?.focus({ preventScroll: true });
        if (bform.getBoundingClientRect().top < 0) scrollToEl(bform);
      }
    };
    // Moving forward checks every step on the way
    const tryStep = (n) => {
      for (let s = step; s < n; s += 1) {
        const bad = validateStep(s);
        if (bad) { goStep(s); bad.focus(); return; }
      }
      goStep(n);
    };
    tabs.forEach((t) => t.addEventListener('click', () => tryStep(Number(t.dataset.goto))));
    nextBtn.addEventListener('click', () => tryStep(step + 1));
    prevBtn.addEventListener('click', () => goStep(step - 1));
    bform.addEventListener('od:goto', (e) => goStep(e.detail, { focus: false }));
    goStep(1, { focus: false });
    // Live booking pass (sits beside the form) + recap above the send button
    const put = (k, v) => $$(`[data-sum="${k}"]`).forEach((el) => { el.textContent = v; });
    // Non-breaking inside "12 Dec" and "10:00 AM", so a narrow pass wraps only at the dot
    const when = (d, t) => (d ? `${dateLabel(d).replace(/ /g, '\u00a0')} · ${timeLabel(t)}` : 'Pick a date');
    const syncSummary = () => {
      put('city', f.city.value);
      put('drop', f.drop.value);
      put('fromWhen', when(f.from.value, f.fromTime.value));
      put('toWhen', when(f.to.value, f.toTime.value));
      const ms = new Date(`${f.to.value}T${f.toTime.value}`) - new Date(`${f.from.value}T${f.fromTime.value}`);
      const days = Math.max(1, Math.ceil(ms / 86400000));
      const dayText = Number.isFinite(ms) && ms > 0 ? `${days} day${days > 1 ? 's' : ''}` : '-';
      put('days', dayText);
      put('car', f.car.value || 'Any car');
      put('plan', (f.plan.value || '').replace(' (NRI)', ''));
      const name = f.name.value.trim();
      put('name', name || 'Your name');
      $$('[data-sum="name"]').forEach((el) => el.classList.toggle('is-empty', !name));
      put('recap', `${f.city.value} → ${f.drop.value} · ${dayText} · ${f.car.value || 'Any car'}`);
    };
    ['input', 'change', 'od:sync'].forEach((ev) => bform.addEventListener(ev, syncSummary));
    syncSummary();

    $$('input', bform).forEach((input) => {
      input.addEventListener('input', () => { if (input.closest('.field')?.classList.contains('has-error')) validateStep(stepOf(input)); });
    });

    bform.addEventListener('submit', (e) => {
      e.preventDefault();
      // Enter on an earlier step just moves on
      if (step < STEPS) { tryStep(step + 1); return; }
      for (let s = 1; s <= STEPS; s += 1) {
        const bad = validateStep(s);
        if (bad) { goStep(s); bad.focus(); return; }
      }
      const lines = [
        'Hi OwnDrive! I would like to book a car.',
        '',
        `Name: ${f.name.value.trim()}`,
        `Phone: ${f.phone.value.trim()}`,
        `Pick-up: ${f.city.value}, ${dateLabelLong(f.from.value)} at ${timeLabel(f.fromTime.value)}`,
        `Drop-off: ${f.drop.value}, ${dateLabelLong(f.to.value)} at ${timeLabel(f.toTime.value)}`,
        `Car: ${f.car.value || 'Any car is fine'}`,
        `Plan: ${f.plan.value}`,
      ];
      const notes = f.notes.value.trim();
      if (notes) lines.push(`Notes: ${notes}`);
      window.open(`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank', 'noopener');
      const done = $('[data-bform-done]', bform);
      if (done) {
        done.hidden = false;
        done.setAttribute('tabindex', '-1');
        done.focus({ preventScroll: true });
      }
    });
  }

  /* --- Back from the cars page: trip + car filled in, straight to the last step --- */
  if (trip.city && !results) {
    if (search) {
      ['city', 'drop', 'from', 'fromTime', 'to', 'toTime'].forEach((k) => { if (trip[k]) search.elements[k].value = trip[k]; });
      const sameCity = $('[data-same-city]', search);
      sameCity.checked = trip.city === trip.drop;
      sameCity.dispatchEvent(new Event('change'));
    }
    applyTripToBooking();
    showTrip();
    const car = params.get('car');
    if (car && bform) {
      setValue(bform, 'car', car);
      bform.dispatchEvent(new CustomEvent('od:goto', { detail: 3 }));
      window.addEventListener('load', () => {
        scrollToEl($('#book'));
        setTimeout(() => $('#bf-name')?.focus({ preventScroll: true }), reduced ? 0 : 1000);
      });
    }
  }
})();
