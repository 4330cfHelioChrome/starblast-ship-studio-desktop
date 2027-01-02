// The aliens of the test flight. AlienCore holds the numbers and the rules and has no page in it, so it can be tested on its own; StudioAliens (at the end) reads the models.
// The stats of the types were read from the public page of the game (December 2026) and how the aliens fly was written anew after it. What an alien decides (when to turn, when to shoot) happens
// on the server of the game and cannot be read: the four ways to fight below are made after the descriptions in the wiki. So is what an alien leaves behind (its split and brood).
// The models and textures belong to Starblast.io (Neuronality). They are never stored here: they are read live from the game's own server when an alien is called.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'));
  else root.AlienCore = factory(root.FlightCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TICK = C.TICK, wrap = C.wrap, pick = (v, level) => (Array.isArray(v) ? v[Math.min(level, v.length) - 1] : v);

  // One entry per level (the last one counts for all further levels). damage: of one shot; rate: shots per second; laser: speed of a shot; shield, regen (per second); hue: the colour that tells the level.
  // way: circle = keeps going round the target, run = attack runs past it, ram = lines up and dashes into it, face = always turned to it. near: the distance it wants, in map units.
  // upright: always drawn the same way up; it shoots in every direction. Others shoot ahead only. guns: the places of the guns (left, ahead) in units of the model.
  // split: level -> [level, number] of the same type that come out of a destroyed one; brood: level -> what it lets out during the fight.
  const TYPES = {
    10: { name: 'Chicken', damage: [8, 10, 15, 30], rate: [1, 2, 3, 2], laser: [90, 100, 100, 90], speed: [60, 50, 40, 20], accel: [200, 150, 130, 80], shield: [10, 20, 50, 1000], regen: [0, 1, 2], mass: [50, 100, 200, 600], scale: [.25, .4, .6, 2], hue: [120, 60, 0, 300], upright: true, way: 'circle', near: [9, 10, 12, 20], split: { 2: [1, 2], 4: [2, 6] } },
    11: { name: 'Crab', damage: [8, 10, 15], rate: 5, laser: [80, 90, 100], speed: [80, 80, 70], accel: [180, 200, 230], shield: [30, 60, 120], regen: [1, 2, 3], mass: [50, 80, 150], scale: [.25, .35, .4], hue: [120, 60, 0], way: 'run', near: 7, split: { 2: [1, 2], 3: [2, 4] } },
    12: { name: 'Fortress', damage: [15, 50], rate: [3, 2], laser: [110, 130], speed: [55, 50], accel: 200, shield: [1200, 2500], regen: [2, 6], mass: [500, 1000], scale: [.7, 1.3], hue: [60, 0], upright: true, way: 'circle', near: [22, 28], brood: { 1: { type: 11, level: 1, count: 5, every: 25 } } },
    13: { name: 'Caterpillar', damage: 1, rate: 1, laser: 100, speed: 60, accel: 200, shield: 50, regen: 0, mass: 50, scale: .5, hue: 180, upright: true, way: 'circle', near: 0 },
    14: { name: 'Candlestick', damage: [4, 5, 5], rate: [2, 3, 4], laser: [120, 130, 140], guns: [[-2.5, 0], [-1.5, 0], [0, 0], [1.5, 0], [2.5, 0]], speed: [120, 130, 140], accel: [200, 210, 220], shield: 80, regen: [1, 2, 3], mass: [70, 60, 50], scale: [.7, .6, .5], hue: [120, 60, 0], way: 'run', near: 9, split: { 3: [1, 4] } },
    15: { name: 'Hirsute', damage: [50, 80], rate: [2, 1.7], laser: [130, 110], speed: [60, 40], accel: [100, 80], shield: [1500, 2500], regen: [10, 20], mass: [400, 800], scale: [1.2, 1.5], hue: [60, 0], way: 'run', near: 14 },
    16: { name: 'Piranha', damage: 1, rate: [.25, .5, .75, 1], laser: [240, 275, 300, 300], speed: [60, 70, 80, 40], accel: [250, 280, 320, 225], shield: [40, 75, 120, 1750], regen: 5, mass: [150, 200, 250, 1000], scale: [.4, .55, .7, 1.6], hue: [120, 60, 0, 300], way: 'ram', near: 14, split: { 2: [1, 3], 3: [2, 3] }, once: true },
    17: { name: 'Pointu', damage: [5, 6, 7], rate: [6, 7, 8], laser: [120, 130, 150], speed: [100, 110, 120], accel: [200, 220, 240], shield: [80, 100, 150], regen: [3, 3, 4], mass: [50, 60, 70], scale: [.25, .3, .35], hue: [120, 60, 300], way: 'run', near: 8 },
    18: { name: 'Fork', damage: 15, rate: [.8, 1.3, 2], laser: [100, 120, 140], guns: [[-2.5, 0], [-1.5, 1], [1.5, 1], [2.5, 0]], speed: [100, 90, 80], accel: [200, 180, 160], shield: [100, 200, 300], regen: [2, 4, 6], mass: [80, 100, 120], scale: [.6, .7, .8], hue: [100, 40, 340], way: 'run', near: 9 },
    19: { name: 'Saucer', damage: [120, 150, 200], rate: [.3, .4, .5], laser: 120, speed: [60, 50, 40], accel: [120, 100, 80], shield: [1000, 2500, 4000], regen: [5, 10, 15], mass: [300, 600, 900], scale: [.4, .8, 1.2], hue: [50, 0, 300], upright: true, spin: true, way: 'circle', near: [18, 24, 28] },
    20: { name: 'Boss', damage: [200, 300], rate: [1, 1.2], laser: [100, 90], speed: [30, 20], accel: [75, 50], shield: [5000, 10000], regen: [20, 30], mass: [500, 1000], scale: [.5, .7], hue: [0, 300], way: 'face', near: 26 },
  };
  const levels = type => Math.max(...['damage', 'rate', 'laser', 'speed', 'shield', 'mass', 'scale', 'hue'].map(k => [].concat(TYPES[type][k]).length));
  function stats(type, level) {                                 // one level of a type as plain numbers
    const t = TYPES[type], out = { type, level, name: t.name, upright: !!t.upright, spin: !!t.spin, way: t.way, guns: t.guns || [[0, 0]], split: (t.split || {})[level] || null, brood: (t.brood || {})[level] || null, once: !!t.once };
    for (const k of ['damage', 'rate', 'laser', 'speed', 'accel', 'shield', 'regen', 'mass', 'scale', 'hue', 'near']) out[k] = pick(t[k], level);
    return out;
  }
  const colour = hue => (hue < 20 || hue >= 350 ? 'Red' : hue < 45 ? 'Orange' : hue < 80 ? 'Yellow' : hue < 150 ? 'Green' : hue < 200 ? 'Cyan' : hue < 330 ? 'Purple' : 'Pink');

  const MOST = 40, POP = 30, RANGE = 38, DASH = 40, SALVO = 80;     // aliens at once; ticks an alien takes to grow to its size; farthest shot, in map units; ticks of a dash;
  // it shoots for so many ticks and then rests as long (an estimate: with all of them shooting without a break a single ship has no chance)
  // hull: the outline from FlightCore.outline(model), whose unit is the model's own
  function make(type, level, x, y, hull, rnd = Math.random) {
    const s = stats(type, level), r = 2 * Math.PI * rnd();
    return { s, hull, x, y, vx: 0, vy: 0, r: s.way === 'face' ? -Math.PI / 2 : wrap(r), shield: s.shield, age: 0, side: rnd() < .5 ? 1 : -1, next: POP + TICK * (.5 + rnd() / s.rate), veer: 0, off: 0, dash: 0, held: 0, roll: 0, lean: { x: 0, y: 0 }, born: s.brood ? 5 * TICK : 0, child: false, beat: Math.floor(2 * SALVO * rnd()) };
  }
  const grown = a => Math.sqrt(Math.min(1, a.age / POP));
  const heading = a => (a.s.upright ? -Math.PI / 2 : a.r);
  // the alien as something that can be hit: place, turn, and the radius in every direction
  const body = a => ({ x: a.x, y: a.y, r: heading(a), k: a.s.scale * grown(a), radii: a.hull.radii, reach: a.hull.reach, alien: a });
  const size = a => a.hull.reach * a.s.scale;
  const radius = (b, a) => { const N = b.radii.length; return b.k * b.radii[(Math.round((a - b.r) / (2 * Math.PI) * N) % N + N) % N]; };

  // The course for this tick. t: the target { x, y, vx, vy, on: false = there is none to fight, reach }
  function steer(a, t, rnd = Math.random) {
    const s = a.s, dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy) || 1e-6, to = Math.atan2(dy, dx), near = s.near + t.reach;
    a.push = 1;
    if (!t.on) return to + a.side * Math.PI / 2 * Math.min(1.3, 30 / d);                                             // nobody to fight: it circles the place
    if (s.way === 'face') { if (d < near) a.push = 0; return to; }
    if (s.way === 'circle' || s.way === 'ram') {
      if (a.dash > 0) return a.r;                                                                                 // a dash goes straight on
      if (rnd() < .002) a.side = -a.side;
      if (!s.near) return to;
      if (s.way === 'ram' && a.age > a.next - TICK && d > .7 * near) return to;                                                         // a ram ship turns to the target before it dashes
      return to + a.side * Math.min(2, Math.PI / 2 * Math.pow(near / d, 3));
    }
    // attack runs: straight at the target, past it, and round again once it is far enough away
    if (a.veer > 0) { a.veer--; if (d > 3 * near && a.veer > 20) a.veer = 20; return a.off; }
    if (d < near) { a.veer = 50 + Math.floor(50 * rnd()); a.off = to + a.side * (.9 + .8 * rnd()); a.side = rnd() < .5 ? 1 : -1; }
    return to + a.side * .12;
  }
  // One tick. others: all aliens, so that they keep apart. Returns what it lets out: [type, level] each, or nothing.
  function step(a, t, others, rnd = Math.random) {
    const s = a.s, want = steer(a, t, rnd), ox = a.vx, oy = a.vy; a.age++;
    a.r = wrap(a.r + wrap(want - a.r) * .035);
    if (s.way === 'ram' && t.on && a.dash <= 0 && a.age >= a.next && Math.hypot(t.x - a.x, t.y - a.y) < RANGE && Math.abs(wrap(Math.atan2(t.y - a.y, t.x - a.x) - a.r)) < .4) { a.dash = DASH; a.next = a.age + DASH + TICK / s.rate; }
    if (a.dash > 0) a.dash--;
    const top = .004 * (a.dash > 0 ? s.laser : s.speed) * a.push, hold = Math.pow(.5, s.accel / 3000);
    a.vx = a.vx * hold + top * Math.cos(a.r) * (1 - hold); a.vy = a.vy * hold + top * Math.sin(a.r) * (1 - hold);
    for (const b of others) {
      if (b === a) continue; const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy), gap = .9 * (size(a) + size(b)); if (d >= gap) continue;
      const f = .02 * (1 - d / gap) * b.s.mass / (a.s.mass + b.s.mass) * 2, w = d > 1e-6 ? Math.atan2(dy, dx) : 2 * Math.PI * rnd(); a.vx += f * Math.cos(w); a.vy += f * Math.sin(w);
    }
    a.x += a.vx; a.y += a.vy;
    // it tilts into its turns, a light one more than a heavy one. lean is the side that is up, seen from the way it is drawn
    const h = heading(a), ax = (a.vx - ox) * 5000 / s.mass, ay = (a.vy - oy) * 5000 / s.mass, l = Math.hypot(ax, ay), f = l > .6 ? .6 / l : 1;
    a.lean.x += (-(ax * Math.cos(h) + ay * Math.sin(h)) * f - a.lean.x) * .04; a.lean.y += (-(ay * Math.cos(h) - ax * Math.sin(h)) * f - a.lean.y) * .04;
    if (s.spin) a.roll += 2 * Math.PI / 480;
    a.shield = Math.min(s.shield, a.shield + s.regen / TICK); if (a.held > 0) a.held--;
    if (!s.brood || !t.on || others.length >= MOST || --a.born > 0) return null;
    a.born = s.brood.every * TICK; return Array.from({ length: Math.min(s.brood.count, MOST - others.length) }, () => [s.brood.type, s.brood.level]);
  }

  // Where to aim so that a shot meets a target that flies on as it does now (vx, vy: seen from the shooter). null: out of reach
  function lead(dx, dy, vx, vy, speed) {
    let t = 0; for (let i = 0; i < 4; i++) { const d = Math.hypot(dx + vx * t, dy + vy * t); if (d >= .95 * speed) return null; t = -2 * Math.log(1 - d / speed); }
    return Math.atan2(dy + vy * t, dx + vx * t);
  }
  // The shots of this tick, in the form of FlightCore.shot. A fair opponent: it only leads by a part, and misses by a few degrees.
  function shoot(a, t, rnd = Math.random) {
    const s = a.s; if (s.way === 'ram' || !t.on || a.age < a.next || (a.age + a.beat) % (2 * SALVO) >= SALVO) return [];
    const dx = t.x - a.x, dy = t.y - a.y; if (Math.hypot(dx, dy) - size(a) > RANGE) return [];
    const q = .4 + .6 * rnd(), aim = lead(dx, dy, (t.vx - a.vx) * TICK * q, (t.vy - a.vy) * TICK * q, s.laser); if (aim === null || !s.upright && Math.abs(wrap(aim - a.r)) > .5) return [];
    a.next = a.age + TICK / s.rate;
    const way = aim + (rnd() + rnd() - 1) * .09, c = Math.cos(way), n = Math.sin(way), L = look(s.damage);
    return s.guns.map(([side, ahead]) => ({ x: a.x + s.scale * (ahead * c + side * n), y: a.y + s.scale * (ahead * n - side * c), z: 0, vx: a.vx, vy: a.vy, a: way, speed: s.laser, life: C.lifeOf(s.laser), damage: s.damage, lag: 0, size: L.size, body: L.body, dim: 1, age: 0, seed: rnd(), hue: s.hue }));
  }
  // the look of a shot, by its damage alone as in the game: size for a drawing whose unit is 1 map unit, body in map units
  function look(damage) { const l = C.leastShot(damage); return { size: Math.pow(l.thick / C.THICK, 2 / 3), body: l.long - l.thick }; }

  // The first point of the way from a to b that lies in one of the bodies ({ x, y, r, k, radii, reach }); wide: half the thickness of the shot
  function struck(a, b, bodies, wide = 0) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / .25)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, Q = bodies.filter(q => Math.hypot(q.x - mx, q.y - my) < l / 2 + q.reach * q.k + wide); if (!Q.length) return null;
    for (let i = 1; i <= n; i++) {
      const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n;
      for (const q of Q) { const dx = x - q.x, dy = y - q.y, w = Math.atan2(dy, dx); if (Math.hypot(dx, dy) < radius(q, w) + wide) return { x, y, out: w, body: q, far: Math.hypot(x - a[0], y - a[1]) }; }
    }
    return null;
  }
  // Damage to an alien; at: the direction of the shot, whose blow pushes a light alien back. true: it is destroyed
  function wound(a, damage, at) {
    a.shield -= damage; if (at !== undefined) { const v = Math.min(.4, .3 * damage / a.s.mass); a.vx += v * Math.cos(at); a.vy += v * Math.sin(at); }
    return a.shield <= 0;
  }
  // What comes out of a destroyed alien: [type, level] each. Parts of a piranha do not split again (wiki).
  const remains = a => (a.s.split && !(a.child && a.s.once) ? Array.from({ length: a.s.split[1] }, () => [a.s.type, a.s.split[0]]) : []);

  // Ship against alien: they bounce off each other, and each takes a share of the blow by the mass of the other, so a heavy ship can ram light aliens. Returns { ship, alien: the damage, x, y, out } or null.
  function ram(b, s, mass, a) {
    const q = body(a), dx = b.x - q.x, dy = b.y - q.y, d = Math.hypot(dx, dy) || 1e-6, w = Math.atan2(dy, dx), R = radius(q, w), gap = R + radius(b, w + Math.PI) - d; if (gap <= 0) return null;
    const ux = dx / d, uy = dy / d, M = mass + a.s.mass, v = Math.max(0, -((s.vx - a.vx) * ux + (s.vy - a.vy) * uy)), j = 1.4 * v + .04 * Math.min(3, gap);
    s.vx += j * a.s.mass / M * ux; s.vy += j * a.s.mass / M * uy; a.vx -= j * mass / M * ux; a.vy -= j * mass / M * uy;
    const hard = a.held <= 0 && v > .05, E = hard ? 1.6 * mass * a.s.mass / M * v * v : 0; if (hard) a.held = 20;
    return { ship: E * a.s.mass / M, alien: 2 * E * mass / M, x: q.x + R * ux, y: q.y + R * uy, out: w };
  }
  // An alien at an asteroid slides off it; a heavy one wears it down. Returns the damage to the rock.
  function graze(a, r) {
    const dx = a.x - r.x, dy = a.y - r.y, d = Math.hypot(dx, dy) || 1e-6, gap = .92 * r.r + .6 * size(a) - d; if (gap <= 0) return 0;
    const ux = dx / d, uy = dy / d, v = a.vx * ux + a.vy * uy, soft = Math.min(1, 120 / a.s.mass); a.x += ux * gap * .3 * soft; a.y += uy * gap * .3 * soft;
    if (v < 0) { a.vx -= 1.2 * v * ux * soft; a.vy -= 1.2 * v * uy * soft; }
    return a.s.mass / 60 * (a.dash > 0 ? 4 : 1);
  }
  // places for new aliens: on a circle round (x, y), evenly spread from a random start
  function ring(n, x, y, far, rnd = Math.random) { const from = 2 * Math.PI * rnd(); return Array.from({ length: n }, (_, i) => { const w = from + 2 * Math.PI * (i + .5 * rnd()) / n; return [x + far * Math.cos(w), y + far * Math.sin(w)]; }); }

  // An OBJ file as a model: v, vt, vn and three-cornered faces. unit 1, so the outline is in the model's own units. The nose is at -x, as in ship codes.
  function parse(text) {
    const V = [], T = [], N = [], faces = [];
    for (const line of text.split('\n')) {
      const p = line.trim().split(/\s+/);
      if (p[0] === 'v') V.push([+p[1], +p[2], +p[3]]); else if (p[0] === 'vt') T.push([+p[1], +p[2]]); else if (p[0] === 'vn') N.push([+p[1], +p[2], +p[3]]);
      else if (p[0] === 'f') { const c = p.slice(1).map(x => x.split('/').map(n => parseInt(n, 10) - 1)); for (let k = 2; k < c.length; k++) { const q = [c[0], c[k - 1], c[k]]; faces.push({ i: q.map(x => x[0]), t: q.map(x => x[1]), n: q.map(x => x[2]) }); } }
    }
    if (!faces.length || faces.some(f => f.i.some(k => !V[k]))) throw new Error('not a model');
    return { vertices: V, uv: T, normals: N, faces, unit: 1 };
  }
  // the shape used when the model cannot be read: a flat body with six corners
  const plain = r => { const V = [[0, 0, .35 * r], [0, 0, -.35 * r]]; for (let k = 0; k < 6; k++) V.push([-r * Math.cos(k * Math.PI / 3), r * Math.sin(k * Math.PI / 3), 0]); return { vertices: V, uv: [], normals: [], unit: 1, faces: [0, 1, 2, 3, 4, 5].flatMap(k => [{ i: [0, 2 + k, 2 + (k + 1) % 6] }, { i: [1, 2 + (k + 1) % 6, 2 + k] }]) }; };
  // where the models are read from, and how large the plain shape of each type is
  const HOME = 'https://starblast.data.neuronality.com/models/aliens/', WIDE = { 10: 6, 11: 8, 12: 15, 13: 4, 14: 5, 15: 7, 16: 6, 17: 9, 18: 3, 19: 9, 20: 32 };
  const GEMS = .1;                                               // gems a destroyed alien leaves for each point of its shield (an estimate: the server of the game decides it)
  return { HOME, WIDE, TYPES, MOST, GEMS, levels, stats, colour, make, grown, heading, body, size, radius, step, lead, shoot, look, struck, wound, remains, ram, graze, ring, parse, plain };
});

/* ---------- the page: the models, read live ---------- */
if (typeof document !== 'undefined') window.StudioAliens = (function () {
  const { HOME, WIDE } = AlienCore, kept = new Map();
  const picture = url => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error(url)); i.src = url; });
  const text = url => fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.text(); });
  // -> { code, model, hull, lambert, emissive, real }. Without a connection the alien gets a plain shape, and the next call tries again.
  function load(code) {
    if (!kept.has(code)) kept.set(code, Promise.all([text(HOME + code + '/model.obj'), picture(HOME + code + '/lambert.jpg'), picture(HOME + code + '/emissive.jpg')]).then(([obj, lambert, emissive]) => { const model = AlienCore.parse(obj); return { code, model, hull: FlightCore.outline(model), lambert, emissive, real: true }; })
      .catch(() => { kept.delete(code); const model = AlienCore.plain(WIDE[code] || 6); return { code, model, hull: FlightCore.outline(model), lambert: null, emissive: null, real: false }; }));
    return kept.get(code);
  }
  return { load };
})();
