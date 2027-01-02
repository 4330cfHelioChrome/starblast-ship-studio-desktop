// The way for the Studio's MCP server (the website's mcp/, with which an AI builds ships) to reach this program while it runs: a named pipe (Windows) or a socket file in the home folder.
// The server sends one line {"show": "<path of a ship file>", "front": true|false}; the program shows that file and answers one line {"shown": true} or {"shown": false, "why": "..."}.
// Two more lines since 1.13.0, for folders and series that the AI makes: {"changed": "<folder>", "moved": [["<from>", "<to>"]], "front": true|false} (ships in this folder have another place or
// order: the library and the Series window look again, open windows follow their file) and {"library": true} (make the ship library if there is none, and write down where it is, see mcp.js).
// Nothing else can be asked for, and nothing listens on the network. The address is made the same way in the website's mcp/desktop.js: change both together.
const net = require('net'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ctx = require('./ctx.js');

const MAX = 5 * 1024 * 1024;
function address(home = os.homedir(), platform = process.platform) {
  if (process.env.SHIP_STUDIO_LINK) return process.env.SHIP_STUDIO_LINK;                                    // for tests
  return platform === 'win32' ? '\\\\.\\pipe\\starblast-ship-studio-' + crypto.createHash('sha1').update(home.toLowerCase()).digest('hex').slice(0, 12) : path.join(home, '.starblast-ship-studio.sock');
}
// -> the absolute path of a ship file on this computer, or null (no network paths: opening one would sign in to another computer)
function shipFile(p) {
  if (typeof p !== 'string' || p.length > 1000 || p.includes('\0') || !path.isAbsolute(p) || /^[\\/]{2}/.test(p) || !/\.txt$/i.test(p)) return null;
  try { const s = fs.statSync(p); return s.isFile() && s.size <= MAX ? path.resolve(p) : null; } catch (e) { return null; }
}
const local = p => typeof p === 'string' && p.length <= 1000 && !p.includes('\0') && path.isAbsolute(p) && !/^[\\/]{2}/.test(p);
const folder = p => { try { return local(p) && fs.statSync(p).isDirectory() ? path.resolve(p) : null; } catch (e) { return null; } };
// the moves that have really happened: a ship file that is at its new place and no longer at the old one
const moves = a => (Array.isArray(a) ? a.slice(0, 200) : []).filter(m => Array.isArray(m) && local(m[0]) && /\.\w+$/.test(m[0]) && shipFile(m[1]) && (!fs.existsSync(m[0]) || m[0].toLowerCase() === m[1].toLowerCase())).map(m => m.map(f => path.resolve(f)));
// `show(file, front)` -> { shown, why }. Requests are answered one after the other, so that two changes of a ship cannot cross.
function listen(show, at = address(), more = {}) {
  let queue = Promise.resolve();
  const server = net.createServer(sock => {
    let text = ''; sock.setEncoding('utf8'); sock.on('error', () => {}); sock.setTimeout(20000, () => sock.destroy());
    const reply = o => { if (!sock.destroyed) sock.end(JSON.stringify(o) + '\n'); };
    sock.on('data', d => {
      if (text === null) return; text += d; if (text.length > 500000) { text = null; sock.destroy(); return; }
      const i = text.indexOf('\n'); if (i < 0) return; const line = text.slice(0, i); text = null;
      let m = null; try { m = JSON.parse(line); } catch (e) {} let job = null; if (m && m.library === true && more.library) job = () => more.library(); else if (m && folder(m.changed) && more.changed) job = () => more.changed(folder(m.changed), moves(m.moved), !!m.front);
      if (job) { queue = queue.then(job).then(reply, e => reply({ shown: false, why: String(e && e.message || e) })); return; }
      const file = m && shipFile(m.show); if (!file) return reply({ shown: false, why: 'This is not a ship file.' });
      queue = queue.then(() => show(file, !!m.front)).then(reply, e => reply({ shown: false, why: String(e && e.message || e) }));
    });
  });
  server.on('error', () => {});                                                                             // no link then: the server opens the browser instead
  if (!/^\\\\/.test(at)) { try { fs.unlinkSync(at); } catch (e) {} server.on('listening', () => { try { fs.chmodSync(at, 0o600); } catch (e) {} }); }       // left behind by a crash; only one copy of the program runs
  server.listen(at); return server;
}

/* ---------- showing a ship of the AI ---------- */
const same = (a, b) => !!a && !!b && (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
const page = (win, code) => win.webContents.executeJavaScript(code, true);
const name = f => path.basename(f, path.extname(f));
const closed = new Set();                                                    // ships whose window the user closed: a further change does not bring it back, opening it on purpose does
// The code in a window without a file may be work of the user: it may only be replaced if it is the ship every new window starts with, or a file in the folder of the AI's ships
async function free(win, dir) {
  const d = ctx.docOf(win); if (d.dirty) return false; if (d.file) return !!d.ai;
  const text = await page(win, "document.getElementById('codeText').value").catch(() => null); if (text === null) return false;
  try { for (const f of fs.readdirSync(dir)) if (/\.txt$/i.test(f)) { const p = path.join(dir, f); if (fs.statSync(p).size < text.length * 4 + 10 && fs.readFileSync(p, 'utf8').trim() === text.trim()) return true; } } catch (e) {}
  return page(win, "Promise.race([startCode(), new Promise(ok => setTimeout(ok, 3000, null))]).then(c => c !== null && c.trim() === document.getElementById('codeText').value.trim())").catch(() => false);
}
// Hands the text to the page, which shows the building part by part (aibuild.js of the website). Not waited for: the AI goes on meanwhile, and the page plays the changes one after the other.
// The page keeps what the user has changed in the meantime. It runs ship code in its sandbox, as always.
function put(win, file, text, fresh) {
  const d = ctx.docOf(win); d.file = file; d.inPlace = true; d.ai = true; ctx.refreshTitle(win); win.webContents.send('ai:seen');
  page(win, `AiBuild.show(${JSON.stringify(text)}, ${!!fresh})`).then(ok => { if (win.isDestroyed()) return; if (ok) win.webContents.send('doc:saved', text); else ctx.toast(win, note(file)); }).catch(() => {});
}
const note = file => `The AI changed “${name(file)}” too. Your unsaved changes stay here; saving them replaces the AI's.`;
const ready = async win => { for (let t = 0; t < 120 && !win.isDestroyed() && !ctx.docOf(win).ready; t++) await new Promise(ok => setTimeout(ok, 100)); return !win.isDestroyed(); };       // until the page shows its first ship
async function show(file, front) {
  const text = fs.readFileSync(file, 'utf8'), list = [...ctx.wins], win = list.find(w => same(ctx.docOf(w).file, file)); if (front) closed.delete(file);
  if (win) {
    const d = ctx.docOf(win); if (front) ctx.front(win);
    if (d.dirty) { ctx.toast(win, note(file)); return { shown: false, why: 'The user has unsaved changes to this ship in the open Studio program, so it still shows theirs. Ask them to save (then read the ship again) or to discard them.' }; }
    put(win, file, text, false); return { shown: true };
  }
  if (closed.has(file)) return { shown: false, why: 'The user closed the window of this ship in the Studio program.' };
  const now = ctx.focused(), order = [now, ...list.filter(w => w !== now)].filter(Boolean); let use = null; for (const w of order) if (!w.isDestroyed() && await ready(w) && await free(w, path.dirname(file))) { use = w; break; }
  if (!use) { use = ctx.createWindow({ from: now, quiet: !front }); if (!await ready(use)) return { shown: false, why: 'The window was closed.' }; }
  put(use, file, text, true); if (front) ctx.front(use); else if (use.isMinimized()) use.showInactive(); else use.moveTop(); return { shown: true };
}
/* ---------- folders and series of the AI ---------- */
async function changed(dir, moved, front) {
  const series = require('./series.js'), lib = require('./library.js'), root = lib.root(); for (const [a, b] of moved) { series.moved(a, b); if (closed.delete(a)) closed.add(b); }
  for (const w of ctx.wins) ctx.run(w, 'window.dispatchEvent(new Event("library-changed"))'); series.changed();
  const rel = root ? path.relative(root, dir) : '..'; if (rel.startsWith('..') || path.isAbsolute(rel)) return { shown: false, why: 'This folder is not in the ship library of the program.' };
  if (front && series.isSeries(dir)) { const w = ctx.focused() || [...ctx.wins][0]; if (w && !w.isDestroyed() && await ready(w)) await page(w, `Promise.resolve(StudioSeries.refresh(${JSON.stringify(rel.split(path.sep).join('/'))})).then(() => { pane('series'); })`).catch(() => {}); }
  return { shown: true };
}
function library() { const r = require('./library.js').ensureRoot(); require('./mcp.js').library(r); return r ? { shown: true } : { shown: false, why: 'The program has no ship library.' }; }
function init() { const server = listen(async (f, front) => { const r = await show(f, front); require('./series.js').changed(); return r; }, address(), { changed, library }); require('electron').app.on('will-quit', () => server.close()); }
module.exports = { address, shipFile, listen, init, closed };
