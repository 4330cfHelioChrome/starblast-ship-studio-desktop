// The ship library: a folder of ship files; the folders inside it work like projects.
// Listing, pictures, folder looks, rename / copy / move / delete, search, saving into the library and exporting a folder.
const { app, BrowserWindow, dialog, ipcMain, shell, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ctx = require('./ctx.js');
const { cleanStyle, resolveInside, safeFolderName, safeFileName, copyName, stemOf, sortEntries, uniquePath, OPENABLE } = require('./lib.js');

const SCHEME = 'studio';
const MAX_FILE = 5 * 1024 * 1024;
const S = () => ctx.settings, series = () => require('./series.js');           // (series.js needs this file too)

const root = () => { const d = S().libraryDir; try { return d && fs.statSync(d).isDirectory() ? d : null; } catch (e) { return null; } };
// the library folder the user is looking at (new ships are saved there), or null when there is no library
// First start: nobody has chosen a ship folder yet, so one is made: "Starblast Ship Studio" in the Documents folder. It is only made while no folder is set (a chosen folder that is
// missing, for example a drive that is not plugged in, is never replaced). Saving a ship, opening the library or making a folder all start from it.
function ensureRoot() {
  const r = root(); if (r || S().libraryDir) return r;
  let dir = path.join(app.getPath('documents'), 'Starblast Ship Studio');
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { dir = path.join(app.getPath('home'), 'Starblast Ship Studio'); try { fs.mkdirSync(dir, { recursive: true }); } catch (e2) { return null; } }
  S().libraryDir = dir; S().libraryRel = ''; ctx.saveSettings(); require('./mcp.js').library(dir);
  for (const w of ctx.wins) ctx.run(w, 'window.dispatchEvent(new Event("library-changed"))');
  return dir;
}
function cwd() { const r = ensureRoot(); if (!r) return null; const d = resolveInside(r, S().libraryRel || ''); try { return d && fs.statSync(d).isDirectory() ? d : r; } catch (e) { return r; } }
async function choose(win) {
  const r = await dialog.showOpenDialog(win || undefined, { title: 'Choose the folder where you keep your ships', defaultPath: S().libraryDir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return false;
  S().libraryDir = r.filePaths[0]; S().libraryRel = ''; ctx.saveSettings(); require('./mcp.js').library(r.filePaths[0]);
  for (const w of ctx.wins) ctx.run(w, 'window.dispatchEvent(new Event("library-changed"))'); return true;
}

/* ---------- listing ---------- */
// the look of a folder is kept in the folder itself (.shipfolder.json and .shipfolder-icon.png), so it stays with the folder when it is moved or shared
const STYLE_FILE = '.shipfolder.json', STYLE_ICON = '.shipfolder-icon.png';
function readStyle(dir) {
  let st = {};
  try { st = cleanStyle(JSON.parse(fs.readFileSync(path.join(dir, STYLE_FILE), 'utf8'))); } catch (e) { return {}; }
  if (st.image) { try { st.image = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, STYLE_ICON)).toString('base64'); } catch (e) { delete st.image; } }
  return st;
}
function list(rel) {
  const r = root(); if (!r) return { root: null };
  const dir = resolveInside(r, rel || ''); if (!dir) return { root: r, error: 'That folder is outside the library.' };
  let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return { root: r, rel: rel || '', error: 'Could not read the folder: ' + e.message }; }
  const entries = [];
  for (const d of names) {
    if (d.name.startsWith('.')) continue;
    const full = path.join(dir, d.name);
    try {
      if (d.isDirectory()) {
        let ships = 0, folders = 0; try { for (const x of fs.readdirSync(full, { withFileTypes: true })) { if (x.name.startsWith('.')) continue; if (x.isDirectory()) folders++; else if (OPENABLE.test(x.name)) ships++; } } catch (e) {}
        entries.push({ type: 'dir', name: d.name, mtime: fs.statSync(full).mtimeMs, ships, folders, style: readStyle(full), series: series().isSeries(full) });
      } else if (OPENABLE.test(d.name)) { const st = fs.statSync(full); if (st.isFile()) entries.push({ type: 'file', name: d.name, mtime: st.mtimeMs, size: st.size }); }
    } catch (e) {}
  }
  S().libraryRel = rel || ''; ctx.saveSettings();
  return { root: r, rel: rel || '', name: path.basename(r), entries: sortEntries(entries, 'date'), defaultStyle: cleanStyle(S().defaultStyle) };
}
// every folder and ship under `rel` whose name has the words (at most 300, 8 levels deep; links to folders are not followed)
function search(rel, query) {
  const r = root(), base = r && resolveInside(r, rel || ''); if (!base) return { entries: [] };
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean), out = []; if (!words.length) return { entries: [] };
  const walk = (dir, depth) => {
    let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of names) {
      if (out.length >= 300) return; if (d.name.startsWith('.')) continue;
      const full = path.join(dir, d.name), relp = path.relative(r, full).split(path.sep).join('/'), hay = d.name.toLowerCase();
      try {
        if (d.isDirectory()) { if (words.every(w => hay.includes(w))) out.push({ type: 'dir', name: d.name, rel: relp, dirRel: path.dirname(relp) === '.' ? '' : path.dirname(relp).split(path.sep).join('/'), mtime: fs.statSync(full).mtimeMs, style: readStyle(full) }); if (depth < 8) walk(full, depth + 1); }
        else if (OPENABLE.test(d.name) && words.every(w => hay.includes(w))) { const st = fs.statSync(full); if (st.isFile()) out.push({ type: 'file', name: d.name, rel: relp, dirRel: path.dirname(relp) === '.' ? '' : path.dirname(relp), mtime: st.mtimeMs, size: st.size }); }
      } catch (e) {}
    }
  };
  walk(base, 0);
  return { entries: sortEntries(out, 'date'), defaultStyle: cleanStyle(S().defaultStyle), capped: out.length >= 300 };
}
function folders(r0) {                                                          // every folder of the library, for "Move to…" (at most 400)
  const out = [{ rel: '', label: path.basename(r0) }];
  const walk = (dir, rel, depth) => {
    let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const d of names.filter(x => x.isDirectory() && !x.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      if (out.length >= 400) return; const rp = rel ? rel + '/' + d.name : d.name; out.push({ rel: rp, label: rp }); if (depth < 8) walk(path.join(dir, d.name), rp, depth + 1);
    }
  };
  walk(r0, '', 0); return out;
}

/* ---------- pictures: one hidden window draws them; the results are kept on disk until the file changes ---------- */
let thumbWin = null, thumbReady = null, thumbQueue = Promise.resolve();
const THUMB_VERSION = 1;
function thumbWindow() {
  if (thumbReady) return thumbReady;
  thumbWin = new BrowserWindow({ show: false, width: 300, height: 200, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  thumbWin.on('closed', () => { thumbWin = null; thumbReady = null; });
  thumbReady = thumbWin.loadURL(`${SCHEME}://thumb/thumb.html`).then(() => thumbWin);
  return thumbReady;
}
const closeThumbs = () => { if (thumbWin) thumbWin.destroy(); };
const within = (job, ms) => Promise.race([job, new Promise(r => setTimeout(() => r(null), ms))]);
const inThumbs = fn => { const job = thumbQueue.then(thumbWindow).then(fn).catch(() => null); thumbQueue = job.then(() => {}, () => {}); return job; };   // one job at a time in the hidden window
function thumbFor(file, st) {
  const dir = path.join(app.getPath('userData'), 'thumbs'), key = crypto.createHash('sha1').update(`${THUMB_VERSION}|${file}|${st.mtimeMs}|${st.size}`).digest('hex'), cache = path.join(dir, key + '.png');
  try { return Promise.resolve('data:image/png;base64,' + fs.readFileSync(cache).toString('base64')); } catch (e) {}
  return inThumbs(async () => {
    const text = fs.readFileSync(file, 'utf8'), win = await thumbWindow();
    const url = await Promise.race([win.webContents.executeJavaScript(`window.renderThumb(${JSON.stringify(text)})`), new Promise(r => setTimeout(() => r(null), 8000))]);
    if (url) { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(cache, Buffer.from(url.split(',')[1], 'base64')); } catch (e) {} }
    return url;
  });
}

/* ---------- changing the library: every path is checked to be inside it; nothing is ever overwritten ---------- */
const same = (a, b) => path.resolve(a) === path.resolve(b);
function moveEntry(from, toDir) {                                               // a rename that also works across disks
  const to = path.join(toDir, path.basename(from));
  if (fs.existsSync(to)) return { error: 'There is already something with that name in the folder.' };
  try { fs.renameSync(from, to); } catch (e) { if (e.code === 'EXDEV') { fs.cpSync(from, to, { recursive: true }); fs.rmSync(from, { recursive: true, force: true }); } else throw e; }
  return { ok: true, to };
}
const IMAGE_OK = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
function init() {
  ipcMain.handle('lib:list', (e, rel) => { ensureRoot(); return list(typeof rel === 'string' ? rel : ''); });
  ipcMain.handle('lib:search', (e, rel, q) => search(typeof rel === 'string' ? rel : '', q));
  ipcMain.handle('lib:choose', e => choose(ctx.winOf(e.sender)));
  ipcMain.handle('lib:thumb', async (e, rel) => {
    const r = root(), file = r && resolveInside(r, rel); if (!file || !OPENABLE.test(file)) return null;
    try { const st = fs.statSync(file); if (!st.isFile() || st.size > MAX_FILE) return null; return await thumbFor(file, st); } catch (err) { return null; }
  });
  ipcMain.handle('lib:open', (e, rel) => { const r = root(), file = r && resolveInside(r, rel); if (file && OPENABLE.test(file)) { ctx.openFile(file, ctx.winOf(e.sender)); return true; } return false; });
  ipcMain.handle('lib:mkdir', (e, rel, name) => {
    const r = ensureRoot(), base = r && resolveInside(r, rel), n = safeFolderName(name); if (!base) return { error: 'No library folder.' };
    if (!n) return { error: 'Use a plain name (no / \\ : * ? " < > |).' };
    const dir = path.join(base, n); try { if (fs.existsSync(dir)) return { error: 'That folder exists already.' }; fs.mkdirSync(dir); return { ok: true }; } catch (err) { return { error: err.message }; }
  });
  ipcMain.on('lib:reveal', (e, rel) => { const r = root(), dir = r && resolveInside(r, rel || ''); if (dir) shell.openPath(dir); });
  ipcMain.on('lib:reveal-file', (e, rel) => { const r = root(), f = r && rel && resolveInside(r, rel); if (f) shell.showItemInFolder(f); });

  ipcMain.handle('lib:rename', (e, rel, name) => {
    const r = root(), from = r && rel && resolveInside(r, rel); if (!from || same(from, r)) return { error: 'Nothing to rename.' };
    try {
      const isDir = fs.statSync(from).isDirectory(), n = isDir ? safeFolderName(name) : safeFileName(name, from);
      if (!n) return { error: 'Use a plain name (no / \\ : * ? " < > |).' };
      const to = path.join(path.dirname(from), n); if (same(to, from)) return { ok: true };
      if (fs.existsSync(to) && to.toLowerCase() !== from.toLowerCase()) return { error: 'There is already something with that name.' };
      fs.renameSync(from, to); series().moved(from, to); series().changed(); return { ok: true };
    } catch (err) { return { error: err.message }; }
  });
  ipcMain.handle('lib:copy', (e, rel) => {
    const r = root(), from = r && rel && resolveInside(r, rel); if (!from) return { error: 'Nothing to copy.' };
    try { if (!fs.statSync(from).isFile()) return { error: 'Only ships can be copied.' }; const n = copyName(path.dirname(from), path.basename(from)); fs.copyFileSync(from, path.join(path.dirname(from), n), fs.constants.COPYFILE_EXCL); series().changed(); return { ok: true, name: n }; } catch (err) { return { error: err.message }; }
  });
  ipcMain.handle('lib:trash', async (e, rel) => {                                // to the recycle bin, so it can be taken back
    const r = root(), f = r && rel && resolveInside(r, rel); if (!f || same(f, r)) return { error: 'Nothing to delete.' };
    try { await shell.trashItem(f); series().changed(); return { ok: true }; } catch (err) { return { error: 'Could not move it to the recycle bin: ' + err.message }; }
  });
  ipcMain.handle('lib:series', async (e, rel) => { try { const o = await series().adopt(rel, true); if (!o.error) { const w = ctx.winOf(e.sender); if (w) ctx.docOf(w).series = o.rel; series().changed(); } return o; } catch (err) { return { error: err.message }; } });
  ipcMain.handle('lib:folders', () => { const r = root(); return r ? folders(r) : []; });
  ipcMain.handle('lib:move', (e, rel, destRel) => {
    const r = root(), from = r && rel && resolveInside(r, rel), dest = r && resolveInside(r, destRel || ''); if (!from || !dest || same(from, r)) return { error: 'Cannot move that.' };
    try {
      if (path.dirname(from) === dest) return { ok: true };
      if (fs.statSync(from).isDirectory() && (dest === from || dest.startsWith(from + path.sep))) return { error: 'A folder cannot be moved into itself.' };
      const o = moveEntry(from, dest); if (o.ok) { series().moved(from, o.to); series().changed(); } return o;
    } catch (err) { return { error: err.message }; }
  });
  // the ship in the window goes into the library folder that is open (the file is named after the ship; nothing is overwritten)
  ipcMain.handle('lib:save-here', async (e, rel) => saveHere(ctx.winOf(e.sender), rel));

  ipcMain.handle('lib:style-set', (e, rel, style, imageData) => {              // imageData: a data URL to keep as the icon, null to remove the picture, undefined to leave it as it is
    const r = root(), dir = r && rel && resolveInside(r, rel); if (!dir) return { error: 'Not a folder of the library.' };
    try {
      const st = cleanStyle(style), had = (() => { try { return !!cleanStyle(JSON.parse(fs.readFileSync(path.join(dir, STYLE_FILE), 'utf8'))).image; } catch (err) { return false; } })();
      let image = had;
      if (imageData === null) image = false;
      else if (typeof imageData === 'string') { if (!IMAGE_OK.test(imageData) || imageData.length > 600000) return { error: 'That picture cannot be used.' }; fs.writeFileSync(path.join(dir, STYLE_ICON), Buffer.from(imageData.split(',')[1], 'base64')); image = true; }
      if (!image) fs.rmSync(path.join(dir, STYLE_ICON), { force: true });
      const out = cleanStyle({ ...st, image }); if (!out.color && !out.icon && !out.image) fs.rmSync(path.join(dir, STYLE_FILE), { force: true });
      else fs.writeFileSync(path.join(dir, STYLE_FILE), JSON.stringify(out));
      return { ok: true };
    } catch (err) { return { error: err.message }; }
  });
  ipcMain.handle('lib:style-default', (e, style) => { S().defaultStyle = cleanStyle({ ...style, image: false }); ctx.saveSettings(); return { ok: true }; });
  ipcMain.handle('lib:pick-icon', async e => {                                  // a picture for a folder: cut to a square and made small
    const r = await dialog.showOpenDialog(ctx.winOf(e.sender) || undefined, { title: 'Choose a picture for the folder', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    try {
      if (fs.statSync(r.filePaths[0]).size > 12 * 1024 * 1024) return { error: 'That picture is too big (over 12 MB).' };
      let img = nativeImage.createFromPath(r.filePaths[0]); const sz = img.getSize(); if (!sz.width || !sz.height) return { error: 'That file is not a picture the program can read.' };
      const s = Math.min(sz.width, sz.height); img = img.crop({ x: Math.floor((sz.width - s) / 2), y: Math.floor((sz.height - s) / 2), width: s, height: s }).resize({ width: 128, height: 128, quality: 'best' });
      return { data: 'data:image/png;base64,' + img.toPNG().toString('base64') };
    } catch (err) { return { error: 'Could not read the picture.' }; }
  });

  ipcMain.handle('lib:export-choose', async e => {
    const r = await dialog.showOpenDialog(ctx.winOf(e.sender) || undefined, { title: 'Where should the exported files go?', defaultPath: S().exportDir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null; S().exportDir = r.filePaths[0]; ctx.saveSettings(); return r.filePaths[0];
  });
  ipcMain.handle('lib:export-run', (e, rel, opts) => exportFolder(ctx.winOf(e.sender), rel, opts));
  ipcMain.on('lib:reveal-path', (e, p) => { if (typeof p === 'string' && p && S().exportDir && path.resolve(p).startsWith(path.resolve(S().exportDir))) shell.openPath(p); });
}

async function saveHere(win, rel) {
  const r = ensureRoot(); if (!win || !r) { if (win) ctx.toast(win, 'Choose the ship folder first (File → Choose ship folder…)'); return { error: 'No library folder.' }; }
  const dir = rel === null || rel === undefined ? cwd() : resolveInside(r, rel); if (!dir) return { error: 'That folder is outside the library.' };
  const ok = await ctx.requestSave(win, { mode: 'library', dir });
  if (ok) for (const w of ctx.wins) ctx.run(w, 'window.dispatchEvent(new Event("library-refresh"))');
  return { ok };
}

/* ---------- exporting a whole folder ---------- */
const FORMATS = ['mod', 'code', 'obj', 'fbx', 'png'];
let exporting = false;
async function exportFolder(win, rel, opts) {
  const r = root(), base = r && resolveInside(r, rel || ''), out = opts && typeof opts.out === 'string' ? opts.out : null;
  if (!base) return { error: 'No library folder.' }; if (!out || !fs.existsSync(out)) return { error: 'Choose where the files should go.' };
  const formats = (opts.formats || []).filter(f => FORMATS.includes(f)); if (!formats.length) return { error: 'Choose at least one format.' };
  if (exporting) return { error: 'An export is running already.' };
  exporting = true;
  try {
    const files = [];
    const walk = (dir, depth) => {
      let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      for (const d of names) { if (d.name.startsWith('.')) continue; const full = path.join(dir, d.name); if (d.isDirectory()) { if (opts.deep && depth < 8) walk(full, depth + 1); } else if (OPENABLE.test(d.name)) files.push(full); }
    };
    walk(base, 0);
    let done = 0, failed = [], written = 0;
    for (const f of files) {
      const relDir = path.relative(base, path.dirname(f)), target = path.join(out, relDir); let size = 0;
      try { size = fs.statSync(f).size; } catch (e) {}
      const res = size > MAX_FILE ? { error: 'too big' } : await inThumbs(async () => {
        const text = fs.readFileSync(f, 'utf8'), win2 = await thumbWindow();
        return Promise.race([win2.webContents.executeJavaScript(`window.exportShip(${JSON.stringify(text)}, ${JSON.stringify(formats)}, ${JSON.stringify(stemOf(path.basename(f)))})`), new Promise(rs => setTimeout(() => rs({ error: 'timeout' }), 20000))]);
      });
      if (!res || res.error || !res.files) failed.push(path.relative(base, f)); else {
        try {
          fs.mkdirSync(target, { recursive: true }); const stem = stemOf(path.basename(f));
          for (const x of res.files) { fs.writeFileSync(uniquePath(target, stem + x.suffix), Buffer.from(x.b64, 'base64')); written++; }
        } catch (err) { failed.push(path.relative(base, f)); }
      }
      done++; if (win && !win.isDestroyed()) win.webContents.send('lib:export-progress', { done, total: files.length });
    }
    return { ok: true, total: files.length, written, failed, out };
  } finally { exporting = false; }
}

module.exports = { root, ensureRoot, inThumbs, within, thumbFor, init, cwd, choose, saveHere, closeThumbs, list, search };
