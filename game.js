'use strict';
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const coarse = matchMedia('(pointer: coarse)').matches;

/* ---------- storage ---------- */
const load = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem('tt.' + key));
    return v && typeof v === 'object' && Array.isArray(v) === Array.isArray(fallback) ? v : fallback;
  } catch { return fallback; }
};
const save = (key, v) => { try { localStorage.setItem('tt.' + key, JSON.stringify(v)); } catch { /* storage unavailable */ } };

const OPTIONS = {
  mode: ['time', 'words', 'sentence', 'quote'],
  time: [15, 30, 60, 120],
  words: [10, 25, 50, 100],
  quote: ['short', 'medium', 'long'],
  sentence: [1, 3, 5],
  theme: ['walnut', 'lavender', 'grape', 'blue', 'forest', 'rose', 'mono'],
  physics: ['full', 'calm', 'off']
};
const S = {
  mode: 'time', time: 30, words: 25, quote: 'medium', sentence: 3, punctuation: false, numbers: false,
  theme: 'walnut', physics: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full',
  fontSize: 30, smoothCaret: true, liveWpm: true, fragile: false
};
for (const [k, v] of Object.entries(load('settings', {}))) {
  if (!(k in S) || typeof v !== typeof S[k]) continue;
  if (OPTIONS[k] ? OPTIONS[k].includes(v) : typeof v !== 'number' || Number.isFinite(v)) S[k] = v;
}
S.fontSize = clamp(S.fontSize, 18, 44);

/* ---------- balls: two coupled spring pendulums ---------- */
const balls = (() => {
  const cv = $('stage'), g = cv.getContext('2d'), DT = 1 / 240;
  const make = (name, r, base, side) => ({ name, r, base, side, a: side * .28, v: 0, l: base, vl: 0, q: 0, vq: 0, dir: 0, x: 0, y: 0, trail: [] });
  const B = [make('Ryder', 35, 118, -1), make('Parker', 38, 136, 1)];
  let col = {}, W = 0, H = 0, scale = 1, px = 0, py = 8, acc = 0, last = 0, time = 0;
  let speed = 0, target = 0, gold = false, idleFor = 9, scared = 0, pain = 0, flash = 0, cradle = 0;
  let party = null, resultMood = null, side = 1, nervous = 0;

  // One puncher stands on each side. t is seconds since the swing began; 1 means standing ready.
  const guys = [
    { side: -1, t: 1, hit: true, x: 0, y: 0, skin: '#eeb597', shirt: '#3d4048', sleeve: '#3d4048', legs: '#5f7ba3', hair: '#70503a', suit: false },
    { side: 1, t: 1, hit: true, x: 0, y: 0, skin: '#f0c9a8', shirt: '#7d8086', sleeve: '#8d9097', legs: '#696c73', hair: '#33261f', suit: true }
  ];
  const full = () => S.physics === 'full';
  const R = () => B[0].r + B[1].r;
  const rest = b => b.side * Math.asin(Math.min(.95, R() / 2 / b.l));

  function measure() {
    const box = cv.parentElement.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    if (!box.width) return;
    W = box.width; H = box.height;
    cv.width = Math.round(W * d); cv.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    const inResults = cv.parentElement.id === 'slotResults';
    // On the results page the pivot sits mid-canvas so the victory loop fits inside it.
    scale = inResults ? (H / 2 - 6) / 205 : Math.min(1, W / 390);
    px = W / 2; py = inResults ? H / 2 : 8;
  }
  function theme() {
    const c = getComputedStyle(document.documentElement);
    for (const k of ['ball', 'ball2', 'sack', 'ink', 'err', 'text', 'bg']) col[k] = c.getPropertyValue('--' + k).trim();
  }

  function step() {
    time += DT;
    speed += (target - speed) * DT * 2.5;
    idleFor += DT;
    scared = Math.max(0, scared - DT);
    pain = Math.max(0, pain - DT);
    flash = Math.max(0, flash - DT);
    cradle = Math.max(0, cradle - DT);
    nervous = Math.max(0, nervous - DT);
    const calm = full() ? 1 : .3;
    const grav = 2500 * (1 + speed / 110);
    const tired = idleFor > 3;
    const amp = (tired ? .07 : clamp(speed / 150, 0, 1) * .72) * calm;
    let len = 1;
    if (scared > 0) len *= .62; else if (tired) len *= 1.1;

    const off = B.map(b => b.a - rest(b)), mean = (off[0] + off[1]) / 2, mv = (B[0].v + B[1].v) / 2;
    const w = Math.sqrt(grav / 127), size = Math.hypot(mean, mv / w);
    B.forEach((b, i) => {
      let f = -(grav / b.l) * Math.sin(off[i]) - b.v * (cradle ? .35 : 1.1);
      if (!cradle) {
        f += (mean - off[i]) * 150 + (mv - b.v) * 7;
        if (amp > 0) f += (amp - size) * mv * 9 + (size < .02 ? .6 * Math.sign(mv || 1) : 0);
      }
      b.v = clamp(b.v + f * DT, -16, 16);
      b.a = clamp(b.a + b.v * DT, -1.35, 1.35);
      const goal = b.base * len, stiff = scared > 0 ? 260 : len < .9 || b.l < goal * .9 ? 40 : 200;
      b.vl += ((goal - b.l) * stiff - b.vl * 2 * Math.sqrt(stiff) * .6) * DT;
      b.l = clamp(b.l + b.vl * DT, 58, 175);
      b.vq += (-b.q * 900 - b.vq * 15) * DT;
      b.q += b.vq * DT;
      b.x = Math.sin(b.a) * b.l; b.y = Math.cos(b.a) * b.l;
    });
    const dx = B[1].x - B[0].x, dy = B[1].y - B[0].y, dist = Math.hypot(dx, dy) || 1, over = R() - dist;
    if (over > 0) {
      const push = over * .5;
      B[0].a -= push / B[0].l; B[1].a += push / B[1].l;
      const closing = B[0].v - B[1].v;
      if (closing > 0) {
        const e = cradle ? .93 : .3, v0 = B[0].v, v1 = B[1].v;
        B[0].v = ((1 - e) * v0 + (1 + e) * v1) / 2;
        B[1].v = ((1 + e) * v0 + (1 - e) * v1) / 2;
        if (closing > 1.2) {
          B.forEach(b => { b.vq = -Math.min(6, closing); b.dir = Math.atan2(dy, dx); });
        }
      }
    }
    for (const p of guys) {
      p.t = Math.min(1, p.t + DT);
      if (p.hit) continue;
      const b = B[p.side < 0 ? 0 : 1], other = B[p.side < 0 ? 1 : 0];
      p.x = b.x + p.side * (b.r + 10); p.y = b.y;
      if (p.t < .08) continue;
      p.hit = true;
      b.v -= p.side * 10 * calm; other.v -= p.side * 7 * calm;
      b.vq = -13 * calm; b.dir = 0;
      flash = .28; pain = .75;
    }
    if (party) { party.t += DT; if (party.t > 3) party = null; }
  }

  function sack(L, Rr) {
    const pad = 6;
    const tangent = (b, s) => {
      const d = Math.hypot(b.x, b.y) || 1;
      return [b.x + s * b.y / d * (b.r + pad), b.y - s * b.x / d * (b.r + pad)];
    };
    const l = tangent(L, -1), r = tangent(Rr, 1);
    g.fillStyle = flash ? col.err : col.sack;
    g.beginPath();
    g.moveTo(-7, -14);
    g.quadraticCurveTo(-9, l[1] * .5, l[0], l[1]);
    g.lineTo(L.x, L.y);
    const gap = clamp((Math.hypot(Rr.x - L.x, Rr.y - L.y) - R()) / 120, 0, 1), up = 1 - gap * .9;
    g.quadraticCurveTo((L.x + Rr.x) / 2 * up, (L.y + Rr.y) / 2 * up, Rr.x, Rr.y); g.lineTo(r[0], r[1]);
    g.quadraticCurveTo(9, r[1] * .5, 7, -14);
    g.fill();
    for (const b of [L, Rr]) { g.beginPath(); g.arc(b.x, b.y, b.r + pad, 0, 7); g.fill(); }
  }

  function mood() {
    if (pain) return 'pain';
    if (resultMood) return resultMood;
    if (scared || nervous) return 'worried';
    if (gold) return 'smug';
    return idleFor < 2 ? 'focused' : 'calm';
  }

  function face(b, m) {
    const s = b.r / 36, sway = clamp(b.v * .8, -4, 4);
    g.strokeStyle = g.fillStyle = col.ink;
    g.lineWidth = 2.6; g.lineCap = g.lineJoin = 'round';
    g.save(); g.scale(s, s); g.translate(sway, 2);
    for (const e of [-1, 1]) {
      const x = e * 10;
      g.beginPath();
      if (m === 'pain') { g.moveTo(x + e * 4, -9); g.lineTo(x - e * 3, -5); g.lineTo(x + e * 4, -1); g.stroke(); }
      else if (m === 'smug') { g.arc(x, -3, 4.5, Math.PI, 0); g.stroke(); }
      else if (m === 'focused') { g.arc(x, -3, 3, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + e * 5, -12); g.lineTo(x - e * 4, -9); g.stroke(); }
      else if (m === 'worried') { g.arc(x, -3, 3.6, 0, 7); g.fill(); g.beginPath(); g.moveTo(x + e * 5, -10); g.lineTo(x - e * 4, -14); g.stroke(); }
      else { g.arc(x, -4, 3, 0, 7); g.fill(); }
    }
    g.beginPath();
    if (m === 'pain') { g.ellipse(0, 11, 5, 6, 0, 0, 7); g.fill(); }
    else if (m === 'smug') { g.moveTo(-7, 8); g.quadraticCurveTo(3, 15, 9, 6); g.stroke(); }
    else if (m === 'focused') { g.moveTo(-5, 9); g.lineTo(5, 9); g.stroke(); }
    else if (m === 'worried') { g.moveTo(-7, 11); g.quadraticCurveTo(-3, 6, 0, 10); g.quadraticCurveTo(3, 14, 7, 9); g.stroke(); }
    else { g.moveTo(-6, 7); g.quadraticCurveTo(0, 12, 6, 7); g.stroke(); }
    g.restore();
  }

  function drawGuy(p) {
    const t = p.t, s = p.side;
    const reach = t < .08 ? t / .08 : 1 - clamp((t - .18) / .3, 0, 1);
    const home = Math.min(250, W / 2 / scale - 34), x = s * home + (p.x + s * 62 - s * home) * reach;
    const bob = Math.sin(time * 5 + s) * 1.5 * (1 - reach);
    // Local space faces the balls: negative x is toward them.
    g.save();
    g.translate(x, 0); g.scale(s, 1);
    const fx = (p.x - x) * s, guard = [-26, 128 + bob], fist = [guard[0] + (fx - guard[0]) * reach, guard[1] + (p.y - guard[1]) * reach];
    g.lineCap = g.lineJoin = 'round';
    const limb = (color, width, ...pts) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); pts.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); };
    limb(p.legs, 13, [5, 178], [-8 - reach * 10, 208]); limb(p.legs, 13, [9, 178], [18 + reach * 12, 208]);
    limb('#1d2230', 9, [-8 - reach * 10, 212], [-17 - reach * 10, 212]); limb('#1d2230', 9, [18 + reach * 12, 212], [9 + reach * 12, 212]);
    if (p.suit) limb(p.skin, 11, [14, 138], [10, 156], [-14, 140 + bob]);
    else { // the free hand carries a plate of poop
      const y = 172 + bob, tilt = reach * .12;
      limb(p.skin, 10, [10, 142], [4, 168], [-22, y + 4]);
      g.save(); g.translate(-36, y); g.rotate(tilt);
      g.fillStyle = '#c9c4ba'; g.beginPath(); g.ellipse(0, 2, 23, 5, 0, 0, 7); g.fill();
      g.fillStyle = '#f4efe6'; g.beginPath(); g.ellipse(0, 0, 23, 4.5, 0, 0, 7); g.fill();
      for (const [cx, cy, rx, ry, c] of [[0, -4, 15, 5.5, '#74451f'], [1, -11, 11, 5, '#85522a'], [-1, -17, 7, 4.5, '#74451f']]) {
        g.fillStyle = c; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 7); g.fill();
      }
      g.fillStyle = '#85522a'; g.beginPath(); g.moveTo(-6, -18); g.quadraticCurveTo(-1, -22, 1, -28); g.quadraticCurveTo(7, -22, 4, -17); g.fill();
      limb('#a87545', 1.8, [-9, -5], [-4, -6]); limb('#a87545', 1.8, [-5, -12], [-1, -13]);
      for (const f of [0, 2.4]) { // flies
        g.fillStyle = col.text; g.beginPath();
        g.arc(-15 + Math.cos(time * 4 + f) * 9, -20 + Math.sin(time * 6 + f) * 6, 1.5, 0, 7); g.fill();
      }
      g.restore();
    }
    g.fillStyle = p.shirt; g.beginPath(); g.ellipse(6, 154 + bob * .5, 20, 31, reach * -.15, 0, 7); g.fill();
    if (p.suit) {
      g.fillStyle = '#f4efe6'; g.beginPath(); g.moveTo(-13, 127); g.lineTo(5, 124); g.lineTo(-9, 158); g.fill();
      g.fillStyle = '#a03a34'; g.beginPath(); g.moveTo(-7, 127); g.lineTo(-1, 127); g.lineTo(-4, 146); g.lineTo(-8, 154); g.lineTo(-11, 146); g.fill();
    }
    g.save(); g.translate(1 - reach * 7, 106 + bob);
    if (!p.suit) limb(p.skin, 14, [4, 16], [6, 24]);
    g.fillStyle = p.skin; g.beginPath(); g.ellipse(0, 1, 19, 22, 0, 0, 7); g.fill();
    g.fillStyle = p.hair; g.beginPath();
    if (p.suit) { // glossy side sweep falling over the forehead
      g.moveTo(8, -21); g.quadraticCurveTo(-4, -9, -22, -8); g.quadraticCurveTo(-27, -26, -4, -28); g.quadraticCurveTo(24, -31, 21, 3); g.lineTo(14, 4); g.quadraticCurveTo(14, -12, 8, -21);
    } else { // short crop, high hairline
      g.moveTo(-12, -16); g.quadraticCurveTo(-3, -14, 4, -15); g.quadraticCurveTo(10, -10, 11, 3); g.lineTo(18, 4);
      g.quadraticCurveTo(23, -20, 6, -23); g.quadraticCurveTo(-7, -27, -12, -16);
    }
    g.fill();
    if (p.suit) limb('#5d493d', 1.8, [9, -24], [-4, -16], [-17, -13]);
    g.fillStyle = p.skin; g.beginPath(); g.arc(11, 4, 5, 0, 7); g.fill();
    g.beginPath(); g.ellipse(-18, 3, 5, 4, 0, 0, 7); g.fill();
    limb('#23180f', 2.6, [-17, -9], [-10, -6]); limb('#23180f', 2.6, [2, -9], [-5, -6]);
    g.fillStyle = '#23180f';
    for (const e of [-13, -2]) { g.beginPath(); g.arc(e, -2, 2.3, 0, 7); g.fill(); }
    if (p.suit) limb(p.hair, 2.4, [-14.5, 10], [-9, 8.5], [-3, 10]);
    else { limb('#c98a72', 1.8, [-15, 3], [-11, 3.5]); limb('#c98a72', 1.8, [-4, 3], [0, 3.5]); }
    g.fillStyle = '#5c241d';
    g.beginPath(); g.ellipse(-8, p.suit ? 15 : 12, 4 + reach * 2, 1.5 + reach * 3.5, 0, 0, 7); g.fill();
    g.restore();
    const elbow = [(2 + fist[0]) / 2 + 4 * (1 - reach), (138 + fist[1]) / 2 + 12 * (1 - reach)];
    limb(p.skin, 11, elbow, fist);
    limb(p.sleeve, 14, [2, 138], elbow);
    if (p.suit) limb(p.sleeve, 14, elbow, [elbow[0] + (fist[0] - elbow[0]) * .6, elbow[1] + (fist[1] - elbow[1]) * .6]);
    g.fillStyle = '#d8433b'; g.beginPath(); g.arc(fist[0], fist[1], 13, 0, 7); g.fill();
    g.fillStyle = '#f4efe6'; g.beginPath(); g.ellipse(fist[0] + 13, fist[1], 4, 9, 0, 0, 7); g.fill();
    if (t > .08 && t < .22) for (const a of [-1, -.35, .35, 1]) {
      const c = -Math.cos(a), q = Math.sin(a), d = 18 + (t - .08) * 120;
      limb(col.text, 3, [fist[0] + c * d, fist[1] + q * d * 1.7], [fist[0] + c * (d + 11), fist[1] + q * (d + 11) * 1.7]);
    }
    g.restore();
  }

  function draw() {
    g.clearRect(0, 0, W, H);
    g.save();
    g.translate(px, py); g.scale(scale, scale);
    const fighting = cv.parentElement.id === 'slotTest';
    if (fighting) for (const p of guys) if (p.t >= .5) drawGuy(p);
    if (party && party.t > 0 && full()) {
      const t = party.t, u = clamp(t / 1.15, 0, 1), bow = clamp((t - 1.3) / 1.5, 0, 1);
      g.rotate((u < .5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2) * Math.PI * 2 + Math.sin(bow * Math.PI) * .38);
      g.scale(1, 1 - Math.sin(bow * Math.PI) * .14);
    }
    for (const b of B) {
      if (gold && full()) {
        b.trail.push([b.x, b.y]); if (b.trail.length > 14) b.trail.shift();
        b.trail.forEach(([x, y], i) => {
          g.globalAlpha = i / b.trail.length * .13; g.fillStyle = '#e8bd3c';
          g.beginPath(); g.arc(x, y, b.r * (.6 + .4 * i / b.trail.length), 0, 7); g.fill();
        });
        g.globalAlpha = 1;
      } else b.trail.length = 0;
    }
    const order = [...B].sort((a, b) => a.x - b.x), m = mood();
    sack(order[0], order[1]);
    B.forEach((b, i) => {
      g.save(); g.translate(b.x, b.y); g.rotate(b.dir);
      const q = clamp(b.q, -.34, .34);
      g.scale(1 + q, 1 - q);
      g.fillStyle = flash ? col.err : gold ? ['#f0c648', '#e2b432'][i] : [col.ball, col.ball2][i];
      g.beginPath(); g.arc(0, 0, b.r, 0, 7); g.fill();
      g.rotate(-b.dir);
      g.fillStyle = 'rgba(255,255,255,' + (gold ? .75 : .4) + ')';
      g.beginPath(); g.ellipse(-b.r * .42, -b.r * .6, b.r * .24, b.r * .12, -.6, 0, 7); g.fill();
      face(b, m);
      g.restore();
    });
    g.fillStyle = col.text; g.textAlign = 'center';
    g.font = `600 ${Math.max(15, 13 / scale)}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
    for (const b of B) g.fillText(b.name, b.x, b.y + b.r + 8 + Math.max(15, 13 / scale));
    if (fighting) for (const p of guys) if (p.t < .5) drawGuy(p);
    g.restore();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000 || 0);
    last = now;
    if (S.physics === 'off' || !W) return;
    target = engine.recentSpeed();
    acc += dt;
    while (acc >= DT) { step(); acc -= DT; }
    draw();
  }

  return {
    start() { theme(); measure(); requestAnimationFrame(frame); },
    theme, measure,
    visible() { cv.style.visibility = S.physics === 'off' ? 'hidden' : ''; },
    move(slot) { $(slot).append(cv); measure(); },
    reset() {
      gold = false; scared = pain = flash = cradle = nervous = 0; party = resultMood = null; idleFor = 9;
      for (const p of guys) { p.t = 1; p.hit = true; }
      for (const b of B) { b.v *= .3; b.trail.length = 0; }
    },
    good(streak) {
      idleFor = 0; side = -side;
      const k = full() ? .22 : .06;
      B.forEach(b => { b.v += side * k; });
      if (streak >= 100) gold = true;
      if (streak % 25 === 0) {
        if (full()) { cradle = 1.7; B[1].v += 6.5; }
      }
    },
    bad(panic) {
      idleFor = 0; gold = false; nervous = 2.2; cradle = 0;
      side = -side;
      const p = guys[side < 0 ? 0 : 1];
      p.t = 0; p.hit = false;
      if (panic && full()) scared = 1.3;
    },
    result(m, celebrate) {
      resultMood = m; gold = celebrate; scared = cradle = pain = flash = 0;
      party = celebrate ? { t: -.45 } : null;
    },
    state: () => ({ a: B.map(b => b.a), l: B.map(b => b.l), gold, scared, pain, party: !!party, cradle, speed })
  };
})();

/* ---------- scoring (pure) ---------- */
// keys: [{t, ok}] every typed character; commits: [{t, n}] characters credited for correct words. Times in seconds.
function score(words, typed, idx, keys, commits, secs) {
  const mins = Math.max(secs, .001) / 60;
  const credited = commits.reduce((s, c) => s + c.n, 0);
  const good = keys.filter(k => k.ok).length;
  const chars = { correct: 0, incorrect: 0, extra: 0, missed: 0 };
  typed.forEach((t, i) => {
    const w = words[i];
    for (let j = 0; j < t.length; j++) j >= w.length ? chars.extra++ : t[j] === w[j] ? chars.correct++ : chars.incorrect++;
    if (i < idx) chars.missed += Math.max(0, w.length - t.length);
  });
  // One-second buckets; a tail shorter than half a second joins the bucket before it.
  const edges = [0];
  while (edges.at(-1) + 1 <= secs + 1e-9) edges.push(edges.at(-1) + 1);
  if (secs - edges.at(-1) >= .5 || edges.length === 1) edges.push(secs); else edges[edges.length - 1] = secs;
  const series = [];
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1], b = edges[i], end = i === edges.length - 1;
    const inside = keys.filter(k => k.t >= a && (k.t < b || end));
    const net = commits.filter(c => c.t < b || end).reduce((s, c) => s + c.n, 0);
    series.push({ t: b, raw: inside.length / 5 / (Math.max(b - a, .001) / 60), wpm: net / 5 / (Math.max(b, .001) / 60), typos: inside.filter(k => !k.ok).length });
  }
  const raws = series.map(p => p.raw), mean = raws.reduce((a, b) => a + b, 0) / raws.length;
  const sd = Math.sqrt(raws.reduce((a, b) => a + (b - mean) ** 2, 0) / raws.length);
  return {
    secs, chars, series,
    wpm: credited / 5 / mins, raw: keys.length / 5 / mins,
    acc: keys.length ? good / keys.length * 100 : 0,
    consistency: mean ? clamp(100 * (1 - sd / mean), 0, 100) : 0,
    errors: keys.filter(k => !k.ok).map(k => k.t)
  };
}

/* ---------- word generation ---------- */
function generator() {
  let prev = '', sentence = true;
  return () => {
    let w;
    do {
      w = S.numbers && Math.random() < .12 ? String(Math.floor(Math.random() * 10 ** (1 + Math.floor(Math.random() * 4)))) : pick(WORDS);
    } while (w === prev);
    prev = w;
    if (!S.punctuation) return w;
    if (sentence) w = w[0].toUpperCase() + w.slice(1);
    sentence = false;
    const r = Math.random();
    if (r < .1) { sentence = true; return w + pick(['.', '.', '.', '?', '!']); }
    if (r < .2) return w + ',';
    if (r < .23) return '"' + w + '"';
    if (r < .26) return '(' + w + ')';
    if (r < .28) return w + ';';
    if (r < .3) return w + ':';
    return w;
  };
}

/* ---------- typing engine ---------- */
const engine = (() => {
  const box = $('words'), caret = document.createElement('div');
  caret.id = 'caret';
  let T = null, charW = 18, lh = 51, view = 'test';
  const now = () => performance.now();

  function addWord(w) {
    const el = document.createElement('div');
    el.className = 'w';
    const spans = [...w].map(c => { const s = document.createElement('span'); s.textContent = c; el.append(s); return s; });
    const x = document.createElement('span');
    x.className = 'x'; el.append(x);
    box.append(el);
    T.words.push(w); T.els.push({ el, spans, x });
  }

  function start(repeat) {
    const old = T;
    if (old) clearInterval(old.timer);
    view = 'test';
    document.body.classList.remove('typing');
    $('results').hidden = true; $('test').hidden = false;
    balls.move('slotTest'); balls.reset();
    T = { mode: S.mode, repeat: !!repeat, words: [], els: [], typed: [''], idx: 0, keys: [], commits: [], misses: {}, typos: [], streak: 0, health: 100, began: 0, over: false, timer: 0, next: generator() };
    box.replaceChildren(caret);
    let words;
    if (repeat) words = old.words.slice();
    else if (S.mode === 'quote') {
      const pool = QUOTES[S.quote].filter(q => !old || q !== old.words.join(' '));
      words = pick(pool).split(' ');
    } else if (S.mode === 'sentence') {
      const pool = SENTENCES.slice(), out = [];
      while (out.length < S.sentence) out.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
      words = out.join(' ').split(' ');
    } else words = Array.from({ length: S.mode === 'words' ? S.words : 100 }, T.next);
    words.forEach(addWord);
    mob.reset();
    layout(); live();
    caret.classList.add('idle');
  }

  function layout() {
    const fs = Math.min(S.fontSize, Math.max(18, innerWidth * .058));
    lh = Math.round(fs * 1.7);
    const v = $('viewport').style;
    v.setProperty('--fs', fs + 'px'); v.setProperty('--lh', lh + 'px');
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden';
    probe.textContent = 'm'.repeat(50);
    box.append(probe);
    charW = probe.getBoundingClientRect().width / 50;
    probe.remove();
    T.pos = null;
    place();
  }

  function place() {
    const { el } = T.els[T.idx];
    if (!T.pos) T.pos = { x: el.offsetLeft, y: el.offsetTop };
    caret.style.transform = `translate(${T.pos.x + T.typed[T.idx].length * charW}px,${T.pos.y}px)`;
    const scroll = Math.max(0, Math.round(T.pos.y / lh) - 1) * lh;
    if (scroll !== T.scroll) { T.scroll = scroll; box.style.transform = `translateY(${-scroll}px)`; }
  }

  const secs = () => T.began ? (now() - T.began) / 1000 : 0;
  const timeUp = () => T.mode === 'time' && T.began && secs() >= S.time;

  function live() {
    const s = secs();
    const left = T.mode === 'time' ? Math.max(0, Math.ceil(S.time - s)) : `${T.idx}/${T.words.length}`;
    $('counter').textContent = left;
    const credited = T.commits.reduce((a, c) => a + c.n, 0);
    $('liveWpm').textContent = S.liveWpm && s >= 1 ? Math.round(credited / 5 / (s / 60)) + ' wpm' : '';
    $('health').hidden = !S.fragile;
    if (S.fragile) {
      $('healthText').textContent = 'health ' + T.health;
      $('healthBar').style.transform = `scaleX(${T.health / 100})`;
      $('health').classList.toggle('low', T.health <= 30);
    }
  }

  function tick() { if (timeUp()) finish(); else live(); }

  function record(ok, expected) {
    const t = secs();
    T.keys.push({ t, ok });
    if (ok) {
      T.streak++;
      if (T.streak % 10 === 0) T.health = Math.min(100, T.health + 2);
      balls.good(T.streak);
    } else {
      T.streak = 0;
      T.health = Math.max(0, T.health - 10);
      if (expected) { const k = expected.toLowerCase(); T.misses[k] = (T.misses[k] || 0) + 1; }
      T.typos.push(t);
      if (T.typos.length > 3) T.typos.shift();
      balls.bad(T.typos.length === 3 && t - T.typos[0] <= 2);
    }
    if (S.fragile) live();
  }

  function begin() {
    T.began = now();
    T.timer = setInterval(tick, 100);
    document.body.classList.add('typing');
    caret.classList.remove('idle');
  }

  function type(c) {
    if (view !== 'test' || T.over) return;
    if (timeUp()) return finish();
    const word = T.words[T.idx], typed = T.typed[T.idx];
    if (c === ' ' && !typed) return;
    if (!T.began) begin();
    document.body.classList.add('typing');
    const { el, spans, x } = T.els[T.idx], i = typed.length;

    if (c === ' ') {
      record(typed.length >= word.length, word[typed.length]);
      const last = T.idx === T.words.length - 1;
      if (typed === word) credit(word.length + (last ? 0 : 1));
      for (let j = i; j < word.length; j++) spans[j].className = 'miss';
      if (x.textContent) { x.textContent = '+' + x.textContent.length; x.classList.add('done'); }
      if (S.fragile && !T.health) return finish(true);
      if (last && T.mode !== 'time') { T.idx++; return finish(); }
      if (T.mode === 'time' && T.words.length - T.idx < 70) addWord(T.next());
      T.idx++;
      if (T.typed.length <= T.idx) T.typed.push('');
      T.pos = null;
      if (T.mode !== 'time') live();
      return place();
    }

    if (i >= word.length) {
      if (i - word.length >= 8) return;
      T.typed[T.idx] += c; x.textContent += c;
      record(false);
    } else {
      const ok = c === word[i];
      T.typed[T.idx] += c;
      spans[i].className = ok ? 'ok' : 'bad';
      record(ok, word[i]);
    }
    place();
    if (S.fragile && !T.health) return finish(true);
    if (T.mode !== 'time' && T.idx === T.words.length - 1 && T.typed[T.idx] === word) { credit(word.length); T.idx++; finish(); }
  }

  const credit = n => T.commits.push({ t: secs(), n });

  function erase(whole) {
    if (view !== 'test' || T.over || !T.began) return;
    if (timeUp()) return finish();
    if (!T.typed[T.idx]) {
      if (!T.idx || T.typed[T.idx - 1] === T.words[T.idx - 1]) return;
      T.idx--; T.pos = null;
      const e = T.els[T.idx], extra = T.typed[T.idx].slice(T.words[T.idx].length);
      e.x.classList.remove('done'); e.x.textContent = extra;
      e.spans.forEach(s => { if (s.className === 'miss') s.className = ''; });
      if (!whole) { live(); return place(); }
    }
    const { spans, x } = T.els[T.idx], word = T.words[T.idx];
    do {
      const i = T.typed[T.idx].length - 1;
      T.typed[T.idx] = T.typed[T.idx].slice(0, -1);
      if (i >= word.length) x.textContent = x.textContent.slice(0, -1);
      else spans[i].className = '';
    } while (whole && T.typed[T.idx]);
    place();
  }

  function finish(ruptured) {
    if (T.over || !T.began) return;
    const t = T.mode === 'time' && !ruptured ? S.time : secs();
    T.over = true;
    clearInterval(T.timer);
    const r = score(T.words, T.typed, T.idx, T.keys, T.commits, t);
    Object.assign(r, { mode: T.mode, ruptured: !!ruptured, repeat: T.repeat, misses: T.misses, words: T.words });
    view = 'results';
    $('typer').blur();
    document.body.classList.remove('typing');
    $('test').hidden = true; $('results').hidden = false;
    balls.move('slotResults');
    results.show(r);
  }

  return {
    start, layout, type, erase, finish, live,
    view: () => view,
    running: () => view === 'test' && !!T.began && !T.over,
    recentSpeed() {
      if (!T || !T.began || T.over) return 0;
      const s = secs();
      let n = 0;
      for (let i = T.keys.length - 1; i >= 0 && T.keys[i].t > s - 2; i--) n++;
      return n / 5 / (Math.min(2, Math.max(s, .8)) / 60);
    },
    get test() { return T; }
  };
})();

/* ---------- results ---------- */
const RANKS = [[130, 'The Golden Gonads'], [105, 'Steel Pair'], [85, 'Brass Pair'], [65, 'Swinger'], [45, 'Steady Sack'], [25, 'Low Hanger'], [0, 'Undescended']];
const n0 = v => String(Math.round(v));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const QUIPS = {
  ruptured: [
    r => `They held on for ${r.secs.toFixed(1)} seconds. A small service will be held.`,
    r => `${plural(r.errors.length, 'typo')} was more than they could carry.`.replace('typos was', 'typos were'),
    () => 'The specialist has seen the footage and would like you to come in.'],
  best: [
    r => `${n0(r.wpm)} words per minute, a personal best. They went all the way round.`,
    () => 'A personal best. They have asked for a moment alone.',
    () => 'You have never typed better. They have never hung prouder.',
    () => 'New record. Word will get around.',
    r => `${n0(r.wpm)} is the new number to beat. They will remember this day.`,
    () => 'A personal best. They bowed, and they meant it.'],
  sloppy: [
    r => `${plural(r.errors.length, 'typo')}. They felt each one.`,
    r => `${n0(r.acc)}% accuracy. The boys are out of breath.`,
    r => `That was ${plural(r.errors.length, 'punch').replace('punchs', 'punches')} in ${n0(r.secs)} seconds.`,
    () => 'They would like you to slow down, and to apologise.',
    () => 'Ice has been sent for.',
    () => 'You type like a man climbing a fence in the dark.',
    r => `${n0(r.raw)} raw speed, very little mercy.`],
  steady: [
    r => `${n0(r.consistency)}% consistency. You could hang a clock from them.`,
    () => 'Remarkably even. Neither one hung lower than expected.',
    () => 'No surprises, no sudden movements. They were grateful.',
    () => 'A smooth and level run. The left one nodded off.',
    r => `${n0(r.consistency)}% consistent. Clockmakers have been in touch.`,
    () => 'Perfect rhythm. They swung like a grandfather’s.'],
  fast: [
    r => `${n0(r.wpm)} words per minute. Both of them are proud.`,
    () => 'At that speed they were mostly horizontal.',
    () => 'They briefly experienced lift.',
    r => `${n0(r.wpm)} wpm. People nearby felt a breeze.`,
    () => 'Fast enough to require supportive underwear.',
    () => 'They have requested a helmet.',
    () => 'An impressive display, best viewed from a distance.'],
  slow: [
    r => `${n0(r.wpm)} words per minute. They barely stirred.`,
    () => 'A gentle outing. Nobody was hurt.',
    () => 'They used the time to think.',
    () => 'Unhurried. They hung, and they waited.',
    () => 'They have not dropped yet, but there is still time.',
    r => `${n0(r.secs)} quiet seconds, all things considered.`,
    () => 'Low and slow, as nature intended.'],
  middle: [
    r => `${n0(r.wpm)} words per minute. A respectable weight.`,
    () => 'Solid work. They gave a firm, approving sway.',
    () => 'Comfortably average, like most pairs.',
    r => `${n0(r.acc)}% accurate. They have known rougher hands.`,
    () => 'Nothing to hide and nothing to brag about.',
    () => 'A decent swing. The tailor need not be called.']
};
const hasExtras = mode => mode === 'time' || mode === 'words';
const pbKey = r => [r.mode, S[r.mode], hasExtras(r.mode) && S.punctuation ? 'p' : '', hasExtras(r.mode) && S.numbers ? 'n' : '', S.fragile ? 'f' : ''].join('|');
const modeName = r => [r.mode, S[r.mode], hasExtras(r.mode) && S.punctuation ? 'punctuation' : '', hasExtras(r.mode) && S.numbers ? 'numbers' : '', S.fragile ? 'fragile' : ''].filter(Boolean).join(' · ');
const validPb = p => p && Number.isFinite(p.wpm) && Number.isFinite(p.acc);

// Records used to be split by word list (six key parts). Fold them into the five-part keys, keeping the best.
{
  const old = load('pbs', {}), merged = {};
  for (const [k, p] of Object.entries(old)) {
    if (!validPb(p)) continue;
    const parts = k.split('|');
    if (parts.length === 6) parts.splice(2, 1);
    const key = parts.join('|'), m = merged[key], bestAcc = Math.max(p.bestAcc || p.acc, m?.bestAcc || 0);
    merged[key] = { ...(m && m.wpm > p.wpm ? m : p), bestAcc };
  }
  save('pbs', merged);
}

/* ---------- profile ---------- */
function openProfile() {
  if (engine.running()) engine.start();
  const pbs = load('pbs', {}), history = load('history', []), totals = load('totals', {});
  const recent = history.slice(-10), avg = k => recent.length ? recent.reduce((s, h) => s + h[k], 0) / recent.length : 0;
  const tests = totals.tests || history.length;
  $('pStats').replaceChildren(...[['tests', tests], ['average wpm, last 10', recent.length ? n0(avg('wpm')) : '–'], ['average accuracy, last 10', recent.length ? avg('acc').toFixed(1) + '%' : '–']].map(([k, v]) => {
    const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v; d.append(dt, dd); return d;
  }));
  const unit = { time: v => v + ' seconds', words: v => v + ' words', sentence: v => v === 1 ? '1 sentence' : v + ' sentences', quote: v => v + ' quote' };
  $('pTable').innerHTML = '<thead><tr><th>test<th>best wpm<th>best accuracy</tr></thead>' + OPTIONS.mode.map(m => '<tbody>' + OPTIONS[m].map(v => {
    const all = Object.entries(pbs).filter(([k, p]) => k.startsWith(`${m}|${v}|`) && validPb(p)).map(([, p]) => p);
    const acc = Math.floor(Math.max(0, ...all.map(p => p.bestAcc || p.acc)) * 10) / 10;
    return `<tr class="${all.length ? '' : 'none'}"><th scope="row">${unit[m](v)}<td>${all.length ? n0(Math.max(...all.map(p => p.wpm))) : '–'}<td>${all.length ? acc + '%' : '–'}</tr>`;
  }).join('') + '</tbody>').join('');
  away(false);
  $('profile').showModal();
}

const results = (() => {
  let R = null, summary = '';

  function show(r) {
    R = r;
    const total = r.chars.correct + r.chars.incorrect + r.chars.extra;
    const invalid = !total || r.acc < 50;
    const pbs = load('pbs', {}), key = pbKey(r), old = validPb(pbs[key]) ? pbs[key] : null;
    const counts = !invalid && !r.ruptured && !r.repeat && r.wpm > 0;
    const best = counts && (!old || r.wpm > old.wpm);
    if (counts) {
      const bestAcc = Math.max(r.acc, old?.bestAcc || old?.acc || 0);
      pbs[key] = { ...(best ? { wpm: r.wpm, acc: r.acc, at: Date.now() } : old), bestAcc };
      save('pbs', pbs);
    }
    if (!invalid) {
      const totals = load('totals', {});
      save('totals', { tests: (totals.tests || load('history', []).length) + 1 });
      save('history', [...load('history', []), { mode: modeName(r), wpm: +r.wpm.toFixed(2), acc: +r.acc.toFixed(2), at: Date.now() }].slice(-100));
    }

    const rank = RANKS.find(([m]) => Math.round(r.wpm) >= m)[1];
    const group = r.ruptured ? 'ruptured' : best ? 'best' : r.acc < 88 ? 'sloppy' : r.wpm >= 85 ? 'fast' : r.consistency >= 82 ? 'steady' : r.wpm < 40 ? 'slow' : 'middle';
    $('rank').textContent = r.ruptured ? 'Ruptured.' : invalid ? 'Invalid' : rank;
    $('quip').textContent = invalid && !r.ruptured ? 'invalid, please handle with care' : pick(QUIPS[group])(r);
    $('rWpm').textContent = n0(r.wpm);
    $('rAcc').textContent = (Math.floor(r.acc * 10) / 10).toFixed(r.acc === 100 ? 0 : 1) + '%';
    let pb;
    if (best) pb = old ? `New personal best, up ${(r.wpm - old.wpm).toFixed(1)} from ${old.wpm.toFixed(1)} wpm` : 'First personal best for this mode';
    else pb = (old ? `Personal best ${old.wpm.toFixed(1)} wpm, ${Math.abs(old.wpm - r.wpm).toFixed(1)} ${r.wpm > old.wpm ? 'below' : 'above'} this run` : 'No personal best for this mode yet')
      + (r.repeat ? '. Repeated words do not count.' : r.ruptured ? '. Ruptured runs do not count.' : '');
    $('pb').textContent = pb;

    const missed = Object.entries(r.misses).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${c} ×${n}`).join('  ') || 'none';
    const c = r.chars;
    $('stats').replaceChildren(...[
      ['mode', modeName(r)], ['raw', n0(r.raw)], ['consistency', n0(r.consistency) + '%'],
      ['correct / incorrect / extra / missed', `${c.correct} / ${c.incorrect} / ${c.extra} / ${c.missed}`],
      [r.ruptured ? 'survived' : 'time', r.secs.toFixed(1).replace('.0', '') + 's'], ['most missed', missed]
    ].map(([k, v]) => {
      const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = k; dd.textContent = v; d.append(dt, dd); return d;
    }));
    $('table').innerHTML = '<table><tr><th>second<th>wpm<th>raw<th>typos</tr>' + r.series.map(p => `<tr><td>${+p.t.toFixed(1)}<td>${n0(p.wpm)}<td>${n0(p.raw)}<td>${p.typos}</tr>`).join('') + '</table>';
    summary = `testicle typing: ${$('rank').textContent}\n${n0(r.wpm)} wpm, ${$('rAcc').textContent} accuracy, ${n0(r.raw)} raw, ${n0(r.consistency)}% consistency\n${modeName(r)}\n${$('quip').textContent}`;
    $('copy').textContent = 'copy result';
    draw();
    scrollTo(0, 0);
    balls.result(invalid || r.ruptured ? 'pain' : best || r.wpm >= 85 ? 'smug' : r.acc < 88 ? 'worried' : 'calm', best);
  }

  function draw() {
    if (!R) return;
    const box = $('chart'), W = box.clientWidth, H = box.clientHeight, L = 40, Rt = 10, Tp = 10, Bm = 24;
    if (!W) return;
    const s = R.series, max = Math.max(20, ...s.map(p => Math.max(p.raw, p.wpm)));
    const unit = [10, 20, 25, 50, 100, 200, 500, 1000].find(u => max / u <= 4) || Math.ceil(max / 4), top = Math.ceil(max / unit) * unit;
    const t0 = s.length > 1 ? s[0].t : 0, t1 = s.at(-1).t;
    const X = t => L + (W - L - Rt) * clamp((t - t0) / (t1 - t0 || 1), 0, 1), Y = v => Tp + (H - Tp - Bm) * (1 - v / top);
    const path = k => s.length > 1 ? 'M' + s.map(p => X(p.t).toFixed(1) + ' ' + Y(p[k]).toFixed(1)).join('L') : `M${L} ${Y(s[0][k])}H${W - Rt}`;
    const rawAt = t => {
      const i = s.findIndex(p => p.t >= t);
      if (i <= 0) return s[i < 0 ? s.length - 1 : 0].raw;
      const a = s[i - 1], b = s[i];
      return a.raw + (b.raw - a.raw) * (t - a.t) / (b.t - a.t);
    };
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="WPM and raw speed for each second">`;
    for (let v = 0; v <= top; v += unit) svg += `<path class="grid" d="M${L} ${Y(v)}H${W - Rt}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    const gap = Math.max(1, Math.ceil(s.length / Math.max(2, Math.floor(W / 70))));
    s.forEach((p, i) => { if (i % gap === 0 && (i === s.length - 1 || X(t1) - X(p.t) > 24) || i === s.length - 1) svg += `<text x="${X(p.t)}" y="${H - 5}" text-anchor="${i === s.length - 1 ? 'end' : 'middle'}">${+p.t.toFixed(1)}s</text>`; });
    svg += `<path class="lr" d="${path('raw')}"/><path class="lw" d="${path('wpm')}"/>`;
    for (const t of R.errors) svg += `<path class="le" d="M${X(t) - 4} ${Y(rawAt(t)) - 4}l8 8m0-8l-8 8"/>`;
    box.innerHTML = svg + '<path class="cross"/></svg>';
    const tip = $('tip'), cross = box.querySelector('.cross');
    box.onpointermove = e => {
      const r = box.getBoundingClientRect(), x = e.clientX - r.left;
      const p = s.reduce((a, b) => Math.abs(X(b.t) - x) < Math.abs(X(a.t) - x) ? b : a);
      cross.setAttribute('d', `M${X(p.t)} ${Tp}V${H - Bm}`);
      tip.textContent = `${+p.t.toFixed(1)}s\nwpm ${n0(p.wpm)}\nraw ${n0(p.raw)}\ntypos ${p.typos}`;
      tip.hidden = false;
      const tx = X(p.t) + 12;
      tip.style.left = (tx + tip.offsetWidth > W ? X(p.t) - tip.offsetWidth - 12 : tx) + 'px';
    };
    box.onpointerleave = () => { tip.hidden = true; cross.removeAttribute('d'); };
  }

  async function copy() {
    let ok = true;
    try { await navigator.clipboard.writeText(summary); }
    catch {
      const t = document.createElement('textarea');
      t.value = summary; document.body.append(t); t.select();
      ok = document.execCommand('copy'); t.remove();
    }
    $('copy').textContent = ok ? 'copied' : 'copy failed';
  }
  return { show, draw, copy };
})();

/* ---------- touch keyboards: diff a hidden input ---------- */
const mob = (() => {
  const el = $('typer');
  let shadow = ' ';
  const reset = () => { el.value = shadow = ' '; };
  el.addEventListener('input', e => {
    if (!coarse || e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') return reset();
    const v = el.value;
    let same = 0;
    while (same < v.length && same < shadow.length && v[same] === shadow[same]) same++;
    for (let i = shadow.length; i > same; i--) engine.erase(false);
    for (const c of v.slice(same)) engine.type(c.replace(/[‘’]/, "'").replace(/[“”]/, '"'));
    shadow = v;
    if (!v || v.length > 40 && v.endsWith(' ')) reset();
  });
  return { reset };
})();

/* ---------- keyboard ---------- */
const dialog = $('settings'), modalOpen = () => !!document.querySelector('dialog[open]');
document.addEventListener('keydown', e => {
  if (modalOpen()) return;
  away(false);
  if (e.isComposing || e.key === 'Process') return;
  if (e.key === 'Escape') { e.preventDefault(); return openSettings(); }
  const a = document.activeElement, idle = !a || a === document.body || a === $('typer');
  if (e.key === 'Tab') {
    if (!e.shiftKey && (idle || engine.running())) {
      e.preventDefault();
      document.body.classList.remove('typing');
      $(engine.view() === 'test' ? 'restart' : 'next').focus();
    }
    return;
  }
  if (engine.view() !== 'test') return;
  const alt = e.ctrlKey && e.altKey;
  if (e.key === 'Backspace') {
    e.preventDefault();
    return engine.erase(e.ctrlKey || e.altKey);
  }
  if (e.key.length !== 1 || e.metaKey || e.ctrlKey && !alt) return;
  if (!idle) { if (e.key === ' ') return; a.blur(); }
  e.preventDefault();
  if (!e.repeat) engine.type(e.key);
});

/* ---------- focus and mouse ---------- */
function away(on) {
  const show = on && engine.view() === 'test' && !modalOpen();
  $('away').hidden = !show;
  $('viewport').classList.toggle('away', show);
}
addEventListener('blur', () => away(true));
addEventListener('focus', () => away(false));
$('viewport').addEventListener('click', () => { away(false); if (coarse) $('typer').focus({ preventScroll: true }); });
document.addEventListener('pointermove', e => { if (e.movementX || e.movementY) document.body.classList.remove('typing'); });
document.addEventListener('pointerdown', () => document.body.classList.remove('typing'));
let resizing;
addEventListener('resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { balls.measure(); if (engine.view() === 'test') engine.layout(); else results.draw(); }); });

/* ---------- mode bar ---------- */
function bar() {
  const group = (label, items) => {
    const d = document.createElement('div');
    d.setAttribute('role', 'group'); d.setAttribute('aria-label', label);
    for (const [text, on, act] of items) {
      const b = document.createElement('button');
      b.textContent = text; b.setAttribute('aria-pressed', on);
      b.onclick = () => { act(); save('settings', S); bar(); engine.start(); };
      d.append(b);
    }
    return d;
  };
  const choose = k => OPTIONS[k].map(v => [v, S[k] === v, () => { S[k] = v; }]);
  const toggle = k => [k, S[k], () => { S[k] = !S[k]; }];
  const gen = S.mode === 'time' || S.mode === 'words', parts = [];
  if (gen) parts.push(group('Extras', [toggle('punctuation'), toggle('numbers')]));
  parts.push(group('Mode', choose('mode')));
  parts.push(group('Length', choose(S.mode)));
  $('bar').replaceChildren(...parts);
}

/* ---------- settings ---------- */
function apply() {
  document.documentElement.dataset.theme = S.theme;
  $('viewport').classList.toggle('smooth', S.smoothCaret);
  balls.theme(); balls.visible();
}
function openSettings() {
  if (engine.running()) engine.start();
  for (const el of dialog.querySelectorAll('[name]')) el.type === 'checkbox' ? el.checked = S[el.name] : el.value = S[el.name];
  away(false);
  dialog.showModal();
}
dialog.addEventListener('input', e => {
  const el = e.target;
  S[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
  save('settings', S);
  apply();
  if (engine.view() === 'test') { engine.layout(); engine.live(); }
});
for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => document.activeElement?.blur());
dialog.querySelector('[name=theme]').replaceChildren(...OPTIONS.theme.map(t => new Option(t)));

$('openSettings').onclick = openSettings;
$('openProfile').onclick = openProfile;
for (const id of ['restart', 'next', 'logo']) $(id).onclick = e => { e.currentTarget.blur(); engine.start(); };
$('again').onclick = e => { e.currentTarget.blur(); engine.start(true); };
$('copy').onclick = results.copy;

apply(); bar(); engine.start(); balls.start();
document.fonts?.ready.then(() => { if (engine.view() === 'test') engine.layout(); });
