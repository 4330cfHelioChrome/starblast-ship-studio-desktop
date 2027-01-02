const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { resolveAppPath, resolveInside, safeFolderName, sortEntries, cleanStyle, ACTIONS, accelFromEvent, normalizeAccel, resolveShortcuts, safeFileName, copyName, stemOf, FOLDER_ICONS, uniquePath, usableBounds, fileFromArgv, pushRecent } = require('../lib.js');

const root = path.resolve('/srv/app');
test('resolveAppPath serves files inside the app folder only', () => {
  assert.equal(resolveAppPath(root, '/'), path.join(root, 'index.html'));
  assert.equal(resolveAppPath(root, '/vendor/fonts/a.woff2'), path.join(root, 'vendor', 'fonts', 'a.woff2'));
  assert.equal(resolveAppPath(root, '/guide-img/x%20y.jpg'), path.join(root, 'guide-img', 'x y.jpg'));
  for (const bad of ['/../secret', '/a/../../secret', '/%2e%2e/secret', '/..%2f..%2fetc/passwd', '/a%00b', '/%E0%A4%A']) assert.equal(resolveAppPath(root, bad), null, bad);
});
test('uniquePath adds a number when the file exists', () => {
  const taken = new Set([path.join('/d', 'ship.txt'), path.join('/d', 'ship (1).txt')]);
  assert.equal(uniquePath('/d', 'ship.txt', p => taken.has(p)), path.join('/d', 'ship (2).txt'));
  assert.equal(uniquePath('/d', 'other.png', p => taken.has(p)), path.join('/d', 'other.png'));
});
test('usableBounds keeps a saved window only where a screen is', () => {
  const scr = [{ x: 0, y: 0, width: 1920, height: 1040 }];
  assert.deepEqual(usableBounds({ x: 100, y: 80, width: 1200, height: 800 }, scr), { x: 100, y: 80, width: 1200, height: 800 });
  assert.deepEqual(usableBounds({ x: 5000, y: 80, width: 1200, height: 800 }, scr), { width: 1200, height: 800 });
  assert.equal(usableBounds({ x: 0, y: 0, width: 100, height: 100 }, scr), null);
  assert.equal(usableBounds(null, scr), null);
});
test('the copied web Studio in app/ is complete', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))(?:\?[^"]*)?"/g)) assert.ok(fs.existsSync(path.join(__dirname, '..', 'app', m[1])), m[1]);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'app', 'guide.html')));
});
test('fileFromArgv finds the ship file named on the command line', () => {
  const ok = () => true;
  assert.equal(fileFromArgv(['app', '.'], ok, ok), null);
  assert.equal(fileFromArgv(['app', '--no-sandbox', 'my ship.txt'], ok, ok), path.resolve('my ship.txt'));
  assert.equal(fileFromArgv(['app', 'photo.png'], ok, ok), null);
  assert.equal(fileFromArgv(['app', 'gone.txt'], () => false, ok), null);
  assert.equal(fileFromArgv(['app', 'folder.txt'], ok, () => false), null);
});
test('pushRecent puts the newest first, without repeats, up to the limit', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c'], 'b'), ['b', 'a', 'c']);
  assert.deepEqual(pushRecent(undefined, 'x'), ['x']);
  assert.equal(pushRecent(Array.from({ length: 10 }, (_, i) => 'f' + i), 'new').length, 10);
});
test('resolveInside keeps library paths inside the library', () => {
  const r = path.resolve('/lib');
  assert.equal(resolveInside(r, ''), r); assert.equal(resolveInside(r, 'a/b'), path.join(r, 'a', 'b'));
  for (const bad of ['..', '../x', 'a/../../x', '/etc', 'a\0b', 5, undefined]) assert.equal(resolveInside(r, bad), null, String(bad));
});
test('safeFolderName accepts plain names only', () => {
  assert.equal(safeFolderName(' Clan ships '), 'Clan ships'); assert.equal(safeFolderName('T5 fighters (new)'), 'T5 fighters (new)');
  for (const bad of ['', ' ', '..', '.', 'a/b', 'a\\b', 'x:y', 'a*b', 'what?', 'end.', 'CON', 'nul.txt', 'a'.repeat(81)]) assert.equal(safeFolderName(bad), null, bad);
});
test('sortEntries puts folders first, then ships newest first (or by name)', () => {
  const l = [{ type: 'file', name: 'b.txt', mtime: 5 }, { type: 'dir', name: 'Zed' }, { type: 'file', name: 'a10.txt', mtime: 9 }, { type: 'dir', name: 'alpha' }, { type: 'file', name: 'a2.txt', mtime: 1 }];
  assert.deepEqual(sortEntries(l, 'date').map(e => e.name), ['alpha', 'Zed', 'a10.txt', 'b.txt', 'a2.txt']);
  assert.deepEqual(sortEntries(l, 'name').map(e => e.name), ['alpha', 'Zed', 'a2.txt', 'a10.txt', 'b.txt']);
});
test('cleanStyle keeps only a #rrggbb colour, a known icon and the picture flag', () => {
  assert.deepEqual(cleanStyle({ color: '#E5534B', icon: 'rocket', image: true, evil: 1 }), { color: '#e5534b', icon: 'rocket', image: true });
  assert.deepEqual(cleanStyle({ color: 'red', icon: '../../x', image: 'yes' }), {});
  assert.deepEqual(cleanStyle(null), {}); assert.deepEqual(cleanStyle('x'), {});
  assert.ok(FOLDER_ICONS.includes('folder') && FOLDER_ICONS.length === 12);
});
test('accelFromEvent writes a key press as Ctrl+Shift+S', () => {
  assert.equal(accelFromEvent({ code: 'KeyS', ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+S');
  assert.equal(accelFromEvent({ code: 'F5' }), 'F5'); assert.equal(accelFromEvent({ code: 'Comma', control: true }), 'Ctrl+,');
  assert.equal(accelFromEvent({ code: 'Digit1', altKey: true, ctrlKey: true }), 'Ctrl+Alt+1'); assert.equal(accelFromEvent({ code: 'ArrowUp', shiftKey: true }), 'Shift+Up');
  assert.equal(accelFromEvent({ code: 'ControlLeft', ctrlKey: true }), null, 'a modifier alone is no key');
});
test('normalizeAccel accepts written keys and refuses the rest', () => {
  assert.equal(normalizeAccel('ctrl + shift + s'), 'Ctrl+Shift+S'); assert.equal(normalizeAccel('CommandOrControl+Plus'), 'Ctrl+='); assert.equal(normalizeAccel('Alt+Ctrl+F12'), 'Ctrl+Alt+F12');
  for (const bad of ['', 'Ctrl+', 'Ctrl+Shift', 'Ctrl+A+B', 'Ctrl+Ü', 'banana', 5, null]) assert.equal(normalizeAccel(bad), null, String(bad));
});
test('resolveShortcuts: standard keys, changes, switching off, clashes', () => {
  const std = resolveShortcuts({});
  assert.equal(std.keys.save, 'Ctrl+S'); assert.equal(std.clashes.length, 0); assert.equal(new Set(ACTIONS.map(a => a.def).filter(Boolean)).size, ACTIONS.filter(a => a.def).length, 'standard keys are all different');
  const r = resolveShortcuts({ save: 'Ctrl+Alt+W', open: '', zoomIn: 'nonsense', library: 'Ctrl+N' });
  assert.equal(r.keys.save, 'Ctrl+Alt+W'); assert.equal(r.keys.open, ''); assert.equal(r.keys.zoomIn, 'Ctrl+=', 'an unusable key falls back to the standard one');
  assert.equal(r.byKey.get('Ctrl+Alt+W'), 'save'); assert.ok(!r.byKey.has('Ctrl+O'));
  assert.deepEqual(r.clashes[0].slice(0, 1), ['Ctrl+N'], 'two actions on one key are reported');
});
test('safeFileName and copyName', () => {
  assert.equal(safeFileName('New name', 'a.txt'), 'New name.txt'); assert.equal(safeFileName('x.js', 'a.txt'), 'x.js'); assert.equal(safeFileName('', 'a.txt'), null); assert.equal(safeFileName('a/b', 'a.txt'), null); assert.equal(safeFileName('con', 'a.txt'), null);
  assert.equal(copyName('/d', 'ship.txt', () => false), 'ship copy.txt'); assert.equal(copyName('/d', 'ship.txt', p => /ship copy( 2)?\.txt$/.test(p)), 'ship copy 3.txt'); assert.equal(stemOf('a.b.txt'), 'a.b');
});
test('link: the MCP server can only ask for a ship file to be shown', async () => {
  const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), link = require('../link.js');
  assert.equal(link.address('C:\\Users\\Ann', 'win32'), '\\\\.\\pipe\\starblast-ship-studio-a3bcdca9e45b'); assert.equal(link.address('/home/ann', 'linux').replace(/\\/g, '/'), '/home/ann/.starblast-ship-studio.sock');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'link-')), ship = path.join(dir, 'A.txt'), at = process.platform === 'win32' ? '\\\\.\\pipe\\ship-studio-test-' + process.pid : path.join(dir, 's.sock'); fs.writeFileSync(ship, 'x'); fs.writeFileSync(path.join(dir, 'A.js'), 'x');
  for (const bad of [null, 5, 'A.txt', dir, path.join(dir, 'A.js'), path.join(dir, 'none.txt'), '\\\\host\\share\\A.txt', '//host/share/A.txt']) assert.equal(link.shipFile(bad), null, String(bad));
  const seen = [], server = link.listen(async (f, front) => { seen.push([f, front]); return { shown: true }; }, at); await new Promise(ok => server.on('listening', ok));
  const ask = line => new Promise((ok, no) => { let t = ''; const c = net.connect(at, () => c.write(line + '\n')); c.on('data', d => { t += d; }).on('end', () => ok(JSON.parse(t))).on('error', no); });
  assert.deepEqual(await ask(JSON.stringify({ show: ship, front: true })), { shown: true }); assert.deepEqual(seen, [[ship, true]]);
  assert.equal((await ask(JSON.stringify({ show: '/etc/passwd' }))).shown, false); assert.equal((await ask('nonsense')).shown, false); assert.equal(seen.length, 1);
  await new Promise(ok => server.close(ok)); const did = [], two = link.listen(async () => ({ shown: true }), at, { changed: async (...a) => { did.push(a); return { shown: true }; }, library: async () => { did.push('library'); return { shown: true }; } }); await new Promise(ok => two.on('listening', ok));
  const gone = path.join(dir, 'Old.txt'); await ask(JSON.stringify({ changed: dir, moved: [[gone, ship], [ship, ship + 'x'], ['Old.txt', ship], [gone, '/etc/passwd']], front: true })); await ask('{"library":true}'); assert.deepEqual(did, [[dir, [[gone, ship]], true], 'library'], 'only moves that have happened');
  for (const bad of ['x', '//host/share', path.join(dir, 'none'), ship]) assert.equal((await ask(JSON.stringify({ changed: bad }))).shown, false, bad); assert.equal(did.length, 2);
  await new Promise(ok => two.close(ok)); fs.rmSync(dir, { recursive: true, force: true });
});
test('relocate: a file follows its folder, others stay', () => {
  const { relocate } = require('../lib.js'), p = (...a) => path.join(root, ...a);
  assert.equal(relocate(p('A', 'x.txt'), p('A'), p('B', 'A')), p('B', 'A', 'x.txt')); assert.equal(relocate(p('A', 'x.txt'), p('A', 'x.txt'), p('A', 'y.txt')), p('A', 'y.txt'));
  assert.equal(relocate(p('AB', 'x.txt'), p('A'), p('B')), p('AB', 'x.txt')); assert.equal(relocate(null, p('A'), p('B')), null);
});
test('zip: a file that says where everything is, with names in UTF-8', () => {
  const { zip } = require('../lib.js'), zlib = require('zlib'), z = zip({ 'Tier 1/가 é.txt': Buffer.from('hello hello hello'), 'b.bin': Buffer.alloc(0) });
  assert.equal(z.readUInt32LE(0), 0x04034b50); const n = z.readUInt16LE(26), size = z.readUInt32LE(18); assert.equal(z.subarray(30, 30 + n).toString(), 'Tier 1/가 é.txt'); assert.equal(zlib.inflateRawSync(z.subarray(30 + n, 30 + n + size)).toString(), 'hello hello hello');
  const end = z.length - 22; assert.equal(z.readUInt32LE(end), 0x06054b50); assert.equal(z.readUInt16LE(end + 10), 2); assert.equal(z.readUInt32LE(z.readUInt32LE(end + 16)), 0x02014b50); assert.equal(z.readUInt32LE(end + 16) + z.readUInt32LE(end + 12), end);
});
test('the MCP server is put in place with the program: a new version replaces it, an older program leaves it', () => {
  const os = require('os'), M = require('../mcp.js'), { zip } = require('../lib.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-')), to = path.join(dir, 'home'), pack = v => { const f = path.join(dir, v + '.mcpb'); fs.writeFileSync(f, zip({ 'manifest.json': Buffer.from(JSON.stringify({ version: v })), 'mcp/server.js': Buffer.from('// ' + v) })); return f; }, server = c => fs.readFileSync(path.join(to, c.dir, 'mcp', 'server.js'), 'utf8');
  try {
    const a = M.install('1.9.0', pack('1.2.0'), to); assert.equal(server(a), '// 1.2.0'); assert.deepEqual(M.install('1.9.0', pack('1.2.0'), to), a);
    const b = M.install('1.10.0', pack('1.3.0'), to); assert.equal(server(b), '// 1.3.0'); assert.ok(fs.existsSync(path.join(to, a.dir)), 'one may still run'); assert.deepEqual(M.install('1.9.0', pack('1.2.0'), to), b, 'an older program');
    const c = M.install('1.11.0', pack('1.4.0'), to); assert.ok(!fs.existsSync(path.join(to, a.dir))); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(to, 'current.json'), 'utf8')), c); assert.ok(fs.existsSync(path.join(to, 'server.js')));
    assert.throws(() => M.unzip(zip({ '../x': Buffer.from('x') })), /bad name/); assert.ok(M.unzip(fs.readFileSync(path.join(__dirname, '..', 'app', 'ship-studio.mcpb')))['mcp/current.js']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
