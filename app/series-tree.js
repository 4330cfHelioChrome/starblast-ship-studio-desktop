// Two windows of the Series panel (series.js, desktop program): the upgrade tree of a series, drawn like the ship tree of the game, where lines between the ships are pulled and cut; and "Insert ships",
// which puts copies of ships of the library, of another series, of the game or a mod at a place of a tier.
// TreeCore holds the places and the rules of a change and has no page in it. The windows get what they need from series.js (X in StudioSeriesTree.init).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TreeCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const W = 116, H = 84, GAP = 34, ROW = 78, LEFT = 64, TOP = 14, MOST = 2;
  // all: the arranged ships (SeriesCore); min: the least width. -> { width, height, rows: [{ level, y, n }], at: Map id -> { x, y }, gaps: [{ level, before (id or null), x, y }] }
  // One row for every tier up to the one after the highest, each in the middle; a gap is a place where a ship can be inserted.
  function place(all, min = 0) {
    const top = Math.min(7, Math.max(0, ...all.map(s => s.level)) + 1), rows = [], at = new Map(), gaps = [], by = l => all.filter(s => s.level === l), wide = n => n * (W + GAP) + GAP;
    const width = Math.max(min, LEFT + Math.max(1, ...Array.from({ length: top }, (_, i) => wide(by(i + 1).length))) + 10);
    for (let l = 1; l <= top; l++) {
      const L = by(l), y = TOP + (l - 1) * (H + ROW), x0 = LEFT + Math.max(0, (width - LEFT - 10 - wide(L.length)) / 2); rows.push({ level: l, y, n: L.length });
      L.forEach((s, i) => { const x = x0 + GAP + i * (W + GAP); at.set(s.id, { x, y }); gaps.push({ level: l, before: s.id, x: x - GAP / 2, y: y + H / 2 }); }); gaps.push({ level: l, before: null, x: x0 + wide(L.length) - GAP / 2, y: y + H / 2 });
    }
    return { width, height: TOP + top * (H + ROW) - ROW + 30, rows, at, gaps };
  }
  const line = (a, b) => { const x = a.x + W / 2, y = a.y + H, u = b.x + W / 2, v = b.y, m = Math.max(24, Math.abs(v - y) / 2); return `M${x} ${y}C${x} ${y + m} ${u} ${v - m} ${u} ${v}`; };
  // a line from one ship to another is made, or cut when it is there. -> { next: [id] } or { error: text, v: value }
  function toggle(all, from, to) {
    const a = all.find(s => s.id === from), b = all.find(s => s.id === to); if (!a || !b) return { error: 'This ship is not there any more.' };
    const have = a.next.filter(id => all.some(s => s.id === id)); if (have.includes(to)) return { next: have.filter(id => id !== to) };
    if (b.level !== a.level + 1) return { error: 'An upgrade leads to a ship of the next tier: tier {0}', v: a.level + 1 }; if (have.length >= MOST) return { error: '{0} has two upgrades already: cut one first', v: a.name };
    const code = id => all.find(s => s.id === id).code; return { next: have.concat(to).sort((p, q) => code(p) - code(q)) };
  }
  // a ship goes to another place: before another one, or to the end of a tier. -> { ids: the new order, codes: Map id -> the number that each ship of the two tiers has then } or null: nothing changes
  function shift(all, id, level, before) {
    const s = all.find(x => x.id === id), rest = all.filter(x => x.id !== id); if (!s || before === id) return null; const i = before ? rest.findIndex(x => x.id === before) : rest.filter(x => x.level <= level).length; if (i < 0) return null;
    const ids = rest.map(x => x.id); ids.splice(i, 0, id); if (level === s.level && ids.every((x, k) => x === all[k].id)) return null;
    const codes = new Map(), n = {}; rest.splice(i, 0, { ...s, level }); for (const x of rest) { n[x.level] = (n[x.level] || 0) + 1; if (x.level === level || x.level === s.level) codes.set(x.id, 100 * x.level + n[x.level]); } return { ids, codes };
  }
  // the ships on the way to this one and those that follow
  function path(all, id) {
    const by = new Map(all.map(s => [s.id, s])), down = new Set([id]), up = new Set([id]), go = [id]; while (go.length) { const s = by.get(go.pop()); for (const n of s ? s.next : []) if (!down.has(n) && by.has(n)) { down.add(n); go.push(n); } }
    for (let more = true; more;) { more = false; for (const s of all) if (!up.has(s.id) && s.next.some(n => up.has(n))) { up.add(s.id); more = true; } } return { up, down };
  }
  return { W, H, GAP, place, line, toggle, shift, path };
});

if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioSeriesTree = (() => {
  const T = window.TreeCore, NS = 'http://www.w3.org/2000/svg'; let X = null, win = null;                       // X: what series.js gives; win: the open tree { dlg, draw }

  /* ---------- the upgrade tree ---------- */
  function open() {
    if (win) return; const { el, raw, fill } = X, d = el('dialog', 'codedlg stdlg'), head = el('div', 'sthead'), h = el('h3', '', 'Upgrade tree'), bar = el('div', 'wsbar'), area = el('div', 'starea'), size = el('div', 'stsize'), canvas = el('div', 'stcanvas'), foot = el('p', 'stmsg');
    let from = null, sel = null, zoom = 1, back = [], drag = null, slid = false, busy = false; const B = X.bridge, all = () => X.all(), ship = id => all().find(s => s.id === id), HELP = 'Pull from the dot below a ship to a ship of the next tier. Drag a ship to another place to change its number. Click a line to cut it. + inserts ships.';
    const btn = (t, title, run) => { const b = el('button', '', t); b.title = title; b.onclick = run; bar.append(b); return b; }, tell = (t, ...v) => { foot.textContent = fill(t || HELP, ...v); };
    const asNow = s => (s.auto ? 'game' : s.next);               // the upgrades as the tree shows them, to take a change back: what the code says may have changed with the numbers
    const undo = btn('Undo', 'Take back the last change of the tree', async () => { const f = back.pop(); if (f) { await run(f()); tell(); } });
    const auto = btn('All automatic', 'Every ship leads to the two at the same place in the next tier, as the game chooses them', () => { const was = Object.fromEntries(all().map(s => [s.id, asNow(s)])); change(B.links(X.rel(), Object.fromEntries(all().map(s => [s.id, 'game']))), () => B.links(X.rel(), was)); });
    btn('Insert ships…', 'Put copies of your ships, or of ships of the game and its mods, into the series', () => insert(1, null));
    const out = btn('−', 'Smaller', () => scale(zoom / 1.25)), into = btn('+', 'Larger', () => scale(zoom * 1.25)); btn('Fit', 'The whole tree in the window', () => fit()); out.setAttribute('aria-label', 'Smaller'); into.setAttribute('aria-label', 'Larger');
    const close = btn('Close', 'Close the tree', () => d.close()); close.classList.add('stclose'); h.append(' ', raw('dim', '')); foot.setAttribute('role', 'status'); head.append(h, bar); size.append(canvas); area.append(size); d.append(head, area, foot); document.body.append(d);

    async function run(p) { if (busy) return null; busy = true; d.classList.add('busy'); try { const r = await X.act(p, tell); return r; } finally { busy = false; d.classList.remove('busy'); } }
    // tiers: where numbers change; the new ones are written into the code of the ships as well
    const numbered = (p, tiers) => Promise.resolve(p).then(async r => { if (r && r.error) return r; const q = await B.numbers(X.rel(), tiers); return { ...r, ...(q.error ? { error: q.error } : q.left ? { say: q.say, values: q.values } : {}) }; });
    async function change(p, undoIt, tiers) { if (tiers) { const u = undoIt; p = numbered(p, tiers); undoIt = r => numbered(u(r), tiers); } const r = await run(p); if (r && !r.error) { back.push(() => undoIt(r)); undo.disabled = false; } return r; }
    function link(a, b) {
      const r = T.toggle(all(), a, b); if (r.error) { tell(r.error, r.v); return; } const s = ship(a), had = asNow(s), cut = r.next.length < s.next.length, t = ship(b);
      change(B.next(X.rel(), a, r.next), () => B.next(X.rel(), a, had)).then(q => { if (q && !q.error) tell(cut ? '{0} no longer leads to {1}' : '{0} leads to {1} now', s.name, t.name); });
    }
    function connect(id) { from = id; if (id) { const s = ship(id); tell('{0}: choose its upgrades in tier {1}. Esc ends it.', s.name, s.level + 1); } else tell(); mark(); }
    function pickShip(id) { if (from && from !== id) { link(from, id); return; } if (from) { connect(null); return; } sel = sel === id ? null : id; mark(); const s = sel && ship(sel); if (!s) { tell(); return; } const to = s.next.map(ship).filter(Boolean); tell(to.length ? '{0} leads to {1}' : '{0} leads to no other ship', `${s.code} ${s.name}`, to.map(x => `${x.code} ${x.name}`).join(', ')); }

    /* ----- drawing ----- */
    let P = null, lines = [], cards = new Map();
    function mark() {
      const L = all(), p = sel && ship(sel) ? T.path(L, sel) : null, way = id => !p || p.up.has(id) || p.down.has(id), s = from && ship(from);
      for (const [id, c] of cards) { const x = ship(id); c.classList.toggle('dimmed', s ? id !== from && x.level !== s.level + 1 : !way(id)); c.classList.toggle('sel', id === sel && !s); c.classList.toggle('from', id === from); c.classList.toggle('can', !!s && x.level === s.level + 1); }
      for (const q of lines) { q.g.classList.toggle('dimmed', s ? q.a !== from : !!p && !((p.up.has(q.a) && p.up.has(q.b)) || (p.down.has(q.a) && p.down.has(q.b)))); q.g.classList.toggle('lit', s ? q.a === from : !!p && !q.g.classList.contains('dimmed')); }
    }
    const svg = (tag, a) => { const e = document.createElementNS(NS, tag); for (const k of Object.keys(a)) e.setAttribute(k, a[k]); return e; };
    function draw() {
      const L = all(); if (!X.data()) { d.close(); return; } const x = area.scrollLeft, y = area.scrollTop, focus = document.activeElement && canvas.contains(document.activeElement) ? document.activeElement.dataset.key : null; h.lastChild.textContent = X.data().name;
      P = T.place(L, Math.floor((area.clientWidth - 2) / zoom)); canvas.replaceChildren(); cards = new Map(); lines = []; canvas.style.width = P.width + 'px'; canvas.style.height = P.height + 'px'; if (from && !ship(from)) from = null; if (sel && !ship(sel)) sel = null;
      const S = svg('svg', { width: P.width, height: P.height, class: 'stlines' }); canvas.append(S);
      for (const r of P.rows) { const t = el('div', 'strow', fill('Tier {0}', r.level)); t.style.top = r.y + T.H / 2 - 10 + 'px'; canvas.append(t); }
      for (const s of L) for (const id of s.next) {
        const a = P.at.get(s.id), b = P.at.get(id); if (!a || !b) continue; const g = svg('g', { class: 'stline' + (s.auto ? ' auto' : ''), tabindex: 0, role: 'button' }), t = ship(id), title = svg('title', {}); title.textContent = `${s.code} ${s.name} → ${t.code} ${t.name}`; title.dataset.noi18n = '';
        const dd = T.line(a, b); g.append(title, svg('path', { d: dd, class: 'hit' }), svg('path', { d: dd, class: 'ink' })); g.dataset.key = s.id + '>' + id; g.setAttribute('aria-label', `${s.code} ${s.name} → ${t.code} ${t.name}`); g.onclick = () => link(s.id, id); g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Delete') { e.preventDefault(); link(s.id, id); } }; S.append(g); lines.push({ g, a: s.id, b: id });
      }
      for (const q of P.gaps) { const b = el('button', 'stplus', '+'); b.style.left = q.x + 'px'; b.style.top = q.y + 'px'; b.title = 'Insert ships here'; b.setAttribute('aria-label', fill(q.before ? 'Insert ships into tier {0} before {1}' : 'Insert ships at the end of tier {0}', q.level, q.before ? ship(q.before).name : '')); b.dataset.key = '+' + q.level + (q.before || ''); b.onclick = () => insert(q.level, q.before); canvas.append(b); }
      for (const s of L) canvas.append(card(s)); size.style.width = P.width * zoom + 'px'; size.style.height = P.height * zoom + 'px'; canvas.style.transform = `scale(${zoom})`; area.scrollLeft = x; area.scrollTop = y; undo.disabled = !back.length; auto.disabled = L.every(s => s.auto); mark();
      if (focus) { const e = [...canvas.querySelectorAll('[data-key]')].find(e => e.dataset.key === focus); if (e) e.focus({ preventScroll: true }); }
    }
    function card(s) {
      const c = el('div', 'stcard' + (s.error ? ' bad' : '')), b = el('button', 'stmain'), pic = el('span', 'srpic'), dot = el('button', 'stdot'), more = el('button', 'srmore', '⋯'), p = P.at.get(s.id); c.style.left = p.x + 'px'; c.style.top = p.y + 'px'; c.dataset.id = s.id; cards.set(s.id, c);
      b.append(pic, raw('stname', s.name), raw('srcode', String(s.code))); b.title = s.name; b.dataset.key = s.id; b.dataset.noi18n = ''; b.onclick = e => { if (slid && e.detail) return; pickShip(s.id); }; b.ondblclick = () => { if (!from && !s.error) { d.close(); X.load(s); } }; X.picture(s, pic);
      more.setAttribute('aria-label', 'More'); more.title = 'Open, fly, upgrades, order, tier'; more.dataset.key = '.' + s.id; more.onclick = () => X.actions(s, X.under(more), { host: d, done: () => d.close(), change, tell, insert }); c.oncontextmenu = e => { e.preventDefault(); if (drag && drag.touch) return; X.actions(s, { x: e.clientX, y: e.clientY }, { host: d, done: () => d.close(), change, tell, insert }); }; c.append(b, more);
      if (s.level < 7 && !s.error) { dot.title = 'Pull a line to an upgrade, or click and choose it'; dot.setAttribute('aria-label', fill('Upgrades of {0}', s.name)); dot.dataset.key = 'o' + s.id; dot.onpointerdown = e => start(e, s, 'line', dot); dot.onclick = e => { if (!e.detail) connect(from === s.id ? null : s.id); }; c.append(dot); }
      b.onpointerdown = e => { if (e.pointerType === 'touch') hold(e, s, b); else start(e, s, 'ship', b); }; b.addEventListener('touchmove', e => { if (drag && drag.touch) e.preventDefault(); }, { passive: false }); return c;
    }

    /* ----- pulling a line, or a ship to another place (touch: hold the ship for a moment first, so that a finger can also move the picture) ----- */
    const spot = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; };
    const under = q => { for (const [id, p] of P.at) if (q.x >= p.x - 6 && q.x <= p.x + T.W + 6 && q.y >= p.y - 10 && q.y <= p.y + T.H + 10) return id; return null; };
    const gapAt = q => { let best = null, m = 1e9; for (const g of P.gaps) { const k = Math.abs(g.x - q.x) + 3 * Math.abs(g.y - q.y); if (Math.abs(g.y - q.y) < T.H && k < m) { m = k; best = g; } } return best; };
    function start(e, s, kind, node) { slid = false; if (e.button || busy) return; if (kind === 'line') e.preventDefault(); drag = { id: e.pointerId, s, kind, node, x: e.clientX, y: e.clientY, on: false, last: e }; node.setPointerCapture(e.pointerId); node.onpointermove = move; node.onpointerup = end; node.onpointercancel = stop; }
    function hold(e, s, b) {
      slid = false; const x = e.clientX, y = e.clientY, off = () => { clearTimeout(t); b.onpointermove = b.onpointerup = b.onpointercancel = null; }, t = setTimeout(() => { off(); start(e, s, 'ship', b); if (drag) { drag.touch = true; lift(); } }, 350);
      b.onpointermove = q => { if (Math.hypot(q.clientX - x, q.clientY - y) > 8) off(); }; b.onpointerup = b.onpointercancel = off;
    }
    function lift() { drag.on = true; drag.bar = el('div', 'stbar'); canvas.append(drag.bar); cards.get(drag.s.id).classList.add('moving'); for (const q of P.rows) { const r = el('div', 'stlane'); r.style.top = q.y - 8 + 'px'; r.dataset.level = q.level; canvas.prepend(r); } edge(); aim(drag.last); }
    // where the ship would go: a bar at the place, the tier lit, and the numbers that the ships would get
    function aim(e) {
      const g = gapAt(spot(e)), to = g && T.shift(all(), drag.s.id, g.level, g.before); if (g === drag.gap) return; drag.gap = g; drag.to = to; drag.bar.hidden = !to; if (to) { drag.bar.style.left = g.x + 'px'; drag.bar.style.top = g.y - T.H / 2 + 'px'; }
      for (const r of canvas.querySelectorAll('.stlane')) r.classList.toggle('on', !!to && +r.dataset.level === g.level); for (const [id, c] of cards) { const s = ship(id), n = to && to.codes.get(id), k = c.querySelector('.srcode'); if (!s) continue; k.classList.toggle('new', !!n && n !== s.code); k.textContent = n && n !== s.code ? `${s.code} → ${n}` : s.code; }
      if (to) tell('{0} becomes {1}', `${drag.s.code} ${drag.s.name}`, to.codes.get(drag.s.id)); else tell();
    }
    function move(e) {
      if (!drag || e.pointerId !== drag.id) return; drag.last = e; if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      if (!drag.on) { drag.on = true; if (drag.kind === 'line') { drag.ink = svg('path', { class: 'pull' }); canvas.querySelector('.stlines').append(drag.ink); from = drag.s.id; mark(); edge(); } else lift(); }
      const q = spot(e), a = P.at.get(drag.s.id);
      if (drag.kind === 'line') { const t = under(q), b = t && t !== drag.s.id && ship(t).level === drag.s.level + 1 ? P.at.get(t) : null; drag.to = t; drag.ink.setAttribute('d', T.line(a, b || { x: q.x - T.W / 2, y: q.y })); for (const [id, c] of cards) c.classList.toggle('aim', !!b && id === t); }
      else { aim(e); cards.get(drag.s.id).style.transform = `translate(${(e.clientX - drag.x) / zoom}px, ${(e.clientY - drag.y) / zoom}px)`; }
    }
    function edge() {                                            // near the edge of the window the tree moves along
      if (!drag || !drag.on) return; const r = area.getBoundingClientRect(), e = drag.last, by = (v, a, b) => (v < a + 30 ? -8 : v > b - 30 ? 8 : 0), dx = by(e.clientX, r.left, r.right), dy = by(e.clientY, r.top, r.bottom); if (dx || dy) { const u = area.scrollLeft, v = area.scrollTop; area.scrollLeft += dx; area.scrollTop += dy; if (drag.kind === 'ship') { drag.x -= area.scrollLeft - u; drag.y -= area.scrollTop - v; } move(e); } requestAnimationFrame(edge);
    }
    function stop() { const g = drag; drag = null; if (!g) return null; g.node.onpointermove = g.node.onpointerup = g.node.onpointercancel = null; if (g.ink) g.ink.remove(); if (g.bar) g.bar.remove(); const c = cards.get(g.s.id); if (c) { c.classList.remove('moving'); c.style.transform = ''; } for (const r of canvas.querySelectorAll('.stlane')) r.remove(); if (g.kind === 'ship') for (const [id, q] of cards) { const s = ship(id), k = q.querySelector('.srcode'); k.classList.remove('new'); if (s) k.textContent = s.code; } for (const q of cards.values()) q.classList.remove('aim'); return g; }
    function end() {
      const g = stop(); if (!g) return; if (!g.on) { if (g.kind === 'line') connect(from === g.s.id ? null : g.s.id); return; }
      if (g.kind === 'line') { from = null; tell(); mark(); if (g.to && g.to !== g.s.id) link(g.s.id, g.to); return; }
      slid = true; if (g.to) shift(g.s, g.gap.level, g.to); else tell();
    }
    function shift(s, level, to) {
      const was = all().map(x => x.id), tier = s.level, n = to.codes.get(s.id), B2 = r => was.map(x => (x === s.id ? r.id || x : x)), told = r => { if (r && !r.error && !r.say) tell('{0} is {1} now', s.name, n); };
      if (level === tier && s.tier) change(B.order(X.rel(), to.ids), () => B.order(X.rel(), was), [tier]).then(told);
      else change(B.move(X.rel(), s.id, level, to.ids), r => B.move(X.rel(), r.id || s.id, tier, B2(r)).then(q => (q.error ? q : B.links(X.rel(), renamed(r.next, r.id, q.id)))), [tier, level]).then(told);
    }
    const renamed = (next, a, b) => Object.fromEntries(Object.entries(next || {}).map(([k, v]) => [k === a ? b : k, Array.isArray(v) ? v.map(x => (x === a ? b : x)) : v]));
    function scale(z) { const q = Math.max(.3, Math.min(1.6, z)), cx = (area.scrollLeft + area.clientWidth / 2) / zoom, cy = (area.scrollTop + area.clientHeight / 2) / zoom; zoom = q; draw(); area.scrollLeft = cx * zoom - area.clientWidth / 2; area.scrollTop = cy * zoom - area.clientHeight / 2; }
    function fit() { const p = T.place(all(), 0); zoom = Math.max(.3, Math.min(1, (area.clientWidth - 2) / p.width, (area.clientHeight - 2) / p.height)); draw(); area.scrollLeft = area.scrollTop = 0; }
    function insert(level, before) { X.insert(level, before, { change, tell }); }

    d.addEventListener('cancel', e => { if (from) { e.preventDefault(); connect(null); } }); const seen = new ResizeObserver(() => { if (!drag) draw(); }); d.onclose = () => { seen.disconnect(); d.remove(); win = null; };
    win = { dlg: d, draw: () => { if (!drag) draw(); } }; d.showModal(); tell(); fit(); if (zoom < .55) scale(.55); area.scrollLeft = (size.offsetWidth - area.clientWidth) / 2; area.scrollTop = 0; seen.observe(area);
  }

  /* ---------- Insert ships ---------- */
  // level, before: the place; how: { change, tell } of the tree, if it is open
  async function insert(level, before, how) {
    const { el, raw, fill, core: C } = X, B = X.bridge, all = X.all(), rel = X.rel(), d = el('dialog', 'codedlg srdlg indlg'), f = el('form'), sel = label => { const s = el('select'); s.setAttribute('aria-label', label); return s; };
    const tier = sel('Tier'), place = sel('Place'), src = sel('Where the ships come from'), find = el('input'), only = el('input'), onlyRow = el('label', 'chk'), list = el('div', 'inlist'), msg = el('p', 'srmsg'), note = el('p', 'dim'), foot = el('div', 'srfoot'), yes = el('button', 'dbtn', 'Insert'), no = el('button', 'dbtn ghost', 'Cancel'), file = el('button', 'dbtn ghost', 'From files…'), here = el('button', 'dbtn ghost', 'The open ship');
    let L = [], turn = 0; const picked = new Map(), option = (v, t) => { const o = new Option(t, v); o.dataset.noi18n = ''; return o; }, group = (label, items) => { if (!items.length) return; const g = el('optgroup'); g.label = label; for (const [v, t] of items) g.append(option(v, t)); src.append(g); };
    for (let t = 1; t <= C.TIERS; t++) tier.append(new Option(fill('Tier {0}', t), t)); tier.value = level; const places = () => { place.replaceChildren(new Option('At the end', '')); for (const s of all.filter(s => s.level === +tier.value)) place.append(new Option(fill('Before {0}', s.code + ' ' + s.name), s.id)); }; places(); if (before) place.value = before;
    src.append(new Option('Your ship library', 'lib')); group('Your series', X.list().filter(x => x !== rel).map(x => ['own:' + x, x])); find.type = 'search'; find.placeholder = 'Search a ship'; find.setAttribute('aria-label', 'Search a ship'); only.type = 'checkbox'; only.checked = true; const onlyText = el('span'); onlyRow.append(only, ' ', onlyText);
    const at = el('div', 'inat'); at.append(tier, place); f.append(el('h3', '', 'Insert ships'), at, src, find, onlyRow, list, note, msg); msg.setAttribute('role', 'status'); yes.type = 'submit'; no.onclick = () => d.close(); foot.append(here, file, no, yes); f.append(foot); d.append(f); document.body.append(d); d.onclose = () => { eye.disconnect(); d.remove(); };
    const eye = new IntersectionObserver(E => { for (const e of E) if (e.isIntersecting) { eye.unobserve(e.target); const x = e.target.item; (x.pic = x.pic || (x.from ? B.shelfPicture(x.from) : B.sketch(JSON.stringify({ ...x.ship, typespec: undefined })))).then(url => { if (url) { const im = new Image(); im.alt = ''; im.src = url; e.target.replaceChildren(im); } }); } }, { root: list });
    const count = () => { yes.disabled = !picked.size; yes.textContent = picked.size > 1 ? fill('Insert {0} ships', picked.size) : 'Insert'; };
    function show() {
      const words = find.value.toLowerCase().split(/\s+/).filter(Boolean), t = +tier.value, known = L.some(x => x.level); onlyRow.hidden = !known; onlyText.textContent = fill('Only ships of tier {0}', t); eye.disconnect(); list.replaceChildren();
      const hit = L.filter(x => (!known || !only.checked || !x.level || x.level === t || picked.has(x)) && words.every(w => (x.name + ' ' + (x.where || '')).toLowerCase().includes(w)));
      for (const x of hit.slice(0, 300)) { const l = el('label', 'inrow'), i = el('input'), p = el('span', 'srpic'), q = el('span', 'srtext'); i.type = 'checkbox'; i.checked = picked.has(x); i.onchange = () => { if (i.checked) picked.set(x, 1); else picked.delete(x); count(); }; p.item = x; q.append(raw('srname', x.name)); const w = el('span', 'srline'); if (x.level) w.append(el('span', '', fill('Tier {0}', x.level))); if (x.where) w.append(raw('inwhere', x.where)); q.append(w); l.append(i, p, q); list.append(l); eye.observe(p); }
      if (!hit.length) list.append(el('p', 'dim', L.length ? 'No ship fits. Change the search or the tier.' : 'There are no ships here.')); else if (hit.length > 300) list.append(el('p', 'dim', 'There are more: search for a name.'));
    }
    async function read() {
      const my = ++turn, v = src.value; L = []; picked.clear(); count(); list.replaceChildren(); msg.textContent = 'Loading the ships…'; note.textContent = v.startsWith('set:') ? 'The ships belong to their authors: ask them before you publish anything made from them.' : 'Copies are inserted: the ships you choose stay where they are.';
      try {
        let R; if (v.startsWith('set:')) { const r = await StudioSets.load(v.slice(4), '', (n, all) => { if (my === turn) msg.textContent = fill('Loading the ships… {0} of {1}', n, all); }); R = r.ships.map(q => ({ name: q.name, level: q.level, ship: { ...q.ship, level: q.level, model: q.model } })); }
        else { const from = v === 'lib' ? '' : v.slice(4) + '/'; R = (await B.shelf()).filter(x => (from ? x.rel.startsWith(from) : !x.rel.startsWith(rel + '/'))).map(x => { const dir = x.rel.split('/').slice(0, -1); return { name: x.name, from: x.rel, level: C.tierOf(dir[dir.length - 1] || ''), where: dir.join(' / ') }; }); if (from) R.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, undefined, { numeric: true })); }
        if (my !== turn) return; L = R; msg.textContent = ''; show();
      } catch (e) { if (my === turn) { msg.textContent = 'Could not load the series: ' + e.message; show(); } }
    }
    const done = async (p, back) => { const r = how ? await how.change(p, back) : await X.act(p, t => { msg.textContent = t; }); return r || { error: '…' }; };
    tier.onchange = () => { places(); show(); }; src.onchange = read; find.oninput = show; only.onchange = show; find.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
    f.onsubmit = async e => {
      e.preventDefault(); if (!picked.size) return; yes.disabled = true; const items = []; for (const x of picked.keys()) { if (x.from) items.push({ from: x.from }); else { const s = { ...x.ship }; delete s.next; items.push({ name: x.name, code: await X.toCode(s) }); } msg.textContent = fill('Loading the ships… {0} of {1}', items.length, picked.size); }
      const r = await done(B.put(rel, +tier.value, place.value || null, items), q => B.out(rel, q.ids)); if (r.error) { msg.textContent = r.error; yes.disabled = false; } else d.close();
    };
    file.onclick = async () => { const r = await done(B.addFiles(rel, +tier.value, place.value || null), q => B.out(rel, q.ids)); if (r.error) msg.textContent = r.error; else if (r.ids) d.close(); };
    here.disabled = X.here() !== null; here.onclick = async () => { d.close(); await done(B.addOpen(rel, +tier.value, place.value || null), q => B.out(rel, q.ids)); };
    count(); d.showModal(); find.focus(); read(); StudioSets.list().then(S => { if (d.isConnected) group('Game and mods', S.map(s => ['set:' + s.id, `${s.name} (${s.count})`])); }, () => {});
  }
  function init(x) { X = x; X.insert = insert; }
  return { init, open, insert, draw: () => { if (win) win.draw(); }, isOpen: () => !!win };
})();
