/* Живой фон: небо, солнце с орбитами, руины, облака, вода или лёд, кот и падающие звёзды. Всё рисуется кодом. */
(() => {
  'use strict';
  const root = document.getElementById('scene');
  if (!root) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = 1672, H = 941, PAD = 70;
  const SUN = { x: 1085, y: 265, r: 78 };
  const TAU = Math.PI * 2;
  const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // winter is set in config.js; the snowflake button lets a visitor switch it, and the choice is remembered.
  // ?winter=1 or ?winter=0 in the address previews either look.
  const SEASON_KEY = 'zincin.winter';
  let WINTER = (() => {
    const asked = new URLSearchParams(location.search).get('winter');
    if (asked !== null) return asked !== '0';
    if (window.SITE?.winterButton !== false) {
      try { const saved = localStorage.getItem(SEASON_KEY); if (saved !== null) return saved === '1'; } catch { /* storage is off */ }
    }
    const set = window.SITE?.winter ?? 'auto';
    return set === true || (set === 'auto' && [11, 0, 1].includes(new Date().getMonth()));
  })();
  document.documentElement.classList.toggle('winter', WINTER);

  let seed = 7;
  const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  // noise that depends only on its arguments, so details look the same after every resize
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

  let vw = 0, vh = 0, S = 1, offX = 0, offY = 0;
  const mouse = { x: -9999, y: -9999, on: false };
  const para = { x: 0, y: 0 };
  const SNOW = '#e9e0f1', SNOW_SHADE = '#b9aad0';

  /* ---------- still shapes, described once and painted for the current screen size ---------- */
  function cloudShape(cx, cy, s, color, n, alpha = 1) {
    const puffs = [];
    for (let i = 0; i < n; i++) {
      const x = cx + rnd(-1, 1) * s * 2, k = 1 - Math.abs(x - cx) / (s * 2.4);
      puffs.push([x, cy - rnd(0, s * .55) * k, s * (.25 + .4 * k * rnd() + .15)]);
    }
    // the canvas is cut to the visible shape: empty pixels cost as much to composite as painted ones
    const left = Math.min(cx - s * 2.3, ...puffs.map(([x, , r]) => x - r)) - 2;
    const right = Math.max(cx + s * 2.3, ...puffs.map(([x, , r]) => x + r)) + 2;
    const top = Math.min(cy - s * .35, ...puffs.map(([, y, r]) => y - r)) - 2;
    return {
      box: { x: left, y: top, w: right - left, h: cy + s * .86 - top }, alpha, phase: rnd(), speed: rnd(.14, .24), amp: rnd(26, 48),
      paint(g) {
        const fill = g.createLinearGradient(0, cy - s, 0, cy + s * .95);
        fill.addColorStop(.3, color);
        fill.addColorStop(1, `${color}00`);
        g.fillStyle = fill;
        g.beginPath();
        puffs.forEach(([x, y, r]) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); });
        g.moveTo(cx + s * 2.3, cy + s * .25);
        g.ellipse(cx, cy + s * .25, s * 2.3, s * .6, 0, 0, TAU);
        g.fill();
      },
    };
  }
  const farClouds = [cloudShape(1520, 520, 125, '#c9849d', 22), cloudShape(780, 640, 110, '#8f6c8a', 18), cloudShape(80, 600, 120, '#55455f', 16)];
  const midClouds = [cloudShape(620, 745, 95, '#9a7692', 16), cloudShape(1000, 765, 80, '#c78aa2', 20), cloudShape(1370, 760, 100, '#a97a96', 18)];
  const frontClouds = [cloudShape(1580, 885, 75, '#2c2335', 20), cloudShape(1380, 940, 55, '#2c2335', 14)];
  // the small clouds high in the sky cross the whole screen, very slowly
  const wisps = Array.from({ length: 7 }, (_, i) => Object.assign(cloudShape(0, 0, rnd(24, 50), i % 2 ? '#6d5576' : '#8c6585', 11, rnd(.24, .42)),
    { start: (i / 7 + rnd(0, .1)) * (W + 400), oy: rnd(70, 450), v: rnd(3.2, 6.5) }));

  const archPath = (p, x, y, w, h) => { p.moveTo(x, y + h); p.lineTo(x, y + w / 2); p.arc(x + w / 2, y + w / 2, w / 2, Math.PI, TAU); p.lineTo(x + w, y + h); p.closePath(); };
  function block(x, y, w, h, arches) {
    const p = new Path2D(), steps = [];
    p.moveTo(x, y + h); p.lineTo(x, y);
    let px = x;
    while (px < x + w) {
      const step = Math.min(Math.round(rnd(12, 28)), x + w - px);
      const top = y + Math.round(rnd(-14, 10));
      p.lineTo(px, top); steps.push([px, px + step, top]); px += step; p.lineTo(px, top);
    }
    p.lineTo(x + w, y + h); p.closePath();
    arches.forEach((a) => archPath(p, ...a));
    return { p, x, y, w, h, steps, arches };
  }
  const blocks = [
    block(865, 545, 150, 260, [[890, 605, 28, 110]]),
    block(940, 425, 170, 380, [[975, 480, 26, 90], [1030, 475, 32, 100]]),
    block(1080, 285, 90, 520, [[1100, 340, 32, 130]]),
    block(1140, 235, 92, 570, [[1162, 300, 40, 170], [1160, 540, 44, 130]]),
    block(1225, 430, 330, 375, [[1300, 495, 66, 200], [1425, 520, 52, 170]]),
    block(1550, 535, 150, 270, [[1580, 600, 46, 140]]),
  ];
  const edgeOf = (b, x) => (b.steps.find(([a, z]) => x >= a && x <= z) || b.steps[0])[2];

  // ivy: [block, x, strand lengths]. Every plant is rooted in a bush that spills over the broken top.
  const IVY = [[0, 874, [58, 30]], [2, 1093, [118, 66, 24]], [4, 1252, [44, 92]], [4, 1397, [26, 40, 18]], [4, 1524, [150, 84]], [5, 1664, [62]]];
  function leaf(g, x, y, size, angle) { g.beginPath(); g.ellipse(x, y, size, size * .62, angle, 0, TAU); g.fill(); }
  function ivy(g, b, n) {
    IVY.filter((v) => v[0] === n).forEach(([, x0, strands], m) => {
      const top = edgeOf(b, x0), id = n * 13 + m;
      g.fillStyle = '#4d3c5c'; g.strokeStyle = '#4d3c5c'; g.lineWidth = 1.2;
      strands.forEach((length, s) => {
        let x = x0 + (s - (strands.length - 1) / 2) * 9, y = edgeOf(b, x) + 1;
        const bendTo = (hash(id, s) - .5) * .9;
        for (let d = 0; d < length; d += 5.5) {
          const nx = x + Math.sin(d * .09 + s * 2 + id) * 1.5 + bendTo, ny = y + 5.5, k = 1 - (d / length) * .6;
          g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
          const side = (Math.round(d / 5.5) % 2 ? 1 : -1);
          if (hash(d + s, id) > .16) leaf(g, nx + side * (2 + hash(id, d) * 2.4) * k, ny + hash(d, s) * 2, (2.4 + hash(s, d + id) * 1.8) * k, side * (.5 + hash(d, id) * .6));
          x = nx; y = ny;
        }
      });
      for (let i = 0; i < 30; i++) {
        const dx = (hash(i, id) - .5) * 44, drop = hash(id, i) ** 2 * 17;
        g.fillStyle = hash(i + 3, id) > .66 ? '#604c6e' : '#4d3c5c';
        leaf(g, x0 + dx, edgeOf(b, clamp(x0 + dx, b.x, b.x + b.w)) - 1 + drop * (1 - Math.abs(dx) / 34), 2 + hash(i, id + 5) * 1.7, hash(id + 2, i) * 3);
      }
      if (WINTER) { g.fillStyle = SNOW; for (let i = 0; i < 5; i++) leaf(g, x0 + (i - 2) * 7, top - 5 + hash(i, id) * 3, 5.5, 0); }
    });
  }
  const ruins = {
    box: { x: 850, y: 200, w: 880, h: 620 },
    paint(g) {
      blocks.forEach((b, n) => {
        const fill = g.createLinearGradient(0, b.y, 0, b.y + b.h);
        fill.addColorStop(0, '#937da0'); fill.addColorStop(1, '#766080');
        g.fillStyle = fill; g.fill(b.p, 'evenodd');
        g.save(); g.clip(b.p, 'evenodd');
        // courses of stone, a few darker and lighter blocks, cracks
        for (let row = 0, y = b.y; y < b.y + b.h; row++, y += 17) {
          g.fillStyle = 'rgba(62,44,74,.16)'; g.fillRect(b.x, y, b.w, 1);
          for (let x = b.x - (row % 2) * 17, i = 0; x < b.x + b.w; x += 34, i++) {
            g.fillStyle = 'rgba(62,44,74,.16)'; g.fillRect(x, y, 1, 17);
            const v = hash(n * 31 + i, row);
            if (v > .86) { g.fillStyle = v > .94 ? 'rgba(255,215,232,.08)' : 'rgba(55,38,68,.13)'; g.fillRect(x + 1, y + 1, 33, 16); }
          }
        }
        g.strokeStyle = 'rgba(58,40,70,.38)'; g.lineWidth = 1.3;
        for (let c = 0; c < 2; c++) {
          let x = b.x + hash(n, c) * b.w, y = b.y + 20 + hash(c, n + 9) * b.h * .5;
          g.beginPath(); g.moveTo(x, y);
          for (let k = 0; k < 5; k++) { x += (hash(k, n + c) - .5) * 22; y += 8 + hash(n + k, c) * 12; g.lineTo(x, y); }
          g.stroke();
        }
        g.fillStyle = 'rgba(233,165,186,.5)'; g.fillRect(b.x + b.w - 5, b.y - 20, 5, b.h + 20);
        g.restore();
        if (WINTER) {
          // snow lies on every broken step and on the window sills
          const cap = (x0, x1, y, deep, id) => {
            g.fillStyle = SNOW_SHADE; g.beginPath(); g.roundRect?.(x0 - 1.5, y - 2, x1 - x0 + 3, deep + 2.5, deep / 2); g.fill();
            g.fillStyle = SNOW; g.beginPath(); g.moveTo(x0 - 1.5, y + 1);
            g.bezierCurveTo(x0, y - deep, x0 + (x1 - x0) * .35, y - deep * (.7 + hash(id, 1) * .6), (x0 + x1) / 2, y - deep * .75);
            g.bezierCurveTo(x1 - (x1 - x0) * .25, y - deep * (.5 + hash(id, 2) * .7), x1, y - deep * .7, x1 + 1.5, y + 1);
            g.quadraticCurveTo((x0 + x1) / 2, y + deep * .55, x0 - 1.5, y + 1); g.fill();
          };
          b.steps.forEach(([x0, x1, y], i) => cap(x0, x1, y, 6, n * 40 + i));
          b.arches.forEach(([x, y, w, h], i) => { if (y + h < 780) cap(x + 1, x + w - 1, y + h - 1, 4.5, n * 7 + i); });
        }
        ivy(g, b, n);
      });
    },
  };
  // far hills with the silhouettes of other towers, for depth
  const distant = {
    box: { x: -PAD, y: 536, w: W + PAD * 2, h: 266 },
    paint(g) {
      const fill = g.createLinearGradient(0, WINTER ? 560 : 520, 0, 790);
      fill.addColorStop(0, WINTER ? 'rgba(178,160,196,.8)' : 'rgba(118,88,126,.75)'); fill.addColorStop(1, WINTER ? 'rgba(170,130,166,.5)' : 'rgba(176,118,148,.5)');
      g.fillStyle = fill;
      const p = new Path2D();
      p.moveTo(-PAD, 800); p.lineTo(-PAD, 650);
      p.bezierCurveTo(90, 590, 210, 670, 340, 668); p.bezierCurveTo(430, 666, 470, 640, 520, 640);
      [[532, 586, 22], [560, 640, 10], [578, 556, 17], [603, 640, 40], [690, 612, 14]].forEach(([x, y, w]) => { p.lineTo(x, 642); p.lineTo(x, y); p.lineTo(x + w / 2, y - 14); p.lineTo(x + w, y); p.lineTo(x + w, 646); });
      p.bezierCurveTo(800, 700, 900, 640, 1040, 668); p.bezierCurveTo(1240, 710, 1480, 600, W + PAD, 640);
      p.lineTo(W + PAD, 800); p.closePath();
      g.fill(p);
    },
  };
  // warm windows in the ruins
  const lamp = (x, y, w, h, reach) => ({
    box: { x: x - reach, y: y - reach, w: reach * 2, h: reach * 2 },
    paint(g) {
      const glow = g.createRadialGradient(x, y, 0, x, y, reach);
      glow.addColorStop(0, 'rgba(255,196,160,.5)'); glow.addColorStop(1, 'rgba(255,196,160,0)');
      g.fillStyle = glow; g.fillRect(x - reach, y - reach, reach * 2, reach * 2);
      g.fillStyle = '#ffd3ae'; g.beginPath(); archPath(g, x - w / 2, y - h / 2, w, h); g.fill();
    },
  });
  const windows = [lamp(897, 574, 9, 17, 30), lamp(1052, 640, 10, 19, 34), lamp(1262, 466, 10, 19, 34), lamp(1605, 566, 8, 15, 26)];

  /* the bridge the cat sits on */
  const LEDGE = [[-PAD, 628], [60, 655], [140, 700], [330, 690], [470, 715], [948, 715]];
  const ledgeAt = (x) => {
    for (let i = 1; i < LEDGE.length; i++) if (x <= LEDGE[i][0]) { const [a, b] = [LEDGE[i - 1], LEDGE[i]]; return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); }
    return 715;
  };
  function blade(g, x, y, h, lean, w) {
    g.beginPath(); g.moveTo(x - w, y + 1.5);
    g.quadraticCurveTo(x - w * .4 + lean * .25, y - h * .6, x + lean, y - h);
    g.quadraticCurveTo(x + w * .5 + lean * .35, y - h * .55, x + w, y + 1.5); g.fill();
  }
  function meadow(g) {
    // a fine fringe everywhere, and tufts of three different kinds
    g.fillStyle = '#2c2335';
    for (let x = -PAD; x < 944; x += 3.1) if (hash(x, 3) > .45) blade(g, x, ledgeAt(x), 1.2 + hash(x, 4) * 2.6, (hash(x, 5) - .5) * 3, .9);
    for (let i = 0, x = -40; x < 930; i++, x += 26 + hash(i, 11) * 46) {
      const y = ledgeAt(x), kind = Math.floor(hash(i, 12) * 3), size = .7 + hash(i, 13) * .55;
      g.fillStyle = '#2c2335';
      if (x > 640 && x < 735) continue; // the cat's seat
      if (kind === 0) { // thick low tuft
        for (let k = -5; k <= 5; k++) blade(g, x + k * 1.7, y, (8.5 - Math.abs(k) * .9 + hash(i, k) * 2.5) * size, k * 1.35 + (hash(k, i) - .5) * 3, 1.25);
      } else if (kind === 1) { // clover: short bent stalks, each with three tiny leaves
        g.strokeStyle = '#2c2335'; g.lineWidth = .9;
        for (let k = 0; k < 7; k++) {
          const dx = (k - 3) * 3 + (hash(i, k) - .5) * 3, h = (3.5 + hash(k, i) * 4.5) * size, tx = x + dx * 1.15, ty = y - h;
          g.beginPath(); g.moveTo(x + dx * .7, y + 1); g.quadraticCurveTo(x + dx * .75, y - h * .7, tx, ty); g.stroke();
          [-2.5, -.75, 1].forEach((turn) => leaf(g, tx + Math.cos(turn - .8) * 1.5, ty + Math.sin(turn - .8) * 1.5, 1.45, turn));
          blade(g, x + dx, y, h * .55, dx * .4, .9);
        }
      } else { // a few long blades with seed heads
        for (let k = -3; k <= 3; k++) blade(g, x + k * 2.3, y, (5 + hash(i, k + 20) * 4) * size, k * 1.8, 1.1);
        g.strokeStyle = '#2c2335'; g.lineWidth = .8;
        [[-5, 11], [1, 14], [7, 10]].forEach(([dx, h], k) => {
          const tx = x + dx * 1.2 + (hash(i, k) - .5) * 4, ty = y - h * size;
          g.beginPath(); g.moveTo(x + dx * .3, y); g.quadraticCurveTo(x + dx * .5, y - h * .6 * size, tx, ty); g.stroke();
          g.fillStyle = hash(i, k + 30) > .5 ? '#b9809e' : '#8d78a8'; g.beginPath(); g.arc(tx, ty, 1.5, 0, TAU); g.fill(); g.fillStyle = '#2c2335';
        });
      }
    }
  }
  function snowfield(g) {
    const surface = (lift, wave) => {
      g.beginPath(); g.moveTo(-PAD, ledgeAt(-PAD) + 9);
      for (let x = -PAD; x <= 950; x += 10) g.lineTo(x, ledgeAt(x) - lift - Math.sin(x * .047) * wave - Math.sin(x * .131 + 2) * wave * .6);
      g.lineTo(952, 717);
      for (let x = 950; x >= -PAD; x -= 8) g.lineTo(x, ledgeAt(x) + 5 + Math.max(0, Math.sin(x * .083 + 1)) * 4 + hash(x, 8) * 2);
      g.closePath(); g.fill();
    };
    g.fillStyle = SNOW_SHADE; surface(3.4, 1.4);
    g.save(); g.translate(0, -2.2); g.fillStyle = SNOW; surface(3, 1.5); g.restore();
    // dry grass poking out, and icicles under the edge
    g.fillStyle = '#4a3b57';
    [-20, 74, 215, 402, 556, 872].forEach((x, i) => { for (let k = -2; k <= 2; k++) blade(g, x + k * 2.6, ledgeAt(x) - 5, 4 + hash(i, k) * 5, k * 1.7, .8); });
    g.fillStyle = 'rgba(214,220,250,.75)';
    for (let x = 476; x < 946; x += 9 + hash(x, 21) * 17) { const h = 3 + hash(x, 22) ** 3 * 17; g.beginPath(); g.moveTo(x - 1.8, 720); g.lineTo(x + 1.8, 720); g.lineTo(x, 720 + h); g.fill(); }
  }
  // fairy lights hung in swags along the bridge
  const HOOKS = [[-40, 641], [62, 668], [142, 712], [236, 708], [330, 704], [470, 729], [570, 729], [668, 729], [760, 729], [852, 729], [944, 729]];
  const bulbs = [];
  HOOKS.slice(1).forEach(([bx, by], i) => {
    const [ax, ay] = HOOKS[i], n = Math.max(3, Math.round((bx - ax) / 22));
    for (let j = 0; j < n; j++) { const u = (j + .5) / n; bulbs.push({ x: ax + (bx - ax) * u, y: ay + (by - ay) * u + 4 * u * (1 - u) * 17 }); }
  });
  const BULB = ['#ff93ad', '#ffd48a', '#a6e3c4', '#c3a6ff', '#9fd2ff'];
  const garland = [0, 1, 2].map((group) => ({
    box: { x: -60, y: 630, w: 1030, h: 140 },
    paint(g) {
      bulbs.forEach((b, i) => {
        if (i % 3 !== group) return;
        const color = BULB[i % BULB.length], glow = g.createRadialGradient(b.x, b.y + 4, 0, b.x, b.y + 4, 15);
        glow.addColorStop(0, `${color}8c`); glow.addColorStop(1, `${color}00`);
        g.fillStyle = glow; g.fillRect(b.x - 15, b.y - 11, 30, 30);
        g.fillStyle = color; g.beginPath(); g.ellipse(b.x, b.y + 4.5, 2.7, 3.8, (hash(i, 3) - .5) * .7, 0, TAU); g.fill();
        g.fillStyle = '#fff6fb'; g.beginPath(); g.arc(b.x - .7, b.y + 3.4, .9, 0, TAU); g.fill();
      });
    },
  }));
  const bridge = {
    box: { x: -PAD, y: 600, w: 1030 + PAD, h: 341 + PAD },
    paint(g) {
      const p = new Path2D();
      LEDGE.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
      p.lineTo(953, 757); p.lineTo(940, 766); p.lineTo(940, H + PAD); p.lineTo(-PAD, H + PAD); p.closePath();
      archPath(p, 764, 756, 66, H + PAD - 756);
      archPath(p, 890, 815, 30, 130);
      g.fillStyle = '#2c2335'; g.fill(p, 'evenodd');
      g.save(); g.clip(p, 'evenodd');
      g.strokeStyle = 'rgba(214,150,185,.09)'; g.lineWidth = 1.2;
      for (let row = 0, y = 730; y < H + PAD; row++, y += 22) {
        for (let x = -PAD + (row % 2) * 23; x < 950; x += 46) {
          if (hash(x, row) < .55) continue;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30, y); g.lineTo(x + 30, y + 12); g.stroke();
        }
      }
      g.beginPath(); g.arc(797, 789, 41, Math.PI, TAU); g.stroke();
      g.restore();
      g.strokeStyle = 'rgba(214,140,170,.22)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(470, 716); g.lineTo(947, 716); g.stroke();
      if (!WINTER) { meadow(g); return; }
      snowfield(g);
      g.strokeStyle = '#75637f'; g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(...HOOKS[0]);
      HOOKS.slice(1).forEach(([x, y], i) => { const [ax, ay] = HOOKS[i]; g.quadraticCurveTo((ax + x) / 2, (ay + y) / 2 + 34, x, y); });
      g.stroke();
    },
  };
  // the frozen lake: still reflections, cracks and drifts along the shore
  const ice = {
    box: { x: 480, y: 776, w: 1280, h: 235 },
    paint(g) {
      blocks.forEach((b) => {
        const fill = g.createLinearGradient(0, 780, 0, 870);
        fill.addColorStop(0, 'rgba(78,62,104,.34)'); fill.addColorStop(1, 'rgba(78,62,104,0)');
        g.fillStyle = fill; g.fillRect(b.x + 6, 778, b.w - 14, 94);
      });
      const shine = g.createLinearGradient(0, 780, 0, 930);
      shine.addColorStop(0, 'rgba(255,180,200,.5)'); shine.addColorStop(1, 'rgba(255,180,200,0)');
      g.fillStyle = shine;
      g.beginPath(); g.moveTo(SUN.x - 44, 778); g.lineTo(SUN.x + 44, 778); g.lineTo(SUN.x + 14, 935); g.lineTo(SUN.x - 20, 935); g.fill();
      g.lineCap = 'round';
      for (let i = 0; i < 46; i++) {
        const x = 520 + hash(i, 41) * 1180, y = 786 + hash(i, 42) * 160, w = 16 + hash(i, 43) * 90;
        g.strokeStyle = `rgba(236,236,255,${.1 + hash(i, 44) * .2})`; g.lineWidth = .8 + hash(i, 45);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y - w * .045); g.stroke();
      }
      g.strokeStyle = 'rgba(240,240,255,.26)'; g.lineWidth = .9;
      [[1010, 830], [1330, 872], [1190, 806], [1560, 842]].forEach(([x, y], i) => {
        for (let branch = 0; branch < 3; branch++) {
          let px = x, py = y; const way = branch * 2.1 + i;
          g.beginPath(); g.moveTo(px, py);
          for (let k = 0; k < 5; k++) { px += Math.cos(way + (hash(k, i + branch) - .5) * 1.5) * 19; py += Math.sin(way + (hash(i, k + branch) - .5) * 1.5) * 6; g.lineTo(px, py); }
          g.stroke();
        }
      });
      g.fillStyle = SNOW_SHADE;
      g.beginPath(); g.moveTo(480, 776); g.lineTo(1700, 776); g.lineTo(1700, 782);
      for (let x = 1700; x >= 480; x -= 40) g.quadraticCurveTo(x - 20, 782 + hash(x, 50) * 9, x - 40, 781);
      g.fill();
      g.fillStyle = SNOW;
      [[960, 936, 80, 15], [1010, 944, 70, 11], [1720, 800, 120, 12], [940, 788, 55, 8]].forEach(([x, y, rx, ry]) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, Math.PI, TAU); g.fill(); });
    },
  };
  const halo = {
    box: { x: SUN.x - 250, y: SUN.y - 250, w: 500, h: 500 },
    paint(g) {
      const fill = g.createRadialGradient(SUN.x, SUN.y, SUN.r * .6, SUN.x, SUN.y, 240);
      fill.addColorStop(0, 'rgba(255,157,180,.45)'); fill.addColorStop(1, 'rgba(255,157,180,0)');
      g.fillStyle = fill; g.fillRect(SUN.x - 250, SUN.y - 250, 500, 500);
    },
  };
  const sun = {
    box: { x: SUN.x - SUN.r - 2, y: SUN.y - SUN.r - 2, w: SUN.r * 2 + 4, h: SUN.r * 2 + 4 },
    paint(g) {
      const fill = g.createLinearGradient(SUN.x - 20, SUN.y - SUN.r, SUN.x + 20, SUN.y + SUN.r);
      fill.addColorStop(0, '#ffb3bd'); fill.addColorStop(1, '#f2809f');
      g.fillStyle = fill; g.beginPath(); g.arc(SUN.x, SUN.y, SUN.r, 0, TAU); g.fill();
      g.save(); g.clip();
      g.fillStyle = 'rgba(214,92,135,.13)';
      [[-26, -18, 17], [24, 14, 23], [-8, 42, 11], [34, -34, 8]].forEach(([x, y, r]) => { g.beginPath(); g.arc(SUN.x + x, SUN.y + y, r, 0, TAU); g.fill(); });
      g.restore();
    },
  };

  /* ---------- one canvas for the whole background ----------
     Every shape is painted once into a picture of its own; each frame the graphics card puts the pictures together
     on a single canvas. It samples them between pixels, so slow movement glides in every browser instead of
     stepping from one pixel to the next, and the browser has one layer to handle instead of dozens. */
  const canvas = document.createElement('canvas');
  canvas.className = 'stage';
  root.append(canvas);
  let RES = 1;

  // small shapes that are drawn many times: a star, a snowflake, a glint, and a plain white spot for flat colour
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = 256;
  {
    const g = atlas.getContext('2d');
    g.fillStyle = '#ffe3ee'; g.beginPath(); g.arc(32, 32, 26, 0, TAU); g.fill();
    const soft = g.createRadialGradient(96, 32, 0, 96, 32, 28);
    [[0, 1], [.46, .92], [.56, .26], [.9, .2], [1, 0]].forEach(([at, a]) => soft.addColorStop(at, `rgba(250,246,255,${a})`));
    g.fillStyle = soft; g.fillRect(64, 0, 64, 64);
    g.fillStyle = '#f6f3ff'; g.beginPath();
    [[32, 2], [37, 27], [62, 32], [37, 37], [32, 62], [27, 37], [2, 32], [27, 27]].forEach(([x, y], i) => (i ? g.lineTo(128 + x, y) : g.moveTo(128 + x, y)));
    g.fill();
    g.fillStyle = '#fff'; g.fillRect(192, 0, 64, 64);
  }
  const SPRITE = { star: 0, flake: 64, spark: 128 };

  function graphicsCard() {
    const forced = new URLSearchParams(location.search).get('gl') === 'force';
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: !forced });
    if (!gl) return null;
    const MAX = 6000, data = new Float32Array(MAX * 8);
    const textures = new WeakMap();
    let n = 0, bound = null, view, lost = false;
    function setup() {
      const shader = (type, code) => { const sh = gl.createShader(type); gl.shaderSource(sh, code); gl.compileShader(sh); return sh; };
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p,t;attribute vec4 c;uniform vec2 view;varying vec2 u;varying vec4 v;void main(){u=t;v=c;gl_Position=vec4(p.x*view.x-1.,1.-p.y*view.y,0.,1.);}'));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision mediump float;uniform sampler2D s;varying vec2 u;varying vec4 v;void main(){gl_FragColor=texture2D(s,u)*v;}'));
      ['p', 't', 'c'].forEach((name, i) => gl.bindAttribLocation(program, i, name));
      gl.linkProgram(program); gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      [[0, 2, 0], [1, 2, 8], [2, 4, 16]].forEach(([i, size, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, at); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      view = gl.getUniformLocation(program, 'view');
    }
    function flush() {
      if (n) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * 8)); gl.drawArrays(gl.TRIANGLES, 0, n); n = 0; }
    }
    function use(source) {
      let entry = textures.get(source);
      if (!entry) {
        entry = { texture: gl.createTexture(), version: -1, mips: source === atlas };
        textures.set(source, entry);
      }
      if (bound !== entry) { flush(); gl.bindTexture(gl.TEXTURE_2D, entry.texture); bound = entry; }
      if (entry.version !== (source.version || 0)) {
        flush();
        if (entry.version < 0) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, entry.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        }
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        if (entry.mips) gl.generateMipmap(gl.TEXTURE_2D);
        entry.version = source.version || 0;
      }
    }
    function vertex(x, y, u, v, r, g, b, a) {
      if (n === MAX) flush();
      const i = n++ * 8;
      data[i] = x; data[i + 1] = y; data[i + 2] = u; data[i + 3] = v; data[i + 4] = r; data[i + 5] = g; data[i + 6] = b; data[i + 7] = a;
    }
    function quad(source, x, y, w, h, u0, v0, u1, v1, a) {
      use(source);
      if (n > MAX - 6) flush();
      vertex(x, y, u0, v0, a, a, a, a); vertex(x + w, y, u1, v0, a, a, a, a); vertex(x, y + h, u0, v1, a, a, a, a);
      vertex(x, y + h, u0, v1, a, a, a, a); vertex(x + w, y, u1, v0, a, a, a, a); vertex(x + w, y + h, u1, v1, a, a, a, a);
    }
    setup();
    const api = {
      gl: true,
      max: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      forget(source) { const entry = textures.get(source); if (entry) { gl.deleteTexture(entry.texture); textures.delete(source); bound = null; } },
      begin() {
        if (lost) return false;
        n = 0; bound = null;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(view, 2 / canvas.width, 2 / canvas.height);
        return true;
      },
      end: flush,
      // everything is measured in device pixels
      image(source, x, y, w, h, alpha = 1) { quad(source, x, y, w, h, 0, 0, 1, 1, alpha); },
      sprite(kind, x, y, size, alpha) { const u = SPRITE[kind] / 256; quad(atlas, x - size / 2, y - size / 2, size, size, u, 0, u + .25, .25, alpha); },
      // a triangle of flat colour; each corner is [x, y, [r, g, b], opacity]
      triangle(p, q, s) {
        use(atlas);
        if (n > MAX - 3) flush();
        for (const c of [p, q, s]) vertex(c[0], c[1], .875, .125, c[2][0] * c[3], c[2][1] * c[3], c[2][2] * c[3], c[3]);
      },
      // a picture of the whole screen with a round hole in it
      curtain(source, cx, cy, radius, soft) {
        use(source);
        const N = 72, far = Math.hypot(canvas.width, canvas.height) + radius;
        const point = (angle, r, a) => { if (n === MAX) flush(); const x = cx + Math.cos(angle) * r, y = cy + Math.sin(angle) * r; vertex(x, y, x / canvas.width, y / canvas.height, a, a, a, a); };
        if (n > MAX - N * 12) flush();
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU, b = ((i + 1) / N) * TAU;
          [[radius, 0, radius + soft, 1], [radius + soft, 1, far, 1]].forEach(([r0, a0, r1, a1]) => {
            point(a, r0, a0); point(b, r0, a0); point(a, r1, a1); point(a, r1, a1); point(b, r0, a0); point(b, r1, a1);
          });
        }
      },
    };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { lost = false; bound = null; setup(); pictures.forEach((c) => { c.version = (c.version || 0) + 1; }); atlas.version = (atlas.version || 0) + 1; resize(); });
    return api;
  }
  // without a graphics card the same pictures are put together by the processor
  function processor() {
    const g = canvas.getContext('2d', { alpha: false });
    const css = (c) => `rgba(${c[2].map((v) => Math.round(v * 255)).join()},${c[3]})`;
    return {
      gl: false, g, max: 16384,
      forget() {},
      begin() { return true; },
      end() {},
      image(source, x, y, w, h, alpha = 1) { g.globalAlpha = alpha; g.drawImage(source, x, y, w, h); g.globalAlpha = 1; },
      sprite(kind, x, y, size, alpha) { g.globalAlpha = alpha; g.drawImage(atlas, SPRITE[kind], 0, 64, 64, x - size / 2, y - size / 2, size, size); g.globalAlpha = 1; },
      triangle(p, q, s) { g.fillStyle = css(p); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.lineTo(s[0], s[1]); g.fill(); },
      curtain(source, cx, cy, radius) {
        g.save(); g.beginPath(); g.rect(0, 0, canvas.width, canvas.height); g.arc(cx, cy, radius, 0, TAU, true); g.clip();
        g.drawImage(source, 0, 0); g.restore();
      },
    };
  }
  const pictures = new Set();
  const screen = graphicsCard() || processor();

  /* ---------- the pictures ---------- */
  const stars = Array.from({ length: 96 }, () => ({ x: rnd(), y: Math.pow(rnd(), 1.5) * .64, s: rnd(.7, 2.1) }));
  // snow: farther flakes are smaller, slower and sway less
  const snow = [{ n: 160, r: [.7, 1.3], v: 26, a: .6, d: 8, par: 10 }, { n: 60, r: [1.3, 2.1], v: 42, a: .8, d: 17, par: 32 }, { n: 32, r: [2.1, 3.4], v: 68, a: .9, d: 34, par: 54 }]
    .map((f, k) => ({ ...f, list: Array.from({ length: f.n }, (_, i) => ({ x: hash(i, 95 + k * 10), y: hash(i, 96 + k * 10), size: hash(i, 97 + k * 10), pace: hash(i, 98 + k * 10) })) }));
  const sparkles = Array.from({ length: 18 }, () => ({ x: rnd(560, 1640), y: rnd(792, 930) }));
  // the sky and the water are smooth gradients, so a narrow strip stretched across the screen is enough
  const strip = () => { const c = document.createElement('canvas'); c.width = 4; return c; };
  const skyStrip = strip(), waterStrip = strip();

  const sharp = () => Math.min(devicePixelRatio || 1, 2);
  const keep = (c) => { pictures.add(c); c.version = (c.version || 0) + 1; };
  // a picture is as large as it appears on the screen; very soft ones may be painted smaller
  function render(piece, scale = 1) {
    const { x, y, w, h } = piece.box, oy = piece.oy || 0, k = Math.min(S * RES * scale, screen.max / Math.max(w, h) - .01);
    const c = piece.image || (piece.image = document.createElement('canvas'));
    c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, -x * k, -y * k);
    piece.paint(g);
    keep(c);
    // the same size on screen that the picture really covers
    piece.size = [(c.width * S * RES) / k, (c.height * S * RES) / k];
    piece.at = [(offX + x * S) * RES, (offY + (y + oy) * S) * RES];
    miniature(piece);
  }
  // a very small copy in ordinary memory, for the blurred glass
  function miniature(piece) {
    const { x, y, w, h } = piece.box, k = S / 16;
    const c = piece.mini || (piece.mini = document.createElement('canvas'));
    c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(k, 0, 0, k, -x * k, -y * k);
    piece.paint(g);
  }
  // draws a picture moved by (dx, dy), in the units of the scene
  function put(piece, dx, dy, alpha = 1) {
    screen.image(piece.image, piece.at[0] + dx * S * RES, piece.at[1] + dy * S * RES, piece.size[0], piece.size[1], alpha);
  }
  // the cat changes all the time, so it has a canvas of its own that is repainted and handed over every frame
  const catLayer = { box: { x: 0, y: 0, w: 270, h: 240 }, c: document.createElement('canvas') };
  function sizeLive() {
    const { x, y, w, h } = catLayer.box, k = S * RES, c = catLayer.c;
    c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    // start on a whole pixel, so the cat stays perfectly sharp
    const left = Math.round((offX + x * S) * RES), top = Math.round((offY + y * S) * RES);
    catLayer.at = [left, top]; catLayer.k = k;
    catLayer.x = (left / RES - offX) / S; catLayer.y = (top / RES - offY) / S;
    keep(c);
  }
  function begin(l) {
    const g = l.g || (l.g = l.c.getContext('2d'));
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, l.c.width, l.c.height);
    g.setTransform(l.k, 0, 0, l.k, -l.x * l.k, -l.y * l.k);
    return g;
  }
  // from the units of the scene to device pixels
  const px = (x) => (offX + x * S) * RES, py = (y) => (offY + y * S) * RES;
  function quadOf(p, q, r, s) { screen.triangle(p, q, r); screen.triangle(r, q, s); }
  // a rectangle of flat colour whose edges fade over one pixel, so it can move by any fraction of a pixel
  function softRect(x, y, w, h, rgb, a) {
    if (!screen.gl) { const g = screen.g; g.fillStyle = `rgb(${rgb.map((v) => Math.round(v * 255)).join()})`; g.globalAlpha = a; g.fillRect(x, y, w, h); g.globalAlpha = 1; return; }
    const f = .6, ax = x + f, ay = y + f, bx = x + w - f, by = y + h - f;
    const i = [[ax, ay, rgb, a], [bx, ay, rgb, a], [ax, by, rgb, a], [bx, by, rgb, a]];
    const o = [[x - f, y - f, rgb, 0], [x + w + f, y - f, rgb, 0], [x - f, y + h + f, rgb, 0], [x + w + f, y + h + f, rgb, 0]];
    quadOf(i[0], i[1], i[2], i[3]); quadOf(o[0], o[1], i[0], i[1]); quadOf(i[2], i[3], o[2], o[3]); quadOf(o[0], i[0], o[2], i[2]); quadOf(i[1], o[1], i[3], o[3]);
  }

  /* ---------- orbit lines: they circle the sun, pass behind it and flow around the mouse ---------- */
  const SEG = 320;
  const orbits = [
    { rx: 262, ry: 68, tilt: -.36, speed: .62, phase: 0, wob: .16, color: [1, .84, .9] },
    { rx: 168, ry: 42, tilt: .3, speed: -.88, phase: 2.4, wob: .22, color: [.8, .71, .94] },
  ];
  orbits.forEach((o) => { o.pts = Array.from({ length: SEG }, () => ({ x: 0, y: 0, ox: 0, oy: 0, tx: 0, ty: 0 })); });
  const pull = { x: SUN.x, y: SUN.y, force: 0 };
  function updateOrbits(t, dt, m) {
    // The mouse stretches the space around it, gently: it is followed with a delay and its strength fades in and out.
    if (m) {
      const dx = SUN.x - m.x, dy = SUN.y - m.y, len = Math.max(60, Math.hypot(dx, dy));
      const x = m.x + (dx / len) * 18, y = m.y + (dy / len) * 18;
      if (pull.force < .02) { pull.x = x; pull.y = y; }
      pull.x += (x - pull.x) * ease(3, dt); pull.y += (y - pull.y) * ease(3, dt);
    }
    pull.force += ((m ? 1 : 0) - pull.force) * ease(1.8, dt);
    const k = ease(3.2, dt);
    orbits.forEach((o, n) => {
      const tilt = o.tilt + Math.sin(t * .21 + n * 2) * o.wob;
      const ry = o.ry * (1 + .28 * Math.sin(t * .17 + n * 4));
      const c = Math.cos(tilt), s = Math.sin(tilt);
      o.head = (((o.phase + t * o.speed) % TAU) + TAU) % TAU;
      o.pts.forEach((p, i) => {
        const a = (i / SEG) * TAU, ex = Math.cos(a) * o.rx, ey = Math.sin(a) * ry;
        p.x = SUN.x + ex * c - ey * s; p.y = SUN.y + ex * s + ey * c;
        const vx = p.x - pull.x, vy = p.y - pull.y, f = pull.force * .72 * Math.exp(-(vx * vx + vy * vy) / 27000);
        p.tx = vx * f; p.ty = vy * f;
      });
      // average each displacement with its neighbours, which rounds off whatever is left of a sharp turn
      let sx = 0, sy = 0;
      const R = 9, at = (i) => o.pts[(i + SEG) % SEG];
      for (let i = -R; i <= R; i++) { sx += at(i).tx; sy += at(i).ty; }
      o.pts.forEach((p, i) => {
        p.ox += (sx / (2 * R + 1) - p.ox) * k; p.oy += (sy / (2 * R + 1) - p.oy) * k;
        sx += at(i + R + 1).tx - at(i - R).tx; sy += at(i + R + 1).ty - at(i - R).ty;
      });
    });
  }
  function onOrbit(o, a) {
    const at = (((a / TAU) % 1) + 1) % 1 * SEG, i = Math.floor(at) % SEG, f = at - Math.floor(at);
    const p = o.pts[i], q = o.pts[(i + 1) % SEG];
    return [p.x + p.ox + (q.x + q.ox - p.x - p.ox) * f, p.y + p.oy + (q.y + q.oy - p.y - p.oy) * f];
  }
  // half of an orbit as a list of cross-sections [x, y, normal x, normal y, width, opacity]
  const TAIL = 3.1;
  function sections(o, front) {
    const dir = Math.sign(o.speed), from = front ? 0 : Math.PI, list = [];
    const angles = Array.from({ length: SEG / 2 + 1 }, (_, i) => from + (i / SEG) * TAU);
    const head = o.head >= from && o.head <= from + Math.PI;
    if (head) angles.push(o.head - 1e-5 * dir, o.head + 1e-5 * dir);
    angles.sort((a, b) => a - b);
    angles.forEach((a) => {
      const behind = ((((o.head - a) * dir) % TAU) + TAU) % TAU, f = Math.max(0, 1 - behind / TAIL);
      const [x, y] = onOrbit(o, a), [ax, ay] = onOrbit(o, a - .02), [bx, by] = onOrbit(o, a + .02);
      const len = Math.hypot(bx - ax, by - ay) || 1;
      list.push([x, y, -(by - ay) / len, (bx - ax) / len, 1.35 + 2.5 * Math.pow(f, .9), .17 + .68 * Math.pow(f, 1.7)]);
    });
    return { list, head: head ? onOrbit(o, o.head) : null };
  }
  /* Each line is one continuous strip whose width and opacity change smoothly: no pieces are laid over
     each other, so nothing can show up as a brighter spot. */
  function disc(x, y, radius, rgb, a) {
    if (!screen.gl) { const g = screen.g; g.fillStyle = `rgba(${rgb.map((v) => Math.round(v * 255)).join()},${a})`; g.beginPath(); g.arc(x, y, radius, 0, TAU); g.fill(); return; }
    const N = 28, inner = Math.max(0, radius - .7), outer = radius + .7;
    for (let i = 0; i < N; i++) {
      const u = (i / N) * TAU, v = ((i + 1) / N) * TAU, cu = Math.cos(u), su = Math.sin(u), cv = Math.cos(v), sv = Math.sin(v);
      screen.triangle([x, y, rgb, a], [x + cu * inner, y + su * inner, rgb, a], [x + cv * inner, y + sv * inner, rgb, a]);
      quadOf([x + cu * inner, y + su * inner, rgb, a], [x + cv * inner, y + sv * inner, rgb, a], [x + cu * outer, y + su * outer, rgb, 0], [x + cv * outer, y + sv * outer, rgb, 0]);
    }
  }
  function paintOrbits(front, d) {
    const k = S * RES;
    orbits.forEach((o) => {
      const { list, head } = sections(o, front);
      if (screen.gl) {
        const edge = (s, side, soft) => {
          const half = Math.max(0, (s[4] * k) / 2 + (soft ? .75 : -.5)) * side;
          return [px(s[0] + d.x) + s[2] * half, py(s[1] + d.y) + s[3] * half, o.color, soft ? 0 : s[5]];
        };
        for (let i = 1; i < list.length; i++) {
          const a = list[i - 1], b = list[i];
          quadOf(edge(a, 1, true), edge(b, 1, true), edge(a, 1), edge(b, 1));
          quadOf(edge(a, 1), edge(b, 1), edge(a, -1), edge(b, -1));
          quadOf(edge(a, -1), edge(b, -1), edge(a, -1, true), edge(b, -1, true));
        }
      } else {
        const g = screen.g;
        g.strokeStyle = `rgba(${o.color.map((v) => Math.round(v * 255)).join()},.38)`; g.lineWidth = 1.8 * k; g.beginPath();
        list.forEach((s, i) => (i ? g.lineTo(px(s[0] + d.x), py(s[1] + d.y)) : g.moveTo(px(s[0] + d.x), py(s[1] + d.y))));
        g.stroke();
      }
      if (head) { disc(px(head[0] + d.x), py(head[1] + d.y), 11 * k, o.color, .22); disc(px(head[0] + d.x), py(head[1] + d.y), 4 * k, [1, .96, .98], 1); }
    });
  }

  /* ---------- shooting stars (screen space) ---------- */
  const shots = [];
  let nextShot = 2.5;
  function spawn(x, y) {
    if (shots.length > 5) return;
    const speed = 300 + Math.random() * 150;
    shots.push({ x: x ?? vw * (.35 + Math.random() * .7), y: y ?? vh * Math.random() * .32, vx: -speed * .91, vy: speed * .41, hx: -speed * .91, hy: speed * .41, age: 0, life: 1.7 + Math.random() * .6, trail: [] });
  }
  function drawShots(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.age += dt;
      if (mouse.on) {
        const dx = s.x - mouse.x, dy = s.y - mouse.y, d = Math.hypot(dx, dy) || 1, R = 190;
        if (d < R) {
          // steer sideways, to whichever side of the mouse the star is already on
          const len = Math.hypot(s.vx, s.vy), nx = -s.vy / len, ny = s.vx / len;
          const side = Math.sign(dx * nx + dy * ny) || 1, force = Math.pow(1 - d / R, 1.3) * 2600;
          s.vx += (nx * side * .8 + (dx / d) * .35) * force * dt;
          s.vy += (ny * side * .8 + (dy / d) * .35) * force * dt;
        }
      }
      s.vx += (s.hx - s.vx) * ease(2.2, dt); s.vy += (s.hy - s.vy) * ease(2.2, dt);
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.trail.unshift([s.x, s.y]); if (s.trail.length > 24) s.trail.pop();
      const a = Math.max(0, Math.sin(Math.min(1, s.age / s.life) * Math.PI));
      drawTrail(s.trail, a);
      if (s.age >= s.life) shots.splice(i, 1);
    }
  }
  // the whole tail is one tapered shape that fades towards its end, so nothing overlaps
  function drawTrail(tail, a) {
    const n = tail.length;
    if (n < 3) return;
    const rgb = [1, .9, .945];
    if (!screen.gl) {
      const g = screen.g, [hx, hy] = tail[0], [ex, ey] = tail[n - 1];
      const fill = g.createLinearGradient(hx * RES, hy * RES, ex * RES, ey * RES);
      fill.addColorStop(0, `rgba(255,230,241,${a * .92})`); fill.addColorStop(.45, `rgba(255,230,241,${a * .45})`); fill.addColorStop(1, 'rgba(255,230,241,0)');
      const side = (sign) => tail.map((p, j) => {
        const q = tail[Math.max(0, j - 1)], r = tail[Math.min(n - 1, j + 1)], dx = q[0] - r[0], dy = q[1] - r[1], len = Math.hypot(dx, dy) || 1, half = 1.4 * (1 - j / (n - 1)) * sign;
        return [(p[0] - (dy / len) * half) * RES, (p[1] + (dx / len) * half) * RES];
      });
      g.fillStyle = fill; g.beginPath();
      [...side(1), ...side(-1).reverse()].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.fill();
      disc(hx * RES, hy * RES, 1.4 * RES, rgb, a * .92);
      return;
    }
    const rows = tail.map((p, j) => {
      const q = tail[Math.max(0, j - 1)], r = tail[Math.min(n - 1, j + 1)], u = j / (n - 1);
      const dx = q[0] - r[0], dy = q[1] - r[1], len = Math.hypot(dx, dy) || 1;
      const half = 1.4 * (1 - u) * RES, opacity = a * (u < .45 ? .92 - (u / .45) * .47 : .45 * (1 - (u - .45) / .55));
      const x = p[0] * RES, y = p[1] * RES, nx = -dy / len, ny = dx / len;
      return [1, 1, -1, -1].map((side, i) => { const soft = i === 0 || i === 3, w = Math.max(0, half + (soft ? .75 : -.4)) * side; return [x + nx * w, y + ny * w, rgb, soft ? 0 : opacity]; });
    });
    for (let j = 1; j < n; j++) for (let i = 0; i < 3; i++) quadOf(rows[j - 1][i], rows[j][i], rows[j - 1][i + 1], rows[j][i + 1]);
    disc(tail[0][0] * RES, tail[0][1] * RES, 1.4 * RES, rgb, a * .92);
  }

  /* ---------- water glints ---------- */
  const glints = Array.from({ length: 80 }, () => ({ x: rnd(560, 1640), y: rnd(782, 932), w: rnd(30, 160), a: rnd(.1, .42), p: rnd(0, TAU), f: rnd(.35, .9) }));
  function drawGlints(t, d) {
    const rgb = [.953, .647, .729];
    glints.forEach((l) => {
      const k = .68 + .32 * Math.sin(t * l.f + l.p);
      softRect(px(l.x + d.x + Math.sin(t * .24 + l.p) * 13 + (l.w * (1 - k)) / 2), py(l.y + d.y), l.w * k * S * RES, 2 * S * RES, rgb, l.a * k);
    });
  }

  /* ---------- purring: synthesised here, so there is no sound file to license ---------- */
  const purr = (() => {
    let audio = null, gain = null, source = null, buffer = null, quiet = 0;
    function arm() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (audio || !AC) return;
      audio = new AC();
      gain = audio.createGain(); gain.gain.value = 0; gain.connect(audio.destination);
      audio.suspend();
    }
    // browsers allow sound only after a click or a key press
    addEventListener('pointerdown', arm, { once: true, passive: true });
    addEventListener('keydown', arm, { once: true });
    function breathe() {
      const rate = audio.sampleRate, length = Math.round(rate * 2.4);
      const b = audio.createBuffer(1, length, rate), out = b.getChannelData(0);
      let low = 0, low2 = 0, floor = 0, phase = 0, peak = 0, noise = 12345;
      for (let i = 0; i < length; i++) {
        const t = i / rate, inhale = t < 1.12;
        const u = inhale ? t / 1.12 : (t - 1.18) / 1.2;
        const breath = u > 0 && u < 1 ? Math.pow(Math.sin(u * Math.PI), .6) * (inhale ? .75 : 1) : 0;
        phase = (phase + (inhale ? 27 : 23) / rate) % 1;
        const pulse = phase < .12 ? phase / .12 : Math.exp(-(phase - .12) * 5.5);
        noise = (noise * 16807) % 2147483647;
        const white = noise / 1073741823 - 1;
        low += (white - low) * .055; low2 += (low - low2) * .09; floor += (low2 - floor) * .008;
        out[i] = ((low2 - floor) * 6 + Math.sin(t * TAU * 112) * .12) * pulse * breath;
        peak = Math.max(peak, Math.abs(out[i]));
      }
      for (let i = 0; i < length; i++) out[i] *= .9 / (peak || 1);
      return b;
    }
    return {
      set(level, dt) {
        if (!audio) return;
        if (level > .03 && !source) {
          audio.resume();
          buffer = buffer || breathe();
          source = audio.createBufferSource(); source.buffer = buffer; source.loop = true;
          source.connect(gain); source.start();
        }
        if (!source) return;
        gain.gain.setTargetAtTime(level > .03 ? level * .32 : 0, audio.currentTime, .16);
        quiet = level > .03 ? 0 : quiet + dt;
        if (quiet > 1) { source.stop(); source.disconnect(); source = null; audio.suspend(); }
      },
    };
  })();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cat.pet = 0; purr.set(0, 2); } else shots.length = 0; });

  /* ---------- the cat, sitting on the bridge and looking at the ruins ---------- */
  const cat = { x: 690, y: 716, s: 1.3, excite: 0, tail: 0, nextEar: 3, nextBlink: 4, blink: 0, near: 0, look: 0, angle: 0, pet: 0, last: null,
    asleep: false, sleep: 0, yawn: 0, awakeUntil: 0, nextNote: 0, nextZ: 0, nextHeart: 0, stir: 0,
    held: false, press: 0, pressSpeed: 0, bobPhase: 0, bob: 0, bass: 0, pom: 0, pomSpeed: 0, turned: 0 };
  const ears = [{ base: [-4.5, -6.5], tip: [-6, -23], a: 0, v: 0 }, { base: [4, -7.5], tip: [8, -22], a: 0, v: 0 }];
  // a point of an ear after bending: the base stays attached, the tip moves the most
  function bend(ear, x, y) {
    const [bx, by] = ear.base, ax = ear.tip[0] - bx, ay = ear.tip[1] - by;
    const along = clamp(((x - bx) * ax + (y - by) * ay) / (ax * ax + ay * ay), 0, 1);
    const turn = ear.a * Math.pow(along, 1.25), c = Math.cos(turn), s = Math.sin(turn), shrink = 1 - Math.abs(ear.a) * along * .1;
    return [bx + ((x - bx) * c - (y - by) * s) * shrink, by + ((x - bx) * s + (y - by) * c) * shrink];
  }
  function touchEars(p, dt) {
    const from = cat.last || p;
    const vx = p ? p[0] - from[0] : 0, vy = p ? p[1] - from[1] : 0, speed = Math.hypot(vx, vy);
    cat.last = p;
    ears.forEach((ear) => {
      let target = 0;
      if (p) {
        const [bx, by] = ear.base, ax = ear.tip[0] - bx, ay = ear.tip[1] - by, len = Math.hypot(ax, ay);
        // also check halfway to the previous position, so a quick stroke is not missed
        let d = Infinity;
        [p, [p[0] - vx / 2, p[1] - vy / 2]].forEach(([x, y]) => {
          const u = clamp(((x - bx) * ax + (y - by) * ay) / (len * len), .25, 1.1);
          d = Math.min(d, Math.hypot(x - bx - ax * u, y - by - ay * u));
        });
        if (d < 8) {
          const side = Math.sign(ax * (p[1] - by) - ay * (p[0] - bx)) || 1;
          target = -side * .55 * (1 - d / 8);
          ear.v += clamp((ax * vy - ay * vx) / len, -6, 6) * 1.5;
          cat.pet = Math.min(1, cat.pet + Math.min(speed, 8) * .045);
        }
      }
      ear.v += ((target - ear.a) * 170 - ear.v * 10) * dt;
      ear.a = clamp(ear.a + ear.v * dt, -1.15, 1.15);
    });
  }
  /* little signs that float up from the cat */
  const particles = [];
  function emit(kind, x, y, size = 1) {
    if (particles.length < 14) particles.push({ kind, x: cat.x + x, y: cat.y + y, size, age: 0, life: kind === 'z' ? 3 : 1.8, phase: Math.random() * TAU });
  }
  function drawParticles(g, dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) { particles.splice(i, 1); continue; }
      const u = p.age / p.life, pop = Math.min(1, p.age * 5), back = 1 + Math.sin(pop * Math.PI) * .35;
      g.save();
      g.globalAlpha = Math.min(1, (1 - u) * 2.2);
      g.translate(p.x + Math.sin(p.age * 2.6 + p.phase) * 5 + (p.kind === 'z' ? p.age * 9 : 0), p.y - p.age * (p.kind === 'z' ? 15 : 27));
      g.scale(p.size * pop * back * 1.3, p.size * pop * back * 1.3);
      if (p.kind === 'heart') {
        g.fillStyle = '#ff93ad'; g.beginPath(); g.moveTo(0, 5);
        g.bezierCurveTo(-8, 0, -7, -7.5, -2.8, -6.5); g.quadraticCurveTo(-.4, -5.8, 0, -3.5);
        g.quadraticCurveTo(.4, -5.8, 2.8, -6.5); g.bezierCurveTo(7, -7.5, 8, 0, 0, 5); g.fill();
      } else if (p.kind === 'note') {
        g.rotate(Math.sin(p.age * 3 + p.phase) * .25);
        g.fillStyle = g.strokeStyle = p.phase > Math.PI ? '#c9aef2' : '#ffc0d0'; g.lineWidth = 1.7; g.lineCap = 'round';
        g.beginPath(); g.ellipse(-2.5, 4.5, 3.2, 2.4, -.4, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(.4, 4); g.lineTo(.4, -7); g.quadraticCurveTo(2, -3.5, 5.5, -2.5); g.stroke();
      } else {
        g.fillStyle = p.kind === 'z' ? '#e7d7fb' : '#fff0f5';
        g.font = `800 ${p.kind === 'z' ? 11 : 17}px Nunito, sans-serif`; g.textAlign = 'center';
        g.fillText(p.kind, 0, 0);
      }
      g.restore();
    }
  }

  /* when the cat sleeps: at night, or when nothing has happened for a while */
  let lastInput = performance.now(), playing = false, night = false, nightChecked = -1e9;
  const isNight = () => { const h = new Date().getHours(); return h >= 23 || h < 6; };
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((n) => addEventListener(n, () => { lastInput = performance.now(); }, { passive: true }));
  function wake(t, seconds = 25) {
    if (cat.asleep || cat.sleep > .5) {
      for (let i = particles.length - 1; i >= 0; i--) if (particles[i].kind === 'z') particles.splice(i, 1);
      emit('!', 18, -66); cat.pressSpeed += 5;
    }
    cat.asleep = false; cat.yawn = 0; cat.awakeUntil = t + seconds; lastInput = performance.now();
  }
  addEventListener('music', (e) => {
    playing = e.detail;
    const t = performance.now() / 1000;
    if (playing) { if (!night) wake(t, 12); emit('note', 20, -62, 1.1); cat.nextNote = t + 1.1; ears.forEach((ear) => { ear.v += 5; }); }
   
  });
  function poke(t) {
    cat.pressSpeed += 6.5;
    if (cat.asleep) { wake(t); return; }
    cat.excite = 1; cat.awakeUntil = Math.max(cat.awakeUntil, t + 12);
    emit('heart', 8 + Math.random() * 22, -68, .9 + Math.random() * .35);
  }
  function moods(t, dt, m, speed) {
    if (t - nightChecked > 5) { nightChecked = t; night = isNight(); }
    const idle = (performance.now() - lastInput) / 1000;
    const tired = t > cat.awakeUntil && (night || (!playing && idle > 45));
    if (tired && !cat.asleep) { cat.asleep = true; cat.yawn = t < 6 ? 0 : 1.5; if (t < 6) cat.sleep = 1; }
    // a nap (not the night's sleep) also ends when the mouse keeps moving around the cat
    const close = m && Math.hypot(m.x - cat.x, m.y - (cat.y - 30)) < 120;
    cat.stir = close && speed > .3 && cat.pet < .1 && !night ? cat.stir + dt : Math.max(0, cat.stir - dt);
    if (cat.asleep && cat.stir > 1.4) wake(t, 20);
    if (cat.yawn > 0) cat.yawn = Math.max(0, cat.yawn - dt);
    const goal = cat.asleep && cat.yawn <= 0 ? 1 : 0;
    cat.sleep = clamp(cat.sleep + Math.sign(goal - cat.sleep) * dt * (goal ? .9 : 2.2), 0, 1);
    if (cat.sleep === 1 && t > cat.nextZ) { cat.nextZ = t + 1.7; emit('z', 30, -42, .8 + Math.random() * .4); }
    if (playing && cat.sleep < .5 && t > cat.nextNote) { cat.nextNote = t + 2.4 + Math.random() * 2.4; emit('note', -4 + Math.random() * 40, -64, .75 + Math.random() * .3); }
    if (cat.pet > .6 && t > cat.nextHeart) { cat.nextHeart = t + 1.3; emit('heart', 10 + Math.random() * 20, cat.sleep > .5 ? -46 : -68, .6); }
    // pressed down while the button is held, then it eases back up
    cat.pressSpeed += (((cat.held ? 1 : 0) - cat.press) * 120 - cat.pressSpeed * 15) * dt;
    cat.press = clamp(cat.press + cat.pressSpeed * dt, -.25, 1.15);
    if (cat.held) cat.awakeUntil = Math.max(cat.awakeUntil, t + 8);
  }

  // a winter hat pulled over the head and both ears: a tall cone whose top falls back, with a bobble at the end
  function hat(g, t, dt, turn) {
    const swing = clamp((turn - cat.turned) / Math.max(dt, .001), -3, 3) + ears[0].v * .12;
    cat.turned = turn;
    cat.pomSpeed += ((-cat.pom) * 55 - cat.pomSpeed * 5) * dt - swing * dt * 5;
    cat.pom = clamp(cat.pom + cat.pomSpeed * dt, -.7, .7);
    const px = -15.2 + cat.pom * 2.4, py = -11.6 - cat.pom * 2.2;
    // the head's own outline (the same curves the head is drawn with), cut to the part the hat band covers
    const cubic = (p, t) => { const u = 1 - t; return [0, 1].map((k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]); };
    const back = [[-9, 7], [-15, -3], [-8, -12], [2, -11]], front = [[2, -11], [9, -10], [11, -6], [12, -3]];
    const rim = [];
    for (let i = 0; i <= 14; i++) rim.push(cubic(back, .3 + (.7 * i) / 14));
    for (let i = 1; i <= 10; i++) rim.push(cubic(front, (.5 * i) / 10));
    const cloth = g.createLinearGradient(-14, -24, 10, -4);
    cloth.addColorStop(0, '#b42f59'); cloth.addColorStop(1, '#e8607f');
    g.fillStyle = cloth; g.lineCap = 'butt'; g.lineJoin = 'round';
    const end = rim[rim.length - 1];
    // one outline: the back wall of the cone sits on the head, the top bends over and hangs down behind it
    g.beginPath(); g.moveTo(...rim[0]);
    g.bezierCurveTo(-11.8, -6, -11.6, -10, -11.2, -12.6);
    g.lineTo(px + 2.2, py + .8);
    g.lineTo(px - 2, py - 1.6);
    g.bezierCurveTo(px - 1.6, py - 8, -9, -22.6, -3.5, -22.2);
    g.bezierCurveTo(3, -21.8, 8, -15, end[0], end[1]);
    for (let i = rim.length - 1; i >= 0; i--) g.lineTo(...rim[i]);
    g.closePath(); g.fill();
    // the fur band lies on the head, never beyond it
    g.save();
    g.beginPath(); g.moveTo(-9, 7); g.bezierCurveTo(-15, -3, -8, -12, 2, -11); g.bezierCurveTo(9, -10, 11, -6, 12, -3); g.quadraticCurveTo(17, -2, 16.5, 2); g.lineTo(2, 10); g.closePath(); g.clip();
    g.strokeStyle = '#faf3fa'; g.lineWidth = 6.4; g.lineCap = 'round';
    g.beginPath(); rim.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke();
    g.restore();
    g.fillStyle = '#faf3fa'; g.beginPath(); g.arc(px, py, 2.9, 0, TAU); g.fill();
    g.fillStyle = 'rgba(200,184,220,.55)'; g.beginPath(); g.arc(px + .3, py + 1.1, 1.7, 0, TAU); g.fill();
  }

  function drawCat(t, dt, m, star, d) {
    cat.excite *= Math.exp(-dt * .8);
    const hover = m && Math.hypot(m.x - cat.x, m.y - (cat.y - 40)) < 80;
    cat.near += ((hover ? 1 : 0) - cat.near) * ease(5, dt);
    moods(t, dt, m, cat.last ? 1 : 0);
    const asleep = cat.sleep >= .5;

    // the cat turns its head a little after the mouse when it is close, otherwise after a falling star
    const hx = cat.x + 8, hy = cat.y - 61;
    let want = 0, aim = cat.angle, target = null;
    const follow = (q, strength) => {
      const dx = q.x - hx, dy = q.y - hy;
      want = strength; target = q;
      aim = clamp(Math.atan2(dy, Math.max(Math.abs(dx), 60)) * .62, -.4, .36);
    };
    const reach = m ? clamp((330 - Math.hypot(m.x - hx, m.y - hy)) / 150, 0, 1) : 0;
    if (reach > .05) follow(m, reach);
    else if (star) follow(star, .7);
    if (cat.sleep > 0 || cat.yawn > 0) want = 0;
    cat.look += (want - cat.look) * ease(3.5, dt);
    cat.angle += (aim - cat.angle) * ease(cat.pet > .1 ? 1.2 : 5, dt);

    // nodding to music: a slow even swing, a little deeper when the bass is strong
    const dancing = playing && !asleep ? 1 : 0;
    cat.bob += (dancing - cat.bob) * ease(1.4, dt);
    cat.bass += (dancing * (window.musicBass || 0) - cat.bass) * ease(1.8, dt);
    cat.bobPhase += dt * TAU * .62;
    const nod = (.5 - .5 * Math.cos(cat.bobPhase)) * cat.bob * (.7 + Math.min(1, cat.bass * 2) * .6);
    const breath = Math.sin(t * (asleep ? 1.35 : 1.9)) * .6;
    const idle = -.1 + Math.sin(t * .37) * .045;
    const gape = cat.yawn > 0 ? Math.sin(clamp((1.5 - cat.yawn) / 1.3, 0, 1) * Math.PI) : 0;
    const turn = asleep ? .3 + breath * .012 - cat.pet * .05
      : idle + (cat.angle - idle) * cat.look * (1 - cat.pet * .6) * (1 - cat.press) + cat.pet * .06 - gape * .28 + nod * .055 + cat.press * .24;
    const headX = (asleep ? 13 : 6) + cat.press * 1.2, headY = (asleep ? -13 + breath * .7 + cat.press * 1.5 : -47 + breath * .5 + cat.press * 6.5) + nod * 1.5;
    const local = (q) => {
      const lx = (q.x - cat.x) / cat.s - headX, ly = (q.y - cat.y) / cat.s - headY, c = Math.cos(turn), s = Math.sin(turn);
      return [lx * c + ly * s, -lx * s + ly * c];
    };
    const p = m ? local(m) : null;
    cat.pet = Math.max(0, cat.pet - dt * .42);
    touchEars(p, dt);
    const happy = Math.min(1, cat.pet * 1.5);
    purr.set(happy, dt);
    const content = Math.max(happy, clamp(cat.press * 1.4, 0, 1));

    cat.tail += dt * (1.7 + cat.excite * 7 + cat.near * 2.5 * (1 - happy) - happy * .9 + (playing ? .7 : 0));
    if (t > cat.nextEar) { ears[Math.random() < .7 ? 0 : 1].v += asleep ? 4 : 7; cat.nextEar = t + 3 + Math.random() * 5; }
    if (t > cat.nextBlink) { cat.blink = 1; cat.nextBlink = t + 2.5 + Math.random() * 4; }
    cat.blink = Math.max(0, cat.blink - dt * 6);

    const ctx = begin(catLayer);
    ctx.translate(d.x, d.y);
    ctx.save();
    ctx.translate(cat.x, cat.y);
    ctx.scale(cat.s, cat.s);
    // lying down and getting up: the sitting cat squashes, then the sleeping one settles
    const u = asleep ? (cat.sleep - .5) * 2 : cat.sleep * 2;
    if (asleep) ctx.scale(1.12 - .12 * u, .72 + .28 * u); else ctx.scale(1 + .14 * u, 1 - .34 * u);
    ctx.scale(1 + cat.press * .055, 1 - cat.press * .085);
    const ink = '#1c1524';
    ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // tail: starts inside the haunch, so it can never detach; drawn in tapering steps
    const sw = Math.sin(cat.tail), sw2 = Math.sin(cat.tail - 1.1);
    const tail = (P, from, taper) => {
      const bez = (v, i) => (1 - v) ** 3 * P[0][i] + 3 * (1 - v) ** 2 * v * P[1][i] + 3 * (1 - v) * v * v * P[2][i] + v ** 3 * P[3][i];
      // one smooth tapering shape with rounded ends
      const N = 28, side = [[], []];
      let first, last;
      for (let i = 0; i <= N; i++) {
        const v = i / N, x = bez(v, 0), y = bez(v, 1), u = Math.min(1, v + .01), w = Math.max(0, v - .01);
        const angle = Math.atan2(bez(u, 1) - bez(w, 1), bez(u, 0) - bez(w, 0)), half = (from - v * taper) / 2;
        const nx = -Math.sin(angle) * half, ny = Math.cos(angle) * half;
        side[0].push([x + nx, y + ny]); side[1].push([x - nx, y - ny]);
        if (i === 0) first = [x, y, half, angle];
        if (i === N) last = [x, y, half, angle];
      }
      ctx.beginPath();
      side[0].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.arc(last[0], last[1], last[2], last[3] + Math.PI / 2, last[3] - Math.PI / 2, true);
      side[1].reverse().forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.arc(first[0], first[1], first[2], first[3] - Math.PI / 2, first[3] + Math.PI / 2, true);
      ctx.fill();
    };
    if (!asleep) tail([[-10, -7], [-30, 3], [-48 - sw * 3, -3 + sw * 2], [-41 + sw2 * 9, -24 - sw * 7 - cat.near * 8]], 9, 4.2);

    if (asleep) {
      // curled up: one soft mound
      ctx.beginPath(); ctx.moveTo(-23, 0);
      ctx.bezierCurveTo(-33, -9, -26, -27 - breath * 2, -7, -28 - breath * 2.2);
      ctx.bezierCurveTo(8, -29 - breath * 2, 21, -22, 23, -10);
      ctx.quadraticCurveTo(26, -1, 18, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,150,178,.5)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-20, -20); ctx.bezierCurveTo(-15, -25 - breath * 2, -8, -29 - breath * 2.2, 0, -27.5 - breath * 2); ctx.stroke();
    } else {
      // body: round haunch, curved back, chest and two front legs
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      ctx.bezierCurveTo(-23, -5, -22, -20, -11, -26);
      ctx.bezierCurveTo(-5 - breath, -31, -3 - breath, -37, 0, -45);
      ctx.lineTo(13, -43);
      ctx.bezierCurveTo(17 + breath, -35, 17 + breath, -27, 14, -19);
      ctx.bezierCurveTo(13, -12, 13, -6, 14, -3);
      ctx.quadraticCurveTo(19, -3, 19, 0);
      ctx.lineTo(8, 0); ctx.lineTo(7, -13); ctx.lineTo(4.5, -2);
      ctx.quadraticCurveTo(8, -2, 7, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,150,178,.6)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(14, -40); ctx.bezierCurveTo(17 + breath, -34, 17 + breath, -27, 14, -19); ctx.bezierCurveTo(13, -12, 13, -6, 14, -3); ctx.stroke();
      ctx.fillStyle = ink;
    }

    // head in profile, facing right, a little raised toward the towers
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(turn);
    const [back, front] = ears;
    const ear = (e, from, curves) => {
      ctx.beginPath(); ctx.moveTo(...bend(e, ...from));
      curves.forEach(([cx, cy, x, y]) => ctx.quadraticCurveTo(...bend(e, cx, cy), ...bend(e, x, y)));
      ctx.fill();
    };
    if (!WINTER) ear(back, [-10, -4], [[-10, -17, -6, -23], [0, -16, 1, -9]]);
    if (!WINTER) ear(front, [-1, -9], [[4, -19, 8, -22], [11, -13, 9, -6]]);
    ctx.beginPath();
    ctx.moveTo(-9, 7);
    ctx.bezierCurveTo(-15, -3, -8, -12, 2, -11);
    ctx.bezierCurveTo(9, -10, 11, -6, 12, -3);
    ctx.quadraticCurveTo(17, -2, 16.5, 2);
    ctx.quadraticCurveTo(15, 5, 12, 5.5);
    ctx.quadraticCurveTo(8, 10, 2, 10);
    ctx.closePath(); ctx.fill();
    // whiskers, eye and the pink light from the sun
    ctx.strokeStyle = 'rgba(240,190,210,.55)'; ctx.lineWidth = .7;
    ctx.beginPath(); ctx.moveTo(13, 2); ctx.quadraticCurveTo(20, 1, 25, -1); ctx.moveTo(13, 3.5); ctx.quadraticCurveTo(20, 4.5, 24, 6); ctx.stroke();
    let ex = 8.2, ey = -2.2;
    if (target) {
      const q = local(target), dx = q[0] - ex, dy = q[1] - ey, len = Math.hypot(dx, dy) || 1;
      ex += (dx / len) * .8 * cat.look; ey += (dy / len) * .8 * cat.look;
    }
    ctx.fillStyle = '#ffc0d0'; ctx.strokeStyle = '#ffc0d0'; ctx.lineWidth = 1.2;
    const peek = asleep && cat.near > .4 && content < .3;
    if (content > .35) { // eyes closed with pleasure
      ctx.beginPath(); ctx.moveTo(6.3, -1.7); ctx.quadraticCurveTo(8.2, -4.2, 10.1, -2.1); ctx.stroke();
    } else if ((asleep && !peek) || gape > .4) {
      ctx.beginPath(); ctx.moveTo(6.3, -2.9); ctx.quadraticCurveTo(8.2, -.7, 10.1, -3.1); ctx.stroke();
    } else {
      const open = peek ? .45 : (1 - cat.blink) * (1 - content);
      ctx.beginPath(); ctx.ellipse(ex, ey, 1.7, Math.max(.2, 2.1 * open), .2, 0, TAU); ctx.fill();
    }
    if (gape > .05) { // a yawn
      ctx.fillStyle = '#d96f92'; ctx.beginPath(); ctx.ellipse(11.5, 5.2, 3.4 * gape, 3 * gape, -.3, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,150,178,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (WINTER) ctx.moveTo(12.2, -3); // under the hat there is no ear to light up
    else { ctx.moveTo(...bend(front, 8, -21)); ctx.quadraticCurveTo(...bend(front, 10.5, -13), ...bend(front, 9, -7.5)); ctx.quadraticCurveTo(11.5, -5.5, 12.2, -3); } ctx.quadraticCurveTo(16.8, -2, 16.5, 2); ctx.stroke();
    if (WINTER) hat(ctx, t, dt, turn);
    ctx.restore();
    if (asleep) { // the tail wraps around in front
      const flick = Math.max(0, Math.sin(t * .9)) ** 8 * 5;
      const wrap = [[-21, -6], [-31, 6], [-2, 4], [22, -1 - flick]];
      ctx.strokeStyle = ink; tail(wrap, 8.5, 4.5);
      ctx.strokeStyle = 'rgba(255,160,190,.28)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-20, -6); ctx.bezierCurveTo(-25, 1, -3, 0, 20, -4 - flick); ctx.stroke();
    }
    ctx.restore();
    drawParticles(ctx, dt);
  }

  /* ---------- matte glass: one tiny blurred copy of the scene, a piece of it inside every panel ---------- */
  const heroText = [...document.querySelectorAll('#hero-base h1, #hero-base p')];
  const frost = (() => {
    const small = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d', { alpha: false, willReadFrequently: true })]; };
    const [raw, rg] = small(), [tiny, tg] = small();
    const panels = [...document.querySelectorAll('.glass, .pop')].map((el) => {
      const c = document.createElement('canvas');
      c.className = 'frost'; c.setAttribute('aria-hidden', 'true');
      el.prepend(c); el.classList.add('frosted');
      const popup = el.classList.contains('pop');
      return { el, c, g: c.getContext('2d', { willReadFrequently: true }), popup, shown: false, tint: popup ? 'rgba(61,48,77,.64)' : 'rgba(58,46,72,.46)' };
    });
    let sky = null, text = [], dirty = true;
    function paint() {
      const k = raw.width / vw, g = rg;
      g.setTransform(S * k, 0, 0, S * k, offX * k, offY * k);
      g.fillStyle = sky; g.fillRect(-PAD, -offY / S - PAD, W + PAD * 2, vh / S + PAD * 2);
      const blit = (p, d, alpha = 1) => { const { x, y, w, h } = p.box; g.globalAlpha = alpha; g.drawImage(p.mini, x, y + (p.oy || 0), w, h); g.globalAlpha = 1; };
      const list = (l, d) => l.forEach((p) => blit(p, d));
      blit(halo, 10); blit(sun, 10);
      wisps.forEach((w) => { g.save(); g.translate(w.start - 200, 0); blit(w, 7, w.alpha); g.restore(); });
      blit(distant, 9); list(farClouds, 13); blit(ruins, 17); list(midClouds, 22);
      g.fillStyle = WINTER ? '#77729c' : '#4e3c55'; g.fillRect(-PAD, 778, W + PAD * 2, H);
      if (WINTER) blit(ice, 22);
      blit(bridge, 28); list(frontClouds, 36);
      // the big text, so that it also shows blurred through the glass of the popups
      g.setTransform(k, 0, 0, k, 0, 0);
      g.fillStyle = '#fbeaf2'; g.textBaseline = 'middle';
      text.forEach((h) => { g.font = h.font; g.fillText(h.value, h.x, h.y, h.w); });
    }
    function fill(panel, kx, ky) {
      const { el, c, g, popup, tint } = panel;
      // a popup is measured at its resting place, so nothing has to be repainted while it springs open
      const r = popup ? { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight } : el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return;
      const w = Math.max(3, Math.round(r.width / 12)), h = Math.max(3, Math.round(r.height / 12));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      g.clearRect(0, 0, w, h);
      g.drawImage(tiny, r.left * kx, r.top * ky, r.width * kx, r.height * ky, 0, 0, w, h);
      g.fillStyle = tint; g.fillRect(0, 0, w, h);
    }
    return {
      off() { panels.forEach((p) => { p.el.classList.remove('frosted'); p.c.remove(); }); },
      resize() {
        raw.width = tiny.width = Math.ceil(vw / 16); raw.height = tiny.height = Math.ceil(vh / 16);
        sky = rg.createLinearGradient(0, -offY / S, 0, (vh - offY) / S);
        SKY().forEach(([at, color]) => sky.addColorStop(skyStop(at), color));
        text = heroText.map((el) => { const r = el.getBoundingClientRect(), css = getComputedStyle(el); return { value: el.textContent, font: `${css.fontWeight} ${css.fontSize} Nunito, sans-serif`, x: r.left, y: r.top + r.height / 2, w: r.width }; });
        dirty = true;
      },
      draw(every) {
        // Repainted only when the picture behind has actually moved, and a few times a second at most.
        // The glass is a still picture: it is repainted only when the layout changes (size, season, fonts)
        const changed = dirty;
        if (changed) {
          dirty = false;
          paint();
          if ('filter' in tg) tg.filter = 'blur(1px)';
          tg.drawImage(raw, 0, 0);
        }
        panels.forEach((panel) => {
          const visible = !panel.el.hidden;
          if (visible && (changed || !panel.shown)) fill(panel, tiny.width / vw, tiny.height / vh);
          panel.shown = visible;
        });
      },
    };
  })();

  /* ---------- matte glass is the only thing switched off when the device cannot keep up ---------- */
  // the background itself, the snow and the sharpness never change
  const wanted = window.SITE?.glass ?? 'auto'; // 'auto' | true (always on) | false (always off)
  let glassOn = wanted !== false;
  const watch = (() => {
    let frames = 0, spent = 0, bad = 0;
    return (gap) => {
      if (wanted !== 'auto' || !glassOn || performance.now() < 4000 || gap > .25 || document.hidden) return;
      frames++; spent += gap;
      if (spent < 2) return;
      bad = frames / spent < 50 ? bad + 1 : 0;
      frames = spent = 0;
      // three slow stretches of two seconds in a row
      if (bad >= 3) { glassOn = false; frost.off(); dispatchEvent(new CustomEvent('glass', { detail: false })); }
    };
  })();

  /* ---------- layout and animation ---------- */
  const SKY = () => (WINTER ? [[0, '#1e1e34'], [.55, '#47415f'], [.82, '#ac82a2'], [1, '#453a56']] : [[0, '#221d30'], [.55, '#4a3c57'], [.82, '#b57590'], [1, '#4a354d']]);
  const WATER = () => (WINTER ? [[0, '#9690bc'], [80, '#625f8a'], [200, '#3d3857']] : [[0, '#6a516f'], [130, '#46344e'], [240, '#35273e']]);
  const skyStop = (at) => clamp((offY + at * H * S) / vh, 0, 1);
  function paintStrips() {
    skyStrip.height = Math.max(2, Math.ceil(vh / 2));
    let g = skyStrip.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, skyStrip.height);
    SKY().forEach(([at, color]) => sky.addColorStop(skyStop(at), color));
    g.fillStyle = sky; g.fillRect(0, 0, 4, skyStrip.height); keep(skyStrip);
    const depth = Math.max(240, (vh - offY) / S - 778 + 60);
    waterStrip.height = Math.ceil(depth);
    g = waterStrip.getContext('2d');
    const water = g.createLinearGradient(0, 0, 0, depth);
    WATER().forEach(([y, color]) => water.addColorStop(y / depth, color));
    g.fillStyle = water; g.fillRect(0, 0, 4, waterStrip.height); keep(waterStrip);
  }
  function resize() {
    vw = innerWidth; vh = innerHeight; RES = sharp();
    S = Math.max(vw / W, vh / H);
    // on tall screens keep the cat and the sun in view
    offX = vw / vh < 1 ? Math.min(0, Math.max(vw - W * S, vw / 2 - 900 * S)) : (vw - W * S) / 2;
    offY = (vh - H * S) / 2;
    cat.x = vw / vh < 1 ? 835 : 690;
    cat.y = WINTER ? 712 : 716;
    catLayer.box.x = cat.x - 120; catLayer.box.y = cat.y - 215;
    canvas.width = Math.round(vw * RES); canvas.height = Math.round(vh * RES);
    canvas.style.width = `${vw}px`; canvas.style.height = `${vh}px`;
    paintStrips();
    render(halo, .5);
    [sun, distant, ...farClouds, ruins, ...windows, ...midClouds, bridge, ...frontClouds, ...wisps].forEach((p) => render(p));
    if (WINTER) [ice, ...garland].forEach((p) => render(p));
    sizeLive();
    frost.resize();
    frame(reduced ? 8000 : performance.now(), true);
    if (reduced) frost.draw(1);
  }

  // a value that swings evenly between low and 1
  const pulse = (t, low, seconds, phase) => low + (1 - low) * (.5 - .5 * Math.cos((t / seconds + phase) * Math.PI));
  let catWait = 1, catPara = { x: 9, y: 9 };
  function drawScene(t, dt, once) {
    const k = S * RES, cw = canvas.width, ch = canvas.height;
    const depth = (d) => ({ x: para.x * d, y: para.y * d * .55 });
    const layer = (list, d, sway) => { const p = depth(d); list.forEach((c) => put(c, p.x + (sway ? -c.amp * Math.cos(t * c.speed + c.phase * TAU) : 0), p.y)); };
    // mouse position in the coordinates of a layer that is shifted by the parallax
    const seen = (d) => (mouse.on ? { x: (mouse.x - offX) / S - d.x, y: (mouse.y - offY) / S - d.y } : null);

    screen.image(skyStrip, 0, 0, cw, ch);
    put(halo, 0, 0);
    stars.forEach((s, i) => {
      const x = (s.x * vw + para.x * 12 * S) * RES, y = (s.y * vh + para.y * 7 * S) * RES;
      // one in three twinkles
      const alpha = i % 3 ? .72 : pulse(t, .25, 1.4 + hash(i, 63) * 2.2, hash(i, 64) * 2);
      screen.sprite('star', x, y, s.s * 1.24 * RES * (64 / 52), alpha);
    });
    const shot = shots.length ? shots[shots.length - 1] : null;
    if (shot) drawShots(dt);

    const dw = depth(7), lane = W + 400;
    wisps.forEach((w) => put(w, dw.x - 200 + ((w.start + w.v * t) % lane), dw.y, w.alpha));
    const ds = depth(10);
    updateOrbits(t, dt, seen(ds));
    paintOrbits(false, ds);
    put(sun, ds.x, ds.y);
    layer([distant], 9); layer(farClouds, 13, true); layer([ruins], 17);
    const dr = depth(17);
    windows.forEach((w, i) => put(w, dr.x, dr.y, pulse(t, .55, 1.7 + i * .45, i * .61)));
    paintOrbits(true, ds);
    layer(midClouds, 22, true);
    const d22 = depth(22);
    screen.image(waterStrip, 0, py(778 + d22.y), cw, waterStrip.height * k);
    if (WINTER) {
      put(ice, d22.x, d22.y);
      sparkles.forEach((s, i) => {
        const u = (t / (3 + hash(i, 61) * 4) + hash(i, 62)) % 1, glow = u > .6 ? Math.sin(((u - .6) / .4) * Math.PI) : 0;
        if (glow > .01) screen.sprite('spark', px(s.x + d22.x), py(s.y + d22.y), 9 * RES * (.3 + .7 * glow), .95 * glow);
      });
    } else drawGlints(t, d22);

    const df = depth(28);
    put(bridge, df.x, df.y);
    if (WINTER) garland.forEach((g, i) => put(g, df.x, df.y, .71 + .29 * Math.cos((t / 3.3 + i / 3) * TAU)));
    // The cat is repainted every frame while anything about it changes (mouse near, being touched, music,
    // signs floating up, the parallax moving); sitting quietly it is repainted 20 times a second, which
    // is enough for breathing and a swaying tail and saves the work of sending a new picture each frame.
    catWait += dt;
    const head = mouse.on ? Math.hypot(mouse.x - (offX + cat.x * S), mouse.y - (offY + (cat.y - 60) * S)) < 340 * S : false;
    const busy = once || head || shot || playing || particles.length || cat.held || cat.press > .005 || Math.abs(cat.pressSpeed) > .05 || cat.pet > .01 || cat.excite > .03
      || cat.near > .01 || cat.look > .01 || cat.blink > 0 || cat.yawn > 0 || (cat.sleep > 0 && cat.sleep < 1) || Math.abs(cat.pom) > .01 || Math.abs(cat.pomSpeed) > .05
      || ears.some((e) => Math.abs(e.a) > .004 || Math.abs(e.v) > .05) || Math.abs(para.x - catPara.x) + Math.abs(para.y - catPara.y) > .0004;
    if (busy || catWait >= 1 / 20) {
      catPara.x = para.x; catPara.y = para.y;
      drawCat(t, catWait, seen(df), shot && shot.age < shot.life * .9 && shot.y < vh * .75 ? { x: (shot.x - offX) / S - df.x, y: (shot.y - offY) / S - df.y } : null, df);
      keep(catLayer.c); catWait = 0;
    }
    screen.image(catLayer.c, catLayer.at[0], catLayer.at[1], catLayer.c.width, catLayer.c.height);
    layer(frontClouds, 36, true);

    drawRain(t, dt, d22);
    if (WINTER) {
      const many = clamp((vw * vh) / (1920 * 1080), .35, 1.2);
      snow.forEach((f) => {
        const count = Math.min(f.n, Math.round(f.n * many)), fall = vh + 40;
        for (let i = 0; i < count; i++) {
          const p = f.list[i], size = (f.r[0] + p.size * (f.r[1] - f.r[0])) * 3.4;
          const x = p.x * (vw + 80) - 40 + Math.sin(t * (.55 + p.pace * .5) + p.size * 30) * f.d + para.x * f.par;
          const y = ((p.y * fall + t * f.v * (.85 + p.pace * .3)) % fall) - 20;
          screen.sprite('flake', x * RES, y * RES, size * RES, f.a);
        }
      });
    }
  }

  /* ---------- rain: follows the weather, or is switched by hand (rain() in the console, ?rain=1, rain: true in config.js) ---------- */
  const RAIN = [{ n: 150, len: [14, 26], v: 880, w: .9, a: .34, par: 30 }, { n: 80, len: [24, 44], v: 1250, w: 1.3, a: .48, par: 54 }]
    .map((f, k) => ({ ...f, list: Array.from({ length: f.n }, (_, i) => ({ x: hash(i, 120 + k * 10), y: hash(i, 121 + k * 10), size: hash(i, 122 + k * 10), pace: hash(i, 123 + k * 10) })) }));
  let rainK = 0, rainGoal = 0, rainPower = .8, rainByHand = null;
  const rainFromConfig = window.SITE?.rain;
  const asked = new URLSearchParams(location.search).get('rain');
  if (asked !== null) rainByHand = asked !== '0'; else if (typeof rainFromConfig === 'boolean') rainByHand = rainFromConfig;
  const setRain = () => { rainGoal = (rainByHand ?? rainByWeather) ? rainPower : 0; };
  let rainByWeather = false;
  addEventListener('weather', (e) => {
    const code = e.detail.code;
    rainByWeather = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
    rainPower = code >= 95 || code === 65 || code === 82 ? 1 : code === 63 || code === 81 ? .85 : code >= 51 && code <= 57 ? .45 : .65;
    setRain();
  });
  // rain() toggles, rain(true) starts it, rain(false) stops it
  window.rain = (on) => { rainByHand = on === undefined ? rainGoal === 0 : !!on; if (rainByHand) rainPower = Math.max(rainPower, .8); setRain(); return rainByHand; };
  setRain();
  function drawRain(t, dt, d22) {
    rainK += (rainGoal - rainK) * ease(1.1, dt);
    if (rainK < .01) return;
    const k = RES, cw = canvas.width, ch = canvas.height, fall = (vh + 120) * RES;
    // the whole scene gets a little darker and colder
    softRect(0, 0, cw, ch, [.09, .08, .17], .2 * rainK);
    const many = clamp((vw * vh) / (1920 * 1080), .4, 1.2) * rainK;
    const slant = .16, rgb = [.78, .85, 1];
    RAIN.forEach((f) => {
      const count = Math.round(f.n * many);
      for (let i = 0; i < count; i++) {
        const p = f.list[i], len = (f.r || f.len)[0] + p.size * (f.len[1] - f.len[0]), speed = f.v * (.9 + p.pace * .2);
        const y = ((p.y * fall + t * speed * k) % fall) - 60 * k;
        const x = p.x * (vw + 300) * k - 150 * k + y * slant + para.x * f.par * k;
        const hw = (f.w * k) / 2, ax = x + len * slant * k, ay = y + len * k, a = f.a * clamp(rainK * 1.2, 0, 1);
        quadOf([x - hw, y, rgb, 0], [x + hw, y, rgb, 0], [ax - hw, ay, rgb, a], [ax + hw, ay, rgb, a]);
      }
    });
    // rings where the drops hit the water
    for (let i = 0; i < Math.round(46 * rainK); i++) {
      const period = .8 + hash(i, 130) * .9, u = t / period + hash(i, 131), cycle = Math.floor(u), life = u - cycle;
      const x = 540 + hash(i + cycle * 7, 132) * 1160, y = 792 + hash(i + cycle * 5, 133) * 135;
      const w = (6 + life * 26) * S * RES;
      softRect(px(x + d22.x) - w / 2, py(y + d22.y), w, 1.3 * S * RES, [.88, .92, 1], .4 * (1 - life) * rainK);
    }
  }

  /* switching the season: the new one opens up in a circle around the button */
  let change = null;
  function setSeason(winter, x, y) {
    if (winter === WINTER) return;
    const before = document.createElement('canvas');
    // the old picture has to be copied right after it has been drawn
    if (!reduced) { frame(performance.now(), true); before.width = canvas.width; before.height = canvas.height; before.getContext('2d').drawImage(canvas, 0, 0); keep(before); }
    WINTER = winter;
    document.documentElement.classList.toggle('winter', WINTER);
    particles.length = 0;
    if (change) { pictures.delete(change.before); screen.forget(change.before); }
    change = reduced ? null : { before, x, y, start: performance.now() };
    resize();
    document.dispatchEvent(new CustomEvent('season', { detail: WINTER }));
  }

  let last = 0, drawn = 0;
  function frame(now, once) {
    if (!once) requestAnimationFrame(frame);
    if (!once && document.hidden) { last = now / 1000; return; } // nothing is drawn for a tab nobody sees
    const t = now / 1000, gap = t - last, dt = once ? 0 : Math.min(.05, Math.max(0, gap)) || .016;
    if (!once) { watch(gap); last = t; }
    // after a pause (hidden or covered window) start calmly instead of releasing everything that queued up
    if (!once && gap > .2) { shots.length = 0; particles.length = 0; nextShot = t + 1.5 + Math.random() * 3; }
    const tx = mouse.on ? .5 - mouse.x / vw : 0, ty = mouse.on ? .5 - mouse.y / vh : 0;
    para.x += (tx - para.x) * ease(2.6, dt); para.y += (ty - para.y) * ease(2.6, dt);
    if (!once && t > nextShot) { spawn(); nextShot = t + 2.5 + Math.random() * 4; }
    if (!screen.begin()) return;
    drawScene(t, dt, once);
    if (change) {
      const u = (performance.now() - change.start) / 1100;
      if (u >= 1) { pictures.delete(change.before); screen.forget(change.before); change = null; } else {
        const eased = 1 - Math.pow(1 - u, 3), reach = Math.hypot(Math.max(change.x, vw - change.x), Math.max(change.y, vh - change.y));
        screen.curtain(change.before, change.x * RES, change.y * RES, eased * (reach + 40) * RES, 40 * RES);
      }
    }
    screen.end();
    if (glassOn && !once) frost.draw(8);
  }

  /* the snowflake button; set winterButton: false in config.js to remove it */
  (() => {
    const button = document.getElementById('season');
    if (!button) return;
    if (window.SITE?.winterButton === false) { button.remove(); return; }
    button.setAttribute('aria-pressed', String(WINTER));
    button.addEventListener('click', () => {
      const r = button.getBoundingClientRect();
      setSeason(!WINTER, r.left + r.width / 2, r.top + r.height / 2);
      button.setAttribute('aria-pressed', String(WINTER));
      button.classList.remove('burst'); void button.offsetWidth; button.classList.add('burst');
      try { localStorage.setItem(SEASON_KEY, WINTER ? '1' : '0'); } catch { /* storage is off */ }
    });
  })();

  addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = e.pointerType !== 'touch' || e.buttons > 0; }, { passive: true });
  const release = (e) => { cat.held = false; if (e.pointerType === 'touch') mouse.on = false; };
  addEventListener('pointerup', release, { passive: true });
  addEventListener('pointercancel', release, { passive: true });
  addEventListener('blur', () => { cat.held = false; });
  document.documentElement.addEventListener('mouseleave', () => { mouse.on = false; });
  addEventListener('pointerdown', (e) => {
    if (e.target !== document.body && e.target.tagName !== 'MAIN') return;
    const x = (e.clientX - offX) / S, y = (e.clientY - offY) / S;
    if (Math.hypot(x - cat.x, y - (cat.y - 36)) < 62) { cat.held = true; poke(performance.now() / 1000); }
    else if (e.clientY < vh * .55) spawn(e.clientX, e.clientY);
  });
  let resizing = 0;
  addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(resize, 120); });
  // without motion the scene is static, but the glass still has to follow the layout
  const still = () => { frame(8000, true); if (glassOn) frost.draw(1); };
  if (reduced) { addEventListener('load', still); addEventListener('click', () => setTimeout(still, 30)); }
  resize();
  document.fonts?.ready.then(() => frost.resize());
  if (!reduced) requestAnimationFrame(frame);
})();
