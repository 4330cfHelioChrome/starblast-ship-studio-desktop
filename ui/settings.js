(async () => {
  const $ = id => document.getElementById(id);
  let st = await desktop.state(), rec = null;
  function render() {
    const box = $('keys'); box.textContent = '';
    let group = '';
    for (const a of st.actions) {
      if (a.group !== group) { group = a.group; const h = document.createElement('h3'); h.textContent = group; box.append(h); }
      const row = document.createElement('div'); row.className = 'krow';
      const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = a.label;
      const kb = document.createElement('button'); kb.type = 'button'; kb.className = 'kb' + (a.custom ? ' custom' : '') + (a.key ? '' : ' off'); kb.textContent = a.key || 'off'; kb.dataset.id = a.id; kb.title = 'Click, then press the new keys';
      kb.onclick = () => record(kb, a);
      const rs = document.createElement('button'); rs.type = 'button'; rs.className = 'rs'; rs.textContent = 'Reset'; rs.hidden = !a.custom; rs.title = 'Back to ' + (a.def || 'off'); rs.onclick = async () => { st = await desktop.resetKey(a.id); render(); };
      const msg = document.createElement('div'); msg.className = 'msg'; msg.id = 'msg-' + a.id;
      const wrap = document.createElement('div'); wrap.append(row, msg); row.append(lbl, kb, rs); box.append(wrap);
    }
    $('offline').checked = st.offline.enabled;
    $('offInfo').textContent = st.offline.count ? `${st.offline.count} copies are kept (${(st.offline.bytes / 1048576).toFixed(1)} MB).` : 'No copies are kept yet. They are made when Find ship reads something.';
    $('verInfo').textContent = 'Starblast Ship Studio, version ' + st.version;
    $('libInfo').textContent = st.libraryDir ? 'Ship folder: ' + st.libraryDir : 'No ship folder chosen yet.';
  }
  function record(kb, a) {
    if (rec) rec.cancel();
    const msg = $('msg-' + a.id); msg.textContent = ''; msg.className = 'msg';
    kb.classList.add('rec'); kb.textContent = 'Press the keys…';
    const stop = () => { document.removeEventListener('keydown', onKey, true); kb.classList.remove('rec'); kb.textContent = a.key || 'off'; rec = null; };
    const onKey = async e => {
      if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      const bare = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
      if (e.key === 'Escape' && bare) return stop();
      let accel = '';
      if (!((e.key === 'Backspace' || e.key === 'Delete') && bare)) { accel = await desktop.canon(e); if (!accel) { msg.textContent = 'That key cannot be used.'; msg.className = 'msg err'; return stop(); } }
      stop();
      const r = await desktop.setKey(a.id, accel);
      if (r.error) { msg.textContent = r.error; msg.className = 'msg err'; return; }
      st = r.state; render(); if (r.warning) { const m2 = $('msg-' + a.id); m2.textContent = r.warning; m2.className = 'msg warn'; }
    };
    document.addEventListener('keydown', onKey, true); rec = { cancel: stop };
  }
  $('resetAll').onclick = async () => { st = await desktop.resetAll(); render(); };
  $('offline').onchange = async e => { st = await desktop.setOffline(e.target.checked); render(); };
  $('clearCache').onclick = async () => { st = await desktop.clearCache(); render(); };
  $('chooseLib').onclick = async () => { st = await desktop.chooseLibrary(); render(); };
  render();
})();
