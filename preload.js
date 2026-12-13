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
`;

function openText(text, name) {                                   // through the page's own Open code dialog
  const q = id => document.getElementById(id);
  if (!q('openBtn') || !q('pasteText')) return;
  q('openBtn').click();
  q('pasteText').value = text; q('pasteText').dispatchEvent(new Event('input', { bubbles: true }));
  q('pasteGo').click();
  document.title = 'Starblast Ship Studio';
}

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
    openCode.classList.add('ghost'); openCode.textContent = 'Paste code'; openCode.title = 'Paste ship editor code or a modding script';
  }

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
