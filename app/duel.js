// A duel of the test flight: one ship against another that the computer flies. DuelCore holds the rules and the pilot and has no page in it, so it can be tested on its own.
// The other ship is a real ship with the physics, guns, energy and shield of FlightCore: the pilot only has what a player has (where to turn, thrust, back, fire, RCS) and sees
// the other ship a moment late. How hard two ships hit each other is worked out on the server of the game and cannot be read, so it is an estimate, like the blow of an alien.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'), require('./aliens.js'));
  else root.DuelCore = factory(root.FlightCore, root.AlienCore);
})(typeof self !== 'undefined' ? self : this, function (C, A) {
  const TICK = C.TICK, wrap = C.wrap, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // see: how many ticks late the pilot sees the other ship; miss: how far it aims beside it (radians, more for a large ship, which is easier to hit); rest: the share of the time it holds its fire; ease: the same for a ship that rams, with its dash; slip: how readily it dodges;
  // flee: the share of its shield at which it turns away to recover
  // craft: how often it uses a technique (gliding backwards or sideways without RCS while it shoots); trick: how often a shot that needs a steady hand (out of such a glide, through a gap between asteroids, far ahead of a fast target) is aimed right
  const LEVELS = {
    easy: { see: 27, miss: .27, rest: .6, ease: .6, slip: .3, flee: 0, craft: .12, trick: .35 },
    normal: { see: 14, miss: .12, rest: 0, ease: .15, slip: .7, flee: .2, craft: .25, trick: .65 },
    hard: { see: 5, miss: .02, rest: 0, ease: 0, slip: 1, flee: .3, craft: .35, trick: .85 },
  };
  const APART = 26, READY = 1.5 * TICK, PAUSE = 2.5 * TICK, RAM = .6;       // how far apart a round starts, in map units; ticks before the ships may move; ticks from a destroyed ship to the next round; how hard ships hit each other (two Barracudas that dash head-on lose about a third of their shield, a ship they catch about half)

  // The guns as the pilot sees them: the direction most of the damage goes (off, from the nose), the speed of those shots and how far they fly; big: the energy of the most expensive one. null: a ship without guns.
  // p (its params): a ship with a dash whose guns point backwards, as U-Smasher, is made to ram; its guns only push it on, so it counts as one without guns.
  function mainGun(guns, up = 1, p = null) {
    let best = null; const dir = g => -Math.atan2(g.d[1], -g.d[0]);
    for (const { g } of guns) {
      const near = guns.filter(q => Math.abs(wrap(dir(q.g) - dir(g))) < .3), w = near.reduce((n, q) => n + C.cost(q.g, up) * q.g.rate, 0);
      if (!best || w > best.w * 1.05) best = { w, near };
    }
    if (!best) return null;
    let x = 0, y = 0, v = 0, W = 0; for (const { g } of best.near) { const w = Math.max(.01, C.cost(g, up) * g.rate), a = dir(g); x += w * Math.cos(a); y += w * Math.sin(a); v += w * C.stat(g.speed, up); W += w; }
    const off = Math.atan2(y, x); if (p && p.dash && Math.abs(off) > 2) return null;
    const speed = Math.max(1, v / W); return { off, big: Math.max(...guns.map(q => C.cost(q.g, up))), speed, range: C.flown(speed, C.lifeOf(speed)) };
  }
  // Where to aim: a shot keeps the speed of its ship, so what counts is how the target moves seen from the ship. { a: the direction, d: how far the shot flies, t: seconds }
  function lead(s, foe, speed, life = C.lifeOf(speed)) {
    const dx = foe.x - s.x, dy = foe.y - s.y, vx = (foe.vx - s.vx) * TICK, vy = (foe.vy - s.vy) * TICK; let t = 0, x = dx, y = dy;
    for (let i = 0; i < 12; i++) { const d = Math.hypot(x, y), f = d / speed; t = f < .98 ? Math.min(life, -2 * Math.log(1 - f)) : life; x = dx + vx * t; y = dy + vy * t; }
    return { a: Math.atan2(y, x), d: Math.hypot(x, y), t };
  }

  // whether a shot in the direction a reaches the place where it is after t seconds, past the asteroids: its way bends, because it keeps the speed of the ship while its own gets less
  function free(s, a, speed, t, at) {
    const c = Math.cos(a), e = Math.sin(a), n = Math.ceil(C.flown(speed, t) / 1.2); for (let i = 1; i <= n; i++) { const q = t * i / n, f = C.flown(speed, q), x = s.x + s.vx * TICK * q + c * f, y = s.y + s.vy * TICK * q + e * f, r = at(Math.floor(x / 10), Math.floor(y / 10)); if (r && Math.hypot(x - r.x, y - r.y) < .95 * r.r) return false; } return true;
  }

  const brain = (level, rnd = Math.random) => ({ level, seen: [], mode: 'fight', until: 0, side: rnd() < .5 ? 1 : -1, err: 0, errTo: 0, hold: false, save: false, fire: false, lane: 0, tight: false, bad: 0, course: 0, drift: false, back: false });
  // One tick of the pilot b. me, foe: { s (place, speed, heading), p (FlightCore.params), reach, share (the shield left, 0 .. 1), gun (mainGun, or null) }; tick: the time;
  // at: square of the map -> asteroid or null. Returns the controls of the ship.
  function pilot(b, me, foe, tick, at = () => null, rnd = Math.random) {
    const L0 = LEVELS[b.level] || LEVELS.normal, L = b.plain ? { ...L0, craft: 0, trick: 1 } : L0, s = me.s, p = me.p, u = { aim: s.r, thrust: false, back: false, fire: false, rcs: true };
    b.seen.push({ x: foe.s.x, y: foe.s.y, vx: foe.s.vx, vy: foe.s.vy }); while (b.seen.length > L.see + 1) b.seen.shift();
    const o = b.seen[0], late = b.seen.length - 1, t = { x: o.x + o.vx * late, y: o.y + o.vy * late, vx: o.vx, vy: o.vy };
    if (tick % 24 === 0) b.errTo = (2 * rnd() - 1) * L.miss * (.7 + foe.reach / 6); b.err += (b.errTo - b.err) * .08;
    const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy) || 1e-6, to = Math.atan2(dy, dx), dash = p.dash, ram = dash && !me.gun, touch = me.reach + foe.reach;
    if (tick % 45 === 0) b.hold = rnd() < (ram ? L.ease : L.rest);       // (a ship that rams has to let go of its dash now and then, or it never gets up speed again)
    const wall = me.gun ? b.lane === null : d < 60 && C.hit([s.x, s.y], [t.x, t.y], at), near = ram ? 0 : Math.max(touch + 4, Math.min(24, me.gun ? .4 * me.gun.range : 0));
    // what to do next: fight, slip aside (a short run across the line of fire), or flee to let the shield come back
    if (tick >= b.until) {
      const nimble = Math.PI / 2 / Math.max(.005, p.turn) < 40, weak = nimble && !ram && me.share < L.flee && foe.share > me.share, quarter = Math.PI / 2 / Math.max(.005, p.turn);
      if (b.mode !== 'flee' && weak && rnd() < .6) { b.mode = 'flee'; b.until = tick + TICK * (2 + 2 * rnd()); }
      else if (b.mode === 'fight' && me.gun && !wall && d < 2.5 * near && rnd() < L.craft) {       // a technique: first it gains speed, away from the other ship or across, then RCS off: it glides on and its nose is free to aim. The recoil of its shots even speeds it up on the way back
        b.mode = 'glide'; b.drift = false; b.back = !nimble || rnd() < .6; b.side = -b.side; b.course = to + (b.back ? Math.PI : b.side * 1.6); b.push = tick + 30; b.until = tick + 70 + 30 * rnd();
      } else if (b.mode === 'fight' && !ram && nimble && (wall || d < 1.6 * near) && rnd() < Math.max(L.slip, wall ? .8 : 0)) { b.mode = 'slip'; b.side = rnd() < .7 ? -b.side : b.side; b.until = tick + clamp(quarter + 15, 20, 70) + 20 * rnd(); }
      else { b.mode = 'fight'; b.until = tick + TICK * (.8 + 1.2 * rnd()); }
    }
    if (tick % 40 === 0) b.bad = rnd() < L.trick ? 0 : (rnd() < .5 ? -1 : 1) * (.05 + .1 * rnd()) * (.7 + foe.reach / 6);
    if (b.mode === 'flee') { u.aim = to + Math.PI + .5 * b.side; u.thrust = true; }
    else if (b.mode === 'slip') { u.aim = to + b.side * (d > near ? 1.1 : 1.7); u.thrust = true; }
    else if (ram) {
      const q = lead(s, t, 2 * dash.speed * TICK, 1.5); u.aim = q.a + 1.5 * b.err; const off = Math.abs(wrap(u.aim - s.r)), run = Math.min(.3 * (p.energy - dash.start), 90 * dash.cost); u.thrust = off < 1.2;        // run: the energy for a dash of 1.5 seconds
      b.fire = s.dash ? off < 1 : off < Math.max(.25, Math.atan(.6 * touch / d)) && d < 50 && s.energy >= Math.min(p.energy, dash.start + run) && !(tick % 3); u.fire = b.fire && !b.hold;
    } else {
      const g = me.gun, q = g ? lead(s, t, g.speed) : { a: to, d };
      if (g && (tick % 6 === 0 || b.lane === undefined)) { const w = Math.atan(.7 * foe.reach / d), L2 = [0, .5 * w, -.5 * w, w, -w], ok = L2.map(k => free(s, q.a + k, g.speed, q.t, at)), i = ok.indexOf(true), same = L2.findIndex((k, n) => ok[n] && Math.abs(k - (b.lane || 0)) < .04), pick = ok[0] ? 0 : same >= 0 ? same : i; b.lane = i < 0 ? null : L2[pick]; b.tight = i >= 0 && ok.includes(false); }       // through which gap between the asteroids a shot gets to it
      const side = Math.abs((t.vx - s.vx) * dy - (t.vy - s.vy) * dx) / d, hard = b.mode === 'glide' || b.tight || g && d > .45 * g.range && side * TICK > .4 * g.speed, dirt = b.err + (hard ? b.bad : 0) + (b.lane || 0); u.aim = q.a - (g ? g.off : 0) + dirt;
      const ahead = Math.cos(wrap(to - s.r)), out = (s.vx * dx + s.vy * dy) / d < 0;
      if (b.mode === 'glide') {
        const v = s.vx * Math.cos(b.course) + s.vy * Math.sin(b.course); if (!b.drift && (v > .8 * p.speed || tick > b.push)) b.drift = true; if (b.drift && (d > (g ? .85 * g.range : 40) || v < .25 * p.speed)) b.until = tick;
        if (b.drift) u.rcs = false; else if (b.back) u.back = ahead > 0; else { u.aim = b.course; u.thrust = true; }
      } else if (d > 1.3 * near) { u.thrust = ahead > .5; u.back = ahead < -.5; } else if (d < .6 * near) u.back = ahead > 0; else u.rcs = out && d > near;       // in between it glides on, sideways, and keeps shooting
      if (g && L.rest < .5) { if (s.energy < Math.min(g.big, .5 * p.energy)) b.save = true; else if (s.energy >= Math.min(.9 * p.energy, 1.6 * g.big)) b.save = false; }        // light guns that fire on would never leave enough energy for the big one
      u.fire = !!g && !b.hold && !b.save && !wall && q.d < .95 * g.range && Math.abs(wrap(s.r + g.off - q.a - dirt)) < (b.tight ? .04 : Math.max(.05, Math.atan(.8 * foe.reach / d))) * (b.firing ? 2 : 1); b.firing = u.fire;       // (it fires when the nose is where it means to aim, right or wrong)
    }
    // an asteroid on the way: turn off to the side where more room is
    const push = u.thrust || s.dash, back = u.back, way = s.dash ? s.r : push ? u.aim : back ? s.r + Math.PI : Math.atan2(s.vy, s.vx), v = Math.hypot(s.vx, s.vy);
    if (push || back || v > .08) {
      const far = 5 + me.reach + 40 * v, c = Math.cos(way), n = Math.sin(way); let block = null, first = Infinity;
      for (let i = Math.floor((s.x - far - 5) / 10); i <= Math.floor((s.x + far + 5) / 10); i++) for (let j = Math.floor((s.y - far - 5) / 10); j <= Math.floor((s.y + far + 5) / 10); j++) {
        const r = at(i, j); if (!r) continue; const x = r.x - s.x, y = r.y - s.y, on = x * c + y * n, side = y * c - x * n;
        if (on > 0 && on - r.r < far && Math.abs(side) < r.r + .8 * me.reach + .5 && on < first && on - r.r < d) { first = on; block = { side, r }; }
      }
      if (block && back) u.back = false;
      else if (block) { const a = Math.atan2(block.r.y - s.y, block.r.x - s.x), pass = b.pass && b.pass.x === block.r.x && b.pass.y === block.r.y && tick - b.pass.at < 30 ? b.pass.side : Math.sign(block.side || 1); b.pass = { x: block.r.x, y: block.r.y, side: pass, at: tick }; const gap = Math.asin(Math.min(1, (block.r.r + me.reach + 1.5) / Math.max(1e-6, Math.hypot(block.r.x - s.x, block.r.y - s.y)))); u.aim = a - pass * Math.min(1.7, gap); u.thrust = true; u.rcs = true; if (b.mode === 'glide') b.mode = 'fight'; if (!ram || first < 12) u.fire = u.fire && !ram; }
    }
    u.aim = wrap(u.aim); return u;
  }

  // Two ships touch: a, b = { s, hull, p, u: its controls, held: ticks until the next blow, on: more than 0 while they touched a moment ago } (count() lets the last two run down).
  // Both are pushed apart, the lighter one more. As at an asteroid there is one bounce when they meet; ships that press on stay together and grind: a blow every 0.4 seconds and wear in every tick.
  // Both are hurt by the mass of the other. A dash is made to ram: the ship that dashes gives twice the damage and takes half.
  // Returns { a, b: the damage to each, blow: whether it was a blow, grind: whether they wear each other down, face: the points that touch, each with its way out, out: from b to a } or null.
  const WEAR = .3 / TICK;                                      // the damage of a second of grinding, as a share of the reduced mass of the two ships (an estimate, like RAM)
  const count = o => { if (o.held > 0) o.held--; if (o.on > 0) o.on--; };
  const presses = (o, x, y) => { const w = o.u && o.u.thrust || o.s.dash ? 1 : o.u && o.u.back ? -1 : 0; return w && w * (Math.cos(o.s.r) * x + Math.sin(o.s.r) * y) > .15 ? .3 * (o.s.dash && o.p.dash ? o.p.dash.speed : o.p.speed) : 0; };      // how hard o drives itself towards (x, y), as a speed
  function clash(a, b) {
    const p = a.s, q = b.s, dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1e-6; if (d > a.hull.reach + b.hull.reach) return null;
    const at = o => ({ x: o.s.x, y: o.s.y, r: o.s.r, k: 1, radii: o.hull.radii }), face = []; let deep = 0;
    for (const [m, o] of [[a, at(b)], [b, at(a)]]) {
      const c = Math.cos(m.s.r), e = Math.sin(m.s.r);
      for (const w of m.hull.pts) { const X = m.s.x + w[0] * c - w[1] * e, Y = m.s.y + w[0] * e + w[1] * c, gx = X - o.x, gy = Y - o.y, l = Math.hypot(gx, gy), gap = A.radius(o, Math.atan2(gy, gx)) - l; if (gap > 0) { face.push({ x: X, y: Y, out: Math.atan2(gy, gx) }); deep = Math.max(deep, gap); } }
    }
    if (!face.length) return null;
    const ux = dx / d, uy = dy / d, ma = a.p.mass, mb = b.p.mass, M = ma + mb, wx = p.vx - q.vx, wy = p.vy - q.vy, vn = wx * ux + wy * uy, v = Math.max(0, -vn), fresh = !(a.on > 0), press = Math.max(presses(a, -ux, -uy), presses(b, ux, uy));
    const j = (fresh ? 1.4 : 1) * v + .04 * Math.min(3, deep) * (vn > 0 && !fresh ? .1 : 1); a.on = b.on = 6;
    p.vx += j * mb / M * ux; p.vy += j * mb / M * uy; q.vx -= j * ma / M * ux; q.vy -= j * ma / M * uy;
    const blow = !(a.held > 0) && (v > .05 || press > 0), grind = press > 0 || !fresh && Math.hypot(wx, wy) > .08, da = p.dash, db = q.dash; if (blow) a.held = b.held = C.BEAT;
    const E = ma * mb / M * ((blow ? RAM * Math.min(1.2, Math.max(v, press)) ** 2 : 0) + (press ? WEAR : grind ? .4 * WEAR : 0));
    return { a: E * mb / M * (db ? 2 : 1) * (da ? .5 : 1), b: E * ma / M * (da ? 2 : 1) * (db ? .5 : 1), blow, grind, face, out: Math.atan2(uy, ux) };
  }
  // One round of a quick test, worked out without a picture (without the techniques of the pilot and their luck, so that the ships count): a, b are ships as gear() of flight.js makes them (p, arm, guns, hull, model); the same pilot flies both, in open space, by the rules above.
  // Returns { won: 0 (a), 1 (b) or null (both destroyed, or nobody after a minute), time (seconds), ships: for each { dealt: the damage it did, fired and hit: that of its shots, left: the share of its shield at the end } }.
  const LONGEST = 60 * TICK, SHOT = 1 / TICK;
  function bout(a, b, up = 1, level = 'normal', rnd = Math.random) {
    const S = [a, b].map((o, k) => ({ p: o.p, arm: o.arm, hull: o.hull, unit: o.model.unit, held: 0, on: 0, s: { ...C.start(o.p), y: (k ? .5 : -.5) * APART, r: k ? -Math.PI / 2 : Math.PI / 2 }, guns: o.guns.map(q => ({ g: q.g, v: q.v, next: 0 })), gun: mainGun(o.guns, up, o.p),
      brain: { ...brain(level, rnd), plain: true }, shield: o.arm.full, reach: o.hull.reach, queue: [], shots: [], dealt: 0, fired: 0, hit: 0 }));
    const see = o => ({ s: o.s, p: o.p, reach: o.reach, gun: o.gun, share: o.shield / o.arm.full }), tip = q => { const [x, y] = C.shotAt(q); return [x + Math.cos(q.a) * q.body, y + Math.sin(q.a) * q.body]; };
    let t = 0;
    while (t < LONGEST && S[0].shield > 0 && S[1].shield > 0) {
      t++; const U = S.map((o, k) => pilot(o.brain, see(o), see(S[1 - k]), t, undefined, rnd));       // both look first and move then
      S.forEach((o, k) => {
        const s = o.s; C.step(o.p, s, U[k]); o.shield = Math.min(o.arm.full, o.shield + o.arm.back); o.u = U[k]; count(o);
        const kicks = U[k].fire ? C.trigger(o.guns, s, t, up) : []; for (const q of kicks) q.v.shots.forEach((w, j) => o.queue.push({ q, j, from: { r: s.r, vx: s.vx, vy: s.vy }, at: t + Math.round(w.delay * TICK) }));
        o.queue = o.queue.filter(w => { if (w.at > t) return true; const q = C.shot(w.q.g, w.q.v, w.j, { ...s, ...w.from }, o.unit, up, rnd); q.wide = C.leastShot(q.damage).thick / 3; q.old = [q.x, q.y]; o.fired += q.damage; o.shots.push(q); return false; });
        for (const q of kicks) C.recoil(q.g, s);
      });
      const hurt = [0, 0], blow = clash(S[0], S[1]); if (blow) { hurt[0] += blow.a; hurt[1] += blow.b; }
      S.forEach((o, k) => {
        const f = S[1 - k], body = [{ x: f.s.x, y: f.s.y, r: f.s.r, k: 1, radii: f.hull.radii, reach: f.reach }];
        o.shots = o.shots.filter(q => { q.age += SHOT; if (q.age >= q.life) return false; const from = q.old, to = q.old = tip(q); if (!A.struck(from, to, body, q.wide)) return true; hurt[1 - k] += q.damage; o.hit += q.damage; return false; });
      });
      S.forEach((o, k) => { o.shield = Math.max(0, o.shield - hurt[k]); S[1 - k].dealt += hurt[k]; });
    }
    const [x, y] = S.map(o => o.shield > 0); return { won: x === y ? null : x ? 0 : 1, time: t / TICK, ships: S.map(o => ({ dealt: o.dealt, fired: o.fired, hit: o.hit, left: o.shield / o.arm.full })) };
  }
  // The figures of a quick test from its rounds (bout): for each ship { won: the share of the rounds, dps: its damage per second, aim: the share of its shots' damage that hit (null: it never fired),
  // left: the shield it has left when it wins (null: it never did), kill: the seconds it needs to win }; time: the mean length of a round, open: the share of the rounds without a winner
  function tally(rounds) {
    const n = rounds.length, sum = (R, f) => R.reduce((q, r) => q + f(r), 0), time = sum(rounds, r => r.time);
    return { rounds: n, time: time / n, open: sum(rounds, r => r.won === null ? 1 : 0) / n, ships: [0, 1].map(k => {
      const W = rounds.filter(r => r.won === k), fired = sum(rounds, r => r.ships[k].fired);
      return { won: W.length / n, dps: sum(rounds, r => r.ships[k].dealt) / time, aim: fired ? sum(rounds, r => r.ships[k].hit) / fired : null, left: W.length ? sum(W, r => r.ships[k].left) / W.length : null, kill: W.length ? sum(W, r => r.time) / W.length : null };
    }) };
  }
  // Round k (0, 1, 2 ...) of a test. Its chance is the same in every test, so two ships always give the same figures and only an edit changes them. Rounds come in pairs with the same chance and the ships in
  // each other's place, so luck favours neither and two equal ships win equally often.
  const dice = seed => { let v = seed * 7919 + 1; const next = () => { v = (v * 16807) % 2147483647; return v / 2147483647; }; next(); next(); return next; };
  function trial(a, b, k, up, level) {
    const odd = k % 2, r = bout(odd ? b : a, odd ? a : b, up, level, dice(1 + (k - odd) / 2)); return odd ? { ...r, won: r.won === null ? null : 1 - r.won, ships: r.ships.slice().reverse() } : r;
  }
  return { LEVELS, APART, READY, PAUSE, mainGun, lead, brain, pilot, count, clash, bout, trial, tally };
});
