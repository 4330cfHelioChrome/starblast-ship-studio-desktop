// The matches on the page: the window with the settings, the picture, the radar, the figures and the steering. The game itself is in match.js (MatchCore), the ships come from sets.js or from the open series.
// The parts of a station look like those of the game: their models are read live from the text of its page and never stored here; without a connection plain shapes stand in.
// StationCore finds them in that text and has no page in it, so it can be tested on its own.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StationCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // The code that makes the parts of a station, as a program that returns [{ type, hook, models: [three variants] }]. It is run away from the page, in the worker that also runs pasted ship code.
  function program(text) {
    const from = text.indexOf('STATION_MODULES=new this.StationModules)'), to = text.indexOf('this.StationModel=class', from); if (from < 0 || to < 0) throw new Error('the stations are not in the page');
    const code = text.slice(from + 'STATION_MODULES=new this.StationModules)'.length, to).replace(/[,;\s]+$/, ''), kinds = [...new Set([...code.matchAll(/new ([\w$]+)\(\w+\)/g)].map(m => m[1]))];       // (their chance comes from a class whose name changes with every version)
    if (!code.startsWith('.add(')) throw new Error('the stations look different now');
    return `class Chance { constructor(s) { this.v = (Math.abs(s) * 7919 + 13) % 2147483647; } next() { this.v = (this.v * 16807) % 2147483647; return this.v / 2147483647; } }
      const make = function (s) { const c = new Chance(s); return new Proxy({}, { get: (o, k) => k === 'next' ? () => c.next() : n => Math.floor(c.next() * n) }); }${kinds.map(k => `, ${k} = make`).join('')};
      const __range__ = (a, b, up) => Array.from({ length: Math.abs(b - a) + (up ? 1 : 0) }, (_, i) => a + (b < a ? -i : i));
      const list = [], STATION_MODULES = { add(m) { list.push(m); return STATION_MODULES; } }; (STATION_MODULES)${code};
      return list.map(m => ({ type: m.type, hook: m.hook || 'N', models: [1, 2, 3].map(k => { const o = m.generate(k * 37); for (const p of ['bodies', 'tori', 'wings']) if (o[p]) o[p] = Object.assign({}, o[p]); return o; }) }));`;       // (some keep their parts as names on a list, which would be lost on the way back)
  }
  // plain shapes of our own
  const z = n => new Array(n).fill(0), tube = (y, w, texture, angle = 0) => ({ section_segments: 12, angle, offset: { x: 0, y: 0, z: 0 }, position: { x: z(y.length), y, z: z(y.length) }, width: w, height: w, texture });
  const arm = angle => tube([-130, -120, -40, 0], [0, 14, 16, 30], [4, 10, 3], angle), hub = tube([-45, -40, 40, 45], [0, 40, 40, 0], [4, 10, 4]);
  const plain = {
    deposit: [{ type: 'deposit', bodies: { hook: arm(0), main: { ...tube([-90, -80, 80, 90], [0, 92, 92, 0], [4, 10, 63]), height: [0, 30, 30, 0] } } }], spawning: [{ type: 'spawning', bodies: { hook: arm(0), main: { ...tube([-80, -70, 70, 80], [20, 80, 60, 0], [3, 11, 63]), height: [10, 30, 30, 0] } } }],
    N: [{ bodies: { hub, a: arm(0) } }], NS: [{ bodies: { hub, a: arm(0), c: arm(180) } }], NE: [{ bodies: { hub, a: arm(0), b: arm(-90) } }], NES: [{ bodies: { hub, a: arm(0), b: arm(-90), c: arm(180) } }], NESW: [{ bodies: { hub, a: arm(0), b: arm(-90), c: arm(180), d: arm(90) } }],
  };
  // [{ type, hook, models }] -> the variants for every shape, as in plain
  function sort(list) { const out = {}; for (const m of list) { const k = m.type === 'structure' ? m.hook : m.type; (out[k] = out[k] || []).push(...m.models); } for (const k in plain) if (!out[k] || !out[k].length) throw new Error('no part for ' + k); return out; }
  // a battery on a track of SRC, a shape of our own: a green cell with steel caps, a pole, two rings that shine and a white flash on its upper side
  const flash = (y, x, w) => ({ section_segments: [45, 135, 225, 315], offset: { x: 0, y: 0, z: 33 }, position: { x, y, z: z(y.length) }, width: w, height: y.map(() => 5), texture: [63], color: '#f2ffe9', glow: '#f2ffe9' });
  const can = (name, GREEN, body) => ({ name, size: 1.9, bodies: {
    cell: { ...tube([-56, -56, 56, 56], [0, 31, 31, 0], [4, 4, 4]), color: body }, front: tube([-64, -62, -46, -46], [0, 32, 35, 0], [1, 1, 1]), back: tube([46, 46, 62, 64], [0, 35, 32, 0], [1, 1, 1]), pole: tube([-76, -75, -60], [0, 15, 15], [1, 1]),
    ringA: { ...tube([-44, -44, -37, -37], [0, 34, 34, 0], [63, 63, 63]), color: GREEN, glow: GREEN }, ringB: { ...tube([37, 37, 44, 44], [0, 34, 34, 0], [63, 63, 63]), color: GREEN, glow: GREEN },
    flashA: flash([-32, -31, 4, 5], [12, 12, -5, -5], [0, 3, 16, 0]), flashB: flash([-5, -4, 31, 32], [5, 5, -12, -12], [0, 16, 3, 0]) } }), battery = can('Battery', '#3dff7c', '#1f8f4a'), full = can('Shield', '#4fb4ff', '#1d5fa8'), cell = type => (type === 'shield' ? full : battery);       // the supplies of a Battle Royale: the same cell, blue for the shield
  return { program, plain, sort, battery, cell };
});

if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioMatch = (() => {
  const C = window.FlightCore, G = window.GemCore, W = window.ArmsCore, K = window.MatchCore, X = window.ModeCore, R = window.ArcadeCore, GC = window.GameCore, S0 = window.ModCore, S1 = window.StudioSigns, { FONT, art, draw2, stone, shade, canvas, field, blip, here } = S1, TICK = C.TICK, $ = id => document.getElementById(id), fill = (t, ...v) => t.replace(/\{(\d)\}/g, (m, i) => v[i]);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const raw = (tag, cls, text) => { const e = el(tag, cls, text); e.dataset.noi18n = ''; return e; };                // names are not translated
  const KEY = 'ship-studio:match', mmss = t => { const s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, hsl = (h, s = 100, l = 68) => `hsl(${h} ${s}% ${l}%)`;
  let script = null, viewer = null, run = null, own = () => null, getShip = () => null, front = () => {}, M = null, V = null, hud = null, H = {}, last = null, kits = new Map();        // M: the match; V: the view of it; hud, H: its page parts; last: how the match was started; kits: the models of the aliens by type

  /* ----- the settings window ----- */
  // [setting, label, explanation, kind]: x: a factor, n: a number, p: a share, else the texts of a list
  const FIELDS = [
    ['Players and map', [['teams', 'Teams', 'How many teams play. 0 in Survival: everyone for themselves', 'n'], ['bots', 'Bots', 'Ships that the computer flies, spread over all teams', 'n'], ['map', 'Map size', 'Squares of 10 units along each side. The map has no edge: what leaves it on one side comes back on the other', 'n'], ['pattern', 'Map pattern', 'The number of the asteroid field: the same number gives the same field', 'n'],
      ['lives', 'Lives', 'Destroyed as often as this, a ship falls back to the one before it; in an invasion it is out', 'n'], ['maxLevel', 'Highest tier', 'Ships cannot be upgraded beyond this tier', 'n'], ['finalTime', 'Last phase after (min)', 'Then everyone has one life, nobody comes back, and gravity bends the way of every ship', 'n'], ['finalLevel', 'Last phase at tier', 'It also starts when a ship reaches this tier; 8 = never', 'n']]],
    ['Factors', [['crystal', 'Gems', 'How many gems an asteroid holds', 'x'], ['rocks', 'Asteroid strength', 'How much an asteroid can take', 'x'], ['speed', 'Ship speed', '1.2 in Team and Survival games', 'x'], ['friction', 'Friction', 'How quickly a ship loses its speed; 0 = it glides on', 'x'], ['damage', 'Damage', 'Of shots, weapons and collisions between ships', 'x'], ['shieldRegen', 'Shield regeneration', '', 'x'], ['energyRegen', 'Energy regeneration', '', 'x'],
      ['statCost', 'Cost of a stat upgrade', '1 = five gems for every tier of the ship', 'x'], ['shipCost', 'Cost of the next ship', 'It is also the size of the cargo: 1 = 20 × tier × tier gems', 'x']]],
    ['Stations', [['stationSize', 'Size', 'How many depots, spawn modules and structure parts a station has', ['Small', 'Average', 'Big', 'Huge']], ['stationCapacity', 'Upgrade cost', '1 = 800 gems for level 2, and twice as many for every further level', 'x'], ['stationShield', 'Shield', 'How much every part of a station can take', 'x'], ['stationRegen', 'Shield regeneration', '', 'x'], ['stationRepair', 'Repair cost', 'Gems that bring a destroyed part back, as a share of the upgrade cost', 'p']]],
  ];
  FIELDS[0][1].push(['captain', 'Your ship', 'Who flies the mothership of your team', ['A normal ship', 'The mothership']], ['tier', 'Tier of the ships', 'Random: it is drawn for every game', v => (v ? String(v) : 'Random')]);
  FIELDS.splice(1, 0, ['Rules of the mode', [['points', 'Points to win', 'Destroyed ships in Rumble, flags in Capture the Flag; in a Deathmatch your target counts twice', 'n'], ['rounds', 'Rounds to win', '', 'n'], ['minutes', 'Time (min)', 'Of the game, or of every round', 'n'], ['duel', 'Time of a duel (min)', '', 'n'], ['arena', 'Size of the arenas', 'Squares of 10 units from the middle to the edge', 'n'], ['laps', 'Laps', '', 'n'], ['races', 'Races', 'Each on another track', 'n'], ['qualify', 'Qualification (s)', '0 = the race starts at once', 'n'],
    ['stats', 'Stats of your ships', 'The ships of the mod have a dash and no guns; most other ships cannot dash', ['Their own', 'Those of the mod']], ['mother', 'Shield of the motherships', '', 'n'], ['ability', 'Recharge of the abilities (s)', '', 'n'], ['friendly', 'Friendly fire', 'Shots also hit the ships of the own team', v => (v ? 'On' : 'Off')]]]);
  FIELDS[1][1].push(['waves', 'Waves', 'How many waves of aliens come', 'n'], ['foes', 'Strength of the aliens', 'Their shield and their damage', 'x'], ['warmup', 'Warm-up (s)', 'The time to choose a ship, before the one life begins', 'n'], ['sun', 'Field of the sun after (min)', 'Then it grows from the middle and pushes the ships together', 'n'], ['supply', 'Supplies', 'How many zones with shields, energy and weapons there are', 'x']);
  FIELDS.push(['Look of the bots', [['looks', 'Random materials', 'One bot in 7 to 15 has the ECP: a material of its own, and it plays better. Off: all of them are of Zinc', 'check'], ['beams', 'Random laser shapes', 'One bot in 7 to 15 has the ECP: a laser shape of its own, and it plays better. Off: all of them fire single lasers', 'check']]]);
  const ARCADE = GC.MODES.filter(m => R.is(m.id)), NAME = id => (GC.MODES.find(m => m.id === id) || S0.MODES.find(m => m.id === id)).name.replace(/ \(.*/, '');
  const MODS = S0.MODES.map(m => [m.id, m.id === 'sdc' || m.id === 'src' ? m.id.toUpperCase() : m.name.replace(/ \(.*/, ''), m.name]), modOf = id => S0.MODES.find(m => m.id === id), texts = new Map(), none = () => ({ set: '', cls: '', start: 0 });
  const textOf = async id => { if (!texts.has(id)) texts.set(id, await script(modOf(id).file)); return texts.get(id); };
  // choices: which ships, for Team and Survival together ('main') and for every mod. In a mod every place has a ship: picks, as ModCore.fillIn gives them; game: { id, text, plan, places, ships, picks } of the mod that is shown
  let dlg = null, D = null, mode = 'team', values = { team: {}, survival: {}, ...Object.fromEntries(ARCADE.map(m => [m.id, {}])) }, choices = {}, choice = none(), ready = null, asked = 0, game = null;        // ready: the ships of the chosen series, as MatchCore.series
  const keepAll = () => { try { localStorage.setItem(KEY, JSON.stringify({ mode, values, choice: choices.main, choices })); } catch (e) {} }, choose = c => { const k = X.is(mode) ? mode : 'main'; if (c) choices[k] = c; choice = choices[k] = choices[k] || none(); };
  function recall() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) { mode = o.mode === 'survival' || X.is(o.mode) || R.is(o.mode) ? o.mode : 'team'; for (const [k] of [['team'], ['survival'], ...ARCADE.map(m => [m.id]), ...MODS]) values[k] = { ...(o.values || {})[k] }; choices = { main: { ...none(), ...o.choice }, ...o.choices }; } } catch (e) {} for (const [k] of MODS) values[k] = values[k] || {}; choose(); }
  const show = (kind, v) => (typeof kind === 'function' ? kind(v) : Array.isArray(kind) ? kind[v - 1] : kind === 'x' ? '×' + v : kind === 'p' ? Math.round(100 * v) + ' %' : String(v));
  const ABOUT3 = { deathmatch: 'Short rounds without upgrades: everyone flies one of a few ships, fully upgraded, and hunts a target of their own. Names and colors are hidden.', battleroyale: 'One life, and nothing fills up by itself: shields, energy and weapons lie in the yellow zones on the radar. The last ship wins.', invasion: 'All ships together against waves of aliens. Gems are finite, and every wave is stronger than the one before.' };
  const D0 = {}, ABOUT = 'A game like Team or Survival in Starblast.io, against ships that the computer flies. Ships of existing series are read live from the scripts of their authors and belong to them.', ABOUT2 = 'The rules of a game mod with your ships, against ships that the computer flies. Maps, tracks and the ships of the mod are read live from its authors and belong to them.';
  function window1() {
    if (dlg) return; dlg = el('dialog', 'codedlg matchdlg'); dlg.setAttribute('aria-labelledby', 'matchTitle'); const head = el('div', 'dhead'), h = el('h2', '', 'Match'), x = el('button', 'dclose', '×'); h.id = 'matchTitle'; x.setAttribute('aria-label', 'Close'); x.onclick = () => dlg.close(); head.append(h, x);
    const note = D0.note = el('p', 'dnote');
    const top = el('div', 'mtop'), seg = el('span', 'seg'), lab = (t, e) => { const l = el('label'); l.append(el('span', '', t), e); top.append(l); return l; }; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Mode'); D = { modes: {}, rows: {}, groups: [] };
    for (const [k, t] of [['team', 'Team'], ['survival', 'Survival'], ...ARCADE.map(m => [m.id, m.name])]) { const b = el('button', '', t); b.onclick = () => turnTo(k); D.modes[k] = b; seg.append(b); } for (const [k, t, long] of MODS) { const b = raw('button', '', t); b.title = long; b.onclick = () => turnTo(k); D.modes[k] = b; seg.append(b); } seg.classList.add('mmodes'); top.append(seg);
    D.set = el('select'); lab('Ship series', D.set); D.set.onchange = () => { choose({ ...none(), set: D.set.value }); keepAll(); classes(); fetchSet(); };
    D.cls = el('select'); D.clsRow = lab('Class', D.cls); D.cls.onchange = () => { choice.cls = D.cls.value; choice.start = 0; choice.picks = null; keepAll(); fetchSet(); };
    D.start = el('select'); D.start.dataset.noi18n = ''; D.startRow = lab('First ship', D.start); D.start.onchange = () => { choice.start = +D.start.value; keepAll(); };
    D.field = el('select'); D.fieldRow = lab('Map', D.field); D.field.onchange = () => { values[mode].field = +D.field.value; keepAll(); };
    D.skill = el('select'); for (const [k, t] of [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]) D.skill.add(new Option(t, k)); lab('Bots play', D.skill); D.skill.onchange = () => { values[mode].skill = D.skill.value; keepAll(); };
    const body = el('div', 'mbody'); for (const [title, list] of FIELDS) {
      const f = el('fieldset'), rows = []; f.append(el('legend', '', title));
      for (const [key, name, tip, kind] of list) {
        if (kind === 'check') { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; l.title = tip; l.append(i, ' ', el('span', '', name)); i.onchange = () => { values[mode][key] = +i.checked; keepAll(); }; f.append(l); D.rows[key] = { l, i, kind }; rows.push(key); continue; }
        const l = el('label', 'mrow'), t = el('span', '', name), i = el('input'), o = el('output'); if (tip) l.title = tip; i.type = key === 'pattern' ? 'number' : 'range'; if (key === 'pattern') { o.hidden = true; l.classList.add('wide'); }
        i.oninput = () => { const v = K.settings(mode, { ...values[mode], [key]: i.value })[key]; values[mode][key] = v; o.textContent = show(kind, v); keepAll(); }; if (key === 'pattern') i.onchange = () => { i.value = values[mode].pattern; };
        l.append(t, i, o); f.append(l); D.rows[key] = { l, i, o, kind }; rows.push(key);
        if (key === 'pattern') { const r = el('button', 'dbtn ghost', 'Random'); r.onclick = e => { e.preventDefault(); values[mode].pattern = 1 + Math.floor(Math.random() * 9999); keepAll(); draw(); }; l.append(r); }
      }
      if (title === 'Stations') { const l = el('label', 'chk'); D.heal = el('input'); D.heal.type = 'checkbox'; l.title = 'In the depot a ship can switch its guns to healing: its shots then repair friends and the station'; l.append(D.heal, ' ', el('span', '', 'Healing')); D.heal.onchange = () => { values[mode].healing = D.heal.checked; keepAll(); }; f.append(l); }
      D.groups.push([f, rows]); body.append(f);
    }
    D.places = el('fieldset', 'mplaces'); D.slots = el('div', 'gmrows'); D.who = el('p', 'dim'); D.places.append(el('legend', '', 'Ships at the places of the mod'), D.slots, D.who); body.prepend(D.places);
    const foot = el('div', 'dfoot'); D.say = el('span', 'dim'); D.say.setAttribute('role', 'status'); const reset = el('button', 'dbtn ghost', 'Standard values'); reset.onclick = () => { values[mode] = {}; keepAll(); draw(); }; D.go = el('button', 'dbtn', 'Start'); D.go.onclick = () => go(); D.look = el('button', 'dbtn ghost', 'Watch bots'); D.look.title = 'Only ships of the computer play, and you watch'; D.look.onclick = () => go(true); D.out = el('button', 'dbtn ghost', 'Export as a mod…'); D.out.title = 'The code of this mode with these ships and settings, for starblast.io'; D.out.onclick = exported; const two = el('span', 'mgo'); two.append(reset, D.out, D.look, D.go); foot.append(D.say, two);
    dlg.append(head, note, top, body, foot); document.body.append(dlg);
  }
  function draw() {
    const s = K.settings(mode, values[mode]); for (const k in D.modes) D.modes[k].setAttribute('aria-pressed', String(k === mode)); D.skill.value = s.skill; D.heal.checked = s.healing;
    for (const k in D.rows) { const r = D.rows[k], L = K.limit(k, mode); r.l.hidden = !L; if (!L) continue; if (r.kind === 'check') { r.i.checked = !!s[k]; continue; } [r.i.min, r.i.max, r.i.step] = L; if (k === 'teams') r.i.min = mode === 'team' ? 2 : 0; r.i.value = s[k]; r.o.textContent = show(r.kind, s[k]); }
    for (const [f, rows] of D.groups) f.hidden = !rows.some(k => K.has(k, mode)); const mod = X.is(mode); D0.note.textContent = mod ? ABOUT2 : ABOUT3[mode] || ABOUT; D.startRow.hidden = mod || ['deathmatch', 'battleroyale'].includes(mode); D.places.hidden = !mod || !game || game.id !== mode; D.fieldRow.hidden = D.places.hidden || game.plan.fields.length < 2; if (!D.fieldRow.hidden) fieldList(s.field);
  }
  function turnTo(k) { mode = k; choose(); if (!game || game.id !== k) game = null; draw(); keepAll(); listed(); fetchSet(); }
  const nameless = (text, v) => { const o = new Option(text, v); o.dataset.noi18n = ''; return o; };
  function fieldList(v) { D.fieldRow.firstChild.textContent = mode === 'src' ? 'Track' : 'Map'; D.field.replaceChildren(new Option('Random', 0), ...game.plan.fields.map((f, i) => nameless(mode === 'src' ? f.name : `${f.name} (${f.by})`, i + 1))); D.field.value = v <= game.plan.fields.length ? v : 0; }
  // One row for every ship of the mod: it stays, the place is left empty (where the mod allows it), or another ship takes it
  function slots() {
    const { places, ships, picks, id } = game, many = new Set(places.map(q => q.tier)).size > 1, out = []; let tier = 0; D.who.textContent = fill('Mod by {0}. The ships of a series belong to their authors.', modOf(id).by);
    for (const p of places) {
      if (many && p.tier !== tier) { tier = p.tier; out.push(el('h4', '', fill('Tier {0}', tier))); } const r = el('label', 'gmslot'), s = el('select'); r.append(raw('span', 'srcode', String(p.code)), raw('span', 'gmname', p.name), s); s.setAttribute('aria-label', p.code + ' ' + p.name);
      s.append(new Option('The ship of the mod', '')); if (modOf(id).out) s.append(new Option('Leave empty', 'out')); ships.forEach((q, i) => s.append(nameless(`T${q.level} · ${q.name}`, String(i)))); s.value = picks[p.code] === null ? '' : String(picks[p.code]); s.onchange = () => { picks[p.code] = s.value === '' ? null : s.value === 'out' ? 'out' : +s.value; choice.picks = { n: ships.length, of: { ...picks } }; keepAll(); }; out.push(r);
    }
    D.slots.replaceChildren(...out);
  }
  const able = on => { for (const b of [D.go, D.look, D.out]) b.disabled = !on; };
  // the window that makes a complete mod, with the ships of this match and every setting that the game has an option for
  function exported() {
    const mod = X.is(mode), s = K.settings(mode, values[mode]), names = Object.fromEntries(FIELDS.flatMap(q => q[1]).map(q => [q[0], q[1]])), o = mod ? { set: {}, left: [] } : K.exported(s, !D.startRow.hidden && D.start.selectedIndex > 0 ? D.start.value : ''), tr = t => (window.I18n ? I18n.tr(t) : t); dlg.close();
    StudioMods.open(choice.set, mode, { set: o.set, sets, cls: choice.cls, picks: mod && game ? { ...game.picks } : null, note: mod ? 'The mod keeps its own rules: the settings of the match are not in the script.' : o.left.length ? fill(tr('The game has no option for: {0}'), o.left.map(k => tr(names[k])).join(', ')) : '' });
  }
  const aliens = () => Promise.all(R.BREEDS.map(t => StudioAliens.load(t).then(k => kits.set(t, k))));
  async function go(look = false) {                                         // the ships of a mod are put together when the match starts: those that it only names come from the game's own list
    if (!ready) return; const g = game, id = mode; if (id === 'invasion') {
      able(false); D.say.textContent = 'Loading the aliens…'; await aliens(); able(true); D.say.textContent = ''; if (mode !== id || !dlg.open || !ready) return;
    }
    if (!X.is(mode)) { dlg.close(); start(null, look); return; } able(false);
    try {
      const have = new Set(S0.literals(g.text).map(l => l.code)), plain = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, ''); let more = []; if (g.places.some(p => g.picks[p.code] === null && !have.has(p.code))) { D.say.textContent = 'Loading the ships…'; more = (await StudioSets.load('vanilla')).ships; if (mode !== id || !dlg.open) return; }
      const reach = s => { const m = ShipModel.build(s); return m.unit * m.vertices.reduce((v, p) => Math.max(v, Math.hypot(p[0], p[1])), 0); };
      const L = X.fleet(id, g.text, g.picks, g.ships, { stats: K.settings(id, values[id]).stats === 2 ? 'mod' : 'own', reach, lost: n => (more.find(s => plain(s.name) === plain(n)) || {}).ship }); ready = K.series(L); D.say.textContent = ''; dlg.close(); start(g.plan, look);
    } catch (e) { D.say.textContent = 'The match could not be started: ' + e.message; } finally { able(true); }
  }
  let sets = null;
  function listed() {                                           // the list of the series: the open one, the ship of the editor, and those of the game and its mods
      const t = own(), L = []; if (X.is(mode)) L.push(['mod', 'The ships of the mod']); if (t && t.ships.length) L.push(['own', fill('Your series: {0}', t.name)]); for (const s of sets || []) L.push([s.id, `${s.name} (${s.count})`]); L.push(['one', 'Only the ship in the editor']);
      D.set.replaceChildren(...L.map(([v, name]) => { const o = new Option(name, v); if (v !== 'own' && v !== 'one' && v !== 'mod') o.dataset.noi18n = ''; return o; })); if (!L.some(q => q[0] === choice.set)) { const first = X.is(mode) && L[1][0] === 'own' ? 'own' : L[0][0]; if (sets || !choice.set || first === 'own') choose({ ...none(), set: sets || first !== 'one' ? first : '' }); } D.set.value = L.some(q => q[0] === choice.set) ? choice.set : L[0][0]; classes();
  }
  async function sources() {
    listed(); if (sets) return; D.say.textContent = 'Loading the list of series…'; try { sets = await StudioSets.list(); listed(); D.say.textContent = ''; } catch (e) { D.say.textContent = 'Could not load the list: ' + e.message; if (!choice.set) choice.set = D.set.value; }
  }
  function classes() { const s = (sets || []).find(q => q.id === choice.set), L = s ? s.classes : []; D.clsRow.hidden = !L.length; D.cls.replaceChildren(new Option('All classes', ''), ...L.map(c => { const o = new Option(c, c); o.dataset.noi18n = ''; return o; })); D.cls.value = L.includes(choice.cls) ? choice.cls : ''; }
  async function fetchSet() {
    const my = ++asked, mod = X.is(mode) ? mode : null; ready = null; able(false); D.start.replaceChildren(); const id = choice.set; let r = null, note = '', text = '';
    try {
      if (mod) { D.say.textContent = 'Loading the mod…'; try { text = await textOf(mod); } catch (e) { if (my === asked) D.say.textContent = 'Could not load the mod: ' + e.message; return; } if (my !== asked) return; }
      if (id === 'mod') r = []; else if (id === 'one') { const s = getShip(); if (!s) throw new Error('there is no ship'); const level = Math.max(1, Math.min(7, Math.round(s.level) || 1)); r = [{ code: 100 * level + 1, name: s.name || 'Ship', ship: s, next: [] }]; }
      else if (id === 'own') { const t = own(); if (!t) throw new Error('no series is open'); const code = new Map(t.ships.map(s => [s.id, s.code])); r = t.ships.map(s => ({ code: s.code, name: s.name, ship: s.ship || getShip(), next: s.next.map(i => code.get(i)).filter(Boolean) })); }
      else { D.say.textContent = 'Loading the ships…'; const q = await StudioSets.load(id, choice.cls, (n, all) => { if (my === asked) D.say.textContent = fill('Loading the ships… {0} of {1}', n, all); }); r = q.ships; if (q.failed.length) note = fill('Not readable: {0}', q.failed.slice(0, 6).join(', ') + (q.failed.length > 6 ? ' …' : '')); }
      if (my !== asked) return; if (mod) {
        const places = S0.slots(mod, text), old = choice.picks, usable = r.filter(s => mod === 'src' || C.stat(((s.ship.specs || {}).ship || {}).speed, 1) > 0), ships = usable.map(s => ({ name: s.name, level: Math.floor(s.code / 100), ship: s.ship })), fits = v => v === null || v === 'out' && modOf(mod).out || Number.isInteger(v) && v >= 0 && v < ships.length; if (id !== 'mod' && !ships.length) throw new Error('no ship has the stats to fly');
        const picks = S0.fillIn(mod, places, ships); if (old && old.n === ships.length) for (const p of places) if (old.of && fits(old.of[p.code])) picks[p.code] = old.of[p.code]; game = { id: mod, text, plan: X.read(mod, text), places, ships, picks }; ready = true; slots(); draw(); able(true); D.say.textContent = note || fill('Ships: {0}', ships.length || places.length); return;
      }
      const L = K.series(r).filter(s => C.stat(((s.ship.specs || {}).ship || {}).speed, 1) > 0); if (!L.length) throw new Error('no ship has the stats to fly'); if (my !== asked) return;
      ready = L; D.start.replaceChildren(...L.map(s => new Option(`T${s.level} · ${s.name}`, s.code))); D.start.value = L.some(s => s.code === choice.start) ? choice.start : L[0].code; choice.start = +D.start.value; able(true); D.say.textContent = note || fill('Ships: {0}', L.length);
    } catch (e) { if (my === asked) D.say.textContent = 'Could not load the series: ' + e.message; }
  }
  async function open() {
    if (!viewer.webgl) { viewer.toast('A match needs WebGL, which this browser does not offer'); return; } if (window.StudioFlight && StudioFlight.active()) return;
    window1(); draw(); if (!dlg.open) dlg.showModal(); await sources(); fetchSet();
  }

  /* ----- the models of the stations ----- */
  let parts = null, askedParts = null; const boulders = [];
  const build = (list, key) => list.map(o => ShipModel.build({ name: key, bodies: o.bodies, wings: o.wings, tori: o.tori, size: .5 })), all = o => { const out = {}; for (const k in StationCore.plain) { out[k] = build(o[k], k); if (out[k].some(m => !m.faces.length)) throw new Error('empty model'); } return out; };
  function loadParts() {
    if (!parts) parts = all(StationCore.plain); if (!askedParts) askedParts = StudioPods.page().then(t => run(StationCore.program(t))).then(L => { const p = all(StationCore.sort(L)); for (const k in parts) parts[k].forEach(viewer.dropMesh); parts = p; return true; }).catch(() => { askedParts = null; return false; }); return askedParts;
  }
  const partOf = m => { const L = parts[m.type === 'structure' ? m.shape : m.type]; return L[m.look % L.length]; };

  const outlines = new WeakMap();                               // what stops ships and shots: the outlines of the same models

  /* ----- a match ----- */
  const small = () => H.root.classList.contains('small');
  function start(plan1 = null, look = false) {
    front(); if (window.Workspace && $('fireBtn').getAttribute('aria-pressed') === 'true') $('fireBtn').click(); if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1)); last = { mode, set: { ...values[mode], start: choice.start }, ships: ready, plan: plan1, look }; begin();
  }
  function begin() {
    if (M) cease(); page(); const set = K.settings(last.mode, last.set); if (last.look) { set.bots = Math.max(2, set.bots); set.captain = 1; }
    try { M = K.create({ set, plan: last.plan, ships: last.ships, player: !last.look, breed: t => { const k = kits.get(t); return { hull: k ? k.hull : C.outline(AlienCore.plain(AlienCore.WIDE[t] || 6)), kit: k || null }; }, build: s => ShipModel.build(s), hull: m => { const p = partOf(m); let r = outlines.get(p); if (!r) outlines.set(p, r = C.outline(p).radii); return r; } }); } catch (e) { viewer.toast('The match could not be started: ' + e.message); return; }
    M.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const s = (M.me || M.table()[0]).s;
    V = { rest: 0, mix: 1, last: 0, hud: -1e9, cam: { x: s.x, y: s.y, pace: 0, zoom: 1 }, was: null, at: null, turn: 0, buttons: 0, roll: 0, stick: null, touch: null, tap: false, paused: false, news: [], watch: null, done: false, rank: new Map(), page: 0, map: null, used: new Set(), auto: true, drawn: M.drawn, picking: false, rate: 1 }; H.mapName.textContent = ''; H.news.replaceChildren(); hud.classList.toggle('modded', fixed()); H.state.hidden = !M.mod; hud.classList.toggle('lively', !!M.mod && !!M.mod.grow); H.swap.hidden = !['rumble', 'ctf', 'sdc', 'src', 'dtm'].includes(set.mode); H.reset.hidden = set.mode !== 'src'; H.talk.hidden = !M.me; FC.reset(); looks();
    if (set.mode === 'team') loadParts().then(real => { if (!real && M) say('The station models could not be read from the game: plain shapes stand in'); }); if (['team', 'dtm', 'invasion', 'battleroyale'].includes(set.mode)) armModels();
    document.body.classList.add('flying', 'flywide', 'matching'); hud.hidden = false; $('matchBtn').setAttribute('aria-pressed', 'true'); viewer.setStage(true); chart(); fit(); dispatchEvent(new Event('resize')); overlay(''); H.dock.hidden = true; chat(false); words(); H.shop.hidden = set.mode !== 'survival' || !M.me; H.swap.hidden = H.swap.hidden || !M.me; H.reset.hidden = H.reset.hidden || !M.me; H.stats.classList.remove('open'); viewer.canvas.focus({ preventScroll: true });
    if (!M.me) say(TOUCH.matches ? 'You watch: touch a ship to follow it' : 'You watch: click a ship or use the arrow keys to follow another one'); else if (set.mode === 'invasion') say('Dig for gems, upgrade your ship and hold out against the aliens together'); else if (!M.mod) say(set.mode === 'team' ? 'Dig for gems, bring them to the depot of your station and destroy the stations of the other teams' : 'Dig for gems, upgrade your ship and be the last one'); V.raf = requestAnimationFrame(frame);
  }
  function cease() { if (!M) return; cancelAnimationFrame(V.raf); V.used.forEach(viewer.dropMesh); M = null; V = null; }
  function stop() {
    if (!M) return; cease(); document.body.classList.remove('flying', 'flywide', 'matching'); hud.hidden = true; $('matchBtn').setAttribute('aria-pressed', 'false'); viewer.setStage(false); dispatchEvent(new Event('resize'));
  }
  let cell = null; const tanks = {}, armModels = () => { StudioArms.load(run); StudioPods.load(run); };
  function say(text, kind) { if (!V) return; V.news = V.news.filter(n => n.text !== text); V.news.push({ text, kind, till: performance.now() + Math.max(3500, 60 * text.length) }); if (V.news.length > 4) V.news.shift(); H.news.replaceChildren(...V.news.map(n => el('p', n.kind || '', n.text))); }

  /* ----- the picture ----- */
  // (name plates and marks of the ships in your team are green there)
  // In Survival the others show no color of their own: grey hulls, light, shots, name plates and radar marks. null: no color (see tint in index.html)
  const hidden = o => !!(M.mod && M.mod.anonymous && M.mod.anonymous(o)), hueAt = o => (!hidden(o) && (M.set.mode === 'team' || M.mod || !M.me || o === M.me) ? M.hueOf(o) : null), headed = o => !!(M.mod && M.mod.head && M.mod.head(o)), tagHue = o => (M.me && M.allied(o, M.me) && !headed(o) ? 130 : hueAt(o));
  // who watches has no ship, or has lost it for good: then the ship that the camera follows (us) is the one whose figures are shown. fixed: a mode without upgrades
  const flies = () => !!(M && M.me && !M.me.out), us = () => (flies() ? M.me : seenShip()), fixed = () => !!(M.mod && !M.mod.grow);
  const HIGH = 70, halfNow = () => { const cv = viewer.canvas; return HIGH * Math.tan(Math.min(2.6, Math.PI / 8 * V.cam.zoom)) * Math.min(1.7, Math.max(1, .8 * cv.clientHeight / Math.max(1, cv.clientWidth))); };
  const seenShip = () => { if (flies()) return M.me; if (!V.watch || V.watch.out) V.watch = M.table().find(o => !o.out) || V.watch || M.me || M.ships[0]; return V.watch; };       // who the camera follows: your ship, and when you are out the best of the others
  // another ship for the camera: the next or the last one of the table, or the one given
  // the free camera (freecam.js): not farther out than the map is wide, because it goes on over its edge
  const FC = window.StudioFreeCam.create({ canvas: () => viewer.canvas, live: () => !!M && !flies(), cam: () => V.cam, half: () => halfNow(), most: () => { const cv = viewer.canvas; return Math.min(window.FreeCamCore.MOST, .95 * M.half * Math.min(1, cv.clientHeight / Math.max(1, cv.clientWidth))); }, wrap: c => { c.x = M.d1(c.x); c.y = M.d1(c.y); },
    tap: (px, py) => { const k = 2 * halfNow() / Math.max(1, viewer.rect().height), x = V.cam.x + px * k, y = V.cam.y - py * k; let b = null, v = 30 * k; for (const o of M.ships) if (!o.down && !o.out) { const d = Math.hypot(M.d1(o.s.x - x), M.d1(o.s.y - y)) - o.hull.reach; if (d < v) { v = d; b = o; } } if (b) follow(b); },
    changed: on => { V.was = null; if (on) say(window.StudioFreeCam.hint()); looks(); } });
  function follow(to) { if (!M || flies()) return; FC.set(false); if (typeof to === 'number') { const L = M.table().filter(o => !o.out), i = L.indexOf(seenShip()); to = L[(i + to + L.length) % L.length]; } if (!to || to.out) return; V.watch = to; V.offer = V.arms = null; V.boardAt = 0; figures(0); }
  const RATES = [1, 2, 4], looks = () => { hud.classList.toggle('watching', !flies()); H.look.hidden = flies(); H.free.setAttribute('aria-pressed', String(FC.on)); put(H.rate, '×' + V.rate); };       // the bar below the picture, when you only watch
  function tick() {
    const me = flies() ? M.me : null, u = me && me.u; V.was = FC.on ? null : { cx: V.cam.x, cy: V.cam.y }; if (me) { if (V.turn) u.aim = me.s.r + V.turn * Math.PI / 2; else if (V.at) { const h = halfNow(), a = C.headingTo(V.at.x * h, V.at.y * h, me.s.x - V.cam.x, me.s.y - V.cam.y); if (a != null) u.aim = a; } }
    const held = me && u.launch; if (me && V.tap) u.launch = true; V.tap = false; const o = seenShip(), down = o.down; M.seen = o; M.eye = { x: V.cam.x, y: V.cam.y, r: FC.on || FC.scale > 1 ? Math.max(110, halfNow() * viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight) + 10) : 110 }; M.step(); if (me) u.launch = held;
    if (FC.on) return; const c = V.cam, x = M.near(o.s.x, c.x), y = M.near(o.s.y, c.y); if (down && !o.down || Math.hypot(x - c.x, y - c.y) > 60) { c.x = o.s.x; c.y = o.s.y; c.pace = 0; V.was = null; } else { o.s.x = x + 0; o.s.y = y + 0; if (o.was) { o.was.x = M.near(o.was.x, x); o.was.y = M.near(o.was.y, y); } C.follow(c, o.s); }
    const r = Math.max(.5, o.hull.reach), to = Math.pow(r / 3, r > 3 ? .12 : .3) / (Number(o.entry.ship.zoom) > 0 ? Number(o.entry.ship.zoom) : 1) * (o.dock ? 1.25 : 1); c.zoom += (Math.min(3, to * FC.scale) - c.zoom) * .01;
    for (const [t, ...v] of M.fx.news.splice(0)) say(fill(t, ...v)); if (M.fx.warn) { M.fx.warn = false; say('Warning: shield disabled', 'warn'); } if (M.fx.dock) { M.fx.dock = false; dock(); } for (const n of M.fx.gave.splice(0)) gave(n); if (M.fx.fresh) { M.fx.fresh = false; }
    if (M.over && !V.done && M.tick - M.over.tick > 1.5 * TICK) { V.done = true; overlay('end'); } else if (M.me && M.me.out && !V.told && !M.over) { V.told = true; looks(); overlay('out'); }
  }
  // The sign in front of a depot, as in the game: a beam that gets wider, the highest tier that its station allows, arrows that lead into the entrance
  const pics = new Map();
  function sign(level, off) {                                   // off: the blue one in front of a spawn module, whose arrows lead away from it
    const tr = t => (window.I18n ? I18n.tr(t) : t).toUpperCase(), word = tr(off ? 'Take off' : 'Depot'), clear2 = off ? tr('Keep clear') : '', key = level + word + clear2 + off; if (pics.has(key)) return pics.get(key); const n = 512, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n;
    const beam = g.createLinearGradient(0, 0, 0, n), red = a => `hsla(${off ? 180 : 0}, 60%, 60%, ${a})`; beam.addColorStop(0, red(0)); beam.addColorStop(.1, red(.28)); beam.addColorStop(1, red(0)); g.fillStyle = beam; g.beginPath(); g.moveTo(.2 * n, 0); g.lineTo(.8 * n, 0); g.lineTo(n, n); g.lineTo(0, n); g.fill();
    const text = (t, size, y) => { g.font = `600 ${size}px ${FONT}`; g.fillText(t, n / 2, y, .5 * n); }, tip = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -11); g.lineTo(17, 10); g.lineTo(-17, 10); g.fill(); g.restore(); };
    g.fillStyle = red(1); g.textAlign = 'center'; g.textBaseline = 'middle'; text('Lv' + level, 84, n / 2); if (off) text(clear2, 38, .875 * n); text(word, 38, .115 * n); g.fillRect(.25 * n, n / 6, n / 2, 7); tip(n / 4, n / 2, -Math.PI / 2); tip(.75 * n, n / 2, Math.PI / 2); for (const x of [.35, .5, .65]) tip(x * n, n / 4, off ? Math.PI : 0);
    g.fillStyle = 'rgba(0, 0, 0, .5)'; for (let y = 0; y < n; y += 4) g.fillRect(0, y, n, 2); pics.set(key, c); return c;
  }
  function scene(t) {
    const m = V.mix, w0 = V.was || { cx: V.cam.x, cy: V.cam.y }, mid = (a, b) => a + (b - a) * m, late = (1 - m) / TICK, cam = { x: mid(w0.cx, V.cam.x), y: mid(w0.cy, V.cam.y) }, cv = viewer.canvas, half = halfNow(), wide = half * cv.clientWidth / Math.max(1, cv.clientHeight);
    const items = [], bars = [], tags = [], lines = [], dots = [], sparks = [], signs = [], sees = (x, y, r) => Math.abs(M.d1(x - cam.x)) < wide + r && Math.abs(M.d1(y - cam.y)) < half + r, X = x => M.near(x, cam.x), Y = y => M.near(y, cam.y), use = o => { V.used.add(o.model); items.push(o); };
    for (const h of M.stations) if (h.alive) for (const p of h.modules) {
      if (!p.alive || !sees(p.px, p.py, 2 * h.k)) continue; const model = partOf(p), x = X(p.px), y = Y(p.py), low = p.shield / p.full; use({ model, x, y, z: -5, r: p.r, k: h.k * model.unit, hue: K.HUES[h.team], look: 'alloy' });
      if (p.type !== 'structure') { const c = p.type === 'deposit' ? [.05, .2, .1] : [.05, .12, .22]; sparks.push(x, y, -2, 1.7 * h.k, ...c); } if (p.type !== 'structure') {       // the sign in front of a depot or spawn module: one field of the station long and wide, its upper edge at the module
        const c = -Math.cos(p.r), n = -Math.sin(p.r), at = [[1, -1], [1, 1], [3, 1], [3, -1]].map(([u, w]) => [x + h.k * (u * c - w * n), y + h.k * (u * n + w * c)]); signs.push({ pic: sign(M.opens(h), p.type === 'spawning'), at, z: -5 - h.k, a: M.calm ? .9 : Math.pow(Math.random(), .2) });
      }
      if (low < .98) bars.push({ x, y, wide: .6 * h.k, shield: low, gems: h.gems / M.capacity(h) });
      if (low < .5 && Math.random() < .1 * (1 - low)) M.fx.sparks.push(...C.sparks({ x: x + (Math.random() - .5) * h.k, y: y + (Math.random() - .5) * h.k, out: Math.random() * 6 }, 3));
    }
    for (const o of M.ships) {
      if (o.down || o.out || !sees(o.s.x, o.s.y, o.hull.reach + 3)) continue; const w = o.was || o.s, x = X(M.near(w.x, o.s.x) + (o.s.x - M.near(w.x, o.s.x)) * m), y = Y(M.near(w.y, o.s.y) + (o.s.y - M.near(w.y, o.s.y)) * m), hue = hueAt(o), mine = o === M.me, look = o.bot ? o.look || 'zinc' : undefined;       // (the bots are of Zinc, or each of its own material, whatever you chose for yourself)
      const deep = M.under(o, x, y), inn = M.mod ? 0 : o.dock ? Math.min(1, (M.tick - o.docked) / 30) : Math.max(0, (o.undock || 0) / 30 - 7), fit = inn && 1 - inn * Math.max(0, 1 - .7 * M.stations[o.team].k / o.hull.reach);       // in the depot of its team a ship is below the roof, and one that is wider than the depot gets smaller
      use({ model: o.model, x, y, z: -5 * deep, r: w.r + C.wrap(o.s.r - w.r) * m, k: o.model.unit * (fit || 1), lean: o.lean, lit: o.lit, flame: o.flame * (.92 + .08 * Math.random()), hue, look });
      for (const p of o.pods) { const q = StudioPods.model(p.type), v = 1 - deep; if (inn < 1) use({ model: q, x: X(p.x - p.vx * (1 - m)), y: Y(p.y - p.vy * (1 - m)), z: p.z * v - 5 * deep, r: p.r, k: q.unit * Math.max(.001, 1 - inn), hue, look }); }
      if ((!mine || !flies()) && !o.dock) tags.push([x, y - 2 - o.hull.reach, o, tagHue(o)]);
    }
    if (M.mod) for (const q of M.mod.marks()) if (q.type === 'battery' && sees(q.x, q.y, 5)) { cell = cell || ShipModel.build(StationCore.battery); const x = X(q.x), y = Y(q.y); use({ model: cell, x, y, z: -1, r: M.calm ? 1.2 : q.x + (M.tick + m) / 90, k: cell.unit, lean: { x: .3, y: .25 }, look: 'alloy' }); sparks.push(x, y, -2.5, 4.5, .03, .16, .07); }
    for (const g of M.loot) if (sees(g.x, g.y, 3) && !PodCore.TYPES[g.type]) {       // a supply: a cell for energy, a blue one for the shield, or a weapon
      const k = Math.max(.001, Math.min(1, g.age / 20, ((g.stay || 30 * TICK) - g.age) / TICK)), x = X(g.x), y = Y(g.y), tank = g.type === 'shield' || g.type === 'energy', q = tank ? tanks[g.type] = tanks[g.type] || ShipModel.build(StationCore.cell(g.type)) : StudioArms.model(g.type);
      use({ model: q, x, y, z: -1, r: M.calm ? 1.2 : g.r + (M.tick + m) / 90, k: q.unit * k * (tank ? .62 : 1), lean: { x: .3, y: .25 }, hue: 45, look: 'alloy' }); sparks.push(x, y, -2, 2.6, ...(g.type === 'shield' ? [.03, .09, .2] : g.type === 'energy' ? [.03, .16, .07] : [.14, .11, .03]).map(v => v * k));
    }
    for (const g of M.loot) if (sees(g.x, g.y, 3) && PodCore.TYPES[g.type]) { const q = StudioPods.model(g.type), k = Math.min(1, ((g.stay || 30 * TICK) - g.age) / TICK), x = X(g.x - g.vx * (1 - m)), y = Y(g.y - g.vy * (1 - m)); use({ model: q, x, y, z: 0, r: g.r, k: q.unit * Math.max(.001, k), hue: 45 }); sparks.push(x, y, -1, 2, .16 * k, .13 * k, .04 * k); }
    for (const w of M.arms) { if (!sees(w.x, w.y, 4)) continue; const model = StudioArms.model(w.type), still = w.t.still, o = { model, x: X(w.x) - w.vx * (1 - m), y: Y(w.y) - w.vy * (1 - m), z: still ? -w.t.wide : -1, r: w.r, k: Math.max(.001, model.unit * W.grown(w)), hue: hueAt(w.o), look: w.o.bot ? w.o.look || 'zinc' : undefined }; if (still) { const q = W.rock(w); Object.assign(o, { r: q.r, lean: q.lean }); } else Object.assign(o, { roll: 2 * Math.PI * w.age / 180, flame: .9 + .1 * Math.random() }); use(o); }
    const span = (c, r, q) => [Math.floor((c - r) / q), Math.floor((c + r) / q)], [x0, x1] = span(cam.x, wide + 6, 10), [y0, y1] = span(cam.y, half + 6, 10);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const r = M.at(i, j); if (r) use({ model: boulders[r.id % 4], x: r.x, y: r.y, r: r.id, k: r.r, spin: r.id + t / 9000, rock: true }); }
    for (let i = x0; i <= x1 + 1; i++) lines.push([i * 10, (y0 - 1) * 10, i * 10, (y1 + 2) * 10, i % 5 ? .045 : .1]); for (let j = y0; j <= y1 + 1; j++) lines.push([(x0 - 1) * 10, j * 10, (x1 + 2) * 10, j * 10, j % 5 ? .045 : .1]);
    for (const [z, q, a] of [[-60, 16, .7], [-150, 22, .4]]) { const k = 1 - z / HIGH, [a0, a1] = span(cam.x, wide * k, q), [b0, b1] = span(cam.y, half * k, q); for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) { const h = Math.abs(Math.sin(i * 12.99 + j * 78.23 + z)) * 43758.5 % 1, h2 = h * 97 % 1; dots.push([(i + h) * q, (j + h2) * q, z, 1 + 1.4 * h2, a * (.4 + .6 * h)]); } }
    const bolts = new Map(), tone = q => {                          // the shots of every color, shape and size of ship are drawn together
      const hue = q.heal ? 140 : q.hue !== undefined ? q.hue : hueAt(q.o), style = q.o.bot ? q.o.style || 'single' : undefined, unit = q.pod || !q.o.model ? 1 : q.o.model.unit, key = hue + '|' + unit + style; if (!bolts.has(key)) bolts.set(key, [hue, [], unit, style]); return bolts.get(key)[1];
    };
    for (const q0 of M.shots) {
      const [sx, sy] = C.shotAt(q0); if (!sees(sx, sy, 6)) continue; const q = { ...q0, age: Math.max(0, q0.age - late) }, [ax, ay] = C.shotAt(q), x = X(ax), y = Y(ay); tone(q).push(x + Math.cos(q.a) * q.body, y + Math.sin(q.a) * q.body, q.z, x, y, q.z, C.fade(q.speed, q.age, q.life) * q.dim, q.size, q.seed, q.age / q.life);
    }
    for (const q of M.fx.stubs) if (sees(q.x, q.y, 6)) { const w = C.stubAt(q, 1 - m), x = X(w.x), y = Y(w.y); tone(q).push(x + Math.cos(w.a) * q.body, y + Math.sin(w.a) * q.body, q.z, x, y, q.z, w.fade, q.size, q.seed, 0); }       // (those that hit something right in front of the gun)
    for (const l of M.fx.lights) { const e = l.power, b = Math.min(1, e); sparks.push(l.x, l.y, 1, 2.5 + 1.5 * e, .3 * b, .115 * b, .02 * b, l.x, l.y, 1.5, .5 + .35 * e, b, .7 * b, .3 * b); }
    for (const q0 of M.fx.sparks) { const q = { ...q0, age: Math.max(0, q0.age - late) }, h = 1 - q.age / q.life, [x, y, z] = C.sparkAt(q); sparks.push(x, y, z, q.size * (.5 + .5 * h), Math.min(1, 2 * h), .95 * Math.pow(h, 1.2), .55 * h * h * h); }
    const gems = []; for (const g of M.gems) { const [x, y] = G.at(g, 1 - m); if (!sees(x, y, 3)) continue; const o = G.out(g, 1 - m), k = G.size(g) * (.3 + .7 * o), gx = X(x), gy = Y(y); gems.push({ x: gx, y: gy, z: -1 - 2 * (1 - o), k, out: o, seed: g.seed, turn: t / 1600 + 6.3 * g.seed }); }
    for (const r of M.fx.rips) { const e = Math.pow(Math.max(.001, 1 - (r.age - 1 + m) / K.RIP), .25), q = Math.max(6, small() ? 110 * FC.shrink() * half / cv.clientHeight : 0) * e; if (sees(r.x, r.y, q)) { const x = X(r.x), y = Y(r.y); signs.push({ pic: stone(r), at: [[x - q, y + q], [x + q, y + q], [x + q, y - q], [x - q, y - q]], z: 0, a: .5 * e }); } }
    const foes = []; for (const a of M.aliens) if (a.kit && sees(a.x, a.y, 2 * AlienCore.size(a) + 2)) foes.push({ kit: a.kit, x: X(a.x) - a.vx * (1 - m), y: Y(a.y) - a.vy * (1 - m), z: -1, r: AlienCore.heading(a), k: Math.max(.001, a.s.scale * AlienCore.grown(a)), lean: a.lean, roll: a.roll, hue: a.s.hue, glow: Math.max(0, a.shield / a.s.shield), wide: Math.max(1.2, AlienCore.size(a)) });
    names(tags, cam, half); marks(cam, half, m, X, Y);
    return { x: cam.x, y: cam.y, half, high: HIGH, gems, notes: M.fx.notes.map(q => ({ n: q.n, x: cam.x + q.x, y: cam.y + q.y, ...G.note(q.age - 1 + m) })), items, foes, bolts: [...bolts.values()], bars, rivalUnit: 1, small: [], shots: [], shotUnit: 1, sparks, lights: M.fx.lights.map(l => [l.x + .8 * Math.cos(l.out), l.y + .8 * Math.sin(l.out), 2.5, l.power]), lines, dots, signs };
  }
  // The plate of a ship, as in the game: under the ship, 10 x 2.5 units, with name and score on the left, tier and rank on the right, then shield and gems. Larger on touch screens.
  function names(tags, cam, half) {
    const cv = viewer.canvas, w = cv.clientWidth, h = cv.clientHeight, g = canvas(H.names, w, h), k = h / 2 / half, f = FC.shrink(), pw = Math.max(128 * f, 10 * k * (small() ? 1.5 : 1)), mark = medals(); if (M.mod) ground(g, cam, k, w, h);
    for (const [x, y, o, hue] of tags) S1.plate(g, { x: w / 2 + (x - cam.x) * k, y: h / 2 - (y - cam.y) * k, w: pw, scale: f, small: small(), hue, name: M.nameOf(o), level: o.level, rank: V.rank.get(o), score: o.score, shield: o.shield / o.arm.full, gems: o.gems / o.cargo, medals: mark.get(o) });
    // the points for a destroyed ship, large and white where it was, rising and fading
    for (const q of M.fx.wins) S1.points(g, { n: q.n, x: w / 2 + (M.near(q.x, cam.x) - cam.x) * k, y: h / 2 - (q.y - cam.y) * k, t: q.age / (2 * TICK), small: small() });
  }
  // What the rules of a mod put on the map: bases, arenas, stands and flags, the gates of a track. Where the way leads out of the picture, an arrow around your ship points there
  function ground(g, cam, k, w, h) {
    const X1 = x => w / 2 + (M.near(x, cam.x) - cam.x) * k, Y1 = y => h / 2 - (M.near(y, cam.y) - cam.y) * k, tone = (q, l, a) => `hsla(${q}, 85%, ${l}%, ${a})`; g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const q of M.mod.marks()) {
      if (q.type === 'box') { const x = X1((q.x + q.x2) / 2), y = Y1((q.y + q.y2) / 2), a = Math.abs(q.x2 - q.x) * k, b = Math.abs(q.y2 - q.y) * k; g.fillStyle = tone(q.hue, 60, .07); g.strokeStyle = tone(q.hue, 65, .55); g.lineWidth = 2; g.fillRect(x - a / 2, y - b / 2, a, b); g.strokeRect(x - a / 2, y - b / 2, a, b); continue; }
      const x = X1(q.x), y = Y1(q.y);
      if (q.type === 'ring' || q.type === 'supply') { g.beginPath(); g.arc(x, y, q.r * k, 0, 7); if (q.type === 'supply') g.setLineDash([12, 10]); if (q.glow) { g.fillStyle = tone(q.hue, 60, .1); g.fill(); } g.strokeStyle = tone(q.hue, 65, q.glow ? .8 : .5); g.lineWidth = q.glow ? 3 : 2; g.stroke(); g.setLineDash([]); }
      else if (q.type === 'aim') { const e = Math.max(q.r * k, 22); g.strokeStyle = tone(q.hue, 65, .95); g.lineWidth = 3; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.arc(x, y, e, a - .32, a + .32); g.stroke(); } }
      else if (q.type === 'stand') { g.beginPath(); g.arc(x, y, q.r * k, 0, 7); g.fillStyle = tone(q.hue, 55, .14); g.fill(); g.strokeStyle = tone(q.hue, 68, .75); g.lineWidth = 2; g.stroke(); g.beginPath(); g.arc(x, y, .25 * q.r * k, 0, 7); g.stroke(); }
      else if (q.type === 'flag') { const u = Math.max(.7, k / 7) * 16, a = x, b = q.by ? y - q.by.hull.reach * k : y; g.lineWidth = Math.max(2, u / 8); g.strokeStyle = '#e8ebef'; g.shadowColor = '#000'; g.shadowBlur = 4; g.beginPath(); g.moveTo(a, b); g.lineTo(a, b - 1.9 * u); g.stroke(); g.fillStyle = tone(q.hue, 60, 1); g.beginPath(); g.moveTo(a, b - 1.9 * u); g.lineTo(a + 1.3 * u, b - 1.45 * u); g.lineTo(a, b - u); g.fill(); g.shadowBlur = 0; }
      else if (q.type === 'gate') { const c = -Math.sin(q.dir) * q.w * k, e = -Math.cos(q.dir) * q.w * k; if (Math.abs(x - w / 2) > w / 2 + Math.abs(c) + 9 || Math.abs(y - h / 2) > h / 2 + Math.abs(e) + 9) { if (!q.point) continue; } else { g.strokeStyle = q.next ? tone(q.start ? 0 : 130, 65, .9) : tone(q.hue, 65, .28); g.lineWidth = q.next ? 4 : 2; g.setLineDash(q.start ? [10, 8] : []); g.beginPath(); g.moveTo(x - c, y - e); g.lineTo(x + c, y + e); g.stroke(); g.setLineDash([]); } }
      if (!q.point || q.by === us() || Math.abs(x - w / 2) < .44 * w && Math.abs(y - h / 2) < .44 * h) continue;
      const a = Math.atan2(y - h / 2, x - w / 2), R = Math.max(.3 * Math.min(w, h), Math.min(.44 * Math.min(w, h), us().hull.reach * k + 16)), px = w / 2 + R * Math.cos(a), py = h / 2 + R * Math.sin(a); g.save(); g.translate(px, py); g.shadowColor = '#000'; g.shadowBlur = 4; g.fillStyle = tone(q.type === 'gate' ? 130 : q.hue, 65, .9); if (q.type === 'flag') { const u = -22 * Math.cos(a), v = -22 * Math.sin(a); g.fillRect(u - 5, v - 8, 2, 16); g.beginPath(); g.moveTo(u - 3, v - 8); g.lineTo(u + 8, v - 4); g.lineTo(u - 3, v); g.fill(); } g.rotate(a); g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, 8); g.lineTo(-3, 0); g.lineTo(-7, -8); g.fill(); g.restore();
    }
    g.restore();
  }
  // On top of everything: what the ships say
  function marks(cam, half, m, X, Y) {
    const cv = viewer.canvas, w = cv.clientWidth, h = cv.clientHeight, g = H.names.getContext('2d'), k = h / 2 / half, at = (x, y) => [w / 2 + (X(x) - cam.x) * k, h / 2 - (Y(y) - cam.y) * k]; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const o of M.ships) {
      if (!o.said || M.tick - o.saidAt > 5 * TICK || o.down || o.out) continue; const v = o.was || o.s, [x, y] = at(v.x, v.y), hue = o === us() ? M.hueOf(o) : tagHue(o);
      S1.bubble(g, { x, y: y - o.hull.reach * k - 6, w, h, size: Math.max((small() ? 40 : 46) * FC.shrink(), 3.2 * k), said: o.said, talk: M.talk, hue, alpha: Math.min(1, (5 * TICK - M.tick + o.saidAt) / 30) });
    }
  }
  const MEDALS = { killer: ['★', '#ff8f7a', 'Most destroyed ships of the team'], giver: ['◆', '#ff9ecb', 'Most gems for the station'], healer: ['✚', '#9be39b', 'Best healer of the team'] };
  function medals() { if (V.medals && V.medalAt > M.tick) return V.medals; V.medalAt = M.tick + 30; V.rank = new Map(M.table().map((o, i) => [o, i + 1])); const m = V.medals = new Map(); for (const h of M.stations) { const b = M.best(h.team); for (const k in b) if (b[k]) m.set(b[k], [...(m.get(b[k]) || []), MEDALS[k]]); } return m; }
  // The radar, as in the game: your ship is always in the middle and only a part of the map is seen around it (half of its width; a quarter in Survival and on maps over 120). Ships are crosses in the color
  // of their team. The own team and all stations stay at the edge when they are farther away, the others are seen only within the picture (all of them in the last phase and when you watch).
  function chart() {                                            // its asteroids: drawn once
    const n = M.set.map, k = Math.min(8, 1280 / n), c = V.map = document.createElement('canvas'); c.width = c.height = Math.round(k * n); const g = c.getContext('2d'); g.fillStyle = `hsla(${M.hueOf(us())}, 40%, 65%, .42)`; for (const q of M.rocks) if (q) { g.beginPath(); g.arc((q.x + M.half) / M.full * c.width, (M.half - q.y) / M.full * c.width, Math.max(1, .13 * q.r * k), 0, 7); g.fill(); }
  }
  const zoomed = () => (M.mod ? { dtm: 2, sdc: 6, invasion: 2, battleroyale: 2 }[M.set.mode] || 1 : M.set.mode === 'team' && M.set.map <= 120 ? 2 : 4);
  // who only watches presses a place on the radar: the view goes there at once
  function visit(e) { if (!M || flies() || V.paused || e.button > 0) return; e.preventDefault(); const r = H.radar.getBoundingClientRect(), k = zoomed() / M.half, mid = FC.on ? V.cam : seenShip().s; FC.jump(mid.x + (2 * (e.clientX - r.left) / r.width - 1) / k, mid.y + (1 - 2 * (e.clientY - r.top) / r.height) / k); viewer.canvas.focus({ preventScroll: true }); }
  function radar() {
    const w = H.radar.clientWidth, me = seenShip(), mid = FC.on ? V.cam : me.s; if (!w) return; if (V.drawn !== M.drawn) { V.drawn = M.drawn; chart(); } const g = canvas(H.radar, w, w), zoom = zoomed(), k = zoom / M.half, all = M.final || !flies(), unit = Math.max(3, w / 48), edge = v => Math.max(-.92, Math.min(.92, v)), off = o => [M.d1(o.x - mid.x) * k, M.d1(o.y - mid.y) * k], px = v => w / 2 * (1 + edge(v)), py = v => w / 2 * (1 - edge(v));
    field(g, w, M.hueOf(me), mid.x, mid.y, k);
    const size = w * zoom, l = w / 2 - (mid.x + M.half) / M.full * size, t = w / 2 - (M.half - mid.y) / M.full * size; for (let x = l - size * Math.ceil(l / size); x < w; x += size) for (let y = t - size * Math.ceil(t / size); y < w; y += size) g.drawImage(V.map, x, y, size, size);       // the map goes on over its edge
    if (M.final) { const [x, y] = off({ x: 0, y: 0 }); g.strokeStyle = 'rgba(255, 128, 128, .6)'; g.beginPath(); g.arc(w / 2 * (1 + x), w / 2 * (1 - y), Math.sqrt(Math.min(1, (M.tick - M.final) / 36000)) * .65 * size, 0, 7); g.stroke(); }
    if (M.mod) for (const q of M.mod.marks()) {
      const box = q.type === 'box', [x, y] = off(box ? { x: (q.x + q.x2) / 2, y: (q.y + q.y2) / 2 } : q), s = k * w / 2, big = q.type === 'supply', a = w / 2 * (1 + x), b = w / 2 * (1 - y), c = q.type === 'gate' && !q.next ? 200 : q.hue; g.strokeStyle = g.fillStyle = `hsla(${c}, 90%, 68%, .85)`; g.lineWidth = 1.5;
      if (box) { const u = Math.abs(q.x2 - q.x) * s, v = Math.abs(q.y2 - q.y) * s; g.strokeRect(a - u / 2, b - v / 2, u, v); } else if (q.type === 'ring' || big) { const u = big ? px(x) : a, v = big ? py(y) : b; g.beginPath(); g.arc(u, v, q.r * s, 0, 7); if (big) { g.globalAlpha = .35; g.fill(); g.globalAlpha = 1; } g.stroke(); } else if (q.type === 'aim') { g.beginPath(); g.arc(px(x), py(y), 1.5 * unit, 0, 7); g.stroke(); } else if (q.type === 'gate') { const u = Math.sin(q.dir) * q.w * s, v = Math.cos(q.dir) * q.w * s; g.lineWidth = q.next ? 3 : 1; if (q.next) g.strokeStyle = 'hsl(130 90% 68%)'; g.beginPath(); g.moveTo(a - u, b - v); g.lineTo(a + u, b + v); g.stroke(); } else if (q.type === 'battery') g.fillRect(a - 1.5, b - 2, 3, 4); else if (q.type === 'stand') { g.beginPath(); g.arc(a, b, 1.4 * unit, 0, 7); g.stroke(); } else if (q.type === 'flag') { const m = px(x), n = py(y); g.beginPath(); g.moveTo(m, n - 1.8 * unit); g.lineTo(m + 1.6 * unit, n - unit); g.lineTo(m, n - .2 * unit); g.fill(); }
    }
    for (const a of M.aliens) { const [x, y] = off(a); g.fillStyle = hsl(a.s.hue); g.beginPath(); g.arc(px(x), py(y), unit * (a.s.shield >= 900 ? .8 : .4), 0, 7); g.fill(); }
    if (M.mod && M.mod.sun && M.mod.sun()) { const [x, y] = off({ x: 0, y: 0 }); g.strokeStyle = 'rgba(255, 170, 90, .7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(w / 2 * (1 + x), w / 2 * (1 - y), Math.sqrt(M.mod.sun()) * .65 * size, 0, 7); g.stroke(); }
    for (const h of M.stations) if (h.alive) {
      const [x, y] = off(h).map((v, i) => (i ? py(v) : px(v))), r = 1.7 * unit; g.fillStyle = hsl(K.HUES[h.team]); g.fillRect(x - r, y - r, 2 * r, 2 * r); if (M.tick - h.hit < 3 * TICK && M.tick % 30 < 15) { g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x - r - 2, y - r - 2, 2 * r + 4, 2 * r + 4); }
      g.strokeStyle = g.fillStyle = '#10141a'; g.lineWidth = .2 * r; g.beginPath(); g.moveTo(x + .5 * r, y - .55 * r); g.lineTo(x - .5 * r, y); g.lineTo(x + .5 * r, y + .55 * r); g.stroke(); for (const [a, b] of [[.5, -.55], [-.5, 0], [.5, .55]]) { g.beginPath(); g.arc(x + a * r, y + b * r, .25 * r, 0, 7); g.fill(); }
    }
    for (const o of M.ships) {
      if (o === me && !FC.on || o.down || o.out) continue; const [x, y] = off(o.s), friend = o.team !== null && o.team === me.team; if (M.mod && !M.mod.grow && M.mod.shown && !all && !M.mod.shown(o)) continue; if (!friend && !M.allied(o, me) && !all && Math.max(Math.abs(x), Math.abs(y)) > 1) continue; const a = px(x), b = py(y), r = unit * (headed(o) ? 1.5 : .85);
      const c = tagHue(o); blip(g, a, b, r, c === null ? '#d5d9de' : hsl(c));
    }
    if (FC.on) S1.frame(g, w, k * halfNow(), viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)); else if (!me.down) here(g, w, unit);
  }
  function frame(t) {
    if (!M) return; V.raf = requestAnimationFrame(frame); if (!viewer.canvas.clientWidth) { V.last = 0; return; }
    FC.step(V.last ? (t - V.last) / 1000 : 0);
    if (!V.paused) { V.rest += Math.min(.1, V.last ? (t - V.last) / 1000 : 0) * TICK * (flies() ? 1 : V.rate); const end = performance.now() + 40; while (V.rest >= 1) { V.rest--; tick(); if (performance.now() > end) V.rest %= 1; } V.mix = V.rest; } V.last = t; viewer.drawStage(scene(t)); tally(); if (t - V.hud > 100) { V.hud = t; figures(t); }
  }

  /* ----- the figures and panels ----- */
  function page() {                                             // the parts of the page, made at the first match. The places are those of the game: figures at the upper left, stats below, board and radar on the right, where Esc opens the menu
    if (hud) return; hud = el('div', 'flighthud matchhud'); hud.hidden = true; H.root = hud; H.names = el('canvas', 'mnames'); H.names.setAttribute('aria-hidden', 'true'); const back = () => { if (M) viewer.canvas.focus({ preventScroll: true }); };
    H.top = el('div', 'mhead'); H.left = el('div', 'mleft'); H.info = el('div', 'minfo'); H.arms = el('div', 'marms'); H.news = el('div', 'mnews'); H.news.setAttribute('role', 'status'); H.offer = el('div', 'moffer mcards'); const mid = el('div', 'mmid'); H.state = el('div', 'mstate'); H.able = el('div', 'mable'); mid.append(H.state, H.offer, H.able, H.news);
    const side = el('div', 'mside'), btns = el('div', 'mbtns'), mk = (text, tip, f) => { const b = el('button', '', text); b.title = tip; b.onclick = () => { f(); back(); }; btns.append(b); return b; };
    H.up = mk('Upgrades', 'The eight stats of the ship (keys 1 to 8)', () => H.stats.classList.toggle('open')); H.tab = mk('Scores', 'The teams and their players, one after the other (Tab)', () => turn()); mk('Menu', 'Pause, new settings, leave (Esc)', () => pause());
    const tool = (text, pic, k, tip, f) => { const b = el('button', 'mtool'); b.title = tip; b.setAttribute('aria-label', text); b.append(art(pic), el('span', '', text), raw('kbd', '', k)); b.onclick = () => { f(); back(); }; return b; }; H.tools = el('div', 'mtools');
    H.talk = tool('Signals', 'talk', 'C', 'Say something to the ships around: the bots of your team answer and do it (C)', () => chat()); H.shop = tool('Weapon store', 'cart', 'W', 'Weapons and pods for credits. The ship flies on meanwhile and is not protected (W)', () => store()); H.swap = tool('Ships', 'pick2', '0', 'Choose another ship of the mod, where its rules allow it (0)', () => ships()); H.reset = tool('Back to the track', 'back', 'R', 'Puts your ship back in the middle of the track (R)', () => M.mod.reset && M.mod.reset(M.me)); H.tools.append(H.talk, H.shop, H.swap, H.reset);
    H.chat = el('div', 'mchat'); H.chat.hidden = true;
    H.board = el('div', 'mboard'); H.board.title = 'The teams and their players, one after the other (Tab)'; H.board.onclick = e => { if (flies() || e.target.closest('.mbh')) turn(); back(); }; const head = el('div', 'mbh'), esc = el('button', 'mesc'); H.team = el('b'); H.mark = raw('kbd'); esc.title = 'Pause, new settings, leave (Esc)'; esc.setAttribute('aria-label', 'Menu'); esc.append(raw('i', '', '≡'), raw('kbd', '', 'Esc')); esc.onclick = e => { e.stopPropagation(); pause(); }; head.append(H.team, H.mark, esc); H.sheet = el('div', 'msheet'); H.sheet.addEventListener('pointerdown', e => { const d = e.target.closest('[data-id]'); if (d && M && !flies()) follow(M.ships.find(o => String(o.id) === d.dataset.id)); }); H.board.append(head, H.sheet);
    H.map = el('div', 'mmap'); H.radar = el('canvas', 'mradar'); H.radar.setAttribute('aria-label', 'Radar'); const top = el('div', 'mmh'), scope = el('div', 'mscope'); H.mapName = el('b'); H.clock = raw('span'); top.append(art('radar'), H.mapName, H.clock); scope.append(H.radar, el('i', 'msweep')); H.under = el('div', 'mmf'); H.map.append(top, scope, H.under);
    H.menu = el('div', 'mmenu'); H.menu.hidden = true; side.append(btns, H.board, H.map, H.menu);
    H.status = S1.status(() => { setRcs(); figures(0); back(); }); H.fig = H.status.box; H.score = H.status.score; H.left.append(H.fig, H.tools, H.info, H.arms); H.top.append(H.left, mid, side);
    H.stats = el('div', 'mstats'); H.price = el('p', 'dim'); H.stats.append(H.price); H.rows = K.STATS.map((name, i) => { const [short, pic, cls] = S1.STATS[i], b = el('button', cls), p = raw('span', 'lv'), n = el('span', 'nm', short), plus = raw('i', '', '+'); b.title = name; b.setAttribute('aria-label', name); b.append(art(pic), n, p, plus, raw('kbd', '', String(i + 1))); b.onclick = () => { M.upgrade(M.me, i); figures(0); back(); }; H.stats.append(b); return { b, p }; });
    H.look = el('div', 'mwatch'); const arrow = (sign, tip, n) => { const b = el('button'); b.title = tip; b.setAttribute('aria-label', tip); b.append(raw('span', '', sign)); b.onclick = () => { follow(n); back(); }; return b; }; H.whom = raw('b'); H.rate = raw('button'); H.rate.title = 'Speed of the match'; H.rate.onclick = () => { V.rate = RATES[(RATES.indexOf(V.rate) + 1) % RATES.length]; looks(); back(); }; H.free = el('button', 'mfree', 'Free camera'); H.free.title = 'Move the camera yourself (F)'; H.free.onclick = () => { FC.set(!FC.on); back(); }; H.look.append(arrow('◀', 'The ship before (left arrow key)', -1), H.whom, arrow('▶', 'The next ship (right arrow key)', 1), H.free, H.rate);
    H.dock = el('div', 'mdock'); H.panel = el('div', 'mpanel'); H.panel.hidden = true;
    H.stick = el('div', 'fhstick'); H.knob = el('i'); H.stick.append(H.knob); H.stick.title = 'Steering circle: the ship turns to where you push the knob; pushed past the inner ring it also thrusts'; const touch = el('div', 'fhtouch'); H.launch = el('button', 'mlaunch', 'Rocket'); H.rcs = el('button', '', 'RCS'); H.fire = el('button', 'mfire', 'Fire'); touch.append(H.launch, H.rcs, H.fire);
    hud.append(H.names, H.top, H.stats, H.stick, touch, H.look, H.dock, H.chat, H.panel); viewer.canvas.parentElement.append(hud); bind(); if (window.ResizeObserver) new ResizeObserver(() => { if (M) fit(); }).observe(viewer.canvas.parentElement);
  }
  // small: phones, small windows and everything with a touch screen (the stats open with a button there, the radar is above); tight: the board takes the place of the radar
  const TOUCH = matchMedia('(pointer: coarse)');
  function fit() { const b = viewer.canvas.parentElement, w = b.clientWidth, h = b.clientHeight, c = hud.classList; c.toggle('small', TOUCH.matches || w < 1000 || h < 560); const sw = Math.round(Math.max(200, Math.min(270, .36 * h))); hud.style.setProperty('--sw', sw + 'px'); hud.style.setProperty('--hh', h + 'px'); if (V) V.room = c.contains('small') ? h < 440 ? 6 : 8 : Math.max(3, Math.min(8, Math.floor((h - 1.62 * sw - 178) / 24))); c.toggle('thin', w < 500); c.toggle('slim', w < 1250 && !c.contains('small')); c.toggle('tiny', w < 350); c.toggle('short', h < 720); c.toggle('low', h < 440); c.toggle('tight', c.contains('small') && (w < 760 || h < 640)); if (V && V.fresh !== false) { V.fresh = false; V.page = c.contains('tight') ? -1 : 0; } }
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const tally = () => S1.count(H.status, us().score);           // in every picture, so that it does not jump
  function figures(t) {
    if (!M) return; const me = us(), on0 = flies(), p = me.p, now = performance.now(); if (V.news.length && V.news[0].till < now) { V.news = V.news.filter(n => n.till >= now); H.news.replaceChildren(...V.news.map(n => el('p', n.kind || '', n.text))); }
    radar(); tally(); const d = p.dash, on = d && !me.guns.length ? me.s.energy >= d.start && me.s.wait <= 0 && !me.s.dash : C.pulse(me.guns, me.s, M.tick, 1); put(H.fire, d && !me.guns.length ? 'Dash' : 'Fire');
    S1.fill(H.status, { lives: me.lives, level: me.level, name: me.name, model: me.model, rcs: me.u.rcs, shield: [me.shield, me.arm.full], energy: [me.s.energy, p.energy], gems: [me.gems, me.cargo], pulse: on });
    if (!on0) put(H.whom, `T${me.level} ${M.nameOf(me)}`); H.launch.style.visibility = me.arm2 ? '' : 'hidden'; if (me.arm2) put(H.launch, W.TYPES[me.arm2].name); const L = K.STORE.map(q => q[0]).filter(q => me.ammo[q] > 0), key = L.map(q => q + me.ammo[q]).join() + me.arm2 + me.pods.map(p => p.type).sort(); if (V.arms !== key) { V.arms = key; H.arms.replaceChildren(...K.PODS.map(q => [q[0], me.pods.filter(p => p.type === q[0]).length]).filter(q => q[1]).map(([t, n]) => { const d = el('div', 'pod'); d.append(el('span', '', PodCore.TYPES[t].name), raw('b', '', ' ' + n)); return d; }), ...L.map(q => { const b = el('button', q === me.arm2 ? 'on' : ''); b.append(el('span', '', W.TYPES[q].name), raw('b', '', ' ' + me.ammo[q])); b.disabled = !on0; b.onclick = () => { me.arm2 = q; viewer.canvas.focus({ preventScroll: true }); }; return b; })); } H.arms.style.setProperty('--w', Math.max(0, Math.min(1, (me.armAt - M.tick) / (me.armWait || 1))) || 0);
    H.rcs.setAttribute('aria-pressed', String(me.u.rcs)); if (!H.chat.hidden && (now - V.chatAt > 6000 || !M.alive(me) || me.dock)) chat(false);
    const cost = M.priceOf(me), can = on0 && !fixed() && M.alive(me) && me.level < 7 && me.gems >= cost; H.stats.hidden = H.up.hidden = !on0 || fixed() || me.level >= 7; if (M.mod) state(); H.up.classList.toggle('can', can && me.ups.some(u => u < me.level)); H.rows.forEach((r, i) => { const u = me.ups[i]; r.b.disabled = !can || u >= me.level; put(r.p, u >= me.level ? 'Max' : 'Lv' + (u + 1)); r.b.classList.toggle('full', u >= me.level); }); H.stats.classList.toggle('can', can); put(H.price, fill('Each costs {0} gems', cost));
    if (on0) offer(); else if (V.offer !== '') { V.offer = ''; H.offer.replaceChildren(); } board(); hud.classList.toggle('docked', on0 && (!!me.dock || !!me.shopping)); H.shop.setAttribute('aria-pressed', String(!!me.shopping)); if (!H.dock.hidden) { if (!on0 || !me.dock && !me.shopping) H.dock.hidden = true; else dock(true); }
  }
  function offer() {                                            // a full cargo: the next ships and one more life
    if (fixed()) { cards(); return; } const me = M.me, next = M.choices(me), L = M.alive(me) && !me.dock && me.gems >= me.cargo ? next : [], more = M.alive(me) && !M.final && me.gems >= me.cargo && me.lives < M.livesOf(me.level), wait = M.alive(me) && me.gems >= me.cargo && !next.length && me.entry.next.length, key = L.map(e => e.code).join() + more + wait; if (V.offer === key) return; V.offer = key; const out = [];
    L.forEach((e, i) => { const b = el('button', 'mship'), p = raw('i'), n = raw('span', 'nm', e.name); p.style.setProperty('--p', `url(${icon(M.kit(e))})`); b.append(p, raw('b', '', 'T' + e.level), n, raw('kbd', '', i ? '0' : '9')); b.title = `T${e.level} ${e.name}`; b.onclick = () => evolve(i); out.push(b); });
    H.offer.style.setProperty('--c', hsl(M.hueOf(me), 70, 72)); if (more) { const b = el('button', 'life'); b.append(raw('i', '', '♥'), el('span', '', 'One more life')); b.onclick = () => { M.life(me); V.offer = null; }; out.push(b); } if (wait && !L.length) out.push(el('p', '', M.set.mode === 'team' && me.level < M.set.maxLevel ? 'Fill stations to unlock new tiers' : 'This is your highest tier')); H.offer.replaceChildren(...out);
  }
  // In a mod: the ships that its rules offer now. Those of a new life show by themselves, the others with the button "Ships" (0)
  const ships = (on = !V.picking) => { V.picking = on; V.offer = null; offer(); };
  function cards() {
    const me = M.me, o = flies() && M.alive(me) ? M.mod.offer(me) : null, on = o && o.codes.length > 1 && (!o.quiet || V.picking); H.swap.disabled = !o; H.swap.setAttribute('aria-pressed', String(!!on)); const key = on ? o.codes.join() + me.code : ''; if (V.offer !== key) {
      V.offer = key; H.offer.style.setProperty('--c', hsl(M.hueOf(me), 70, 72)); H.offer.classList.toggle('many', !!on && o.codes.length > 4); H.offer.replaceChildren(...(on ? o.codes.map((c, i) => { const e = M.by.get(c), b = el('button', 'mship'), p = raw('i'); p.style.setProperty('--p', `url(${icon(M.kit(e))})`); b.append(p, raw('b', '', 'T' + e.level), raw('span', 'nm', e.name)); if (i < 9) b.append(raw('kbd', '', String(i + 1))); b.title = e.name; b.setAttribute('aria-pressed', String(c === me.code)); b.onclick = () => { take(i); viewer.canvas.focus({ preventScroll: true }); }; return b; }) : []));
    }
  }
  function take(i) { if (flies() && M.choose(M.me, i)) { V.picking = false; V.offer = null; figures(0); } }
  // The state of a mod in the upper middle: the sides with their points (or the shield of their mothership), the time, one line of words, and the abilities of your mothership
  function state() {
    const s = M.mod.status(), L = s.sides || [], key = [L.map(q => [q.name, q.value, q.wins, q.flag, q.sum]), s.line, s.place, s.all, s.of, s.best, s.clock === null ? '' : Math.ceil(s.clock / TICK)].join('|');
    if (V.state !== key) {
      V.state = key; const row = el('div', 'msides'), box = q => {
        const d = el('span', 'mone1'), n = el('span', 'nm', q.name || '???'); if (!M.mod.teams && !q.own) n.dataset.noi18n = ''; d.style.setProperty('--c', hsl(q.hue, 80, 74)); d.append(n); if (q.sum !== undefined) { const b = el('span', 'mshare'), i = raw('i'); i.style.width = 100 * q.share + '%'; if (q.tint !== undefined) i.style.background = hsl(q.tint, 85, 62); b.append(i); d.append(b, raw('b', '', q.sum.toLocaleString('en-US'))); } else d.append(raw('b', '', String(q.value) + (q.wins ? ' ' + '●'.repeat(q.wins) : '')));
        if (q.flag && q.flag !== 'home') d.append(el('small', '', q.flag === 'taken' ? 'Flag taken' : 'Flag lost')); return d;
      }, mid = el('span', 'mtime'); if (s.clock !== null) mid.append(raw('b', s.wait ? 'wait' : '', mmss(Math.ceil(s.clock / TICK)))); if (s.of) mid.append(el('small', '', fill('Goal: {0}', s.of))); if (s.race && s.place) mid.append(raw('b', '', `${s.place}/${s.all}`)); if (L[0]) row.append(box(L[0])); if (mid.childNodes.length) row.append(mid); if (L[1]) row.append(box(L[1]));
      const out = [row]; if (s.line) out.push(el('p', '', fill(...s.line))); if (s.race) { const p = el('p', 'mlap'); H.lap = raw('b'); p.append(H.lap); if (s.best) p.append(' ', el('span', 'dim', 'Best lap'), ' ', raw('span', '', s.best)); out.push(p); } H.state.replaceChildren(...out);
    }
    if (s.race) put(H.lap, s.lap || '–:––'); const T = flies() ? M.mod.tools(M.me) : []; if (H.able.childNodes.length !== T.length) H.able.replaceChildren(...T.map((q, i) => { const b = el('button'); b.append(raw('i'), el('span', '', q.name), raw('kbd', '', String(i + 1))); b.onclick = () => { M.mod.use(M.me, i); viewer.canvas.focus({ preventScroll: true }); }; return b; }));
    T.forEach((q, i) => { const b = H.able.childNodes[i]; b.style.setProperty('--w', q.ready); b.disabled = q.ready < 1; b.classList.toggle('on', q.on); });
  }
  function evolve(i) { if (flies() && M.evolve(M.me, i)) { V.offer = null; M.me.s.energy = M.me.p.energy; } viewer.canvas.focus({ preventScroll: true }); }
  // The boards at the upper right, as in the game. Team: one for each team, your own first: the station with the state of its parts, its gems and level, and the players by score. Survival: the scoreboard.
  // Tab goes to the next one, and after the last one they are hidden.
  const order = () => { const own = us().team; return [...M.stations].sort((a, b) => (b.team === own) - (a.team === own) || a.team - b.team); }, pages = () => (M.set.mode === 'team' ? M.stations.length : M.mod && M.mod.teams ? M.mod.teams.length : 1);
  function turn() { V.page = V.page + 1 >= pages() ? -1 : V.page + 1; V.boardAt = 0; board(); }
  const icon = o => S1.outline(o.model);
  // A part of a station as the boards of the game show it: its model from above, painted with the glowing pattern of the shield highlight (see drawShell in index.html). Two pictures, 3 x 3 fields of the station each: blue for a whole part, red for a worn one. The power .65 keeps the thin lines bright at this size.
  const glows = new WeakMap(), smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const weave = (u, v) => { const q = x => Math.abs(((x * 2) % 1 + 1) % 1 - .5) * .5, x = q(u), y = q(Math.min(.999, Math.max(.001, v))), e = smooth(.215, .235, Math.max(x, y)), l = Math.min(1, Math.max(0, (Math.hypot(x, y) - .05) / .45)); return l + (1 - l) * e; };
  const shines = new WeakMap(), shine = m => { if (!shines.has(m)) { let r = 1e-6; for (const v of m.vertices) r = Math.max(r, Math.abs(v[0]), Math.abs(v[1])); shines.set(m, paint(m, 300, .47 / r, [[255, 255, 255]])[0]); } return shines.get(m); };       // a ship in white, for the depot
  function glow(m) { if (!glows.has(m)) glows.set(m, paint(m, 128, m.unit / 6, [[64, 255, 255], [255, 64, 64]])); return glows.get(m); }
  function paint(m, N, scale, tones) {                          // scale: the part of the picture that one unit of the model takes
    const S = 2 * N, far = new Float32Array(S * S).fill(-1e9), lit = new Float32Array(S * S), k = scale * S, P = m.vertices;
    for (const f of m.faces) {
      const [A, B, C] = f.i.map(i => [S / 2 + P[i][1] * k, S / 2 + P[i][0] * k, P[i][2]]), T = f.uv || [[0, .5], [0, .5], [0, .5]], d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-6) continue;
      const lo = q => Math.max(0, Math.floor(Math.min(A[q], B[q], C[q]))), hi = q => Math.min(S - 1, Math.ceil(Math.max(A[q], B[q], C[q])));
      for (let y = lo(1), y1 = hi(1), x1 = hi(0); y <= y1; y++) for (let x = lo(0); x <= x1; x++) {
        const X = x + .5 - A[0], Y = y + .5 - A[1], b = (X * (C[1] - A[1]) - Y * (C[0] - A[0])) / d, c = (Y * (B[0] - A[0]) - X * (B[1] - A[1])) / d, a = 1 - b - c; if (a < 0 || b < 0 || c < 0) continue;
        const z = a * A[2] + b * B[2] + c * C[2], i = y * S + x; if (z > far[i]) { far[i] = z; lit[i] = weave(a * T[0][0] + b * T[1][0] + c * T[2][0], a * T[0][1] + b * T[1][1] + c * T[2][1]); }
      }
    }
    return tones.map(tone => {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = N; const p = g.createImageData(N, N);
      for (let i = 0; i < N * N; i++) { const o = 2 * (Math.floor(i / N) * S + i % N); let n = 0, l = 0; for (const j of [o, o + 1, o + S, o + S + 1]) if (far[j] > -1e9) { n++; l += lit[j]; } if (n) { for (let q = 0; q < 3; q++) p.data[4 * i + q] = tone[q] * Math.pow(l / n, .65); p.data[4 * i + 3] = 255 * n / 4; } }
      g.putImageData(p, 0, 0); return c;
    });
  }
  function plan(h, c) {                                         // the station: every part glows blue when it is whole and red when it is worn, and is faint when it is gone
    const w = c.wide, t = c.high, g = canvas(c, w, t), span = q => { const L = h.modules.map(m => m[q]), a = Math.min(...L), b = Math.max(...L); return [(a + b) / 2, b - a + 1.9]; }, [mx, sx] = span('x'), [my, sy] = span('y'), k = Math.min(w / sx, t / sy, t / 4);
    g.imageSmoothingQuality = 'high'; g.translate(w / 2, t / 2); for (const m of h.modules) {
      const [blue, red] = glow(partOf(m)), v = m.alive ? Math.min(1, Math.max(0, m.shield / m.full)) : 0; g.save(); g.translate((m.x - mx) * k, (my - m.y) * k); g.rotate(m.dir * Math.PI / 2);
      for (const [p, a] of m.alive ? [[blue, Math.sqrt(v)], [red, Math.sqrt(1 - v)]] : [[blue, .1], [red, .1]]) if (a) { g.globalAlpha = a; g.drawImage(p, -1.5 * k, -1.5 * k, 3 * k, 3 * k); } g.restore();
    }
  }
  function player(o, n) {
    const d = el('div', 'mrowp' + (o === us() ? ' me' : '') + (o.out ? ' out' : '')), name = o === M.me ? el('span', 'nm', o.call) : raw('span', 'nm', M.nameOf(o)), i = el('img'); i.src = icon(o); i.alt = ''; i.title = `T${o.level} ${o.name}`; d.dataset.id = o.id; if (n) d.append(raw('span', 'no', n + '.')); for (const m of V.medals.get(o) || []) { const b = raw('i', '', m[0]); b.style.color = m[1]; b.title = m[2]; d.append(b); } d.append(name); d.append(raw('span', 'sc', o.sdc ? `${o.sdc.win}-${o.sdc.draw}-${o.sdc.loss}` : o.race && !M.over ? (o.race.best ? M.mod.time(o.race.best) : '–') : o.dm ? '●'.repeat(Math.min(9, o.dm.wins)) + ' ' + o.dm.points : M.set.mode === 'battleroyale' ? String(o.kills) : String(Math.round(o.score))), i); if (M.set.mode === 'battleroyale') d.title = 'Destroyed ships'; if (o.sdc) d.title = 'Won - drawn - lost'; if (o.race) d.title = 'Best lap'; return d;
  }
  function board() {
    const now = performance.now(); if (now < V.boardAt) return; V.boardAt = now + 300; medals(); const team = M.set.mode === 'team', left = M.set.finalTime * 60 - M.tick / TICK, time = mmss(M.tick / TICK), alive = M.ships.filter(o => !o.out).length, big = !hud.classList.contains('small'), all = M.table();
    put(H.clock, time); if (M.mod) { modBoard(all, big, alive); return; } if (!H.mapName.textContent) H.mapName.textContent = fill('Map {0}', M.set.pattern); const more = team ? null : M.final ? fill('Ships left: {0}', alive) : fill('Last phase in {0}', mmss(left)); if (big) { H.info.replaceChildren(); H.under.replaceChildren(el('span', '', fill('Ships: {0}', alive)), ...(more && !M.final ? [el('span', '', more)] : [])); } else H.info.replaceChildren(raw('p', '', time), ...(more ? [el('p', 'dim', more)] : []));
    if (V.page >= pages()) V.page = 0; const shown = V.page >= 0 && !V.done, h = team ? order()[Math.max(0, V.page)] : null; H.board.hidden = !shown && !big; H.sheet.hidden = !shown; H.map.hidden = shown && hud.classList.contains('tight'); H.tab.setAttribute('aria-pressed', String(shown));
    H.board.style.setProperty('--c', team ? hsl(K.HUES[h.team], 50, 80) : hsl(M.hueOf(us()), 50, 80)); H.map.style.setProperty('--c', hsl(M.hueOf(us()), 50, 80)); const title = team ? K.TEAMS[h.team] : 'Scoreboard'; if (V.title !== title) { V.title = title; H.team.replaceChildren(el('span', '', title)); } put(H.mark, TOUCH.matches ? (pages() > 1 ? `${V.page + 1}/${pages()}` : '×') : 'TAB'); H.board.classList.toggle('hit', team && h.alive && M.tick - h.hit < 3 * TICK); if (!shown) return;
    const out = [], sub = el('div', 'mbsub2'); if (big) { sub.append(raw('span', '', team ? h.name : time), raw('kbd', '', 'TAB')); out.push(sub); }
    if (!team) { const at = all.indexOf(us()), ten = big ? Math.max(5, V.room + 6) : V.room === 6 ? 7 : 10, L = all.slice(0, ten).map((o, i) => [o, i + 1]); if (at >= ten) L[ten - 1] = [us(), at + 1]; out.push(...L.map(q => player(...q))); H.sheet.replaceChildren(...out); return; }
    const L = all.filter(o => o.team === h.team), at = L.indexOf(us()), S = L.slice(0, V.room); if (at >= V.room) S[V.room - 1] = us();
    if (h.alive) {
      const box = el('div', 'mbs'), sw = parseInt(hud.style.getPropertyValue('--sw')), low = hud.classList.contains('low'), c = Object.assign(raw('canvas'), { wide: big ? sw - 60 : low ? 132 : 190, high: big ? Math.round(.6 * sw) : low ? 84 : 118 }), n = raw('span', 'cnt', L.filter(o => !o.out).length + ' '), pic = el('img'), g = el('div', 'mbg'), i = raw('i'), cap = M.capacity(h), torn = h.modules.some(m => !m.alive); c.style.width = c.wide + 'px'; c.style.height = c.high + 'px'; pic.src = icon(us()); pic.alt = ''; n.append(pic);
      i.style.width = 100 * Math.min(1, h.gems / cap) + '%'; g.append(i, raw('span', '', String(Math.floor(h.gems))), raw('span', 'cap', String(cap))); if (torn) { const w = el('u', '', 'Repair'); w.title = 'A lost part comes back when the station has this many gems'; w.style.left = 100 * M.fixAt(h) / cap + '%'; g.append(w); }
      box.append(c, n, raw('b', 'warn', '▲')); const row = el('div', 'mbl'); row.append(art('gem'), g, raw('b', '', 'Lv' + h.level)); const st = el('div', 'mbst'); st.append(box, row); out.push(st); plan(h, c);
    } else out.push(el('p', 'dim', 'Station destroyed')); const list = el('div', 'mbp'); list.append(...S.map(o => player(o))); out.push(list); H.sheet.replaceChildren(...out);
  }
  const MAP = {};                                             // the modes of the game have no map of their own
  function modBoard(all, big, alive) {                          // a mod: the players of each team, or all of them in the order that its rules give
    const F = M.mod.field || MAP, T = M.mod.teams; if (F === MAP) { if (!H.mapName.textContent) H.mapName.textContent = fill('Map {0}', M.set.pattern); } else if (V.field !== F) { V.field = F; H.mapName.replaceChildren(raw('span', '', F.name)); H.mapName.title = F.name; } H.info.replaceChildren(); if (big) H.under.replaceChildren(el('span', '', fill('Ships: {0}', alive)), ...(F.rows ? [el('span', 'cut', fill('Map by {0}', F.by))] : []));
    if (V.page >= pages()) V.page = 0; const shown = V.page >= 0 && !V.done, mine = us().team || 0, t = T ? (V.page > 0 ? 1 - mine : mine) : null, c = hsl(T ? T[t].hue : M.hueOf(us()), 50, 80), title = T ? T[t].name : 'Scoreboard'; H.board.hidden = !shown && !big; H.sheet.hidden = !shown; H.map.hidden = shown && hud.classList.contains('tight'); H.tab.setAttribute('aria-pressed', String(shown)); H.board.classList.remove('hit');
    H.board.style.setProperty('--c', c); H.map.style.setProperty('--c', hsl(M.hueOf(us()), 50, 80)); if (V.title !== title) { V.title = title; H.team.replaceChildren(el('span', '', title)); } put(H.mark, TOUCH.matches ? (pages() > 1 ? `${V.page + 1}/${pages()}` : '×') : 'TAB'); if (!shown) return;
    const L = all.map((o, i) => [o, i + 1]).filter(q => !T || q[0].team === t), room = big ? Math.max(5, V.room + 6) : V.room === 6 ? 7 : 10, at = L.findIndex(q => q[0] === us()), S = L.slice(0, room); if (at >= room) S[room - 1] = L[at]; const out = S.map(([o, n]) => player(o, T && T.length > 1 ? 0 : n)); if (big) { const sub = el('div', 'mbsub2'); sub.append(R.is(M.set.mode) ? el('span', '', NAME(M.set.mode)) : raw('span', '', NAME(M.set.mode)), raw('kbd', '', 'TAB')); out.unshift(sub); } H.sheet.replaceChildren(...out);
  }
  const SHELF = ['rocket', 'mine', 'mining', 'attack', 'defense', 'heavy', 'missile', 'torpedo'];       // the order of the store in the game
  const lined = new WeakMap(), rims = m => { if (lined.has(m)) return lined.get(m); const n = 96, c = document.createElement('canvas'), g = c.getContext('2d'), i = new Image(); c.width = c.height = n; const done = new Promise(ok => { i.onload = () => { const s = .92, p = n * (1 - s) / 2; for (let a = 0; a < 16; a++) g.drawImage(i, p + 2.2 * Math.cos(a * Math.PI / 8), p + 2.2 * Math.sin(a * Math.PI / 8), n * s, n * s); g.globalCompositeOperation = 'destination-out'; g.drawImage(i, p, p, n * s, n * s); ok(c.toDataURL()); }; }); i.src = icon({ model: m }); lined.set(m, done); return done; };       // the outline of a weapon as a line
  function dock(again) {                                        // in the depot: gems that become credits, the ship, its lasers, the weapon store. It is built once and then only changed, so that a click never meets a new button
    const me = M.me; if (!me.dock && !me.shopping) return; H.dock.hidden = false; H.dock.classList.toggle('market', !me.dock); H.dock.style.setProperty('--c', hsl(M.hueOf(me), 50, 80));
    if (!again || !V.store) {
      const S = V.store = { credits: raw('b'), gems: raw('b'), sum: raw('b'), stay: raw('b', 'mstay'), pic: el('canvas', 'mdship'), items: [] }, head = el('div', 'mdhead'), name = el('b'), out = el('button', 'go', 'Exit'), list = el('div', 'mstore'), side = el('div', 'mdside'), main = el('div', 'mdmain'), foot = el('div', 'mdfoot'), cash = el('span', 'mcash'), swap = el('button', 'mswap'), pair = (pic, v, tip) => { const d = el('span'); d.title = tip; d.append(art(pic), v); return d; };
      name.append(...(me.dock ? [raw('span', '', me.dock.station.name + ' - ')] : []), el('span', '', 'Weapon store')); cash.title = 'Credits'; cash.append(S.credits, art('card')); head.append(name, cash); if (me.dock) out.title = 'Leave the depot'; out.onclick = undock;
      swap.append(pair('gem', S.gems, 'Gems'), art('to'), pair('card', S.sum, 'Credits'), S.word = el('small')); swap.onclick = () => { M.donate(me); dock(true); viewer.canvas.focus({ preventScroll: true }); }; const hull = S.hull = el('div', 'mhull'); S.swap = swap; hull.append(S.pic); side.append(swap, hull);
      if (M.set.healing && me.dock) { const b = S.mode = el('button', 'mlaser'), words = el('span'); words.append(el('small', '', 'Lasers operation'), el('b', 'off', 'Offensive'), el('b', 'heal', 'Healing')); b.append(art('bolt'), words, raw('i', '', '✚')); b.title = 'My shots heal friends and the station'; b.onclick = () => { me.heal = !me.heal; dock(true); }; hull.append(b); }
      const goods = [...K.STORE, ...K.PODS]; for (const type of SHELF) { const [, price, n = 1] = goods.find(q => q[0] === type), pod = !!PodCore.TYPES[type], b = el('button'), p = raw('i'), own = raw('em'); b.append(el('span', 'nm', (pod ? PodCore : W).TYPES[type].name), p, own, raw('span', 'n', n > 1 || !pod ? 'x' + n : ''), raw('span', 'pr', String(price))); b.onclick = () => { M.buy(me, type); dock(true); }; if (pod) b.title = 'A ship has room for as many pods as its tier'; S.items.push({ type, price, pod, b, p, own }); list.append(b); }
      foot.append(S.stay, out); main.append(list, foot); H.dock.replaceChildren(head, side, main);
    }
    const S = V.store; put(S.credits, String(me.credits)); put(S.sum, String(me.credits)); put(S.gems, String(Math.floor(me.gems))); put(S.stay, me.dock ? String(Math.max(0, Math.ceil(me.stay / TICK))) : ''); if (S.mode) S.mode.setAttribute('aria-pressed', String(me.heal));
    S.swap.disabled = me.gems < 1; S.swap.setAttribute('aria-pressed', String(!!me.giving)); const word = me.giving ? (me.dock ? 'Stop donating' : 'Stop') : me.dock ? 'Donate gems' : 'Turn gems into credits'; if (S.said !== word) { S.said = word; S.word.replaceWith(S.word = el('small', '', word)); }
    if (S.seen !== me.model) { S.seen = me.model; const g = canvas(S.pic, 150, 150); g.translate(75, 75); g.rotate(Math.PI); g.drawImage(shine(me.model), -75, -75, 150, 150); }
    for (const q of S.items) { const model = (q.pod ? StudioPods : StudioArms).model(q.type), n = q.pod ? me.pods.filter(p => p.type === q.type).length : me.ammo[q.type] || 0; if (q.model !== model) { q.model = model; rims(model).then(u => { if (q.model === model) q.p.style.setProperty('--p', `url(${u})`); }); } q.b.disabled = me.credits < q.price || q.pod && me.pods.length >= me.level; put(q.own, n ? String(n) : ''); q.own.title = 'On board'; }
  }
  function gave(n) {                                            // the number at every gift, over the ship in the window (where that is not shown, over the gems)
    const S = V.store; if (!S || H.dock.hidden) return; const box = S.pic.offsetWidth ? S.hull : S.swap, q = raw('span', 'mgave'); q.append(art('gem'), raw('b', '', String(n))); q.onanimationend = () => q.remove(); box.append(q); dock(true);
  }
  function store() { if (!flies() || !M.market(M.me)) return; chat(false); if (M.me.shopping) dock(); else H.dock.hidden = true; figures(0); }       // Survival: open or close the weapon store
  function undock() { if (flies() && (M.leave(M.me) || M.me.shopping && M.market(M.me, false))) H.dock.hidden = true; if (M) viewer.canvas.focus({ preventScroll: true }); }
  // The signals: a field of words at the left edge, those of the mode. It closes after four words or six seconds
  function words() { S1.words(H.chat, M.talk, c => { speak(c); viewer.canvas.focus({ preventScroll: true }); }); }
  function chat(on = H.chat.hidden) { if (on && (!flies() || !M.alive(M.me) || M.me.dock || M.me.shopping)) return; H.chat.hidden = !on; H.talk.setAttribute('aria-pressed', String(on)); V.words = 0; V.chatAt = performance.now(); }
  function speak(c) { if (!flies() || !M.say(M.me, c)) return; V.chatAt = performance.now(); if (++V.words >= 4) chat(false); }
  function table() {
    const T = el('table'), tr = el('tr'); for (const h of ['', 'Pilot', 'Ship', 'Score', 'Destroyed', 'Lost']) tr.append(el('th', '', h)); T.append(tr); M.table().forEach((o, i) => { const r = el('tr', (o === M.me ? 'me' : '') + (o.out && !M.over ? ' out' : '')), name = raw('td', '', M.over ? o.call : M.nameOf(o)); name.style.color = hueAt(o) === null ? '' : hsl(M.hueOf(o)); if (o === M.me) delete name.dataset.noi18n; r.append(raw('td', '', String(i + 1)), name, raw('td', '', `T${o.level} ${o.name}`), raw('td', '', o.dm ? `${o.dm.wins} / ${o.score}` : String(Math.round(o.score))), raw('td', '', String(o.kills)), raw('td', '', String(o.deaths))); T.append(r); }); const box = el('div', 'mtable'); box.append(T); return box;
  }
  // The menu, in the place of the board and the radar as in the game: what to do, your figures, and the ships of the series as a tree (tier 1 at the bottom)
  function menu(again, set) {
    const me = us(), on0 = flies(), head = el('div', 'mbh'), x = el('button', 'mesc'), list = el('div', 'mopts'), b = (t, f) => { const q = el('button', '', t); q.onclick = f; list.append(q); return q; }; x.setAttribute('aria-label', 'Close'); x.append(raw('i', '', '×'), raw('kbd', '', 'Esc')); x.onclick = () => pause(false); head.append(el('b', '', 'Options'), x);
    H.menu.style.setProperty('--c', hsl(M.hueOf(me), 50, 80)); const go = b('Resume', () => pause(false)), root = document.documentElement; if (root.requestFullscreen) { const f = b(document.fullscreenElement ? 'Leave fullscreen' : 'Fullscreen', () => { const on = !document.fullscreenElement; Promise.resolve(on ? root.requestFullscreen() : document.exitFullscreen()).then(() => { f.textContent = on ? 'Leave fullscreen' : 'Fullscreen'; }).catch(() => {}); }); } b('Start again', again); b('New settings', set); b('Leave the match', stop);
    const nums = el('div', 'mnums'); for (const [pic, t, v] of [['skull', 'Kills', me.kills], ['wreck', 'Deaths', me.deaths], ...(M.set.mode === 'team' ? [['gem', 'Gems donated', me.given]] : [])]) { const d = el('div'); d.append(art(pic), el('span', '', t), raw('b', '', String(Math.round(v)))); nums.append(d); }
    const help = el('details'), sum = el('summary', '', 'Controls'), p = el('p', 'dim'); if (!on0) p.append(el('span', '', 'You watch: the arrow keys, the list of players or a click on a ship choose whom the camera follows.')); else if (matchMedia('(pointer: coarse)').matches) p.append(el('span', '', 'Steering circle: the ship turns to where you push the knob; pushed past the inner ring it also thrusts')); else p.append(el('span', '', 'Mouse: aim, left button fires, right button thrusts. Arrow keys, Space: turn, thrust, fire.'), ' ', ...(fixed() ? [el('span', '', 'Numbers: choose a ship or use an ability, Ctrl: RCS, Tab: next board.')] : [el('span', '', '1 to 8: stats, 9 and 0: next ship, Alt or E: launch, Shift: next weapon, Ctrl: RCS, Tab: next board, Enter: leave the depot.')]), ...(H.talk.hidden ? [] : [' ', el('span', '', 'C: signals.')]), ...(!H.swap.hidden ? [' ', el('span', '', '0: the ships of the mod.')] : []), ...(!H.reset.hidden ? [' ', el('span', '', 'R: back to the track.')] : []), ...(H.shop.hidden ? [] : [' ', el('span', '', 'W: weapon store.')])); help.append(sum, p);
    const one = el('div', 'mone'); if (fixed() && R.is(M.set.mode)) { one.append(list, nums, help); H.menu.replaceChildren(head, one); go.focus({ preventScroll: true }); return; }
    if (fixed()) { const by = el('p', 'dim', fill('Mod by {0}. The ships of a series belong to their authors.', modOf(M.set.mode).by)); one.append(list, nums, help, by); H.menu.replaceChildren(head, one); go.focus({ preventScroll: true }); return; } one.append(list, nums, help); H.menu.replaceChildren(head, one, tree()); H.menu.classList.toggle('manyships', M.by.size > 0 && +H.menu.querySelector('.mtree svg').getAttribute('width') > 260); const c = H.menu.querySelector('.mtree > div'), at = H.menu.querySelector('.now'); if (at) c.scrollLeft = at.getBoundingClientRect().left - c.getBoundingClientRect().left - c.clientWidth / 2; go.focus({ preventScroll: true });
  }
  function tree() {
    const me = us(), all = [...M.by.values()], top = Math.max(...all.map(e => e.level)), low = Math.min(...all.map(e => e.level)), rows = []; let was = null;
    for (let l = low; l <= top; l++) {                          // each tier in the order of the ships that lead to it, so that few lines cross
      const L = all.filter(e => e.level === l); if (was && was.length) { const at = c => { const P = was.map((e, i) => (e.next.includes(c) ? i : -1)).filter(i => i >= 0); return P.length ? P.reduce((a, b) => a + b, 0) / P.length : -1; }, share = Math.max(0, was.length - 1) / Math.max(1, L.length - 1), place = new Map(L.map((e, i) => { const v = at(e.code); return [e, v < 0 ? i * share : v]; })); L.sort((a, b) => place.get(a) - place.get(b) || a.code - b.code); } rows.push(L); if (L.length) was = L;
    }
    const wide = Math.max(...rows.map(L => L.length)), P = Math.max(26, Math.min(38, 246 / wide)), high = hud.classList.contains('short') ? 33 : 38, W1 = Math.max(246, wide * P), h = rows.length * high, spot = new Map(), used = new Set([...me.past.map(q => q.code), me.code]), open = new Set(), walk = c => { if (open.has(c)) return; open.add(c); const e = M.by.get(c); if (e) e.next.forEach(walk); }; walk(me.code);
    rows.forEach((L, i) => L.forEach((e, k) => spot.set(e.code, [W1 / 2 + (k - (L.length - 1) / 2) * P, h - (i + .5) * high]))); const svg = draw2('svg', { width: W1, height: h, viewBox: `0 0 ${W1} ${h}` }), name = raw('p', '', `T${me.level} ${me.name}`), todo = [];
    for (let i = 1; i < rows.length; i++) svg.append(draw2('path', { d: `M0 ${i * high}H${W1}`, class: 'floor' }));
    for (const last of [false, true]) for (const e of all) for (const c of e.next) { const b = spot.get(c), a = spot.get(e.code), on = used.has(e.code) && used.has(c); if (b && on === last) svg.append(draw2('path', { d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`, class: on ? 'used' : open.has(e.code) ? 'open' : '' })); }
    for (const e of all) { const [x, y] = spot.get(e.code), r = .4 * Math.min(P, high), pic = draw2('image', { x: x - .74 * r, y: y - .74 * r, width: 1.48 * r, height: 1.48 * r }), t = draw2('title', {}, `T${e.level} ${e.name}`), g = draw2('g', { class: (used.has(e.code) ? 'used' : open.has(e.code) ? 'open' : '') + (e.code === me.code ? ' now' : ''), 'data-noi18n': '' }, draw2('circle', { cx: x, cy: y, r }), pic, t); g.onpointerenter = g.onclick = () => put(name, `T${e.level} ${e.name}`); svg.append(g); todo.push([e, pic]); }
    const box = el('div', 'mtree'), roll = el('div'); roll.append(svg); box.append(name, roll); const more = () => { if (!M || !box.isConnected || H.menu.hidden) return; const end = performance.now() + 12; while (todo.length && performance.now() < end) { const [e, pic] = todo.shift(); try { pic.setAttribute('href', icon(M.kit(e))); } catch (er) {} } if (todo.length) setTimeout(more, 4); }; setTimeout(more, 0); return box;       // (a long series is drawn little by little)
  }
  function overlay(kind) {                                      // '' none, pause, out (you are out, the others go on), end
    V.panel = kind; const side = kind === 'pause'; H.panel.hidden = !kind || side; H.menu.hidden = !side; hud.classList.toggle('menuon', side); if (!kind) return; const top = H.panel.querySelector('.mtable'), at = top ? top.scrollTop : 0, out = [], row = el('div', 'mrowb'), b = (t, f, main) => { const x = el('button', main ? 'go' : '', t); x.onclick = f; row.append(x); return x; };
    const again = () => { overlay(''); begin(); }, set = () => { stop(); open(); };
    if (side) { menu(again, set); return; }
    if (kind === 'out') { out.push(el('h3', '', 'You are out')); b('Watch', () => overlay(''), true); b('Start again', again); b('Leave the match', stop); out.push(table()); }
    else if (kind === 'end') { const o = M.over, won = M.me && (o.team !== null && o.team !== undefined ? o.team === M.me.team : o.ship === M.me); out.push(el('h3', '', o.won ? 'All waves are beaten' : o.lost ? fill('The aliens won in wave {0}', o.wave) : won ? 'You win' : o.draw ? 'A draw' : o.team !== null && o.team !== undefined ? fill('The {0} team wins', M.mod ? M.mod.teams[o.team].name : K.TEAMS[o.team]) : o.ship ? fill('{0} wins', o.ship.call) : 'Nobody is left'), el('p', 'dim', fill('Time: {0}', mmss(o.tick / TICK)))); b('Start again', again, true); b('New settings', set); b('Leave the match', stop); out.push(table()); }
    out.push(row); H.panel.replaceChildren(...out); const t2 = H.panel.querySelector('.mtable'); if (t2) t2.scrollTop = at; const f = row.querySelector('.go'); if (f) f.focus({ preventScroll: true });
  }
  function pause(on = !V.paused) { if (V.done) { overlay(V.panel ? '' : 'end'); return; } V.paused = on; H.stats.classList.remove('open'); release(); overlay(on ? 'pause' : ''); if (!on) viewer.canvas.focus({ preventScroll: true }); }

  /* ----- steering, as in the test flight ----- */
  const aimAt = e => { const r = viewer.rect(), h = Math.max(1, r.height / 2); V.at = { x: (e.clientX - r.left - r.width / 2) / h, y: (r.top + r.height / 2 - e.clientY) / h }; V.turn = 0; }, centre = () => { if (V) V.stick = null; H.knob.style.transform = ''; H.stick.classList.remove('on', 'go'); };
  const release = () => { if (M && M.me) { Object.assign(M.me.u, { thrust: false, back: false, fire: false, launch: false }); V.turn = 0; V.buttons = 0; V.touch = null; centre(); } };
  const nextArm = (by = 1) => { if (!flies()) return; const me = M.me, L = K.STORE.map(q => q[0]).filter(t => me.ammo[t] > 0); if (L.length) me.arm2 = L[(L.indexOf(me.arm2) + by + L.length) % L.length]; };
  const squeeze = on => { if (flies()) { M.me.u.launch = on; if (on) V.tap = true; } }, setRcs = () => { if (flies()) M.me.u.rcs = !M.me.u.rcs; };
  function bind() {
    const box = viewer.canvas.parentElement, mine = e => M && e.target === viewer.canvas, eat = e => { e.preventDefault(); e.stopPropagation(); }, on = (type, f) => box.addEventListener(type, e => { if (mine(e)) { eat(e); f(e); } }, { capture: true, passive: false }), circle = () => H.stick.getClientRects().length > 0;
    H.radar.addEventListener('pointerdown', visit); const buttons = e => { if (!flies()) return; const b = e.buttons, was = V.buttons || 0, u = M.me.u; V.buttons = b; if ((b ^ was) & 1) u.fire = !!(b & 1); if ((b ^ was) & 2) u.thrust = !!(b & 2); };
    on('pointerdown', e => { viewer.canvas.focus({ preventScroll: true }); try { viewer.canvas.setPointerCapture(e.pointerId); } catch (er) {} if (V.paused) return; if (!flies()) { FC.down(e); return; } if (e.pointerType !== 'touch' || !circle()) aimAt(e); if (e.pointerType === 'touch') { if (small()) H.stats.classList.remove('open'); if (V.touch == null && !circle()) { V.touch = e.pointerId; M.me.u.thrust = true; } } else buttons(e); });
    on('pointermove', e => { if (V.paused) return; if (!flies()) { FC.move(e); return; } if (e.pointerType !== 'touch') { aimAt(e); buttons(e); } else if (e.pointerId === V.touch) aimAt(e); });
    const lift = e => { FC.up(e); if (e.pointerType !== 'touch') buttons(e); else if (e.pointerId === V.touch) { V.touch = null; if (M.me) M.me.u.thrust = false; } }; on('pointerup', lift); on('pointercancel', lift); for (const t of ['contextmenu', 'dblclick', 'click', 'auxclick']) on(t, () => {});
    on('wheel', e => { if (!flies()) { if (!V.paused) FC.wheel(e); return; } V.roll += e.deltaY * (e.deltaMode ? 33 : 1); if (Math.abs(V.roll) >= 90) { nextArm(Math.sign(V.roll)); V.roll = 0; } }); addEventListener('blur', release);
    const HELD = { ArrowUp: 'thrust', ArrowDown: 'back', ' ': 'fire' }, TURN = { ArrowLeft: 1, ArrowRight: -1 };
    document.addEventListener('keydown', e => {
      if (!M || document.querySelector('dialog[open]')) return; const button = e.target && e.target.closest && e.target.closest('.matchhud button, .matchhud input'), free = !V.paused && !(V.panel === 'end' || V.panel === 'out');
      if (e.key === 'Escape') { eat(e); if (e.repeat) return; if (!H.chat.hidden) chat(false); else if (flies() && M.me.shopping) store(); else pause(); return; } if (!free) { if (!button && e.key !== 'Tab') eat(e); else e.stopPropagation(); return; }
      if (e.key === 'Tab') { eat(e); if (!e.repeat) turn(); return; } if (!flies()) { if (FC.key(e)) eat(e); else if (TURN[e.key]) { eat(e); if (!e.repeat) follow(-TURN[e.key]); } else if (!button) { eat(e); } else e.stopPropagation(); return; } if (e.key === 'Control') { if (!e.repeat) setRcs(); e.stopPropagation(); return; } const command = e.ctrlKey || e.metaKey; if (command && !HELD[e.key] && !TURN[e.key]) { e.stopPropagation(); return; }
      const letter = /^Key([A-Z])$/.exec(e.code); if (letter && !e.altKey) { if (!H.chat.hidden && letter[1] !== 'C') { eat(e); if (!e.repeat && M.talk[letter[1]]) speak(letter[1]); return; } if (letter[1] === 'C' && !H.talk.hidden) { eat(e); if (!e.repeat) chat(); return; } if (letter[1] === 'R' && !H.reset.hidden) { eat(e); if (!e.repeat) M.mod.reset(M.me); return; } if (letter[1] === 'W' && M.set.mode === 'survival') { eat(e); if (!e.repeat) store(); return; } }
      if (e.key === 'Alt' || e.code === 'KeyE') { if (!e.repeat) squeeze(true); eat(e); return; } if (e.key === 'Shift') { if (!e.repeat) nextArm(); eat(e); return; } const digit = /^Digit(\d)$/.exec(e.code), u = M.me.u;
      if (digit) { if (!e.repeat) { const n = +digit[1]; if (fixed()) { if (H.able.childNodes.length) { if (n) M.mod.use(M.me, n - 1); } else if (!n) { if (!H.swap.hidden) ships(); } else if (H.offer.childNodes.length) take(n - 1); } else if (n >= 1 && n <= 8) { M.upgrade(M.me, n - 1); figures(0); } else evolve(n ? 0 : 1); } } else if (HELD[e.key]) u[HELD[e.key]] = true; else if (TURN[e.key]) { V.turn = TURN[e.key]; V.at = null; } else if (e.key === 'Enter') { if (M.me.dock || M.me.shopping) undock(); else if (button) return; }
      eat(e);                                                   // the letters of the editor must not change the ship during a match
    }, true);
    document.addEventListener('keyup', e => { if (!flies()) return; if (e.key === 'Alt' || e.code === 'KeyE') { squeeze(false); eat(e); } else if (HELD[e.key]) M.me.u[HELD[e.key]] = false; else if (TURN[e.key] === V.turn && V.turn) { V.turn = 0; M.me.u.aim = M.me.s.r; } }, true);
    const steer = e => { if (!flies()) return; const r = H.stick.getBoundingClientRect(), u = M.me.u, v = C.stick(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY, r.width / 2, u.thrust); H.knob.style.transform = `translate(${v.x}px, ${-v.y}px)`; H.stick.classList.toggle('go', v.thrust); V.at = null; V.turn = 0; u.thrust = v.thrust; if (v.aim != null) u.aim = v.aim; };
    H.stick.addEventListener('pointerdown', e => { e.preventDefault(); if (!M || V.stick != null) return; if (small()) H.stats.classList.remove('open'); H.stick.setPointerCapture(e.pointerId); V.stick = e.pointerId; H.stick.classList.add('on'); steer(e); }); H.stick.addEventListener('pointermove', e => { if (M && e.pointerId === V.stick) steer(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) H.stick.addEventListener(t, e => { if (M && e.pointerId === V.stick) { if (M.me) M.me.u.thrust = false; centre(); } });
    const hold = (b, a, z) => { b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (flies()) a(); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { if (M && M.me) z(); }); };
    hold(H.fire, () => { M.me.u.fire = true; }, () => { M.me.u.fire = false; }); hold(H.launch, () => squeeze(true), () => squeeze(false)); H.rcs.onclick = () => { setRcs(); figures(0); };
  }

  function init(o) { ({ viewer, run, own, front, script } = o); getShip = o.ship; recall(); $('matchBtn').onclick = () => { if (M) stop(); else open(); }; }
  return { init, open, stop, active: () => !!M, test: { match: () => M, view: () => V, aliens, begin: (mode1, set, ships, plan1, look) => { last = { mode: mode1, set, ships, plan: plan1, look }; if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1)); begin(); }, run: n => { while (n-- > 0 && M) tick(); V.mix = 1; viewer.drawStage(scene(performance.now())); figures(0); } } };
})();
