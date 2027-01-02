// Runs inside the Studio page (isolated from the page's own scripts). It makes the page fit the program:
//  - no logo / title at the top, no links to the sister sites, a plain footer;
//  - "Open file" button, drag and drop of ship files onto the window, files chosen from the File menu;
// The page's own "Open code" dialog does the reading, so a script with several ships still lets you pick one.
const { ipcRenderer, webUtils, contextBridge } = require('electron');

// ---------- the Series window of the page (its series.js) asks the program (our series.js) ----------
// The page gets these questions and nothing else; the program checks that every folder and ship it is asked about lies in the ship library.
(() => {
  const ask = what => (...a) => ipcRenderer.invoke('series:' + what, ...a), told = new Set(); let step = () => {};
  ipcRenderer.on('series:changed', () => { for (const f of told) f(); }); ipcRenderer.on('series:progress', (e, p) => step(p));
  contextBridge.exposeInMainWorld('SeriesBridge', {
    ...Object.fromEntries(['state', 'create', 'bring', 'copy', 'adopt', 'folders', 'open', 'addOpen', 'addFiles', 'numbers', 'order', 'next', 'move', 'drop', 'copyMod', 'reveal', 'where', 'show', 'shelf', 'put', 'out', 'links', 'game'].map(k => [k, ask(k)])),
    exportAll: ask('export'), ...Object.fromEntries(['picture', 'shelfPicture', 'sketch'].map(k => [k, (...a) => ask(k)(...a).then(r => (r && r.url) || null)])), on: f => { told.add(f); }, progress: f => { step = f; },
  });
})();

// ---------- the AI button of the top bar: how to connect an AI (MCP). Its dot lights when an AI has shown a ship in this window ----------
function aiButton() {
  const after = document.getElementById('saveBtn'); if (!after) return;
  const b = document.createElement('button'); b.type = 'button'; b.id = 'aiBtn'; b.className = 'dbtn ghost'; b.title = 'Build ships with an AI (MCP)'; b.append('AI', document.createElement('i'));
  b.onclick = () => ipcRenderer.send('ai:connect'); after.after(b);
  ipcRenderer.on('ai:seen', () => b.classList.add('on'));
}
window.addEventListener('DOMContentLoaded', aiButton);

const CSS = `
  #aiBtn { border-color: var(--text, #e8eaee); font-weight: 700; } #aiBtn i { display: inline-block; width: 7px; height: 7px; margin-left: 7px; border-radius: 50%; background: #3a414c; } #aiBtn.on i { background: #6fcf6f; }
  header.mast h1, header.mast .mastr, .sitelink, .installbtn { display: none !important; }
  .dropmark { position: fixed; inset: 0; z-index: 99999; display: none; align-items: center; justify-content: center; background: rgba(14,16,20,.82);
    color: #e8eaee; font: 600 20px/1.4 "IBM Plex Sans", system-ui, sans-serif; letter-spacing: .06em; border: 2px dashed #6c7686; margin: 14px; pointer-events: none; }
  .dropmark.on { display: flex; }
  .shiplist li { align-items: center; }
  .shiplist li .sn { flex: 1; min-width: 0; }
  .shiplist li .shipthumb { width: 46px; height: 32px; flex: none; object-fit: contain; background: #0b0d11; border: 1px solid var(--line2, #2b313b); }
  .shiplist li .shipthumb.none, .shiplist li .shipthumb.bad { visibility: hidden; }
  .shippreview { display: flex; align-items: center; gap: 14px; margin: 0 16px 10px; padding: 8px; height: 100px; box-sizing: border-box; background: #0b0d11; border: 1px solid var(--line2, #2b313b); }
  .shippreview img { width: 140px; height: 84px; object-fit: contain; flex: none; }
  .shippreview .ph { width: 140px; height: 84px; flex: none; display: flex; align-items: center; justify-content: center; color: var(--dim, #8a93a0); font-size: 11px; letter-spacing: .1em; text-transform: uppercase; }
  .shippreview .nm { font-size: 15px; font-weight: 600; }
  .shippreview .dt { font-size: 12px; color: var(--dim, #8a93a0); margin-top: 2px; }
  .toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); z-index: 100000; background: #e8eaee; color: #0e1014; padding: 9px 16px; font: 600 13px/1.3 "IBM Plex Sans", system-ui, sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,.5); max-width: 80vw; pointer-events: none; opacity: 0; transition: opacity .15s; }
  .toast.on { opacity: 1; }
  .lib { position: fixed; inset: 0; z-index: 9000; display: none; align-items: center; justify-content: center; background: rgba(6,8,11,.72); }
  .lib.on { display: flex; }
  .lib .box { width: min(1040px, 94vw); height: min(720px, 90vh); display: flex; flex-direction: column; background: var(--bg, #0e1014); border: 1px solid var(--line2, #2b313b); box-shadow: 0 20px 60px rgba(0,0,0,.6); }
  .lib header { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--line2, #2b313b); }
  .lib h2 { margin: 0 6px 0 0; font-size: 13px; letter-spacing: .12em; text-transform: uppercase; }
  .lib .grow { flex: 1; }
  .lib .xbtn { width: 30px; height: 30px; padding: 0; background: none; border: 1px solid transparent; color: var(--dim, #8a93a0); font: inherit; font-size: 15px; cursor: pointer; }
  .lib .xbtn:hover, .lib .xbtn:focus-visible { color: var(--text, #e8eaee); border-color: var(--line2, #2b313b); outline: none; }
  .lib .bar { display: flex; align-items: center; gap: 12px; padding: 8px 16px; background: var(--panel, #151921); border-bottom: 1px solid var(--line2, #2b313b); }
  .lib .crumbs { display: flex; align-items: center; gap: 2px; flex: 1 1 auto; flex-wrap: wrap; font-size: 14px; min-width: 0; }
  .lib .crumbs button { background: none; border: 0; color: var(--dim, #8a93a0); cursor: pointer; padding: 4px 6px; font: inherit; border-bottom: 1px solid transparent; }
  .lib .crumbs button:hover { color: var(--text, #e8eaee); border-bottom-color: var(--text, #e8eaee); }
  .lib .crumbs .sep { color: var(--dim, #8a93a0); }
  .lib .crumbs .cur { font-weight: 600; padding: 4px 6px; }
  .lib .acts { display: flex; gap: 8px; align-items: center; flex: none; }
  .lib .newslot { padding: 8px 16px; background: var(--panel, #151921); border-bottom: 1px solid var(--line2, #2b313b); }
  .lib .newslot .newf { display: flex; gap: 8px; }
  .lib .newslot .newf input { flex: 1; max-width: 320px; }
  .lib input[type=search], .lib select { background: var(--panel, #151921); color: var(--text, #e8eaee); border: 1px solid var(--line2, #2b313b); padding: 6px 9px; font: inherit; font-size: 13px; }
  .lib input[type=search] { width: 230px; }
  .lib h3.sec { margin: 4px 0 8px; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--dim, #8a93a0); font-weight: 600; }
  .lib .grid + h3.sec { margin-top: 20px; }
  .lib .body { flex: 1; overflow: auto; padding: 16px; }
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
  .lib .menu { position: fixed; z-index: 20; min-width: 190px; background: var(--bg, #0e1014); border: 1px solid var(--line2, #2b313b); box-shadow: 0 10px 30px rgba(0,0,0,.6); padding: 4px 0; }
  .lib .menu button { display: block; width: 100%; text-align: left; background: none; border: 0; color: var(--text, #e8eaee); padding: 7px 14px; font: inherit; font-size: 13px; cursor: pointer; }
  .lib .menu button:hover, .lib .menu button:focus-visible { background: var(--panel, #151921); outline: none; }
  .lib .menu button.danger { color: #ff8a80; }
  .lib .menu hr { border: 0; border-top: 1px solid var(--line2, #2b313b); margin: 4px 0; }
  .lib .card.drop, .lib .crumbs button.drop { outline: 2px dashed #fff; outline-offset: -2px; }
  .lib .dlg input[type=text], .lib .dlg select { width: 100%; box-sizing: border-box; background: var(--panel, #151921); color: var(--text, #e8eaee); border: 1px solid var(--line2, #2b313b); padding: 7px 9px; font: inherit; font-size: 14px; }
  .lib .dlg label.opt { display: flex; gap: 8px; align-items: center; font-size: 14px; padding: 3px 0; }
  .lib .dlg .say { font-size: 13px; color: var(--dim, #8a93a0); line-height: 1.6; margin: 8px 0 0; white-space: pre-wrap; }
  .lib .dt .where { color: var(--dim, #8a93a0); }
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
  .lib footer { padding: 8px 16px; border-top: 1px solid var(--line2, #2b313b); color: var(--dim, #8a93a0); font-size: 12px; margin: 0; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
`;

function openText(text, name) {                                   // through the page's own Open code dialog
  const q = id => document.getElementById(id);
  if (!q('openBtn') || !q('pasteText')) return;
  q('openBtn').click();
  q('pasteText').value = text; q('pasteText').dispatchEvent(new Event('input', { bubbles: true }));
  q('pasteGo').click();
  document.title = 'Starblast Ship Studio';
}


// ---------- the document: which text is "saved", and whether the code differs from it ----------
let savedText = null, lastDirty = false, baselining = false, baseTurn = 0;
const codeVal = () => { const t = document.getElementById('codeText'); return t ? t.value : null; };
function baselineAfter(prev, fileText, hasFile, maxMs) {             // wait until the page has put the new ship in the code box (and it has stopped changing), then take that as "saved"
  const turn = ++baseTurn; baselining = true; const t0 = Date.now(); let last = null, since = 0;
  const done = v => { baselining = false; savedText = v; lastDirty = false; ipcRenderer.send('doc:dirty', false); if (hasFile) ipcRenderer.send('doc:opened', fileText != null && String(v).trim() === String(fileText).trim()); };
  const tick = () => {
    if (turn !== baseTurn) return;                                   // another ship was opened meanwhile: its own wait decides
    const v = codeVal(); if (v === null) { baselining = false; return; }
    if (v !== last) { last = v; since = Date.now(); }
    if ((v !== prev && v && Date.now() - since > 600) || Date.now() - t0 > (maxMs || 6000)) return done(v);
    setTimeout(tick, 150);
  };
  tick();
}
try { document.documentElement.dataset.app = 'desktop ' + ipcRenderer.sendSync('app-version'); } catch (e) {}
let autoSent = null;
setInterval(() => {
  if (savedText === null || baselining) return;
  const v = codeVal(), d = v !== savedText; if (d !== lastDirty) { lastDirty = d; ipcRenderer.send('doc:dirty', d); }
  if (d && v !== autoSent) { autoSent = v; ipcRenderer.send('autosave:put', v); }          // unsaved work is kept in a recovery file (deleted again on save)
  if (!d) autoSent = null;
}, 600);
function toast(text) {
  let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400);
}

// ---------- pictures of the ships in "Find ship": the Ship Index has a picture for many of them (read from where the Ship Index reads it) ----------
const shipPics = (() => {
  const INDEX = 'https://4330cfheliochrome.github.io/starblast-ship-index/ships.json';
  let map = null, loading = null, prev = null;
  const load = () => loading || (loading = fetch(INDEX).then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))).then(d => {
    map = new Map(); const host = typeof d.imageHost === 'string' && /^https:\/\//.test(d.imageHost) ? d.imageHost : '';
    for (const st of d.sets || []) for (const sh of st.ships || []) if (sh.img && host) map.set(sh.name + '|' + st.name, host + sh.img);
    return map;
  }).catch(() => { loading = null; return null; }));
  const keyOf = li => { const n = li.querySelector('.sn'), d = li.querySelector('.dim'); if (!n || !d) return null; return n.textContent + '|' + d.textContent.replace(/^T\d+ · /, ''); };
  function paint() {
    const ul = document.getElementById('shipList'); if (!ul || !map) return;
    let sel = null;
    for (const li of ul.querySelectorAll('li[data-i]')) {
      if (li.querySelector('.shipthumb')) { if (li.hasAttribute('aria-selected')) sel = li; continue; }
      const url = map.get(keyOf(li)), im = document.createElement('img'); im.className = 'shipthumb' + (url ? '' : ' none'); im.alt = '';
      if (url) { im.loading = 'lazy'; im.referrerPolicy = 'no-referrer'; im.dataset.url = url; im.src = url; im.onerror = () => im.classList.add('bad'); } else im.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';
      li.prepend(im); if (li.hasAttribute('aria-selected')) sel = li;
    }
    preview(sel);
  }
  function preview(li) {                                           // a bigger picture of the ship that is highlighted
    const dlg = document.getElementById('findDlg'); if (!dlg) return;
    let box = document.getElementById('shipPreview');
    if (!box) { box = document.createElement('div'); box.id = 'shipPreview'; box.className = 'shippreview'; box.setAttribute('aria-hidden', 'true'); document.getElementById('shipList').before(box); }
    const url = li && map.get(keyOf(li)), key = li ? keyOf(li) : '';
    if (prev === key + '|' + url && box.firstChild) return; prev = key + '|' + url; box.textContent = '';
    const pic = document.createElement('div'); pic.className = 'ph'; pic.textContent = 'No picture';
    if (url) { const im = document.createElement('img'); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = url; im.onerror = () => { im.replaceWith(pic); }; box.append(im); } else box.append(pic);
    const t = document.createElement('div'), nm = document.createElement('div'), dt = document.createElement('div'); nm.className = 'nm'; dt.className = 'dt';
    if (li) { nm.textContent = li.querySelector('.sn').textContent; dt.textContent = li.querySelector('.dim').textContent; } t.append(nm, dt); box.append(t);
  }
  function init() {
    const ul = document.getElementById('shipList'); if (!ul) return;
    load().then(() => { paint(); });
    new MutationObserver(() => { if (map) paint(); }).observe(ul, { childList: true, attributes: true, subtree: true, attributeFilter: ['aria-selected'] });
  }
  return { init };
})();

// ---------- the ship library window ----------
const lib = (() => {
  const E = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  let root, box, crumbs, body, err, foot, search, sortSel, newSlot, rel = '', data = null, io = null, seq = 0, q = '', res = null, menuEl = null, searchT = 0;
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
    // Top row: the name, the search, the sort and the close button. Second row: where you are (the path) on the left, what you can do here on the right.
    const head = E('header'); head.append(E('h2', '', 'Library'), E('span', 'grow'));
    search = E('input'); search.type = 'search'; search.placeholder = 'Search ships and folders'; search.title = 'Searches this folder and the folders inside it'; search.setAttribute('aria-label', 'Search the ships and folders'); search.oninput = onSearch;
    sortSel = E('select'); sortSel.setAttribute('aria-label', 'Sort ships by'); for (const [v, t] of [['date', 'Newest first'], ['name', 'Name A–Z']]) { const o = E('option', '', t); o.value = v; sortSel.append(o); } sortSel.onchange = render;
    const closeBtn = E('button', 'xbtn', '✕'); closeBtn.type = 'button'; closeBtn.title = 'Close (Esc)'; closeBtn.setAttribute('aria-label', 'Close the library'); closeBtn.onclick = hide;
    head.append(search, sortSel, closeBtn);
    const bar = E('div', 'bar'); crumbs = E('div', 'crumbs'); const acts = E('div', 'acts');
    const mk = (t, title, fn, cls) => { const b = E('button', cls || 'dbtn ghost', t); b.type = 'button'; b.title = title; b.onclick = fn; return b; };
    const moreBtn = mk('More ▾', 'Export, show in the file manager, the look of the folders, another ship folder', () => { const r = moreBtn.getBoundingClientRect(); openMenu(r.right - 210, r.bottom + 2, [
      { label: 'Export this folder…', run: exportDialog },
      { label: 'Show in the file manager', run: () => ipcRenderer.send('lib:reveal', rel) },
      { label: 'Default look of folders…', run: () => data && data.root && editStyle(null) },
      '-', { label: 'Choose another ship folder…', run: async () => { if (await ipcRenderer.invoke('lib:choose')) { rel = ''; load(); } } },
    ]); });
    moreBtn.setAttribute('aria-haspopup', 'menu');
    acts.append(mk('New folder', 'Make a folder here (a project)', newFolder), mk('Save ship here', 'Put the ship that is open into this folder', saveHere, 'dbtn'), moreBtn);
    bar.append(crumbs, acts);
    newSlot = E('div', 'newslot'); newSlot.hidden = true;
    err = E('div', 'err'); err.hidden = true;
    body = E('div', 'body'); foot = E('footer');
    box.append(head, bar, newSlot, err, body, foot); root.append(box); document.body.appendChild(root);
    root.addEventListener('mousedown', e => { if (e.target === root) hide(); });
    document.addEventListener('keydown', e => { if (root.classList.contains('on') && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); } }, true);
    window.addEventListener('library-changed', () => { rel = ''; if (root.classList.contains('on')) load(); });
    window.addEventListener('library-refresh', () => { if (root.classList.contains('on')) load(); });
  }
  function show() { if (!root) build(); root.classList.add('on'); search.value = ''; q = ''; res = null; load(); }
  function hide() { if (root) root.classList.remove('on'); if (io) io.disconnect(); }
  function toggle() { if (root && root.classList.contains('on')) hide(); else show(); }

  async function load() {
    const my = ++seq; body.textContent = ''; body.append(E('div', 'empty', 'Reading the folder…'));
    const d = await ipcRenderer.invoke('lib:list', rel); if (my !== seq) return;
    data = d; render();
  }
  function newFolder() {
    if (!data) return;
    const row = E('span', 'newf'), inp = E('input'); inp.type = 'text'; inp.placeholder = 'Folder name'; inp.setAttribute('aria-label', 'Name of the new folder'); inp.style.cssText = 'background:var(--panel,#151921);color:var(--text,#e8eaee);border:1px solid var(--line2,#2b313b);padding:5px 8px;font:inherit;font-size:13px;width:150px';
    const ok = E('button', 'dbtn', 'Create'); ok.type = 'button'; const no = E('button', 'dbtn ghost', 'Cancel'); no.type = 'button';
    row.append(inp, ok, no); newSlot.textContent = ''; newSlot.append(row); newSlot.hidden = false; inp.focus();
    const done = () => { row.remove(); newSlot.hidden = true; };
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
      const r = x ? await ipcRenderer.invoke('lib:style-set', relOf(x), style, clear ? null : newImage) : await ipcRenderer.invoke('lib:style-default', style);
      if (r && r.error) { msg.textContent = r.error; return; } close(); refresh();
    };
    ok.onclick = () => save(false); reset.onclick = () => save(true);
    paint(); ok.focus();
  }

  const relOf = x => x.rel || join(rel, x.name);
  function onSearch() {
    clearTimeout(searchT); q = search.value.trim();
    if (!q) { res = null; render(); return; }
    searchT = setTimeout(async () => { const my = ++seq, r = await ipcRenderer.invoke('lib:search', rel, q); if (my !== seq || search.value.trim() !== q) return; res = r.entries || []; render(r.capped); }, 220);
  }
  async function saveHere() { const r = await ipcRenderer.invoke('lib:save-here', rel); if (r && r.error) { err.textContent = r.error; err.hidden = false; } }

  // ----- small windows and menus -----
  function modal(title) {
    const dlg = E('div', 'dlg'), panel = E('div', 'panel'); dlg.append(panel); panel.append(E('h3', '', title)); box.append(dlg);
    const close = () => dlg.remove();
    dlg.addEventListener('mousedown', e => { if (e.target === dlg) close(); }); dlg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    return { dlg, panel, close };
  }
  const closeMenu = () => { if (menuEl) { menuEl.remove(); menuEl = null; } };
  function openMenu(x0, y0, items) {
    closeMenu(); const m = E('div', 'menu'); m.setAttribute('role', 'menu');
    for (const it of items) { if (it === '-') { m.append(E('hr')); continue; } const b = E('button', it.danger ? 'danger' : '', it.label); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.onclick = () => { closeMenu(); it.run(); }; m.append(b); }
    root.append(m); menuEl = m;
    const w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(6, Math.min(x0, innerWidth - w - 6)) + 'px'; m.style.top = Math.max(6, Math.min(y0, innerHeight - h - 6)) + 'px'; m.querySelector('button').focus();
    setTimeout(() => { const off = e => { if (!m.contains(e.target)) { closeMenu(); document.removeEventListener('mousedown', off, true); } }; document.addEventListener('mousedown', off, true); }, 0);
    m.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); } });
  }
  const refresh = () => { if (q) onSearch(); else load(); };
  const fail = text => { err.textContent = text; err.hidden = false; };
  function menuFor(x, ev) {
    const r = relOf(x), isDir = x.type === 'dir';
    openMenu(ev.clientX, ev.clientY, [
      { label: isDir ? 'Open folder' : 'Open ship', run: () => (isDir ? (() => { rel = r; search.value = ''; q = ''; res = null; load(); })() : ipcRenderer.invoke('lib:open', r).then(ok => ok && hide())) },
      { label: 'Rename…', run: () => renameDialog(x) },
      ...(isDir ? [{ label: 'Icon and colour…', run: () => editStyle(x) }, ...(x.series ? [] : [{ label: 'Make it a ship series', run: async () => { const o = await ipcRenderer.invoke('lib:series', r); if (o.error) fail(o.error); else { hide(); const t = [...document.querySelectorAll('.dtab')].find(b => b.dataset.k === 'series') || document.getElementById('seriesTab'); if (t) t.click(); } } }])] : [{ label: 'Make a copy', run: async () => { const o = await ipcRenderer.invoke('lib:copy', r); if (o.error) fail(o.error); else refresh(); } }]),
      { label: 'Move to…', run: () => moveDialog(x) },
      { label: 'Show in the file manager', run: () => (isDir ? ipcRenderer.send('lib:reveal', r) : ipcRenderer.send('lib:reveal-file', r)) },
      '-', { label: 'Delete…', danger: true, run: () => deleteDialog(x) },
    ]);
  }
  function renameDialog(x) {
    const r = relOf(x), isDir = x.type === 'dir', { panel, close } = modal((isDir ? 'Rename folder' : 'Rename ship') + ': ' + x.name);
    const inp = E('input'); inp.type = 'text'; inp.value = isDir ? x.name : stem(x.name); inp.setAttribute('aria-label', 'New name'); panel.append(inp);
    const msg = E('div', 'err'); msg.style.padding = '8px 0 0'; panel.append(msg);
    const foot2 = E('div', 'foot'), ok = E('button', 'dbtn', 'Rename'), no = E('button', 'dbtn ghost', 'Cancel'); ok.type = no.type = 'button'; foot2.append(no, ok); panel.append(foot2);
    const go = async () => { const o = await ipcRenderer.invoke('lib:rename', r, inp.value); if (o.error) { msg.textContent = o.error; return; } close(); refresh(); };
    ok.onclick = go; no.onclick = close; inp.onkeydown = e => { if (e.key === 'Enter') go(); }; inp.focus(); inp.select();
  }
  function deleteDialog(x) {
    const { panel, close } = modal('Delete ' + x.name + '?');
    panel.append(E('p', 'say', x.type === 'dir' ? 'The folder and everything in it goes to the recycle bin. You can take it back from there.' : 'The ship file goes to the recycle bin. You can take it back from there.'));
    const msg = E('div', 'err'); panel.append(msg);
    const foot2 = E('div', 'foot'), ok = E('button', 'dbtn', 'Move to the recycle bin'), no = E('button', 'dbtn ghost', 'Cancel'); ok.type = no.type = 'button'; foot2.append(no, ok); panel.append(foot2);
    ok.onclick = async () => { const o = await ipcRenderer.invoke('lib:trash', relOf(x)); if (o.error) { msg.textContent = o.error; return; } close(); refresh(); }; no.onclick = close; no.focus();
  }
  async function moveDialog(x) {
    const r = relOf(x), { panel, close } = modal('Move ' + x.name + ' to…'), all = await ipcRenderer.invoke('lib:folders');
    const sel = E('select'); sel.setAttribute('aria-label', 'Folder to move to');
    for (const f of all) { if (x.type === 'dir' && (f.rel === r || f.rel.startsWith(r + '/'))) continue; const o = E('option', '', f.rel ? f.rel : f.label + '  (the library folder)'); o.value = f.rel; sel.append(o); }
    panel.append(sel); const msg = E('div', 'err'); msg.style.padding = '8px 0 0'; panel.append(msg);
    const foot2 = E('div', 'foot'), ok = E('button', 'dbtn', 'Move'), no = E('button', 'dbtn ghost', 'Cancel'); ok.type = no.type = 'button'; foot2.append(no, ok); panel.append(foot2);
    ok.onclick = async () => { const o = await ipcRenderer.invoke('lib:move', r, sel.value); if (o.error) { msg.textContent = o.error; return; } close(); refresh(); }; no.onclick = close; sel.focus();
  }
  function exportDialog() {
    if (!data || !data.root) return;
    const { panel, close } = modal('Export the ships of this folder');
    panel.append(E('p', 'say', 'Every ship file of the folder is turned into the formats you tick, in the folder you choose. Nothing in the library is changed.'));
    panel.append(E('h4', '', 'Which ships'));
    const deep = E('label', 'opt'), dcb = E('input'); dcb.type = 'checkbox'; dcb.checked = true; deep.append(dcb, E('span', '', 'Also the ships in the folders inside it (the folders are kept)')); panel.append(deep);
    panel.append(E('h4', '', 'Formats'));
    const FM = [['mod', 'Modding code (.js)', false], ['code', 'Ship editor code (.txt)', false], ['obj', '3D model (.obj + .mtl)', true], ['fbx', '3D model (.fbx)', false], ['png', 'Picture (.png)', true]], cbs = {};
    for (const [k, t, on] of FM) { const l = E('label', 'opt'), c = E('input'); c.type = 'checkbox'; c.checked = on; cbs[k] = c; l.append(c, E('span', '', t)); panel.append(l); }
    panel.append(E('h4', '', 'Where'));
    let out = ''; const row = E('div', 'row'), pick = E('button', 'dbtn ghost', 'Choose the folder…'), where = E('span', 'say', 'Nothing chosen yet.'); where.style.margin = '0'; pick.type = 'button'; row.append(pick, where); panel.append(row);
    pick.onclick = async () => { const p = await ipcRenderer.invoke('lib:export-choose'); if (p) { out = p; where.textContent = p; } };
    const say = E('div', 'say'); panel.append(say);
    const foot2 = E('div', 'foot'), go = E('button', 'dbtn', 'Export'), no = E('button', 'dbtn ghost', 'Close'), show = E('button', 'dbtn ghost', 'Open the folder'); go.type = no.type = show.type = 'button'; show.hidden = true; foot2.append(no, show, go); panel.append(foot2);
    no.onclick = close; show.onclick = () => ipcRenderer.send('lib:reveal-path', out);
    const onProg = (e, p) => { say.textContent = `Exporting… ${p.done} of ${p.total}`; };
    go.onclick = async () => {
      const formats = FM.map(f => f[0]).filter(k => cbs[k].checked); if (!out) { say.textContent = 'Choose where the files should go.'; return; } if (!formats.length) { say.textContent = 'Tick at least one format.'; return; }
      go.disabled = true; say.textContent = 'Exporting…'; ipcRenderer.on('lib:export-progress', onProg);
      const r = await ipcRenderer.invoke('lib:export-run', rel, { out, formats, deep: dcb.checked }); ipcRenderer.removeListener('lib:export-progress', onProg); go.disabled = false;
      if (r.error) { say.textContent = r.error; return; }
      say.textContent = `${r.written} file${r.written === 1 ? '' : 's'} from ${r.total - r.failed.length} of ${r.total} ship${r.total === 1 ? '' : 's'}.` + (r.failed.length ? `\nCould not be read as ships: ${r.failed.slice(0, 8).join(', ')}${r.failed.length > 8 ? ' …' : ''}` : ''); show.hidden = !r.written;
    };
  }

  // ----- the list -----
  function render(capped) {
    if (!root) return;
    closeMenu(); err.hidden = true; crumbs.textContent = ''; body.textContent = ''; foot.textContent = '';
    if (io) io.disconnect();
    if (!data || !data.root) {
      const e = E('div', 'empty'); e.append(E('div', '', 'Choose the folder where you keep your ships.'), E('div', '', 'The ships in it are listed here with a picture, and the folders inside it work like projects.'));
      const b = E('button', 'dbtn', 'Choose folder'); b.type = 'button'; b.onclick = async () => { if (await ipcRenderer.invoke('lib:choose')) { rel = ''; load(); } }; e.append(b); body.append(e); return;
    }
    // breadcrumbs: Library name > project > sub project (they also take a dragged ship or folder)
    const parts = rel ? rel.split('/') : [];
    const dropTo = (el, to) => {
      el.addEventListener('dragover', ev => { if ([...ev.dataTransfer.types].includes('application/x-ship-rel')) { ev.preventDefault(); el.classList.add('drop'); } });
      el.addEventListener('dragleave', () => el.classList.remove('drop'));
      el.addEventListener('drop', async ev => { ev.preventDefault(); el.classList.remove('drop'); const src = ev.dataTransfer.getData('application/x-ship-rel'); if (!src) return; const o = await ipcRenderer.invoke('lib:move', src, to); if (o.error) fail(o.error); else refresh(); });
    };
    const crumb = (label, to, last) => { if (last) crumbs.append(E('span', 'cur', label)); else { const b = E('button', '', label); b.type = 'button'; b.onclick = () => { rel = to; search.value = ''; q = ''; res = null; load(); }; dropTo(b, to); crumbs.append(b); } };
    crumb(data.name || 'Library', '', !parts.length);
    parts.forEach((p, i) => { crumbs.append(E('span', 'sep', '›')); crumb(p, parts.slice(0, i + 1).join('/'), i === parts.length - 1); });
    if (data.error) { err.textContent = data.error; err.hidden = false; }
    let list = q ? (res || []) : (data.entries || []);
    list = [...list.filter(x => x.type === 'dir'), ...list.filter(x => x.type !== 'dir')];
    if (sortSel.value === 'name') list = [...list.filter(x => x.type === 'dir'), ...list.filter(x => x.type === 'file').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))];
    if (!list.length) { body.append(E('div', 'empty', q ? (res ? 'Nothing matches the search.' : 'Searching…') : 'This folder has no ships yet. Save the open ship here (Save ship here), or make a folder with "New folder".')); }
    const grids = {}, gridFor = type => {                                                // folders and ships are listed in two groups, each with its own heading
      if (!grids[type]) { const n = list.filter(y => y.type === type).length; body.append(E('h3', 'sec', (type === 'dir' ? 'Folders' : 'Ships') + ' · ' + n)); grids[type] = E('div', 'grid'); body.append(grids[type]); }
      return grids[type];
    };
    const pending = [];
    for (const x of list) {
      const card = E('button', 'card'); card.type = 'button'; const pic = E('div', 'pic'), meta = E('div', 'meta'), r = relOf(x); card.draggable = true; card.dataset.rel = r;
      const where = q && x.dirRel ? E('span', 'where', ' · ' + x.dirRel) : null;
      if (x.type === 'dir') {
        dirPic(pic, styleOf(x.style, data.defaultStyle));
        const n = x.series ? 'ship series' : x.ships !== undefined ? ([x.ships ? `${x.ships} ship${x.ships > 1 ? 's' : ''}` : '', x.folders ? `${x.folders} folder${x.folders > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ') || 'empty') : 'folder';
        const dt = E('div', 'dt', n); if (where) dt.append(where); meta.append(E('div', 'nm', x.name), dt); card.title = x.name;
        card.onclick = () => { rel = r; search.value = ''; q = ''; res = null; load(); };
        dropTo(card, r);                                                           // a ship or folder dragged onto a folder card goes into it
      } else {
        pic.append(E('span', 'none', '…')); const dt = E('div', 'dt', fmt(x.mtime)); if (where) dt.append(where); meta.append(E('div', 'nm', stem(x.name)), dt); card.title = x.name; pending.push(card);
        card.onclick = async () => { if (await ipcRenderer.invoke('lib:open', r)) hide(); };
      }
      card.addEventListener('dragstart', ev => { ev.dataTransfer.setData('application/x-ship-rel', r); ev.dataTransfer.effectAllowed = 'move'; });
      card.addEventListener('contextmenu', ev => { ev.preventDefault(); menuFor(x, ev); });
      card.append(pic, meta);
      const cell = E('div', 'cardwrap'), more = E('button', 'edit'); more.type = 'button'; more.title = 'Rename, copy, move, delete…'; more.setAttribute('aria-label', 'More for ' + x.name);
      more.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
      more.onclick = ev => { ev.stopPropagation(); const b = more.getBoundingClientRect(); menuFor(x, { clientX: b.left, clientY: b.bottom + 2 }); };
      cell.append(card, more); gridFor(x.type).append(cell);
    }
    const ships = list.filter(x => x.type === 'file').length, dirs = list.filter(x => x.type === 'dir').length;
    foot.append(E('span', '', `${ships} ship${ships === 1 ? '' : 's'}${dirs ? ` · ${dirs} folder${dirs === 1 ? '' : 's'}` : ''}${q ? ' found' : ''}${capped === true ? ' (the first 300)' : ''}`), E('span', '', 'New ships are saved in the folder you are looking at. Drag a ship onto a folder to move it.'));
    // pictures are drawn when a card comes into view
    io = new IntersectionObserver(es => { for (const en of es) if (en.isIntersecting) { io.unobserve(en.target); thumb(en.target); } }, { root: body, rootMargin: '200px' });
    pending.forEach(c => io.observe(c));
  }
  async function thumb(card) {
    const my = seq, url = await ipcRenderer.invoke('lib:thumb', card.dataset.rel); if (my !== seq || !card.isConnected) return;
    const pic = card.querySelector('.pic'); pic.textContent = '';
    if (url) { const im = new Image(); im.alt = ''; im.src = url; pic.append(im); } else pic.append(E('span', 'none', 'no picture'));
  }
  window.addEventListener('library-export', () => { show(); setTimeout(exportDialog, 400); });
  return { init() {}, toggle, show, hide };
})();

window.addEventListener('DOMContentLoaded', () => {
  if (!document.getElementById('findShipBtn')) return;            // only the Studio page itself
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const foot = document.querySelector('footer > span'); if (foot) foot.textContent = 'Unofficial Starblast.io tool';
  const gh = document.querySelector('footer a.gh'); if (gh) { gh.href = 'https://github.com/4330cfHelioChrome/starblast-ship-studio-desktop'; gh.title = 'GitHub: the program\'s page (source, releases)'; gh.setAttribute('aria-label', 'GitHub repository of the program'); }       // the program's own page (the link opens in the browser)

  const bar = document.querySelector('.studiobar'), openCode = document.getElementById('openBtn');
  if (bar && openCode) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'dbtn'; b.id = 'openFileBtn'; b.textContent = 'Open file';
    b.title = 'Open a ship file from this computer (Ctrl+O). You can also drop a file on the window.';
    b.onclick = () => ipcRenderer.send('open-dialog');
    openCode.before(b);
    const lb = document.createElement('button'); lb.type = 'button'; lb.className = 'dbtn'; lb.id = 'libBtn'; lb.textContent = 'Library';
    lb.title = 'Your ship folder: pick a ship from a list with pictures (Ctrl+L)'; lb.onclick = () => lib.toggle();
    b.before(lb);
    const about = document.getElementById('aboutBtn');                                          // Settings next to Help and Guide
    if (about) {
      const sb = document.createElement('button'); sb.type = 'button'; sb.className = 'helpbtn'; sb.id = 'settingsBtn'; sb.title = 'Settings: the keys of the program, offline use, the ship folder';
      sb.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><path d="M13.15 6.06 L15.06 6.57 L15.06 9.43 L13.15 9.94 L13.01 10.27 L14.00 11.98 L11.98 14.00 L10.27 13.01 L9.94 13.15 L9.43 15.06 L6.57 15.06 L6.06 13.15 L5.73 13.01 L4.02 14.00 L2.00 11.98 L2.99 10.27 L2.85 9.94 L0.94 9.43 L0.94 6.57 L2.85 6.06 L2.99 5.73 L2.00 4.02 L4.02 2.00 L5.73 2.99 L6.06 2.85 L6.57 0.94 L9.43 0.94 L9.94 2.85 L10.27 2.99 L11.98 2.00 L14.00 4.02 L13.01 5.73 Z"/><circle cx="8" cy="8" r="2.1"/></svg> Settings';
      sb.onclick = () => ipcRenderer.send('open-settings'); about.before(sb);
    }
    openCode.classList.add('ghost'); openCode.textContent = 'Paste code'; openCode.title = 'Paste ship editor code or a modding script';
  }

  lib.init();
  shipPics.init();
  ipcRenderer.on('open-text', (e, o) => { const prev = codeVal(); openText(o.text); baselineAfter(prev, o.text, !!o.file); });
  ipcRenderer.on('doc:saved', (e, text) => { savedText = text; lastDirty = false; ipcRenderer.send('doc:dirty', false); });
  ipcRenderer.on('toast', (e, text) => toast(text));
  // the first ship (the Fly, read live) is "saved": the program only counts changes after it
  setTimeout(() => { if (savedText === null) baselineAfter(null, null, false, 9000); }, 800);
  // Save goes through the program (it writes to the same file, or asks where); our own press of the button passes
  const sb = document.getElementById('saveBtn');
  if (sb) sb.addEventListener('click', e => { if (document.documentElement.dataset.allowSave) { delete document.documentElement.dataset.allowSave; return; } e.preventDefault(); e.stopImmediatePropagation(); ipcRenderer.send('save-click'); }, true);
  const nb = document.getElementById('newBtn');
  if (nb) nb.addEventListener('click', () => { const prev = codeVal(); setTimeout(() => { if (codeVal() !== prev) { ipcRenderer.send('doc:new'); baselineAfter(prev, null, false, 4000); } }, 900); });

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
    try { let p = ''; try { p = webUtils.getPathForFile(f); } catch (err) {} if (p) { ipcRenderer.send('open-file', p); return; } const text = await f.text(); const prev = codeVal(); openText(text); baselineAfter(prev, text, false); ipcRenderer.send('doc:new'); }
    catch (err) { alert('Could not read the file: ' + err.message); }
  });
});
