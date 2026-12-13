// First start: no ship folder is set. Saving a ship, or making a folder in the library, must make "Starblast Ship Studio" in Documents and use it.
// Run as `xvfb-run -a node scripts/e2e-firstrun.js`.
const { _electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
(async () => {
  const root = path.join(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-first-')), home = path.join(out, 'home'); fs.mkdirSync(path.join(home, 'Documents'), { recursive: true });
  const app = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, ELECTRON_USER_DATA: out, HOME: home, XDG_DOCUMENTS_DIR: path.join(home, 'Documents') } });
  const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
  await w.waitForLoadState(); await w.waitForTimeout(3000);
  const docs = await app.evaluate(({ app }) => app.getPath('documents')), lib = path.join(docs, 'Starblast Ship Studio');
  console.log('documents:', docs); assert.ok(!fs.existsSync(lib), 'nothing is made before it is needed');
  // New folder in the library, with no ship folder chosen yet
  await w.click('#libBtn, [data-lib], button:has-text("Library")'); await w.waitForTimeout(1200);
  assert.ok(fs.existsSync(lib), 'the library folder should exist after the library is opened');
  await w.click('.lib .acts button:has-text("New folder")'); await w.fill('.newf input', 'Clan project'); await w.click('.newf button:has-text("Create")'); await w.waitForTimeout(800);
  assert.ok(fs.statSync(path.join(lib, 'Clan project')).isDirectory(), 'the new folder should be inside the library folder');
  console.log('page errors:', errs); await app.evaluate(({ app }) => app.exit(0));
  // Save on a first start: the Save window opens in the new folder
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-first-')), home2 = path.join(out2, 'home'); fs.mkdirSync(path.join(home2, 'Documents'), { recursive: true });
  const app2 = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, ELECTRON_USER_DATA: out2, HOME: home2, XDG_DOCUMENTS_DIR: path.join(home2, 'Documents') } });
  const w2 = await app2.firstWindow(); await w2.waitForLoadState(); await w2.waitForTimeout(3000);
  const lib2 = path.join(await app2.evaluate(({ app }) => app.getPath('documents')), 'Starblast Ship Studio'); assert.ok(!fs.existsSync(lib2));
  await app2.evaluate(({ dialog }) => { global.__def = null; dialog.showSaveDialog = async (a, o) => { global.__def = (o || a).defaultPath; return { canceled: true }; }; });
  await w2.click('#saveBtn'); await w2.waitForTimeout(2000);
  const def = await app2.evaluate(() => global.__def); console.log('Save window opens in:', def);
  assert.ok(def && def.startsWith(lib2) && fs.existsSync(lib2), 'Save should start in the new ship folder');
  await app2.evaluate(({ app }) => app.exit(0));
  console.log('first run e2e: ok');
})().catch(e => { console.error(e); process.exit(1); });
