// The Studio's workspace: the part list (outliner), selecting parts by clicking the model, Blender-style move / rotate / scale
// (tools and G / R / S), the properties panel, undo, and the exports. The page gives it the viewer and the code box through `init`.
// The ship is edited as data (ship-edit.js); every change is written back as ship editor code, so the code box always matches.

const Workspace = (() => {
  const E = ShipEdit, $ = id => document.getElementById(id);
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  let api = null, viewer = null;
  let ship = null;                                   // the ship as last read from the code
  let multiOn = false, secOn = false, cut = null, hlMode = 'edges', texPeek = false, cHover = null, gridOn = true, axesOn = true, gHover = null, snapOn = false, snapStep = 5, kindsOff = new Set(), xrayOn = false, lastSub = null, altHeld = false, hoverSec = null, pendingSub = null, subSel = null, sel = [], hidden = new Set(), hover = null, pendingSel = null, tool = 'select', op = null, mouse = null, filter = '';
  let toggleSnap = () => {};
  let hist = [], fut = [], lastKey = '';

  const ids = () => E.parts(ship || {}).map(p => p.id);
  const kindOf = id => E.GROUPS[E.split(id)[0]];
  const active = () => sel[sel.length - 1] || null;

  /* ---------- model building ---------- */
  function withoutHidden(s) {
    const c = E.clone(s);
    for (const id of hidden) E.remove(c, id);
    for (const g of kindsOff) if (g !== 'flames') delete c[g];                   // a whole kind hidden for a moment (Show menu)
    return c;
  }
  // the model, with the cannons at the chosen upgrade level: none (the first number of each pair), full (the last) or the whole range
  let upg = 'full';
  function modelOf(s) {
    const m = ShipModel.build(s);
    if (kindsOff.has('flames')) m.flames = [];
    if (upg !== 'range') { const i = upg === 'none' ? 0 : 1; for (const g of m.guns) { g.damage = [g.damage[i], g.damage[i]]; g.speed = [g.speed[i], g.speed[i]]; } }
    return m;
  }
  const build = s => modelOf(withoutHidden(s));

  /* ---------- committing a change ---------- */
  // The ship object is the truth while you edit with the mouse: a change shows at once (no reading of code again), and the code text is written
  // about a quarter of a second later, when you stop. History keeps snapshots of the ship, not of the code.
  const snap = () => JSON.stringify(ship);
  const history = () => { const c = snap(); if (hist[hist.length - 1] !== c) hist.push(c); if (hist.length > 100) hist.shift(); };
  let codeTimer = 0, pendingGen = false;
  function commit(next, select) {
    history(); fut = []; pendingSel = (typeof select === 'function' || Array.isArray(select)) ? select : sel.slice();
    api.showShip(next); scheduleCode();
  }
  // The code text is only written at once while the Code tab is on screen. Otherwise it waits (until the browser is idle, or the Code tab is opened, or something
  // reads it: Save, Copy, leaving the page): writing it means making CoffeeScript out of the whole ship and coloring it, which on a big ship is a long stall.
  let lastCodeLen = 0;
  const codeShown = () => { const e = $('paneCode'); return !!e && !e.hidden && !e.classList.contains('off'); };
  function scheduleCode() {
    pendingGen = true; clearTimeout(codeTimer);
    codeTimer = setTimeout(() => { if (codeShown() || !window.requestIdleCallback) flush(); else requestIdleCallback(() => flush(), { timeout: 4000 }); }, codeShown() ? (lastCodeLen > 40000 ? 900 : 250) : 1500); syncUndo();     // (a long code text takes long to write and color: wait for a pause)
  }
  // write the code text now (before it is read: saved, copied, exported, edited by hand)
  async function flush() {
    clearTimeout(codeTimer); if (!pendingGen) return; pendingGen = false;
    try {
      const code = api.codeReady() ? api.toCodeSync(ship) : await api.toCode(ship);
      lastCodeLen = code.length; if (!pendingGen) api.setCodeText(code);                                   // (if another edit came meanwhile, its own flush will write)
    } catch (e) { api.status('Code not written: ' + e.message); }
  }
  const mutate = (fn, select) => { const next = E.clone(ship); const r = fn(next); if (r === false) return; commit(next, select); };
  function undo(redo) {
    const from = redo ? fut : hist, to = redo ? hist : fut; if (!from.length) return;
    to.push(snap()); const c = from.pop(); pendingSel = sel.slice(); api.showShip(JSON.parse(c)); scheduleCode(); syncUndo();
  }
  const syncUndo = () => { $('undoBtn').disabled = !hist.length; $('redoBtn').disabled = !fut.length; };

  /* ---------- selection ---------- */
  function setSel(list, keepSub) {
    const set = []; for (const id of list) if (!set.includes(id) && E.partOf(ship, id)) set.push(id);
    refSel = null; sel = set; if (!keepSub) subSel = null; if (lastSub && !set.includes(lastSub.id)) lastSub = null; changed();
  }
  const toggle = id => setSel(sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]);
  function changed() { if (edit) editSync(); scheduleCheck(); renderTree(); renderProps(); viewer.redraw(); codeFocus(true); }

  /* ---------- Check: things likely to go wrong in the game ---------- */
  let checkTimer = 0, checkPanel = null, checkList = [];
  function scheduleCheck() { clearTimeout(checkTimer); checkTimer = setTimeout(updateCheck, 500); }
  function updateCheck() {
    const b = $('checkBtn'); if (!b || !ship) return; checkList = E.validate(ship); const er = checkList.filter(x => x.level === 'error').length;
    b.textContent = checkList.length ? `Check (${checkList.length})` : 'Check ✓'; b.dataset.state = er ? 'error' : checkList.length ? 'warn' : 'ok'; if (checkPanel && !checkPanel.hidden) renderCheck();
  }
  function renderCheck() {
    checkPanel.innerHTML = '<h4>Check the ship</h4>' + (checkList.length ? '<p class="note">Click a line to select that part. These are likely problems, not rules: the game decides.</p>' +
      checkList.map((x, i) => `<button type="button" class="chk ${x.level}" data-i="${i}"><b>${x.level === 'error' ? 'Error' : 'Warning'}</b> ${esc(x.msg)}</button>`).join('') : '<p class="note">Nothing found: every part has its lists, sides and textures in range, and a cannon exists.</p>');
  }
  function toggleCheck() {
    if (!checkPanel) {
      checkPanel = document.createElement('div'); checkPanel.className = 'refpanel chkpanel'; checkPanel.hidden = true; document.body.appendChild(checkPanel);
      checkPanel.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const x = checkList[+b.dataset.i]; if (x && x.id && E.partOf(ship, x.id)) { if (edit) editOff(true); setSel([x.id]); } });
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !checkPanel.hidden) checkPanel.hidden = true; });
      document.addEventListener('pointerdown', e => { if (!checkPanel.hidden && !checkPanel.contains(e.target) && e.target !== $('checkBtn')) checkPanel.hidden = true; }, true);
    }
    checkPanel.hidden = !checkPanel.hidden;
    if (!checkPanel.hidden) { updateCheck(); renderCheck(); const r = $('checkBtn').getBoundingClientRect(); checkPanel.style.left = Math.max(8, Math.min(innerWidth - 348, r.left)) + 'px'; checkPanel.style.top = Math.max(8, r.top - Math.min(checkPanel.offsetHeight, innerHeight * .7) - 6) + 'px'; }
  }

  /* ---------- reference images are kept in this browser (IndexedDB), nothing leaves it ---------- */
  const refDB = (() => {
    let db = null;
    const open = () => new Promise((ok, no) => { if (db) return ok(db); try { const r = indexedDB.open('ship-studio-refs', 1); r.onupgradeneeded = () => r.result.createObjectStore('refs', { keyPath: 'id' }); r.onsuccess = () => { db = r.result; ok(db); }; r.onerror = () => no(r.error); } catch (e) { no(e); } });
    const tx = (mode, f) => open().then(d => new Promise((ok, no) => { const t = d.transaction('refs', mode), s = t.objectStore('refs'), r = f(s); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }));
    return { put: v => tx('readwrite', s => s.put(v)).catch(() => {}), del: id => tx('readwrite', s => s.delete(id)).catch(() => {}), all: () => tx('readonly', s => s.getAll()).catch(() => []) };
  })();
  const refSave = r => { clearTimeout(r._t); r._t = setTimeout(() => { if (!r.blob) return; const { id, name, blob, plane, w, x, y, op, flip, only, behind, show } = r; refDB.put({ id, name, blob, plane, w, x, y, op, flip, only, behind, show }); }, 300); };
  async function refRestore() {
    const all = await refDB.all(); if (!all || !all.length) return; let left = all.length;
    for (const d of all) {
      const url = URL.createObjectURL(d.blob), img = new Image();
      img.onload = () => { refs.push({ ...d, img }); if (!--left) { refs.sort((a, b) => a.id - b.id); refSync(); renderRefs(); } }; img.onerror = () => { left--; }; img.src = url;
    }
  }

  /* ---------- reference images: pictures to trace, in the Workspace like parts but belonging to nothing: not in the code, not in any export, kept in this browser ---------- */
  const refs = []; let refSel = null, refKey = '';
  const PLANE_VIEWS = { front: ['+y', '-y'], side: ['+x', '-x'], top: ['+z', '-z'] };
  const REF_VIEW = { front: '-y', side: '+x', top: '+z' };                                 // the camera view a picture is seen from
  const PLANE_AX = { front: [[0, 1, 0], [0, 0, 1]], side: [[1, 0, 0], [0, 0, 1]], top: [[0, 1, 0], [1, 0, 0]] };      // horizontal and vertical direction of the picture, in model axes
  const PLANE_AXN = { front: ['x', 'z'], side: ['y', 'z'], top: ['x', 'y'] };               // the same, as axis names
  const refById = id => refs.find(r => String(r.id) === String(id));
  const refScale = () => 0.01 * (Number(ship && ship.scale) || 1);
  const refCenter = r => { const [u, v] = PLANE_AX[r.plane], k = refScale(); return [0, 1, 2].map(i => u[i] * r.x * k + v[i] * r.y * k); };
  const refSeen = r => { const av = viewer.axisView(); return r.show && r.img.naturalWidth && !(r.only && !(av && PLANE_VIEWS[r.plane].includes(av))); };
  function refCorners(r) {                                                         // the picture's corners in the model: top left, top right, bottom left, bottom right
    const [u, v] = PLANE_AX[r.plane], ratio = r.img.naturalHeight / r.img.naturalWidth, k = refScale(), hw = r.w / 2 * k, hh = hw * ratio, ox = r.x * k, oy = r.y * k;
    const at = (su, sv) => [0, 1, 2].map(i => u[i] * (ox + su * hw) + v[i] * (oy + sv * hh));
    return [at(-1, 1), at(1, 1), at(-1, -1), at(1, -1)];
  }
  function addRef(file) {
    if (!file || !/^image\//.test(file.type)) return;
    const url = URL.createObjectURL(file), img = new Image(), av = viewer.axisView(), pl = av ? Object.keys(PLANE_VIEWS).find(k => PLANE_VIEWS[k].includes(av)) : 'front';
    img.onload = () => {
      const r = { id: Date.now() + Math.random(), blob: file, name: file.name, img, plane: pl || 'front', w: 100, x: 0, y: 0, op: .5, flip: false, only: true, behind: false, show: true };
      refs.push(r); refSave(r); refSync(); viewer.viewAxis(REF_VIEW[r.plane]); selectRef(r.id);
      viewer.toast(`Reference added to the Workspace and shown in the ${r.plane} view. G moves it, S scales it; it is not part of the ship.`);
    };
    img.onerror = () => { URL.revokeObjectURL(url); viewer.toast('That file is not a picture the browser can read'); };
    img.src = url;
  }
  function selectRef(id) {                                                         // a reference is picked like a part, but instead of a part
    refSel = id; sel = []; subSel = null; if (edit) editOff(true); lastKey = ''; refKey = ''; changed();
  }
  function refSync() {
    const back = refs.some(r => r.behind && r.show), el = $('refCv'); el.hidden = !back;
    viewer.canvas.style.background = back ? 'transparent' : ''; viewer.setBgAlpha(back ? 0 : 1);
    viewer.redraw();
  }
  function drawRefs(g, behind) {
    for (const r of refs) {
      if (r.behind !== behind || !refSeen(r)) continue;
      const [TL0, TR0, BL0] = refCorners(r).map(c => viewer.toScreen(c));
      let TL = TL0, TR = TR0, BL = BL0;
      if (r.flip) { BL = { x: TR.x + BL.x - TL.x, y: TR.y + BL.y - TL.y }; TL = TR0; TR = TL0; }
      const iw = r.img.naturalWidth, ih = r.img.naturalHeight, a = (TR.x - TL.x) / iw, b = (TR.y - TL.y) / iw, c = (BL.x - TL.x) / ih, d = (BL.y - TL.y) / ih;
      if (Math.abs(a * d - b * c) < 1e-6) continue;
      g.save(); g.globalAlpha = r.op; g.transform(a, b, c, d, TL.x, TL.y); g.drawImage(r.img, 0, 0); g.restore();
    }
  }
  function drawRefSel(g) {                                                         // the frame round the selected reference
    const r = refById(refSel); if (!r || !refSeen(r)) return;
    const [A, B, C, D] = refCorners(r).map(c => viewer.toScreen(c)); g.save(); g.setLineDash([6, 4]); g.lineWidth = 3; g.strokeStyle = 'rgba(8,10,14,.6)';
    const path = () => { g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.lineTo(D.x, D.y); g.lineTo(C.x, C.y); g.closePath(); }; path(); g.stroke(); g.lineWidth = 1.6; g.strokeStyle = '#fff'; path(); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#fff'; for (const q of [A, B, C, D]) g.fillRect(q.x - 3, q.y - 3, 6, 6); g.restore();
  }
  function refAt(p) {                                                              // the reference under a point of the view (the last one added is on top)
    for (let n = refs.length - 1; n >= 0; n--) {
      const r = refs[n]; if (!refSeen(r)) continue; const [A, B, C] = refCorners(r).map(c => viewer.toScreen(c));
      const ex = B.x - A.x, ey = B.y - A.y, fx = C.x - A.x, fy = C.y - A.y, det = ex * fy - ey * fx; if (Math.abs(det) < 1e-6) continue;
      const dx = p.x - A.x, dy = p.y - A.y, s = (dx * fy - dy * fx) / det, t = (ex * dy - ey * dx) / det;
      if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return r;
    }
    return null;
  }
  function paintRefs(w, h, d) {                                                   // the pictures behind the model go on their own canvas under it
    const cv = $('refCv'); if (cv.hidden) return;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); drawRefs(g, true);
  }
  const renderRefs = () => { renderTree(); if (refSel) { refKey = ''; renderProps(); } };
  function removeRef(id) { const i = refs.findIndex(r => String(r.id) === String(id)); if (i < 0) return; refDB.del(refs[i].id); refs.splice(i, 1); if (String(refSel) === String(id)) { refSel = null; lastKey = ''; } refSync(); changed(); }
  function refProps(box) {                                                         // Properties of the selected reference
    const r = refById(refSel); if (!r) { refSel = null; return; }
    const num = x => String(Math.round(x * 100) / 100), key = 'ref|' + r.id;
    if (refKey === key && box.querySelector('[data-rk]')) { box.querySelectorAll('input[data-rk]').forEach(i => { if (i === document.activeElement) return; const k = i.dataset.rk; if (i.type === 'checkbox') i.checked = !!r[k]; else if (i.type !== 'range') i.value = num(r[k]); }); return; }
    refKey = key; lastKey = key;
    box.innerHTML = `<div class="who"><span class="pname">${esc(r.name)}</span><span class="dim">reference picture</span></div>
      <p class="note dim hint">For tracing only: it is not a part of the ship, is not in the code and is never exported. G moves it, S scales it (or use the handles).</p>
      <h3>Picture</h3><div class="grid">
        <label class="fld wide"><span>Seen from</span><select data-rk="plane">${['front', 'side', 'top'].map(p => `<option value="${p}"${p === r.plane ? ' selected' : ''}>${p[0].toUpperCase() + p.slice(1)} view</option>`).join('')}</select></label>
        <label class="fld wide"><span>Opacity</span><input type="range" data-rk="op" min="0.05" max="1" step="0.05" value="${r.op}"></label></div>
      <h3>Transform</h3><div class="grid">
        <label class="fld"><span>Size</span><input type="text" data-rk="w" value="${num(r.w)}" autocomplete="off" spellcheck="false"></label>
        <label class="fld"><span>${PLANE_AXN[r.plane][0].toUpperCase()}</span><input type="text" data-rk="x" value="${num(r.x)}" autocomplete="off" spellcheck="false"></label>
        <label class="fld"><span>${PLANE_AXN[r.plane][1].toUpperCase()}</span><input type="text" data-rk="y" value="${num(r.y)}" autocomplete="off" spellcheck="false"></label></div>
      <h3>Show</h3><div class="refopts">
        <label><input type="checkbox" data-rk="show"${r.show ? ' checked' : ''}> Visible</label><label><input type="checkbox" data-rk="flip"${r.flip ? ' checked' : ''}> Flip left / right</label>
        <label><input type="checkbox" data-rk="only"${r.only ? ' checked' : ''}> Only in its view</label><label><input type="checkbox" data-rk="behind"${r.behind ? ' checked' : ''}> Behind the ship</label></div>
      <div class="refbtns"><button type="button" class="dbtn ghost" data-ra="go">Go to view</button><button type="button" class="dbtn ghost" data-ra="del">Remove</button></div>`;
  }
  function bindRefProps() {
    const box = $('props');
    box.addEventListener('input', e => {
      const k = e.target.dataset && e.target.dataset.rk; if (!k) return; const r = refById(refSel); if (!r) return;
      if (e.target.tagName === 'SELECT') { r[k] = e.target.value; setTimeout(() => { viewer.viewAxis(REF_VIEW[r.plane]); refKey = ''; renderProps(); }, 0); }
      else if (e.target.type === 'checkbox') r[k] = e.target.checked;
      else { const v = k === 'op' ? parseFloat(e.target.value) : E.evalExpr(e.target.value); if (!Number.isFinite(v)) return; r[k] = k === 'w' ? Math.max(1, v) : v; }
      refSave(r); refSync(); if (k === 'show') renderTree();
    });
    box.addEventListener('click', e => { const a = e.target.closest('[data-ra]'); if (!a) return; const r = refById(refSel); if (!r) return; if (a.dataset.ra === 'go') viewer.viewAxis(REF_VIEW[r.plane]); else removeRef(r.id); });
    const cvv = viewer.canvas;
    $('refFile').onchange = e => { [...e.target.files].forEach(addRef); e.target.value = ''; };
    cvv.addEventListener('dragover', e => { if ([...(e.dataTransfer && e.dataTransfer.items || [])].some(i => i.kind === 'file')) e.preventDefault(); });
    cvv.addEventListener('drop', e => { const f = [...(e.dataTransfer && e.dataTransfer.files || [])].filter(x => /^image\//.test(x.type)); if (f.length) { e.preventDefault(); f.forEach(addRef); } });
  }
  function updateRefOp(m) {                                                        // G / S on a reference: only the picture's own x, y and size change
    const r = op.ref, k = 1 / refScale(), c = op.c, b = op.base0; let txt = '';
    if (op.type === 'move') {
      const [a1, a2] = PLANE_AXN[r.plane], dx = m.x - op.m0.x, dy = m.y - op.m0.y, O = viewer.toScreen(c);
      const sv = a => { const S = viewer.toScreen(add3(c, AX[a], .1)); return [(S.x - O.x) * 10, (S.y - O.y) * 10]; }, s1 = sv(a1), s2 = sv(a2);
      const grid = t => (snapNow() && snapMode === 'grid' ? Math.round(t * k / snapStep) * snapStep / k : t); let t1 = 0, t2 = 0;
      if (op.num !== '' && Number.isFinite(parseFloat(op.num))) { const n = parseFloat(op.num) / k; if (op.axis === a2) t2 = n; else t1 = n; }
      else if (op.axis === a1 || op.axis === a2) { const sc2 = op.axis === a1 ? s1 : s2, l2 = sc2[0] * sc2[0] + sc2[1] * sc2[1] || 1, t = grid((dx * sc2[0] + dy * sc2[1]) / l2); if (op.axis === a1) t1 = t; else t2 = t; }
      else { const det = s1[0] * s2[1] - s1[1] * s2[0] || 1e-9; t1 = grid((dx * s2[1] - dy * s2[0]) / det); t2 = grid((s1[0] * dy - s1[1] * dx) / det); }
      r.x = Math.round((b.x + t1 * k) * 100) / 100; r.y = Math.round((b.y + t2 * k) * 100) / 100; txt = `${a1.toUpperCase()}: ${r.x}  ${a2.toUpperCase()}: ${r.y}`;
    } else {
      let f; const O = viewer.toScreen(c);
      if (op.num !== '' && Number.isFinite(parseFloat(op.num))) f = parseFloat(op.num);
      else { const r0 = Math.hypot(op.m0.x - O.x, op.m0.y - O.y), ref = Math.max(r0, 120), r1 = Math.hypot(m.x - O.x, m.y - O.y); f = Math.max(.05, 1 + (r1 - r0) / ref); if (snapNow()) f = Math.round(f * 10) / 10; }
      f = Math.max(.01, Math.round(f * 1000) / 1000); r.w = Math.max(1, Math.round(b.w * f * 100) / 100); txt = `×${f}  size ${r.w}`;
    }
    const line = $('opLine'); line.hidden = false; line.dataset.op = '1'; line.textContent = `${op.type === 'move' ? 'Move' : 'Scale'} reference  ${txt}   (X / Y / Z: one axis · type a number · Enter or click: confirm · Esc: cancel)`;
    refSync();
  }

  /* ---------- options: pivot, snap target, proportional and mirror editing ---------- */
  let pivot = 'median', snapMode = 'grid', propOn = false, propR = 30, mirOn = false, wrapOn = false;
  const OPTKEY = 'ship-studio:opts';
  let qualNow = 'fast';
  const PIVOTS = [['median', 'Middle of the selection'], ['individual', 'Each part by itself'], ['origin', 'Ship origin']];
  function cyclePivot() { const i = PIVOTS.findIndex(p => p[0] === pivot), n = PIVOTS[(i + 1) % PIVOTS.length]; pivot = n[0]; $('pivotSel').value = pivot; saveOpts(); viewer.toast('Pivot: ' + n[1]); viewer.redraw(); }
  function saveOpts(q) { if (q) qualNow = q; try { localStorage.setItem(OPTKEY, JSON.stringify({ pivot, snapMode, propRad: propR, mirOn, wrapOn, qual: qualNow })); } catch (e) {} }
  function initOpts() {
    let qual = 'fast';
    try { const o = JSON.parse(localStorage.getItem(OPTKEY) || '{}'); if (o.pivot) pivot = o.pivot; if (o.snapMode) snapMode = o.snapMode; if (o.propRad >= 2) propR = Math.min(400, o.propRad); mirOn = !!o.mirOn; wrapOn = !!o.wrapOn; if (o.qual) qual = o.qual; } catch (e) {}
    propOn = false; qualNow = qual;                                           // proportional editing always starts off
    $('qualSel').value = qual; viewer.setQuality(qual); $('qualSel').onchange = e => { qual = e.target.value; viewer.setQuality(qual); saveOpts(qual); };
    const set = () => { $('pivotSel').value = pivot; $('snapTo').value = snapMode; $('propOn').checked = propOn; $('propR').value = String(Math.round(propR)); $('mirOn').checked = mirOn; $('wrapOn').checked = wrapOn; };
    set();
    $('pivotSel').onchange = e => { pivot = e.target.value; saveOpts(); viewer.redraw(); }; $('snapTo').onchange = e => { snapMode = e.target.value; saveOpts(); };
    $('propOn').onchange = e => { propOn = e.target.checked; saveOpts(); viewer.redraw(); }; $('propR').onchange = e => { setPropR(+e.target.value, true); };
    $('flameOn').onchange = e => { viewer.setFlameAnim(e.target.checked); };
    $('mirOn').onchange = e => { mirOn = e.target.checked; saveOpts(); }; $('wrapOn').onchange = e => { wrapOn = e.target.checked; saveOpts(); };
    const pb = () => $('propBtn').setAttribute('aria-pressed', String(propOn)); pb();
    window.__setProp = () => { propOn = !propOn; set(); pb(); saveOpts(); viewer.redraw(); viewer.toast('Proportional editing ' + (propOn ? 'on' : 'off') + (edit ? '' : ' (it works on the rings in Edit mode)')); };
    $('propBtn').onclick = () => window.__setProp(); $('propOn').addEventListener('change', pb);
  }
  const smooth = x => x * x * (3 - 2 * x);
  // Proportional editing reaches every ring whose middle is within a radius (in the units of the ship code) of a selected ring's middle: the circle drawn in the 3D view.
  const PROP_MIN = 2, PROP_MAX = 400;
  function setPropR(v, fromInput) {
    if (!Number.isFinite(v)) return; propR = Math.max(PROP_MIN, Math.min(PROP_MAX, v)); if (!fromInput || +$('propR').value !== propR) $('propR').value = String(Math.round(propR * 10) / 10);
    saveOpts(); viewer.redraw();
  }
  const dataUnit = () => 0.01 * (Number(ship && ship.scale) || 1);           // model units per data unit (the numbers in the code)
  function ringMid(sc, m) { let x = 0, y = 0, z = 0; for (const i of sc.v) { const p = m.vertices[i]; x += p[0]; y += p[1]; z += p[2]; } const n = sc.v.length || 1; return [x / n, y / n, z / n]; }
  function ringDists() {                                                      // every ring of the part with its distance to the nearest selected ring (0 = selected)
    const m = viewer.model(), side = edit.secs[0].side, set = new Set(edit.secs.map(s => s.sec));
    const all = m ? m.sections.filter(x => x.key === edit.id && x.side === side) : [];
    const mids = new Map(all.map(sc => [sc.sec, ringMid(sc, m)])), pick = all.filter(sc => set.has(sc.sec)).map(sc => mids.get(sc.sec)), u = dataUnit();
    return all.map(sc => { const c = mids.get(sc.sec); return { sec: sc.sec, side, d: set.has(sc.sec) ? 0 : pick.length ? Math.min(...pick.map(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) / u : Infinity }; });   // in data units
  }
  function ringTargets(dists) {                                               // the selected rings (weight 1) and, with proportional editing, those within the radius (weight falling off)
    const out = [];
    for (const r of dists || ringDists()) { if (r.d === 0) out.push({ sec: r.sec, side: r.side, w: 1 }); else if (propOn && r.d < propR) out.push({ sec: r.sec, side: r.side, w: smooth(1 - r.d / propR) }); }
    return out;
  }
  // the circles on the screen: one round each selected ring, as wide as the radius (a sphere seen from the camera)
  function propCircles() {
    if (!propOn || !edit || edit.pt || !edit.secs.length) return [];
    const m = viewer.model(); if (!m) return [];
    const proj = viewer.projector(), out = [];
    for (const s of edit.secs.slice(0, 8)) {
      const sc = m.sections.find(x => x.key === edit.id && sameSec(x, s)); if (!sc) continue;
      const c = ringMid(sc, m), o = proj(c); if (o.w <= 0) continue;
      const u = dataUnit(), d = [[u, 0, 0], [0, u, 0], [0, 0, u]].map(v => { const q = proj([c[0] + v[0], c[1] + v[1], c[2] + v[2]]); return Number.isFinite(q.x) ? (q.x - o.x) ** 2 + (q.y - o.y) ** 2 : 0; });
      const pxu = Math.sqrt((d[0] + d[1] + d[2]) / 2);                    // pixels per data unit
      if (pxu > 0) out.push({ x: o.x, y: o.y, pxu, r: propR * pxu });
    }
    return out;
  }
  let propDrag = null, propHot = false;
  const propEdge = p => propCircles().find(c => Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - c.r) <= 8) || null;
  function drawPropCircles(g) {
    propCircles().forEach((c, i) => {
      g.save(); g.beginPath(); g.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,210,122,.07)'; g.fill();
      g.setLineDash(propDrag || propHot ? [] : [7, 5]); g.strokeStyle = propDrag || propHot ? '#ffe3a8' : 'rgba(255,210,122,.85)'; g.lineWidth = propDrag || propHot ? 2.5 : 1.5; g.stroke();
      g.setLineDash([]); g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(c.x + c.r, c.y, 3.5, 0, Math.PI * 2); g.fill();
      g.font = '11px system-ui, sans-serif'; g.fillStyle = 'rgba(255,226,170,.95)'; g.textAlign = 'left'; if (!i) g.fillText(Math.round(propR * 10) / 10 + ' units', c.x + c.r + 8, c.y + 4);
      g.restore();
    });
  }
  const mixF = (F, w) => (typeof F === 'number' ? 1 + (F - 1) * w : { x: 1 + (F.x - 1) * w, y: 1 + (F.y - 1) * w, z: 1 + (F.z - 1) * w });
  const partnerOf = id => {                                                   // the other half of a separated pair: name_L or name_mirror
    const [g, k] = E.split(id), base = k.replace(/_(L|mirror\d*)$/, '');
    for (const c of base !== k ? [base] : [k + '_L', k + '_mirror']) if (c !== k && E.partOf(ship, g + '.' + c)) return g + '.' + c;
    return null;
  };
  // points of the model other parts offer to snap to (screen positions are worked out once: the camera does not move during an operation)
  function snapCandidates(skip) {
    const m = viewer.model(); if (!m) return null; const out = [], P = projected(m), xs = [], ys = [];
    for (let i = 0; i < m.vertices.length; i++) { if (skip.has(i)) continue; const q = P[i]; if (q.w <= 0) continue; out.push(m.vertices[i]); xs.push(q.x); ys.push(q.y); }
    return { v: out, xs, ys };
  }
  function snapPoint(vec) {
    const c = op.c, S = viewer.toScreen(add3(c, vec)), cd = op.cand; let bi = -1, bd = 18 * 18;
    for (let i = 0; i < cd.xs.length; i++) { const dx = cd.xs[i] - S.x, dy = cd.ys[i] - S.y, d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) { op.snapT = null; return vec; }
    const T = cd.v[bi], d = [T[0] - c[0], T[1] - c[1], T[2] - c[2]]; op.snapT = T;
    if (op.axis) { const a = AX[op.axis], t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return a.map(x => x * t); }
    if (op.plane) { const a = AX[op.plane], t = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return d.map((x, i) => x - a[i] * t); }
    return d;
  }

  /* ---------- Edit mode (Tab): the sections and points of one part; the other parts turn see-through ---------- */
  let edit = null;                                                           // { id, secs: [{sec, side}], pt: {sec, side, u} | null }
  const sameSec = (a, b) => a.sec === b.sec && a.side === b.side;
  function editSync() {                                                       // keep only what still exists; one ring selected = the usual single-section panel
    const m = viewer.model();
    if (!E.partOf(ship, edit.id) || sel.length !== 1 || sel[0] !== edit.id) { editOff(true); return; }
    if (m) {
      const has = s => m.sections.some(x => x.key === edit.id && x.sec === s.sec && x.side === s.side);
      edit.secs = edit.secs.filter(has); if (edit.pt && !has(edit.pt)) edit.pt = null;
    }
    subSel = !edit.pt && edit.secs.length === 1 ? { id: edit.id, ...edit.secs[0] } : null; if (subSel) lastSub = { ...subSel };
  }
  function editOn() {
    const id = active(); const m = viewer.model();
    if (!id || !m || !m.sections.some(x => x.key === id)) { viewer.toast('Select a body, wing or ring first, then press Tab'); return; }
    edit = { id, secs: [], pt: null }; sel = [id]; subSel = null; viewer.setGhost(id); $('editBtn').setAttribute('aria-pressed', 'true'); lastKey = ''; changed();
    viewer.toast(`Edit mode: ${E.split(id)[1]}. Click a ring (Shift adds, Alt+click one point), G moves, S scales. Tab leaves.`);
  }
  function editOff(quiet) {
    if (!edit) return; edit = null; subSel = null; viewer.setGhost(null); $('editBtn').setAttribute('aria-pressed', 'false'); lastKey = '';
    if (!quiet) changed(); else viewer.redraw();
  }
  const ringCount = () => { const m = viewer.model(); return m ? m.sections.filter(x => x.key === edit.id && x.side === (edit.secs[0] ? edit.secs[0].side : 1)).length : 0; };
  function editDel() {                                                        // X: delete the selected rings (at least two stay)
    const n = ringCount(), list = [...new Set(edit.secs.map(s => s.sec))].sort((a, b) => b - a);
    if (n - list.length < 2) { viewer.toast('A part needs at least two sections'); return; }
    const id = edit.id; edit.secs = []; mutate(s => { let ok = false; for (const i of list) ok = E.removeSection(s, id, i) || ok; return ok ? undefined : false; }, [id]);
  }
  function editDup(grab = true) {                                             // Shift+D: copy the selected rings and pick them up (G-like) at once
    const id = edit.id, list = [...new Set(edit.secs.map(s => s.sec))].sort((a, b) => a - b), side = edit.secs.length ? edit.secs[0].side : 1; if (!list.length) return;
    edit.secs = list.map((q, j) => ({ sec: q + j + 1, side }));
    mutate(s => { let ok = false; list.slice().reverse().forEach(q => { ok = E.dupSection(s, id, q) || ok; }); return ok ? undefined : false; }, [id]);
    if (grab) { if (!mouse) mouse = { x: viewer.rect().width / 2, y: viewer.rect().height / 2 }; if (startOp('move', null)) viewer.toast('Copied: move the new rings, click to place them (Esc keeps them where they were copied)'); }
  }
  function editSubdivide() {                                                  // W: a new ring in the middle of every gap between two selected neighbouring rings
    const id = edit.id, set = new Set(edit.secs.map(s => s.sec)), side = edit.secs.length ? edit.secs[0].side : 1, segs = [...set].filter(q => set.has(q + 1)).sort((a, b) => a - b);
    if (!segs.length) { viewer.toast('Select two neighbouring rings, then press W'); return; }
    const before = c => segs.filter(q => q < c).length;
    const keep = [...set].map(q => q + before(q)), made = segs.map(q => q + 1 + before(q)); edit.secs = [...new Set([...keep, ...made])].sort((a, b) => a - b).map(q => ({ sec: q, side }));
    mutate(s => { let ok = false; for (const q of segs.slice().reverse()) ok = E.cutSegment(s, id, q, 1) || ok; return ok ? undefined : false; }, [id]);
  }
  function editFill() {                                                       // F: close the open end of the part (a ring at an end gets a flat cap)
    const id = edit.id, n = ringCount(), side = edit.secs.length ? edit.secs[0].side : 1, set = new Set(edit.secs.map(s => s.sec)); let start = false, endd = false;
    if (!set.has(0) && !set.has(n - 1)) { viewer.toast('Select a ring at an end of the part (the first or the last), then press F'); return; }
    mutate(s => { if (set.has(n - 1)) endd = !!E.capSection(s, id, n - 1); if (set.has(0)) start = !!E.capSection(s, id, 0); return start || endd ? undefined : false; }, [id]);
    if (!start && !endd) { viewer.toast('That end is already closed (its width and height are 0)'); return; }
    edit.secs = [...(start ? [{ sec: 0, side }] : []), ...(endd ? [{ sec: n + (start ? 1 : 0), side }] : [])]; changed();
    viewer.toast('Filled: the end is closed by a flat ring. M merges rings into a point.');
  }
  function editMerge() {                                                      // M: the selected rings come together at their middle, as one point
    if (!edit.secs.length) { viewer.toast('Select the rings to merge, then press M'); return; }
    const id = edit.id, list = [...new Set(edit.secs.map(s => s.sec))];
    mutate(s => (E.mergeSections(s, id, list) ? undefined : false), [id]); viewer.toast(`Merged ${list.length} ring${list.length > 1 ? 's' : ''} at their center`);
  }
  function editBevel(t) {                                                     // Ctrl+B: cut the corner at the selected rings (not the end ones)
    const id = edit.id, side = edit.secs.length ? edit.secs[0].side : 1, list = [...new Set(edit.secs.map(s => s.sec))].sort((a, b) => a - b), n = ringCount(), ok = list.filter(q => q > 0 && q < n - 1);
    if (!ok.length) { viewer.toast('Select a ring that is not at the end of the part, then press Ctrl+B'); return; }
    edit.secs = ok.flatMap((q, j) => [{ sec: q + j, side }, { sec: q + j + 1, side }]);
    mutate(s => { let r = false; for (const q of ok.slice().reverse()) r = E.bevelSection(s, id, q, t) || r; return r ? undefined : false; }, [id]);
    viewer.toast('Bevel: the corner is cut. Press Ctrl+B again for a finer cut, or G to shape it.');
  }
  function editExtrude() {                                                    // E: copy the selected rings and carry them along the ship, like extruding the end face
    if (!edit.secs.length) { viewer.toast('Click a ring first (the end ring is the end face), then press E'); return; }
    const id = edit.id, n = ringCount(), side = edit.secs[0].side, list = [...new Set(edit.secs.map(s => s.sec))].sort((a, b) => a - b), runs = [];
    for (const q of list) { const r = runs[runs.length - 1]; if (r && r.hi === q - 1) r.hi = q; else runs.push({ lo: q, hi: q }); }
    let off = 0, sel2 = [];                                                    // every run of neighbouring rings is copied as one block, on the open side: after the last ring (the start end: before the first)
    for (const r of runs) { r.before = r.lo === 0 && r.hi < n - 1; const len = r.hi - r.lo + 1, a = r.lo + off; for (let k = 0; k < len; k++) sel2.push({ sec: (r.before ? a : a + len) + k, side }); off += len; }
    mutate(s => { let ok = false; runs.slice().reverse().forEach(r => { ok = E.dupRun(s, id, r.lo, r.hi, r.before) || ok; }); return ok ? undefined : false; }, [id]); edit.secs = sel2;
    if (edit.secs.length && startOp('move', 'y')) viewer.toast('Extrude: move with the mouse, click to confirm, Esc cancels');
  }
  function growRings(more) {                                                  // Ctrl is not needed: Numpad + / - select the next / previous rings, or fewer
    const n = ringCount(); if (!edit.secs.length) return; const side = edit.secs[0].side, cur = new Set(edit.secs.map(s => s.sec)); let nx;
    if (more) { nx = new Set(cur); for (const q of cur) { if (q > 0) nx.add(q - 1); if (q < n - 1) nx.add(q + 1); } }
    else nx = new Set([...cur].filter(q => cur.has(q - 1) && cur.has(q + 1)));                     // fewer: the rings at the ends of each run drop out
    edit.pt = null; edit.secs = [...nx].sort((a, b) => a - b).map(q => ({ sec: q, side })); lastKey = ''; changed();
  }
  /* ---------- box select (B, then drag a rectangle) ---------- */
  let boxArm = false, boxSel = null;
  function drawBoxSel(g) {
    if (!boxSel) return; const x = Math.min(boxSel.x0, boxSel.x1), y = Math.min(boxSel.y0, boxSel.y1), w = Math.abs(boxSel.x1 - boxSel.x0), h = Math.abs(boxSel.y1 - boxSel.y0);
    g.save(); g.fillStyle = 'rgba(130,160,220,.14)'; g.fillRect(x, y, w, h); g.setLineDash([5, 4]); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.strokeRect(x + .5, y + .5, w, h); g.restore();
  }
  function finishBox() {
    const b = boxSel; boxSel = null; const m = viewer.model(); if (!m) { viewer.redraw(); return; }
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (x1 - x0 < 4 && y1 - y0 < 4) { viewer.redraw(); return; }
    const P = projected(m), inside = q => q.w > 0 && q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1;
    if (edit) {
      const hit = m.sections.filter(sc => sc.key === edit.id && inside({ w: Math.min(...sc.v.map(i => P[i].w)), x: sc.v.reduce((t, i) => t + P[i].x, 0) / sc.v.length, y: sc.v.reduce((t, i) => t + P[i].y, 0) / sc.v.length }));
      const side = edit.secs[0] ? edit.secs[0].side : 1, list = hit.filter(sc => sc.side === side || !edit.secs.length).map(sc => ({ sec: sc.sec, side: sc.side }));
      edit.pt = null; const base = b.add ? edit.secs : []; edit.secs = base.concat(list.filter(s => !base.some(x => sameSec(x, s)))); lastKey = ''; changed(); return;
    }
    const keys = new Set(); for (const f of m.faces) { if (hidden.has(f.key)) continue; const a = P[f.i[0]], c = P[f.i[1]], d = P[f.i[2]]; if (inside({ w: Math.min(a.w, c.w, d.w), x: (a.x + c.x + d.x) / 3, y: (a.y + c.y + d.y) / 3 })) keys.add(f.key); }
    const grp = E.expand(ship, [...keys]); setSel(b.add ? [...new Set([...sel, ...grp])] : grp);
  }
  // A face is the strip between two neighbouring rings: its texture is entry `seg` of the part's texture list. Selecting two neighbouring rings selects that face;
  // clicking inside the strip (away from the points) selects both of its rings. The Properties panel then shows the face texture.
  const facesOf = () => {
    if (!edit) return []; const have = new Set(edit.secs.map(x => x.sec)); return [...have].filter(c => have.has(c + 1)).sort((a, b) => a - b);
  };
  const faceTexAt = (o, seg) => { const l = texList(o && o.texture); return l.length ? (seg < l.length ? l[seg] : l[l.length - 1]) : 0; };
  function setFaceTexture(segs, n) {
    const id = edit && edit.id; if (!id || !segs.length) return;
    mutate(s => { const o = E.partOf(s, id); if (!o) return false; const l = texList(o.texture), last = l.length ? l[l.length - 1] : 0, top = Math.max(...segs) + 1;
      while (l.length < top) l.push(last); for (const q of segs) l[q] = n; o.texture = l; });
  }
  function faceHtml(id, src) {
    const segs = facesOf();
    let h = '<div class="facebox"><h3>Face texture</h3>';
    if (!segs.length) return h + '<p class="note dim">A face is the strip between two neighbouring rings. Click inside a strip (away from the points) or select two neighbouring rings, then pick its texture here.</p></div>';
    h += segs.slice(0, 12).map(q => { const n = faceTexAt(src, q); return `<div class="facerow"><span class="dim">rings ${q} – ${q + 1}</span><span class="tex" data-face="${q}" role="button" tabindex="0" title="Texture ${n}: click to change the face"><span class="sw" style="${swStyle(n, 64, 16)}"></span><b>${n}</b></span></div>`; }).join('');
    if (segs.length > 1) h += `<div class="facerow"><span class="dim">all ${segs.length} faces</span><span class="tex" data-face="all" role="button" tabindex="0" title="Set one texture on all of them"><b>set all…</b></span></div>`;
    return h + '</div>';
  }
  function faceAt(m, P, p) {                                                  // the face of the edited part under a screen point (the nearest one)
    let best = null, bd = Infinity;
    const side = (a, b, c) => (a.x - c.x) * (b.y - c.y) - (b.x - c.x) * (a.y - c.y);
    for (const f of partFaces(m, [edit.id])) {
      const a = P[f.i[0]], b = P[f.i[1]], c = P[f.i[2]]; if (!a || !b || !c || a.w <= 0 || b.w <= 0 || c.w <= 0) continue;
      const d1 = side(p, a, b), d2 = side(p, b, c), d3 = side(p, c, a);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) { const d = (a.d + b.d + c.d) / 3; if (d < bd) { bd = d; best = f; } }
    }
    return best;
  }
  function editClick(d) {                                                    // a click in edit mode: the nearest point of the part is a ring (all its points), or with Alt one point
    const m = viewer.model(); if (!m) return; const P = projected(m); let best = null, bd = 14;
    for (const sc of m.sections) if (sc.key === edit.id) sc.v.forEach((vi, u) => { const q = P[vi]; if (q.w <= 0) return; const dd = Math.hypot(q.x - d.p.x, q.y - d.p.y); if (dd < bd) { bd = dd; best = { sec: sc.sec, side: sc.side, u }; } });
    const add = d.shift || d.ctrl || multiOn;
    if (!best && !d.alt) {                                                    // not near a point: the face under the mouse (both of its rings)
      const f = faceAt(m, P, d.p);
      if (f && f.part !== 'ring') {
        const pair = [{ sec: f.seg, side: f.side }, { sec: f.seg + 1, side: f.side }];
        edit.pt = null; edit.secs = add ? [...edit.secs, ...pair.filter(s => !edit.secs.some(x => sameSec(x, s)))] : pair;
        viewer.toast(`Face between rings ${f.seg} and ${f.seg + 1}: pick its texture in Properties`); lastKey = ''; changed(); return;
      }
    }
    if (!best) { if (!add) { edit.secs = []; edit.pt = null; changed(); } return; }
    if (d.alt) { edit.secs = []; edit.pt = edit.pt && edit.pt.sec === best.sec && edit.pt.side === best.side && edit.pt.u === best.u ? null : best; if (edit.pt) viewer.toast(`Point ${best.u} of section ${best.sec}`); }
    else {
      edit.pt = null; const s = { sec: best.sec, side: best.side }, has = edit.secs.some(x => sameSec(x, s));
      edit.secs = add ? (has ? edit.secs.filter(x => !sameSec(x, s)) : [...edit.secs, s]) : (has && edit.secs.length === 1 ? [] : [s]);
    }
    lastKey = ''; changed();
  }
  function drawEdit(g, m, P) {
    const secs = m.sections.filter(x => x.key === edit.id); g.save(); g.lineJoin = 'round';
    const fs = new Set(facesOf());
    if (fs.size) { g.fillStyle = 'rgba(255,210,122,.22)'; for (const f of partFaces(m, [edit.id])) { if (!fs.has(f.seg) || f.part === 'ring') continue; const a = P[f.i[0]], b = P[f.i[1]], c = P[f.i[2]]; if (a.w <= 0 || b.w <= 0 || c.w <= 0) continue; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath(); g.fill(); } }
    for (const sc of secs) {
      const on = edit.secs.some(x => sameSec(x, sc)), q = sc.v.map(i => P[i]); if (q.some(a => a.w <= 0)) continue;
      g.beginPath(); q.forEach((a, i) => (i ? g.lineTo(a.x, a.y) : g.moveTo(a.x, a.y))); if (q.length > 2) g.closePath();
      if (on) { g.strokeStyle = 'rgba(8,10,14,.6)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#ffd27a'; g.lineWidth = 2.2; } else { g.strokeStyle = 'rgba(190,205,235,.45)'; g.lineWidth = 1; }
      g.stroke();
      for (let u = 0; u < q.length; u++) {
        const a = q[u], pt = edit.pt && edit.pt.sec === sc.sec && edit.pt.side === sc.side && edit.pt.u === u;
        g.fillStyle = pt ? '#ff8a3d' : on ? '#ffd27a' : '#dfe8ff'; g.strokeStyle = 'rgba(8,10,14,.85)'; g.lineWidth = 1;
        g.beginPath(); g.arc(a.x, a.y, pt ? 5.5 : on ? 4 : 2.6, 0, 7); g.fill(); g.stroke();
      }
    }
    g.restore();
  }

  /* ---------- the part list ---------- */
  const ICON = { body: '◆', wing: '◣', torus: '◯' };
  const GROUP_LABEL = { bodies: 'Bodies', wings: 'Wings', tori: 'Rings' };
  let lastClick = null, lastTap = null;
  const folded = new Set();
  function partRow(p, lvl, child) {
    const on = sel.includes(p.id), hid = hidden.has(p.id);
    return `<div class="wsrow ${on ? 'sel' : ''} ${p.id === active() ? 'act' : ''} ${hid ? 'hid' : ''}" style="--lvl:${lvl}" data-id="${esc(p.id)}" role="treeitem" aria-selected="${on}" draggable="true">
      <span class="ico">${child ? '↳' : ICON[p.kind]}</span><span class="nm" title="${esc(p.key)}${p.parent ? ' (child of ' + esc(E.split(p.parent)[1]) + ')' : ''}">${esc(p.key)}</span><span class="tags">${p.mirrored ? '<span class="tag" title="Mirror: off center, so it is copied to the other side">M</span>' : ''}${p.laser ? '<span class="tag" title="Cannon: this body fires">C</span>' : ''}${p.propeller ? '<span class="tag" title="Booster: has a flame">B</span>' : ''}</span>
      <button type="button" class="eye" data-eye="${esc(p.id)}" aria-label="${hid ? 'Show' : 'Hide'} ${esc(p.key)}" title="${hid ? 'Show' : 'Hide'} (H)">${hid ? '◌' : '●'}</button></div>`;
  }
  function renderTree() {
    const box = $('wsTree'); if (!box) return;
    const list = E.parts(ship || {}), f = filter.toLowerCase(), match = p => !f || p.key.toLowerCase().includes(f);
    const byId = new Map(list.map(p => [p.id, p])), kids = new Map();
    for (const p of list) if (p.parent && byId.has(p.parent)) { if (!kids.has(p.parent)) kids.set(p.parent, []); kids.get(p.parent).push(p); }
    const isChild = p => !f && p.parent && byId.has(p.parent);                            // children are listed under their parent (not while filtering)
    const shown = new Set();
    const tree = (p, lvl) => {                                                              // a part, then its children one step further in
      if (shown.has(p.id)) return ''; shown.add(p.id);
      let h = partRow(p, lvl, isChild(p));
      if (!f) for (const c of kids.get(p.id) || []) h += tree(c, lvl + 1);
      return h;
    };
    let html = `<div class="wsrow root ${sel.length || refSel ? '' : 'sel'}" data-root="1" role="treeitem"><span class="ico">▣</span><span class="nm">${esc((ship && ship.name) || 'Ship')}</span><span class="tag">ship</span></div>`;
    for (const gname of E.groupNames(ship || {})) {                                  // groups first: a folder with its parts
      const mem = list.filter(p => p.grp === gname), vis = mem.filter(match); if (!vis.length) continue;
      const all = mem.every(p => sel.includes(p.id)), hid = mem.every(p => hidden.has(p.id)), open = !folded.has(gname);
      html += `<div class="wsrow gfold ${all ? 'sel' : ''} ${hid ? 'hid' : ''}" style="--lvl:1" data-grp="${esc(gname)}" role="treeitem" aria-expanded="${open}"><button type="button" class="fold" data-fold="${esc(gname)}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(gname)}">${open ? '▾' : '▸'}</button><span class="ico">▤</span><span class="nm" title="Group ${esc(gname)}">${esc(gname)}</span><span class="tag" title="A group: click it to select all its parts">${mem.length}</span>
        <button type="button" class="eye" data-geye="${esc(gname)}" aria-label="${hid ? 'Show' : 'Hide'} group ${esc(gname)}" title="${hid ? 'Show' : 'Hide'} the group">${hid ? '◌' : '●'}</button></div>`;
      if (open) for (const p of vis) if (!isChild(p)) html += tree(p, 2);
    }
    for (const g of Object.keys(GROUP_LABEL)) {
      const items = list.filter(p => p.group === g && !p.grp && !isChild(p) && match(p));
      if (!items.length) continue;
      html += `<div class="wsrow group" style="--lvl:1">${GROUP_LABEL[g]} (${items.length})</div>`;
      for (const p of items) html += tree(p, 2);
    }
    for (const p of list) if (!shown.has(p.id) && match(p) && isChild(p)) html += tree(p, 2);           // a child whose parent is in another folder, or a loop: still shown
    if (!list.length) html += '<div class="wsrow group" style="--lvl:1">No parts yet</div>';
    if (refs.length) {                                                           // reference pictures: listed here, but they belong to no part and to no code
      html += `<div class="wsrow group" style="--lvl:1">References (${refs.length}) <span class="dim" style="text-transform:none;letter-spacing:0">· not part of the ship</span></div>`;
      for (const r of refs) html += `<div class="wsrow ref ${String(r.id) === String(refSel) ? 'sel' : ''} ${r.show ? '' : 'hid'}" style="--lvl:2" data-ref="${r.id}" role="treeitem"><span class="ico">▤</span><span class="nm">${esc(r.name)}</span><button type="button" class="eye" data-reye="${r.id}" aria-label="${r.show ? 'Hide' : 'Show'} ${esc(r.name)}" title="${r.show ? 'Hide' : 'Show'}">${r.show ? '●' : '◌'}</button></div>`;
    }
    box.innerHTML = html;
  }
  function bindTree() {
    const box = $('wsTree');
    // drag a part onto another to make it a child of that part (onto the ship's name: free again)
    let dragId = null;
    const clearDrop = () => box.querySelectorAll('.dropt').forEach(r => r.classList.remove('dropt'));
    box.addEventListener('dragstart', e => { const r = e.target.closest('[data-id]'); if (!r) { e.preventDefault(); return; } dragId = r.dataset.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch (er) {} });
    box.addEventListener('dragover', e => {
      if (!dragId) return; const r = e.target.closest('[data-id], [data-root]'); if (!r) return;
      const target = r.dataset.root ? null : r.dataset.id; if (target === dragId) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clearDrop(); r.classList.add('dropt');
    });
    box.addEventListener('dragleave', e => { const r = e.target.closest('[data-id], [data-root]'); if (r && !r.contains(e.relatedTarget)) r.classList.remove('dropt'); });
    box.addEventListener('dragend', () => { dragId = null; clearDrop(); });
    box.addEventListener('drop', e => {
      if (!dragId) return; const r = e.target.closest('[data-id], [data-root]'); if (!r) return; e.preventDefault();
      const target = r.dataset.root ? null : r.dataset.id, ids2 = sel.includes(dragId) ? sel.slice() : [dragId]; dragId = null; clearDrop();
      if (target === null) { if (!ids2.some(i => E.parentOf(ship, i))) return; mutate(s => { E.clearParent(s, ids2); }, ids2); return; }
      mutate(s => { if (!E.setParent(s, ids2, target)) { api.status('Nothing changed: a part cannot become the child of itself or of one of its own children.'); return false; } }, ids2);
    });
    box.addEventListener('click', e => {
      const reye = e.target.closest('[data-reye]'); if (reye) { const r = refById(reye.dataset.reye); if (r) { r.show = !r.show; refSave(r); refSync(); renderRefs(); } return; }
      const rrow = e.target.closest('[data-ref]'); if (rrow) { selectRef(rrow.dataset.ref); return; }
      const eye = e.target.closest('[data-eye]'); if (eye) { toggleHide([eye.dataset.eye]); return; }
      const geye = e.target.closest('[data-geye]'); if (geye) { toggleHide(E.members(ship, geye.dataset.geye)); return; }
      const fold = e.target.closest('[data-fold]'); if (fold) { const n = fold.dataset.fold; folded.has(n) ? folded.delete(n) : folded.add(n); renderTree(); return; }
      const grow = e.target.closest('[data-grp]');
      if (grow && !e.target.closest('input.rn')) {
        const mem = E.members(ship, grow.dataset.grp), now = performance.now(), again = lastTap && lastTap.id === 'g:' + grow.dataset.grp && now - lastTap.t < 450 && !e.shiftKey && !e.ctrlKey && !e.metaKey;
        lastTap = { id: 'g:' + grow.dataset.grp, t: now };
        if (again) { lastTap = null; renameGroup(grow.dataset.grp); return; }
        if (e.ctrlKey || e.metaKey) setSel(mem.every(i => sel.includes(i)) ? sel.filter(i => !mem.includes(i)) : [...new Set([...sel, ...mem])]); else if (e.shiftKey) setSel([...new Set([...sel, ...mem])]); else setSel(mem);
        return;
      }
      if (e.target.closest('input.rn')) return;
      const row = e.target.closest('.wsrow'); if (!row) return;
      if (row.dataset.root) { setSel([]); return; }
      const id = row.dataset.id; if (!id) return;
      if (e.shiftKey && lastClick) {                                              // a range, in list order
        const order = [...box.querySelectorAll('[data-id]')].map(r => r.dataset.id), a = order.indexOf(lastClick), b = order.indexOf(id);
        if (a >= 0 && b >= 0) { const [lo, hi] = a < b ? [a, b] : [b, a]; setSel([...new Set([...sel, ...order.slice(lo, hi + 1)])]); return; }
      }
      // a second click on the same row (the list is redrawn by the first, so there is no dblclick event) renames it
      const now = performance.now(), again = lastTap && lastTap.id === id && now - lastTap.t < 450 && !e.shiftKey && !e.ctrlKey && !e.metaKey; lastTap = { id, t: now };
      if (e.ctrlKey || e.metaKey) toggle(id); else setSel([id]);
      lastClick = id;
      if (again) { lastTap = null; rename(id); }
    });
    box.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const order = [...box.querySelectorAll('[data-id]')].map(r => r.dataset.id); if (!order.length) return;
      e.preventDefault(); const i = order.indexOf(active()), n = Math.max(0, Math.min(order.length - 1, i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)));
      if (e.shiftKey) setSel([...sel.filter(x => x !== order[n]), order[n]]); else setSel([order[n]]); lastClick = order[n];
      box.querySelector('.act')?.scrollIntoView({ block: 'nearest' });
    });
    $('wsFilter').oninput = e => { filter = e.target.value; renderTree(); };
    document.querySelectorAll('[data-prim]').forEach(b => b.onclick = () => { const before = new Set(ids()); mutate(s => { E.addPrimitive(s, b.dataset.prim); }, () => ids().filter(i => !before.has(i))); });
    document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { const before = new Set(ids()); mutate(s => { E.add(s, b.dataset.add); }, () => ids().filter(i => !before.has(i))); });
    $('wsDup').onclick = duplicate; $('wsDel').onclick = del;
  }
  const rebuild = () => { const m = build(ship); viewer.show(m, true); setGuns(m, true); viewer.redraw(); };

  // give a part a new name (a no-op when it is the same); the list and the code follow
  function applyName(id, name) {
    const old = E.split(id)[1];
    if (!name.trim() || name === old) { renderTree(); lastKey = ''; renderProps(); return; }
    const next = E.clone(ship), nid = E.rename(next, id, name);
    if (!nid) { api.status('That name is empty or already used.'); renderTree(); lastKey = ''; renderProps(); return; }
    if (hidden.delete(id)) hidden.add(nid);
    if (subSel && subSel.id === id) pendingSub = { ...subSel, id: nid };
    commit(next, sel.map(x => x === id ? nid : x));
  }
  function renameInProps(id) {
    const b = $('props').querySelector('.pname'); if (!b) return;
    const input = document.createElement('input'); input.type = 'text'; input.className = 'pname-in'; input.value = E.split(id)[1]; input.setAttribute('aria-label', 'Part name');
    b.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = ok => { if (done) return; done = true; if (ok) applyName(id, input.value); else { lastKey = ''; renderProps(); } };
    input.onkeydown = e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); e.stopPropagation(); };
    input.onblur = () => finish(true);
  }
  function rename(id) {
    const row = $('wsTree').querySelector(`[data-id="${CSS.escape(id)}"] .nm`); if (!row) return;
    const old = E.split(id)[1], input = document.createElement('input'); input.className = 'rn'; input.value = old; input.setAttribute('aria-label', 'Part name');
    row.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = ok => { if (done) return; done = true; if (ok) applyName(id, input.value); else renderTree(); };
    input.onkeydown = e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); e.stopPropagation(); };
    input.onblur = () => finish(true);
  }
  /* ---------- align and distribute ---------- */
  const AXI = { x: 1, y: 0, z: 2 };                                               // the model's index of the data axes: x = sideways (F), y = along (L), z = up (A)
  function partCenters(list) {
    const m = viewer.model(), lo = {}, hi = {}; if (!m) return {};
    for (const f of partFaces(m, list)) for (const i of f.i) { const v = m.vertices[i], a = lo[f.key] || (lo[f.key] = [1e9, 1e9, 1e9]), b = hi[f.key] || (hi[f.key] = [-1e9, -1e9, -1e9]); for (let k = 0; k < 3; k++) { if (v[k] < a[k]) a[k] = v[k]; if (v[k] > b[k]) b[k] = v[k]; } }
    const out = {}; for (const id of Object.keys(lo)) out[id] = lo[id].map((x, k) => (x + hi[id][k]) / 2); return out;
  }
  function shiftParts(moves, axis) {                                              // moves: id -> distance in model units along the axis
    const skipped = []; const keep = sel.slice();
    mutate(s => {
      let any = false;
      for (const [id, d] of Object.entries(moves)) {
        if (Math.abs(d) < 1e-6) continue; const p = E.partOf(s, id); if (axis === 'x' && p && E.isMirrored(E.split(id)[0], p)) { skipped.push(id); continue; }
        const vec = [0, 0, 0]; vec[AXI[axis]] = d; E.move(s, id, vec); any = true;
      }
      return any ? undefined : false;
    }, keep);
    if (skipped.length) viewer.toast(`${skipped.length} part${skipped.length > 1 ? 's are' : ' is'} mirrored by the game and stay${skipped.length > 1 ? '' : 's'} on the middle line (Separate mirror first)`);
  }
  function alignSel(axis) {
    if (sel.length < 2) { viewer.toast('Select two or more parts: they line up with the last one picked'); return; }
    const C = partCenters(sel), t = C[active()]; if (!t) return; const moves = {}; for (const id of sel) if (C[id] && id !== active()) moves[id] = t[AXI[axis]] - C[id][AXI[axis]];
    shiftParts(moves, axis); viewer.toast(`Aligned on ${axis.toUpperCase()} with ${E.split(active())[1]}`);
  }
  function distributeSel(axis) {
    if (sel.length < 3) { viewer.toast('Select three or more parts to spread them evenly'); return; }
    const C = partCenters(sel), L = sel.filter(i => C[i]).sort((a, b) => C[a][AXI[axis]] - C[b][AXI[axis]]), a = C[L[0]][AXI[axis]], b = C[L[L.length - 1]][AXI[axis]], moves = {};
    L.forEach((id, i) => { moves[id] = a + (b - a) * i / (L.length - 1) - C[id][AXI[axis]]; }); shiftParts(moves, axis); viewer.toast(`Spread evenly along ${axis.toUpperCase()}`);
  }
  function mirrorCopy() {                                                      // Ctrl+M: the mirror image of the selected bodies, as bodies of their own
    let made = [];
    mutate(s => {
      made = [];
      for (const id of sel) {
        const [g, k] = E.split(id), b = E.partOf(s, id); if (g !== 'bodies' || !b || E.isMirrored('bodies', b)) continue;
        const c = E.mirrorBody(b); let nk = k + '_mirror', n = 2; while (s.bodies[nk]) nk = k + '_mirror' + n++; s.bodies[nk] = c; made.push('bodies.' + nk);
      }
      return made.length ? undefined : false;
    }, () => made);
    if (!made.length) viewer.toast('Select a body that is not already mirrored by the game');
  }
  function selectSimilar() { const a = active(); if (!a) return; const g = E.split(a)[0]; setSel(ids().filter(i => E.split(i)[0] === g && !hidden.has(i))); viewer.toast('Selected every ' + ({ bodies: 'body', wings: 'wing', tori: 'ring' })[g]); }
  function selectRelated(children) {                                           // { parents, } children
    const out = new Set(sel); for (const id of sel) { if (children) E.descendants(ship, id).forEach(c => out.add(c)); else { const q = E.parentOf(ship, id); if (q) out.add(q); } }
    setSel([...out]);
  }
  let localOn = false;
  function localView() { if (localOn) { showAll(); localOn = false; viewer.toast('Local view off'); } else if (sel.length) { isolate(); localOn = true; frameSel(); viewer.toast('Local view: only the selection (Numpad / again to leave)'); } }
  function toggleHide(list) {
    const allHidden = list.every(i => hidden.has(i));
    for (const i of list) allHidden ? hidden.delete(i) : hidden.add(i);
    rebuild(); changed();
  }
  function isolate() { if (!sel.length) return; const keep = new Set(sel); for (const i of ids()) keep.has(i) ? hidden.delete(i) : hidden.add(i); rebuild(); changed(); }
  function showAll() { hidden.clear(); kindsOff.clear(); document.querySelectorAll('#showMenu [data-show]').forEach(c => { c.checked = true; }); rebuild(); changed(); }
  function setXray(on) { xrayOn = on; viewer.setXray(on); $('xrayBtn').setAttribute('aria-pressed', String(on)); viewer.redraw(); }
  function separateSel() {
    const made = []; let n = 0;
    mutate(s => { for (const id of sel) { const r = E.separate(s, id); if (r) { n++; made.push(...r); } } if (!n) { api.status(sel.some(i => E.split(i)[0] === 'wings') ? 'A wing cannot be separated: the game builds every wing on both sides. For a one-sided shape use a body.' : 'Nothing to separate: the selected parts are not mirrored.'); return false; } }, () => made.filter(i => E.partOf(ship, i)));
  }
  function wingToBodySel() {                                                                      // wings become bodies (a body can be one-sided, a wing cannot)
    const made = []; let why = '';
    mutate(s => { for (const id of sel) if (E.split(id)[0] === 'wings') { const b = E.bodyBlock(s, id); if (b) { why = b; continue; } const r = E.wingToBody(s, id); if (r) made.push(...r); } if (!made.length) { api.status(why || 'Select a wing first.'); return false; } }, () => made.filter(i => E.partOf(ship, i)));
    if (!made.length && why) { alert(why); return; }
    if (made.length) viewer.toast(`${made.length} wing${made.length > 1 ? 's' : ''} turned into bodies (a right and a left one, _L)`);
  }
  function bodyToWingSel() {                                                                      // bodies that lie sideways become wings (the game then mirrors them)
    const made = []; let why = '', turnedN = 0;
    mutate(s => { for (const id of sel) if (E.split(id)[0] === 'bodies') { const r = E.bodyToWing(s, id); if (r.id) { made.push(r.id); if (r.turned) turnedN++; } else why = r.fail; } if (!made.length) { api.status(why || 'Select a body first.'); return false; } }, () => made.filter(i => E.partOf(ship, i)));
    if (!made.length && why) { alert(why); return; }                                          // a message that stays until it is read
    if (made.length) viewer.toast(`${made.length} bod${made.length > 1 ? 'ies' : 'y'} turned into ${made.length > 1 ? 'wings' : 'a wing'} (the game builds both sides; the left half _L went away)${turnedN ? '. A body along the ship was turned sideways: its length is now the span' : ''}`);
    else if (why) viewer.toast(why);
  }
  function openArray() {
    if (!sel.length) { api.status('Select the parts to repeat first.'); return; }
    const d = $('arrayDlg'); d.showModal(); $('arrN').focus(); $('arrN').select();
  }
  function applyArray() {
    const n = Math.max(2, Math.min(60, Math.round(Number($('arrN').value) || 2))), off = { x: Number($('arrX').value) || 0, y: Number($('arrY').value) || 0, z: Number($('arrZ').value) || 0 };
    const src = sel.slice(), made = []; $('arrayDlg').close();
    mutate(s => { made.push(...E.array(s, src, n, off)); }, () => [...src, ...made].filter(i => E.partOf(ship, i)));
  }
  function duplicate() {
    if (!sel.length) return; const out = [];
    mutate(s => {
      const map = {}, ren = {}, all = E.withDescendants(s, sel);                 // a copied group becomes a group of its own; the children are copied with their parent
      for (const id of all) { const g = (E.partOf(s, id) || {}).group; if (g && !map[g]) map[g] = E.freeGroup(s, g + '_copy'); }
      for (const id of all) { const n = E.duplicate(s, id, false); ren[id] = n; out.push(n); const p = E.partOf(s, n); if (p && p.group) p.group = map[p.group]; }
      for (const id of all) { const p = E.partOf(s, ren[id]); if (p && p.parent && ren[p.parent]) p.parent = ren[p.parent]; }     // the copies follow the copy of their parent
    }, out);
    if (out.length) { if (!mouse) mouse = { x: viewer.rect().width / 2, y: viewer.rect().height / 2 }; if (startOp('move', null)) viewer.toast('Copied: move the copy, click to place it (Esc keeps it where it was copied)'); }       // like Blender: the copy is picked up at once
  }
  function joinSel() {
    const keep = sel.slice(); let res = null;
    mutate(s => { res = E.joinBodies(s, keep); if (res.fail) return false; }, () => (res && res.id ? [res.id] : keep));
    if (res && res.fail) { api.status(res.fail); viewer.toast(res.fail); } else if (res) viewer.toast(res.msg);
  }
  /* ---------- the right-click menu: what the keys do, as buttons (for the selection, or for the rings in Edit mode) ---------- */
  let ctx = null, rdown = null;
  function ctxItems() {
    const n = sel.length, one = n === 1, bodies = sel.filter(i => E.split(i)[0] === 'bodies').length;
    if (edit) {
      const r = edit.secs.length > 0;
      return [['Fill (close the end)', 'F', editFill, !r], ['Merge at center', 'M', editMerge, !r], ['Extrude', 'E', editExtrude, !r], ['Subdivide', 'W', editSubdivide, edit.secs.length < 2], ['Bevel', 'Ctrl+B', () => editBevel(.3), !r], ['Copy rings', 'Shift+D', editDup, !r], ['Delete rings', 'X', editDel, !r], '-',
        ['Move', 'G', () => startOp('move', null, mouse), !(r || edit.pt)], ['Scale', 'S', () => startOp('scale', null, mouse), !r], '-',
        ['Select all rings', 'A', () => { const m = viewer.model(); edit.pt = null; edit.secs = m.sections.filter(x => x.key === edit.id).map(x => ({ sec: x.sec, side: x.side })); changed(); }, false],
        ['Proportional editing: ' + (propOn ? 'on' : 'off'), 'O', () => window.__setProp(), false], ['Select more', 'Numpad +', () => growRings(true), !r], ['Select fewer', 'Numpad -', () => growRings(false), !r], '-', ['Leave Edit mode', 'Tab', () => editOff(), false]];
    }
    return [['Move', 'G', () => startOp('move', null, mouse), false], ['Rotate', 'R', () => startOp('rotate', null, mouse), false], ['Scale', 'S', () => startOp('scale', null, mouse), false], '-',
      ['Copy', 'Shift+D', duplicate, false], ['Array…', 'Alt+D', openArray, false], ['Delete', 'X', del, false], '-',
      ['Join', 'Ctrl+J', joinSel, bodies < 2], ['Group', 'Ctrl+G', groupSel, n < 2], ['Ungroup', 'Ctrl+Shift+G', ungroupSel, false], ['Parent', 'Ctrl+P', parentSel, n < 2], ['Unparent', 'Alt+P', unparentSel, false], '-',
      ['Separate mirror', 'P', separateSel, false], ['Wing to body', '', wingToBodySel, !sel.some(i => E.split(i)[0] === 'wings')], ['Body to wing', '', bodyToWingSel, !sel.some(i => E.split(i)[0] === 'bodies')], ['Mirror copy', 'Ctrl+M', mirrorCopy, !bodies], ['Align…', 'Shift+Alt+X', () => axisMenu(false), n < 2], ['Distribute…', 'Shift+Alt+1', () => axisMenu(true), n < 3], '-',
      ['Hide', 'H', () => toggleHide(sel.slice()), false], ['Isolate', 'Shift+H', isolate, false], ['Show all', 'Alt+H', showAll, false], '-',
      ['Select same kind', 'Shift+G', selectSimilar, false], ['Add children', '}', () => selectRelated(true), false], ['Add parent', '{', () => selectRelated(false), false], '-',
      ['Rename', 'F2', () => { $('wsTree').focus(); rename(active()); }, !one], ['Frame selection', 'F', frameSel, false], ['Edit mode', 'Tab', editOn, !one]];
  }
  function axisMenu(dist) {                                                      // a small menu: which axis
    const r = $('wsTree').getBoundingClientRect(), f = dist ? distributeSel : alignSel;
    ctxOpen(Math.max(8, r.left + 20), Math.max(8, r.top + 60), { head: dist ? 'Distribute evenly along' : 'Align with the last picked', items: [['X (sideways)', dist ? 'Shift+Alt+1' : 'Shift+Alt+X', () => f('x'), false], ['Y (along the ship)', dist ? 'Shift+Alt+2' : 'Shift+Alt+Y', () => f('y'), false], ['Z (up)', dist ? 'Shift+Alt+3' : 'Shift+Alt+Z', () => f('z'), false]] });
  }
  function ctxClose() { if (ctx) { ctx.remove(); ctx = null; } }
  function ctxOpen(x, y, custom) {
    ctxClose(); const p = mouse ? { ...mouse } : null; const list = custom ? custom.items : ctxItems();
    ctx = document.createElement('div'); ctx.className = 'ctxmenu'; ctx.setAttribute('role', 'menu');
    ctx.innerHTML = `<div class="ctxhead">${custom ? custom.head : edit ? 'Edit mode: ' + esc(E.split(edit.id)[1]) : sel.length > 1 ? sel.length + ' parts' : esc(E.split(sel[0])[1])}</div>` +
      list.map((it, i) => (it === '-' ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}"${it[3] ? ' disabled' : ''}>${it[0]}<kbd>${it[1]}</kbd></button>`)).join('');
    document.body.appendChild(ctx);
    const items = list;
    ctx.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b || b.disabled) return; const f = items[+b.dataset.i][2]; ctxClose(); if (p) mouse = p; f(); });
    ctx.addEventListener('contextmenu', e => e.preventDefault());
    const r = ctx.getBoundingClientRect(); ctx.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px'; ctx.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
    setTimeout(() => { document.addEventListener('pointerdown', ctxOut, true); document.addEventListener('keydown', ctxKey, true); window.addEventListener('blur', ctxClose); document.addEventListener('wheel', ctxClose, { once: true, passive: true }); }, 0);
  }
  const ctxOut = e => { if (ctx && !ctx.contains(e.target)) { ctxClose(); document.removeEventListener('pointerdown', ctxOut, true); document.removeEventListener('keydown', ctxKey, true); } };
  const ctxKey = e => { if (e.key === 'Escape') { e.stopPropagation(); ctxClose(); document.removeEventListener('pointerdown', ctxOut, true); document.removeEventListener('keydown', ctxKey, true); } };
  function parentSel() {
    if (sel.length < 2) { api.status('Select the children first and the parent last (the last one picked is the parent), then press Ctrl+P.'); return; }
    const par = active(), kids = sel.filter(i => i !== par), keep = sel.slice(); let n = 0;
    mutate(s => { n = E.setParent(s, kids, par); if (!n) { api.status('Nothing was set: a part cannot be the child of itself or of one of its own children.'); return false; } }, keep);
  }
  function unparentSel() { const keep = sel.slice(); if (!keep.some(i => E.parentOf(ship, i))) { api.status('The selection has no parent.'); return; } mutate(s => { E.clearParent(s, keep); }, keep); }
  function groupSel() { if (sel.length < 2) { api.status('Select two or more parts to group them.'); return; } const keep = sel.slice(); mutate(s => { E.group(s, keep); }, keep); }
  function ungroupSel() { const keep = sel.slice(); if (!keep.some(i => (E.partOf(ship, i) || {}).group)) { api.status('The selection is not in a group.'); return; } mutate(s => { E.ungroup(s, E.expand(ship, keep)); }, E.expand(ship, keep)); }
  function renameGroup(name) {
    const row = $('wsTree').querySelector(`[data-grp="${CSS.escape(name)}"] .nm`); if (!row) return;
    const input = document.createElement('input'); input.className = 'rn'; input.value = name; input.setAttribute('aria-label', 'Group name'); row.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = ok => { if (done) return; done = true; if (!ok) { renderTree(); return; } const next = E.clone(ship), n2 = E.renameGroup(next, name, input.value); if (!n2) { if (input.value.trim() && input.value !== name) api.status('That group name is empty or already used.'); renderTree(); return; } commit(next, sel.slice()); };
    input.onkeydown = e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); e.stopPropagation(); };
    input.onblur = () => finish(true);
  }
  function del() { if (!sel.length) return; const gone = sel.slice(); gone.forEach(i => hidden.delete(i)); mutate(s => { for (const id of gone) E.remove(s, id); }, []); }

  /* ---------- properties ---------- */
  function renderProps() {
    const box = $('props'); if (!box || !ship) return;
    if (refSel) { refProps(box); if (refSel) return; }
    const id = active(), kind = id ? kindOf(id) : 'ship', key = kind + '|' + (id || '') + '|' + sel.length + '|' + !!(id && E.partOf(ship, id).laser) + !!(id && E.partOf(ship, id).vertical) + '|' + (subSel ? subSel.sec : '-') + '|' + (lastSub ? lastSub.id : '') + '|' + (kind === 'body' ? (E.wingBlock(ship, id) ? 'nw' : 'w') : kind === 'wing' ? (E.bodyBlock(ship, id) ? 'nb' : 'b') : '') + '|' + (edit && edit.id === id ? facesOf().join(',') : '');
    const src = id ? E.partOf(ship, id) : ship;
    if (key === lastKey && box.querySelector('input')) {                      // same layout: only update the values (keeps the focus while tabbing)
      if (subSel) box.querySelectorAll('input[data-sk]').forEach(i => { if (i !== document.activeElement) i.value = E.fmtField('num', E.getAt(src, i.dataset.sk, subSel.sec)); });
      box.querySelectorAll('input[data-k]').forEach(i => { if (i === document.activeElement) return; const v = E.fieldValue(src, kind, i.dataset.k); if (i.type === 'checkbox') i.checked = !!v; else i.value = E.fmtField(i.dataset.t, v); });
      paintTex(); return;
    }
    lastKey = key;
    const fa = document.activeElement, desc = fa && box.contains(fa) && fa.dataset ? { k: fa.dataset.k, sk: fa.dataset.sk, pair: fa.dataset.pair, i: fa.dataset.i } : null;
    let html = '';
    if (id) html += `<div class="who"><button type="button" class="pname" title="Click to rename (F2)">${esc(E.split(id)[1])}</button>${E.parentOf(ship, id) ? `<span class="dim">child of <b>${esc(E.split(E.parentOf(ship, id))[1])}</b></span><button type="button" class="linkbtn" id="unparBtn" title="Make it a free part again (Alt+P)">Unparent</button>` : ''}${E.childrenOf(ship, id).length ? `<span class="dim">${E.childrenOf(ship, id).length} child${E.childrenOf(ship, id).length > 1 ? 'ren' : ''} follow${E.childrenOf(ship, id).length > 1 ? '' : 's'} it</span>` : ''}${(E.partOf(ship, id) || {}).group ? `<span class="dim">in group <b>${esc(E.partOf(ship, id).group)}</b></span><button type="button" class="linkbtn" id="ungrpBtn" title="Take the selected parts out of their group (Ctrl+Shift+G)">Ungroup</button>` : ''}<span class="dim">${kind}${sel.length > 1 ? ` · ${sel.length} selected (edits apply to all ${kind}s among them)` : ''}</span></div>`;
    if (id && edit && edit.id === id && kind !== 'torus') html += faceHtml(id, src);
    const secOn = !!(id && subSel && subSel.id === id), hasSec = secOn || !!(id && lastSub && lastSub.id === id);
    if (hasSec) html += `<div class="modebar" role="tablist" aria-label="What you are editing"><button type="button" role="tab" data-mode="part" aria-selected="${!secOn}">Whole part</button><button type="button" role="tab" class="sec" data-mode="sec" aria-selected="${secOn}">Section ${(secOn ? subSel : lastSub).sec}</button></div>`;
    if (secOn) {
      html += `<div class="secbox"><h3>Section ${subSel.sec} of ${esc(E.split(id)[1])}</h3><div class="grid">` +
        E.sectionFields(ship, id, subSel.sec).map(([k, l]) => `<label class="fld"><span>${l} [${subSel.sec}]</span><input type="text" data-sk="${k}" value="${esc(E.fmtField('num', E.getAt(src, k, subSel.sec)))}" autocomplete="off" spellcheck="false"></label>`).join('') +
        '</div><p class="note">Only this one entry of each list changes (outlined in the 3D view). G moves and S scales just this section. Switch to <b>Whole part</b> to edit the part itself.</p></div>';
    } else if (id) html += hasSec ? '' : '<p class="note dim hint">Whole part. Alt+click in the 3D view to edit a single section instead.</p>';
    if (!id) html += shipHtml();
    else if (!secOn) for (const sec of [{ mirror: true }, ...E.FIELDS[kind]]) {
      if (sec.mirror) {
        if (kind === 'ship' || kind === 'torus') continue;
        const mir = E.isMirrored(E.split(id)[0], src), off = kind === 'wing' ? false : !mir, body = kind === 'body';
        html += `<h3>Mirror</h3><div class="mirrorrow"><label class="fld chk"><input type="checkbox" id="mirrorOn" ${off ? '' : 'checked'} ${kind === 'wing' ? 'disabled' : ''}><span>Mirror ${kind === 'wing' ? '(every wing is built on both sides)' : '(the game copies a body that sits off center)'}</span></label>
          <button type="button" id="sepBtn" ${mir && kind !== 'wing' ? '' : 'disabled'} title="Make the part and its mirror image two separate parts you can move on their own (P)">Separate into two</button>${kind === 'wing' ? `<button type="button" id="w2bBtn" title="Turn the wing into a body, which can be one-sided" ${E.bodyBlock(ship, id) ? 'disabled' : ''}>Wing to body</button>` : kind === 'body' ? `<button type="button" id="b2wBtn" title="Turn this body into a wing: the game builds a wing on both sides" ${E.wingBlock(ship, id) ? 'disabled' : ''}>Body to wing</button>` : ''}</div>${kind === 'body' && E.wingBlock(ship, id) ? `<p class="note warn">${esc(E.wingBlock(ship, id))}</p>` : ''}${kind === 'wing' && E.bodyBlock(ship, id) ? `<p class="note warn">${esc(E.bodyBlock(ship, id))}</p>` : ''}
          <p class="note dim">${body ? (off ? 'A single body: the game shows it as it is, on one side or in the middle. Move it sideways with G or the handles (its sections shift); Mirror on copies it to the other side.' : 'The game copies it to the other side. Turn Mirror off or Separate it to get single bodies you can place freely (the game shows them as they are).') : ('Starblast builds every wing on both sides and cannot make a single one, so a wing always shows on both sides here too. For a one-sided shape use a body.')}</p>`;
        continue;
      }
      const has = sec.toggle ? !!src[sec.toggle] : true;
      html += `<h3>${sec.h}${sec.toggle ? `<label><input type="checkbox" data-toggle="${sec.toggle}" ${has ? 'checked' : ''}> ${has ? 'On' : 'Off'}</label>` : ''}</h3>`;
      if (!has) continue;
      html += '<div class="grid">' + sec.f.map(f => {
        const v = E.fieldValue(src, kind, f.k);
        if (f.t === 'pair') return pairRow(f.l, f.k, v);
        if (f.t === 'bool') return `<label class="fld chk wide"><input type="checkbox" data-k="${f.k}" data-t="bool" ${v ? 'checked' : ''}><span>${f.l}</span></label>`;
        return `<div class="fld ${f.wide ? 'wide' : ''}"><label class="lbl"><span>${f.l}${f.u ? ' (' + f.u + ')' : ''}</span><input type="text" data-k="${f.k}" data-t="${f.t}" value="${esc(E.fmtField(f.t, v))}" autocomplete="off" spellcheck="false"></label>${f.k === 'texture' ? '<div class="texrow" data-tex="texture"></div>' : ''}</div>`;
      }).join('') + '</div>' + (sec.h === 'Location' && kind === 'body' && src.vertical ? '<p class="note dim">Vertical body: these boxes follow the 3D view (X sideways, Y along the ship, Z up). The code keeps the game\'s numbers: its offset y runs up and its z runs backwards.</p>' : '');
    }
    if (id && !secOn) html += `<h3>Scale</h3><div class="row scalerow"><label>All<input type="text" id="scaleIn" value="1" autocomplete="off"></label><label>X<input type="text" id="scX" value="1" autocomplete="off"></label><label>Y<input type="text" id="scY" value="1" autocomplete="off"></label><label>Z<input type="text" id="scZ" value="1" autocomplete="off"></label><button type="button" id="scaleGo" title="Multiply the size of the selected parts (S)">Apply ×</button></div>
      <p class="note dim">X is across (width), Y along the ship (length), Z up (height). The factors multiply: All × the axis. On the 3D view, press S then X / Y / Z, or drag a handle, to scale one axis only.</p>`;
    else if (!id) html += '<p class="note dim">Click a part in the 3D view or in the Workspace to edit its location, shape, cannon and booster. Nothing selected: these are the ship\'s own settings.</p>';
    box.innerHTML = html; paintTex();
    if (desc) {                                                                 // keep the focus where it was (Tab through the fields while the code is rewritten)
      const sel2 = desc.k ? `[data-k="${desc.k}"]` : desc.sk ? `[data-sk="${desc.sk}"]` : desc.pair ? `[data-pair="${desc.pair}"][data-i="${desc.i}"]` : null;
      const el = sel2 && box.querySelector('input' + sel2); if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} }
    }
  }
  // two numbers side by side: no upgrade | full upgrade
  const num = x => (x === undefined || x === null ? '' : String(x));
  const pairRow = (label, path, v) => { const [a, b] = E.pairOf(v); return `<div class="fld wide pair"><span>${label}</span><span class="pairin"><label><i>None</i><input type="text" data-pair="${path}" data-i="0" value="${esc(num(a))}" autocomplete="off" spellcheck="false"></label><label><i>Full</i><input type="text" data-pair="${path}" data-i="1" value="${esc(num(b))}" autocomplete="off" spellcheck="false"></label></span></div>`; };
  const pct = (a, b) => (a > 0 && b !== a ? `<em class="${b > a ? 'up' : 'dn'}">${b > a ? '+' : ''}${Math.round((b - a) / a * 100)}%</em>` : '');
  // the ship itself: basic info, then every stat as "no upgrade | full upgrade" with the difference, then the cannons' damage and DPS
  function shipHtml() {
    let h = '<h3>Basics</h3><div class="grid">' + E.BASICS.map(f => {
      const v = E.getIn(ship, f.k);
      return `<label class="fld ${f.wide ? 'wide' : ''}"><span>${f.l}</span><input type="text" data-k="${f.k}" data-t="${f.t}" value="${esc(E.fmtField(f.t, v))}" autocomplete="off" spellcheck="false"></label>`;
    }).join('') + '</div>';
    const dash = E.hasDash(ship);
    h += `<div class="attackrow"><span class="albl">Attack</span><span class="seg" id="atkSeg" role="group" aria-label="How the ship attacks"><button type="button" data-dash="0" aria-pressed="${!dash}" title="The ship fights with cannons (no dash)">Cannons</button><button type="button" data-dash="1" aria-pressed="${dash}" title="The ship rams: it has a dash, like the Barracuda (specs.ship.dash)">Ramming (dash)</button></span></div>`;
    if (dash) {
      const dh = E.getIn(ship, 'specs.ship.dash') || {};
      h += '<h3>Dash <span class="dim cols"><i>None</i><i>Full</i></span></h3><div class="stats">';
      h += `<div class="srow"><span>Dash rate</span><input type="text" data-k="specs.ship.dash.rate" data-t="num" value="${esc(num(dh.rate))}" aria-label="Dash rate" autocomplete="off" spellcheck="false"></div>`;
      for (const [path, label] of E.DASH) {
        const [a, b] = E.pairOf(E.getIn(ship, path));
        h += `<div class="srow"><span>${label}</span><input type="text" data-pair="${path}" data-i="0" value="${esc(num(a))}" aria-label="${label}, no upgrade" autocomplete="off" spellcheck="false"><input type="text" data-pair="${path}" data-i="1" value="${esc(num(b))}" aria-label="${label}, full upgrade" autocomplete="off" spellcheck="false"><span class="chg">${pct(a, b)}</span></div>`;
      }
      h += '</div><p class="note dim">The dash is the ramming attack (see the Barracuda): speed and acceleration while dashing, the energy it takes to start and to keep going.</p>';
    }
    h += '<h3>Upgrades <span class="dim cols"><i>None</i><i>Full</i><i>Change</i></span></h3><div class="stats">';
    for (const [path, label] of E.STATS) {
      const [a, b] = E.pairOf(E.getIn(ship, path));
      h += `<div class="srow"><span>${label}</span><input type="text" data-pair="${path}" data-i="0" value="${esc(num(a))}" aria-label="${label}, no upgrade" autocomplete="off" spellcheck="false"><input type="text" data-pair="${path}" data-i="1" value="${esc(num(b))}" aria-label="${label}, full upgrade" autocomplete="off" spellcheck="false"><span class="chg">${a !== undefined && b !== undefined ? pct(a, b) : ''}</span></div>`;
    }
    const w = E.weaponStats(modelOfFull().guns);
    if (w) {
      h += `<div class="srow ro"><span>Damage <small>(all cannons, one volley)</small></span><b>${w.damage[0]}</b><b>${w.damage[1]}</b><span class="chg">${pct(w.damage[0], w.damage[1])}</span></div>`;
      h += `<div class="srow ro"><span>DPS <small>(damage × shots/s)</small></span><b>${w.dps[0]}</b><b>${w.dps[1]}</b><span class="chg">${pct(w.dps[0], w.dps[1])}</span></div>`;
    }
    return h + '</div><p class="note dim">Type a number, or use Up / Down (Shift ×10, Alt ×0.1). Damage and speed of each cannon are under its body. The Upgrade switch above the 3D view shows the shots at no upgrade or full upgrade.</p>';
  }
  const modelOfFull = () => ShipModel.build(withoutHidden(ship));

  /* ---------- textures: see the picture, not only the number ---------- */
  const texList = v => (Array.isArray(v) ? v : v == null ? [] : [v]).map(Number).filter(Number.isFinite);
  // a texture as the game reads it, as a CSS picture of the sheet (the decimal part slides the window sideways; the sheet repeats along its rows)
  function swStyle(n, w, h) {
    const url = viewer.atlasUrl(); if (!url) return '';
    const t = ShipTextures.tile(n);
    return `background-image:url(${url});background-size:${8 * w}px ${8 * h}px;background-position:${-(t.col + t.frac) * w}px ${-t.row * h}px`;
  }
  function paintTex() {
    const row = $('props').querySelector('[data-tex]'); if (!row) return;
    const id = active(), v = E.getIn(id ? E.partOf(ship, id) : ship, 'texture'), list = texList(v);
    row.innerHTML = list.map((n, i) => `<span class="tex" data-i="${i}" role="button" tabindex="0" title="Texture ${n}: click to change"><span class="sw" style="${swStyle(n, 64, 16)}"></span><b>${n}</b><i data-del="${i}" title="Remove" aria-label="Remove texture ${n}">×</i></span>`).join('') + '<button type="button" class="tex add" data-add title="Add a texture for the next section">+</button>';
  }
  let pop = null;
  const peek = on => { if (texPeek !== on) { texPeek = on; viewer.redraw(); } };
  function closePick() { peek(false); if (pop) { pop.remove(); pop = null; document.removeEventListener('pointerdown', outside, true); } }
  const outside = e => { if (pop && !pop.contains(e.target) && !e.target.closest('.texrow')) closePick(); };
  function openPick(anchor, cur, onPick) {
    closePick(); peek(true);
    pop = document.createElement('div'); pop.className = 'texpick'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Choose a texture');
    const N = ShipTextures.COLS * ShipTextures.ROWS;
    const f0 = Math.round((cur - Math.floor(cur)) * 100) / 100;
    let html = `<div class="texhead"><b>Textures</b><span class="dim">click one · Esc closes</span></div><label class="shiftopt" title="The decimal part of a texture number (3.9, 10.24 ...) slides the sampling window sideways over the sheet: 3.9 shows texture 4">Decimal part <input type="range" id="texShift" min="0" max="0.99" step="0.01" value="${f0}"><output id="texShiftOut">.${String(Math.round(f0 * 100)).padStart(2, '0')}</output></label><div class="texgrid">`;
    for (let n = 0; n < N; n++) html += `<button type="button" class="tcell ${n === Math.floor(cur) ? 'on' : ''}" data-n="${n}" title="Texture ${n}"><span class="sw" style="${swStyle(n + f0, 70, 18)}"></span><b>${n}</b></button>`;
    html += `<button type="button" class="tcell ${Math.floor(cur) === 111 ? 'on' : ''}" data-n="111" title="Texture 111: the rainbow"><span class="sw" style="${swStyle(111 + f0, 70, 18)}"></span><b>111</b></button>`;
    pop.innerHTML = html + '</div>'; document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    pop.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    const shift = () => Math.round(Number($('texShift').value) * 100) / 100;
    pop.addEventListener('input', e => { if (e.target.id !== 'texShift') return; $('texShiftOut').textContent = '.' + String(Math.round(shift() * 100)).padStart(2, '0'); pop.querySelectorAll('.tcell').forEach(b => { b.querySelector('.sw').style.cssText = swStyle(+b.dataset.n + shift(), 70, 18); }); });
    pop.addEventListener('click', e => { const b = e.target.closest('.tcell'); if (b) { const n = Math.round((+b.dataset.n + shift()) * 100) / 100; closePick(); onPick(n); } });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { closePick(); anchor.focus && anchor.focus(); } });
    document.addEventListener('pointerdown', outside, true);
    (pop.querySelector('.tcell.on') || pop.querySelector('.tcell')).focus();
  }
  function setTexture(fn) {                                                   // fn(list) -> new list; applied to every selected part of this kind
    const id = active(), kind = id ? kindOf(id) : null, targets = id ? sel.filter(i => kindOf(i) === kind) : [];
    mutate(s => { for (const i of targets) { const o = E.partOf(s, i), l = fn(texList(o.texture)); if (l.length) o.texture = l; else delete o.texture; } });
  }
  function bindProps() {
    const box = $('props');
    box.addEventListener('mouseover', e => { if (e.target.closest('.texrow, input[data-k="texture"], input[data-sk="texture"]')) peek(true); });      // while you work on a texture the selection does not cover it
    box.addEventListener('mouseout', e => { if (!pop && e.target.closest('.texrow, input[data-k="texture"], input[data-sk="texture"]') && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('.texrow'))) peek(false); });
    box.addEventListener('focusin', e => { if (e.target.matches('input[data-k="texture"], input[data-sk="texture"]')) peek(true); });
    box.addEventListener('focusout', e => { if (!pop && e.target.matches('input[data-k="texture"], input[data-sk="texture"]')) peek(false); });
    box.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'mirrorOn') { const on = t.checked, ids2 = sel.filter(i => E.partOf(ship, i) && ['bodies', 'wings'].includes(E.split(i)[0])); let movedN = 0; mutate(s => { let n = 0; for (const i of ids2) { const r = E.setMirror(s, i, on); if (r) n++; if (r === 'moved') movedN++; } if (!n) { api.status(ids2.some(i => E.split(i)[0] === 'wings') ? 'The game always mirrors a wing and cannot make a single one. For a one-sided shape use a body.' : on ? 'Nothing to mirror: the body sits on the middle line. Move it sideways first.' : 'Nothing changed.'); return false; } }); if (movedN) viewer.toast(`${movedN > 1 ? movedN + ' bodies were' : 'The body was'} on the middle line: mirrored in place: both halves lie on top of each other (Location X ${E.MIRROR_STEP}, because the game mirrors only a body that is not exactly on the middle line)`); return; }
      if (t.dataset.toggle) {
        const k = t.dataset.toggle, on = t.checked, ids2 = sel.filter(i => kindOf(i) === 'body');
        mutate(s => { for (const i of ids2) { const p = E.partOf(s, i); if (on) p[k] = E.clone(E.DEFAULT_LASER); else delete p[k]; } });
        return;
      }
      if (t.dataset.pair) {
        const path = t.dataset.pair, row = [...box.querySelectorAll(`input[data-pair="${path}"]`)], vals = [];
        try { for (const el of row) { const v = E.parseField('num', el.value); el.classList.remove('bad'); vals.push(v); } } catch (err) { t.classList.add('bad'); t.title = err.message; return; }
        const [a, b] = vals;
        mutate(s => {
          const id2 = active(), o = id2 && sel.length ? null : s;
          const targets = id2 ? sel.filter(i => kindOf(i) === 'body') : [null];
          for (const i of targets) {
            const obj = i ? E.partOf(s, i) : s;
            if (a === undefined && b === undefined) E.delIn(obj, path); else E.setIn(obj, path, [a === undefined ? b : a, b === undefined ? a : b]);
          }
          void o;
        });
        return;
      }
      if (t.dataset.sk) {
        let v; try { v = E.parseField('num', t.value); t.classList.remove('bad'); } catch (err) { t.classList.add('bad'); t.title = err.message; return; }
        if (v === undefined) return; const sk = t.dataset.sk, sec = subSel.sec, id2 = subSel.id; pendingSub = { ...subSel };
        mutate(s => { E.setAt(E.partOf(s, id2), sk, sec, v); }); return;
      }
      if (t.id === 'scaleIn') return;
      const k = t.dataset.k; if (!k) return;
      let v; try { v = t.type === 'checkbox' ? t.checked : E.parseField(t.dataset.t, t.value); t.classList.remove('bad'); } catch (err) { t.classList.add('bad'); t.title = err.message; return; }
      const id = active(), kind = id ? kindOf(id) : 'ship', targets = id ? sel.filter(i => kindOf(i) === kind) : [null];
      mutate(s => { for (const i of targets) { const o = i ? E.partOf(s, i) : s; if (/^offset\.[xyz]$/.test(k) && i) E.setField(o, kindOf(i), k, v); else if (v === undefined || (t.dataset.t === 'bool' && !v && k !== 'doubleside' && k !== 'vertical' && k !== 'propeller')) E.delIn(o, k); else E.setIn(o, k, v); } });
    });
    const faceAct = e => {
      const c = e.target.closest('[data-face]'); if (!c || !edit) return false;
      const segs = facesOf(), one = c.dataset.face === 'all' ? null : +c.dataset.face, list = one === null ? segs : [one];
      openPick(c, faceTexAt(partNow(), list[0]), n => setFaceTexture(list, n)); return true;
    };
    const texAct = e => {
      const del = e.target.closest('[data-del]'), chip = e.target.closest('.tex[data-i]'), add = e.target.closest('[data-add]');
      if (del) { const i = +del.dataset.del; setTexture(l => l.filter((_, k) => k !== i)); return true; }
      if (chip) { const i = +chip.dataset.i, cur = texList(E.getIn(partNow(), 'texture'))[i]; openPick(chip, cur, n => setTexture(l => l.map((x, k) => k === i ? n : x))); return true; }
      if (add) { const l = texList(E.getIn(partNow(), 'texture')); openPick(add, l[l.length - 1] ?? 0, n => setTexture(l2 => [...l2, n])); return true; }
      return false;
    };
    const partNow = () => (active() ? E.partOf(ship, active()) : ship);
    box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tex[data-face]')) { e.preventDefault(); faceAct(e); } else if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tex[data-i]')) { e.preventDefault(); texAct(e); } });
    box.addEventListener('click', e => {
      if (faceAct(e) || texAct(e)) return;
      if (e.target.closest('.pname')) { renameInProps(active()); return; }
      if (e.target.id === 'sepBtn') { separateSel(); return; }
      if (e.target.id === 'w2bBtn') { wingToBodySel(); return; }
      if (e.target.id === 'b2wBtn') { bodyToWingSel(); return; }
      if (e.target.id === 'ungrpBtn') { ungroupSel(); return; }
      if (e.target.id === 'unparBtn') { unparentSel(); return; }
      const mode = e.target.closest('[data-mode]');
      if (mode) { if (mode.dataset.mode === 'part') subSel = null; else if (lastSub) subSel = { ...lastSub }; lastKey = ''; changed(); return; }
      if (e.target.id !== 'scaleGo') return;
      const ev = id2 => E.evalExpr($(id2).value), a = ev('scaleIn'), F = { x: a * ev('scX'), y: a * ev('scY'), z: a * ev('scZ') };
      if (!(F.x > 0 && F.y > 0 && F.z > 0)) { for (const id2 of ['scaleIn', 'scX', 'scY', 'scZ']) $(id2).classList.toggle('bad', !(ev(id2) > 0)); return; }
      const targets = sel.slice(), c = selBox(), k2 = 0.01 * (Number(ship.scale) || 1);
      mutate(s => { for (const i of targets) E.scaleBy(s, i, F); if (targets.length > 1 && c) E.scaleOffsets(s, targets, { x: c[1] / k2, y: c[0] / k2, z: c[2] / k2 }, F); });
    });
    box.addEventListener('keydown', e => {
      const t = e.target;
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && t.matches('input[type=text]') && (t.dataset.pair || t.dataset.t === 'num' || t.dataset.t === 'int' || t.dataset.sk)) {
        const v = parseFloat(t.value); if (Number.isFinite(v) || t.value === '') {
          e.preventDefault(); const st = e.shiftKey ? 10 : e.altKey ? .1 : 1, n = (Number.isFinite(v) ? v : 0) + (e.key === 'ArrowUp' ? st : -st);
          t.value = String(Math.round(n * 100) / 100); t.dispatchEvent(new Event('change', { bubbles: true })); return;
        }
      }
      if (e.key === 'Enter' && t.matches('input[type=text]')) t.blur(); if (e.key === 'Escape') t.blur();
    });
  }

  /* ---------- picking and the overlay ---------- */
  // the faces of some parts only (the model knows where each part's faces are), instead of a pass over every face of the ship
  function partFaces(m, keys) { const has = k => (keys.has ? keys.has(k) : keys.includes(k)); if (!m.parts) return m.faces.filter(f => has(f.key)); const out = []; for (const p of m.parts) if (has(p.key)) for (let k = p.f0, e = p.f0 + p.nf; k < e; k++) out.push(m.faces[k]); return out; }
  const pick = (x, y) => { const f = pickFace(x, y); return f ? f.key : null; };
  // the model's points on the screen, worked out once for the same camera and model (the objects are reused, nothing is allocated per frame)
  let pc = { m: null, sig: '', P: [] };
  function projected(m) {
    const sig = viewer.camSig();
    if (pc.m === m && pc.sig === sig) return pc.P;
    const proj = viewer.projector(), V = m.vertices, P = pc.P;
    for (let i = 0; i < V.length; i++) P[i] = proj(V[i], P[i]);
    P.length = V.length; pc = { m, sig, P }; return P;
  }
  function pickFace(x, y) {
    const m = viewer.model(); if (!m) return null;
    const P = projected(m); let best = null, bd = Infinity;
    for (const f of m.faces) {
      const a = P[f.i[0]], b = P[f.i[1]], c = P[f.i[2]];
      const den = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y); if (Math.abs(den) < 1e-9) continue;
      const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / den, v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / den, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const d = u * a.d + v * b.d + w * c.d; if (d < bd) { bd = d; best = f; }
    }
    return best;
  }
  const rel = e => { const r = viewer.rect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  let boxMemo = null;
  function selBox() {                                                          // the middle of the selected parts, in model coordinates (remembered for the same model and selection)
    if (refSel) { const r = refById(refSel); return r ? refCenter(r) : null; }
    const m = viewer.model(); if (!m || !sel.length) return null;
    const mk = sel.join('|') + (edit ? '#E' + JSON.stringify([edit.secs, edit.pt]) : '') + (subSel ? '#' + subSel.id + subSel.sec + subSel.side : '');
    if (boxMemo && boxMemo.m === m && boxMemo.k === mk) return boxMemo.v;
    const v = selBox0(m); boxMemo = { m, k: mk, v }; return v;
  }
  function selBox0(m) {
    if (edit && (edit.pt || edit.secs.length)) {
      const vs = edit.pt ? [m.sections.find(x => x.key === edit.id && sameSec(x, edit.pt))].filter(Boolean).map(sc => [sc.v[edit.pt.u]])[0] || []
        : m.sections.filter(x => x.key === edit.id && edit.secs.some(s => sameSec(s, x))).flatMap(x => x.v);
      if (vs.length) { const c = [0, 0, 0]; for (const i of vs) for (let k = 0; k < 3; k++) c[k] += m.vertices[i][k] / vs.length; return c; }
    }
    if (subSel) { const sc = secOf(m); if (sc) { const c = [0, 0, 0]; for (const i of sc.v) for (let k = 0; k < 3; k++) c[k] += m.vertices[i][k] / sc.v.length; return c; } }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let n = 0;
    for (const fi of outlineOf(m).faces) for (const i of m.faces[fi].i) { n++; const v = m.vertices[i]; for (let k = 0; k < 3; k++) { if (v[k] < lo[k]) lo[k] = v[k]; if (v[k] > hi[k]) hi[k] = v[k]; } }
    return n ? lo.map((x, k) => (x + hi[k]) / 2) : null;
  }
  /* ---------- loop cut (Ctrl+R): new sections in the middle of a segment ---------- */
  // cut = { n: number of cuts, hit: { id, seg, side } | null }. The wheel changes n, a click cuts, Esc leaves.
  function cutOn(on) {
    if (on === !!cut) return;
    if (on && (op || !ship)) return;
    cut = on ? { n: 1, hit: null } : null; viewer.canvas.classList.toggle('tool-cut', !!cut);
    const line = $('opLine');
    if (cut) { line.hidden = false; line.dataset.op = '1'; cutText(); updateCutHover(); } else { line.hidden = true; delete line.dataset.op; }
    viewer.redraw();
  }
  const cutText = () => { $('opLine').textContent = `Loop cut: ${cut.n} cut${cut.n > 1 ? 's' : ''}${cut.hit ? ` in ${E.split(cut.hit.id)[1]}, between sections ${cut.hit.seg} and ${cut.hit.seg + 1}` : ' (point at a body or wing)'}   (wheel: more / fewer cuts · click: cut · Esc: cancel)`; };
  function updateCutHover() {
    if (!cut || !mouse) return;
    const f = pickFace(mouse.x, mouse.y), g = f && E.split(f.key)[0], ok = f && (g === 'bodies' || g === 'wings') && Number.isInteger(f.seg);
    const hit = ok ? { id: f.key, seg: f.seg, side: f.side } : null, same = (!hit && !cut.hit) || (hit && cut.hit && hit.id === cut.hit.id && hit.seg === cut.hit.seg && hit.side === cut.hit.side);
    if (!same) { cut.hit = hit; cutText(); viewer.redraw(); }
  }
  function confirmCut() {
    if (!cut || !cut.hit) return; const { id, seg } = cut.hit, n = cut.n; cutOn(false);
    mutate(s => { if (!E.cutSegment(s, id, seg, n)) { api.status('This part cannot be cut there.'); return false; } }, sel.slice());
  }
  function drawCut(g, proj) {                                                      // the rings that would be made, like Blender's yellow loop (here white)
    const m = viewer.model(); if (!m || !cut || !cut.hit) return; const { id, seg, side } = cut.hit;
    const A = m.sections.find(x => x.key === id && x.sec === seg && x.side === side), B = m.sections.find(x => x.key === id && x.sec === seg + 1 && x.side === side);
    if (!A || !B) return;
    let ia = A.v, ib = B.v;
    if (E.split(id)[0] === 'wings') { const pts = v => (v.length >= 4 ? [v[0], v[1], v[3], v[2]] : [v[0], v[v.length - 1]]); ia = pts(A.v); ib = pts(B.v); if (ia.length !== ib.length) { ia = [A.v[0], A.v[A.v.length > 3 ? 3 : A.v.length - 1]]; ib = [B.v[0], B.v[B.v.length > 3 ? 3 : B.v.length - 1]]; } }
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    for (let k = 1; k <= cut.n; k++) {
      const t = k / (cut.n + 1), pts = ia.map((a, u) => { const p = m.vertices[a], q = m.vertices[ib[u]]; return proj([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); });
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); if (pts.length > 2) g.closePath();
      g.strokeStyle = 'rgba(8,10,14,.6)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = '#ffffff'; g.lineWidth = 2.2; g.stroke();
    }
    g.restore();
  }
  const secOf = m => (subSel ? m.sections.find(x => x.key === subSel.id && x.sec === subSel.sec && x.side === subSel.side) : null);
  // Alt+click: one section of the part under the cursor (one value of each of its lists)
  const HANDLE = { x: 'X axis: sideways', y: 'Y axis: along the ship', z: 'Z axis: up', c: 'All sizes together' };
  function updateGizmoHover() {
    const h = sel.length && tool !== 'select' && mouse && !op ? gizmoHit(mouse) : null, same = (!h && !gHover) || (h && gHover && h.k === gHover.k && h.type === gHover.type);
    if (same) return; gHover = h; viewer.canvas.classList.toggle('tool-handle', !!h); viewer.redraw();
    if (h) viewer.toast(({ move: 'Move', rotate: 'Turn', scale: 'Scale' })[h.type] + ' · ' + (h.type === 'rotate' ? (wingTurn(sel) ? 'tips up and down' : 'around the vertical axis') : HANDLE[h.k]));
  }
  function sectionAt(p) {                                                    // the section under the cursor: the nearest one of the part there
    const id = pick(p.x, p.y), m = viewer.model(); if (!id || !m) return null;
    let best = null, bd = Infinity;
    for (const sc of m.sections) {
      if (sc.key !== id) continue;
      const c = [0, 0, 0]; for (const i of sc.v) for (let k = 0; k < 3; k++) c[k] += m.vertices[i][k] / sc.v.length;
      const S = viewer.toScreen(c), d = Math.hypot(S.x - p.x, S.y - p.y); if (d < bd) { bd = d; best = sc; }
    }
    return best && { id, sec: best.sec, side: best.side, sc: best };
  }
  // while Alt is held: show which section a click would pick
  function updateAltHover() {
    let h = null;
    if (altHeld && mouse && !op) { const r = sectionAt(mouse); h = r ? { id: r.id, sec: r.sec, side: r.side } : null; }
    const same = (a, b) => (!a && !b) || (a && b && a.id === b.id && a.sec === b.sec && a.side === b.side);
    if (!same(h, hoverSec)) {
      hoverSec = h; viewer.redraw();
      if (h) viewer.toast(`Alt+click: ${E.split(h.id)[1]}, section ${h.sec}`);
    }
    viewer.canvas.classList.toggle('tool-alt', altHeld);
  }
  function pickSection(p) {
    const r = sectionAt(p); if (!r) return; const { id } = r, best = r.sc;
    if (subSel && subSel.id === id && subSel.sec === best.sec && subSel.side === best.side) { subSel = null; changed(); return; }
    sel = [id]; subSel = { id, sec: best.sec, side: best.side }; lastSub = { ...subSel }; lastKey = ''; changed();
    viewer.toast(`${E.split(id)[1]}: section ${best.sec} (Alt+click again to leave)`);
  }
  // model unit vectors for the data axes: x = sideways (F), y = along the ship (L), z = up (A)
  const AX = { x: [0, 1, 0], y: [1, 0, 0], z: [0, 0, 1] }, COL = { x: '#e5534b', y: '#6fcf6f', z: '#5b9cf5' };
  const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  function gizmo() { const c = selBox(); return !c || tool === 'select' ? null : gizmoAt(c); }
  function gizmoAt(c) {
    const O = viewer.toScreen(c), axes = {};
    for (const k of ['x', 'y', 'z']) {
      const S = viewer.toScreen(add3(c, AX[k], .05)), dx = S.x - O.x, dy = S.y - O.y, l = Math.hypot(dx, dy);
      axes[k] = { dx: l > 1e-6 ? dx / l : 0, dy: l > 1e-6 ? dy / l : 0, len: l * 20 };       // px per model unit (l is for 0.05)
    }
    return { c, O, axes };
  }
  const GLEN = 64;
  // The turning ring lies in the plane a part turns in (the floor plane: X and Y; the turn is about the vertical axis), so it is seen as an ellipse
  // that follows the camera: round from above, a thin line from the side.
  // A body turns about the vertical axis (its ring lies on the floor); a wing's `angle` tips it up and down about the ship's length axis, so with only wings
  // selected the ring stands upright across the ship (the plane of sideways and up).
  // A `vertical` body (stood on end) turns about the ship's length axis too: its `angle` swings it sideways and up, so its ring stands upright as well (the other way round).
  const isUpright = i => kindOf(i) === 'wing' || (kindOf(i) === 'body' && !!(E.partOf(ship, i) && E.partOf(ship, i).vertical));
  const wingTurn = ids => { const l = (ids || []).filter(i => kindOf(i) !== 'torus'); return l.length > 0 && l.every(isUpright); };
  const turnFlip = ids => { const l = (ids || []).filter(i => kindOf(i) !== 'torus'); return l.length > 0 && l.every(i => kindOf(i) === 'body') ? -1 : 1; };
  const turnWing = () => wingTurn(op && op.ids && op.ids.length ? op.ids : sel);
  function ringPts(gz) {
    const sc = Math.max(gz.axes.x.len, gz.axes.y.len, gz.axes.z.len, 1e-6), R = GLEN / sc, pts = [], PA = AX.x, PB = turnWing() ? AX.z : AX.y;
    for (let i = 0; i < 72; i++) { const t = i / 72 * Math.PI * 2, c = Math.cos(t) * R, s = Math.sin(t) * R; pts.push(viewer.toScreen([gz.c[0] + PA[0] * c + PB[0] * s, gz.c[1] + PA[1] * c + PB[1] * s, gz.c[2] + PA[2] * c + PB[2] * s])); }
    // The ring is drawn rounder than the true view of the floor plane: the height of the ellipse is the fourth root of its true ratio (a plane seen at 15 degrees: 0.26 high
    // becomes 0.71), so it still reads as a circle at a low angle; seen exactly edge-on it is still a flat line.
    const mx = pts.reduce((q, p) => q + p.x, 0) / pts.length, my = pts.reduce((q, p) => q + p.y, 0) / pts.length;
    let sxx = 0, syy = 0, sxy = 0; for (const p of pts) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    const tr = sxx + syy, dt = Math.sqrt(Math.max(0, (sxx - syy) * (sxx - syy) / 4 + sxy * sxy)), l1 = tr / 2 + dt, l2 = Math.max(0, tr / 2 - dt);
    if (l1 > 1e-6 && l2 > 1e-9) {
      const r = Math.sqrt(l2 / l1), th = .5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux, k = Math.pow(r, .25) / r;
      return pts.map(p => { const dx = p.x - mx, dy = p.y - my, u = dx * ux + dy * uy, v = (dx * vx + dy * vy) * k; return { ...p, x: mx + u * ux + v * vx, y: my + u * uy + v * vy }; });
    }
    return pts;
  }
  function ringDist(pts, p) {                                                        // how far (px) a screen point is from the ring
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2));
      best = Math.min(best, Math.hypot(p.x - a.x - vx * t, p.y - a.y - vy * t));
    }
    return best;
  }
  function strokeRing(g, pts) { g.beginPath(); pts.forEach((a, i) => (i ? g.lineTo(a.x, a.y) : g.moveTo(a.x, a.y))); g.closePath(); }
  // the angle of a screen point round the middle of the selection, measured in the turning plane (so dragging along the ellipse turns evenly)
  function turnAngle(c, O, p) {
    const wing = turnWing(), ex = viewer.toScreen(add3(c, AX.x, .05)), ey = viewer.toScreen(add3(c, wing ? AX.z : AX.y, .05)), a = (ex.x - O.x) / .05, b = (ey.x - O.x) / .05, cc = (ex.y - O.y) / .05, d = (ey.y - O.y) / .05, det = a * d - b * cc;
    const dx = p.x - O.x, dy = p.y - O.y;
    if (Math.abs(det) < 1e-3 * (a * a + b * b + cc * cc + d * d)) return Math.atan2(dy, dx);              // the plane is seen edge-on: the screen angle is all there is
    const u = (d * dx - b * dy) / det, v = (-cc * dx + a * dy) / det;
    return Math.atan2(v, u) * (wing || det > 0 ? 1 : -1);                                // (a wing: the angle from sideways towards up, whatever side the camera is on)
  }
  // the three axes in the view: faint lines through the middle of the ship (X red, Y green, Z blue, as in Blender) and a small compass in the corner
  // active axes of a G / R / S in progress: one axis (X / Y / Z) or two (Shift+X / Y / Z)
  const activeAxes = () => (!op ? [] : op.axis ? [op.axis] : op.plane ? ['x', 'y', 'z'].filter(q => q !== op.plane) : []);
  // a line through screen point (px, py) in direction (ux, uy), across the whole canvas
  function longLine(g, px, py, ux, uy) { g.beginPath(); g.moveTo(px - ux * 6000, py - uy * 6000); g.lineTo(px + ux * 6000, py + uy * 6000); g.stroke(); }
  // where the ray from (px, py) in direction (ux, uy) leaves the canvas (for the axis letter)
  function edgePoint(px, py, ux, uy, w, h, m = 16) {
    let t = Infinity;
    if (ux > 1e-6) t = Math.min(t, (w - m - px) / ux); else if (ux < -1e-6) t = Math.min(t, (m - px) / ux);
    if (uy > 1e-6) t = Math.min(t, (h - m - py) / uy); else if (uy < -1e-6) t = Math.min(t, (m - py) / uy);
    return t > 0 && isFinite(t) ? [px + ux * t, py + uy * t] : null;
  }
  // the floor: a grid on the plane of X and Y (as in Blender). With Snap on the cells are the snap step; otherwise the step follows the zoom.
  function drawGrid(g, w, h, proj, m) {
    // the floor (X / Y plane) normally; in a view along an axis, the plane you are looking at (the other two axes)
    const av = viewer.axisView(), others = av ? ['x', 'y', 'z'].filter(q => q !== av[1]) : null;
    const UA = others ? AX[others[0]] : [1, 0, 0], UB = others ? AX[others[1]] : [0, 1, 0], pt = (a, b) => [UA[0] * a + UB[0] * b, UA[1] * a + UB[1] * b, UA[2] * a + UB[2] * b];
    const e = 0.3, P0 = proj([0, 0, 0]), PL = proj(pt(e, 0)), PF = proj(pt(0, e));
    const aL = [(PL.x - P0.x) / e, (PL.y - P0.y) / e], aF = [(PF.x - P0.x) / e, (PF.y - P0.y) / e], det = aL[0] * aF[1] - aL[1] * aF[0];
    const flat = Math.abs(det) < 0.004 * Math.hypot(...aL) * Math.hypot(...aF);              // seen exactly edge-on: no floor to draw
    if (flat) return;
    const nearFlat = Math.abs(det) < 0.06 * Math.hypot(...aL) * Math.hypot(...aF);          // nearly edge-on: still drawn, over a limited stretch
    const unit = 0.01 * (Number(ship && ship.scale) || 1), pxPerData = Math.max(Math.sqrt(Math.abs(det)), nearFlat ? Math.hypot(...aL) * .25 : 0) * unit;   // pixels per data unit (near the middle)
    let step = snapOn ? snapStep : [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(v => v * pxPerData >= 26) || 1000;
    while (step * pxPerData < 8) step *= 5;
    const toLF = (x, y) => { const dx = x - P0.x, dy = y - P0.y; return [(dx * aF[1] - dy * aF[0]) / det, (aL[0] * dy - aL[1] * dx) / det]; };   // screen -> (L, F) on the floor (exact in a flat view)
    const persp = !viewer.isOrtho(), grow = persp ? 2.2 : 1;
    const b = m.bounds, size = b ? Math.max(.6, ...b.lo.map(Math.abs), ...b.hi.map(Math.abs)) : 1.5, cap = size * (persp ? 14 : 400);
    const cs = [toLF(0, 0), toLF(w, 0), toLF(0, h), toLF(w, h)];
    const rng = k => (nearFlat ? [-cap, cap] : [Math.max(-cap, Math.min(...cs.map(c => c[k])) * grow), Math.min(cap, Math.max(...cs.map(c => c[k])) * grow)]);
    const Lr = rng(0), Fr = rng(1), sM = step * unit, major = 5;
    g.save(); g.lineWidth = 1; g.strokeStyle = '#c8d2e6';
    // a floor line, cut where it would get too close to (or behind) the camera
    const seg = (L1, F1, L2, F2, a) => {
      let A = [L1, F1], B2 = [L2, F2], wa = proj(pt(A[0], A[1])).w, wb = proj(pt(B2[0], B2[1])).w;
      if (wa < .3 && wb < .3) return;
      const cut = (good, bad) => { for (let i = 0; i < 12; i++) { const mid = [(good[0] + bad[0]) / 2, (good[1] + bad[1]) / 2]; if (proj(pt(mid[0], mid[1])).w >= .3) good = mid; else bad = mid; } return good; };
      if (wa < .3) A = cut(B2, A); else if (wb < .3) B2 = cut(A, B2);
      const p1 = proj(pt(A[0], A[1])), p2 = proj(pt(B2[0], B2[1]));
      g.globalAlpha = a; g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
    };
    let i0 = Math.ceil(Lr[0] / sM), i1 = Math.floor(Lr[1] / sM);
    if (i1 - i0 < 400) for (let i = i0; i <= i1; i++) if (i) seg(i * sM, Fr[0], i * sM, Fr[1], i % major ? .07 : .17);
    i0 = Math.ceil(Fr[0] / sM); i1 = Math.floor(Fr[1] / sM);
    if (i1 - i0 < 400) for (let i = i0; i <= i1; i++) if (i) seg(Lr[0], i * sM, Lr[1], i * sM, i % major ? .07 : .17);
    g.restore();
    g.save(); g.font = '10px system-ui, sans-serif'; g.fillStyle = 'rgba(200,210,230,.55)'; g.fillText(`${step} unit${step === 1 ? '' : 's'} per cell${snapOn ? ' (snap)' : ''}${viewer.isOrtho() ? ' · orthographic' + (others ? ' · ' + others[0].toUpperCase() + others[1].toUpperCase() + ' plane' : '') : ''}`, 10, h - 8); g.restore();
  }
  function drawAxes(g, w, h, m) {
    const act = activeAxes(), o0 = viewer.toScreen([0, 0, 0]);
    g.save(); g.lineCap = 'round'; g.font = '11px system-ui, sans-serif';
    for (const k of ['x', 'y', 'z']) {
      const p = viewer.toScreen(AX[k].map(x => x * .3)), l = Math.hypot(p.x - o0.x, p.y - o0.y); if (l < 1e-6) continue;       // an axis pointing at the viewer is a dot
      const ux = (p.x - o0.x) / l, uy = (p.y - o0.y) / l, on = act.includes(k);
      g.strokeStyle = COL[k]; g.globalAlpha = act.length ? (on ? .95 : .12) : .4; g.lineWidth = on ? 2.5 : 1; longLine(g, o0.x, o0.y, ux, uy);
      const e = edgePoint(o0.x, o0.y, ux, uy, w, h); if (e) { g.globalAlpha = on || !act.length ? .9 : .3; g.fillStyle = COL[k]; g.font = (on ? 'bold 13px' : '11px') + ' system-ui, sans-serif'; g.fillText(k.toUpperCase(), e[0] - 4, e[1] + 4); }
    }
    g.restore();
    drawCompass(g, w, h);
  }
  // the compass: six balls, one for each end of each axis; they turn with the view. Click one (or press Numpad 1 / 3 / 7, with Ctrl for the opposite side) to look along that axis.
  const CNAME = { '+x': 'Right (+X)', '-x': 'Left (-X)', '+y': 'Rear (+Y)', '-y': 'Front (-Y)', '+z': 'Top (+Z)', '-z': 'Bottom (-Z)' };
  function compassBalls(w) {
    const cx = w - 46, cy = 46, R = 26, o = viewer.toScreen([0, 0, 0]), sc = viewer.scale(), out = [];
    for (const k of ['x', 'y', 'z']) {
      const p = viewer.toScreen(AX[k].map(x => x * .05)), l = Math.hypot(p.x - o.x, p.y - o.y), f = Math.min(1, l / (.05 * sc) || 0), ux = l > 1e-9 ? (p.x - o.x) / l : 0, uy = l > 1e-9 ? (p.y - o.y) / l : 0;
      const dep = p.d - o.d;
      out.push({ key: '+' + k, k, x: cx + ux * f * R, y: cy + uy * f * R, d: dep, r: 8 }, { key: '-' + k, k, x: cx - ux * f * R, y: cy - uy * f * R, d: -dep, r: 7 });
    }
    return { cx, cy, balls: out.sort((a, b) => b.d - a.d) };       // far ones first
  }
  function compassHit(p) {
    const w = viewer.rect().width, { balls, cx, cy } = compassBalls(w);
    if (Math.hypot(p.x - cx, p.y - cy) > 46) return null;
    let best = null; for (const b of balls) { if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 2) best = b; }     // the nearest one is drawn last, so it wins
    return best && best.key;
  }
  function drawCompass(g, w, h) {
    const { cx, cy, balls } = compassBalls(w);
    g.save(); g.fillStyle = 'rgba(15,17,20,.55)'; g.beginPath(); g.arc(cx, cy, 40, 0, 7); g.fill();
    for (const b of balls) {
      const pos = b.key[0] === '+', hot = cHover === b.key;
      g.strokeStyle = COL[b.k]; g.lineWidth = 2; g.globalAlpha = pos ? .9 : .35; g.beginPath(); g.moveTo(cx, cy); g.lineTo(b.x, b.y); g.stroke();
      g.globalAlpha = 1; g.beginPath(); g.arc(b.x, b.y, b.r + (hot ? 2 : 0), 0, 7);
      if (pos) { g.fillStyle = COL[b.k]; g.fill(); } else { g.fillStyle = 'rgba(15,17,20,.8)'; g.fill(); g.strokeStyle = COL[b.k]; g.lineWidth = 1.6; g.stroke(); }
      if (hot) { g.beginPath(); g.arc(b.x, b.y, b.r + 4, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
      g.fillStyle = pos ? '#0f1114' : COL[b.k]; g.font = 'bold 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (pos || hot) g.fillText(b.k.toUpperCase(), b.x, b.y + .5);
    }
    if (cHover) {                                                                    // what the hovered ball does
      const txt = 'Look along ' + CNAME[cHover], tw = g.measureText(txt).width + 12;
      g.globalAlpha = 1; g.textAlign = 'right'; g.fillStyle = 'rgba(15,17,20,.92)'; g.fillRect(cx - 44 - tw, cy - 10, tw, 20); g.fillStyle = '#e8eaee'; g.font = '11px system-ui, sans-serif'; g.fillText(txt, cx - 50, cy + .5);
    }
    g.restore();
  }
  let ocache = null;
  function outlineOf(m) {
    const key = sel.join('|') + '#' + m.faces.length + '#' + m.vertices.length;                  // the same faces and points: the same edges, even while a part is being moved
    if (ocache && ocache.key === key) { ocache.m = m; return ocache; }
    const set = new Set(sel), faces = [], edges = new Map(), keyOf = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
    m.faces.forEach((f, fi) => { if (set.has(f.key)) faces.push(fi); });
    for (const fi of faces) { const f = m.faces[fi]; for (let k = 0; k < 3; k++) { const a = f.i[k], b = f.i[(k + 1) % 3], e = keyOf(a, b), o = edges.get(e); if (!o) edges.set(e, { a, b, f1: fi, f2: -1 }); else o.f2 = fi; } }
    const E1 = [...edges.values()], n = E1.length, ea = new Int32Array(n), eb = new Int32Array(n), f1 = new Int32Array(n), f2 = new Int32Array(n);
    E1.forEach((o, i) => { ea[i] = o.a; eb[i] = o.b; f1[i] = o.f1; f2[i] = o.f2; });
    const front = new Uint8Array(m.faces.length), oa = new Int32Array(n), ob = new Int32Array(n);
    ocache = { m, key, faces, segs(P) {
      const m = this.m; for (const fi of faces) { const f = m.faces[fi], A = P[f.i[0]], B = P[f.i[1]], C = P[f.i[2]]; front[fi] = ((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) > 0 ? 1 : 0; }
      let c = 0; for (let i = 0; i < n; i++) if (f2[i] < 0 || front[f1[i]] !== front[f2[i]]) { oa[c] = ea[i]; ob[c] = eb[i]; c++; }
      return { a: oa, b: ob, n: c };
    } };
    return ocache;
  }
  function drawOverlay() {
    const cv = $('selCv'), vr = viewer.rect(), d = viewer.dpr(), w = Math.round(vr.width), h = Math.round(vr.height);
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    paintRefs(w, h, d); drawRefs(g, false); drawRefSel(g);
    const m = viewer.model(); if (!m) return;
    const proj = viewer.projector(), P = projected(m);
    if (altHeld) {                                                                    // Alt: every point of the model is shown (Alt+click picks a section)
      g.save(); g.fillStyle = 'rgba(8,10,14,.6)'; for (const p of P) if (p.w > 0) g.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
      g.fillStyle = '#e6eeff'; for (const p of P) if (p.w > 0) g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); g.restore();
    }
    if (gridOn) drawGrid(g, w, h, proj, m);
    if (cut) drawCut(g, proj);
    if (axesOn || activeAxes().length) drawAxes(g, w, h, m);
    const paint = (keys, fill, stroke, lw) => {                                    // the faces of these parts as one path: one fill and one stroke (not one per face)
      g.lineJoin = 'round'; g.beginPath();
      const tri = f => { const a = P[f.i[0]], b = P[f.i[1]], c = P[f.i[2]]; g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(a.x, a.y); };   // (closed by hand: closePath on a long path is slow)
      if (m.parts) { for (const p of m.parts) if (keys.includes(p.key)) for (let k = p.f0, e = p.f0 + p.nf; k < e; k++) tri(m.faces[k]); }
      else for (const f of m.faces) if (keys.includes(f.key)) tri(f);
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
    };
    if (xrayOn) {                                                                  // X-ray: thin edges of every face
      g.strokeStyle = 'rgba(200,210,230,.22)'; g.lineWidth = 1; g.beginPath();
      for (const f of m.faces) { const a = P[f.i[0]], b = P[f.i[1]], c = P[f.i[2]]; g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath(); }
      g.stroke();
    }
    if (hover && !sel.includes(hover)) paint([hover], 'rgba(255,255,255,.10)', 'rgba(255,255,255,.35)', 1);
    if (sel.length && hlMode !== 'off' && !texPeek) {                                   // the selection: all edges (Full), only the outline (Edges, the default), or nothing (Off, or while a texture is being edited)
      if (hlMode === 'full') { paint(sel, 'rgba(130,160,220,.20)', 'rgba(185,205,255,.6)', 1); if (active()) paint([active()], 'rgba(160,185,240,.12)', 'rgba(255,255,255,.95)', 1.2); }
      else {
        // the outline: edges at the border of the part and its silhouette (where the surface turns away from the viewer). Which edges there are only changes with
        // the model and the selection, so that is worked out once; each picture only asks which faces look towards the viewer.
        const oc = outlineOf(m), segs = oc.segs(P);
        const trace = () => { g.beginPath(); for (let i = 0; i < segs.n; i++) { const a = P[segs.a[i]], b = P[segs.b[i]]; g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } g.stroke(); };
        g.lineJoin = 'round'; g.lineCap = 'round';
        g.strokeStyle = 'rgba(8,10,14,.55)'; g.lineWidth = 3.6; trace();                // a dark edge under the light one, so it shows on bright and dark surfaces
        g.strokeStyle = 'rgba(220,230,255,.95)'; g.lineWidth = 1.6; trace();
      }
    }
    if (altHeld && hoverSec) {
      const hs = m.sections.find(x => x.key === hoverSec.id && x.sec === hoverSec.sec && x.side === hoverSec.side);
      if (hs) {
        const q = hs.v.map(i => P[i]); g.save(); g.setLineDash([6, 4]); g.beginPath(); q.forEach((a, i) => (i ? g.lineTo(a.x, a.y) : g.moveTo(a.x, a.y))); if (q.length > 2) g.closePath();
        g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke(); g.restore(); g.fillStyle = '#ffffff'; for (const a of q) { g.beginPath(); g.arc(a.x, a.y, 3.5, 0, 7); g.fill(); }
      }
    }
    if (edit) drawEdit(g, m, P);
    drawPropCircles(g);
    drawWrapCursor(g, w, h);
    if (op && op.snapT) { const q = viewer.toScreen(op.snapT); g.save(); g.strokeStyle = '#ffd27a'; g.lineWidth = 2; g.beginPath(); g.arc(q.x, q.y, 9, 0, 7); g.stroke(); g.restore(); }
    drawBoxSel(g);
    const sc = secOf(m);
    if (sc && !edit) {
      const q = sc.v.map(i => P[i]); g.beginPath(); q.forEach((a, i) => (i ? g.lineTo(a.x, a.y) : g.moveTo(a.x, a.y))); if (q.length > 2) g.closePath();
      g.strokeStyle = '#b9cdff'; g.lineWidth = 2.5; g.stroke(); g.fillStyle = '#b9cdff'; for (const a of q) { g.beginPath(); g.arc(a.x, a.y, 3, 0, 7); g.fill(); }
    }
    if (op && op.type === 'rotate' && op.c) {                    // an R in progress: show the plane it turns in
      const rp = ringPts(gizmoAt(op.c)); g.save(); strokeRing(g, rp); g.strokeStyle = COL.z; g.globalAlpha = .85; g.lineWidth = 2.5; g.stroke(); g.restore();
    }
    const gz = gizmo(); if (!gz) return;
    const { O } = gz; g.lineCap = 'round';
    const hot = k => !!(gHover && gHover.k === k);
    for (const q of activeAxes()) {                                                 // the axes a G / R / S works on, through the middle of the selection, like Blender
      const a = gz.axes[q]; g.save(); g.lineCap = 'round';
      g.strokeStyle = COL[q]; g.globalAlpha = .22; g.lineWidth = 7; longLine(g, O.x, O.y, a.dx, a.dy);
      g.globalAlpha = 1; g.lineWidth = 2; longLine(g, O.x, O.y, a.dx, a.dy); g.restore();
    }
    if (tool === 'rotate') {
      const rp = ringPts(gz); strokeRing(g, rp);
      if (hot('z')) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 12; g.stroke(); strokeRing(g, rp); g.strokeStyle = '#fff'; g.lineWidth = 4; } else { g.strokeStyle = COL.z; g.lineWidth = 2.5; }
      g.stroke();
    } else for (const k of ['x', 'y', 'z']) {
      const a = gz.axes[k]; if (!a.len && !a.dx && !a.dy) continue;
      const on = hot(k) || (op && op.axis === k);
      const len = GLEN * Math.min(1, Math.max(.25, Math.hypot(a.dx, a.dy) || 0) + .0), ex = O.x + a.dx * GLEN, ey = O.y + a.dy * GLEN;
      if (on) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 11; g.beginPath(); g.moveTo(O.x, O.y); g.lineTo(ex, ey); g.stroke(); }
      g.strokeStyle = g.fillStyle = on ? '#fff' : COL[k]; g.lineWidth = on ? 4 : 2.5; g.beginPath(); g.moveTo(O.x, O.y); g.lineTo(ex, ey); g.stroke();
      if (tool === 'move') { const nx = -a.dy, ny = a.dx; g.beginPath(); g.moveTo(ex + a.dx * 10, ey + a.dy * 10); g.lineTo(ex + nx * 5, ey + ny * 5); g.lineTo(ex - nx * 5, ey - ny * 5); g.closePath(); g.fill(); }
      else { const z = on ? 7 : 5; g.fillRect(ex - z, ey - z, 2 * z, 2 * z); }
      g.font = (on ? 'bold 13px' : '11px') + ' system-ui, sans-serif'; g.fillText(k.toUpperCase(), ex + a.dx * 16 - 3, ey + a.dy * 16 + 4); void len;
    }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(O.x, O.y, tool === 'scale' && hot('c') ? 7 : 3.5, 0, 7); g.fill();
  }
  function gizmoHit(p) {
    const gz = gizmo(); if (!gz) return null; const { O } = gz;
    if (tool === 'rotate') return ringDist(ringPts(gz), p) < 9 ? { type: 'rotate', k: 'z' } : null;
    if (tool === 'scale' && Math.hypot(p.x - O.x, p.y - O.y) < 10) return { type: 'scale', axis: null, k: 'c' };
    for (const k of ['x', 'y', 'z']) {
      const a = gz.axes[k], ex = O.x + a.dx * GLEN, ey = O.y + a.dy * GLEN, vx = ex - O.x, vy = ey - O.y, l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - O.x) * vx + (p.y - O.y) * vy) / l2)), dx = p.x - (O.x + vx * t), dy = p.y - (O.y + vy * t);
      if (Math.hypot(dx, dy) < 9) return { type: tool, axis: k, k };
    }
    return null;
  }

  /* ---------- Blender-style operations: G / R / S, or drag a handle ---------- */
  const snapNow = () => snapOn !== !!(op && op.ctrl);                            // snapping on, or Ctrl held to switch it for a moment
  function startRefOp(type, axis, from) {
    const r = refById(refSel); if (!r || op) return false;
    if (type === 'rotate') { viewer.toast('A reference picture cannot be turned: use Seen from for the view'); return false; }
    if (!refSeen(r)) { viewer.toast('The picture is not shown in this view: Go to view in Properties'); return false; }
    op = { ref: r, type, axis, base0: { x: r.x, y: r.y, w: r.w }, c: refCenter(r), m0: from || mouse || { x: viewer.rect().width / 2, y: viewer.rect().height / 2 }, num: '', value: 0, drag: !!from, ids: [], sel: [], base: null };
    op.last = op.m0; viewer.canvas.classList.add('tool-grab'); updateOp(op.m0); lockPointer(); return true;
  }
  function startOp(type, axis, from) {
    if (refSel) return startRefOp(type, axis, from);
    if (!sel.length || op) return false;
    if (edit && edit.pt && type === 'scale') { api.status('One point cannot be scaled: select a ring (click it) to scale.'); return false; }
    if (type === 'rotate' && (subSel || (edit && (edit.secs.length || edit.pt)))) { api.status('A single section cannot be turned: leave it (Alt+click) to turn the whole part.'); return false; }
    if (type === 'rotate' && !sel.some(i => kindOf(i) !== 'torus')) { api.status('Rings have no angle to turn.'); return false; }
    const c = pivot === 'origin' && !edit && type !== 'move' ? [0, 0, 0] : selBox(); if (!c) return false;
    op = { sub: subSel && { ...subSel }, secs: edit && !edit.pt && edit.secs.length ? edit.secs.map(s => ({ ...s })) : null, pt: edit && edit.pt ? { ...edit.pt } : null, eid: edit && edit.id, type, axis, m0: from || mouse || { x: viewer.rect().width / 2, y: viewer.rect().height / 2 }, base: E.clone(ship), ids: E.withDescendants(ship, sel), sel: sel.slice(), c, num: '', value: 0, snap: false, drag: !!from };       // the children of a moved part move with it
    op.pivot = pivot; op.dist = op.secs ? ringDists() : null; op.rings = op.dist ? ringTargets(op.dist) : null; op.touch = [...op.ids, ...sel, op.eid, op.eid ? partnerOf(op.eid) : null].filter(Boolean);
    if (type === 'move' && snapMode === 'points') {
      const m = viewer.model(), skip = new Set();
      if (m) { if (op.secs || op.pt) { for (const sc of m.sections) if (sc.key === op.eid && (op.pt ? sameSec(sc, op.pt) : op.secs.some(s => sameSec(s, sc)))) sc.v.forEach((vi, u) => { if (!op.pt || u === op.pt.u) skip.add(vi); }); } else for (const f of m.faces) if (op.ids.includes(f.key)) f.i.forEach(vi => skip.add(vi)); op.cand = snapCandidates(skip); }
    }
    op.last = op.m0; viewer.canvas.classList.add('tool-grab'); updateOp(op.m0); lockPointer(); return true;
  }
  /* ---------- the pointer wraps round the view while G / R / S is on (the browser locks it and keeps count of the movement) ---------- */
  let lock = false, vp = null;
  const opPt = e => { if (lock && op && vp) { vp.x += e.movementX; vp.y += e.movementY; return { x: vp.x, y: vp.y }; } return rel(e); };
  function lockPointer() {
    vp = { x: op.m0.x, y: op.m0.y };
    if (!wrapOn) return;                                                      // (the browser shows its own "press Esc" notice while the pointer is locked, so wrapping is opt-in)
    try { const r = viewer.canvas.requestPointerLock && viewer.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (er) {}
  }
  document.addEventListener('pointerlockchange', () => {
    lock = document.pointerLockElement === viewer.canvas;
    if (lock && op) vp = { x: (op.last || op.m0).x, y: (op.last || op.m0).y };
    else if (!lock && op) endOp(false);                                              // Esc leaves the lock: the operation is cancelled
  });
  function drawWrapCursor(g, w, h) {
    if (!lock || !op || !vp) return; const x = ((vp.x % w) + w) % w, y = ((vp.y % h) + h) % h;
    g.save(); g.strokeStyle = 'rgba(8,10,14,.8)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x, y - 9); g.lineTo(x, y + 9); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.stroke(); g.restore();
  }
  const label = () => ({ move: 'Move', rotate: 'Rotate', scale: 'Scale' })[op.type];
  // The mouse can report many times per frame: the operation is worked out once per frame, with the latest position.
  let opRaf = 0, opPending = null;
  function updateOp(m) {
    if (!op) return;
    if (!op.eff) { op.eff = { x: op.m0.x, y: op.m0.y }; op.prev = { x: op.m0.x, y: op.m0.y }; }
    const kk = op.shift ? .1 : 1; op.eff = { x: op.eff.x + (m.x - op.prev.x) * kk, y: op.eff.y + (m.y - op.prev.y) * kk }; op.prev = { x: m.x, y: m.y };      // Shift held: fine control, the mouse counts a tenth
    m = op.eff; op.last = m; opPending = m; if (!opRaf) opRaf = requestAnimationFrame(() => { opRaf = 0; const q = opPending; opPending = null; if (op && q) updateOpNow(q); }); }
  // Moving under perspective: the screen distance of one unit along an axis changes along the way (a big ship, a close camera, an axis pointing at the viewer), so the
  // straight-line guess made at the start drifts, can flip, and pushes the part up and then back down. This refines the guess: the moved point is placed so that it
  // really lands under the mouse (Gauss-Newton with the projection itself). dirs: the axes moved along (1 to 3); u0: the first guess for each; returns the amounts.
  function refineMove(dirs, u0, dx, dy) {
    const O = viewer.toScreen(op.c), tx = O.x + dx, ty = O.y + dy, n = dirs.length;
    const res = u => {
      const p = [op.c[0], op.c[1], op.c[2]]; dirs.forEach((a, i) => { p[0] += a[0] * u[i]; p[1] += a[1] * u[i]; p[2] += a[2] * u[i]; });
      const S = viewer.toScreen(p); return [S.x - tx, S.y - ty, ...(n === 3 ? [S.d - O.d] : [])];
    };
    const nrm = r => Math.hypot(...r), ok = r => r.every(Number.isFinite);
    let u = u0.slice(), r = res(u); if (!ok(r)) return u0;
    for (let it = 0; it < 8; it++) {
      const h = 0.05, J = r.map(() => new Array(n).fill(0));
      for (let i = 0; i < n; i++) { const v = u.slice(); v[i] += h; const r2 = res(v); if (!ok(r2)) return u; for (let k = 0; k < r.length; k++) J[k][i] = (r2[k] - r[k]) / h; }
      const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => J.reduce((q, row) => q + row[i] * row[j], 0) + (i === j ? 1e-9 : 0)));
      const b = Array.from({ length: n }, (_, i) => -J.reduce((q, row, k) => q + row[i] * r[k], 0));
      for (let i = 0; i < n; i++) {                                                   // a small Gaussian elimination
        let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
        if (Math.abs(A[p][i]) < 1e-12) return u; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
        for (let j = i + 1; j < n; j++) { const q = A[j][i] / A[i][i]; for (let c = i; c < n; c++) A[j][c] -= q * A[i][c]; b[j] -= q * b[i]; }
      }
      const du = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let q = b[i]; for (let c = i + 1; c < n; c++) q -= A[i][c] * du[c]; du[i] = q / A[i][i]; }
      if (!du.every(Number.isFinite)) return u;
      let stepF = 1, moved = false;
      for (let tries = 0; tries < 4; tries++) {                                       // take the step, or half of it, while the point gets nearer to the mouse
        const v = u.map((x, i) => x + du[i] * stepF), r2 = res(v);
        if (ok(r2) && nrm(r2) < nrm(r)) { u = v; r = r2; moved = true; break; } stepF /= 2;
      }
      if (!moved || Math.max(...du.map(Math.abs)) * stepF < 1e-6) break;
    }
    return u;
  }
  function updateOpNow(m) {
    if (!op) return; op.last = m;
    if (op.ref) { updateRefOp(m); return; }
    const next = E.cloneFor(op.base, op.touch), O = viewer.toScreen(op.c), k = 1 / (0.01 * (Number(ship.scale) || 1));
    let txt = '';
    if (op.type === 'move') {
      let vec = [0, 0, 0], data;                                                        // vec in model units
      const dx = m.x - op.m0.x, dy = m.y - op.m0.y;
      const sv3 = a => { const S = viewer.toScreen(add3(op.c, AX[a], .1)), O3 = viewer.toScreen(op.c); return [(S.x - O3.x) * 10, (S.y - O3.y) * 10, (S.d - O3.d) * 10]; };   // screen x, y and depth of one unit along an axis
      const sv = a => sv3(a).slice(0, 2);
      const grid = t => (snapNow() && snapMode === 'grid' ? Math.round(t * k / snapStep) * snapStep / k : t);
      if (op.num !== '' && Number.isFinite(parseFloat(op.num))) { const a = op.axis || (op.plane ? ['x', 'y', 'z'].find(q => q !== op.plane) : 'y'); vec = AX[a].map(x => x * parseFloat(op.num) / k); data = `${a.toUpperCase()}: ${parseFloat(op.num)}`; }
      else if (op.axis) {
        const sc2 = sv(op.axis), l2 = sc2[0] * sc2[0] + sc2[1] * sc2[1] || 1; const t = grid(refineMove([AX[op.axis]], [(dx * sc2[0] + dy * sc2[1]) / l2], dx, dy)[0]);
        vec = AX[op.axis].map(x => x * t); data = `${op.axis.toUpperCase()}: ${+(t * k).toFixed(2)}`;
      } else if (op.plane) {                                                             // Shift + X / Y / Z: any direction except that axis
        const [a1, a2] = ['x', 'y', 'z'].filter(a => a !== op.plane), s1 = sv(a1), s2 = sv(a2), det = s1[0] * s2[1] - s1[1] * s2[0] || 1e-9;
        const [r1, r2] = refineMove([AX[a1], AX[a2]], [(dx * s2[1] - dy * s2[0]) / det, (s1[0] * dy - s1[1] * dx) / det], dx, dy), t1 = grid(r1), t2 = grid(r2);
        vec = add3(add3([0, 0, 0], AX[a1], t1), AX[a2], t2); data = `${a1.toUpperCase()}${a2.toUpperCase()} plane  ${a1.toUpperCase()}: ${+(t1 * k).toFixed(2)}  ${a2.toUpperCase()}: ${+(t2 * k).toFixed(2)}`;
      } else {                                                                           // free: anywhere in the plane of the screen, so all three axes can change
        const cx3 = sv3('x'), cy3 = sv3('y'), cz3 = sv3('z');
        const M = [[cx3[0], cy3[0], cz3[0]], [cx3[1], cy3[1], cz3[1]], [cx3[2], cy3[2], cz3[2]]], rhs = [dx, dy, 0];
        const det3 = m3 => m3[0][0] * (m3[1][1] * m3[2][2] - m3[1][2] * m3[2][1]) - m3[0][1] * (m3[1][0] * m3[2][2] - m3[1][2] * m3[2][0]) + m3[0][2] * (m3[1][0] * m3[2][1] - m3[1][1] * m3[2][0]);
        const D = det3(M) || 1e-9, T = [0, 1, 2].map(c => det3(M.map((row, r) => row.map((v, cc) => (cc === c ? rhs[r] : v)))) / D);
        const [tx, ty, tz] = refineMove([AX.x, AX.y, AX.z], T, dx, dy).map(grid); vec = [ty, tx, tz];                             // AX: x -> [0,1,0], y -> [1,0,0], z -> [0,0,1]
        data = `X: ${+(tx * k).toFixed(2)}  Y: ${+(ty * k).toFixed(2)}  Z: ${+(tz * k).toFixed(2)}`;
      }
      // a mirrored part moved sideways pulls its two halves apart: the right half goes the way you move, the left half the other way (its offset X changes; it stays one mirrored part)
      const extra = [];
      op.extra = extra;
      if (!op.sub && !op.secs && !op.pt && vec[1] !== 0) { const mir = op.ids.filter(id => E.isMirrored(E.split(id)[0], E.partOf(next, id))).length; if (mir) data += `   (${mir} mirrored part${mir > 1 ? 's' : ''}: the two halves move apart)`; }
      op.snapT = null; if (snapNow() && snapMode === 'points' && op.cand && op.num === '') { vec = snapPoint(vec); }
      const pn = mirOn && op.eid ? partnerOf(op.eid) : null, vecM = [vec[0], -vec[1], vec[2]];
      if (op.pt) { E.movePoint(next, op.eid, op.pt.sec, op.pt.u, vec, op.pt.side); if (pn) E.movePoint(next, pn, op.pt.sec, op.pt.u, vecM, op.pt.side); }
      else if (op.rings) for (const s of op.rings) { const v2 = vec.map(x => x * s.w); E.moveSection(next, op.eid, s.sec, v2, s.side); if (pn) E.moveSection(next, pn, s.sec, [v2[0], -v2[1], v2[2]], s.side); }
      else if (op.sub) E.moveSection(next, op.sub.id, op.sub.sec, vec, op.sub.side); else for (const id of op.ids.concat(extra)) E.move(next, id, vec);
      txt = data; op.value = vec;
    } else if (op.type === 'rotate') {
      let deg;
      if (op.num !== '' && Number.isFinite(parseFloat(op.num))) deg = parseFloat(op.num);
      else {
        const a0 = turnAngle(op.c, O, op.m0), a1 = turnAngle(op.c, O, m); let d = (a1 - a0) * 180 / Math.PI; d = ((d + 540) % 360) - 180;
        deg = d * (turnWing() ? turnFlip(op.ids && op.ids.length ? op.ids : sel) : ROT_SIGN()); if (snapNow()) deg = Math.round(deg / 5) * 5;
      }
      deg = Math.round(deg * 100) / 100; for (const id of op.ids) E.rotate(next, id, deg);
      if ((op.ids.length > 1 && op.pivot !== 'individual') || op.pivot === 'origin') { const sc2 = 0.01 * (Number(ship.scale) || 1); E.rotateOffsets(next, op.ids, { x: op.c[1] / sc2, y: op.c[0] / sc2 }, deg); }      // several parts (a group, a parent and its children) turn about their middle
      txt = `${deg}°`; op.value = deg;
    } else {
      let f;
      if (op.num !== '' && Number.isFinite(parseFloat(op.num))) f = parseFloat(op.num);
      else {
        // the size follows the distance of the mouse from the middle, linearly: 1 where the mouse was when S was pressed. The reference length is at
        // least 120 px, so starting close to the middle does not make the size jump about wildly (the ratio of two tiny distances).
        const r0 = Math.hypot(op.m0.x - O.x, op.m0.y - O.y), ref = Math.max(r0, 120), r1 = Math.hypot(m.x - O.x, m.y - O.y);
        f = Math.max(.05, 1 + (r1 - r0) / ref); if (snapNow()) f = Math.round(f * 10) / 10;
      }
      f = Math.max(.01, Math.round(f * 1000) / 1000);
      const F = op.axis ? { x: 1, y: 1, z: 1, [op.axis]: f } : op.plane ? { x: f, y: f, z: f, [op.plane]: 1 } : f;   // X / Y / Z: only that direction grows; Shift+X / Y / Z: all but that one
      if (op.rings) { const pn = mirOn ? partnerOf(op.eid) : null; for (const s of op.rings) { const F2 = mixF(F, s.w); E.scaleSection(next, op.eid, s.sec, F2); if (pn) E.scaleSection(next, pn, s.sec, F2); } }
      else if (op.sub) E.scaleSection(next, op.sub.id, op.sub.sec, F);
      else {
        for (const id of op.ids) E.scaleBy(next, id, F);
        if ((op.ids.length > 1 && op.pivot !== 'individual') || op.pivot === 'origin') { const sc2 = 0.01 * (Number(ship.scale) || 1); E.scaleOffsets(next, op.ids, { x: op.c[1] / sc2, y: op.c[0] / sc2, z: op.c[2] / sc2 }, F); }   // several parts: the gaps between them scale too
      }
      txt = `×${f}${op.axis ? '  ' + op.axis.toUpperCase() + ' only' : op.plane ? '  all but ' + op.plane.toUpperCase() : '  all axes'}`;
      {                                                                                // say which parts ignore an axis (a wing is flat, a ring has no height), so it does not look broken
        const axs = op.axis ? [op.axis] : op.plane ? ['x', 'y', 'z'].filter(q => q !== op.plane) : ['x', 'y', 'z'], kinds = new Set(op.ids.map(i => E.split(i)[0]));
        if (axs.includes('z') && kinds.has('wings')) txt += '  · wing: Z only changes its bump size';
        if (axs.includes('z') && kinds.has('tori')) txt += '  · ring: Z does nothing';
        if (op.touch.every(id => JSON.stringify(E.partOf(next, id)) === JSON.stringify(E.partOf(op.base, id)))) txt += '  · nothing on this axis to scale';
      } op.value = f;
    }
    op.next = next; viewer.show(modelOf(hidden.size || kindsOff.size ? withoutHidden(next) : next), true);
    const line = $('opLine'); line.hidden = false; line.dataset.op = '1'; line.textContent = `${label()}  ${txt}${op.type === 'move' && !op.axis && op.num === '' ? '' : ''}   (X / Y / Z: one axis · Shift+X / Y / Z: all but that axis · type a number · Enter / click: apply · Esc: cancel)`;
  }
  function endOp(apply) {
    if (!op) return; if (opPending) { updateOpNow(opPending); opPending = null; } const o = op; op = null;
    if (o.ref) {                                                                 // a reference: the values were changed as the mouse moved; Esc puts them back
      if (!apply) { o.ref.x = o.base0.x; o.ref.y = o.base0.y; o.ref.w = o.base0.w; }
      if (document.pointerLockElement) document.exitPointerLock(); viewer.canvas.classList.remove('tool-grab'); $('opLine').hidden = true; delete $('opLine').dataset.op;
      refSave(o.ref); refSync(); refKey = ''; renderProps(); return;
    } if (document.pointerLockElement) document.exitPointerLock(); viewer.canvas.classList.remove('tool-grab'); $('opLine').hidden = true; delete $('opLine').dataset.op;
    if (apply && o.next && JSON.stringify(o.next) !== JSON.stringify(o.base)) { pendingSub = o.sub; commit(o.next, o.sel.concat(o.extra || [])); } else rebuild();
    viewer.redraw();
  }
  // which way is "positive"? looking down on the ship (the top is nearer the viewer) the angle grows to the left; from below it flips
  const ROT_SIGN = () => (viewer.toScreen([0, 0, 1]).d < viewer.toScreen([0, 0, 0]).d ? 1 : -1) * -1;

  /* ---------- pointer on the viewport ---------- */
  let downAt = null, hoverRaf = 0;
  function bindViewport() {
    const cv = viewer.canvas;
    viewer.setHook({
      down(e) {
        if (e.button === 2) { if (op) endOp(false); return !!op; }
        if (e.button !== 0) return false;
        const p = rel(e); mouse = p;
        if (boxArm) { boxArm = false; viewer.canvas.classList.remove('tool-box'); boxSel = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: e.shiftKey || e.ctrlKey }; return true; }
        if (op) { endOp(true); return true; }
        { const pc = propEdge(p); if (pc) { propDrag = pc; viewer.redraw(); return true; } }                 // the edge of the proportional-editing circle: drag to change the radius
        { const ch = compassHit(p); if (ch) { const cur = viewer.axisView(), flip = k => (k[0] === '+' ? '-' : '+') + k[1]; viewer.viewAxis(cur === ch ? flip(ch) : ch); return true; } }       // the same ball again: the other end of that axis
        const h = sel.length ? gizmoHit(p) : null;
        if (h) { startOp(h.type, h.axis, p); op.ctrl = e.ctrlKey; return true; }
        downAt = { x: e.clientX, y: e.clientY, t: performance.now(), shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, p };
        if (e.pointerType === 'touch') return false;                                   // touch: a drag still turns the view
        boxSel = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, add: e.shiftKey || e.ctrlKey }; return true;       // mouse: a left drag is a box select; a click without a drag still picks
      },
      move(e) { if (propDrag) { const q = rel(e); setPropR(Math.hypot(q.x - propDrag.x, q.y - propDrag.y) / propDrag.pxu); return; }
        if (boxSel) { const q = rel(e); boxSel.x1 = q.x; boxSel.y1 = q.y; viewer.redraw(); return; }
        const p = opPt(e); if (!(lock && op)) mouse = p; if (op) { op.ctrl = e.ctrlKey; op.shift = e.shiftKey; updateOp(p); } },
      up() { if (propDrag) { propDrag = null; viewer.redraw(); return; } if (boxSel) { finishBox(); return; } if (op && op.drag) endOp(true); },
      hover(e) {
        if (!(lock && op)) mouse = rel(e); altHeld = e.altKey;
        if (op) { if (!op.drag) { op.ctrl = e.ctrlKey; op.shift = e.shiftKey; updateOp(lock ? opPt(e) : mouse); } return; }                  // G / R / S: the mouse drives the operation
        { const hot = !!propEdge(mouse); if (hot !== propHot) { propHot = hot; viewer.canvas.classList.toggle('tool-handle', hot); viewer.redraw(); } }
        if (hoverRaf) return;
        hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; if (cut) { updateCutHover(); return; } const ch = compassHit(mouse); if (ch !== cHover) { cHover = ch; cv.classList.toggle('tool-handle', !!ch); viewer.redraw(); } if (ch) return; updateGizmoHover(); const h = gHover || edit ? null : pick(mouse.x, mouse.y); if (h !== hover) { hover = h; cv.classList.toggle('tool-pick', !!h); viewer.redraw(); } updateAltHover(); });
      },
      leave() { if (hover || hoverSec || gHover || cHover) { hover = null; hoverSec = null; gHover = null; cHover = null; viewer.redraw(); } },
      wheel(e) {
        if (op && op.rings && propOn) { setPropR(propR * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); op.rings = ringTargets(op.dist); updateOp(op.last || op.m0); return true; }        // during G / S: the wheel sets the radius, like Blender
        if (propOn && !cut && !op && propEdge(mouse)) { setPropR(propR * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); return true; }
        if (!cut) return false; cut.n = Math.max(1, Math.min(30, cut.n + (e.deltaY < 0 ? 1 : -1))); cutText(); viewer.redraw(); return true; },
      dbl: true,
    });
    cv.addEventListener('pointerup', e => {
      if (!downAt || e.button !== 0) return; const d = downAt; downAt = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || performance.now() - d.t > 600) return;      // it was a drag: the view turned
      if (cut) { mouse = d.p; updateCutHover(); confirmCut(); return; }
      if (edit) { editClick(d); return; }
      if (d.alt || secOn) { pickSection(d.p); return; }
      const id = pick(d.p.x, d.p.y);
      if (!id) { const rh = !d.shift && !d.ctrl ? refAt(d.p) : null; if (rh) { selectRef(rh.id); return; } if (!d.shift && !d.ctrl) setSel([]); return; }
      if (multiOn) d.shift = true;                                                 // touch: the Multi button is a held Shift
      const grp = E.expand(ship, [id]).filter(i => i !== id).concat(id);        // a grouped part brings its whole group; the one clicked is the active one
      const allIn = grp.every(i => sel.includes(i));
      if (d.ctrl) setSel(allIn ? sel.filter(x => !grp.includes(x)) : [...sel.filter(x => !grp.includes(x)), ...grp]);
      else if (d.shift) setSel(allIn && id === active() ? sel.filter(x => !grp.includes(x)) : [...sel.filter(x => !grp.includes(x)), ...grp]);
      else setSel(grp);
      lastClick = id;
    });
    cv.addEventListener('dblclick', e => {                                        // a double click on empty space goes back to the 3D view, but not when it is two quick clicks on the compass or a handle
      const p = rel(e); if (compassHit(p) || (sel.length && gizmoHit(p))) return; zoomReset();
    });
    cv.addEventListener('pointerdown', e => { if (e.button === 2) rdown = { x: e.clientX, y: e.clientY }; }, true);
    cv.addEventListener('contextmenu', e => e.preventDefault());                   // (some systems send this on press, others on release: the menu opens on release, below)
    cv.addEventListener('pointerup', e => {
      if (e.button !== 2 || !rdown || e.pointerType === 'touch') return; const d = rdown; rdown = null;
      if (op || cut || boxSel || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;        // a right drag turns (Shift: moves) the view: no menu
      mouse = rel(e);
      if (!edit) { const id = pick(mouse.x, mouse.y); if (id && !sel.includes(id)) setSel(E.expand(ship, [id]).filter(i => i !== id).concat(id)); }
      if (sel.length) ctxOpen(e.clientX, e.clientY);
    });
    $('wsTree').addEventListener('contextmenu', e => {
      const row = e.target.closest('[data-id]'); if (!row) return; e.preventDefault(); if (edit) editOff(true);
      if (!sel.includes(row.dataset.id)) setSel([row.dataset.id]); mouse = { x: viewer.rect().width / 2, y: viewer.rect().height / 2 }; ctxOpen(e.clientX, e.clientY);
    });
    document.addEventListener('pointermove', e => { if (op && !op.drag && e.target !== cv) { const p = rel(e); mouse = p; op.shift = e.shiftKey; updateOp(p); } });
    viewer.setAfterDraw(drawOverlay);
  }
  const zoomReset = () => viewer.view('iso');

  /* ---------- tools and keys ---------- */
  function setTool(t) {
    tool = t; gHover = null; document.querySelectorAll('#tools [data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
    viewer.canvas.classList.toggle('tool-move', t !== 'select'); viewer.redraw();
  }
  const typing = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  function onKey(e) {
    if (typing(e.target) && !(op && e.target === document.body)) return;
    const k = e.key, low = k.length === 1 ? k.toLowerCase() : k, mod = e.ctrlKey || e.metaKey;
    if (e.repeat && /^[a-z]$/i.test(k)) { if (op || sel.length) e.preventDefault(); return; }          // a held key does not toggle again and again (axis on / off flicker)
    if (op) {                                                                    // the modal operation owns the keys
      if (k === 'Escape') { endOp(false); e.preventDefault(); return; }
      if (k === 'Enter') { endOp(true); e.preventDefault(); return; }
      if ((low === 'x' || low === 'y' || low === 'z') && !mod) { if (op.type !== 'rotate') { if (e.shiftKey) { op.plane = op.plane === low ? null : low; op.axis = null; } else { op.axis = op.axis === low ? null : low; op.plane = null; } } updateOp(op.last); e.preventDefault(); return; }
      if (/^[0-9.]$/.test(k) || (k === '-' && !op.num)) { op.num += k; updateOp(op.last); e.preventDefault(); return; }
      if (k === 'Backspace') { op.num = op.num.slice(0, -1); updateOp(op.last); e.preventDefault(); return; }
      if (k === 'Control') { op.ctrl = true; updateOp(op.last); }
      return;
    }
    { const np = { Numpad1: ['-y', '+y'], Numpad3: ['+x', '-x'], Numpad7: ['+z', '-z'] }[e.code];                // Blender's number pad: 1 front, 3 right, 7 top; Ctrl for the opposite side
      if (np) { e.preventDefault(); viewer.viewAxis(e.ctrlKey ? np[1] : np[0]); return; }
      if (e.code === 'Numpad5') { e.preventDefault(); viewer.setOrtho(!viewer.isOrtho()); return; }
      if (e.code === 'Numpad0') { e.preventDefault(); viewer.view('iso'); return; }
      const st = { Numpad4: [-.26, 0], Numpad6: [.26, 0], Numpad8: [0, -.26], Numpad2: [0, .26] }[e.code];     // orbit in steps of 15 degrees
      if (st) { e.preventDefault(); viewer.orbit(st[0], st[1]); return; } }
    if (mod && low === 'z') { e.preventDefault(); undo(e.shiftKey); return; }
    if (mod && low === 'y') { e.preventDefault(); undo(true); return; }
    if (mod && low === 'b' && edit) { e.preventDefault(); if (edit.secs.length) editBevel(.3); else viewer.toast('Select a ring first'); return; }
    if (mod && low === 'j') { e.preventDefault(); joinSel(); return; }
    if (mod && low === 'm') { e.preventDefault(); mirrorCopy(); return; }
    if (mod && low === 'o') { e.preventDefault(); $('openBtn').click(); return; }
    if (mod && low === 'e') { e.preventDefault(); if (!(window.StudioMenus && StudioMenus.open('file', 'Export'))) $('exportBtn').click(); return; }
    if (mod && low === 'a' && edit) { e.preventDefault(); const m = viewer.model(); edit.pt = null; edit.secs = m.sections.filter(x => x.key === edit.id).map(x => ({ sec: x.sec, side: x.side })); changed(); return; }
    if (mod && low === 'a') { e.preventDefault(); setSel(ids().filter(i => !hidden.has(i))); return; }
    if (mod && low === 'i') { e.preventDefault(); setSel(ids().filter(i => !sel.includes(i) && !hidden.has(i))); return; }
    if (mod && low === 'r') { e.preventDefault(); cutOn(!cut); return; }
    if (cut && k === 'Escape') { e.preventDefault(); cutOn(false); return; }
    if (mod && low === 'p') { e.preventDefault(); parentSel(); return; }
    if (mod && low === 'g' && !e.shiftKey && codeShown() && $('findBtn').getAttribute('aria-pressed') === 'true') return;   // Find next belongs to the open Find bar
    if (mod && low === 'g') { e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); return; }
    if (mod && low === 'd') { e.preventDefault(); if (edit) { if (edit.secs.length) editDup(); else viewer.toast('Select rings first'); } else duplicate(); return; }
    if (mod && low === 'f' && !e.shiftKey && codeShown()) return;                    // on the Code tab Ctrl+F is Find / Replace
    if (mod && low === 'f' && !e.shiftKey) { e.preventDefault(); const fb = $('fireBtn'); if (!fb.disabled) fb.click(); else viewer.toast('This ship has no cannon to fire'); return; }
    if (mod || (e.target.closest && e.target.closest('dialog'))) return;
    if (e.altKey && low === 'a') { e.preventDefault(); setSel([]); return; }
    if (e.altKey && low === 'p') { e.preventDefault(); unparentSel(); return; }
    if (e.altKey && low === 'g') { e.preventDefault(); ungroupSel(); return; }
    if (e.altKey && low === 'd') { e.preventDefault(); openArray(); return; }
    if (e.altKey && low === 'h') { e.preventDefault(); showAll(); return; }
    if (e.altKey && !e.shiftKey && low === 'z') { e.preventDefault(); setXray(!xrayOn); return; }
    if (e.altKey && e.shiftKey && ['x', 'y', 'z'].includes(low)) { e.preventDefault(); alignSel(low); return; }
    if (e.altKey && e.shiftKey && /^Digit[1-3]$/.test(e.code)) { e.preventDefault(); distributeSel(['x', 'y', 'z'][+e.code.slice(5) - 1]); return; }
    if (e.altKey) return;
    if ((k === '[' || k === ']') && !mod) {                                          // snap step: [ smaller, ] larger
      e.preventDefault(); const opts = [...$('snapStep').options].map(o => Number(o.value)), i = Math.max(0, opts.indexOf(snapStep)), j = Math.max(0, Math.min(opts.length - 1, i + (k === ']' ? 1 : -1)));
      snapStep = opts[j]; $('snapStep').value = String(snapStep); try { localStorage.setItem('ship-studio:snapstep', String(snapStep)); } catch (er) {} viewer.redraw();
      viewer.toast(`Snap step ${snapStep}${snapOn ? '' : ' (Snap is off: Shift+Tab turns it on)'}`); return;
    }
    if (e.shiftKey && low === 'a') { e.preventDefault(); const b = document.querySelector('[data-menu="addMenu"]'); if (b) b.click(); return; }
    if (e.shiftKey && low === 'g') { e.preventDefault(); selectSimilar(); return; }
    if (e.shiftKey && low === 'c') { e.preventDefault(); viewer.resetCamera(); return; }
    if (e.shiftKey && low === 'f') { e.preventDefault(); $('gridBtn').click(); return; }
    if (e.shiftKey && low === 'e') { e.preventDefault(); $('axesBtn').click(); return; }
    if (k === '{' || k === '}') { e.preventDefault(); selectRelated(k === '}'); return; }
    if (e.code === 'NumpadDivide') { e.preventDefault(); localView(); return; }
    if (edit && (e.code === 'NumpadAdd' || e.code === 'NumpadSubtract')) { e.preventDefault(); growRings(e.code === 'NumpadAdd'); return; }
    if (low === 'o' && !e.shiftKey) { e.preventDefault(); window.__setProp(); return; }
    if (low === 'b' && !e.shiftKey) { e.preventDefault(); boxArm = true; viewer.canvas.classList.add('tool-box'); viewer.toast('Box select: drag a rectangle (Shift adds, Esc cancels)'); return; }
    if (edit && !e.shiftKey && low === 'f') { e.preventDefault(); editFill(); return; }
    if (edit && !e.shiftKey && low === 'm') { e.preventDefault(); editMerge(); return; }
    if (edit && !e.shiftKey && low === 'w') { e.preventDefault(); editSubdivide(); return; }
    if (edit && !e.shiftKey && low === 'e') { e.preventDefault(); editExtrude(); return; }
    if (edit && e.shiftKey && low === 'd') { e.preventDefault(); editDup(); return; }
    if (edit && (low === 'x' || k === 'Delete')) { e.preventDefault(); if (edit.secs.length) editDel(); else viewer.toast('Select rings first (the part itself stays: leave Edit mode with Tab to delete it)'); return; }
    if (low === 'z' && !e.shiftKey) { e.preventDefault(); setXray(!xrayOn); return; }
    if (k === 'Tab' && !e.shiftKey) { e.preventDefault(); edit ? editOff() : editOn(); return; }
    if (k === 'Tab' && e.shiftKey) { e.preventDefault(); toggleSnap(); return; }
    if (k === ',' && !mod && !e.altKey) { e.preventDefault(); cyclePivot(); return; }                    // , : the pivot goes to the next one (middle, each part, ship origin)
    if (low === 'p' && !e.shiftKey) { if (sel.length) { e.preventDefault(); separateSel(); } return; }
    if (e.shiftKey && low === 'h') { e.preventDefault(); isolate(); return; }
    if (e.shiftKey && low === 'd') { e.preventDefault(); duplicate(); return; }
    const map = { g: 'move', r: 'rotate', s: 'scale' };
    if (map[low] && !e.shiftKey) { if (startOp(map[low], null)) e.preventDefault(); return; }
    if (low === 'a' && !e.shiftKey && edit) { e.preventDefault(); const m = viewer.model(); edit.pt = null; edit.secs = m.sections.filter(x => x.key === edit.id).map(x => ({ sec: x.sec, side: x.side })); changed(); return; }
    if (low === 'a' && !e.shiftKey) { e.preventDefault(); setSel(ids().filter(i => !hidden.has(i))); return; }
    if ((low === 'x' || k === 'Delete') && refSel) { e.preventDefault(); removeRef(refSel); return; }
    if (low === 'x' || k === 'Delete') { if (sel.length) { e.preventDefault(); del(); } return; }
    if (low === 'h' && !e.shiftKey && refSel) { e.preventDefault(); const r = refById(refSel); if (r) { r.show = !r.show; refSave(r); refSync(); renderRefs(); } return; }
    if (low === 'h' && !e.shiftKey) { if (sel.length) { e.preventDefault(); toggleHide(sel.slice()); } return; }
    if (k === 'F2' && active()) { e.preventDefault(); $('wsTree').focus(); rename(active()); return; }
    if (low === 'f' && !e.shiftKey) { e.preventDefault(); frameSel(); return; }
    if (/^Digit[1-4]$/.test(e.code) && !e.shiftKey) setTool(['select', 'move', 'rotate', 'scale'][+e.code.slice(5) - 1]);
    else if (low === 'q') setTool('select'); else if (low === 'w') setTool('move'); else if (low === 'e') setTool('rotate'); else if (low === 't') setTool('scale');
    else if (k === 'Escape' && (boxArm || boxSel)) { boxArm = false; boxSel = null; viewer.canvas.classList.remove('tool-box'); viewer.redraw(); }
    else if (k === 'Escape' && edit) { if (edit.secs.length || edit.pt) { edit.secs = []; edit.pt = null; changed(); } else editOff(); }
    else if (k === 'Escape') { if (subSel) { subSel = null; lastKey = ''; changed(); } else if (sel.length || refSel) setSel([]); }
    else if (e.code === 'NumpadDecimal' || k === '.') frameSel(); else if (k === 'Home') viewer.resetCamera();
    ;
  }

  // Frame selected (F, Numpad .): fly the camera so the selection fills the view (like Roblox Studio's F). Nothing selected: the whole ship.
  let frameRaf = 0;
  function framePoints(m) {
    const pts = [];
    if (refSel) { const r = refById(refSel); return r ? refCorners(r) : pts; }
    if (edit && edit.pt) { const sc = m.sections.find(x => x.key === edit.id && sameSec(x, edit.pt)); if (sc) pts.push(m.vertices[sc.v[edit.pt.u]]); }
    else if (edit && edit.secs.length) { for (const sc of m.sections) if (sc.key === edit.id && edit.secs.some(s => sameSec(s, sc))) for (const i of sc.v) pts.push(m.vertices[i]); }
    if (pts.length) return pts;
    if (!sel.length) return pts;
    for (const fi of outlineOf(m).faces) for (const i of m.faces[fi].i) pts.push(m.vertices[i]);
    return pts;
  }
  function frameSel() {
    const m = viewer.model(); if (!m) return; const pts = framePoints(m);
    if (!pts.length) { viewer.resetCamera(); return; }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of pts) for (let k = 0; k < 3; k++) { if (v[k] < lo[k]) lo[k] = v[k]; if (v[k] > hi[k]) hi[k] = v[k]; }
    const c = lo.map((x, k) => (x + hi[k]) / 2), r = Math.max(0.03, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 * 1.1);
    const z0 = viewer.getZoom(), p0 = viewer.getPan(), zt = Math.max(.2, Math.min(30, .42 * viewer.sceneRadius() / r));
    viewer.setCam(zt, p0[0], p0[1]); const O = viewer.toScreen(c), rc = viewer.rect(), pt = [p0[0] - (O.x - rc.width / 2), p0[1] - (O.y - rc.height / 2)]; viewer.setCam(z0, p0[0], p0[1]);
    cancelAnimationFrame(frameRaf); const t0 = performance.now(), D = 240;
    const step = t => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); viewer.setCam(z0 + (zt - z0) * e, p0[0] + (pt[0] - p0[0]) * e, p0[1] + (pt[1] - p0[1]) * e); if (k < 1) frameRaf = requestAnimationFrame(step); };
    frameRaf = requestAnimationFrame(step);
  }

  /* ---------- the selected parts, outlined in the code box ---------- */
  let focusEl = null;
  function codeFocus(reveal) {
    const ta = $('codeText'); if (!ta || !codeShown()) return;
    if (window.codeFold && codeFold.active()) { if (focusEl) focusEl.textContent = ''; return; }                      // (while blocks are folded the lines are not where the code puts them)
    if (!focusEl) { focusEl = document.createElement('div'); focusEl.id = 'codeFocus'; focusEl.setAttribute('aria-hidden', 'true'); ta.parentNode.appendChild(focusEl); ta.addEventListener('scroll', () => codeFocus(false)); }
    focusEl.textContent = '';
    if (!sel.length) return;
    const cs = getComputedStyle(ta), lh = parseFloat(cs.lineHeight) || 18, pad = parseFloat(cs.paddingTop) || 10, text = ta.value; let firstTop = null;
    for (const id of sel) {
      const r = ShipEditor.blockRange(text, id); if (!r) continue;
      const d = document.createElement('div'); d.className = 'cf' + (id === active() ? ' act' : '');
      const top = pad + 1 + r.from * lh; d.style.top = (top - ta.scrollTop - 1) + 'px'; d.style.height = ((r.to - r.from + 1) * lh + 2) + 'px'; focusEl.appendChild(d);
      if (firstTop === null) firstTop = top;
    }
    // the code pane is on screen and you are not typing in it: bring the first selected part into view
    if (reveal && firstTop !== null && ta.offsetParent !== null && document.activeElement !== ta) {
      if (firstTop < ta.scrollTop + lh || firstTop > ta.scrollTop + ta.clientHeight - 3 * lh) { ta.scrollTop = Math.max(0, firstTop - ta.clientHeight * .25); }
    }
  }

  /* ---------- exports ---------- */
  function save(data, name, type) {
    const a = document.createElement('a'), blob = data instanceof Blob ? data : new Blob([data], { type });
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function texMap(done) {                                                         // the texture sheet (8 x 8 tiles; tile n is at column n % 8, row n / 8) as a picture
    const src = viewer.atlas(); if (!src || !src.getContext) { api.status('The texture sheet is not ready yet.'); return; }
    // the sheet as the ship looks now: tiles the game tints with the ship color get that color (the same rule as the 3D view: grey stays, red follows the color)
    const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height; const g = cv.getContext('2d'); g.drawImage(src, 0, 0);
    const rgb = viewer.shipColor(), TW = ShipTextures.TW, TH = ShipTextures.TH, C = ShipTextures.COLS;
    for (const n of ShipTextures.TINTED) {
      if (n < 0 || n >= C * ShipTextures.ROWS) continue; const x = (n % C) * TW, y = Math.floor(n / C) * TH, im = g.getImageData(x, y, TW, TH), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const base = Math.min(d[i + 1], d[i + 2]), k = Math.max(d[i] - base, 0); d[i] = Math.min(255, base + rgb[0] * k); d[i + 1] = Math.min(255, base + rgb[1] * k); d[i + 2] = Math.min(255, base + rgb[2] * k); }
      g.putImageData(im, x, y);
    }
    cv.toBlob(b => (b ? done(b) : api.status('The texture sheet could not be saved.')), 'image/png');
  }
  // the turning picture or video of the ship: it turns once, a frame (GIF) or a moment (WebM) at every step; the 3D view must be a WebGL one
  let turning = false;
  async function turningExport(kind, s) {
    if (turning) { api.status('A turning picture is being made already.'); return; }
    if (!viewer.webgl) { api.status('The turning picture needs WebGL.'); return; }
    turning = true;
    try {
      if (kind === 'gif') {
        const frames = [], N = 48, W = 360;
        api.status('Making the turning picture… 0%');
        const made = await viewer.turntable(N, W, async (c, i, n) => { frames.push(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.slice()); if (i % 4 === 0) { api.status(`Making the turning picture… ${Math.round(100 * (i + 1) / n)}%`); await new Promise(r => setTimeout(r, 0)); } });
        if (!made) { api.status('The turning picture needs WebGL.'); return; }
        const H = Math.round(W * viewer.canvas.height / viewer.canvas.width);
        api.status('Making the turning picture… writing the file');
        await new Promise(r => setTimeout(r, 0));
        const bytes = GifWriter.encode(frames, W, H, 5);
        save(new Blob([bytes], { type: 'image/gif' }), E.fileName(s, '_turn.gif')); api.status('Turning picture saved (GIF).');
      } else {
        if (!window.MediaRecorder || !viewer.canvas.captureStream) { api.status('This browser cannot make a video of the 3D view. Use the GIF.'); return; }
        const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
        if (!type) { api.status('This browser cannot make a WebM video. Use the GIF.'); return; }
        const N = 90, W = 480, out = document.createElement('canvas'), g = out.getContext('2d'), stream = out.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2500000 }), chunks = [];
        rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        const done = new Promise(r => { rec.onstop = r; });
        let started = false; api.status('Making the turning video… 0%');
        await viewer.turntable(N, W, async (c, i, n) => { if (!started) { out.width = c.width; out.height = c.height; rec.start(); started = true; } g.drawImage(c, 0, 0); stream.getVideoTracks()[0].requestFrame && stream.getVideoTracks()[0].requestFrame(); await new Promise(r => setTimeout(r, 34)); if (i % 6 === 0) api.status(`Making the turning video… ${Math.round(100 * (i + 1) / n)}%`); });
        rec.stop(); await done;
        save(new Blob(chunks, { type: 'video/webm' }), E.fileName(s, '_turn.webm')); api.status('Turning video saved (WebM).');
      }
    } catch (err) { api.status('The turning ' + (kind === 'gif' ? 'picture' : 'video') + ' could not be made: ' + err.message); }
    finally { turning = false; }
  }
  function bindExport() {
    const btn = $('exportBtn'), menu = $('exportMenu');
    const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) { placeMenu(menu); menu.querySelector('button').focus(); } };
    document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.menuwrap')) close(); });
    menu.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); btn.focus(); } const b = [...menu.querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); b[(i + b.length - 1) % b.length].focus(); } });
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-export]'); if (!b) return; close();
      const s = E.clone(ship), name = ship.name || 'ship';
      switch (b.dataset.export) {
        case 'mod': save(E.modCode(s), E.fileName(s, '_mod.js'), 'text/javascript'); api.markSaved(); break;
        case 'png': case 'pngt': viewer.snapshot(b.dataset.export === 'pngt', blob => { if (blob) save(blob, E.fileName(s, '.png')); else api.status('The picture needs WebGL.'); }); break;
        case 'gif': case 'webm': turningExport(b.dataset.export, s); break;
        case 'obj': save(E.toOBJ(ShipModel.build(s), s, { tile: ShipTextures.tile, mtl: E.fileName(s, '.mtl') }), E.fileName(s, '.obj'), 'text/plain'); break;
        case 'fbx': save(E.toFBX(ShipModel.build(s), s, { tile: ShipTextures.tile }), E.fileName(s, '.fbx'), 'application/octet-stream'); break;
        case 'texmap': texMap(blob => save(blob, E.fileName(s, '_texture.png'))); break;
        case 'objtex': {                                                              // the model, its material and the texture sheet: three files that belong together
          const obj = E.toOBJ(ShipModel.build(s), s, { tile: ShipTextures.tile, mtl: E.fileName(s, '.mtl') }), mtl = `# Starblast Ship Studio\nnewmtl ship_texture\nKa 1 1 1\nKd 1 1 1\nd 1\nmap_Kd ${E.fileName(s, '_texture.png')}\n`;
          save(obj, E.fileName(s, '.obj'), 'text/plain'); setTimeout(() => save(mtl, E.fileName(s, '.mtl'), 'text/plain'), 350); setTimeout(() => texMap(blob => save(blob, E.fileName(s, '_texture.png'))), 700);
          api.status('Saved 3 files: the OBJ, its MTL and the texture PNG. Keep them in one folder; the UVs point into the 8 × 8 texture sheet.'); break;
        }
        case 'code': $('codeDownload').click(); break;
      }
      void name;
    });
  }

  /* ---------- panel sizes: drag the gap between the Workspace, the 3D view and Properties / Code (wide screens) ---------- */
  /* ---------- floating windows: tear the Workspace, the 3D view or the Properties / Code column off, move and resize it, dock it back ---------- */
  function initFloat() {
    const main = document.querySelector('main.studio'), KEY = 'ship-studio:float';
    const UNITS = [{ k: 'work', el: $('paneWork'), title: 'Workspace', grip: '.shiptitle', col: 'var(--wcol)' }, { k: 'model', el: $('paneModel'), title: '3D model', grip: '.shiptitle', col: 'minmax(0, 1fr)' },
      { k: 'side', el: document.querySelector('.sidecol'), title: 'Properties / Code', grip: '.sidetabs', col: 'var(--pcol, minmax(0, 0.9fr))' }];
    const wide = () => matchMedia('(min-width: 1000px)').matches;
    let st = {}; try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
    let top = 40; const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    const clamp = (u, r) => { const w = Math.min(Math.max(260, r.w), innerWidth - 8), h = Math.min(Math.max(160, r.h), innerHeight - 8); return { w, h, x: Math.max(4 - w + 80, Math.min(innerWidth - 80, r.x)), y: Math.max(4, Math.min(innerHeight - 40, r.y)) }; };
    const DEF_ORDER = ['work', 'model', 'side'];
    const orderOf = () => { const o = Array.isArray(st._o) ? st._o.filter(k => DEF_ORDER.includes(k)) : []; for (const k of DEF_ORDER) if (!o.includes(k)) o.push(k); return o; };
    const dockedList = () => orderOf().map(k => UNITS.find(u => u.k === k)).filter(u => !(st[u.k] && wide()));
    function layout() {                                                       // the docked ones share the grid in their order; splitters rest while something floats or the order was changed
      const any = UNITS.some(u => st[u.k] && wide()), docked = dockedList(), custom = orderOf().join() !== DEF_ORDER.join();
      main.classList.toggle('hasfloat', any || (custom && wide())); main.classList.toggle('allfloat', any && !docked.length);
      orderOf().forEach((k, i) => { UNITS.find(u => u.k === k).el.style.order = wide() ? i : ''; });
      if (any || (custom && wide())) main.style.gridTemplateColumns = docked.map(u => u.col).join(' ') || '1fr'; else main.style.removeProperty('grid-template-columns');
    }
    function paint(u) {
      const on = !!st[u.k] && wide(), e = u.el; e.classList.toggle('fl', on);
      if (on) { const r = clamp(u, st[u.k]); st[u.k] = r; Object.assign(e.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); if (!e.style.zIndex) e.style.zIndex = ++top; }
      else for (const p of ['left', 'top', 'width', 'height', 'zIndex']) e.style[p] = '';
    }
    const all = () => { UNITS.forEach(paint); layout(); viewer.redraw(); };
    function undock(u, at) {
      const r = u.el.getBoundingClientRect(); st[u.k] = clamp(u, { x: at ? at.x : r.left + 24, y: at ? at.y : r.top + 24, w: Math.min(r.width, 640), h: Math.min(r.height, 620) });
      u.el.style.zIndex = ++top; all(); save();
    }
    function dock(u, at) {                                                    // at: the place among the docked windows (left to right); without it the window goes back to its own place
      if (at !== undefined) { const D = dockedList().map(x => x.k).filter(k => k !== u.k); D.splice(Math.max(0, Math.min(D.length, at)), 0, u.k); st._o = [...D, ...orderOf().filter(k => !D.includes(k))]; }
      st[u.k] = null; delete st[u.k]; all(); save();
    }
    // Docking guides, like Roblox Studio's: while a floating window is dragged, a small target shows at the left and right edge of the page area and in every gap
    // between docked windows (a lone window area gets one in the middle). Moving over a target previews, in blue, the place the window would take; letting go docks it there.
    const dockUi = document.createElement('div'); dockUi.className = 'dockui'; dockUi.hidden = true; document.body.appendChild(dockUi);
    function showDockUi(self) {
      const mr = main.getBoundingClientRect(), D = dockedList().filter(u => u !== self), rs = D.map(u => u.el.getBoundingClientRect()), cy = mr.top + Math.min(mr.height / 2, 260), pts = [];
      if (!D.length) pts.push({ at: 0, x: mr.left + mr.width / 2, y: cy, kind: 'center' });
      else { pts.push({ at: 0, x: mr.left + 34, y: cy, kind: 'left' }); rs.slice(0, -1).forEach((r, i) => pts.push({ at: i + 1, x: (r.right + rs[i + 1].left) / 2, y: cy, kind: 'mid' })); pts.push({ at: D.length, x: mr.right - 34, y: cy, kind: 'right' }); }
      dockUi.innerHTML = pts.map((p, i) => `<i class="dk ${p.kind}" data-i="${i}" style="left:${p.x - 24}px;top:${p.y - 24}px"><b></b></i>`).join(''); dockUi._pts = pts; dockUi.hidden = false;
    }
    function dockHit(px, py, wpx) {
      if (dockUi.hidden) return null; const mr = main.getBoundingClientRect(); let hit = null;
      dockUi._pts.forEach((p, i) => { if (Math.abs(px - p.x) < 40 && Math.abs(py - p.y) < 40) hit = { ...p, i }; });
      dockUi.querySelectorAll('.dk').forEach((el, i) => el.classList.toggle('on', !!hit && hit.i === i));
      if (!hit) return null; const pw = Math.min(wpx, mr.width * .36);
      const x = hit.kind === 'left' ? mr.left : hit.kind === 'right' ? mr.right - pw : hit.kind === 'center' ? mr.left : hit.x - pw / 2, w = hit.kind === 'center' ? mr.width : pw;
      return { at: hit.at, x, w };
    }
    const zone = document.createElement('div'); zone.className = 'dockzone'; zone.hidden = true; document.body.appendChild(zone);
    function drag(u, e, grab) {                                               // move a floating window by its title bar
      e.preventDefault(); document.body.classList.add('resizing'); const el = u.el;
      let spot = null; showDockUi(u);
      const mv = ev => {
        const r = clamp(u, { ...st[u.k], x: ev.clientX - grab.x, y: ev.clientY - grab.y }); st[u.k] = r; el.style.left = r.x + 'px'; el.style.top = r.y + 'px';
        spot = ev.shiftKey ? null : dockHit(ev.clientX, ev.clientY, r.w);                     // (Shift while moving: no snapping)
        if (spot) { const mr = main.getBoundingClientRect(); Object.assign(zone.style, { left: spot.x + 'px', top: mr.top + 'px', width: spot.w + 'px', height: mr.height + 'px' }); zone.hidden = false; } else zone.hidden = true;
      };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); zone.hidden = true; dockUi.hidden = true; if (spot) dock(u, spot.at); else save(); viewer.redraw(); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    }
    for (const u of UNITS) {
      const e = u.el; e.classList.add('fu');
      const head = document.createElement('div'); head.className = 'fhead'; head.innerHTML = `<span>${u.title}</span><button type="button" class="fdock" title="Put this window back in the page">Dock</button>`; e.prepend(head);
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'fbtn'; btn.title = 'Detach this window: move and resize it anywhere (or drag its title away)'; btn.setAttribute('aria-label', 'Detach ' + u.title); btn.textContent = '⧉'; e.appendChild(btn);
      btn.onclick = () => undock(u); head.querySelector('.fdock').onclick = () => dock(u);
      head.addEventListener('pointerdown', ev => { if (ev.button !== 0 || ev.target.closest('button')) return; const r = e.getBoundingClientRect(); e.style.zIndex = ++top; drag(u, ev, { x: ev.clientX - r.left, y: ev.clientY - r.top }); });
      head.addEventListener('dblclick', () => dock(u));
      e.addEventListener('pointerdown', () => { if (e.classList.contains('fl')) e.style.zIndex = ++top; }, true);
      const grip = e.querySelector(u.grip);                                     // drag the title of a docked window away to tear it off
      if (grip) grip.addEventListener('pointerdown', ev => {
        if (ev.button !== 0 || !wide() || e.classList.contains('fl') || (u.k === 'side' && ev.target.closest('button'))) return; const sx = ev.clientX, sy = ev.clientY, r = e.getBoundingClientRect(); let torn = false;
        const mv = m => { if (torn || Math.hypot(m.clientX - sx, m.clientY - sy) < 10) return; torn = true; cleanup(); undock(u, { x: r.left + (m.clientX - sx), y: r.top + (m.clientY - sy) }); drag(u, m, { x: sx - r.left, y: sy - r.top }); };
        const cleanup = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', cleanup); };
        document.addEventListener('pointermove', mv); document.addEventListener('pointerup', cleanup);
      });
      if (window.ResizeObserver) new ResizeObserver(() => { if (!e.classList.contains('fl')) return; const b = e.getBoundingClientRect(); if (st[u.k]) { st[u.k].w = Math.round(b.width); st[u.k].h = Math.round(b.height); } clearTimeout(e._sv); e._sv = setTimeout(save, 400); viewer.redraw(); }).observe(e);
    }
    window.addEventListener('resize', all); all();
  }
  function initSplitters() {
    const main = document.querySelector('main.studio'), work = $('paneWork'), model = $('paneModel');
    const DEF = { w: 250, p: null }, KEY = 'ship-studio:cols';
    let sizes = { ...DEF };
    try { const t = JSON.parse(localStorage.getItem(KEY) || 'null'); if (t && typeof t === 'object') sizes = { ...DEF, ...t }; } catch (e) {}
    const wide = () => matchMedia('(min-width: 1000px)').matches;
    const gap = () => parseFloat(getComputedStyle(main).columnGap) || 20;
    const limits = () => { const tot = main.clientWidth, g = gap(); return { wMax: Math.max(160, tot - 2 * g - 300 - 300), pMax: Math.max(300, tot - 2 * g - 160 - 300) }; };
    const apply = () => {
      if (!wide()) { main.style.removeProperty('--wcol'); main.style.removeProperty('--pcol'); return; }
      const lim = limits();
      const w = Math.max(160, Math.min(lim.wMax, sizes.w)); main.style.setProperty('--wcol', w + 'px');
      if (sizes.p) main.style.setProperty('--pcol', Math.max(300, Math.min(lim.pMax, sizes.p)) + 'px'); else main.style.removeProperty('--pcol');
      place();
    };
    const mk = id => { const d = document.createElement('div'); d.className = 'split'; d.id = id; d.setAttribute('role', 'separator'); d.setAttribute('aria-orientation', 'vertical'); d.tabIndex = 0; d.title = 'Drag to resize (double-click to reset)'; main.appendChild(d); return d; };
    const s1 = mk('split1'), s2 = mk('split2');
    function place() {
      if (!wide()) { s1.hidden = s2.hidden = true; return; }
      s1.hidden = s2.hidden = false;
      const mr = main.getBoundingClientRect(), a = work.getBoundingClientRect(), b = model.getBoundingClientRect(), g = gap();
      s1.style.left = (a.right - mr.left + g / 2 - 5) + 'px'; s2.style.left = (b.right - mr.left + g / 2 - 5) + 'px';
    }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(sizes)); } catch (e) {} };
    const drag = (el, which) => {
      let start = null;
      el.addEventListener('pointerdown', e => {
        if (e.button !== 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('on'); document.body.classList.add('resizing');
        const side = $('paneCode').classList.contains('off') ? $('paneProps') : $('paneCode');
        start = { x: e.clientX, w: work.getBoundingClientRect().width, p: (side.hidden ? $('paneProps') : side).getBoundingClientRect().width };
      });
      el.addEventListener('pointermove', e => {
        if (!start) return; const dx = e.clientX - start.x, lim = limits();
        if (which === 1) sizes.w = Math.max(160, Math.min(lim.wMax, start.w + dx)); else sizes.p = Math.max(300, Math.min(lim.pMax, start.p - dx));
        apply(); viewer.redraw();
      });
      const end = () => { if (!start) return; start = null; el.classList.remove('on'); document.body.classList.remove('resizing'); save(); };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      el.addEventListener('dblclick', () => { if (which === 1) sizes.w = DEF.w; else sizes.p = null; apply(); save(); viewer.redraw(); });
      el.addEventListener('keydown', e => {                                   // keyboard: arrows resize
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault();
        const step = (e.shiftKey ? 60 : 20) * (e.key === 'ArrowRight' ? 1 : -1), lim = limits();
        if (which === 1) sizes.w = Math.max(160, Math.min(lim.wMax, (work.getBoundingClientRect().width) + step));
        else { const cur = (sizes.p || $('paneProps').getBoundingClientRect().width || $('paneCode').getBoundingClientRect().width); sizes.p = Math.max(300, Math.min(lim.pMax, cur - step)); }
        apply(); save(); viewer.redraw();
      });
    };
    drag(s1, 1); drag(s2, 2);
    window.addEventListener('resize', apply); matchMedia('(min-width: 1000px)').addEventListener('change', apply);
    if (window.ResizeObserver) { new ResizeObserver(() => { place(); viewer.redraw(); }).observe(main); new ResizeObserver(() => viewer.redraw()).observe(viewer.canvas); }
    apply();
  }

  /* ---------- the Workspace button menus (Add / Link / More) ---------- */
  function placeMenu(m) {                                                          // a menu that would run off the bottom or the right of the window opens upwards / to the left
    m.classList.remove('up', 'right', 'left0'); const r = m.getBoundingClientRect(), b = m.parentElement && m.parentElement.getBoundingClientRect();
    if (r.bottom > innerHeight - 6 && b && b.top - r.height - 6 > 0) m.classList.add('up'); else if (r.bottom > innerHeight - 6) { m.style.maxHeight = Math.max(120, innerHeight - r.top - 10) + 'px'; m.style.overflowY = 'auto'; }
    if (r.right > innerWidth - 6) m.classList.add('right');
  }
  function initWsMenus() {
    const closeAll = () => document.querySelectorAll('.wsmenu').forEach(m => { m.hidden = true; const b = document.querySelector(`[data-menu="${m.id}"]`); if (b) b.setAttribute('aria-expanded', 'false'); });
    document.querySelectorAll('[data-menu]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const m = $(b.dataset.menu), was = !m.hidden; closeAll(); m.hidden = was; b.setAttribute('aria-expanded', String(!was)); if (!was) placeMenu(m);
    }));
    document.addEventListener('click', e => { if (!e.target.closest('.wsmenu')) closeAll(); else if (e.target.closest('.wsmenu button')) closeAll(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
  }

  /* ---------- wiring ---------- */
  function init(a) {
    api = a; viewer = a.viewer;
    bindTree(); bindProps(); bindViewport(); bindExport(); initSplitters(); initFloat(); initWsMenus();
    viewer.onAtlas(() => { paintTex(); if (pop) pop.querySelectorAll('.tcell').forEach(b => { b.querySelector('.sw').style.cssText = swStyle(+b.dataset.n, 70, 18); }); });
    document.querySelectorAll('#tools [data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
    document.querySelectorAll('#upgSeg [data-u]').forEach(b => b.onclick = () => {
      upg = b.dataset.u; document.querySelectorAll('#upgSeg [data-u]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); rebuild();
    });
    $('xrayBtn').onclick = () => setXray(!xrayOn);
    bindRefProps();
    $('addRefBtn').onclick = () => { $('refFile').click(); };
    $('checkBtn').onclick = e => { e.stopPropagation(); toggleCheck(); };
    $('props').addEventListener('click', e => {
      const b = e.target.closest('[data-dash]'); if (!b) return; const on = b.dataset.dash === '1'; if (on === E.hasDash(ship)) return;
      mutate(s => { if (on) { s.specs = s.specs || {}; s.specs.ship = s.specs.ship || {}; s.specs.ship.dash = E.DASH_DEFAULT(); } else if (s.specs && s.specs.ship) delete s.specs.ship.dash; }, sel.slice());
    });
    initOpts(); refRestore(); scheduleCheck();
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }); window.addEventListener('pagehide', () => { flush(); });
    $('editBtn').onclick = () => (edit ? editOff() : editOn());
    $('multiBtn').onclick = () => { multiOn = !multiOn; $('multiBtn').setAttribute('aria-pressed', String(multiOn)); };
    $('secBtn').onclick = () => { secOn = !secOn; $('secBtn').setAttribute('aria-pressed', String(secOn)); viewer.toast(secOn ? 'Tap a part to pick one section of it' : 'Whole parts again'); };
    try { const m = localStorage.getItem('ship-studio:hl'); if (m === 'full' || m === 'edges' || m === 'off') hlMode = m; } catch (e) {}
    document.querySelectorAll('#showMenu [name=hl]').forEach(r => { r.checked = r.value === hlMode; r.onchange = () => { hlMode = r.value; try { localStorage.setItem('ship-studio:hl', hlMode); } catch (e) {} viewer.redraw(); }; });
    try { gridOn = localStorage.getItem('ship-studio:grid') !== '0'; } catch (e) {}
    $('gridBtn').setAttribute('aria-pressed', String(gridOn));
    $('gridBtn').onclick = () => { gridOn = !gridOn; $('gridBtn').setAttribute('aria-pressed', String(gridOn)); try { localStorage.setItem('ship-studio:grid', gridOn ? '1' : '0'); } catch (e) {} viewer.redraw(); };
    try { axesOn = localStorage.getItem('ship-studio:axes') !== '0'; } catch (e) {}
    $('axesBtn').setAttribute('aria-pressed', String(axesOn));
    $('axesBtn').onclick = () => { axesOn = !axesOn; $('axesBtn').setAttribute('aria-pressed', String(axesOn)); try { localStorage.setItem('ship-studio:axes', axesOn ? '1' : '0'); } catch (e) {} viewer.redraw(); };
    const setSnap = on => { snapOn = on; $('snapBtn').setAttribute('aria-pressed', String(on)); try { localStorage.setItem('ship-studio:snap', on ? '1' : '0'); } catch (e) {} viewer.redraw(); viewer.toast(on ? `Snap on: move ${snapStep} units, turn 5°, scale 0.1 (hold Ctrl to switch)` : 'Snap off (hold Ctrl to snap)'); };
    $('snapBtn').onclick = () => setSnap(!snapOn); toggleSnap = () => setSnap(!snapOn);
    $('snapStep').onchange = e => { snapStep = Number(e.target.value) || 5; viewer.redraw(); try { localStorage.setItem('ship-studio:snapstep', String(snapStep)); } catch (er) {} };
    try { snapOn = localStorage.getItem('ship-studio:snap') === '1'; const st = Number(localStorage.getItem('ship-studio:snapstep')); if (st > 0) snapStep = st; } catch (e) {}
    $('snapBtn').setAttribute('aria-pressed', String(snapOn)); $('snapStep').value = String(snapStep);
    $('parWs').onclick = parentSel; $('unparWs').onclick = unparentSel;
    $('grpWs').onclick = groupSel; $('ungrpWs').onclick = ungroupSel;
    $('joinWs').onclick = joinSel; $('alignWs').onclick = () => setTimeout(() => axisMenu(false), 0); $('distWs').onclick = () => setTimeout(() => axisMenu(true), 0); $('sepWs').onclick = separateSel; $('wingBodyWs').onclick = wingToBodySel; $('bodyWingWs').onclick = bodyToWingSel; $('arrWs').onclick = openArray; $('arrGo').onclick = applyArray; $('arrCancel').onclick = () => $('arrayDlg').close();
    $('arrayDlg').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); applyArray(); } });
    $('isoBtn').onclick = isolate; $('showAllWs').onclick = showAll; $('showAll').onclick = showAll;
    const sb = $('showBtn'), sm = $('showMenu'), closeShow = () => { sm.hidden = true; sb.setAttribute('aria-expanded', 'false'); };
    sb.onclick = e => { e.stopPropagation(); sm.hidden = !sm.hidden; sb.setAttribute('aria-expanded', String(!sm.hidden)); if (!sm.hidden) placeMenu(sm); };
    document.addEventListener('click', e => { if (!sm.hidden && !e.target.closest('.menuwrap')) closeShow(); });
    sm.addEventListener('keydown', e => { if (e.key === 'Escape') { closeShow(); sb.focus(); } });
    sm.querySelectorAll('[data-show]').forEach(c => c.onchange = () => { c.checked ? kindsOff.delete(c.dataset.show) : kindsOff.add(c.dataset.show); rebuild(); });
    $('undoBtn').onclick = () => undo(false); $('redoBtn').onclick = () => undo(true);
    document.addEventListener('keydown', onKey);
    document.addEventListener('keydown', e => { if (e.key === 'Alt' && !altHeld) { altHeld = true; updateAltHover(); } });
    document.addEventListener('keyup', e => { if (e.key === 'Alt') { altHeld = false; updateAltHover(); } });
    window.addEventListener('blur', () => { if (altHeld) { altHeld = false; updateAltHover(); } });
    const ct = $('codeText'); ct.addEventListener('focus', () => { flush(); history(); syncUndo(); }); ct.addEventListener('pointerdown', () => flush(), true); ct.addEventListener('keydown', () => flush(), true);
    syncUndo();
  }
  // the page calls this whenever the code has been read: a new ship object (typespec removed)
  function loaded(s, fresh, fromCode) {
    if (fromCode) { clearTimeout(codeTimer); pendingGen = false; }
    ship = E.clone(s); E.normalizeMirror(ship);                                            // bodies with an old `mirror: false` become single bodies, as the game shows them
    if (fresh) { hidden.clear(); kindsOff.clear(); document.querySelectorAll('#showMenu [data-show]').forEach(c => { c.checked = true; }); for (const p of E.parts(ship)) if (p.group === 'bodies' && ShipParse.isMarker(p.key)) hidden.add(p.id); }    // a new ship: its team ring (teamMarker bodies) starts hidden
    if (fresh && edit) editOff(true);                                                      // another ship (Find ship, Open, New ship): Edit mode ends
    for (const h of [...hidden]) if (!E.partOf(ship, h)) hidden.delete(h);
    let want = sel.slice();
    if (pendingSel) { want = typeof pendingSel === 'function' ? pendingSel() : pendingSel; pendingSel = null; }
    sel = want.filter(i => E.partOf(ship, i)); lastKey = '';
    if (pendingSub) { subSel = pendingSub; pendingSub = null; }
    if (subSel && (!sel.includes(subSel.id) || !E.partOf(ship, subSel.id))) subSel = null;
    renderTree(); renderProps(); syncUndo(); viewer.redraw(); codeFocus(false);
  }
  // for the status bar: what the 3D view is doing now
  const uiState = () => ({ edit: !!edit, ring: !!(edit && (edit.secs.length || edit.pt)), op: op ? (op.ref ? 'ref' : op.type) : null, rings: !!(op && op.rings), cut: !!cut, tool, sel: sel.length, prop: propOn, name: sel.length === 1 ? E.split(sel[0])[1] : '' });
  return { init, loaded, build, flush, codeFocus, pending: () => pendingGen, hasHidden: () => hidden.size > 0, uiState };
})();
