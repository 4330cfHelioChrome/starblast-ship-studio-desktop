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
  .lib .cardwrap { position: relative; display: flex; flex-direction: column; }
  .lib .cardwrap > .card { flex: 1; }
  .lib .cardwrap .edit { position: absolute; top: 6px; right: 6px; width: 28px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; background: rgba(14,16,20,.85); color: var(--text, #e8eaee); border: 1px solid var(--line2, #2b313b); cursor: pointer; opacity: 0; font: inherit; }
  .lib .cardwrap:hover .edit, .lib .cardwrap .edit:focus-visible { opacity: 1; }
  .lib .cardwrap .edit:hover { border-color: #8a93a0; }
  .lib .cardwrap .edit svg { width: 16px; height: 16px; }
  .lib .pic.dir img.fimg { width: 100%; height: 100%; object-fit: cover; }
  .lib .dlg { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center; background: rgba(6,8,11,.7); }
  .lib .dlg .panel { width: min(520px, 92%); max-height: 94%; overflow: auto; background: var(--bg, #0e1014); border: 1px solid var(--line2, #2b313b); padding: 16px; box-shadow: 0 12px 40px rgba(0,0,0,.6); }
  .lib .dlg h3 { margin: 0 0 12px; font-size: 13px; letter-spacing: .1em; text-transform: uppercase; }
  .lib .dlg h4 { margin: 14px 0 6px; font-size: 12px; color: var(--dim, #8a93a0); letter-spacing: .08em; text-transform: uppercase; font-weight: 600; }
  .lib .dlg .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .lib .sw { width: 28px; height: 28px; border: 2px solid transparent; cursor: pointer; padding: 0; }
  .lib .sw[aria-pressed=true] { border-color: #fff; }
  .lib .ic { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; background: var(--panel, #151921); border: 1px solid var(--line2, #2b313b); cursor: pointer; padding: 0; color: var(--text, #e8eaee); font: inherit; font-size: 11px; }
  .lib .ic[aria-pressed=true] { border-color: #fff; }
  .lib .ic svg { width: 24px; height: 24px; }
  .lib .ic img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .lib .dlg .prev { width: 150px; margin: 10px 0 0; }
  .lib .dlg .foot { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; flex-wrap: wrap; }
  .lib .dlg input[type=color] { width: 34px; height: 30px; padding: 0; border: 1px solid var(--line2, #2b313b); background: none; cursor: pointer; }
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
  const PATHS = {
    folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z',
    ship: 'M12 3 20 20 12 16.5 4 20z',
    rocket: 'M12 3c3 2 5 5 5 9l-2 3H9l-2-3c0-4 2-7 5-9z M9 15l-2 4 M15 15l2 4 M12 9.5h.01',
    star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z',
    flag: 'M6 21V4 M6 5h11l-2 4 2 4H6',
    shield: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
    bolt: 'M13 3 5 14h6l-1 7 8-11h-6z',
    cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12 4 7.5',
    wrench: 'M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2-.5-.5-2z',
    crown: 'M4 18h16 M4 18 3 8l5 4 4-7 4 7 5-4-1 10',
    target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 12h.01',
    gem: 'M6 4h12l3 5-9 11L3 9z M3 9h18 M9 4l-2 5 5 11 5-11-2-5',
  };
  const ICONS = Object.keys(PATHS), DEFAULT_COLOR = '#8a93a0';
  const svg = (icon, color, sw) => `<svg viewBox="0 0 24 24" fill="none" stroke="${color || 'currentColor'}" stroke-width="${sw || 1.4}" stroke-linejoin="round" stroke-linecap="round"><path d="${PATHS[icon] || PATHS.folder}"/></svg>`;
  const PALETTE = ['#8a93a0', '#e5534b', '#e8943a', '#e3c34a', '#6fcf6f', '#4fc3b0', '#4fb3e8', '#5b9cf5', '#a07af0', '#e87ab4'];
  const styleOf = (own, def) => ({ color: (own && own.color) || (def && def.color) || DEFAULT_COLOR, icon: (own && own.icon) || (def && def.icon) || 'folder', image: own && own.image || null });
  const dirPic = (pic, st) => {                                                    // the picture area of a folder card: its colour, icon or picture
    pic.classList.add('dir'); pic.style.background = `color-mix(in srgb, ${st.color} 16%, #0b0d11)`;
    if (st.image) { const im = new Image(); im.className = 'fimg'; im.alt = ''; im.src = st.image; pic.append(im); } else pic.innerHTML = svg(st.icon, st.color, 1.5);
  };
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
      mk('Default look', 'Set the colour and icon that folders have unless you change them one by one', () => data && data.root && editStyle(null)),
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


  // the window for the look of one folder (or of every folder that has no look of its own)
  function editStyle(x) {                                                          // x: a folder entry, or null for the default look
    const def = data.defaultStyle || {}, cur = x ? styleOf(x.style, def) : styleOf(def, null);
    let color = cur.color, icon = cur.icon, image = cur.image, newImage;           // newImage: undefined = as is, null = remove, string = a new picture
    const dlg = E('div', 'dlg'), panel = E('div', 'panel'); dlg.append(panel);
    panel.append(E('h3', '', x ? 'Folder look: ' + x.name : 'Default look of the folders'));
    const prev = E('div', 'card prev'); const pic = E('div', 'pic'); prev.append(pic); const pm = E('div', 'meta'); pm.append(E('div', 'nm', x ? x.name : 'Folder'), E('div', 'dt', 'preview')); prev.append(pm);
    const paint = () => { pic.textContent = ''; pic.style.background = ''; dirPic(pic, { color, icon, image }); sw.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === color))); ics.forEach(b => b.setAttribute('aria-pressed', String(!image && b.dataset.i === icon))); imgBtn.setAttribute('aria-pressed', String(!!image)); rm.hidden = !image; };
    panel.append(E('h4', '', 'Colour'));
    const r1 = E('div', 'row'), sw = PALETTE.map(c => { const b = E('button', 'sw'); b.type = 'button'; b.style.background = c; b.dataset.c = c; b.title = c; b.setAttribute('aria-label', 'Colour ' + c); b.onclick = () => { color = c; paint(); }; return b; });
    const cin = E('input'); cin.type = 'color'; cin.value = color; cin.title = 'Any colour'; cin.setAttribute('aria-label', 'Any colour'); cin.oninput = () => { color = cin.value.toLowerCase(); paint(); };
    r1.append(...sw, cin); panel.append(r1);
    panel.append(E('h4', '', 'Icon'));
    const r2 = E('div', 'row'), ics = ICONS.map(i => { const b = E('button', 'ic'); b.type = 'button'; b.dataset.i = i; b.title = i; b.setAttribute('aria-label', 'Icon ' + i); b.innerHTML = svg(i, 'currentColor', 1.5); b.onclick = () => { icon = i; image = null; newImage = x && cur.image ? null : undefined; paint(); }; return b; });
    const imgBtn = E('button', 'ic up'); imgBtn.type = 'button'; imgBtn.title = 'Upload your own picture'; imgBtn.setAttribute('aria-label', 'Upload your own picture'); imgBtn.hidden = !x;
    imgBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4 M7 9l5-5 5 5 M4 16v3.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V16"/></svg>';
    imgBtn.onclick = async () => { const r = await ipcRenderer.invoke('lib:pick-icon'); if (!r) return; if (r.error) { msg.textContent = r.error; return; } msg.textContent = ''; image = r.data; newImage = r.data; paint(); };
    const rm = E('button', 'dbtn ghost', 'Remove the picture'); rm.type = 'button'; rm.onclick = () => { image = null; newImage = null; paint(); };
    r2.append(...ics, imgBtn); panel.append(r2, rm, prev);
    const msg = E('div', 'err'); msg.style.padding = '8px 0 0'; panel.append(msg);
    const foot = E('div', 'foot'); const cancel = E('button', 'dbtn ghost', 'Cancel'), reset = E('button', 'dbtn ghost', x ? 'Use the default look' : 'Back to the standard look'), ok = E('button', 'dbtn', 'Save'); [cancel, reset, ok].forEach(b => (b.type = 'button'));
    foot.append(cancel, reset, ok); panel.append(foot); root.querySelector('.box').append(dlg);
    const close = () => dlg.remove();
    cancel.onclick = close; dlg.addEventListener('mousedown', e => { if (e.target === dlg) close(); });
    dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    const save = async (clear) => {
      const style = clear ? {} : { color, icon: image ? undefined : icon };
      const r = x ? await ipcRenderer.invoke('lib:style-set', join(rel, x.name), style, clear ? null : newImage) : await ipcRenderer.invoke('lib:style-default', style);
      if (r && r.error) { msg.textContent = r.error; return; } close(); load();
    };
    ok.onclick = () => save(false); reset.onclick = () => save(true);
    paint(); ok.focus();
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
      const card = E('button', 'card'); card.type = 'button'; const pic = E('div', 'pic'), meta = E('div', 'meta'); let cell = card;
      if (x.type === 'dir') {
        dirPic(pic, styleOf(x.style, data.defaultStyle));
        const n = [x.ships ? `${x.ships} ship${x.ships > 1 ? 's' : ''}` : '', x.folders ? `${x.folders} folder${x.folders > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'empty';
        meta.append(E('div', 'nm', x.name), E('div', 'dt', n)); card.title = x.name; card.onclick = () => { rel = join(rel, x.name); search.value = ''; load(); };
        cell = E('div', 'cardwrap'); const ed = E('button', 'edit'); ed.type = 'button'; ed.title = 'Change the icon and colour of this folder'; ed.setAttribute('aria-label', 'Change the icon and colour of ' + x.name); ed.innerHTML = svg('wrench', 'currentColor', 1.6);
        ed.onclick = e => { e.stopPropagation(); editStyle(x); };
        cell.append(card, ed); card.addEventListener('contextmenu', e => { e.preventDefault(); editStyle(x); });
      } else {
        pic.append(E('span', 'none', '…')); meta.append(E('div', 'nm', stem(x.name)), E('div', 'dt', fmt(x.mtime))); card.title = x.name;
        card.dataset.rel = join(rel, x.name); pending.push(card);
        card.onclick = async () => { if (await ipcRenderer.invoke('lib:open', card.dataset.rel)) hide(); };
      }
      card.append(pic, meta); grid.append(cell);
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
