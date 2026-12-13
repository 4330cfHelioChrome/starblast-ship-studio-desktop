// Autosave: unsaved work is written to a recovery file, and offered again after a crash. Run as `xvfb-run -a node scripts/e2e-autosave.js`.
const { _electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
(async () => {
  const root = path.join(__dirname, '..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-auto-')), ud = path.join(out, 'ud'), home = path.join(out, 'home'); fs.mkdirSync(path.join(home, 'Documents'), { recursive: true });
  const launch = () => _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', ], env: { ...process.env, ELECTRON_USER_DATA: ud, HOME: home, USERPROFILE: home, XDG_DOCUMENTS_DIR: path.join(home, 'Documents') } });
  const app = await launch(), w = await app.firstWindow(); await w.waitForLoadState(); await w.waitForTimeout(4000);
  const dir = path.join(ud, 'autosave'), files = () => fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  assert.equal(files().length, 0, 'nothing before an edit');
  await w.evaluate(() => { const t = document.getElementById('codeText'); t.value = t.value + '\n// autosave-marker'; t.dispatchEvent(new Event('input', { bubbles: true })); });
  await w.waitForTimeout(2500);
  assert.equal(files().length, 1, 'an edit should make a recovery file');
  assert.ok(fs.readFileSync(path.join(dir, files()[0]), 'utf8').includes('autosave-marker'));
  console.log('ok: recovery file written');
  const pid = app.process().pid; process.kill(pid, 'SIGKILL'); await new Promise(r => setTimeout(r, 1500));      // a crash: nothing is cleaned up
  assert.equal(files().length, 1, 'the recovery file survives a crash');
  // second start: the recovery file is picked up and the program asks (the question blocks, so only look at the effects)
  const p = require('child_process').spawn(require('electron'), [root, '--no-sandbox'], { env: { ...process.env, ELECTRON_USER_DATA: ud, HOME: home }, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 6000));
  assert.equal(files().length, 0, 'the recovery file is taken over at the next start');
  assert.equal(p.exitCode, null, 'the program waits for the answer');
  p.kill('SIGKILL');
  console.log('ok: offered again after a crash');
  console.log('app e2e autosave: ok');
})().catch(e => { console.error(e); process.exit(1); });
