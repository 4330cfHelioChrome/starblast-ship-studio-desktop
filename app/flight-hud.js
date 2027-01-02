// The parts of the screen that the test flight and the duel have in common with a match (match-ui.js): radar, signals, name plates, the mark of a destroyed ship, the eight upgrades one by one, the factors and
// the pause. flight.js calls it where it is there; the Ship Index takes flight.js over without it. Pictures, bubbles and plates come from signs.js.
window.StudioFlightHud = (() => {
  const S = window.StudioSigns, N = window.SignCore, K = window.MatchCore, $ = id => document.getElementById(id), REACH = 120, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const raw = (tag, cls, text) => { const e = el(tag, cls, text); e.dataset.noi18n = ''; return e; }, FACTORS = ['speed', 'friction', 'damage', 'shieldRegen', 'energyRegen', 'rocks', 'crystal'];        // REACH: how far the radar sees, in map units
  let A = null, H = null, F = null, spoken = 0, shownAt = 0;       // A: what flight.js offers; H: the parts of the page; F: the flight; spoken: the words since the field was opened

  const hsl = h => `hsl(${h} 100% 68%)`, back = () => A.viewer.canvas.focus({ preventScroll: true }), small = () => $('flightHud').classList.contains('small'), its = () => (A.hue() + 170) % 360;
  function init(api) {
    A = api; H = {}; const hud = $('flightHud'); H.over = el('canvas', 'mnames'); H.over.setAttribute('aria-hidden', 'true'); hud.prepend(H.over);
    H.side = el('div', 'fhside'); H.scope = el('div', 'mscope'); H.radar = el('canvas', 'mradar'); H.radar.setAttribute('aria-label', 'Radar'); H.scope.append(H.radar, el('i', 'msweep'));
    H.status = S.status(() => { A.rcs(); figures(); back(); }); H.news = el('div', 'mnews'); H.news.setAttribute('role', 'status'); hud.classList.add('full'); hud.append(H.status.box, H.news);        // (full: the rows of the small table that the status box shows are hidden)
    const tool = (text, pic, k, tip, f) => { const b = el('button', 'mtool'); b.title = tip; b.setAttribute('aria-label', text); b.append(S.art(pic), el('span', '', text), raw('kbd', '', k)); b.onclick = () => { f(); back(); }; return b; }; H.tools = el('div', 'mtools');
    H.talk = tool('Signals', 'talk', 'C', 'Say something with the signs of the game; in a duel the opponent answers (C)', () => chat()); H.pause = tool('Pause', 'pause', 'P', 'Stop the time of the flight and let it go on (P)', () => pause()); H.tools.append(H.talk, H.pause); H.side.append(H.tools, H.scope); hud.append(H.side);
    H.radar.addEventListener('pointerdown', e => { if (!F || !F.watch || F.paused || e.button > 0) return; e.preventDefault(); const r = H.radar.getBoundingClientRect(), mid = FC.on ? F.cam : F.s; FC.jump(mid.x + (2 * (e.clientX - r.left) / r.width - 1) * REACH, mid.y + (1 - 2 * (e.clientY - r.top) / r.height) * REACH); back(); });
    H.chat = el('div', 'mchat'); H.chat.hidden = true; hud.append(H.chat); H.still = el('div', 'fhpause', 'Paused'); H.still.hidden = true; hud.append(H.still);
    // the bar of a duel between two bots: the speed of the time
    H.look = el('div', 'mwatch'); H.rate = raw('button'); H.rate.title = 'Speed of the duel'; H.rate.onclick = () => { if (F) { F.rate = [1, 2, 4][([1, 2, 4].indexOf(F.rate) + 1) % 3]; watch(true); } back(); }; H.free = el('button', 'mfree', 'Free camera'); H.free.title = 'Move the camera yourself (F)'; H.free.onclick = () => { FC.set(!FC.on); back(); }; const mine = el('button', '', 'Fly it yourself'); mine.onclick = () => { $('duelGo').click(); back(); }; H.look.append(mine, H.free, H.rate); hud.append(H.look);
    // the eight upgrades
    H.cards = K.STATS.map((name, i) => { const [short, pic, cls] = S.STATS[i], b = el('button', 'fstat ' + cls), v = raw('b'); b.title = name; b.setAttribute('aria-label', name); b.append(S.art(pic), el('span', '', short), v, raw('kbd', '', String(i + 1))); b.onclick = () => { A.upgrade(i); back(); }; return { b, v }; }); $('statList').append(...H.cards.map(c => c.b));
    // the factors, with the limits of a match
    H.rows = {}; const NAMES = { speed: 'Ship speed', friction: 'Friction', damage: 'Damage', shieldRegen: 'Shield regeneration', energyRegen: 'Energy regeneration', rocks: 'Asteroid strength', crystal: 'Gems' };
    for (const key of FACTORS) { const [a, b, step] = K.LIMITS[key], l = el('label', 'mrow'), i = el('input'), o = raw('output'); i.type = 'range'; i.min = a; i.max = b; i.step = step; i.oninput = () => A.factor(key, +i.value); l.append(el('span', '', NAMES[key]), i, o); H.rows[key] = { i, o }; $('factList').append(l); }
    const usual = el('button', '', 'Standard values'); usual.onclick = () => { for (const key of FACTORS) A.factor(key, key === 'speed' ? 1.2 : 1); back(); }; $('factList').append(usual);
  }
  // the free camera of a duel that you watch (freecam.js)
  const FC = window.StudioFreeCam.create({ canvas: () => A.viewer.canvas, live: () => !!(F && F.watch), cam: () => F.cam, half: () => A.half(), changed: on => { if (on) news(window.StudioFreeCam.hint()); H.free.setAttribute('aria-pressed', String(on)); } });
  function watch(on) { if (!H) return; if (!on && FC.on) FC.set(false); $('flightHud').classList.toggle('watching', on); H.talk.hidden = on; if (on) { chat(false); H.rate.textContent = '×' + (F && F.rate || 1); } }
  function marks() {                                            // the upgrades and the factors as they are
    if (!H) return; const L = A.levels(), f = A.factors(); $('fStats').hidden = L.one; if (L.one) $('statBox').hidden = true;
    H.cards.forEach((c, i) => { c.v.textContent = L.at[i] + '/' + L.top; c.b.classList.toggle('full', L.at[i] >= L.top); });
    for (const key of FACTORS) { const r = H.rows[key]; r.i.value = f[key]; r.o.textContent = '×' + f[key]; }
  }
  function fit() { const e = $('fEnd'); $('flightHud').style.setProperty('--top', e.offsetTop + e.offsetHeight + 16 + 'px'); }
  // the status box stands below the rows that are always in sight; the panels open over it
  function under() { let y = 0; for (const id of ['fEnd', 'fUp', 'fBattle', 'fScore']) { const e = $(id); if (e.offsetHeight) y = Math.max(y, e.offsetTop + e.offsetHeight); } y += 16; if (y !== H.y) { H.y = y; H.status.box.style.top = y + 'px'; } }
  // a line of news in the upper middle, as in a match; kind 'warn': large and cyan
  let lines = []; const list = () => H.news.replaceChildren(...lines.map(n => el('p', n.kind || '', n.text)));
  function news(text, kind) { lines = lines.filter(n => n.text !== text); lines.push({ text, kind, till: performance.now() + Math.max(3500, 60 * text.length) }); if (lines.length > 4) lines.shift(); list(); }
  function open(flight) { F = flight; FC.reset(); H.free.setAttribute('aria-pressed', 'false'); lines = []; list(); H.status.sum = undefined; fresh(); pause(false); marks(); fit(); }
  function close() { F = null; chat(false); H.still.hidden = true; }
  function fresh() { if (F) { chat(false); S.words(H.chat, A.talk(), c => { speak(c); back(); }); F.said = ''; } }        // another mode: other words
  function pause(on = !F.paused) { if (!F) return; A.pause(on); H.still.hidden = !on; H.pause.setAttribute('aria-pressed', String(on)); }
  function chat(on = H.chat.hidden) { if (on && (!F || F.down || F.watch)) return; H.chat.hidden = !on; H.talk.setAttribute('aria-pressed', String(on)); spoken = 0; shownAt = performance.now(); }
  function speak(c) { if (!F || !A.say(c)) return; shownAt = performance.now(); if (++spoken >= N.MOST) chat(false); }
  // a key of the flight; true: it was one of these
  function key(e) {
    if (FC.key(e)) return true; const letter = /^Key([A-Z])$/.exec(e.code), digit = /^Digit([1-8])$/.exec(e.code); if (digit && !e.shiftKey) { if (!e.repeat) A.upgrade(digit[1] - 1); return true; }
    if (e.key === 'Escape' && !H.chat.hidden) { chat(false); return true; } if (!letter) return false; if (letter[1] === 'C') { if (!e.repeat) chat(); return true; } if (!H.chat.hidden) { if (!e.repeat) speak(letter[1]); return true; } if (letter[1] === 'P') { if (!e.repeat) pause(); return true; } return false;
  }
  function radar() {
    const w = H.radar.clientWidth; if (!w) return; const g = S.canvas(H.radar, w, w), k = 1 / REACH, me = FC.on ? F.cam : F.s, unit = Math.max(3, w / 48), at = (x, y) => [w / 2 * (1 + (x - me.x) * k), w / 2 * (1 - (y - me.y) * k)]; S.field(g, w, A.hue(), me.x, me.y, k);
    if (A.rocks()) { g.fillStyle = `hsla(${A.hue()}, 40%, 65%, .42)`; const a = v => Math.floor((v - REACH) / 10), b = v => Math.ceil((v + REACH) / 10); for (let i = a(me.x); i <= b(me.x); i++) for (let j = a(me.y); j <= b(me.y); j++) { const r = A.rockAt(i, j); if (!r) continue; const [x, y] = at(r.x, r.y); g.beginPath(); g.arc(x, y, Math.max(1, .5 * r.r * k * w), 0, 7); g.fill(); } }
    const edge = v => Math.max(.04 * w, Math.min(.96 * w, v)), blip = (x, y, hue) => { const [a, b] = at(x, y); S.blip(g, edge(a), edge(b), .85 * unit, hsl(hue)); };        // who is farther away stays at the edge
    for (const a of F.foes) blip(a.x, a.y, a.s.hue); if (F.duel && !F.duel.down) blip(F.duel.s.x, F.duel.s.y, its()); if (FC.on) { if (!F.down) blip(F.s.x, F.s.y, A.hue()); S.frame(g, w, k * A.half(), A.viewer.canvas.clientWidth / Math.max(1, A.viewer.canvas.clientHeight)); } else if (!F.down) S.here(g, w, unit);
  }
  function figures(pulse = H.pulse0) {
    H.pulse0 = pulse; radar(); under(); const now = performance.now(); if (lines.length && lines[0].till < now) { lines = lines.filter(n => n.till >= now); list(); }
    S.fill(H.status, { lives: Infinity, level: F.level, name: F.title, model: F.model, rcs: F.u.rcs, shield: [F.down ? 0 : F.shield, F.arm.full], energy: [F.s.energy, F.p.energy], gems: [F.gems, F.cargo], pulse });
    if (!H.chat.hidden && (F.down || performance.now() - shownAt > N.STAY * 1000)) chat(false);
  }
  // What lies over the picture: the plate of the opponent and what the ships say. v: { cam, half, m, s: your ship in this picture, foe: the place of the opponent, its shield and gems }. Returns the signs in the map: R.I.P
  function draw(F, v) {
    const cv = A.viewer.canvas, w = cv.clientWidth, h = cv.clientHeight, g = S.canvas(H.over, w, h), k = h / 2 / v.half, X = x => w / 2 + (x - v.cam.x) * k, Y = y => h / 2 - (y - v.cam.y) * k, d = F.duel, talk = A.talk(), T = A.C.TICK, f = FC.shrink();
    if (d && v.foe) S.plate(g, { x: X(v.foe.x), y: Y(v.foe.y - 2 - d.hull.reach), w: Math.max(128 * f, 10 * k * (small() ? 1.5 : 1)), scale: f, small: small(), hue: its(), name: v.names ? v.names[1] : d.name, level: d.level, rank: F.score > d.score ? 2 : 1, score: d.score, shield: v.foe.shield, gems: v.foe.gems });
    if (v.names && !F.down) S.plate(g, { x: X(v.s.x), y: Y(v.s.y - 2 - F.hull.reach), w: Math.max(128 * f, 10 * k * (small() ? 1.5 : 1)), scale: f, small: small(), hue: A.hue(), name: v.names[0], level: F.level, rank: F.score > d.score ? 1 : 2, score: F.score, shield: F.shield / F.arm.full, gems: F.gems / F.cargo });
    for (const [o, at, hue] of [[F, v.s, A.hue()], [d, v.foe, its()]]) if (o && at && o.said && !o.down && F.tick - o.saidAt < N.SHOWN * T) S.bubble(g, { x: X(at.x), y: Y(at.y) - o.hull.reach * k - 6, w, h, size: Math.max((small() ? 40 : 46) * f, 3.2 * k), said: o.said, talk, hue, alpha: Math.min(1, (N.SHOWN * T - F.tick + o.saidAt) / 30) });
    S.count(H.status, F.score); for (const q of F.wins) S.points(g, { n: q.n, x: X(q.x), y: Y(q.y), t: q.age / (2 * T), small: small() });
    return F.rips.map(r => { const e = Math.pow(Math.max(.001, 1 - (r.age - 1 + v.m) / (5 * T)), .25), q = Math.max(6, small() ? 110 * f * v.half / h : 0) * e; return { pic: S.stone(r), at: [[r.x - q, r.y + q], [r.x + q, r.y + q], [r.x + q, r.y - q], [r.x - q, r.y - q]], z: 0, a: .5 * e }; });
  }
  return { init, open, close, fresh, fit, marks, key, figures, draw, chat, pause, news, watch, cam: FC };
})();
