// Starblast Ship Studio, desktop edition: the web Studio (app/) in its own window.
// It runs from local files, so it works without the internet (only Find ship needs it).
const { app, BrowserWindow, Menu, protocol, net, shell, dialog, session, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { ipcMain } = require('electron');
const crypto = require('crypto');
const { cleanStyle, resolveAppPath, resolveInside, safeFolderName, sortEntries, uniquePath, usableBounds, fileFromArgv, pushRecent, OPENABLE } = require('./lib.js');

const APP_DIR = path.join(__dirname, 'app');
const THUMB_DIR = path.join(__dirname, 'thumb');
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

/* ---------- small settings file: window size, last save folder ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = {};
const loadSettings = () => { try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {}; } catch (e) { settings = {}; } };
const saveSettings = () => { try { fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch (e) {} };

/* ---------- windows ---------- */
let main = null;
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

function createWindow() {
  const b = usableBounds(settings.bounds, screen.getAllDisplays().map(d => d.workArea));
  main = new BrowserWindow({
    width: 1440, height: 900, minWidth: 700, minHeight: 500, ...(b || {}),
    show: false, autoHideMenuBar: true, backgroundColor: '#0e1014', title: 'Starblast Ship Studio',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  if (settings.maximized) main.maximize();
  main.once('ready-to-show', () => main.show());
  main.on('close', () => { settings.maximized = main.isMaximized(); if (!main.isMaximized() && !main.isMinimized()) settings.bounds = main.getBounds(); saveSettings(); });
  main.on('closed', () => { main = null; if (thumbWin) thumbWin.destroy(); });
  guard(main);
  main.webContents.on('page-title-updated', e => e.preventDefault());       // keep one fixed title
  main.loadURL(HOME);
  const f = fileFromArgv(process.argv);                                     // started with a ship file (Open with ...)
  if (f) main.webContents.once('did-finish-load', () => setTimeout(() => openPath(f), 600));
}

/* ---------- saving: the page "downloads" files; show a real Save dialog instead ---------- */
// One export can make several files at once (OBJ + MTL + PNG). The first one asks where to save; the others go to the same folder.
let batch = null;                                                           // { dir: Promise<string|null>, at: ms }
function hookDownloads(ses) {
  ses.on('will-download', (event, item) => {
    const name = item.getFilename() || 'ship.txt', started = Date.now();
    const tmp = path.join(app.getPath('temp'), `ship-studio-${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`);
    item.setSavePath(tmp);
    item.once('done', async (e, state) => {
      try {
        if (state !== 'completed') return;
        const win = BrowserWindow.getFocusedWindow() || main;
        let target;
        if (batch && started - batch.at < 1500) {
          const dir = await batch.dir; if (!dir) return;                    // the first file was cancelled: so are the rest
          target = uniquePath(dir, name);
        } else {
          const first = dialog.showSaveDialog(win, { title: 'Save', defaultPath: path.join(libraryCwdOrNull() || settings.saveDir || app.getPath('documents'), name) });
          batch = { at: started, dir: first.then(r => (r.canceled || !r.filePath ? null : path.dirname(r.filePath))) };
          const r = await first; if (r.canceled || !r.filePath) return;
          target = r.filePath; settings.saveDir = path.dirname(target); saveSettings();
        }
        fs.copyFileSync(tmp, target);
      } catch (err) { dialog.showErrorBox('Could not save the file', String(err && err.message || err)); }
      finally { fs.rm(tmp, { force: true }, () => {}); }
    });
  });
}

/* ---------- menu ---------- */
function openGuide() {
  const w = new BrowserWindow({ width: 1000, height: 800, autoHideMenuBar: true, backgroundColor: '#0e1014', title: 'Guide · Starblast Ship Studio', webPreferences: { sandbox: true, contextIsolation: true } });
  guard(w); w.loadURL(`${SCHEME}://app/guide.html`);
}
function buildMenu() {
  // Only a few entries and no Edit menu: the Studio has its own Ctrl+Z, Ctrl+R, Ctrl+D ... and menu accelerators would take them away.
  const recent = (settings.recent || []).filter(f => fs.existsSync(f));
  const tpl = [
    { label: 'File', submenu: [
      { label: 'Open file…', accelerator: 'CommandOrControl+O', click: () => openDialog() },
      { label: 'Open recent', enabled: recent.length > 0, submenu: [
        ...recent.map(f => ({ label: path.basename(f), sublabel: path.dirname(f), click: () => openPath(f) })),
        { type: 'separator' }, { label: 'Clear the list', click: () => { settings.recent = []; saveSettings(); buildMenu(); } },
      ] },
      { label: 'Ship library…', accelerator: 'CommandOrControl+L', click: () => run("document.getElementById('libBtn').click()") },
      { label: 'Choose ship folder…', click: () => chooseLibrary() },
      { label: 'Find ship…', accelerator: 'CommandOrControl+K', click: () => run("document.getElementById('findShipBtn').click()") },
      { type: 'separator' },
      { role: 'quit', label: 'Exit' },
    ] },
    { label: 'View', submenu: [
      { label: 'Reload', accelerator: 'F5', click: () => main && main.webContents.reload() },
      { role: 'togglefullscreen' },
      { type: 'separator' },
      { label: 'Zoom in', accelerator: 'CommandOrControl+Plus', click: () => zoom(+0.5) },
      { label: 'Zoom out', accelerator: 'CommandOrControl+-', click: () => zoom(-0.5) },
      { label: 'Actual size', accelerator: 'CommandOrControl+0', click: () => main && main.webContents.setZoomLevel(0) },
      { type: 'separator' },
      { label: 'Graphics', submenu: [
        { label: 'Graphics information…', click: showGraphics },
        { type: 'separator' },
        { label: 'Use the graphics card (hardware acceleration)', type: 'checkbox', checked: settings.hardwareAcceleration !== false, click: m => setGraphics({ hardwareAcceleration: m.checked }) },
        { label: 'Prefer the stronger graphics card (laptops)', type: 'checkbox', checked: settings.highPerformanceGpu !== false, enabled: settings.hardwareAcceleration !== false, click: m => setGraphics({ highPerformanceGpu: m.checked }) },
      ] },
      ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools' }]),
    ] },
    { label: 'Help', submenu: [
      { label: 'Guide', accelerator: 'F1', click: openGuide },
      { type: 'separator' },
      { label: 'Check for updates…', click: () => checkUpdates(true) },
      { label: `About (version ${app.getVersion()})`, click: () => dialog.showMessageBox({ type: 'info', title: 'About', message: 'Starblast Ship Studio', detail: `Desktop edition, version ${app.getVersion()}.\nUnofficial Starblast.io tool.\n${webVersion()}` }) },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}
const run = code => { if (main) main.webContents.executeJavaScript(code).catch(() => {}); };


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
    '', `WebGL: ${webgl}`, `Hardware acceleration setting: ${settings.hardwareAcceleration === false ? 'off' : 'on'}`, `Stronger graphics card preferred: ${settings.highPerformanceGpu === false ? 'no' : 'yes'}`,
    renderer ? `Renderer: ${renderer}` : '', ...(dev.length ? ['', 'Graphics devices:', ...dev.map(x => '  ' + x)] : []),
    ...(soft ? ['', 'What to try: update the graphics driver; make sure "Use the graphics card" is on (View → Graphics); on a laptop with two graphics chips, set this program to "High performance" in the Windows Graphics settings.'] : []),
  ].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n') };
}
async function showGraphics() { const r = await graphicsReport(); dialog.showMessageBox(main, { type: r.soft ? 'warning' : 'info', title: 'Graphics', message: 'Graphics', detail: r.text }); }
function setGraphics(change) {
  Object.assign(settings, change); saveSettings(); buildMenu();
  dialog.showMessageBox(main, { type: 'question', buttons: ['Restart now', 'Later'], defaultId: 0, message: 'The change is used after a restart.' }).then(r => { if (r.response === 0) { app.relaunch(); app.exit(0); } });
}
/* ---------- opening ship files ---------- */
const MAX_FILE = 5 * 1024 * 1024;
function addRecent(file) { settings.recent = pushRecent(settings.recent, file); saveSettings(); buildMenu(); }
function openPath(file) {                                                  // read a file and hand its text to the page
  try {
    if (fs.statSync(file).size > MAX_FILE) { dialog.showErrorBox('Could not open the file', 'It is too big for a ship file (over 5 MB).'); return; }
    const text = fs.readFileSync(file, 'utf8');
    addRecent(file);
    if (main) { main.webContents.send('open-text', { name: path.basename(file), text }); if (main.isMinimized()) main.restore(); main.focus(); }
  } catch (e) { dialog.showErrorBox('Could not open the file', String(e && e.message || e)); settings.recent = (settings.recent || []).filter(x => x !== file); saveSettings(); buildMenu(); }
}
async function openDialog() {
  const r = await dialog.showOpenDialog(main, { title: 'Open ship file', defaultPath: settings.openDir || settings.saveDir || app.getPath('documents'), properties: ['openFile'],
    filters: [{ name: 'Ship code', extensions: ['txt', 'js', 'json', 'coffee'] }, { name: 'All files', extensions: ['*'] }] });
  if (r.canceled || !r.filePaths[0]) return;
  settings.openDir = path.dirname(r.filePaths[0]); openPath(r.filePaths[0]);
}

/* ---------- the ship library: a folder of ship files; the folders inside it work like projects ---------- */
const libRoot = () => { const d = settings.libraryDir; try { return d && fs.statSync(d).isDirectory() ? d : null; } catch (e) { return null; } };
const libraryCwdOrNull = () => { const r = libRoot(); if (!r) return null; const d = resolveInside(r, settings.libraryRel || ''); try { return d && fs.statSync(d).isDirectory() ? d : r; } catch (e) { return r; } };
async function chooseLibrary() {
  const r = await dialog.showOpenDialog(main, { title: 'Choose the folder where you keep your ships', defaultPath: settings.libraryDir || app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return false;
  settings.libraryDir = r.filePaths[0]; settings.libraryRel = ''; saveSettings(); run('window.dispatchEvent(new Event("library-changed"))'); return true;
}
function listLibrary(rel) {
  const root = libRoot(); if (!root) return { root: null };
  const dir = resolveInside(root, rel || ''); if (!dir) return { root, error: 'That folder is outside the library.' };
  let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return { root, rel: rel || '', error: 'Could not read the folder: ' + e.message }; }
  const entries = [];
  for (const d of names) {
    if (d.name.startsWith('.')) continue;
    const full = path.join(dir, d.name);
    try {
      if (d.isDirectory()) {
        let ships = 0, folders = 0; try { for (const x of fs.readdirSync(full, { withFileTypes: true })) { if (x.name.startsWith('.')) continue; if (x.isDirectory()) folders++; else if (OPENABLE.test(x.name)) ships++; } } catch (e) {}
        entries.push({ type: 'dir', name: d.name, mtime: fs.statSync(full).mtimeMs, ships, folders, style: readStyle(full) });
      } else if (OPENABLE.test(d.name)) { const st = fs.statSync(full); if (st.isFile()) entries.push({ type: 'file', name: d.name, mtime: st.mtimeMs, size: st.size }); }
    } catch (e) {}
  }
  settings.libraryRel = rel || ''; saveSettings();
  return { root, rel: rel || '', name: path.basename(root), entries: sortEntries(entries, 'date'), defaultStyle: cleanStyle(settings.defaultStyle) };
}
// pictures: one hidden window draws them; the results are kept on disk until the file changes
let thumbWin = null, thumbReady = null, thumbQueue = Promise.resolve();
const THUMB_VERSION = 1;
function thumbWindow() {
  if (thumbReady) return thumbReady;
  thumbWin = new BrowserWindow({ show: false, width: 300, height: 200, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  thumbWin.on('closed', () => { thumbWin = null; thumbReady = null; });
  thumbReady = thumbWin.loadURL(`${SCHEME}://thumb/thumb.html`).then(() => thumbWin);
  return thumbReady;
}
function thumbFor(file, st) {
  const dir = path.join(app.getPath('userData'), 'thumbs'), key = crypto.createHash('sha1').update(`${THUMB_VERSION}|${file}|${st.mtimeMs}|${st.size}`).digest('hex'), cache = path.join(dir, key + '.png');
  try { return Promise.resolve('data:image/png;base64,' + fs.readFileSync(cache).toString('base64')); } catch (e) {}
  const job = thumbQueue.then(async () => {
    const text = fs.readFileSync(file, 'utf8'), win = await thumbWindow();
    const url = await Promise.race([win.webContents.executeJavaScript(`window.renderThumb(${JSON.stringify(text)})`), new Promise(r => setTimeout(() => r(null), 8000))]);
    if (url) { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(cache, Buffer.from(url.split(',')[1], 'base64')); } catch (e) {} }
    return url;
  }).catch(() => null);
  thumbQueue = job.then(() => {}, () => {});
  return job;
}

// the look of a folder is kept in the folder itself (.shipfolder.json and .shipfolder-icon.png), so it stays with the folder when it is moved or shared
const STYLE_FILE = '.shipfolder.json', STYLE_ICON = '.shipfolder-icon.png';
function readStyle(dir) {
  let st = {};
  try { st = cleanStyle(JSON.parse(fs.readFileSync(path.join(dir, STYLE_FILE), 'utf8'))); } catch (e) { return {}; }
  if (st.image) { try { st.image = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, STYLE_ICON)).toString('base64'); } catch (e) { delete st.image; } }
  return st;
}
const IMAGE_OK = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
ipcMain.handle('lib:style-set', (e, rel, style, imageData) => {          // imageData: a data URL to keep as the icon, null to remove the picture, undefined to leave it as it is
  const root = libRoot(), dir = root && rel && resolveInside(root, rel); if (!dir) return { error: 'Not a folder of the library.' };
  try {
    const st = cleanStyle(style), had = (() => { try { return !!cleanStyle(JSON.parse(fs.readFileSync(path.join(dir, STYLE_FILE), 'utf8'))).image; } catch (err) { return false; } })();
    let image = had;
    if (imageData === null) image = false;
    else if (typeof imageData === 'string') { if (!IMAGE_OK.test(imageData) || imageData.length > 600000) return { error: 'That picture cannot be used.' }; fs.writeFileSync(path.join(dir, STYLE_ICON), Buffer.from(imageData.split(',')[1], 'base64')); image = true; }
    if (!image) fs.rmSync(path.join(dir, STYLE_ICON), { force: true }); st.image = image || undefined;
    const out = cleanStyle({ ...st, image: image }); if (!out.color && !out.icon && !out.image) fs.rmSync(path.join(dir, STYLE_FILE), { force: true });
    else fs.writeFileSync(path.join(dir, STYLE_FILE), JSON.stringify(out));
    return { ok: true };
  } catch (err) { return { error: err.message }; }
});
ipcMain.handle('lib:style-default', (e, style) => { settings.defaultStyle = cleanStyle({ ...style, image: false }); saveSettings(); return { ok: true }; });
ipcMain.handle('lib:pick-icon', async () => {                              // a picture for a folder: cut to a square and made small
  const r = await dialog.showOpenDialog(main, { title: 'Choose a picture for the folder', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  try {
    if (fs.statSync(r.filePaths[0]).size > 12 * 1024 * 1024) return { error: 'That picture is too big (over 12 MB).' };
    let img = nativeImage.createFromPath(r.filePaths[0]); const sz = img.getSize(); if (!sz.width || !sz.height) return { error: 'That file is not a picture the program can read.' };
    const s = Math.min(sz.width, sz.height); img = img.crop({ x: Math.floor((sz.width - s) / 2), y: Math.floor((sz.height - s) / 2), width: s, height: s }).resize({ width: 128, height: 128, quality: 'best' });
    return { data: 'data:image/png;base64,' + img.toPNG().toString('base64') };
  } catch (err) { return { error: 'Could not read the picture.' }; }
});
ipcMain.handle('lib:list', (e, rel) => listLibrary(typeof rel === 'string' ? rel : ''));
ipcMain.handle('lib:choose', () => chooseLibrary());
ipcMain.handle('lib:thumb', async (e, rel) => {
  const root = libRoot(), file = root && resolveInside(root, rel); if (!file || !OPENABLE.test(file)) return null;
  try { const st = fs.statSync(file); if (!st.isFile() || st.size > MAX_FILE) return null; return await thumbFor(file, st); } catch (err) { return null; }
});
ipcMain.handle('lib:open', (e, rel) => { const root = libRoot(), file = root && resolveInside(root, rel); if (file && OPENABLE.test(file)) { openPath(file); return true; } return false; });
ipcMain.handle('lib:mkdir', (e, rel, name) => {
  const root = libRoot(), base = root && resolveInside(root, rel), n = safeFolderName(name); if (!base) return { error: 'No library folder.' };
  if (!n) return { error: 'Use a plain name (no / \\ : * ? " < > |).' };
  const dir = path.join(base, n); try { if (fs.existsSync(dir)) return { error: 'That folder exists already.' }; fs.mkdirSync(dir); return { ok: true }; } catch (err) { return { error: err.message }; }
});
ipcMain.on('lib:reveal', (e, rel) => { const root = libRoot(), dir = root && resolveInside(root, rel || ''); if (dir) shell.openPath(dir); });
ipcMain.on('open-dialog', () => openDialog());
ipcMain.on('recent-add', (e, file) => { if (typeof file === 'string' && OPENABLE.test(file) && fs.existsSync(file)) addRecent(file); });
const zoom = d => { if (main) main.webContents.setZoomLevel(Math.max(-3, Math.min(5, main.webContents.getZoomLevel() + d))); };
const webVersion = () => { try { return fs.readFileSync(path.join(APP_DIR, 'WEB-VERSION.txt'), 'utf8').trim(); } catch (e) { return ''; } };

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
app.on('second-instance', (e, argv) => { const f = fileFromArgv(argv); if (f) openPath(f); else if (main) { if (main.isMinimized()) main.restore(); main.focus(); } });
app.whenReady().then(() => {
  loadSettings();
  protocol.handle(SCHEME, req => {                                           // studio://app/... is the Studio; studio://thumb/... is the hidden page that draws ship pictures
    const u = new URL(req.url), root = u.hostname === 'thumb' ? THUMB_DIR : u.hostname === 'app' ? APP_DIR : null;
    const file = root && resolveAppPath(root, u.pathname);
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  const OK = new Set(['pointerLock', 'clipboard-sanitized-write', 'fullscreen']);                // what the Studio uses; everything else (camera, location ...) is refused
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(OK.has(perm)));
  hookDownloads(session.defaultSession);
  buildMenu(); createWindow();
  setTimeout(() => checkUpdates(false), 4000);
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
