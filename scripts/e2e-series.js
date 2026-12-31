// Starts the real program and tries ship series: making one, adding ships, the Series window (docking, opening, order, tiers, upgrades), the export and the upgrade in the test flight.
// Needs a screen (on a server: `xvfb-run -a node scripts/e2e-series.js`). SHOTS=<folder> keeps pictures.
const { _electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert'), vm = require('vm');
(async () => {
  const root = path.join(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-series-')), libDir = path.join(out, 'Ships'), loose = path.join(out, 'Loose'), exp = path.join(out, 'Exported');
  for (const d of [path.join(libDir, 'Old'), loose, exp]) fs.mkdirSync(d, { recursive: true });
  const sample = fs.readFileSync(path.join(root, 'test', 'sample-ship.txt'), 'utf8'), ship = (name, level, model) => sample.replace('My Ship', name).replace(/level:\s*\d+/, 'level: ' + level).replace(/model:\s*\d+/, 'model: ' + model);
  const put = (dir, name, level, model) => { const f = path.join(dir, name + '.txt'); fs.writeFileSync(f, ship(name, level, model)); return f; };
  const parts = [put(loose, 'Alpha', 1, 1), put(loose, 'Bravo', 2, 1), put(loose, 'Charlie', 2, 2), put(loose, 'Delta', 3, 1)]; put(path.join(libDir, 'Old'), 'Echo', 1, 1); put(path.join(libDir, 'Old'), 'Foxtrot', 2, 7);
  fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify({ libraryDir: libDir }));
  const app = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, ELECTRON_USER_DATA: out } });
  const w = global.page = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); w.setDefaultTimeout(8000); await w.waitForLoadState(); await w.waitForTimeout(3000);
  const shot = async n => { if (process.env.SHOTS) await w.screenshot({ path: path.join(process.env.SHOTS, n + '.png') }); }, clip = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const pickFiles = f => app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: f }); }, f), answer = n => app.evaluate(({ dialog }, n) => { dialog.showMessageBoxSync = () => n; }, n), code = () => w.inputValue('#codeText');
  const menu = async (name, item) => { await w.click(`.srship:has(.srname:text-is("${name}")) .srmore`); await w.click(`.srmenu button:text-is("${item}")`); }, codes = () => w.$$eval('.srship', L => L.map(c => c.querySelector('.srcode').textContent + ' ' + c.querySelector('.srname').textContent).join(', '));
  const until = async (want, what) => { let got; for (let i = 0; i < 50; i++) { got = await codes(); if (got === want) return; await w.waitForTimeout(150); } assert.equal(got, want, what); };

  await w.click('.dtab[data-k=series]'); await w.waitForSelector('.srempty'); await shot('empty');
  await w.click('#srTop button:has-text("New series")'); await w.fill('.srdlg input[type=text]', 'Birds'); await w.click('.srdlg button[type=submit]'); await w.waitForSelector('.srsel');
  const dir = path.join(libDir, 'Birds'); assert.deepEqual(fs.readdirSync(dir).filter(n => n[0] !== '.').sort(), [1, 2, 3, 4, 5, 6, 7].map(t => 'Tier ' + t));
  await pickFiles(parts); await w.click('#srTop button:has-text("Add")'); await w.click('.srmenu button:has-text("From files")');
  await until('101 Alpha, 201 Bravo, 202 Charlie, 301 Delta', 'added'); assert.ok(fs.existsSync(path.join(dir, 'Tier 2', 'Charlie.txt'))); console.log('ok: a new series, ships sorted into tier folders');

  await w.click('.srship:has-text("Bravo") .srmain'); await w.waitForSelector('.srship.on:has-text("Bravo")'); await w.waitForTimeout(1500); assert.ok((await code()).includes('Bravo'), 'opening a ship from the Series window');
  await w.evaluate(t => { const e = document.getElementById('codeText'); e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }, (await code()).replace('Bravo', 'BravoEdited')); await w.waitForTimeout(1500);
  await answer(3); await w.click('.srship:has-text("Charlie") .srmain'); await w.waitForTimeout(800); assert.ok((await code()).includes('BravoEdited'), 'Cancel must keep the changes');
  await answer(0); await w.click('.srship:has-text("Charlie") .srmain'); await w.waitForSelector('.srship.on:has-text("Charlie")'); await w.waitForTimeout(1500); assert.ok((await code()).includes('Charlie')); assert.ok(fs.readFileSync(path.join(dir, 'Tier 2', 'Bravo.txt'), 'utf8').includes('BravoEdited'), 'Save and open must save'); console.log('ok: open, cancel, save and open'); await shot('series');

  await menu('Charlie', 'Earlier in the tier'); await until('101 Alpha, 201 Charlie, 202 Bravo, 301 Delta', 'order'); assert.equal(await w.$$eval('.srline .srwarn', L => L.length), 2, 'the code still has the old numbers');
  await w.click('#srTop button[aria-label=More]'); await w.click('.srmenu button:has-text("Write the numbers")'); await w.waitForFunction(() => !document.querySelector('.srline .srwarn'), null, { timeout: 15000 });
  const bravo = fs.readFileSync(path.join(dir, 'Tier 2', 'Bravo.txt'), 'utf8'); assert.ok(/model:\s*2\b/.test(bravo) && bravo.includes('BravoEdited')); assert.equal(bravo.split('\n').length, ship('x', 1, 1).split('\n').length, 'only the numbers change'); console.log('ok: order and numbers');
  await menu('Delta', 'Move to a tier…'); await w.click('.srmenu button:text-is("Tier 4")'); await until('101 Alpha, 201 Charlie, 202 Bravo, 401 Delta', 'tier'); assert.ok(await w.$('.srbad li:has-text("Tier 3")'), 'the gap is reported');
  await w.dragAndDrop('.srship:has-text("Delta")', '.srtier:nth-child(3)'); await until('101 Alpha, 201 Charlie, 202 Bravo, 301 Delta', 'drag to a tier'); assert.ok(fs.existsSync(path.join(dir, 'Tier 3', 'Delta.txt')));
  await menu('Alpha', 'Upgrades…'); await w.uncheck('.srdlg label:has-text("Charlie") input'); await w.click('.srdlg button[type=submit]'); await w.waitForFunction(() => document.querySelector('.srship .srnext').textContent === '→ 202'); console.log('ok: tiers and upgrades');

  await w.click('#srTop button[aria-label=More]'); await w.click('.srmenu button:has-text("Copy a series")'); await w.waitForSelector('.srdlg select', { timeout: 30000 }); assert.equal(await w.inputValue('.srdlg select'), 'own:Birds'); assert.equal(await w.inputValue('.srdlg input[type=text]'), 'Birds (copy)'); await shot('copy');
  await w.fill('.srdlg input[type=text]', 'Birds'); await w.click('.srdlg button[type=submit]'); await w.waitForFunction(() => /exists/.test(document.querySelector('.srmsg').textContent)); await w.fill('.srdlg input[type=text]', 'Birds two'); await w.click('.srdlg button[type=submit]'); await w.waitForFunction(() => document.querySelector('.srsel').value === 'Birds two');
  await until('101 Alpha, 201 Charlie, 202 Bravo, 301 Delta', 'the copy has the same ships in the same order'); assert.equal(await w.textContent('.srship .srnext'), '→ 202', 'and the same upgrades'); assert.equal(await w.$('.srship.on'), null);
  await menu('Delta', 'Move to a tier…'); await w.click('.srmenu button:text-is("Tier 4")'); await until('101 Alpha, 201 Charlie, 202 Bravo, 401 Delta', 'a change of the copy'); await w.selectOption('.srsel', 'Birds'); await until('101 Alpha, 201 Charlie, 202 Bravo, 301 Delta', 'the original stays'); console.log('ok: a copy of a series');
  fs.rmSync(path.join(libDir, 'Birds two'), { recursive: true });

  await w.click('#srTop button[aria-label=More]'); await w.click('.srmenu button:has-text("Copy the mod")'); await w.waitForTimeout(1500);
  const run = text => { const o = {}; vm.runInNewContext(`(function () {${text}}).call(o)`, { o }); return o.options; }, all = run(await clip()).ships.map(s => JSON.parse(s));
  assert.deepEqual(all.map(s => [s.typespec.code, s.level, s.model, (s.typespec.next || []).join()]), [[101, 1, 1, '202'], [201, 2, 1, ''], [202, 2, 2, ''], [301, 3, 1, '']]); assert.ok(all.every(s => s.typespec.shape.length === 50 && s.typespec.radius > 0));
  await pickFiles([exp]); await w.click('#srTop button:has-text("Export")'); await w.check('.srdlg label:has-text("obj") input'); await w.click('.srdlg button[type=submit]'); await w.waitForFunction(() => /^4 of 4/.test(document.querySelector('.srmsg').textContent), null, { timeout: 60000 }); await shot('export');
  const z = fs.readFileSync(path.join(exp, 'Birds.zip')); fs.writeFileSync(path.join(out, 'x.py'), 'import zipfile,sys\nz=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("\\n".join(z.namelist()))');
  const inside = require('child_process').execFileSync('python3', ['-I', path.join(out, 'x.py'), path.join(exp, 'Birds.zip')], { encoding: 'utf8' }).trim().split('\n'); assert.ok(z.length > 1000 && inside.includes('Birds_mod.js') && inside.includes('Tier 2/202_Bravo.txt') && inside.includes('Tier 3/301_Delta.obj') && inside.length === 13, inside.join());
  await w.uncheck('.srdlg label:has-text(".zip") input'); await w.click('.srdlg button[type=submit]'); await w.waitForTimeout(3500); assert.ok(fs.existsSync(path.join(exp, 'Birds', 'Tier 1', '101_Alpha.mtl'))); await w.click('.srdlg .srfoot button:has-text("Close")'); console.log('ok: export as one mod, as .zip and as a folder');

  await w.click('#srTop button:text-is("Test fly")'); await w.waitForFunction(() => StudioFlight.active()); const flight = f => w.evaluate(f);
  assert.equal(await flight(() => StudioFlight.test.state().cargo), 20); assert.ok(await w.isHidden('#fUp')); await flight(() => { StudioFlight.test.state().gems = 20; }); await w.waitForSelector('#fUp button:has-text("202 Bravo")'); await shot('upgrade');
  assert.equal(await w.$$eval('#fUp button', L => L.length), 1); await w.keyboard.press('Digit9'); await w.waitForFunction(() => StudioFlight.test.state().cargo === 80); assert.equal(await flight(() => StudioFlight.test.state().gems), 0); assert.ok(await w.isHidden('#fUp'));
  await flight(() => { StudioFlight.test.state().gems = 80; }); await w.waitForSelector('#fUp button:has-text("301 Delta")'); await w.click('#fUp button'); await w.waitForFunction(() => StudioFlight.test.state().cargo === 180);
  await flight(() => { StudioFlight.test.state().gems = 180; }); await w.waitForTimeout(400); assert.ok(await w.isHidden('#fUp'), 'the last tier has no upgrade'); await w.click('#fSeries'); await shot('fseries'); await w.click('#kinList button:has-text("201 Charlie")'); await w.waitForFunction(() => StudioFlight.test.state().cargo === 80);
  assert.ok((await code()).includes('Charlie'), 'the flight must not change the ship in the editor'); await w.click('#fEnd'); console.log('ok: upgrades in the test flight');

  await w.click('#libBtn'); await w.click('.lib .cardwrap:has(.card:has-text("Old")) .edit', { force: true }); await w.click('.lib .menu button:has-text("Make it a ship series")'); await until('101 Echo, 201 Foxtrot', 'a folder becomes a series'); assert.ok(fs.existsSync(path.join(libDir, 'Old', 'Tier 2', 'Foxtrot.txt')));
  await w.selectOption('.srsel', 'Birds'); await until('101 Alpha, 201 Charlie, 202 Bravo, 301 Delta', 'choosing a series');
  await w.evaluate(() => StudioDock.float('series')); assert.ok(await w.isVisible('.dfloat #paneSeries .srship')); await shot('float'); await w.evaluate(() => StudioDock.reset()); console.log('ok: a folder of the library, floating window');
  await w.click('.dtab[data-k=series]'); await w.click('#srTop button[aria-label=More]'); await w.click('.srmenu button:has-text("No longer a series")'); await until('101 Echo, 201 Foxtrot', 'the other series is left'); assert.ok(fs.existsSync(path.join(dir, 'Tier 1', 'Alpha.txt')) && !fs.existsSync(path.join(dir, '.shipseries.json')));
  assert.deepEqual(errs, []); await app.evaluate(({ app }) => app.exit(0)); console.log('Ship series: all good');
})().catch(async e => { if (global.page && process.env.SHOTS) await global.page.screenshot({ path: process.env.SHOTS + '/fail.png' }).catch(() => {}); console.error(e); process.exit(1); });
