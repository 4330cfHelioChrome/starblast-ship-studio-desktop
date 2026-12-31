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
  return { program, plain, sort };
});

if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioMatch = (() => {
  const C = window.FlightCore, G = window.GemCore, W = window.ArmsCore, K = window.MatchCore, TICK = C.TICK, $ = id => document.getElementById(id), fill = (t, ...v) => t.replace(/\{(\d)\}/g, (m, i) => v[i]);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const raw = (tag, cls, text) => { const e = el(tag, cls, text); e.dataset.noi18n = ''; return e; };                // names are not translated
  const KEY = 'ship-studio:match', mmss = t => { const s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, hsl = (h, s = 100, l = 68) => `hsl(${h} ${s}% ${l}%)`;
  let viewer = null, run = null, own = () => null, getShip = () => null, front = () => {}, M = null, V = null, hud = null, H = {}, last = null;        // M: the match; V: the view of it; hud, H: its page parts; last: how the match was started

  /* ----- the settings window ----- */
  // [setting, label, explanation, kind]: x: a factor, n: a number, p: a share, else the texts of a list
  const FIELDS = [
    ['Players and map', [['teams', 'Teams', 'How many teams play. 0 in Survival: everyone for themselves', 'n'], ['bots', 'Bots', 'Ships that the computer flies, spread over all teams', 'n'], ['map', 'Map size', 'Squares of 10 units along each side. The map has no edge: what leaves it on one side comes back on the other', 'n'], ['pattern', 'Map pattern', 'The number of the asteroid field: the same number gives the same field', 'n'],
      ['lives', 'Lives', 'Destroyed as often as this, a ship falls back to the one before it', 'n'], ['maxLevel', 'Highest tier', 'Ships cannot be upgraded beyond this tier', 'n'], ['finalTime', 'Last phase after (min)', 'Then everyone has one life, nobody comes back, and gravity bends the way of every ship', 'n'], ['finalLevel', 'Last phase at tier', 'It also starts when a ship reaches this tier; 8 = never', 'n']]],
    ['Factors', [['crystal', 'Gems', 'How many gems an asteroid holds', 'x'], ['rocks', 'Asteroid strength', 'How much an asteroid can take', 'x'], ['speed', 'Ship speed', '1.2 in Team and Survival games', 'x'], ['friction', 'Friction', 'How quickly a ship loses its speed; 0 = it glides on', 'x'], ['damage', 'Damage', 'Of shots, weapons and collisions between ships', 'x'], ['shieldRegen', 'Shield regeneration', '', 'x'], ['energyRegen', 'Energy regeneration', '', 'x'],
      ['statCost', 'Cost of a stat upgrade', '1 = five gems for every tier of the ship', 'x'], ['shipCost', 'Cost of the next ship', 'It is also the size of the cargo: 1 = 20 × tier × tier gems', 'x']]],
    ['Stations', [['stationSize', 'Size', 'How many depots, spawn modules and structure parts a station has', ['Small', 'Average', 'Big', 'Huge']], ['stationCapacity', 'Upgrade cost', '1 = 800 gems for level 2, and twice as many for every further level', 'x'], ['stationShield', 'Shield', 'How much every part of a station can take', 'x'], ['stationRegen', 'Shield regeneration', '', 'x'], ['stationRepair', 'Repair cost', 'Gems that bring a destroyed part back, as a share of the upgrade cost', 'p']]],
  ];
  let dlg = null, D = null, mode = 'team', values = { team: {}, survival: {} }, choice = { set: '', cls: '', start: 0 }, ready = null, asked = 0;        // ready: the ships of the chosen series, as MatchCore.series
  const keepAll = () => { try { localStorage.setItem(KEY, JSON.stringify({ mode, values, choice })); } catch (e) {} };
  function recall() { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) { mode = o.mode === 'survival' ? 'survival' : 'team'; values = { team: { ...(o.values || {}).team }, survival: { ...(o.values || {}).survival } }; choice = { ...choice, ...o.choice }; } } catch (e) {} }
  const show = (kind, v) => (Array.isArray(kind) ? kind[v - 1] : kind === 'x' ? '×' + v : kind === 'p' ? Math.round(100 * v) + ' %' : String(v));
  function window1() {
    if (dlg) return; dlg = el('dialog', 'codedlg matchdlg'); dlg.setAttribute('aria-labelledby', 'matchTitle'); const head = el('div', 'dhead'), h = el('h2', '', 'Match'), x = el('button', 'dclose', '×'); h.id = 'matchTitle'; x.setAttribute('aria-label', 'Close'); x.onclick = () => dlg.close(); head.append(h, x);
    const note = el('p', 'dnote', 'A game like Team or Survival in Starblast.io, against ships that the computer flies. Ships of existing series are read live from the scripts of their authors and belong to them.');
    const top = el('div', 'mtop'), seg = el('span', 'seg'), lab = (t, e) => { const l = el('label'); l.append(el('span', '', t), e); top.append(l); return l; }; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Mode'); D = { modes: {}, rows: {}, groups: [] };
    for (const [k, t] of [['team', 'Team'], ['survival', 'Survival']]) { const b = el('button', '', t); b.onclick = () => { mode = k; draw(); keepAll(); }; D.modes[k] = b; seg.append(b); } top.append(seg);
    D.set = el('select'); lab('Ship series', D.set); D.set.onchange = () => { choice = { set: D.set.value, cls: '', start: 0 }; keepAll(); classes(); fetchSet(); };
    D.cls = el('select'); D.clsRow = lab('Class', D.cls); D.cls.onchange = () => { choice.cls = D.cls.value; choice.start = 0; keepAll(); fetchSet(); };
    D.start = el('select'); D.start.dataset.noi18n = ''; lab('First ship', D.start); D.start.onchange = () => { choice.start = +D.start.value; keepAll(); };
    D.skill = el('select'); for (const [k, t] of [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]) D.skill.add(new Option(t, k)); lab('Bots play', D.skill); D.skill.onchange = () => { values[mode].skill = D.skill.value; keepAll(); };
    const body = el('div', 'mbody'); for (const [title, list] of FIELDS) {
      const f = el('fieldset'), rows = []; f.append(el('legend', '', title));
      for (const [key, name, tip, kind] of list) {
        const [a, b, step] = K.LIMITS[key], l = el('label', 'mrow'), t = el('span', '', name), i = el('input'), o = el('output'); if (tip) l.title = tip; i.type = key === 'pattern' ? 'number' : 'range'; i.min = a; i.max = b; i.step = step; if (key === 'pattern') { o.hidden = true; l.classList.add('wide'); }
        i.oninput = () => { const v = K.settings(mode, { ...values[mode], [key]: i.value })[key]; values[mode][key] = v; o.textContent = show(kind, v); keepAll(); }; if (key === 'pattern') i.onchange = () => { i.value = values[mode].pattern; };
        l.append(t, i, o); f.append(l); D.rows[key] = { l, i, o, kind }; rows.push(key);
        if (key === 'pattern') { const r = el('button', 'dbtn ghost', 'Random'); r.onclick = e => { e.preventDefault(); values[mode].pattern = 1 + Math.floor(Math.random() * 9999); keepAll(); draw(); }; l.append(r); }
      }
      if (title === 'Stations') { const l = el('label', 'chk'); D.heal = el('input'); D.heal.type = 'checkbox'; l.title = 'In the depot a ship can switch its guns to healing: its shots then repair friends and the station'; l.append(D.heal, ' ', el('span', '', 'Healing')); D.heal.onchange = () => { values[mode].healing = D.heal.checked; keepAll(); }; f.append(l); }
      D.groups.push([f, rows]); body.append(f);
    }
    const foot = el('div', 'dfoot'); D.say = el('span', 'dim'); D.say.setAttribute('role', 'status'); const reset = el('button', 'dbtn ghost', 'Standard values'); reset.onclick = () => { values[mode] = {}; keepAll(); draw(); }; D.go = el('button', 'dbtn', 'Start'); D.go.onclick = () => { if (ready) { dlg.close(); start(); } }; const two = el('span', 'mgo'); two.append(reset, D.go); foot.append(D.say, two);
    dlg.append(head, note, top, body, foot); document.body.append(dlg);
  }
  function draw() {
    const s = K.settings(mode, values[mode]); for (const k in D.modes) D.modes[k].setAttribute('aria-pressed', String(k === mode)); D.skill.value = s.skill; D.heal.checked = s.healing;
    for (const k in D.rows) { const r = D.rows[k], on = K.has(k, mode); r.l.hidden = !on; if (!on) continue; if (k === 'teams') r.i.min = mode === 'team' ? 2 : 0; r.i.value = s[k]; r.o.textContent = show(r.kind, s[k]); }
    for (const [f, rows] of D.groups) f.hidden = !rows.some(k => K.has(k, mode));
  }
  let sets = null;
  async function sources() {                                   // the list of the series: the open one, the ship of the editor, and those of the game and its mods
    const put = () => {
      const t = own(), L = []; if (t && t.ships.length) L.push(['own', fill('Your series: {0}', t.name)]); for (const s of sets || []) L.push([s.id, `${s.name} (${s.count})`]); L.push(['one', 'Only the ship in the editor']);
      D.set.replaceChildren(...L.map(([v, name]) => { const o = new Option(name, v); if (v !== 'own' && v !== 'one') o.dataset.noi18n = ''; return o; })); if (!L.some(q => q[0] === choice.set)) choice = { set: sets || L[0][0] === 'own' ? L[0][0] : '', cls: '', start: 0 }; D.set.value = choice.set || L[0][0]; classes();
    };
    put(); if (sets) return; D.say.textContent = 'Loading the list of series…'; try { sets = await StudioSets.list(); put(); D.say.textContent = ''; } catch (e) { D.say.textContent = 'Could not load the list: ' + e.message; if (!choice.set) choice.set = D.set.value; }
  }
  function classes() { const s = (sets || []).find(q => q.id === choice.set), L = s ? s.classes : []; D.clsRow.hidden = !L.length; D.cls.replaceChildren(new Option('All classes', ''), ...L.map(c => { const o = new Option(c, c); o.dataset.noi18n = ''; return o; })); D.cls.value = L.includes(choice.cls) ? choice.cls : ''; }
  async function fetchSet() {
    const my = ++asked; ready = null; D.go.disabled = true; D.start.replaceChildren(); const id = choice.set; let r = null, note = '';
    try {
      if (id === 'one') { const s = getShip(); if (!s) throw new Error('there is no ship'); const level = Math.max(1, Math.min(7, Math.round(s.level) || 1)); r = [{ code: 100 * level + 1, name: s.name || 'Ship', ship: s, next: [] }]; }
      else if (id === 'own') { const t = own(); if (!t) throw new Error('no series is open'); const code = new Map(t.ships.map(s => [s.id, s.code])); r = t.ships.map(s => ({ code: s.code, name: s.name, ship: s.ship || getShip(), next: s.next.map(i => code.get(i)).filter(Boolean) })); }
      else { D.say.textContent = 'Loading the ships…'; const q = await StudioSets.load(id, choice.cls, (n, all) => { if (my === asked) D.say.textContent = fill('Loading the ships… {0} of {1}', n, all); }); r = q.ships; if (q.failed.length) note = fill('Not readable: {0}', q.failed.slice(0, 6).join(', ') + (q.failed.length > 6 ? ' …' : '')); }
      const L = K.series(r).filter(s => C.stat(((s.ship.specs || {}).ship || {}).speed, 1) > 0); if (!L.length) throw new Error('no ship has the stats to fly'); if (my !== asked) return;
      ready = L; D.start.replaceChildren(...L.map(s => new Option(`T${s.level} · ${s.name}`, s.code))); D.start.value = L.some(s => s.code === choice.start) ? choice.start : L[0].code; choice.start = +D.start.value; D.go.disabled = false; D.say.textContent = note || fill('Ships: {0}', L.length);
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
  function start() {
    front(); if (window.Workspace && $('fireBtn').getAttribute('aria-pressed') === 'true') $('fireBtn').click(); if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1)); last = { mode, set: { ...values[mode], start: choice.start }, ships: ready }; begin();
  }
  function begin() {
    if (M) cease(); page(); const set = K.settings(last.mode, last.set);
    try { M = K.create({ set, ships: last.ships, build: s => ShipModel.build(s), hull: m => { const p = partOf(m); let r = outlines.get(p); if (!r) outlines.set(p, r = C.outline(p).radii); return r; } }); } catch (e) { viewer.toast('The match could not be started: ' + e.message); return; }
    M.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const s = M.me.s;
    V = { rest: 0, mix: 1, last: 0, hud: -1e9, cam: { x: s.x, y: s.y, pace: 0, zoom: 1 }, was: null, at: null, turn: 0, buttons: 0, roll: 0, stick: null, touch: null, tap: false, paused: false, news: [], watch: null, done: false, rank: new Map(), page: 0, map: null, used: new Set(), auto: true };
    if (set.mode === 'team') loadParts().then(real => { if (!real && M) say('The station models could not be read from the game: plain shapes stand in'); }); if (set.mode === 'team') armModels();
    document.body.classList.add('flying', 'flywide', 'matching'); hud.hidden = false; $('matchBtn').setAttribute('aria-pressed', 'true'); viewer.setStage(true); chart(); fit(); dispatchEvent(new Event('resize')); overlay(''); H.dock.hidden = true; H.stats.classList.remove('open'); viewer.canvas.focus({ preventScroll: true });
    say(set.mode === 'team' ? 'Dig for gems, bring them to the depot of your station and destroy the stations of the other teams' : 'Dig for gems, upgrade your ship and be the last one'); V.raf = requestAnimationFrame(frame);
  }
  function cease() { if (!M) return; cancelAnimationFrame(V.raf); V.used.forEach(viewer.dropMesh); M = null; V = null; }
  function stop() {
    if (!M) return; cease(); document.body.classList.remove('flying', 'flywide', 'matching'); hud.hidden = true; $('matchBtn').setAttribute('aria-pressed', 'false'); viewer.setStage(false); dispatchEvent(new Event('resize'));
  }
  const armModels = () => { StudioArms.load(run); StudioPods.load(run); };
  function say(text, kind) { if (!V) return; V.news = V.news.filter(n => n.text !== text); V.news.push({ text, kind, till: performance.now() + Math.max(3500, 60 * text.length) }); if (V.news.length > 4) V.news.shift(); H.news.replaceChildren(...V.news.map(n => el('p', n.kind || '', n.text))); }

  /* ----- the picture ----- */
  const HIGH = 70, halfNow = () => { const cv = viewer.canvas; return HIGH * Math.tan(Math.min(2.6, Math.PI / 8 * V.cam.zoom)) * Math.min(1.7, Math.max(1, .8 * cv.clientHeight / Math.max(1, cv.clientWidth))); };
  const seenShip = () => { if (!M.me.out) return M.me; if (!V.watch || V.watch.out) V.watch = M.table().find(o => !o.out) || M.me; return V.watch; };       // who the camera follows: your ship, and when you are out the best of the others
  function tick() {
    const me = M.me, u = me.u; V.was = { cx: V.cam.x, cy: V.cam.y }; if (V.turn) u.aim = me.s.r + V.turn * Math.PI / 2; else if (V.at) { const h = halfNow(), a = C.headingTo(V.at.x * h, V.at.y * h, me.s.x - V.cam.x, me.s.y - V.cam.y); if (a != null) u.aim = a; }
    const held = u.launch; if (V.tap) u.launch = true; V.tap = false; const down = me.down, o = seenShip(); M.eye = { x: V.cam.x, y: V.cam.y, r: 110 }; M.step(); u.launch = held;
    const c = V.cam, x = M.near(o.s.x, c.x), y = M.near(o.s.y, c.y); if (down && !me.down || Math.hypot(x - c.x, y - c.y) > 60) { c.x = o.s.x; c.y = o.s.y; c.pace = 0; V.was = null; } else { o.s.x = x + 0; o.s.y = y + 0; if (o.was) { o.was.x = M.near(o.was.x, x); o.was.y = M.near(o.was.y, y); } C.follow(c, o.s); }
    const r = Math.max(.5, o.hull.reach), to = Math.pow(r / 3, r > 3 ? .12 : .3) / (Number(o.entry.ship.zoom) > 0 ? Number(o.entry.ship.zoom) : 1) * (me.dock ? 1.25 : 1); c.zoom += (to - c.zoom) * .01;
    for (const [t, ...v] of M.fx.news.splice(0)) say(fill(t, ...v)); if (M.fx.warn) { M.fx.warn = false; say('Warning: shield disabled', 'warn'); } if (M.fx.dock) { M.fx.dock = false; dock(); } if (M.fx.fresh) { M.fx.fresh = false; }
    if (M.over && !V.done && M.tick - M.over.tick > 1.5 * TICK) { V.done = true; overlay('end'); } else if (me.out && !V.told && !M.over) { V.told = true; overlay('out'); }
  }
  function scene(t) {
    const m = V.mix, w0 = V.was || { cx: V.cam.x, cy: V.cam.y }, mid = (a, b) => a + (b - a) * m, late = (1 - m) / TICK, cam = { x: mid(w0.cx, V.cam.x), y: mid(w0.cy, V.cam.y) }, cv = viewer.canvas, half = halfNow(), wide = half * cv.clientWidth / Math.max(1, cv.clientHeight);
    const items = [], bars = [], tags = [], lines = [], dots = [], sparks = [], sees = (x, y, r) => Math.abs(M.d1(x - cam.x)) < wide + r && Math.abs(M.d1(y - cam.y)) < half + r, X = x => M.near(x, cam.x), Y = y => M.near(y, cam.y), use = o => { V.used.add(o.model); items.push(o); };
    for (const h of M.stations) if (h.alive) for (const p of h.modules) {
      if (!p.alive || !sees(p.px, p.py, 2 * h.k)) continue; const model = partOf(p), x = X(p.px), y = Y(p.py), low = p.shield / p.full; use({ model, x, y, z: -5, r: p.r, k: h.k * model.unit, hue: K.HUES[h.team], look: 'alloy' });
      if (p.type !== 'structure') { const c = p.type === 'deposit' ? [.05, .2, .1] : [.05, .12, .22]; sparks.push(x, y, -2, 1.7 * h.k, ...c); } if (p.type === 'deposit' && h.team === M.me.team) for (let i = 0; i < 3; i++) {       // arrows that lead into the entrance
        const g = 1 - (t / 1400 + i / 3) % 1, c = -Math.cos(p.r), n = -Math.sin(p.r), a = .35 * Math.sin(Math.PI * g); for (let j = -3; j <= 3; j++) { const u = h.k * (1.05 + 1.1 * g + .09 * Math.abs(j)), w = h.k * .13 * j; sparks.push(x + u * c - w * n, y + u * n + w * c, -2, .11 * h.k, a, .35 * a, .35 * a); }
      }
      if (low < .98) bars.push({ x, y, wide: .6 * h.k, shield: low, gems: h.gems / M.capacity(h) });
      if (low < .5 && Math.random() < .1 * (1 - low)) M.fx.sparks.push(...C.sparks({ x: x + (Math.random() - .5) * h.k, y: y + (Math.random() - .5) * h.k, out: Math.random() * 6 }, 3));
    }
    for (const o of M.ships) {
      if (o.down || o.out || !sees(o.s.x, o.s.y, o.hull.reach + 3)) continue; const w = o.was || o.s, x = X(M.near(w.x, o.s.x) + (o.s.x - M.near(w.x, o.s.x)) * m), y = Y(M.near(w.y, o.s.y) + (o.s.y - M.near(w.y, o.s.y)) * m), hue = M.hueOf(o), mine = o === M.me;
      const deep = M.under(o, x, y), inn = o.dock ? Math.min(1, (M.tick - o.docked) / 30) : Math.max(0, (o.undock || 0) / 30 - 7), fit = inn && 1 - inn * Math.max(0, 1 - .7 * M.stations[o.team].k / o.hull.reach);       // in the depot of its team a ship is below the roof, and one that is wider than the depot gets smaller
      use({ model: o.model, x, y, z: -5 * deep, r: w.r + C.wrap(o.s.r - w.r) * m, k: o.model.unit * (fit || 1), lean: o.lean, lit: o.lit, flame: o.flame * (.92 + .08 * Math.random()), hue });
      for (const p of o.pods) { const q = StudioPods.model(p.type), v = 1 - deep; if (inn < 1) use({ model: q, x: X(p.x - p.vx * (1 - m)), y: Y(p.y - p.vy * (1 - m)), z: p.z * v - 5 * deep, r: p.r, k: q.unit * Math.max(.001, 1 - inn), hue }); }
      if (!mine && !o.dock) tags.push([x, y - 2 - o.hull.reach, o, hue]);
    }
    for (const g of M.loot) if (sees(g.x, g.y, 3)) { const q = StudioPods.model(g.type), k = Math.min(1, (30 * TICK - g.age) / TICK), x = X(g.x - g.vx * (1 - m)), y = Y(g.y - g.vy * (1 - m)); use({ model: q, x, y, z: 0, r: g.r, k: q.unit * Math.max(.001, k), hue: 45 }); sparks.push(x, y, -1, 2, .16 * k, .13 * k, .04 * k); }
    for (const w of M.arms) { if (!sees(w.x, w.y, 4)) continue; const model = StudioArms.model(w.type), still = w.t.still, o = { model, x: X(w.x) - w.vx * (1 - m), y: Y(w.y) - w.vy * (1 - m), z: still ? -w.t.wide : -1, r: w.r, k: Math.max(.001, model.unit * W.grown(w)), hue: M.hueOf(w.o) }; if (still) { const q = W.rock(w); Object.assign(o, { r: q.r, lean: q.lean }); } else Object.assign(o, { roll: 2 * Math.PI * w.age / 180, flame: .9 + .1 * Math.random() }); use(o); }
    const span = (c, r, q) => [Math.floor((c - r) / q), Math.floor((c + r) / q)], [x0, x1] = span(cam.x, wide + 6, 10), [y0, y1] = span(cam.y, half + 6, 10);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const r = M.at(i, j); if (r) use({ model: boulders[r.id % 4], x: r.x, y: r.y, r: r.id, k: r.r, spin: r.id + t / 9000, rock: true }); }
    for (let i = x0; i <= x1 + 1; i++) lines.push([i * 10, (y0 - 1) * 10, i * 10, (y1 + 2) * 10, i % 5 ? .045 : .1]); for (let j = y0; j <= y1 + 1; j++) lines.push([(x0 - 1) * 10, j * 10, (x1 + 2) * 10, j * 10, j % 5 ? .045 : .1]);
    for (const [z, q, a] of [[-60, 16, .7], [-150, 22, .4]]) { const k = 1 - z / HIGH, [a0, a1] = span(cam.x, wide * k, q), [b0, b1] = span(cam.y, half * k, q); for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) { const h = Math.abs(Math.sin(i * 12.99 + j * 78.23 + z)) * 43758.5 % 1, h2 = h * 97 % 1; dots.push([(i + h) * q, (j + h2) * q, z, 1 + 1.4 * h2, a * (.4 + .6 * h)]); } }
    const bolts = new Map(); for (const q0 of M.shots) {       // the shots of every color and size of ship are drawn together
      const [sx, sy] = C.shotAt(q0); if (!sees(sx, sy, 6)) continue; const q = { ...q0, age: Math.max(0, q0.age - late) }, [ax, ay] = C.shotAt(q), dx = X(ax) - ax, dy = Y(ay) - ay, hue = q.heal ? 140 : M.hueOf(q.o), unit = q.pod ? 1 : q.o.model.unit, key = hue + '|' + unit; if (!bolts.has(key)) bolts.set(key, [hue, [], unit]);
      bolts.get(key)[1].push(ax + dx + Math.cos(q.a) * q.body, ay + dy + Math.sin(q.a) * q.body, q.z, ax + dx, ay + dy, q.z, C.fade(q.speed, q.age, q.life) * q.dim, q.size, q.seed, q.age / q.life);
    }
    for (const l of M.fx.lights) { const e = l.power, b = Math.min(1, e); sparks.push(l.x, l.y, 1, 2.5 + 1.5 * e, .3 * b, .115 * b, .02 * b, l.x, l.y, 1.5, .5 + .35 * e, b, .7 * b, .3 * b); }
    for (const q0 of M.fx.sparks) { const q = { ...q0, age: Math.max(0, q0.age - late) }, h = 1 - q.age / q.life, [x, y, z] = C.sparkAt(q); sparks.push(x, y, z, q.size * (.5 + .5 * h), Math.min(1, 2 * h), .95 * Math.pow(h, 1.2), .55 * h * h * h); }
    const gems = []; for (const g of M.gems) { const [x, y] = G.at(g, 1 - m); if (!sees(x, y, 3)) continue; const o = G.out(g, 1 - m), k = G.size(g) * (.3 + .7 * o), gx = X(x), gy = Y(y); gems.push({ x: gx, y: gy, z: -1 - 2 * (1 - o), k, out: o, seed: g.seed, turn: t / 1600 + 6.3 * g.seed }); sparks.push(gx, gy, -.5, 1.9 * k, .2 * o, .015 * o, .03 * o); }
    names(tags, cam, half);
    return { x: cam.x, y: cam.y, half, high: HIGH, gems, notes: M.fx.notes.map(q => ({ n: q.n, x: cam.x + q.x, y: cam.y + q.y, ...G.note(q.age - 1 + m) })), items, foes: [], bolts: [...bolts.values()], bars, rivalUnit: 1, small: [], shots: [], shotUnit: 1, sparks, lights: M.fx.lights.map(l => [l.x + .8 * Math.cos(l.out), l.y + .8 * Math.sin(l.out), 2.5, l.power]), lines, dots };
  }
  function canvas(c, w, h) { const d = Math.min(2, devicePixelRatio || 1), W1 = Math.round(w * d), H1 = Math.round(h * d); if (c.width !== W1 || c.height !== H1) { c.width = W1; c.height = H1; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return g; }
  // The plate of a ship, as in the game: under the ship, 10 x 2.5 units, with name and score on the left, tier and rank on the right, then shield and gems. Larger on touch screens.
  function names(tags, cam, half) {
    const cv = viewer.canvas, w = cv.clientWidth, h = cv.clientHeight, g = canvas(H.names, w, h), k = h / 2 / half, pw = Math.max(128, 10 * k * (small() ? 1.5 : 1)), u = pw / 32, ph = 8 * u, mark = medals(); g.textBaseline = 'top';
    for (const [x, y, o, hue] of tags) {
      const l = w / 2 + (x - cam.x) * k - pw / 2 + 2 * u, t = h / 2 - (y - cam.y) * k - (small() ? 0 : ph / 2), bw = pw - 4 * u, line = (n, v, c) => { const b = t + n * ph; g.fillStyle = 'rgba(0, 0, 0, .5)'; g.fillRect(l, b, bw, .13 * ph); g.fillStyle = c; g.fillRect(l, b, bw * Math.max(0, Math.min(1, v)), .13 * ph); };
      g.shadowColor = '#000'; g.shadowBlur = 3; g.fillStyle = hsl(hue, 50, 80); g.font = `${Math.max(10, 2 * u)}px ${FONT}`; g.textAlign = 'right'; g.fillText('Lv' + o.level, l + bw, t); g.fillText('#' + (V.rank.get(o) || ''), l + bw, t + .34 * ph); g.textAlign = 'left'; g.fillText(o.call, l, t, bw - 5.5 * u); g.fillText(String(Math.round(o.score)), l, t + .34 * ph);
      g.shadowBlur = 0; line(.7, o.shield / o.arm.full, 'hsla(180, 100%, 75%, .85)'); line(.88, o.gems / o.cargo, 'hsla(0, 100%, 75%, .85)'); const L = mark.get(o); if (L) { g.textAlign = 'center'; L.forEach((m, i) => { g.fillStyle = m[1]; g.fillText(m[0], l + bw / 2 + (i - (L.length - 1) / 2) * 3 * u, t + 1.08 * ph); }); }
    }
  }
  const FONT = '"IBM Plex Sans", sans-serif', MEDALS = { killer: ['★', '#ff8f7a', 'Most destroyed ships of the team'], giver: ['◆', '#ff9ecb', 'Most gems for the station'], healer: ['✚', '#9be39b', 'Best healer of the team'] };
  function medals() { if (V.medals && V.medalAt > M.tick) return V.medals; V.medalAt = M.tick + 30; V.rank = new Map(M.table().map((o, i) => [o, i + 1])); const m = V.medals = new Map(); for (const h of M.stations) { const b = M.best(h.team); for (const k in b) if (b[k]) m.set(b[k], [...(m.get(b[k]) || []), MEDALS[k]]); } return m; }
  // The radar, as in the game: your ship is always in the middle and only a part of the map is seen around it (half of its width; a quarter in Survival and on maps over 120). Ships are crosses in the color
  // of their team. The own team and all stations stay at the edge when they are farther away, the others are seen only within the picture (all of them in the last phase and when you watch).
  function chart() {                                            // its asteroids: drawn once
    const n = M.set.map, k = Math.min(8, 1280 / n), c = V.map = document.createElement('canvas'); c.width = c.height = Math.round(k * n); const g = c.getContext('2d'); g.fillStyle = 'rgba(190, 200, 215, .4)'; for (const q of M.rocks) if (q) { g.beginPath(); g.arc((q.x + M.half) / M.full * c.width, (M.half - q.y) / M.full * c.width, Math.max(1, .13 * q.r * k), 0, 7); g.fill(); }
  }
  function radar() {
    const w = H.radar.clientWidth, me = seenShip(); if (!w) return; const g = canvas(H.radar, w, w), zoom = M.set.mode === 'team' && M.set.map <= 120 ? 2 : 4, k = zoom / M.half, all = M.final || M.me.out, unit = Math.max(3, w / 48), edge = v => Math.max(-.92, Math.min(.92, v)), off = o => [M.d1(o.x - me.s.x) * k, M.d1(o.y - me.s.y) * k], px = v => w / 2 * (1 + edge(v)), py = v => w / 2 * (1 - edge(v));
    const size = w * zoom, l = w / 2 - (me.s.x + M.half) / M.full * size, t = w / 2 - (M.half - me.s.y) / M.full * size; for (let x = l - size * Math.ceil(l / size); x < w; x += size) for (let y = t - size * Math.ceil(t / size); y < w; y += size) g.drawImage(V.map, x, y, size, size);       // the map goes on over its edge
    if (M.final) { const [x, y] = off({ x: 0, y: 0 }); g.strokeStyle = 'rgba(255, 128, 128, .6)'; g.beginPath(); g.arc(w / 2 * (1 + x), w / 2 * (1 - y), Math.sqrt(Math.min(1, (M.tick - M.final) / 36000)) * .65 * size, 0, 7); g.stroke(); }
    for (const h of M.stations) if (h.alive) {
      const [x, y] = off(h).map((v, i) => (i ? py(v) : px(v))), r = 1.7 * unit; g.fillStyle = hsl(K.HUES[h.team]); g.fillRect(x - r, y - r, 2 * r, 2 * r); if (M.tick - h.hit < 3 * TICK && M.tick % 30 < 15) { g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x - r - 2, y - r - 2, 2 * r + 4, 2 * r + 4); }
      g.strokeStyle = g.fillStyle = '#10141a'; g.lineWidth = .2 * r; g.beginPath(); g.moveTo(x + .5 * r, y - .55 * r); g.lineTo(x - .5 * r, y); g.lineTo(x + .5 * r, y + .55 * r); g.stroke(); for (const [a, b] of [[.5, -.55], [-.5, 0], [.5, .55]]) { g.beginPath(); g.arc(x + a * r, y + b * r, .25 * r, 0, 7); g.fill(); }
    }
    g.lineCap = 'round'; for (const o of M.ships) {
      if (o === me || o.down || o.out) continue; const [x, y] = off(o.s), friend = o.team !== null && o.team === M.me.team; if (!friend && !all && Math.max(Math.abs(x), Math.abs(y)) > 1) continue; const a = px(x), b = py(y), r = unit * .85;
      g.beginPath(); g.moveTo(a - r, b - r); g.lineTo(a + r, b + r); g.moveTo(a + r, b - r); g.lineTo(a - r, b + r); g.strokeStyle = 'rgba(0, 0, 0, .7)'; g.lineWidth = 4; g.stroke(); g.strokeStyle = hsl(M.hueOf(o)); g.lineWidth = 2; g.stroke();
    }
    if (!me.down) { const c = w / 2, r = 1.1 * unit; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, r, 0, 7); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(c + a * .5 * r, c + b * .5 * r); g.lineTo(c + a * 1.7 * r, c + b * 1.7 * r); } g.stroke(); }
  }
  function frame(t) {
    if (!M) return; V.raf = requestAnimationFrame(frame); if (!viewer.canvas.clientWidth) { V.last = 0; return; }
    if (!V.paused) { V.rest += Math.min(.1, V.last ? (t - V.last) / 1000 : 0) * TICK; while (V.rest >= 1) { V.rest--; tick(); } V.mix = V.rest; } V.last = t; viewer.drawStage(scene(t)); if (t - V.hud > 100) { V.hud = t; figures(t); }
  }

  /* ----- the figures and panels ----- */
  const bar = (name, cls) => { const d = el('div', 'fhbar'), dt = el('dt', '', name), dd = el('dd'), i = el('i', cls); d.append(dt, dd, i); return { d, dt, dd, i }; };
  function page() {                                             // the parts of the page, made at the first match
    if (hud) return; hud = el('div', 'flighthud matchhud'); hud.hidden = true; H.root = hud; H.names = el('canvas', 'mnames'); H.names.setAttribute('aria-hidden', 'true');
    H.top = el('div', 'mhead'); H.left = el('div', 'mleft'); H.info = el('div', 'minfo'); H.arms = el('div', 'marms'); H.news = el('div', 'mnews'); H.news.setAttribute('role', 'status'); H.offer = el('div', 'moffer mcards'); const mid = el('div', 'mmid'); mid.append(H.offer, H.news);
    const side = el('div', 'mside'), btns = el('div', 'mbtns'), mk = (text, tip, f) => { const b = el('button', '', text); b.title = tip; b.onclick = () => { f(); if (M) viewer.canvas.focus({ preventScroll: true }); }; btns.append(b); return b; };
    H.up = mk('Upgrades', 'The eight stats of the ship (keys 1 to 8)', () => H.stats.classList.toggle('open')); H.tab = mk('Scores', 'The teams and their players, one after the other (Tab)', () => turn()); mk('Menu', 'Pause, new settings, leave (Esc)', () => pause()); H.radar = el('canvas', 'mradar'); H.radar.setAttribute('aria-label', 'Radar'); H.board = el('div', 'mboard'); H.board.title = 'The teams and their players, one after the other (Tab)'; H.board.onclick = () => { turn(); viewer.canvas.focus({ preventScroll: true }); }; side.append(btns, H.board, H.radar);
    H.fig = el('dl', 'fhfig'); H.ship = el('div', 'mship'); H.shipName = raw('b'); H.lives = el('span', 'dim'); H.ship.append(H.shipName, H.lives); H.shield = bar('Shield', 'bsh'); H.gems = bar('Gems', 'bgem'); H.energy = bar('Energy', 'ben'); H.arm = bar('Rocket', 'barm'); H.score = raw('b', 'mscore'); H.fig.append(H.score, H.ship, H.shield.d, H.energy.d, H.gems.d); H.left.append(H.fig, H.info, H.arms); H.top.append(H.left, mid, side);
    H.stats = el('div', 'mstats'); H.rows = K.STATS.map((name, i) => { const b = el('button'), k = raw('kbd', '', String(i + 1)), n = el('span', '', name), p = raw('i'); b.append(n, p, k); b.onclick = () => { M.upgrade(M.me, i); figures(0); viewer.canvas.focus({ preventScroll: true }); }; H.stats.append(b); return { b, p }; }); H.price = el('p', 'dim'); H.stats.append(H.price);
    H.dock = el('div', 'mdock'); H.panel = el('div', 'mpanel'); H.panel.hidden = true;
    H.stick = el('div', 'fhstick'); H.knob = el('i'); H.stick.append(H.knob); H.stick.title = 'Steering circle: the ship turns to where you push the knob; pushed past the inner ring it also thrusts'; const touch = el('div', 'fhtouch'); H.launch = el('button', 'mlaunch', 'Rocket'); H.rcs = el('button', '', 'RCS'); H.fire = el('button', 'mfire', 'Fire'); touch.append(H.launch, H.rcs, H.fire);
    hud.append(H.names, H.top, H.stats, H.stick, touch, H.dock, H.panel); viewer.canvas.parentElement.append(hud); bind(); if (window.ResizeObserver) new ResizeObserver(() => { if (M) fit(); }).observe(viewer.canvas.parentElement);
  }
  // small: phones, small windows and everything with a touch screen (the stats open with a button there, the radar is above); tight: the board takes the place of the radar
  const TOUCH = matchMedia('(pointer: coarse)');
  function fit() { const b = viewer.canvas.parentElement, w = b.clientWidth, h = b.clientHeight, c = hud.classList; c.toggle('small', TOUCH.matches || w < 1000 || h < 560); c.toggle('thin', w < 500); c.toggle('low', h < 440); c.toggle('tight', c.contains('small') && (w < 760 || h < 640)); if (V && V.fresh !== false) { V.fresh = false; V.page = c.contains('tight') ? -1 : 0; } }
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  function figures(t) {
    if (!M) return; const me = M.me, p = me.p, now = performance.now(); if (V.news.length && V.news[0].till < now) { V.news = V.news.filter(n => n.till >= now); H.news.replaceChildren(...V.news.map(n => el('p', n.kind || '', n.text))); }
    radar(); put(H.shipName, `T${me.level} ${me.name}`); put(H.lives, me.lives === Infinity ? '' : '♥ ' + me.lives); H.lives.title = 'Lives'; put(H.shield.dd, String(Math.round(me.shield))); H.shield.i.style.width = 100 * me.shield / me.arm.full + '%'; put(H.gems.dd, Math.floor(me.gems) + ' / ' + me.cargo); H.gems.i.style.width = 100 * me.gems / me.cargo + '%'; put(H.energy.dd, String(Math.round(me.s.energy))); H.energy.i.style.width = Math.min(100, 100 * me.s.energy / Math.max(1e-6, p.energy)) + '%';
    const d = p.dash, on = d && !me.guns.length ? me.s.energy >= d.start && me.s.wait <= 0 && !me.s.dash : C.pulse(me.guns, me.s, M.tick, 1); H.energy.i.className = 'ben' + (on === null ? '' : on ? ' ready' : ' wait'); put(H.score, String(Math.round(me.score))); put(H.fire, d && !me.guns.length ? 'Dash' : 'Fire');
    H.launch.style.visibility = me.arm2 ? '' : 'hidden'; if (me.arm2) put(H.launch, W.TYPES[me.arm2].name); const L = K.STORE.map(q => q[0]).filter(q => me.ammo[q] > 0), key = L.map(q => q + me.ammo[q]).join() + me.arm2 + me.pods.map(p => p.type).sort(); if (V.arms !== key) { V.arms = key; H.arms.replaceChildren(...K.PODS.map(q => [q[0], me.pods.filter(p => p.type === q[0]).length]).filter(q => q[1]).map(([t, n]) => { const d = el('div', 'pod'); d.append(el('span', '', PodCore.TYPES[t].name), raw('b', '', ' ' + n)); return d; }), ...L.map(q => { const b = el('button', q === me.arm2 ? 'on' : ''); b.append(el('span', '', W.TYPES[q].name), raw('b', '', ' ' + me.ammo[q])); b.onclick = () => { me.arm2 = q; viewer.canvas.focus({ preventScroll: true }); }; return b; })); } H.arms.style.setProperty('--w', Math.max(0, Math.min(1, (me.armAt - M.tick) / (me.armWait || 1))) || 0);
    H.rcs.setAttribute('aria-pressed', String(me.u.rcs));
    const cost = M.priceOf(me), can = M.alive(me) && me.level < 7 && me.gems >= cost; H.stats.hidden = me.level >= 7; H.up.hidden = me.level >= 7; H.up.classList.toggle('can', can && me.ups.some(u => u < me.level)); H.rows.forEach((r, i) => { const u = me.ups[i]; r.b.disabled = !can || u >= me.level; put(r.p, '■'.repeat(u) + '□'.repeat(me.level - u)); }); H.stats.classList.toggle('can', can); put(H.price, fill('Each costs {0} gems', cost));
    offer(); board(); if (!H.dock.hidden) { if (!me.dock) H.dock.hidden = true; else dock(true); }
  }
  function offer() {                                            // a full cargo: the next ships and one more life
    const me = M.me, next = M.choices(me), L = M.alive(me) && !me.dock && me.gems >= me.cargo ? next : [], more = M.alive(me) && !M.final && me.gems >= me.cargo && me.lives < M.livesOf(me.level), wait = M.alive(me) && me.gems >= me.cargo && !next.length && me.entry.next.length, key = L.map(e => e.code).join() + more + wait; if (V.offer === key) return; V.offer = key; const out = [];
    L.forEach((e, i) => { const b = el('button', 'mship'), p = raw('i'), n = raw('span', 'nm', e.name); p.style.setProperty('--p', `url(${icon(M.kit(e))})`); b.append(p, raw('b', '', 'T' + e.level), n, raw('kbd', '', i ? '0' : '9')); b.title = `T${e.level} ${e.name}`; b.onclick = () => evolve(i); out.push(b); });
    H.offer.style.setProperty('--c', hsl(M.hueOf(me), 70, 72)); if (more) { const b = el('button', 'life'); b.append(raw('i', '', '♥'), el('span', '', 'One more life')); b.onclick = () => { M.life(me); V.offer = null; }; out.push(b); } if (wait && !L.length) out.push(el('p', '', M.set.mode === 'team' && me.level < M.set.maxLevel ? 'Fill stations to unlock new tiers' : 'This is your highest tier')); H.offer.replaceChildren(...out);
  }
  function evolve(i) { if (M.evolve(M.me, i)) { V.offer = null; M.me.s.energy = M.me.p.energy; } viewer.canvas.focus({ preventScroll: true }); }
  // The boards at the upper right, as in the game. Team: one for each team, your own first: the station with the state of its parts, its gems and level, and the players by score. Survival: the scoreboard.
  // Tab goes to the next one, and after the last one they are hidden.
  const order = () => { const own = M.me.team; return [...M.stations].sort((a, b) => (b.team === own) - (a.team === own) || a.team - b.team); }, pages = () => (M.set.mode === 'team' ? M.stations.length : 1);
  function turn() { V.page = V.page + 1 >= pages() ? -1 : V.page + 1; V.boardAt = 0; board(); }
  const icons = new WeakMap();
  function icon(o) {                                            // the outline of a ship or weapon seen from above
    if (icons.has(o.model)) return icons.get(o.model); const c = document.createElement('canvas'), n = c.width = c.height = 96, g = c.getContext('2d'), P = o.model.vertices; let r = 1e-6; for (const v of P) r = Math.max(r, Math.abs(v[0]), Math.abs(v[1])); const k = .48 * n / r; g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = .6;
    for (const f of o.model.faces) { g.beginPath(); f.i.forEach((a, q) => g[q ? 'lineTo' : 'moveTo'](n / 2 - P[a][1] * k, n / 2 - P[a][0] * k)); g.closePath(); g.fill(); g.stroke(); } const u = c.toDataURL(); icons.set(o.model, u); return u;
  }
  // A part of a station as the boards of the game show it: its model from above, painted with the glowing pattern of the shield highlight (see drawShell in index.html). Two pictures, 3 x 3 fields of the station each: blue for a whole part, red for a worn one. The power .65 keeps the thin lines bright at this size.
  const glows = new WeakMap(), smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const weave = (u, v) => { const q = x => Math.abs(((x * 2) % 1 + 1) % 1 - .5) * .5, x = q(u), y = q(Math.min(.999, Math.max(.001, v))), e = smooth(.215, .235, Math.max(x, y)), l = Math.min(1, Math.max(0, (Math.hypot(x, y) - .05) / .45)); return l + (1 - l) * e; };
  function glow(m) {
    let r = glows.get(m); if (r) return r; const N = 128, S = 2 * N, far = new Float32Array(S * S).fill(-1e9), lit = new Float32Array(S * S), k = m.unit / 2 * S / 3, P = m.vertices;
    for (const f of m.faces) {
      const [A, B, C] = f.i.map(i => [S / 2 + P[i][1] * k, S / 2 + P[i][0] * k, P[i][2]]), T = f.uv || [[0, .5], [0, .5], [0, .5]], d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(d) < 1e-6) continue;
      const lo = q => Math.max(0, Math.floor(Math.min(A[q], B[q], C[q]))), hi = q => Math.min(S - 1, Math.ceil(Math.max(A[q], B[q], C[q])));
      for (let y = lo(1), y1 = hi(1), x1 = hi(0); y <= y1; y++) for (let x = lo(0); x <= x1; x++) {
        const X = x + .5 - A[0], Y = y + .5 - A[1], b = (X * (C[1] - A[1]) - Y * (C[0] - A[0])) / d, c = (Y * (B[0] - A[0]) - X * (B[1] - A[1])) / d, a = 1 - b - c; if (a < 0 || b < 0 || c < 0) continue;
        const z = a * A[2] + b * B[2] + c * C[2], i = y * S + x; if (z > far[i]) { far[i] = z; lit[i] = weave(a * T[0][0] + b * T[1][0] + c * T[2][0], a * T[0][1] + b * T[1][1] + c * T[2][1]); }
      }
    }
    r = [[64, 255, 255], [255, 64, 64]].map(tone => {
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = N; const p = g.createImageData(N, N);
      for (let i = 0; i < N * N; i++) { const o = 2 * (Math.floor(i / N) * S + i % N); let n = 0, l = 0; for (const j of [o, o + 1, o + S, o + S + 1]) if (far[j] > -1e9) { n++; l += lit[j]; } if (n) { for (let q = 0; q < 3; q++) p.data[4 * i + q] = tone[q] * Math.pow(l / n, .65); p.data[4 * i + 3] = 255 * n / 4; } }
      g.putImageData(p, 0, 0); return c;
    });
    glows.set(m, r); return r;
  }
  function plan(h, c) {                                         // the station: every part glows blue when it is whole and red when it is worn, and is faint when it is gone
    const w = c.wide, t = c.high, g = canvas(c, w, t), span = q => { const L = h.modules.map(m => m[q]), a = Math.min(...L), b = Math.max(...L); return [(a + b) / 2, b - a + 1.9]; }, [mx, sx] = span('x'), [my, sy] = span('y'), k = Math.min(w / sx, t / sy, t / 4);
    g.imageSmoothingQuality = 'high'; g.translate(w / 2, t / 2); for (const m of h.modules) {
      const [blue, red] = glow(partOf(m)), v = m.alive ? Math.min(1, Math.max(0, m.shield / m.full)) : 0; g.save(); g.translate((m.x - mx) * k, (my - m.y) * k); g.rotate(m.dir * Math.PI / 2);
      for (const [p, a] of m.alive ? [[blue, Math.sqrt(v)], [red, Math.sqrt(1 - v)]] : [[blue, .1], [red, .1]]) if (a) { g.globalAlpha = a; g.drawImage(p, -1.5 * k, -1.5 * k, 3 * k, 3 * k); } g.restore();
    }
  }
  function player(o, n) {
    const d = el('div', 'mrowp' + (o === M.me ? ' me' : '') + (o.out ? ' out' : '')), name = o === M.me ? el('span', 'nm', o.call) : raw('span', 'nm', o.call), i = el('img'); i.src = icon(o); i.alt = ''; i.title = `T${o.level} ${o.name}`; if (n) d.append(raw('span', 'no', n + '.')); d.append(name); for (const m of V.medals.get(o) || []) { const b = raw('i', '', m[0]); b.style.color = m[1]; b.title = m[2]; d.append(b); } d.append(raw('span', 'sc', String(Math.round(o.score))), i); return d;
  }
  function board() {
    const now = performance.now(); if (now < V.boardAt) return; V.boardAt = now + 300; medals(); const team = M.set.mode === 'team', left = M.set.finalTime * 60 - M.tick / TICK, lines = [raw('p', '', mmss(M.tick / TICK))]; if (!team) lines.push(el('p', 'dim', M.final ? fill('Ships left: {0}', M.ships.filter(o => !o.out).length) : fill('Last phase in {0}', mmss(left)))); H.info.replaceChildren(...lines);
    if (V.page >= pages()) V.page = 0; const shown = V.page >= 0 && !V.done; H.board.hidden = !shown; H.radar.hidden = shown && hud.classList.contains('tight'); H.tab.setAttribute('aria-pressed', String(shown)); if (!shown) return; const head = el('div', 'mbh'), low = hud.classList.contains('low') ? 6 : 8, tab = raw('kbd', '', TOUCH.matches ? (pages() > 1 ? `${V.page + 1}/${pages()}` : '×') : 'TAB'), out = [head], all = M.table();
    if (!team) { head.append(el('b', '', 'Scoreboard'), tab); H.board.style.setProperty('--c', hsl(M.hueOf(M.me), 50, 80)); const at = all.indexOf(M.me), ten = low === 6 ? 7 : 10, L = all.slice(0, ten).map((o, i) => [o, i + 1]); if (at >= ten) L[ten - 1] = [M.me, at + 1]; out.push(...L.map(q => player(...q))); H.board.replaceChildren(...out); return; }
    const h = order()[V.page], L = all.filter(o => o.team === h.team), at = L.indexOf(M.me), S = L.slice(0, low), hue = K.HUES[h.team]; if (at >= low) S[low - 1] = M.me; H.board.style.setProperty('--c', hsl(hue, 50, 80)); head.append(el('b', '', K.TEAMS[h.team]), tab); H.board.classList.toggle('hit', h.alive && M.tick - h.hit < 3 * TICK);
    if (h.alive) {
      const box = el('div', 'mbs'), small = low === 6, c = Object.assign(raw('canvas'), { wide: small ? 132 : 190, high: small ? 84 : 118 }), n = raw('span', 'cnt', '▲ ' + L.filter(o => !o.out).length), g = el('div', 'mbg'), i = raw('i'), cap = M.capacity(h), torn = h.modules.some(m => !m.alive); i.style.width = 100 * Math.min(1, h.gems / cap) + '%'; g.append(i, raw('span', '', `${Math.floor(h.gems)} / ${cap}`)); if (torn) { const w = el('u', '', 'Repair'); w.title = 'A lost part comes back when the station has this many gems'; w.style.left = 100 * M.fixAt(h) / cap + '%'; g.append(w); }
      box.append(c, n, raw('b', 'warn', '▲')); const row = el('div', 'mbl'); row.append(g, raw('b', '', 'Lv' + h.level)); const st = el('div', 'mbst'); st.append(box, row); out.push(st); plan(h, c);
    } else out.push(el('p', 'dim', 'Station destroyed')); const list = el('div', 'mbp'); list.append(...S.map(o => player(o))); out.push(list); H.board.replaceChildren(...out);
  }
  function dock(again) {                                        // in the depot: credits, the weapon store, healing. It is built once and then only changed, so that a click never meets a new button
    const me = M.me; if (!me.dock) return; H.dock.hidden = false; H.dock.style.setProperty('--c', hsl(M.hueOf(me), 70, 72));
    if (!again || !V.store) {
      const S = V.store = { credits: el('span'), stay: el('span', 'dim'), items: [] }, head = el('div', 'mdhead'), out = el('button', 'go', 'Leave the depot'), list = el('div', 'mstore mcards'), foot = el('div', 'mdfoot'); out.title = 'Enter'; out.onclick = undock; head.append(el('b', '', 'Depot'), S.credits, S.stay);
      for (const [type, price, n = 1] of [...K.STORE, ...K.PODS]) { const pod = !!PodCore.TYPES[type], b = el('button'), p = raw('i'), own = raw('em'); b.append(p, own, el('span', 'nm', (pod ? PodCore : W).TYPES[type].name), raw('span', 'n', '× ' + n), raw('span', 'pr', '◆ ' + price)); b.onclick = () => { M.buy(me, type); dock(true); }; if (pod) b.title = 'A ship has room for as many pods as its tier'; S.items.push({ type, price, pod, b, p, own }); list.append(b); }
      if (M.set.healing) { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = me.heal; i.onchange = () => { me.heal = i.checked; }; l.append(i, ' ', el('span', '', 'My shots heal friends and the station')); foot.append(l); } foot.append(out); H.dock.replaceChildren(head, list, foot);
    }
    const S = V.store; put(S.credits, fill('Credits: {0}', me.credits)); put(S.stay, fill('You can stay {0} s', Math.ceil(me.stay / TICK)));
    for (const q of S.items) { const model = (q.pod ? StudioPods : StudioArms).model(q.type), n = q.pod ? me.pods.filter(p => p.type === q.type).length : me.ammo[q.type] || 0; if (q.model !== model) { q.model = model; q.p.style.setProperty('--p', `url(${icon({ model })})`); } q.b.disabled = me.credits < q.price || q.pod && me.pods.length >= me.level; put(q.own, n ? String(n) : ''); q.own.title = 'On board'; }
  }
  function undock() { if (M && M.leave(M.me)) H.dock.hidden = true; if (M) viewer.canvas.focus({ preventScroll: true }); }
  function table() {
    const T = el('table'), tr = el('tr'); for (const h of ['', 'Pilot', 'Ship', 'Score', 'Destroyed', 'Lost']) tr.append(el('th', '', h)); T.append(tr); M.table().forEach((o, i) => { const r = el('tr', (o === M.me ? 'me' : '') + (o.out ? ' out' : '')), name = raw('td', '', o.call); name.style.color = hsl(M.hueOf(o)); if (o === M.me) delete name.dataset.noi18n; r.append(raw('td', '', String(i + 1)), name, raw('td', '', `T${o.level} ${o.name}`), raw('td', '', String(Math.round(o.score))), raw('td', '', String(o.kills)), raw('td', '', String(o.deaths))); T.append(r); }); const box = el('div', 'mtable'); box.append(T); return box;
  }
  function overlay(kind) {                                      // '' none, pause, out (you are out, the others go on), end
    V.panel = kind; H.panel.hidden = !kind; if (!kind) return; const top = H.panel.querySelector('.mtable'), at = top ? top.scrollTop : 0, out = [], row = el('div', 'mrowb'), b = (t, f, main) => { const x = el('button', main ? 'go' : '', t); x.onclick = f; row.append(x); return x; };
    const again = () => { overlay(''); begin(); }, set = () => { stop(); open(); };
    if (kind === 'pause') { out.push(el('h3', '', 'Paused')); const p = el('p', 'dim'); if (matchMedia('(pointer: coarse)').matches) p.append(el('span', '', 'Steering circle: the ship turns to where you push the knob; pushed past the inner ring it also thrusts')); else p.append(el('span', '', 'Mouse: aim, left button fires, right button thrusts. Arrow keys, Space: turn, thrust, fire.'), ' ', el('span', '', '1 to 8: stats, 9 and 0: next ship, Alt or E: launch, Shift: next weapon, Ctrl: RCS, Tab: next board, Enter: leave the depot.')); out.push(p); b('Go on', () => pause(false), true); b('Start again', again); b('New settings', set); b('Leave the match', stop); out.push(table()); }
    else if (kind === 'out') { out.push(el('h3', '', 'You are out')); b('Watch', () => overlay(''), true); b('Start again', again); b('Leave the match', stop); out.push(table()); }
    else if (kind === 'end') { const o = M.over, won = o.team !== null ? o.team === M.me.team : o.ship === M.me; out.push(el('h3', '', won ? 'You win' : o.team !== null ? fill('The {0} team wins', K.TEAMS[o.team]) : o.ship ? fill('{0} wins', o.ship.call) : 'Nobody is left'), el('p', 'dim', fill('Time: {0}', mmss(o.tick / TICK)))); b('Start again', again, true); b('New settings', set); b('Leave the match', stop); out.push(table()); }
    out.push(row); H.panel.replaceChildren(...out); const t2 = H.panel.querySelector('.mtable'); if (t2) t2.scrollTop = at; const f = row.querySelector('.go'); if (f) f.focus({ preventScroll: true });
  }
  function pause(on = !V.paused) { if (V.done) { overlay(V.panel ? '' : 'end'); return; } V.paused = on; H.stats.classList.remove('open'); release(); overlay(on ? 'pause' : ''); if (!on) viewer.canvas.focus({ preventScroll: true }); }

  /* ----- steering, as in the test flight ----- */
  const aimAt = e => { const r = viewer.rect(), h = Math.max(1, r.height / 2); V.at = { x: (e.clientX - r.left - r.width / 2) / h, y: (r.top + r.height / 2 - e.clientY) / h }; V.turn = 0; }, centre = () => { if (V) V.stick = null; H.knob.style.transform = ''; H.stick.classList.remove('on', 'go'); };
  const release = () => { if (M) { Object.assign(M.me.u, { thrust: false, back: false, fire: false, launch: false }); V.turn = 0; V.buttons = 0; V.touch = null; centre(); } };
  const nextArm = (by = 1) => { const me = M.me, L = K.STORE.map(q => q[0]).filter(t => me.ammo[t] > 0); if (L.length) me.arm2 = L[(L.indexOf(me.arm2) + by + L.length) % L.length]; };
  const squeeze = on => { if (M) { M.me.u.launch = on; if (on) V.tap = true; } }, setRcs = () => { M.me.u.rcs = !M.me.u.rcs; };
  function bind() {
    const box = viewer.canvas.parentElement, mine = e => M && e.target === viewer.canvas, eat = e => { e.preventDefault(); e.stopPropagation(); }, on = (type, f) => box.addEventListener(type, e => { if (mine(e)) { eat(e); f(e); } }, { capture: true, passive: false }), circle = () => H.stick.getClientRects().length > 0;
    const buttons = e => { const b = e.buttons, was = V.buttons || 0, u = M.me.u; V.buttons = b; if ((b ^ was) & 1) u.fire = !!(b & 1); if ((b ^ was) & 2) u.thrust = !!(b & 2); };
    on('pointerdown', e => { viewer.canvas.focus({ preventScroll: true }); try { viewer.canvas.setPointerCapture(e.pointerId); } catch (er) {} if (V.paused) return; if (e.pointerType !== 'touch' || !circle()) aimAt(e); if (e.pointerType === 'touch') { if (small()) H.stats.classList.remove('open'); if (V.touch == null && !circle()) { V.touch = e.pointerId; M.me.u.thrust = true; } } else buttons(e); });
    on('pointermove', e => { if (V.paused) return; if (e.pointerType !== 'touch') { aimAt(e); buttons(e); } else if (e.pointerId === V.touch) aimAt(e); });
    const lift = e => { if (e.pointerType !== 'touch') buttons(e); else if (e.pointerId === V.touch) { V.touch = null; M.me.u.thrust = false; } }; on('pointerup', lift); on('pointercancel', lift); for (const t of ['contextmenu', 'dblclick', 'click', 'auxclick']) on(t, () => {});
    on('wheel', e => { V.roll += e.deltaY * (e.deltaMode ? 33 : 1); if (Math.abs(V.roll) >= 90) { nextArm(Math.sign(V.roll)); V.roll = 0; } }); addEventListener('blur', release);
    const HELD = { ArrowUp: 'thrust', ArrowDown: 'back', ' ': 'fire' }, TURN = { ArrowLeft: 1, ArrowRight: -1 };
    document.addEventListener('keydown', e => {
      if (!M || document.querySelector('dialog[open]')) return; const button = e.target && e.target.closest && e.target.closest('.matchhud button, .matchhud input'), free = !V.paused && !(V.panel === 'end' || V.panel === 'out');
      if (e.key === 'Escape') { eat(e); if (e.repeat) return; pause(); return; } if (!free) { if (!button && e.key !== 'Tab') eat(e); else e.stopPropagation(); return; }
      if (e.key === 'Tab') { eat(e); if (!e.repeat) turn(); return; } if (e.key === 'Control') { if (!e.repeat) setRcs(); e.stopPropagation(); return; } const command = e.ctrlKey || e.metaKey; if (command && !HELD[e.key] && !TURN[e.key]) { e.stopPropagation(); return; }
      if (e.key === 'Alt' || e.code === 'KeyE') { if (!e.repeat) squeeze(true); eat(e); return; } if (e.key === 'Shift') { if (!e.repeat) nextArm(); eat(e); return; } const digit = /^Digit(\d)$/.exec(e.code), u = M.me.u;
      if (digit) { if (!e.repeat) { const n = +digit[1]; if (n >= 1 && n <= 8) { M.upgrade(M.me, n - 1); figures(0); } else evolve(n ? 0 : 1); } } else if (HELD[e.key]) u[HELD[e.key]] = true; else if (TURN[e.key]) { V.turn = TURN[e.key]; V.at = null; } else if (e.key === 'Enter') { if (M.me.dock) undock(); else if (button) return; }
      eat(e);                                                   // the letters of the editor must not change the ship during a match
    }, true);
    document.addEventListener('keyup', e => { if (!M) return; if (e.key === 'Alt' || e.code === 'KeyE') { squeeze(false); eat(e); } else if (HELD[e.key]) M.me.u[HELD[e.key]] = false; else if (TURN[e.key] === V.turn && V.turn) { V.turn = 0; M.me.u.aim = M.me.s.r; } }, true);
    const steer = e => { const r = H.stick.getBoundingClientRect(), u = M.me.u, v = C.stick(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY, r.width / 2, u.thrust); H.knob.style.transform = `translate(${v.x}px, ${-v.y}px)`; H.stick.classList.toggle('go', v.thrust); V.at = null; V.turn = 0; u.thrust = v.thrust; if (v.aim != null) u.aim = v.aim; };
    H.stick.addEventListener('pointerdown', e => { e.preventDefault(); if (!M || V.stick != null) return; if (small()) H.stats.classList.remove('open'); H.stick.setPointerCapture(e.pointerId); V.stick = e.pointerId; H.stick.classList.add('on'); steer(e); }); H.stick.addEventListener('pointermove', e => { if (M && e.pointerId === V.stick) steer(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) H.stick.addEventListener(t, e => { if (M && e.pointerId === V.stick) { M.me.u.thrust = false; centre(); } });
    const hold = (b, a, z) => { b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (M) a(); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { if (M) z(); }); };
    hold(H.fire, () => { M.me.u.fire = true; }, () => { M.me.u.fire = false; }); hold(H.launch, () => squeeze(true), () => squeeze(false)); H.rcs.onclick = () => { setRcs(); figures(0); };
  }

  function init(o) { ({ viewer, run, own, front } = o); getShip = o.ship; recall(); $('matchBtn').onclick = () => { if (M) stop(); else open(); }; }
  return { init, open, stop, active: () => !!M, test: { match: () => M, view: () => V, begin: (mode1, set, ships) => { last = { mode: mode1, set, ships }; if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1)); begin(); }, run: n => { while (n-- > 0 && M) tick(); V.mix = 1; viewer.drawStage(scene(performance.now())); figures(0); } } };
})();
