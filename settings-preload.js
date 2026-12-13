const { contextBridge, ipcRenderer } = require('electron');
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('desktop', {
  state: () => call('settings:state'),
  canon: e => call('settings:canon', { code: e.code, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, metaKey: e.metaKey }),
  setKey: (id, accel) => call('settings:set-key', id, accel),
  resetKey: id => call('settings:reset-key', id),
  resetAll: () => call('settings:reset-all'),
  setOffline: on => call('settings:offline', on),
  clearCache: () => call('settings:clear-cache'),
  chooseLibrary: () => call('settings:choose-library'),
});
