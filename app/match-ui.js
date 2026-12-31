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
  const KEY = 'ship-studio:match', mmss = t => { const s = Math.max(0, Math.floor(t)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, hsl = (h, l = 68) => `hsl(${h} 100% ${l}%)`;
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

  /* ----- a match ----- */
  const small = () => H.root.classList.contains('small');
  function start() {
    front(); if (window.Workspace && $('fireBtn').getAttribute('aria-pressed') === 'true') $('fireBtn').click(); if (!boulders.length) for (let k = 0; k < 4; k++) boulders.push(C.boulder(k + 1)); last = { mode, set: { ...values[mode], start: choice.start }, ships: ready }; begin();
  }
  function begin() {
    if (M) cease(); page(); const set = K.settings(last.mode, last.set);
    try { M = K.create({ set, ships: last.ships, build: s => ShipModel.build(s) }); } catch (e) { viewer.toast('The match could not be started: ' + e.message); return; }
    M.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const s = M.me.s;
    V = { rest: 0, mix: 1, last: 0, hud: -1e9, cam: { x: s.x, y: s.y, pace: 0, zoom: 1 }, was: null, at: null, turn: 0, buttons: 0, roll: 0, stick: null, touch: null, tap: false, paused: false, news: [], watch: null, done: false, map: null, used: new Set(), auto: true };
    if (set.mode === 'team') loadParts().then(real => { if (!real && M) say('The station models could not be read from the game: plain shapes stand in'); }); if (set.mode === 'team') armModels();
    document.body.classList.add('flying', 'flywide', 'matching'); hud.hidden = false; $('matchBtn').setAttribute('aria-pressed', 'true'); viewer.setStage(true); chart(); fit(); dispatchEvent(new Event('resize')); overlay(''); H.dock.hidden = true; H.stats.classList.remove('open'); viewer.canvas.focus({ preventScroll: true });
    say(set.mode === 'team' ? 'Dig for gems, bring them to the depot of your station and destroy the stations of the other teams' : 'Dig for gems, upgrade your ship and be the last one'); V.raf = requestAnimationFrame(frame);
  }
  function cease() { if (!M) return; cancelAnimationFrame(V.raf); V.used.forEach(viewer.dropMesh); M = null; V = null; }
  function stop() {
    if (!M) return; cease(); document.body.classList.remove('flying', 'flywide', 'matching'); hud.hidden = true; $('matchBtn').setAttribute('aria-pressed', 'false'); viewer.setStage(false); dispatchEvent(new Event('resize'));
  }
  const armModels = () => StudioArms.load(run);
  function say(text) { if (!V) return; V.news = V.news.filter(n => n.text !== text); V.news.push({ text, till: performance.now() + Math.max(3500, 60 * text.length) }); if (V.news.length > 4) V.news.shift(); H.news.replaceChildren(...V.news.map(n => el('p', '', n.text))); }

  /* ----- the picture ----- */
  const HIGH = 70, halfNow = () => { const cv = viewer.canvas; return HIGH * Math.tan(Math.min(2.6, Math.PI / 8 * V.cam.zoom)) * Math.min(1.7, Math.max(1, .8 * cv.clientHeight / Math.max(1, cv.clientWidth))); };
  const seenShip = () => { if (!M.me.out) return M.me; if (!V.watch || V.watch.out) V.watch = M.table().find(o => !o.out) || M.me; return V.watch; };       // who the camera follows: your ship, and when you are out the best of the others
  function tick() {
    const me = M.me, u = me.u; V.was = { cx: V.cam.x, cy: V.cam.y }; if (V.turn) u.aim = me.s.r + V.turn * Math.PI / 2; else if (V.at) { const h = halfNow(), a = C.headingTo(V.at.x * h, V.at.y * h, me.s.x - V.cam.x, me.s.y - V.cam.y); if (a != null) u.aim = a; }
    const held = u.launch; if (V.tap) u.launch = true; V.tap = false; const down = me.down, o = seenShip(); M.eye = { x: V.cam.x, y: V.cam.y, r: 110 }; M.step(); u.launch = held;
    const c = V.cam, x = M.near(o.s.x, c.x), y = M.near(o.s.y, c.y); if (down && !me.down || Math.hypot(x - c.x, y - c.y) > 60) { c.x = o.s.x; c.y = o.s.y; c.pace = 0; V.was = null; } else { o.s.x = x + 0; o.s.y = y + 0; if (o.was) { o.was.x = M.near(o.was.x, x); o.was.y = M.near(o.was.y, y); } C.follow(c, o.s); }
    const r = Math.max(.5, o.hull.reach), to = Math.pow(r / 3, r > 3 ? .12 : .3) / (Number(o.entry.ship.zoom) > 0 ? Number(o.entry.ship.zoom) : 1) * (me.dock ? 1.25 : 1); c.zoom += (to - c.zoom) * .01;
    for (const [t, ...v] of M.fx.news.splice(0)) say(fill(t, ...v)); if (M.fx.dock) { M.fx.dock = false; dock(); } if (M.fx.fresh) { M.fx.fresh = false; }
    if (M.over && !V.done && M.tick - M.over.tick > 1.5 * TICK) { V.done = true; overlay('end'); } else if (me.out && !V.told && !M.over) { V.told = true; overlay('out'); }
  }
  function scene(t) {
    const m = V.mix, w0 = V.was || { cx: V.cam.x, cy: V.cam.y }, mid = (a, b) => a + (b - a) * m, late = (1 - m) / TICK, cam = { x: mid(w0.cx, V.cam.x), y: mid(w0.cy, V.cam.y) }, cv = viewer.canvas, half = halfNow(), wide = half * cv.clientWidth / Math.max(1, cv.clientHeight);
    const items = [], bars = [], tags = [], lines = [], dots = [], sparks = [], sees = (x, y, r) => Math.abs(M.d1(x - cam.x)) < wide + r && Math.abs(M.d1(y - cam.y)) < half + r, X = x => M.near(x, cam.x), Y = y => M.near(y, cam.y), use = o => { V.used.add(o.model); items.push(o); };
    for (const h of M.stations) if (h.alive) for (const p of h.modules) {
      if (!p.alive || !sees(p.px, p.py, 2 * h.k)) continue; const model = partOf(p), x = X(p.px), y = Y(p.py), low = p.shield / p.full; use({ model, x, y, z: -5, r: p.r, k: h.k * model.unit, hue: K.HUES[h.team] });
      if (p.type !== 'structure') { const c = p.type === 'deposit' ? [.05, .2, .1] : [.05, .12, .22]; sparks.push(x, y, -2, 1.7 * h.k, ...c); } if (low < .98) bars.push({ x, y, wide: .6 * h.k, shield: low, gems: h.gems / M.capacity(h) });
      if (low < .5 && Math.random() < .1 * (1 - low)) M.fx.sparks.push(...C.sparks({ x: x + (Math.random() - .5) * h.k, y: y + (Math.random() - .5) * h.k, out: Math.random() * 6 }, 3));
    }
    for (const o of M.ships) {
      if (o.down || o.out || !sees(o.s.x, o.s.y, o.hull.reach + 3)) continue; const w = o.was || o.s, x = X(M.near(w.x, o.s.x) + (o.s.x - M.near(w.x, o.s.x)) * m), y = Y(M.near(w.y, o.s.y) + (o.s.y - M.near(w.y, o.s.y)) * m), hue = M.hueOf(o), mine = o === M.me;
      if (!(o.safe > 0 && !o.dock && o.safe % 24 < 7)) use({ model: o.model, x, y, z: o.dock ? -1 : 0, r: w.r + C.wrap(o.s.r - w.r) * m, k: o.model.unit, lean: o.lean, lit: o.lit, flame: o.flame * (.92 + .08 * Math.random()), hue });
      if (!mine) { bars.push({ x, y, wide: Math.max(1.6, o.hull.reach), shield: o.shield / o.arm.full, gems: o.gems / o.cargo }); tags.push([x, y - Math.max(1.6, o.hull.reach) - 4.6, o.call, hue]); }
    }
    for (const w of M.arms) { if (!sees(w.x, w.y, 4)) continue; const model = StudioArms.model(w.type), still = w.t.still, o = { model, x: X(w.x) - w.vx * (1 - m), y: Y(w.y) - w.vy * (1 - m), z: still ? -w.t.wide : -1, r: w.r, k: Math.max(.001, model.unit * W.grown(w)), hue: M.hueOf(w.o) }; if (still) { const q = W.rock(w); Object.assign(o, { r: q.r, lean: q.lean }); } else Object.assign(o, { roll: 2 * Math.PI * w.age / 180, flame: .9 + .1 * Math.random() }); use(o); }
    const span = (c, r, q) => [Math.floor((c - r) / q), Math.floor((c + r) / q)], [x0, x1] = span(cam.x, wide + 6, 10), [y0, y1] = span(cam.y, half + 6, 10);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const r = M.at(i, j); if (r) use({ model: boulders[r.id % 4], x: r.x, y: r.y, r: r.id, k: r.r, spin: r.id + t / 9000, rock: true }); }
    for (let i = x0; i <= x1 + 1; i++) lines.push([i * 10, (y0 - 1) * 10, i * 10, (y1 + 2) * 10, i % 5 ? .045 : .1]); for (let j = y0; j <= y1 + 1; j++) lines.push([(x0 - 1) * 10, j * 10, (x1 + 2) * 10, j * 10, j % 5 ? .045 : .1]);
    for (const [z, q, a] of [[-60, 16, .7], [-150, 22, .4]]) { const k = 1 - z / HIGH, [a0, a1] = span(cam.x, wide * k, q), [b0, b1] = span(cam.y, half * k, q); for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) { const h = Math.abs(Math.sin(i * 12.99 + j * 78.23 + z)) * 43758.5 % 1, h2 = h * 97 % 1; dots.push([(i + h) * q, (j + h2) * q, z, 1 + 1.4 * h2, a * (.4 + .6 * h)]); } }
    const bolts = new Map(); for (const q0 of M.shots) {       // the shots of every color and size of ship are drawn together
      const [sx, sy] = C.shotAt(q0); if (!sees(sx, sy, 6)) continue; const q = { ...q0, age: Math.max(0, q0.age - late) }, [ax, ay] = C.shotAt(q), dx = X(ax) - ax, dy = Y(ay) - ay, hue = q.heal ? 140 : M.hueOf(q.o), unit = q.o.model.unit, key = hue + '|' + unit; if (!bolts.has(key)) bolts.set(key, [hue, [], unit]);
      bolts.get(key)[1].push(ax + dx + Math.cos(q.a) * q.body, ay + dy + Math.sin(q.a) * q.body, q.z, ax + dx, ay + dy, q.z, C.fade(q.speed, q.age, q.life) * q.dim, q.size, q.seed, q.age / q.life);
    }
    for (const l of M.fx.lights) { const e = l.power, b = Math.min(1, e); sparks.push(l.x, l.y, 1, 2.5 + 1.5 * e, .3 * b, .115 * b, .02 * b, l.x, l.y, 1.5, .5 + .35 * e, b, .7 * b, .3 * b); }
    for (const q0 of M.fx.sparks) { const q = { ...q0, age: Math.max(0, q0.age - late) }, h = 1 - q.age / q.life, [x, y, z] = C.sparkAt(q); sparks.push(x, y, z, q.size * (.5 + .5 * h), Math.min(1, 2 * h), .95 * Math.pow(h, 1.2), .55 * h * h * h); }
    const gems = []; for (const g of M.gems) { const [x, y] = G.at(g, 1 - m); if (!sees(x, y, 3)) continue; const o = G.out(g, 1 - m), k = G.size(g) * (.3 + .7 * o), gx = X(x), gy = Y(y); gems.push({ x: gx, y: gy, z: -1 - 2 * (1 - o), k, out: o, seed: g.seed, turn: t / 1600 + 6.3 * g.seed }); sparks.push(gx, gy, -.5, 1.9 * k, .2 * o, .015 * o, .03 * o); }
    names(tags, cam, half);
    return { x: cam.x, y: cam.y, half, high: HIGH, gems, notes: M.fx.notes.map(q => ({ n: q.n, x: cam.x + q.x, y: cam.y + q.y, ...G.note(q.age - 1 + m) })), items, foes: [], bolts: [...bolts.values()], bars, rivalUnit: 1, small: [], shots: [], shotUnit: 1, sparks, lights: M.fx.lights.map(l => [l.x + .8 * Math.cos(l.out), l.y + .8 * Math.sin(l.out), 2.5, l.power]), lines, dots };
  }
  function canvas(c, w, h) { const d = Math.min(2, devicePixelRatio || 1), W1 = Math.round(w * d), H1 = Math.round(h * d); if (c.width !== W1 || c.height !== H1) { c.width = W1; c.height = H1; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return g; }
  function names(tags, cam, half) {                            // the names under the ships
    const cv = viewer.canvas, w = cv.clientWidth, h = cv.clientHeight, g = canvas(H.names, w, h), k = h / 2 / half; g.font = '11px "IBM Plex Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
    for (const [x, y, text, hue] of tags) { g.fillStyle = hsl(hue); g.fillText(text, w / 2 + (x - cam.x) * k, h / 2 - (y - cam.y) * k); }
  }
  function chart() {                                            // the asteroids of the radar: drawn once
    const n = M.set.map, c = V.map = document.createElement('canvas'); c.width = c.height = 2 * n; const g = c.getContext('2d'); g.fillStyle = 'rgba(190, 200, 215, .38)'; for (const q of M.rocks) if (q) { const r = Math.max(.5, .16 * q.r * 1.3); g.beginPath(); g.arc((q.x + M.half) / M.full * 2 * n, (M.half - q.y) / M.full * 2 * n, r, 0, 7); g.fill(); }
  }
  function radar() {
    const w = H.radar.clientWidth, g = canvas(H.radar, w, w), at = (x, y) => [(M.d1(x) + M.half) / M.full * w, (M.half - M.d1(y)) / M.full * w], dot = (x, y, r, c) => { const [a, b] = at(x, y); g.fillStyle = c; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); }, me = seenShip();
    g.drawImage(V.map, 0, 0, w, w); if (M.final) { g.strokeStyle = 'rgba(255, 128, 128, .6)'; g.beginPath(); g.arc(w / 2, w / 2, Math.min(w / 2 - 1, Math.sqrt(Math.min(1, (M.tick - M.final) / 36000)) * .65 * w), 0, 7); g.stroke(); }
    for (const h of M.stations) if (h.alive) { const [x, y] = at(h.x, h.y), r = 3 + h.level; g.fillStyle = hsl(K.HUES[h.team]); g.fillRect(x - r, y - r, 2 * r, 2 * r); if (M.tick - h.hit < 3 * TICK && M.tick % 30 < 15) { g.strokeStyle = '#fff'; g.strokeRect(x - r - 2, y - r - 2, 2 * r + 4, 2 * r + 4); } }
    for (const o of M.ships) { if (o === me || o.down || o.out) continue; const friend = o.team !== null && o.team === M.me.team; if (friend || M.final || M.me.out || M.far(o.s, me.s) < 90) dot(o.s.x, o.s.y, 1 + .22 * o.level, hsl(M.hueOf(o))); }
    if (!me.down) { const [x, y] = at(me.s.x, me.s.y); g.save(); g.translate(x, y); g.rotate(-me.s.r); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(6, 0); g.lineTo(-4, 3.6); g.lineTo(-4, -3.6); g.fill(); g.restore(); }
  }
  function frame(t) {
    if (!M) return; V.raf = requestAnimationFrame(frame); if (!viewer.canvas.clientWidth) { V.last = 0; return; }
    if (!V.paused) { V.rest += Math.min(.1, V.last ? (t - V.last) / 1000 : 0) * TICK; while (V.rest >= 1) { V.rest--; tick(); } V.mix = V.rest; } V.last = t; viewer.drawStage(scene(t)); if (t - V.hud > 100) { V.hud = t; figures(t); }
  }

  /* ----- the figures and panels ----- */
  const bar = (name, cls) => { const d = el('div', 'fhbar'), dt = el('dt', '', name), dd = el('dd'), i = el('i', cls); d.append(dt, dd, i); return { d, dt, dd, i }; };
  function page() {                                             // the parts of the page, made at the first match
    if (hud) return; hud = el('div', 'flighthud matchhud'); hud.hidden = true; H.root = hud; H.names = el('canvas', 'mnames'); H.names.setAttribute('aria-hidden', 'true');
    H.top = el('div', 'mhead'); H.info = el('div', 'minfo'); H.news = el('div', 'mnews'); H.news.setAttribute('role', 'status'); H.offer = el('div', 'moffer'); const mid = el('div', 'mmid'); mid.append(H.offer, H.news);
    const side = el('div', 'mside'), btns = el('div', 'mbtns'), mk = (text, tip, f) => { const b = el('button', '', text); b.title = tip; b.onclick = () => { f(); if (M) viewer.canvas.focus({ preventScroll: true }); }; btns.append(b); return b; };
    H.up = mk('Upgrades', 'The eight stats of the ship (keys 1 to 8)', () => H.stats.classList.toggle('open')); mk('Scores', 'All ships of the match (Tab)', () => overlay(V.panel === 'table' ? '' : 'table')); mk('Menu', 'Pause, new settings, leave (Esc)', () => pause()); H.radar = el('canvas', 'mradar'); H.radar.setAttribute('aria-label', 'Radar'); side.append(btns, H.radar); H.top.append(H.info, mid, side);
    H.fig = el('dl', 'fhfig'); H.ship = el('div', 'mship'); H.shipName = raw('b'); H.lives = el('span', 'dim'); H.ship.append(H.shipName, H.lives); H.shield = bar('Shield', 'bsh'); H.gems = bar('Gems', 'bgem'); H.energy = bar('Energy', 'ben'); H.arm = bar('Rocket', 'barm'); H.score = bar('Score', ''); H.fig.append(H.ship, H.score.d, H.shield.d, H.gems.d, H.energy.d, H.arm.d);
    H.stats = el('div', 'mstats'); H.rows = K.STATS.map((name, i) => { const b = el('button'), k = raw('kbd', '', String(i + 1)), n = el('span', '', name), p = raw('i'); b.append(k, n, p); b.onclick = () => { M.upgrade(M.me, i); figures(0); viewer.canvas.focus({ preventScroll: true }); }; H.stats.append(b); return { b, p }; }); H.price = el('p', 'dim'); H.stats.append(H.price);
    H.dock = el('div', 'mdock'); H.panel = el('div', 'mpanel'); H.panel.hidden = true;
    H.stick = el('div', 'fhstick'); H.knob = el('i'); H.stick.append(H.knob); H.stick.title = 'Steering circle: the ship turns to where you push the knob; pushed past the inner ring it also thrusts'; const touch = el('div', 'fhtouch'); H.launch = el('button', 'mlaunch', 'Rocket'); H.rcs = el('button', '', 'RCS'); H.fire = el('button', 'mfire', 'Fire'); touch.append(H.launch, H.rcs, H.fire);
    hud.append(H.names, H.top, H.fig, H.stats, H.stick, touch, H.dock, H.panel); viewer.canvas.parentElement.append(hud); bind(); if (window.ResizeObserver) new ResizeObserver(() => { if (M) fit(); }).observe(viewer.canvas.parentElement);
  }
  function fit() { const b = viewer.canvas.parentElement, c = hud.classList; c.toggle('small', b.clientWidth < 1000 || b.clientHeight < 440); c.toggle('thin', b.clientWidth < 500); c.toggle('low', b.clientHeight < 440); }
  const put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  function figures(t) {
    if (!M) return; const me = M.me, p = me.p, now = performance.now(); if (V.news.length && V.news[0].till < now) { V.news = V.news.filter(n => n.till >= now); H.news.replaceChildren(...V.news.map(n => el('p', '', n.text))); }
    radar(); put(H.shipName, `T${me.level} ${me.name}`); put(H.lives, me.lives === Infinity ? '' : fill('Lives: {0}', me.lives)); put(H.shield.dd, String(Math.round(me.shield))); H.shield.i.style.width = 100 * me.shield / me.arm.full + '%'; put(H.gems.dd, Math.floor(me.gems) + ' / ' + me.cargo); H.gems.i.style.width = 100 * me.gems / me.cargo + '%'; put(H.energy.dd, String(Math.round(me.s.energy))); H.energy.i.style.width = Math.min(100, 100 * me.s.energy / Math.max(1e-6, p.energy)) + '%';
    const d = p.dash, on = d && !me.guns.length ? me.s.energy >= d.start && me.s.wait <= 0 && !me.s.dash : C.pulse(me.guns, me.s, M.tick, 1); H.energy.i.className = 'ben' + (on === null ? '' : on ? ' ready' : ' wait'); put(H.score.dd, String(Math.round(me.score))); put(H.fire, d && !me.guns.length ? 'Dash' : 'Fire');
    H.arm.d.hidden = !me.arm2; H.launch.style.visibility = me.arm2 ? '' : 'hidden'; if (me.arm2) { put(H.arm.dt, W.TYPES[me.arm2].name); put(H.launch, W.TYPES[me.arm2].name); put(H.arm.dd, '× ' + me.ammo[me.arm2]); H.arm.i.style.width = 100 - 100 * Math.max(0, me.armAt - M.tick) / me.armWait + '%'; } H.rcs.setAttribute('aria-pressed', String(me.u.rcs));
    const cost = M.priceOf(me), can = M.alive(me) && me.level < 7 && me.gems >= cost; H.stats.hidden = me.level >= 7; H.up.hidden = me.level >= 7; H.up.classList.toggle('can', can && me.ups.some(u => u < me.level)); H.rows.forEach((r, i) => { const u = me.ups[i]; r.b.disabled = !can || u >= me.level; put(r.p, '■'.repeat(u) + '□'.repeat(me.level - u)); }); put(H.price, fill('Each costs {0} gems', cost));
    offer(); board(); if (!H.dock.hidden) { if (!me.dock) H.dock.hidden = true; else dock(true); } if (V.panel === 'table' && Math.floor(now / 1000) !== V.sec) { V.sec = Math.floor(now / 1000); overlay('table'); }
  }
  function offer() {                                            // a full cargo: the next ships and one more life
    const me = M.me, L = M.alive(me) && !me.dock && me.gems >= me.cargo ? M.choices(me) : [], more = M.alive(me) && !M.final && me.gems >= me.cargo && me.lives < M.livesOf(me.level), wait = M.alive(me) && me.gems >= me.cargo && !L.length && me.entry.next.length, key = L.map(e => e.code).join() + more + wait; if (V.offer === key) return; V.offer = key; const out = [];
    L.forEach((e, i) => { const b = el('button'), k = raw('kbd', '', i ? '0' : '9'); b.append(k, ' ', raw('span', '', `T${e.level} ${e.name}`)); b.onclick = () => evolve(i); out.push(b); }); if (more) { const b = el('button', 'life', 'One more life'); b.onclick = () => { M.life(me); V.offer = null; }; out.push(b); } if (wait && !L.length) out.push(el('p', '', M.set.mode === 'team' && me.level < M.set.maxLevel ? 'Your station must grow before you can upgrade: bring it gems' : 'This is your highest tier')); H.offer.replaceChildren(...out);
  }
  function evolve(i) { if (M.evolve(M.me, i)) { V.offer = null; M.me.s.energy = M.me.p.energy; } viewer.canvas.focus({ preventScroll: true }); }
  function board() {                                            // the box at the upper left: the time, the teams or the ships that are left
    const box = document.createDocumentFragment(), line = el('p'); line.append(el('b', '', M.set.mode === 'team' ? 'Team' : 'Survival'), ' ', raw('span', '', mmss(M.tick / TICK))); box.append(line);
    for (const h of M.stations) { const d = el('div', 'mteam' + (h.alive ? '' : ' gone') + (h.team === M.me.team ? ' own' : '')); d.style.setProperty('--c', hsl(K.HUES[h.team])); d.append(el('span', '', K.TEAMS[h.team])); if (h.alive) { const n = h.modules.filter(m => m.alive).length, i = el('i'); i.style.width = 100 * h.gems / M.capacity(h) + '%'; const s = raw('span', 'lv', `Lv ${h.level} · ${n}/${h.modules.length}`); d.append(s, i); d.title = fill('Gems of the station: {0} of {1}', Math.floor(h.gems), M.capacity(h)); } else d.append(el('span', 'lv', 'Out')); box.append(d); }
    if (M.set.mode !== 'team') { const n = M.ships.filter(o => !o.out).length; box.append(el('p', 'dim', M.final ? fill('Ships left: {0}', n) : fill('Last phase in {0}', mmss(M.set.finalTime * 60 - M.tick / TICK)))); }
    H.info.replaceChildren(box);
  }
  function dock(again) {                                        // in the depot: credits, the weapon store, healing
    const me = M.me; if (!me.dock) return; H.dock.hidden = false; const key = me.credits + '|' + JSON.stringify(me.ammo) + me.heal + Math.ceil((K.DOCK - (M.tick - me.docked)) / TICK); if (again && V.dock === key) return; V.dock = key;
    const head = el('div', 'mdhead'), out = el('button', 'go', 'Leave the depot'); out.title = 'Enter'; out.onclick = undock; head.append(el('b', '', 'Depot'), el('span', '', fill('Credits: {0}', me.credits)), el('span', 'dim', fill('You can stay {0} s', Math.ceil((K.DOCK - (M.tick - me.docked)) / TICK)))); const list = el('div', 'mstore');
    for (const [type, price, n] of K.STORE) { const b = el('button'); b.append(el('span', '', W.TYPES[type].name), raw('span', 'n', ` × ${n}`), raw('small', '', ` ${price}${me.ammo[type] ? ' · ✓ ' + me.ammo[type] : ''}`)); b.disabled = me.credits < price; b.onclick = () => { M.buy(me, type); dock(); }; list.append(b); }
    if (M.set.healing) { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = me.heal; i.onchange = () => { me.heal = i.checked; }; l.append(i, ' ', el('span', '', 'My shots heal friends and the station')); list.append(l); } H.dock.replaceChildren(head, list, out);
  }
  function undock() { if (M && M.leave(M.me)) H.dock.hidden = true; if (M) viewer.canvas.focus({ preventScroll: true }); }
  function table() {
    const T = el('table'), tr = el('tr'); for (const h of ['', 'Pilot', 'Ship', 'Score', 'Destroyed', 'Lost']) tr.append(el('th', '', h)); T.append(tr); M.table().forEach((o, i) => { const r = el('tr', (o === M.me ? 'me' : '') + (o.out ? ' out' : '')), name = raw('td', '', o.call); name.style.color = hsl(M.hueOf(o)); if (o === M.me) delete name.dataset.noi18n; r.append(raw('td', '', String(i + 1)), name, raw('td', '', `T${o.level} ${o.name}`), raw('td', '', String(Math.round(o.score))), raw('td', '', String(o.kills)), raw('td', '', String(o.deaths))); T.append(r); }); const box = el('div', 'mtable'); box.append(T); return box;
  }
  function overlay(kind) {                                      // '' none, table, pause, out (you are out, the others go on), end
    V.panel = kind; H.panel.hidden = !kind; if (!kind) return; const top = H.panel.querySelector('.mtable'), at = top ? top.scrollTop : 0, out = [], row = el('div', 'mrowb'), b = (t, f, main) => { const x = el('button', main ? 'go' : '', t); x.onclick = f; row.append(x); return x; };
    const again = () => { overlay(''); begin(); }, set = () => { stop(); open(); };
    if (kind === 'pause') { out.push(el('h3', '', 'Paused')); const p = el('p', 'dim'); if (matchMedia('(pointer: coarse)').matches) p.append(el('span', '', 'Steering circle: the ship turns to where you push the knob; pushed past the inner ring it also thrusts')); else p.append(el('span', '', 'Mouse: aim, left button fires, right button thrusts. Arrow keys, Space: turn, thrust, fire.'), ' ', el('span', '', '1 to 8: stats, 9 and 0: next ship, Alt or E: launch, Shift: next weapon, Ctrl: RCS, Tab: scores, Enter: leave the depot.')); out.push(p); b('Go on', () => pause(false), true); b('Start again', again); b('New settings', set); b('Leave the match', stop); }
    else if (kind === 'out') { out.push(el('h3', '', 'You are out')); b('Watch', () => overlay(''), true); b('Start again', again); b('Leave the match', stop); out.push(table()); }
    else if (kind === 'end') { const o = M.over, won = o.team !== null ? o.team === M.me.team : o.ship === M.me; out.push(el('h3', '', won ? 'You win' : o.team !== null ? fill('The {0} team wins', K.TEAMS[o.team]) : o.ship ? fill('{0} wins', o.ship.call) : 'Nobody is left'), el('p', 'dim', fill('Time: {0}', mmss(o.tick / TICK)))); b('Start again', again, true); b('New settings', set); b('Leave the match', stop); out.push(table()); }
    else { b('Close', () => overlay('')); out.push(table()); }
    out.push(row); H.panel.replaceChildren(...out); const t2 = H.panel.querySelector('.mtable'); if (t2) t2.scrollTop = at; if (kind !== 'table') { const f = row.querySelector('.go'); if (f) f.focus({ preventScroll: true }); }
  }
  function pause(on = !V.paused) { if (V.done) { overlay(V.panel ? '' : 'end'); return; } V.paused = on; release(); overlay(on ? 'pause' : ''); if (!on) viewer.canvas.focus({ preventScroll: true }); }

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
      if (e.key === 'Escape') { eat(e); if (e.repeat) return; if (V.panel === 'table') overlay(''); else pause(); return; } if (!free) { if (!button && e.key !== 'Tab') eat(e); else e.stopPropagation(); return; }
      if (e.key === 'Tab') { eat(e); if (!e.repeat) overlay(V.panel === 'table' ? '' : 'table'); return; } if (e.key === 'Control') { if (!e.repeat) setRcs(); e.stopPropagation(); return; } const command = e.ctrlKey || e.metaKey; if (command && !HELD[e.key] && !TURN[e.key]) { e.stopPropagation(); return; }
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
