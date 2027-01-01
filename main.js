// Starblast Ship Studio, desktop edition: the web Studio (app/) in its own window.
// It runs from local files, so it works without the internet (only Find ship needs it, and it keeps a copy of what it read).
const { app, BrowserWindow, Menu, protocol, net, shell, dialog, session, screen, clipboard, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const ctx = require('./ctx.js');
const { resolveAppPath, uniquePath, usableBounds, fileFromArgv, pushRecent, OPENABLE, ACTIONS, accelFromEvent, resolveShortcuts, toMenuAccel } = require('./lib.js');

const APP_DIR = path.join(__dirname, 'app');
const THUMB_DIR = path.join(__dirname, 'thumb');
const UI_DIR = path.join(__dirname, 'ui');
const SCHEME = 'studio';
const HOME = `${SCHEME}://app/index.html`;

// the studio:// address gets its own origin, so storage (autosave, reference pictures) and fetch work like on a website
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

if (process.env.ELECTRON_USER_DATA) app.setPath('userData', process.env.ELECTRON_USER_DATA);   // for tests

/* ---------- graphics: the 3D view should be drawn by the graphics card ---------- */
// These have to be decided before the program is ready, so the settings file is read here already.
(() => {
  let st = {}; try { st = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')) || {}; } catch (e) {}
  if (st.hardwareAcceleration === false) app.disableHardwareAcceleration();                 // only if the user turned it off (for broken drivers)
  else if (st.highPerformanceGpu !== false) app.commandLine.appendSwitch('force_high_performance_gpu');   // laptops with two graphics chips: use the strong one, not the one inside the processor
})();

if (!process.env.ELECTRON_USER_DATA && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

/* ---------- settings file ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
ctx.settings = {};
const loadSettings = () => { try { ctx.settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {}; } catch (e) { ctx.settings = {}; } };
ctx.saveSettings = () => { try { fs.writeFileSync(settingsFile(), JSON.stringify(ctx.settings)); } catch (e) {} };
const S = () => ctx.settings;

/* ---------- windows ---------- */
let lastFocused = null;
const isStudio = win => !!win && ctx.wins.has(win);
ctx.focused = () => { const f = BrowserWindow.getFocusedWindow(); if (isStudio(f)) return f; if (isStudio(lastFocused)) return lastFocused; return [...ctx.wins][0] || null; };
ctx.winOf = sender => { for (const w of ctx.wins) if (w.webContents === sender) return w; return null; };
ctx.run = (win, code, gesture) => { if (win && !win.isDestroyed()) win.webContents.executeJavaScript(code, !!gesture).catch(() => {}); };
ctx.toast = (win, text) => { if (win && !win.isDestroyed()) win.webContents.send('toast', text); };
const docOf = win => { let d = ctx.docs.get(win.webContents.id); if (!d) { d = { file: null, inPlace: false, dirty: false }; ctx.docs.set(win.webContents.id, d); } return d; };

function guard(win) {                                                       // a window may only show the Studio's own pages; anything else opens in the browser
  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${SCHEME}://app/`)) return { action: 'allow', overrideBrowserWindowOptions: { width: 1000, height: 800, autoHideMenuBar: true, backgroundColor: '#0e1014', webPreferences: { sandbox: true, contextIsolation: true } } };
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(`${SCHEME}://app/`)) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });
  wc.on('did-create-window', child => guard(child));
}

function titleOf(win) { const d = docOf(win); return `${d.dirty ? '• ' : ''}${d.file ? path.basename(d.file) : 'Untitled'} — Starblast Ship Studio`; }
ctx.docOf = docOf; ctx.refreshTitle = win => refreshTitle(win); ctx.createWindow = o => createWindow(o);
ctx.front = win => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
function refreshTitle(win) {
  if (!win || win.isDestroyed()) return; win.setTitle(titleOf(win));
  const d = docOf(win); if (d.told !== d.file) { d.told = d.file; win.webContents.send('series:changed'); }           // another file: the Series window marks the ship that is open
}

function createWindow(opts = {}) {
  const first = ctx.wins.size === 0;
  const b = usableBounds(S().bounds, screen.getAllDisplays().map(d => d.workArea));
  const at = opts.from && !opts.from.isDestroyed() ? opts.from.getBounds() : null;                                // a new window opens a little lower and to the right of the one in front
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 700, minHeight: 500, ...(b || {}), ...(at ? { x: at.x + 32, y: at.y + 32, width: at.width, height: at.height } : {}),
    show: false, autoHideMenuBar: true, backgroundColor: '#0e1014', title: 'Untitled — Starblast Ship Studio',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  ctx.wins.add(win); lastFocused = win;
  if (first && S().maximized) win.maximize();
  win.once('ready-to-show', () => (opts.quiet ? win.showInactive() : win.show()));
  win.on('focus', () => { lastFocused = win; });
  win.on('close', () => { if (ctx.wins.size === 1) { S().maximized = win.isMaximized(); if (!win.isMaximized() && !win.isMinimized()) S().bounds = win.getBounds(); ctx.saveSettings(); } });
  const id = win.webContents.id;
  win.on('closed', () => { const d = ctx.docs.get(id); if (d && d.ai && d.file) require('./link.js').closed.add(d.file); ctx.wins.delete(win); ctx.docs.delete(id); autoClear(id); if (lastFocused === win) lastFocused = null; if (!ctx.wins.size) require('./library.js').closeThumbs(); });
  guard(win);
  win.webContents.on('page-title-updated', e => e.preventDefault());       // the title is made here: file name + a dot when there are unsaved changes
  // closing or reloading with changes that were not saved: the page asks (Electron needs this handler, or the window just would not close)
  win.webContents.on('will-prevent-unload', e => {
    const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Close without saving', 'Cancel'], defaultId: 1, cancelId: 1, message: 'This ship has changes that are not saved.', detail: 'Press Cancel and save it first (Ctrl+S), or close it without saving.' });
    if (r === 0) e.preventDefault();
  });
  // the program's own keys are handled before the page sees them (so they win over the Studio's own keys, and can be changed in Settings)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    const a = accelFromEvent({ code: input.code, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta });
    const id = a && shortcuts().byKey.get(a); if (id && ACTION_FN[id]) { e.preventDefault(); ACTION_FN[id](win); }
  });
  win.loadURL(HOME);
  if (opts.open) win.webContents.once('did-finish-load', () => setTimeout(() => sendOpen(win, opts.open), 700));
  refreshTitle(win);
  buildMenu();
  return win;
}

/* ---------- the document of a window: its file, and whether it has unsaved changes ---------- */
ipcMain.on('doc:dirty', (e, dirty) => { const w = ctx.winOf(e.sender); if (!w) return; docOf(w).dirty = !!dirty; docOf(w).ready = true; refreshTitle(w); if (!dirty) autoClear(e.sender.id); });
ipcMain.on('app-version', e => { e.returnValue = app.getVersion(); });

/* ---------- autosave: unsaved work is kept in a recovery file; it goes away when the ship is saved or the window is closed on purpose ---------- */
const autoDir = () => path.join(app.getPath('userData'), 'autosave');
function autoPut(id, text) { try { fs.mkdirSync(autoDir(), { recursive: true }); fs.writeFileSync(path.join(autoDir(), `w${id}.json`), JSON.stringify({ text, t: Date.now() })); } catch (e) {} }
function autoClear(id) { try { fs.unlinkSync(path.join(autoDir(), `w${id}.json`)); } catch (e) {} }
function autoTake() {                                                         // what a crash or power cut left behind (and remove it)
  const out = [];
  try { for (const n of fs.readdirSync(autoDir())) { if (!/^w\d+\.json$/.test(n)) continue; const f = path.join(autoDir(), n); try { const o = JSON.parse(fs.readFileSync(f, 'utf8')); if (o && typeof o.text === 'string' && o.text.trim()) out.push(o); } catch (e) {} try { fs.unlinkSync(f); } catch (e) {} } } catch (e) {}
  return out.sort((a, b) => a.t - b.t);
}
ipcMain.on('autosave:put', (e, text) => { if (typeof text === 'string' && text.length < MAX_FILE_AUTO) autoPut(e.sender.id, text); });
const MAX_FILE_AUTO = 5 * 1024 * 1024;
ipcMain.on('doc:opened', (e, same) => { const w = ctx.winOf(e.sender); if (!w) return; const d = docOf(w); d.inPlace = !!same && !!d.file; refreshTitle(w); if (d.file && !same) ctx.toast(w, 'This file was converted to ship editor code: Save asks where to put it.'); });
ipcMain.on('ai:connect', e => { const w = ctx.winOf(e.sender); if (w) require('./mcp.js').connect(w); });
ipcMain.on('doc:new', e => { const w = ctx.winOf(e.sender); if (!w) return; const d = docOf(w); d.file = null; d.inPlace = false; d.ai = false; refreshTitle(w); });

const MAX_FILE = 5 * 1024 * 1024;
function addRecent(file) { S().recent = pushRecent(S().recent, file); ctx.saveSettings(); buildMenu(); }
function sendOpen(win, o) { if (win && !win.isDestroyed()) { const d = docOf(win); d.file = o.file || null; d.inPlace = false; d.ai = false; refreshTitle(win); win.webContents.send('open-text', { text: o.text, file: o.file || null }); if (win.isMinimized()) win.restore(); win.focus(); } }
// Something is going to replace the ship in `win`. If it has unsaved changes, ask what to do. -> a window to put it in, or null (cancelled)
function windowForOpen(win) {
  if (!win) return createWindow();
  if (!docOf(win).dirty) return win;
  const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Open in a new window', 'Replace this ship', 'Cancel'], defaultId: 0, cancelId: 2, message: 'This ship has changes that are not saved.', detail: 'Open the other ship in a new window, or replace this one (the changes are lost).' });
  if (r === 2) return null;
  return r === 0 ? 'new' : win;
}
function openText(text, file, win) {
  const base = win || ctx.focused(); if (!base) { createWindow({ open: { text, file } }); return; }
  const w = windowForOpen(base); if (!w) return;
  if (w === 'new') createWindow({ from: base, open: { text, file } }); else sendOpen(w, { text, file });
}
ctx.openFile = (file, win) => {
  try {
    if (fs.statSync(file).size > MAX_FILE) { dialog.showErrorBox('Could not open the file', 'It is too big for a ship file (over 5 MB).'); return; }
    const text = fs.readFileSync(file, 'utf8'); addRecent(file); openText(text, file, win);
  } catch (e) { dialog.showErrorBox('Could not open the file', String(e && e.message || e)); S().recent = (S().recent || []).filter(x => x !== file); ctx.saveSettings(); buildMenu(); }
};
async function openDialog(win) {
  const r = await dialog.showOpenDialog(win || undefined, { title: 'Open ship file', defaultPath: S().openDir || S().saveDir || app.getPath('documents'), properties: ['openFile'],
    filters: [{ name: 'Ship code', extensions: ['txt', 'js', 'json', 'coffee', 'ship'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return;
  S().openDir = path.dirname(r.filePaths[0]); ctx.openFile(r.filePaths[0], win);
}
ipcMain.on('open-dialog', e => openDialog(ctx.winOf(e.sender)));
ipcMain.on('open-settings', () => require('./settings.js').open());
ipcMain.on('open-file', (e, file) => { if (typeof file === 'string' && OPENABLE.test(file) && fs.existsSync(file)) ctx.openFile(file, ctx.winOf(e.sender)); });
ipcMain.on('save-click', e => { const w = ctx.winOf(e.sender); if (w) ACTION_FN.save(w); });

/* ---------- saving ---------- */
// The page "downloads" a file when you press Save or Export. A download that follows our own press of Save (`pending`) becomes the ship file:
// written over the file the window works on, or put where the Save dialog says. Every other download (Export) gets a Save dialog.
const pending = new Map();                                                  // webContents id -> { mode, dir, at, resolve }
ctx.requestSave = (win, o = {}) => new Promise(resolve => {
  if (!win || win.isDestroyed()) return resolve(false);
  const id = win.webContents.id, old = pending.get(id); if (old) { clearTimeout(old.timer); old.resolve(false); }
  const p = { mode: o.mode || 'inplace', dir: o.dir || null, at: Date.now(), resolve };
  p.timer = setTimeout(() => { if (pending.get(id) === p) { pending.delete(id); resolve(false); } }, 5000); pending.set(id, p);
  win.webContents.executeJavaScript("document.documentElement.dataset.allowSave = '1'; document.getElementById('saveBtn').click();", true).catch(() => { clearTimeout(p.timer); pending.delete(id); resolve(false); });
});
async function saveAction(win, mode) {
  if (!win) return;
  const d = docOf(win);
  const ok = await ctx.requestSave(win, { mode: mode === 'inplace' && d.file && d.inPlace ? 'inplace' : 'as' });
  if (!ok) return;
}
let batch = null;                                                           // an export of several files: { dir: Promise<string|null>, at }
function hookDownloads(ses) {
  ses.on('will-download', (event, item, wc) => {
    const name = item.getFilename() || 'ship.txt', started = Date.now();
    const tmp = path.join(app.getPath('temp'), `ship-studio-${started}-${Math.random().toString(36).slice(2)}-${name}`);
    item.setSavePath(tmp);
    item.once('done', async (e, state) => {
      const win = ctx.winOf(wc) || ctx.focused(), p = wc && pending.get(wc.id);
      try {
        if (state !== 'completed') { if (p) { pending.delete(wc.id); clearTimeout(p.timer); p.resolve(false); } return; }
        if (p && /\.txt$/i.test(name) && started - p.at < 4500) { pending.delete(wc.id); clearTimeout(p.timer); p.resolve(await finishShipSave(win, p, tmp, name)); return; }
        let target;
        if (batch && started - batch.at < 1500) {
          const dir = await batch.dir; if (!dir) return;                    // the first file was cancelled: so are the rest
          target = uniquePath(dir, name);
        } else {
          const first = dialog.showSaveDialog(win || undefined, { title: 'Save', defaultPath: path.join(require('./library.js').cwd() || S().saveDir || app.getPath('documents'), name) });
          batch = { at: started, dir: first.then(r => (r.canceled || !r.filePath ? null : path.dirname(r.filePath))) };
          const r = await first; if (r.canceled || !r.filePath) return;
          target = r.filePath; S().saveDir = path.dirname(target); ctx.saveSettings();
        }
        fs.copyFileSync(tmp, target);
      } catch (err) { dialog.showErrorBox('Could not save the file', String(err && err.message || err)); if (p) p.resolve(false); }
      finally { fs.rm(tmp, { force: true }, () => {}); }
    });
  });
}
async function finishShipSave(win, p, tmp, name) {
  const d = docOf(win); let target;
  if (p.mode === 'inplace' && d.file) target = d.file;
  else if (p.mode === 'library' && p.dir) target = uniquePath(p.dir, name);
  else {
    const r = await dialog.showSaveDialog(win || undefined, { title: 'Save ship', defaultPath: d.file || path.join(require('./library.js').cwd() || S().saveDir || app.getPath('documents'), name), filters: [{ name: 'Ship editor code', extensions: ['txt'] }, { name: 'Ship file (.ship)', extensions: ['ship'] }] });
    if (r.canceled || !r.filePath) return false;
    target = r.filePath; S().saveDir = path.dirname(target); ctx.saveSettings();
  }
  fs.copyFileSync(tmp, target);
  d.file = target; d.inPlace = true; d.dirty = false; addRecent(target); refreshTitle(win);
  win.webContents.send('doc:saved', fs.readFileSync(target, 'utf8')); require('./series.js').changed();
  ctx.toast(win, 'Saved ' + path.basename(target));
  return true;
}

/* ---------- clipboard ---------- */
function copyCode(win) { ctx.run(win, "document.getElementById('codeCopy').click()", true); ctx.toast(win, 'Ship code copied'); }
function pasteCode(win) {
  const text = clipboard.readText();
  if (!text || !text.trim()) { ctx.toast(win, 'The clipboard has no text'); return; }
  openText(text, null, win);
}

/* ---------- the program's own keys ---------- */
const shortcuts = () => resolveShortcuts(S().shortcuts);
const zoom = (win, d) => { if (win) win.webContents.setZoomLevel(Math.max(-3, Math.min(5, win.webContents.getZoomLevel() + d))); };
function openGuide() {
  const w = new BrowserWindow({ width: 1000, height: 800, autoHideMenuBar: true, backgroundColor: '#0e1014', title: 'Guide · Starblast Ship Studio', webPreferences: { sandbox: true, contextIsolation: true } });
  guard(w); w.loadURL(`${SCHEME}://app/guide.html`);
}
const ACTION_FN = {
  newWindow: win => createWindow({ from: win }),
  open: win => openDialog(win),
  save: win => saveAction(win, 'inplace'),
  saveAs: win => saveAction(win, 'as'),
  saveToLibrary: win => require('./library.js').saveHere(win, null),
  library: win => ctx.run(win, "document.getElementById('libBtn').click()"),
  findShip: win => ctx.run(win, "document.getElementById('findShipBtn').click()"),
  copyCode, pasteCode,
  exportFolder: win => ctx.run(win, "window.dispatchEvent(new Event('library-export'))"),
  settings: () => require('./settings.js').open(),
  guide: openGuide,
  reload: win => win && win.webContents.reload(),
  fullscreen: win => win && win.setFullScreen(!win.isFullScreen()),
  zoomIn: win => zoom(win, +0.5), zoomOut: win => zoom(win, -0.5), zoomReset: win => win && win.webContents.setZoomLevel(0),
};
ctx.actions = ACTION_FN;

/* ---------- menu ---------- */
// Menu items only show the keys: the keys themselves are caught in before-input-event above (registerAccelerator: false).
function buildMenu() {
  const keys = shortcuts().keys, item = (id, label, extra) => ({ label: label || ACTIONS.find(a => a.id === id).label, accelerator: toMenuAccel(keys[id]) || undefined, registerAccelerator: false, click: () => ACTION_FN[id](ctx.focused()), ...(extra || {}) });
  const recent = (S().recent || []).filter(f => fs.existsSync(f));
  const tpl = [
    { label: 'File', submenu: [
      item('newWindow'), item('open'),
      { label: 'Open recent', enabled: recent.length > 0, submenu: [
        ...recent.map(f => ({ label: path.basename(f), sublabel: path.dirname(f), click: () => ctx.openFile(f, ctx.focused()) })),
        { type: 'separator' }, { label: 'Clear the list', click: () => { S().recent = []; ctx.saveSettings(); buildMenu(); } },
      ] },
      { type: 'separator' },
      item('save'), item('saveAs'), item('saveToLibrary'),
      { type: 'separator' },
      item('library', 'Ship library…'), { label: 'Choose ship folder…', click: () => require('./library.js').choose(ctx.focused()) }, item('findShip', 'Find ship…'),
      item('copyCode'), item('pasteCode'), item('exportFolder'),
      { type: 'separator' },
      item('settings', 'Settings…'),
      { role: 'quit', label: 'Exit' },
    ] },
    { label: 'View', submenu: [
      item('reload'), item('fullscreen'),
      { type: 'separator' },
      item('zoomIn'), item('zoomOut'), item('zoomReset'),
      { type: 'separator' },
      { label: 'Graphics', submenu: [
        { label: 'Graphics information…', click: showGraphics },
        { type: 'separator' },
        { label: 'Use the graphics card (hardware acceleration)', type: 'checkbox', checked: S().hardwareAcceleration !== false, click: m => setGraphics({ hardwareAcceleration: m.checked }) },
        { label: 'Prefer the stronger graphics card (laptops)', type: 'checkbox', checked: S().highPerformanceGpu !== false, enabled: S().hardwareAcceleration !== false, click: m => setGraphics({ highPerformanceGpu: m.checked }) },
      ] },
      ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools' }]),
    ] },
    { label: 'Help', submenu: [
      item('guide'),
      { type: 'separator' },
      { label: 'Build ships with an AI (MCP)…', click: () => require('./mcp.js').connect(ctx.focused()) },
      { label: 'Check for updates…', click: () => checkUpdates(true) },
      { label: `About (version ${app.getVersion()})`, click: () => dialog.showMessageBox({ type: 'info', title: 'About', message: 'Starblast Ship Studio', detail: `Desktop edition, version ${app.getVersion()}.\nUnofficial Starblast.io tool.\n${webVersion()}` }) },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}
ctx.buildMenu = buildMenu;
const webVersion = () => { try { return fs.readFileSync(path.join(APP_DIR, 'WEB-VERSION.txt'), 'utf8').trim(); } catch (e) { return ''; } };

/* ---------- graphics information and settings ---------- */
async function graphicsReport() {
  let gpu = {}, basic = {};
  try { gpu = app.getGPUFeatureStatus(); } catch (e) {}
  try { basic = await app.getGPUInfo('basic'); } catch (e) {}
  const dev = (basic.gpuDevice || []).map(d => `${d.vendorId ? '0x' + d.vendorId.toString(16) : ''} ${d.deviceString || ''}${d.active ? '  (in use)' : ''}`.trim()).filter(Boolean);
  const renderer = [basic.auxAttributes && basic.auxAttributes.glRenderer, basic.auxAttributes && basic.auxAttributes.glVersion].filter(Boolean).join(' · ');
  const webgl = gpu.webgl || 'unknown', soft = /software/.test(webgl) || /disabled/.test(webgl) || /swiftshader|llvmpipe|software/i.test(renderer);
  return { webgl, soft, text: [
    soft ? 'The 3D view is NOT drawn by the graphics card: it is drawn by the processor, which is slow.' : 'The 3D view is drawn by the graphics card.',
    '', `WebGL: ${webgl}`, `Hardware acceleration setting: ${S().hardwareAcceleration === false ? 'off' : 'on'}`, `Stronger graphics card preferred: ${S().highPerformanceGpu === false ? 'no' : 'yes'}`,
    renderer ? `Renderer: ${renderer}` : '', ...(dev.length ? ['', 'Graphics devices:', ...dev.map(x => '  ' + x)] : []),
    ...(soft ? ['', 'What to try: update the graphics driver; make sure "Use the graphics card" is on (View → Graphics); on a laptop with two graphics chips, set this program to "High performance" in the Windows Graphics settings.'] : []),
  ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n') };
}
async function showGraphics() { const r = await graphicsReport(); dialog.showMessageBox(ctx.focused() || undefined, { type: r.soft ? 'warning' : 'info', title: 'Graphics', message: 'Graphics', detail: r.text }); }
function setGraphics(change) {
  Object.assign(S(), change); ctx.saveSettings(); buildMenu();
  dialog.showMessageBox(ctx.focused() || undefined, { type: 'question', buttons: ['Restart now', 'Later'], defaultId: 0, message: 'The change is used after a restart.' }).then(r => { if (r.response === 0) { app.relaunch(); app.exit(0); } });
}

/* ---------- updates (only in the installed program; they come from the GitHub releases of this project) ---------- */
let updater = null;
function checkUpdates(manual) {
  if (!app.isPackaged) { if (manual) dialog.showMessageBox({ type: 'info', message: 'Updates are only checked in the installed program.' }); return; }
  try {
    if (!updater) {
      updater = require('electron-updater').autoUpdater;
      updater.autoDownload = true; updater.autoInstallOnAppQuit = true;
      updater.on('update-downloaded', info => dialog.showMessageBox({ type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, message: `Version ${info.version} is ready`, detail: 'It is also installed the next time you close the program.' }).then(r => { if (r.response === 0) updater.quitAndInstall(); }));
      updater.on('update-not-available', () => { if (updater._manual) dialog.showMessageBox({ type: 'info', message: 'You have the newest version.' }); });
      updater.on('error', err => { if (updater._manual) dialog.showMessageBox({ type: 'warning', message: 'Could not check for updates', detail: String(err && err.message || err) }); });
    }
    updater._manual = !!manual; updater.checkForUpdates().catch(() => {});
  } catch (e) { /* no update info in this build: ignore */ }
}

/* ---------- start ---------- */
app.on('second-instance', (e, argv) => { const f = fileFromArgv(argv), w = ctx.focused(); if (f) ctx.openFile(f, w); else if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.whenReady().then(() => {
  loadSettings();
  protocol.handle(SCHEME, req => {                                           // studio://app/ is the Studio; thumb/ draws ship pictures and exports; ui/ is the settings window
    const u = new URL(req.url), root = u.hostname === 'thumb' ? THUMB_DIR : u.hostname === 'app' ? APP_DIR : u.hostname === 'ui' ? UI_DIR : null;
    const file = root && resolveAppPath(root, u.pathname);
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  const OK = new Set(['pointerLock', 'clipboard-sanitized-write', 'fullscreen']);                // what the Studio uses; everything else (camera, location ...) is refused
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(OK.has(perm)));
  hookDownloads(session.defaultSession);
  require('./cache.js').init();
  require('./library.js').init();
  require('./series.js').init();
  require('./settings.js').init();
  if (!process.env.ELECTRON_USER_DATA || process.env.SHIP_STUDIO_LINK) { require('./link.js').init(); require('./mcp.js').init(); }      // ships that an AI builds with the MCP server are shown here
  buildMenu();
  const f = fileFromArgv(process.argv);                                     // started with a ship file (Open with ...)
  const rec = autoTake();
  const keep = rec.length && dialog.showMessageBoxSync({ type: 'question', buttons: ['Recover', 'Discard'], defaultId: 0, cancelId: 1, title: 'Recover unsaved work', message: rec.length === 1 ? 'The program closed with a ship that was not saved.' : `The program closed with ${rec.length} ships that were not saved.`, detail: 'Recover opens them again. Save them to keep them.' }) === 0;
  if (keep) for (const o of rec) { const w = createWindow({ open: { text: o.text, file: null } }); setTimeout(() => { if (ctx.wins.has(w) && !docOf(w).file) { autoPut(w.webContents.id, o.text); ctx.toast(w, 'Recovered. Save it to keep it.'); } }, 4000); }
  if (!keep || f) createWindow(f ? { open: (() => { try { return { text: fs.readFileSync(f, 'utf8'), file: f }; } catch (e) { return null; } })() } : {});
  if (f) addRecent(f);
  setTimeout(() => checkUpdates(false), 4000);
  app.on('activate', () => { if (!ctx.wins.size) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
