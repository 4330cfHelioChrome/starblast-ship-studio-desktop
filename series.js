// Ship series: a folder of the ship library that holds one upgrade tree, with a folder for every tier ("Tier 1" ... "Tier 7"). The Series window of the page (series.js of the website) shows it and asks here.
// What the user chose (the order of the ships, their upgrades) is kept in the folder itself, in .shipseries.json, so it stays with the folder when it is moved or shared:
// { "order": ["Tier 1/Fly.txt", ...], "next": { "Tier 1/Fly.txt": ["Tier 2/Delta.txt"], "Tier 2/Delta.txt": "game" }, "game": { "mode": "team", "set": { "max_players": 40 } } }.
// "game" as an upgrade: as the game chooses it, whatever the code says. "game" of the series: the mode and the options of its mod (GameCore in gamemode.js of the website). The rules (numbers, upgrades) are SeriesCore of the website.
const { app, dialog, ipcMain, shell, clipboard } = require('electron');
const path = require('path'), fs = require('fs');
const ctx = require('./ctx.js'), lib = require('./library.js'), C = require('./app/series.js'), G = require('./app/gamemode.js');
const { resolveInside, safeFolderName, uniquePath, stemOf, relocate, zip, OPENABLE } = require('./lib.js');

const FILE = '.shipseries.json', MAX_FILE = 5 * 1024 * 1024;
const S = () => ctx.settings, slash = p => p.split(path.sep).join('/');
const isDir = d => { try { return fs.statSync(d).isDirectory(); } catch (e) { return false; } };
const isSeries = dir => fs.existsSync(path.join(dir, FILE));
const names = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter(d => !d.name.startsWith('.')); } catch (e) { return []; } };
function readPlan(dir) {
  let o = {}; try { o = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')) || {}; } catch (e) {}
  const ids = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string') : []), next = {}; if (o.next && typeof o.next === 'object') for (const k of Object.keys(o.next)) { if (Array.isArray(o.next[k])) next[k] = ids(o.next[k]); else if (o.next[k] === 'game') next[k] = 'game'; }
  const g = o.game; return { order: ids(o.order), next, ...(g && typeof g === 'object' && typeof g.mode === 'string' ? { game: G.game(g) } : {}) };
}
const writePlan = (dir, plan) => fs.writeFileSync(path.join(dir, FILE), JSON.stringify({ order: plan.order, next: plan.next, ...(plan.game ? { game: plan.game } : {}) }, null, 1));

/* ---------- finding ---------- */
function walk(want) {                                                       // the folders of the library that `want` accepts, as paths from its root
  const r = lib.root(), out = []; if (!r) return out;
  const go = (dir, rel, depth) => { for (const d of names(dir)) { if (!d.isDirectory() || out.length >= 300) continue; const full = path.join(dir, d.name), rp = rel ? rel + '/' + d.name : d.name, s = isSeries(full); if (want(full, s)) out.push(rp); if (!s && depth < 8) go(full, rp, depth + 1); } };
  go(r, '', 0); return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
const folderOf = rel => { const r = lib.root(), d = r && typeof rel === 'string' && rel && resolveInside(r, rel); return d && isDir(d) && isSeries(d) ? d : null; };
function around(file) {                                                     // the series that a file or folder belongs to, or null
  const r = lib.root(); if (!r || !file) return null;
  for (let d = path.dirname(file); d.length > r.length && resolveInside(r, path.relative(r, d)); d = path.dirname(d)) if (isSeries(d)) return d;
  return null;
}
const shipFile = (dir, id) => { const f = typeof id === 'string' && id ? resolveInside(dir, id) : null; return f && OPENABLE.test(f) && !path.basename(f).startsWith('.') && fs.existsSync(f) ? f : null; };
// the ship files: those in the folder itself (tier 0: their code decides) and those in the tier folders. Other folders in it are left alone (old versions, notes ...).
function files(dir) {
  const out = [], take = (d, tier) => { for (const x of names(d)) if (x.isFile() && OPENABLE.test(x.name)) out.push({ file: path.join(d, x.name), id: slash(path.relative(dir, path.join(d, x.name))), tier }); };
  take(dir, 0); for (const d of names(dir)) if (d.isDirectory() && C.tierOf(d.name)) take(path.join(dir, d.name), C.tierOf(d.name)); return out;
}
function tierDir(dir, tier) {
  const d = names(dir).find(x => x.isDirectory() && C.tierOf(x.name) === tier), full = path.join(dir, d ? d.name : 'Tier ' + tier); fs.mkdirSync(full, { recursive: true }); return full;
}

/* ---------- reading the ships (their code runs in the hidden window, in a worker, as for the pictures) ---------- */
const known = new Map();                                                    // file -> { stamp, ship } or { stamp, error }
async function readShip(file) {
  let st; try { st = fs.statSync(file); } catch (e) { return { error: 'gone', stamp: '' }; }
  const stamp = st.mtimeMs + '|' + st.size, have = known.get(file); if (have && have.stamp === stamp) return have;
  const r = st.size > MAX_FILE ? { error: 'too big' } : await lib.inThumbs(win => lib.within(win.webContents.executeJavaScript(`window.readShip(${JSON.stringify(fs.readFileSync(file, 'utf8'))})`), 8000)) || { error: 'timeout' };
  const out = r.ship ? { stamp, ship: r.ship } : { stamp, error: r.error || 'not a ship' }; if (r.error !== 'timeout') known.set(file, out); if (known.size > 1000) known.delete(known.keys().next().value); return out;
}
async function read(dir) {
  const ships = [];
  for (const f of files(dir)) {
    const r = await readShip(f.file), s = r.ship;
    ships.push({ id: f.id, tier: f.tier, stamp: r.stamp, name: stemOf(path.basename(f.file)), ...(s ? { ship: s, own: { name: s.name, level: s.level, model: s.model, next: s.next } } : { error: r.error }) });
  }
  return { rel: slash(path.relative(lib.root(), dir)), name: path.basename(dir), ships, plan: readPlan(dir) };
}
async function arranged(dir) { const d = await read(dir); return { ...d, all: C.arrange(d.ships, d.plan) }; }
// what the Series window shows: the series that the user has just chosen (want), else that of the ship that was just opened, else the one this window had, else the last one
async function state(win, want) {
  const list = walk((full, s) => s), d = ctx.docOf(win), home = around(d.file), mine = home && slash(path.relative(lib.root(), home)), fresh = d.file && d.file !== d.seen; d.seen = d.file;
  const pick = [want, fresh ? mine : null, d.series, mine, S().series, list[0]].find(x => x && list.includes(x)); if (!pick) return { list, series: null, here: null };
  d.series = pick; if (S().series !== pick) { S().series = pick; ctx.saveSettings(); }
  const dir = folderOf(pick), series = await read(dir); return { list, series, here: home === dir && series.ships.some(s => s.id === slash(path.relative(dir, d.file))) ? slash(path.relative(dir, d.file)) : null };
}

/* ---------- changing ---------- */
const changed = () => { for (const w of ctx.wins) if (!w.isDestroyed()) w.webContents.send('series:changed'); };
// something in the library got another path: the windows that work on it and the notes of its series follow
function moved(from, to) {
  for (const w of ctx.wins) { const d = ctx.docOf(w), f = relocate(d.file, from, to); if (f !== d.file) { d.file = f; d.seen = f; ctx.refreshTitle(w); } }
  const dir = around(from); if (dir && fs.existsSync(path.join(dir, FILE))) {
    const p = readPlan(dir), id = x => { const f = relocate(path.join(dir, x), from, to), r = path.relative(dir, f); return r.startsWith('..') || path.isAbsolute(r) ? null : slash(r); };
    const next = {}; for (const k of Object.keys(p.next)) { const n = id(k); if (n) next[n] = p.next[k] === 'game' ? 'game' : p.next[k].map(id).filter(Boolean); } writePlan(dir, { ...p, order: p.order.map(id).filter(Boolean), next });
  }
}
function toTier(dir, file, tier) {                                          // -> the new path (a name that is taken gets a number)
  const d = tierDir(dir, tier); if (path.dirname(file) === d) return file; const to = uniquePath(d, path.basename(file)); fs.renameSync(file, to); moved(file, to); return to;
}
function create(name) {
  const r = lib.ensureRoot(), n = safeFolderName(name); if (!r) return { error: 'No library folder.' }; if (!n) return { error: 'Use a plain name (no / \\ : * ? " < > |).' };
  const dir = path.join(r, n); if (fs.existsSync(dir)) return { error: 'That folder exists already.' }; fs.mkdirSync(dir); for (let t = 1; t <= C.TIERS; t++) fs.mkdirSync(path.join(dir, 'Tier ' + t)); writePlan(dir, { order: [], next: {} }); return { rel: n };
}
// a new series from ships that the page has read (an existing mod): ships: [{ name, level, code (text), next: [places in this list] }], in the order of their numbers
function bring(name, ships) {
  const L = (Array.isArray(ships) ? ships : []).filter(s => s && typeof s.code === 'string' && s.code.length <= MAX_FILE && s.level >= 1 && s.level <= C.TIERS).slice(0, 1000); if (!L.length) return { error: 'No ship of the series could be read.' };
  const r = create(name); if (r.error) return r; const dir = path.join(lib.root(), r.rel), at = new Map(), plan = { order: [], next: {} };
  for (const s of L) { const f = uniquePath(tierDir(dir, Math.round(s.level)), (safeFolderName(String(s.name).replace(/[\\/:*?"<>|]/g, ' ').trim()) || 'Ship') + '.txt'); fs.writeFileSync(f, s.code); const id = slash(path.relative(dir, f)); at.set(ships.indexOf(s), id); plan.order.push(id); }
  for (const s of L) if (Array.isArray(s.next) && s.next.length) { const n = s.next.map(i => at.get(i)).filter(Boolean); if (n.length) plan.next[at.get(ships.indexOf(s))] = n.slice(0, 2); }
  writePlan(dir, plan); return r;
}
// a new series as a copy of one of the user's own: everything in its folder, with the order and the upgrades. What a window has not saved yet is not in it, and the user is told.
function copy(dir, name) {
  const r = lib.root(), n = safeFolderName(name); if (!n) return { error: 'Use a plain name (no / \\ : * ? " < > |).' }; const to = path.join(r, n); if (fs.existsSync(to)) return { error: 'That folder exists already.' };
  try { fs.cpSync(dir, to, { recursive: true, errorOnExist: true, force: false }); } catch (e) { fs.rmSync(to, { recursive: true, force: true }); throw e; }
  const open = [...ctx.wins].some(w => { const d = ctx.docOf(w); return d.dirty && d.file && around(d.file) === dir; }); return { rel: n, ...(open ? { say: 'Copied as last saved: changes that are not saved are not in the copy' } : {}) };
}
async function adopt(rel, sort) {
  const r = lib.root(), dir = r && rel && resolveInside(r, rel); if (!dir || !isDir(dir) || dir === r) return { error: 'Not a folder of the library.' }; if (around(path.join(dir, 'x')) || around(dir)) return { error: 'This folder belongs to a series already.' };
  writePlan(dir, { order: [], next: {} }); if (sort) for (const s of (await arranged(dir)).all) if (!s.tier && !s.error) toTier(dir, path.join(dir, s.id), s.level); return { rel: slash(rel) };
}
async function openShip(win, dir, id) {
  const file = shipFile(dir, id); if (!file) return { error: 'This ship is not there any more.' }; const d = ctx.docOf(win);
  if (d.dirty) {
    const canSave = !!(d.file && d.inPlace), r = dialog.showMessageBoxSync(win, { type: 'question', buttons: [canSave ? 'Save and open' : 'Save as… and open', 'Open without saving', 'Open in a new window', 'Cancel'], defaultId: 0, cancelId: 3, message: 'This ship has changes that are not saved.', detail: 'Save them before the other ship opens here?' });
    if (r === 3) return {}; if (r === 2) { ctx.createWindow({ from: win, open: { text: fs.readFileSync(file, 'utf8'), file } }); return {}; }
    if (r === 0 && !await ctx.requestSave(win, { mode: canSave ? 'inplace' : 'as' })) return {}; d.dirty = false;
  }
  ctx.openFile(file, win); return {};
}
// new ships of a tier get their place before another one (or at the end); the upgrades in their code meant other ships, so the game chooses
async function insertAt(dir, ids, before) {
  const order = (await arranged(dir)).all.map(s => s.id).filter(x => !ids.includes(x)), i = before ? order.indexOf(before) : -1; order.splice(i < 0 ? order.length : i, 0, ...ids);
  const p = readPlan(dir); for (const id of ids) p.next[id] = 'game'; writePlan(dir, { ...p, order });
}
// copies of ships into a tier: items: [{ from: path in the library } or { name, code }]
async function put(dir, tier, before, items) {
  const r = lib.root(), ids = [], bad = []; if (!(tier >= 1 && tier <= C.TIERS)) return { error: 'This tier does not exist.' };
  for (const x of (Array.isArray(items) ? items : []).slice(0, 500)) {
    const from = x && typeof x.from === 'string' ? resolveInside(r, x.from) : null; let name, data;
    if (from && OPENABLE.test(from) && fs.existsSync(from) && fs.statSync(from).size <= MAX_FILE) { name = path.basename(from); data = fs.readFileSync(from); }
    else if (x && typeof x.code === 'string' && x.code.length <= MAX_FILE) { name = (safeFolderName(String(x.name || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim().slice(0, 70)) || 'Ship') + '.txt'; data = x.code; } else { bad.push(x && (x.name || x.from)); continue; }
    const to = uniquePath(tierDir(dir, Math.round(tier)), name); fs.writeFileSync(to, data); ids.push(slash(path.relative(dir, to)));
  }
  if (!ids.length) return { error: 'No ship could be inserted.' }; await insertAt(dir, ids, before); return { ids, say: bad.length ? '{0} ships inserted. Not readable: {1}' : '{0} ships inserted', values: [ids.length, bad.join(', ')] };
}
// ships go out of the series into a folder "Taken out" in it, which is not a tier: nothing is deleted
const OUT = 'Taken out';
function takeOut(dir, list) {
  const ids = []; for (const id of list) { const f = shipFile(dir, id); if (!f) continue; const d = path.join(dir, OUT); fs.mkdirSync(d, { recursive: true }); const to = uniquePath(d, path.basename(f)); fs.renameSync(f, to); moved(f, to); ids.push(slash(path.relative(dir, to))); }
  return ids.length ? { ids, say: 'Taken out: the ship is in the folder “Taken out” of the series' } : { error: 'This ship is not there any more.' };
}
// every ship of the library, for "Insert ships"
function shelf() {
  const r = lib.root(), out = []; if (!r) return out; const go = (d, rel, depth) => { for (const x of names(d)) { if (out.length >= 5000) return; const q = rel ? rel + '/' + x.name : x.name; if (x.isDirectory()) { if (depth < 8) go(path.join(d, x.name), q, depth + 1); } else if (x.isFile() && OPENABLE.test(x.name)) out.push({ rel: q, name: stemOf(x.name) }); } };
  go(r, '', 0); return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}
async function addOpen(win, dir, tier, before) {
  const level = tier >= 1 ? tier : await win.webContents.executeJavaScript('Workspace.flush().then(() => Number((Workspace.ship() || {}).level))').catch(() => 1), ok = await ctx.requestSave(win, { mode: 'library', dir: tierDir(dir, level >= 1 && level <= C.TIERS ? Math.round(level) : 1) }); if (!ok) return { error: 'The ship was not saved.' };
  const f = ctx.docOf(win).file, id = f && slash(path.relative(dir, f)); if (!id || !shipFile(dir, id)) return {}; if (tier) await insertAt(dir, [id], before); return { ids: [id] };
}
// ship files from anywhere, also a modding script with many ships in it: every ship becomes a file in the folder of its tier
async function addFiles(win, dir, tier, before) {
  const r = await dialog.showOpenDialog(win, { title: 'Add ships to the series', defaultPath: S().openDir || app.getPath('documents'), properties: ['openFile', 'multiSelections'], filters: [{ name: 'Ship code', extensions: ['txt', 'js', 'json', 'coffee', 'ship'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths.length) return {}; let n = 0; const bad = [], ids = []; S().openDir = path.dirname(r.filePaths[0]); ctx.saveSettings();
  for (const f of r.filePaths) {
    let list = null; try { if (fs.statSync(f).size <= MAX_FILE) { const text = fs.readFileSync(f, 'utf8'); list = await lib.inThumbs(w => lib.within(w.webContents.executeJavaScript(`window.shipsOf(${JSON.stringify(text)})`), 60000)); } } catch (e) {}
    if (!list || !list.length) { bad.push(path.basename(f)); continue; }
    for (const s of list) { const base = safeFolderName(String(s.name || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 70)) || 'Ship'; const to = uniquePath(tierDir(dir, tier >= 1 ? tier : s.level >= 1 && s.level <= C.TIERS ? Math.round(s.level) : 1), base + '.txt'); fs.writeFileSync(to, s.code); ids.push(slash(path.relative(dir, to))); n++; }
  }
  if (tier && ids.length) await insertAt(dir, ids, before);
  return bad.length ? { say: '{0} ships added. Not readable: {1}', values: [n, bad.join(', ')], ids } : { say: '{0} ships added', values: [n], ids };
}
// Before numbers change: the upgrades that only the code says go into the plan. The numbers in it mean the ships that have them now, soon they would mean others.
async function pin(dir) {
  const { all } = await arranged(dir), p = readPlan(dir); let some = false;
  for (const s of all) if (s.own && Array.isArray(s.own.next) && !p.next[s.id]) { p.next[s.id] = s.auto ? 'game' : s.next; some = true; } if (some) writePlan(dir, p); return all;
}
// writes tier, model and upgrades into the files whose code says something else. The rest of the code stays as it is. tiers: only the ships there (and the upgrades of the tier before, which name them).
async function numbers(dir, tiers) {
  const all = await pin(dir); let n = 0; const left = [], of = l => !tiers || tiers.includes(l), same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
  for (const s of all.filter(s => !s.error && ((s.wrong && of(s.level)) || (s.own && Array.isArray(s.own.next) && of(s.level + 1) && !same(s.own.next, C.finish({}, s, all).next))))) {
    const file = path.join(dir, s.id), to = C.finish({}, s, all), win = [...ctx.wins].find(w => ctx.docOf(w).file === file); if (win && ctx.docOf(win).dirty) { left.push(s.name); continue; }
    const r = await lib.inThumbs(w => lib.within(w.webContents.executeJavaScript(`window.renumber(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, ${JSON.stringify(to)})`), 20000)); if (!r || !r.text) { left.push(s.name); continue; }
    fs.writeFileSync(file + '.new', r.text); fs.renameSync(file + '.new', file); n++; if (win) ctx.openFile(file, win);
  }
  return left.length ? { left: true, say: '{0} ships changed. Not changed: {1}', values: [n, left.join(', ')] } : { say: '{0} ships changed', values: [n] };
}

/* ---------- export ---------- */
const FORMATS = ['mod', 'code', 'obj', 'fbx', 'png'];
async function modOf(dir) {
  const { name, all, plan } = await arranged(dir), good = all.filter(s => !s.error); if (!good.length) return { error: 'This series has no ships yet.' };
  const text = await lib.inThumbs(w => lib.within(w.webContents.executeJavaScript(`window.seriesCode(${JSON.stringify(good.map(s => C.finish(s.ship, s, all)))}, ${JSON.stringify(name)}, ${JSON.stringify(G.game(plan.game))})`), 60000)); return text ? { text } : { error: 'The mod could not be made.' };
}
let busy = false;
async function exportAll(win, dir, opts) {
  const out = opts && opts.out; if (typeof out !== 'string' || out !== S().exportDir || !isDir(out)) return { error: 'Choose where the files should go.' }; const formats = FORMATS.filter(f => (opts.formats || []).includes(f)), whole = (opts.formats || []).includes('series'); if (!formats.length && !whole) return { error: 'Tick at least one format' };
  if (busy) return { error: 'An export is running already.' }; busy = true;
  try {
    const { name, all } = await arranged(dir), made = {}, failed = all.filter(s => s.error).map(s => s.name), put = (p, data) => { let q = p; const e = path.posix.extname(p); for (let n = 1; made[q]; n++) q = `${p.slice(0, -e.length)} (${n})${e}`; made[q] = data; }; let done = 0; const good = all.filter(s => !s.error);
    if (whole) { const m = await modOf(dir); if (m.error) return m; put(name + '_mod.js', Buffer.from(m.text)); }
    for (const s of good) {
      if (formats.length) {
        const stem = `${s.code}_${s.name}`, code = JSON.stringify(fs.readFileSync(path.join(dir, s.id), 'utf8')), r = await lib.inThumbs(w => lib.within(w.webContents.executeJavaScript(`window.exportShip(${code}, ${JSON.stringify(formats)}, ${JSON.stringify(stem)}, ${JSON.stringify(C.finish({}, s, all))})`), 30000));
        if (!r || !r.files) { failed.push(s.name); continue; } for (const x of r.files) put(`Tier ${s.level}/${stem}${x.suffix}`, Buffer.from(x.b64, 'base64'));
      }
      done++; if (!win.isDestroyed()) win.webContents.send('series:progress', { done, total: all.length });
    }
    if (!done) return { error: 'No ship of the series could be read.' }; let at;
    if (opts.zip) { at = uniquePath(out, name + '.zip'); fs.writeFileSync(at, zip(made)); }
    else { at = uniquePath(out, name + (path.resolve(out, name) === dir ? ' export' : '')); for (const k of Object.keys(made)) { const f = path.join(at, ...k.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, made[k]); } }
    lastExport = at; return { done, total: all.length, failed, path: at };
  } catch (e) { return { error: String(e && e.message || e) }; } finally { busy = false; }
}
let lastExport = null;

function init() {
  // every request: the window it came from, the folder of the series (checked), then what the page sent (checked where it is used)
  const on = (what, fn, tell = true) => ipcMain.handle('series:' + what, async (e, rel, ...a) => {
    const win = ctx.winOf(e.sender), dir = folderOf(rel); if (!win) return { error: 'No window.' }; if (!dir) return { error: 'This series is not there any more.' };
    try { const r = await fn(win, dir, ...a); if (tell) changed(); return r || {}; } catch (err) { return { error: String(err && err.message || err) }; }
  });
  const free = (what, fn, tell) => ipcMain.handle('series:' + what, async (e, ...a) => { const win = ctx.winOf(e.sender); if (!win) return { error: 'No window.' }; try { const r = await fn(win, ...a); if (tell) changed(); return r; } catch (err) { return { error: String(err && err.message || err) }; } });
  const ids = a => (Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(0, 2000) : []), tierNo = t => (t >= 1 && t <= C.TIERS ? Math.round(t) : 0);
  free('state', (win, want) => state(win, want)); free('create', (win, name) => create(name), true); free('adopt', (win, rel, sort) => adopt(rel, sort), true);
  free('bring', (win, name, ships) => bring(name, ships), true);
  free('folders', () => walk((full, s) => !s && !around(path.join(full, 'x'))).filter(rel => !walk((f, s) => s).some(x => x.startsWith(rel + '/'))));
  free('shelf', () => shelf()); free('shelfPicture', async (win, rel) => { const r = lib.root(), f = r && typeof rel === 'string' ? resolveInside(r, rel) : null, st = f && OPENABLE.test(f) && fs.existsSync(f) && fs.statSync(f); return { url: st && st.size <= MAX_FILE ? await lib.thumbFor(f, st) : null }; });
  free('sketch', async (win, text) => ({ url: typeof text === 'string' && text.length <= MAX_FILE ? await lib.inThumbs(w => lib.within(w.webContents.executeJavaScript(`window.renderThumb(${JSON.stringify(text)})`), 8000)) : null }));
  on('copy', (win, dir, name) => copy(dir, name)); on('open', openShip, false); on('addOpen', (win, dir, tier, before) => addOpen(win, dir, tierNo(tier), before)); on('addFiles', (win, dir, tier, before) => addFiles(win, dir, tierNo(tier), before));
  on('put', (win, dir, tier, before, items) => put(dir, tier, before, items)); on('out', (win, dir, list) => takeOut(dir, ids(list)));
  on('numbers', (win, dir, tiers) => numbers(dir, Array.isArray(tiers) ? tiers.map(tierNo).filter(Boolean) : null));
  on('order', (win, dir, order) => { writePlan(dir, { ...readPlan(dir), order: ids(order) }); });
  on('next', (win, dir, id, list) => { if (!shipFile(dir, id)) return { error: 'This ship is not there any more.' }; const p = readPlan(dir); if (Array.isArray(list)) p.next[id] = ids(list); else if (list === 'game') p.next[id] = 'game'; else delete p.next[id]; writePlan(dir, p); });
  on('links', (win, dir, next) => { const p = readPlan(dir); p.next = {}; if (next && typeof next === 'object') for (const k of Object.keys(next).slice(0, 2000)) if (shipFile(dir, k)) p.next[k] = Array.isArray(next[k]) ? ids(next[k]) : 'game'; writePlan(dir, p); });
  on('game', (win, dir, g) => { writePlan(dir, { ...readPlan(dir), game: G.game(g) }); }, false);
  // a ship into another tier. Lines that no longer lead to the next tier are cut; without any other the game chooses again. -> next: the upgrades as they were, to take it back
  on('move', async (win, dir, id, tier, order) => {
    const f = shipFile(dir, id); if (!f || !(tier >= 1 && tier <= C.TIERS)) return { error: 'This ship is not there any more.' }; await pin(dir); const to = slash(path.relative(dir, toTier(dir, f, Math.round(tier)))), p = readPlan(dir);
    if (Array.isArray(order)) p.order = ids(order).map(x => (x === id ? to : x)); else p.order = p.order.filter(x => x !== to); writePlan(dir, p);
    const next = { ...p.next }, { all } = await arranged(dir), level = new Map(all.map(s => [s.id, s.level])); for (const s of all) { if (s.auto || !(s.id === to || s.next.includes(to))) continue; const keep = s.next.filter(x => level.get(x) === s.level + 1); if (keep.length < s.next.length) p.next[s.id] = keep.length ? keep : 'game'; } writePlan(dir, p); return { id: to, next };
  });
  on('drop', (win, dir) => { fs.rmSync(path.join(dir, FILE), { force: true }); return { rel: null, say: 'The folder and its ships stay in your library.' }; });
  on('copyMod', async (win, dir) => { const m = await modOf(dir); if (m.error) return m; clipboard.writeText(m.text); return { say: 'The mod is on the clipboard: paste it at starblast.io/modding.html' }; }, false);
  on('picture', async (win, dir, id) => { const f = shipFile(dir, id), st = f && fs.statSync(f); return { url: st && st.size <= MAX_FILE ? await lib.thumbFor(f, st) : null }; }, false);
  on('reveal', (win, dir, id) => { const f = shipFile(dir, id); if (f) shell.showItemInFolder(f); else shell.openPath(dir); }, false);
  free('where', async win => { const r = await dialog.showOpenDialog(win, { title: 'Where should the exported files go?', defaultPath: S().exportDir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return null; S().exportDir = r.filePaths[0]; ctx.saveSettings(); return r.filePaths[0]; });
  on('export', exportAll, false); free('show', () => { if (lastExport) shell.showItemInFolder(lastExport); });
}
module.exports = { init, moved, changed, isSeries, adopt };
