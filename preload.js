// Runs inside the Studio page (isolated from the page's own scripts). It makes the page fit the program:
//  - no logo / title at the top, no links to the sister sites, a plain footer;
//  - "Open file" button, drag and drop of ship files onto the window, files chosen from the File menu;
// The page's own "Open code" dialog does the reading, so a script with several ships still lets you pick one.
const { ipcRenderer, webUtils } = require('electron');

const CSS = `
  header.mast h1, header.mast .mastr, .sitelink { display: none !important; }
  footer a.gh { display: none !important; }
  .dropmark { position: fixed; inset: 0; z-index: 99999; display: none; align-items: center; justify-content: center; background: rgba(14,16,20,.82);
    color: #e8eaee; font: 600 20px/1.4 "IBM Plex Sans", system-ui, sans-serif; letter-spacing: .06em; border: 2px dashed #6c7686; margin: 14px; pointer-events: none; }
  .dropmark.on { display: flex; }
  .lib { position: fixed; inset: 0; z-index: 9000; display: none; align-items: center; justify-content: center; background: rgba(6,8,11,.72); }
  .lib.on { display: flex; }
  .lib .box { width: min(1040px, 94vw); height: min(720px, 90vh); display: flex; flex-direction: column; background: var(--bg, #0e1014); border: 1px solid var(--line2, #2b313b); box-shadow: 0 20px 60px rgba(0,0,0,.6); }
  .lib header { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--line2, #2b313b); flex-wrap: wrap; }
  .lib h2 { margin: 0 6px 0 0; font-size: 13px; letter-spacing: .12em; text-transform: uppercase; }
  .lib .crumbs { display: flex; align-items: center; gap: 4px; flex: 1 1 260px; flex-wrap: wrap; font-size: 13px; min-width: 0; }
  .lib .crumbs button { background: none; border: 0; color: var(--text, #e8eaee); cursor: pointer; padding: 3px 5px; font: inherit; border-bottom: 1px solid transparent; }
  .lib .crumbs button:hover { border-bottom-color: var(--text, #e8eaee); }
  .lib .crumbs .sep { color: var(--dim, #8a93a0); }
  .lib .crumbs .cur { font-weight: 600; padding: 3px 5px; }
  .lib .tools { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .lib input[type=search], .lib select { background: var(--panel, #151921); color: var(--text, #e8eaee); border: 1px solid var(--line2, #2b313b); padding: 5px 8px; font: inherit; font-size: 13px; }
  .lib input[type=search] { width: 150px; }
  .lib .body { flex: 1; overflow: auto; padding: 14px; }
  .lib .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; }
  .lib .card { display: flex; flex-direction: column; align-items: stretch; text-align: left; background: var(--panel, #151921); border: 1px solid var(--line2, #2b313b); color: var(--text, #e8eaee); cursor: pointer; padding: 0; font: inherit; }
  .lib .card:hover, .lib .card:focus-visible { border-color: #8a93a0; outline: none; }
  .lib .pic { width: 100%; box-sizing: border-box; height: 120px; display: flex; align-items: center; justify-content: center; background: #0b0d11; border-bottom: 1px solid var(--line2, #2b313b); overflow: hidden; }
  .lib .pic img { max-width: 100%; max-height: 100%; display: block; }
  .lib .pic .none { color: var(--dim, #8a93a0); font-size: 12px; letter-spacing: .08em; text-transform: uppercase; }
  .lib .pic.dir svg { width: 54px; height: 54px; color: var(--dim, #8a93a0); }
  .lib .meta { padding: 8px 10px 10px; min-width: 0; }
  .lib .nm { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lib .dt { font-size: 12px; color: var(--dim, #8a93a0); margin-top: 2px; }
  .lib .empty { color: var(--dim, #8a93a0); font-size: 14px; line-height: 1.6; padding: 30px 10px; text-align: center; }
  .lib .empty button { margin-top: 10px; }
  .lib .newf { display: inline-flex; gap: 6px; }
  .lib .err { color: #ff8a80; font-size: 12px; padding: 0 14px 8px; }
  .lib footer { padding: 8px 14px; border-top: 1px solid var(--line2, #2b313b); color: var(--dim, #8a93a0); font-size: 12px; margin: 0; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
`;

function openText(text, name) {                                   // through the page's own Open code dialog
  const q = id => document.getElementById(id);
  if (!q('openBtn') || !q('pasteText')) return;
  q('openBtn').click();
  q('pasteText').value = text; q('pasteText').dispatchEvent(new Event('input', { bubbles: true }));
  q('pasteGo').click();
  document.title = 'Starblast Ship Studio';
}


// ---------- the ship library window ----------
const lib = (() => {
  const E = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let root, box, crumbs, body, err, foot, search, sortSel, rel = '', data = null, io = null, seq = 0;
  const FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/></svg>';
  const fmt = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const join = (a, b) => (a ? a + '/' + b : b);
  const stem = n => n.replace(/\.[^.]+$/, '');

  function build() {
    root = E('div', 'lib'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Ship library');
    box = E('div', 'box');
    const head = E('header'); head.append(E('h2', '', 'Library'));
    crumbs = E('div', 'crumbs');
    const tools = E('div', 'tools');
    search = E('input'); search.type = 'search'; search.placeholder = 'Filter'; search.setAttribute('aria-label', 'Filter the list'); search.oninput = render;
    sortSel = E('select'); sortSel.setAttribute('aria-label', 'Sort ships by'); for (const [v, t] of [['date', 'Newest first'], ['name', 'Name']]) { const o = E('option', '', t); o.value = v; sortSel.append(o); } sortSel.onchange = render;
    const mk = (t, title, fn) => { const b = E('button', 'dbtn ghost', t); b.type = 'button'; b.title = title; b.onclick = fn; return b; };
    tools.append(search, sortSel, mk('New folder', 'Make a folder here (a project)', newFolder), mk('Open in file manager', 'Show this folder in the file manager', () => ipcRenderer.send('lib:reveal', rel)),
      mk('Change folder', 'Choose another ship folder', async () => { if (await ipcRenderer.invoke('lib:choose')) { rel = ''; load(); } }), mk('Close', 'Close (Esc)', hide));
    head.append(crumbs, tools);
    err = E('div', 'err'); err.hidden = true;
    body = E('div', 'body'); foot = E('footer');
    box.append(head, err, body, foot); root.append(box); document.body.appendChild(root);
    root.addEventListener('mousedown', e => { if (e.target === root) hide(); });
    document.addEventListener('keydown', e => { if (root.classList.contains('on') && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); } }, true);
    window.addEventListener('library-changed', () => { rel = ''; if (root.classList.contains('on')) load(); });
  }
  function show() { if (!root) build(); root.classList.add('on'); search.value = ''; load(); }
  function hide() { if (root) root.classList.remove('on'); if (io) io.disconnect(); }
  function toggle() { if (root && root.classList.contains('on')) hide(); else show(); }

  async function load() {
    const my = ++seq; body.textContent = ''; body.append(E('div', 'empty', 'Reading the folder…'));
    const d = await ipcRenderer.invoke('lib:list', rel); if (my !== seq) return;
    data = d; render();
  }
  function newFolder() {
    if (!data || !data.root) return;
    const row = E('span', 'newf'), inp = E('input'); inp.type = 'text'; inp.placeholder = 'Folder name'; inp.setAttribute('aria-label', 'Name of the new folder'); inp.style.cssText = 'background:var(--panel,#151921);color:var(--text,#e8eaee);border:1px solid var(--line2,#2b313b);padding:5px 8px;font:inherit;font-size:13px;width:150px';
    const ok = E('button', 'dbtn', 'Create'); ok.type = 'button'; const no = E('button', 'dbtn ghost', 'Cancel'); no.type = 'button';
    row.append(inp, ok, no); const t = root.querySelector('.tools'); t.prepend(row); inp.focus();
    const done = () => row.remove();
    const go = async () => { const r = await ipcRenderer.invoke('lib:mkdir', rel, inp.value); if (r.error) { err.textContent = r.error; err.hidden = false; inp.focus(); return; } err.hidden = true; done(); load(); };
    ok.onclick = go; no.onclick = done; inp.onkeydown = e => { if (e.key === 'Enter') go(); else if (e.key === 'Escape') { e.stopPropagation(); done(); } };
  }

  function render() {
    if (!root) return;
    err.hidden = true; crumbs.textContent = ''; body.textContent = ''; foot.textContent = '';
    if (io) io.disconnect();
    if (!data || !data.root) {
      const e = E('div', 'empty'); e.append(E('div', '', 'Choose the folder where you keep your ships.'), E('div', '', 'The ships in it are listed here with a picture, and the folders inside it work like projects.'));
      const b = E('button', 'dbtn', 'Choose folder'); b.type = 'button'; b.onclick = async () => { if (await ipcRenderer.invoke('lib:choose')) { rel = ''; load(); } }; e.append(b); body.append(e); return;
    }
    // breadcrumbs: Library name > project > sub project
    const parts = rel ? rel.split('/') : [];
    const crumb = (label, to, last) => { if (last) crumbs.append(E('span', 'cur', label)); else { const b = E('button', '', label); b.type = 'button'; b.onclick = () => { rel = to; load(); }; crumbs.append(b); } };
    crumb(data.name || 'Library', '', !parts.length);
    parts.forEach((p, i) => { crumbs.append(E('span', 'sep', '›')); crumb(p, parts.slice(0, i + 1).join('/'), i === parts.length - 1); });
    if (data.error) { err.textContent = data.error; err.hidden = false; }
    const q = search.value.trim().toLowerCase();
    let list = (data.entries || []).filter(x => !q || x.name.toLowerCase().includes(q));
    if (sortSel.value === 'name') list = [...list.filter(x => x.type === 'dir'), ...list.filter(x => x.type === 'file').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))];
    if (!list.length) { body.append(E('div', 'empty', q ? 'Nothing matches the filter.' : 'This folder has no ships yet. Save a ship here, or make a folder with "New folder".')); }
    const grid = E('div', 'grid'); body.append(grid);
    const pending = [];
    for (const x of list) {
      const card = E('button', 'card'); card.type = 'button'; const pic = E('div', 'pic'), meta = E('div', 'meta');
      if (x.type === 'dir') {
        pic.classList.add('dir'); pic.innerHTML = FOLDER;
        const n = [x.ships ? `${x.ships} ship${x.ships > 1 ? 's' : ''}` : '', x.folders ? `${x.folders} folder${x.folders > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'empty';
        meta.append(E('div', 'nm', x.name), E('div', 'dt', n)); card.title = x.name; card.onclick = () => { rel = join(rel, x.name); search.value = ''; load(); };
      } else {
        pic.append(E('span', 'none', '…')); meta.append(E('div', 'nm', stem(x.name)), E('div', 'dt', fmt(x.mtime))); card.title = x.name;
        card.dataset.rel = join(rel, x.name); pending.push(card);
        card.onclick = async () => { if (await ipcRenderer.invoke('lib:open', card.dataset.rel)) hide(); };
      }
      card.append(pic, meta); grid.append(card);
    }
    const ships = list.filter(x => x.type === 'file').length, dirs = list.filter(x => x.type === 'dir').length;
    foot.append(E('span', '', `${ships} ship${ships === 1 ? '' : 's'}${dirs ? ` · ${dirs} folder${dirs === 1 ? '' : 's'}` : ''}`), E('span', '', 'New ships are saved in the folder you are looking at.'));
    // pictures are drawn when a card comes into view
    io = new IntersectionObserver(es => { for (const en of es) if (en.isIntersecting) { io.unobserve(en.target); thumb(en.target); } }, { root: body, rootMargin: '200px' });
    pending.forEach(c => io.observe(c));
  }
  async function thumb(card) {
    const my = seq, url = await ipcRenderer.invoke('lib:thumb', card.dataset.rel); if (my !== seq || !card.isConnected) return;
    const pic = card.querySelector('.pic'); pic.textContent = '';
    if (url) { const im = new Image(); im.alt = ''; im.src = url; pic.append(im); } else pic.append(E('span', 'none', 'no picture'));
  }
  return { init() {}, toggle, show, hide };
})();

window.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('findShipBtn')) return;            // only the Studio page itself
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const foot = document.querySelector('footer > span'); if (foot) foot.textContent = 'Unofficial Starblast.io tool';

  const bar = document.querySelector('.studiobar'), openCode = document.getElementById('openBtn');
  if (bar && openCode) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dbtn'; b.id = 'openFileBtn'; b.textContent = 'Open file';
    b.title = 'Open a ship file from this computer (Ctrl+O). You can also drop a file on the window.';
    b.onclick = () => ipcRenderer.send('open-dialog');
    openCode.before(b);
    const lb = document.createElement('button'); lb.type = 'button'; lb.className = 'dbtn'; lb.id = 'libBtn'; lb.textContent = 'Library';
    lb.title = 'Your ship folder: pick a ship from a list with pictures (Ctrl+L)'; lb.onclick = () => lib.toggle();
    b.before(lb);
    openCode.classList.add('ghost'); openCode.textContent = 'Paste code'; openCode.title = 'Paste ship editor code or a modding script';
  }

  lib.init();
  ipcRenderer.on('open-text', (e, p) => openText(p.text, p.name));

  // drop a file anywhere on the window
  const mark = document.createElement('div'); mark.className = 'dropmark'; mark.textContent = 'Drop a ship file to open it'; document.body.appendChild(mark);
  const hasFile = e => [...(e.dataTransfer && e.dataTransfer.items || [])].some(i => i.kind === 'file');
  let depth = 0;
  window.addEventListener('dragenter', e => { if (hasFile(e)) { depth++; mark.classList.add('on'); } });
  window.addEventListener('dragleave', e => { if (hasFile(e) && --depth <= 0) { depth = 0; mark.classList.remove('on'); } });
  window.addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
  window.addEventListener('drop', async e => {
    depth = 0; mark.classList.remove('on');
    const files = [...(e.dataTransfer && e.dataTransfer.files || [])];
    if (!files.length || e.defaultPrevented) return;
    const f = files.find(x => !/^image\//.test(x.type)); if (!f) return;        // pictures are for the 3D view (reference images)
    e.preventDefault();
    if (f.size > 5 * 1024 * 1024) { alert('That file is too big for a ship file (over 5 MB).'); return; }
    try { const text = await f.text(); let p = ''; try { p = webUtils.getPathForFile(f); } catch (err) {} if (p) ipcRenderer.send('recent-add', p); openText(text, f.name); }
    catch (err) { alert('Could not read the file: ' + err.message); }
  });
});
