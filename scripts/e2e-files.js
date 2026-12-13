// Starts the real program and tries the file features: saving to the same file, windows, clipboard, keys in Settings, library changes, exporting a folder,
// the offline copy. Needs a screen (on a server: `xvfb-run -a node scripts/e2e-files.js`).
const { _electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.join(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-files-'));
  const lib = path.join(out, 'Ships'); fs.mkdirSync(path.join(lib, 'Clan'), { recursive: true });
  const sample = fs.readFileSync(path.join(root, 'test', 'sample-ship.txt'), 'utf8');
  for (const n of ['Alpha', 'Bravo']) fs.writeFileSync(path.join(lib, n + '.txt'), sample.replace('My Ship', n));
  fs.writeFileSync(path.join(lib, 'Clan', 'Charlie.txt'), sample.replace('My Ship', 'Charlie'));
  fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify({ libraryDir: lib }));
  const app = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, ELECTRON_USER_DATA: out } });
  const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
  await w.waitForLoadState(); await w.waitForTimeout(3500);
  // questions of the program are answered for the test: "Replace this ship" / "Close without saving"
  await app.evaluate(({ dialog, shell }) => { dialog.showMessageBoxSync = () => 1; dialog.showMessageBox = async () => ({ response: 1 }); shell.trashItem = async f => process.getBuiltinModule('fs').rmSync(f, { recursive: true, force: true }); });
  const title = () => app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows().find(x => x.isVisible() && /Starblast Ship Studio$/.test(x.getTitle())) || BrowserWindow.getAllWindows()[0]).getTitle());
  const wins = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(x => x.isVisible()).length);
  const code = () => w.inputValue('#codeText');
  const ids = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(x => x.isVisible()).map(x => x.id));
  const closeOthers = keep => app.evaluate(({ BrowserWindow }, keep) => { for (const x of BrowserWindow.getAllWindows()) if (x.isVisible() && !keep.includes(x.id)) x.close(); }, keep);
  // a real key press: it goes through the program (a key sent by the test tool would skip the program's own key handling)
  const key = (k, mods) => app.evaluate(({ BrowserWindow }, [k, mods]) => { const a = BrowserWindow.getAllWindows().filter(x => x.isVisible() && /index\.html/.test(x.webContents.getURL())), win = BrowserWindow.getFocusedWindow() && a.includes(BrowserWindow.getFocusedWindow()) ? BrowserWindow.getFocusedWindow() : a[0]; win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mods }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mods }); }, [k, mods]);

  /* --- open a file: the window is called after it, and Save writes to the same file --- */
  const alpha = path.join(lib, 'Alpha.txt');
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, alpha);
  await w.click('#openFileBtn'); await w.waitForTimeout(3500);
  assert.ok((await code()).includes('Alpha'), 'file did not open'); assert.ok((await title()).startsWith('Alpha.txt —'), 'title: ' + await title());
  const edited = (await code()).replace('Alpha', 'AlphaEdited');
  await w.evaluate(t => { const e = document.getElementById('codeText'); e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }, edited);
  await w.waitForTimeout(1500); assert.ok((await title()).startsWith('• Alpha.txt'), 'the title should show unsaved changes: ' + await title());
  await key('S', ['control']); await w.waitForTimeout(1800);
  assert.ok(fs.readFileSync(alpha, 'utf8').includes('AlphaEdited'), 'Ctrl+S did not write to the same file'); assert.ok(!(await title()).startsWith('•'), 'dot should be gone: ' + await title());
  console.log('ok: save in place');

  /* --- Save as: asks, then the new file is the one in the window --- */
  const copyTo = path.join(out, 'Elsewhere.txt');
  await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, copyTo);
  await key('S', ['control', 'shift']); await w.waitForTimeout(1800);
  assert.ok(fs.existsSync(copyTo) && (await title()).startsWith('Elsewhere.txt'), 'Save as: ' + await title());
  console.log('ok: save as');

  /* --- a new window; clipboard --- */
  const mine = await ids(); await key('N', ['control']); await sleep(2500); assert.equal(await wins(), 2, 'Ctrl+N should open a second window');
  await closeOthers(mine);
  await sleep(800); assert.equal(await wins(), 1, 'the new window should close');
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), sample.replace('My Ship', 'Pasted9'));
  await key('V', ['control', 'shift']); await w.waitForTimeout(3500);
  assert.ok((await code()).includes('Pasted9'), 'paste from the clipboard did not load the ship');
  console.log('ok: windows and clipboard');

  /* --- Settings: change a key, and the new key works while the old one does not --- */
  await key(',', ['control']); await sleep(2000);
  const sw = app.windows().find(x => /settings\.html/.test(x.url())); assert.ok(sw, 'the Settings window did not open');
  await sw.waitForSelector('.krow .kb');
  const clash = await sw.evaluate(() => desktop.setKey('save', 'Ctrl+N')); assert.ok(clash.error && /already used/.test(clash.error), 'a key that is used must be refused');
  const set = await sw.evaluate(() => desktop.setKey('newWindow', 'Ctrl+Alt+M')); assert.ok(set.ok, 'could not set the key');
  await sw.evaluate(() => { window.close(); }); await sleep(500);
  const mine2 = await ids(); await w.bringToFront(); await key('N', ['control']); await sleep(1500); assert.equal(await wins(), 1, 'the old key should not open a window any more');
  await key('M', ['control', 'alt']); await sleep(2500); assert.equal(await wins(), 2, 'the new key should open a window');
  await closeOthers(mine2); await sleep(800);
  console.log('ok: settings keys');

  /* --- the library: search in folders, rename, copy, move, drag, delete, save here --- */
  await w.bringToFront(); await w.click('#libBtn'); await w.waitForSelector('.lib.on .card');
  await w.fill('.lib header input[type=search]', 'charl'); await w.waitForSelector('.lib .card:has-text("Charlie")');
  assert.ok((await w.textContent('.lib .card:has-text("Charlie") .where')).includes('Clan'), 'search results should show the folder'); await w.fill('.lib header input[type=search]', ''); await w.waitForSelector('.lib .card:has-text("Bravo")');
  const menuOn = async name => { await w.click(`.lib .cardwrap:has(.card:has-text("${name}")) .edit`, { force: true }); };
  await menuOn('Bravo'); await w.click('.lib .menu button:has-text("Rename")'); await w.fill('.lib .dlg input[type=text]', 'Bravo2'); await w.click('.lib .dlg button:has-text("Rename")'); await w.waitForSelector('.lib .card:has-text("Bravo2")');
  assert.ok(fs.existsSync(path.join(lib, 'Bravo2.txt')) && !fs.existsSync(path.join(lib, 'Bravo.txt')), 'rename');
  await menuOn('Bravo2'); await w.click('.lib .menu button:has-text("Make a copy")'); await w.waitForSelector('.lib .card:has-text("Bravo2 copy")'); assert.ok(fs.existsSync(path.join(lib, 'Bravo2 copy.txt')), 'copy');
  await menuOn('Bravo2 copy'); await w.click('.lib .menu button:has-text("Move to")'); await w.selectOption('.lib .dlg select', 'Clan'); await w.click('.lib .dlg button:has-text("Move")');
  await w.waitForFunction(() => ![...document.querySelectorAll('.lib .card .nm')].some(x => x.textContent === 'Bravo2 copy'), null, { timeout: 5000 }); assert.ok(fs.existsSync(path.join(lib, 'Clan', 'Bravo2 copy.txt')), 'move');
  await w.dragAndDrop('.lib .card:has-text("Bravo2"):not(:has-text("copy"))', '.lib .card:has-text("Clan")'); await w.waitForTimeout(1200);
  assert.ok(fs.existsSync(path.join(lib, 'Clan', 'Bravo2.txt')), 'dragging a ship onto a folder should move it');
  await menuOn('Alpha'); await w.click('.lib .menu button:has-text("Delete")'); await w.click('.lib .dlg button:has-text("recycle bin")'); await w.waitForFunction(() => ![...document.querySelectorAll('.lib .card .nm')].some(x => x.textContent === 'Alpha'), null, { timeout: 5000 });
  assert.ok(!fs.existsSync(alpha), 'delete'); assert.ok(!(await w.$('.lib .menu')), 'the menu should be closed');
  const before = fs.readdirSync(lib).length; await w.click('.lib .acts button:has-text("Save ship here")'); await w.waitForTimeout(2500);
  assert.equal(fs.readdirSync(lib).length, before + 1, 'Save ship here should add a file to the folder'); console.log('ok: library changes');

  /* --- export a folder --- */
  const exp = path.join(out, 'Exported'); fs.mkdirSync(exp);
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, exp);
  await w.click('.lib .acts button:has-text("More")'); await w.click('.lib .menu button:has-text("Export")'); await w.click('.lib .dlg button:has-text("Choose the folder")');
  await w.check('.lib .dlg label:has-text("Modding code") input'); await w.click('.lib .dlg button:text-is("Export")');
  await w.waitForFunction(() => [...document.querySelectorAll('.lib .dlg .say')].some(x => /files? from \d+ of \d+/.test(x.textContent)), null, { timeout: 120000 });
  const files = (function walk(d) { return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])); })(exp).map(f => path.relative(exp, f).split(path.sep).join('/'));
  assert.ok(files.some(f => /\.obj$/.test(f)) && files.some(f => /\.png$/.test(f)) && files.some(f => /_mod\.js$/.test(f)), 'exported files: ' + files.join(', '));
  assert.ok(files.some(f => /^Clan\//.test(f)), 'folders should be kept: ' + files.join(', ')); const obj = fs.readFileSync(path.join(exp, files.find(f => /\.obj$/.test(f))), 'utf8'); assert.ok(/^v /m.test(obj) && /^f /m.test(obj), 'the OBJ has no model');
  console.log('ok: export a folder (' + files.length + ' files)');

  /* --- Find ship keeps a copy --- */
  await w.keyboard.press('Escape'); await w.click('.lib .xbtn').catch(() => {});
  await w.click('#findShipBtn'); await w.waitForFunction(() => /ship/.test(document.getElementById('shipStatus').textContent) && document.querySelectorAll('#shipList li').length > 5, null, { timeout: 40000 }).catch(() => {});
  // pictures of the ships in Find ship (the Ship Index has a picture for many ships)
  await w.fill('#shipQ', 'Fly'); await w.waitForTimeout(1500);
  const pics = await w.$$eval('#shipList li[data-i]', es => es.map(e => ({ name: e.querySelector('.sn').textContent, url: (e.querySelector('.shipthumb') || {}).dataset ? e.querySelector('.shipthumb').dataset.url || '' : null })));
  assert.ok(pics.length > 0 && pics.every(p => p.url !== null), 'every ship of the list should have a picture slot: ' + JSON.stringify(pics.slice(0, 3)));
  assert.ok(pics.some(p => /^https:\/\/static\.wikia\.nocookie\.net\/.+Fly/i.test(p.url)), 'Fly should have its picture address: ' + JSON.stringify(pics.slice(0, 3)));
  assert.ok((await w.textContent('#shipPreview .nm')).length > 0, 'the preview should show the highlighted ship');
  await w.screenshot({ path: path.join(out, 'find-pictures.png') }); console.log('ok: ship pictures in Find ship; screenshot', path.join(out, 'find-pictures.png'));
  const copies = fs.existsSync(path.join(out, 'offline')) ? fs.readdirSync(path.join(out, 'offline')).filter(f => f.endsWith('.bin')).length : 0;
  console.log(copies ? 'ok: ' + copies + ' offline copies kept' : 'note: no offline copy (no network here?)');
  if (copies) {                                                                   // no internet: the copy answers
    await app.evaluate(() => { process.env.STUDIO_TEST_OFFLINE = '1'; });
    const live = await w.evaluate(() => fetch('https://4330cfheliochrome.github.io/starblast-ship-index/ships.json').then(r => r.headers.get('x-offline-copy') + ':' + r.status).catch(e => 'failed: ' + e.message));
    console.log('offline fetch of the ship list:', live); assert.equal(live, '1:200', 'the offline copy should answer when there is no internet');
    await app.evaluate(() => { delete process.env.STUDIO_TEST_OFFLINE; });
  }
  assert.equal(errs.length, 0, errs.join('\n'));
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {}); console.log('app e2e files: ok');
})().catch(e => { console.error(e); process.exit(1); });
