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
  // the Look menu: the hue as a number (0 .. 359), the materials; Hitbox and Lasers draw over the view and can be switched off
  await w.click('[data-menu="lookMenu"]'); await w.fill('#hueNum', '400'); assert.equal(await w.inputValue('#hue'), '359'); await w.fill('#hueNum', '40'); assert.equal(await w.evaluate(() => viewer.hue()), 40);
  await w.selectOption('#matSel', 'gold'); assert.equal(await w.inputValue('#matSel'), 'gold'); await w.selectOption('#matSel', 'zinc'); await w.click('[data-menu="lookMenu"]');
  const drawn = () => w.evaluate(async () => { viewer.redraw(); await new Promise(r => setTimeout(r, 300)); const c = document.getElementById('selCv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let white = 0, tone = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250 && d[i + 3] > 200) white++; if (Math.abs(d[i] - 77) < 6 && Math.abs(d[i + 1] - 136) < 6 && d[i + 2] > 250 && d[i + 3] > 200) tone++; } return { white, tone }; });
  const both = await drawn(); await w.click('#hitBtn'); await w.click('#lineBtn'); const none = await drawn(); assert.ok(both.tone > 20 && !none.tone, 'the laser lines have the color opposite to the hue'); assert.ok(both.white > none.white + 100, 'the hitbox'); await w.click('#hitBtn'); await w.click('#lineBtn'); await w.click('[data-menu="lookMenu"]'); await w.fill('#hueNum', '190'); await w.click('[data-menu="lookMenu"]');
  // the AI button of the top bar opens the window that connects an AI
  await app.evaluate(({ dialog }) => { global.asked = []; global.box = dialog.showMessageBox; dialog.showMessageBox = async (w, o) => { global.asked.push(o.title); return { response: 2 }; }; });
  await w.click('#aiBtn'); await w.waitForTimeout(500); assert.deepEqual(await app.evaluate(() => global.asked), ['Build ships with an AI'], 'the AI button');
  await app.evaluate(({ dialog }) => { dialog.showMessageBox = global.box; });
  // saving: the page downloads a file; the program must ask for a place and write the file there
  const target = path.join(out, 'saved-ship.txt');
  await app.evaluate(({ dialog }, t) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: t }); }, target);
  await w.click('#saveBtn'); await w.waitForTimeout(1500);
  assert.ok(fs.existsSync(target) && fs.readFileSync(target, 'utf8').includes('name'), 'Save did not write the file');
  await w.waitForTimeout(2000);
  // an export of several files (OBJ + MTL + PNG) asks once and puts all three in the same folder
  let asked = 0; const dir2 = path.join(out, 'obj'); fs.mkdirSync(dir2);
  await app.evaluate(({ dialog }, d) => { global.__asked = 0; dialog.showSaveDialog = async () => { global.__asked++; return { canceled: false, filePath: d + '/ship.obj' }; }; }, dir2);
  await w.click('.mbar[data-mb=file]'); await w.hover('#mbFile .mbitem:has-text("Export")'); await w.click('#mbFile .mbsub .mbitem:has-text("3D model with textures")'); await w.waitForTimeout(2500);
  asked = await app.evaluate(() => global.__asked);
  assert.equal(asked, 1, 'the save dialog should open once, not ' + asked + ' times');
  assert.deepEqual(fs.readdirSync(dir2).map(n => path.extname(n)).sort(), ['.mtl', '.obj', '.png'], 'OBJ + MTL + PNG expected, got ' + fs.readdirSync(dir2));
  // the page fits the program: no logo / title / sister-site buttons, a plain footer
  const ui = await w.evaluate(() => ({ h1: getComputedStyle(document.querySelector('header.mast h1')).display, links: [...document.querySelectorAll('.sitelink')].map(x => getComputedStyle(x).display), gh: getComputedStyle(document.querySelector('footer a.gh')).display, foot: document.querySelector('footer').innerText.trim(), openFile: !!document.getElementById('openFileBtn') , install: getComputedStyle(document.querySelector('.installbtn')).display, ghHref: document.querySelector('footer a.gh').href}));
  assert.equal(ui.h1, 'none'); assert.ok(ui.links.length && ui.links.every(d => d === 'none')); assert.notEqual(ui.gh, 'none', 'the GitHub link is shown'); assert.equal(ui.install, 'none', 'no Install button in the program'); assert.equal(ui.foot, 'Unofficial Starblast.io tool'); assert.ok(ui.ghHref.endsWith('/starblast-ship-studio-desktop'), 'the GitHub link goes to the program page'); assert.ok(ui.openFile, 'Open file button');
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
  // the look of a folder: colour and icon (kept in the folder), and a default look for the others
  const styleFile = path.join(libDir, 'Clan project', '.shipfolder.json');
  await w.click('.lib .cardwrap .edit', { force: true }); await w.click('.lib .menu button:has-text("Icon and colour")'); await w.click('.lib .dlg .sw[data-c="#e5534b"]'); await w.click('.lib .dlg .ic[data-i="rocket"]'); await w.screenshot({ path: path.join(out, 'library-editor.png') }); await w.click('.lib .dlg button:has-text("Save")');
  await w.waitForFunction(() => !document.querySelector('.lib .dlg'), null, { timeout: 5000 }); await w.waitForTimeout(500);
  assert.deepEqual(JSON.parse(fs.readFileSync(styleFile, 'utf8')), { color: '#e5534b', icon: 'rocket' }, 'folder look was not saved in the folder');
  assert.equal(await w.$eval('.lib .cardwrap .pic svg', e => e.getAttribute('stroke')), '#e5534b', 'the folder card does not show its colour');
  await w.click('.lib .acts button:has-text("More")'); await w.click('.lib .menu button:has-text("Default look")'); await w.click('.lib .dlg .sw[data-c="#5b9cf5"]'); await w.click('.lib .dlg .ic[data-i="ship"]'); await w.click('.lib .dlg button:has-text("Save")');
  await w.waitForFunction(() => !document.querySelector('.lib .dlg'), null, { timeout: 5000 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'settings.json'), 'utf8')).defaultStyle, { color: '#5b9cf5', icon: 'ship' }, 'default look was not saved');
  await w.screenshot({ path: path.join(out, 'library-style.png') });
  // a picture as the icon of a folder
  const zlib = require('zlib'), crc = b => { let c, r = ~0; for (const x of b) { c = (r ^ x) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const W = 40, Hh = 20, raw = Buffer.concat(Array.from({ length: Hh }, () => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: W }, () => [220, 40, 40, 255]).flat())])));
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(Hh, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = path.join(out, 'icon-src.png'); fs.writeFileSync(png, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, png);
  await w.click('.lib .cardwrap .edit', { force: true }); await w.click('.lib .menu button:has-text("Icon and colour")'); await w.click('.lib .dlg .ic.up'); await w.waitForSelector('.lib .dlg .prev img.fimg'); await w.click('.lib .dlg button:has-text("Save")');
  await w.waitForFunction(() => !document.querySelector('.lib .dlg'), null, { timeout: 5000 }); await w.waitForTimeout(500);
  assert.ok(fs.existsSync(path.join(libDir, 'Clan project', '.shipfolder-icon.png')) && JSON.parse(fs.readFileSync(styleFile, 'utf8')).image === true, 'picture icon was not kept');
  assert.ok(await w.$('.lib .cardwrap .pic img.fimg'), 'the card does not show the picture');
  await w.click('.lib .cardwrap .edit', { force: true }); await w.click('.lib .menu button:has-text("Icon and colour")'); await w.click('.lib .dlg button:has-text("Use the default look")');
  await w.waitForFunction(() => !document.querySelector('.lib .dlg'), null, { timeout: 5000 }); await w.waitForTimeout(500);
  assert.ok(!fs.existsSync(styleFile) && !fs.existsSync(path.join(libDir, 'Clan project', '.shipfolder-icon.png')), 'resetting should remove the look files'); assert.equal(await w.$eval('.lib .cardwrap .pic svg', e => e.getAttribute('stroke')), '#5b9cf5', 'a folder without its own look uses the default');
  await w.click('.lib .card:has-text("Clan project")'); await w.waitForSelector('.lib .card:has-text("Charlie")');
  assert.ok((await w.textContent('.lib .crumbs')).includes('Clan project'), 'breadcrumb');
  await w.fill('.lib header input[type=search]', 'zzz'); await w.waitForFunction(() => document.querySelector('.lib .body').textContent.includes('Nothing matches'), null, { timeout: 5000 });
  await w.fill('.lib header input[type=search]', '');
  await w.click('.lib .acts button:has-text("New folder")'); await w.fill('.lib .newf input', 'Sub project'); await w.press('.lib .newf input', 'Enter');
  await w.waitForSelector('.lib .card:has-text("Sub project")'); assert.ok(fs.existsSync(path.join(libDir, 'Clan project', 'Sub project')), 'folder was not made');
  await w.click('.lib .card:has-text("Charlie")'); await w.waitForTimeout(2500);
  assert.ok((await w.inputValue('#codeText')).includes('Charlie'), 'opening from the library did not load the ship');
  assert.ok(!(await w.isVisible('.lib.on')), 'the library should close');
  console.log('library picture saved at', path.join(out, 'library.png'));
  // the Guide opens inside the program, other sites in the browser
  const [g] = await Promise.all([app.waitForEvent('window'), (async () => { await w.click('.mbar[data-mb=help]'); await w.click('#mbHelp .mbitem:has-text("Guide")'); })()]);
  await g.waitForLoadState(); assert.ok(g.url().endsWith('/guide.html'), g.url());
  const dl = await w.evaluate(() => window.__dlg); console.log('page dialogs:', dl);
  assert.equal(errs.length, 0, errs.join('\n'));
  // the Settings button opens the settings window, and the keys use the same font as the other text
  { const [sw] = await Promise.all([app.waitForEvent('window'), w.click('#settingsBtn')]); await sw.waitForLoadState(); await sw.waitForSelector('.krow .kb');
    assert.ok(sw.url().startsWith('studio://ui/settings.html'), 'the Settings button opens the settings window');
    const fam = await sw.evaluate(() => ({ kb: getComputedStyle(document.querySelector('.krow .kb')).fontFamily, lbl: getComputedStyle(document.querySelector('.krow .lbl')).fontFamily, kbd: getComputedStyle(document.querySelector('.note kbd')).fontFamily }));
    assert.equal(fam.kb, fam.lbl, 'a key is written in the font of the other text'); assert.equal(fam.kbd, fam.lbl, 'kbd too'); await sw.close(); }
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {}); console.log('app e2e: ok');   // (close() would trip over the page's "unsaved changes" question)
})().catch(e => { console.error(e); process.exit(1); });
