// The rules of three more modes of Starblast.io as matches of the Studio: Deathmatch, Battle Royale and Invasion, with any ship series.
// They follow the wiki of the game (January 2027) and its public page, written anew here. What the server of the game decides is an estimate: where things appear, how the bots play, how gems are spread
// over the aliens of a wave. ArcadeCore has no page in it; MatchCore (match.js) moves the ships and asks it for the rules, as it asks ModeCore (modes.js) for those of the game mods.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'), require('./gamemode.js'), require('./aliens.js'));
  else root.ArcadeCore = factory(root.FlightCore, root.GameCore, root.AlienCore);
})(typeof self !== 'undefined' ? self : this, function (C, Game, A0) {
  const TICK = C.TICK, TAU = 2 * Math.PI, wrap = C.wrap, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ----- the settings: [the least, the most, step, standard value] ----- */
  const factors = speed => ({ speed: [.1, 3, .1, speed], friction: [0, 2, .1, 1], damage: [.1, 5, .1, 1], shieldRegen: [0, 5, .1, 1], energyRegen: [0, 5, .1, 1] }), still = L => { const q = { ...L }; delete q.shieldRegen; delete q.energyRegen; return q; };
  const LIMITS = {
    invasion: { bots: [0, 11, 1, 5], map: [20, 100, 2, 30], pattern: [1, 9999, 1, 1], waves: [1, 10, 1, 10], foes: [.1, 5, .1, 1], crystal: [0, 5, .1, 1], rocks: [0, 5, .1, 1], lives: [1, 6, 1, 3], maxLevel: [1, 7, 1, 7], ...factors(1), statCost: [0, 5, .1, 1], shipCost: [.1, 5, .1, 1] },
    deathmatch: { bots: [1, 39, 1, 11], map: [20, 100, 2, 20], pattern: [1, 9999, 1, 1], points: [1, 100, 1, 12], rounds: [1, 9, 1, 3], tier: [0, 7, 1, 0], rocks: [0, 10, .5, 5], ...factors(1.25) },
    battleroyale: { bots: [1, 59, 1, 19], map: [20, 200, 2, 60], pattern: [1, 9999, 1, 1], warmup: [5, 120, 5, 30], sun: [1, 20, 1, 4], supply: [.2, 5, .2, 1], tier: [0, 7, 1, 0], rocks: [0, 5, .1, .5], ...still(factors(1)) },
  };
  const FIXED = { teams: 0, crystal: 0, rocks: 1, lives: 1, maxLevel: 7, statCost: 1, shipCost: 1, finalTime: 1e6, finalLevel: 8, pattern: 1, healing: false, shieldRegen: 0, energyRegen: 0 };       // what the engine asks for and a mode does not have
  const is = id => Object.prototype.hasOwnProperty.call(LIMITS, id);

  /* ----- the waves of an invasion, after the wiki: [second, type, level, how many, over so many seconds], and the gems of each wave from all sources ----- */
  const WAVES = [
    [[0, 10, 1, 22, 40], [60, 10, 1, 30, 60], [120, 10, 2, 5, 20]],
    [[0, 10, 1, 14, 30], [20, 10, 2, 10, 40], [60, 11, 1, 12, 40], [100, 10, 4, 1, 0]],
    [[0, 10, 2, 16, 40], [30, 11, 1, 12, 40], [70, 11, 2, 8, 30], [110, 12, 1, 1, 0]],
    [[0, 16, 1, 12, 40], [50, 16, 1, 14, 50]],
    [[0, 14, 1, 10, 40], [25, 11, 3, 4, 30], [50, 10, 3, 6, 40], [80, 16, 2, 4, 30], [110, 15, 1, 2, 20]],
    [[0, 17, 1, 12, 40], [40, 17, 2, 8, 40], [70, 14, 2, 8, 30], [110, 19, 2, 1, 0]],
    [[0, 16, 3, 10, 40], [50, 19, 1, 2, 10], [100, 12, 2, 1, 0]],
    [[0, 16, 3, 8, 30], [60, 16, 4, 2, 5], [120, 17, 3, 30, 60]],
    [[0, 14, 3, 10, 40], [30, 18, 2, 8, 40], [60, 16, 3, 8, 30], [90, 17, 2, 10, 40], [120, 15, 1, 2, 5], [130, 15, 2, 1, 0]],
    [[0, 11, 3, 14, 40], [40, 16, 3, 10, 40], [90, 15, 1, 5, 20], [140, 20, 2, 1, 0]],
  ], GEMS = [510, 665, 1110, 1300, 1900, 2140, 2100, 3080, 3680, 5150], ESCORT = 90;      // ESCORT: every so many seconds the last boss calls two saucers
  const BREEDS = [...new Set([...WAVES.flat().map(q => q[1]), 11])];      // the types of aliens whose models an invasion needs

  /* ----- the rules ----- */
  // M: the match; A: what the engine lends: { set, by, rnd, news, wear, spawn, die, clear(x, y, gap), item(type, x, y, seconds), alien(type, level, x, y, more), work(o), spend(o), first }. -> as ModeCore.play, and besides:
  // grow: ships dig and are upgraded as in Survival; anonymous(o): name and color are hidden; shown(o): on the radar; sun(): 0 .. 1, how strong the field of the sun is; ore(n, r, o): the gems of a broken asteroid; slain(a, o): an alien was destroyed; share: how much of the lost gems falls out
  function play(id, M, A) {
    const { set, by, rnd, news } = A, sec = n => Math.round(n * TICK), any = L => L[Math.floor(rnd() * L.length)], mix = L => { const out = L.slice(); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; };
    const live = o => !o.down && !o.out, codes = [...by.values()].map(e => e.code), tierOf = c => Math.floor(c / 100), tiers = [...new Set(codes.map(tierOf))], far = M.far, full = l => 20 * l * l, who = () => M.me || M.seen || M.ships[0];
    const R = { id, teams: null, by: '', field: null, rows: null, idle: () => false, immune: () => false, tune: null, tools: () => [], use: () => false, tint: () => null, offer: () => null, marks: () => [], order: null, orders: false, grow: false, share: 1, anonymous: () => false, shown: () => true, sun: () => 0, choose: () => false };
    const take = (o, code) => { A.wear(o, code); o.shield = o.arm.full; o.s.energy = o.p.energy; };
    R.choose = (o, i) => { const L = R.offer(o), c = L && L.codes[i]; if (c === undefined || c === null || !live(o)) return false; take(o, c); if (R.took) R.took(o); return true; };
    // a free place somewhere on the map, as far from the others as a few tries find it. wide: half the side of the square it lies in
    function place(o, wide = M.half) {
      let best = null, v = -1; for (let i = 0; i < 40; i++) { const x = (2 * rnd() - 1) * wide, y = (2 * rnd() - 1) * wide; if (!A.clear(x, y, i < 25 ? 4 : 1.5)) continue; let d = Infinity; for (const f of M.ships) if (f !== o && f.s && live(f)) d = Math.min(d, far({ x, y }, f.s)); if (d > v) { v = d; best = { x, y }; } if (i > 12 && best) break; }
      return { ...(best || { x: 0, y: 0 }), r: rnd() * TAU };
    }
    /* what the bots share */
    const share = o => (o.shield + .5 * o.gems) / (o.arm.full + .5 * Math.max(1, o.cargo)), aimAt = (o, f) => { if (o.mind.foe !== f) { o.mind.foe = f; o.brain.seen = []; o.brain.mode = 'fight'; o.brain.until = 0; } }, go = (o, x, y, stop = 0) => { o.mind.goal = 'go'; o.mind.to = { x, y }; o.mind.stop = stop; };
    const foes = o => M.ships.filter(f => f !== o && M.foes(o, f) && live(f) && !(f.safe > 0)), nearest = (o, L, worth = () => 1) => { let b = null, v = Infinity; for (const f of L) { const d = (8 + far(f.s, o.s)) * (f === o.mind.foe ? .75 : 1) / worth(f); if (d < v) { v = d; b = f; } } return b; };
    const chase = (o, f) => { aimAt(o, f); o.mind.goal = far(f.s, o.s) < (o.gun ? o.gun.range + 12 : 40) ? 'fight' : 'hunt'; }, roam = (o, wide = M.half) => { const m = o.mind; if (!m.way2 || far(m.way2, o.s) < 20 || M.tick > m.way2.till) m.way2 = { x: (2 * rnd() - 1) * wide, y: (2 * rnd() - 1) * wide, till: M.tick + sec(20) }; go(o, m.way2.x, m.way2.y); };
    const hitter = o => { const f = o.hitBy; return M.tick - o.hitAt < sec(4) && f && f !== o && f.s && live(f) && M.foes(o, f) && far(f.s, o.s) < 80 ? f : null; };
    ({ deathmatch, battleroyale, invasion })[id](); return R;

    /* Deathmatch: rounds in which everyone flies one of a few ships of one tier, fully upgraded. Each ship has a target: destroying it counts twice */
    function deathmatch() {
      const all = [...by.values()], near = set.tier ? tiers.slice().sort((a, b) => Math.abs(a - set.tier) - Math.abs(b - set.tier) || b - a)[0] : 0, groups = mix(Game.groups(all.map(e => ({ name: e.code, level: e.level })), { tiers: near ? [near] : undefined }).map(L => L.map(Number)));
      const PICK = sec(10), AFTER = sec(7), HUNT = sec(60); let round = 0, pick, start, pause = 0, last = null; R.share = .5; R.anonymous = o => !!M.me && o !== M.me;
      const stat = o => o.dm || (o.dm = { points: 0, wins: 0 }), aim = (o, f) => { const L = M.ships.filter(q => q !== o && !q.out); o.target = f && f !== o && !f.out ? f : L.length ? any(L) : null; o.aimed = M.tick; if (o === M.me && o.target && M.tick >= start) news('You have a new target: destroying it counts twice'); };
      function begin() { pick = groups[round++ % groups.length]; start = M.tick + PICK; pause = 0; M.shots = []; M.arms = []; M.gems = []; for (const o of M.ships) { stat(o).points = 0; o.target = null; take(o, any(pick)); A.spawn(o); } }
      begin(); R.code = () => any(pick); R.idle = () => M.tick < start; R.immune = () => M.tick < start || !!pause;
      R.spawn = o => { stat(o); return { ...place(o), safe: M.tick < start ? start - M.tick + sec(1) : sec(1.5), gems: Math.min(200, full(o.level) / 2) }; }; R.took = o => { o.gems = Math.min(200, full(o.level) / 2); };
      R.offer = () => (M.tick < start && pick.length > 1 ? { codes: pick, till: start } : null);
      R.change = o => { const m = o.mind; if (!live(o) || M.tick >= start) return; if (m.swapIn !== round) { m.swapIn = round; m.swap = rnd() < .5 ? start - PICK + sec(1 + 7 * rnd()) : Infinity; } if (M.tick < m.swap) return; m.swap = Infinity; const k = pick.map((c, i) => i).filter(i => pick[i] !== o.code); if (k.length && R.choose(o, any(k))) o.changes = (o.changes || 0) + 1; };       // half of the bots take another ship while there is time
      R.died = (o, k) => { if (k && k !== o && M.tick >= start && !pause) { const n = k.target === o ? 2 : 1; stat(k).points += n; k.score += n; } for (const q of M.ships) if (q.target === o && q !== o) aim(q, q === k ? null : k); aim(o, k); return sec(3); };
      const first = () => M.ships.slice().sort((a, b) => stat(b).points - stat(a).points || b.kills - a.kills);
      R.step = () => {
        if (pause) { if (M.tick >= pause) begin(); return; } if (M.tick < start) return; if (M.tick === start) { news('Destroy ships: the first one with {0} points wins the round', set.points); for (const o of M.ships) aim(o, null); } for (const o of M.ships) if (M.tick - o.aimed > HUNT || !o.target) aim(o, null);
        const L = first(); if (stat(L[0]).points < set.points) return; last = L[0]; stat(last).wins++; if (round < set.rounds) { news('{0} wins the round', last.call); pause = M.tick + AFTER; return; } const W = R.order(); M.over = { team: null, ship: W[0] };
      };
      R.order = () => M.ships.slice().sort((a, b) => stat(b).wins - stat(a).wins || stat(b).points - stat(a).points || b.score - a.score || b.kills - a.kills);
      R.plan = o => { const by2 = hitter(o), L = foes(o), f = nearest(o, L, q => (q === o.target ? 1.6 : 1) * (q === by2 ? 1.5 : 1) * (1.3 - .5 * share(q))); if (pause || !f) { roam(o); return; } if (share(o) < .25 && far(f.s, o.s) < 30 && o.p.speed > 1.03 * f.p.speed) { aimAt(o, f); o.mind.goal = 'flee'; return; }
        const m = o.mind, d = far(f.s, o.s); if (d < 50) { m.met = 1; m.wait = 0; } else if (m.met && d > 70 && !by2) { if (!m.wait) m.wait = rnd() < .4 ? M.tick + sec(1.5 + 2 * rnd()) : -1; if (m.wait > M.tick) { m.goal = 'still'; m.face = undefined; return; } m.met = 0; }       // after a fight some wait a moment, others go for the next one at once
        chase(o, f); };
      R.status = () => { const o = who(), L = first(), q = L[0] === o ? L[1] : L[0]; return { sides: [o, q].filter(Boolean).map(f => ({ name: R.anonymous(f) ? null : f.call, own: f === M.me, hue: M.hueOf(f), value: stat(f).points, wins: stat(f).wins })), of: set.points, clock: M.tick < start ? start - M.tick : pause ? pause - M.tick : null, wait: M.tick < start || !!pause, line: ['Round {0}', round] }; };
      R.marks = () => { const o = who(), f = o && o.target; return f && live(f) && live(o) && M.tick >= start ? [{ type: 'aim', x: f.s.x, y: f.s.y, r: f.hull.reach + 2, hue: 0, name: 'Target', point: true }] : []; };
    }

    /* Battle Royale: one life, nothing comes back on its own, supplies in marked zones, and a field round the sun that grows */
    function battleroyale() {
      const wish = set.tier || (tiers.includes(3) ? 3 : tiers.slice().sort((a, b) => Math.abs(a - 4) - Math.abs(b - 4))[0]), tier = tiers.slice().sort((a, b) => Math.abs(a - wish) - Math.abs(b - wish) || b - a)[0], row = codes.filter(c => tierOf(c) === tier), pick = mix(row).slice(0, 5).sort((a, b) => a - b), start = sec(set.warmup), sunAt = start + sec(60 * set.sun), GROW = sec(300), SEEN = sec(8), zones = [];
      let begun = false, gone = 0, next = 0; R.anonymous = o => !!M.me && o !== M.me; R.code = () => any(pick); R.immune = () => !begun; R.zones = zones; R.sun = () => clamp((M.tick - sunAt) / GROW, 0, 1);
      R.shown = o => !begun || o === M.me || M.tick - Math.max(o.hitAt, o.shotAt || -1e9, o.took2 || -1e9) < SEEN; R.spawn = o => ({ ...place(o, begun ? M.half : Math.min(M.half, 90)), safe: 0, gems: full(o.level) }); R.took = o => { o.gems = full(o.level); };
      R.offer = () => (!begun && pick.length > 1 ? { codes: pick, till: start } : null); R.died = (o, k) => { if (k && k !== o) k.score++; o.out = true; o.place = M.ships.length - gone++; return 1e9; };
      // what lies in a zone: shields and energy, and weapons. Late there are no more shields, so that it comes to an end (a rule of our own)
      const KINDS = ['shield', 'shield', 'shield', 'energy', 'energy', 'energy', 'energy', 'energy', 'rocket', 'missile', 'torpedo', 'mine', 'heavy'], HURRY = sunAt + GROW;
      const push = (x, y) => { const q = R.sun(); return Math.abs(Math.sqrt(q) * 1.3 * M.half - Math.hypot(x, y)) * q; };       // how hard the field is at a place: zones lie where a ship can stay. (In match.js it never takes more than 70 % of the engine, a rule of our own: who wants to gets through)
      function zone() { let p = null, v = Infinity; for (let i = 0; i < 40; i++) { const q = { x: (2 * rnd() - 1) * M.half, y: (2 * rnd() - 1) * M.half }, w = push(q.x, q.y) + 3 * rnd(); if (w < v) { v = w; p = q; } } zones.push({ x: p.x, y: p.y, r: 28, till: M.tick + sec(45), next: M.tick, left: 14 }); }
      R.step = () => {
        if (!begun) { if (M.tick < start) return; begun = true; for (const o of M.ships) { take(o, o.code); A.spawn(o); } M.shots = []; M.arms = []; news('The battle begins: one life, and only supplies fill your shield and energy'); next = M.tick; return; }
        if (M.tick === sunAt) news('The field of the sun grows: it pushes everything away from the middle');
        const L = M.ships.filter(live), want = clamp(Math.ceil(L.length / 4 * set.supply), 1, 10); if (M.tick >= next && zones.length < want) { zone(); next = M.tick + sec(5); if (zones.length === 1 && !R.told) { R.told = true; news('Supplies appear in the yellow zones on the radar'); } }
        for (const z of zones.slice()) { if (M.tick >= z.next && z.left > 0) { z.left--; z.next = M.tick + sec(1); let best = null, v = Infinity; for (let i = 0; i < 20; i++) { const a = rnd() * TAU, r = z.r * Math.sqrt(rnd()), x = z.x + r * Math.cos(a), y = z.y + r * Math.sin(a), w = push(x, y); if (w < v && A.clear(x, y, 1.5)) { v = w; best = [x, y]; } if (!w && best) break; } if (best) { let k = any(KINDS); if (k === 'shield' && M.tick > HURRY) k = 'energy'; A.item(k, ...best, 50); } } if (M.tick >= z.till) zones.splice(zones.indexOf(z), 1); }
        if (L.length <= 1) { const o = L[0] || null; if (o) o.place = 1; M.over = { team: null, ship: o, draw: !o }; }
      };
      R.order = () => M.ships.slice().sort((a, b) => a.out - b.out || (a.out ? a.place - b.place : b.kills - a.kills || b.shield - a.shield));
      R.plan = o => {
        const m = o.mind, s = o.s; if (!begun) { roam(o, Math.min(M.half, 90)); return; } const weak = o.shield < .55 * o.arm.full, dry = s.energy < .45 * o.p.energy, empty = o.gun && s.energy < Math.max(.12 * o.p.energy, 1.2 * o.gun.big), by2 = hitter(o); let best = null, v = 0;
        for (const q of M.loot) { if (q.age > q.stay - 90) continue; const d = far(q, s), w = (q.type === 'shield' ? (weak ? 4 : o.shield < .9 * o.arm.full ? 1 : .1) : q.type === 'energy' ? (empty ? 5 : dry ? 2.5 : .2) : (o.ammo[q.type] || 0) < 3 ? 1 : .2) / (15 + d); if (w > v) { v = w; best = q; } }
        const all = foes(o).filter(f => R.shown(f) || far(f.s, s) < 55 || R.sun() > .5 || M.ships.filter(live).length < 4), f = nearest(o, all, q => (q === by2 ? 1.6 : 1) * (1.4 - .6 * share(q))), d = f ? far(f.s, s) : Infinity;
        if (best && (empty || weak && !(f && d < 22 && share(f) < share(o)) || !f || d > 45 || v > .12)) { go(o, best.x, best.y); m.goal = 'go'; if (f) aimAt(o, f); return; }
        if (empty && f && d < 50 && !o.arm2) { aimAt(o, f); m.goal = 'flee'; return; } if ((weak || empty) && zones.length && !(f && d < 25)) { const z = zones.slice().sort((a, b) => far(a, s) - far(b, s))[0], a = M.tick / 200 + o.id; go(o, z.x + 15 * Math.cos(a), z.y + 15 * Math.sin(a)); return; }
        if (f && (d < 70 || R.sun() > .2 || all.length < 5)) { chase(o, f); return; } if (zones.length) { const z = zones.slice().sort((a, b) => far(a, s) - far(b, s))[o.id % Math.min(2, zones.length)], a = M.tick / 200 + o.id; go(o, z.x + 15 * Math.cos(a), z.y + 15 * Math.sin(a)); } else roam(o);
      };
      R.status = () => { const n = M.ships.filter(live).length; return { sides: null, clock: !begun ? start - M.tick : M.tick < sunAt ? sunAt - M.tick : null, wait: !begun, line: begun ? ['{0} of {1} ships are left', n, M.ships.length] : ['Warm-up: choose your ship'] }; };
      R.marks = () => zones.map(z => ({ type: 'supply', x: z.x, y: z.y, r: z.r, hue: 50, point: false }));
    }

    /* Invasion: everyone together against ten waves of aliens, from the first tier on */
    function invasion() {
      const PREPARE = sec(120), REST = sec(20), LAST = Math.min(WAVES.length, set.waves); let wave = 0, next = PREPARE, queue = [], pool = 0, since = 0; R.teams = [{ name: 'Players', hue: 205, score: 0 }]; R.grow = true; R.orders = true; R.tint = o => o.hue; R.home = () => ({ x: 0, y: 0 });
      const worth = (type, level) => Math.sqrt(A0.stats(type, level).shield), pot = w => GEMS[w - 1] * set.crystal;
      R.code = () => A.first; R.spawn = o => ({ ...place(o, Math.min(M.half, 80)), safe: sec(3), gems: 0 }); R.died = (o, k) => { const n = --o.lives; if (n <= 0) { o.out = true; news('{0} is out', o.call); return 1e9; } return sec(4); };
      pool = 300 * set.crystal;                                  // the gems in the asteroids: they are finite, as in the game
      R.ore = (n, r, o) => { const v = Math.min(pool, n); pool -= v; if (o && o.s) { o.score += Math.round(2 * r.r); const late = wave >= 4; if (rnd() < .07) A.item(any(late ? ['rocket', 'missile', 'torpedo', 'mining', 'attack', 'defense'] : ['rocket', 'missile']), r.x, r.y, 30); } return v; };
      R.slain = (a, o) => { if (o && o.s) o.score += a.s.shield; if (a.s.type === 15) A.item('torpedo', a.x, a.y, 40); else if (rnd() < .03) A.item(any(['rocket', 'missile']), a.x, a.y, 30); };
      function begin() {                                         // three quarters of the gems of a wave are in its aliens, shared out by their strength, the rest is in the asteroids
        wave++; since = M.tick; const W = WAVES[wave - 1], sum = W.reduce((v, [, t, l, n]) => v + n * worth(t, l), 0), all = pot(wave); pool += .25 * all; queue = W.flatMap(([at, type, level, n, over]) => Array.from({ length: n }, (_, i) => ({ at: M.tick + sec(at + over * i / n), type, level, gems: .75 * all * worth(type, level) / sum }))).sort((a, b) => a.at - b.at); news('Wave {0} of {1}', wave, LAST);
      }
      const edge = () => { let best = [M.half, M.half], v = -1; for (let i = 0; i < 8; i++) { const a = rnd() * TAU, r = .95 * M.half, x = r * Math.cos(a), y = r * Math.sin(a); let d = Infinity; for (const o of M.ships) if (live(o)) d = Math.min(d, far({ x, y }, o.s)); d = Math.min(d, 70) + 10 * rnd(); if (d > v) { v = d; best = [x, y]; } } return best; };
      R.step = () => {
        if (M.ships.every(o => o.out)) { M.over = { lost: true, wave }; return; } if (!wave || next) { if (M.tick >= next) { next = 0; begin(); } return; }
        while (queue.length && queue[0].at <= M.tick && M.aliens.length < A0.MOST - 6) { const q = queue.shift(), [x, y] = edge(); A.alien(q.type, q.level, x, y, { gems: q.gems }); }
        const boss = M.aliens.find(a => a.s.type === 20); if (boss && boss.age % sec(ESCORT) === sec(20)) for (let i = 0; i < 2; i++) A.alien(19, 2, boss.x + (i ? 15 : -15), boss.y, { child: true });
        if (!queue.length && !M.aliens.length) { if (wave >= LAST) { M.over = { won: true, wave }; return; } next = M.tick + REST; news('Wave {0} is over', wave); }
      };
      R.wave = () => wave; R.left = () => queue.length + M.aliens.length; R.order = () => M.ships.slice().sort((a, b) => b.score - a.score || b.kills - a.kills);
      R.plan = o => {                                            // dig and grow while it is calm, fight what comes near, and help the others in the end
        const m = o.mind, s = o.s; A.spend(o); m.alien = null; let b = null, v = Infinity; for (const a of M.aliens) { const d = (10 + far(a, s)) * (a === m.was ? .7 : 1) * (1 + .15 * Math.sqrt(a.s.shield / (4 * o.arm.full))); if (d < v) { v = d; b = a; } } m.was = b; const d = b ? far(b, s) - A0.size(b) : Infinity, low = o.shield < (m.tired ? .75 : .3) * o.arm.full; m.tired = low;
        const q = o.order && M.tick < o.order.till && live(o.order.by) ? o.order : o.order = null; if (low && d < 45) { m.alien = b; m.goal = 'dread'; return; } if (b && d < (o.gun ? o.gun.range + 8 : 40)) { m.alien = b; m.goal = 'alien'; return; }
        if (q && q.kind !== 'kill') { go(o, q.kind === 'guard' ? 0 : q.by.s.x, q.kind === 'guard' ? 0 : q.by.s.y, 12); return; } const rich = pool > 5 || M.gems.length, busy = b && (o.id + Math.floor(M.tick / sec(25))) % 3 || b && (!rich || b.s.shield > 900 && M.aliens.length < 6); if (!low && busy) { m.alien = b; m.goal = 'alien'; return; } if (!A.work(o)) { if (b && !low) { m.alien = b; m.goal = 'alien'; } else roam(o); }
      };
      R.status = () => ({ sides: null, clock: next ? next - M.tick : null, wait: !!next, line: !wave ? ['The first wave is coming'] : next ? ['Wave {0} of {1}', wave + 1, LAST] : ['Wave {0}: {1} aliens left', wave, R.left()] });
      R.marks = () => M.aliens.filter(a => a.s.shield >= 900).map(a => ({ type: 'none', x: a.x, y: a.y, hue: a.s.hue, name: a.s.name, point: true }));
    }
  }
  return { LIMITS, FIXED, WAVES, GEMS, BREEDS, is, play };
});
