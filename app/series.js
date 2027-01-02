// A series: ships that belong together as one upgrade tree, tier by tier. In the desktop program a folder of the ship library can be a series, with a folder for every tier in it.
// SeriesCore holds the rules (which number a ship gets, what it upgrades to, what is wrong) and has no page in it, so it can be tested on its own; the desktop program uses it too.
// StudioSeries is the Series window of the page. It needs the desktop program (window.SeriesBridge, made by its preload.js), because a website cannot look into a folder.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SeriesCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TIERS = 7, MOST = 99;
  // the tier that the name of a folder stands for ("Tier 3", "T3", "3", "3 - heavies"), or 0
  function tierOf(name) { const m = /^\s*(?:tier|level|lvl|lv|t|티어)?[\s_.-]*([1-7])(?![\d])(?:\s*티어)?(?:$|[\s_.,()[\]-])/i.exec(String(name)); return m ? +m[1] : 0; }
  const own = s => (s.own && Number.isInteger(s.own.level) && Number.isInteger(s.own.model) ? 100 * s.own.level + s.own.model : 0);
  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

  // What a ship upgrades to, as the game chooses it for a ship that has no `next` of its own (from its public page, December 2026): the two ships of the next tier that stand
  // at about the same place in their row. i: the place in the row (0 ..), n: how many ships are in the row, m: how many in the next one. -> places in the next row
  function rule(i, n, m) {
    if (!m) return []; const a = Math.max(0, Math.round(i / Math.max(1, n - 1) * (m - 2))); return a < m - 1 ? [a, a + 1] : [a];
  }
  // ships: [{ id, tier (of its folder; 0: none), own: { name, level, model, next } (what its code says), error }], plan: { order: [id], next: { id: [id] or 'game' (as the game chooses, whatever the code says) } } (what the user chose).
  // -> the ships in order, each with level, model and code (the place in the row decides), next: [id], auto (the game's own choice), wrong (its code says another number)
  function arrange(ships, plan) {
    const order = new Map(((plan && plan.order) || []).map((id, i) => [id, i])), rows = Array.from({ length: TIERS + 1 }, () => []), old = new Map(), chosen = (plan && plan.next) || {};
    for (const s of ships) { const l = s.tier || (s.own && s.own.level >= 1 && s.own.level <= TIERS ? Math.round(s.own.level) : 1); rows[l].push(s); const c = own(s); if (c) old.set(c, old.has(c) ? null : s.id); }
    const at = s => (order.has(s.id) ? order.get(s.id) : Infinity), model = s => (s.own && s.own.model) || 1e9, out = [];
    rows.forEach((row, level) => {
      row.sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)) || model(a) - model(b) || byName(a.id, b.id));
      row.forEach((s, i) => out.push({ ...s, level, model: i + 1, code: 100 * level + i + 1, wrong: !s.error && own(s) !== 100 * level + i + 1 }));
    });
    const ids = new Set(out.map(s => s.id)), size = l => rows[l] ? rows[l].length : 0;
    for (const s of out) {
      const mine = chosen[s.id], said = s.own && Array.isArray(s.own.next) ? s.own.next.map(c => old.get(c)) : null;       // the numbers in the code mean the ships that had them
      if (mine === 'game') { s.next = rule(s.model - 1, size(s.level), size(s.level + 1)).map(i => rows[s.level + 1][i].id); s.auto = true; }
      else if (Array.isArray(mine)) { s.next = mine.filter(id => ids.has(id) && id !== s.id); s.auto = false; }
      else if (said && said.every(Boolean)) { s.next = said; s.auto = false; }
      else { s.next = rule(s.model - 1, size(s.level), size(s.level + 1)).map(i => rows[s.level + 1][i].id); s.auto = true; }
    }
    return out;
  }
  // the ship as it belongs into a game with the whole series: its numbers and what it upgrades to
  function finish(ship, entry, all) {
    const o = { ...ship, level: entry.level, model: entry.model }, code = new Map(all.map(s => [s.id, s.code])); delete o.next; if (!entry.auto) o.next = entry.next.map(id => code.get(id)); return o;
  }
  // [text with {0} {1}, values]: what will go wrong in a game with this series
  function problems(all) {
    const out = [], good = all.filter(s => !s.error), name = s => s.name; if (!all.length) return out;
    for (const s of all) if (s.error) out.push(['{0} cannot be read as a ship', name(s)]);
    const tiers = [...new Set(good.map(s => s.level))]; for (let l = Math.min(...tiers) + 1; l < Math.max(...tiers); l++) if (!tiers.includes(l)) out.push(['Tier {0} has no ship: upgrades end below it', l]);
    for (let l = 1; l <= TIERS; l++) if (all.filter(s => s.level === l).length > MOST) out.push(['Tier {0} has more than 99 ships', l]);
    const first = good[0], seen = new Set(), by = new Map(good.map(s => [s.id, s]));       // the game starts everyone with the first ship
    if (first) { const go = [first.id]; while (go.length) { const id = go.pop(), s = by.get(id); if (!s || seen.has(id)) continue; seen.add(id); go.push(...s.next.slice(0, 2)); } for (const s of good) if (!seen.has(s.id)) out.push(['No upgrade leads to {0}', name(s)]); }
    for (const s of good) if (s.next.length > 2) out.push(['{0} has more than two upgrades: the game shows only two', name(s)]);
    return out;
  }
  return { TIERS, tierOf, rule, arrange, finish, problems };
});

if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioSeries = (() => {
  const C = window.SeriesCore, $ = id => document.getElementById(id), fill = (t, ...v) => t.replace(/\{(\d)\}/g, (m, i) => v[i]);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const raw = (cls, text) => { const e = el('span', cls, text); e.dataset.noi18n = ''; return e; };                // names of ships and folders are not translated
  let B = null, now = null, rel = null, list = [], all = [], data = null, here = null, seq = 0, menu = null, getShip = null, toCode = null, say = () => {}, pics = new Map();
  // rel: the folder of the series that is shown; data: what the program read there; all: its ships in order; here: the id of the ship that is open in this window

  const live = s => (s.id === here && getShip() ? getShip() : s.ship);
  // for the test flight: the ships of the series, each with its numbers; the one that is open is flown as it is in the editor now
  function tree() {
    if (!data || !all.length) return null;
    return { name: data.name, here, ships: all.filter(s => !s.error).map(s => ({ id: s.id, name: s.name, code: s.code, level: s.level, next: s.next, auto: s.auto, ship: s.id === here ? null : { ...s.ship, level: s.level, model: s.model } })) };
  }

  /* ----- reading ----- */
  async function refresh(want) {
    if (!B) return; const my = ++seq, r = await B.state(want || null);                      // want: the series the user has just chosen; else the program says which one this window shows
    if (my !== seq) return;
    list = r.list; data = r.series; rel = data ? data.rel : null; here = r.here; all = data ? C.arrange(data.ships, data.plan) : []; draw(); StudioSeriesTree.draw(); if (now) now();
  }
  // every change is made by the program; its answer may hold an error
  async function act(p, tell = say) { const r = await p; if (r && r.error) tell(r.error); else if (r && r.say) tell(fill(r.say, ...(r.values || []))); await refresh(r && r.rel !== undefined ? r.rel : undefined); return r; }

  /* ----- small windows and menus ----- */
  function shut() { if (menu) { menu.remove(); menu = null; } }
  function open(at, items, host = document.body) {
    shut(); const m = menu = el('div', 'menu srmenu'); m.setAttribute('role', 'menu');
    for (const it of items) { if (!it) continue; if (it === '-') { m.append(el('hr', 'msep')); continue; } const b = el('button', '', it.label); b.setAttribute('role', 'menuitem'); b.disabled = !!it.off; b.onclick = () => { shut(); it.run(); }; m.append(b); }
    host.append(m); m.style.left = Math.max(6, Math.min(at.x, innerWidth - m.offsetWidth - 6)) + 'px'; m.style.top = Math.max(6, Math.min(at.y, innerHeight - m.offsetHeight - 6)) + 'px'; const f = m.querySelector('button:not(:disabled)'); if (f) f.focus();
    m.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } const L = [...m.querySelectorAll('button:not(:disabled)')], i = L.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); L[(i + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length].focus(); } };
  }
  const under = b => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.bottom + 2 }; };
  function ask(title, ok, build, go) {                         // go() -> a text to show (it stays open), or nothing (it closes)
    const d = el('dialog', 'codedlg srdlg'), f = el('form'), h = el('h3', '', title), msg = el('p', 'srmsg'), row = el('div', 'srfoot'), yes = el('button', 'dbtn', ok), no = el('button', 'dbtn ghost', 'Cancel');
    f.append(h); build(f); msg.setAttribute('role', 'status'); yes.type = 'submit'; no.onclick = () => d.close(); row.append(no, yes); f.append(msg, row); d.append(f); document.body.append(d); d.onclose = () => d.remove();
    f.onsubmit = async e => { e.preventDefault(); yes.disabled = true; const t = await go(msg, d); yes.disabled = false; if (t) msg.textContent = t; else if (t !== null) d.close(); }; d.showModal(); return { d, yes, no, msg };
  }
  function box(parent, label, on) { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = on; l.append(i, ' ', typeof label === 'string' ? el('span', '', label) : label); parent.append(l); return i; }

  function create() {
    let name, tiers; ask('New series', 'Create', f => {
      f.append(el('p', 'dim', 'A folder in your ship library, with a folder for every tier in it.')); name = el('input'); name.type = 'text'; name.required = true; name.maxLength = 80; name.placeholder = 'Name of the series'; name.setAttribute('aria-label', 'Name of the series'); f.append(name);
    }, async () => { const r = await act(B.create(name.value)); return r.error; });
  }
  // A new series as a copy of another: of one of the user's own (the program copies its folder), or of the game or a mod (every ship is read live from the script of its author and becomes a file)
  async function copy() {
    let L = []; const got = StudioSets.list().then(r => { L = r; return ''; }, e => 'Could not load the list: ' + e.message); if (!list.length) { const bad = await got; if (bad) { say(bad); return; } }
    let set, cls, name, note, group, typed = false; const mine = () => (set.value.startsWith('own:') ? set.value.slice(4) : null), S = () => L.find(s => 'set:' + s.id === set.value), last = p => p.split('/').pop();
    const theirs = () => group('Game and mods', L.map(s => ['set:' + s.id, `${s.name} (${s.count})`])), names = () => { if (!typed) name.value = mine() !== null ? last(mine()) + ' (copy)' : S().name + (cls.value ? ' ' + cls.value : ''); };
    const w = ask('Copy a series', 'Make the series', f => {
      set = el('select'); set.setAttribute('aria-label', 'Ship series'); group = (label, items) => { if (!items.length) return; const g = el('optgroup'); g.label = label; for (const [v, t] of items) { const o = new Option(t, v); o.dataset.noi18n = ''; g.append(o); } set.append(g); };
      group('Your series', list.map(x => ['own:' + x, x])); theirs(); if (rel && list.includes(rel)) set.value = 'own:' + rel;
      note = el('p', 'dim'); cls = el('select'); cls.setAttribute('aria-label', 'Class');
      const fit = () => {
        const C2 = mine() !== null ? [] : S().classes; cls.hidden = !C2.length; cls.replaceChildren(new Option('All classes', ''), ...C2.map(c => { const o = new Option(c, c); o.dataset.noi18n = ''; return o; })); names();
        note.textContent = mine() !== null ? 'All ships with their order and upgrades. The series you copy stays as it is.' : 'Every ship is read from the script of its author and saved in your ship library, to try and to change. The ships belong to their authors: ask them before you publish anything made from them.';
      };
      name = el('input'); name.type = 'text'; name.required = true; name.maxLength = 80; name.setAttribute('aria-label', 'Name of the series'); name.oninput = () => { typed = true; }; set.onchange = fit; cls.onchange = names; f.append(set, cls, name, note); fit();
    }, async msg => {
      if (mine() !== null) { const r = await act(B.copy(mine(), name.value)); return r.error; }
      let r; try { r = await StudioSets.load(set.value.slice(4), cls.value, (n, all) => { msg.textContent = fill('Loading the ships… {0} of {1}', n, all); }); } catch (e) { return 'Could not load the series: ' + e.message; }
      const at = new Map(r.ships.map((s, i) => [s.code, i])), out = []; for (const s of r.ships) { out.push({ name: s.name, level: s.level, next: s.next.map(c => at.get(c)).filter(i => i !== undefined), code: await toCode({ ...s.ship, level: s.level, model: s.model }) }); if (!(out.length % 10)) { msg.textContent = fill('Loading the ships… {0} of {1}', out.length, r.ships.length); await new Promise(f => setTimeout(f)); } }
      const a = await act(B.bring(name.value, out)); if (!a.error && r.failed.length) say(fill('Not readable: {0}', r.failed.slice(0, 6).join(', '))); return a.error;
    }); if (!L.length) { const bad = await got; if (bad) w.msg.textContent = bad; else theirs(); }
  }
  async function adopt() {
    const dirs = await B.folders(); let sel, sort; if (!dirs.length) { say('There is no other folder in your ship library'); return; }
    ask('Make a folder a series', 'Make it a series', f => {
      sel = el('select'); sel.setAttribute('aria-label', 'Folder'); for (const d of dirs) { const o = el('option', '', d); o.value = d; o.dataset.noi18n = ''; sel.append(o); } f.append(sel);
      sort = box(f, 'Put its ships into tier folders (by the tier in their code)', true);
    }, async () => { const r = await act(B.adopt(sel.value, sort.checked)); return r.error; });
  }
  function upgrades(s) {
    const L = all.filter(x => x.level === s.level + 1 || s.next.includes(x.id)); let auto, B2 = [];
    ask('Upgrades of this ship', 'Save', f => {
      const p = el('p'); p.append(raw('', `${s.code} ${s.name}`)); f.append(p); auto = box(f, 'As the game chooses them (the two at the same place in the next tier)', s.auto);
      for (const x of L) { const i = box(f, raw('', `${x.code} ${x.name}`), s.next.includes(x.id)); i.onchange = () => { auto.checked = false; }; B2.push([i, x]); }
      if (!L.length) f.append(el('p', 'dim', 'The next tier has no ships yet.'));
    }, async () => { const pick = B2.filter(q => q[0].checked).map(q => q[1].id); if (!auto.checked && pick.length > 2) return 'The game shows only two upgrades'; const r = await act(B.next(rel, s.id, auto.checked ? 'game' : pick)); return r.error; });
  }
  function bundle() {
    const FM = [['series', 'One mod with all ships (.js)', true], ['code', 'Ship editor code of every ship (.txt)', true], ['mod', 'Modding code of every ship (.js)', false], ['obj', '3D models (.obj + .mtl)', false], ['fbx', '3D models (.fbx)', false], ['png', 'Pictures (.png)', false]], on = {}; let zip, out = '';
    const w = ask('Export the series', 'Export', f => {
      const h = el('p'); h.append(raw('', data.name), ' · ', el('span', '', fill('Ships: {0}', all.length)), ' · ', el('span', '', fill('Mode of the mod: {0}', GameCore.MODES.find(m => m.id === GameCore.game(data.plan.game).mode).name))); f.append(h); for (const [k, t, d] of FM) on[k] = box(f, t, d); f.append(el('hr', 'msep')); zip = box(f, 'Pack everything into one .zip file', true);
      f.append(el('p', 'dim', 'Every ship gets the number of its place in the series and its upgrades. Your files stay as they are.'));
    }, async msg => {
      const formats = FM.map(q => q[0]).filter(k => on[k].checked); if (!formats.length) return 'Tick at least one format';
      const dir = await B.where(); if (!dir) return null; msg.textContent = 'Exporting…';
      const r = await B.exportAll(rel, { out: dir, formats, zip: zip.checked }); if (r.error) return r.error; out = r.path; w.show.hidden = false; w.no.textContent = 'Close';
      return fill('{0} of {1} ships exported', r.done, r.total) + (r.failed.length ? ' · ' + fill('Not readable: {0}', r.failed.join(', ')) : '');
    });
    w.show = el('button', 'dbtn ghost', 'Show the file'); w.show.hidden = true; w.show.onclick = () => B.show(out); w.no.after(w.show);
    B.progress(p => { if (w.d.isConnected && w.yes.disabled) w.msg.textContent = fill('Exporting… {0} of {1}', p.done, p.total); });
  }

  /* ----- one ship ----- */
  const load = s => { if (s.id !== here) act(B.open(rel, s.id)); };
  // tree: the open window of the upgrade tree ({ host, done, change, tell, insert }), where a change can be taken back
  function actions(s, at, tree) {
    const row = all.filter(x => x.level === s.level), i = row.indexOf(s), T = tree || {}, go = (p, back, tiers) => (tree ? tree.change(p, back, tiers) : act(p)), was = all.map(x => x.id), had = s.auto ? 'game' : s.next, menu = L => open(at, L, T.host), leave = f => () => { if (tree) tree.done(); f(); };
    const place = by => { const L = row.slice(); L.splice(i, 1); L.splice(i + by, 0, s); go(B.order(rel, all.filter(x => x.level < s.level).concat(L, all.filter(x => x.level > s.level)).map(x => x.id)), () => B.order(rel, was), [s.level]); }, next = v => () => go(B.next(rel, s.id, v), () => B.next(rel, s.id, had)), last = s.level >= C.TIERS || !!s.error;
    menu([{ label: 'Open', run: leave(() => load(s)), off: s.id === here }, { label: 'Fly from this ship', run: leave(() => fly(s)), off: !!s.error }, '-',
      { label: 'Upgrades…', run: () => upgrades(s), off: last }, { label: 'Automatic upgrades', run: next('game'), off: last || s.auto }, { label: 'No upgrades', run: next([]), off: last || !s.next.length }, '-',
      { label: 'Insert ships before it…', run: () => StudioSeriesTree.insert(s.level, s.id, tree) }, { label: 'Earlier in the tier', run: () => place(-1), off: !i }, { label: 'Later in the tier', run: () => place(1), off: i === row.length - 1 },
      { label: 'Move to a tier…', run: () => menu(Array.from({ length: C.TIERS }, (_, k) => ({ label: fill('Tier {0}', k + 1), off: s.level === k + 1 && s.tier, run: () => go(B.move(rel, s.id, k + 1), r => B.move(rel, r.id || s.id, s.level, was.map(x => (x === s.id ? r.id || x : x))), [s.level, k + 1]) }))) }, '-',
      { label: 'Show in the file manager', run: () => B.reveal(rel, s.id) }, { label: 'Take it out of the series', run: () => go(B.out(rel, [s.id]), r => B.move(rel, r.ids[0], s.level, was.map(x => (x === s.id ? r.ids[0] : x)))) }]);
  }
  function fly(s) { StudioFlight.series(s ? s.id : null); }

  /* ----- drawing ----- */
  function card(s) {
    const c = el('div', 'srship' + (s.id === here ? ' on' : '') + (s.error ? ' bad' : '')), b = el('button', 'srmain'), pic = el('span', 'srpic'), t = el('span', 'srtext'), more = el('button', 'srmore', '⋯'); c.draggable = true; c.dataset.id = s.id;
    b.title = s.id === here ? 'This ship is open' : 'Open this ship'; if (s.id === here) b.setAttribute('aria-current', 'true'); b.onclick = () => load(s);
    const nm = raw('srname', s.name); t.append(nm); const line = el('span', 'srline'); line.append(raw('srcode', String(s.code)));
    if (s.error) line.append(el('span', 'srwarn', 'Not readable')); else { const to = s.next.map(id => all.find(x => x.id === id)).filter(Boolean); if (to.length) { const a = raw('srnext', '→ ' + to.map(x => x.code).join(' · ')); a.title = to.map(x => x.name).join(', '); line.append(a); } if (s.wrong) { const w = el('span', 'srwarn', '#'); w.title = 'The code of this ship says another tier or model number'; line.append(w); } }
    t.append(line); b.append(pic, t); more.title = 'Open, fly, upgrades, order, tier'; more.setAttribute('aria-label', 'More'); more.onclick = () => actions(s, under(more)); c.append(b, more);
    c.oncontextmenu = e => { e.preventDefault(); actions(s, { x: e.clientX, y: e.clientY }); };
    c.ondragstart = e => { e.dataTransfer.setData('application/x-series-ship', s.id); e.dataTransfer.effectAllowed = 'move'; };
    picture(s, pic); return c;
  }
  function picture(s, pic) {
    const key = rel + '|' + s.id + '|' + s.stamp, put = url => { if (url) { const im = new Image(); im.alt = ''; im.src = url; im.draggable = false; pic.replaceChildren(im); } };
    if (pics.has(key)) put(pics.get(key)); else if (!s.error) B.picture(rel, s.id).then(url => { pics.set(key, url); put(url); });
  }
  function drop(zone, level) {                                 // a ship dragged onto a tier goes there: before the ship it is let go over, or at the end
    const ours = e => [...e.dataTransfer.types].includes('application/x-series-ship');
    zone.ondragover = e => { if (ours(e)) { e.preventDefault(); zone.classList.add('drop'); } }; zone.ondragleave = e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('drop'); };
    zone.ondrop = e => {
      if (!ours(e)) return; e.preventDefault(); e.stopPropagation(); zone.classList.remove('drop'); const id = e.dataTransfer.getData('application/x-series-ship'), s = all.find(x => x.id === id), over = e.target.closest('.srship'), before = over && over.dataset.id !== id ? over.dataset.id : null; if (!s || over && !before) return;
      const L = all.filter(x => x !== s).map(x => x.id); let i = before ? L.indexOf(before) : all.filter(x => x !== s && x.level <= level).length; L.splice(i, 0, id);
      act(s.level === level && s.tier ? B.order(rel, L) : B.move(rel, id, level, L));
    };
  }
  function draw() {
    const top = $('srTop'), body = $('srBody'); if (!top) return; const y = body.scrollTop; top.replaceChildren(); body.replaceChildren(); shut();
    const row = el('div', 'wsbar'), btn = (t, title, run, off) => { const b = el('button', '', t); b.title = title; b.disabled = !!off; b.onclick = () => run(b); row.append(b); return b; };
    if (list.length) { const s = el('select', 'srsel'); s.setAttribute('aria-label', 'Series'); for (const x of list) { const o = el('option', '', x); o.value = x; o.dataset.noi18n = ''; s.append(o); } s.value = rel; s.onchange = () => refresh(s.value); top.append(s); }
    top.append(row);
    if (!data) {
      btn('New series…', 'Make a folder for a series, with a folder for every tier', create); btn('Copy a series…', 'Make a new series from one of yours, or of the game or a mod: Vanilla, Nautic, U-Series, MCST …', copy); btn('From a folder…', 'Make a folder of your ship library a series', adopt);
      body.append(el('p', 'dim srempty', 'A series is a folder of your ship library with a folder for every tier. Its ships are opened from here with one click, exported together, and in the test flight you upgrade from one to the next.')); return;
    }
    const add = btn('Add ▾', 'Put ships into this series', b => open(under(b), [{ label: 'Insert ships…', run: () => StudioSeriesTree.insert(1, null) }, { label: 'The open ship', run: () => act(B.addOpen(rel)), off: here !== null }, { label: 'From files…', run: () => act(B.addFiles(rel)) }])); btn('Tree', 'The upgrade tree: pull lines between the ships, insert ships', () => StudioSeriesTree.open());
    const ex = btn('Export ▾', 'A complete mod for a game mode, or the files of all ships at once', b => open(under(b), [{ label: 'Mod for a game mode (Survival, Team, SDC …)…', run: () => StudioMods.open('own') }, { label: 'Copy the mod with all ships', run: () => act(B.copyMod(rel)) }, { label: 'Files of all ships…', run: bundle }]), !all.length); ex.setAttribute('aria-haspopup', 'menu'); btn('Test fly', 'Test flight from the first ship; with a full cargo of gems you upgrade to the next tier', () => fly(all.find(s => !s.error)), !all.some(s => !s.error));
    const wrong = all.some(s => s.wrong), dots = btn('⋯', 'More for this series', b => open(under(b), [{ label: 'New series…', run: create }, { label: 'Copy a series…', run: copy }, { label: 'From a folder…', run: adopt }, '-', { label: 'Write the numbers into the ships', run: () => act(B.numbers(rel)), off: !wrong }, { label: 'Show in the file manager', run: () => B.reveal(rel, '') }, '-', { label: 'No longer a series', run: () => act(B.drop(rel)) }])); dots.setAttribute('aria-label', 'More'); add.setAttribute('aria-haspopup', 'menu'); dots.setAttribute('aria-haspopup', 'menu');
    for (let l = 1; l <= C.TIERS; l++) {
      const L = all.filter(s => s.level === l), z = el('div', 'srtier' + (L.length ? '' : ' none')), h = el('h4'); h.append(el('span', '', fill('Tier {0}', l)), raw('srcount', L.length ? String(L.length) : '')); const plus = el('button', 'srplus', '+'); plus.title = 'Insert ships here'; plus.setAttribute('aria-label', fill('Insert ships at the end of tier {0}', l)); plus.onclick = () => StudioSeriesTree.insert(l, null); h.append(plus); z.append(h); L.forEach(s => z.append(card(s))); drop(z, l); body.append(z);
    }
    const bad = C.problems(all); if (bad.length) { const u = el('ul', 'srbad'); for (const [t, v] of bad.slice(0, 12)) u.append(el('li', '', fill(t, v))); body.append(u); }
    if (wrong) body.append(el('p', 'dim srnote', '# The code says another number than the place in the series. An export and a flight use the place; “Write the numbers into the ships” (⋯) puts it into the files.'));
    body.scrollTop = y;
  }

  // o: { bridge, getShip, say(text), changed() }
  function init(o) {
    B = o.bridge; getShip = o.getShip; toCode = o.toCode; say = o.say; now = o.changed; if (!B) return;
    StudioSeriesTree.init({ bridge: B, core: C, el, raw, fill, act, actions, picture, under, toCode, load, all: () => all, rel: () => rel, data: () => data, plan: () => data.plan, list: () => list, here: () => here });
    B.on(() => refresh()); addEventListener('focus', () => refresh()); document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) shut(); }, true); draw(); refresh();
  }
  // the game mode of the series and its options (gamemode.js), kept in the folder of the series
  const game = () => (data && data.plan.game ? GameCore.game(data.plan.game) : null);
  function setGame(g) { if (data) { data.plan.game = g; B.game(rel, g); } }
  return { init, refresh, tree, live, game, setGame, state: () => ({ rel, here, all }) };
})();
