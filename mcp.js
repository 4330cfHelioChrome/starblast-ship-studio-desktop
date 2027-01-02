// The Studio's MCP server (with which an AI such as Claude builds ships) comes with this program and is updated with it. At every start the server of this version is put into the folder
// .starblast-ship-studio of the user; servers that run already, also those of the extension in Claude Desktop, notice it and hand over to it (mcp/current.js of the website: change both together).
//   server.js      starts the copy below (for Claude Code and other programs)
//   current.json   { "dir": "1.2.0-0a1b2c3d4e", "version": "1.2.0", "program": "1.9.0" }
//   <dir>/         the files of app/ship-studio.mcpb
//   library.json   { "dir": "C:\\Users\\Ann\\Documents\\Starblast Ship Studio" }: the ship library, where the server puts folders and series (read in mcp/ships.js of the website)
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto');
const PACK = path.join(__dirname, 'app', 'ship-studio.mcpb');
const home = () => process.env.SHIP_STUDIO_HOME || path.join(os.homedir(), '.starblast-ship-studio');       // the variable is for tests
const newer = (a, b) => { const p = v => String(v).split('.').map(n => parseInt(n, 10) || 0), x = p(a), y = p(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
// The files of a zip as build.js of the website writes it -> { name: Buffer }
function unzip(b) {
  const out = {}, end = b.lastIndexOf('PK\x05\x06', undefined, 'latin1'); if (end < 0) throw new Error('not a zip file'); let at = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    const how = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), len = b.readUInt16LE(at + 28), name = b.toString('utf8', at + 46, at + 46 + len), h = b.readUInt32LE(at + 42), from = h + 30 + b.readUInt16LE(h + 26) + b.readUInt16LE(h + 28), data = b.subarray(from, from + size);
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(name) || name.split('/').includes('..')) throw new Error('bad name in the zip file: ' + name); out[name] = how ? zlib.inflateRawSync(data) : data; at += 46 + len + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}
const START = `// Starts the MCP server that the Starblast Ship Studio program keeps up to date in this folder.
const fs = require('fs'), path = require('path');
require(path.join(__dirname, JSON.parse(fs.readFileSync(path.join(__dirname, 'current.json'), 'utf8')).dir, 'mcp', 'server.js')).serve();
`;
function write(file, data) { try { if (fs.readFileSync(file).equals(Buffer.from(data))) return; } catch (e) {} fs.writeFileSync(file + '.new', data); fs.renameSync(file + '.new', file); }       // never half a file, and unchanged files stay as they are
// -> what current.json says afterwards. A newer version of the program on this computer (the portable one beside an old installed one) keeps its server.
function install(program, pack = PACK, to = home()) {
  const read = () => { try { return JSON.parse(fs.readFileSync(path.join(to, 'current.json'), 'utf8')); } catch (e) { return null; } }, old = read(), has = d => { try { return fs.statSync(path.join(to, d, 'mcp', 'server.js')).isFile(); } catch (e) { return false; } };
  if (old && newer(old.program, program) && has(String(old.dir))) return old;
  const raw = fs.readFileSync(pack), files = unzip(raw), version = JSON.parse(files['manifest.json']).version, dir = version + '-' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 10), now = { dir, version, program };
  fs.mkdirSync(to, { recursive: true });
  if (!has(dir)) {
    const tmp = path.join(to, dir + '.new'); fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(path.join(to, dir), { recursive: true, force: true }); for (const [n, d] of Object.entries(files)) { const f = path.join(tmp, n); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); }
    fs.renameSync(tmp, path.join(to, dir));
  }
  write(path.join(to, 'server.js'), START); write(path.join(to, 'current.json'), JSON.stringify(now) + '\n');
  for (const f of fs.readdirSync(to)) if (/^\d[\w.]*-[0-9a-f]{10}(\.new)?$/.test(f) && f !== dir && !(old && f === old.dir)) fs.rmSync(path.join(to, f), { recursive: true, force: true });       // the copy before stays: a server may still run from it
  return now;
}
let on = false;
function library(dir, to = home()) { if (!on || !dir) return; try { fs.mkdirSync(to, { recursive: true }); write(path.join(to, 'library.json'), JSON.stringify({ dir }) + '\n'); } catch (e) {} }
function init() { on = true; library(require('./library.js').root()); try { return install(require('electron').app.getVersion()); } catch (e) { console.error('The MCP server could not be put in place:', e.message); return null; } }

// Help -> Build ships with an AI
async function connect(win) {
  if (!win) return;
  const { dialog, shell, clipboard } = require('electron'), ok = init(), line = `claude mcp add --scope user ship-studio -- node "${path.join(home(), 'server.js')}"`;
  if (!ok) return dialog.showMessageBox(win, { type: 'warning', message: 'The MCP server could not be written to ' + home() });
  const r = await dialog.showMessageBox(win, { type: 'info', title: 'Build ships with an AI', message: 'Connect Claude to this program', noLink: true, buttons: ['Add to Claude Desktop', 'Copy the line for Claude Code', 'Close'], defaultId: 0, cancelId: 2,
    detail: `This has to be done once. After that the server is updated together with this program.\n\nClaude Desktop: the extension opens there, press Install.\n\nClaude Code (needs Node.js 20 or newer): run this line in a terminal:\n${line}` });
  if (r.response === 1) clipboard.writeText(line);
  if (r.response === 0) { const f = path.join(home(), 'ship-studio.mcpb'); let bad = ''; try { fs.writeFileSync(f, fs.readFileSync(PACK)); bad = await shell.openPath(f); } catch (e) { bad = e.message; } if (bad) { shell.showItemInFolder(f); dialog.showMessageBox(win, { type: 'info', message: 'Claude Desktop did not open', detail: `Install Claude Desktop first, or choose this file there under Settings → Extensions → Advanced settings → Install Extension…\n${f}` }); } }
}
module.exports = { library, install, unzip, init, connect, home };
