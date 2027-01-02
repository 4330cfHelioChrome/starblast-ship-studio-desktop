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
      energy: stat(g.capacity, up), reload: stat(g.reload, up) / TICK, mass: stat(m.mass, up) || 100,
      dash: d && typeof d === 'object' ? { speed: .004 * stat(d.speed, up) * mod, burst: .004 * stat(d.burst_speed, up) * mod, hold: keep(stat(d.acceleration, up)), start: stat(d.initial_energy, up), cost: stat(d.energy, up) / TICK, wait: TICK / Math.max(.1, stat(d.rate, up) || 1) } : null,
    };
  }
  // what the ship can take, and how much of it comes back in one tick
  const armour = (ship, up = 1) => { const h = (ship && ship.specs && ship.specs.shield) || {}; return { full: Math.max(1, stat(h.capacity, up)), back: stat(h.reload, up) / TICK }; };
  // The ship with its eight upgrades each at a step of its own, in the order of the game's keys 1 to 8 (STATS of match.js). q: for each 0 (none) to 1 (full); mean: for the mass, which has no key;
  // o: the factors { speed, shieldRegen, energyRegen }. guns: those of its model, each with its own damage and speed from now on, whatever `up` says -> { p, arm, guns }
  function tuned(ship, guns, q, o, mean = q.reduce((a, b) => a + b, 0) / 8) {
    const S = ship.specs || {}, sh = S.shield || {}, g = S.generator || {}, m = S.ship || {}, d = m.dash;
    const own = { specs: { shield: { capacity: stat(sh.capacity, q[0]), reload: stat(sh.reload, q[1]) * o.shieldRegen }, generator: { capacity: stat(g.capacity, q[2]), reload: stat(g.reload, q[3]) * o.energyRegen },
      ship: { mass: stat(m.mass, mean), speed: stat(m.speed, q[6]), rotation: stat(m.rotation, q[7]), acceleration: stat(m.acceleration, q[7]),
        dash: d && typeof d === 'object' ? { rate: stat(d.rate, 1), burst_speed: stat(d.burst_speed, q[4]), acceleration: stat(d.acceleration, q[4]), initial_energy: stat(d.initial_energy, q[4]), speed: stat(d.speed, q[5]), energy: stat(d.energy, q[5]) } : undefined } } };
    return { p: params(own, 1, o.speed), arm: armour(own, 1), guns: guns.map(g => ({ ...g, damage: [stat(g.damage, q[4]), stat(g.damage, q[4])], speed: [stat(g.speed, q[5]), stat(g.speed, q[5])] })) };
  }
  // the factor of the friction: what a tick (from the speed vx, vy) took from the speed of the ship s is taken less or more. 0: the ship glides on
  function rub(p, s, vx, vy, friction) {
    if (friction === 1) return; const k = (1 - friction) * (1 - p.hold); s.vx += vx * k; s.vy += vy * k; const v = Math.hypot(s.vx, s.vy), top = 4 * Math.max(p.speed, p.dash ? p.dash.burst : 0); if (v > top) { s.vx *= top / v; s.vy *= top / v; }
  }
  const start = p => ({ x: 0, y: 0, vx: 0, vy: 0, r: Math.PI / 2, w: 0, energy: p.energy, dash: false, held: false, wait: 0 });
  const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI; };

  const DRAIN = .5;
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
    // A dash comes before the guns: it takes its cost and half of what the generator makes (DRAIN, an estimate), so a gun that fires during a dash waits longer for its energy (U-Afterburn's rear gun).
    // It must not take everything: a dash with a tiny cost would then never end and leave the ship stuck with too little energy for its next shot.
    s.energy = Math.min(p.energy, s.energy + (on ? p.reload * (1 - DRAIN) - d.cost : p.reload)); if (s.energy <= 0) { s.energy = 0; s.dash = false; }
    return s;
  }

  // The figures of a ship, in map units and seconds. Speed closes in on the top speed without ever quite reaching it, so the time is the one to 90 % of it.
  function figures(p) {
    const s = start(p), aim = s.r + Math.PI - .001; let half = Infinity;
    if (p.turn > 0) for (let k = 1; k < 3600; k++) { step(p, s, { aim, rcs: true }); if (Math.abs(wrap(aim - s.r)) < .035) { half = k / TICK; break; } }
    return { top: p.speed * TICK, t90: p.accel > 0 ? Math.log2(10) * 3000 / p.accel / TICK : Infinity, half, burst: p.dash ? p.dash.burst * TICK : 0, dash: p.dash ? p.dash.speed * TICK : 0 };
  }

  // How one volley of a gun looks. The Fire switch of the 3D view and the test flight both draw from this, so their shots are the same. Lengths in model units.
  const LEN = .6;
  // In the game the size of a shot depends on its damage alone, not on the ship: on a small ship it is large beside the hull. Sizes made for the ship's own scale came out at half of that on small ships.
  // So this is the least size, in map units: the shot of the game (a pill 0.1 thick and 0.3 long in a picture 3.48 x (damage / 10) ^ 0.75 wide), with something added for the wide glow it has there, which small shots need most.
  const leastShot = damage => { const w = 3.48 * Math.pow(Math.max(1, damage) / 10, .75); return { thick: .13 * w + .22, long: .34 * w + .5 }; };
  const THICK = .11264;                                        // the thickness of a shot of size 1 on a ship whose unit is 1 (index.html, drawShots)
  function volley(g, unit = 0) {                                // unit: map units per model unit of the ship
    const dm = (g.damage[0] + g.damage[1]) / 2, z = Math.max(.6, Math.min(3.3, (dm > 12 ? 1 + .75 * Math.log(dm / 12) : Math.max(.6, Math.sqrt(dm / 12))) * (g.type === 2 ? 1.15 : 1)));   // damage 12 = normal size; grows with the logarithm of the damage (mid-size pulse guns read as the big gun, the heaviest ones do not balloon); pulse type 2 is 15% bigger; capped at 3.3x
    // dozens of bullets with almost no spread (Octopus, U-Marksman, ...) are drawn one by one: they leave within a few frames of each other and the
    // later ones are slowed by the recoil of the earlier ones. At first they lie on top of each other (one round blob with a huge highlight, because the
    // light adds up), then they come apart into a line.
    const agg = (g.number >= 8 && !(g.spread > 2)) || (g.number >= 2 && g.spread > 0 && g.spread <= 2);   // a burst of bullets: many at once, or several in a very narrow fan (U-Bruiser: 4 within 2 degrees)
    const fan = g.number > 1 && g.spread > 2;                    // several shots only fan out when the gun has a spread; otherwise they fly on top of each other (Howler's center gun: one shot)
    const clump = g.number < 8 && g.spread > 0;                  // a few shots in a narrow fan (U-Bruiser) leave together as one clump; dozens (U-Pulsar) come out one after the other
    const units = fan ? Math.min(g.number, 36) : agg ? Math.min(g.number, 48) : 1, own = agg && g.number >= 8 ? z * 1.5 : z;
    const least = leastShot(g.damage[1]), size = unit > 0 ? Math.max(own, Math.pow(least.thick / (THICK * unit), 2 / 3)) : own;
    const lagMax = Math.min(.85, .05 + (g.recoil || 0) / 60);    // how far the last bullet falls behind the first, as a share of the distance flown: set by the recoil (10 -> 22%, 20 -> 38%, 50 -> 85%)
    return { units, burst: agg, size, body: Math.max(LEN * (own < 1 ? Math.pow(own, 4) : 1 + (own - 1) * .3), unit > 0 ? (least.long - least.thick) / unit : 0), dim: agg ? Math.min(1, 1.5 / Math.sqrt(units)) : 1,    // weak guns (size below 1) get a clearly shorter body
      shots: Array.from({ length: units }, (_, j) => ({ turn: (fan || agg) && g.spread ? (j - (units - 1) / 2) * g.spread / Math.max(1, units - 1) : 0,        // degrees
        delay: agg && !clump ? j / units * .08 : 0, lag: agg && !clump ? lagMax * j / Math.max(1, units - 1) : 0 })) };       // each bullet leaves a moment after the one before and is slowed more
  }
  // every shot is gone at the same moment (life); a slow one starts fading early and fades gently (a long, even fade), a fast one holds on and then fades away quickly
  const fade = (speed, age, life) => { const from = life * (.3 + .3 * Math.max(0, Math.min(1, Math.log2(speed / 100) / 2.5))); return age > from ? (life - age) / (life - from) : 1; };

  // Shots of a flight: they leave with the ship's own speed added and slow down on the way. Flown after t seconds: speed x (1 - e^(-t / 2)); gone after 63 map units, slow ones after 2 seconds.
  const lifeOf = speed => (speed < 100 ? 2 : -2 * Math.log(1 - 63 / speed));
  const flown = (speed, t) => speed * (1 - Math.exp(-t / 2));
  const shotAt = q => { const f = flown(q.speed, q.age) * (1 - q.lag); return [q.x + q.vx * TICK * q.age + Math.cos(q.a) * f, q.y + q.vy * TICK * q.age + Math.sin(q.a) * f]; };
  // shot j of a volley v (see model.js: p = place, d = direction in model units; k = map units per model unit)
  function shot(g, v, j, s, k, up, rnd = Math.random) {
    const c = Math.cos(s.r), n = Math.sin(s.r), o = v.shots[j];
    return { x: s.x + k * (-g.p[0] * c + g.p[1] * n), y: s.y + k * (-g.p[0] * n - g.p[1] * c), z: k * g.p[2], vx: s.vx, vy: s.vy, a: s.r - Math.atan2(g.d[1], -g.d[0]) + (o.turn + (rnd() - .5) * 2 * g.error) * Math.PI / 180,
      speed: stat(g.speed, up), life: lifeOf(stat(g.speed, up)), damage: stat(g.damage, up) * g.number / v.units, lag: o.lag, size: v.size, body: v.body * k, dim: v.dim, age: 0, seed: v.burst && j ? -1 : rnd() };       // seed -1: a bullet of a burst (no halo and no pieces of its own)
  }
  // A shot that hits something right in front of the gun is gone before the picture could show it. This is what stays of it for a moment: the whole shot at the gun, fading. null: it flew long enough to be seen. late: the part of a tick that the picture lies behind
  const STUB = 7, stubOf = q => (q.age < 4.5 / TICK ? { ...q, age: 0, left: STUB } : null), stubAt = (q, late = 0) => { const t = STUB - q.left - late; return { x: q.x + q.vx * t, y: q.y + q.vy * t, a: q.a, fade: Math.min(1, (q.left + late) / STUB * 1.4) * q.dim }; };
  // Recoil: every shot pushes the ship against its own direction, by the recoil of the gun alone: the mass of the ship plays no part. Top speed can be passed that way, as in the game.
  // The page of the game does not show how strong the push is (its server works it out), so it is an estimate: recoil 100 gives about 8 units per second, and the push of the
  // heaviest guns (U-Fusion 800, U-Marksman 1200) grows more slowly, up to at most 58.
  const KICK = .00138, KICKMAX = .96;
  function recoil(g, s) {
    const v = KICKMAX * (1 - Math.exp(-KICK * (g.recoil || 0) * g.number / KICKMAX)), a = s.r - Math.atan2(g.d[1], -g.d[0]);
    s.vx -= v * Math.cos(a); s.vy -= v * Math.sin(a); return v;
  }
  // The ship rears up like a gun: the side a shot leaves from is thrown up and swings back within half a second. lean: x, y = how far that side (ahead, left) is up, in radians; vx, vy = its speed.
  const LEANMAX = 1.1, rear = push => Math.min(LEANMAX, 1.417 * push);       // the angle for one volley, in step with the push: recoil 50 about 5 degrees, 200 about 20, 400 about 34, 1200 the most, 63
  function kickLean(o, g, push) {
    const a = -Math.atan2(g.d[1], -g.d[0]), v = 1.45 * rear(push) * SWING * Math.E;      // (1.45: what the coarse steps of the spring swallow)
    o.vx += v * Math.cos(a); o.vy += v * Math.sin(a);
  }
  const SWING = .17;
  function swing(o) {                                          // one tick of a spring that comes to rest without swinging past
    o.vx += -SWING * SWING * o.x - 2 * SWING * o.vx; o.vy += -SWING * SWING * o.y - 2 * SWING * o.vy; o.x += o.vx; o.y += o.vy;
    const l = Math.hypot(o.x, o.y); if (l > LEANMAX) { o.x *= LEANMAX / l; o.y *= LEANMAX / l; }
    return o;
  }
  // The first point of the way from a to b that lies in an asteroid (at: square of the map -> asteroid or null), and the direction away from the rock there
  function hit(a, b, at) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / .25));
    for (let i = 1; i <= n; i++) {
      const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n, r = at(Math.floor(x / 10), Math.floor(y / 10));
      if (r && Math.hypot(x - r.x, y - r.y) < .92 * r.r) return { x, y, out: Math.atan2(y - r.y, x - r.x), rock: r };
    }
    return null;
  }
  // Sparks of a hit: most fly off the rock, a few along it; more and faster ones for more damage
  const power = damage => Math.min(5, Math.sqrt(Math.max(0, damage) / 10));
  function sparks(h, damage, rnd = Math.random) {
    const p = power(damage), n = Math.round(8 + 14 * p), out = [];
    for (let i = 0; i < n; i++) {
      const a = h.out + (rnd() + rnd() - 1) * 2, v = (1 + 9 * rnd() * rnd()) * (.7 + .5 * p);
      out.push({ x: h.x + (rnd() - .5) * .5, y: h.y + (rnd() - .5) * .5, z: 1 + rnd(), vx: v * Math.cos(a), vy: v * Math.sin(a), vz: 3 * rnd(), age: 0, life: .2 + .7 * rnd() * rnd() + .06 * p, size: (.1 + .22 * rnd() * rnd()) * (.8 + .3 * p) });
    }
    return out;
  }
  // A shot that reaches the hull because the shield cannot take it: the sparks of a hit on a rock and a small fireball; as in the game it grows faster with the damage than a hit on a rock
  function burn(h, damage, rnd = Math.random) {
    const p = Math.min(5, Math.max(power(damage), damage / 10)), out = sparks(h, 10 * p * p, rnd);
    for (let i = 0, n = 5 + Math.round(3 * p); i < n; i++) { const a = h.out + (rnd() + rnd() - 1) * 2.4, v = (.5 + 2.5 * rnd()) * (.6 + .4 * p); out.push({ x: h.x + (rnd() - .5) * .6, y: h.y + (rnd() - .5) * .6, z: 1.2 + rnd(), vx: v * Math.cos(a), vy: v * Math.sin(a), vz: 2 * rnd(), age: 0, life: .15 + .25 * rnd() + .04 * p, size: (.4 + .4 * rnd()) * (.7 + .3 * p) }); }
    return out;
  }
  // An asteroid that breaks: a fireball and sparks in every direction, no pieces of rock. Everything grows with the rock, the fireball faster than the rock itself:
  // a puff smaller than a small rock (radius 1), a blast well past the edge of a large one (radius 5)
  function explosion(r, rnd = Math.random) {
    const R = r.r * (.4 + .2 * r.r), out = [], add = (d, v, life, size) => { const a = 2 * Math.PI * rnd(); out.push({ x: r.x + d * Math.cos(a), y: r.y + d * Math.sin(a), z: 1 + rnd(), vx: v * Math.cos(a), vy: v * Math.sin(a), vz: 3 * rnd(), age: 0, life, size }); };
    for (let i = 0, n = 6 + Math.round(7 * r.r); i < n; i++) add(.6 * R * Math.sqrt(rnd()), R * (.5 + 1.5 * rnd()), .15 + .3 * rnd() + .09 * r.r, R * (.25 + .25 * rnd()));
    for (let i = 0, n = Math.round(15 + 45 * r.r); i < n; i++) add(.6 * R * rnd(), R * (1 + 4 * rnd()), .2 + .6 * rnd() * rnd() + .12 * r.r, (.1 + .25 * rnd() * rnd()) * (.6 + .15 * r.r));
    return out;
  }
  const sparkAt = q => { const f = (1 - Math.exp(-3 * q.age)) / 3; return [q.x + q.vx * f, q.y + q.vy * f, q.z + q.vz * f]; };
  const cost = (g, up) => stat(g.damage, up) * g.number;         // one point of energy for one point of damage
  // Which guns fire in this tick (guns: [{ g, next: the tick it is loaded again }]); takes their energy. The gun that has waited longest comes first, so when the energy is
  // only enough for one, the two guns of a pair take turns (Trident, U-Sniper, the inner guns of the FuryStar), while light guns beside them fire on.
  function trigger(guns, s, tick, up) {
    return guns.slice().sort((a, b) => a.next - b.next).filter(q => {
      const c = cost(q.g, up), T = TICK / Math.max(.1, q.g.rate);
      if (tick < q.next || c > s.energy + 1e-6) return false;     // (the small extra: energy is a sum of many small steps, and a rounding error must not cost a shot)
      s.energy = Math.max(0, s.energy - c); q.next = tick - q.next < 1 ? q.next + T : tick + T; return true;
    });
  }
  // Pulse guns (type 2): is one loaded, with the energy for it? null: the ship has none. The game shows it with the light of the energy bar.
  function pulse(guns, s, tick, up) { const P = guns.filter(q => q.g.type === 2); return P.length ? P.some(q => tick >= q.next && s.energy + 1e-6 >= cost(q.g, up)) : null; }

  // The camera after one tick (c, s: camera and ship). It closes a share of the gap to the ship, a larger one the faster the ship is, so the ship runs ahead of the middle by a few units only:
  // 1.6 at 15 units per second, 2.8 at 39, never 5 (the soft spring of the game leaves a fast ship far behind). It never swings past the ship. pace: the ship's speed, evened out.
  function follow(c, s) {
    c.pace += (Math.hypot(s.vx, s.vy) - c.pace) * .1; const q = Math.min(1, .1 + .2 * c.pace);
    c.x += (s.x - c.x) * q; c.y += (s.y - c.y) * q; return c;
  }
  // The steering circle: the thumb at (x, y) from its middle, y up, in a circle of radius `size`. Returns where the knob goes (it stays inside), the heading (null in the very middle)
  // and whether the ship thrusts: from 60 % of the radius on, and until the thumb is back under 50 %, so that it does not flicker at the ring.
  function stick(x, y, size, thrusting) {
    const d = Math.hypot(x, y), k = d > size * .72 ? size * .72 / d : 1;
    return { x: x * k, y: y * k, aim: d < size * .15 ? null : Math.atan2(y, x), thrust: d >= size * (thrusting ? .5 : .6) };
  }
  // The heading towards the pointer. Pointer (px, py) and ship (ox, oy) are seen from the middle of the view. A ship turns about its own place, so the heading counts from there and not from the middle
  // of the view, which the ship leaves at speed. Close to the middle the starting point moves there, so a ship never flies past the pointer and turns round. null: the pointer is in the very middle.
  function headingTo(px, py, ox, oy) {
    const d = Math.hypot(px, py), l = Math.hypot(ox, oy), f = l > 0 ? Math.min(1, d / (3 * l)) : 0;
    return d < 1e-6 ? null : Math.atan2(py - f * oy, px - f * ox);
  }

  // The outline of a ship seen from above, in map units: x ahead, y to the left. As in the game it is a radius for every direction from the middle of the ship (so the gap between
  // two claws stays open), here with 100 directions and points at most 0.35 apart. reach: the farthest point, radii: the 100 numbers themselves.
  function outline(m) {
    const N = 100, step = 2 * Math.PI / N, R = new Float64Array(N), P = m.vertices.map(v => [-v[0] * m.unit, -v[1] * m.unit]);
    const edge = (a, b) => {                                   // the directions between a and b meet this edge
      let t0 = Math.atan2(a[1], a[0]), dt = wrap(Math.atan2(b[1], b[0]) - t0); if (dt < 0) { [a, b] = [b, a]; t0 += dt; dt = -dt; }
      const ex = b[0] - a[0], ey = b[1] - a[1], x = a[0] * ey - a[1] * ex;
      for (let k = Math.ceil(t0 / step - 1e-9); k * step <= t0 + dt + 1e-9; k++) { const c = Math.cos(k * step), n = Math.sin(k * step), q = c * ey - n * ex, r = Math.abs(q) > 1e-9 ? x / q : 0, i = (k % N + N) % N; if (r > R[i]) R[i] = Math.min(r, Math.max(Math.hypot(...a), Math.hypot(...b))); }
    };
    for (const { i: [a, b, c] } of m.faces) { edge(P[a], P[b]); edge(P[b], P[c]); edge(P[c], P[a]); }
    const L = Array.from(R, (r, k) => [r * Math.cos(k * step), r * Math.sin(k * step)]), pts = [];
    L.forEach((a, k) => { const b = L[(k + 1) % N], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .35)); for (let i = 0; i < n; i++) pts.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); });
    return { pts, reach: Math.max(...R), radii: Array.from(R) };
  }
  // A ship against an asteroid, once per tick while they touch. The rock pushes back like a spring: stiff for a light ship, soft for a heavy one, which digs in while the rock holds it in
  // jerks. It gives almost nothing of the push back when the ship leaves (a spring that did made ships bounce again and again). give: how much of the rock is left (1 .. 0): a worn rock yields. The game works this out on its server; the wiki only says that mass decides, so the numbers here are estimates.
  // Returns the touch or null: ox, oy (direction off the rock), depth, speed into the rock, grind (0 .. 1: how much a ship of this mass grinds instead of bouncing), face (every point of the outline that is in the rock).
  const grindOf = mass => Math.max(0, Math.min(1, (mass - 60) / 340));
  function bump(hull, s, mass, r, give = 1, rnd = Math.random) {
    const c = Math.cos(s.r), n = Math.sin(s.r), dx = r.x - s.x, dy = r.y - s.y, R = .92 * r.r; if (Math.hypot(dx, dy) > hull.reach + R) return null;
    const px = dx * c + dy * n, py = dy * c - dx * n, Q = hull.pts, face = []; let best = Infinity, near = Q[0], inside = false, sx = 0, sy = 0, sum = 0;
    for (let i = 0, a = Q[Q.length - 1]; i < Q.length; a = Q[i++]) {
      const q = Q[i], ex = q[0] - px, ey = q[1] - py, d = Math.hypot(ex, ey) || 1e-9; if (d < best) { best = d; near = q; }
      if (a[1] > py !== q[1] > py && px < (q[0] - a[0]) * (py - a[1]) / (q[1] - a[1]) + a[0]) inside = !inside;
      if (d < R) { const w = R - d; sx += w * ex / d; sy += w * ey / d; sum += w; face.push({ x: s.x + q[0] * c - q[1] * n, y: s.y + q[0] * n + q[1] * c, out: Math.atan2(ey, ex) + s.r }); }
    }
    if (!inside && !face.length) return null;
    // off the rock: the mean over the whole touching side, so a rock that fits between two claws is held by both and only pushed out at the front; once its middle is inside the outline, the short way out
    let ux, uy; if (inside) { ux = (px - near[0]) / best; uy = (py - near[1]) / best; } else { ux = sx / sum; uy = sy / sum; }
    if (!face.length) face.push({ x: s.x + near[0] * c - near[1] * n, y: s.y + near[0] * n + near[1] * c, out: Math.atan2(uy, ux) + s.r });
    const ox = ux * c - uy * n, oy = ux * n + uy * c, vn = s.vx * ox + s.vy * oy, g = grindOf(mass), depth = inside ? R + best : R - best;
    const push = Math.min(.8, 2160 / (mass * mass)) * (.25 + .75 * give) * depth * (vn > 0 ? .1 : 1);
    s.vx += ox * push; s.vy += oy * push;
    const hold = 1 - g * Math.min(1, depth) * (rnd() < .3 ? .3 : .02); s.vx *= hold; s.vy *= hold;
    return { ox, oy, depth, speed: Math.max(0, -vn), grind: g, face, rock: r };
  }
  // A blow (h: from bump): when a ship meets the rock, and again and again as long as it presses on. The first throws the ship back once, by its speed into the rock: a light ship by a third of it,
  // a heavy one hardly. The later ones only jolt a heavy ship, so a ship that presses on stays at the rock instead of hopping. Returns the damage to the rock.
  const BEAT = 24;                                             // ticks from one blow to the next while the ship presses on
  function strike(h, s, mass, top, pressing) {
    const g = h.grind, vn = s.vx * h.ox + s.vy * h.oy, dv = Math.max(0, .35 * h.speed * (1 - g) * (1 - g) - Math.max(0, vn)) + (pressing ? .12 * top * g : 0), v = Math.max(h.speed, pressing ? .3 * top : 0);
    s.vx += dv * h.ox; s.vy += dv * h.oy; return 2 * mass * v * v;
  }

  // The highlight of a ship whose shield was hit (o.glint: the ticks it has left, GLINT at the hit). The game lets it drop out at random up to 60 times a second; that flickered too much here, so it
  // stays on for 0.3 seconds, goes out twice for a moment and then for good. A new hit starts it again, so under fast fire it simply stays on.
  // One tick; o.lit is how bright it is now. calm: for people who asked their system for less motion it fades evenly and does not flicker.
  // A ship that has just come back cannot be hit: as in the game its highlight is on and off for a quarter of a second each while that lasts (left: the ticks it still has). calm: it stays half lit.
  const guard = (left, calm = false) => (left <= 0 ? 0 : calm ? .5 : left % 30 >= 15 ? 1 : 0);
  const GLINT = 38, OUT = [[18, 23], [29, 34]];                  // ticks after the hit
  function glint(o, calm = false) {
    if (!(o.glint > 0)) { o.lit = 0; return 0; }
    const t = GLINT - o.glint; o.lit = calm ? o.glint / GLINT : OUT.some(([a, b]) => t >= a && t < b) ? 0 : 1; o.glint--; return o.lit;
  }

  // The map: squares of 10 x 10 units, each with at most one asteroid, whose radius is at most 5. Worked out from the square's numbers, so the field has no end and is always the same.
  const hash = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  function rock(ix, iy) {
    const lane = Math.sin(ix * .55 + 1.3 * Math.sin(iy * .31)) + Math.sin(iy * .47 + 1.1 * Math.sin(ix * .23));     // fields and gaps between them
    if (Math.abs(ix + .5) < 3 && Math.abs(iy + .5) < 3 || hash(ix, iy, 1) > .16 + .22 * Math.max(0, lane)) return null;
    const r = 1 + 4 * Math.pow(hash(ix, iy, 2), 1.4), j = 5 - r;
    return { x: ix * 10 + 5 + (hash(ix, iy, 3) * 2 - 1) * j, y: iy * 10 + 5 + (hash(ix, iy, 4) * 2 - 1) * j, r, id: Math.floor(hash(ix, iy, 5) * 1e6), key: ix * 1e5 + iy };
  }
  // How much damage an asteroid takes before it breaks. The game keeps the number on its server, so this is an estimate that follows the volume of the rock: 6 for the smallest, 48 at radius 2, 750 for the largest.
  const health = r => 6 * r * r * r;
  const BACK = 60 * TICK;                                      // a broken asteroid is back after a minute (wiki), growing during its last second
  const grindDamage = h => 1.5 * h.grind * Math.max(.6, Math.min(3, h.depth));       // what a heavy ship that presses on wears off the rock in one tick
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
  // The scripts of a few mods give a ship another size than its compiled form, the one the game's server flies (Crab of the Nautic Series: 0.8, but an outline as at 0.92). Where the two outlines have the
  // same shape and only the scale differs, the compiled one counts. build: ShipModel.build; -> the ship, with that size
  function sized(ship, build) {
    const T = ship && ship.typespec && ship.typespec.shape, n = T && T.length; if (!n) return ship; const model = build(ship); if (!model.bounds) return ship;
    const R = outline(model).radii, q = Array.from(T, (v, i) => v / R[Math.round(i * R.length / n) % R.length]).sort((a, b) => a - b), low = q[Math.floor(n / 10)], mid = q[n >> 1], k = Math.sqrt(low * mid);
    return mid > .8 && mid < 1.3 && Math.abs(mid - 1) > .08 && Math.abs(k - 1) > .06 && mid < 1.07 * low ? { ...ship, size: Math.round(100 * k * num(ship.size, 1)) / 100 } : ship;
  }
  return { sized, stubOf, stubAt, TICK, THICK, leastShot, lifeOf, stat, params, armour, tuned, rub, start, step, figures, wrap, volley, fade, flown, shotAt, shot, recoil, hit, power, sparks, burn, explosion, sparkAt, cost, trigger, pulse, follow, headingTo, stick, outline, bump, kickLean, swing, health, BACK, BEAT, grindOf, strike, grindDamage, rock, extent, boulder, glint, guard, GLINT };
});

/* ---------- the page ---------- */
if (typeof document !== 'undefined') window.StudioFlight = (function () {
  const C = window.FlightCore, $ = id => document.getElementById(id);
  const two = v => (isFinite(v) ? (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) : '–');
  let viewer = null, getShip = () => null, pick = () => {}, front = () => {};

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
  let A = null, P = null, D = null, W = null, G = null, run = null;                // the aliens, the pods, the duel, the weapons and the gems (aliens.js, pods.js, duel.js, arms.js and gems.js, which come after this file); run: runs code in a worker
  let steps = null; const fac = { friction: 1, damage: 1, shieldRegen: 1, energyRegen: 1, rocks: 1, crystal: 1 };        // steps: the eight upgrades one by one (0 to 1 each, in the order of the keys 1 to 8), or null: all as `up` says; fac: the factors of a match, 1 = as in the game
  let X = null;                                                // the parts of the screen that a match has too: radar, signals, name plates, R.I.P, upgrades, factors (flight-hud.js; the Ship Index has none)
  let F = null, up = 1, mod = 1.2, rocks = true, laden = false;       // laden: ships start with a full cargo of gems; without it they start empty and can still pick gems up
  const boulders = [], calm = matchMedia('(prefers-reduced-motion: reduce)');
  function gear(ship) {                                        // what a ship brings to the flight: its model, physics, shield, guns and outline
    const one = Number(ship.level) >= 7, lv = one ? 0 : up, model = ShipModel.build(ship);        // tier 7: no upgrades
    if (one) for (const g of model.guns) { g.damage = [g.damage[0], g.damage[0]]; g.speed = [g.speed[0], g.speed[0]]; }
    const own = steps && !one || fac.shieldRegen !== 1 || fac.energyRegen !== 1 ? C.tuned(ship, model.guns, one ? new Array(8).fill(0) : steps || new Array(8).fill(lv), { ...fac, speed: mod }) : null;
    return { one, level: Number(ship.level) || 1, title: nameOf(ship), model, cargo: G.capacity(ship.level), p: own ? own.p : C.params(ship, lv, mod), arm: own ? own.arm : C.armour(ship, lv), guns: model.guns.map((g, i) => ({ g: own ? own.guns[i] : g, v: C.volley(g, model.unit), next: 0 })), hull: C.outline(model) };
  }
  /* ----- a series (series.js): with a full cargo the ship becomes one of the next tier, as in the game ----- */
  let family = () => null;                                      // -> { ships: [{ id, name, code, level, next: [id], ship (null: the one in the editor) }], here } or null
  const kin = () => { const t = F && F.sid ? family() : null; return t && t.ships.find(s => s.id === F.sid) || null; };
  const flown = () => { const s = kin(), ship = s && s.ship || getShip(); return s && ship && !s.ship ? { ...ship, level: s.level } : ship; };
  const ahead = () => { const s = !F.duel && !F.down && F.gems >= F.cargo ? kin() : null, t = s && family(); return s ? s.next.slice(0, 2).map(id => t.ships.find(x => x.id === id)).filter(Boolean) : []; };
  // the ship becomes s where it is and as fast as it is. paid: an upgrade, which costs the whole cargo; the new ship comes with a full shield and full energy (an estimate: the server of the game decides that)
  function become(s, paid) {
    if (F.duel) endDuel(); F.sid = s.id; if (paid) F.gems = 0; F.shots = []; F.contacts.clear(); read(); if (!paid && laden) F.gems = F.cargo; F.shield = F.arm.full; F.s.energy = F.p.energy; F.s.dash = false; F.owed = 0;
    if (paid) glow({ x: F.s.x, y: F.s.y, out: 0 }, 5); viewer.toast(s.name); kinBox(); offer(); duelBox(); marks();
  }
  function grow(i) { const s = ahead()[i]; if (s) become(s, true); return !!s; }
  function offer() {                                            // the buttons of the upgrades, while the cargo is full
    const box = $('fUp'); if (!box) return; const L = ahead(), key = L.map(s => s.id + s.name).join('|'); if (box.dataset.key === key) return; box.dataset.key = key; box.hidden = !L.length;
    box.replaceChildren(...(L.length ? [Object.assign(document.createElement('span'), { textContent: 'Ship upgrade' })] : []), ...L.map((s, i) => { const b = document.createElement('button'), k = document.createElement('kbd'); b.type = 'button'; b.dataset.noi18n = ''; k.textContent = i ? '0' : '9'; b.append(k, ` ${s.code} ${s.name}`); b.onclick = () => { grow(i); viewer.canvas.focus({ preventScroll: true }); }; return b; }));
  }
  function kinBox() {                                           // every ship of the series, to change to it at once
    const go = $('fSeries'); if (!go) return; const t = F && family(), now = kin(); go.hidden = !t; if (!t) { $('kinBox').hidden = true; return; }
    $('kinList').replaceChildren(...t.ships.map(s => { const b = document.createElement('button'); b.type = 'button'; b.dataset.noi18n = ''; b.textContent = `${s.code} ${s.name}`; b.setAttribute('aria-pressed', String(!!now && s.id === now.id)); b.onclick = () => { shut(); become(s); viewer.canvas.focus({ preventScroll: true }); }; return b; }));
  }
  // another ship is open, or the folder has changed
  function kinNew() { if (!F) return; const t = family(); if (!kin()) { const s = t && t.ships.find(x => x.id === t.here); F.sid = s ? s.id : null; if (s) read(); } kinBox(); offer(); }
  function series(id) { front(); if (!F) go(); const t = F && family(), s = t && t.ships.find(x => x.id === id); if (s) become(s); if (F) viewer.canvas.focus({ preventScroll: true }); }

  function read() {                                             // the ship as it is now: also after a change in Properties during the flight
    const ship = flown(); if (!ship) return;
    if (F.model) viewer.dropMesh(F.model);
    const full = F.arm && F.arm.full, held = F.cargo; Object.assign(F, gear(ship)); F.gems = held ? F.gems / held * F.cargo : laden ? F.cargo : 0; F.shield = full ? F.shield / full * F.arm.full : F.arm.full; F.queue = [];
    document.querySelector('#flightHud .seg').hidden = F.one;
    const r = Math.max(.5, ...F.model.vertices.map(v => Math.hypot(v[0], v[1]))) * F.model.unit;
    F.reach = r;
    // the game widens the view by (radius / 3) ^ 0.3; here less for large ships, so they do not look small
    F.zoomTo = Math.pow(r / 3, r > 3 ? .12 : .3) / (Number(ship.zoom) > 0 ? Number(ship.zoom) : 1);
    F.s.energy = Math.min(F.s.energy, F.p.energy); figures();
  }
  function placeOther() {
    const o = F.duel ? null : viewer.compareShip(), a = C.extent(F.model), b = o && C.extent(o.model);
    F.other = o ? { model: o.model, x: a.width / 2 + 2 - o.model.bounds.lo[1] * o.model.unit, y: (o.model.bounds.lo[0] + o.model.bounds.hi[0]) / 2 * o.model.unit, r: Math.PI / 2, k: o.model.unit, flame: 0 } : null;
    if (b) F.clear = F.other.x + b.width;
  }
  function figures() {
    const f = C.figures(F.p), dash = !!F.p.dash;
    $('fTop').textContent = two(f.top); $('f90').textContent = two(f.t90); $('fHalf').textContent = two(f.half);
    $('fMass').textContent = two(F.p.mass); $('fBurst').textContent = two(f.burst); $('fDash').textContent = two(f.dash);
    document.querySelectorAll('#flightHud .dashrow').forEach(r => { r.hidden = !dash; });
    $('fPulseRow').hidden = !F.guns.some(q => q.g.type === 2);
    $('tFire').textContent = dash && !F.guns.length ? 'Dash' : 'Fire';
  }
  // The flight can fill the whole window. It does so by itself where its panel is small (phones, small tablets); the button switches, and the choice is remembered.
  function setWide(on, save) {
    if (save) { try { localStorage.setItem('ship-studio:fly-wide', on ? '1' : '0'); } catch (e) {} }
    document.body.classList.toggle('flywide', on); $('fWide').setAttribute('aria-pressed', String(on)); fit(); window.dispatchEvent(new Event('resize')); if (!on) viewer.canvas.scrollIntoView({ block: 'nearest' });
  }
  function wideFirst() {
    let v = null; try { v = localStorage.getItem('ship-studio:fly-wide'); } catch (e) {}
    const cv = viewer.canvas; return v ? v === '1' : matchMedia('(pointer: coarse)').matches || cv.clientWidth < 520 || cv.clientHeight < 340;
  }
  // a small view: the settings move into a box of their own and only the figures of the moment stay
  function fit() { const b = viewer.canvas.parentElement, c = $('flightHud').classList; c.toggle('small', b.clientWidth < 1000 || b.clientHeight < 440); c.toggle('thin', b.clientWidth < 500); c.toggle('low', b.clientHeight < 440 && b.clientWidth >= 640); if (X) X.fit(); }
  const BOXES = [['fSet', 'setBox'], ['fStats', 'statBox'], ['fFact', 'factBox'], ['fAliens', 'alienBox'], ['fPods', 'podBox'], ['fArms', 'armBox'], ['fDuel', 'duelBox'], ['fSeries', 'kinBox']], boxes = () => BOXES.filter(([i]) => $(i));        // one box at a time
  function shut() { for (const [i, b] of boxes()) { $(b).hidden = true; $(i).setAttribute('aria-expanded', 'false'); } }
  const tell = (text, kind) => { if (X) X.news(text, kind); else viewer.toast(text); };       // a line of news of the flight
  function toggle() { F ? stop() : go(); }
  function go() {
    if (!viewer.webgl) { viewer.toast('The test flight needs WebGL, which this browser does not offer'); return; }
    const ship = getShip(); if (!ship || !viewer.model() || !viewer.model().bounds) { viewer.toast('There is no ship to fly yet'); return; }
    if ($('fireBtn').getAttribute('aria-pressed') === 'true') $('fireBtn').click();
    if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1));
    F = { u: { aim: Math.PI / 2, thrust: false, back: false, fire: false, rcs: true }, turn: 0, shots: [], stubs: [], queue: [], kicks: [], sparks: [], lights: [], hurt: new Map(), lean: { x: 0, y: 0, vx: 0, vy: 0 }, contacts: new Map(), mix: 1, tick: 0, flame: 0, cam: { x: 0, y: 0, pace: 0, zoom: 0 }, at: null, pods: [], want: { attack: 0, defense: 0, mining: 0 }, podShots: [], clocks: { attack: { next: 0 }, mining: { next: 0 } }, foes: [], bolts: [], arms: [], armAt: 0, armId: 0, loose: [], notes: [], owed: 0, gems: 0, cargo: 0, roll: 0, duel: null, kills: 0, lost: 0, score: 0, said: '', saidAt: -1e9, rips: [], wins: [], clock: 0, paused: false, down: 0, safe: 0, call: 0, last: 0, rest: 0, hud: 0, raf: 0, touch: null, stick: null, s: { energy: 1e9 } };
    F.code = JSON.stringify(ship); { const t = family(); F.sid = t && t.ships.some(s => s.id === t.here) ? t.here : null; } read(); F.s = C.start(F.p); F.cam.zoom = F.zoomTo; placeOther();
    viewer.setStage(true); centre(); document.body.classList.add('flying'); $('flightHud').hidden = false; $('flyBtn').setAttribute('aria-pressed', 'true'); marks(); sizes(); score(); duelBox(); armBox(); kinBox(); offer(); setWide(wideFirst()); if (X) X.open(F);
    viewer.canvas.focus({ preventScroll: true }); F.raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!F) return; if (X) X.close(); if (F.duel) viewer.dropMesh(F.duel.model); cancelAnimationFrame(F.raf); viewer.dropMesh(F.model); boulders.forEach(viewer.dropMesh); for (const k in P.TYPES) viewer.dropMesh(StudioPods.model(k)); for (const k of W.KINDS) viewer.dropMesh(StudioArms.model(k)); F = null;
    document.body.classList.remove('flying'); $('flightHud').hidden = true; $('flyBtn').setAttribute('aria-pressed', 'false'); viewer.setStage(false); sizes(); shut(); $('fBattle').hidden = $('fScore').hidden = true; document.body.classList.remove('flywide'); window.dispatchEvent(new Event('resize')); quick(0);
  }
  function marks() {                                            // the switches of the flight box
    document.querySelectorAll('#flightHud [data-up]').forEach(b => b.setAttribute('aria-pressed', String(!steps && +b.dataset.up === up))); if (X) X.marks();
    $('fRocks').checked = rocks; $('fFull').checked = laden; $('fGemRow').hidden = !laden && !rocks && !F.gems; { const q = $('fMode'), v = String(mod), other = [...q.options].find(x => x.dataset.other); if (other && other.value !== v) other.remove(); if (![...q.options].some(x => x.value === v)) { const n = new Option('×' + v, v); n.dataset.other = n.dataset.noi18n = '1'; q.add(n); } q.value = v; }
    $('tRcs').setAttribute('aria-pressed', String(F.u.rcs)); $('fRcs').textContent = F.u.rcs ? 'On' : 'Off'; $('fNoCmp').hidden = !F.other; $('fCmp').hidden = !!F.duel;
  }
  function rockAt(ix, iy) {
    const r = C.rock(ix, iy); if (!r || F.other && r.x > 0 && r.x - r.r < F.clear + 4 && Math.abs(r.y) < 30) return null;       // the second ship stands in the open
    const w = F.hurt.get(r.key); if (!w || !w.back) return r;
    const left = w.back - F.tick; if (left >= C.TICK) return null;
    if (left <= 0) F.hurt.delete(r.key); else r.r *= Math.sqrt(1 - left / C.TICK);
    return r;
  }
  // damage to an asteroid; at the end of its health it explodes. Returns the damage it really took: never more than it had left.
  function hurt(r, damage) {
    const w = F.hurt.get(r.key) || { hp: C.health(r.r) * fac.rocks, back: 0 }; if (w.back) return 0; F.hurt.set(r.key, w);
    const took = Math.min(damage, w.hp); w.hp -= damage; if (w.hp > 0) return took;
    w.back = F.tick + C.BACK;
    F.sparks.push(...C.explosion(r)); glow({ x: r.x, y: r.y, out: 0 }, r.r); F.loose.push(...G.mine(r, clear, Math.random, fac.crystal)); return took;
  }
  const tip = q => { const [x, y] = C.shotAt(q); return [x + Math.cos(q.a) * q.body, y + Math.sin(q.a) * q.body]; };
  const stub = (q, tone) => { const w = C.stubOf(q); if (w) { w.tone = tone !== undefined ? tone : F.podShots.includes(q) ? (q.rival ? 'theirs' : 'pods') : q.rival ? 'rival' : 'own'; F.stubs.push(w); } };
  function fly(q) {                                            // one tick of a shot; false: it is gone
    if (F.duel) return duelShot(q, F.duel);
    const a = q.age ? tip(q) : [q.x, q.y]; q.age += 1 / C.TICK; if (q.age >= q.life) return false;
    const b = tip(q), h = rocks && C.hit(a, b, rockAt), f = F.foes.length && !q.mine && A.struck(a, b, F.foes.map(A.body));
    if (f && !(h && Math.hypot(h.x - a[0], h.y - a[1]) < f.far)) { const foe = f.body.alien; flash(f, q.damage); if (A.wound(foe, q.damage * fac.damage, q.a)) destroy(foe); stub(q); return false; }
    if (!h) return true;
    flash(h, q.damage); stub(q); hurt(h.rock, q.damage); return false;
  }

  /* ----- the eight upgrades one by one, and the factors ----- */
  const levels = () => { const L = Math.max(1, Math.min(6, F.level)); return { top: L, one: F.one, at: (steps || new Array(8).fill(up)).map(q => Math.round(q * L)) }; };
  function changed(full) { read(); if (full) F.s.energy = F.p.energy; marks(); if (F.duel) duel(); }        // (in a duel both ships change, so it starts again)
  function upgrade(i) { const L = levels(); if (L.one) return; const at = L.at; at[i] = at[i] >= L.top ? 0 : at[i] + 1; steps = at.map(v => v / L.top); changed(true); }        // one step more; after the last one it starts at none
  function factor(name, v) { if (name === 'speed') mod = v; else fac[name] = v; if (name === 'rocks') F.hurt.clear(); read(); marks(); }

  /* ----- aliens ----- */
  const SAFE = 2 * C.TICK, GONE = 3 * C.TICK;                     // a ship that comes back cannot be hit for two seconds; a destroyed one is away for three
  const shape = o => ({ x: o.s.x, y: o.s.y, r: o.s.r, k: 1, radii: o.hull.radii, reach: o.hull.reach });       // a ship as something that can be hit
  const open = () => !F.down && F.safe <= 0;
  function put(kit, level, x, y, child) { if (F.foes.length < A.MOST) F.foes.push(Object.assign(A.make(kit.code, level, x, y, kit.hull), { kit, child: !!child })); }
  // the models come over the network, so the aliens appear a moment later; F may be another flight by then
  function summon(type, level, count) {
    const now = F, s = A.stats(type, level), far = viewKit => Math.min(34, 20 + viewKit.hull.reach * s.scale); F.call++;
    return Promise.all([StudioAliens.load(type), s.brood ? StudioAliens.load(s.brood.type) : null]).then(([kit, young]) => {
      if (F !== now) return; F.call--; if (young) F.young = young;
      if (!kit.real) tell('The alien models could not be read from the game: a plain shape stands in');
      const n = Math.min(count, A.MOST - F.foes.length); if (n < count) tell('At most 40 aliens at once');
      for (const [x, y] of A.ring(n, F.s.x, F.s.y, far(kit))) put(kit, level, x, y); F.fight = true; $('fBattle').hidden = false; tally();
    });
  }
  function destroy(foe) {
    if (!F.foes.includes(foe)) return; F.foes.splice(F.foes.indexOf(foe), 1); F.kills++; F.score += foe.s.shield; F.loose.push(...G.drop(Math.max(1, Math.round(A.GEMS * foe.s.shield * fac.crystal)), foe, () => .8 * A.size(foe), .8 * A.size(foe), clear));        // as many points as it had shield, and gems for a share of it
    const r = Math.max(1, Math.min(7, .8 * A.size(foe))); F.sparks.push(...C.explosion({ x: foe.x, y: foe.y, r })); glow({ x: foe.x, y: foe.y, out: 0 }, Math.min(5, r));
    const out = A.remains(foe); A.ring(out.length, foe.x, foe.y, .5 * A.size(foe)).forEach(([x, y], k) => put(foe.kit, out[k][1], x, y, true));
    if (!F.foes.length) tell('All aliens are destroyed'); tally();
  }
  /* ----- the duel: the ship against a second one that the computer flies (duel.js) ----- */
  let rival = null, level2 = 'normal', goal = 5, forRival = false;        // the ship of the opponent (null: the same as yours), how well it flies, the points to win (0: no end)
  const rivalName = () => (rival ? nameOf(rival) + (rival.kept ? ' ✓' : '') : nameOf(getShip()));
  function setRival(ship) { rival = ship; if (F) duelBox(); quick(); }
  // the ship as it is now becomes the opponent, so the next edits can be tested against it
  const keep = () => { const s = getShip(); if (s) setRival({ ...JSON.parse(JSON.stringify(s)), kept: true }); };

  /* ----- the duel test: many rounds without a picture, again after every edit (DuelCore.trial) ----- */
  const ROUNDS = 200, SLICE = 12;                                  // rounds of a test; milliseconds of work at a time, so that the page stays quick
  let T = null, tested = '', last = null, before = null, wait = 0;        // T: the test that runs now; tested: the two ships of the last one, with its result (last) and the one before the edit (before)
  const testing = () => !$('testBox').hidden;
  function setTest(on) { $('testBox').hidden = !on; $('testBtn').setAttribute('aria-pressed', String(on)); if (on) quick(0); else T = null; line(); dispatchEvent(new Event('resize')); }
  function quick(ms = 250) { clearTimeout(wait); if (testing() && !F) wait = setTimeout(measure, ms); }        // (a moment later: a slider that moves is one edit)
  // while another tab hides the 3D view (always on a phone, where Properties has the screen to itself), one line at the edge of the window tells the result
  const line = () => { $('testLine').hidden = !testing() || !!F || $('testBox').offsetWidth > 0; };
  function measure() {
    const ship = getShip(); if (!testing() || F || !ship) return;
    const foe = rival || ship, its = [rival ? JSON.stringify(rival) : '', up, mod, JSON.stringify([steps, fac])].join('|'), now = its + JSON.stringify(ship); $('testName').textContent = rivalName(); $('testSame').hidden = !rival; $('testUp').value = String(up); if (now === tested) return;
    const a = gear(ship), b = rival ? gear(foe) : a; T = null; tested = now;
    if (!(a.p.speed > 0) || !(b.p.speed > 0)) { last = before = null; figure(); $('testInfo').textContent = 'Both ships need a speed for a duel'; return; }
    const run = T = { a, b, rounds: [], shown: performance.now() }; before = last && last.its === its ? (last.full ? last : before) : null; $('testInfo').textContent = 'Testing…';
    const work = () => {
      if (T !== run) return; const end = performance.now() + SLICE;
      do run.rounds.push(D.trial(a, b, run.rounds.length, up, 'normal')); while (run.rounds.length < ROUNDS && performance.now() < end);
      const full = run.rounds.length >= ROUNDS; if (full) T = null; else setTimeout(work, 0);
      if (full || performance.now() - run.shown > 300) { run.shown = performance.now(); last = { ...D.tally(run.rounds), its, full }; figure(); }        // (a slow device shows the figures so far)
    };
    work();
  }
  function figure() {
    const part = v => (v == null ? '–' : Math.round(100 * v) + ' %'), n = v => (v == null ? '–' : two(v)), rows = [s => part(s.won), s => n(s.kill), s => n(s.dps), s => part(s.aim), s => part(s.left)];
    [...$('testRows').rows].forEach((r, i) => [last && last.ships[0], before && before.ships[0], last && last.ships[1]].forEach((s, k) => { r.cells[k + 1].textContent = s ? rows[i](s) : ''; }));
    $('testWon').textContent = last ? (before ? part(before.ships[0].won) + ' → ' : '') + part(last.ships[0].won) : '–';
    if (last) $('testInfo').textContent = `${last.rounds} rounds, ${two(last.time)} s each`;
  }
  function duelBox() {
    $('duelName').textContent = rivalName(); $('duelSame').hidden = !rival; $('duelGo').textContent = F && F.duel && !F.watch ? 'Start again' : 'Start the duel'; if ($('duelWatch')) $('duelWatch').textContent = F && F.duel && F.watch ? 'Watch again' : 'Watch two bots'; if (X) X.watch(!!(F && F.watch)); $('duelEnd').hidden = !(F && F.duel);
  }
  // watch: both ships are flown by the computer and you only look on; left out: as in the duel before
  function duel(watch = F.watch) {                             // a new match
    const ship = rival || getShip(); if (!ship) return; release(); F.watch = !!watch; if (F.duel) viewer.dropMesh(F.duel.model);
    F.foes = []; F.bolts = []; F.podShots = []; F.fight = false; F.lost = F.kills = F.score = 0; F.rips = []; F.wins = []; $('fBattle').hidden = true;
    F.rate = F.watch && F.rate || 1; F.auto = null; F.duel = { ...gear(ship), name: rivalName(), brain: D.brain(level2), won: [0, 0], harm: [0, 0], worn: [0, 0], round: 0, over: false, shots: [], queue: [], kicks: [], s: null, pods: [], clocks: { attack: { next: 0 }, mining: { next: 0 } }, sling: null, armAt: 0, score: 0, said: '', saidAt: -1e9, reply: null };
    if (!(F.duel.p.speed > 0) || !(F.p.speed > 0)) { F.duel = null; tell('Both ships need a speed for a duel'); return; }
    placeOther(); F.clear = 0; marks(); round(); duelBox();
  }
  function round() {                                           // both ships face each other again, whole and loaded
    const d = F.duel, put = (o, y, r) => { Object.assign(o, { s: { ...C.start(o.p), y, r }, shield: o.arm.full, gems: laden ? o.cargo : 0, owed: 0, queue: [], lean: { x: 0, y: 0, vx: 0, vy: 0 }, contacts: new Map(), held: 0, on: 0, flame: 0, glint: 0, lit: 0 }); o.guns.forEach(q => { q.next = 0; }); };
    put(F, -D.APART / 2, Math.PI / 2); put(d, D.APART / 2, -Math.PI / 2); d.gun = D.mainGun(d.guns, up, d.p); d.brain = D.brain(level2); d.u = { aim: -Math.PI / 2, rcs: true }; F.auto = F.watch ? { brain: D.brain(level2), gun: D.mainGun(F.guns, up, F.p), sling: null, armAt: 0 } : null;
    d.round++; d.done = false; d.wait = D.READY; d.pause = 0; F.down = F.safe = d.down = 0; F.shots = []; d.shots = []; F.arms = []; F.loose = []; F.hurt.clear(); F.was = d.was = null; if (!(X && X.cam.on)) Object.assign(F.cam, { x: 0, y: -D.APART / 2, pace: 0 }); F.u.aim = Math.PI / 2;
    for (const o of [F, d]) { o.pods = []; staff(o); } podBox(); if (X) X.fresh(); score(); tell('Round ' + d.round);
  }
  function endDuel() { if (!F.duel) return; viewer.dropMesh(F.duel.model); F.duel = F.auto = null; if (F.watch) { F.watch = false; F.rate = 1; F.u = { aim: F.s.r, thrust: false, back: false, fire: false, rcs: true }; } F.down = 0; F.shield = F.arm.full; F.loose = []; F.arms = F.arms.filter(w => !w.rival); F.podShots = F.podShots.filter(q => !q.rival); staff(F); podBox(); if (X) X.fresh(); load(); placeOther(); marks(); score(); duelBox(); }
  function score() {
    const d = F.duel; $('fScore').hidden = !d; $('fAliens').disabled = !!d; if (!d) return;
    if (X) { const q = $('fMe'); q.textContent = F.watch ? names()[0] : 'You'; if (F.watch) q.dataset.noi18n = ''; else delete q.dataset.noi18n; } $('fWon').textContent = d.won[0]; $('fWon2').textContent = d.won[1]; $('fRival').textContent = names()[1]; $('fGoalRow').hidden = !goal; $('fGoal').textContent = goal;
  }
  const names = () => (F.title === F.duel.name ? [F.title + ' 1', F.duel.name + ' 2'] : [F.title, F.duel.name]);       // of the two ships of a duel that you watch
  const mourn = o => { if (X) F.rips.push({ x: o.s.x, y: o.s.y, name: o.title, age: 0 }); };        // R.I.P where a ship was destroyed
  function burst(o) { o.pods.slice().forEach(p => breakPod(p, o)); mourn(o); F.sparks.push(...C.explosion({ x: o.s.x, y: o.s.y, r: Math.max(1.5, Math.min(7, o.hull.reach)) })); glow({ x: o.s.x, y: o.s.y, out: 0 }, 5); o.down = 1e9; o.glint = 0; o.queue = []; Object.assign(o.s, { vx: 0, vy: 0, dash: false }); }
  const prize = (o, had) => 10 * o.level * o.level + Math.round(.25 * had);       // the points for a destroyed ship, as in a match
  const bounty = o => Math.min(2 * o.cargo, Math.round(.25 * 5 * o.level * 8 * o.level * (o.one ? 0 : steps ? steps.reduce((a, b) => a + b, 0) / 8 : up) + .02 * o.score));       // the gems a destroyed ship leaves, as in a match: a quarter of what its upgrades cost and a fiftieth of its points
  const life = o => (o.shield + o.gems) / (o.arm.full + (laden ? o.cargo : o.gems));       // what a ship can still take, as a share: the pilot goes by it
  const harm = (mine, its) => { F.duel.harm[0] += mine * fac.damage; F.duel.harm[1] += its * fac.damage; };
  function settle() {                                          // the damage of this tick to your ship and to the opponent, both at once: neither has the first blow, and both can be destroyed together
    const d = F.duel, [mine, its] = d.harm, [mineWorn, itsWorn] = d.worn; d.harm = [0, 0]; d.worn = [0, 0]; if (d.wait > 0 || d.pause > 0 || !(mine || its || mineWorn || itsWorn)) return; const had = [F.gems, d.gems], w1 = wound(F, mine + mineWorn), w2 = wound(d, its + itsWorn), lost = w1.dead, won = w2.dead; if (mine > 0 && w1.soaked === 1) F.glint = C.GLINT; if (its > 0 && w2.soaked === 1) d.glint = C.GLINT; if (!lost && !won) return;
    if (lost) { F.shield = 0; burst(F); d.won[1]++; { const n = prize(F, had[0]); d.score += n; if (X && F.watch) F.wins.push({ n, x: F.s.x, y: F.s.y, age: 0 }); } F.loose.push(...G.drop(bounty(F), F.s, a => A.radius(shape(F), a), F.hull.reach, clear)); } if (won) { d.shield = 0; burst(d); d.won[0]++; const n = prize(d, had[1]); F.score += n; if (X) F.wins.push({ n, x: d.s.x, y: d.s.y, age: 0 }); F.loose.push(...G.drop(bounty(d), d.s, a => A.radius(shape(d), a), d.hull.reach, clear)); }
    d.pause = D.PAUSE; const [a, b] = d.won, end = goal && Math.max(a, b) >= goal && a !== b; score();
    const who = F.watch && names()[won ? 0 : 1];
    tell(F.watch && (end || !(lost && won)) ? (end ? '{0} wins the duel' : '{0} wins the round').replace('{0}', end ? names()[a > b ? 0 : 1] : who) : end ? (a > b ? 'You win the duel' : 'The opponent wins the duel') : lost && won ? 'Both ships were destroyed' : won ? 'You win the round' : 'The opponent wins the round'); d.over = !!end;
  }
  function duelShot(q, d) {                                    // one tick of a shot of either ship
    const a = q.age ? tip(q) : [q.x, q.y]; q.age += 1 / C.TICK; if (q.age >= q.life) return false;
    const o = q.rival ? F : d, b = tip(q), h = rocks && C.hit(a, b, rockAt), f = !q.mine && A.struck(a, b, [...F.arms.filter(w => !!w.rival !== !!q.rival).map(W.body), ...(o.down ? [] : [...o.pods.map(P.body), shape(o)])], C.leastShot(q.damage).thick / 3);
    if (f && !(h && Math.hypot(h.x - a[0], h.y - a[1]) < f.far)) { if (f.body.arm) { flash(f, q.damage); f.body.arm.shield -= q.damage; } else if (f.body.pod) { flash(f, q.damage); if ((f.body.pod.shield -= q.damage * fac.damage) <= 0) breakPod(f.body.pod, o); } else { pierce(o, f, q.damage * fac.damage); if (q.rival) harm(q.damage, 0); else harm(0, q.damage); } stub(q); return false; }
    if (h) { stub(q); flash(h, q.damage); hurt(h.rock, q.damage); return false; }
    return true;
  }
  // the duel is decided: the opponent stays still, and your ship flies on, whole again if it was the loser
  function finish(d) {
    d.done = true; if (!F.down || F.watch) return; F.down = 0; F.shield = F.arm.full; F.gems = laden ? F.cargo : 0; F.s.energy = F.p.energy; F.safe = SAFE; for (const type in F.want) setPods(type, F.want[type]);
  }
  function duelTick() {                                        // the opponent, and what happens between the two
    const d = F.duel, s = d.s, me = { s, p: d.p, reach: d.hull.reach, share: life(d), gun: d.gun }, foe = { s: F.s, p: F.p, reach: F.hull.reach, share: life(F) };
    const still = d.wait > 0 || d.pause > 0; d.was = { x: s.x, y: s.y, r: s.r }; if (d.wait > 0 && --d.wait <= 0) tell('Go');
    if (d.pause > 0 && --d.pause <= 0) { if (d.over) { d.pause = 1e9; finish(d); duelBox(); shut(); $('duelBox').hidden = false; $('fDuel').setAttribute('aria-expanded', 'true'); } else { round(); return; } }
    d.u = still ? { aim: s.r, rcs: true } : D.pilot(d.brain, me, foe, F.tick, rocks ? rockAt : () => null);
    if (!d.down) { move(d, d.u); if (rocks) crash(d); if (d.u.fire) shoot(d); if (!still) throwOne(d, d, F); if (d.pods.length) escort(d, still ? [] : prey(F)); }
    if (d.reply && F.tick >= d.reply[1]) { if (!d.down) say(d.reply[0], d); d.reply = null; }
    leave(d, d.shots); C.swing(d.lean); d.flame += ((!d.down && (d.u.thrust || s.dash) ? 1 : 0) - d.flame) * .15;
    if (!still) { F.shield = Math.min(F.arm.full, F.shield + F.arm.back); d.shield = Math.min(d.arm.full, d.shield + d.arm.back); }
    D.count(F); D.count(d);
    if (!F.down && !d.down) {
      const h = D.clash(F, d);
      if (h) { h.a *= fac.damage; h.b *= fac.damage;                                                  // as at an asteroid: sparks and light along the whole side that touches; a ship whose shield cannot take the blow also burns there
        const wide = Math.max(1, Math.min(7, Math.round(h.face.length * .15))), some = () => h.face[Math.floor(Math.random() * h.face.length)];
        if (h.blow) { along(h.face, wide, Math.max(4, Math.min(90, h.a + h.b)) / Math.sqrt(wide)); pierce(F, some(), h.a); pierce(d, some(), h.b); } else if (h.grind && F.tick % 3 === 0) along(h.face, Math.ceil(wide / 2), 3);
        d.worn[0] += h.a; d.worn[1] += h.b;                     // (as at an asteroid, without the highlight of a hit)
      }
    }
    d.shots = d.shots.filter(q => duelShot(q, d));
  }

  // What the opponent does with the weapon that you have launched in this duel: a mine when you are behind it, the others when you are ahead. It gets nothing that you do not use, and an easy one leaves it
  // q: who holds the weapon (your ship holds it in F.auto when you only watch)
  function throwOne(q, d, foe) {
    if (!q.sling || level2 === 'easy' || foe.down || F.tick < q.armAt) return; const t = W.TYPES[q.sling], dx = foe.s.x - d.s.x, dy = foe.s.y - d.s.y, far = Math.hypot(dx, dy), off = Math.abs(C.wrap(Math.atan2(dy, dx) - d.s.r));
    if (!(t.still ? far < 15 && off > 2 : far < 40 && far > .6 * t.area && off < .3 && Math.random() < .03)) return; q.armAt = F.tick + C.TICK / t.rate; F.arms.push(Object.assign(W.make(q.sling, d.s, F.armId++), { rival: d !== F }));
  }
  /* ----- signals: short words over the ship, as in the game. In a duel the opponent answers some of them ----- */
  const talk = () => window.SignCore.TALK[F.duel ? 'sdc' : 'solo'], ANSWER = { Hello: 'Hello', 'Good game': 'Good game', Duel: 'Yes', Thanks: 'Yes', Wait: 'No', Win: 'No', Lose: 'Win', Leader: 'Me' };
  function say(k, o = F) {
    const S = window.SignCore, L = talk(); if (!L[k] || o.down) return false; const more = o.saidAt > F.tick - S.STAY * C.TICK && o.said.length < S.MOST; o.said = (more ? o.said : '') + k; o.saidAt = F.tick;
    const a = o === F && F.duel && S.keyOf(L, ANSWER[L[k]]); if (a) F.duel.reply = [a, F.tick + C.TICK * (.6 + .6 * Math.random())]; return true;
  }

  /* ----- pods ----- */
  // as many of this kind as asked for; there is no limit in a test flight. In a duel the opponent has the same ones
  function setPods(type, n) { F.want[type] = n = Math.max(0, Math.floor(n) || 0); for (const o of [F, F.duel]) if (o && (o === F || !o.down)) staff(o, type); podBox(); if (n) StudioPods.load(run); }
  function staff(o, only) {
    for (const type in P.TYPES) {
      if (only && only !== type) continue; const n = F.want[type], own = o.pods.filter(p => p.type === type);
      if (own.length > n) { const gone = new Set(own.slice(n)); o.pods = o.pods.filter(p => !gone.has(p)); }
      const s = o.s; for (let k = own.length; k < n; k++) { const p = P.make(type, s), to = P.place(p, k, n, s, o.hull.reach, F.tick, null); p.x += (to.x - p.x) * .3; p.y += (to.y - p.y) * .3; o.pods.push(p); }
    }
  }
  function podBox() { document.querySelectorAll('#podBox input').forEach(i => { if (i !== document.activeElement) i.value = F.pods.filter(p => p.type === i.dataset.pod).length; }); $('podClear').disabled = !F.pods.length; }
  const prey = o => (o.down ? [] : [{ x: o.s.x, y: o.s.y, vx: o.s.vx, vy: o.s.vy, hull: o.hull, s: { scale: 1 } }]);        // a ship as the pods see it
  function escort(o, foes, ready = true) {                     // one tick of all pods of the ship o
    const s = o.s, size = o.hull.reach, see = P.nearest(foes, s, size, P.SEE), near = P.nearest(foes, s, size, P.GUARD), n = { attack: 0, defense: 0, mining: 0 }, k = { ...n }; for (const p of o.pods) n[p.type]++;
    for (const p of o.pods) P.step(p, k[p.type]++, n[p.type], s, size, F.tick, p.type === 'defense' ? near : see);
    for (const type of ['attack', 'mining']) for (const q of P.volley(o.pods.filter(p => p.type === type), see, ready && o.u.fire, F.tick, o.clocks[type])) { if (o !== F) q.rival = true; F.podShots.push(q); }
  }
  function breakPod(p, o = F) { o.pods.splice(o.pods.indexOf(p), 1); F.sparks.push(...C.explosion({ x: p.x, y: p.y, r: 1.2 })); glow({ x: p.x, y: p.y, out: 0 }, 1.5); podBox(); }
  /* ----- rockets, missiles, torpedoes and mines ----- */
  let arm = 'rocket';                                          // the chosen weapon; there is no limit to their number in a test flight
  function setArm(type) { arm = type; if (F && F.auto) F.auto.sling = F.duel.sling = type; armBox(); }       // (in a duel that you watch both ships get it)
  const nextArm = (by = 1) => setArm(W.KINDS[(W.KINDS.indexOf(arm) + by + W.KINDS.length) % W.KINDS.length]);
  function armBox() { document.querySelectorAll('#armBox [data-arm]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.arm === arm))); $('fArm').textContent = $('tArm').textContent = W.TYPES[arm].name; $('armClear').disabled = !F || !F.arms.length; }
  function armModels() { StudioArms.load(run); }
  const squeeze = on => { if (F) { F.u.launch = on; if (on) F.tap = true; } };          // (a tap may be over before the next tick: it counts all the same)
  function launch() {                                          // as in the game one weapon holds up all of them until it is loaded again
    if (F.tick < F.armAt) return; F.armWait = C.TICK / W.TYPES[arm].rate; F.armAt = F.tick + F.armWait;
    F.arms.push(W.make(arm, F.s, F.armId++)); if (F.duel) F.duel.sling = arm; if (F.arms.length > W.MOST) F.arms.shift(); if (F.arms.length === 1) { armModels(); armBox(); }
  }
  const aim = o => (o.down ? [] : [{ ...shape(o), vx: o.s.vx, vy: o.s.vy, ship: o }]), targets = w => (w.rival ? F.duel ? aim(F) : [] : F.duel ? aim(F.duel) : F.foes.map(a => ({ ...A.body(a), vx: a.vx, vy: a.vy })));
  function weapons() {                                         // one tick of all that are out. Your own weapons pass through your ship and do not hurt it (an estimate)
    F.arms = F.arms.filter(w => {
      const foes = targets(w); W.step(w, foes); const h = W.contact(w, foes, rocks ? rockAt : null); if (!h && !W.spent(w)) return true;
      if (h) { w.x = h.x; w.y = h.y; } blast(w, foes); return false;
    });
    if (!F.arms.length) armBox();
  }
  function blast(w, foes) {
    const t = w.t;
    if (rocks) for (let i = Math.floor((w.x - t.area) / 10); i <= Math.floor((w.x + t.area) / 10); i++) for (let j = Math.floor((w.y - t.area) / 10); j <= Math.floor((w.y + t.area) / 10); j++) { const r = rockAt(i, j), v = r && W.harm(t, Math.hypot(r.x - w.x, r.y - w.y) - r.r); if (v) hurt(r, v); }
    for (const f of foes) {
      const v = W.harm(t, W.gap(w, f)), a = Math.atan2(f.y - w.y, f.x - w.x), it = f.alien || f.ship.s; if (v < .5) continue;
      const p = W.push(v, f.alien ? it.s.mass : f.ship.p.mass); it.vx += p * Math.cos(a); it.vy += p * Math.sin(a);
      if (!f.alien) harm(f.ship === F ? v : 0, f.ship === F ? 0 : v); else if (A.wound(it, v * fac.damage)) destroy(it);
    }
    F.sparks.push(...C.explosion({ x: w.x, y: w.y, r: W.fire(t) })); glow({ x: w.x, y: w.y, out: 0 }, 5);
  }
  // damage to the ship o: its shield takes it, and what the shield cannot take costs gems, which fall out around the ship
  function wound(o, damage) {
    const full = o.shield > 0, w = G.hit(o, damage); o.owed += w.lost; if (X && o === F && !F.watch && full && o.shield <= 0 && !w.dead && !(F.tick - F.warned <= 5 * C.TICK)) { F.warned = F.tick; tell('Warning: shield disabled', 'warn'); } if (w.dead) spill(o, true); return w;
  }
  const clear = (x, y) => {                                    // whether a gem can lie there: not inside an asteroid
    if (!rocks) return true; const i = Math.floor(x / 10), j = Math.floor(y / 10);
    for (let k = -1; k < 2; k++) for (let l = -1; l < 2; l++) { const r = rockAt(i + k, j + l); if (r && Math.hypot(r.x - x, r.y - y) < r.r + .5) return false; } return true;
  };
  function spill(o, all) {                                     // the gems that o lost: in small groups, so that a steady leak does not become a swarm of crumbs
    if (o.owed < 1 || !all && F.tick % G.BEAT) return; const n = all ? Math.round(o.owed) : Math.floor(o.owed), me = shape(o); o.owed = all ? 0 : o.owed - n;
    const L = G.drop(n, o.s, a => A.radius(me, a), me.reach, clear); for (const g of L) g.from = o; F.loose.push(...L);
  }
  function gemTick() {                                         // gems leave the ships, lie around and are picked up by the ship that touches them
    const ships = [F, F.duel].filter(o => o && !o.down); for (const o of ships) spill(o);
    for (const o of [F, F.duel]) if (o) { const me = shape(o); o.touch = (x, y, r) => { const dx = x - o.s.x, dy = y - o.s.y, d = Math.hypot(dx, dy); return d < me.reach + r + G.GRAB && d < A.radius(me, Math.atan2(dy, dx)) + r + G.GRAB; }; }
    F.notes = F.notes.filter(n => ++n.age < G.NOTE); if (F.loose.length) F.loose = G.step(F.loose, ships, (g, x, y, o) => { o.score += g.value; F.notes.push({ n: g.value, x: x - F.cam.x, y: y - F.cam.y, age: 0 }); });        // the number stays where it came up in the view
  }
  const load = () => { for (const o of [F, F.duel]) if (o) { o.gems = laden ? o.cargo : 0; o.owed = 0; } };
  function suffer(damage, quiet) {                             // damage to the ship itself; quiet: without the highlight
    if (F.duel) { harm(damage, 0); return; }
    if (!open() || !(damage > 0)) return; if (!quiet) damage *= fac.damage; const w = wound(F, damage); if (!w.dead) { if (w.soaked === 1 && !quiet) F.glint = C.GLINT; return; }
    F.lost++; F.pods.slice().forEach(p => breakPod(p)); mourn(F); F.down = GONE; F.glint = 0; F.queue = []; Object.assign(F.s, { vx: 0, vy: 0, dash: false }); tally();
    F.sparks.push(...C.explosion({ x: F.s.x, y: F.s.y, r: Math.max(1.5, Math.min(7, F.hull.reach)) })); glow({ x: F.s.x, y: F.s.y, out: 0 }, 5); tell('Your ship was destroyed; it is back in 3 seconds');
  }
  function mend() {                                            // the shield comes back, and so does a destroyed ship (in a duel duelTick() and round() do this)
    if (F.down) { if (--F.down === 0) { F.shield = F.arm.full; F.gems = laden ? F.cargo : 0; F.s.energy = F.p.energy; F.safe = SAFE; for (const type in F.want) setPods(type, F.want[type]); } } else F.shield = Math.min(F.arm.full, F.shield + F.arm.back);
    if (F.safe > 0) { F.safe--; if (F.u.fire && F.safe < SAFE - C.TICK / 2) F.safe = 0; }        // as in a match, who fires gives up the protection
  }
  const tally = () => { $('fFoes').textContent = F.foes.length; $('fKills').textContent = F.kills; $('fLost').textContent = F.lost; $('alienClear').disabled = !F.foes.length; };
  function battle() {
    const s = F.s, t = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, on: open(), reach: F.hull.reach };
    for (const a of F.foes.slice()) {
      const young = A.step(a, t, F.foes); if (young && F.young) A.ring(young.length, a.x, a.y, .8 * A.size(a)).forEach(([x, y], k) => put(F.young, young[k][1], x, y, true)), tally();
      F.bolts.push(...A.shoot(a, t));
      if (rocks) { const R = .6 * A.size(a) + 5; for (let i = Math.floor((a.x - R) / 10); i <= Math.floor((a.x + R) / 10); i++) for (let j = Math.floor((a.y - R) / 10); j <= Math.floor((a.y + R) / 10); j++) { const r = rockAt(i, j), d = r && A.graze(a, r); if (d) hurt(r, d); } }
      if (F.down) continue;
      const h = A.ram(shape(F), s, F.p.mass, a); if (!h || !h.alien) continue;
      flash(h, Math.min(90, h.alien)); suffer(h.ship); if (A.wound(a, h.alien * fac.damage)) destroy(a);
    }
    F.bolts = F.bolts.filter(q => {
      const a = q.age ? tip(q) : [q.x, q.y]; q.age += 1 / C.TICK; if (q.age >= q.life) return false;
      const b = tip(q), h = rocks && C.hit(a, b, rockAt), f = A.struck(a, b, F.down ? F.arms.map(W.body) : [...F.pods.map(P.body), ...F.arms.map(W.body), ...(open() ? [shape(F)] : [])], C.leastShot(q.damage).thick / 3);
      if (f && !(h && Math.hypot(h.x - a[0], h.y - a[1]) < f.far)) { const p = f.body.pod; if (f.body.arm || p) flash(f, q.damage); else pierce(F, f, q.damage * fac.damage); if (f.body.arm) f.body.arm.shield -= q.damage; else if (!p) suffer(q.damage); else if ((p.shield -= q.damage * fac.damage) <= 0) breakPod(p); stub(q, q.hue); return false; }
      if (h) { stub(q, q.hue); flash(h, q.damage); hurt(h.rock, q.damage); return false; }
      return true;
    });
  }
  function flash(h, damage) {                                  // sparks and light on an asteroid
    F.sparks.push(...C.sparks(h, damage)); glow(h, C.power(damage));
  }
  // a shot hits the ship o at h: a shield that can take it only lights up (see GLINT), else the shot explodes on the hull
  function pierce(o, h, damage) { if (o.shield > damage) return; F.sparks.push(...C.burn(h, damage)); glow(h, Math.max(C.power(damage), Math.min(5, damage / 10))); }
  function glow(h, p) {
    // the light sits just above the rock. Hits close together share one, so a fast gun keeps it burning; only the 8 brightest are kept (the shader knows no more)
    const l = F.lights.find(l => Math.hypot(l.x - h.x, l.y - h.y) < 2.5);
    if (l) { l.x = h.x; l.y = h.y; l.out = h.out; l.power = Math.min(5, Math.max(p, l.power + .3 * p)); } else F.lights.push({ x: h.x, y: h.y, out: h.out, power: p });
    if (F.lights.length > 8) F.lights = F.lights.sort((a, b) => b.power - a.power).slice(0, 8);
  }
  // the ship against the asteroids around it: sparks and light along the whole side that touches
  function along(face, n, damage) { for (let i = 0; i < n; i++) flash(face[Math.floor((i + Math.random()) * face.length / n)], damage); }
  function crash(o) {
    const { s, u, p } = o, R = o.hull.reach, a = v => Math.floor((v - R) / 10), b = v => Math.floor((v + R) / 10), way = u.thrust || s.dash ? 1 : u.back ? -1 : 0;
    const by = F.duel && o.on > 0 && (o === F ? F.duel : F), shove = by && (by.u.thrust || by.s.dash);      // the other ship of a duel, when it pushes this one against the rock
    for (let i = a(s.x); i <= b(s.x); i++) for (let j = a(s.y); j <= b(s.y); j++) {
      const r = rockAt(i, j); if (!r) continue; const w = F.hurt.get(r.key), h = C.bump(o.hull, s, p.mass, r, !fac.rocks ? 0 : w ? w.hp / (C.health(r.r) * fac.rocks) : 1); if (!h) continue;
      const t = o.contacts.get(r.key) || { last: -99, hit: -99 }, fresh = F.tick - t.last > 6, press = way !== 0 && way * (Math.cos(s.r) * h.ox + Math.sin(s.r) * h.oy) < .15 || shove && Math.cos(by.s.r) * h.ox + Math.sin(by.s.r) * h.oy < -.15, v = Math.hypot(s.vx, s.vy), wide = Math.max(1, Math.min(7, Math.round(h.face.length * .3)));
      t.last = F.tick; o.contacts.set(r.key, t); let damage = 0;
      if (fresh && (press || h.speed > .06) || press && F.tick - t.hit >= C.BEAT) { t.hit = F.tick; damage = C.strike(h, s, p.mass, s.dash ? p.dash.speed : p.speed, press); along(h.face, wide, Math.min(90, damage) / Math.sqrt(wide)); }
      if (press || v > .05) { damage += C.grindDamage(h); if (h.grind > .1 && F.tick % 3 === 0) along(h.face, Math.ceil(wide / 2), 1 + 4 * h.grind); }
      if (damage) { const took = hurt(r, damage); if (F.duel) F.duel.worn[o === F ? 0 : 1] += took; else suffer(took, true); if (o.down) return; }       // ramming costs the ship as much shield as it takes from the rock, without the highlight of a hit
    }
    if (F.tick % 60 === 0) o.contacts.forEach((t, k) => { if (F.tick - t.last > 60) o.contacts.delete(k); });
  }
  // the guns of a ship: which of them fire now, with their recoil; the bullets of a burst leave one after the other, all in the direction the ship had at the first
  function shoot(o) {
    const s = o.s;
    for (const q of C.trigger(o.guns, s, F.tick, up)) q.v.shots.forEach((b, j) => o.queue.push({ q, j, from: { r: s.r, vx: s.vx, vy: s.vy }, at: F.tick + Math.round(b.delay * C.TICK) })), o.kicks.push(q.g);
  }
  function leave(o, out) {
    o.queue = o.queue.filter(b => { if (b.at > F.tick) return true; const q = C.shot(b.q.g, b.q.v, b.j, { ...o.s, ...b.from }, o.model.unit, up); if (o !== F) q.rival = true; out.push(q); return false; });
    for (const g of o.kicks.splice(0)) C.kickLean(o.lean, g, C.recoil(g, o.s));
  }
  const HIGH = 70, halfView = zoom => HIGH * Math.tan(Math.min(2.6, Math.PI / 8 * zoom));       // the camera's height, and half the height of what it sees, in map units
  // half the height of the view now; an upright screen shows more, so that enough is seen to the left and right
  const halfNow = () => { const cv = viewer.canvas; return halfView(F.cam.zoom) * Math.min(1.7, Math.max(1, .8 * cv.clientHeight / Math.max(1, cv.clientWidth))); };
  function move(o, u) { const { s, p } = o, { vx, vy } = s; C.step(p, s, u); C.rub(p, s, vx, vy, fac.friction); }
  function tick() {
    const { s, p } = F, d = F.auto && F.duel; F.tick++; F.was = { x: s.x, y: s.y, r: s.r, cx: F.cam.x, cy: F.cam.y };
    if (d) F.u = d.wait > 0 || d.pause > 0 || F.down ? { aim: s.r, rcs: true } : D.pilot(F.auto.brain, { s, p, reach: F.hull.reach, share: life(F), gun: F.auto.gun }, { s: d.s, p: d.p, reach: d.hull.reach, share: life(d) }, F.tick, rocks ? rockAt : () => null);
    const u = F.u; if (d) { F.turn = 0; F.at = null; } if (F.turn) u.aim = s.r + F.turn * Math.PI / 2;
    else if (F.at) { const h = halfNow(), a = C.headingTo(F.at.x * h, F.at.y * h, s.x - F.cam.x, s.y - F.cam.y); if (a != null) u.aim = a; }
    const free = !F.down && !(F.duel && (F.duel.wait > 0 || F.duel.pause > 0 && !F.duel.done));
    if (!F.down) { move(F, free && !(d && d.done) ? u : { aim: s.r, rcs: true }); if (rocks) crash(F); }
    if (u.fire && free && !F.down) shoot(F);
    if (d) { if (free && !F.down) throwOne(F.auto, F, d); } else if ((u.launch || F.tap) && free && !F.down) launch(); F.tap = false;
    leave(F, F.shots);
    C.swing(F.lean); if (F.duel) duelTick(); if (!F) return; if (F.pods.length && !F.down) escort(F, F.duel ? (free ? prey(F.duel) : []) : F.foes, free); F.rips = F.rips.filter(r => ++r.age < 5 * C.TICK); F.wins = F.wins.filter(q => ++q.age < 2 * C.TICK); if (!F.duel) mend(); if (F.fight) battle(); if (F.arms.length) weapons();
    gemTick(); F.podShots = F.podShots.filter(fly);
    if (F.tick % 60 === 0) F.hurt.forEach((w, k) => { if (w.back && w.back < F.tick) F.hurt.delete(k); });
    F.shots = F.shots.filter(fly); if (F.duel) settle(); if (F.shots.length > 1500) F.shots.splice(0, F.shots.length - 1500);
    for (const o of [F, F.duel]) if (o) { C.glint(o, calm.matches); const left = F.duel ? F.duel.wait : F.safe; if (left > 0) o.lit = C.guard(left, calm.matches); }
    for (const q of F.sparks) q.age += 1 / C.TICK;
    F.sparks = F.sparks.filter(q => q.age < q.life); if (F.sparks.length > 1500) F.sparks.splice(0, F.sparks.length - 1500);
    for (const l of F.lights) l.power *= .9;
    F.lights = F.lights.filter(l => l.power > .02); F.stubs = F.stubs.filter(q => --q.left > 0);
    F.flame += ((free && (u.thrust || s.dash) ? 1 : 0) - F.flame) * .15;
    if (X && X.cam.on) return; if (F.auto) { const e = F.duel.s, cv = viewer.canvas, w = cv.clientWidth / Math.max(1, cv.clientHeight), need = Math.max(Math.abs(e.y - s.y), Math.abs(e.x - s.x) / w) / 2 + 12, far = HIGH * Math.min(1.7, Math.max(1, .8 / w)); F.cam.x += ((s.x + e.x) / 2 - F.cam.x) * .06; F.cam.y += ((s.y + e.y) / 2 - F.cam.y) * .06; F.cam.pace = 0; F.cam.zoom += (Math.min(3, Math.max(.8 * F.zoomTo, Math.min(2.4 * F.zoomTo, Math.atan(need / far) / (Math.PI / 8))) * (X ? X.cam.scale : 1)) - F.cam.zoom) * .03; return; }       // both ships stay in the picture
    const c = C.follow(F.cam, s); c.zoom += (F.zoomTo - c.zoom) * .005;
  }
  function scene(t) {
    // the picture falls between two ticks: everything is drawn where it was at that moment, so it moves evenly on every screen
    const m = F.mix, o = F.was || { x: F.s.x, y: F.s.y, r: F.s.r, cx: F.cam.x, cy: F.cam.y }, mid = (a, b) => a + (b - a) * m, late = (1 - m) / C.TICK, then = q => ({ ...q, age: Math.max(0, q.age - late) });
    const s = { x: mid(o.x, F.s.x), y: mid(o.y, F.s.y), r: o.r + C.wrap(F.s.r - o.r) * m }, cam = X && X.cam.on ? { ...F.cam } : { x: mid(o.cx, F.cam.x), y: mid(o.cy, F.cam.y), zoom: F.cam.zoom }, cv = viewer.canvas, high = HIGH, half = halfNow(), wide = half * cv.clientWidth / Math.max(1, cv.clientHeight);
    const items = F.down ? [] : [{ model: F.model, x: s.x, y: s.y, r: s.r, k: F.model.unit, lean: F.lean, lit: F.lit, flame: F.flame * (.92 + .08 * Math.random()) }], lines = [], dots = [];
    if (F.other) items.push(F.other);
    const d = F.duel, e = d && (d.was || d.s), bars = [];
    if (d && !d.down) { const x = mid(e.x, d.s.x), y = mid(e.y, d.s.y); items.push({ model: d.model, x, y, r: e.r + C.wrap(d.s.r - e.r) * m, k: d.model.unit, lean: d.lean, lit: d.lit, flame: d.flame * (.92 + .08 * Math.random()), rival: true }); bars.push({ x, y, wide: Math.max(1.6, d.hull.reach), hue: 0, shield: d.shield / d.arm.full, gems: d.gems / d.cargo }); }
    for (const w of [F, d]) if (w && !w.down) for (const p of w.pods) items.push({ model: StudioPods.model(p.type), x: p.x - p.vx * (1 - m), y: p.y - p.vy * (1 - m), z: p.z, r: p.r, k: StudioPods.model(p.type).unit, rival: w !== F });
    for (const w of F.arms) {
      const model = StudioArms.model(w.type), still = w.t.still, o = { model, x: w.x - w.vx * (1 - m), y: w.y - w.vy * (1 - m), z: still ? -w.t.wide : -1, r: w.r, k: Math.max(.001, model.unit * W.grown(w)), rival: !!w.rival };
      if (still) { const q = W.rock(w); Object.assign(o, { r: q.r, lean: q.lean }); } else Object.assign(o, { roll: 2 * Math.PI * w.age / 180, flame: .9 + .1 * Math.random() }); items.push(o);
    }
    const span = (c, r, q) => [Math.floor((c - r) / q), Math.floor((c + r) / q)];
    const [x0, x1] = span(cam.x, wide + 6, 10), [y0, y1] = span(cam.y, half + 6, 10);
    if (rocks) for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const r = rockAt(i, j); if (r) items.push({ model: boulders[r.id % 4], x: r.x, y: r.y, r: r.id, k: r.r, spin: r.id + t / 9000, rock: true }); }
    for (let i = x0; i <= x1 + 1; i++) lines.push([i * 10, (y0 - 1) * 10, i * 10, (y1 + 2) * 10, i % 5 ? .045 : .1]);
    for (let j = y0; j <= y1 + 1; j++) lines.push([(x0 - 1) * 10, j * 10, (x1 + 2) * 10, j * 10, j % 5 ? .045 : .1]);
    for (const [z, q, a] of [[-60, 16, .7], [-150, 22, .4]]) {
      const m = 1 - z / high, [a0, a1] = span(cam.x, wide * m, q), [b0, b1] = span(cam.y, half * m, q);
      for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) { const h = Math.abs(Math.sin(i * 12.99 + j * 78.23 + z)) * 43758.5 % 1, h2 = h * 97 % 1; dots.push([(i + h) * q, (j + h2) * q, z, 1 + 1.4 * h2, a * (.4 + .6 * h)]); }
    }
    const ten = q => { const [x, y] = C.shotAt(q), [hx, hy] = tip(q); return [hx, hy, q.z, x, y, q.z, C.fade(q.speed, q.age, q.life) * q.dim, q.size, q.seed, q.age / q.life]; };
    const near = tone => F.stubs.filter(q => q.tone === tone).flatMap(q => { const w = C.stubAt(q, 1 - m); return [w.x + Math.cos(w.a) * q.body, w.y + Math.sin(w.a) * q.body, q.z, w.x, w.y, q.z, w.fade, q.size, q.seed, 0]; });
    const shots = [...F.shots.map(then).flatMap(ten), ...near('own')], bolts = new Map();        // the shots of the aliens, by colour
    for (const q of F.bolts.map(then)) { if (!bolts.has(q.hue)) bolts.set(q.hue, []); bolts.get(q.hue).push(...ten(q)); }
    for (const tone of new Set(F.stubs.map(q => q.tone))) if (typeof tone === 'number') bolts.set(tone, [...(bolts.get(tone) || []), ...near(tone)]);
    if (d) { const L = [...d.shots.map(then).flatMap(ten), ...near('rival')]; if (L.length) bolts.set('rival', L); }
    const small = [...F.podShots.filter(q => !q.rival).map(then).flatMap(ten), ...near('pods')], its = [...F.podShots.filter(q => q.rival).map(then).flatMap(ten), ...near('theirs')]; if (its.length) bolts.set((viewer.hue() + 170) % 360, its);
    const foes = F.foes.map(a => ({ kit: a.kit, x: a.x - a.vx * (1 - m), y: a.y - a.vy * (1 - m), z: -1, r: A.heading(a), k: Math.max(.001, a.s.scale * A.grown(a)), lean: a.lean, roll: a.roll, hue: a.s.hue, glow: Math.max(0, a.shield / a.s.shield), wide: Math.max(1.2, A.size(a)) }));
    const sparks = [];                                          // x, y, z, radius, red, green, blue: added light
    for (const l of F.lights) { const e = l.power, b = Math.min(1, e); sparks.push(l.x, l.y, 1, 2.5 + 1.5 * e, .3 * b, .115 * b, .02 * b, l.x, l.y, 1.5, .5 + .35 * e, b, .7 * b, .3 * b); }
    for (const q of F.sparks.map(then)) { const h = 1 - q.age / q.life, [x, y, z] = C.sparkAt(q); sparks.push(x, y, z, q.size * (.5 + .5 * h), Math.min(1, 2 * h), .95 * Math.pow(h, 1.2), .55 * h * h * h); }      // white-yellow, then orange, then a dying red
    for (const a of [...foes, ...bars]) {                                    // an alien outside the view: a spot of its colour at the edge
      const dx = a.x - cam.x, dy = a.y - cam.y, f = Math.max(Math.abs(dx) / (wide - 1), Math.abs(dy) / (half - 1)); if (f <= 1 + a.wide / half) continue;
      const w = k => Math.max(.06, Math.min(1, Math.abs(((a.hue / 60 + k) % 6) - 3) - 1)); sparks.push(cam.x + dx / f, cam.y + dy / f, 0, 1.1, w(0), w(4), w(2));
    }
    const gems = F.loose.map(g => { const [x, y] = G.at(g, 1 - m); const o = G.out(g, 1 - m); return { x, y, z: -1 - 2 * (1 - o), k: G.size(g) * (.3 + .7 * o), out: o, seed: g.seed, turn: t / 1600 + 6.3 * g.seed }; });
    return { x: cam.x, y: cam.y, half, high, gems, notes: F.notes.map(q => ({ n: q.n, x: cam.x + q.x, y: cam.y + q.y, ...G.note(q.age - 1 + m) })), items, foes, bolts: [...bolts], signs: X ? X.draw(F, { cam, half, m, s, foe: bars[0] || null, names: F.watch && d ? names() : null }) : [], bars: X ? [] : bars, rivalUnit: d ? d.model.unit : 1, small, shots, shotUnit: F.model.unit, sparks, lights: F.lights.map(l => [l.x + .8 * Math.cos(l.out), l.y + .8 * Math.sin(l.out), 2.5, l.power]), lines, dots };
  }
  function hud(t) {
    if (t - F.hud < 100) return; F.hud = t; offer(); const { s, p } = F, v = Math.hypot(s.vx, s.vy);
    $('fShield').textContent = two(F.shield); $('fShBar').style.width = 100 * F.shield / F.arm.full + '%';
    $('fGems').textContent = Math.floor(F.gems) + ' / ' + F.cargo; $('fGemBar').style.width = 100 * F.gems / F.cargo + '%';
    $('fNow').textContent = two(v * C.TICK); $('fEn').textContent = two(s.energy);
    const left = Math.max(0, F.armAt - F.tick); $('fArmWait').textContent = left ? (left / C.TICK).toFixed(1) : 'Ready'; $('fArmBar').style.width = 100 - 100 * left / (F.armWait || 1) + '%';
    // as in the game, the energy bar is bright when the main shot (a pulse, or a dash) can go off and dull while it cannot
    const d = p.dash, ready = d && !F.guns.length ? s.energy >= d.start && s.wait <= 0 && !s.dash : C.pulse(F.guns, s, F.tick, up);
    $('fEnBar').className = ready === null ? '' : ready ? 'ready' : 'wait'; $('fPulse').textContent = ready ? 'Ready' : 'Charging'; if (X) X.figures(ready);
    $('fNowBar').style.width = Math.min(100, 100 * v / Math.max(1e-6, p.speed, p.dash ? p.dash.burst : 0)) + '%'; $('fEnBar').style.width = Math.min(100, 100 * s.energy / Math.max(1e-6, p.energy)) + '%';
  }
  function advance(t) {                                         // as many ticks as time has passed (at most a tenth of a second: a page that was away does not catch up)
    if (F.paused) { F.last = t; return; }
    F.rest += Math.min(.1, F.last ? (t - F.last) / 1000 : 0) * C.TICK * (F.rate || 1); F.last = t;
    while (F.rest >= 1) { F.rest--; tick(); }
    F.mix = F.rest;
  }
  function frame(t) {
    if (!F) return; F.raf = requestAnimationFrame(frame);
    if (!viewer.canvas.clientWidth) { F.last = 0; return; }       // another tab of a narrow screen is shown: the flight waits
    if (X) X.cam.step(F.last ? (t - F.last) / 1000 : 0); advance(t); viewer.drawStage(scene(t)); hud(t);
  }

  /* ----- steering: the mouse and keys of the game ----- */
  // where the pointer is, from the middle of the view, in halves of its height; tick() turns the ship towards it
  const aimAt = e => { const r = viewer.rect(), h = Math.max(1, r.height / 2); F.at = { x: (e.clientX - r.left - r.width / 2) / h, y: (r.top + r.height / 2 - e.clientY) / h }; F.turn = 0; };
  const release = () => { if (F) { Object.assign(F.u, { thrust: false, back: false, fire: false, launch: false }); F.turn = 0; F.touch = null; centre(); } };
  // The steering circle of touch screens. It gives a direction, not a place in the view: the ship turns there and keeps the heading when the thumb lifts. The inner part only turns; past the ring the ship also thrusts.
  const centre = () => { F.stick = null; $('tKnob').style.transform = ''; $('tStick').classList.remove('on', 'go'); };
  const steer = e => {
    const r = $('tStick').getBoundingClientRect(), v = C.stick(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY, r.width / 2, F.u.thrust);
    $('tKnob').style.transform = `translate(${v.x}px, ${-v.y}px)`; $('tStick').classList.toggle('go', v.thrust);
    F.at = null; F.turn = 0; F.u.thrust = v.thrust; if (v.aim != null) F.u.aim = v.aim;
  };
  const setRcs = () => { F.u.rcs = !F.u.rcs; marks(); };
  // Mouse buttons as in the game: left fires, right thrusts. A second button pressed while the first is down only shows up as a move, so what counts is which buttons changed.
  const buttons = e => { const b = e.buttons, was = F.buttons || 0; F.buttons = b; if ((b ^ was) & 1) F.u.fire = !!(b & 1); if ((b ^ was) & 2) F.u.thrust = !!(b & 2); };
  function bind() {
    const box = viewer.canvas.parentElement, own = e => F && e.target === viewer.canvas, eat = e => { e.preventDefault(); e.stopPropagation(); };
    const on = (type, f) => box.addEventListener(type, e => { if (own(e)) { eat(e); f(e); } }, { capture: true, passive: false });
    on('pointerdown', e => {
      viewer.canvas.focus({ preventScroll: true }); try { viewer.canvas.setPointerCapture(e.pointerId); } catch (er) {} if (X && F.watch) { X.cam.down(e); return; } if (e.pointerType !== 'touch' || !circle()) aimAt(e);
      if (e.pointerType === 'touch') { if ($('flightHud').classList.contains('small')) shut(); if (F.touch == null && !circle()) { F.touch = e.pointerId; F.u.thrust = true; } } else buttons(e);
    });
    on('pointermove', e => { if (X && F.watch) { X.cam.move(e); return; } if (e.pointerType !== 'touch') { aimAt(e); buttons(e); } else if (e.pointerId === F.touch) aimAt(e); });
    const circle = () => $('tStick').getClientRects().length > 0;                                            // where the steering circle is shown, a finger on the view does not steer
    const lift = e => { if (X && F.watch) { X.cam.up(e); return; } if (e.pointerType !== 'touch') buttons(e); else if (e.pointerId === F.touch) { F.touch = null; F.u.thrust = false; } };
    on('pointerup', lift); on('pointercancel', lift);
    for (const t of ['contextmenu', 'dblclick', 'click', 'auxclick']) on(t, () => {});
    on('wheel', e => { if (X && F.watch) { X.cam.wheel(e); return; } F.roll += e.deltaY * (e.deltaMode ? 33 : 1); if (Math.abs(F.roll) >= 90) { nextArm(Math.sign(F.roll)); F.roll = 0; } });       // (a touchpad sends many small steps)
    addEventListener('blur', release);
    const typing = t => t && (t.tagName === 'INPUT' && t.type !== 'checkbox' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.closest && t.closest('dialog, .menu')));
    const HELD = { ArrowUp: ['thrust'], ArrowDown: ['back'], ' ': ['fire'] }, TURN = { ArrowLeft: 1, ArrowRight: -1 };
    document.addEventListener('keydown', e => {
      if (!F || typing(e.target) || (document.querySelector('dialog[open]'))) return;
      if (e.key === 'Control') { if (!e.repeat) setRcs(); return; }
      const digit = !X && /^Digit([1-5])$/.exec(e.code), command = e.ctrlKey || e.metaKey;                              // the weapons as in the game: Alt launches, Shift takes the next; E too (without the upgrades of flight-hud.js also the digits)
      if (X && !command && !e.altKey && X.key(e)) { eat(e); return; }
      if (!command && (e.key === 'Alt' || e.code === 'KeyE')) { if (!e.repeat) squeeze(true); eat(e); return; }
      if (!command && (e.key === 'Shift' || digit)) { if (!e.repeat) { if (digit) setArm(W.KINDS[digit[1] - 1]); else nextArm(); } eat(e); return; }
      if ((command || e.altKey) && !HELD[e.key] && !TURN[e.key]) return;                                   // Ctrl+S, Ctrl+Z ... work as always
      if (HELD[e.key]) F.u[HELD[e.key][0]] = true; else if (TURN[e.key]) { F.turn = TURN[e.key]; F.at = null; } else if (e.key === 'Escape' || e.key.toLowerCase() === 'v') { if (!e.repeat) stop(); } else if (e.key === 'Tab') return;
      if ((e.code === 'Digit9' || e.code === 'Digit0') && !e.repeat) grow(e.code === 'Digit0' ? 1 : 0);         // the keys of the game for the two ship upgrades
      eat(e);                                                                                                   // the letters of the editor (G, X ...) must not change the ship during a flight
    }, true);
    document.addEventListener('keyup', e => {
      if (!F) return;
      if (e.key === 'Alt' || e.code === 'KeyE') { squeeze(false); eat(e); } else if (HELD[e.key]) F.u[HELD[e.key][0]] = false; else if (TURN[e.key] === F.turn && F.turn) { F.turn = 0; F.u.aim = F.s.r; }
    }, true);
    const hold = (id, on2, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); on2(); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, off); };
    const st = $('tStick'), letGo = e => { if (F && e.pointerId === F.stick) { F.u.thrust = false; centre(); } };
    st.addEventListener('pointerdown', e => { e.preventDefault(); if (!F || F.stick != null) return; if ($('flightHud').classList.contains('small')) shut(); st.setPointerCapture(e.pointerId); F.stick = e.pointerId; st.classList.add('on'); steer(e); });
    st.addEventListener('pointermove', e => { if (F && e.pointerId === F.stick) steer(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) st.addEventListener(t, letGo);
    hold('tFire', () => { F.u.fire = true; }, () => { if (F) F.u.fire = false; });
    hold('tArm', () => squeeze(true), () => squeeze(false));
    $('tRcs').onclick = setRcs;
    document.querySelectorAll('#flightHud [data-up]').forEach(b => { b.onclick = () => { up = +b.dataset.up; steps = null; read(); F.s.energy = F.p.energy; marks(); if (F.duel) duel(); }; });
    $('fMode').onchange = () => { mod = +$('fMode').value; read(); if (F.duel) duel(); viewer.canvas.focus({ preventScroll: true }); };
    $('fRocks').onchange = () => { rocks = $('fRocks').checked; viewer.canvas.focus({ preventScroll: true }); };
    $('fFull').onchange = () => { laden = $('fFull').checked; load(); marks(); viewer.canvas.focus({ preventScroll: true }); };
    const list = $('alienType'), level = $('alienLevel'), done = () => viewer.canvas.focus({ preventScroll: true });
    for (const code in A.TYPES) list.add(new Option(A.TYPES[code].name, code));
    const fill = () => { level.replaceChildren(...Array.from({ length: A.levels(+list.value) }, (_, k) => { const s = A.stats(+list.value, k + 1); return new Option(A.colour(s.hue) + ' · shield ' + s.shield, k + 1); })); };
    fill(); list.onchange = fill; 
    for (const [id, box] of boxes()) $(id).onclick = () => { const open = $(box).hidden; shut(); $(box).hidden = !open; $(id).setAttribute('aria-expanded', String(open)); };
    $('fWide').onclick = () => { setWide(!document.body.classList.contains('flywide'), true); done(); };
    if (window.ResizeObserver) new ResizeObserver(() => { if (F) fit(); }).observe(viewer.canvas.parentElement);
    document.querySelectorAll('#podBox [data-add]').forEach(b => { const i = b.parentElement.querySelector('input'); b.onclick = () => { setPods(i.dataset.pod, F.pods.filter(p => p.type === i.dataset.pod).length + +b.dataset.add); done(); }; });
    document.querySelectorAll('#podBox input').forEach(i => { i.onchange = () => { i.blur(); setPods(i.dataset.pod, +i.value); }; });
    document.querySelectorAll('#armBox [data-arm]').forEach(b => { b.onclick = () => { setArm(b.dataset.arm); armModels(); shut(); done(); }; }); $('armClear').onclick = () => { F.arms = []; armBox(); done(); };
    $('podClear').onclick = () => { for (const type in P.TYPES) setPods(type, 0); done(); };
    $('alienGo').onclick = () => { summon(+list.value, +level.value, +$('alienCount').value); shut(); done(); };
    $('alienClear').onclick = () => { F.foes = []; F.bolts = []; tally(); done(); };
    $('duelLevel').onchange = () => { level2 = $('duelLevel').value; done(); }; $('duelGoal').onchange = () => { goal = +$('duelGoal').value; if (F.duel) score(); done(); };
    $('duelPick').onclick = () => { release(); forRival = true; pick('Choose the opponent'); }; $('duelSame').onclick = () => { setRival(null); done(); }; $('duelKeep').onclick = () => { keep(); done(); };
    document.body.append($('testLine')); $('testLine').onclick = () => front(); if (window.ResizeObserver) new ResizeObserver(line).observe($('testBox'));
    $('testBtn').onclick = () => setTest(!testing()); $('testOff').onclick = () => setTest(false); $('testKeep').onclick = keep; $('testSame').onclick = () => setRival(null);
    $('testPick').onclick = () => { forRival = true; pick('Choose the opponent'); }; $('testUp').onchange = () => { up = +$('testUp').value; steps = null; quick(0); };
    $('testFly').onclick = () => { go(); if (F) duel(false); };
    $('duelGo').onclick = () => { shut(); duel(false); done(); }; if ($('duelWatch')) $('duelWatch').onclick = () => { shut(); duel(true); done(); }; $('duelEnd').onclick = () => { endDuel(); shut(); done(); };
    $('fEnd').onclick = stop; $('fCmp').onclick = () => { release(); forRival = false; pick(); }; $('fNoCmp').onclick = () => { setCompare(null); marks(); };
  }

  function init(o) {
    A = window.AlienCore; P = window.PodCore; D = window.DuelCore; W = window.ArmsCore; G = window.GemCore; run = o.run; viewer = o.viewer; getShip = o.getShip; pick = o.pick; front = o.front; if (o.series) family = o.series;
    // a button of another mode or of the editor ends the test flight or the match first and then does its work, so that one press is enough
    const OTHER = '#flyBtn, #matchBtn, #testBtn, #realBtn, #fireBtn, [data-tool], #upgSeg [data-u], #editBtn, #propBtn, #snapBtn, #gridBtn, #axesBtn, #hitBtn, #lineBtn, #xrayBtn, [data-view]';
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest(OTHER); if (!b) return;
      if (window.StudioMatch && StudioMatch.active() && b.id !== 'matchBtn') StudioMatch.stop();
      if (!F || b.id === 'flyBtn') return; stop();
      if (b.id === 'testBtn' && testing() || b.id === 'realBtn' && viewer.isReal()) { e.stopImmediatePropagation(); if (b.id === 'testBtn') quick(0); }        // it was on already, hidden by the flight: it stays on
    }, true);
    $('realBtn').onclick = () => { if (F) stop(); setReal(!viewer.isReal()); }; $('flyBtn').onclick = toggle;
    $('cmpBtn').onclick = () => { forRival = false; pick(); }; $('cmpOff').onclick = () => setCompare(null);
    viewer.onShow(() => {
      if (!F) { sizes(); quick(); return; }
      const now = JSON.stringify(getShip()), other = now !== F.code; F.code = now; if (other) F.sid = null; read(); if (other) kinNew(); if (F.duel && other) duel();        // an edit during a duel starts it again, with the new ship
    });
    X = window.StudioFlightHud || null; if (X) X.init({ viewer, C, W, A, rockAt, half: halfNow, talk, say, rcs: setRcs, levels, upgrade, factor, factors: () => ({ speed: mod, ...fac }), pause: on => { if (F) { F.paused = on; if (on) release(); } }, rocks: () => rocks, hue: () => viewer.hue() });
    bind();
    try { if (localStorage.getItem('ship-studio:real') === '1') setReal(true, false); } catch (e) {}
  }
  return { init, drawSizes, setCompare: s => { if (forRival) { forRival = false; setRival(s); return; } setCompare(s); if (F) marks(); }, toggle, stop, active: () => !!F || !!(window.StudioMatch && StudioMatch.active()), series, seriesChanged: kinNew,
    test: { state: () => F, summon, setPods, setArm, duel, run: n => { cancelAnimationFrame(F.raf); while (n-- > 0) tick(); F.mix = 1; viewer.drawStage(scene(0)); F.hud = -1e9; hud(0); } } };      // test: the browser checks step the flight by hand
})();
