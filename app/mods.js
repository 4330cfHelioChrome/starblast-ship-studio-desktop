// Game mods with other ships: the script of a mod (Rumble, Capture the Flag ...) is read live from its authors' repository, only its ships are exchanged, and the user gets the whole script to paste
// into starblast.io/modding.html. Nothing of the mods is stored here and nothing of them runs in the Studio: a script is only text, in which the ships (JSON), their names and the lists of them are found.
// ModCore holds the rules and has no page in it, so it can be tested on its own; StudioMods is the window. The window also makes mods for the modes of the game itself
// (Survival, Team, Invasion, Deathmatch ...): their options and their code are in gamemode.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ModCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // file: in the repository of pmgl. lists: [start of the list in the script, the number of the ship at place (row, i)]; the names on the buttons of the mod are in them.
  // out: a place can stay empty (the mod counts its ships itself); keep: the stats of the mod by default (null: they are not in the script); own: false = always those of the mod (a race needs its dash and speeds).
  const MODES = [
    { id: 'rumble', name: 'Rumble', by: '45rfew', file: 'rumble.js', lists: [['var ships_list = ', (r, i) => 100 * (r + 3) + i + 1]], keep: null },
    { id: 'ctf', name: 'Capture the Flag', by: 'Bhpsngum, 45rfew, JavRedstone', file: 'capture_the_flag.js', lists: [['const chooseShips = ', (r, i) => 100 * (r + 1) + i + 1]], keep: false },
    { id: 'sdc', name: 'Starblast Dueling Championship (SDC)', by: 'Bhpsngum, Thuliux', file: 'dueling_championship.js', lists: [], keep: false, out: true },
    { id: 'src', name: 'Starblast Racing Championship (SRC)', by: 'Goldman, Notus', file: 'racing_championship.js', lists: [], keep: true, own: false, out: true },
    { id: 'dtm', name: 'Destroy the Mothership (DTM)', by: '45rfew, Kirito', file: 'destroy_the_mothership.js', keep: false,
      lists: [['let t1names = ', (r, i) => 701 + i], ['let t2names = ', (r, i) => 708 + i], ['var ships_list = ', (r, i) => 701 + i]] },
  ];
  const MOTHER = 791, OVER = 794, HIDDEN = 'Dummy_101', changed = () => new Error('the script of this mod has changed');
  const isFree = (mode, code) => (mode.id === 'dtm' ? (code > 700 && code < 715) || code === MOTHER : mode.id === 'sdc' ? code > 600 && code < 700 : mode.id === 'src' ? code > 100 && code < 190 : mode.id === 'ctf' ? code !== 121 : true);

  /* ----- reading ----- */
  const ESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' };
  const unquote = s => s.replace(/\\(?:\r\n|u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (m, a, b, c, d) => (a || b || c ? String.fromCodePoint(parseInt(a || b || c, 16)) : d === undefined || d === '\n' || d === '\r' ? '' : d in ESC ? ESC[d] : d));
  const quote = o => JSON.stringify(JSON.stringify(o)).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  // the ships in the script: { at, end (the string with its quotes), name (of the variable), ship, code }
  function literals(text) {
    const out = [];
    for (const m of text.matchAll(/([\w$]+)\s*=\s*('\{"name"[^'\\]*(?:\\[\s\S][^'\\]*)*')/g)) {
      let o; try { o = JSON.parse(unquote(m[2].slice(1, -1))); } catch (e) { continue; }
      if (o && o.typespec && o.specs) out.push({ at: m.index + m[0].length - m[2].length, end: m.index + m[0].length, name: m[1], ship: o, code: Math.round(100 * o.level + o.model) });
    }
    return out;
  }
  function list(text, start) {                                 // a list written in the script: { at, end, rows, flat }
    const at = text.indexOf(start); if (at < 0 || text.indexOf(start, at + 1) >= 0) throw changed(); const a = at + start.length, end = text.indexOf(';', a); let rows; try { rows = JSON.parse(text.slice(a, end)); } catch (e) { throw changed(); }
    const flat = !Array.isArray(rows[0]); return { at: a, end, rows: flat ? [rows] : rows, flat };
  }
  const modeOf = id => MODES.find(m => m.id === id);
  // the places for ships that the mod has: [{ code, tier, name, mother }]
  function slots(id, text) {
    const mode = modeOf(id), out = new Map();
    for (const l of literals(text)) if (isFree(mode, l.code) && l.name !== HIDDEN && !out.has(l.code)) out.set(l.code, { code: l.code, tier: Math.floor(l.code / 100), name: l.ship.name, mother: mode.id === 'dtm' && l.code === MOTHER });
    if (mode.id === 'rumble') list(text, mode.lists[0][0]).rows.forEach((row, r) => row.forEach((name, i) => { const code = mode.lists[0][1](r, i); if (!out.has(code)) out.set(code, { code, tier: Math.floor(code / 100), name }); }));
    if (out.size < 5) throw changed(); return [...out.values()].sort((a, b) => a.code - b.code);
  }

  /* ----- choosing ----- */
  // ships: [{ name, level, ship }] -> { [code of the place]: number of the ship in the list, 'out' (empty) or null (the ship of the mod) }
  function fillIn(id, places, ships) {
    const mode = modeOf(id), out = {}, tier = s => Math.max(1, Math.min(7, Math.round(Number(s.level)) || 1)), order = ships.map((s, i) => i), any = mode.id === 'dtm' || mode.id === 'src', by = new Map();
    if (!ships.length) { for (const p of places) out[p.code] = null; return out; }
    for (const p of places) if (p.mother) out[p.code] = null; else { if (!by.has(p.tier)) by.set(p.tier, []); by.get(p.tier).push(p); }
    for (const [t, P] of by) {
      let L; if (any) L = order.slice().sort((a, b) => tier(ships[b]) - tier(ships[a]) || a - b);                                       // the largest ships first
      else { const far = i => Math.abs(tier(ships[i]) - t), min = Math.min(...order.map(far)), near = order.filter(i => far(i) === min), high = Math.max(...near.map(i => tier(ships[i]))); L = near.filter(i => tier(ships[i]) === high); }
      P.forEach((p, k) => { out[p.code] = k < L.length ? L[k] : mode.out ? 'out' : L[k % L.length]; });
    }
    return out;
  }

  /* ----- writing ----- */
  // compile(ship) -> the ship with the `typespec` of the game (ship-edit.js); keep: the ships fly with the stats of the ships they replace
  function make(id, text, picks, ships, { keep, compile }) {
    const mode = modeOf(id), all = literals(text).filter(l => l.name !== HIDDEN), places = slots(id, text), edits = [], used = new Set(), names = new Map(), cap = new Map(), more = [];
    const pick = c => (picks[c] === undefined ? null : picks[c]), mine = c => typeof pick(c) === 'number', copy = o => JSON.parse(JSON.stringify(o)), one = s => String(s || 'Ship').replace(/[\r\n\u2028\u2029]/g, ' ').trim() || 'Ship';
    const free = n => { let q = n; for (let i = 2; used.has(q); i++) q = `${n} ${i}`; used.add(q); return q; };
    keep = mode.own === false || (mode.keep !== null && !!keep);
    const stay = places.filter(p => pick(p.code) !== 'out'), gap = places.length !== stay.length; if (!stay.length) throw new Error('at least one ship is needed');
    // the names on the buttons lead to the ships, so two ships must not have the same one
    const lists = mode.lists.map(([start, code]) => ({ ...list(text, start), code })); for (const L of lists) L.rows.forEach((row, r) => row.forEach((n, i) => { if (!mine(L.code(r, i))) used.add(n); }));
    for (const p of stay) if (mine(p.code) && !p.mother) names.set(p.code, free(one(ships[pick(p.code)].name)));
    if (names.size) for (const L of lists) { const rows = L.rows.map((row, r) => row.map((n, i) => names.get(L.code(r, i)) || n)); edits.push([L.at, L.end, L.flat ? JSON.stringify(rows[0]) : '[\n' + rows.map(r => '  ' + JSON.stringify(r)).join(',\n') + '\n]']); }
    function place(p, level, model, was) {                     // the user's ship with the numbers of the place
      const o = copy(ships[pick(p.code)].ship); delete o.typespec; delete o.next; Object.assign(o, { name: p.mother ? was.name : names.get(p.code), level, model });
      if (was && (keep || p.mother)) o.specs = copy(was.specs); if (was && Array.isArray(was.next)) o.next = was.next;
      if (mode.id === 'src') { delete o.lasers; for (const b of Object.values(o.bodies || {})) if (b) delete b.laser; }                 // nobody shoots in a race
      let c = compile(o); if (p.mother && c.typespec.radius > 0) c = compile({ ...o, size: (Number(o.size) || 1) * was.typespec.radius / c.typespec.radius });      // as large as the mothership of the mod
      c.typespec.code = Math.round(100 * level + model); cap.set(p.code, [].concat(((c.specs || {}).shield || {}).capacity || 0).slice(-1)[0]); return c;
    }
    function drop(l) {                                         // takes a ship out of the list of the mod
      const m = (mode.id === 'sdc' ? new RegExp(`^ships\\.push\\(${l.name}\\);[^\\n]*\\n`, 'm') : new RegExp(`(?<=^var ships = \\{[^}]*)^[ \\t]*${l.name},?[^\\n]*\\n`, 'm')).exec(text); if (!m) throw changed(); edits.push([m.index, m.index + m[0].length, '']);
      const s = `var starting_ship = { ${l.name} };`, i = text.indexOf(s); if (i >= 0) edits.push([i, i + s.length, `var starting_ship = { ${all.find(q => q.code === stay[0].code).name} };`]);
    }
    let gone = 0;
    for (const p of places) {
      const L = all.filter(l => l.code === p.code || (p.mother && l.code === OVER)); if (pick(p.code) === 'out') { if (!mode.out) throw new Error('this place cannot be empty'); gone++; L.forEach(drop); continue; }
      const model = p.code % 100 - (gap ? gone : 0);          // the numbers stay without a gap
      for (const l of L) {
        if (mine(p.code)) edits.push([l.at, l.end, quote(place(p, l.ship.level, l.code === OVER ? l.ship.model : model, l.ship))]);
        else if (gap && model !== l.ship.model) { const o = copy(l.ship); o.model = o.typespec.model = model; o.typespec.code = Math.round(100 * o.level + model); edits.push([l.at, l.end, quote(o)]); }
      }
      if (!L.length && mine(p.code)) more.push(`a.Studio_${p.code} = ${quote(place(p, p.tier, p.code % 100, null))};\n`);               // a ship of the game itself that the script does not hold
    }
    if (more.length) { const i = text.indexOf('var ships = [];'); if (i < 0) throw changed(); edits.push([i, i, more.join('')]); }
    if (mode.id === 'dtm' && names.size) {                     // the full shield of every ship, for the bar on the screen
      const i = text.indexOf('shields = ['), a = i + 10, b = text.indexOf(']', a) + 1; let L; try { if (i < 0) throw 0; L = JSON.parse(text.slice(a, b)); } catch (e) { throw changed(); }
      for (const c of names.keys()) L[c - 701] = cap.get(c) || L[c - 701]; edits.push([a, b, JSON.stringify(L)]);
    }
    edits.sort((a, b) => b[0] - a[0]); let out = text; for (const [a, b, s] of edits) out = out.slice(0, a) + s + out.slice(b);
    return `// ${mode.name}, a mod by ${mode.by}. Its rules are unchanged; ships replaced with Starblast Ship Studio: ${places.filter(p => mine(p.code)).length}.\n// Script: https://github.com/pmgl/starblast-modding/blob/master/mods/${mode.file}\n// Paste everything at starblast.io/modding.html and run it there. Ask the authors of the mod and of the ships before you publish it.\n${out}`;
  }
  return { MODES, literals, slots, fillIn, make };
});

if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioMods = (() => {
  const C = window.ModCore, G = window.GameCore, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const fill = (t, ...v) => t.replace(/\{(\d)\}/g, (m, i) => v[i]), raw = (cls, text) => { const e = el('span', cls, text); e.dataset.noi18n = ''; return e; }, plain = (v, text) => { const o = new Option(text, v); o.dataset.noi18n = ''; return o; };
  let own = null, ship = null, script = null, read = null, compile = null, files = [], sets = null, last = 'survival', saved = null, store = null; const texts = new Map(), chosen = {};      // chosen: mode -> the options set in this window
  async function textOf(mode) { if (!texts.has(mode.id)) texts.set(mode.id, await script(mode.file)); return texts.get(mode.id); }

  // the ships as they belong into a game: with the numbers and upgrades of the series; files and single ships keep their order by the numbers in their code
  function numbered(ships) {
    if (ships.every(s => s.next)) return ships.map(s => { const o = { ...s.ship, level: s.level, model: s.model }; delete o.next; if (s.next !== 'game') o.next = s.next; return o; });
    const ids = ships.map((s, i) => ({ id: String(i), tier: 0, own: { name: s.name, level: s.ship.level, model: s.ship.model, next: s.ship.next } })), all = SeriesCore.arrange(ids, null); return all.map(s => SeriesCore.finish(ships[+s.id].ship, s, all));
  }

  // from: where the ships come from ('own', 'one', the id of a known series); which: the mode shown first; given: what the Match hands over: { set: the options, sets: the known series, cls: the class, picks: place -> ship of a mod, note: a line for the user }
  function open(from, which, given = null) {
    const was = from === 'own' && saved ? saved() : null; if (was) { chosen[was.mode] = { ...was.set }; last = was.mode; } if (which) last = which; if (given) { chosen[which] = { ...given.set }; sets = sets || given.sets; }
    let mode = null, text = '', places = [], ships = [], picks = {}, asked = 0, turn = 0, job = Promise.resolve();
    const d = el('dialog', 'codedlg srdlg gmdlg'), f = el('form'), lab = (t, e) => { const l = el('label', 'gmrow'); l.append(el('span', '', t), e); f.append(l); return l; }, sel = label => { const s = el('select'); s.setAttribute('aria-label', label); return s; };
    const m = sel('Mode'), src = sel('Ship series'), cls = sel('Class'), keep = el('input'), keepRow = el('label', 'chk'), rows = el('div', 'gmrows'), who = el('p', 'dim'), msg = el('p', 'srmsg'), pickFile = el('input');
    const intro = el('p', 'dim'), hint = el('p', 'dim'), set = el('div', 'gmset'); hint.hidden = !(given && given.note); hint.textContent = given ? given.note : ''; f.append(el('h3', '', 'Mod for a game mode'), intro);
    const part = (label, L, make) => { const g = el('optgroup'); g.label = label; for (const q of L) g.append(make(q)); m.append(g); }; part('Modes of the game', G.MODES, q => new Option(q.name, q.id)); part('Mods with their own rules', C.MODES, q => plain(q.id, q.name)); m.value = last; lab('Mode', m); lab('Ship series', src); const clsRow = lab('Class', cls); pickFile.type = 'file'; pickFile.multiple = true; pickFile.accept = '.txt,.js,.json,.coffee,.ship'; pickFile.hidden = true;
    keep.type = 'checkbox'; keepRow.append(keep, ' ', el('span', '', 'Keep the stats of the mod (speed, shield, energy)')); f.append(keepRow, rows, set, hint, who, msg, pickFile); msg.setAttribute('role', 'status');
    const foot = el('div', 'srfoot'), no = el('button', 'dbtn ghost', 'Cancel'), copy = el('button', 'dbtn ghost', 'Copy the script'), save = el('button', 'dbtn', 'Save as .js'); save.type = 'submit'; foot.append(no, copy, save); f.append(foot); d.append(f); document.body.append(d); d.onclose = () => d.remove(); no.onclick = () => d.close();
    const busy = b => { copy.disabled = save.disabled = b; };
    const put = () => {                                        // where the ships come from
      const t = own(), L = []; if (t && t.ships.length) L.push(new Option(fill('Your series: {0}', t.name), 'own')); L.push(new Option('Only the ship in the editor', 'one'), new Option('Ship files…', 'files')); for (const s of sets || []) L.push(plain(s.id, `${s.name} (${s.count})`));
      const v = src.value || from || (t && t.ships.length ? 'own' : 'one'); src.replaceChildren(...L); src.value = L.some(o => o.value === v) ? v : L[0].value;
    };
    function table() {
      const many = new Set(places.map(q => q.tier)).size > 1; let tier = 0; rows.replaceChildren(); who.textContent = fill('Mod by {0}. The ships of a series belong to their authors.', mode.by);
      for (const p of places) {
        if (many && p.tier !== tier) { tier = p.tier; rows.append(el('h4', '', fill('Tier {0}', tier))); } const r = el('label', 'gmslot'), s = el('select'); r.append(raw('srcode', String(p.code)), raw('gmname', p.name), s); s.setAttribute('aria-label', p.code + ' ' + p.name);
        s.append(new Option('The ship of the mod', '')); if (mode.out) s.append(new Option('Leave empty', 'out')); ships.forEach((q, i) => s.append(plain(String(i), `T${q.level} · ${q.name}`)));
        s.value = picks[p.code] === null ? '' : String(picks[p.code]); s.onchange = () => { picks[p.code] = s.value === '' ? null : s.value === 'out' ? 'out' : +s.value; }; rows.append(r);
      }
    }
    /* the options of a mode of the game */
    const isGame = () => !!(mode && G.MODES.includes(mode)), info = () => numbered(ships).map(s => ({ name: s.name, level: s.level, code: 100 * s.level + s.model })).sort((a, b) => a.code - b.code);
    function options() {
      const L = info(), mine = chosen[mode.id] = chosen[mode.id] || {}, more = el('details', 'gmmore'), grid = el('div', 'gmgrid'), rest = el('div', 'gmgrid'), wide = set.querySelector('details'), was = wide && wide.open; set.replaceChildren(); who.textContent = mode.about; if (!L.length) return;
      const note = () => { const bad = G.problems(mode.id, mine, L); if (bad.length) msg.textContent = fill(bad[0][0], bad[0][1]); }, put = (k, v) => { if (v === undefined) delete mine[k]; else mine[k] = v; if (src.value === 'own' && store) store({ mode: mode.id, set: G.clean(mode.id, mine, L) }); msg.textContent = fill('Ships: {0}', L.length); note(); };
      if (!['deathmatch', 'battleroyale'].includes(mode.id)) {
        const r = el('label', 'gmopt wide'), s = el('select'); s.append(new Option('The first ship of the series', '')); for (const t of G.tiersOf(L)) s.append(new Option(fill('The players choose: tier {0}', t), 'tier:' + t)); for (const x of L) s.append(plain(String(x.code), `${x.code} ${x.name}`));
        s.value = mine.start || ''; if (s.selectedIndex < 0) { s.value = ''; delete mine.start; } s.onchange = () => put('start', s.value || undefined); r.append(el('span', '', 'Players start with'), s); grid.append(r);
      }
      if (mode.id === 'deathmatch') {
        const r = el('fieldset', 'gmopt wide gmtiers'); r.append(el('legend', '', 'Tiers of the rounds')); const on = G.roundTiers(L, mine), B = [];
        for (const t of G.tiersOf(L)) { const l = el('label', 'chk'), i = el('input'); i.type = 'checkbox'; i.checked = on.includes(t); i.value = t; i.onchange = () => { const v = B.filter(x => x.checked).map(x => +x.value); if (!v.length) { i.checked = true; return; } put('tiers', v); }; B.push(i); l.append(i, ' ', el('span', '', fill('Tier {0}', t))); r.append(l); } grid.append(r);
      }
      for (const x of G.fields(mode.id)) {
        const s = G.std(x, mode.id, L), v = mine[x.key] === undefined ? s : mine[x.key], l = el('label', 'gmopt' + (x.type === 'bool' ? ' tick' : '')); let i;
        if (x.type === 'bool') { i = el('input'); i.type = 'checkbox'; i.checked = v; i.onchange = () => put(x.key, i.checked === s ? undefined : i.checked); l.append(i, el('span', '', x.name)); }
        else if (Array.isArray(x.type)) { i = el('select'); for (const [a, b] of x.type) i.append(new Option(b, a)); i.value = String(v); i.onchange = () => { const n = G.value(x, i.value); put(x.key, n === s ? undefined : n); }; l.append(el('span', '', x.name), i); }
        else {
          i = el('input'); i.type = 'text'; if (x.type === 'int' || x.type === 'num') i.inputMode = 'decimal'; i.value = Array.isArray(v) ? v.join(', ') : v; i.placeholder = s === '' ? 'Automatic' : String(s); i.maxLength = 60; if (x.type === 'text') l.classList.add('wide');
          i.onchange = () => { const n = G.value(x, i.value); i.value = n === undefined ? s : Array.isArray(n) ? n.join(', ') : n; put(x.key, n === undefined || n === s ? undefined : n); }; l.append(el('span', '', x.name), i);
        }
        (x.main ? grid : rest).append(l);
      }
      const sum = el('summary', '', 'More options'), back = el('button', 'dbtn ghost', 'Standard values'); back.onclick = () => { chosen[mode.id] = {}; put('', undefined); options(); }; more.append(sum, rest); more.open = !!was; set.append(grid, more, back); note();
    }
    function refill() { if (isGame()) { msg.textContent = fill('Ships: {0}', ships.length); busy(!ships.length); options(); return; } if (!mode || !places.length) return; picks = C.fillIn(mode.id, places, ships); if (given && given.picks && mode.id === which && (src.value === from && cls.value === (given.cls || '') || from === 'mod')) for (const p of places) { const v = given.picks[p.code]; if (from === 'mod') picks[p.code] = null; else if (v === null || v === 'out' || v < ships.length) picks[p.code] = v; } table(); busy(!ships.length); if (ships.length) msg.textContent = fill('Ships: {0}', ships.length); }
    async function setMode() {
      last = m.value; const q = mode = G.MODES.concat(C.MODES).find(x => x.id === m.value), my = ++asked, game = isGame(); places = []; rows.replaceChildren(); set.replaceChildren(); rows.hidden = game; set.hidden = !game; busy(true);
      intro.textContent = game ? 'One script with everything a game needs: all ships with their numbers and upgrades, and the code of the mode with its options. Paste it at starblast.io/modding.html.' : 'The rules of the mod stay as they are, only its ships change. The script is read live from its authors; you get one script to paste at starblast.io/modding.html.';
      if (game) { keepRow.hidden = true; who.textContent = q.about; msg.textContent = ''; await job; if (my === asked) { refill(); if (src.value === 'own' && store && ships.length) store({ mode: q.id, set: G.clean(q.id, chosen[q.id], info()) }); } return; } keep.checked = !!q.keep; keep.disabled = q.own === false; keepRow.hidden = q.keep === null; msg.textContent = 'Loading the mod…';
      try { const t = await textOf(q); if (my !== asked) return; text = t; const P = C.slots(q.id, t); await job; if (my === asked) { places = P; refill(); } } catch (e) { if (my === asked) msg.textContent = 'Could not load the mod: ' + e.message; }
    }
    async function fetchShips() {
      const my = ++turn, v = src.value, s = (sets || []).find(q => q.id === v); clsRow.hidden = !(s && s.classes.length); busy(true); let L = [], note = '';
      try {
        if (v === 'one') { const o = ship(); if (!o) throw new Error('there is no ship'); L = [{ name: o.name || 'Ship', level: o.level, ship: o }]; }
        else if (v === 'own') { const t = own(); if (!t) throw new Error('no series is open'); const num = new Map(t.ships.map(q => [q.id, q.code])); L = t.ships.map(q => ({ name: q.name, level: q.level, model: q.code % 100, next: q.auto ? 'game' : q.next.map(id => num.get(id)).filter(Boolean), ship: q.ship || ship() })); }
        else if (v === 'files') L = files;
        else { const r = await StudioSets.load(v, cls.value, (n, all) => { if (my === turn) msg.textContent = fill('Loading the ships… {0} of {1}', n, all); }); L = r.ships.map(q => ({ name: q.name, level: q.level, model: q.model, next: q.next.length ? q.next : 'game', ship: q.ship })); if (r.failed.length) note = fill('Not readable: {0}', r.failed.slice(0, 6).join(', ') + (r.failed.length > 6 ? ' …' : '')); }
        if (my !== turn) return; ships = L; refill(); if (note) msg.textContent = note;
      } catch (e) { if (my === turn) { ships = []; refill(); msg.textContent = 'Could not load the series: ' + e.message; } }
    }
    const classes = () => { const s = (sets || []).find(q => q.id === src.value), L = s ? s.classes : []; cls.replaceChildren(new Option('All classes', ''), ...L.map(c => plain(c, c))); };
    src.onchange = () => { classes(); if (src.value === 'files') { files = []; pickFile.value = ''; pickFile.click(); } job = fetchShips(); }; cls.onchange = () => { job = fetchShips(); }; m.onchange = setMode;
    pickFile.onchange = async () => {
      const bad = []; files = []; for (const x of pickFile.files) { try { if (x.size > 5e6) throw new Error('too big'); for (const q of (await read(await x.text())).ships) files.push({ name: q.ship.name || q.name, level: q.ship.level, ship: q.ship }); } catch (e) { bad.push(x.name); } }
      job = fetchShips(); await job; if (bad.length) msg.textContent = fill('Not readable: {0}', bad.join(', '));
    };
    const title = () => (src.value === 'own' && own() ? own().name : src.value === 'one' || src.value === 'files' ? (ships[0] ? ships[0].name : 'Ships') : ((sets || []).find(q => q.id === src.value) || { name: 'Ships' }).name + (cls.value ? ' ' + cls.value : ''));
    async function build() {
      msg.textContent = 'Making the script…'; busy(true); await new Promise(r => setTimeout(r, 30));
      try { if (isGame()) return ShipEdit.modCode(numbered(ships), title(), G.writer(mode.id, chosen[mode.id])); return C.make(mode.id, text, picks, ships, { keep: keep.checked, compile }); } catch (e) { msg.textContent = 'The script could not be made: ' + e.message; return null; } finally { busy(false); }
    }
    copy.onclick = async () => { const t = await build(); if (t === null) return; try { await navigator.clipboard.writeText(t); msg.textContent = 'Copied. Paste it at starblast.io/modding.html and run it there.'; } catch (e) { msg.textContent = 'Copying did not work: save it as a file instead'; } };
    f.onsubmit = async e => {
      e.preventDefault(); if (save.disabled) return; const t = await build(); if (t === null) return; const a = el('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/javascript' })); a.download = isGame() ? `${title().replace(/[^\p{L}\p{N} ._-]+/gu, '_').trim() || 'Ships'}_${mode.id}.js` : mode.file.replace('.js', '_my_ships.js');
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); msg.textContent = 'Saved. Open the file, copy everything and paste it at starblast.io/modding.html.';
    };
    put(); classes(); if (given && given.cls && src.value === from) { cls.value = given.cls; if (cls.selectedIndex < 0) cls.value = ''; } d.showModal(); job = fetchShips(); setMode(); if (!sets) StudioSets.list().then(L => { sets = L; if (d.isConnected) put(); }, () => {});
  }
  // o: { saved() -> the mode and options kept with the open series, store({ mode, set }) keeps them, own() -> the open series, ship() -> the ship in the editor, script(file) -> the text of a mod, read(text) -> { ships }, compile(ship) }
  function init(o) { ({ own, ship, script, read, compile, saved, store } = o); }
  return { init, open };
})();
