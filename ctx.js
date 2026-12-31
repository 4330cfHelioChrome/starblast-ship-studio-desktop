// What the parts of the program share (main.js fills it in; library.js, cache.js and settings.js use it).
module.exports = {
  settings: {},                // the settings file, as an object
  saveSettings() {},
  wins: new Set(),             // the Studio windows
  docs: new Map(),             // webContents id -> { file, inPlace, dirty }: the file a window is working on
  docOf() { return {}; },      // (win) -> that entry of `docs`
  refreshTitle() {},           // (win)
  createWindow() {},           // ({ from, open: { text, file }, quiet }) a new Studio window
  front() {},                  // (win) bring it to the front
  buildMenu() {},
  winOf() { return null; },    // (event.sender) -> the Studio window
  focused() { return null; },  // the Studio window the user works in
  run() {},                    // (win, code) run a line in the page
  toast() {},                  // (win, text) a short message at the bottom of the window
  openFile() {},               // (file, win) open a ship file (asks first if the window has unsaved changes)
  requestSave() { return Promise.resolve(false); },   // (win, { mode, dir }) press Save in the page and put the file where `mode` says
};
