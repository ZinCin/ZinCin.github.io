(() => {
  'use strict';

  const CONFIG = Object.freeze({
    latitude: 56.1439,
    longitude: 47.2489,
    weatherRefreshMs: 15 * 60 * 1000,
    pingRefreshMs: 5000,
    discord: 'ZinCin', // ник в Discord, копируется по клику
    volume: .7,
    crossfade: 1.8, // секунды плавного перехода между треками
  });
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (rate, dt) => (reduced ? 1 : 1 - Math.exp(-rate * dt));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const startedAt = performance.now();
  const cache = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* unavailable */ } },
  };
  const setText = (id, v) => { const n = document.getElementById(id); if (n && n.textContent !== v) n.textContent = v; };
  function loop(step) {
    let last = performance.now();
    const run = (now) => { const dt = clamp((now - last) / 1000, .001, .05); last = now; step(dt, now); requestAnimationFrame(run); };
    requestAnimationFrame(run);
  }
  function springEasing(zeta) {
    const w = 7.6 / zeta, wd = w * Math.sqrt(1 - zeta * zeta);
    const points = Array.from({ length: 90 }, (_, i) => {
      const t = i / 90;
      return (1 - Math.exp(-zeta * w * t) * (Math.cos(wd * t) + (zeta * w / wd) * Math.sin(wd * t))).toFixed(5);
    });
    const value = `linear(${points.join(',')},1)`;
    return CSS.supports('animation-timing-function', value) ? value : 'cubic-bezier(.2,.9,.25,1.05)';
  }

  /* ---------- clock ---------- */
  function initClock() {
    const root = $('#time');
    const dateElement = $('#date');
    if (!root || !dateElement) return;

    const digits = [];
    const createSlot = (parent, className = '') => {
      const slot = document.createElement('span');
      slot.className = `slot${className ? ` ${className}` : ''}`;
      parent.append(slot);
      return slot;
    };
    const createColon = (parent) => {
      const slot = createSlot(parent, 'colon');
      slot.textContent = ':';
    };

    const hourMinute = document.createElement('span');
    hourMinute.className = 'hm';
    root.append(hourMinute);
    digits.push(createSlot(hourMinute), createSlot(hourMinute));
    createColon(hourMinute);
    digits.push(createSlot(hourMinute), createSlot(hourMinute));
    createColon(hourMinute);
    digits.push(createSlot(hourMinute), createSlot(hourMinute));

    function setDigit(slot, value) {
      if (slot.dataset.value === value) return;
      const firstRender = slot.dataset.value === undefined;
      slot.dataset.value = value;
      const oldDigit = slot.querySelector('.dg:not(.out)');
      if (oldDigit) {
        oldDigit.classList.add('out');
        oldDigit.addEventListener('animationend', () => oldDigit.remove(), { once: true });
        window.setTimeout(() => oldDigit.remove(), 650);
      }
      const next = document.createElement('span');
      next.className = `dg${firstRender || reduced ? '' : ' in'}`;
      next.textContent = value;
      slot.append(next);
    }

    const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const dateFormatter = new Intl.DateTimeFormat('en-US', {
      weekday: 'short', day: 'numeric', month: 'short',
    });
    let lastDate = '';
    function tick() {
      const now = new Date();
      const formatted = timeFormatter.format(now);
      const numeric = formatted.replace(/\D/g, '');
      digits.forEach((slot, i) => setDigit(slot, numeric[i] || '0'));
      const date = dateFormatter.format(now);
      if (date !== lastDate) {
        dateElement.textContent = date;
        lastDate = date;
      }
      root.setAttribute('aria-label', formatted);
      window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    }
    tick();
  }

  /* ---------- hero text, caret and the inverting lens ---------- */
  function initHero() {
    const hero = $('#hero'), base = $('#hero-base'), caret = $('#caret');
    const split = (node, counter) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType !== 3) { split(child, counter); return; }
        const frag = document.createDocumentFragment();
        child.textContent.split(/( )/).filter(Boolean).forEach((part) => {
          const word = document.createElement('span');
          if (part !== ' ') word.className = 'word';
          [...part].forEach((c) => {
            const s = document.createElement('span');
            s.className = 'ch'; s.textContent = c; s.style.setProperty('--i', counter.i++);
            word.append(s);
          });
          if (part === ' ') frag.append(word.firstChild); else frag.append(word);
        });
        child.replaceWith(frag);
      });
    };
    split($('h1', base), { i: 0 }); split($('#sub'), { i: 0 });
    $$('h1 .ch', base).forEach((c) => c.classList.add('in'));
    $$('#sub .ch', base).forEach((c) => c.classList.add('pending'));

    const lens = document.createElement('div');
    lens.className = 'hero-lens'; lens.setAttribute('aria-hidden', 'true');
    const copy = base.cloneNode(true);
    copy.removeAttribute('id'); $$('[id]', copy).forEach((n) => n.removeAttribute('id'));
    lens.append(copy); hero.append(lens);

    const chars = $$('#sub .ch', base), copies = $$('p .ch', copy);
    let typed = 0, typing = true;
    const reveal = (i) => [chars[i], copies[i]].forEach((c) => { c.classList.remove('pending'); c.classList.add('in'); });
    (async () => {
      if (!reduced) await sleep(1100);
      while (typed < chars.length) {
        reveal(typed);
        const c = chars[typed].textContent;
        typed++;
        if (!reduced) await sleep(c === ',' ? 270 : 38 + Math.random() * 42);
      }
      await sleep(reduced ? 0 : 450);
      typing = false; // only now may the caret leave the typed text
    })();

    const pointer = { x: -999, y: -999, touch: false, inside: false, target: null };
    let touchTimer = 0;
    function track(e) {
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
      pointer.touch = e.pointerType === 'touch';
      pointer.target = e.target instanceof Element ? e.target : null;
    }
    document.addEventListener('pointermove', track, { passive: true });
    document.addEventListener('pointerdown', (e) => {
      track(e); clearTimeout(touchTimer);
      if (pointer.touch) touchTimer = setTimeout(() => { pointer.inside = false; }, 1600);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { pointer.inside = false; });

    // layout position of a character, ignoring its entrance animation
    let measured = null, measuredAt = -1e9;
    function baseBox() {
      // asking for this on every frame would force the browser to recalculate styles each time
      const now = performance.now();
      if (!measured || now - measuredAt > 400) { measured = base.getBoundingClientRect(); measuredAt = now; }
      return measured;
    }
    function charBox(ch) {
      const b = baseBox();
      let x = 0, y = 0;
      for (let n = ch; n && n !== hero; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      return { left: b.left + x, top: b.top + y, width: ch.offsetWidth, height: ch.offsetHeight };
    }
    // the lens grabs a letter only up close and lets go noticeably farther away, so it never flickers on the edge
    function nearest(el, holding) {
      const { x, y } = pointer;
      let best = null, score = Infinity;
      for (const ch of el.chars || (el.chars = $$('.ch', el))) {
        if (typing) break;
        const r = charBox(ch);
        const dy = y < r.top ? r.top - y : y > r.top + r.height ? y - r.top - r.height : 0;
        const dx = Math.abs(x - (r.left + r.width / 2));
        const s = dy * 1000 + dx;
        if (s < score) { score = s; best = { r, dy, dx }; }
      }
      if (!best || best.dy > (holding ? 30 : 5) || best.dx > best.r.width / 2 + (holding ? 54 : 18)) return null;
      const { r } = best, size = el.size || (el.size = parseFloat(getComputedStyle(el).fontSize));
      return {
        x: x > r.left + r.width / 2 ? r.left + r.width : r.left,
        y: r.top + r.height * .12, h: r.height * .76,
        radius: el.tagName === 'H1' ? size * .5 : size * .8,
      };
    }
    function home() {
      const r = charBox(chars[Math.max(0, typed - 1)]);
      return { x: r.left + (typed ? r.width + 4 : 0), y: r.top + r.height * .12, h: r.height * .76 };
    }
    let held = null;
    function destination() {
      if (typing || !pointer.inside || !pointer.target) { held = null; return home(); }
      const text = pointer.target.closest('#hero-base h1, #hero-base p');
      if (text && text !== held) {
        const grabbed = nearest(text, false);
        if (grabbed) { held = text; return grabbed; }
      }
      if (held && !pointer.target.closest('.menu-btn, .pop, .sys, .bar')) {
        const kept = nearest(held, true);
        if (kept) return kept;
      }
      held = null;
      const button = pointer.target.closest('.menu-btn');
      if (button && !pointer.touch) {
        // measured from layout, so the gap is the same on every button
        const menu = button.parentElement.getBoundingClientRect();
        return { x: menu.left + button.offsetLeft - 18, y: menu.top + button.offsetTop + 13, h: button.offsetHeight - 26 };
      }
      return home();
    }

    window.addEventListener('resize', () => { measured = null; $$('h1, p', base).forEach((el) => { el.size = 0; }); });
    let head = null, speed = 0, morph = 0, radius = 20, painted = '';
    const lensAt = { x: 0, y: 0 };
    loop((dt) => {
      const t = destination();
      if (!head) head = { x: t.x, y: t.y, h: t.h };
      const before = head.x;
      const k = ease(typing ? 24 : 15, dt);
      head.x = lerp(head.x, t.x, k); head.y = lerp(head.y, t.y, k); head.h = lerp(head.h, t.h, k);
      const velocity = reduced ? 0 : (head.x - before) / dt;
      speed = lerp(speed, velocity, ease(22, dt));
      // moving sideways squashes the caret a little and widens it, within tight limits
      const squash = clamp(Math.abs(speed) / (typing ? 600 : 1500), 0, 1);
      const width = 3 + 8 * squash;
      const height = head.h * (1 - .28 * squash);
      const shape = { x: head.x + 1.5 - width / 2, y: head.y + (head.h - height) / 2, w: width, h: height };

      const wantLens = Boolean(t.radius);
      if (wantLens) radius = lerp(radius, t.radius, ease(12, dt));
      if (wantLens && morph < .02) { lensAt.x = head.x; lensAt.y = head.y + head.h / 2; }
      morph = lerp(morph, wantLens ? 1 : 0, ease(wantLens ? 11 : 14, dt));
      const goal = wantLens ? { x: pointer.x, y: pointer.y } : { x: head.x + 1.5, y: head.y + head.h / 2 };
      const oldX = lensAt.x;
      lensAt.x = lerp(lensAt.x, goal.x, ease(20, dt)); lensAt.y = lerp(lensAt.y, goal.y, ease(20, dt));
      const stretch = reduced ? 0 : clamp(Math.abs(lensAt.x - oldX) / dt / 1500, 0, 1);

      const active = morph > .015;
      // nothing moved: leave the DOM alone
      const state = [shape.x, shape.y, shape.w, shape.h, morph, lensAt.x, lensAt.y, radius].map((v) => v.toFixed(1)).join() + typing + wantLens;
      if (state === painted) return;
      painted = state;
      document.body.classList.toggle('lensing', wantLens && !pointer.touch);
      lens.style.visibility = active ? 'visible' : 'hidden';
      caret.style.visibility = active ? 'hidden' : 'visible';
      if (active) {
        // one shape: the caret itself swells into the circle
        const rw = radius * 2 * (1 + .42 * stretch), rh = radius * 2 * (1 - .34 * stretch);
        const w = lerp(shape.w, rw, morph), h = lerp(shape.h, rh, morph);
        const cx = lerp(shape.x + shape.w / 2, lensAt.x, morph), cy = lerp(shape.y + shape.h / 2, lensAt.y, morph);
        const b = base.getBoundingClientRect();
        const left = cx - w / 2 - b.left, top = cy - h / 2 - b.top;
        lens.style.clipPath = `inset(${top}px ${b.width - left - w}px ${b.height - top - h}px ${left}px round ${w / 2}px / ${h / 2}px)`;
      }
      const moving = Math.abs(t.x - head.x) > 1 || Math.abs(t.y - head.y) > 1 || Math.abs(speed) > 12;
      caret.classList.toggle('moving', moving || typing);
      caret.style.transform = `translate(${shape.x}px, ${shape.y}px)`;
      caret.style.width = `${shape.w}px`;
      caret.style.height = `${shape.h}px`;
    });
  }

  // true while some text inside the element is selected: then it must stay open
  function selectedIn(el) {
    const s = window.getSelection();
    return Boolean(s && !s.isCollapsed && s.anchorNode && el.contains(s.anchorNode));
  }

  /* ---------- projects list with its own smooth scrolling ---------- */
  function initProjects() {
    const list = $('#plist'), thumb = $('#thumb');
    const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };
    (window.PROJECTS || []).forEach((p) => {
      // not an <a>: browser settings and extensions like to underline every link
      const card = make('div', 'project');
      if (p.url) {
        const go = () => { if (/^mailto:/i.test(p.url)) window.location.href = p.url; else window.open(p.url, '_blank', 'noopener,noreferrer'); };
        card.setAttribute('role', 'link'); card.tabIndex = 0;
        // dragging over a card selects its text instead of opening the link
        let down = null;
        card.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
        card.addEventListener('click', (e) => {
          if (selectedIn(card) || (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6)) return;
          go();
        });
        card.addEventListener('auxclick', (e) => { if (e.button === 1) go(); });
        card.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
        card.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      }
      const title = make('h3', '', p.title);
      card.append(title, make('p', '', p.text));
      list.append(card);
    });

    // The list scrolls natively (smooth at the full refresh rate); only the scroll bar is our own.
    const clip = $('#pclip');
    let drag = null;
    const max = () => Math.max(0, list.scrollHeight - list.clientHeight);
    function update() {
      const m = max(), view = list.clientHeight;
      if (!view) return;
      const at = list.scrollTop;
      clip.classList.toggle('at-top', at < 2);
      clip.classList.toggle('at-end', at > m - 2);
      thumb.style.display = m > 1 ? '' : 'none';
      if (m <= 1) return;
      const size = Math.max(34, (view / list.scrollHeight) * view);
      thumb.style.height = `${size}px`;
      thumb.style.transform = `translateY(${(at / m) * (view - size)}px)`;
    }
    list.addEventListener('scroll', update, { passive: true });
    new ResizeObserver(update).observe(list);
    thumb.addEventListener('pointerdown', (e) => {
      drag = { y: e.clientY, from: list.scrollTop };
      thumb.setPointerCapture(e.pointerId); thumb.classList.add('active'); e.preventDefault();
    });
    thumb.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const free = list.clientHeight - thumb.offsetHeight;
      list.scrollTop = drag.from + ((e.clientY - drag.y) / Math.max(1, free)) * max();
    });
    const release = () => { drag = null; thumb.classList.remove('active'); };
    thumb.addEventListener('pointerup', release); thumb.addEventListener('pointercancel', release);
  }

  /* ---------- popups that flow out of the pointer ---------- */
  function initPopups() {
    const buttons = $$('[data-pop]');
    const openEase = springEasing(.66);
    let current = null, leaveTimer = 0;

    buttons.forEach((b, i) => b.style.setProperty('--i', i));
    // The avatar turns when the pointer reaches it and turns back only once the pointer is well away,
    // so it cannot flicker on its own edge. Distances are measured from its resting centre.
    const avatar = $('.pop-about .avatar-wrap'), card = $('#pop-about');
    const turnAvatar = (e) => {
      if (card.hidden) return;
      const r = card.getBoundingClientRect();
      const far = Math.hypot(e.clientX - r.left - avatar.offsetLeft - 29, e.clientY - r.top - avatar.offsetTop - 29);
      if (far < 27) avatar.classList.add('turn'); else if (far > 62) avatar.classList.remove('turn');
    };
    document.addEventListener('pointermove', turnAvatar, { passive: true });
    document.addEventListener('pointerdown', turnAvatar, { passive: true });
    // the glow under the pointer on menu buttons
    buttons.forEach((b) => b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      b.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
      b.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    }, { passive: true }));
    $$('.pop').forEach((p) => {
      const items = p.matches('.pop-projects') ? [$('h2', p), ...$$('.project', p)] : [...p.children].filter((c) => !c.matches('.pop-close, .frost'));
      items.forEach((n, i) => { n.classList.add('stagger'); n.style.setProperty('--i', Math.min(i, 6)); });
    });

    const box = (p) => ({ left: p.offsetLeft, top: p.offsetTop, right: p.offsetLeft + p.offsetWidth, bottom: p.offsetTop + p.offsetHeight });
    function place(pop, trigger) {
      const w = pop.offsetWidth, h = pop.offsetHeight, t = trigger.getBoundingClientRect();
      const floor = innerHeight - $('#bar').offsetHeight - 28;
      let left, top;
      if (innerWidth > 700) {
        left = clamp(t.right + 16, 12, innerWidth - w - 12);
        top = clamp(t.top + t.height / 2 - Math.min(h / 2, 110), 12, floor - h);
      } else {
        left = (innerWidth - w) / 2;
        top = clamp(t.top - h - 10, 12, floor - h);
      }
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
      return { left, top };
    }
    function droplet(x, y, tx, ty) {
      const d = document.createElement('span');
      d.className = 'drop'; document.body.append(d);
      d.animate([
        { transform: `translate(${x}px,${y}px) scale(.3)`, opacity: .9 },
        { transform: `translate(${lerp(x, tx, .3)}px,${lerp(y, ty, .3)}px) scale(1.5,.9)`, opacity: .6, offset: .45 },
        { transform: `translate(${lerp(x, tx, .55)}px,${lerp(y, ty, .55)}px) scale(.2)`, opacity: 0 },
      ], { duration: 380, easing: 'ease-out', fill: 'both' }).onfinish = () => d.remove();
    }
    function open(button, x, y, keyboard) {
      const pop = document.getElementById(`pop-${button.dataset.pop}`);
      if (current?.pop === pop) { close(); return; }
      close();
      pop.getAnimations().forEach((a) => a.cancel());
      pop.hidden = false; pop.style.pointerEvents = '';
      $('.avatar-wrap', pop)?.classList.remove('turn');
      const { left, top } = place(pop, button);
      pop.style.transformOrigin = `${x - left}px ${y - top}px`;
      const list = $('.scroller', pop); if (list) list.scrollTop = 0;
      current = { pop, button, armed: !keyboard };
      button.setAttribute('aria-expanded', 'true');
      pop.classList.remove('open'); void pop.offsetWidth; pop.classList.add('open');
      if (!reduced) {
        pop.animate([{ transform: 'scale(.08)' }, { transform: 'scale(1)' }], { duration: 1050, easing: openEase });
        pop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
        droplet(x, y, left + pop.offsetWidth / 2, top + pop.offsetHeight / 2);
      }
      if (keyboard) $('a, [role=link], button:not(.pop-close)', pop)?.focus();
    }
    function close() {
      clearTimeout(leaveTimer); leaveTimer = 0;
      if (!current) return;
      const { pop, button } = current;
      current = null;
      button.setAttribute('aria-expanded', 'false');
      if (pop.contains(document.activeElement)) document.activeElement.blur();
      if (selectedIn(pop)) window.getSelection().removeAllRanges();
      if (reduced) { pop.hidden = true; return; }
      pop.style.pointerEvents = 'none';
      const a = pop.animate([
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(.62)', opacity: .75, offset: .55 },
        { transform: 'scale(.12)', opacity: 0 },
      ], { duration: 340, easing: 'cubic-bezier(.45,0,.6,1)', fill: 'forwards' });
      a.onfinish = () => { pop.hidden = true; a.cancel(); };
    }

    buttons.forEach((b) => b.addEventListener('click', (e) => {
      const r = b.getBoundingClientRect(), keyboard = e.detail === 0;
      open(b, keyboard ? r.right : e.clientX, keyboard ? r.top + r.height / 2 : e.clientY, keyboard);
    }));

    // "inside" = the button, the popup, or the narrow corridor between them
    function inside(x, y) {
      const b = current.button.getBoundingClientRect(), p = box(current.pop);
      const hit = (r, pad) => x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
      if (hit(b, 6) || hit(p, 12)) return true;
      if (p.left >= b.right && x > b.right && x < p.left) {
        const k = (x - b.right) / (p.left - b.right);
        return y >= lerp(b.top - 4, p.top, k) && y <= lerp(b.bottom + 4, p.bottom, k);
      }
      if (p.bottom <= b.top && y >= p.bottom && y <= b.top) return x >= b.left && x <= b.right;
      return false;
    }
    document.addEventListener('pointermove', (e) => {
      if (!current || e.pointerType === 'touch' || e.buttons) return;
      if (inside(e.clientX, e.clientY)) { current.armed = true; clearTimeout(leaveTimer); leaveTimer = 0; }
      else if (current.armed && !leaveTimer && !selectedIn(current.pop)) leaveTimer = setTimeout(close, 200);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { if (current?.armed && !leaveTimer && !selectedIn(current.pop)) leaveTimer = setTimeout(close, 300); });
    document.addEventListener('pointerdown', (e) => {
      if (current && !current.pop.contains(e.target) && !e.target.closest('[data-pop]')) close();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    window.addEventListener('resize', () => { if (current) place(current.pop, current.button); });
    $$('.pop-close').forEach((b) => b.addEventListener('click', close));

    let toastTimer = 0;
    $('#discord').addEventListener('click', async () => {
      let message = `Discord: ${CONFIG.discord} — copied`;
      try { await navigator.clipboard.writeText(CONFIG.discord); }
      catch { message = `Discord: ${CONFIG.discord}`; }
      const toast = $('#toast'); toast.textContent = message; toast.classList.add('show');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
    });
  }

  /* ---------- music player: two decks for crossfades, FFT bars, morphing note ---------- */
  function initPlayer() {
    const player = $('#player'), play = $('#play'), next = $('#next'), title = $('#title');
    const canvas = $('#fft'), ctx = canvas.getContext('2d'), progress = $('#progress');
    const list = (Array.isArray(window.PLAYLIST) ? window.PLAYLIST : []).filter(Boolean);
    const decks = [0, 1].map(() => { const el = new Audio(); el.preload = 'none'; return { el, level: 0, gain: null, timer: 0 }; });
    // volume: the mouse wheel over the note; remembered between visits
    let volume = CONFIG.volume;
    try { const saved = parseFloat(localStorage.getItem('zincin.volume')); if (saved >= 0 && saved <= 1) volume = saved; } catch { /* storage is off */ }
    let active = 0, index = 0, on = false, audioCtx = null, analyser = null, bins = null, changedAt = -1e9;

    const songName = (file) => file.split('/').pop().replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^.*? - /, '');
    const url = (file) => `music/${file.split('/').map(encodeURIComponent).join('/')}`;
    function showTitle(name) {
      title.textContent = `Now playing: ${name}`; title.className = '';
      void title.offsetWidth;
      const over = title.scrollWidth - title.parentElement.clientWidth;
      if (over > 2) { title.style.setProperty('--shift', `${-over}px`); title.className = 'scroll'; }
      else title.className = 'swap';
    }
    function apply(deck) {
      if (deck.gain) deck.gain.gain.value = deck.level * volume;
      else deck.el.volume = clamp(deck.level * volume, 0, 1);
    }
    // timers instead of animation frames, so fades also finish in a background tab
    function fade(deck, to, seconds, done) {
      clearInterval(deck.timer);
      const from = deck.level, start = performance.now();
      deck.timer = setInterval(() => {
        const k = clamp((performance.now() - start) / (seconds * 1000), 0, 1);
        deck.level = from + (to - from) * Math.sin(k * Math.PI / 2);
        apply(deck);
        if (k >= 1) { clearInterval(deck.timer); done?.(); }
      }, 30);
    }
    function setupGraph() {
      // On file:// Web Audio would mute the tracks, so the real FFT needs http(s).
      if (audioCtx || location.protocol === 'file:') return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048; analyser.smoothingTimeConstant = .72;
      bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.connect(audioCtx.destination);
      decks.forEach((d) => {
        d.gain = audioCtx.createGain();
        audioCtx.createMediaElementSource(d.el).connect(d.gain);
        d.gain.connect(analyser);
        d.el.volume = 1; apply(d);
      });
    }
    let volumeTimer = 0;
    play.addEventListener('wheel', (e) => {
      e.preventDefault();
      volume = clamp(Math.round((volume - e.deltaY * .0006) * 100) / 100, 0, 1);
      decks.forEach(apply);
      try { localStorage.setItem('zincin.volume', String(volume)); } catch { /* storage is off */ }
      const toast = $('#toast'); toast.textContent = `Volume ${Math.round(volume * 100)}%`; toast.classList.add('show');
      clearTimeout(volumeTimer); volumeTimer = setTimeout(() => toast.classList.remove('show'), 1100);
    }, { passive: false });
    function setOn(value) {
      if (on === value) return;
      on = value; changedAt = performance.now();
      window.dispatchEvent(new CustomEvent('music', { detail: on })); // the cat listens too
      player.classList.toggle('playing', on);
      play.setAttribute('aria-pressed', String(on));
      play.setAttribute('aria-label', on ? 'Выключить музыку' : 'Включить музыку');
    }
    function load(deck, i) {
      deck.el.src = url(list[i]); deck.track = i;
    }
    async function start(seconds = .45) {
      if (!list.length) return;
      const deck = decks[active];
      if (deck.track !== index) load(deck, index);
      setOn(true);
      try {
        setupGraph(); audioCtx?.resume();
        apply(deck);
        await deck.el.play();
        if (on && deck === decks[active]) fade(deck, 1, seconds);
        else if (!on) deck.el.pause();
      } catch (e) {
        if (e?.name !== 'AbortError' && deck === decks[active]) setOn(false);
      }
    }
    function stop() {
      setOn(false);
      decks.forEach((d) => fade(d, 0, .55, () => { if (!on) d.el.pause(); }));
    }
    function skip() {
      if (!list.length) return;
      index = (index + 1) % list.length;
      showTitle(songName(list[index]));
      if (!on) { decks.forEach((d) => { clearInterval(d.timer); d.el.pause(); d.level = 0; }); return; }
      const old = decks[active];
      active = 1 - active;
      const deck = decks[active];
      clearInterval(deck.timer); deck.el.pause(); deck.level = 0; load(deck, index);
      fade(old, 0, CONFIG.crossfade, () => { if (old !== decks[active]) old.el.pause(); });
      start(CONFIG.crossfade);
    }
    decks.forEach((deck) => {
      deck.el.addEventListener('timeupdate', () => {
        if (deck !== decks[active] || !deck.el.duration) return;
        if (on && list.length > 1 && deck.el.duration > 8 && deck.el.duration - deck.el.currentTime < CONFIG.crossfade + .3) skip();
      });
      deck.el.addEventListener('ended', () => {
        if (deck !== decks[active] || !on) return;
        if (list.length > 1) skip(); else { deck.el.currentTime = 0; deck.el.play(); }
      });
      deck.el.addEventListener('pause', () => { if (deck === decks[active] && on && !deck.el.ended && deck.el.paused && deck.level > .9) setOn(false); });
      deck.el.addEventListener('error', () => { if (deck === decks[active] && deck.el.getAttribute('src')) { setOn(false); showTitle('file not found'); } });
    });
    play.addEventListener('click', () => (on ? stop() : start()));
    next.addEventListener('click', () => {
      skip();
      if (reduced) return;
      $('#next-g').animate([
        { transform: 'translateX(0)', opacity: 1 },
        { transform: 'translateX(18px)', opacity: 0, offset: .4 },
        { transform: 'translateX(-18px)', opacity: 0, offset: .41 },
        { transform: 'translateX(0)', opacity: 1 },
      ], { duration: 460, easing: 'cubic-bezier(.3,.9,.3,1.2)' });
    });
    showTitle(list.length ? songName(list[0]) : '—');

    /* note <-> pause: the same strokes move into the new shape */
    const parts = ['#n-a', '#n-b', '#n-beam', '#n-c', '#n-d'].map((s) => $(s));
    const icon = $('#note');
    let hover = false, shape = 0, shapeSpeed = 0, swing = 0, phase = 0, drawn = -1, lastPose = '';
    play.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') hover = true; });
    play.addEventListener('pointerleave', () => { hover = false; });
    function drawIcon(dt) {
      const want = on && (hover || play.matches(':focus-visible')) ? 1 : 0;
      shapeSpeed += ((want - shape) * 260 - shapeSpeed * 22) * dt;
      shape = reduced ? want : shape + shapeSpeed * dt;
      const m = shape, r = Math.max(0, 2.8 * (1 - m));
      swing = lerp(swing, on && !reduced ? 1 : 0, ease(5, dt));
      phase += dt * 4.6;
      const amount = swing * clamp(1 - m, 0, 1);
      const pose = amount < .002 ? 'rest' : `translateY(${(Math.cos(phase) ** 2 * 3.2 - 1.6) * amount}px) rotate(${Math.sin(phase) * 15 * amount}deg)`;
      if (pose !== lastPose) { icon.style.transform = pose === 'rest' ? '' : pose; lastPose = pose; }
      if (Math.abs(m - drawn) < .001) return;
      drawn = m;
      const [a, b, beam, c, d] = parts;
      const ax = lerp(9, 8, m), aTop = lerp(5, 5.5, m), aLow = lerp(17.5, 18.5, m);
      const bx = lerp(19, 16, m), bTop = lerp(3, 5.5, m), bLow = lerp(15.5, 18.5, m);
      a.setAttribute('d', `M${ax} ${aLow}L${ax} ${aTop}`);
      b.setAttribute('d', `M${bx} ${bLow}L${bx} ${bTop}`);
      beam.setAttribute('d', `M${ax} ${aTop}L${lerp(bx, ax, m)} ${lerp(bTop, aTop, m)}`);
      c.setAttribute('cx', lerp(6.4, ax, m)); c.setAttribute('cy', aLow); c.setAttribute('r', r);
      d.setAttribute('cx', lerp(16.4, bx, m)); d.setAttribute('cy', bLow); d.setAttribute('r', r);
    }

    /* FFT bars: switch on left to right, off right to left, and duck away from the mouse */
    const N = 32;
    const bars = Array.from({ length: N }, () => ({ lit: false, level: 0, held: .3, duck: 1 }));
    const mouse = { x: -999, y: -999 };
    document.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') { mouse.x = e.clientX; mouse.y = e.clientY; } }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { mouse.x = mouse.y = -999; });
    let w = 0, h = 0, rect = null, rectAt = 0, still = false;
    const size = () => {
      still = false; rect = null;
      const d = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * d; canvas.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    new ResizeObserver(size).observe(canvas); size();

    function drawBars(dt, now) {
      if (!rect || now - rectAt > 400) { rect = canvas.getBoundingClientRect(); rectAt = now; }
      const close = Math.abs(mouse.y - rect.top - h / 2) < 130 && mouse.x > rect.left - 90 && mouse.x < rect.right + 90;
      const quiet = !on && !close && bars.every((b) => !b.lit && b.level < .004 && b.duck > .996);
      if (quiet && still) return; // a row of resting dots does not need repainting
      still = quiet;
      if (on && analyser) {
        analyser.getByteFrequencyData(bins);
        let low = 0; for (let b = 1; b < 8; b++) low += bins[b];
        window.musicBass = Math.pow(low / (7 * 255), 3);
      } else window.musicBass = on ? Math.max(0, Math.sin(now * .0105)) ** 6 * .5 : 0;
      ctx.clearRect(0, 0, w, h);
      const count = clamp(Math.floor(w / 7), 8, N), step = w / count;
      const since = now - changedAt;
      for (let i = 0; i < count; i++) {
        const bar = bars[i];
        const turn = (on ? i : count - 1 - i) * (700 / count);
        if (since >= turn && bar.lit !== on) { bar.lit = on; if (on) bar.level = Math.max(bar.level, .65); }
        let target = 0;
        if (bar.lit && on) {
          if (analyser) {
            const hz = (f) => 45 * Math.pow(11000 / 45, f), per = audioCtx.sampleRate / analyser.fftSize;
            const from = Math.floor(hz(i / count) / per), to = Math.max(from + 1, Math.ceil(hz((i + 1) / count) / per));
            let peak = 0; for (let b = from; b < to && b < bins.length; b++) peak = Math.max(peak, bins[b]);
            target = Math.max(.14, Math.pow(peak / 255, 1.8) * (.85 + .4 * (i / count)));
          } else {
            target = .2 + .55 * Math.abs(Math.sin(now * .004 + i * .7) * Math.sin(now * .0017 + i * .23));
          }
          bar.held = clamp(target, .3, .8);
        } else if (bar.lit) target = bar.held; // waiting for its turn to switch off
        bar.level = lerp(bar.level, Math.min(1, target), ease(target > bar.level ? 26 : 9, dt));
        const x = i * step + step / 2;
        const dx = mouse.x - rect.left - x, dy = mouse.y - rect.top - h * .7;
        const near = Math.exp(-((dx / 30) ** 2)) * Math.exp(-((dy / 55) ** 2));
        bar.duck = lerp(bar.duck, 1 - .92 * near, ease(14, dt));
        const bw = Math.max(2.5, step * .52);
        const bh = Math.max(3, bar.level * h * bar.duck);
        ctx.fillStyle = bar.lit ? `hsl(${345 - (i / count) * 75} 100% 78%)` : 'rgba(251,234,242,.28)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x - bw / 2, h - 3 - bh * .91, bw, bh, bw / 2);
        else ctx.rect(x - bw / 2, h - 3 - bh * .91, bw, bh);
        ctx.fill();
      }
    }
    /* progress line: follows the audio clock every frame and glides back when the track changes */
    let shown = 0, written = -1;
    function drawProgress(dt) {
      const deck = decks[active], length = deck.el.duration;
      const want = deck.track === index && length ? deck.el.currentTime / length : 0;
      shown = lerp(shown, want, ease(Math.abs(want - shown) > .02 ? 5 : 12, dt));
      if (Math.abs(want - shown) < .00002) shown = want;
      if (Math.abs(shown - written) < .00002) return;
      written = shown;
      progress.style.transform = `translateX(${(shown - 1) * 100}%)`;
    }

    loop((dt, now) => { drawIcon(dt); drawBars(dt, now); drawProgress(dt); });
  }

  /* ---------- weather ---------- */
  const SUN_ICON = '<circle class="w-core" cx="12" cy="12" r="4"/><path class="w-rays" d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const cloudIcon = (y) => `<path class="w-cloud" d="M7 ${y}h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 ${y - 7} 3.5 3.5 0 0 0 7 ${y}z"/>`;
  const strokes = (cls, list) => list.map((d) => `<path class="${cls}" d="${d}"/>`).join('');
  const WEATHER_ICONS = {
    sun: SUN_ICON,
    moon: '<path class="w-moon" d="M19.7 15.15A8.35 8.35 0 0 1 8.85 4.3 8.45 8.45 0 1 0 19.7 15.15Z" fill="currentColor" stroke="none"/><path class="w-extra" d="M18 4v4M16 6h4"/>',
    cloud: `${cloudIcon(18)}<path class="w-extra" d="M15 5.5a3 3 0 0 1 5.5 1.2 2 2 0 0 1 .2 3.8"/>`,
    rain: cloudIcon(15) + strokes('w-drop', ['M8 18l-1 3', 'M12 18l-1 3', 'M16 18l-1 3']),
    snow: cloudIcon(15) + strokes('w-flake', ['M8 19h.01', 'M12 20.5h.01', 'M16 19h.01']),
    storm: `${cloudIcon(14)}<path class="w-bolt" d="M12 14l-2 4h3l-2 4"/>`,
    fog: strokes('w-fog', ['M4 9h16', 'M6 13h12', 'M4 17h16']),
  };
  function describeWeather(code, isDay) {
    if (code === 0) return [isDay ? 'ясно' : 'ясная ночь', isDay ? 'sun' : 'moon'];
    if (code === 1) return ['малооблачно', isDay ? 'sun' : 'moon'];
    if (code === 2) return ['облачно с прояснениями', 'cloud'];
    if (code === 3) return ['пасмурно', 'cloud'];
    if (code === 45 || code === 48) return ['туман', 'fog'];
    if (code >= 51 && code <= 57) return ['морось', 'rain'];
    if (code >= 61 && code <= 67) return ['дождь', 'rain'];
    if (code >= 71 && code <= 77) return ['снег', 'snow'];
    if (code >= 80 && code <= 82) return ['ливень', 'rain'];
    if (code === 85 || code === 86) return ['снегопад', 'snow'];
    if (code >= 95) return ['гроза', 'storm'];
    return ['переменная погода', 'cloud'];
  }
  function formatTemperature(value) {
    const rounded = Math.round(value);
    return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded)}°`;
  }
  function renderWeather(weather) {
    const root = $('#wx'), icon = $('#wx-i'), temp = $('#wx-t');
    if (!root || !Number.isFinite(weather.temp) || !Number.isFinite(weather.code)) return;
    const [text, iconName] = describeWeather(weather.code, weather.isDay);
    icon.innerHTML = WEATHER_ICONS[iconName] || WEATHER_ICONS.cloud;
    temp.textContent = formatTemperature(weather.temp);
    root.setAttribute('aria-label', `${temp.textContent}, ${text}`);
    root.hidden = false;
    window.dispatchEvent(new CustomEvent('weather', { detail: weather }));
  }
  async function loadWeather() {
    const url = 'https://api.open-meteo.com/v1/forecast'
      + `?latitude=${CONFIG.latitude}&longitude=${CONFIG.longitude}`
      + '&current=temperature_2m,is_day,weather_code&timezone=auto';
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`Weather API: ${response.status}`);
      const payload = await response.json();
      const current = payload.current;
      if (!current) throw new Error('Weather API: missing current conditions');
      const weather = { temp: Number(current.temperature_2m), code: Number(current.weather_code), isDay: Number(current.is_day) === 1 };
      cache.set('weather', { weather, at: Date.now() });
      renderWeather(weather);
    } catch {
      // goyda
    } finally {
      window.clearTimeout(timeout);
    }
  }
  function initWeather() {
    const cached = cache.get('weather');
    if (cached?.weather && Date.now() - cached.at < 3 * 60 * 60 * 1000) renderWeather(cached.weather);
    loadWeather();
    window.setInterval(loadWeather, CONFIG.weatherRefreshMs);
  }

  /* ---------- visitor info ---------- */
  function getOS() {
    const ua = navigator.userAgent || '';
    const platform = navigator.userAgentData?.platform || navigator.platform || '';
    if (/Windows/i.test(platform) || /Windows/i.test(ua)) return 'Windows';
    if (/Android/i.test(ua)) return 'Android';
    if (/CrOS/i.test(ua)) return 'ChromeOS';
    if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(platform) && navigator.maxTouchPoints > 1)) return 'iOS / iPadOS';
    if (/Mac/i.test(platform) || /Mac OS/i.test(ua)) return 'macOS';
    if (/Linux/i.test(platform) || /Linux/i.test(ua)) return 'Linux';
    return platform || 'n/a';
  }
  function getBrowser() {
    const ua = navigator.userAgent || '';
    const brands = navigator.userAgentData?.brands || [];
    const chromiumBrand = brands.find((brand) => /Google Chrome|Chromium|Microsoft Edge/i.test(brand.brand));
    if (/Edg\//.test(ua)) return `Edge ${ua.match(/Edg\/(\d+)/)?.[1] || ''}`.trim();
    if (/OPR\//.test(ua)) return `Opera ${ua.match(/OPR\/(\d+)/)?.[1] || ''}`.trim();
    if (/Firefox\//.test(ua)) return `Firefox ${ua.match(/Firefox\/(\d+)/)?.[1] || ''}`.trim();
    if (/CriOS\//.test(ua)) return `Chrome ${ua.match(/CriOS\/(\d+)/)?.[1] || ''}`.trim();
    if (/Chrome\//.test(ua) || chromiumBrand) return `${chromiumBrand?.brand || 'Chrome'} ${ua.match(/Chrome\/(\d+)/)?.[1] || chromiumBrand?.version || ''}`.trim();
    if (/Safari\//.test(ua)) return `Safari ${ua.match(/Version\/(\d+)/)?.[1] || ''}`.trim();
    return 'n/a';
  }
  function formatUptime(ms) {
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
  }
  function initSystem() {
    setText('f-os', getOS());
    setText('f-br', getBrowser());
    // frames actually drawn during the last half second
    let drawn = 0, since = performance.now();
    const count = (now) => {
      drawn++;
      if (now - since >= 500) { setText('f-fps', String(Math.round((drawn * 1000) / (now - since)))); drawn = 0; since = now; }
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    const screenInfo = () => {
      const d = window.devicePixelRatio || 1;
      setText('f-res', `${Math.round(screen.width * d)}x${Math.round(screen.height * d)}`);
    };
    screenInfo(); window.addEventListener('resize', screenInfo, { passive: true });
    setInterval(() => setText('f-up', formatUptime(performance.now() - startedAt)), 500);

    const frames = []; let previous = 0;
    const measure = (t) => {
      if (document.hidden) previous = 0;
      else { if (previous) frames.push(t - previous); previous = t; }
      if (frames.length < 90) { requestAnimationFrame(measure); return; }
      frames.sort((a, b) => a - b);
      let hz = Math.round(1000 / frames[45]);
      hz = [30, 60, 75, 90, 100, 120, 144, 165, 180, 240, 360].find((c) => Math.abs(c - hz) / c < .045) || hz;
      setText('f-hz', `${hz} Hz`);
    };
    setTimeout(() => requestAnimationFrame(measure), 2400);

    const local = location.protocol === 'file:';
    async function once() {
      const target = local ? 'https://www.gstatic.com/generate_204' : location.pathname;
      const c = new AbortController(), timer = setTimeout(() => c.abort(), 4000);
      const t = performance.now();
      try {
        await fetch(`${target}?ping=${Date.now()}`, { method: 'HEAD', cache: 'no-store', mode: local ? 'no-cors' : 'same-origin', signal: c.signal });
        return performance.now() - t;
      } finally { clearTimeout(timer); }
    }
    async function ping() {
      if (!document.hidden) {
        const dot = $('#ping-dot');
        try {
          const ms = Math.max(1, Math.round(await once()));
          setText('f-ping', `${ms} ms`);
          dot.style.background = ms < 100 ? 'var(--sage)' : ms < 250 ? '#ffd59a' : '#ff6f7d';
        } catch { setText('f-ping', navigator.onLine ? 'n/a' : 'offline'); dot.style.background = '#ff6f7d'; }
        dot.classList.remove('beat'); void dot.offsetWidth; dot.classList.add('beat');
      }
      setTimeout(ping, CONFIG.pingRefreshMs);
    }
    once().catch(() => {}).then(ping);
  }

  /* ---------- the original ASCII planet, now with an orbit ---------- */
  function initArt() {
    const canvas = $('#art'), ctx = canvas.getContext('2d');
    const COLUMNS = 40, ROWS = 20, RAMP = ' .,:;-=+*#%@';
    const stops = ['#4f4a86', '#8f86d6', '#e58a9b', '#f0b98d', '#d8d3a6'].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    const palette = (value) => {
      const p = clamp(value, 0, .9999) * (stops.length - 1), i = Math.floor(p), f = p - i;
      return stops[i].map((c, n) => c + (stops[i + 1][n] - c) * f);
    };
    const step = (v) => Math.min(255, Math.round(v / 14) * 14);
    const rgb = (c, f, a = 1) => `rgba(${step(c[0] * f)},${step(c[1] * f)},${step(c[2] * f)},${Math.round(a * 10) / 10})`;
    const randomAt = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
    const cosT = Math.cos(.38), sinT = Math.sin(.38);
    let width = 0, height = 0, cw = 0, chh = 0, lightX = -.5, lightY = -.4, last = 0;
    const pointer = { active: false, x: 0, y: 0 };

    function size() {
      width = innerWidth > 700 ? 250 : 132;
      cw = width / COLUMNS;
      const fontSize = cw * (innerWidth > 700 ? 2 : 2.2);
      chh = cw * 1.95; height = chh * ROWS;
      const d = Math.min(devicePixelRatio || 1, 3);
      canvas.width = Math.round(width * d); canvas.height = Math.round(height * d);
      canvas.style.width = `${canvas.width / d}px`; canvas.style.height = `${canvas.height / d}px`;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      font = `800 ${fontSize * d}px Nunito, system-ui, sans-serif`; density = d; glyphs.clear();
    }
    // every glyph/colour pair is rendered once and then copied, much faster than fillText
    const glyphs = new Map();
    let font = '', density = 1;
    function put(c, r, glyph, fill) {
      const key = glyph + fill;
      let image = glyphs.get(key);
      if (!image) {
        if (glyphs.size > 1800) glyphs.clear();
        image = document.createElement('canvas');
        image.width = image.height = Math.ceil(cw * 3 * density);
        const g = image.getContext('2d');
        g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = fill; g.fillText(glyph, image.width / 2, image.height / 2);
        glyphs.set(key, image);
      }
      // no scaling and no half pixels, either of which would smear the letters
      ctx.drawImage(image, Math.round((c + .5) * cw * density - image.width / 2), Math.round((r + .5) * chh * density - image.height / 2));
    }

    function planet(time) {
      const tx = pointer.active ? pointer.x : -.55 + Math.cos(time * .0004) * .5;
      const ty = pointer.active ? pointer.y : -.35 + Math.sin(time * .0003) * .25;
      lightX += (tx - lightX) * .04; lightY += (ty - lightY) * .04;
      const len = Math.hypot(lightX, lightY, .6), lx = lightX / len, ly = lightY / len, lz = .6 / len;
      const radius = width * .325, spin = time * .00028;
      for (let row = 0; row < ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
          const x = ((column + .5) * cw - width / 2) / radius, y = ((row + .5) * chh - height / 2) / radius;
          const d2 = x * x + y * y;
          // orbit: a tilted ellipse, hidden where it passes behind the planet
          const rx = x * .93 - y * .37, ry = (x * .37 + y * .93) / .3, ring = Math.hypot(rx, ry);
          if (ring > 1.32 && ring < 1.58 && (ry > 0 || d2 > 1)) {
            const wave = .5 + .5 * Math.sin(Math.atan2(ry, rx) * 3 - time * .0026);
            put(column, row, wave > .72 ? '=' : '-', rgb(palette(.3 + wave * .5), 1, .35 + .6 * wave));
            continue;
          }
          if (d2 > 1) {
            const random = randomAt(column, row);
            if (random > .975) {
              const a = .14 + .45 * (.5 + .5 * Math.sin(time * .002 + column * 3.1 + row * 7.3));
              put(column, row, random > .993 ? '+' : '.', `rgba(230,222,250,${a.toFixed(1)})`);
            }
            continue;
          }
          const z = Math.sqrt(1 - d2);
          const rotY = y * cosT - z * sinT, rotZ = y * sinT + z * cosT;
          const lon = Math.atan2(x, rotZ) + spin, lat = Math.asin(clamp(rotY, -1, 1));
          const pattern = .5 + .5 * Math.sin(lat * 9 + 1.6 * Math.sin(lon * 2 + lat * 3 + time * .0002) + .6 * Math.sin(lon * 5 - time * .00015));
          const light = .1 + .9 * Math.pow(Math.max(0, x * lx + y * ly + z * lz), .9);
          const index = Math.floor(light * (.45 + .55 * pattern) * (RAMP.length - 1));
          if (index <= 0) { if (d2 > .8) put(column, row, '.', 'rgba(140,128,190,.34)'); continue; }
          put(column, row, RAMP[index], rgb(palette(pattern), .62 + .62 * light));
        }
      }
    }
    function draw(time) {
      requestAnimationFrame(draw);
      if (time - last < 30 || document.hidden) return; // about 30 frames a second
      last = time;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      planet(reduced ? 2000 : time);
    }
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = canvas.getBoundingClientRect(), half = width * .325;
      pointer.x = clamp((e.clientX - r.left - r.width / 2) / half, -1.4, 1.4);
      pointer.y = clamp((e.clientY - r.top - r.height / 2) / half, -1.4, 1.4);
      pointer.active = true;
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => { pointer.active = false; });
    window.addEventListener('resize', size);
    size(); document.fonts?.load('800 12px Nunito').then(size, () => {});
    requestAnimationFrame(draw);
  }

  initClock();
  initHero();
  initProjects();
  initPopups();
  initPlayer();
  initWeather();
  initSystem();
  initArt();
})();
