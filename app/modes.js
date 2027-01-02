// The rules of five well-known game mods as matches of the Studio: Rumble, Capture the Flag, SDC (duels), SRC (races) and Destroy the Mothership, with any ships at their places.
// The rules (points, times, zones, abilities) follow the public scripts of their authors and are written anew here. Maps, tracks and original ships are not stored: ModeCore.read finds them in the text of a
// script that the page reads live, and nothing of a script ever runs. How the bots play these modes is our own. ModeCore has no page in it; MatchCore (match.js) moves the ships and asks it for the rules.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./mods.js'), require('./flight.js'));
  else root.ModeCore = factory(root.ModCore, root.FlightCore);
})(typeof self !== 'undefined' ? self : this, function (S, C) {
  const TICK = C.TICK, TAU = 2 * Math.PI, wrap = C.wrap, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), changed = () => new Error('the script of this mod has changed');

  /* ----- the settings: [the least, the most, step, standard value of the mod] ----- */
  const factors = speed => ({ speed: [.1, 3, .1, speed], friction: [0, 2, .1, 1], damage: [.1, 5, .1, 1], shieldRegen: [0, 5, .1, 1], energyRegen: [0, 5, .1, 1] });
  const LIMITS = {
    rumble: { field: [0, 99, 1, 0], bots: [1, 19, 1, 11], points: [5, 300, 5, 100], minutes: [2, 60, 1, 30], tier: [0, 7, 1, 0], friendly: [0, 1, 1, 0], ...factors(1.2) },
    ctf: { field: [0, 99, 1, 0], bots: [1, 19, 1, 9], points: [1, 10, 1, 3], rounds: [1, 5, 1, 3], minutes: [2, 30, 1, 8], tier: [0, 7, 1, 0], ...factors(1.2) },
    sdc: { bots: [1, 31, 1, 7], minutes: [2, 60, 1, 30], duel: [1, 10, .5, 3.5], arena: [8, 30, 1, 15], ...factors(1.2) },
    src: { field: [0, 99, 1, 0], bots: [1, 15, 1, 7], laps: [1, 20, 1, 4], races: [1, 11, 1, 1], qualify: [0, 600, 30, 180], stats: [1, 2, 1, 2], ...factors(1) },
    dtm: { bots: [1, 19, 1, 13], mother: [10000, 1000000, 10000, 300000], ability: [10, 300, 5, 120], captain: [1, 2, 1, 1], rocks: [0, 5, .1, 1.5], ...factors(1.2) },
  };
  delete LIMITS.src.energyRegen;                                // its ships make no energy
  const FIXED = { teams: 0, crystal: 0, rocks: 1, lives: 1, maxLevel: 7, statCost: 1, shipCost: 1, finalTime: 1e6, finalLevel: 8, pattern: 1, healing: false, energyRegen: 0 };       // what the engine asks for and these modes do not have
  const is = id => Object.prototype.hasOwnProperty.call(LIMITS, id);

  /* ----- reading a script as text ----- */
  // the rows of a map that is written as strings joined with + (comments may stand between them), from place i on -> { rows, end }
  function rowsAt(text, i) {
    let out = ''; const gap = () => { for (;;) { const m = /^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(text.slice(i, i + 400)); if (!m) return; i += m[0].length; } };
    for (;;) { gap(); if (text[i] !== '"') return null; const e = text.indexOf('"', i + 1); if (e < 0) return null; out += text.slice(i + 1, e); i = e + 1; gap(); if (text[i] !== '+') break; i++; }
    return { rows: out.split('\\n').filter(r => r.length), end: i };
  }
  // a number as these scripts write it: -210, +45, Math.PI*1.5
  function number(s) {
    s = s.replace(/Math\.PI/g, String(Math.PI)).replace(/\s+/g, ''); if (!/^[-+]?[\d.]+(?:[*/][\d.]+)*$/.test(s)) return NaN; let v = 1; for (const m of s.matchAll(/([*/]?)([-+]?[\d.]+)/g)) v = m[1] === '/' ? v / m[2] : v * m[2]; return v;
  }
  const points = (text, name) => { const m = new RegExp(`\\b${name}\\s*:\\s*\\[((?:\\s*\\{[^{}]*\\}\\s*,?)*)\\s*\\]`).exec(text); return m ? [...m[1].matchAll(/\{([^{}]*)\}/g)].map(q => Object.fromEntries([...q[1].matchAll(/(\w+)\s*:\s*([^,}]+)/g)].map(p => [p[1], number(p[2])]))) : null; };
  const good = L => !!L && L.length > 0 && L.every(p => isFinite(p.x) && isFinite(p.y)), square = (rows, n) => rows.length === n && rows.every(r => r.length === n);
  // -> { fields: [{ name, by, n, rows, and what the mode needs }], by, first: the ships of the mod at its places }
  function read(id, text) {
    const by = S.MODES.find(m => m.id === id).by, fields = [];
    if (id === 'rumble' || id === 'ctf') {
      const stop = text.indexOf('const testMap'), all = [...text.matchAll(/\bname\s*:\s*"([^"\n]*)"\s*,\s*author\s*:\s*"([^"\n]*)"\s*,\s*map\s*:/g)].filter(m => stop < 0 || m.index < stop);
      all.forEach((m, k) => {
        const r = rowsAt(text, m.index + m[0].length); if (!r || !square(r.rows, 60)) return; const tail = text.slice(r.end, k + 1 < all.length ? all[k + 1].index : r.end + 1500).replace(/\/\/[^\n]*/g, ''), f = { name: m[1], by: m[2], n: 60, rows: r.rows, spawns: points(tail, id === 'ctf' ? 'shipSpawn' : 'shipspawn') };
        if (!good(f.spawns) || f.spawns.length < 2) return; if (id === 'rumble') { f.bases = points(tail, 'basedmg'); if (!good(f.bases) || f.bases.length < 2) return; }
        else { f.flags = points(tail, 'flags'); if (!good(f.flags) || f.flags.length < 2 || /\btraffic\s*:/.test(tail)) return; const t = /restrictTiers\s*:\s*\[([\d,\s]*)\]/.exec(tail); f.tiers = t ? t[1].split(',').map(Number) : null; }       // (one map with moving asteroids is left out)
        fields.push(f);
      });
    } else if (id === 'src') {
      const all = [...text.matchAll(/^var \w+ = \{\s*sname\s*:\s*"([^"\n]*)"\s*,\s*map\s*:/gm)]; all.forEach((m, k) => {
        const r = rowsAt(text, m.index + m[0].length); if (!r || !square(r.rows, 100)) return; const tail = text.slice(r.end, k + 1 < all.length ? all[k + 1].index : r.end + 4000).replace(/\/\/[^\n]*/g, ''), gates = points(tail, 'checkpoints'), g = (/starting_grid\s*:\s*\{([\s\S]*?)\}/.exec(tail) || [])[1]; if (!good(gates) || !g) return;
        const v = q => { const p = new RegExp(`\\b${q}\\s*:\\s*([-+\\d.]+)`).exec(g); return p ? +p[1] : NaN; }, next = /next_([xy])\s*:\s*\w+\s*=>\s*Math\.\w+\(\s*([-+\d.]+)\s*,\s*\w+\s*([-+])\s*([\d.]+)/.exec(g); if (!next) return; const alongX = next[1] === 'x', step = (next[3] === '-' ? -1 : 1) * next[4], grid = [];
        for (let i = 0; i < 16; i++) { const a = v(alongX ? 'x1' : 'y1') + step * Math.floor(i / 2), end = +next[2], on = step < 0 ? Math.max(end, a) : Math.min(end, a), side = v((alongX ? 'y' : 'x') + (1 + i % 2)); grid.push(alongX ? { x: on, y: side } : { x: side, y: on }); } if (!good(grid)) return;
        fields.push({ name: m[1], by: 'Goldman, Notus', n: 100, rows: r.rows, gates, grid, drs: points(tail, 'drs') || [] });
      });
    } else if (id === 'dtm') { const m = /^var map\s*=/m.exec(text), r = m && rowsAt(text, m.index + m[0].length); if (r && square(r.rows, 150)) fields.push({ name: 'Destroy the Mothership', by, n: 150, rows: r.rows }); } else fields.push({ name: 'SDC', by, n: 200, rows: null });
    if (!fields.length) throw changed(); return { id, by, fields };
  }
  // The ships of a match: every place of the mod with the ship that was chosen for it. picks: as ModCore.fillIn gives them; ships: [{ name, level, ship }]; lost(name): a ship of the game that the script only names;
  // stats: 'mod' = with the numbers of the ships they replace; reach(ship): how far its outline goes from its middle, so that a mothership is as large as the original
  function fleet(id, text, picks, ships, { stats = 'own', lost = () => null, reach = null } = {}) {
    const all = S.literals(text), out = [], copy = o => JSON.parse(JSON.stringify(o));
    for (const p of S.slots(id, text)) {
      const pick = picks[p.code] === undefined ? null : picks[p.code]; if (pick === 'out') continue; const was = (all.find(l => l.code === p.code) || {}).ship || lost(p.name), own = typeof pick === 'number' && ships[pick], ship = copy(own ? own.ship : was || null); if (!ship) throw new Error('the ship ' + p.name + ' is missing'); delete ship.typespec; delete ship.next;
      if (own && was && (stats === 'mod' || p.mother)) ship.specs = copy(was.specs); if (own && id === 'src' && stats === 'mod') { delete ship.lasers; for (const b of Object.values(ship.bodies || {})) if (b) delete b.laser; }
      if (own && p.mother && reach) { const a = reach(ship), b = reach(was); if (a > 0 && b > 0) ship.size = (Number(ship.size) || 1) * b / a; }
      out.push({ code: p.code, name: own ? own.name || ship.name : p.name, ship, next: [], mother: p.mother, own: !!own }); if (p.mother) { const over = all.find(l => l.code === 794); if (over) out[out.length - 1].over = copy(over.ship.specs); }
    }
    if (!out.length) throw new Error('at least one ship is needed'); return out;
  }

  /* ----- ways through the walls of a map ----- */
  // A net of points five units apart, each with its distance to the nearest asteroid; the map goes on over its edges
  function net(full, rocks) {
    const Q = 5, W = Math.round(full / Q), room = new Float32Array(W * W).fill(99), half = full / 2, id = (i, j) => ((i % W) + W) % W * W + ((j % W) + W) % W, cost = new Float32Array(W * W), from = new Int32Array(W * W), mark = new Uint32Array(W * W), done = new Uint32Array(W * W); let run = 0;
    for (const q of rocks) if (q) { const R = q.r + 14, a = Math.floor((q.x - R + half) / Q), b = Math.ceil((q.x + R + half) / Q), c = Math.floor((q.y - R + half) / Q), d = Math.ceil((q.y + R + half) / Q); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const v = Math.hypot((i + .5) * Q - half - q.x, (j + .5) * Q - half - q.y) - q.r, k = id(i, j); if (v < room[k]) room[k] = v; } }
    const at = (x, y) => id(Math.floor((x + half) / Q), Math.floor((y + half) / Q)), clear = (x, y) => { const u = (x + half) / Q - .5, v = (y + half) / Q - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return (room[id(i, j)] * (1 - b) + room[id(i, j + 1)] * b) * (1 - a) + (room[id(i + 1, j)] * (1 - b) + room[id(i + 1, j + 1)] * b) * a; };
    const line = (x, y, X, Y, gap) => { const d = Math.hypot(X - x, Y - y), n = Math.max(1, Math.ceil(d / 2.5)); for (let k = 0; k <= n; k++) { const c = clear(x + (X - x) * k / n, y + (Y - y) * k / n); if (c < gap) return false; } return true; };
    const d1 = v => v - W * Math.round(v / W);
    // -> points from the start to the goal (or as near to it as it goes), or null. gap: the room a ship needs; shut(x, y): places that are closed
    function path(x, y, X, Y, gap, shut) {
      run++; const s = at(x, y), g = at(X, Y), gi = Math.floor(g / W), gj = g % W, heap = [[0, s]], far = k => { const a = Math.abs(d1(Math.floor(k / W) - gi)), b = Math.abs(d1(k % W - gj)); return Math.max(a, b) + .414 * Math.min(a, b); }; cost[s] = 0; mark[s] = run; from[s] = -1; let best = s, near = far(s), n = 0;
      const push = q => { let i = heap.length; heap.push(q); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= q[0]) break; heap[i] = heap[p]; i = p; } heap[i] = q; }, pop = () => { const top = heap[0], q = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= q[0]) break; heap[i] = heap[c]; i = c; } heap[i] = q; } return top; };
      while (heap.length && n++ < 60000) {
        const [, k] = pop(); if (done[k] === run) continue; done[k] = run; const h = far(k); if (h < near) { near = h; best = k; } if (k === g) break; const i = Math.floor(k / W), j = k % W;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if (!a && !b) continue; const q = id(i + a, j + b), r = room[q]; if (done[q] === run || q !== g && r < .45 * gap || shut && shut((((i + a) % W + W) % W + .5) * Q - half, (((j + b) % W + W) % W + .5) * Q - half)) continue; const v = cost[k] + (a && b ? 1.414 : 1) * (1 + (r < gap ? 6 : 0) + 1.5 * clamp((gap + 4 - r) / 4, 0, 1)); if (mark[q] !== run || v < cost[q]) { mark[q] = run; cost[q] = v; from[q] = k; push([v + far(q), q]); } }
      }
      if (best === s && near > 1) return null; const out = []; for (let k = best; k >= 0; k = from[k]) out.push([(Math.floor(k / W) + .5) * Q - half, (k % W + .5) * Q - half]); out.reverse(); if (best === g) out[out.length - 1] = [X, Y]; return out;
    }
    return { clear, line, path };
  }

  /* ----- the rules ----- */
  // M: the match; A: what the engine lends: { set, plan, by, rnd, terrain(rows, strength), nav(), wear, spawn, news, full() }. -> what the engine asks for:
  // teams, code(o), spawn(o) -> { x, y, r, safe, gems }, idle(o): it must wait, immune(o), died(o, killer) -> ticks until it is back, step(), plan(o) for the bots, offer(o): the ships it may change to now, and for the page status(), marks(), tools(o), use(o, i)
  const PAIRS = [[['Red', 0], ['Blue', 240]], [['Yellow', 60], ['Pink', 300]], [['Green', 120], ['Purple', 270]], [['Aqua', 150], ['Orange', 30]]];
  function play(id, M, A) {
    const { set, plan, by, rnd, news } = A, sec = n => Math.round(n * TICK), any = L => L[Math.floor(rnd() * L.length)], mix = L => { const out = L.slice(); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }, live = o => !o.down && !o.out, codes = [...by.values()].filter(e => !e.mother).map(e => e.code), far = M.far, wide = o => Math.min(.9 * o.hull.reach, (o.slim = o.slimOf === o.hull ? o.slim : (o.slimOf = o.hull, o.hull.pts.reduce((v, p) => Math.max(v, Math.abs(p[1])), 0))) + .8);
    const field = () => (set.field > 0 && plan.fields[set.field - 1]) || any(plan.fields), teams = (T, L) => L.map(([name, hue]) => ({ name, hue, score: 0 })), mine = t => M.ships.filter(o => o.team === t), tierOf = c => Math.floor(c / 100), full = l => 20 * l * l;
    const R = { id, teams: null, by: plan.by, rows: null, field: null, idle: () => false, immune: () => false, tune: null, tools: () => [], use: () => false, tint: () => null, offer: () => null, marks: () => [], order: null, wide, orders: true };
    // a place next to p with room for the ship: the k-th of a spiral that can be reached from p
    function beside(o, p, k) { const N = A.nav(), g = Math.max(2, .7 * o.hull.reach), all = []; for (let i = 0; i < 60 && all.length <= k; i++) { const a = 2.4 * i, r = 5.5 * Math.sqrt(i), x = p.x + r * Math.cos(a), y = p.y + r * Math.sin(a); if (N.clear(x, y) >= g && N.line(p.x, p.y, x, y, 1)) all.push([x, y]); } const [x, y] = all.length ? all[k % all.length] : [p.x, p.y]; return { x, y }; }
    const place = o => mine(o.team).indexOf(o), take = (o, code) => { A.wear(o, code); o.shield = o.arm.full; o.s.energy = o.p.energy; };
    R.choose = (o, i) => { const L = R.offer(o), c = L && L.codes[i]; if (c === undefined || c === null || !live(o)) return false; if (L.keep) { const share = o.shield / o.arm.full, energy = o.s.energy; take(o, c); o.shield = share * o.arm.full; o.s.energy = Math.min(energy, o.p.energy); o.gems = Math.min(o.gems, o.cargo); } else { take(o, c); if (R.took) R.took(o); } return true; };
    // a ship loses this much: its shield, then its gems, then itself
    const burn = (o, v) => { if (!live(o)) return; if (o.shield >= v) { o.shield -= v; return; } if (o.shield + o.gems < v) { A.die(o, null); return; } o.gems -= v - o.shield; o.shield = 0; };
    /* what the bots share */
    const seen = (o, f, gap = .8) => A.nav().line(o.s.x, o.s.y, M.near(f.s.x, o.s.x), M.near(f.s.y, o.s.y), gap), close = o => (o.gun ? o.gun.range + 12 : 40), share = o => (o.shield + .5 * o.gems) / (o.arm.full + .5 * Math.max(1, o.cargo)), tired = o => (o.mind.back ? o.shield < .8 * o.arm.full : share(o) < .22), aimAt = (o, f) => { if (o.mind.foe !== f) { o.mind.foe = f; o.brain.seen = []; o.brain.mode = 'fight'; o.brain.until = 0; } };
    const go = (o, x, y, stop = 0) => { o.mind.goal = 'go'; o.mind.to = { x, y }; o.mind.stop = stop; }, fight = (o, f) => { aimAt(o, f); o.mind.goal = 'fight'; }, foes = o => M.ships.filter(f => f !== o && M.foes(o, f) && live(f) && !(f.safe > 0) && !R.immune(f));
    const nearest = (o, L, worth = () => 1) => { let b = null, v = Infinity; for (const f of L) { const d = far(f.s, o.s) * (f === o.mind.foe ? .75 : 1) / worth(f); if (d < v) { v = d; b = f; } } return b; };
    const chase = (o, f) => { aimAt(o, f); if (far(f.s, o.s) < close(o) && seen(o, f)) o.mind.goal = 'fight'; else go(o, f.s.x + 20 * f.s.vx, f.s.y + 20 * f.s.vy); };
    // A bot that is shot at turns on the ship that did it, whatever it was up to, until that one got away or nothing hit it for 5 seconds. A weak one gets away instead.
    function avenge(o) {
      const m = o.mind, by = o.hitBy, ok = f => !!f && f !== o && M.foes(o, f) && live(f) && !(f.safe > 0) && !R.immune(f) && far(f.s, o.s) < 80; if (share(o) < .22 || !(M.tick - o.hitAt < sec(5))) { m.rival = null; return false; }
      if (!ok(m.rival) || ok(by) && far(m.rival.s, o.s) > 1.5 * far(by.s, o.s)) m.rival = ok(by) ? by : null; if (!m.rival) return false; chase(o, m.rival); return true;
    }
    // while its shield comes back a bot stands still at a place of its own in its base: who flies about there only loses shield to the asteroids
    const rest = (o, p) => { const m = o.mind; if (!m.bed || m.bed.of !== p.x + ',' + p.y) m.bed = { ...beside(o, p, (3 + 5 * o.id) % 14), of: p.x + ',' + p.y }; if (far(m.bed, o.s) < (m.goal === 'still' ? 12 : 7)) still(o); else go(o, m.bed.x, m.bed.y, 3); }, still = (o, at) => { o.mind.goal = 'still'; o.mind.face = at && Math.atan2(at.y - o.s.y, at.x - o.s.x); };
    // After a fight, when no foe is near any more, the bots do not all do the same: some fly back to their base, some stay where they are, some go on. For 5 to 12 seconds, or until a foe comes near. -> what this one does, or null: as usual
    function mood(o, f, ahead) {
      const m = o.mind; if (m.died2 !== o.deaths) { m.died2 = o.deaths; m.met = 0; m.mood = null; } const d = f ? far(f.s, o.s) : Infinity; if (d < 45 || d < 95 && seen(o, f)) { m.met = 1; m.mood = null; return null; } if (!m.met) return null;
      if (!m.mood) { const v = rnd() + .35 * (.6 - share(o)); m.mood = { kind: v > .66 ? 'back' : v > .33 ? 'stay' : 'on', till: M.tick + sec(5 + 7 * rnd()), dare: rnd() < .5 }; } if (M.tick > m.mood.till) { m.met = 0; m.mood = null; return null; }
      if (m.mood.kind === 'stay') still(o, ahead); return m.mood.kind;
    }
    // Where the rules let a ship be changed a bot does it now and then, more readily after it was destroyed: once in every stay at such a place, after a moment of thought
    R.change = o => {
      if (!live(o)) return; const m = o.mind, L = R.offer(o); if (!L || L.codes.length < 2) { m.swap = undefined; return; } if (m.swap === undefined) { const lost = o.deaths - (m.lost || 0); m.swap = rnd() < (lost > 1 ? .7 : lost || M.tick < sec(10) ? .45 : .25) ? M.tick + sec(.5 + 2.5 * rnd()) : Infinity; }
      if (M.tick < m.swap) return; m.swap = Infinity; m.lost = o.deaths; const k = L.codes.map((c, i) => i).filter(i => L.codes[i] !== o.code && L.codes[i] !== null); if (k.length && R.choose(o, any(k))) o.changes = (o.changes || 0) + 1;
    };
    function obey(o) { const q = o.order && M.tick < o.order.till && live(o.order.by) && !(o.order.at && !live(o.order.at)) ? o.order : o.order = null; if (!q) return false; if (q.kind === 'kill') { chase(o, q.at); return true; } const f = nearest(o, foes(o)); if (f && far(f.s, o.s) < 30 && seen(o, f)) { fight(o, f); return true; } if (q.kind === 'guard') { const s = R.home(o); go(o, s.x, s.y, 12); } else go(o, q.by.s.x, q.by.s.y, 10); return true; }
    ({ rumble, ctf, sdc, src, dtm })[id](); return R;

    /* Rumble: two teams, every destroyed ship is a point */
    function rumble() {
      const T = teams(R, any(PAIRS)), tiers = [...new Set(codes.map(tierOf))], dice = 101 * rnd(), wish = set.tier || (dice < 7 ? 3 : dice < 17 ? 4 : dice < 42 ? 5 : dice < 75 ? 6 : 7), tier = tiers.sort((a, b) => Math.abs(a - wish) - Math.abs(b - wish) || b - a)[0], row = codes.filter(c => tierOf(c) === tier), pick = tier === 7 ? row : mix(row).slice(0, tier === 6 ? 4 : 3).sort((a, b) => a - b), start = sec(10), end = start + sec(60 * set.minutes), F = R.field = field(); A.terrain(F.rows, Infinity);
      R.teams = T; M.friendly = !!set.friendly; const inside = (b, s) => (s.x - b.x) * (s.x - b.x2) <= 0 && (s.y - b.y) * (s.y - b.y2) <= 0; R.home = o => F.spawns[o.team]; R.code = () => any(pick); R.idle = () => M.tick < start;
      R.spawn = o => { const p = beside(o, F.spawns[o.team], place(o)), q = F.spawns[1 - o.team]; o.back = M.tick; return { ...p, r: Math.atan2(q.y - p.y, q.x - p.x), safe: sec(5), gems: Math.round(full(tier) / 1.5) }; };
      R.offer = o => (!inside(F.bases[o.team], o.s) ? null : M.tick < start || M.tick - o.back < 540 ? { codes: pick, till: Math.max(start, o.back + 540) } : { codes: pick, quiet: true, keep: true }); R.took = o => { o.gems = Math.round(full(tier) / 1.5); };
      R.died = (o, k) => { if (k && k !== o && k.team !== o.team) { T[k.team].score++; k.score++; } else if (!k || k === o) T[o.team].score = Math.max(0, T[o.team].score - 1); return sec(4); };
      R.step = () => {
        if (M.tick === start) news('Destroy ships of the other team: the first team with {0} points wins', set.points); if (M.tick % 60 === 0) for (const o of M.ships) if (live(o) && inside(F.bases[1 - o.team], o.s)) { if (o === M.me && !(M.tick < R.told)) { R.told = M.tick + sec(6); news('You are in the base of the other team: it damages your ship'); } burn(o, 10 * o.level); }
        const top = Math.max(T[0].score, T[1].score); if (top >= set.points || M.tick >= end) M.over = T[0].score === T[1].score ? { team: null, draw: true } : { team: T[0].score > T[1].score ? 0 : 1 };
      };
      R.plan = o => {
        const m = o.mind; if (obey(o) || avenge(o)) return; m.back = tired(o); const L = foes(o).filter(f => !inside(F.bases[1 - o.team], f.s)), f = nearest(o, L, q => 1.3 - .5 * share(q));
        if (m.back && !(f && far(f.s, o.s) < 18)) { rest(o, F.spawns[o.team]); return; } const there = F.spawns[1 - o.team], what = mood(o, f, there); if (what === 'stay') return; if (what === 'back') { rest(o, F.spawns[o.team]); return; }
        if (what === 'on') {                                    // on towards the other base; the bold ones go in after those who are there, although it costs them shield
          if (m.mood.dare && share(o) > .45) { const g = nearest(o, foes(o)); if (g) chase(o, g); else go(o, there.x, there.y, 6); return; } const b = F.bases[1 - o.team], x = clamp(o.s.x, Math.min(b.x, b.x2) - 14, Math.max(b.x, b.x2) + 14), y = clamp(o.s.y, Math.min(b.y, b.y2) - 14, Math.max(b.y, b.y2) + 14); if (Math.hypot(x - o.s.x, y - o.s.y) < 12) still(o, there); else { const q = beside(o, { x, y }, o.id % 5); go(o, q.x, q.y, 4); } return;
        }
        if (f) chase(o, f); else { const q = beside(o, { x: .5 * F.spawns[o.team].x, y: .5 * F.spawns[o.team].y }, o.id); go(o, q.x, q.y, 8); }
      };
      R.status = () => ({ sides: T.map(t => ({ ...t, value: t.score })), of: set.points, clock: M.tick < start ? start - M.tick : end - M.tick, wait: M.tick < start }); R.marks = () => F.bases.map((b, i) => ({ type: 'box', ...b, hue: T[i].hue }));
    }

    /* Capture the Flag: bring the flag of the other team to the stand of your own */
    function ctf() {
      const T = teams(R, any(PAIRS)), NEAR = 8, SPAWN = 35, HOLD = sec(90), WEIGHT = 1.2, wins = [0, 0]; let F, flags, pick, start, end, round = 0, pause = 0; R.teams = T; R.orders = true;
      const gems = l => (l === 1 ? 220 : l === 2 ? 420 : full(l) / 2), home = f => { Object.assign(f, { x: f.home.x, y: f.home.y, by: null, till: 0 }); }, heavy = o => A.wear(o, o.code, true), free = f => { const o = f.by; f.by = null; if (o) { o.flag = null; heavy(o); } };
      R.tune = o => { if (o.flag) o.p = { ...o.p, speed: o.p.speed / WEIGHT, mass: o.p.mass * WEIGHT }; }; R.home = o => F.flags[o.team];
      function begin() {
        round++; F = R.field = field(); A.terrain(F.rows, Infinity); const tiers = [...new Set(codes.map(tierOf))], allowed = F.tiers && !set.tier ? tiers.filter(t => F.tiers.includes(t)) : [], tier = set.tier ? tiers.slice().sort((a, b) => Math.abs(a - set.tier) - Math.abs(b - set.tier) || b - a)[0] : any(allowed.length ? allowed : tiers), row = codes.filter(c => tierOf(c) === tier), at = Math.floor(rnd() * Math.max(1, row.length - 2)); pick = row.slice(at, at + 3);
        flags = F.flags.slice(0, 2).map((p, team) => ({ team, home: { x: p.x, y: p.y }, x: p.x, y: p.y, by: null, till: 0 })); T.forEach(t => { t.score = 0; }); start = M.tick + sec(10); end = start + sec(60 * set.minutes); pause = 0; M.shots = []; M.arms = []; for (const o of M.ships) { o.flag = null; o.back = M.tick; o.kept = o.kept || 0; take(o, any(pick)); A.spawn(o); }
      }
      begin(); R.code = () => any(pick); R.idle = () => M.tick < start; R.spawn = o => { const p = beside(o, F.spawns[o.team], place(o)), q = F.flags[1 - o.team]; return { ...p, r: Math.atan2(q.y - p.y, q.x - p.x), safe: M.tick < start ? start - M.tick + sec(1) : sec(3), gems: gems(o.level) }; };
      R.offer = o => (far(o.s, F.spawns[o.team]) > SPAWN ? null : M.tick < start ? { codes: pick, till: start } : { codes: pick, quiet: true, keep: true }); R.tint = o => (o.flag ? (T[o.team].hue + 30) % 360 : null); R.took = o => { o.gems = gems(o.level); };
      R.died = (o, k) => { if (o.flag) { const f = o.flag; Object.assign(f, { x: o.s.x, y: o.s.y, by: null, till: M.tick + HOLD }); o.flag = null; heavy(o); } if (k && k !== o) k.score++; return sec(4 + Math.max(0, 2 * o.kills - o.deaths > 10 ? 10 : 2 * o.kills - o.deaths)); };       // (the more a ship destroys, the longer it waits, as in the mod; at most ten seconds more, a rule of our own)
      R.step = () => {
        if (pause) { if (M.tick >= pause) begin(); return; } if (M.tick === start) news('Fetch the flag of the other team and bring it to your own stand');
        for (const f of flags) if (f.by) { f.x = f.by.s.x; f.y = f.by.s.y; if (M.tick >= f.till) { const o = f.by; free(f); home(f); news('{0} held the flag for too long: it is back at its stand', o.call); } } else if (f.till && M.tick >= f.till) { home(f); news('The flag of the {0} team is back', T[f.team].name); }
        if (M.tick >= start) for (const o of M.ships) {
          if (!live(o)) continue; const own = flags[o.team], other = flags[1 - o.team];
          if (!o.flag && !other.by && far(o.s, other) <= NEAR) { other.by = o; other.till = M.tick + HOLD; o.flag = other; heavy(o); news('{0} has the flag of the {1} team', o.call, T[other.team].name); }
          else if (o.flag && far(o.s, own.home) <= NEAR) { const f = o.flag; free(f); home(f); T[o.team].score++; o.kept++; o.score += 10; news('{0} brought the flag home: a point for the {1} team', o.call, T[o.team].name); }
          else if (!own.by && own.till && far(o.s, own) <= NEAR) { home(own); o.score += 2; news('{0} returned the flag of the {1} team', o.call, T[o.team].name); }
        }
        const top = Math.max(T[0].score, T[1].score); if (top < set.points && M.tick < end) return; const w = T[0].score === T[1].score ? null : T[0].score > T[1].score ? 0 : 1; if (w !== null) wins[w]++; for (const f of flags) if (f.by) free(f);
        if (w !== null && wins[w] >= set.rounds) M.over = { team: w }; else if (round >= 4 * set.rounds) M.over = wins[0] === wins[1] ? { team: null, draw: true } : { team: wins[0] > wins[1] ? 0 : 1 }; else { pause = M.tick + sec(5); if (w === null) news('Nobody wins this round'); else news('The {0} team wins the round', T[w].name); }
      };
      R.plan = o => {
        const m = o.mind, own = flags[o.team], other = flags[1 - o.team], L = foes(o), f = nearest(o, L, q => (q.flag ? 2.5 : 1)), d = f ? far(f.s, o.s) : Infinity, at = own.home; m.keep = m.keep === undefined ? place(o) % 3 === 2 : m.keep; if (o.flag) { go(o, at.x, at.y); return; } if (obey(o)) return;
        if (!own.by && own.till && far(own, o.s) < (m.keep ? 1e9 : 140)) { go(o, own.x, own.y); return; } if (own.by && (m.keep || far(own, o.s) < 120)) { chase(o, own.by); return; } if (avenge(o)) return;
        if (f && d < close(o) && seen(o, f) && (m.keep || f.flag)) { fight(o, f); return; }
        if (m.keep) { if (f && far(f.s, at) < 60) chase(o, f); else { const q = beside(o, at, 6 + o.id % 5); go(o, q.x, q.y, 6); } return; } if (other.by) { const c = other.by; if (f && far(f.s, c.s) < 50) chase(o, f); else go(o, c.s.x, c.s.y, 14); return; } const what = mood(o, f, other); if (what === 'stay') return; if (what === 'back') { const q = beside(o, at, 6 + o.id % 5); go(o, q.x, q.y, 6); return; } go(o, other.x, other.y);
      };
      R.status = () => ({ sides: T.map((t, i) => ({ ...t, value: t.score, wins: wins[i], flag: flags[i].by ? 'taken' : flags[i].till ? 'lost' : 'home' })), of: set.points, clock: M.tick < start ? start - M.tick : pause ? 0 : end - M.tick, wait: M.tick < start, line: ['Round {0}', round] });
      R.marks = () => flags.flatMap(f => [{ type: 'ring', ...F.spawns[f.team], r: SPAWN, hue: T[f.team].hue }, { type: 'stand', ...f.home, r: NEAR, hue: T[f.team].hue }, { type: 'flag', x: f.x, y: f.y, by: f.by, hue: T[f.team].hue, name: T[f.team].name, point: true }]);
    }

    /* SDC: duels in nine round arenas, the one in the middle is the lobby */
    function sdc() {
      const N = 3, D = M.full / N, radius = 10 * set.arena, end = sec(60 * set.minutes), pick = mix(codes).slice(0, 5).sort((a, b) => a - b), spots = Array.from({ length: N * N }, (_, i) => ({ i, x: (i % N - 1) * D, y: (1 - Math.floor(i / N)) * D, r: radius, two: null, phase: 0, till: 0 })), lobby = spots[4], fields = spots.filter(a => a !== lobby); let wait = 0; R.field = plan.fields[0]; A.terrain(null, 1); R.orders = false;
      const stat = o => o.sdc || (o.sdc = { win: 0, draw: 0, loss: 0, at: null, since: 0 }), run = a => a.two && a.phase === 2, other = o => { const a = stat(o).at; return a && a.two ? a.two.find(q => q !== o) : null; }; R.arena = o => stat(o).at || lobby; R.foe = other; R.code = () => any(pick); R.home = () => lobby;
      const least = 5 * 10, shrunk = left => { const all = Math.max(0, radius - least), t = clamp((sec(90) - left) / sec(60), 0, 1); return radius - all * t; };       // from 1.5 to half a minute before the end the arena becomes smaller, every ten seconds
      R.spawn = o => { const p = beside(o, lobby, 3 + o.id); stat(o).at = null; stat(o).since = M.tick; return { ...p, r: rnd() * TAU, safe: 0, gems: 0 }; }; R.idle = o => { const a = stat(o).at; return !!a && a.phase === 1; }; R.immune = o => { const a = stat(o).at; return !a || a.phase !== 2; };
      R.offer = o => (stat(o).at ? null : { codes: pick, quiet: true }); R.died = (o, k) => { const a = stat(o).at, q = other(o); if (run(a || {}) && q) { stat(q).win++; stat(o).loss++; q.score++; news('{0} wins the duel against {1}', q.call, o.call); a.phase = 3; a.till = M.tick + sec(5); } return sec(4); };
      const back = o => { if (live(o)) A.spawn(o); };
      R.step = () => {
        const free = fields.filter(a => !a.two), Q = M.ships.filter(o => live(o) && !stat(o).at), open = M.tick < end; if (open && free.length && Q.length > 1) { if (!wait) wait = M.tick + sec(10); } else wait = 0;
        if (wait && M.tick >= wait) {
          wait = 0; const L = mix(Q).sort((a, b) => a.sdc.since - b.sdc.since); while (free.length && L.length > 1) {      // who has waited longest comes first
            const a = free.shift(), two = [L.shift(), L.splice(Math.floor(rnd() * L.length), 1)[0]], turn = rnd() * TAU; Object.assign(a, { two, phase: 1, till: M.tick + sec(10), r: radius });
            two.forEach((o, k) => { const w = turn + k * Math.PI; stat(o).at = a; take(o, o.code); o.gems = full(o.level); Object.assign(o.s, { ...C.start(o.p), x: a.x + 2 / 3 * radius * Math.cos(w), y: a.y + 2 / 3 * radius * Math.sin(w), r: wrap(w + Math.PI) }); o.u.aim = o.s.r; o.queue = []; o.was = null; }); if (two.includes(M.me)) news('Your duel against {0}', two.find(o => o !== M.me).call);
          }
        }
        for (const a of fields) {
          if (!a.two) continue; if (a.phase === 1 && M.tick >= a.till) { a.phase = 2; a.till = M.tick + sec(60 * set.duel); } if (a.phase === 2) {
            const left = a.till - M.tick; if (left % sec(10) === 0) a.r = shrunk(left); if (M.tick % 60 === 0) for (const o of a.two) if (live(o)) { const out = far(o.s, a) - a.r; if (out > 0) burn(o, 50 + 25 * out / 10); } if (a.phase === 2 && left <= 0) { a.phase = 3; a.till = M.tick + sec(5); for (const o of a.two) stat(o).draw++; if (a.two.includes(M.me)) news('Time is up: a draw'); }
          } else if (a.phase === 3 && M.tick >= a.till) { const L = a.two; Object.assign(a, { two: null, phase: 0, r: radius }); for (const o of L) if (stat(o).at === a) { stat(o).at = null; back(o); } }
        }
        for (const o of M.ships) if (live(o) && !stat(o).at) { if (far(o.s, lobby) > radius) back(o); o.shield = o.arm.full; } if (!open && fields.every(a => !a.two)) { const L = R.order(); M.over = L[0].score === L[1].score && L[0].sdc.loss === L[1].sdc.loss ? { team: null, ship: null, draw: true } : { team: null, ship: L[0] }; }
      };
      R.order = () => M.ships.slice().sort((a, b) => stat(b).win - stat(a).win || stat(a).loss - stat(b).loss || stat(b).draw - stat(a).draw);
      R.plan = o => { const a = stat(o).at, f = other(o); if (!a || a.phase !== 2 || !f || !live(f)) { const c = a || lobby, w = M.tick / 500 + o.id; go(o, c.x + .4 * a2(c) * Math.cos(w), c.y + .4 * a2(c) * Math.sin(w), 6); return; } if (far(o.s, a) > a.r - Math.min(20, .25 * a.r)) { aimAt(o, f); go(o, a.x, a.y); o.mind.next = Math.min(o.mind.next, M.tick + 10); return; } fight(o, f); }; const a2 = c => c.r;
      R.status = () => { const o = M.me || M.seen || M.ships[0], a = stat(o).at, f = other(o); return { sides: f ? [o, f].map(q => ({ name: q.call, own: q === M.me, hue: M.hueOf(q), value: stat(q).win })) : null, clock: a && a.phase < 3 ? a.till - M.tick : wait ? wait - M.tick : Math.max(0, end - M.tick), wait: a ? a.phase === 1 : !!wait, line: a ? (a.phase === 2 && a.till - M.tick < sec(90) && a.till - M.tick > sec(30) ? ['The arena is shrinking'] : null) : wait ? ['The next duels start soon'] : ['Lobby: waiting for a free arena'] }; };
      R.marks = () => spots.map(a => ({ type: 'ring', x: a.x, y: a.y, r: a.r, hue: a === lobby ? 200 : 45 }));
    }

    /* SRC: a qualification for the places at the start, then laps over a track with gates. Generators make no energy: only the batteries on the track (the DRS zones of the mod) fill it, and they are there in the qualification and from the second lap on */
    function src() {
      const POINTS = [10, 8, 6, 5, 4, 3, 2, 1], order = set.field ? [plan.fields[set.field - 1] || plan.fields[0], ...mix(plan.fields.filter((f, i) => i !== set.field - 1))] : mix(plan.fields); let F, line, phase, till, race = 0, first = 0, drs = [], record = null, done = 0, on = false; R.orders = false;
      const clean = o => { o.race = { next: 0, count: 0, lap: 0, at: M.tick, start: null, best: null, last: null, side: null, done: 0, seg: 0 }; }, rank = (a, b) => (phase === 'quali' ? (a.race.best || 1e9) - (b.race.best || 1e9) || b.race.count - a.race.count : (a.race.done || 1e9) - (b.race.done || 1e9) || b.race.count - a.race.count || a.race.at - b.race.at);
      const grid = o => F.grid[o.slot % 16], toGrid = o => { const g = grid(o), G = F.gates[0]; o.slotAt = M.tick; take(o, o.code); Object.assign(o.s, { ...C.start(o.p), x: g.x, y: g.y, r: wrap(G.direction), energy: phase === 'quali' ? o.p.energy : 0 }); o.u.aim = o.s.r; o.was = null; A.mingle(o); };
      function track() {
        F = R.field = order[race % order.length]; race++; A.terrain(F.rows, Infinity); line = way(F); drs = F.drs.map(p => ({ x: p.x, y: p.y, back: 0, i: nodeAt(p.x, p.y) })); record = null; phase = set.qualify ? 'quali' : 'grid'; on = phase === 'quali'; M.ships.forEach((o, i) => { o.slot = i; clean(o); toGrid(o); }); till = M.tick + sec(set.qualify || 11); done = 0; if (M.ships.length) hello();
      }
      function nodeAt(x, y) { let b = 0, v = Infinity; line.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < v) { v = d; b = i; } }); return b; }
      const near = o => nodeAt(o.s.x, o.s.y);
      const hello = () => news(phase === 'quali' ? 'Qualification: your fastest lap decides your place at the start' : 'Prepare for the race');
      // The middle of the track as a closed line of points: from gate to gate, every gate in its direction
      function way(f) {
        // Gates are wider than the track and reach into the parts of it beside them: only the free stretch where the gate itself stands counts, from lo to hi across
        const n = A.nav(), gate = f.gates.map(g => {
          const c = Math.cos(g.direction), e = Math.sin(g.direction), room = k => n.clear(g.x - k * e, g.y + k * c); let m = 0; for (let k = 0; k <= g.width; k += 2.5) { if (room(k) > 2) { m = k; break; } if (room(-k) > 2) { m = -k; break; } }
          let lo = m, hi = m, best = m; while (lo > -g.width && room(lo - 2.5) > 2) lo -= 2.5; while (hi < g.width && room(hi + 2.5) > 2) hi += 2.5; for (let k = lo; k <= hi; k += 2.5) if (room(k) - .06 * Math.abs(k) > room(best) - .06 * Math.abs(best)) best = k; return { ...g, c, e, lo, hi, mx: g.x - best * e, my: g.y + best * c };
        });
        const shut = (x, y) => gate.some(g => { const dx = x - g.x, dy = y - g.y, k = dy * g.c - dx * g.e; return Math.abs(dx * g.c + dy * g.e) < 6 && k > g.lo - 8 && k < g.hi + 8; }), raw = [];
        gate.forEach((g, i) => { const h = gate[(i + 1) % gate.length], P = n.path(g.mx + 12 * g.c, g.my + 12 * g.e, h.mx - 12 * h.c, h.my - 12 * h.e, 9, shut); raw.push([g.mx, g.my], ...(P || []), [h.mx - 12 * h.c, h.my - 12 * h.e]); });
        let L = raw; for (let k = 0; k < 14; k++) L = L.map((p, i) => { const a = L[(i + L.length - 1) % L.length], b = L[(i + 1) % L.length], x = (a[0] + b[0] + 2 * p[0]) / 4, y = (a[1] + b[1] + 2 * p[1]) / 4; return n.clear(x, y) > Math.min(7, n.clear(p[0], p[1])) ? [x, y] : p; });
        const out = []; let rest = 0; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); for (; rest < d; rest += 5) out.push([a[0] + (b[0] - a[0]) * rest / d, a[1] + (b[1] - a[1]) * rest / d]); rest -= d; } return out;
      }
      track(); R.code = () => any(codes); R.home = o => grid(o); R.idle = () => phase === 'grid'; R.immune = () => true; R.spawn = o => { if (o.slot === undefined) { o.slot = M.ships.indexOf(o); clean(o); } const g = grid(o); return { x: g.x, y: g.y, r: F.gates[0].direction, safe: 0, gems: 0 }; };
      R.offer = o => (phase === 'quali' && codes.length > 1 ? { codes, quiet: true } : null); R.took = o => { const g = o.race; g.start = null; g.next = 0; g.side = null; toGrid(o); }; R.died = () => sec(2); const swap = R.change; R.change = o => { const g = o.race; if (phase !== 'quali' || !g || g.tried > 1 || !g.best || till - M.tick < 1.6 * sec(g.best)) return; if (g.lapSeen === g.lap) { swap(o); return; } g.lapSeen = g.lap; o.mind.swap = Infinity; if (M.ships.slice().sort(rank).indexOf(o) >= M.ships.length / 2 && rnd() < .5) { g.tried = (g.tried || 0) + 1; o.mind.swap = M.tick; } };       // the slower half tries another ship after a lap, at most twice
      R.reset = o => { if (phase !== 'quali' && phase !== 'race' || o.race.done) return false; const i = near(o), p = line[i], q = line[(i + 2) % line.length]; Object.assign(o.s, { ...C.start(o.p), energy: o.s.energy, x: p[0], y: p[1], r: Math.atan2(q[1] - p[1], q[0] - p[0]) }); o.race.side = null; return true; };
      function gate(o) {
        const g = o.race, q = F.gates[g.next], dx = o.s.x - q.x, dy = o.s.y - q.y; if (Math.hypot(dx, dy) >= q.width) return; const v = dx * Math.cos(q.direction) + dy * Math.sin(q.direction), was = g.side; g.side = v; if (was === null || was >= 0 || v < 0) return; g.side = null; g.count++; g.at = M.tick;
        if (g.next === 0) { g.lap++; if (g.start !== null) { g.last = (M.tick - g.start) / TICK; if (!g.best || g.last < g.best) g.best = g.last; if (!record || g.last < record) { record = g.last; if (g.lap <= set.laps + 1) news('{0} has the fastest lap: {1}', o.call, time(g.last)); } } g.start = M.tick; if (phase === 'race' && g.lap === 2 && !on) { on = true; news('The batteries are on the track: only they fill your energy'); } }
        g.next = (g.next + 1) % F.gates.length; if (phase !== 'race' && phase !== 'end' || g.lap <= set.laps) return; g.done = ++done; const p = POINTS[done - 1] || 0; o.score += p; news('{0} finishes in place {1}', o.call, done); if (phase === 'race') { phase = 'end'; till = M.tick + sec(35); }
      }
      R.step = () => {
        for (const o of M.ships) if (live(o) && !o.race.done && phase !== 'grid') { gate(o); if (on) for (const d of drs) if (M.tick >= d.back && Math.hypot(d.x - o.s.x, d.y - o.s.y) < 3 + .6 * o.hull.reach) { o.s.energy = o.p.energy; d.back = M.tick + 30; } }
        if (phase === 'quali' && M.tick >= till) { const L = M.ships.slice().sort(rank); if (L[0].race.best) L[0].score += 2; phase = 'grid'; on = false; L.forEach((o, i) => { o.slot = i; clean(o); toGrid(o); }); till = M.tick + sec(11); hello(); } else if (phase === 'grid' && M.tick >= till) { phase = 'race'; for (const o of M.ships) o.race.at = M.tick; news('Go!'); }
        else if (phase === 'end' && (M.tick >= till || M.ships.every(o => o.race.done))) { M.ships.filter(o => !o.race.done).sort(rank).forEach(o => { o.race.done = ++done; o.score += POINTS[done - 1] || 0; }); if (race >= set.races) { const L = M.ships.slice().sort((a, b) => b.score - a.score || a.race.done - b.race.done); M.over = { team: null, ship: L[0] }; } else track(); }
      };
      const time = v => Math.floor(v / 60) + ':' + (v % 60).toFixed(2).padStart(5, '0'); R.time = time; R.order = () => (M.over ? M.ships.slice().sort((a, b) => b.score - a.score || a.race.done - b.race.done) : M.ships.slice().sort(rank)); R.plan = () => {};
      const SKILL = { easy: { ease: .8, dash: .25 }, normal: { ease: .92, dash: .7 }, hard: { ease: 1, dash: 1 } }[set.skill];
      R.drive = o => {                                          // a bot follows the line: it aims ahead of itself, the farther the faster it is, dashes where the way is straight and brakes where it bends
        const g = o.race, { s, u, p } = o, n = line.length, m = o.mind; if (g.done) { u.thrust = u.fire = u.back = false; u.rcs = true; return; } if (g.seg === undefined || M.tick % 30 === 0) g.seg = near(o); let best = Infinity, at = g.seg; for (let k = 0; k < 14; k++) { const q = line[(g.seg + k) % n], d = Math.hypot(q[0] - s.x, q[1] - s.y); if (d < best) { best = d; at = (g.seg + k) % n; } } g.seg = at;
        const v = Math.hypot(s.vx, s.vy), sight = (x, y) => A.nav().line(s.x, s.y, x, y, wide(o)), dir = i => { const a = line[i % n], b = line[(i + 2) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]); }, low = on && s.energy < .7 * p.energy && p.energy > 0; let look = Math.round((9 + 26 * v) / 5) + 1, q; while (look > 2 && !sight(...line[(at + look) % n])) look--; q = line[(at + look) % n];
        if (low) { let b = 13; for (const e of drs) { const k = (e.i - at + n) % n; if (k > 0 && k < b && M.tick >= e.back && sight(e.x, e.y)) { b = k; q = [e.x, e.y]; } } }       // a battery a little ahead is worth a small detour
        const dx = q[0] - s.x, dy = q[1] - s.y, d = Math.hypot(dx, dy) || 1; let bend = 0; for (let k = 0; k <= Math.round((18 + 55 * v) / 5); k += 2) bend = Math.max(bend, Math.abs(wrap(dir(at + k) - dir(at))));
        const risk = v > .1 && !A.nav().line(s.x, s.y, s.x + 32 * s.vx, s.y + 32 * s.vy, .6 * wide(o)), firm = risk ? 1.4 : .75, top = SKILL.ease * p.speed * (risk ? .7 : 1) * (bend > 1.3 ? .72 : bend > .8 ? .85 : 1), vx = dx / d * top, vy = dy / d * top; u.aim = Math.atan2(vy - firm * (s.vy - vy * (s.vx * dx + s.vy * dy) / d / Math.max(1e-6, top)), vx - firm * (s.vx - vx * (s.vx * dx + s.vy * dy) / d / Math.max(1e-6, top))); const off = Math.abs(wrap(u.aim - s.r)); u.rcs = true; u.back = false; u.thrust = off < .9 && (v < top || bend < .8);
        if (p.dash) { if (M.tick % 40 === 0) m.nerve = rnd() < SKILL.dash; const fast = !risk && bend < .45 && off < .3 && m.nerve; u.fire = s.dash ? !risk && bend < .8 && off < .6 && (p.dash.burst <= p.dash.speed || M.tick % 90 !== 0) : fast && s.energy >= p.dash.start && M.tick % 3 !== 0; } else u.fire = false;
        if (v < .05) { if (++m.stuck > 150) { m.stuck = 0; R.reset(o); g.seg = near(o); } } else m.stuck = 0;
      };
      R.status = () => { const o = M.me || M.seen || M.ships[0], g = o.race, L = R.order(), pos = L.indexOf(o) + 1, lap = g.start === null ? null : (M.tick - g.start) / TICK; return { race: true, clock: phase === 'race' ? null : Math.max(0, till - M.tick), wait: phase === 'grid', line: phase === 'quali' ? ['Qualification'] : phase === 'grid' ? ['Prepare for the race'] : g.done ? ['Finished: place {0}', g.done] : ['Lap {0} of {1}', clamp(g.lap, 1, set.laps), set.laps], place: phase === 'grid' ? o.slot + 1 : g.count || phase !== 'quali' ? pos : null, all: M.ships.length, lap: lap === null ? null : time(lap), best: g.best ? time(g.best) : null }; };
      R.marks = () => { const o = M.me || M.seen || M.ships[0], q = F.gates[o.race.next]; return [...F.gates.map((g, i) => ({ type: 'gate', x: g.x, y: g.y, dir: g.direction, w: g.width, hue: i ? 200 : 0, next: g === q, start: !i, point: g === q && phase !== 'grid', name: null })), ...(on ? drs.filter(d => M.tick >= d.back).map(d => ({ type: 'battery', x: d.x, y: d.y, hue: 130 })) : [])]; }; R.line = () => line;
    }

    /* Destroy the Mothership: each team protects one huge ship that has five abilities */
    function dtm() {
      const T = teams(R, [['Lunatic', 180], ['Solarium', 42]]), X = [-400, 400], BASE = 90, HEAL = 120, start = sec(10), wait = sec(set.ability), mother = [...by.values()].find(e => e.mother), row = t => { const L = codes.filter(c => (c > 707) === !!t); return L.length ? L : codes; }, heads = [null, null], rings = [], inBase = (o, t) => Math.hypot(o.s.x - X[t], o.s.y) <= BASE; if (!mother) throw changed();
      R.field = plan.fields[0]; A.terrain(plan.fields[0].rows, set.rocks); R.teams = T; R.home = o => ({ x: X[o.team], y: 0 }); const spec = change => { const e = { ...mother, ship: JSON.parse(JSON.stringify(mother.ship)) }; e.ship.specs.shield.capacity = [set.mother, set.mother]; change(e.ship.specs); return e; }, two = (o, k, v) => { o[k] = [v, v]; };
      by.set(791, spec(() => {})); by.set(792, spec(s => { two(s.generator, 'capacity', 1); two(s.ship, 'rotation', .001); two(s.ship, 'speed', 600); two(s.ship, 'acceleration', 100); })); by.set(793, spec(s => { two(s.ship, 'rotation', 50); two(s.ship, 'speed', 75); two(s.ship, 'acceleration', 80); })); by.set(794, spec(s => { if (mother.over) { const c = s.shield; Object.assign(s, JSON.parse(JSON.stringify(mother.over))); s.shield = { ...s.shield, capacity: c.capacity }; } }));
      const ABILITY = [['Hyperspeed', 1], ['Missile swarm', 5], ['Absolute control', 5], ['Burst heal', 5], ['Overdrive', 5]], head = o => heads[o.team] === o; for (const c of [792, 793, 794]) A.same(c, 791); R.head = head; R.heads = heads; const TINT = [240, 0]; R.tint = o => (head(o) ? TINT[o.team] : null);       // a mothership has a color of its own: blue for the sky-blue team, red for the yellow one
      const DASH = 75, become = (o, code) => { const v = o.shield; A.wear(o, code, true); o.shield = Math.min(v, o.arm.full); };
      function crown() { for (const t of [0, 1]) { const L = mine(t), o = t === 0 && M.me && set.captain === 1 ? L.find(q => q !== M.me) || L[0] : L[0]; heads[t] = o; o.able = ABILITY.map(() => 0); o.act = null; take(o, 791); o.gems = 980; Object.assign(o.s, { x: t ? 120 : -120, y: 0, vx: 0, vy: 0 }); const p = beside(o, o.s, 0); o.s.x = p.x; o.s.y = p.y; o.was = null; A.mingle(o); if (o.mind) Object.assign(o.mind, { path: null, next: 0 }); } }
      R.code = o => any(row(o.team)); R.idle = () => M.tick < start; R.immune = o => !head(o) && inBase(o, o.team); R.spawn = o => { const p = beside(o, { x: X[o.team], y: 0 }, place(o)); return { ...p, r: o.team ? Math.PI : 0, safe: sec(2), gems: 980 }; };
      R.offer = o => (!head(o) && inBase(o, o.team) ? { codes: row(o.team), quiet: M.tick >= start, till: start } : null); R.took = o => { o.gems = 980; }; R.died = (o, k) => { if (k && k !== o) k.score += Math.round(o.score / 2) + 2000; if (head(o) && M.tick > start) { M.over = { team: 1 - o.team }; news('The mothership of the {0} team is destroyed', T[o.team].name); return 1e9; } return sec(4); };
      R.use = (o, i) => {
        if (!head(o) || !live(o) || !ABILITY[i] || M.tick < o.able[i] || o.act) return false; o.able[i] = M.tick + wait; const till = M.tick + sec(ABILITY[i][1]), a = o.act = { i, till };
        if (i === 0) become(o, 792); else if (i === 2) become(o, 793); else if (i === 4) become(o, 794); else if (i === 3) rings.push({ x: o.s.x, y: o.s.y, team: o.team, at: M.tick + sec(3), till }); else a.next = M.tick; if (o === M.me && i === 4) news('Overdrive takes 1500 of your shield every second'); return true;
      };
      R.tools = o => (head(o) ? ABILITY.map(([name], i) => ({ name, ready: clamp(1 - (o.able[i] - M.tick) / wait, 0, 1), on: !!(o.act && o.act.i === i) })) : []);
      R.step = () => {
        if (M.tick === start) { crown(); news('Destroy the mothership of the other team and protect your own'); if (M.me && head(M.me)) news('You are the mothership: keys 1 to 5 use its abilities'); } if (M.tick < start) return;
        for (const o of heads) if (o && o.act && live(o)) { const a = o.act; if (a.i === 1 && M.tick >= a.next) { a.next = M.tick + 15; o.ammo = { missile: 1 }; o.arm2 = 'missile'; o.armAt = 0; if (o.bot || o.u.launch) A.launch(o); } if (a.i === 4 && M.tick % 60 === 0) o.shield = Math.max(0, o.shield - 1500); if (M.tick >= a.till) { o.act = null; o.ammo = {}; o.arm2 = null; if (o.code !== 791) become(o, 791); } }
        for (const r of rings.slice()) { if (M.tick === r.at) for (const o of mine(r.team)) if (live(o) && Math.hypot(o.s.x - r.x, o.s.y - r.y) <= HEAL) o.shield = Math.min(o.arm.full, o.shield + 9999); if (M.tick >= r.till) rings.splice(rings.indexOf(r), 1); }
        if (M.tick % 15 === 0) for (const o of M.ships) if (live(o) && Math.abs(o.s.x) > 742) { if (head(o)) o.shield = Math.max(0, o.shield - 1500); else A.die(o, null); }
        if (M.tick % 30 === 0) for (const o of M.ships) { if (!live(o)) continue; if (!head(o) && inBase(o, o.team)) o.s.energy = 0; let v = 0; if (inBase(o, 1 - o.team)) v = head(o) ? 2000 : 10 * o.level; else if (head(o) && inBase(o, o.team) && M.tick > start + sec(30)) v = set.mother / 180; if (!v) continue; if (o === M.me && !(M.tick < R.told)) { R.told = M.tick + sec(6); news(inBase(o, o.team) ? 'A mothership must not stay in its own base: it is damaged there' : 'You are in the base of the other team: it damages your ship'); } burn(o, v); }
      };
      R.plan = o => {
        const m = o.mind, own = heads[o.team], other = heads[1 - o.team]; if (!own || !other) return; const L = foes(o).filter(f => !inBase(f, f.team)), f = nearest(o, L), d = f ? far(f.s, o.s) : Infinity;
        if (head(o)) {
          // A mothership of the computer: now it holds its side of the map, now it goes for the other one, more readily the stronger it is and the longer the game lasts; it turns back when it is much weaker. Each ability has its moment
          const left = o.shield / o.arm.full, edge = o.shield / Math.max(1, other.shield), gap = far(other.s, o.s), hot = f && d < 65, age = (M.tick - start) / TICK, turn = t => Math.abs(wrap(Math.atan2(t.y - o.s.y, t.x - o.s.x) - o.s.r)), pals = mine(o.team).filter(q => q !== o && live(q) && far(q.s, o.s) < HEAL).length;
          if (m.stance && m.stance.hunt && M.tick > m.stance.till && gap < 110) m.stance = { flee: true, till: M.tick + sec(20 + 10 * rnd()) }; if (!m.stance || M.tick > m.stance.till) { const hunt = edge > .55 && age > 45 && rnd() < .3 + .3 * (edge > 1) + .4 * Math.min(1, age / 420); m.stance = { hunt, till: M.tick + sec(hunt ? 60 + 50 * rnd() : 20 + 25 * rnd()) }; } if (edge < .5 && left < .35 && gap < 110 && !m.stance.flee) m.stance = { flee: true, till: M.tick + sec(14) };
          if (left < .8 && (pals || left < .6) && rnd() < .5) R.use(o, 3); if (hot && rnd() < .35) R.use(o, 1); if (hot && (turn(f.s) > .9 || L.filter(q => far(q.s, o.s) < 65).length > 1) && rnd() < .3) R.use(o, 2); if (f === other && d < 60 && left > .3 && turn(f.s) < .5 && rnd() < .4) R.use(o, 4);
          const side = o.team ? 1 : -1, home = { x: 190 * side, y: 50 * Math.sin(M.tick / 900) }, want = m.stance.flee ? home : m.stance.hunt ? other.s : null; if (want && (m.stance.flee || gap > DASH + 40) && far(want, o.s) > DASH + 15 && turn(want) < .12) { const c = Math.cos(o.s.r), e = Math.sin(o.s.r); if (A.nav().line(o.s.x, o.s.y, o.s.x + (DASH + 10) * c, o.s.y + (DASH + 10) * e, wide(o))) R.use(o, 0); }
          if (m.stance.flee) { go(o, home.x, home.y, 10); return; } if (gap < 60 && seen(o, other)) { fight(o, other); return; } if (m.stance.hunt) { if (hot && f !== other && rnd() < .4 && gap > 110) fight(o, f); else chase(o, other); return; } if (hot) { fight(o, f); return; }
          const w = M.tick / 900 + o.team * Math.PI; go(o, 170 * side + 40 * Math.cos(w), 60 * Math.sin(w), 15); return;
        }
        if (obey(o)) return; m.keep = m.keep === undefined ? place(o) % 4 === 3 : m.keep; if (!inBase(o, o.team) && avenge(o)) return; m.back = tired(o); if (m.back) { rest(o, { x: .93 * X[o.team], y: 0 }); return; }
        if (inBase(o, o.team)) { go(o, .5 * X[o.team], 40 * Math.sin(o.id)); return; } const guard = m.keep || own.shield < .35 * own.arm.full && other.shield > own.shield && o.id % 2; if (guard) { const near = nearest(own.mind ? own : o, L.filter(q => far(q.s, own.s) < 110)); if (near) chase(o, near); else go(o, own.s.x + 25 * Math.cos(o.id), own.s.y + 25 * Math.sin(o.id), 10); return; }
        const what = mood(o, f, other.s); if (what === 'stay') return; if (what === 'back') { go(o, own.s.x + 30 * Math.cos(2.4 * o.id), own.s.y + 30 * Math.sin(2.4 * o.id), 10); return; }
        chase(o, inBase(other, other.team) ? f || other : other);
      };
      R.status = () => ({ sides: T.map((t, i) => ({ ...t, tint: TINT[i], value: null, share: heads[i] ? Math.max(0, heads[i].down ? 0 : heads[i].shield) / set.mother : 1, sum: heads[i] ? Math.max(0, Math.round(heads[i].down ? 0 : heads[i].shield)) : set.mother })), clock: M.tick < start ? start - M.tick : null, wait: M.tick < start });
      R.marks = () => [...T.map((t, i) => ({ type: 'ring', x: X[i], y: 0, r: BASE, hue: t.hue })), ...rings.map(r => ({ type: 'ring', x: r.x, y: r.y, r: HEAL, hue: 130, glow: true })), ...heads.map((o, i) => (o && live(o) && o !== M.me ? { type: 'none', x: o.s.x, y: o.s.y, hue: TINT[i], name: T[i].name, point: true } : null)).filter(Boolean)];
    }
  }
  return { LIMITS, FIXED, is, read, fleet, net, play };
});
