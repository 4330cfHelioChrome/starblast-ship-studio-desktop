// Matches: the Team and Survival games of Starblast.io against ships that the computer flies, with any ship series and with numbers of your own.
// MatchCore is the whole game without a page (map, asteroids, gems, upgrades, lives, stations, bots, the end), so it can be tested on its own; StudioMatch (match-ui.js) shows it and steers your ship.
// Ships move, shoot, dig and collide by the rules of flight.js, duel.js, gems.js and arms.js. The numbers of the modes (levels and shields of a station, its capacity, prices, the map, the last phase of
// Survival) follow the public page of the game and the wiki (December 2026), written anew here. What the server of the game decides is an estimate: how the bots play, what a kill is worth, how a station
// loses gems under fire, where asteroids lie and what they hold.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'), require('./duel.js'), require('./gems.js'), require('./aliens.js'), require('./arms.js'), require('./series.js'));
  else root.MatchCore = factory(root.FlightCore, root.DuelCore, root.GemCore, root.AlienCore, root.ArmsCore, root.SeriesCore);
})(typeof self !== 'undefined' ? self : this, function (C, D, G, A, W, R) {
  const TICK = C.TICK, TAU = 2 * Math.PI, wrap = C.wrap, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // the eight upgrades of a ship, in the order of the game's keys 1 to 8
  const STATS = ['Shield capacity', 'Shield regeneration', 'Energy capacity', 'Energy regeneration', 'Laser damage', 'Laser speed', 'Ship speed', 'Agility'];
  const HUES = [205, 0, 125, 48, 285], TEAMS = ['Blue', 'Red', 'Green', 'Yellow', 'Purple'];
  const NAMES = 'Orion Lyra Vega Altair Rigel Deneb Mira Atlas Castor Pollux Sirius Nova Draco Hydra Corvus Aquila Cygnus Phoenix Pavo Volans Carina Vela Puppis Pyxis Antlia Crater Lupus Norma Ara Scutum Indus Tucana Grus Pictor Dorado Mensa Octans Apus Musca Crux Fornax Eridanus Lepus Columba Caelum Sextans Leo Virgo Libra Taurus'.split(' ');
  const STORE = [['rocket', 100, 4], ['missile', 250, 2], ['torpedo', 500, 1], ['mine', 100, 8], ['heavy', 200, 2]];       // weapon, price in credits, how many

  /* ----- the settings ----- */
  // [name, the least, the most, step, default in Team, default in Survival (undefined: not in this mode)]
  const LIMITS = {
    teams: [0, 5, 1, 3, 0], bots: [1, 60, 1, 14, 14], map: [20, 200, 20, 80, 60], pattern: [1, 9999, 1, 1, 1],
    crystal: [0, 5, .1, 2, 1.4], rocks: [0, 5, .1, 1, 1], lives: [1, 6, 1, 4, 3], maxLevel: [1, 7, 1, 7, 7],
    speed: [.1, 3, .1, 1.2, 1.2], friction: [0, 2, .1, 1, 1], damage: [.1, 5, .1, 1, 1], shieldRegen: [0, 5, .1, 1, 1], energyRegen: [0, 5, .1, 1, 1], statCost: [0, 5, .1, 1, 1], shipCost: [.1, 5, .1, 1, 1],
    stationSize: [1, 4, 1, 2], stationCapacity: [.1, 10, .1, 1], stationShield: [.1, 5, .1, 1], stationRegen: [0, 5, .1, 1], stationRepair: [.05, 1, .05, .25],
    finalTime: [1, 120, 1, undefined, 30], finalLevel: [2, 8, 1, undefined, 7],
  };
  const has = (key, mode) => LIMITS[key][mode === 'team' ? 3 : 4] !== undefined;
  function settings(mode, o = {}) {
    mode = mode === 'survival' ? 'survival' : 'team'; const s = { mode, skill: D.LEVELS[o.skill] ? o.skill : 'normal', healing: o.healing !== false, start: o.start || 0 };
    for (const k in LIMITS) { if (!has(k, mode)) continue; const [a, b, step, team, surv] = LIMITS[k], v = Number(o[k]); s[k] = o[k] === undefined || o[k] === '' || !isFinite(v) ? (mode === 'team' ? team : surv) : Math.round(clamp(v, a, b) / step) * step; s[k] = clamp(+s[k].toFixed(2), a, b); }
    if (mode === 'team') s.teams = Math.max(2, s.teams); else if (s.teams === 1) s.teams = 0;
    return s;
  }

  /* ----- the series ----- */
  // ships: [{ code (or level and model), name, ship, next: [codes] }] -> the ships a match can use, in order, each with the codes it upgrades to (the rule of the game where nothing is said)
  function series(ships) {
    const L = ships.filter(s => s && s.ship && s.ship.specs).map(s => { const code = s.code || 100 * (s.level || s.ship.level) + (s.model || s.ship.model); return { ...s, code, level: Math.floor(code / 100) }; }).filter(s => s.level >= 1 && s.level <= 7).sort((a, b) => a.code - b.code);
    const seen = new Set(), all = L.filter(s => !seen.has(s.code) && seen.add(s.code)), row = l => all.filter(s => s.level === l);
    for (const s of all) {
      const said = (s.next || s.ship.next || []).map(Number).filter(c => seen.has(c)); if (said.length) { s.next = said.slice(0, 2); continue; }
      const r = row(s.level), up = row(s.level + 1); s.next = R.rule(r.indexOf(s), r.length, up.length).map(i => up[i].code);
    }
    return all;
  }
  // the ship with its eight upgrades (0 .. its tier) as the numbers it flies with. kit: { model, hull }
  const pair = (v, q) => C.stat(v, q);
  function fit(entry, kit, ups, o) {
    const S = entry.ship.specs, L = entry.level, q = i => (L >= 7 ? 1 : ups[i] / L), sh = S.shield || {}, g = S.generator || {}, m = S.ship || {}, d = m.dash, mean = L >= 7 ? 1 : ups.reduce((a, b) => a + b, 0) / (8 * L);
    const own = { specs: { shield: { capacity: pair(sh.capacity, q(0)), reload: pair(sh.reload, q(1)) * o.shieldRegen }, generator: { capacity: pair(g.capacity, q(2)), reload: pair(g.reload, q(3)) * o.energyRegen },
      ship: { mass: pair(m.mass, mean), speed: pair(m.speed, q(6)), rotation: pair(m.rotation, q(7)), acceleration: pair(m.acceleration, q(7)),
        dash: d && typeof d === 'object' ? { rate: pair(d.rate, 1), burst_speed: pair(d.burst_speed, q(4)), acceleration: pair(d.acceleration, q(4)), initial_energy: pair(d.initial_energy, q(4)), speed: pair(d.speed, q(5)), energy: pair(d.energy, q(5)) } : undefined } } };
    const guns = kit.model.guns.map(g => { const n = { ...g, damage: [pair(g.damage, q(4)), pair(g.damage, q(4))], speed: [pair(g.speed, q(5)), pair(g.speed, q(5))] }; return { g: n, v: C.volley(n, kit.model.unit), next: 0 }; });
    return { p: C.params(own, 1, o.speed), arm: C.armour(own, 1), guns, gun: guns.length ? D.mainGun(guns, 1) : null };
  }

  /* ----- the station ----- */
  const MODULES = { 1: [1, 1, 4], 2: [2, 2, 8], 3: [3, 3, 12], 4: [6, 4, 26] };       // depots, spawn modules, structure, by size
  const dice = seed => { let v = (Math.floor(seed) * 7919 + 17) % 2147483647; const f = () => { v = (v * 16807) % 2147483647; return v / 2147483647; }; f(); f(); return f; };
  const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]];                 // north, east, south, west on the grid of the station
  // A station of our own design: structure that hangs together on a grid, with every depot and spawn module at an end. -> [{ type, x, y, dir (the side its hook, or the first of its hooks, shows), shape }]
  function layout(size, seed) {
    const [dep, spawn, frame] = MODULES[size] || MODULES[2];
    for (let t = 0; ; t++) {
      const rnd = dice(seed * 101 + t), at = new Map([['0,0', [0, 0]]]), key = (x, y) => x + ',' + y, around = (x, y) => SIDES.map(([a, b]) => at.has(key(x + a, y + b)));
      while (at.size < frame) { const L = [...at.values()], [x, y] = L[Math.floor(rnd() * L.length)], [a, b] = SIDES[Math.floor(rnd() * 4)], k = key(x + a, y + b); if (!at.has(k) && (around(x + a, y + b).filter(Boolean).length === 1 || rnd() < .06)) at.set(k, [x + a, y + b]); }
      const free = []; for (const [x, y] of at.values()) SIDES.forEach(([a, b], d) => { const X = x + a, Y = y + b; if (!at.has(key(X, Y)) && around(X, Y).filter(Boolean).length === 1) free.push([X, Y, (d + 2) % 4]); });
      free.sort(() => rnd() - .5); const ends = []; for (const f of free) if (ends.length < dep + spawn && !ends.some(e => Math.abs(e[0] - f[0]) + Math.abs(e[1] - f[1]) < 2)) ends.push(f);
      if (ends.length < dep + spawn && t < 400) continue;
      const out = ends.map(([x, y, dir], i) => ({ type: i < dep ? 'deposit' : 'spawning', x, y, dir, shape: 'N' })); for (const [x, y] of ends) at.set(key(x, y), [x, y]);
      for (const [x, y] of at.values()) {
        if (out.some(m => m.x === x && m.y === y)) continue; const n = around(x, y), c = n.filter(Boolean).length; let shape = 'NESW', dir = 0;
        if (c <= 1) { shape = 'N'; dir = Math.max(0, n.indexOf(true)); } else if (c === 2 && n[0] === n[2]) { shape = 'NS'; dir = n[0] ? 0 : 1; }
        else if (c === 2) { shape = 'NE'; dir = [0, 1, 2, 3].find(d => n[d] && n[(d + 1) % 4]); } else if (c === 3) { shape = 'NES'; dir = (n.indexOf(false) + 1) % 4; }
        out.push({ type: 'structure', x, y, dir, shape });
      }
      const mx = out.reduce((s, m) => s + m.x, 0) / out.length, my = out.reduce((s, m) => s + m.y, 0) / out.length; for (const m of out) { m.x -= mx; m.y -= my; m.look = Math.floor(rnd() * 1e6); } return out;
    }
  }
  const strength = (type, K) => (type === 'spawning' ? [4000 + 500 * K, 13 + K + Math.max(K - 1, 0)] : type === 'deposit' ? [5000 + 1000 * K, 16 + 3 * K] : [2000 + 500 * K, 8 + K + Math.min(K, 1)]);       // shield, and how much comes back in a second
  const scaleOf = K => 5 + 1.25 * K;                             // half the distance between two modules, in map units; K: level - 1
  const WIDE = { deposit: .92, spawning: .85, structure: .5 };       // the round core of a module that stops ships, in shares of the scale

  /* ----- the world ----- */
  const SAFE = 10 * TICK, GONE = 4 * TICK, ORBIT = 3600 * TICK, SPIN = 1200 * TICK, DOCK = 60 * TICK, MOSTGEMS = 1600;
  // o: settings(); ships: series(); build: the model of a ship (ShipModel.build); player: false = only bots (for tests); hulls: outlines of the station modules { deposit, spawning, structure } or nothing
  function create({ set, ships, build, player = true, rnd = Math.random }) {
    const N = set.map, full = 10 * N, half = full / 2, team = set.mode === 'team', kits = new Map(), low = ships.length ? ships[0].level : 1, by = new Map(ships.map(s => [s.code, s]));
    if (!ships.length) throw new Error('The series has no ship to fly');
    const M = { set, tick: 0, ships: [], shots: [], gems: [], arms: [], stations: [], fx: { sparks: [], lights: [], notes: [], news: [] }, eye: null, over: null, calm: false, final: 0, me: null, full, half, build, by };
    const d1 = v => v - full * Math.round(v / full), near = (v, ref) => ref + d1(v - ref), far = (a, b) => Math.hypot(d1(a.x - b.x), d1(a.y - b.y)); Object.assign(M, { d1, near, far });

    /* the asteroids: one square of 10 x 10 units each, worked out once from the number of the pattern */
    const rocks = new Array(N * N).fill(null), pick = dice(set.pattern), ph = Array.from({ length: 8 }, () => pick() * TAU), waves = [1, 2, 3, 4].map(() => [Math.round(pick() * 6 - 3), Math.round(pick() * 6 - 3)]);
    const cell = (i, j) => ((i % N) + N) % N * N + ((j % N) + N) % N;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let lane = 0; waves.forEach(([a, b], k) => { lane += Math.sin(TAU * (a * i + b * j) / N * Math.max(1, N / 40) + ph[k]); });   // (whole waves, so the field has no seam)
      const chance = .1 + .16 * Math.max(0, lane), x = (i + .5) * 10 - half, y = (j + .5) * 10 - half, v = [pick(), pick(), pick(), pick(), pick()];
      if (v[0] > chance || team && Math.abs(Math.hypot(x, y) / half - Math.SQRT1_2) < .15) continue;
      const r = 1 + 4 * Math.pow(v[1], 1.4), free = 5 - r, q = { x: x + (2 * v[2] - 1) * free, y: y + (2 * v[3] - 1) * free, r, full: r, id: Math.floor(v[4] * 1e6), key: cell(i, j), hp: 0, back: 0, by: null }; q.hp = C.health(r) * set.rocks; rocks[q.key] = q;
    }
    M.rocks = rocks;
    // the asteroid in a square of the map, whose numbers may lie outside the map: the map has no edge, what leaves it on one side comes back on the other
    const S0 = Math.round(N / 2), at = (ix, iy) => {
      const q = rocks[cell(ix + S0, iy + S0)]; if (!q) return null; let r = q.r;
      if (q.back) { const left = q.back - M.tick; if (left >= TICK) return null; if (left <= 0) { q.back = 0; q.hp = C.health(q.r) * set.rocks; q.by = null; } else r *= Math.sqrt(1 - left / TICK); }
      const x = near(q.x, ix * 10 + 5), y = near(q.y, iy * 10 + 5); return { x, y, r, id: q.id, key: q.key, q };
    };
    M.at = at;
    const clear = (x, y, gap = .5) => { const i = Math.floor(x / 10), j = Math.floor(y / 10), n = Math.ceil(gap / 10); for (let k = -n; k <= n; k++) for (let l = -n; l <= n; l++) { const r = at(i + k, j + l); if (r && Math.hypot(r.x - x, r.y - y) < r.r + gap) return false; } return true; };

    /* what the page shows of it: only near the eye */
    const seen = (x, y) => M.eye && Math.abs(d1(x - M.eye.x)) < M.eye.r && Math.abs(d1(y - M.eye.y)) < M.eye.r, view = h => ({ ...h, x: near(h.x, M.eye.x), y: near(h.y, M.eye.y) });
    function glow(h, p) { const l = M.fx.lights.find(l => Math.hypot(l.x - h.x, l.y - h.y) < 2.5); if (l) { l.x = h.x; l.y = h.y; l.out = h.out; l.power = Math.min(5, Math.max(p, l.power + .3 * p)); } else M.fx.lights.push({ x: h.x, y: h.y, out: h.out || 0, power: p }); if (M.fx.lights.length > 8) M.fx.lights = M.fx.lights.sort((a, b) => b.power - a.power).slice(0, 8); }
    function flash(h, damage) { if (!seen(h.x, h.y)) return; h = view(h); M.fx.sparks.push(...C.sparks(h, damage)); glow(h, C.power(damage)); }
    function burnAt(h, damage) { if (!seen(h.x, h.y)) return; h = view(h); M.fx.sparks.push(...C.burn(h, damage)); glow(h, Math.max(C.power(damage), Math.min(5, damage / 10))); }
    function boom(x, y, r) { if (!seen(x, y)) return; const h = view({ x, y, r, out: 0 }); M.fx.sparks.push(...C.explosion(h)); glow(h, Math.min(5, r)); }
    const news = (text, ...v) => { M.fx.news.push([text, ...v]); };

    /* ----- ships ----- */
    const kit = e => { let k = kits.get(e.code); if (!k) { const model = build(e.ship); k = { model, hull: C.outline(model) }; kits.set(e.code, k); } return k; };
    const shape = o => ({ x: o.s.x, y: o.s.y, r: o.s.r, k: 1, radii: o.hull.radii, reach: o.hull.reach }), alive = o => !o.down && !o.out, open = o => alive(o) && !o.dock && o.safe <= 0;
    const foes = (a, b) => a !== b && (a.team === null || a.team !== b.team), hueOf = o => (o.team === null ? o.hue : HUES[o.team]);
    // the tier of the station decides how far its ships can go: two tiers above its own level, the last one only with a full station of level 4
    const reach = o => { let l = set.maxLevel; if (team) { const h = M.stations[o.team]; l = Math.min(l, h.level >= 4 && h.gems >= capacity(h) ? 7 : Math.min(6, h.level + 2)); } if (M.final) l = Math.min(l, 6); return l; };
    const livesOf = level => (level <= low ? Infinity : set.lives), cargoOf = level => Math.max(1, Math.round(G.capacity(level) * set.shipCost)), priceOf = o => Math.round(5 * o.level * set.statCost);
    function wear(o, code, ups, keep) {                         // the ship o becomes the ship `code`
      const e = by.get(code), k = kit(e), f = fit(e, k, ups, set); Object.assign(o, { code, entry: e, name: e.name, level: e.level, model: k.model, hull: k.hull, ups, cargo: cargoOf(e.level), ...f });
      if (!keep) { o.shield = o.arm.full; if (o.s) o.s.energy = o.p.energy; o.queue = []; o.contacts = new Map(); } else { o.shield = Math.min(o.shield, o.arm.full); o.s.energy = Math.min(o.s.energy, o.p.energy); }
    }
    const first = by.has(Number(set.start)) ? Number(set.start) : ships[0].code, zero = () => [0, 0, 0, 0, 0, 0, 0, 0];
    function join(name, t, bot) {
      const o = { id: M.ships.length, call: name, team: t, hue: Math.round((M.ships.length * 137.5) % 360), bot, gems: 0, owed: 0, score: 0, kills: 0, deaths: 0, credits: 0, ammo: {}, arm2: null, armAt: 0, armWait: 1, heal: false, past: [], down: 0, out: false, safe: 0, dock: null, kicks: [], queue: [], lean: { x: 0, y: 0, vx: 0, vy: 0 }, flame: 0, glint: 0, lit: 0, held: 0, on: 0, contacts: new Map(), hitBy: null, hitAt: -1e9,
        u: { aim: 0, thrust: false, back: false, fire: false, rcs: true, launch: false }, brain: bot ? D.brain(set.skill, rnd) : null, mind: bot ? { goal: 'mine', brave: .3 + .7 * rnd(), build: rnd(), love: rnd(), want: 0, next: 0 } : null };
      wear(o, first, zero()); o.lives = livesOf(o.level); o.s = C.start(o.p); M.ships.push(o); spawn(o); return o;
    }
    function spawn(o) {
      let x = 0, y = 0, r = rnd() * TAU; const h = team ? M.stations[o.team] : null, mod = h && h.modules.filter(m => m.alive && m.type === 'spawning'), m = mod && mod.length && mod[Math.floor(rnd() * mod.length)];
      if (m) { x = m.px; y = m.py; r = Math.atan2(d1(y - h.y), d1(x - h.x)); } else if (h) { x = h.x; y = h.y; } else {
        let best = -1; for (let i = 0; i < 12; i++) { const X = (rnd() - .5) * full, Y = (rnd() - .5) * full; if (!clear(X, Y, 5)) continue; let d = Infinity; for (const f of M.ships) if (f !== o && alive(f)) d = Math.min(d, far({ x: X, y: Y }, f.s)); if (d > best) { best = d; x = X; y = Y; } }
      }
      o.s = { ...C.start(o.p), x, y, r }; if (m) { o.s.vx = .15 * Math.cos(r); o.s.vy = .15 * Math.sin(r); } o.u.aim = r; o.down = 0; o.safe = SAFE; o.shield = o.arm.full; o.gems = 0; o.owed = 0; o.queue = []; o.kicks = []; o.contacts = new Map(); o.was = null; o.undock = 0; if (o.brain) o.brain.seen = []; o.fresh = true;
    }
    // The orders of a player (or a bot) between two ticks. All of them give false when they are not possible now.
    function upgrade(o, i) {                                    // one of the eight stats
      const c = priceOf(o); if (!alive(o) || o.level >= 7 || o.ups[i] >= o.level || o.gems < c) return false; o.gems -= c; const u = o.ups.slice(); u[i]++; const share = o.shield / o.arm.full; wear(o, o.code, u, true); o.shield = share * o.arm.full; return true;
    }
    const choices = o => o.entry.next.map(c => by.get(c)).filter(e => e && e.level <= reach(o));
    function evolve(o, i) {                                     // a ship of the next tier
      const e = choices(o)[i]; if (!alive(o) || o.dock || !e || o.gems < o.cargo) return false; o.past.push({ code: o.code, ups: o.ups }); o.gems = 0; wear(o, e.code, zero()); o.lives = M.final ? 1 : livesOf(o.level); if (o === M.me) M.fx.fresh = true; return true;
    }
    function life(o) { if (!alive(o) || M.final || o.lives >= livesOf(o.level) || o.gems < o.cargo) return false; o.gems = 0; o.lives++; return true; }
    function buy(o, type) { const w = STORE.find(q => q[0] === type); if (!o.dock || !w || o.credits < w[1]) return false; o.credits -= w[1]; o.ammo[type] = (o.ammo[type] || 0) + w[2]; if (!o.ammo[o.arm2]) o.arm2 = type; return true; }
    function leave(o) { if (!o.dock) return false; const m = o.dock, h = M.stations[o.team], a = Math.atan2(d1(m.py - h.y), d1(m.px - h.x)); o.dock = null; o.undock = 4 * TICK; o.safe = Math.max(o.safe, 2 * TICK); Object.assign(o.s, { r: a, vx: .2 * Math.cos(a), vy: .2 * Math.sin(a) }); o.u.aim = a; return true; }
    Object.assign(M, { upgrade, choices, evolve, life, buy, leave, shape, foes, hueOf, reachOf: reach, priceOf, livesOf, alive });

    /* ----- stations ----- */
    const capacity = h => Math.round(800 * Math.pow(2, h.level - 1) * set.stationCapacity); M.capacity = capacity;
    function place(h) {
      const a = TAU * (M.tick / ORBIT + h.team / M.stations.length) + ph[0], R0 = Math.SQRT1_2 * half, ox = h.x, oy = h.y; h.x = R0 * Math.cos(a); h.y = R0 * Math.sin(a); h.vx = ox === undefined ? 0 : h.x - ox; h.vy = oy === undefined ? 0 : h.y - oy; h.r = -TAU * M.tick / SPIN; h.k = scaleOf(h.level - 1);
      const c = Math.cos(h.r), s = Math.sin(h.r); for (const m of h.modules) { const X = 2 * h.k * m.x, Y = 2 * h.k * m.y; m.px = h.x + X * c - Y * s; m.py = h.y + X * s + Y * c; m.r = h.r + Math.PI / 2 - m.dir * Math.PI / 2; }
    }
    function mend(h, all) { for (const m of h.modules) { const [s, b] = strength(m.type, h.level - 1); m.full = s * set.stationShield; m.back = b * set.stationShield * set.stationRegen / TICK; if (all && m.alive) m.shield = m.full; } }
    if (team) for (let t = 0; t < set.teams; t++) { const h = { team: t, level: 1, gems: 0, alive: true, hit: -1e9, modules: layout(set.stationSize, set.pattern * 10 + t).map((m, id) => ({ ...m, id, alive: true, station: null })) }; M.stations.push(h); mend(h, true); h.size = Math.max(...h.modules.map(m => Math.hypot(m.x, m.y))) + 1; }
    M.stations.forEach(h => { h.modules.forEach(m => { m.station = h; }); place(h); });
    const RADII = {}; for (const t in WIDE) RADII[t] = new Array(8).fill(WIDE[t]);
    const core = m => ({ x: m.px, y: m.py, r: m.r, k: m.station.k, radii: RADII[m.type], reach: WIDE[m.type], module: m });
    M.core = core;
    function give(h, n) {                                       // gems for the station: they repair it or, when it is whole, bring it to the next level
      h.gems = Math.min(capacity(h), h.gems + n); const lost = h.modules.filter(m => !m.alive), fix = set.stationRepair * capacity(h);
      if (lost.length) { if (h.gems >= fix) { h.gems -= fix; const m = lost[Math.floor(rnd() * lost.length)]; m.alive = true; m.shield = .5 * m.full; if (M.me && M.me.team === h.team) news('A part of your station was repaired'); } }
      else if (h.gems >= capacity(h) && h.level < 4) { h.level++; h.gems = 0; place(h); mend(h, true); if (M.me && M.me.team === h.team) news('Your station is now level {0}', h.level); }
    }
    M.give = give;
    function batter(m, damage, who) {                           // damage to a part of a station
      const h = m.station; if (!m.alive) return; h.hit = M.tick; m.shield -= damage; h.by = who;
      const leak = h.gems > 0 ? Math.min(h.gems, .15 * damage * (1 - Math.max(0, m.shield) / m.full)) : 0; h.gems -= leak; h.owed = (h.owed || 0) + leak;       // the gems of the station stand behind it: the weaker the part, the more of them fall out
      if (h.owed >= 8) { const n = Math.floor(h.owed); h.owed -= n; drop(n, { x: m.px, y: m.py, vx: 0, vy: 0 }, () => h.k, h.k, null); }
      if (M.me && M.me.team === h.team && M.tick - (h.told || -1e9) > 20 * TICK) { h.told = M.tick; news('Your station is under attack'); }
      if (m.shield > 0) return; m.alive = false; m.shield = 0; boom(m.px, m.py, Math.min(8, h.k)); if (who) who.score += 200;
      for (const o of M.ships) if (o.dock === m) leave(o);
      if (h.modules.some(q => q.alive && q.type !== 'structure')) return;
      h.alive = false; for (const q of h.modules) if (q.alive) { q.alive = false; boom(q.px, q.py, 5); } if (h.gems >= 1) drop(Math.floor(h.gems / 2), { x: h.x, y: h.y, vx: 0, vy: 0 }, () => h.k, 2 * h.k, null); h.gems = 0; news('The {0} team is out', TEAMS[h.team]);
      for (const o of M.ships) if (o.team === h.team && !o.out) { if (alive(o)) die(o, null, true); o.out = true; }
    }
    function station(h) {
      place(h); if (!h.alive) return;
      for (const m of h.modules) if (m.alive) m.shield = Math.min(m.full, m.shield + m.back);
      for (const m of h.modules) {
        if (!m.alive) continue; const R0 = WIDE[m.type] * h.k;
        for (const o of M.ships) {
          if (!alive(o) || o.dock) continue; const dx = d1(m.px - o.s.x), dy = d1(m.py - o.s.y); if (Math.abs(dx) > R0 + o.hull.reach || Math.abs(dy) > R0 + o.hull.reach) continue;
          if (o.team === h.team) { if (m.type === 'deposit' && !(o.undock > 0) && o.level < 7 && Math.hypot(dx, dy) < .75 * R0) park(o, m); continue; }
          const q = { x: o.s.x + dx, y: o.s.y + dy, r: R0 / .92 }, b = C.bump(o.hull, o.s, o.p.mass, q, 1); if (!b || o.safe > 0) continue; const T = o.contacts.get(m) || { last: -99, hit: -99 }, fresh = M.tick - T.last > 6; T.last = M.tick; o.contacts.set(m, T);
          if (fresh && b.speed > .06 || o.u.thrust && M.tick - T.hit >= C.BEAT) { T.hit = M.tick; const v = C.strike(b, o.s, o.p.mass, o.s.dash ? o.p.dash.speed : o.p.speed, o.u.thrust); flash(b.face[0], Math.min(90, v)); batter(m, v * set.damage, o); wound(o, .5 * v, null, b.face[0], true); if (!alive(o)) continue; }
        }
      }
    }
    function park(o, m) {                                       // in the depot: the gems become the station's and credits for its store
      o.dock = m; o.docked = M.tick; o.s.vx = o.s.vy = 0; o.s.dash = false; o.queue = []; const n = Math.floor(o.gems); o.gems = 0; if (n) { o.credits += n; o.score += n; o.given = (o.given || 0) + n; give(m.station, n); } if (o === M.me) M.fx.dock = true;
    }

    /* ----- damage ----- */
    function drop(n, s, edge, wide, from) { const L = G.drop(n, s, edge, wide, clear, rnd); for (const g of L) g.from = from; M.gems.push(...L); }
    function spill(o, all) { if (o.owed < 1 || !all && M.tick % G.BEAT) return; const n = all ? Math.round(o.owed) : Math.floor(o.owed), me = shape(o); o.owed = all ? 0 : o.owed - n; drop(n, o.s, a => A.radius(me, a), me.reach, o); }
    // h: where it was hit; quiet: without the highlight of the shield
    function wound(o, damage, by2, h, quiet) {
      if (!open(o) || !(damage > 0)) return; if (by2) { o.hitBy = by2; o.hitAt = M.tick; } const before = o.shield, w = G.hit(o, damage); o.owed += w.lost;
      if (h && before <= damage && !quiet) burnAt(h, damage); if (w.dead) die(o, M.tick - o.hitAt < 10 * TICK ? o.hitBy : null); else if (w.soaked === 1 && !quiet) o.glint = C.GLINT;
    }
    function die(o, killer, whole) {
      spill(o, true); if (o.gems >= 1) { o.owed = o.gems; o.gems = 0; spill(o, true); } o.deaths++; o.dock = null; o.down = GONE; o.glint = 0; o.queue = []; boom(o.s.x, o.s.y, clamp(o.hull.reach, 1.5, 7)); Object.assign(o.s, { vx: 0, vy: 0, dash: false });
      if (killer && killer !== o) { killer.kills++; killer.score += 10 * o.level * o.level; if (killer === M.me) news('You destroyed {0}', o.call); else if (o === M.me) news('{0} destroyed you', killer.call); } else if (o === M.me && !whole) news('Your ship was destroyed');
      if (whole) return; if (M.final) { o.out = true; return; }
      if (--o.lives > 0) return; const back = o.past.pop(); if (back) { wear(o, back.code, back.ups); o.lives = livesOf(o.level); if (o === M.me) news('No lives left: back to {0}', o.name); } else o.lives = livesOf(low);
    }
    function chip(r, damage, o) {                               // damage to an asteroid; -> what it really took
      const q = r.q; if (q.back) return 0; if (o) { if (!q.by) q.by = new Map(); q.by.set(o, (q.by.get(o) || 0) + damage); } const took = Math.min(damage, Math.max(0, q.hp)); q.hp -= damage; if (q.hp > 0) return took; q.back = M.tick + C.BACK; boom(r.x, r.y, r.r);
      const n = G.ore(r.r) * set.crystal, whole = Math.floor(n) + (rnd() < n % 1 ? 1 : 0); if (whole > 0) {
        let best = null; if (team && q.by) for (const [k, v] of q.by) if (!best || v > best[1]) best = [k, v];
        const list = G.mine(r, clear, rnd), sum = list.reduce((a, g) => a + g.value, 0); let left = whole; for (const g of list) { const v = Math.min(left, Math.max(1, Math.round(g.value * whole / sum))); left -= v; g.value = v; if (best) { g.only = best[0]; g.till = 2 * TICK; } } if (left > 0) list[0].value += left; M.gems.push(...list.filter(g => g.value > 0));
      }
      q.by = null; return took;
    }

    /* ----- a tick of everything ----- */
    function crash(o) {                                         // the ship against the asteroids, as in the test flight
      const { s, u, p } = o, rr = o.hull.reach, way = u.thrust || s.dash ? 1 : u.back ? -1 : 0, see = o === M.me || seen(s.x, s.y);
      for (let i = Math.floor((s.x - rr) / 10); i <= Math.floor((s.x + rr) / 10); i++) for (let j = Math.floor((s.y - rr) / 10); j <= Math.floor((s.y + rr) / 10); j++) {
        const r = at(i, j); if (!r) continue; const h = C.bump(o.hull, s, p.mass, r, set.rocks > 0 ? clamp(r.q.hp / (C.health(r.r) * set.rocks), 0, 1) : 0, rnd); if (!h) continue;
        const t = o.contacts.get(r.key) || { last: -99, hit: -99 }, fresh = M.tick - t.last > 6, press = way !== 0 && way * (Math.cos(s.r) * h.ox + Math.sin(s.r) * h.oy) < .15, v = Math.hypot(s.vx, s.vy), wide = clamp(Math.round(h.face.length * .3), 1, 7); t.last = M.tick; o.contacts.set(r.key, t); let damage = 0;
        const along = (n, d) => { if (see) for (let k = 0; k < n; k++) flash(h.face[Math.floor(rnd() * h.face.length)], d); };
        if (fresh && (press || h.speed > .06) || press && M.tick - t.hit >= C.BEAT) { t.hit = M.tick; damage = C.strike(h, s, p.mass, s.dash ? p.dash.speed : p.speed, press); along(wide, Math.min(90, damage) / Math.sqrt(wide)); }
        if (press || v > .05) { damage += C.grindDamage(h); if (h.grind > .1 && M.tick % 3 === 0) along(Math.ceil(wide / 2), 1 + 4 * h.grind); }
        if (damage) { const took = chip(r, damage, o); if (o.safe <= 0) wound(o, took, null, null, true); if (!alive(o)) return; }
      }
      if (M.tick % 60 === 0) o.contacts.forEach((t, k) => { if (M.tick - t.last > 60) o.contacts.delete(k); });
    }
    function move(o) {
      const { s, u, p } = o; o.was = { x: s.x, y: s.y, r: s.r }; const vx = s.vx, vy = s.vy;
      if (o.safe > 0) { o.safe--; if (u.fire && o.safe < SAFE - TICK / 2) o.safe = 0; } if (o.undock > 0) o.undock--;
      C.step(p, s, u); if (set.friction !== 1) { const k = (1 - set.friction) * (1 - p.hold); s.vx += vx * k; s.vy += vy * k; const v = Math.hypot(s.vx, s.vy), top = 4 * Math.max(p.speed, p.dash ? p.dash.burst : 0); if (v > top) { s.vx *= top / v; s.vy *= top / v; } }
      if (M.final) { const t = Math.min(1, (M.tick - M.final) / 36000), R0 = Math.sqrt(t) * half * 1.3, x = d1(s.x), y = d1(s.y), d = Math.hypot(x, y) || 1, k = (R0 - d) * .003 * t; s.vx += x / d * k; s.vy += y / d * k; }
      crash(o); if (!alive(o)) return; o.shield = Math.min(o.arm.full, o.shield + o.arm.back * (M.final ? clamp(2 - (M.tick - M.final) / (150 * TICK), 0, 1) : 1));       // (a rule of our own: from minute 2.5 to 5 of the last phase shields stop coming back, so two ships cannot fight forever)
      if (u.fire) for (const q of C.trigger(o.guns, s, M.tick, 1)) { q.v.shots.forEach((b, j) => o.queue.push({ q, j, from: { r: s.r, vx: s.vx, vy: s.vy }, at: M.tick + Math.round(b.delay * TICK) })); o.kicks.push(q.g); }
      if (o.queue.length) o.queue = o.queue.filter(b => { if (b.at > M.tick) return true; const q = C.shot(b.q.g, b.q.v, b.j, { ...s, ...b.from }, o.model.unit, 1, rnd); q.o = o; q.heal = o.heal; q.wide = C.leastShot(q.damage).thick / 3; M.shots.push(q); return false; });
      for (const g of o.kicks.splice(0)) C.kickLean(o.lean, g, C.recoil(g, s)); C.swing(o.lean); D.count(o); C.glint(o, M.calm); o.flame += ((u.thrust || s.dash ? 1 : 0) - o.flame) * .15;
      if (u.launch && o.arm2 && o.ammo[o.arm2] > 0 && M.tick >= o.armAt) { o.armWait = TICK / W.TYPES[o.arm2].rate; o.armAt = M.tick + o.armWait; o.ammo[o.arm2]--; const w = W.make(o.arm2, s, M.tick); w.o = o; M.arms.push(w); o.safe = 0; if (!o.ammo[o.arm2]) o.arm2 = STORE.map(q => q[0]).find(t => o.ammo[t] > 0) || null; }
    }
    // the things around a point that something of the ship o can hit, moved to the side of the map where the point is
    function around(x, y, r, o, own) {
      const out = []; for (const f of M.ships) { if (!(own ? !foes(o, f) && f !== o : foes(o, f)) || !(own ? alive(f) && !f.dock : open(f))) continue; const dx = d1(f.s.x - x), dy = d1(f.s.y - y), l = r + f.hull.reach; if (Math.abs(dx) < l && Math.abs(dy) < l) out.push({ ...shape(f), x: x + dx, y: y + dy, vx: f.s.vx, vy: f.s.vy, ship: f }); }
      for (const h of M.stations) if (h.alive && (own ? h.team === o.team : h.team !== o.team)) { const l = r + 2 * h.k * h.size; if (Math.abs(d1(h.x - x)) > l || Math.abs(d1(h.y - y)) > l) continue; for (const m of h.modules) { if (!m.alive) continue; const dx = d1(m.px - x), dy = d1(m.py - y); if (Math.hypot(dx, dy) < r + h.k) out.push({ ...core(m), x: x + dx, y: y + dy, vx: h.vx, vy: h.vy }); } }
      return out;
    }
    const tip = q => { const [x, y] = C.shotAt(q); return [x + Math.cos(q.a) * q.body, y + Math.sin(q.a) * q.body]; };
    function fly(q) {
      const a = q.age ? q.tip : [q.x, q.y]; q.age += 1 / TICK; if (q.age >= q.life) return false; const b = q.tip = tip(q), l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = C.hit(a, b, at);
      let L = around(b[0], b[1], l + 1, q.o); if (M.arms.length) for (const w of M.arms) if (foes(q.o, w.o)) { const x = near(w.x, b[0]), y = near(w.y, b[1]); if (Math.abs(x - b[0]) < l + 3 && Math.abs(y - b[1]) < l + 3) L.push({ ...W.body(w), x, y }); }
      if (q.heal) L = around(b[0], b[1], l + 1, q.o, true).filter(f => (f.ship ? f.ship.shield < f.ship.arm.full : f.module.shield < f.module.full)); const f = L.length ? A.struck(a, b, L, q.wide) : null;
      if (f && !(h && Math.hypot(h.x - a[0], h.y - a[1]) < f.far)) {
        const t = f.body, v = q.damage * set.damage;
        if (q.heal) { const o = t.ship || t.module; o.shield = Math.min(t.ship ? o.arm.full : o.full, o.shield + .5 * v); if (t.ship) o.glint = C.GLINT; q.o.score += .1 * v; }
        else if (t.arm) { t.arm.shield -= v; flash(f, v); } else if (t.module) { flash(f, v); batter(t.module, v, q.o); } else wound(t.ship, v, q.o, f); return false;
      }
      if (!h) return true; flash(h, q.damage); chip(h.rock, q.damage, q.o); return false;
    }
    function weapon(w) {
      const L = around(w.x, w.y, 80, w.o); W.step(w, L); const h = W.contact(w, L, at); if (!h && !W.spent(w)) return true; if (h) { w.x = h.x; w.y = h.y; } const t = w.t;
      for (let i = Math.floor((w.x - t.area) / 10); i <= Math.floor((w.x + t.area) / 10); i++) for (let j = Math.floor((w.y - t.area) / 10); j <= Math.floor((w.y + t.area) / 10); j++) { const r = at(i, j), v = r && W.harm(t, Math.hypot(r.x - w.x, r.y - w.y) - r.r); if (v) chip(r, v, w.o); }
      for (const f of around(w.x, w.y, t.area + 1, w.o)) { const v = W.harm(t, W.gap(w, f)) * set.damage; if (v < .5) continue; if (f.module) { batter(f.module, v, w.o); continue; } const a = Math.atan2(f.y - w.y, f.x - w.x), k = W.push(v, f.ship.p.mass); f.ship.s.vx += k * Math.cos(a); f.ship.s.vy += k * Math.sin(a); wound(f.ship, v, w.o, { x: f.x, y: f.y, out: a + Math.PI }); }
      boom(w.x, w.y, W.fire(t)); return false;
    }
    function gems() {
      const S = M.ships.filter(o => alive(o) && !o.dock); for (const o of S) spill(o);
      M.gems = M.gems.filter(g => {
        g.age++; if (g.by) return ++g.eaten < G.FLY; if (g.age >= G.STAY + G.SHRINK) return false; if (g.age < G.WAIT) return true; const [x, y] = G.at(g), r = G.size(g); let mine = false;
        for (const o of S) {
          const l = o.hull.reach + r + .5, dx = d1(x - o.s.x), dy = d1(y - o.s.y); if (Math.abs(dx) > l || Math.abs(dy) > l) continue; const touch = Math.hypot(dx, dy) < A.radius(shape(o), Math.atan2(dy, dx)) + r + .5; if (!touch) continue;
          if (g.from === o && g.age < 4 * G.WAIT) { mine = true; continue; } if (o.gems >= o.cargo || g.only && g.only !== o && g.age < g.till) continue;
          o.gems = Math.min(o.cargo, o.gems + g.value); o.score += g.value; g.x += near(x, o.s.x) - x; g.y += near(y, o.s.y) - y; g.by = o; if (seen(x, y)) M.fx.notes.push({ n: g.value, x: near(x, M.eye.x) - M.eye.x, y: near(y, M.eye.y) - M.eye.y, age: 0 }); break;
        }
        if (g.from && g.age > 8 && !mine) g.from = null; return true;
      }); if (M.gems.length > MOSTGEMS) M.gems.splice(0, M.gems.length - MOSTGEMS);
    }
    function meet() {                                           // ships of different sides that touch
      const S = M.ships.filter(open); for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
        const a = S[i], b = S[j]; if (!foes(a, b) || !alive(a) || !alive(b)) continue; const dx = d1(b.s.x - a.s.x), dy = d1(b.s.y - a.s.y), l = a.hull.reach + b.hull.reach; if (Math.abs(dx) > l || Math.abs(dy) > l) continue;
        const X = b.s.x, Y = b.s.y; b.s.x = a.s.x + dx; b.s.y = a.s.y + dy; const h = D.clash(a, b); b.s.x = X; b.s.y = Y; if (!h) continue; const some = () => h.face[Math.floor(rnd() * h.face.length)];
        if (h.blow) for (let k = 0; k < 3; k++) flash(some(), clamp(h.a + h.b, 4, 60)); const va = h.a * set.damage, vb = h.b * set.damage; wound(a, va, b, h.blow ? some() : null, true); wound(b, vb, a, h.blow ? some() : null, true);
      }
    }
    function end() {
      if (M.over) return; const S = M.ships.filter(o => !o.out);
      if (team) { const L = M.stations.filter(h => h.alive); if (L.length <= 1) M.over = { team: L.length ? L[0].team : null }; }
      else if (M.final) { const T = new Set(S.map(o => (o.team === null ? 's' + o.id : o.team))); if (T.size <= 1) M.over = { team: S.length ? S[0].team : null, ship: S.length && S[0].team === null ? S[0] : null }; }
      if (M.over) M.over.tick = M.tick;
    }
    function finale() {                                         // the last phase of Survival: one life each, nobody comes back, and gravity bends the ways of all ships
      M.final = M.tick; news('Survival starts: one life each, the last one wins'); for (const o of M.ships) { if (o.down) spawn(o); o.lives = 1; }
    }
    M.finale = () => { if (!team && !M.final) finale(); };
    M.step = () => {
      M.tick++; if (!team && !M.final && (M.tick >= set.finalTime * 60 * TICK || set.finalLevel < 8 && M.ships.some(o => o.level >= set.finalLevel))) finale();
      for (const o of M.ships) if (o.bot && !o.out) think(o);
      for (const h of M.stations) { station(h); if (h.alive && (M.tick + 7 * h.team) % 60 === 0) rally(h); }
      for (const o of M.ships) {
        if (o.out) continue; if (o.down) { if (--o.down <= 0) spawn(o); continue; } if (!o.dock) { move(o); continue; }
        const m = o.dock; o.was = { x: o.s.x, y: o.s.y, r: o.s.r }; o.s.x = near(m.px, o.s.x); o.s.y = near(m.py, o.s.y); o.s.r = wrap(m.r + Math.PI); o.flame = 0; o.shield = Math.min(o.arm.full, o.shield + 4 * o.arm.back + o.arm.full / 600); o.s.energy = Math.min(o.p.energy, o.s.energy + o.p.reload); C.swing(o.lean); C.glint(o, M.calm);
        if (M.tick - o.docked >= DOCK) leave(o);
      }
      meet(); M.shots = M.shots.filter(fly); if (M.arms.length) M.arms = M.arms.filter(weapon); gems(); end();
      const f = M.fx; if (M.eye) { for (const q of f.sparks) q.age += 1 / TICK; f.sparks = f.sparks.filter(q => q.age < q.life); if (f.sparks.length > 1500) f.sparks.splice(0, f.sparks.length - 1500); for (const l of f.lights) l.power *= .9; f.lights = f.lights.filter(l => l.power > .02); f.notes = f.notes.filter(n => ++n.age < G.NOTE); }
    };

    /* ----- the bots ----- */
    const SKILL = { easy: { wait: 40, look: 45, waste: .5 }, normal: { wait: 24, look: 60, waste: .2 }, hard: { wait: 14, look: 75, waste: 0 } }[set.skill];
    const share = o => (o.shield + .5 * o.gems) / (o.arm.full + .5 * o.cargo), body = (o, f) => ({ s: { x: near(f.s.x, o.s.x), y: near(f.s.y, o.s.y), vx: f.s.vx, vy: f.s.vy, r: f.s.r }, p: f.p, reach: f.hull.reach, share: share(f) });
    function steer(o, x, y, stop = 0) {                         // fly to a place, round the asteroids; stop: how far from it to rest
      const { s, u, p } = o, dx = d1(x - s.x), dy = d1(y - s.y), d = Math.hypot(dx, dy) || 1e-6; u.rcs = true; u.back = false; u.fire = false;
      const vx = dx / d * p.speed, vy = dy / d * p.speed; u.aim = d < 1e-3 ? s.r : Math.atan2(vy - .6 * (s.vy - vy * (s.vx * dx + s.vy * dy) / d / Math.max(1e-6, p.speed)), vx - .6 * (s.vx - vx * (s.vx * dx + s.vy * dy) / d / Math.max(1e-6, p.speed)));
      const off = Math.abs(wrap(u.aim - s.r)), v = Math.hypot(s.vx, s.vy), glide = v * v > 0 ? v / Math.max(1e-6, 1 - p.hold) * .5 : 0; u.thrust = off < .9 && d > stop + Math.min(glide, 12) * (stop ? 1 : .25); dodge(o, d); return d;
    }
    function dodge(o, d, spare) {                               // an asteroid or a foreign station on the way: turn off to the side with more room
      const { s, u } = o, v = Math.hypot(s.vx, s.vy), way = u.thrust ? s.r : Math.atan2(s.vy, s.vx); if (!u.thrust && v < .08) return; const see = 6 + o.hull.reach + 45 * v, c = Math.cos(way), n = Math.sin(way), wide = .8 * o.hull.reach + .8; let block = null, first = Infinity;
      const test = (x, y, r) => { const on = x * c + y * n, side = y * c - x * n; if (on > -r && on - r < see && Math.abs(side) < r + wide && on < first && Math.hypot(x, y) - r < d) { first = on; block = { x, y, r, side }; } };
      for (let i = Math.floor((s.x - see) / 10); i <= Math.floor((s.x + see) / 10); i++) for (let j = Math.floor((s.y - see) / 10); j <= Math.floor((s.y + see) / 10); j++) { const r = at(i, j); if (r && r.q !== spare) test(r.x - s.x, r.y - s.y, r.r); }
      for (const h of M.stations) if (h.alive && h.team !== o.team && far(h, s) < see + 2 * h.k * h.size) for (const m of h.modules) if (m.alive) test(d1(m.px - s.x), d1(m.py - s.y), WIDE[m.type] * h.k);
      if (!block) return; const gap = Math.asin(Math.min(1, (block.r + wide + 1) / Math.max(1e-6, Math.hypot(block.x, block.y)))); u.aim = wrap(Math.atan2(block.y, block.x) - Math.sign(block.side || 1) * Math.min(1.7, gap)); u.thrust = Math.abs(wrap(u.aim - s.r)) < 1.3;
    }
    function shootAt(o, x, y, r, vx = 0, vy = 0) {              // turn the main gun to a thing that does not fight back, keep the distance, fire
      const { s, u } = o, g = o.gun, dx = d1(x - s.x), dy = d1(y - s.y), d = Math.hypot(dx, dy), keep = r + o.hull.reach + (g ? clamp(.35 * g.range, 3, 14) : 0); u.back = false; u.rcs = true;
      if (!g) { u.aim = Math.atan2(dy, dx); u.thrust = true; u.fire = !!o.p.dash && Math.abs(wrap(u.aim - s.r)) < .2 && d < 25; return d; }
      if (d > .85 * g.range) { steer(o, x, y); return d; } const q = D.lead(s, { x: s.x + dx, y: s.y + dy, vx, vy }, g.speed); u.aim = q.a - g.off; u.thrust = d > keep && Math.cos(wrap(Math.atan2(dy, dx) - s.r)) > .6; u.back = d < .6 * keep && Math.cos(wrap(Math.atan2(dy, dx) - s.r)) > .5;
      u.fire = Math.abs(wrap(s.r + g.off - q.a)) < Math.max(.06, Math.atan(.6 * r / d)); return d;
    }
    function spend(o) {                                         // what to do with the gems on board
      const m = o.mind, L = choices(o), total = o.ups.reduce((a, b) => a + b, 0);
      if (o.gems >= o.cargo) { if (team && !L.length || team && m.deposit === undefined && rnd() < .3 * (M.stations[o.team].level < 4 ? 1 : .3)) m.deposit = true; if (!m.deposit && L.length && evolve(o, L.length > 1 && m.love * o.level * 3.7 % 1 > .5 ? 1 : 0)) { m.want = Math.floor((.15 + .6 * m.build * rnd()) * 8 * o.level); m.order = null; return; } if (!L.length && !team) m.want = 99; }
      if (m.deposit || o.level >= 7) return; if (!m.order) { const w = [1, .7, .8, 1.1, 1.4, .8, .9, .7].map((v, i) => [v * (.4 + rnd()), i]); m.order = w.sort((a, b) => b[0] - a[0]).map(q => q[1]); }
      if (total < m.want && o.gems >= priceOf(o) && priceOf(o) > 0 && o.gems > .3 * o.cargo) { const i = m.order.find(k => o.ups[k] < o.level); if (i !== undefined) upgrade(o, i); }
    }
    function plan(o) {                                          // now and then: what does this ship do next?
      const m = o.mind, s = o.s, home = team ? M.stations[o.team] : null; spend(o); if (o.fresh) { o.fresh = false; m.deposit = undefined; m.want = m.want || Math.floor(3 * rnd() * o.level); }
      let foe = null, best = Infinity; for (const f of M.ships) { if (!foes(o, f) || !open(f)) continue; const d = far(f.s, s), v = d * (1 + .25 * Math.max(0, f.level - o.level)) * (f === m.foe ? .7 : 1); if ((d < SKILL.look || M.final && M.tick - M.final > 40 * TICK) && v < best) { best = v; foe = f; } } if (foe !== m.foe) { m.foe = foe; o.brain.seen = []; o.brain.mode = 'fight'; o.brain.until = 0; }
      const mine = share(o), power = foe ? foe.level - o.level : 0, dist = foe ? far(foe.s, s) : Infinity, close = o.gun ? o.gun.range + 12 : 40;
      if (foe && dist < 50 && (mine < .22 || power >= 2 && dist < 40) && m.brave < .95 && !M.final) { m.goal = 'flee'; return; }
      const r0 = home && home.raid && home.raid.with.has(o) && o.shield > .25 * o.arm.full ? home.raid : null; if (r0 && !(foe && dist < 14 && M.tick - o.hitAt < 2 * TICK && r0.go)) { m.goal = r0.go ? 'raid' : 'muster'; m.at = r0.at; return; }       // (together with the others)
      if (foe && (dist < close && (M.tick - o.hitAt < 5 * TICK || power <= 0 && m.brave > .65 && mine > .6) || M.final || !team && o.level >= set.maxLevel) && (mine > .35 || M.final)) { m.goal = M.final && dist > 45 ? 'hunt' : 'fight'; return; }
      if (m.goal === 'rest' && o.shield < .7 * o.arm.full && !(foe && dist < 35)) return; if (o.shield < .3 * o.arm.full && !(foe && dist < 35)) { m.goal = 'rest'; return; }
      if (home && M.tick - home.hit < 6 * TICK && home.by && o.level > 1 && (far(home, s) < 90 || home.modules.some(q => q.alive && q.shield < .7 * q.full)) && far(home, s) < half * (.5 + m.brave)) { m.goal = 'defend'; return; }
      if (home && (m.deposit || o.gems >= .7 * o.cargo && !choices(o).length)) { const L = home.modules.filter(q => q.alive && q.type === 'deposit'); if (L.length && o.level < 7) { m.goal = 'deposit'; m.at = L.sort((a, b) => far({ x: a.px, y: a.py }, s) - far({ x: b.px, y: b.py }, s))[0]; return; } }
      if (o.gems < o.cargo) {
        let g = null, v = 0; for (const q of M.gems) { if (q.by || q.age > G.STAY - 60 || q.only && q.only !== o && q.age < q.till) continue; const x = d1(q.x - s.x), y = d1(q.y - s.y); if (Math.abs(x) > 45 || Math.abs(y) > 45) continue; const w = Math.sqrt(q.value) / (6 + Math.hypot(x, y)); if (w > v) { v = w; g = q; } } if (g) { m.goal = 'collect'; m.gem = g; return; }
        if (m.rock && !m.rock.back && far(m.rock, s) < 60 && m.goal === 'mine') return; let r = null; v = 0; const reach2 = Math.sqrt(o.level) * 1.4 + 1.2, ci = Math.floor(s.x / 10), cj = Math.floor(s.y / 10);
        for (let n = 6; !r && n <= 24; n *= 2) for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const q = rocks[cell(i + S0, j + S0)]; if (!q || q.back) continue; const w = (q.r > reach2 ? .3 : 1) * q.r * q.r / (15 + far(q, s)) * (.6 + .8 * rnd()); if (w > v) { v = w; r = q; } }
        if (r) { m.goal = 'mine'; m.rock = r; return; }
      }
      if (foe) { m.goal = 'fight'; return; } m.goal = 'roam'; if (!m.to || far(m.to, s) < 25) m.to = { x: (rnd() - .5) * full, y: (rnd() - .5) * full };
    }
    function think(o) {
      const m = o.mind, { s, u } = o; u.launch = false; if (o.down) return;
      if (o.dock) { u.fire = false; if (M.tick - o.docked > 3 * TICK && (o.shield > .95 * o.arm.full || M.tick - o.docked > 20 * TICK)) { m.deposit = undefined; if (set.skill !== 'easy') for (const [t, c] of STORE) if (o.credits >= 2 * c && rnd() < .4) buy(o, t); leave(o); } return; }
      if (M.tick >= m.next) { m.next = M.tick + SKILL.wait + Math.floor(rnd() * 10); plan(o); }
      const f = m.foe && open(m.foe) ? m.foe : null;
      switch (m.goal) {
        case 'fight': if (!f) { m.next = 0; u.fire = false; break; } {
          const c = D.pilot(o.brain, { s, p: o.p, reach: o.hull.reach, share: share(o), gun: o.gun }, body(o, f), M.tick, at, rnd); Object.assign(u, c);
          if (o.arm2 && set.skill !== 'easy') { const t = W.TYPES[o.arm2], d = far(f.s, s), to = Math.atan2(d1(f.s.y - s.y), d1(f.s.x - s.x)); u.launch = t.still ? d < 15 && Math.abs(wrap(to - s.r)) > 2 : d < 40 && d > .6 * t.area && Math.abs(wrap(to - s.r)) < .3 && rnd() < .03; } } break;
        case 'hunt': if (f) steer(o, f.s.x, f.s.y); else m.next = 0; break;
        case 'flee': if (!f) { m.next = 0; break; } { const a = Math.atan2(d1(s.y - f.s.y), d1(s.x - f.s.x)); steer(o, s.x + 60 * Math.cos(a), s.y + 60 * Math.sin(a)); if (o.p.dash) u.fire = s.energy > .5 * o.p.energy; if (o.arm2 && W.TYPES[o.arm2].still) u.launch = far(f.s, s) < 35 && rnd() < .05; } break;
        case 'collect': if (!m.gem || m.gem.by || m.gem.age > G.STAY + G.SHRINK) { m.next = Math.min(m.next, M.tick + 4); u.fire = false; break; } { const [x, y] = G.at(m.gem); steer(o, x, y); } break;
        case 'mine': if (!m.rock || m.rock.back) { m.next = Math.min(m.next, M.tick + 12); u.fire = false; u.thrust = false; break; } shootAt(o, m.rock.x, m.rock.y, m.rock.r); if (u.thrust) dodge(o, 1e9, m.rock); if (rnd() < .3 * SKILL.waste) u.fire = false; break;
        case 'deposit': steer(o, m.at.px, m.at.py); if (!m.at.alive) m.next = 0; break;
        case 'defend': { const h = M.stations[o.team], b = h.by && open(h.by) ? h.by : null; if (b && far(b.s, s) < 60) { if (m.foe !== b) { m.foe = b; o.brain.seen = []; } m.goal = 'fight'; } else steer(o, b ? b.s.x : h.x, b ? b.s.y : h.y, 10); } break;
        case 'raid': if (!m.at.alive) { m.next = 0; break; } { const h = m.at.station; shootAt(o, m.at.px, m.at.py, WIDE[m.at.type] * h.k, h.vx, h.vy); if (o.arm2 && !W.TYPES[o.arm2].still) u.launch = far({ x: m.at.px, y: m.at.py }, s) < 35 && rnd() < .05; } break;
        case 'muster': { const r = M.stations[o.team].raid; if (r) steer(o, r.x + 14 * Math.cos(2.4 * o.id), r.y + 14 * Math.sin(2.4 * o.id), 6); else m.next = 0; } break;
        case 'rest': u.fire = u.thrust = u.back = false; u.rcs = true; break;
        default: if (m.to) steer(o, m.to.x, m.to.y, 10);
      }
    }

    // Ships of a team attack together: now and then its strongest ones fly to a station of another team and all shoot at the same part of it.
    function rally(h) {
      const r = h.raid; if (r) {
        for (const o of r.with) if (o.team !== h.team || o.out) r.with.delete(o); if (!r.target.alive || M.tick > r.until || ![...r.with].some(alive)) { h.raid = null; h.calm = M.tick + TICK * (120 + 120 * rnd()); return; }
        if (!r.at.alive) r.at = weakest(r.target, r.at);
        if (!r.go) { const S = [...r.with].filter(alive), a = Math.atan2(d1(h.y - r.target.y), d1(h.x - r.target.x)), l = 65 + 2 * r.target.k * r.target.size; r.x = r.target.x + l * Math.cos(a); r.y = r.target.y + l * Math.sin(a); if (S.filter(o => far(o.s, r) < 35).length >= .7 * r.with.size || M.tick > r.since + 100 * TICK) { r.go = true; r.until = M.tick + 150 * TICK; } } return;
      }
      if (M.tick < (h.calm === undefined ? (h.calm = TICK * (480 + 120 * rnd())) : h.calm)) return; const best = ships[ships.length - 1].level, S = M.ships.filter(o => o.bot && o.team === h.team && alive(o) && !o.dock && o.level >= Math.min(M.tick > 1200 * TICK ? 3 : 4, set.maxLevel, best) && o.shield > .6 * o.arm.full).sort((a, b) => b.level - a.level || b.mind.brave - a.mind.brave);
      const all = M.ships.filter(o => o.bot && o.team === h.team).length; h.calm = M.tick + 10 * TICK; if (S.length < Math.max(1, .4 * all)) return; const L = M.stations.filter(q => q.alive && q !== h).sort((a, b) => a.level - b.level + (rnd() - .5) * 2 + (far(a, h) - far(b, h)) / full); if (!L.length) return;
      h.raid = { target: L[0], at: weakest(L[0], null), since: M.tick, x: h.x, y: h.y, go: false, until: M.tick + 240 * TICK, with: new Set(S.slice(0, Math.max(1, Math.ceil(.7 * all)))) };
    }
    const weakest = (h, from) => h.modules.filter(m => m.alive && m.type !== 'structure').sort((a, b) => (from ? Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y) : a.shield / a.full - b.shield / b.full || a.id - b.id))[0] || h.modules[0];

    /* ----- who plays ----- */
    const T = set.teams, names = NAMES.slice().sort(() => rnd() - .5); if (player) M.me = join('You', T ? 0 : null, false);
    for (let i = 0; i < set.bots; i++) join(names[i % names.length] + (i >= names.length ? ' ' + (1 + Math.floor(i / names.length)) : ''), T ? (i + (player ? 1 : 0)) % T : null, true);
    M.table = () => M.ships.slice().sort((a, b) => a.out - b.out || b.score - a.score);
    return M;
  }
  return { STATS, HUES, TEAMS, STORE, LIMITS, MODULES, WIDE, SAFE, DOCK, has, settings, series, fit, layout, strength, scaleOf, create };
});
