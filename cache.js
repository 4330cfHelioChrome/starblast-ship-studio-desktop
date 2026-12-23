// Find ship reads the ship list and the ship code live from their original sources. This keeps a copy of what was read, and uses it when the
// internet is not there (the live answer is always tried first, so what you see is as new as it can be). Only the few addresses the Studio reads are kept.
const { app, net, protocol, session, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const ctx = require('./ctx.js');

const HOSTS = new Set(['4330cfheliochrome.github.io', 'raw.githubusercontent.com', 'bhpsngum.github.io', 'starblast.data.neuronality.com', 'starblast.io']);
const MAX_ONE = 60 * 1024 * 1024, MAX_ALL = 300 * 1024 * 1024;
const dir = () => path.join(app.getPath('userData'), 'offline');
const keyOf = url => crypto.createHash('sha1').update(url).digest('hex');
const enabled = () => ctx.settings.offlineCache !== false;

function read(url) {
  const k = path.join(dir(), keyOf(url));
  try { return { body: fs.readFileSync(k + '.bin'), meta: JSON.parse(fs.readFileSync(k + '.json', 'utf8')) }; } catch (e) { return null; }
}
function write(url, body, type) {
  try {
    fs.mkdirSync(dir(), { recursive: true }); const k = path.join(dir(), keyOf(url));
    fs.writeFileSync(k + '.bin', body); fs.writeFileSync(k + '.json', JSON.stringify({ url, type, at: Date.now() }));
    trim();
  } catch (e) {}
}
function trim() {                                                                   // the oldest copies go when there are too many
  try {
    const items = fs.readdirSync(dir()).filter(f => f.endsWith('.bin')).map(f => { const st = fs.statSync(path.join(dir(), f)); return { f, size: st.size, at: st.mtimeMs }; });
    let total = items.reduce((a, b) => a + b.size, 0); items.sort((a, b) => a.at - b.at);
    for (const it of items) { if (total <= MAX_ALL) break; fs.rmSync(path.join(dir(), it.f), { force: true }); fs.rmSync(path.join(dir(), it.f.replace(/\.bin$/, '.json')), { force: true }); total -= it.size; }
  } catch (e) {}
}
function clear() { try { fs.rmSync(dir(), { recursive: true, force: true }); } catch (e) {} }
function info() {
  try { const items = fs.readdirSync(dir()).filter(f => f.endsWith('.bin')); return { count: items.length, bytes: items.reduce((a, f) => a + fs.statSync(path.join(dir(), f)).size, 0) }; } catch (e) { return { count: 0, bytes: 0 }; }
}

function init() {
  protocol.handle('https', async req => {
    const u = new URL(req.url);
    if (req.method !== 'GET' || !HOSTS.has(u.hostname) || !enabled()) return net.fetch(req, { bypassCustomProtocolHandlers: true });
    const url = u.toString();
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
      if (process.env.STUDIO_TEST_OFFLINE === '1') throw new Error('offline (test)');                  // lets the tests pretend there is no internet
      let res; try { res = await net.fetch(url, { bypassCustomProtocolHandlers: true, signal: ctl.signal, headers: { accept: req.headers.get('accept') || '*/*' } }); } finally { clearTimeout(t); }
      if (!res.ok) { const c = read(url); return c && res.status >= 500 ? cached(c) : res; }      // a server that is down: the copy; a real 404 stays a 404
      const body = Buffer.from(await res.arrayBuffer()), type = res.headers.get('content-type') || 'application/octet-stream';
      if (body.length <= MAX_ONE) write(url, body, type);
      return new Response(body, { status: 200, headers: { 'content-type': type, 'access-control-allow-origin': '*' } });
    } catch (err) {
      const c = read(url); if (c) return cached(c);
      throw err;
    }
  });
  ipcMain.handle('cache:info', () => ({ ...info(), enabled: enabled() }));
  ipcMain.handle('cache:clear', () => { clear(); return info(); });
}
const cached = c => new Response(c.body, { status: 200, headers: { 'content-type': c.meta.type || 'application/octet-stream', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-offline-copy', 'x-offline-copy': '1' } });

module.exports = { init, clear, info };
