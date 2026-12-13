const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { resolveAppPath, resolveInside, safeFolderName, sortEntries, cleanStyle, FOLDER_ICONS, uniquePath, usableBounds, fileFromArgv, pushRecent } = require('../lib.js');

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
