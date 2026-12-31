// Starts the real program and builds ships with the real MCP server of the website: every change must appear in the open window, and no work of the user may be lost.
// Needs a screen (on a server: `xvfb-run -a node scripts/e2e-link.js [path to starblast-ship-studio]`).
const { _electron } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const root = path.join(__dirname, '..'), web = path.resolve(process.argv[2] || path.join(root, '..', 'starblast-ship-studio')), out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-e2e-link-')), ships = path.join(out, 'Starblast Ships');
  process.env.SHIP_STUDIO_LINK = path.join(out, 'link.sock'); process.env.SHIP_STUDIO_DIR = ships; process.env.SHIP_STUDIO_URL = 'http://127.0.0.1:9/'; process.env.SHIP_STUDIO_HOME = path.join(out, 'home');
  const S = require(path.join(web, 'mcp', 'server.js')), run = async (name, args) => { const r = await S.call(name, args); assert.ok(!r.isError, name + ': ' + r.content[0].text); return JSON.parse(r.content[0].text); };
  const app = await _electron.launch({ executablePath: require('electron'), args: [root, '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], env: { ...process.env, ELECTRON_USER_DATA: out } });
  const w = await app.firstWindow(), errs = []; app.on('window', x => x.on('pageerror', e => errs.push(e.message))); w.on('pageerror', e => errs.push(e.message)); await w.waitForLoadState(); await sleep(4500);
  const code = x => x.inputValue('#codeText'), title = x => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().map(b => b.getTitle()), 0), studios = () => app.windows().filter(x => /index\.html/.test(x.url())), file = n => path.join(ships, n + '.txt');
  const type = (x, f) => x.evaluate(f => { const e = document.getElementById('codeText'); e.value = f[0] === '+' ? e.value + f.slice(1) : f; e.dispatchEvent(new Event('input', { bubbles: true })); }, f);

  const idle = async x => { await sleep(400); await x.waitForFunction(() => !AiBuild.playing(), null, { timeout: 20000 }); await sleep(900); };
  const { spawnSync } = require('child_process'), hello = spawnSync('node', [path.join(out, 'home', 'server.js')], { input: '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n', encoding: 'utf8', timeout: 20000 }).stdout.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(hello[0].result.serverInfo.version, JSON.parse(fs.readFileSync(path.join(out, 'home', 'current.json'), 'utf8')).version); assert.equal(hello[1].result.tools.length, S.TOOLS.length); console.log('ok: the program puts its MCP server in place, and it starts');
  let r = await run('start_ship', { name: 'Raptor', template: 'fighter' }); assert.match(r.studio_program, /on the screen/); assert.equal(studios().length, 1, 'the first window has only the ship of a new start: it is used');
  await w.waitForFunction(() => AiBuild.playing()); const seen = new Set(); let shot = false; while (await w.evaluate(() => AiBuild.playing())) { const f = await w.evaluate(() => viewer.model().faces.length + ' ' + document.getElementById('aiBuild').textContent); seen.add(f); if (f.includes('(5 of') && !shot) { shot = true; await sleep(350); await w.screenshot({ path: path.join(out, 'building.png') }); } await sleep(60); }
  console.log('ok: it is built in front of the user:', [...seen].filter((x, i) => i % 3 === 0).join(' | ')); assert.ok(seen.size >= 4, 'part by part'); await idle(w); assert.equal(await code(w), fs.readFileSync(file('Raptor'), 'utf8')); assert.ok((await title()).some(t => t.startsWith('Raptor.txt')), String(await title())); console.log('ok: a new ship appears in the open window');
  const t0 = Date.now(); r = await run('edit_ship', { name: 'Raptor', changes: [{ do: 'set', path: 'size', value: 2.5 }] }); assert.match(r.studio_program, /on the screen/); console.log('ok: a change appears in', Date.now() - t0, 'ms');
  await idle(w); assert.ok(/size: 2\.5/.test(await code(w)) && /vertices/.test(await w.textContent('#codeStatus'))); assert.ok(!(await title()).some(t => t.startsWith('•')), 'a change of the AI is a saved one'); await w.screenshot({ path: path.join(out, 'link.png') });

  await type(w, '+\n# mine'); await sleep(1500); r = await run('edit_ship', { name: 'Raptor', changes: [{ do: 'set', path: 'size', value: 3 }] }); assert.match(r.studio_program, /unsaved/); assert.ok((await code(w)).includes('# mine'), 'the work of the user stays');
  r = await run('open_in_studio', { name: 'Raptor' }); assert.equal(r.opened, false); assert.equal(r.page, undefined, 'no browser'); console.log('ok: unsaved changes of the user stay');
  r = await run('start_ship', { name: 'Second', template: 'ram' }); assert.equal(studios().length, 2, 'a window with unsaved work is not used'); const w2 = studios().find(x => x !== w); await idle(w2); assert.equal((await code(w2)).trim(), fs.readFileSync(file('Second'), 'utf8').trim()); assert.ok((await code(w)).includes('# mine'));
  await run('edit_ship', { name: 'Second', changes: [{ do: 'set', path: 'size', value: 1.75 }] }); await idle(w2); assert.ok(/size: 1\.75/.test(await code(w2))); console.log('ok: another ship gets its own window');
  r = await run('start_ship', { name: 'Third', template: 'fighter' }); await run('edit_ship', { name: 'Third', changes: [{ do: 'set', path: 'size', value: 1.9 }] }); await idle(w2); assert.ok(/size: 1\.9/.test(await code(w2)), 'the second change follows the first'); assert.equal(studios().length, 2, 'a saved ship of the AI makes room'); assert.ok(/Third/.test(await code(w2)));

  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(b => /Third/.test(b.getTitle())).close(); }); await sleep(1200); assert.equal(studios().length, 1);
  r = await run('edit_ship', { name: 'Third', changes: [{ do: 'set', path: 'size', value: 1.1 }] }); assert.match(r.studio_program, /closed/); assert.equal(studios().length, 1); r = await run('open_in_studio', { name: 'Third' }); assert.equal(r.opened, true); assert.equal(studios().length, 2); console.log('ok: a closed window comes back only on request');
  assert.equal(errs.length, 0, errs.join('\n')); await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  console.log('app e2e link: ok; screenshot', path.join(out, 'link.png'));
})().catch(e => { console.error(e); process.exit(1); });
