// Window layout of the Studio on wide screens, like Roblox Studio: the Workspace, the 3D model, Properties and Code are four windows; the desktop program has Series as a fifth.
// Windows can share a frame as tabs, sit side by side or above each other (split a frame in half), be resized by the gaps between them,
// or float over the page. Drag a tab (or the empty part of a tab bar, for the whole frame) and docking guides appear: a compass on the
// frame under the pointer (middle: join as a tab; edges: split that frame) and targets at the edges of the page area. The layout is remembered.
// Narrow screens do not use this: there the page shows one window at a time with its own tabs.
(function () {
  const KEY = 'ship-studio:dock', MIN = 140;
  const PANELS = { work: 'Workspace', model: '3D model', props: 'Properties', code: 'Code' };
  if (window.SeriesBridge) PANELS.series = 'Series';        // only the desktop program can look into folders (series.js)
  const ALL = Object.keys(PANELS);
  const $ = id => document.getElementById(id);
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const SEC = {}, sec = k => SEC[k] || (SEC[k] = $('pane' + k[0].toUpperCase() + k.slice(1)));       // kept: a window taken out of the page cannot be found by its id

  /* ---------- the layout: a tree of splits and frames (stacks of tabs), plus floating frames ---------- */
  // node: { t: 'row' | 'col', c: [node], s: [size] } or { t: 'stack', p: [panel], a: active panel }; float: { x, y, w, h, z, n: stack }
  const stack = (p, a) => ({ t: 'stack', p: [...p], a: a || p[0] });
  const DEFAULT = () => ({ root: { t: 'row', c: [stack(PANELS.series ? ['work', 'series'] : ['work']), stack(['model']), stack(['props', 'code'])], s: [22, 46, 32] }, floats: [] });

  function stacksOf(n, out = []) { if (!n) return out; if (n.t === 'stack') out.push(n); else n.c.forEach(c => stacksOf(c, out)); return out; }
  const allStacks = () => [...stacksOf(L.root), ...L.floats.map(f => f.n)];
  function valid(l) {
    try {
      const seen = [], ok = n => n && (n.t === 'stack' ? Array.isArray(n.p) && n.p.length > 0 && n.p.every(k => { seen.push(k); return ALL.includes(k); })
        : (n.t === 'row' || n.t === 'col') && Array.isArray(n.c) && n.c.length > 0 && Array.isArray(n.s) && n.s.length === n.c.length && n.c.every(ok));
      if ((l.root && !ok(l.root)) || !Array.isArray(l.floats) || !l.floats.every(f => f && f.n && f.n.t === 'stack' && ok(f.n) && [f.x, f.y, f.w, f.h].every(Number.isFinite))) return false;
      return seen.length === ALL.length && ALL.every(k => seen.includes(k));
    } catch (e) { return false; }
  }
  // a layout from before a window existed: the new window joins the frame of the Workspace, behind it
  function complete(l) {
    try { const have = []; const walk = n => { if (!n) return; if (n.t === 'stack') have.push(n); else n.c.forEach(walk); }; walk(l.root); l.floats.forEach(f => have.push(f.n)); for (const k of ALL) if (!have.some(n => n.p.includes(k))) (k === 'series' && have.find(n => n.p.includes('work')) || {}).p.push(k); } catch (e) {} return l;
  }
  let L = DEFAULT();
  try { const t = JSON.parse(localStorage.getItem(KEY) || 'null'); if (t && valid(complete(t))) L = t; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) {} };

  function parentOf(target, n = L.root, par = null) {
    if (!n) return null; if (n === target) return { par, i: par ? par.c.indexOf(n) : -1 };
    if (n.t !== 'stack') for (const c of n.c) { const r = parentOf(target, c, n); if (r) return r; }
    return null;
  }
  // tidy the tree: no empty frames, no split with one child, no split inside a split of the same direction
  function norm(n) {
    if (!n) return null;
    if (n.t === 'stack') { n.p = n.p.filter((k, i) => n.p.indexOf(k) === i); if (!n.p.length) return null; if (!n.p.includes(n.a)) n.a = n.p[0]; return n; }
    const c = [], s = [];
    n.c.forEach((x, i) => {
      const y = norm(x); if (!y) return; const sz = n.s[i] > 0 ? n.s[i] : 1;
      if (y.t === n.t) { const tot = y.s.reduce((a, b) => a + b, 0) || 1; y.c.forEach((z, j) => { c.push(z); s.push(sz * y.s[j] / tot); }); } else { c.push(y); s.push(sz); }
    });
    if (!c.length) return null; if (c.length === 1) return c[0];
    n.c = c; n.s = s; return n;
  }
  function take(k) {                                                          // take a window out of wherever it is
    for (const st of allStacks()) if (st.p.includes(k)) { st.p = st.p.filter(x => x !== k); if (st.a === k) st.a = st.p[0]; }
    L.floats = L.floats.filter(f => f.n.p.length); L.root = norm(L.root);
  }
  // put a frame next to a frame (side: left / right / top / bottom), or at an edge of the whole page area (target null)
  function place(n, target, side) {
    const dir = side === 'left' || side === 'right' ? 'row' : 'col', before = side === 'left' || side === 'top';
    if (!target) {
      if (!L.root) { L.root = n; return; }
      if (L.root.t === dir) { const avg = L.root.s.reduce((a, b) => a + b, 0) / L.root.s.length; L.root.c.splice(before ? 0 : L.root.c.length, 0, n); L.root.s.splice(before ? 0 : L.root.s.length, 0, avg * .6); }
      else L.root = { t: dir, c: before ? [n, L.root] : [L.root, n], s: before ? [30, 70] : [70, 30] };
      return;
    }
    const r = parentOf(target); if (!r) return place(n, null, side);
    if (r.par && r.par.t === dir) { const half = r.par.s[r.i] / 2; r.par.s[r.i] = half; r.par.c.splice(before ? r.i : r.i + 1, 0, n); r.par.s.splice(before ? r.i : r.i + 1, 0, half); return; }
    const split = { t: dir, c: before ? [n, target] : [target, n], s: [1, 1] };
    if (r.par) r.par.c[r.i] = split; else L.root = split;
  }

  /* ---------- drawing ---------- */
  let main = null, opts = {}, topZ = 40, shown = new Set();
  const wide = () => matchMedia('(min-width: 1000px)').matches;
  const floatEls = [];
  function clampF(f) {
    f.w = Math.min(Math.max(260, f.w), innerWidth - 8); f.h = Math.min(Math.max(160, f.h), innerHeight - 8);
    f.x = Math.max(80 - f.w, Math.min(innerWidth - 80, f.x)); f.y = Math.max(4, Math.min(innerHeight - 4 - f.h, f.y));       // the title bar and the resize corner stay on the screen
  }
  function buildStack(st, fl) {
    const box = el('div', 'dstack'), bar = el('div', 'dtabbar'), body = el('div', 'dbody');
    bar.setAttribute('role', 'tablist'); box._st = st; box._fl = fl || null;
    for (const k of st.p) {
      const t = el('button', 'dtab'); t.type = 'button'; t.setAttribute('role', 'tab'); t.dataset.k = k; t.textContent = PANELS[k];
      t.title = 'Drag to move this window: onto another frame to join it as a tab or split it in half, out of the page to let it float';
      bar.appendChild(t); body.appendChild(sec(k));
    }
    const act = el('span', 'dacts');
    if (fl) act.innerHTML = '<button type="button" class="dbtn2" data-act="dock" title="Put this frame back in the page (or double-click the tab bar)">Dock</button>';
    else act.innerHTML = '<button type="button" class="dbtn2" data-act="float" title="Let this frame float over the page (or drag its tab bar away)" aria-label="Float this frame">⧉</button>';
    bar.appendChild(act); box.append(bar, body);
    bar.addEventListener('pointerdown', e => grab(e, box));
    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || box._dragged) return;
      if (b.dataset.k) { if (opts.activate) opts.activate(b.dataset.k); else show(b.dataset.k); }
      else if (b.dataset.act === 'float') floatStack(st);
      else if (b.dataset.act === 'dock') dockFloat(fl);
    });
    bar.addEventListener('dblclick', e => { if (!e.target.closest('button') && fl) dockFloat(fl); });
    return box;
  }
  function buildNode(n) {
    if (n.t === 'stack') return buildStack(n);
    const box = el('div', 'dsplit ' + (n.t === 'row' ? 'dh' : 'dv'));
    n.c.forEach((c, i) => {
      if (i) box.appendChild(gutter(n, i - 1, box));
      const e = buildNode(c); e.style.flex = `${n.s[i]} 1 0`; box.appendChild(e);
    });
    return box;
  }
  function gutter(n, i, box) {                                                 // the gap between child i and i + 1 of a split: drag it to resize them
    const g = el('div', 'dgut'), row = n.t === 'row';
    g.setAttribute('role', 'separator'); g.setAttribute('aria-orientation', row ? 'vertical' : 'horizontal'); g.tabIndex = 0;
    g.title = 'Drag to resize (double-click: make both the same size)';
    const kids = () => [...box.children].filter(x => !x.classList.contains('dgut'));
    const setPx = (a, b) => {
      const tot = n.s[i] + n.s[i + 1]; a = Math.max(MIN, a); b = Math.max(MIN, b); const sum = a + b;
      n.s[i] = tot * a / sum; n.s[i + 1] = tot * b / sum; const k = kids(); k[i].style.flex = `${n.s[i]} 1 0`; k[i + 1].style.flex = `${n.s[i + 1]} 1 0`; changed();
    };
    const len = e => { const r = e.getBoundingClientRect(); return row ? r.width : r.height; };
    let start = null;
    g.addEventListener('pointerdown', e => {
      if (e.button !== 0) return; e.preventDefault(); g.setPointerCapture(e.pointerId); g.classList.add('on'); document.body.classList.add(row ? 'resizing' : 'resizing-v');
      const k = kids(); start = { p: row ? e.clientX : e.clientY, a: len(k[i]), b: len(k[i + 1]) };
    });
    g.addEventListener('pointermove', e => {
      if (!start) return; const d = (row ? e.clientX : e.clientY) - start.p, tot = start.a + start.b;
      const a = Math.max(MIN, Math.min(tot - MIN, start.a + d)); setPx(a, tot - a);
    });
    const end = () => { if (!start) return; start = null; g.classList.remove('on'); document.body.classList.remove('resizing', 'resizing-v'); save(); };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
    g.addEventListener('dblclick', () => { const m = (n.s[i] + n.s[i + 1]) / 2; n.s[i] = n.s[i + 1] = m; const k = kids(); k[i].style.flex = k[i + 1].style.flex = `${m} 1 0`; changed(); save(); });
    g.addEventListener('keydown', e => {
      const keys = row ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']; if (!keys.includes(e.key)) return; e.preventDefault();
      const k = kids(), d = (e.shiftKey ? 60 : 20) * (e.key === keys[1] ? 1 : -1), a = len(k[i]), b = len(k[i + 1]); setPx(a + d, b - d); save();
    });
    return g;
  }
  function render() {
    if (!main) return;
    floatEls.splice(0).forEach(f => f.remove());
    if (!wide()) {                                                             // narrow: the windows go back into the page in their usual order; the page shows one at a time
      main.classList.remove('docked'); main.textContent = ''; ALL.forEach(k => main.appendChild(sec(k))); shown = new Set(); return;
    }
    main.classList.add('docked'); main.textContent = '';
    if (L.root) { const r = buildNode(L.root); r.style.flex = '1 1 0'; main.appendChild(r); }
    else { const h = el('div', 'dempty'); h.textContent = 'Every window floats. Drag one here to dock it.'; main.appendChild(h); }
    for (const f of L.floats) {
      clampF(f); const w = el('div', 'dfloat'); w._f = f; Object.assign(w.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px', zIndex: f.z || ++topZ });
      w.appendChild(buildStack(f.n, f)); document.body.appendChild(w); floatEls.push(w);
      w.addEventListener('pointerdown', () => { f.z = ++topZ; w.style.zIndex = f.z; }, true);
      if (window.ResizeObserver) new ResizeObserver(() => { if (!w.isConnected || w._moving) return; const b = w.getBoundingClientRect(); f.w = Math.round(b.width); f.h = Math.round(b.height); clearTimeout(w._sv); w._sv = setTimeout(save, 400); changed(); }).observe(w);
    }
    vis();
  }
  function vis() {                                                             // show the active tab of every frame
    const now = new Set();
    for (const st of allStacks()) for (const k of st.p) { const on = k === st.a, e = sec(k); e.hidden = !on; e.classList.toggle('off', !on); if (on) now.add(k); }
    document.querySelectorAll('.dtab').forEach(t => { const st = t.closest('.dstack')._st; t.setAttribute('aria-selected', String(st.a === t.dataset.k)); });
    const fresh = [...now].filter(k => !shown.has(k)); shown = now;
    changed(); if (opts.onShow) fresh.forEach(k => opts.onShow(k));
  }
  const changed = () => { if (opts.changed) opts.changed(); };
  function show(k) {                                                           // bring a window to the front of its frame (and its floating frame to the top)
    if (!wide() || !main) return;
    const st = allStacks().find(s => s.p.includes(k)); if (!st) return;
    st.a = k; const f = L.floats.find(x => x.n === st);
    if (f) { f.z = ++topZ; const w = floatEls.find(x => x._f === f); if (w) w.style.zIndex = f.z; }
    vis(); save();
  }
  function floatStack(st, at) {
    const box = [...document.querySelectorAll('.dstack')].find(b => b._st === st), r = box ? box.getBoundingClientRect() : { left: 80, top: 80, width: 480, height: 480 };
    const r0 = parentOf(st); if (!r0) return;
    if (r0.par) { r0.par.c.splice(r0.i, 1); r0.par.s.splice(r0.i, 1); } else L.root = null;
    L.root = norm(L.root);
    L.floats.push({ x: at ? at.x : r.left + 24, y: at ? at.y : r.top + 24, w: Math.min(r.width, 640), h: Math.min(r.height, 620), z: ++topZ, n: st });
    render(); save();
  }
  function dockFloat(f) { L.floats = L.floats.filter(x => x !== f); place(f.n, null, 'right'); L.root = norm(L.root); render(); save(); }

  /* ---------- dragging: tabs, tab bars and floating frames, with docking guides ---------- */
  const guides = el('div', 'dockui'); guides.hidden = true;
  const zone = el('div', 'dockzone'); zone.hidden = true;
  const ghost = el('div', 'dghost'); ghost.hidden = true;
  function targets(src) {                                                      // src: { k } one tab, or { st } a whole frame
    const pts = [], mr = main.getBoundingClientRect(), rects = [];
    for (const box of document.querySelectorAll('.dstack')) {
      const st = box._st; if (src.st === st || (src.k && st.p.length === 1 && st.p[0] === src.k)) continue;
      const r = box.getBoundingClientRect(); if (r.width < 40 || r.height < 40) continue; rects.push({ box, st, r });
    }
    if (!L.root || !stacksOf(L.root).some(s => s !== src.st && !(src.k && s.p.length === 1 && s.p[0] === src.k))) pts.push({ kind: 'center', x: mr.left + mr.width / 2, y: mr.top + mr.height / 2, side: 'right', tgt: null, z: { x: mr.left, y: mr.top, w: mr.width, h: mr.height } });
    else {
      const cy = mr.top + mr.height / 2, cx = mr.left + mr.width / 2, f = .3;
      pts.push({ kind: 'left', x: mr.left + 26, y: cy, side: 'left', tgt: null, z: { x: mr.left, y: mr.top, w: mr.width * f, h: mr.height } });
      pts.push({ kind: 'right', x: mr.right - 26, y: cy, side: 'right', tgt: null, z: { x: mr.right - mr.width * f, y: mr.top, w: mr.width * f, h: mr.height } });
      pts.push({ kind: 'top', x: cx, y: mr.top + 26, side: 'top', tgt: null, z: { x: mr.left, y: mr.top, w: mr.width, h: mr.height * f } });
      pts.push({ kind: 'bottom', x: cx, y: mr.bottom - 26, side: 'bottom', tgt: null, z: { x: mr.left, y: mr.bottom - mr.height * f, w: mr.width, h: mr.height * f } });
    }
    return { pts, rects };
  }
  function compass(t) {                                                        // the five targets on one frame
    const { r, st } = t, cx = r.left + r.width / 2, cy = r.top + r.height / 2, d = Math.min(52, r.width / 3, r.height / 3);
    return [
      { kind: 'center', x: cx, y: cy, side: 'center', tgt: st, z: { x: r.left, y: r.top, w: r.width, h: r.height } },
      { kind: 'left', x: cx - d, y: cy, side: 'left', tgt: st, z: { x: r.left, y: r.top, w: r.width / 2, h: r.height } },
      { kind: 'right', x: cx + d, y: cy, side: 'right', tgt: st, z: { x: r.left + r.width / 2, y: r.top, w: r.width / 2, h: r.height } },
      { kind: 'top', x: cx, y: cy - d, side: 'top', tgt: st, z: { x: r.left, y: r.top, w: r.width, h: r.height / 2 } },
      { kind: 'bottom', x: cx, y: cy + d, side: 'bottom', tgt: st, z: { x: r.left, y: r.top + r.height / 2, w: r.width, h: r.height / 2 } }];
  }
  function drag(src, e, onMove) {
    e.preventDefault(); document.body.classList.add('docking');
    const T = targets(src); let spot = null, over = null;
    const draw = pts => { guides.innerHTML = pts.map((p, i) => `<i class="dk ${p.kind}${p.tgt ? ' cp' : ''}" data-i="${i}" style="left:${p.x - 20}px;top:${p.y - 20}px"><b></b></i>`).join(''); guides.hidden = false; };
    let pts = T.pts; draw(pts);
    const mv = ev => {
      if (onMove) onMove(ev);
      if (src.k) { ghost.hidden = false; ghost.style.left = ev.clientX + 12 + 'px'; ghost.style.top = ev.clientY + 10 + 'px'; }
      if (ev.shiftKey) { spot = null; zone.hidden = true; guides.hidden = true; return; }
      const o = T.rects.find(t => ev.clientX >= t.r.left && ev.clientX <= t.r.right && ev.clientY >= t.r.top && ev.clientY <= t.r.bottom) || null;
      if (o !== over) { over = o; pts = [...T.pts, ...(o ? compass(o) : [])]; draw(pts); }
      guides.hidden = false; spot = null;
      pts.forEach((p, i) => { if (Math.abs(ev.clientX - p.x) < 22 && Math.abs(ev.clientY - p.y) < 22) spot = p; guides.children[i].classList.toggle('on', spot === p); });
      if (!spot && o) { const bar = o.box.querySelector('.dtabbar').getBoundingClientRect(); if (ev.clientY >= bar.top && ev.clientY <= bar.bottom) spot = compass(o)[0]; }     // over a tab bar: join as a tab
      if (spot) { Object.assign(zone.style, { left: spot.z.x + 'px', top: spot.z.y + 'px', width: spot.z.w + 'px', height: spot.z.h + 'px' }); zone.hidden = false; } else zone.hidden = true;
    };
    return new Promise(res => {
      const up = ev => {
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
        document.body.classList.remove('docking'); guides.hidden = zone.hidden = ghost.hidden = true; res({ spot, x: ev.clientX, y: ev.clientY });
      };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
      mv(e);
    });
  }
  function drop(panels, active, spot) {                                        // put the windows at the chosen spot
    if (spot.side === 'center' && spot.tgt) { spot.tgt.p.push(...panels.filter(k => !spot.tgt.p.includes(k))); spot.tgt.a = active; }
    else place(stack(panels, active), spot.tgt, spot.side);
    L.root = norm(L.root); L.floats = L.floats.filter(f => f.n.p.length);
  }
  function grab(e, box) {
    if (e.button !== 0 || e.target.closest('.dacts')) return;
    const tab = e.target.closest('.dtab'), st = box._st, fl = box._fl, sx = e.clientX, sy = e.clientY;
    box._dragged = false;
    const start = async m => {
      cleanup(); box._dragged = true; setTimeout(() => { box._dragged = false; }, 0);
      if (tab) {                                                               // one tab
        const k = tab.dataset.k, b = box.getBoundingClientRect(); ghost.textContent = PANELS[k]; tab.classList.add('dragging');
        const r = await drag({ k, st: fl && st.p.length === 1 ? st : null }, m); tab.classList.remove('dragging');
        if (r.spot) { take(k); drop([k], k, r.spot); }
        else if (Math.hypot(r.x - sx, r.y - sy) > 30) {
          if (fl && st.p.length === 1) { fl.x += r.x - sx; fl.y += r.y - sy; }
          else { take(k); L.floats.push({ x: r.x - 60, y: r.y - 14, w: Math.min(b.width, 560), h: Math.min(b.height, 560), z: ++topZ, n: stack([k]) }); }
        }
        render(); save(); return;
      }
      if (!fl) { const b = box.getBoundingClientRect(); floatStack(st, { x: b.left + (m.clientX - sx), y: b.top + (m.clientY - sy) }); fl2(st, m, { x: sx - b.left, y: sy - b.top }); return; }
      const b = box.parentElement.getBoundingClientRect(); fl2(st, m, { x: sx - b.left, y: sy - b.top });
    };
    const mv = m => { if (Math.hypot(m.clientX - sx, m.clientY - sy) >= 8) start(m); };
    const cleanup = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', cleanup); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', cleanup);
  }
  async function fl2(st, e, off) {                                             // move a floating frame by its tab bar; let go over a target to dock it
    const f = L.floats.find(x => x.n === st), w = floatEls.find(x => x._f === f); if (!f || !w) return;
    w._moving = true;
    const r = await drag({ st }, e, ev => { f.x = ev.clientX - off.x; f.y = ev.clientY - off.y; clampF(f); w.style.left = f.x + 'px'; w.style.top = f.y + 'px'; });
    w._moving = false;
    if (r.spot) { L.floats = L.floats.filter(x => x !== f); drop(st.p, st.a, r.spot); }
    render(); save();
  }

  /* ---------- outside ---------- */
  function init(o) {
    opts = o || {}; main = document.querySelector('main.studio'); ALL.forEach(sec);
    document.body.append(guides, zone, ghost);
    window.addEventListener('resize', () => { if (!wide()) return; for (const w of floatEls) { clampF(w._f); Object.assign(w.style, { left: w._f.x + 'px', top: w._f.y + 'px', width: w._f.w + 'px', height: w._f.h + 'px' }); } });
    render();
  }
  function reset() { L = DEFAULT(); render(); save(); }
  window.StudioDock = { init, render, show, reset, panels: PANELS, isWide: wide, layout: () => JSON.parse(JSON.stringify(L)),
    float(k) { if (!wide()) return; take(k); L.floats.push({ x: 120, y: 120, w: 480, h: 480, z: ++topZ, n: stack([k]) }); render(); save(); },
    _test: { norm, valid, DEFAULT, complete } };
})();
