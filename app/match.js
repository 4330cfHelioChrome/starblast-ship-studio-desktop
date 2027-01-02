// Matches: the Team and Survival games of Starblast.io against ships that the computer flies, with any ship series and with numbers of your own.
// MatchCore is the whole game without a page (map, asteroids, gems, upgrades, lives, stations, bots, the end), so it can be tested on its own; StudioMatch (match-ui.js) shows it and steers your ship.
// Ships move, shoot, dig and collide by the rules of flight.js, duel.js, gems.js and arms.js. The numbers of the modes (levels and shields of a station, its capacity, prices, the map, the last phase of
// Survival) follow the public page of the game and the wiki (December 2026), written anew here. What the server of the game decides is an estimate: how the bots play, what a kill is worth, how a station
// loses gems under fire, where asteroids lie and what they hold. The rules of the game mods stand in modes.js, those of Deathmatch, Battle Royale and Invasion in arcade.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'), require('./duel.js'), require('./gems.js'), require('./aliens.js'), require('./arms.js'), require('./series.js'), require('./pods.js'), require('./modes.js'), require('./signs.js'), require('./arcade.js'), require('./gamemode.js'));
  else root.MatchCore = factory(root.FlightCore, root.DuelCore, root.GemCore, root.AlienCore, root.ArmsCore, root.SeriesCore, root.PodCore, root.ModeCore, root.SignCore, root.ArcadeCore, root.GameCore);
})(typeof self !== 'undefined' ? self : this, function (C, D, G, A, W, R, P, X, S0, Y, Game) {
  const TICK = C.TICK, TAU = 2 * Math.PI, wrap = C.wrap, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // the eight upgrades of a ship, in the order of the game's keys 1 to 8
  const STATS = ['Shield capacity', 'Shield regeneration', 'Energy capacity', 'Energy regeneration', 'Laser damage', 'Laser speed', 'Ship speed', 'Agility'];
  const HUES = [205, 0, 125, 48, 285], TEAMS = ['Blue', 'Red', 'Green', 'Yellow', 'Purple'];
  // the names the game gives to players who type none (they stand in its public page, and on Namuwiki)
  const NAMES = 'Arkady Darell,Bel Riose,Cleon I,Dors Venabili,Ebling Mis,Gaal Dornick,Hari Seldon,Hober Mallow,Janov Pelorat,The Mule,Preem Palver,R.D. Olivaw,R.G. Reventlov,Raych Seldon,Salvor Hardin,Wanda Seldon,Yugo Amaryl,James T. Kirk,Leonard McCoy,Hikaru Sulu,Montgomery Scott,Spock,Picard,Christine Chapel,Nyota Uhura,Pavel Chekov,Ford,Zaphod,Marvin,Anakin,Luke,Leia,Ackbar,Tarkin,Jabba,Rey,Kylo,Han,Vader,D.A.R.Y.L.,HAL 9000,Lyta Alexander,Stephen Franklin,Lennier'.split(',');
  // The jobs of the bots. need: what they look for in a ship (damage, energy recovery, energy, shield, shield recovery, speed, turning)
  const ROLES = {
    miner: { need: [.9, .8, .2, .5, .2, 0, 0] },
    fighter: { need: [.9, .3, .2, .4, .1, .6, .7] },
    raider: { need: [1, .4, .3, .8, .5, .2, 0] },
    support: { need: [.1, 1.2, .5, .4, .2, .3, .1] },
  };
  const GUARDIAN = [.5, .2, .2, 1.2, .8, -.3, -.3];              // what nearly all bots look for in an Invasion: shield
  // How much the bots like each of the eight stats (HelioChrome's ranking: 4, then 2, 7 and 8, then 1 and 3, then 6, and 5 last). Only a liking: the order is drawn by lot with these weights
  const LIKED = [3, 5, 3, 11, .5, 1.4, 5, 5];
  const DARE = [0, .003, .008, .02, .05, .14, .34, .65];           // the chance that a bot dares to attack a station, by tier (`dares`)
  const ranking = rnd => LIKED.map((w, k) => [Math.pow(rnd(), 1 / w), k]).sort((a, b) => b[0] - a[0]).map(q => q[1]);
  const CREW = ['miner', 'fighter', 'raider', 'miner', 'support', 'fighter', 'miner', 'raider', 'fighter'];       // who joins a team, in turn
  const BASES = 'Alder Gate,Corvin Yard,Mirelle Dock,Tarn Harbor,Ostrava Ring,Hollow Reach,Kestrel Point,Vesper Yard,Ivory Gate,Dunmore Dock,Sable Harbor,Orchid Ring,Lantern Reach,Pallas Point,Quarry Gate,Winter Yard'.split(',');       // the stations have names of our own
  const STORE = [['rocket', 100, 4], ['missile', 250, 2], ['torpedo', 500, 1], ['mine', 100, 8], ['heavy', 200, 4]];       // weapon, price in credits, how many
  const { TALK } = S0;                                          // the words of the signals of each mode, each with its key (signs.js)
  const PODS = [['mining', 120], ['attack', 120], ['defense', 120]], LOOT = 30 * TICK;      // pods: price in credits; a ship has room for as many as its tier (the game has as many places as that for everything from the store). LOOT: how long a lost one lies there, an estimate

  /* ----- the settings ----- */
  // [name, the least, the most, step, default in Team, default in Survival (undefined: not in this mode)]
  const LIMITS = {
    teams: [0, 5, 1, 3, 0], bots: [1, 60, 1, 14, 14], map: [20, 200, 20, 80, 60], pattern: [1, 9999, 1, 1, 1],
    crystal: [0, 5, .1, 2, 1.4], rocks: [0, 5, .1, 1, 1], lives: [1, 6, 1, 4, 3], maxLevel: [1, 7, 1, 7, 7],
    speed: [.1, 3, .1, 1.2, 1.2], friction: [0, 2, .1, 1, 1], damage: [.1, 5, .1, 1, 1], shieldRegen: [0, 5, .1, 1, 1], energyRegen: [0, 5, .1, 1, 1], statCost: [0, 5, .1, 1, 1], shipCost: [.1, 5, .1, 1, 1],
    stationSize: [1, 4, 1, 2], stationCapacity: [.1, 10, .1, 1], stationShield: [.1, 5, .1, 1], stationRegen: [0, 5, .1, 1], stationRepair: [.05, 1, .05, .25],
    finalTime: [1, 120, 1, undefined, 30], finalLevel: [2, 8, 1, undefined, 7],
  };
  const LOOKS = { looks: [0, 1, 1, 0], beams: [0, 1, 1, 0] }, MATERIALS = ['zinc', 'alloy', 'carbon', 'titanium', 'gold'], BEAMS = ['single', 'double', 'digital', 'lightning'];      // in every mode: whether each bot has a material and a laser shape of its own, drawn by lot (else Zinc and the single laser)
  // the limits and the standard value of a setting in a mode (the modes of the game mods have their own, see modes.js), or null where the mode does not have it
  const rules = mode => (X.is(mode) ? X : Y.is(mode) ? Y : null);      // who holds the rules of a mode that is not Team or Survival
  const limit = (key, mode) => { if (LOOKS[key]) return LOOKS[key]; const L = LIMITS[key], Q = rules(mode); if (Q) return Q.LIMITS[mode][key] || null; if (!L) return null; const v = L[mode === 'team' ? 3 : 4]; return v === undefined ? null : [L[0], L[1], L[2], v]; }, has = (key, mode) => !!limit(key, mode);
  function settings(mode, o = {}) {
    mode = mode === 'survival' || rules(mode) ? mode : 'team'; const Q = rules(mode), s = { mode, skill: D.LEVELS[o.skill] ? o.skill : 'normal', healing: o.healing !== false, start: o.start || 0, ...(Q ? Q.FIXED : {}) };
    for (const k in { ...(Q ? Q.LIMITS[mode] : LIMITS), ...LOOKS }) { if (!has(k, mode)) continue; const [a, b, step, usual] = limit(k, mode), v = Number(o[k]); s[k] = o[k] === undefined || o[k] === '' || !isFinite(v) ? usual : Math.round(clamp(v, a, b) / step) * step; s[k] = clamp(+s[k].toFixed(2), a, b); }
    if (mode === 'team') s.teams = Math.max(2, s.teams); else if (s.teams === 1) s.teams = 0; if (X.is(mode)) s.map = 60;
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
  function fit(entry, kit, ups, o) {
    const L = entry.level, top = L >= 7, { p, arm, guns: G2 } = C.tuned(entry.ship, kit.model.guns, ups.map(u => (top ? 1 : u / L)), o, top ? 1 : ups.reduce((a, b) => a + b, 0) / (8 * L)), guns = G2.map(g => ({ g, v: C.volley(g, kit.model.unit), next: 0 }));
    return { p, arm, guns, gun: guns.length ? D.mainGun(guns, 1, p) : null };
  }

  /* ----- the station ----- */
  const MODULES = { 1: [1, 1, 4], 2: [2, 2, 8], 3: [3, 3, 12], 4: [6, 4, 26] };       // depots, spawn modules, structure, by size
  const dice = seed => { let v = (Math.floor(seed) * 7919 + 17) % 2147483647; const f = () => { v = (v * 16807) % 2147483647; return v / 2147483647; }; f(); f(); return f; };
  const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]];                 // north, east, south, west on the grid of the station
  // Whether a place beside a station is shut in: the station lies next to it on three sides, or in all four directions. Such places look like a closed yard, and a ship inside is stuck.
  const shut = (at, x, y, far) => { let side = 0, all = 0; for (const [a, b] of SIDES) for (let d = 1; d <= far; d++) if (at.has((x + a * d) + ',' + (y + b * d))) { all++; if (d === 1) side++; break; } return side > 2 || all > 3; };
  const yards = at => { const L = [...at.values()], X = L.map(c => c[0]), Y = L.map(c => c[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), far = Math.max(x1 - x0, y1 - y0); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (!at.has(x + ',' + y) && shut(at, x, y, far)) return true; return false; };
  // Is a station nearly a straight line? Its parts lie far apart along one direction only, or more than half of them in one row
  function thin(L) {
    const n = L.length, mx = L.reduce((a, c) => a + c[0], 0) / n, my = L.reduce((a, c) => a + c[1], 0) / n; let xx = 0, yy = 0, xy = 0; for (const [x, y] of L) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
    const mid = (xx + yy) / 2, d = Math.hypot((xx - yy) / 2, xy), row = k => Math.max(...L.map(c => L.filter(e => e[k] === c[k]).length)); return (mid - d) / (mid + d) < .4 || Math.max(row(0), row(1)) > Math.max(4, .45 * n);
  }
  // A station of our own design: structure that hangs together on a grid, with every depot and spawn module at an end. Its arms never meet again and shut in no place. -> [{ type, x, y, dir (the side its hook, or the first of its hooks, shows), shape }]
  function layout(size, seed) {
    const [dep, spawn, frame] = MODULES[size] || MODULES[2];
    for (let t = 0; ; t++) {
      const rnd = dice(seed * 101 + t), at = new Map([['0,0', [0, 0]]]), key = (x, y) => x + ',' + y, around = (x, y) => SIDES.map(([a, b]) => at.has(key(x + a, y + b))); let tries = 0;
      while (at.size < frame) { const L = [...at.values()], [x, y] = L[Math.floor(rnd() * L.length)], [a, b] = SIDES[Math.floor(rnd() * 4)], k = key(x + a, y + b); if (!at.has(k) && around(x + a, y + b).filter(Boolean).length === 1) { at.set(k, [x + a, y + b]); if (yards(at)) at.delete(k); } if (++tries > 4000) break; }
      if (at.size < frame) continue;
      const free = []; for (const [x, y] of at.values()) SIDES.forEach(([a, b], d) => { const X = x + a, Y = y + b; if (!at.has(key(X, Y)) && around(X, Y).filter(Boolean).length === 1) free.push([X, Y, (d + 2) % 4]); });
      free.sort(() => rnd() - .5); const ends = []; for (const f of free) if (ends.length < dep + spawn && !ends.some(e => Math.abs(e[0] - f[0]) + Math.abs(e[1] - f[1]) < 2)) { at.set(key(f[0], f[1]), f); if (yards(at)) at.delete(key(f[0], f[1])); else ends.push(f); }
      if (ends.length < dep + spawn || t < 400 && thin([...at.values()])) continue;
      const out = ends.map(([x, y, dir], i) => ({ type: i < dep ? 'deposit' : 'spawning', x, y, dir, shape: 'N' }));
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
  const WIDE = { deposit: .92, spawning: .85, structure: .5 };       // the round core of a module, for aiming and for flying round it, in shares of the scale
  const GATE = .62;                                              // half the width of the entrance of a depot

  // The outline of a module that stops ships and shots, in shares of the scale, 0: the way its hook shows. The page gives the outlines of the real models; without them these plain ones of round pieces do.
  function pieces(list) { const N = 100; return Array.from({ length: N }, (_, i) => { const a = TAU * i / N, c = Math.cos(a), n = Math.sin(a); return list.reduce((v, [x, y, r]) => { const on = x * c + y * n, q = r * r - (x * x + y * y - on * on); return q > 0 ? Math.max(v, on + Math.sqrt(q)) : v; }, 0); }); }
  const armOf = side => [.5, .65, .8, .95, 1.1].map(d => { const a = -side * Math.PI / 2; return [d * Math.cos(a), d * Math.sin(a), .16]; });
  const PLAIN = { deposit: pieces([[0, 0, .92], [.6, .6, .35], [.6, -.6, .35], [-.6, .6, .35], [-.6, -.6, .35], ...armOf(0)]), spawning: pieces([[0, 0, .85], ...armOf(0)]) }; for (const k of ['N', 'NS', 'NE', 'NES', 'NESW']) PLAIN[k] = pieces([[0, 0, .45], ...[...k].flatMap(c => armOf('NESW'.indexOf(c)))]);
  // For every place in such an outline: how deep it is and the shortest way out. Worked out once for each outline.
  const wells = new WeakMap();
  function well(radii) {
    let w = wells.get(radii); if (w) return w; const N = radii.length, reach = Math.max(...radii), n = 56, q = 2 * reach / n, P = [], cells = new Float32Array(3 * n * n); for (let i = 0; i < N; i++) { const a = TAU * i / N, b = TAU * (i + 1) / N, x = radii[i] * Math.cos(a), y = radii[i] * Math.sin(a), X = radii[(i + 1) % N] * Math.cos(b), Y = radii[(i + 1) % N] * Math.sin(b), k = Math.max(1, Math.ceil(Math.hypot(X - x, Y - y) / .06)); for (let j = 0; j < k; j++) P.push([x + (X - x) * j / k, y + (Y - y) * j / k]); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (i + .5) * q - reach, y = (j + .5) * q - reach, f = ((Math.atan2(y, x) / TAU * N) % N + N) % N, k = Math.floor(f), r = radii[k % N] + (radii[(k + 1) % N] - radii[k % N]) * (f - k); if (Math.hypot(x, y) >= r) continue; let d = Infinity, bx = 0, by = 0; for (const [X, Y] of P) { const e = (X - x) * (X - x) + (Y - y) * (Y - y); if (e < d) { d = e; bx = X - x; by = Y - y; } } d = Math.sqrt(d) || 1e-6; cells.set([d, bx / d, by / d], 3 * (i * n + j)); }
    w = { reach, n, q, cells }; wells.set(radii, w); return w;
  }

  /* ----- the world ----- */
  const plainAliens = new Map(), plainAlien = type => { if (!plainAliens.has(type)) plainAliens.set(type, { hull: C.outline(A.plain(A.WIDE[type] || 6)), kit: null }); return plainAliens.get(type); };       // aliens without their models: a flat body of the same size
  const SAFE = 10 * TICK, GONE = 4 * TICK, ORBIT = 3600 * TICK, SPIN = 1200 * TICK, DOCK = 60 * TICK, LOOSE = 4 * TICK, HAND = TICK / 2, RIP = 5 * TICK, MOSTGEMS = 1600;
  // o: settings(); ships: series(); build: the model of a ship (ShipModel.build); player: false = only bots (for tests); hull: gives the outline of a station module (as PLAIN) or nothing
  // the settings of a match of one of the game's own modes as the options of a real game (see FIELDS in gamemode.js). start: the code of the first ship, '' = the first of the series. left: what the game has no option for
  const OPTIONS = { map: 'map_size', crystal: 'crystal_value', rocks: 'asteroids_strength', speed: 'speed_mod', friction: 'friction_ratio', shieldRegen: 'shield_regen_factor', energyRegen: 'power_regen_factor', lives: 'lives', maxLevel: 'max_level', finalTime: 'survival_time', finalLevel: 'survival_level',
    stationSize: 'station_size', stationCapacity: 'station_crystal_capacity', stationRegen: 'station_regeneration', stationRepair: 'station_repair_threshold' };
  function exported(s, start = '') {
    const mode = s.mode, std = settings(mode), out = { max_players: s.bots + 1 }, left = []; if (start) out.start = String(start);
    for (const k of Object.keys(s)) { if (!has(k, mode) || LOOKS[k] || ['bots', 'pattern', 'start', 'field'].includes(k)) continue; if (k === 'teams' && mode === 'team') out.friendly_colors = s.teams; else if (k === 'tier' && mode === 'deathmatch') { if (s.tier) out.tiers = [s.tier]; } else if (OPTIONS[k]) out[OPTIONS[k]] = s[k]; else if (s[k] !== std[k]) left.push(k); }
    if (mode === 'team') out.healing_enabled = !!s.healing; return { set: Game.clean(mode, out), left };
  }
  // plan: for the modes of the game mods: what ModeCore.read found (maps and tracks); ships are then the places of the mod (ModeCore.fleet); breed: type of an alien -> { hull, kit }, its outline and its model for the page
  function create({ set, ships, build, player = true, rnd = Math.random, hull = null, plan: script = null, breed = plainAlien }) {
    let Z = null; const mod = !!rules(set.mode), walls = X.is(set.mode), grow = set.mode === 'invasion', fixed = mod && !grow; if (walls) set.map = script.fields[0].n;      // Z: the rules of a mode from modes.js or arcade.js, or null; walls: it has a map of its own; fixed: its ships are never upgraded
    const N = set.map, full = 10 * N, half = full / 2, team = set.mode === 'team', kits = new Map(), low = ships.length ? ships[0].level : 1, by = new Map(ships.map(s => [s.code, s]));
    if (!ships.length) throw new Error('The series has no ship to fly');
    const M = { set, tick: 0, ships: [], shots: [], gems: [], arms: [], loot: [], stations: [], aliens: [], seen: null, fx: { stubs: [], sparks: [], lights: [], notes: [], news: [], gave: [], rips: [], wins: [] }, eye: null, over: null, calm: false, final: 0, me: null, full, half, build, by };
    const d1 = v => v - full * Math.round(v / full), near = (v, ref) => ref + d1(v - ref), far = (a, b) => Math.hypot(d1(a.x - b.x), d1(a.y - b.y)); Object.assign(M, { d1, near, far });

    /* the asteroids: one square of 10 x 10 units each, worked out once from the number of the pattern */
    const rocks = new Array(N * N).fill(null), pick = dice(set.pattern), ph = Array.from({ length: 8 }, () => pick() * TAU), waves = [1, 2, 3, 4].map(() => [Math.round(pick() * 6 - 3), Math.round(pick() * 6 - 3)]);
    const cell = (i, j) => ((i % N) + N) % N * N + ((j % N) + N) % N;
    if (!walls) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      let lane = 0; waves.forEach(([a, b], k) => { lane += Math.sin(TAU * (a * i + b * j) / N * Math.max(1, N / 40) + ph[k]); });   // (whole waves, so the field has no seam)
      const chance = .1 + .16 * Math.max(0, lane), x = (i + .5) * 10 - half, y = (j + .5) * 10 - half, v = [pick(), pick(), pick(), pick(), pick()];
      if (v[0] > chance || team && Math.abs(Math.hypot(x, y) / half - Math.SQRT1_2) < .15) continue;
      const r = 1 + 4 * Math.pow(v[1], 1.4), free = 5 - r, q = { x: x + (2 * v[2] - 1) * free, y: y + (2 * v[3] - 1) * free, r, full: r, id: Math.floor(v[4] * 1e6), key: cell(i, j), hp: 0, back: 0, by: null }; q.hp = C.health(r) * set.rocks; rocks[q.key] = q;
    }
    M.rocks = rocks;
    // The map of a mod: rows of digits from north to south, 9 is an asteroid that fills its square (radius 5), as the client reads it. strength: Infinity for walls that nothing breaks. rows: null: an empty map
    let net = null; function terrain(rows, strength) {
      rocks.fill(null); if (rows) rows.forEach((row, n) => { for (let i = 0; i < N; i++) { const c = row[i], d = c === '+' ? 9 : c >= '1' && c <= '9' ? +c : 0; if (!d) continue; const j = N - 1 - n, r = 5 * d / 9, free = 5 - r, q = { x: (i + .5) * 10 - half + (2 * rnd() - 1) * free, y: (j + .5) * 10 - half + (2 * rnd() - 1) * free, r, full: r, id: Math.floor(rnd() * 1e6), key: cell(i, j), hp: 0, back: 0, by: null }; q.hp = strength === Infinity ? Infinity : C.health(r) * strength; rocks[q.key] = q; } });
      net = X.net(full, rocks); M.drawn = (M.drawn || 0) + 1;
    }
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
    const shape = o => ({ x: o.s.x, y: o.s.y, r: o.s.r, k: 1, radii: o.hull.radii, reach: o.hull.reach }), alive = o => !o.down && !o.out, open = o => alive(o) && !o.dock && o.safe <= 0 && !(Z && Z.immune(o));
    const foes = (a, b) => a !== b && (a.team === null || a.team !== b.team), strikes = (a, b) => foes(a, b) || !!M.friendly && a !== b, hueOf = o => (o.team === null ? o.hue : mod ? (Z.tint(o) ?? Z.teams[o.team].hue) : HUES[o.team]), nameOf = o => (Z && Z.anonymous && Z.anonymous(o) ? '???' : o.call);
    // teaming in Survival: up to three ships that leave each other alone and fight together. Their shots still hurt each other, as in the game
    const allied = (a, b) => !!a.pack && a.pack === b.pack, hostile = (a, b) => foes(a, b) && !allied(a, b), PACK = 3;
    // the tier of the station decides how far its ships can go: two tiers above its own level, the last one only with a full station of level 4
    const reach = o => { let l = set.maxLevel; if (team) { const h = M.stations[o.team]; l = Math.min(l, M.opens(h)); } if (M.final) l = Math.min(l, 6); return l; };
    const livesOf = level => (grow ? set.lives : mod || level <= low ? Infinity : set.lives), cargoOf = level => Math.max(1, Math.round(G.capacity(level) * set.shipCost)), priceOf = o => Math.round(5 * o.level * set.statCost);
    function wear(o, code, ups, keep) {                         // the ship o becomes the ship `code`
      const e = by.get(code), k = kit(e), f = fit(e, k, ups, set); Object.assign(o, { code, entry: e, name: e.name, level: e.level, model: k.model, hull: k.hull, ups, cargo: cargoOf(e.level), ...f });
      if (!keep) { o.shield = o.arm.full; if (o.s) o.s.energy = o.p.energy; o.queue = []; o.contacts = new Map(); } else { o.shield = Math.min(o.shield, o.arm.full); o.s.energy = Math.min(o.s.energy, o.p.energy); } if (Z && Z.tune) Z.tune(o); if (o.s && M.ships.includes(o)) mingle(o);
    }
    // The ship tree of a bot: the way through the series to the ships that suit its job, and its own taste.
    const traits = new Map(); for (let l = 1; l <= 7; l++) {
      const row = ships.filter(e => e.level === l), T = row.map(e => { const S = e.ship.specs, a = (v) => C.stat(v || 0, 1), g = S.generator || {}, h = S.shield || {}, m = S.ship || {}, raw = kit(e).model.guns.reduce((n, q) => n + a(q.damage) * (q.rate || 1) * (q.number || 1), 0), re = a(g.reload); return [m.dash ? NaN : Math.min(raw, .3 * raw + re), re, a(g.capacity), a(h.capacity), a(h.reload), a(m.speed), a(m.rotation)]; });
      for (let k = 0; k < 7; k++) { const L = T.map(t => t[k]).filter(isFinite), mean = L.reduce((a, b) => a + b, 0) / (L.length || 1), wide = Math.sqrt(L.reduce((a, b) => a + (b - mean) ** 2, 0) / (L.length || 1)) || 1; T.forEach(t => { t[k] = isFinite(t[k]) ? (t[k] - mean) / wide : 0; }); } row.forEach((e, i) => traits.set(e.code, T[i]));
    }
    const crowds = new Map();                                   // how many bots fly a ship on their way already: the next ones rather take the other
    function treeOf(role, from, how = 0) {                       // how: 1: the defensive way (Invasion), 2: always the second of two ships (the key 0), which is the defensive way of the Vanilla series
      const worth = new Map(), val = c => { if (worth.has(c)) return worth.get(c); const e = by.get(c); worth.set(c, 0); const t = traits.get(c) || [], own = (how ? GUARDIAN : ROLES[role].need).reduce((a, w, k) => a + w * (t[k] || 0), 0) + (how ? .8 : 2.4) * (rnd() - .5), v = own * [0, .2, .3, .5, .7, 1, 2, 1.2][e.level] + 3 + Math.max(0, ...e.next.filter(n => by.has(n)).map(val)); worth.set(c, v); return v; };
      const fork = (N, how) => { if (how || N.length < 2) return N[0]; const [a, b] = N, x = clamp(.5 * (val(a) - val(b)), 0, 1.1) - (crowds.get(a) || 0) + (crowds.get(b) || 0); return rnd() < 1 / (1 + Math.exp(clamp(x, -1.5, 1.5))) ? b : a; };       // the better one for its job more often, but not always, or a whole team flies the same ships
      const L = [from]; for (;;) { const N = by.get(L[L.length - 1]).next.filter(c => by.has(c) && !L.includes(c)), n = how === 2 && rnd() < .9 ? N[N.length - 1] : fork(N.sort((a, b) => val(b) - val(a)), how); if (n === undefined) { if (!how) for (const c of L) crowds.set(c, (crowds.get(c) || 0) + .35); return L; } L.push(n); }
    }
    const first = by.has(Number(set.start)) ? Number(set.start) : ships[0].code, zero = () => [0, 0, 0, 0, 0, 0, 0, 0], maxed = code => Array(8).fill(Math.floor(code / 100));
    // ECP: with the looks switched on one bot in seven to fifteen has the pass of the game: a material and a laser shape of its own (nine in ten have both), a better hand than the others, and more often a job that attacks
    const cards = new Set(); if (set.looks || set.beams) { const n = set.bots / (7 + 8 * rnd()), L = Array.from({ length: set.bots }, (_, i) => i); for (let k = Math.max(set.bots > 6 ? 1 : 0, Math.floor(n) + (rnd() < n % 1 ? 1 : 0)); k > 0 && L.length; k--) cards.add(L.splice(Math.floor(rnd() * L.length), 1)[0]); } let drawn = 0;
    const bashers = .5 + .25 * rnd(), hoarders = .1 + .15 * rnd(), thankful = .3 + .3 * rnd();      // the shares of bots with some habits, drawn for every match
    const other = L => L[1 + Math.floor(rnd() * (L.length - 1))];
    function join(name, t, bot, role = null) {
      const ecp = bot && cards.has(drawn++); if (ecp && (role === 'miner' || role === 'support') && rnd() < .6) role = team && rnd() < .4 ? 'raider' : 'fighter';
      const o = { id: M.ships.length, call: name, team: t, hue: Math.round((M.ships.length * 137.5) % 360), bot, gems: 0, owed: 0, score: 0, kills: 0, deaths: 0, credits: 0, pods: [], clocks: { attack: { next: 0 }, mining: { next: 0 } }, ammo: {}, arm2: null, armAt: 0, armWait: 1, heal: false, past: [], down: 0, out: false, safe: 0, dock: null, kicks: [], queue: [], lean: { x: 0, y: 0, vx: 0, vy: 0 }, flame: 0, glint: 0, lit: 0, held: 0, on: 0, contacts: new Map(), hitBy: null, hitAt: -1e9,
        u: { aim: 0, thrust: false, back: false, fire: false, rcs: true, launch: false }, ecp, brain: bot ? D.brain(ecp && set.skill !== 'hard' ? (set.skill === 'easy' ? 'normal' : 'hard') : set.skill, rnd) : null, healed: 0, given: 0, role, tree: bot && !fixed ? treeOf(role, first, grow && rnd() < .96 ? (ships.some(e => e.name === 'Y-Defender') ? 2 : 1) : 0) : null, mind: bot ? { goal: 'mine', kind: rnd(), digs: rnd() < .6, tease: rnd() < (ecp ? .35 : .14), brave: (ecp ? .5 : .3) + (ecp ? .5 : .7) * rnd(), build: rnd(), love: rnd(), rude: rnd() < .1, snug: rnd() < .85, thrifty: rnd() < .92, hoard: rnd() < hoarders, thanks: rnd() < thankful, medic: rnd() < .6, tidy: rnd() < .85, want: 0, next: 0, loads: 0, trip: (role === 'raider' ? 200 : 260) * TICK * (.8 + .5 * rnd()) } : null };
      if (ecp) { const v = set.looks && set.beams ? rnd() : 0; if (set.looks && v < .95) o.look = other(MATERIALS); if (set.beams && !(v >= .9 && v < .95)) o.style = other(BEAMS); }
      { const c = Z ? Z.code(o) : first; wear(o, c, fixed ? maxed(c) : zero()); } if (ecp && !fixed) { wear(o, o.code, maxed(o.code)); } o.lives = livesOf(o.level); o.s = C.start(o.p); M.ships.push(o);      // (an ECP begins with a fully upgraded ship, once)
      if (bot) o.mind.bash = rnd() < bashers; if (Z && !bot) M.me = o; spawn(o); return o;
    }
    // Ships that stand in each other when one of them appears (or becomes another ship, or is put somewhere) fly through each other until they have once been apart; from then on they collide as always
    const gapOf = (a, b) => Math.hypot(d1(a.s.x - b.s.x), d1(a.s.y - b.s.y)) - a.hull.reach - b.hull.reach;
    function mingle(o) { for (const f of M.ships) if (f.thru) f.thru.delete(o); o.thru = new Set(); for (const f of M.ships) if (f !== o && f.s && alive(f) && !f.dock && gapOf(o, f) < .5) { o.thru.add(f); (f.thru = f.thru || new Set()).add(o); } }
    const passes = (a, b) => { if (!a.thru || !a.thru.has(b)) return false; if (gapOf(a, b) < 0) return true; a.thru.delete(b); if (b.thru) b.thru.delete(a); return false; };
    function spawn(o) { place2(o); if (!o.down) mingle(o); }
    function place2(o) {
      if (Z) {
        const q = Z.spawn(o); o.s = { ...C.start(o.p), x: q.x, y: q.y, r: q.r }; o.u.aim = q.r; Object.assign(o, { down: 0, safe: q.safe, shield: o.arm.full, gems: q.gems, owed: 0, queue: [], kicks: [], contacts: new Map(), was: null, undock: 4 * TICK, loose: 0, near: undefined, fresh: true, hitBy: null }); if (o.brain) o.brain.seen = []; if (o.mind) Object.assign(o.mind, { path: null, foe: null, next: 0 }); return;
      }
      let x = 0, y = 0, r = rnd() * TAU; const h = team ? M.stations[o.team] : null, mod = h && h.modules.filter(m => m.alive && m.type === 'spawning'), ready = mod && mod.filter(m => o === M.me || !(M.tick < m.outAt));
      if (mod && mod.length && !ready.length) { const m = mod.reduce((a, b) => (a.outAt <= b.outAt ? a : b)); o.down = m.outAt - M.tick; Object.assign(o.s, { x: m.px, y: m.py }); return; }       // one ship after the other leaves a module: the others wait for their turn, you never do
      const m = ready && ready.length && ready[Math.floor(rnd() * ready.length)]; if (m) m.outAt = M.tick + turnOf(mod.length);
      if (m) { x = m.px; y = m.py; r = wrap(m.r + Math.PI); } else {                                                     // Survival, or no spawn module is left: anywhere, as far from the others as it goes, and without the protection
        let best = -1; for (let i = 0; i < 12; i++) { const X = (rnd() - .5) * full, Y = (rnd() - .5) * full; if (!clear(X, Y, 5) || M.stations.some(q => q.alive && far(q, { x: X, y: Y }) < 2 * q.k * q.size + 15)) continue; let d = Infinity; for (const f of M.ships) if (f !== o && alive(f) && (!team || foes(o, f))) d = Math.min(d, far({ x: X, y: Y }, f.s)); if (d > best) { best = d; x = X; y = Y; } }
      }
      o.s = { ...C.start(o.p), x, y, r }; if (m) { o.s.vx = .15 * Math.cos(r); o.s.vy = .15 * Math.sin(r); } o.u.aim = r; o.down = 0; o.safe = m ? SAFE : 0; o.shield = o.arm.full; o.gems = 0; o.owed = 0; o.queue = []; o.kicks = []; o.contacts = new Map(); o.was = null; o.undock = 0; o.loose = m ? LOOSE : 0; if (o.brain) o.brain.seen = []; o.fresh = true;
    }
    const turnOf = n => Math.round(TICK * clamp(12 * n * set.teams / (set.bots + 1), .7, 1.25));      // the time between two ships of a module: shorter for a large team, so that it is out within about 12 seconds
    // The orders of a player (or a bot) between two ticks. All of them give false when they are not possible now.
    function upgrade(o, i) {                                    // one of the eight stats
      if (fixed) return false; const c = priceOf(o); if (!alive(o) || o.level >= 7 || o.ups[i] >= o.level || o.gems < c) return false; o.gems -= c; const u = o.ups.slice(); u[i]++; const share = o.shield / o.arm.full; wear(o, o.code, u, true); o.shield = share * o.arm.full; return true;
    }
    const choices = o => fixed ? [] : o.entry.next.map(c => by.get(c)).filter(e => e && e.level <= reach(o));
    function evolve(o, i) {                                     // a ship of the next tier
      const e = choices(o)[i]; if (!alive(o) || o.dock || !e || o.gems < o.cargo) return false; o.past.push({ code: o.code, ups: o.ups }); o.gems = 0; wear(o, e.code, zero()); if (!grow) o.lives = M.final ? 1 : livesOf(o.level); if (o === M.me) M.fx.fresh = true; return true;
    }
    function life(o) { if (fixed || !alive(o) || M.final || o.lives >= livesOf(o.level) || o.gems < o.cargo) return false; o.gems = 0; o.lives++; return true; }
    function podFor(o, type, at = o.s) { const p = P.make(type, at); o.pods.push(p); return p; }
    // Where the weapon store sells: in the depot, and in Survival anywhere while it is open, as in the game. There the gems on board become credits at the same pace, and nothing protects the ship meanwhile
    // Signals: the words of the game's team chat, as one letter each, up to four in a row over the ship for a few seconds. The bots of the team act on those of a player and answer with Yes or No.
    // Follow, or Defend with Me: the nearest three stay with you; Attack: the team attacks a station now; Kill: the near ones go for the foe next to you; Defend, Base: back to the own station; Mine: to work; Wait, No: never mind
    function say(o, k) {
      if (!alive(o) || !M.talk[k]) return false; const more = o.saidAt > M.tick - 6 * TICK && o.said.length < 4; o.said = (more ? o.said : '') + k; o.saidAt = M.tick; if (o.bot) return true;  
      const near2 = r => M.ships.filter(q => q.bot && (team ? q.team === o.team : allied(q, o)) && alive(q) && !q.dock && !(q.heal && k === 'K') && far(q.s, o.s) < r).sort((a, b) => far(a.s, o.s) - far(b.s, o.s)), order = (L, kind, s, at) => { for (const q of L) { q.order = { kind, by: o, at, till: M.tick + s * TICK }; q.mind.next = 0; q.mind.prey = null; q.mind.sting = null; } answer(L, 'Y'); }, say2 = () => order(near2(160).slice(0, 3), 'follow', 60), answer = (L, w) => L.slice(0, 3).forEach((q, i) => { q.reply = [w, M.tick + TICK * (.6 + .5 * i + .4 * rnd())]; });
      if (mod) {                                                // the words that the bots of a team act on: follow, kill, back to the own base, never mind
        const near = Z.teams && Z.orders ? M.ships.filter(q => q.bot && q.team === o.team && alive(q) && far(q.s, o.s) < 160).sort((a, b) => far(a.s, o.s) - far(b.s, o.s)) : [], act = (kind, s, at) => { const L = near.slice(0, 3); for (const q of L) { q.order = { kind, by: o, at, till: M.tick + s * TICK }; q.mind.next = 0; } answer(L, L.length ? 'Y' : 'N'); };
        const all = r => M.ships.filter(q => q.bot && alive(q) && far(q.s, o.s) < r).sort((a, b) => far(a.s, o.s) - far(b.s, o.s)), back = word => answer(all(90).slice(0, 1), S0.keyOf(M.talk, word)), drop = L => { const S = L.filter(q => q.order && q.order.by === o); for (const q of S) q.order = null; answer(S, 'Y'); };
        switch (M.talk[k]) {
          case 'Follow': case 'Me': case 'Help me': act('follow', 45); break; case 'Base': case 'Defend': act('guard', 45); break;
          case 'Kill': case 'Attack': { const f = M.ships.filter(q => foes(o, q) && open(q) && far(q.s, o.s) < 120).sort((a, b) => far(a.s, o.s) - far(b.s, o.s))[0]; if (f) act('kill', 40, f); else answer(near, 'N'); break; }
          case 'Flag': case 'Mothership': case 'Wait': case 'No': drop(near); break;       // an order ends, and the bots go for the flag or the mothership again, as they do on their own
          case 'Good game': answer(all(Infinity), 'G'); break; case 'Thanks': case 'Sorry': back('No problem'); break; case 'Hello': case 'Bye': case 'Love': back(M.talk[k]); break; case 'Duel': back('Yes'); break;
        } return true;
      }
      const h = M.stations[o.team], all = near2(Infinity), next = () => { const q = M.ships.filter(q => q.bot && alive(q) && !allied(q, o) && far(q.s, o.s) < 70).sort((a, b) => far(a.s, o.s) - far(b.s, o.s))[0]; return q ? [q] : []; };
      if (!team) switch (k) {
        case 'T': case 'Y': { const ask = o.asked && M.tick < o.asked.till && alive(o.asked.by) ? o.asked.by : null, q = ask || (k === 'T' ? next()[0] : null); o.asked = null; if (!q) return true; const ok = !M.final && !feud(o, q) && (ask || q.mind.social > .3) && team2(o, q); if (!ask || !ok) answer([q], ok ? 'Y' : 'N'); return true; }
        case 'N': o.asked = null; return true; case 'B': if (o.pack) { answer(all, 'B'); part(o); } return true; case 'O': answer(next(), 'O'); return true;
        case 'F': case 'H': case 'L': order(all, 'follow', 60); return true; case 'A': k = 'K'; break; case 'X': case 'S': answer([...all, ...next()].slice(0, 1), 'P'); return true; case 'G': answer([...all, ...next()], 'G'); return true;
      }
      switch (k) {
        case 'F': case 'E': if (k === 'E' && !/[DF]/.test(o.said)) break; order(near2(160).filter(q => q.shield > .3 * q.arm.full).slice(0, 3), 'follow', 60); break;
        case 'M': order(near2(160), 'mine', 60); break;
        case 'D': case 'B': if (k === 'D' && o.said.includes('E')) { say2(); break; } order(all.filter(q => !(h.raid && h.raid.go && h.raid.with.has(q))), 'guard', 45); break;
        case 'K': { const f = M.ships.filter(q => hostile(o, q) && open(q) && far(q.s, o.s) < 90).sort((a, b) => far(a.s, o.s) - far(b.s, o.s))[0], L = near2(120).filter(q => q.shield > .4 * q.arm.full).slice(0, 4); if (f && L.length) order(L, 'kill', 40, f); else answer(near2(120), 'N'); } break;
        case 'A': { const fit = all.filter(q => q.shield > .5 * q.arm.full && q.level >= Math.min(3, set.maxLevel)); if (h.raid) answer(all, 'Y'); else if (fit.length && M.tick > 180 * TICK) { fit.forEach(q => { q.order = null; q.mind.next = 0; }); const c = chance(h, fit); if (c) { attack(h, c.q, fit); answer(fit, 'Y'); } } else answer(all, 'N'); } break;
        case 'T': case 'N': for (const q of all) if (q.order && q.order.by === o) { q.order = null; answer([q], 'Y'); } break;
        case 'X': answer(near2(90).slice(0, 1), 'P'); break; case 'S': answer(near2(90).slice(0, 1), 'P'); break; case 'G': answer(near2(300), 'G'); break;
      }
      return true;
    }
    const feud = (a, b) => a.hitBy === b && M.tick - a.hitAt < 30 * TICK || b.hitBy === a && M.tick - b.hitAt < 30 * TICK, mates = o => (o.pack ? [...o.pack].filter(q => q !== o && alive(q)) : []);
    function team2(a, b) {                                      // two ships, or a ship and a team, become one team of at most three
      const L = new Set([...(a.pack || [a]), ...(b.pack || [b])]); if (allied(a, b) || L.size > PACK) return false; for (const o of L) { o.pack = L; o.sore = 0; if (o.mind) { o.mind.next = 0; if (o.mind.prey && L.has(o.mind.prey)) o.mind.prey = null; } o.hitBy = null; }
      if (M.me && L.has(M.me)) news('You are in a team with {0}', [...L].filter(o => o !== M.me).map(o => o.call).join(', ')); return true;
    }
    function part(o) { const L = o.pack; if (!L) return; o.pack = null; L.delete(o); if (M.me && (o === M.me || L.has(M.me))) news(o === M.me ? 'You left your team' : '{0} is no longer in your team', o.call); if (L.size < 2) for (const q of L) q.pack = null; }
    function sore(o, by, v) { if (!o.bot || by.bot) return false; o.sore = (o.sore || 0) * .98 + v; if (o.sore < .4 * o.arm.full) return false; say(o, 'N'); part(o); return true; }       // a stray shot is forgiven, an attack is not
    function court(o) {                                         // now and then a bot that likes company asks a calm ship nearby
      const m = o.mind; if (m.social === undefined) { m.social = rnd(); m.court = M.tick + (30 + 60 * rnd()) * TICK; } if (M.final || M.tick < m.court || m.social < .45 || o.pack && o.pack.size >= PACK || M.tick - o.hitAt < 10 * TICK || m.goal === 'flee') return; m.court = M.tick + (15 + 25 * rnd()) * TICK;
      const q = M.ships.filter(q => foes(o, q) && !allied(o, q) && open(q) && far(q.s, o.s) < 55 && Math.abs(q.level - o.level) < 3 && !feud(o, q)).sort((a, b) => far(a.s, o.s) - far(b.s, o.s))[0]; if (!q || (o.pack || [o]).size + (q.pack || [q]).size > PACK) return;
      if (q.bot) { if (q.mind.social >= .45 && rnd() < .7) { say(o, 'T'); q.reply = ['Y', M.tick + TICK]; team2(o, q); } } else if (!(M.tick < q.askAt)) { q.askAt = M.tick + 60 * TICK; q.asked = { by: o, till: M.tick + 12 * TICK }; say(o, 'T'); news('{0} wants to team up: answer Yes with the signals', o.call); m.foe = null; m.goal = 'roam'; }
    }
    const sells = o => !!o.dock || !team && !!o.shopping;
    function market(o, on = !o.shopping) { if (team || mod || on && !alive(o)) return false; o.shopping = on; o.giving = false; return true; }
    function buy(o, type) { const pod = PODS.find(q => q[0] === type); if (pod) { if (!sells(o) || o.credits < pod[1] || o.pods.length >= o.level) return false; o.credits -= pod[1]; podFor(o, type); return true; } const w = STORE.find(q => q[0] === type); if (!sells(o) || !w || o.credits < w[1]) return false; o.credits -= w[1]; o.ammo[type] = (o.ammo[type] || 0) + w[2]; if (!o.ammo[o.arm2]) o.arm2 = type; return true; }
    function sell(o, type) { const i = o.pods.findIndex(p => p.type === type), w = PODS.find(q => q[0] === type); if (!sells(o) || i < 0) return false; o.pods.splice(i, 1); o.credits += Math.round(w[1] / 2); return true; }       // back to the store for half of its price (an estimate)
    // Gems for another ship: as many as the square of the tier, thrown out ahead of the nose. who: the one they are meant for, the others get at them a little later
    function toss(o, who) {
      const n = Math.min(o.level * o.level, Math.floor(o.gems)); if (n < 1 || !alive(o) || o.dock) return 0; o.gems -= n; const a0 = o.s.r, e = A.radius(shape(o), a0);
      for (const value of G.split(n, rnd)) { const a = a0 + .5 * (rnd() - .5), c = Math.cos(a), k = Math.sin(a), l = 5 + 5 * rnd(); M.gems.push({ value, x: o.s.x + .5 * e * c, y: o.s.y + .5 * e * k, ox: .5 * e * c, oy: .5 * e * k, vx: l * c + 15 * o.s.vx, vy: l * k + 15 * o.s.vy, age: 0, seed: rnd(), by: null, eaten: 0, from: o, gift: o, ...(who ? { only: who, till: 3 * TICK } : {}) }); } o.tossed = (o.tossed || 0) + n; return n;
    }
    function donate(o) { if (!sells(o) || o.gems < 1) return false; o.giving = !o.giving; o.giveAt = M.tick + HAND; return true; }       // start or stop giving gems to the station; bots start on their own
    function leave(o) { if (!o.dock) return false; const a = wrap(o.dock.r + Math.PI); o.dock = null; mingle(o); o.undock = 4 * TICK; o.loose = LOOSE; o.safe = Math.max(o.safe, 2 * TICK); Object.assign(o.s, { r: a, vx: .2 * Math.cos(a), vy: .2 * Math.sin(a) }); o.u.aim = a; return true; }
    // how deep a ship is in a depot of its team: 0 outside, 1 below the roof
    M.under = (o, x, y) => { let v = o.dock ? 1 : 0; if (team && o.level < 7) for (const m of M.stations[o.team].modules) if (m.alive && m.type === 'deposit') { const [u, w] = lane(m, x, y), k = m.station.k; if (u > 0) v = Math.max(v, clamp(1 - (u - k - o.hull.reach) / 3, 0, 1) * clamp((1.1 - Math.abs(w) / k) / .3, 0, 1)); } return v * v * (3 - 2 * v); };
    Object.assign(M, { wear, saves: o => saves(o), batter, opens: h => (h.top ? 7 : Math.min(6, h.level + 2)), kit, wound, podFor, upgrade, choices, evolve, life, buy, sell, toss, market, say, allied, talk: TALK[set.mode], donate, leave, shape, foes, hueOf, nameOf, reachOf: reach, priceOf, livesOf, alive });

    /* ----- stations ----- */
    // What a station holds: 800 gems at level 1, twice as many at every level. Those numbers are made for teams of fourteen and more: a smaller team has a smaller station to fill (a rule of our own; else tier 7 never came in a match with 14 bots)
    const crowd = clamp((set.bots + 1) / Math.max(1, set.teams) / 14, .25, 1), capacity = h => Math.round(800 * Math.pow(2, h.level - 1) * set.stationCapacity * crowd); M.capacity = capacity;
    function place(h) {
      const a = TAU * (M.tick / ORBIT + h.team / M.stations.length) + ph[0], R0 = Math.SQRT1_2 * half, ox = h.x, oy = h.y; h.x = R0 * Math.cos(a); h.y = R0 * Math.sin(a); h.vx = ox === undefined ? 0 : h.x - ox; h.vy = oy === undefined ? 0 : h.y - oy; h.r = -TAU * M.tick / SPIN; h.k = scaleOf(h.level - 1);
      const c = Math.cos(h.r), s = Math.sin(h.r); for (const m of h.modules) { const X = 2 * h.k * m.x, Y = 2 * h.k * m.y; m.px = h.x + X * c - Y * s; m.py = h.y + X * s + Y * c; m.r = h.r + Math.PI / 2 - m.dir * Math.PI / 2; }
    }
    function mend(h, all) { for (const m of h.modules) { const [s, b] = strength(m.type, h.level - 1); m.full = s * set.stationShield; m.back = b * set.stationShield * set.stationRegen / TICK; if (all && m.alive) m.shield = m.full; } }
    if (team) for (let t = 0; t < set.teams; t++) { const h = { team: t, name: BASES[(set.pattern * 7 + t * 5) % BASES.length], level: 1, gems: 0, alive: true, hit: -1e9, modules: layout(set.stationSize, set.pattern * 10 + t).map((m, id) => ({ ...m, id, alive: true, station: null })) }; M.stations.push(h); mend(h, true); h.size = Math.max(...h.modules.map(m => Math.hypot(m.x, m.y))) + 1; }
    M.stations.forEach(h => { h.modules.forEach(m => { m.station = h; }); place(h); });
    const radiiOf = m => (hull && hull(m)) || PLAIN[m.type === 'structure' ? m.shape : m.type], core = m => { const radii = radiiOf(m); return { x: m.px, y: m.py, r: m.r, k: m.station.k, radii, reach: well(radii).reach, module: m }; };
    // a place as a depot sees it: [how far in front of its middle, how far to the side]. Its entrance is the side away from its hook
    const lane = (m, x, y) => { const dx = d1(x - m.px), dy = d1(y - m.py), c = -Math.cos(m.r), n = -Math.sin(m.r); return [dx * c + dy * n, dy * c - dx * n]; };
    const enters = o => o.level < 7 && !(o.undock > 0), gate = (o, m) => { if (m.type !== 'deposit') return false; const [u, w] = lane(m, o.s.x, o.s.y), k = m.station.k; return u > 0 && u < 3 * k && Math.abs(w) < GATE * k; };
    // A ship at a module: a wall. It takes away the speed into it and moves the ship out. dx, dy: from the ship to the module. -> the touch, as from FlightCore.bump, or null
    function wall(o, m, dx, dy) {
      const k = m.station.k, W0 = well(radiiOf(m)), { n, q, reach, cells } = W0; if (Math.hypot(dx, dy) > reach * k + o.hull.reach) return null; const s = o.s, c = Math.cos(s.r), e = Math.sin(s.r), C0 = Math.cos(m.r), S0 = Math.sin(m.r), face = []; let X = 0, Y = 0, X2 = 0, Y2 = 0, deep = 0;
      for (const [a, b] of o.hull.pts) {
        const px = a * c - b * e, py = a * e + b * c, gx = (px - dx) / k, gy = (py - dy) / k, i = Math.floor((gx * C0 + gy * S0 + reach) / q), j = Math.floor((gy * C0 - gx * S0 + reach) / q); if (i < 0 || j < 0 || i >= n || j >= n) continue; const t = 3 * (i * n + j), d = cells[t]; if (!d) continue;
        const nx = cells[t + 1] * C0 - cells[t + 2] * S0, ny = cells[t + 1] * S0 + cells[t + 2] * C0; X2 += d * nx; Y2 += d * ny; if (nx * px + ny * py < 0) { X += d * nx; Y += d * ny; } deep = Math.max(deep, d * k); face.push({ x: s.x + px, y: s.y + py, out: Math.atan2(ny, nx) });       // (a point that is already past the middle of a thin arm would pull the ship through)
      }
      if (!face.length) return null; if (Math.hypot(X, Y) < 1e-6) { X = X2; Y = Y2; } let l = Math.hypot(X, Y); if (l < 1e-6) { X = -dx; Y = -dy; l = Math.hypot(X, Y) || 1; } const ox = X / l, oy = Y / l, vn = (s.vx - m.station.vx) * ox + (s.vy - m.station.vy) * oy, out = Math.min(.25, .3 * deep);
      if (vn < 0) { s.vx -= vn * ox; s.vy -= vn * oy; } s.x += ox * out; s.y += oy * out; return { ox, oy, depth: deep, speed: Math.max(0, -vn), grind: C.grindOf(o.p.mass), face };
    }
    M.core = core;
    function give(h, n) {                                       // gems for the station: they repair it or, when it is whole, bring it to the next level
      h.gems = Math.min(capacity(h), h.gems + n); const lost = h.modules.filter(m => !m.alive), fix = set.stationRepair * capacity(h);
      if (lost.length) { if (h.gems >= fix) { h.gems -= fix; const m = lost[Math.floor(rnd() * lost.length)]; m.alive = true; m.shield = .5 * m.full; if (M.me && M.me.team === h.team) news('A part of your station was repaired'); } }
      else if (h.gems >= capacity(h) && h.level >= 4) { if (!h.top) { h.top = true; if (M.me && M.me.team === h.team) news('Your station is full: tier 7 is open'); } }       // (it stays open until the station has lost more than half of them under fire)
      else if (h.gems >= capacity(h) && h.level < 4) { h.level++; h.gems = 0; place(h); mend(h, true); if (M.me && M.me.team === h.team) news('Your station is now level {0}', h.level); }
    }
    M.give = give; M.fixAt = h => set.stationRepair * capacity(h);
    function batter(m, damage, who) {                           // damage to a part of a station
      const h = m.station; if (!m.alive) return; h.hit = M.tick; m.shield -= damage; h.by = who;
      const leak = h.gems > 0 ? Math.min(h.gems, .15 * damage * (1 - Math.max(0, m.shield) / m.full)) : 0; h.gems -= leak; if (h.top && h.gems < .4 * capacity(h)) { h.top = false; if (M.me && M.me.team === h.team) news('Your station lost many gems: tier 7 is closed'); } h.owed = (h.owed || 0) + leak;       // the gems of the station stand behind it: the weaker the part, the more of them fall out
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
        if (!m.alive) continue; const R0 = well(radiiOf(m)).reach * h.k;
        for (const o of M.ships) {
          if (!alive(o) || o.dock) continue; const dx = d1(m.px - o.s.x), dy = d1(m.py - o.s.y); if (Math.abs(dx) > R0 + o.hull.reach || Math.abs(dy) > R0 + o.hull.reach) continue;
          if (o.team === h.team) {                        // its own station stops a ship too, but does no harm; the depot is open at its entrance only
            if (o.loose > 0) { if (Math.hypot(dx, dy) < R0 + o.hull.reach) o.near = M.tick; continue; } if (enters(o) && h.modules.some(q => q.alive && gate(o, q))) { if (gate(o, m) && lane(m, o.s.x, o.s.y)[0] < .95 * h.k) park(o, m); continue; } wall(o, m, dx, dy); continue;
          }
          const b = wall(o, m, dx, dy); if (!b || o.safe > 0) continue; const T = o.contacts.get(m) || { last: -99, hit: -99 }, fresh = M.tick - T.last > 6; T.last = M.tick; o.contacts.set(m, T);
          if (fresh && b.speed > .06 || o.u.thrust && M.tick - T.hit >= C.BEAT) { T.hit = M.tick; const v = C.strike(b, o.s, o.p.mass, o.s.dash ? o.p.dash.speed : o.p.speed, o.u.thrust); flash(b.face[0], Math.min(90, v)); batter(m, v * set.damage, o); wound(o, .5 * v, null, b.face[0], true); if (!alive(o)) continue; }
        }
      }
    }
    // a ship that comes out of its station is not stopped by it until it is clear of it
    const loosen = o => { if (o.loose > 0) o.loose = o.near === M.tick || o.near === undefined ? o.loose - 1 : 0; };
    function park(o, m) {                                       // into the depot: there the gems become the station's and credits for its store
      o.dock = m; o.docked = M.tick; o.stay = DOCK; o.giving = !!o.bot; o.giveAt = M.tick + HAND; o.s.vx = o.s.vy = 0; o.s.dash = false; o.queue = []; if (o === M.me) M.fx.dock = true;
    }
    function hand(o) {                                          // while it gives: twice a second as many gems as the tier of the ship. The time that it may stay goes on only while it does not
      if (o.gems < 1) o.giving = false; if (!o.giving) { if (o.dock) o.stay--; return; } if (M.tick < o.giveAt) return; o.giveAt = M.tick + HAND; const n = Math.min(o.level, Math.floor(o.gems)); o.gems -= n; if (o.gems < 1) o.giving = false; if (o === M.me) M.fx.gave.push(n); else if (seen(o.s.x, o.s.y)) M.fx.notes.push({ n, x: near(o.s.x, M.eye.x) - M.eye.x, y: near(o.s.y, M.eye.y) - M.eye.y, age: 0 }); o.credits += n; if (o.dock) { o.score += n; o.given += n; give(o.dock.station, n); }
    }

    /* ----- damage ----- */
    function drop(n, s, edge, wide, from) { const L = G.drop(n, s, edge, wide, clear, rnd); for (const g of L) g.from = from; M.gems.push(...L); }
    function spill(o, all) { if (walls && set.mode !== 'sdc') { o.owed = 0; return; } if (o.owed < 1 || !all && M.tick % G.BEAT) return; const n = all ? Math.round(o.owed) : Math.floor(o.owed), me = shape(o); o.owed = all ? 0 : o.owed - n; drop(Z && Z.share < 1 ? Math.round(n * Z.share) : n, o.s, a => A.radius(me, a), me.reach, o); }
    // h: where it was hit; quiet: without the highlight of the shield
    function wound(o, damage, by2, h, quiet) {
      if (!open(o) || !(damage > 0)) return; if (by2 && !(by2 !== o && allied(o, by2) && !sore(o, by2, damage))) { o.hitBy = by2; o.hitAt = M.tick; } const before = o.shield, w = G.hit(o, damage); o.owed += w.lost;
      if (o === M.me && before >= 1 && o.shield < 1 && !w.dead && !(M.tick - o.warned <= 5 * TICK)) { o.warned = M.tick; M.fx.warn = true; }
      if (h && before <= damage && !quiet) burnAt(h, damage); if (w.dead) die(o, M.tick - o.hitAt < 10 * TICK ? o.hitBy : null); else if (w.soaked === 1 && !quiet) o.glint = C.GLINT;
    }
    // a destroyed ship leaves more than it had: a quarter of what its stats cost in gems and a fiftieth of its points (in a mod, what its kills would be worth), at most two full cargos (our own rule)
    function bounty(o) { if (mod && !walls) return 0; const points = mod ? 10 * o.level * o.level * o.kills : o.score; return Math.min(2 * o.cargo, Math.round(.25 * priceOf(o) * o.ups.reduce((a, b) => a + b, 0) + .02 * points)); }
    // the points the player just got for a destroyed ship stand where it was
    const won = (o, n) => { if (n > 0 && o !== M.me) M.fx.wins.push({ n: Math.round(n), x: o.s.x, y: o.s.y, age: 0 }); };
    function die(o, killer, whole) {
      spill(o, true); if (o.gems >= 1) { o.owed = o.gems; o.gems = 0; spill(o, true); } { const leave2 = (type, x, y, n) => { const a = rnd() * TAU; M.loot.push({ type, n, x, y, vx: .3 * o.s.vx + .08 * Math.cos(a), vy: .3 * o.s.vy + .08 * Math.sin(a), r: a, age: 0 }); }; for (const p of o.pods) leave2(p.type, p.x, p.y);
        for (const t in o.ammo) for (let left = o.ammo[t], k = 0; left > 0 && k < 6; k++) { const n = k === 5 ? left : Math.min(left, SOME[t]); left -= n; const a = rnd() * TAU, l = 3 + o.hull.reach * rnd(); leave2(t, o.s.x + l * Math.cos(a), o.s.y + l * Math.sin(a), n); } if (M.loot.length > 250) M.loot.splice(0, M.loot.length - 250); } o.pods = []; o.ammo = {}; o.arm2 = null;       // its pods and its rockets, missiles, torpedoes and mines stay there for a while, for whoever takes them (HelioChrome's rule); the credits stay its own
      if (killer && killer !== o && !whole) { o.owed = bounty(o); spill(o, true); }
      if (killer && killer.mind && killer !== o && killer.mind.tidy) { killer.mind.spoils = { x: o.s.x, y: o.s.y, at: M.tick, till: M.tick + 15 * TICK }; killer.mind.next = Math.min(killer.mind.next, M.tick + 20); }
      o.deaths++; o.dock = null; o.down = GONE; o.glint = 0; o.queue = []; o.shopping = false; o.order = null; boom(o.s.x, o.s.y, clamp(o.hull.reach, 1.5, 7)); if (seen(o.s.x, o.s.y)) M.fx.rips.push({ name: nameOf(o), model: o.model, x: o.s.x, y: o.s.y, age: 0 }); Object.assign(o.s, { vx: 0, vy: 0, dash: false });
      if (Z) {                                                  // the mod decides what it is worth and when the ship is back
        if (killer && killer !== o) { killer.kills++; if (killer === M.me) news('You destroyed {0}', nameOf(o)); else if (o === M.me) news(killer === hive ? 'The aliens destroyed you' : '{0} destroyed you', nameOf(killer)); } else if (o === M.me) news('Your ship was destroyed'); o.gems = 0; const mine = M.me ? M.me.score : 0; o.down = Z.died(o, killer) || GONE; if (M.me) won(o, M.me.score - mine); return;
      }
      const had = o.score; if (!whole) o.score = Math.round(.5 * had);       // a destroyed ship loses half of its points, and half of those go to the one who did it (the first is HelioChrome's rule, the second an estimate)
      if (o.pack && M.final) part(o); if (killer && killer !== o) { killer.kills++; const points = 10 * o.level * o.level + Math.round(.25 * had); killer.score += points; if (killer === M.me) won(o, points); if (killer === M.me) news('You destroyed {0}', o.call); else if (o === M.me) news('{0} destroyed you', killer.call); } else if (o === M.me && !whole) news('Your ship was destroyed');
      if (whole) return; if (M.final) { o.out = true; return; }
      if (--o.lives > 0) return; const back = o.past.pop(); if (back) { wear(o, back.code, back.ups); o.lives = livesOf(o.level); if (o === M.me) news('No lives left: back to {0}', o.name); } else o.lives = livesOf(low);
    }
    function chip(r, damage, o) {                               // damage to an asteroid; -> what it really took
      const q = r.q; if (q.back) return 0; if (q.hp === Infinity) return damage; if (o && o.s) { if (q.owner === o || !(M.tick < q.held) || !alive(q.owner)) { q.owner = o; q.held = M.tick + 5 * TICK; } } if (o) { if (!q.by) q.by = new Map(); q.by.set(o, (q.by.get(o) || 0) + damage); } const took = Math.min(damage, Math.max(0, q.hp)); q.hp -= damage; if (q.hp > 0) return took; q.back = M.tick + C.BACK; boom(r.x, r.y, r.r);
      if (walls) { q.by = null; return took; } const n = Z ? (Z.ore ? Z.ore(G.ore(r.r) * set.crystal, r, o) : 0) : G.ore(r.r) * set.crystal, whole = Math.floor(n) + (rnd() < n % 1 ? 1 : 0); if (whole > 0) {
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
      const { s, u, p } = o; o.was = { x: s.x, y: s.y, r: s.r }; if (Z && Z.idle(o)) { C.step(p, s, { ...u, thrust: false, back: false, fire: false }); Object.assign(s, { x: o.was.x, y: o.was.y, vx: 0, vy: 0 }); if (o.safe > 0) o.safe--; C.swing(o.lean); D.count(o); C.glint(o, M.calm); if (o.safe > 0) o.lit = C.guard(o.safe, M.calm); o.flame *= .85; return; } const vx = s.vx, vy = s.vy;
      if (o.safe > 0) { o.safe--; if (u.fire && o.safe < SAFE - TICK / 2) o.safe = 0; } if (o.undock > 0) o.undock--;
      C.step(p, s, u); C.rub(p, s, vx, vy, set.friction);
      const pull = M.final ? Math.min(1, (M.tick - M.final) / 36000) : Z && Z.sun ? Z.sun() : 0; if (pull) { const t = pull, R0 = Math.sqrt(t) * half * 1.3, x = d1(s.x), y = d1(s.y), d = Math.hypot(x, y) || 1, most = M.final ? Infinity : .7 * p.speed * (1 - p.hold), k = clamp((R0 - d) * .003 * t, -most, most); s.vx += x / d * k; s.vy += y / d * k; }
      crash(o); if (!alive(o)) return; o.shield = Math.min(o.arm.full, o.shield + o.arm.back * (M.final ? clamp(2 - (M.tick - M.final) / (150 * TICK), 0, 1) : 1));       // (a rule of our own: from minute 2.5 to 5 of the last phase shields stop coming back, so two ships cannot fight forever)
      if (u.fire) for (const q of C.trigger(o.guns, s, M.tick, 1)) { q.v.shots.forEach((b, j) => o.queue.push({ q, j, from: { r: s.r, vx: s.vx, vy: s.vy }, at: M.tick + Math.round(b.delay * TICK) })); o.kicks.push(q.g); o.shotAt = M.tick; }
      if (o.queue.length) o.queue = o.queue.filter(b => { if (b.at > M.tick) return true; const q = C.shot(b.q.g, b.q.v, b.j, { ...s, ...b.from }, o.model.unit, 1, rnd); q.o = o; q.heal = o.heal; q.wide = C.leastShot(q.damage).thick / 3; M.shots.push(q); return false; });
      for (const g of o.kicks.splice(0)) C.kickLean(o.lean, g, C.recoil(g, s)); C.swing(o.lean); D.count(o); C.glint(o, M.calm); if (o.safe > 0) o.lit = C.guard(o.safe, M.calm); o.flame += ((u.thrust || s.dash ? 1 : 0) - o.flame) * .15;
      if (u.launch && o.arm2 && o.ammo[o.arm2] > 0 && M.tick >= o.armAt) { o.armWait = TICK / W.TYPES[o.arm2].rate; o.armAt = M.tick + o.armWait; o.ammo[o.arm2]--; const w = W.make(o.arm2, s, M.tick); w.o = o; M.arms.push(w); o.safe = 0; if (!o.ammo[o.arm2]) o.arm2 = STORE.map(q => q[0]).find(t => o.ammo[t] > 0) || null; }
    }
    /* pods: they fly with their ship, attack pods fire at foes in reach, mining pods with the ship and at asteroids only, defense pods take shots */
    function escort(o) {
      const s = o.s, size = o.hull.reach, n = {}, k = {}; let foe = null, d = Infinity; if (o.pods.some(p => p.type !== 'mining')) for (const f of M.ships) if (hostile(o, f) && open(f)) { const e = far(f.s, s) - size - f.hull.reach; if (e < d) { d = e; foe = f; } }
      for (const a of M.aliens) { const e = far(a, s) - size - A.size(a); if (e < d) { d = e; foe = { s: a }; } }
      const spot = foe && d < P.SEE ? { x: near(foe.s.x, s.x), y: near(foe.s.y, s.y), vx: foe.s.vx, vy: foe.s.vy } : null; for (const p of o.pods) n[p.type] = (n[p.type] || 0) + 1;
      for (const p of o.pods) { p.x = near(p.x, s.x); p.y = near(p.y, s.y); k[p.type] = k[p.type] || 0; P.step(p, k[p.type]++, n[p.type], s, size, M.tick, p.type !== 'defense' || d < P.GUARD ? spot : null); }
      if (o.dock) return; for (const type of ['attack', 'mining']) if (n[type] && (type === 'mining' || o.safe <= 0)) for (const q of P.volley(o.pods.filter(p => p.type === type), spot, o.u.fire, M.tick, o.clocks[type], rnd)) { q.o = o; q.wide = C.leastShot(q.damage).thick / 3; M.shots.push(q); }
    }
    function hurtPod(p, v) { if ((p.shield -= v) > 0) return; const o = M.ships.find(q => q.pods.includes(p)); if (!o) return; o.pods.splice(o.pods.indexOf(p), 1); boom(p.x, p.y, 1.2); }
    const item = (type, x, y, seconds) => M.loot.push({ type, x, y, vx: 0, vy: 0, r: rnd() * TAU, age: 0, stay: Math.round(seconds * TICK) }), SOME = Object.fromEntries(STORE.map(q => [q[0], q[2]]));
    // what a ship does with a thing that it flies over: a pod flies with it, a weapon is loaded, a supply fills its shield or energy. false: it has no use for it
    function grab(o, g) {
      if (P.TYPES[g.type]) { if (o.pods.length >= o.level) return false; podFor(o, g.type, { x: near(g.x, o.s.x), y: near(g.y, o.s.y), r: g.r }); }
      else if (g.type === 'shield') { if (o.shield > .98 * o.arm.full) return false; o.shield = o.arm.full; o.lit = 1; } else if (g.type === 'energy') { if (o.s.energy > .98 * o.p.energy) return false; o.s.energy = o.p.energy; }
      else { o.ammo[g.type] = (o.ammo[g.type] || 0) + (g.n || Math.max(1, Math.round(SOME[g.type] / 2))); if (!o.ammo[o.arm2]) o.arm2 = g.type; } o.took2 = M.tick; return true;
    }
    function lost(g) {                                          // a pod that a destroyed ship left behind, or a thing that lies on the map
      if (++g.age > (g.stay || LOOT)) return false; g.x += g.vx; g.y += g.vy; g.vx *= .98; g.vy *= .98; g.r += .01; if (g.age < G.WAIT) return true;
      for (const o of M.ships) if (alive(o) && !o.dock) { const dx = d1(g.x - o.s.x), dy = d1(g.y - o.s.y), l = o.hull.reach + 1.5; if (Math.abs(dx) < l && Math.abs(dy) < l && Math.hypot(dx, dy) < A.radius(shape(o), Math.atan2(dy, dx)) + 1.2 && grab(o, g)) return false; } return true;
    }
    // the things around a point that something of the ship o can hit, moved to the side of the map where the point is
    function around(x, y, r, o, own) {
      const out = []; for (const f of M.ships) { if (!(own ? !foes(o, f) && f !== o : strikes(o, f)) || !(own ? alive(f) && !f.dock : open(f))) continue; const dx = d1(f.s.x - x), dy = d1(f.s.y - y), l = r + f.hull.reach; if (Math.abs(dx) < l && Math.abs(dy) < l) out.push({ ...shape(f), x: x + dx, y: y + dy, vx: f.s.vx, vy: f.s.vy, ship: f }); }
      if (!own) for (const f of M.ships) if (f.pods.length && foes(o, f) && open(f)) for (const p of f.pods) { const dx = d1(p.x - x), dy = d1(p.y - y); if (Math.abs(dx) < r + 1 && Math.abs(dy) < r + 1) out.push({ ...P.body(p), x: x + dx, y: y + dy, vx: p.vx, vy: p.vy }); }
      if (!own && o !== hive) for (const a of M.aliens) { const dx = d1(a.x - x), dy = d1(a.y - y), l = r + A.size(a); if (Math.abs(dx) < l && Math.abs(dy) < l) out.push({ ...A.body(a), x: x + dx, y: y + dy, vx: a.vx, vy: a.vy }); }
      for (const h of M.stations) if (h.alive && (own ? h.team === o.team : h.team !== o.team)) { const l = r + 2 * h.k * h.size; if (Math.abs(d1(h.x - x)) > l || Math.abs(d1(h.y - y)) > l) continue; for (const m of h.modules) { if (!m.alive) continue; const dx = d1(m.px - x), dy = d1(m.py - y); const c = core(m); if (Math.hypot(dx, dy) < r + c.reach * h.k) out.push({ ...c, x: x + dx, y: y + dy, vx: h.vx, vy: h.vy }); } }
      return out;
    }
    /* ----- aliens (Invasion): they fly and shoot by the rules of aliens.js, each at the ship next to it ----- */
    const hive = { id: -1, call: 'Aliens', team: null, bot: true, kills: 0, score: 0, healed: 0, hue: 0, s: null };       // who their shots belong to
    function alien(type, level, x, y, more = {}) {
      const b = breed(type), a = Object.assign(A.make(type, level, x, y, b.hull, rnd), { kit: b.kit, gems: 0 }, more); a.s.shield *= set.foes; a.shield = a.s.shield; a.s.damage *= set.foes; M.aliens.push(a); return a;
    }
    function hitAlien(a, v, by2, at) {
      if (!M.aliens.includes(a) || !A.wound(a, v, at)) return; M.aliens.splice(M.aliens.indexOf(a), 1); if (by2 && by2.s) by2.kills++; boom(a.x, a.y, clamp(.8 * A.size(a), 1, 7)); const L = A.remains(a).slice(0, A.MOST - M.aliens.length), mine = L.length ? .4 * a.gems : a.gems, n = Math.floor(mine) + (rnd() < mine % 1 ? 1 : 0);
      if (n > 0) drop(n, a, () => .8 * A.size(a), .8 * A.size(a), null); A.ring(L.length, a.x, a.y, .5 * A.size(a), rnd).forEach(([x, y], k) => alien(a.s.type, L[k][1], x, y, { child: true, gems: .6 * a.gems / L.length })); Z.slain(a, by2);
    }
    function swarm() {
      const S = M.ships.filter(o => alive(o)); for (const a of M.aliens.slice()) {
        if (!M.aliens.includes(a)) continue; let o = null, d = Infinity; for (const f of S) { if (!alive(f)) continue; const e = far(f.s, a) * (f.safe > 0 ? 2 : 1) * (f === a.prey ? .8 : 1); if (e < d) { d = e; o = f; } } a.prey = o;
        const t = o ? { x: near(o.s.x, a.x), y: near(o.s.y, a.y), vx: o.s.vx, vy: o.s.vy, on: open(o), reach: o.hull.reach } : { x: 0, y: 0, vx: 0, vy: 0, on: false, reach: 3 };
        const young = A.step(a, t, M.aliens, rnd); if (young) A.ring(young.length, a.x, a.y, .8 * A.size(a), rnd).forEach(([x, y], k) => alien(young[k][0], young[k][1], x, y, { child: true }));
        for (const q of A.shoot(a, t, rnd)) { q.o = hive; q.wide = C.leastShot(q.damage).thick / 3; M.shots.push(q); } if (Math.abs(a.x) > half) a.x = d1(a.x); if (Math.abs(a.y) > half) a.y = d1(a.y);
        const q = .6 * A.size(a) + 5; for (let i = Math.floor((a.x - q) / 10); i <= Math.floor((a.x + q) / 10); i++) for (let j = Math.floor((a.y - q) / 10); j <= Math.floor((a.y + q) / 10); j++) { const r = at(i, j), v = r && A.graze(a, r); if (v) chip(r, v, null); }
        for (const f of S) { if (!alive(f) || far(f.s, a) > f.hull.reach + A.size(a) + 1) continue; const b = { ...shape(f), x: near(f.s.x, a.x), y: near(f.s.y, a.y) }, h = A.ram(b, f.s, f.p.mass, a); if (!h || !h.alien) continue; flash(h, Math.min(90, h.alien)); wound(f, h.ship * set.damage, hive, h); hitAlien(a, h.alien * set.damage, f); if (!M.aliens.includes(a)) break; }
      }
    }
    const tip = q => { const [x, y] = C.shotAt(q); return [x + Math.cos(q.a) * q.body, y + Math.sin(q.a) * q.body]; };
    const stub = q => { const w = M.eye && seen(q.x, q.y) && C.stubOf(q); if (w) M.fx.stubs.push(w); };
    function fly(q) {
      const a = q.age ? q.tip : [q.x, q.y]; q.age += 1 / TICK; if (q.age >= q.life) return false; const b = q.tip = tip(q), l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = C.hit(a, b, at);
      let L = around(b[0], b[1], l + 1, q.o); if (M.arms.length) for (const w of M.arms) if (q.o === hive || foes(q.o, w.o)) { const x = near(w.x, b[0]), y = near(w.y, b[1]); if (Math.abs(x - b[0]) < l + 3 && Math.abs(y - b[1]) < l + 3) L.push({ ...W.body(w), x, y }); }
      const own = team && q.o !== hive && q.o.team !== null && !(q.o.loose > 0) ? around(b[0], b[1], l + 1, q.o, true).filter(f => f.module) : [];       // the parts of the own station stop its shots as well, only not those of a ship that is just leaving it
      if (q.heal) L = around(b[0], b[1], l + 1, q.o, true).filter(f => f.ship && f.ship.shield < f.ship.arm.full); if (q.mine) L = L.filter(f => f.module); if (own.length) L = L.concat(own); const f = L.length ? A.struck(a, b, L, q.wide) : null;
      if (f && !(h && Math.hypot(h.x - a[0], h.y - a[1]) < f.far)) {
        const t = f.body, v = q.damage * set.damage;
        if (t.module && (q.mine || t.module.station.team === q.o.team) && !(q.heal && t.module.shield < t.module.full)) { flash(f, Math.min(6, v)); stub(q); return false; }
        if (q.heal) { const o = t.ship || t.module; if (t.ship) healed(t.ship, q.o, .5 * v); o.shield = Math.min(t.ship ? o.arm.full : o.full, o.shield + .5 * v); if (t.ship) o.glint = C.GLINT; q.o.score += .1 * v; q.o.healed += .1 * v; }
        else if (t.arm) { t.arm.shield -= v; flash(f, v); } else if (t.pod) { flash(f, v); hurtPod(t.pod, v); } else if (t.module) { flash(f, v); batter(t.module, v, q.o); } else if (t.alien) { flash(f, v); hitAlien(t.alien, v, q.o, q.a); } else wound(t.ship, v, q.o, f); stub(q); return false;
      }
      if (!h) return true; stub(q); flash(h, q.damage); chip(h.rock, q.damage, q.o); return false;
    }
    function healed(o, by, v) {                                 // who is healed may thank for it with a few gems (see thank)
      if (o === by || o.shield >= o.arm.full) return; if (o.helper !== by || M.tick - o.helpedAt > 20 * TICK) { o.helper = by; o.helped = 0; } o.helped += Math.min(v, o.arm.full - o.shield) / o.arm.full; o.helpedAt = M.tick;
    }
    function weapon(w) {
      const L = around(w.x, w.y, 80, w.o); W.step(w, L.filter(f => !f.pod && !(f.ship && allied(f.ship, w.o)))); const h = W.contact(w, L, at); if (!h && !W.spent(w)) return true; if (h) { w.x = h.x; w.y = h.y; } const t = w.t;
      for (let i = Math.floor((w.x - t.area) / 10); i <= Math.floor((w.x + t.area) / 10); i++) for (let j = Math.floor((w.y - t.area) / 10); j <= Math.floor((w.y + t.area) / 10); j++) { const r = at(i, j), v = r && W.harm(t, Math.hypot(r.x - w.x, r.y - w.y) - r.r); if (v) chip(r, v, w.o); }
      for (const f of around(w.x, w.y, t.area + 1, w.o)) { const v = W.harm(t, W.gap(w, f)) * set.damage; if (v < .5) continue; if (f.pod) { hurtPod(f.pod, v); continue; } if (f.module) { if (w.type === 'torpedo') f.module.station.shaken = M.tick; batter(f.module, v, w.o); continue; } const a = Math.atan2(f.y - w.y, f.x - w.x); if (f.alien) { const k = W.push(v, f.alien.s.mass); f.alien.vx += k * Math.cos(a); f.alien.vy += k * Math.sin(a); hitAlien(f.alien, v, w.o); continue; } const k = W.push(v, f.ship.p.mass); f.ship.s.vx += k * Math.cos(a); f.ship.s.vy += k * Math.sin(a); wound(f.ship, v, w.o, { x: f.x, y: f.y, out: a + Math.PI }); }
      boom(w.x, w.y, W.fire(t)); return false;
    }
    function gems() {
      const S = M.ships.filter(o => alive(o) && !o.dock); for (const o of S) spill(o);
      M.gems = M.gems.filter(g => {
        g.age++; if (g.by) return ++g.eaten < G.FLY; if (g.age >= G.STAY + G.SHRINK) return false; if (g.age < G.WAIT) return true; const [x, y] = G.at(g), r = G.size(g); let mine = false;
        for (const o of S) {
          const l = o.hull.reach + r + G.GRAB, dx = d1(x - o.s.x), dy = d1(y - o.s.y); if (Math.abs(dx) > l || Math.abs(dy) > l) continue; const touch = Math.hypot(dx, dy) < A.radius(shape(o), Math.atan2(dy, dx)) + r + G.GRAB; if (!touch) continue;
          if (g.gift === o && g.age < 20 * TICK) continue; if (g.from === o && g.age < 4 * G.WAIT) { mine = true; continue; } if (o.gems >= o.cargo || g.only && g.only !== o && g.age < g.till) continue;
          o.gems = Math.min(o.cargo, o.gems + g.value); if (!fixed) o.score += g.value; g.x += near(x, o.s.x) - x; g.y += near(y, o.s.y) - y; g.by = o; if (seen(x, y)) M.fx.notes.push({ n: g.value, x: near(x, M.eye.x) - M.eye.x, y: near(y, M.eye.y) - M.eye.y, age: 0 }); break;
        }
        if (g.from && g.age > 8 && !mine) g.from = null; return true;
      }); if (M.gems.length > MOSTGEMS) M.gems.splice(0, M.gems.length - MOSTGEMS);
    }
    function meet() {                                           // ships that touch, friends too: both lose shield, but a friend gets no points for it. One that has just come back is as solid as the others, only that it takes no damage itself (see wound)
      const S = M.ships.filter(o => alive(o) && !o.dock); for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
        const a = S[i], b = S[j]; const pals = !foes(a, b); if (!alive(a) || !alive(b) || passes(a, b)) continue; const dx = d1(b.s.x - a.s.x), dy = d1(b.s.y - a.s.y), l = a.hull.reach + b.hull.reach; if (Math.abs(dx) > l || Math.abs(dy) > l) continue;
        const X = b.s.x, Y = b.s.y; b.s.x = a.s.x + dx; b.s.y = a.s.y + dy; const h = D.clash(a, b); b.s.x = X; b.s.y = Y; if (!h) continue; const some = () => h.face[Math.floor(rnd() * h.face.length)];
        if (h.blow) for (let k = 0; k < 3; k++) flash(some(), clamp(h.a + h.b, 4, 60)); const va = h.a * set.damage, vb = h.b * set.damage; wound(a, va, pals ? null : b, h.blow ? some() : null, true); wound(b, vb, pals ? null : a, h.blow ? some() : null, true);
      }
    }
    function end() {
      if (M.over) return; if (Z) { Z.step(); if (M.over) M.over.tick = M.tick; return; } const S = M.ships.filter(o => !o.out);
      if (team) { const L = M.stations.filter(h => h.alive); if (L.length <= 1) M.over = { team: L.length ? L[0].team : null }; }
      else if (M.final) { if (S.length > 1 && S[0].pack && S.every(o => o.pack === S[0].pack)) { for (const o of S) o.pack = null; news('Only allies are left: from now on each fights alone'); }
        const T = new Set(S.map(o => (o.team === null ? 's' + o.id : o.team))); if (T.size <= 1) M.over = { team: S.length ? S[0].team : null, ship: S.length && S[0].team === null ? S[0] : null }; }
      if (M.over) M.over.tick = M.tick;
    }
    function finale() {                                         // the last phase of Survival: one life each, nobody comes back, and gravity bends the ways of all ships
      M.final = M.tick; news('Survival starts: one life each, the last one wins'); for (const o of M.ships) { if (o.down) spawn(o); o.lives = 1; }
    }
    M.finale = () => { if (!team && !mod && !M.final) finale(); };
    M.traps = []; M.step = () => {
      M.tick++; if (M.tick % 20 === 0) M.traps = M.arms.filter(w => w.t.still); if (!team && !mod && !M.final && (M.tick >= set.finalTime * 60 * TICK || set.finalLevel < 8 && M.ships.some(o => o.level >= set.finalLevel))) finale();
      for (const o of M.ships) if (o.bot && !o.out) think(o);
      for (const h of M.stations) { station(h); if (h.alive && (M.tick + 7 * h.team) % 60 === 0) rally(h); }
      for (const o of M.ships) {
        if (o.out) continue; if (o.down) { if (--o.down <= 0) spawn(o); continue; } if (!o.dock) { if (o.shopping) hand(o); loosen(o); move(o); if (o.pods.length && alive(o)) escort(o); continue; }
        const m = o.dock; o.was = { x: o.s.x, y: o.s.y, r: o.s.r }; o.s.x += .08 * d1(m.px - o.s.x); o.s.y += .08 * d1(m.py - o.s.y); o.s.r = wrap(o.s.r + .08 * wrap(m.r + Math.PI - o.s.r)); o.flame = 0; o.shield = Math.min(o.arm.full, o.shield + 4 * o.arm.back + o.arm.full / 600); o.s.energy = Math.min(o.p.energy, o.s.energy + o.p.reload); C.swing(o.lean); C.glint(o, M.calm);
        if (o.pods.length) escort(o); hand(o); if (o.dock && o.stay <= 0) leave(o);
      }
      meet(); if (M.aliens.length) swarm(); M.shots = M.shots.filter(fly); if (M.arms.length) M.arms = M.arms.filter(weapon); gems(); if (M.loot.length) M.loot = M.loot.filter(lost); end();
      const f = M.fx; if (M.eye) { for (const q of f.sparks) q.age += 1 / TICK; f.stubs = f.stubs.filter(q => --q.left > 0); f.sparks = f.sparks.filter(q => q.age < q.life); if (f.sparks.length > 1500) f.sparks.splice(0, f.sparks.length - 1500); for (const l of f.lights) l.power *= .9; f.lights = f.lights.filter(l => l.power > .02); f.notes = f.notes.filter(n => ++n.age < G.NOTE); f.rips = f.rips.filter(n => ++n.age < RIP); f.wins = f.wins.filter(n => ++n.age < 2 * TICK); }
    };

    /* ----- the bots ----- */
    const SKILL = { easy: { wait: 40, look: 45, waste: .5 }, normal: { wait: 24, look: 60, waste: .2 }, hard: { wait: 14, look: 75, waste: 0 } }[set.skill];
    const share = o => (o.shield + .5 * o.gems) / (o.arm.full + .5 * o.cargo), body = (o, f) => ({ s: { x: near(f.s.x, o.s.x), y: near(f.s.y, o.s.y), vx: f.s.vx, vy: f.s.vy, r: f.s.r }, p: f.p, reach: f.hull.reach, share: share(f) });
    // A station on the way: out of its corners by a free way, round it on a circle, and in again on the side of the goal. -> the next place to fly to and the station, or null
    function round(o, x, y) {
      if (!team) return null; for (const h of M.stations) {
        if (!h.alive || h.team === o.team && o.loose > 0) continue; const k = h.k, px = d1(o.s.x - h.x), py = d1(o.s.y - h.y), d = Math.hypot(px, py), R = 2 * k * h.size + o.hull.reach; if (d > R + 25) continue; const gx = px + d1(x - o.s.x), gy = py + d1(y - o.s.y);
        const L = h.modules.filter(m => m.alive).flatMap(m => { const mx = d1(m.px - h.x), my = d1(m.py - h.y), S = radiiOf(m), N = S.length, out = [[mx, my, (m.type === 'structure' ? .75 : 1) * k + .75 * o.hull.reach]]; for (const q of [1, 3]) if (S[q * N / 4] > 1.4) { const a = m.r + q * Math.PI / 2, l = (S[q * N / 4] - .5) * k; out.push([mx + l * Math.cos(a), my + l * Math.sin(a), .5 * k + .75 * o.hull.reach]); } return out; }).filter(q => Math.hypot(q[0] - gx, q[1] - gy) > 1.4 * k);
        const free = (X, Y) => { const ex = X - px, ey = Y - py, l = ex * ex + ey * ey || 1e-6; return L.every(([a, b, r]) => { const t = Math.min(1, ((a - px) * ex + (b - py) * ey) / l); return t <= 0 || Math.hypot(px + t * ex - a, py + t * ey - b) > r; }); };
        if (free(gx, gy)) continue; const at = Math.atan2(py, px), turn = wrap(Math.atan2(gy, gx) - at), side = Math.sign(turn) || 1;
        if (d > .92 * R) { const a = at + side * Math.min(.5, Math.abs(turn)), X = 1.05 * R * Math.cos(a), Y = 1.05 * R * Math.sin(a); if (free(X, Y)) return [h.x + X, h.y + Y, h]; }
        let best = at, cost = Infinity; for (let i = 0; i < 24; i++) { const a = at + i * Math.PI / 12, c = Math.abs(wrap(a - at - .5 * side)); if (c < cost && free(px + 2 * R * Math.cos(a), py + 2 * R * Math.sin(a))) { cost = c; best = a; } } return [o.s.x + 20 * Math.cos(best), o.s.y + 20 * Math.sin(best), h];
      }
      return null;
    }
    function steer(o, x, y, stop = 0, spare, bare) {                  // fly to a place, round the stations and asteroids; stop: how far from it to rest
      const w = spare ? null : round(o, x, y); if (w) { [x, y, spare] = w; stop = 0; } const { s, u, p } = o, dx = d1(x - s.x), dy = d1(y - s.y), d = Math.hypot(dx, dy) || 1e-6; u.rcs = true; u.back = false; u.fire = false;
      const vx = dx / d * p.speed, vy = dy / d * p.speed; u.aim = d < 1e-3 ? s.r : Math.atan2(vy - .6 * (s.vy - vy * (s.vx * dx + s.vy * dy) / d / Math.max(1e-6, p.speed)), vx - .6 * (s.vx - vx * (s.vx * dx + s.vy * dy) / d / Math.max(1e-6, p.speed)));
      const off = Math.abs(wrap(u.aim - s.r)), v = Math.hypot(s.vx, s.vy), glide = v * v > 0 ? v / Math.max(1e-6, 1 - p.hold) * .5 : 0; u.thrust = off < .9 && d > stop + Math.min(glide, 12) * (stop ? 1 : .25); if (!bare) dodge(o, d, spare); return d;
    }
    // Recoil as an engine: a ship whose guns push it hard gets faster than its top speed when it glides backwards without RCS and fires away from where it goes. What it gains that way: its mean speed on the best stretch of 1 to 3 seconds as a share of its top speed
    function gain(o) {
      if (o.gainOf === o.guns) return o.gain; o.gainOf = o.guns; if (!o.gun || o.p.dash) return o.gain = 0; const a = o.gun.off + Math.PI, s = { ...C.start(o.p), x: 0, y: 0, r: 0, vx: o.p.speed * Math.cos(a), vy: o.p.speed * Math.sin(a) }, guns = o.guns.map(q => ({ ...q, next: 0 }));
      let best = 0; for (let t = 1; t <= 180; t++) { const vx = s.vx, vy = s.vy; C.step(o.p, s, { aim: 0, rcs: false }); C.rub(o.p, s, vx, vy, set.friction); for (const q of C.trigger(guns, s, t, 1)) C.recoil(q.g, s); if (t >= 50) best = Math.max(best, (s.x * Math.cos(a) + s.y * Math.sin(a)) / t / o.p.speed); } return o.gain = best;
    }
    // Bots do that only at leisure: on a long way, with full energy, nobody near and nothing before them
    const LONG = { go: 110, hunt: 170, return: 110, follow: 140, roam: 110 };
    function rush(o) {
      const m = o.mind, { s, u } = o, q = m.rush, v = Math.hypot(s.vx, s.vy), to = m.goal === 'hunt' ? m.foe && m.foe.s : m.goal === 'return' ? M.stations[o.team] : m.goal === 'follow' ? o.order ? o.order.by.s : m.lead && m.lead.s : m.to; if (!q && (M.tick + 7 * o.id) % 30) return;
      const calm = () => !(M.tick - o.hitAt < 4 * TICK) && !M.ships.some(f => f !== o && hostile(o, f) && open(f) && far(f.s, s) < 80) && !M.aliens.some(a => far(a, s) < 80), open2 = (way, l) => { const c = Math.cos(way), e = Math.sin(way), w = o.hull.reach + 1; return [-w, 0, w].every(k => !C.hit([s.x - k * e, s.y + k * c], [s.x - k * e + l * c, s.y + k * c + l * e], at)) && !M.stations.some(h => h.alive && Math.hypot(d1(h.x - s.x), d1(h.y - s.y)) < 2 * h.k * h.size + l); };
      if (!q) { if (set.skill === 'easy' || !LONG[m.goal] || !to || gain(o) < 1.05 || s.energy < .9 * o.p.energy || v < .7 * o.p.speed) return; const way = Math.atan2(s.vy, s.vx); if (far(to, s) < LONG[m.goal] || Math.abs(wrap(Math.atan2(d1(to.y - s.y), d1(to.x - s.x)) - way)) > .3 && !net || rnd() > .35 || !calm() || !open2(way, 70)) return; m.rush = { way, till: M.tick + 5 * TICK, home: false }; return; }
      if (!LONG[m.goal]) { m.rush = null; return; } const ok = q.home || M.tick < q.till && s.energy > .12 * o.p.energy && (M.tick % 6 || to && far(to, s) > 60 && calm() && open2(q.way, 20 + 45 * v) && !(v > .2 && Math.abs(wrap(Math.atan2(s.vy, s.vx) - q.way)) > .3)); if (!ok) q.home = true;
      u.rcs = false; u.thrust = u.back = false; if (q.home) { u.aim = q.way; u.fire = false; if (Math.abs(wrap(q.way - s.r)) < .5 || !open2(q.way, 10 + 20 * v)) { u.rcs = true; m.rush = null; } return; }
      u.aim = wrap(q.way + Math.PI - o.gun.off); u.fire = Math.abs(wrap(u.aim - s.r)) < .2; if (u.fire) o.rushes = (o.rushes || 0) + 1;
    }
    // Through the walls of a mod's map: straight on where the way is free, else along a path, always towards its farthest point in sight
    function way(o, to, stop) {
      const { s } = o, m = o.mind, gap = Z.wide(o), X = near(to.x, s.x), Y = near(to.y, s.y); if (net.line(s.x, s.y, X, Y, gap)) { m.path = null; steer(o, X, Y, stop, null, true); return; }
      if (!m.path || M.tick > m.pathAt || Math.hypot(d1(m.goalAt.x - to.x), d1(m.goalAt.y - to.y)) > 25) { m.path = net.path(s.x, s.y, X, Y, gap); m.pathAt = M.tick + 150 + Math.floor(rnd() * 90); m.goalAt = { x: to.x, y: to.y }; m.leg = 0; m.legAt = 0; } const P2 = m.path; if (!P2) { steer(o, X, Y, stop); return; }
      if (M.tick >= m.legAt) { m.legAt = M.tick + 6; let b = 0, v = Infinity; for (let k = Math.max(0, m.leg - 6); k < Math.min(P2.length, m.leg + 30); k++) { const d = Math.hypot(d1(P2[k][0] - s.x), d1(P2[k][1] - s.y)); if (d < v) { v = d; b = k; } } let k = Math.min(P2.length - 1, b + 1); while (k + 1 < P2.length && k < b + 24 && net.line(s.x, s.y, near(P2[k + 1][0], s.x), near(P2[k + 1][1], s.y), gap)) k++; m.leg = k; if (v > 30) m.pathAt = 0; }
      const q = P2[Math.min(m.leg, P2.length - 1)]; steer(o, near(q[0], s.x), near(q[1], s.y), 0, null, true);
    }
    function dodge(o, d, spare) {                               // an asteroid or a foreign station on the way: turn off to the side with more room
      const { s, u } = o, m = o.mind, v = Math.hypot(s.vx, s.vy), way = u.thrust || Math.abs(wrap(u.aim - s.r)) > .9 ? u.aim : Math.atan2(s.vy, s.vx); if (!u.thrust && v < .08) return;      // (it looks where it wants to go, not where its nose is just now: else it would turn back to the asteroid as soon as it has turned away, and tremble)
      const see = 6 + o.hull.reach + 45 * v, c = Math.cos(way), n = Math.sin(way), wide = .8 * o.hull.reach + .8; let block = null, first = Infinity;
      const test = (x, y, r, id) => { const on = x * c + y * n, side = y * c - x * n; if (on > -r && on - r < see && Math.abs(side) < r + wide && on < first && Math.hypot(x, y) - r < d) { first = on; block = { x, y, r, side, id }; } };
      for (let i = Math.floor((s.x - see) / 10); i <= Math.floor((s.x + see) / 10); i++) for (let j = Math.floor((s.y - see) / 10); j <= Math.floor((s.y + see) / 10); j++) { const r = at(i, j); if (r && r.q !== spare) test(r.x - s.x, r.y - s.y, r.r, r.key); }
      for (const h of M.stations) if (h.alive && h !== spare && !(h.team === o.team && o.loose > 0) && far(h, s) < see + 2 * h.k * h.size) for (const m of h.modules) if (m.alive) test(d1(m.px - s.x), d1(m.py - s.y), (h.team === o.team ? 1 : WIDE[m.type]) * h.k, m);
      if (m.goal !== 'deposit' && m.goal !== 'bomb') for (const w of M.traps) if (foes(w.o, o) && far(w, s) < see + w.t.area) test(d1(w.x - s.x), d1(w.y - s.y), .45 * w.t.area, w);
      if (!block) return; const gap = Math.asin(Math.min(1, (block.r + wide + 1) / Math.max(1e-6, Math.hypot(block.x, block.y)))); const side = m.pass && m.pass.id === block.id && M.tick - m.pass.at < 30 ? m.pass.side : Math.sign(block.side || 1); m.pass = { id: block.id, side, at: M.tick }; u.aim = wrap(Math.atan2(block.y, block.x) - side * Math.min(1.7, gap)); u.thrust = Math.abs(wrap(u.aim - s.r)) < 1.3;
    }
    // The last word before a tick: where will the ship be in the next second if it goes on like this? If that is in an asteroid, it takes the course closest to its own that is not.
    // Every fourth tick is enough, a new course holds for a moment. The less shield, the wider the berth. ram: a rock that it may hit
    const TURNS = [[.5, 1], [-.5, 1], [1, 1], [-1, 1], [1.6, 1], [-1.6, 1], [2.3, 1], [-2.3, 1], [Math.PI, 1], [0, 0], [0, -1], [1.2, -1], [-1.2, -1]];
    function guard(o, ram) {
      const m = o.mind, { s, u, p } = o; if (m.swerve > M.tick) { Object.assign(u, { aim: wrap(m.course[0]), thrust: m.course[1] > 0, back: m.course[1] < 0, rcs: true }); if (o.gun ? m.course[2] : true) u.fire = false; return; }
      if ((M.tick + o.id) % 4) return; const v = Math.hypot(s.vx, s.vy), top = Math.max(v, u.thrust ? p.speed : 0, p.dash && u.fire ? p.dash.burst : 0), weak = 1 - o.shield / o.arm.full, len = 50 + Math.round(25 * weak), see = 8 + o.hull.reach + top * len, wide = net ? Z.wide(o) - .3 : (.8 + .2 * weak) * o.hull.reach + .3 + .5 * weak, near = [];
      for (let i = Math.floor((s.x - see) / 10); i <= Math.floor((s.x + see) / 10); i++) for (let j = Math.floor((s.y - see) / 10); j <= Math.floor((s.y + see) / 10); j++) { const r = at(i, j); if (r && r.q !== ram && Math.hypot(r.x - s.x, r.y - s.y) < see + r.r) near.push([r.x, r.y, r.r + wide]); }
      if (!(o.loose > 0) && !(o.undock > 0) && !['deposit', 'bomb', 'raid'].includes(m.goal)) for (const h of M.stations) if (h.alive && Math.hypot(d1(h.x - s.x), d1(h.y - s.y)) < see + 2 * h.k * h.size) for (const q of h.modules) if (q.alive) { const x = d1(q.px - s.x), y = d1(q.py - s.y), r = (q.type === 'structure' ? .62 : .95) * h.k; if (Math.hypot(x, y) < see + r) near.push([s.x + x, s.y + y, r + .7 * o.hull.reach + .5]); }
      if (!near.length) return; const ahead = (aim, go, fire, rcs = true) => {                     // -> 0: free; else the sooner and the deeper, the more
        const q = { ...s }, w = { aim, thrust: go > 0, back: go < 0, fire, rcs }; let bad = 0; for (let t = 1; t <= len; t++) { C.step(p, q, w); if (t % 3) continue; for (const [x, y, r] of near) { const d = r - Math.hypot(q.x - x, q.y - y); if (d > 0) bad += (d + .3) * (1.4 - t / len); } } return bad;
      };
      const own = ahead(u.aim, u.thrust ? 1 : u.back ? -1 : 0, u.fire, u.rcs); if (own <= 0) return; let best = null, cost = own + .2; const last = m.course && M.tick - m.swerve < 20 ? m.course : null; for (const [a, go] of TURNS) { const c = ahead(u.aim + a, go, false) + .25 * Math.abs(a) + (go > 0 ? 0 : .3) + (last ? .3 * Math.abs(wrap(u.aim + a - last[0])) + (go === last[1] ? 0 : .3) : 0); if (c < cost) { cost = c; best = [u.aim + a, go, Math.abs(a) > .3]; } }
      if (!best) { if (p.dash) u.fire = false; return; } m.course = best; m.swerve = M.tick + 14; guard(o, ram);
    }
    function shootAt(o, x, y, r, vx = 0, vy = 0, gap = 0) {              // turn the main gun to a thing that does not fight back, keep the distance, fire
      const { s, u } = o, g = o.gun, dx = d1(x - s.x), dy = d1(y - s.y), d = Math.hypot(dx, dy), keep = gap || r + o.hull.reach + (g ? clamp(.35 * g.range, 3, 14) : 0); u.back = false; u.rcs = true;
      if (!g) { u.aim = Math.atan2(dy, dx); u.thrust = true; u.fire = !!o.p.dash && Math.abs(wrap(u.aim - s.r)) < .2 && d < 25; return d; }
      if (d > .85 * g.range) { steer(o, x, y); return d; } const q = D.lead(s, { x: s.x + dx, y: s.y + dy, vx, vy }, g.speed); u.aim = q.a - g.off; u.thrust = d > keep && Math.cos(wrap(Math.atan2(dy, dx) - s.r)) > .6; u.back = d < .6 * keep && Math.cos(wrap(Math.atan2(dy, dx) - s.r)) > .5;
      const wide = o.brain.fire ? 1.5 : .6; u.fire = o.brain.fire = Math.abs(wrap(s.r + g.off - q.a)) < Math.max(.06, Math.atan(wide * r / d)); return d;      // (once it fires it goes on as long as it can hit at all)
    }
    // Many ships carry light guns beside a large one (Turtle, Aries, U-Spread ...). Held down, those eat the energy that the large one needs. So a bot presses the trigger only when the large gun is loaded and paid for,
    // if that brings more damage in the long run: tried out once for each ship, 15 seconds of both. With two or more mining pods it fires on, because they fire only while it does.
    const heavy = o => { const k = C.cost; let b = null; for (const q of o.guns) if (!b || k(q.g, 1) > k(b.g, 1)) b = q; return b; };
    function saves(o) {
      if (o.savesOf === o.guns) return o.saves; o.savesOf = o.guns; o.saves = false; const big = heavy(o); if (!big || !o.guns.some(q => C.cost(q.g, 1) < .6 * C.cost(big.g, 1))) return false;
      const test = pulse => { const L = o.guns.map(q => ({ ...q, next: 0 })), b = L[o.guns.indexOf(big)], s = { energy: o.p.energy }; let sum = 0; for (let t = 1; t <= 1200; t++) { s.energy = Math.min(o.p.energy, s.energy + o.p.reload); if (pulse && !(t >= b.next && s.energy >= C.cost(b.g, 1))) continue; for (const q of C.trigger(L, s, t, 1)) if (t > 300) sum += C.cost(q.g, 1) * (q === b ? 1.25 : 1); } return sum; };       // (the large shot counts a little more: it flies farther and hits harder)
      return o.saves = test(true) > test(false);
    }
    const waits = o => { if (!o.mind.thrifty || o.pods.filter(p => p.type === 'mining').length > 1 || !saves(o)) return false; const b = heavy(o); return !(M.tick >= b.next && o.s.energy + 1e-6 >= C.cost(b.g, 1)); };
    // On the way home some switch RCS off, glide on and lend a shot to an asteroid that a friend digs at
    function lend(o) {
      const m = o.mind, { s, u } = o, q = m.lent; if (q) { const d = far(q.r, s), a = Math.atan2(d1(q.r.y - s.y), d1(q.r.x - s.x)); if (M.tick > q.till || q.r.back || d > .95 * o.gun.range || M.tick - o.hitAt < 60) { m.lent = null; m.lendAt = M.tick + (6 + 10 * rnd()) * TICK; return; } Object.assign(u, { aim: wrap(a - o.gun.off), rcs: false, thrust: false, back: false, fire: Math.abs(wrap(s.r + o.gun.off - a)) < Math.atan(.7 * q.r.r / d) }); if (u.fire) o.lends = (o.lends || 0) + 1; return; }
      if (!team || !o.gun || o.p.dash || m.kind < .4 || M.tick < (m.lendAt || 0) || m.foe && far(m.foe.s, s) < 70 || s.energy < .6 * o.p.energy || Math.hypot(s.vx, s.vy) < .6 * o.p.speed || M.stations.some(h => h.alive && far(h, s) < 2 * h.k * h.size + 35)) return; m.lendAt = M.tick + 1.5 * TICK; const way = Math.atan2(s.vy, s.vx);
      for (const f of M.ships) { const r = f !== o && f.team === o.team && alive(f) && !f.dock && (f.bot ? f.mind.goal === 'mine' && f.mind.rock : null); if (!r || r.back || M.tick >= r.held) continue; const d = far(r, s); if (d > .85 * o.gun.range || d < r.r + o.hull.reach + 10 || C.hit([s.x, s.y], [s.x + 45 * Math.cos(way), s.y + 45 * Math.sin(way)], at)) continue; if (rnd() < .6) m.lent = { r, till: M.tick + (1 + .8 * rnd()) * TICK }; return; }
    }
    // Mining is no sitting still: a few seconds of fire, then on round the asteroid while the energy comes back
    // Some fly against the asteroid as well: as long as the shield lasts, and only when the rest of the rock costs less than it has. A daredevil goes on until its gems fall out, and picks them up again.
    function butt(o, r) {
      const m = o.mind, q = r.back ? null : r, hp = q ? q.hp : Infinity; if (!o.gun || m.body === undefined) { m.body = rnd() < (o.p.mass > 180 ? .5 : .3); m.daring = m.body && rnd() < .2; } if (!m.body || m.foe && open(m.foe) && far(m.foe.s, o.s) < 60) return m.butt = false;
      if (m.daring) return m.butt = m.butt ? o.shield + .3 * o.gems > .3 * o.arm.full && !(o.p.dash && hp > .8 * (o.shield + o.gems)) : o.shield > .45 * o.arm.full && hp < (o.p.dash ? .7 : 2) * o.arm.full; return m.butt = m.butt && m.butted === r ? o.shield > .4 * o.arm.full : (m.butted = r, o.shield > .7 * o.arm.full && hp < .8 * (o.shield - .35 * o.arm.full));
    }
    const m2 = o => team && o.mind.bash && !o.deaths && o.safe > 0;       // the first spawn: under its shield it breaks asteroids with its body and does not fire, because a shot would end the shield
    // What a knock into an asteroid would cost a ship at this speed, and how far it slides on after a dash. One dash of a heavy ship into a large asteroid can take its whole shield (Jellyfish, Squid)
    const knock = (o, r, v) => Math.min(r.hp, 2 * o.p.mass * v * v), rush1 = o => Math.max(o.p.dash.speed, o.p.dash.burst), slide = o => Math.min(60, o.p.dash.burst / (1 - Math.min(.99, o.p.hold)));
    const blocked = (o, r) => { const s = o.s, c = Math.cos(s.r), n = Math.sin(s.r), len = slide(o) + 6, dx = d1(r.x - s.x), dy = d1(r.y - s.y), a = dx * c + dy * n; return a > 0 && a - r.r - o.hull.reach < len && Math.abs(dx * n - dy * c) < r.r + o.hull.reach && knock(o, r, rush1(o)) > .55 * o.shield; };
    function risky(o) { const ci = Math.floor(o.s.x / 10), cj = Math.floor(o.s.y / 10), n = Math.ceil(slide(o) / 10) + 1; for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const q = rocks[cell(i + S0, j + S0)]; if (q && !q.back && blocked(o, q)) return true; } return false; }
    function brake(o, r, d) { const v = Math.hypot(o.s.vx, o.s.vy); if (d < 30 && knock(o, r, v) > .3 * o.shield) { o.u.thrust = false; o.u.back = d < 15; } }        // it comes in slowly where a knock at full speed would hurt
    function dig(o, r) {
      if (o.gun && m2(o)) { const to = Math.atan2(d1(r.y - o.s.y), d1(r.x - o.s.x)); Object.assign(o.u, { aim: to, thrust: Math.abs(wrap(to - o.s.r)) < .6, back: false, rcs: true, fire: false }); o.mind.butt = true; o.bashed = (o.bashed || 0) + 1; return; }
      if (!o.gun && o.p.dash && !r.back && r.hp < 1e9) {       // a ship that only rams: with a dash where its shield outlasts the asteroid, else it leans on it, and with little shield it waits beside it
        const to = Math.atan2(d1(r.y - o.s.y), d1(r.x - o.s.x)), d = far(r, o.s) - r.r - o.hull.reach, off = Math.abs(wrap(to - o.s.r)), sure = knock(o, r, rush1(o)) < .55 * o.shield, low = o.shield < (o.mind.low ? .7 : .35) * o.arm.full; o.mind.low = low; if (low && d < 12) { o.u.fire = false; steer(o, r.x + (r.r + o.hull.reach + 12) * Math.cos(to + 2.6), r.y + (r.r + o.hull.reach + 12) * Math.sin(to + 2.6)); return; }
        if (d > 25) { shootAt(o, r.x, r.y, r.r); o.u.fire = false; return; } Object.assign(o.u, { aim: to, thrust: off < .6, back: false, rcs: true, fire: sure && off < .2 }); if (!sure) brake(o, r, d); return;
      }
      if (o.gun && o.p.dash && !r.back && knock(o, r, rush1(o)) > .55 * o.shield) {       // its shot comes with a dash: one shot from far enough, then back; where that does not reach it leans on the asteroid
        const to = Math.atan2(d1(r.y - o.s.y), d1(r.x - o.s.x)), d = far(r, o.s) - r.r - o.hull.reach, need = slide(o) + 4, off = Math.abs(wrap(to - o.s.r)); if (need > .8 * o.gun.range || o.s.energy < o.p.dash.start) { shootAt(o, r.x, r.y, r.r); o.u.fire = false; o.u.aim = to; o.u.thrust = off < .6; o.u.back = false; brake(o, r, d); return; }
        if (d < need) { o.u.fire = false; steer(o, r.x - (r.r + o.hull.reach + need + 8) * Math.cos(to), r.y - (r.r + o.hull.reach + need + 8) * Math.sin(to)); o.u.fire = false; return; } const on = o.u.fire; shootAt(o, r.x, r.y, r.r); o.u.thrust = d > .8 * o.gun.range; o.u.fire = !on && off < .08 && d < .9 * o.gun.range; o.long = M.tick; return;
      }
      if (o.gun && butt(o, r)) { const to = Math.atan2(d1(r.y - o.s.y), d1(r.x - o.s.x)); Object.assign(o.u, { aim: to, thrust: Math.abs(wrap(to - o.s.r)) < .6, back: false, rcs: true, fire: Math.abs(o.gun.off) < .5 && o.s.energy > .15 * o.p.energy && (o.u.fire || o.s.energy > .5 * o.p.energy) }); return; }
      const m = o.mind, { s, u } = o, g = o.gun, dx = d1(s.x - r.x), dy = d1(s.y - r.y), d = Math.hypot(dx, dy); if (!g || d > .85 * g.range) { m.arc = 0; shootAt(o, r.x, r.y, r.r); return; }
      if (!m.arc) m.arc = M.tick + 150; const left = m.arc - M.tick, keep = r.r + o.hull.reach + (m.snug && o.shield > .3 * o.arm.full ? clamp(.12 * g.range, 2.5, 5) : clamp(.35 * g.range, 3, 14));        // arc: until then it fires, and up to 2.5 s after that it flies
      if (left > 0 && s.energy > .12 * o.p.energy) { shootAt(o, r.x, r.y, r.r, 0, 0, keep); return; } if (left > 0) m.arc = M.tick; if (left < -150 || left < -100 && s.energy > .7 * o.p.energy) { m.arc = 0; m.side = rnd() < .8 ? m.side : -m.side; return; }
      const a = Math.atan2(dy, dx) + (m.side = m.side || (rnd() < .5 ? 1 : -1)) * clamp(12 / keep, .5, 1.2); steer(o, r.x + keep * Math.cos(a), r.y + keep * Math.sin(a));
    }
    const might = o => Math.pow(o.level, 1.6) * (.5 + .5 * (o.level >= 7 ? 1 : o.ups.reduce((a, b) => a + b, 0) / (8 * o.level))), force = o => might(o) * (.4 + .6 * share(o));       // how much a ship counts in a fight, and how much right now
    const sum = (L, f) => L.reduce((a, o) => a + f(o), 0), needy = h => !h.top || h.modules.some(q => !q.alive && q.type !== 'structure');
    function spend(o) {                                         // what to do with the gems on board: the next ship, a stat, or the station
      const m = o.mind, h = team ? M.stations[o.team] : null, L = choices(o), total = o.ups.reduce((a, b) => a + b, 0), last6 = o.level >= Math.min(6, set.maxLevel, ships[ships.length - 1].level), goal = by.get(o.tree[o.tree.findIndex(c => by.get(c).level > o.level)]);
      // How many stats it takes before the next ship. Each bot decides anew in every tier: some take none, some a few. Where a better ship is open they hurry on; where it has to wait for the station they take more. Without stations most climb first and upgrade at the top
      if (o.level >= 7) return; if (m.tier !== o.level) { m.tier = o.level; m.habit = rnd() < .3 ? 0 : .4 + 1.1 * rnd(); m.order = null; m.mixed = rnd() < .4; } const top6 = !h && last6, part = top6 ? .95 : h ? (L.length || !needy(h) ? [0, 0, .05, .08, .12, .17, .22, 0] : [0, 0, .08, .15, .3, .4, .55, 0])[o.level] : [0, 0, .03, .05, .08, .12, .3, 0][o.level];
      const want = m.want = Math.round(clamp(part * (top6 ? Math.max(.7, m.habit) : m.habit) * (o.role === 'fighter' || o.role === 'raider' ? 1.2 : .8), 0, 1) * 8 * o.level), full = o.gems >= o.cargo;
      // Some keep a full hold when their station is about to grow, and change ships in the moment it does
      if (h && m.hoard && !m.terror && h.level < 4 && !L.length && o.gems >= .7 * o.cargo && o.entry.next.length && !m.deposit && h.gems > .55 * capacity(h) && o.level === M.opens(h) && M.tick < (m.waited || (m.waited = M.tick + 240 * TICK))) { if (full) o.hoarded = (o.hoarded || 0) + 1; return; } if (!L.length && m.waited && M.tick >= m.waited) m.waited = false;
      if (h && m.deposit === undefined && o.gems >= .7 * o.cargo) {
        // the miners bring most of what they dig to the station, the others what their own ship cannot use or what the weapon store costs
        const stuck = !L.length && total >= want, torn = h.modules.some(q => !q.alive), quota = o.level < 3 ? false : o.role === 'miner' ? m.loads % 3 !== 2 : o.role === 'support' ? m.loads % 2 === 0 : scheme(o) ? o.credits < m.need && (o.level > 4 || m.loads % 3 !== 2) : o.role === 'raider' ? o.level >= 4 && o.credits < 250 && m.loads % 2 === 0 : false;
        const last = h.level >= 4 && !h.top && h.gems > .35 * capacity(h) && o.level >= 4;       // the last stretch to tier 7: everyone helps
        if (stuck || last || ((needy(h) || m.terror) && quota) || torn && o.role !== 'fighter' && far(h, o.s) < 140) { m.deposit = true; m.loads++; }
      }
      if (m.deposit) return;
      if (full && total >= want && L.length) { if (m.ponder === undefined) m.ponder = M.tick + (m.waited ? .1 + .4 * rnd() : .1 + 4.9 * rnd()) * TICK; if (M.tick < m.ponder) { m.next = Math.min(m.next, Math.ceil(m.ponder)); return; } m.ponder = undefined; m.waited = false; const at = goal ? L.indexOf(goal) : -1; if (evolve(o, at >= 0 ? at : 0)) { m.order = null; m.loads++; return; } }
      if (full && o.lives < livesOf(o.level) && o.lives <= 1 && o.level >= 5 && life(o)) { m.loads++; return; }
      if (!m.order) m.order = ranking(rnd);
      if ((total < want || full) && o.gems >= priceOf(o) && priceOf(o) > 0 && (o.gems > .3 * o.cargo || total < want)) { const i = m.order.find(k => o.ups[k] < o.level); if (i !== undefined && upgrade(o, i) && m.mixed) m.order = null; }      // (some fill one stat after the other, some mix)
    }
    // How alone a ship is, 0 to 1: far from its station, and with no friend near. Such a ship is attacked the most
    const lonely = f => { if (f.lonelyAt > M.tick - 30) return f.lonely; f.lonelyAt = M.tick; const away = team && f.team !== null ? clamp((home(f) - 60) / 200, 0, 1) : .6, pals = M.ships.filter(q => q !== f && alive(q) && !q.dock && (team ? q.team === f.team : allied(q, f)) && far(q.s, f.s) < 70).length; return f.lonely = away * (.35 + .65 / (1 + pals)) + .2 * (pals ? 0 : 1) * (1 - away); };
    // Does a ship dare to attack a station? Hardly ever while it is small, then ever more readily (HelioChrome's numbers: under 0.5 % at tier 1, 50 to 80 % at tier 7). Each bot decides once in every tier, from tier 6 on anew every few minutes
    function dares(o) { const m = o.mind; if (m.dareOf !== o.level || o.level > 5 && M.tick > m.dareTo) { m.dareOf = o.level; m.dareTo = M.tick + (150 + 150 * rnd()) * TICK; m.dare = rnd() < clamp(DARE[o.level] * (o.role === 'raider' ? 1.2 : o.role === 'miner' ? .85 : 1) * (1 + .5 * late()), 0, .85); } return m.dare; }
    const covered = f => { const h = M.stations[f.team]; return h.alive && far(f.s, h) < 2 * h.k * h.size + 40; };        // a ship at its own station: who does not dare to attack that leaves it alone
    const late = () => clamp((M.tick / 60 / TICK - 25) / 20, 0, 1);      // from minute 25 to 45 the teams risk more and more
    const HUNT = 45 * TICK, HARASS = 40 * TICK;
    // gems that lie near, else an asteroid to dig at; mid: the place it stays near to, tied: how far it may go from there; soft: how much it minds to be farther. false: nothing is there
    function salvage(o) {                                       // what a destroyed ship left: pods while there is room, weapons
      const m = o.mind, s = o.s; let b = null, v = busy(o) ? 20 : 50; for (const g of M.loot) { if (g.age < G.WAIT || g.age > (g.stay || LOOT) - 90 || P.TYPES[g.type] && o.pods.length >= o.level || !P.TYPES[g.type] && !SOME[g.type]) continue; const d = far(g, s); if (d < v) { v = d; b = g; } } if (!b) return false; m.goal = 'take'; m.item = b; return true;
    }
    const busy = o => { const r = o.mind.rock; return !!r && !r.back && o.mind.goal !== 'deposit' && r.owner === o && M.tick < r.held + 3 * TICK && far(r, o.s) < 70; };      // it has begun an asteroid and goes on until that is gone, unless something urgent comes up
    function gather(o, mid = null, tied = 0, soft = 15) {
      const m = o.mind, s = o.s; let g = null, v = 0; const own = busy(o) ? 14 : 45; for (const q of M.gems) { if (q.by || q.gift === o || q.age > G.STAY - 60 || q.only && q.only !== o && q.age < q.till) continue; const x = d1(q.x - s.x), y = d1(q.y - s.y); if (Math.abs(x) > own || Math.abs(y) > own) continue; const w = Math.sqrt(q.value) / (6 + Math.hypot(x, y)); if (w > v) { v = w; g = q; } } if (g) { m.goal = 'collect'; m.gem = g; return true; }
      const theirs = q => M.tick < q.held && q.owner && q.owner !== o && alive(q.owner) && !q.owner.dock || M.ships.some(f => f !== o && f.bot && f.mind.rock === q && alive(f) && !f.dock && f.mind.goal === 'mine' && far(q, f.s) < far(q, s)), shut = q => team && M.stations.some(h => h.alive && far(h, q) < 2 * h.k * h.size + 12 && h.modules.some(p => p.alive && Math.hypot(d1(p.px - q.x), d1(p.py - q.y)) < 1.1 * h.k + q.r + 2 * o.hull.reach + 2));       // theirs: somebody digs at it already; shut: too close to a part of a station
      const q0 = m.rock; if (q0 && !q0.back && far(q0, s) < 90 && !(q0.owner !== o && !m.rude && theirs(q0)) && !shut(q0)) { m.goal = 'mine'; return true; } let r = null; v = 0; const reach2 = Math.sqrt(o.level) * 1.4 + 1.2, ci = Math.floor(s.x / 10), cj = Math.floor(s.y / 10);
      for (let n = 6; !r && n <= 24; n *= 2) for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const q = rocks[cell(i + S0, j + S0)]; if (!q || q.back || shut(q)) continue; const w = (!o.gun && q.hp > .6 * o.arm.full ? .15 : 1) * (theirs(q) ? m.rude ? .5 : .02 : 1) * (q.r > reach2 ? .3 : 1) * q.r * q.r / (15 + far(q, s)) * (.6 + .8 * rnd()) / (tied ? 1 + Math.max(0, far(q, mid) - tied) / soft : 1); if (w > v) { v = w; r = q; } }
      if (!r) return false; m.goal = 'mine'; m.rock = r; return true;
    }
    function spoils(o, dist, odds) {
      const m = o.mind, q = m.spoils; if (!q) return false; if (M.tick > q.till || o.gems >= o.cargo || dist < 40 && odds < 1.5) { if (M.tick > q.till || o.gems >= o.cargo) m.spoils = null; return false; }
      let g = null, v = 0; for (const e of M.gems) { if (e.by || e.gift === o || e.only && e.only !== o && e.age < e.till || far(e, q) > 35) continue; const w = Math.sqrt(e.value) / (6 + far(e, o.s)); if (w > v) { v = w; g = e; } } if (!g) { if (M.tick > q.at + 2 * TICK) m.spoils = null; return false; } m.goal = 'collect'; m.gem = g; return true;
    }
    function plan(o) {                                          // now and then: what does this ship do next?
      const m = o.mind, s = o.s, home = team ? M.stations[o.team] : null, role = o.role; spend(o); if (o.fresh) { o.fresh = false; m.deposit = undefined; m.goal = 'mine'; m.prey = null; }
      let foe = null, best = Infinity; const all = M.final && M.tick - M.final > 40 * TICK, against = [], beside = [o];
      for (const f of M.ships) { if (f === o || !open(f) || m.gift && f === m.gift.to || m.patron && f === m.patron.by && M.tick < m.patron.till) continue; if (team && hostile(o, f) && !(o.hitBy === f && M.tick - o.hitAt < 3 * TICK) && !(o.order && o.order.at === f) && covered(f) && !dares(o) && !(M.stations[o.team].raid && M.stations[o.team].raid.with.has(o))) continue; const d = far(f.s, s); if (!hostile(o, f)) { if (d < 45) beside.push(f); continue; } if (M.me === f && f.asked && f.asked.by === o && M.tick < f.asked.till && !(o.hitBy === f && M.tick - o.hitAt < 5 * TICK)) continue; if (d < 50) against.push(f); if (d >= SKILL.look && !all && f !== m.prey) continue; const v = d * (1 + .25 * Math.max(0, f.level - o.level)) * (f === m.foe ? .7 : 1) * (1 - .35 * Math.min(1, f.gems / f.cargo)) * (1.25 - .5 * lonely(f)); if (v < best) { best = v; foe = f; } }
      const hitter = M.tick - o.hitAt < 5 * TICK && o.hitBy && open(o.hitBy) && hostile(o, o.hitBy) && far(o.hitBy.s, s) < 70 ? o.hitBy : null; if (hitter && !(foe && far(foe.s, s) < .6 * far(hitter.s, s))) foe = hitter;       // who shoots at it comes first, then who shoots at an ally
      const lead = o.pack && (o.pack.has(M.me) && M.me !== o ? M.me : [...o.pack][0]), aid = !hitter && o.pack && mates(o).map(q => (M.tick - q.hitAt < 4 * TICK && q.hitBy && open(q.hitBy) && hostile(o, q.hitBy) && far(q.hitBy.s, s) < 75 ? q.hitBy : null)).find(q => q); if (aid) foe = aid;
      if (foe !== m.foe) { m.foe = foe; o.brain.seen = []; o.brain.mode = 'fight'; o.brain.until = 0; }
      const mine = share(o), dist = foe ? far(foe.s, s) : Infinity, close = o.gun ? o.gun.range + 12 : 40, odds = against.length ? sum(beside, force) / sum(against, force) : 9, struck = M.tick - o.hitAt < 5 * TICK || !!aid, raid = home && home.raid && home.raid.with.has(o) ? home.raid : null, safe = home && far(home, s) < 60;
      // a fight that cannot be won: away, towards the own station
      // Who is shot at shoots back: it runs only from a fight that is hopeless, or with little shield when it can get away. One that is slower than its foe and far from home fights to the end.
      const faster = foe && o.p.speed > 1.03 * foe.p.speed, weak = mine < (faster ? .38 : .25) && !(foe && share(foe) < .8 * mine), hopeless = odds < (raid && raid.go ? .25 * (1 - .8 * late()) : struck ? (safe ? .2 : .33) : safe ? .35 : role === 'fighter' ? .5 : .75) && (struck || dist < 40), trapped = struck && !o.heal && o.gun && dist < 30 && !faster && !(home && far(home, s) < 110);
      if (m.tease && !raid && !o.order && !o.heal && teasing(o, foe, dist, against)) return;
      if (team && foe && covered(foe) && !raid && !o.order && !dares(o) && covered(foe)) { m.goal = 'retreat'; m.until = M.tick + 4 * TICK; m.prey = null; return; }
      if (foe && !M.final && dist < 50 && !(m.bomb && m.brave > .6 && o.shield > .25 * o.arm.full) && (weak || hopeless || o.heal && !raid && dist < 35) && !trapped && m.brave < .97) { m.goal = 'flee'; m.prey = null; return; }
      const order = o.order && M.tick < o.order.till && alive(o.order.by) && !(o.order.at && !open(o.order.at)) ? o.order : o.order = null, kind = order && order.kind;
      if (kind === 'kill') { m.foe = order.at; m.goal = far(order.at.s, s) < 35 ? 'fight' : 'hunt'; return; }
      if (kind === 'follow' && !o.heal && foe && dist < close + 10 && (struck || far(foe.s, order.by.s) < 45) && odds > .33) { m.goal = 'fight'; return; }
      if (o.heal && !M.final) { const t = patient(o, raid); if (t && !(m.deposit && !raid)) { m.goal = 'heal'; m.at = t; return; } }
      if (kind === 'follow') { m.goal = 'follow'; return; }
      if (spoils(o, dist, odds)) return;
      if (!raid && !kind && !m.deposit && ward(o)) { if (giving(o)) return; m.lead = m.ward; if (!(o.gems < .5 * o.cargo && gather(o, m.ward.s, 15, 8) && m.goal === 'collect')) m.goal = 'follow'; return; }
      if (!raid && !kind && repair(o)) return;
      if (raid && !order && o.shield > (.25 - .1 * late()) * o.arm.full) {
        if (!raid.go) { m.goal = 'muster'; return; } if (o.heal) { m.goal = 'escort'; return; }
        if (foe && dist < close && (role === 'fighter' ? sum(against, () => 1) > 0 && (struck || (o.id + Math.floor(M.tick / 600)) % 2) : struck && hitter === foe && dist < (o.id % 2 ? close : 18) && odds > .33)) { m.goal = 'fight'; return; }       // the fighters keep the defenders off, the raiders stay on the station
        m.goal = 'raid'; m.at = raid.at; return;
      }
      if (!raid && !kind && !o.heal && (pride(o, foe, dist, odds) || bombs(o))) return;
      if (M.final && foe && !o.heal) { m.goal = dist > 45 ? 'hunt' : 'fight'; return; }
      m.tired = o.shield < (m.tired ? .8 : .35) * o.arm.full && !(foe && dist < 35); if (m.tired) { m.prey = null; m.sting = null; if (foe && dist < 70) { m.goal = 'rest'; return; } }       // with little shield no fights and no trips: digging goes on, and where foes are about it keeps away from them
      if (!m.tired && home && M.tick - home.hit < 6 * TICK && home.by && !o.heal && o.level > 1) {       // the station is under fire: the fighters come from anywhere, the others when they are near or when it is bad
        const bad = home.modules.some(q => q.alive && q.type !== 'structure' && q.shield < .6 * q.full), d = far(home, s); if (d < (role === 'fighter' ? 260 : bad ? 200 : 90)) { m.goal = 'defend'; return; }
      }
      if (!m.tired && foe && dist < close && !o.heal && (struck || m.goal === 'fight' && m.prey == null && dist < 30 ? odds > (safe ? .2 : .33) || trapped : role === 'fighter' ? odds > .9 && m.brave > .4 : safe && odds > 1.1 || !team && o.level >= set.maxLevel && odds > .9)) { m.goal = 'fight'; return; }
      if (!M.final && !(foe && dist < 60) && giving(o)) return;
      if (home && m.deposit) { const all2 = home.modules.filter(q => q.alive && q.type === 'deposit'), calm = all2.filter(q => !M.traps.some(w => foes(w.o, o) && far(w, { x: q.px, y: q.py }) < 1.5 * home.k + w.t.area)), L = calm.length ? calm : all2; if (L.length) { const way = q => far({ x: q.px - 2 * home.k * Math.cos(q.r), y: q.py - 2 * home.k * Math.sin(q.r) }, s); m.goal = 'deposit'; m.at = L.sort((a, b) => way(a) - way(b))[0]; return; } }
      if (kind === 'guard' && !m.deposit && far(home, s) > 2 * home.k * home.size + 45) { m.goal = 'return'; return; }
      if (!m.tired && !order && trip(o, odds)) return;
      if (lead && lead !== o && !order && alive(lead) && far(lead.s, s) > (m.goal === 'follow' ? 30 : 60)) { m.lead = lead; m.goal = 'follow'; return; }
      if (!(foe && dist < 45) && salvage(o)) return;
      if (o.gems < o.cargo) { const mid = home || lead && lead !== o && alive(lead) && lead.s || null; if (gather(o, mid, home ? (role === 'miner' || role === 'support' ? 70 : 160) : mid ? 30 : 0, home ? 60 : 15)) return; }
      if (foe && !o.heal && !m.tired) { m.goal = 'fight'; return; } m.goal = 'roam'; if (!m.to || far(m.to, s) < 25) m.to = { x: (rnd() - .5) * full, y: (rnd() - .5) * full };
    }
    // A few small ships that are faster than a larger one do not run from it: they fly in, hit it a little and are gone again
    function teasing(o, foe, dist, against) {
      const m = o.mind, s = o.s, fits = f => open(f) && hostile(o, f) && f.level >= o.level && o.p.speed > 1.06 * f.p.speed && !(team && home(f) < 80); if (!o.gun || o.level >= 7 || M.final) return false; m.worn = o.shield < (m.worn ? .85 : .5) * o.arm.full; if (m.worn || against.length > 2) { m.prank = null; return false; }
      if (foe && dist < 75 && fits(foe)) m.prank = foe; else if (m.prank && (!fits(m.prank) || far(m.prank.s, s) > 170)) m.prank = null; if (!m.prank && M.tick > (m.prankAt || 180 * TICK)) { m.prankAt = M.tick + (25 + 30 * rnd()) * TICK; let v = 140; for (const f of M.ships) if (f !== o && fits(f)) { const d = far(f.s, s); if (d < v) { v = d; m.prank = f; } } m.pranked = M.tick; }
      if (!m.prank) return false; if (M.tick - (m.pranked || (m.pranked = M.tick)) > 60 * TICK) { m.prank = null; m.pranked = 0; m.prankAt = M.tick + 40 * TICK; return false; } if (m.foe !== m.prank) { m.foe = m.prank; o.brain.seen = []; o.brain.mode = 'fight'; o.brain.until = 0; } m.goal = 'tease'; return true;
    }
    // Who was healed by a friend throws it a few gems, not everyone does. A healer that stays with a ship gets them more often
    function thank(o) {
      const m = o.mind, q = o.helper; if (!q || o.helped < .15 || M.tick < (m.thankAt || 0)) return false; if (!open(q) || q.dock || foes(o, q) || M.tick - o.helpedAt > 12 * TICK) { o.helper = null; return false; } const ward = q.mind && q.mind.ward === o; if (!m.thanks && !(ward && m.kind > .2) || o.gems < 2 * o.level * o.level || q.gems > .85 * q.cargo || far(q.s, o.s) > 80) return false;
      o.helper = null; o.helped = 0; o.thanked = (o.thanked || 0) + 1; m.thankAt = M.tick + (ward ? 12 : 25) * TICK; m.gift = { to: q, left: Math.min(.5 * o.gems, (ward ? 3 : 1 + Math.floor(2 * rnd())) * o.level * o.level - .5), till: M.tick + 10 * TICK }; if (q.mind) q.mind.patron = { by: o, till: M.tick + 12 * TICK }; m.goal = 'gift'; return true;
    }
    // A ship of tier 7 does not fit into a depot. When the station has to be filled again before others can follow, some of them throw what they have to ships that can bring it there
    function feed(o) {
      const m = o.mind, h = team && M.stations[o.team]; if (!h || o.level < 7 || h.top || o.gems < .25 * o.cargo || m.kind < .35 || M.tick < (m.feedAt || 0)) return false; m.feedAt = M.tick + 4 * TICK; let b = null, v = 170; for (const q of M.ships) { if (q === o || q.team !== o.team || !open(q) || q.dock || q.level > 6 || q.level < 4 || q.gems > .7 * q.cargo) continue; const d = far(q.s, o.s); if (d < v) { v = d; b = q; } } if (!b) return false;
      o.fed = (o.fed || 0) + 1; m.gift = { to: b, left: Math.min(o.gems, b.cargo - b.gems), till: M.tick + 50 * TICK, far: true }; if (b.mind) b.mind.patron = { by: o, till: M.tick + 50 * TICK }; m.goal = 'gift'; return true;
    }
    // A healer that lives from it: it follows a strong ship that attacks, heals it, and is paid in gems
    function ward(o) {
      const m = o.mind; if (!team || !m.medic || !o.heal || o.role !== 'support' || o.level < 3) return m.ward = null; const q = m.ward; if (q && alive(q) && !q.out && M.tick < m.wardTo && far(q.s, o.s) < 320) return q; m.ward = null; if (M.tick < (m.wardAt || 0)) return null; m.wardAt = M.tick + 8 * TICK;
      let b = null, v = 0; for (const f of M.ships) { if (f === o || f.team !== o.team || !alive(f) || f.dock || f.bot && f.role !== 'fighter' && f.role !== 'raider' || M.ships.some(x => x !== o && x.mind && x.mind.ward === f)) continue; const w = f.level * (f.ecp ? 1.6 : 1) * (1 + .15 * f.kills) / (60 + far(f.s, o.s)); if (w > v) { v = w; b = f; } } if (b) { m.ward = b; m.wardTo = M.tick + (120 + 120 * rnd()) * TICK; o.wards = (o.wards || 0) + 1; } return m.ward;
    }
    // Ships of little experience get gems from some who have enough. In Team that is rare while the station is small, common from its level 3 on and the rule from level 4 on
    function giving(o) {
      const m = o.mind, s = o.s, g = m.gift; if (g) { const q = g.to; if (!open(q) || q.gems > .9 * q.cargo || o.gems < o.level * o.level || g.left <= 0 || M.tick > g.till || far(q.s, s) > (g.far ? 200 : 90)) { m.gift = null; m.giftAt = M.tick + (20 + 30 * rnd()) * TICK; return false; } m.goal = 'gift'; return true; }
      if (thank(o) || feed(o)) return true;
      if (mod || busy(o) || o.level < 3 || o.gems < .3 * o.cargo || M.tick < (m.giftAt || 0)) return false; m.giftAt = M.tick + 8 * TICK; const h = team ? M.stations[o.team] : null, often = (h ? (h.level >= 4 ? .6 : h.level === 3 ? .3 : .03) : .12) * (.3 + 1.4 * m.kind);
      let b = null, v = Infinity; for (const q of M.ships) { if (q === o || !open(q) || q.dock || q.level > 4 || q.level > o.level - (q.level < 3 || h && h.level > 3 ? 1 : 2) || q.gems > .7 * q.cargo || h && q.team !== o.team || !h && (feud(o, q) || q.mind && q.mind.goal === 'fight')) continue; const d = far(q.s, s) / (q.ecp ? 2 : 1); if (d < 110 && d < v) { v = d; b = q; } } if (!b || rnd() > often * (b.ecp ? 1.8 : 1)) return false;
      m.gift = { to: b, left: Math.min(.8 * o.gems, 1.1 * (b.cargo - b.gems)), till: M.tick + 40 * TICK }; if (b.mind) b.mind.patron = { by: o, till: M.tick + 45 * TICK }; m.goal = 'gift'; return true;
    }
    // What an attacker of a team saves its credits for: a hold full of torpedoes, or of mines if its ship is fast. Decided once in every tier
    function scheme(o) {
      const m = o.mind; if (!team || set.skill === 'easy' || o.role !== 'raider' && o.role !== 'fighter' || o.level < 4) return m.terror = null; if (m.planned === o.level || m.terror && (m.terror === 'mine' ? (o.ammo.mine || 0) + (o.ammo.heavy || 0) : o.ammo.torpedo) > 0) return m.terror; m.planned = o.level; if (!dares(o)) { m.planned = 0; return m.terror = null; } const fast = (traits.get(o.code) || [])[5] > .35, v = rnd() * (o.role === 'raider' ? 1 : 3);
      m.terror = v < (fast ? .5 : .06) ? 'mine' : v < (fast ? .7 : .55) && o.level > 4 ? 'torpedo' : null; m.need = m.terror === 'mine' ? 300 + 100 * Math.floor(4 * rnd()) : 600 + 300 * Math.floor(5 * rnd()); return m.terror;
    }
    // The place beside a station that it shuts in on most sides, if possible next to a depot or a spawn module, in the grid of the station
    function pocket(h) {
      const L = h.modules.filter(m => m.alive), x0 = L[0].x, y0 = L[0].y, key = (x, y) => Math.round(x - x0) + ',' + Math.round(y - y0), on = new Map(L.map(m => [key(m.x, m.y), m])), seen2 = new Set(); let b = null, v = -1;
      for (const m of L) for (const [a, c] of SIDES) { const x = m.x + a, y = m.y + c, k = key(x, y); if (on.has(k) || seen2.has(k)) continue; seen2.add(k); let n = .8 * rnd(), sides = 0; for (const [p, q] of SIDES) for (let d = 1; d < 5; d++) { const t = on.get(key(x + p * d, y + q * d)); if (t) { sides++; n += d === 1 ? 1.5 : .9; if (d === 1 && t.type !== 'structure') n += .7; break; } } if (n > v) { v = n; b = { x, y, sides }; } } return b;
    }
    const spotOf = (h, p) => { const c = Math.cos(h.r), e = Math.sin(h.r), X = 2 * h.k * p.x, Y = 2 * h.k * p.y; return { x: h.x + X * c - Y * e, y: h.y + X * e + Y * c }; }, load = (o, kinds) => { const t = kinds.find(t => o.ammo[t] > 0); if (t) o.arm2 = t; return t; }, MINES = ['heavy', 'mine'];
    function bombs(o) {                                         // with a full hold to a station of another team, drop everything there and get away; the bold fetch more and come again
      const m = o.mind, s = o.s, b = m.bomb, n = (o.ammo.mine || 0) + 3 * (o.ammo.heavy || 0); if (!team) return false; if (m.goal === 'retreat' && M.tick < m.until) return true;
      if (b) {
        const empty = b.kind === 'mine' ? n < 1 : !(o.ammo.torpedo > 0); if (b.h.alive && !empty && M.tick < b.till && o.shield > (m.brave > .7 ? .2 : .4) * o.arm.full) { if (b.at.type && !b.at.alive) b.at = weakest(b.h, b.at); m.goal = 'bomb'; return true; }
        if (empty) o.bombed = (o.bombed || 0) + 1; m.bomb = null; m.bombAt = M.tick + 30 * TICK; if (empty && b.kind === 'mine' && m.brave > .75 && !m.again && o.credits >= 100) { m.again = true; m.deposit = true; m.bombAt = 0; } else m.again = false; m.goal = 'retreat'; m.until = M.tick + 7 * TICK; return true;
      }
      const kind = m.terror === 'mine' && n >= 16 ? 'mine' : m.terror === 'torpedo' && o.ammo.torpedo > 1 ? 'torpedo' : null; if (!kind && m.terror && !m.deposit && o.credits >= m.need && !(m.terror === 'mine' ? n > 7 : o.ammo.torpedo > 0) && M.tick > (m.bombAt || 0)) { m.deposit = true; m.loads++; return false; } if (!kind || m.deposit || M.tick < (m.bombAt || 0) || o.shield < .8 * o.arm.full) return false;
      const L = M.stations.filter(h => h.alive && h.team !== o.team).map(h => ({ h, v: .5 * sum(M.ships.filter(q => q.team === h.team && open(q) && far(q.s, h) < 80), force) / force(o) + 1.5 * far(h, s) / full + .5 * rnd() })).sort((a, c) => a.v - c.v); if (!L.length) return false; const h = L[0].h; m.bomb = { kind, h, at: kind === 'mine' ? pocket(h) : weakest(h, null), till: M.tick + 110 * TICK }; m.goal = 'bomb'; return true;
    }
    // After torpedoes or mines at the own station some of its ships come back: a few repair it with their guns for a while, a few set off the mines from a safe distance. alarm: called every second by rally
    function alarm(h) {
      const D0 = 2 * h.k * h.size + 20; h.traps = M.traps.filter(w => w.o.team !== h.team && far(w, h) < D0); if (!(M.tick - h.shaken < 5 * TICK) && h.traps.length < 3 || M.tick < (h.called || 0)) return; h.called = M.tick + 40 * TICK; const hurt = h.modules.some(q => q.alive && q.shield < .9 * q.full); let n = 0;
      for (const o of M.ships.filter(o => o.bot && o.team === h.team && alive(o) && !o.dock && !(h.raid && h.raid.with.has(o)) && !o.mind.bomb && o.gun && o.level > 1).sort((a, b) => far(a.s, h) - far(b.s, h))) { const d = far(o.s, h); if (d > 260 || n >= Math.ceil(.5 * (set.bots + 1) / set.teams)) break; if (rnd() > .55) continue; const sweeps = h.traps.length && o.gun.range > 24 + o.hull.reach && rnd() < (hurt && set.healing ? .5 : 1); if (!sweeps && !(hurt && set.healing)) continue; n++; o.mind.help = { kind: sweeps ? 'sweep' : 'mend', till: M.tick + (25 + 20 * rnd()) * TICK, own: o.heal }; o.mind.next = 0; }
    }
    function repair(o) {
      const m = o.mind, q = m.help; if (!q) return false; const h = M.stations[o.team], end2 = () => { if (q.kind === 'mend') o.heal = q.own; m.help = null; return false; }; if (!h.alive || M.tick > q.till) return end2();
      if (q.kind === 'sweep') { let b = null, v = Infinity; for (const w of h.traps || []) { const d = far(w, o.s); if (M.arms.includes(w) && d < v) { v = d; b = w; } } if (!b) return end2(); o.heal = false; m.trap = b; m.goal = 'sweep'; return true; }
      if (!h.modules.some(p => p.alive && p.shield < .97 * p.full)) return end2(); if (far(h, o.s) > 110) { o.heal = q.own; m.goal = 'return'; return true; } o.heal = true; let t = null; { let v = 0; for (const p of h.modules) if (p.alive && p.shield < .97 * p.full) { const w = (1 - p.shield / p.full) * (p.type === 'structure' ? .5 : 1) / (40 + far({ x: p.px, y: p.py }, o.s)); if (w > v) { v = w; t = p; } } } if (!t) return end2(); m.at = t; m.goal = 'heal'; o.mended = (o.mended || 0) + 1; return true;
    }
    // A pack: three or four ships of a team that are alike fly out together and plunder ships far from their stations. Not often
    function pack3(h) {
      const g = h.pride, fit3 = o => o.bot && o.team === h.team && alive(o) && !o.dock && !o.heal; if (g) { for (const o of g.with) if (!fit3(o) || o.shield < .3 * o.arm.full) g.with.delete(o); if (h.raid || g.with.size < 2 || M.tick > g.till) { h.pride = null; return; } const L = [...g.with]; if (!L.includes(g.lead)) g.lead = L[0];
        if (!g.go) { if (M.tick > g.since + 20 * TICK || L.every(o => far(o.s, g.lead.s) < 35)) g.go = true; return; } if (g.prey && open(g.prey) && home(g.prey) > 75 && M.tick < g.seen + 45 * TICK) return;
        const power = sum(L, force); let v = 0; g.prey = null; g.seen = M.tick; for (const f of M.ships) { if (f.team === h.team || !open(f) || home(f) < 90) continue; const pals = sum(M.ships.filter(q => q.team === f.team && open(q) && far(q.s, f.s) < 50), force), w = (.4 + Math.min(1, f.gems / f.cargo)) * (.4 + 1.8 * lonely(f)) * Math.min(3, power / pals) / (70 + far(f.s, g.lead.s)); if (power > pals && w > v) { v = w; g.prey = f; } } if (!g.prey) h.pride = null; return; }
      if (h.prideAt === undefined) h.prideAt = M.tick + (420 + 300 * rnd()) * TICK; if (h.raid || M.tick < h.prideAt) return; h.prideAt = M.tick + (150 + 240 * rnd()) * TICK; if (rnd() > .5) return;
      const L = M.ships.filter(o => fit3(o) && o.level > 2 && o.gun && o.shield > .7 * o.arm.full && !o.mind.bomb && !o.mind.deposit); for (const a of L.slice().sort(() => rnd() - .5)) { const S = L.filter(q => q !== a && q.level === a.level && Math.abs(q.p.speed / a.p.speed - 1) < .15).sort((x, y) => (y.code === a.code) - (x.code === a.code) || far(x.s, a.s) - far(y.s, a.s)).slice(0, 3); if (S.length < 2) continue; h.pride = { lead: a, with: new Set([a, ...S]), since: M.tick, till: M.tick + 150 * TICK, go: false, prey: null, seen: 0 }; M.prides = (M.prides || 0) + 1; say(a, 'K'); return; }
    }
    function pride(o, foe, dist, odds) {
      const h = team && M.stations[o.team], g = h && h.pride, m = o.mind; if (!g || !g.with.has(o)) return false; if (g.go && foe && dist < 45 && odds > .6) { m.goal = 'fight'; return true; } if (g.go && g.prey && open(g.prey)) { if (m.foe !== g.prey) { m.foe = g.prey; o.brain.seen = []; } m.goal = far(g.prey.s, o.s) < 35 ? 'fight' : 'hunt'; return true; }
      if (o === g.lead) { const S = [...g.with].filter(q => q !== o && alive(q)), x = S.reduce((a, q) => a + d1(q.s.x - o.s.x), 0) / (S.length || 1), y = S.reduce((a, q) => a + d1(q.s.y - o.s.y), 0) / (S.length || 1); m.to = { x: o.s.x + .5 * x, y: o.s.y + .5 * y }; m.goal = 'roam'; return true; } m.lead = g.lead; m.goal = 'follow'; return true;
    }
    // The trips of the fighters (a rich or weak ship of another side, away from its friends) and of the raiders (sting a depot or spawn module of another station and get away).
    function trip(o, odds) {
      const m = o.mind, s = o.s, low = Math.min(6, set.maxLevel, ships[ships.length - 1].level);
      if (o.role === 'fighter') {
        if (m.prey && open(m.prey) && M.tick < m.since + HUNT && odds > .6 && !(team && home(m.prey) < 75)) { m.goal = far(m.prey.s, s) < 35 ? 'fight' : 'hunt'; if (m.foe !== m.prey) { m.foe = m.prey; o.brain.seen = []; } return true; }
        if (m.prey) { m.prey = null; m.trip = M.tick + TICK * (50 + 80 * rnd()); return false; } if (M.tick < m.trip || busy(o) || o.level < Math.min(3, low) || share(o) < .7) return false; let v = 0;
        for (const f of M.ships) { if (!hostile(o, f) || !open(f) || team && home(f) < 90) continue; const d = far(f.s, s), pals = sum(M.ships.filter(q => q !== f && open(q) && hostile(o, q) && !hostile(q, f) && far(q.s, f.s) < 45), force), w = (.3 + Math.min(1, f.gems / f.cargo)) * (.4 + 1.8 * lonely(f)) * Math.min(1.5, force(o) / (force(f) + pals)) / (80 + d); if (force(o) > .85 * (force(f) + pals) && w > v) { v = w; m.prey = f; } }
        if (!m.prey) { m.trip = M.tick + 15 * TICK; return false; } m.since = M.tick; m.goal = 'hunt'; m.foe = m.prey; return true;
      }
      if (o.role !== 'raider' || !team) return false; const seenBy = h => M.ships.filter(q => q.team === h.team && open(q) && far(q.s, h) < 80);
      if (m.sting) { const h = m.sting.station; if (!h.alive || M.tick > m.since + 90 * TICK || m.there && M.tick > m.there + HARASS || o.shield < .5 * o.arm.full || odds < .55) { m.sting = null; m.there = 0; m.trip = M.tick + TICK * (60 + 80 * rnd()); if (h.alive && far(h, s) < 100) { m.goal = 'retreat'; m.until = M.tick + 8 * TICK; return true; } return false; } if (!m.sting.alive) m.sting = weakest(h, m.sting); if (!m.there && far({ x: m.sting.px, y: m.sting.py }, s) < 40) m.there = M.tick; m.at = m.sting; m.goal = 'raid'; return true; }
      if (m.goal === 'retreat' && M.tick < m.until) return true;
      if (M.tick < m.trip || busy(o) || !dares(o) || share(o) < .75) return false; const L = M.stations.filter(h => h.alive && h.team !== o.team).map(h => ({ h, v: sum(seenBy(h), force) / force(o) + far(h, s) / full + .2 * h.level })).sort((a, b) => a.v - b.v); if (!L.length || L[0].v > 2.6) { m.trip = M.tick + 15 * TICK; return false; }
      m.since = M.tick; m.there = 0; m.sting = weakest(L[0].h, null); m.at = m.sting; m.goal = 'raid'; return true;
    }
    const home = f => (f.team === null || !team ? Infinity : far(f.s, M.stations[f.team]));
    function patient(o, raid) {                                 // for the support: a friend or a part of the own station that lost shield
      let t = null, v = 0; const s = o.s; for (const f of M.ships) { if (f === o || foes(o, f) || !alive(f) || f.dock) continue; const d = far(f.s, s), lost = 1 - f.shield / f.arm.full; if (lost < .2 || d > 65) continue; const w = lost * (raid && raid.with.has(f) ? 1.5 : 1) / (25 + d); if (w > v) { v = w; t = f; } }
      const h = M.stations[o.team]; if (!t && far(h, s) < 130) for (const q of h.modules) if (q.alive && q.shield < .85 * q.full) { const w = (1 - q.shield / q.full) * (q.type === 'structure' ? .4 : 1); if (w > v) { v = w; t = q; } } return t;
    }
    // in the depot: weapons for the job, and the support switches its guns to healing once its team fights
    function trade(o) {                                         // Survival: with a cargo to spare and nobody near, gems become credits on the way, then the store
      const m = o.mind, foe = m.foe && open(m.foe) && far(m.foe.s, o.s) < 55; if (o.shopping) { if (foe || o.gems < 1 || o.credits >= m.save) { shop(o); market(o, false); m.save = 0; m.sale = M.tick + (60 + 60 * rnd()) * TICK; } return; }
      if (m.sale === undefined) m.sale = M.tick + (90 + 90 * rnd()) * TICK; if (M.final || foe || set.skill === 'easy' || o.level < 3 || M.tick < m.sale || o.gems < .5 * o.cargo || o.gems >= o.cargo && choices(o).length) return; m.save = o.credits + Math.min(o.gems, 120 + 60 * o.level); market(o, true); donate(o);
    }
    const SHELF = { team: { rocket: 4, missile: 3, mine: 1, heavy: .5, torpedo: .3 }, solo: { rocket: 4, missile: 3, mine: 3, heavy: 1.5, torpedo: 1.5 } }, draw = W0 => { let v = rnd() * sum(Object.values(W0), x => x); for (const k in W0) if ((v -= W0[k]) <= 0) return k; return Object.keys(W0)[0]; };
    function shop(o) {
      const m = o.mind, h = team ? M.stations[o.team] : null, attacks = o.role === 'fighter' || o.role === 'raider', grown = !team || h.level >= 4 && o.level >= 5 || M.tick > 1500 * TICK, packs = t => (o.ammo[t] || 0) / SOME[t], plan2 = scheme(o); if (set.skill !== 'easy') {
        if (attacks && grown) while (o.pods.some(p => p.type === 'mining') && sell(o, 'mining'));       // the mining pods of the first part of the match have done their work
        if (plan2 && (o.credits >= m.need || m.again)) { const spare = plan2 === 'mine' && m.brave > .75 && !m.again && o.credits >= 600 ? .4 * o.credits : 0; for (let k = 0; k < 12; k++) { const t = plan2 === 'torpedo' ? 'torpedo' : rnd() < .25 && o.credits - spare >= 200 ? 'heavy' : 'mine'; if (o.credits - spare < STORE.find(q => q[0] === t)[1] || !buy(o, t)) break; } m.bombAt = 0; }
        const saves = plan2 && o.credits < m.need && !m.again; if (!saves || attacks && !grown && m.digs) {
          // pods: miners dig with all of them (in Survival some are for defense), attackers begin with mining pods too and take attack and defense pods once ship and station have grown
          for (let k = 0; k < 8 && o.pods.length < o.level; k++) { const t = o.role === 'miner' ? (team || rnd() < .7 ? 'mining' : 'defense') : o.role === 'support' ? (rnd() < .7 ? 'defense' : 'attack') : !grown ? (m.digs ? 'mining' : null) : rnd() < (team ? .42 : .58) ? 'defense' : 'attack'; if (!t || !buy(o, t)) break; }
          if (!saves && (attacks && grown || o.role !== 'support' && rnd() < (team ? .25 : .6))) for (let k = 0; k < 6; k++) { const t = draw(team ? SHELF.team : SHELF.solo); if (packs(t) < 3 && rnd() < .85) buy(o, t); }
        }
      }
      if (o.role === 'support') o.heal = set.healing && o.level >= 3 && M.tick > 300 * TICK;
    }
    function think(o) {
      const m = o.mind, { s, u } = o; u.launch = false; if (o.reply && M.tick >= o.reply[1]) { say(o, o.reply[0]); o.reply = null; } if (o.down) return; if (Z && Z.change && (M.tick + o.id) % 12 === 0) Z.change(o); if (Z && Z.idle(o)) { u.thrust = u.back = u.fire = false; return; } if (Z && Z.drive) { Z.drive(o); return; }
      if (o.dock) { u.fire = false; if (o.gems < 1 && M.tick - o.docked > 3 * TICK && (o.shield > .95 * o.arm.full || M.tick - o.docked > 20 * TICK)) { m.deposit = undefined; shop(o); leave(o); } return; }
      if (M.tick >= m.next) { m.next = M.tick + SKILL.wait + Math.floor(rnd() * 10); if (Z) Z.plan(o); else plan(o); if (!team && !mod) { trade(o); court(o); } }
      const f = m.foe && open(m.foe) ? m.foe : null;
      switch (m.goal) {
        case 'fight': if (!f) { m.next = 0; u.fire = false; break; } {
          const c = D.pilot(o.brain, { s, p: o.p, reach: o.hull.reach, share: share(o), gun: o.gun }, body(o, f), M.tick, at, rnd); Object.assign(u, c);
          if (M.tick > (m.armT || 0)) { m.armT = M.tick + 50; const K2 = ['rocket', 'missile', 'mine', 'heavy', ...(team ? [] : ['torpedo'])].filter(t => o.ammo[t] > 0 && !(m.terror && (m.terror === 'mine' ? W.TYPES[t].still : t === m.terror))); o.arm2 = K2.length ? K2[Math.floor(rnd() * K2.length)] : null; }
          if (o.arm2 && set.skill !== 'easy') { const t = W.TYPES[o.arm2], d = far(f.s, s), to = Math.atan2(d1(f.s.y - s.y), d1(f.s.x - s.x)); u.launch = t.still ? d < 15 && Math.abs(wrap(to - s.r)) > 2 : d < 40 && d > .6 * t.area && Math.abs(wrap(to - s.r)) < .3 && rnd() < .03; } } break;
        // an alien: round it while the guns are on it. From it: with little shield, away
        case 'alien': { const a = m.alien; if (!a || !M.aliens.includes(a)) { m.next = Math.min(m.next, M.tick + 4); u.fire = false; break; } const d = far(a, s), to = Math.atan2(d1(a.y - s.y), d1(a.x - s.x)); if (o.foeA !== a) { o.foeA = a; o.brain.seen = []; o.brain.mode = 'fight'; o.brain.until = 0; }
          if (d > (o.gun ? 1.2 * o.gun.range + A.size(a) : 45)) { steer(o, a.x, a.y); break; } Object.assign(u, D.pilot(o.brain, { s, p: o.p, reach: o.hull.reach, share: share(o), gun: o.gun }, { s: { x: near(a.x, s.x), y: near(a.y, s.y), vx: a.vx, vy: a.vy, r: a.r }, p: o.p, reach: A.size(a), share: a.shield / a.s.shield }, M.tick, at, rnd)); if (o.arm2 && a.s.shield > 250) { const t = W.TYPES[o.arm2]; u.launch = !t.still && d < 40 && d > .5 * t.area && Math.abs(wrap(to - s.r)) < .4 && rnd() < .06; } } break;
        case 'dread': { let x = 0, y = 0; for (const a of M.aliens) { const dx = d1(s.x - a.x), dy = d1(s.y - a.y), d = Math.hypot(dx, dy) || 1; if (d < 90) { x += dx / d / d; y += dy / d / d; } } if (!x && !y) { m.next = 0; break; } const a = Math.atan2(y, x); steer(o, s.x + 50 * Math.cos(a), s.y + 50 * Math.sin(a)); } break;
        case 'go': if (net) way(o, m.to, m.stop); else steer(o, m.to.x, m.to.y, m.stop); if (f && o.gun && !u.fire) { const d = far(f.s, s); if (d < .9 * o.gun.range && s.energy > .3 * o.p.energy) { const q = D.lead(s, { x: near(f.s.x, s.x), y: near(f.s.y, s.y), vx: f.s.vx, vy: f.s.vy }, o.gun.speed); u.fire = Math.abs(wrap(s.r + o.gun.off - q.a)) < Math.atan(f.hull.reach / d); } } else if (o.p.dash && !o.gun && net && Math.abs(wrap(u.aim - s.r)) < .25 && !m.path) u.fire = s.energy > .6 * o.p.energy; break;
        case 'still': u.thrust = u.back = u.fire = false; u.rcs = true; if (m.face !== undefined) u.aim = m.face; m.still = 0; break;      // it rests, or waits for the others
        case 'hunt': if (f) steer(o, f.s.x, f.s.y); else m.next = 0; break;
        case 'retreat': { const h = M.stations[o.team]; steer(o, h.x, h.y, 40); } break;
        case 'flee': if (!f) { m.next = 0; break; } { const h = team ? M.stations[o.team] : null, a0 = Math.atan2(d1(s.y - f.s.y), d1(s.x - f.s.x)), a = h ? a0 + clamp(wrap(Math.atan2(d1(h.y - s.y), d1(h.x - s.x)) - a0), -1, 1) : a0; steer(o, s.x + 60 * Math.cos(a), s.y + 60 * Math.sin(a)); if (o.p.dash) u.fire = s.energy > .5 * o.p.energy; if (m.terror !== 'mine' && far(f.s, s) < 35 && rnd() < .05 && load(o, MINES)) u.launch = true; } break;
        case 'collect': if (!m.gem || m.gem.by || m.gem.age > G.STAY + G.SHRINK) { m.next = Math.min(m.next, M.tick + 4); u.fire = false; break; } { const [x, y] = G.at(m.gem); steer(o, x, y); } break;
        case 'take': if (!M.loot.includes(m.item)) { m.next = Math.min(m.next, M.tick + 4); u.fire = false; break; } steer(o, m.item.x, m.item.y); break;
        case 'gift': { const g = m.gift, q = g && g.to; if (!q || !open(q)) { m.next = 0; u.fire = false; break; } const d = far(q.s, s), to = Math.atan2(d1(q.s.y - s.y), d1(q.s.x - s.x)), l = o.hull.reach + q.hull.reach + 7; if (d > l + 8) { steer(o, q.s.x + 20 * q.s.vx, q.s.y + 20 * q.s.vy, l); } else Object.assign(u, { aim: to, thrust: false, back: d < l - 2, fire: false, rcs: true }); m.still = 0; if (d < l + 12 && Math.abs(wrap(to - s.r)) < .35 && !(M.tick < m.tossAt)) { m.tossAt = M.tick + TICK; g.left -= toss(o, q); if (q.mind) q.mind.next = Math.min(q.mind.next, M.tick + 30); } } break;
        case 'tease': if (!f) { m.next = 0; u.fire = false; break; } { const d = far(f.s, s), near2 = Math.max(o.hull.reach + f.hull.reach + 8, .4 * o.gun.range); if (M.tick < (m.apart || 0)) { steer(o, s.x + 50 * Math.cos(m.out), s.y + 50 * Math.sin(m.out)); break; }
          if (d < near2 || M.tick - o.hitAt < 8 && d < .8 * o.gun.range || s.energy < .1 * o.p.energy) { m.apart = M.tick + (90 + 70 * rnd()); m.out = Math.atan2(d1(s.y - f.s.y), d1(s.x - f.s.x)) + (rnd() < .5 ? 1 : -1) * (.3 + .7 * rnd()); break; } if (d > o.gun.range) { steer(o, f.s.x + 15 * f.s.vx, f.s.y + 15 * f.s.vy); break; } Object.assign(u, D.pilot(o.brain, { s, p: o.p, reach: o.hull.reach, share: 1, gun: o.gun }, body(o, f), M.tick, at, rnd)); } break;
        case 'bomb': { const b = m.bomb; if (!b || !b.h.alive) { m.next = 0; u.fire = false; break; } if (b.kind === 'mine') { const p = spotOf(b.h, b.at), d = far(p, s), k = b.h.k, w = M.tick / 22; if (d > 1.3 * k) { steer(o, p.x, p.y); if (f && o.gun && far(f.s, s) < .8 * o.gun.range) { const q = D.lead(s, { x: near(f.s.x, s.x), y: near(f.s.y, s.y), vx: f.s.vx, vy: f.s.vy }, o.gun.speed); u.fire = Math.abs(wrap(s.r + o.gun.off - q.a)) < Math.atan(f.hull.reach / q.d); } } else { steer(o, p.x + .6 * k * Math.cos(w), p.y + .6 * k * Math.sin(w), 0, b.h); u.launch = !!load(o, MINES); m.still = 0; } break; }
          const q = { x: b.at.px, y: b.at.py }, d = far(q, s), to = Math.atan2(d1(q.y - s.y), d1(q.x - s.x)); if (d > 46) { steer(o, q.x, q.y); break; } Object.assign(u, { aim: to, thrust: d > 38, back: d < 26, fire: false, rcs: true }); m.still = 0; if (load(o, ['torpedo']) && Math.abs(wrap(to - s.r)) < .12) u.launch = true; } break;
        // a mine at the own station: from outside its blast, with the guns
        case 'sweep': { const w = m.trap; if (!w || !M.arms.includes(w)) { m.next = Math.min(m.next, M.tick + 4); u.fire = false; break; } const d = far(w, s), g = o.gun, to = Math.atan2(d1(w.y - s.y), d1(w.x - s.x)), away = w.t.area + o.hull.reach + 2; if (d > Math.max(away + 6, .8 * g.range)) { steer(o, w.x, w.y, away); break; } Object.assign(u, { aim: to - g.off, thrust: d > away + 10 && Math.cos(to - s.r) > .6, back: d < away && Math.cos(to - s.r) > .3, rcs: true, fire: Math.abs(wrap(s.r + g.off - to)) < .06 }); m.still = 0; if (d < away && Math.cos(to - s.r) <= .3) u.thrust = true; } break;
        case 'mine': if (!m.rock || m.rock.back) { m.next = Math.min(m.next, M.tick + 12); u.fire = false; u.thrust = false; break; } dig(o, m.rock); if (u.thrust) dodge(o, 1e9, m.rock); if (M.tick > (m.lull || 0) + 90) m.lull = rnd() < .5 * SKILL.waste ? M.tick : M.tick - 60; if (M.tick - m.lull < 30) u.fire = false; break;
        case 'deposit': { const q = m.at, k = q.station.k, [a, b] = lane(q, s.x, s.y), g = k + o.hull.reach + 6; if (a > .8 * k && Math.abs(b) < .35 * k + .3 * Math.max(0, a - k)) steer(o, q.px, q.py, 0, q.station); else steer(o, q.px - g * Math.cos(q.r), q.py - g * Math.sin(q.r)); } if (!m.at.alive) m.next = 0; break;
        case 'defend': { const h = M.stations[o.team], b = h.by && open(h.by) ? h.by : null; if (b && far(b.s, s) < 60) { if (m.foe !== b) { m.foe = b; o.brain.seen = []; } m.goal = 'fight'; } else steer(o, b ? b.s.x : h.x, b ? b.s.y : h.y, 10); } break;
        case 'raid': if (!m.at.alive) { m.next = 0; break; } { const h = m.at.station, [a, b] = lane(m.at, s.x, s.y); if (a < -.3 * Math.abs(b) && Math.hypot(a, b) < 60) { const g = 2 * h.k + o.hull.reach + 6; steer(o, m.at.px - g * Math.cos(m.at.r), m.at.py - g * Math.sin(m.at.r)); } else shootAt(o, m.at.px, m.at.py, WIDE[m.at.type] * h.k, h.vx, h.vy); if (o.arm2) { const d = far({ x: m.at.px, y: m.at.py }, s), to = Math.atan2(d1(m.at.py - s.y), d1(m.at.px - s.x)); u.launch = W.TYPES[o.arm2].still ? d < WIDE[m.at.type] * h.k + o.hull.reach + 6 && rnd() < .05 : d < 35 && Math.abs(wrap(to - s.r)) < .4 && rnd() < .05; } } break;
        case 'heal': { const t = m.at, b = t.s ? { x: t.s.x, y: t.s.y, r: t.hull.reach, vx: t.s.vx, vy: t.s.vy } : { x: t.px, y: t.py, r: WIDE[t.type] * t.station.k, vx: t.station.vx, vy: t.station.vy }; if (t.s ? !alive(t) || t.dock || t.shield >= t.arm.full : !t.alive || t.shield >= t.full) { m.next = Math.min(m.next, M.tick + 4); u.fire = false; break; } shootAt(o, b.x, b.y, b.r, b.vx, b.vy); if (u.thrust) dodge(o, 1e9); } break;
        case 'return': { const h = M.stations[o.team]; steer(o, h.x, h.y, 40); } break;
        case 'follow': { const q = o.order ? o.order.by : m.lead; if (!q || !alive(q)) { m.next = 0; break; } const a = q.s.r + Math.PI + (o.id % 3 - 1) * .9, l = q.hull.reach + o.hull.reach + 9; if (far(q.s, s) > 1.8 * l || Math.hypot(q.s.vx, q.s.vy) > .1) steer(o, q.s.x + l * Math.cos(a) + 12 * q.s.vx, q.s.y + l * Math.sin(a) + 12 * q.s.vy, 5); else { u.thrust = u.back = u.fire = false; u.aim = q.s.r; m.still = 0; } } break;
        case 'escort': { const r = M.stations[o.team].raid, L = r ? [...r.with].filter(q => q !== o && alive(q) && !q.heal).sort((a, b) => far(a.s, s) - far(b.s, s)) : []; if (L.length) steer(o, L[0].s.x, L[0].s.y, 14); else m.next = 0; } break;
        case 'muster': { const r = M.stations[o.team].raid; if (r) steer(o, r.x + 18 * Math.cos(2.4 * o.id + M.tick / 300), r.y + 18 * Math.sin(2.4 * o.id + M.tick / 300), 3); else m.next = 0; } break;
        case 'rest': if (home(o) < Infinity) { const h = M.stations[o.team], l = 2 * h.k * h.size + 22, a = Math.atan2(d1(s.y - h.y), d1(s.x - h.x)) + .5 * (o.id % 2 ? 1 : -1); steer(o, h.x + l * Math.cos(a), h.y + l * Math.sin(a)); } else if (f) { const a = Math.atan2(d1(s.y - f.s.y), d1(s.x - f.s.x)); steer(o, s.x + 40 * Math.cos(a), s.y + 40 * Math.sin(a)); } else { u.fire = false; m.next = 0; } break;
        default: if (m.to) steer(o, m.to.x, m.to.y, 10);
      }
      if (!(m.swerve > M.tick) && !o.p.dash) { const t = m.aimT === M.tick - 1 ? wrap(u.aim - m.aim) : 0; u.aim = m.aim = m.aimT === M.tick - 1 ? wrap(m.aim + (Math.abs(t) < .5 ? .3 : .6) * t) : u.aim; m.aimT = M.tick; }      // a steady hand: small changes of mind do not shake the ship
      rush(o); if (m.goal === 'deposit' || m.goal === 'return') lend(o); else m.lent = null; if (u.fire && !o.p.dash && o.gun && !o.heal && waits(o)) u.fire = false; if (u.fire && o.p.dash && o.long !== M.tick && m.goal !== 'fight' && m.goal !== 'raid' && risky(o)) u.fire = false;
      if (u.fire && team && o.gun && m.goal !== 'raid' && !(M.stations[o.team].raid && M.stations[o.team].raid.with.has(o))) for (const h of M.stations) if (h.alive && h.team !== o.team && far(h, s) < o.gun.range + 2 * h.k * h.size && !dares(o)) { const a = s.r + o.gun.off, c = Math.cos(a), e = Math.sin(a); if (h.modules.some(q => { const x = d1(q.px - s.x), y = d1(q.py - s.y), on = x * c + y * e; return q.alive && on > 0 && on < o.gun.range && Math.abs(y * c - x * e) < h.k + 1; })) u.fire = false; }       // (no shots at a station by the way)
      if (u.fire && o.pack && !(m.goal === 'mine')) for (const q of mates(o)) { const d = far(q.s, s); if (d < 45 && Math.abs(wrap(Math.atan2(d1(q.s.y - s.y), d1(q.s.x - s.x)) - s.r - (o.gun ? o.gun.off : 0))) < Math.atan((q.hull.reach + 1) / d)) u.fire = false; }       // an ally in the line of fire
      if (!(m.off > M.tick)) guard(o, m.goal === 'mine' && (o.gun ? m.butt : !m.tired) && m.rock);
      // held by something for more than a second: turn away from it and fly off, then look for something else to do
      if (m.off > M.tick) { u.aim = m.way; u.thrust = Math.abs(wrap(m.way - s.r)) < .6; u.fire = u.back = false; } else if (Math.hypot(s.vx, s.vy) > .04 || u.fire) m.still = 0;
      else if (++m.still > 80 || !(m.still > 0)) { if (m.still > 80) { m.off = M.tick + 50; m.way = wrap(s.r + Math.PI + 2 * (rnd() - .5)); m.next = m.off; m.rock = null; } m.still = 0; }
    }

    // When does a team attack? With ships of tier 6 and 7 (HelioChrome's rule; when a match drags on, from minute 55, also with smaller ones). Every second it compares its strength with that of the others. Early only a sure thing is worth it: the ships are small and the stations need gems. Later less and less is asked for, and
    // a chance is taken at once: a station that another team is shooting at, that lost parts, or whose ships were just destroyed. Against a team that is far ahead the others hold together.
    const nearTo = (h, d, t) => M.ships.filter(o => o.team === t && open(o) && far(o.s, h) < d), crew = h => M.ships.filter(o => o.team === h.team && alive(o)), told = (h, ...v) => { if (M.me && M.me.team === h.team) news(...v); };
    const standing = h => sum(crew(h), might) + 6 * h.level * h.modules.filter(m => m.alive).length / h.modules.length;
    function chance(h, S) {                                     // -> the best station to attack now and how good the chance is (1: even)
      const min = M.tick / 60 / TICK, power = sum(S, force), L = M.stations.filter(q => q.alive), mean = sum(L, standing) / L.length; let out = null;
      for (const q of L) {
        if (q === h) continue; const parts = q.modules.filter(m => m.type !== 'structure'), lost = parts.filter(m => !m.alive).length / parts.length, worn = 1 - sum(parts, m => (m.alive ? m.shield / m.full : 0)) / parts.length, there = sum(nearTo(q, 110, q.team), force), rest = sum(crew(q), force) - there;
        let v = power / (there + .4 * Math.max(0, rest) + 3 * q.level * (1 - lost) + 1); if (M.tick - q.hit < 8 * TICK && q.by && q.by.team !== h.team) v *= 1.5; v *= 1 + .8 * lost + .5 * worn; if (L.length > 2 && standing(q) > 1.4 * mean) v *= 1.3; v /= 1 + .5 * far(q, h) / full;
        if (!out || v > out.v) out = { q, v };
      }
      if (out) out.need = (min < 8 ? 2.6 : clamp(1.5 - (min - 8) * .045, .5, 1.5)) + (h.lost || 0) * .12; return out;
    }
    function rally(h) {
      alarm(h); pack3(h);
      const r = h.raid, all = M.ships.filter(o => o.bot && o.team === h.team).length, top = ships[ships.length - 1].level, min = M.tick / 60 / TICK, big = Math.min(set.maxLevel, top), need = Math.min(h.raid ? 4 : min > 55 ? 4 : 5, big), fit2 = o => o.bot && o.team === h.team && alive(o) && !o.dock && o.level >= need && o.shield > .6 * o.arm.full && dares(o); if (r) {
        for (const o of r.with) if (o.team !== h.team || o.out) r.with.delete(o); const S = [...r.with].filter(alive), stop = lost => { h.raid = null; h.lost = lost ? (h.lost || 0) + 1 : 0; h.calm = M.tick + TICK * (lost ? (100 + 80 * rnd()) * (1 - .5 * late()) : 40 + 40 * rnd()); if (lost) told(h, 'Your team falls back'); };
        if (!r.target.alive) return stop(false); if (!S.length || M.tick > r.until) return stop(true); if (!r.at.alive) { r.at = weakest(r.target, r.at); r.until = Math.max(r.until, M.tick + 90 * TICK); }       // (a part is gone: go on)
        if (!r.go) {
          const a = Math.atan2(d1(h.y - r.target.y), d1(h.x - r.target.x)), l = 65 + 2 * r.target.k * r.target.size; r.x = r.target.x + l * Math.cos(a); r.y = r.target.y + l * Math.sin(a);
          if (M.tick - h.hit < 3 * TICK && sum(nearTo(h, 80, h.team), force) < .8 * sum(M.ships.filter(o => o.team !== h.team && open(o) && far(o.s, h) < 80), force)) return stop(false);       // the own station needs them more
          if (S.filter(o => far(o.s, r) < 35).length >= .7 * r.with.size || M.tick > r.since + 100 * TICK) { r.go = true; r.until = M.tick + (150 + 90 * late()) * TICK; told(h, 'Your team attacks the {0} station', TEAMS[r.target.team]); } return;
        }
        const here = S.filter(o => far(o.s, r.target) < 120), against = sum(nearTo(r.target, 100, r.target.team), force), left = sum(r.target.modules.filter(m => m.type !== 'structure'), m => (m.alive ? m.shield / m.full : 0)); for (const o of M.ships) if (fit2(o) && !r.with.has(o) && (o.role !== 'miner' || left < 1.5)) r.with.add(o);       // those who come back join again, near the end everyone
        if (M.tick > r.since + 60 * TICK && sum(here, force) < .4 * (1 - .75 * late()) * against && left > .8) stop(true); return;
      }
      if (h.calm === undefined) h.calm = 0; if (M.tick < h.calm) return; h.calm = M.tick + 5 * TICK; const S = M.ships.filter(o => fit2(o) && (o.role !== 'miner' || min > 25)); if (S.length < Math.max(1, .3 * all)) return; const c = chance(h, S); if (!c || c.v < c.need) return;
      attack(h, c.q, S); const first = S.find(o => alive(o)); if (first) say(first, 'A');
    }
    function attack(h, q, S) { h.raid = { target: q, at: weakest(q, null), since: M.tick, x: h.x, y: h.y, go: false, until: M.tick + 240 * TICK, with: new Set(S) }; told(h, 'Your team gathers to attack the {0} station', TEAMS[q.team]); }
    const weakest = (h, from) => h.modules.filter(m => m.alive && m.type !== 'structure').sort((a, b) => (from ? Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y) : a.shield / a.full - b.shield / b.full || a.id - b.id))[0] || h.modules[0];

    /* ----- who plays ----- */
    if (mod && !walls) {                                         // the other modes of the game (arcade.js)
      Z = M.mod = Y.play(set.mode, M, { set, by, rnd, news, wear: (o, code) => wear(o, code, maxed(code)), spawn, die: (o, k) => die(o, k), clear, item, alien, work: o => o.gems < o.cargo && gather(o), spend, first });
      const n = Z.teams ? 0 : null; if (player) M.me = join('You', n, false); for (let i = 0; i < set.bots; i++) join(NAMES[Math.floor(rnd() * NAMES.length)], n, true, i % 2 ? 'miner' : 'fighter');
      M.best = () => ({}); M.table = () => Z.order(); M.choose = (o, i) => Z.choose(o, i); return M;
    }
    if (mod) {
      Z = M.mod = X.play(set.mode, M, { set, plan: script, by, rnd, news, terrain, nav: () => net, wear: (o, code, keep) => wear(o, code, maxed(code), keep), spawn, die: (o, k) => die(o, k), same: (a, b) => kits.set(a, kit(by.get(b))), mingle, launch: o => { const w = W.make('missile', o.s, M.tick); w.o = o; M.arms.push(w); } });
      const n = Z.teams ? 2 : 0; if (player) M.me = join('You', n ? 0 : null, false); for (let i = 0; i < set.bots; i++) join(NAMES[Math.floor(rnd() * NAMES.length)], n ? (i + (player ? 1 : 0)) % n : null, true);
      M.best = () => ({}); M.table = () => (Z.order ? Z.order() : M.ships.slice().sort((a, b) => b.score - a.score || b.kills - a.kills)); M.choose = (o, i) => Z.choose(o, i); return M;
    }
    const T = set.teams; if (player) M.me = join('You', T ? 0 : null, false);
    for (let i = 0; i < set.bots; i++) join(/* as in the game, several ships may have the same name */ NAMES[Math.floor(rnd() * NAMES.length)], T ? (i + (player ? 1 : 0)) % T : null, true, team ? CREW[(Math.floor((i + (player ? 1 : 0)) / T) - (player && (i + 1) % T === 0 ? 1 : 0)) % CREW.length] : i % 2 ? 'miner' : 'fighter');
    // the best of a team in three things, as the game marks them: destroyed ships, gems for the station, healing
    M.best = t => { const top = f => { let b = null; for (const o of M.ships) if (o.team === t && f(o) >= 1 && (!b || f(o) > f(b))) b = o; return b; }; return { killer: top(o => o.kills), giver: top(o => o.given), healer: top(o => o.healed) }; };
    M.table = () => M.ships.slice().sort((a, b) => a.out - b.out || b.score - a.score);
    return M;
  }
  return { STATS, ranking, DARE, thin, HUES, TEAMS, NAMES, ROLES, STORE, PODS, TALK, RIP: 5 * 60, LIMITS, limit, MODULES, WIDE, PLAIN, GATE, SAFE, DOCK, has, settings, exported, MATERIALS, BEAMS, series, fit, layout, strength, scaleOf, create };
});
