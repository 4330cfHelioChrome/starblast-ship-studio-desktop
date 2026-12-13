// The Settings window: the keys of the program (can be changed), the offline copies of ships, the ship folder.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const ctx = require('./ctx.js');
const { ACTIONS, accelFromEvent, normalizeAccel, resolveShortcuts, STUDIO_KEYS } = require('./lib.js');

let win = null;
function open() {
  if (win && !win.isDestroyed()) { win.focus(); return; }
  win = new BrowserWindow({ width: 780, height: 740, minWidth: 560, minHeight: 420, autoHideMenuBar: true, backgroundColor: '#0e1014', title: 'Settings — Starblast Ship Studio', icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'settings-preload.js') } });
  win.removeMenu(); win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadURL('studio://ui/settings.html');
}
function state() {
  const r = resolveShortcuts(ctx.settings.shortcuts), cache = require('./cache.js').info();
  return {
    actions: ACTIONS.map(a => ({ id: a.id, label: a.label, group: a.group, def: a.def, key: r.keys[a.id], custom: r.keys[a.id] !== a.def })),
    version: app.getVersion(), studioKeys: [...STUDIO_KEYS], offline: { enabled: ctx.settings.offlineCache !== false, ...cache }, libraryDir: ctx.settings.libraryDir || '',
  };
}
function init() {
  ipcMain.handle('settings:state', () => state());
  ipcMain.handle('settings:canon', (e, ev) => accelFromEvent(ev || {}));
  ipcMain.handle('settings:set-key', (e, id, accel) => {
    const a = ACTIONS.find(x => x.id === id); if (!a) return { error: 'Unknown action.' };
    const k = accel === '' ? '' : normalizeAccel(accel); if (k === null) return { error: 'That is not a usable key.' };
    if (k) {
      const r = resolveShortcuts({ ...(ctx.settings.shortcuts || {}), [id]: k }), other = [...r.byKey].find(([key, who]) => key === k && who !== id);
      const owner = ACTIONS.find(x => x.id !== id && r.keys[x.id] === k); if (owner) return { error: `"${k}" is already used by "${owner.label}". Change or turn off that one first.` };
      void other;
    }
    const sh = { ...(ctx.settings.shortcuts || {}) }; if (k === a.def) delete sh[id]; else sh[id] = k; ctx.settings.shortcuts = sh; ctx.saveSettings(); ctx.buildMenu();
    return { ok: true, warning: k && STUDIO_KEYS.has(k) ? `The Studio itself uses ${k} for a tool; while this key is set here, the tool does not get it.` : '', state: state() };
  });
  ipcMain.handle('settings:reset-key', (e, id) => { const sh = { ...(ctx.settings.shortcuts || {}) }; delete sh[id]; ctx.settings.shortcuts = sh; ctx.saveSettings(); ctx.buildMenu(); return state(); });
  ipcMain.handle('settings:reset-all', () => { ctx.settings.shortcuts = {}; ctx.saveSettings(); ctx.buildMenu(); return state(); });
  ipcMain.handle('settings:offline', (e, on) => { ctx.settings.offlineCache = !!on; ctx.saveSettings(); return state(); });
  ipcMain.handle('settings:clear-cache', () => { require('./cache.js').clear(); return state(); });
  ipcMain.handle('settings:choose-library', async () => { await require('./library.js').choose(win); return state(); });
}
module.exports = { init, open };
