// The ship at the size and speed of the game: the "Real size" view (with a second ship beside it) and the test flight.
// FlightCore holds the numbers and has no page in it, so it can be tested on its own. How the game moves a ship was worked out from watching and
// reading its public page (December 2026) and written anew here; the size rule was checked on all 34 vanilla ships.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FlightCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TICK = 60;                                             // the game moves everything 60 times a second
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
  // a stat is one number, or a pair: without upgrades | with all of them. up: 0 .. 1
  const stat = (v, up) => (Array.isArray(v) ? num(v[0]) * (1 - up) + num(v[v.length - 1], num(v[0])) * up : num(v));
  const keep = a => Math.pow(.5, Math.max(0, a) / 3000);       // the share of the old speed left after one tick: half of the gap to the wanted speed closes in 3000 / acceleration ticks

  // The ship's stats as the numbers of one tick. mod: the speed factor of the game mode (1.2 in Team and Survival, 1 elsewhere).
  function params(ship, up = 1, mod = 1) {
    const s = (ship && ship.specs) || {}, m = s.ship || {}, g = s.generator || {}, d = m.dash;
    return {
      speed: .004 * stat(m.speed, up) * mod, hold: keep(stat(m.acceleration, up)), accel: stat(m.acceleration, up), turn: .0015 * stat(m.rotation, up),
      energy: stat(g.capacity, up), reload: stat(g.reload, up) / TICK,
      dash: d && typeof d === 'object' ? { speed: .004 * stat(d.speed, up) * mod, burst: .004 * stat(d.burst_speed, up) * mod, hold: keep(stat(d.acceleration, up)), start: stat(d.initial_energy, up), cost: stat(d.energy, up) / TICK, wait: TICK / Math.max(.1, stat(d.rate, up) || 1) } : null,
    };
  }
  const start = p => ({ x: 0, y: 0, vx: 0, vy: 0, r: Math.PI / 2, w: 0, energy: p.energy, dash: false, held: false, wait: 0 });
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };

  // One tick. u: { aim (the wanted heading), thrust, back, fire, rcs }
  function step(p, s, u) {
    const gap = wrap(u.aim - s.r);
    s.w = Math.abs(gap) < 5 * p.turn ? .2 * gap : .8 * s.w + .2 * p.turn * Math.sign(gap);
    s.r = wrap(s.r + s.w);
    const c = Math.cos(s.r), n = Math.sin(s.r), d = p.dash;
    if (s.wait > 0) s.wait--;
    if (d && u.fire && !s.held && s.wait <= 0 && s.energy >= d.start) { s.dash = true; s.energy -= d.start; s.wait = d.wait; s.vx = d.burst * c; s.vy = d.burst * n; }     // a dash starts at once with its burst speed
    if (!u.fire) s.dash = false;
    s.held = !!u.fire;
    const on = s.dash && d, push = on || u.thrust ? 1 : u.back ? -1 : 0, top = on ? d.speed : p.speed, i = on ? d.hold : p.hold;
    if (!u.rcs && !on && !u.thrust) { if (Math.hypot(s.vx, s.vy) > p.speed) { s.vx *= i; s.vy *= i; } }        // RCS off: the ship glides on
    else { s.vx = s.vx * i + push * top * c * (1 - i); s.vy = s.vy * i + push * top * n * (1 - i); }
    s.x += s.vx; s.y += s.vy;
    if (on) { s.energy = Math.max(0, s.energy - d.cost); if (!s.energy) s.dash = false; } else s.energy = Math.min(p.energy, s.energy + p.reload);
    return s;
  }

  // The figures of a ship, in map units and seconds. Speed closes in on the top speed without ever quite reaching it, so the time is the one to 90 % of it.
  function figures(p) {
    const s = start(p), aim = s.r + Math.PI - .001; let half = Infinity;
    if (p.turn > 0) for (let k = 1; k < 3600; k++) { step(p, s, { aim, rcs: true }); if (Math.abs(wrap(aim - s.r)) < .035) { half = k / TICK; break; } }
    return { top: p.speed * TICK, t90: p.accel > 0 ? Math.log2(10) * 3000 / p.accel / TICK : Infinity, half, burst: p.dash ? p.dash.burst * TICK : 0, dash: p.dash ? p.dash.speed * TICK : 0 };
  }

  // Shots: they leave with the ship's own speed added and slow down on the way. Flown after t seconds: speed x (1 - e^(-t / 2)); gone after LIFE seconds.
  const LIFE = 2;
  const flown = (speed, t) => speed * (1 - Math.exp(-t / 2));
  const shotAt = q => { const f = flown(q.speed, q.age); return [q.x + q.vx * TICK * q.age + Math.cos(q.a) * f, q.y + q.vy * TICK * q.age + Math.sin(q.a) * f]; };
  // the shots of one gun (see model.js: p = place, d = direction in model units; k = map units per model unit)
  function fire(g, s, k, up, rnd = Math.random) {
    const c = Math.cos(s.r), n = Math.sin(s.r), x = s.x + k * (-g.p[0] * c + g.p[1] * n), y = s.y + k * (-g.p[0] * n - g.p[1] * c), base = s.r - Math.atan2(g.d[1], -g.d[0]), out = [];
    for (let j = 0; j < g.number; j++) {
      const fan = g.number > 1 ? g.spread * (j / (g.number - 1) - .5) : 0;
      out.push({ x, y, vx: s.vx, vy: s.vy, a: base + (fan + (rnd() - .5) * g.error) * Math.PI / 180, speed: stat(g.speed, up), damage: stat(g.damage, up), age: 0, seed: rnd() });
    }
    return out;
  }
  const cost = (g, up) => stat(g.damage, up) * g.number;         // one point of energy for one point of damage

  // The map: squares of 10 x 10 units, each with at most one asteroid, whose radius is at most 5. Worked out from the square's numbers, so the field has no end and is always the same.
  const hash = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  function rock(ix, iy) {
    const lane = Math.sin(ix * .55 + 1.3 * Math.sin(iy * .31)) + Math.sin(iy * .47 + 1.1 * Math.sin(ix * .23));     // fields and gaps between them
    if (Math.abs(ix + .5) < 3 && Math.abs(iy + .5) < 3 || hash(ix, iy, 1) > .16 + .22 * Math.max(0, lane)) return null;
    const r = 1 + 4 * Math.pow(hash(ix, iy, 2), 1.4), j = 5 - r;
    return { x: ix * 10 + 5 + (hash(ix, iy, 3) * 2 - 1) * j, y: iy * 10 + 5 + (hash(ix, iy, 4) * 2 - 1) * j, r, id: Math.floor(hash(ix, iy, 5) * 1e6) };
  }
  // length (nose to tail) and width of a built model, in map units
  const extent = m => (m && m.bounds ? { length: (m.bounds.hi[0] - m.bounds.lo[0]) * m.unit, width: (m.bounds.hi[1] - m.bounds.lo[1]) * m.unit } : null);

  // a jagged ball of radius 1 as a model of its own, for the asteroids
  function boulder(seed) {
    const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    // each of the 20 faces is split into 5 x 5; corners on a shared edge are found again by their place
    const S = 5, at = new Map(), W = [], put = v => { const k = v.map(x => Math.round(x * 1e4)).join(); if (!at.has(k)) { at.set(k, W.length); W.push(v); } return at.get(k); };
    F = F.flatMap(([a, b, c]) => {
      const p = (i, j) => put(V[a].map((x, q) => x + (V[b][q] - x) * i / S + (V[c][q] - x) * j / S)), out = [];
      for (let i = 0; i < S; i++) for (let j = 0; i + j < S; j++) { out.push([p(i, j), p(i + 1, j), p(i, j + 1)]); if (i + j < S - 1) out.push([p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]); }
      return out;
    });
    // every corner is pushed sideways and in or out at random: big and small facets, sharp ridges and dents, as on the asteroids of the game
    let big = 0;
    const P = W.map((v, k) => {
      const l = Math.hypot(...v), u = v.map((x, q) => x / l + .17 * (hash(seed, k, q + 1) - .5)), m = Math.hypot(...u), r = 1 - .15 * hash(seed, k, 5) - .05 * (1 + Math.sin(3 * u[0] + seed) * Math.sin(3 * u[1] + 2 * seed) * Math.cos(2 * u[2])); big = Math.max(big, r);
      return u.map(x => x / m * r);
    });
    return { vertices: P.map(v => v.map(x => x / big)), faces: F.map(i => ({ i, tex: 3 })), flames: [] };
  }
  return { TICK, LIFE, stat, params, start, step, figures, wrap, flown, shotAt, fire, cost, rock, extent, boulder };
});

/* ---------- the page ---------- */
if (typeof document !== 'undefined') window.StudioFlight = (function () {
  const C = window.FlightCore, $ = id => document.getElementById(id);
  const two = v => (isFinite(v) ? (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) : '–');
  let viewer = null, getShip = () => null, pick = () => {};

  /* ----- Real size ----- */
  const nameOf = s => (s && s.name) || 'Ship';
  function setReal(on, save = true) {
    viewer.setReal(on); $('realBtn').setAttribute('aria-pressed', String(on));
    if (save) { try { localStorage.setItem('ship-studio:real', on ? '1' : '0'); } catch (e) {} viewer.toast(on ? 'Real size: every ship on the same scale' : 'Each ship fitted to the view'); }
    sizes();
  }
  function setCompare(ship) {
    viewer.setCompare(ship ? { model: ShipModel.build(ship), name: nameOf(ship) } : null);
    if (ship && !viewer.isReal() && !F) setReal(true); else sizes();
    if (F) placeOther();
  }
  // the box in the corner of the view: length and width of both ships
  function sizes() {
    const box = $('sizeBox'), on = viewer.isReal() && !F; box.hidden = !on; if (!on) return;
    const put = (row, name, m) => { const e = C.extent(m); row.hidden = !e; if (!e) return; const [a, b, c] = row.querySelectorAll('td'); a.textContent = name; b.textContent = two(e.length); c.textContent = two(e.width); };
    const o = viewer.compareShip(), s = getShip();
    put($('sizeA'), nameOf(s), s && ShipModel.build(s)); put($('sizeB'), o ? o.name : '', o && o.model);
    $('cmpOff').hidden = !o;
  }
  // dimension lines in the overlay of the 3D view (called by workspace.js); at: model point -> point of the edited model
  function drawSizes(g, proj) {
    if (!viewer.isReal() || F) return;
    const line = (m, at, side) => {
      const b = m.bounds; if (!b) return;
      const e = C.extent(m), gap = .55 / m.unit, f = side < 0 ? b.lo[1] - gap : b.hi[1] + gap, l = b.hi[0] + gap, t = .22 / m.unit;
      const seg = (p, q) => { const a = proj(at(p)), c = proj(at(q)); if (!(a.w > 0 && c.w > 0)) return null; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke(); return [(a.x + c.x) / 2, (a.y + c.y) / 2]; };
      const text = (p, s, dx, dy) => { if (!p) return; const w = g.measureText(s).width + 8; p = [p[0] + dx * (w / 2 + 3), p[1] + dy * 11]; g.fillStyle = 'rgba(7,8,10,.86)'; g.fillRect(p[0] - w / 2, p[1] - 8, w, 16); g.fillStyle = '#e8eaee'; g.fillText(s, p[0], p[1]); };
      const p1 = seg([b.lo[0], f, 0], [b.hi[0], f, 0]), p2 = seg([l, b.lo[1], 0], [l, b.hi[1], 0]);
      for (const x of [b.lo[0], b.hi[0]]) seg([x, f - t, 0], [x, f + t, 0]);
      for (const y of [b.lo[1], b.hi[1]]) seg([l - t, y, 0], [l + t, y, 0]);
      text(p1, two(e.length), side, 0); text(p2, two(e.width), 0, 1);
    };
    g.save(); g.strokeStyle = 'rgba(200,210,230,.7)'; g.lineWidth = 1; g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    line(viewer.model(), p => p, -1); const o = viewer.getCompare(); if (o) line(o.model, o.at, 1);
    g.restore();
  }

  /* ----- Test flight ----- */
  let F = null, up = 1, mod = 1.2, rocks = true;
  const boulders = [];
  const ZF = d => (d > 12 ? 1 + .75 * Math.log(d / 12) : Math.max(.6, Math.sqrt(d / 12)));        // how thick a shot is for its damage, as in the editor's view
  function read() {                                             // the ship as it is now: also after a change in Properties during the flight
    const ship = getShip(); if (!ship) return;
    if (F.model) viewer.dropMesh(F.model);
    F.model = ShipModel.build(ship); F.p = C.params(ship, up, mod); F.guns = F.model.guns.map(g => ({ g, next: 0 }));
    const r = Math.max(.5, ...F.model.vertices.map(v => Math.hypot(v[0], v[1]))) * F.model.unit;
    F.zoomTo = Math.pow(r / 3, .3) / (Number(ship.zoom) > 0 ? Number(ship.zoom) : 1);
    F.s.energy = Math.min(F.s.energy, F.p.energy); figures();
  }
  function placeOther() {
    const o = viewer.compareShip(), a = C.extent(F.model), b = o && C.extent(o.model);
    F.other = o ? { model: o.model, x: a.width / 2 + 2 - o.model.bounds.lo[1] * o.model.unit, y: (o.model.bounds.lo[0] + o.model.bounds.hi[0]) / 2 * o.model.unit, r: Math.PI / 2, k: o.model.unit, flame: 0 } : null;
    if (b) F.clear = F.other.x + b.width;
  }
  function figures() {
    const f = C.figures(F.p), dash = !!F.p.dash;
    $('fTop').textContent = two(f.top); $('f90').textContent = two(f.t90); $('fHalf').textContent = two(f.half);
    $('fBurst').textContent = two(f.burst); $('fDash').textContent = two(f.dash);
    document.querySelectorAll('#flightHud .dashrow').forEach(r => { r.hidden = !dash; });
    $('tFire').textContent = dash && !F.guns.length ? 'Dash' : 'Fire';
  }
  function toggle() { F ? stop() : go(); }
  function go() {
    if (!viewer.webgl) { viewer.toast('The test flight needs WebGL, which this browser does not offer'); return; }
    const ship = getShip(); if (!ship || !viewer.model() || !viewer.model().bounds) { viewer.toast('There is no ship to fly yet'); return; }
    if ($('fireBtn').getAttribute('aria-pressed') === 'true') $('fireBtn').click();
    if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1));
    F = { u: { aim: Math.PI / 2, thrust: false, back: false, fire: false, rcs: true }, turn: 0, shots: [], tick: 0, flame: 0, cam: { x: 0, y: 0, vx: 0, vy: 0, zoom: 0 }, last: 0, rest: 0, hud: 0, raf: 0, touch: null, s: { energy: 1e9 } };
    read(); F.s = C.start(F.p); F.cam.zoom = F.zoomTo; placeOther();
    viewer.setStage(true); document.body.classList.add('flying'); $('flightHud').hidden = false; $('flyBtn').setAttribute('aria-pressed', 'true'); marks(); sizes();
    viewer.canvas.focus({ preventScroll: true }); F.raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!F) return; cancelAnimationFrame(F.raf); viewer.dropMesh(F.model); boulders.forEach(viewer.dropMesh); F = null;
    document.body.classList.remove('flying'); $('flightHud').hidden = true; $('flyBtn').setAttribute('aria-pressed', 'false'); viewer.setStage(false); sizes();
  }
  function marks() {                                            // the switches of the flight box
    document.querySelectorAll('#flightHud [data-up]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.up === up)));
    $('fRocks').checked = rocks; $('fMode').value = String(mod);
    $('tRcs').setAttribute('aria-pressed', String(F.u.rcs)); $('fRcs').textContent = F.u.rcs ? 'On' : 'Off'; $('fNoCmp').hidden = !F.other;
  }
  const hitRock = (x, y) => { if (!rocks) return false; const r = rockAt(Math.floor(x / 10), Math.floor(y / 10)); return !!r && Math.hypot(x - r.x, y - r.y) < r.r; };
  const rockAt = (ix, iy) => { const r = C.rock(ix, iy); return r && F.other && r.x > 0 && r.x - r.r < F.clear + 4 && Math.abs(r.y) < 30 ? null : r; };       // the second ship stands in the open
  function tick() {
    const { s, u, p } = F; F.tick++;
    if (F.turn) u.aim = s.r + F.turn * Math.PI / 2;
    C.step(p, s, u);
    if (u.fire) for (const q of F.guns) {
      const c = C.cost(q.g, up); if (F.tick < q.next || c > s.energy) continue;
      s.energy -= c; q.next = F.tick + C.TICK / Math.max(.1, q.g.rate); F.shots.push(...C.fire(q.g, s, F.model.unit, up));
    }
    for (const q of F.shots) q.age += 1 / C.TICK;
    F.shots = F.shots.filter(q => q.age < C.LIFE && !hitRock(...C.shotAt(q))); if (F.shots.length > 1500) F.shots.splice(0, F.shots.length - 1500);
    F.flame += ((u.thrust || s.dash ? 1 : 0) - F.flame) * .15;
    const c = F.cam; let dx = s.x + 30 * s.vx - c.x, dy = s.y + 30 * s.vy - c.y;            // the camera looks half a second ahead of the ship, as in the game
    const l = Math.hypot(dx, dy); if (l > 100) { dx *= 100 / l; dy *= 100 / l; }
    c.vx = (c.vx + .02 * dx) * .7; c.vy = (c.vy + .02 * dy) * .7; c.x += c.vx; c.y += c.vy; c.zoom += (F.zoomTo - c.zoom) * .005;
  }
  function scene(t) {
    const { s, cam } = F, cv = viewer.canvas, high = 70, half = high * Math.tan(Math.min(2.6, Math.PI / 8 * cam.zoom)), wide = half * cv.clientWidth / Math.max(1, cv.clientHeight);
    const items = [{ model: F.model, x: s.x, y: s.y, r: s.r, k: F.model.unit, flame: F.flame * (.92 + .08 * Math.random()) }], lines = [], dots = [];
    if (F.other) items.push(F.other);
    const span = (c, r, q) => [Math.floor((c - r) / q), Math.floor((c + r) / q)];
    const [x0, x1] = span(cam.x, wide + 6, 10), [y0, y1] = span(cam.y, half + 6, 10);
    if (rocks) for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const r = rockAt(i, j); if (r) items.push({ model: boulders[r.id % 4], x: r.x, y: r.y, r: r.id, k: r.r, spin: r.id + t / 9000, rock: true }); }
    for (let i = x0; i <= x1 + 1; i++) lines.push([i * 10, (y0 - 1) * 10, i * 10, (y1 + 2) * 10, i % 5 ? .045 : .1]);
    for (let j = y0; j <= y1 + 1; j++) lines.push([(x0 - 1) * 10, j * 10, (x1 + 2) * 10, j * 10, j % 5 ? .045 : .1]);
    for (const [z, q, a] of [[-60, 16, .7], [-150, 22, .4]]) {
      const m = 1 - z / high, [a0, a1] = span(cam.x, wide * m, q), [b0, b1] = span(cam.y, half * m, q);
      for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) { const h = Math.abs(Math.sin(i * 12.99 + j * 78.23 + z)) * 43758.5 % 1, h2 = h * 97 % 1; dots.push([(i + h) * q, (j + h2) * q, z, 1 + 1.4 * h2, a * (.4 + .6 * h)]); }
    }
    const shots = [];
    for (const q of F.shots) {
      const [x, y] = C.shotAt(q), zf = Math.max(.6, Math.min(3.3, ZF(q.damage))), len = 1.2 * (zf < 1 ? Math.pow(zf, 4) : 1 + (zf - 1) * .3), c = Math.cos(q.a), n = Math.sin(q.a);
      shots.push(x + c * len, y + n * len, 0, x, y, 0, Math.min(1, (C.LIFE - q.age) / .3), zf, q.seed, q.age / C.LIFE);
    }
    return { x: cam.x, y: cam.y, half, high, items, shots, lines, dots };
  }
  function hud(t) {
    if (t - F.hud < 100) return; F.hud = t; const { s, p } = F, v = Math.hypot(s.vx, s.vy);
    $('fNow').textContent = two(v * C.TICK); $('fEn').textContent = two(s.energy);
    $('fNowBar').style.width = Math.min(100, 100 * v / Math.max(1e-6, p.speed, p.dash ? p.dash.burst : 0)) + '%'; $('fEnBar').style.width = Math.min(100, 100 * s.energy / Math.max(1e-6, p.energy)) + '%';
  }
  function advance(t) {                                         // as many ticks as time has passed (at most a tenth of a second: a page that was away does not catch up)
    F.rest += Math.min(.1, F.last ? (t - F.last) / 1000 : 0) * C.TICK; F.last = t;
    while (F.rest >= 1) { F.rest--; tick(); }
  }
  function frame(t) {
    if (!F) return; F.raf = requestAnimationFrame(frame);
    if (!viewer.canvas.clientWidth) { F.last = 0; return; }       // another tab of a narrow screen is shown: the flight waits
    advance(t); viewer.drawStage(scene(t)); hud(t);
  }

  /* ----- steering: the mouse and keys of the game ----- */
  const aimAt = e => { const r = viewer.rect(); F.u.aim = Math.atan2(r.top + r.height / 2 - e.clientY, e.clientX - r.left - r.width / 2); F.turn = 0; };      // from the middle of the view towards the pointer
  const release = () => { if (F) { Object.assign(F.u, { thrust: false, back: false, fire: false }); F.turn = 0; F.touch = null; } };
  const setRcs = () => { F.u.rcs = !F.u.rcs; marks(); };
  // Mouse buttons as in the game: left fires, right thrusts. A second button pressed while the first is down only shows up as a move, so what counts is which buttons changed.
  const buttons = e => { const b = e.buttons, was = F.buttons || 0; F.buttons = b; if ((b ^ was) & 1) F.u.fire = !!(b & 1); if ((b ^ was) & 2) F.u.thrust = !!(b & 2); };
  function bind() {
    const box = viewer.canvas.parentElement, own = e => F && e.target === viewer.canvas, eat = e => { e.preventDefault(); e.stopPropagation(); };
    const on = (type, f) => box.addEventListener(type, e => { if (own(e)) { eat(e); f(e); } }, { capture: true, passive: false });
    on('pointerdown', e => {
      viewer.canvas.focus({ preventScroll: true }); try { viewer.canvas.setPointerCapture(e.pointerId); } catch (er) {} aimAt(e);
      if (e.pointerType === 'touch') { if (F.touch == null) { F.touch = e.pointerId; F.u.thrust = true; } } else buttons(e);
    });
    on('pointermove', e => { if (e.pointerType !== 'touch') { aimAt(e); buttons(e); } else if (e.pointerId === F.touch) aimAt(e); });
    const lift = e => { if (e.pointerType !== 'touch') buttons(e); else if (e.pointerId === F.touch) { F.touch = null; F.u.thrust = false; } };
    on('pointerup', lift); on('pointercancel', lift);
    for (const t of ['contextmenu', 'dblclick', 'wheel', 'click', 'auxclick']) on(t, () => {});
    addEventListener('blur', release);
    const typing = t => t && (t.tagName === 'INPUT' && t.type !== 'checkbox' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.closest && t.closest('dialog, .menu')));
    const HELD = { ArrowUp: ['thrust'], ArrowDown: ['back'], ' ': ['fire'] }, TURN = { ArrowLeft: 1, ArrowRight: -1 };
    document.addEventListener('keydown', e => {
      if (!F || typing(e.target) || (document.querySelector('dialog[open]'))) return;
      if (e.key === 'Control') { if (!e.repeat) setRcs(); return; }
      if ((e.ctrlKey || e.metaKey || e.altKey) && !HELD[e.key] && !TURN[e.key]) return;                                   // Ctrl+S, Ctrl+Z ... work as always
      if (HELD[e.key]) F.u[HELD[e.key][0]] = true; else if (TURN[e.key]) F.turn = TURN[e.key]; else if (e.key === 'Escape' || e.key.toLowerCase() === 'v') { if (!e.repeat) stop(); } else if (e.key === 'Tab') return;
      eat(e);                                                                                                   // the letters of the editor (G, X ...) must not change the ship during a flight
    }, true);
    document.addEventListener('keyup', e => {
      if (!F) return;
      if (HELD[e.key]) F.u[HELD[e.key][0]] = false; else if (TURN[e.key] === F.turn && F.turn) { F.turn = 0; F.u.aim = F.s.r; }
    }, true);
    const hold = (id, on2, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); on2(); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, off); };
    hold('tFire', () => { F.u.fire = true; }, () => { if (F) F.u.fire = false; });
    $('tRcs').onclick = setRcs;
    document.querySelectorAll('#flightHud [data-up]').forEach(b => { b.onclick = () => { up = +b.dataset.up; read(); F.s.energy = F.p.energy; marks(); }; });
    $('fMode').onchange = () => { mod = +$('fMode').value; read(); viewer.canvas.focus({ preventScroll: true }); };
    $('fRocks').onchange = () => { rocks = $('fRocks').checked; viewer.canvas.focus({ preventScroll: true }); };
    $('fEnd').onclick = stop; $('fCmp').onclick = () => { release(); pick(); }; $('fNoCmp').onclick = () => { setCompare(null); marks(); };
  }

  function init(o) {
    viewer = o.viewer; getShip = o.getShip; pick = o.pick;
    $('realBtn').onclick = () => { if (F) stop(); setReal(!viewer.isReal()); }; $('flyBtn').onclick = toggle;
    $('cmpBtn').onclick = pick; $('cmpOff').onclick = () => setCompare(null);
    viewer.onShow(() => { if (F) read(); else sizes(); });
    bind();
    try { if (localStorage.getItem('ship-studio:real') === '1') setReal(true, false); } catch (e) {}
  }
  return { init, drawSizes, setCompare: s => { setCompare(s); if (F) marks(); }, toggle, stop, active: () => !!F,
    test: { state: () => F, run: n => { cancelAnimationFrame(F.raf); while (n-- > 0) tick(); viewer.drawStage(scene(0)); F.hud = -1e9; hud(0); } } };      // test: the browser checks step the flight by hand
})();
