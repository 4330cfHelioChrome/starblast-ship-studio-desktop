const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { resolveAppPath, uniquePath, usableBounds } = require('../lib.js');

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
