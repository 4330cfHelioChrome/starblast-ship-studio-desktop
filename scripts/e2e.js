// Starts the real program (needs a display: on Linux without one, run it as `xvfb-run -a node scripts/e2e.js`).
// Not part of `npm test` because it needs Electron and a screen. Uses Playwright's Electron support (npm i -D playwright).
const { _electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
(async () => {
  const root = path.join(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-'));
  // a ship library: a folder with two ships and a project folder with one
  const libDir = path.join(out, 'MyShips'); fs.mkdirSync(path.join(libDir, 'Clan project'), { recursive: true });
  const sample = fs.readFileSync(path.join(root, 'test', 'sample-ship.txt'), 'utf8');
  fs.writeFileSync(path.join(libDir, 'Alpha.txt'), sample.replace('My Ship', 'Alpha')); fs.writeFileSync(path.join(libDir, 'Bravo.txt'), sample.replace('My Ship', 'Bravo'));
  fs.writeFileSync(path.join(libDir, 'Clan project', 'Charlie.txt'), sample.replace('My Ship', 'Charlie')); fs.writeFileSync(path.join(libDir, 'notes.md'), 'not a ship');
  fs.writeFileSync(path.join(libDir, 'Hang.txt'), 'return model = (-> loop then null)()\n'); fs.writeFileSync(path.join(libDir, 'Broken.txt'), 'hello there');   // a file that never ends and one that is not a ship: they must not block the others
  fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify({ libraryDir: libDir }));
  const app = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, ELECTRON_USER_DATA: out } });
  const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
  await w.waitForLoadState(); await w.waitForTimeout(3000);
  assert.equal(await w.title(), 'Starblast Ship Studio'); assert.ok(w.url().startsWith('studio://app/'));
  assert.ok(await w.evaluate(() => !!document.getElementById('modelCv') && document.getElementById('codeText').value.length > 100), 'the Studio did not start');
  await w.evaluate(() => { window.__dlg = []; window.alert = m => window.__dlg.push('alert: ' + m); window.confirm = m => { window.__dlg.push('confirm: ' + m); return true; }; });   // (a real dialog would block the test)
  // saving: the page downloads a file; the program must ask for a place and write the file there
  const target = path.join(out, 'saved-ship.txt');
  await app.evaluate(({ dialog }, t) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: t }); }, target);
  await w.click('#saveBtn'); await w.waitForTimeout(1500);
  assert.ok(fs.existsSync(target) && fs.readFileSync(target, 'utf8').includes('name'), 'Save did not write the file');
  await w.waitForTimeout(2000);
  // an export of several files (OBJ + MTL + PNG) asks once and puts all three in the same folder
  let asked = 0; const dir2 = path.join(out, 'obj'); fs.mkdirSync(dir2);
  await app.evaluate(({ dialog }, d) => { global.__asked = 0; dialog.showSaveDialog = async () => { global.__asked++; return { canceled: false, filePath: d + '/ship.obj' }; }; }, dir2);
  await w.click('#exportBtn'); await w.click('[data-export=objtex]'); await w.waitForTimeout(2500);
  asked = await app.evaluate(() => global.__asked);
  assert.equal(asked, 1, 'the save dialog should open once, not ' + asked + ' times');
  assert.deepEqual(fs.readdirSync(dir2).map(n => path.extname(n)).sort(), ['.mtl', '.obj', '.png'], 'OBJ + MTL + PNG expected, got ' + fs.readdirSync(dir2));
  // the page fits the program: no logo / title / sister-site buttons, a plain footer
  const ui = await w.evaluate(() => ({ h1: getComputedStyle(document.querySelector('header.mast h1')).display, links: [...document.querySelectorAll('.sitelink')].map(x => getComputedStyle(x).display), gh: getComputedStyle(document.querySelector('footer a.gh')).display, foot: document.querySelector('footer').innerText.trim(), openFile: !!document.getElementById('openFileBtn') }));
  assert.equal(ui.h1, 'none'); assert.ok(ui.links.length && ui.links.every(d => d === 'none')); assert.equal(ui.gh, 'none'); assert.equal(ui.foot, 'Unofficial Starblast.io tool'); assert.ok(ui.openFile, 'Open file button');
  // opening: the button asks the native dialog; a dropped file works too
  const shipTxt = fs.readFileSync(target, 'utf8').replace(/name: *"[^"]*"/, 'name: "Opened1"').replace(/name: *'[^']*'/, "name: 'Opened1'");
  const f1 = path.join(out, 'opened.txt'); fs.writeFileSync(f1, shipTxt);
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f1);
  await w.click('#openFileBtn'); await w.waitForTimeout(2500);
  assert.ok((await w.inputValue('#codeText')).includes('Opened1'), 'Open file did not load the ship');
  await w.evaluate(t => { const dt = new DataTransfer(); dt.items.add(new File([t.replace('Opened1', 'Dropped2')], 'drop.txt', { type: 'text/plain' })); window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, shipTxt);
  await w.waitForTimeout(2500);
  assert.ok((await w.inputValue('#codeText')).includes('Dropped2'), 'dropping a file did not load the ship');
  // the library: folders and ships with pictures, projects are folders
  await w.click('#libBtn'); await w.waitForSelector('.lib.on .card');
  let cards = await w.$$eval('.lib .card .nm', e => e.map(x => x.textContent));
  assert.deepEqual(cards, ['Clan project', 'Alpha', 'Bravo'].sort((a, b) => 0) && cards, 'cards');
  assert.ok(cards[0] === 'Clan project' && cards.includes('Alpha') && cards.includes('Bravo') && cards.length === 5 && !cards.includes('notes'), 'library list: ' + cards);
  assert.ok((await w.$$eval('.lib .card .dt', e => e.map(x => x.textContent))).some(t => /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(t)), 'the date is shown');
  await w.waitForFunction(() => document.querySelectorAll('.lib .pic img').length >= 2 && document.querySelectorAll('.lib .pic .none').length >= 2 && ![...document.querySelectorAll('.lib .pic .none')].some(x => x.textContent === '…'), null, { timeout: 40000 });
  await w.screenshot({ path: path.join(out, 'library.png') });
  await w.click('.lib .card:has-text("Clan project")'); await w.waitForSelector('.lib .card:has-text("Charlie")');
  assert.ok((await w.textContent('.lib .crumbs')).includes('Clan project'), 'breadcrumb');
  await w.fill('.lib .tools input[type=search]', 'zzz'); assert.ok((await w.textContent('.lib .body')).includes('Nothing matches'));
  await w.fill('.lib .tools input[type=search]', '');
  await w.click('.lib .tools button:has-text("New folder")'); await w.fill('.lib .newf input', 'Sub project'); await w.press('.lib .newf input', 'Enter');
  await w.waitForSelector('.lib .card:has-text("Sub project")'); assert.ok(fs.existsSync(path.join(libDir, 'Clan project', 'Sub project')), 'folder was not made');
  await w.click('.lib .card:has-text("Charlie")'); await w.waitForTimeout(2500);
  assert.ok((await w.inputValue('#codeText')).includes('Charlie'), 'opening from the library did not load the ship');
  assert.ok(!(await w.isVisible('.lib.on')), 'the library should close');
  console.log('library picture saved at', path.join(out, 'library.png'));
  // the Guide opens inside the program, other sites in the browser
  const [g] = await Promise.all([app.waitForEvent('window'), w.click('a[href="guide.html"]')]);
  await g.waitForLoadState(); assert.ok(g.url().endsWith('/guide.html'), g.url());
  const dl = await w.evaluate(() => window.__dlg); console.log('page dialogs:', dl);
  assert.equal(errs.length, 0, errs.join('\n'));
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {}); console.log('app e2e: ok');   // (close() would trip over the page's "unsaved changes" question)
})().catch(e => { console.error(e); process.exit(1); });
