// The Blender-like frame of the Studio: the menu bar (File / Edit / Add / View / Help), the mode select of the 3D view,
// the status bar at the bottom, and Properties sections that fold. Every menu entry presses an existing button of the page,
// so the menus do exactly what those buttons do (and the desktop program, which listens to some of them, keeps working).
(function () {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const press = id => () => { const b = typeof id === 'string' ? $(id) : id; if (b && !b.disabled) b.click(); };
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');

  /* ---------- menu contents ---------- */
  // an entry: { label, key, run, on (pressed state), off (greyed out) } | { sep: true } | { label, sub: () => entries }
  const fromMenu = (menuId, opts = {}) => () => [...document.querySelectorAll(`#${menuId} > button, #${menuId} > label > button`)].map(b => {
    const k = b.querySelector('kbd'), name = b.querySelector('b');
    const label = (name ? name.textContent : b.childNodes[0] && b.childNodes[0].nodeType === 3 ? b.childNodes[0].textContent : b.textContent).trim();
    return { label, key: k ? k.textContent : '', title: b.title, run: () => { if (opts.before) opts.before(); b.click(); if (opts.after) opts.after(); } };
  });
  const closeLegacy = id => () => { const m = $(id); if (m) m.hidden = true; };
  const toggle = id => ({ on: () => { const b = $(id); return !!b && b.getAttribute('aria-pressed') === 'true'; }, run: press(id) });
  const MENUS = {
    file: () => [
      { label: 'New ship', sub: fromMenu('newMenu', { before: () => { const n = $('newBtn'); if (n) n.click(); }, after: closeLegacy('newMenu') }) },
      { label: 'Open code…', title: 'Open ship editor code or a modding script', run: press('openBtn') },
      { label: 'Find ship…', key: 'Ctrl+K', run: press('findShipBtn') },
      { sep: true },
      { label: 'Save', key: 'Ctrl+S', run: press('saveBtn') },
      { label: 'Export', sub: fromMenu('exportMenu', { after: closeLegacy('exportMenu') }) },
      { sep: true },
      { label: 'Copy the code', run: press('codeCopy') },
      { label: 'Download the code (.txt)', run: press('codeDownload') },
    ],
    edit: () => [
      { label: 'Undo', key: 'Ctrl+Z', run: press('undoBtn'), off: () => $('undoBtn').disabled },
      { label: 'Redo', key: 'Ctrl+Shift+Z', run: press('redoBtn'), off: () => $('redoBtn').disabled },
      { sep: true },
      { label: 'Duplicate', key: 'Shift+D', run: press('wsDup') },
      { label: 'Delete', key: 'X', run: press('wsDel') },
      { sep: true },
      { label: 'Link', sub: fromMenu('linkMenu') },
      { label: 'More tools', sub: fromMenu('moreMenu') },
      { sep: true },
      { label: 'Edit mode', key: 'Tab', ...toggle('editBtn') },
      { label: 'Proportional editing', key: 'O', ...toggle('propBtn') },
      { label: 'Snap', key: 'Shift+Tab', ...toggle('snapBtn') },
      { label: 'Check the ship', run: press('checkBtn') },
      { label: 'Options…', run: () => setTimeout(press(document.querySelector('[data-menu="optMenu"]')), 0) },
    ],
    add: fromMenu('addMenu'),
    view: () => [
      ...[['top', 'Top', 'Numpad 7'], ['bottom', 'Bottom', 'Ctrl+Numpad 7'], ['side', 'Side', 'Numpad 3'], ['front', 'Front', 'Numpad 1'], ['iso', '3D', '']]
        .map(([v, label, key]) => ({ label, key, run: press(document.querySelector(`[data-view="${v}"]`)) })),
      { label: 'Invert up / down dragging', ...toggle('invRot') },
      { sep: true },
      { label: 'Grid', ...toggle('gridBtn') },
      { label: 'Axes', ...toggle('axesBtn') },
      { label: 'Hitbox', ...toggle('hitBtn') },
      { label: 'Lasers', ...toggle('lineBtn') },
      { label: 'X-ray', key: 'Alt+Z', ...toggle('xrayBtn') },
      { label: 'Show / hide kinds, field of view…', run: () => setTimeout(press('showBtn'), 0) },
      { label: 'Look (material, laser, colour)…', run: () => setTimeout(press(document.querySelector('[data-menu="lookMenu"]')), 0) },
      { sep: true },
      { label: 'Fire the cannons', key: 'Ctrl+F', ...toggle('fireBtn') },
      { sep: true },
      { label: 'Real size', key: 'U', title: 'Show every ship on the same scale, with its length and width', ...toggle('realBtn') },
      { label: 'Compare with a ship…', title: 'Put a second ship beside this one', run: press('cmpBtn') },
      { label: 'Test flight', key: 'V', title: 'Fly the ship with the speed, turning and guns of its stats', ...toggle('flyBtn') },
      ...(window.StudioDock && StudioDock.isWide() ? [{ sep: true }, { label: 'Windows', sub: () => [
        ...Object.entries(StudioDock.panels).map(([k, label]) => ({ label, title: 'Bring this window to the front', run: () => { const b = document.querySelector(`.studiotabs [data-pane="${k}"]`); if (b) b.click(); } })),
        { sep: true },
        ...Object.entries(StudioDock.panels).map(([k, label]) => ({ label: 'Float ' + label, title: 'Take this window out and let it float over the page', run: () => StudioDock.float(k) })),
        { sep: true },
        { label: 'Reset the window layout', title: 'Workspace, 3D model, and Properties / Code as tabs, side by side', run: () => StudioDock.reset() }] }] : []),
    ],
    help: () => [
      { label: 'Quick help', run: press('aboutBtn') },
      { label: 'Guide ↗', run: () => window.open('guide.html', '_blank', 'noopener') },
      { label: 'Report a bug ↗', run: press('bugBtn') },
      ...(document.documentElement.dataset.app ? [] : [{ label: 'Program for Windows and Linux ↗', run: () => { location.href = 'download.html'; } }]),
    ],
  };

  /* ---------- the menu bar ---------- */
  let openKey = null;
  function fill(box, entries, depth) {
    box.textContent = '';
    for (const it of entries) {
      if (it.sep) { box.appendChild(el('hr')); continue; }
      const b = el('button', 'mbitem'); b.type = 'button'; b.setAttribute('role', 'menuitem'); if (it.title) b.title = it.title;
      const on = it.on ? it.on() : null; if (on !== null) { b.setAttribute('role', 'menuitemcheckbox'); b.setAttribute('aria-checked', String(on)); }
      b.appendChild(el('span', 'mbchk', on ? '✓' : '')); b.appendChild(el('span', 'mblbl', it.label));
      b.appendChild(el('kbd', 'mbkey', it.sub ? '▸' : (isMac ? (it.key || '').replace(/Ctrl/g, '⌘') : it.key || '')));
      if (it.off && it.off()) b.disabled = true;
      if (it.sub) {
        b.classList.add('hassub'); const sub = el('div', 'menu mbmenu mbsub'); sub.setAttribute('role', 'menu'); sub.hidden = true; b.appendChild(sub);
        const show = () => { box.querySelectorAll(':scope > .mbitem > .mbsub').forEach(x => { if (x !== sub) x.hidden = true; }); fill(sub, it.sub(), depth + 1); sub.hidden = false; placeSub(sub); const root = box.closest('.mbmenu:not(.mbsub)'); if (root && document.documentElement.classList.contains('mbinline')) { placePopup(root); sub.scrollIntoView({ block: 'nearest' }); } };
        b.addEventListener('pointermove', () => { if (sub.hidden) show(); }); b.addEventListener('click', e => { if (e.target.closest('.mbsub') !== sub) { e.stopPropagation(); show(); } });
        b.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); show(); const f = sub.querySelector('.mbitem:not(:disabled)'); if (f) f.focus(); } });
      } else {
        b.addEventListener('pointermove', () => box.querySelectorAll(':scope > .mbitem > .mbsub').forEach(x => { x.hidden = true; }));       // (pointermove, not mouseenter: a menu opening under a still pointer must not close a submenu)
        b.addEventListener('click', e => { e.stopPropagation(); closeAll(); it.run(); });
      }
      box.appendChild(b);
    }
  }
  function placeSub(sub) {
    if (document.documentElement.classList.contains('mbinline')) { sub.style.top = ''; return; }
    sub.classList.remove('left'); const r = sub.getBoundingClientRect();
    if (r.right > innerWidth - 6) sub.classList.add('left');
    if (r.bottom > innerHeight - 6) sub.style.top = Math.max(-r.top + 6, innerHeight - 6 - r.bottom) + 'px'; else sub.style.top = '';
  }
  function openMenu(key) {
    const btn = document.querySelector(`.mbar[data-mb="${key}"]`), box = btn.nextElementSibling;
    document.querySelectorAll('.mbar').forEach(b => { if (b !== btn) { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling.hidden = true; } });
    fill(box, MENUS[key](), 0); box.hidden = false; btn.setAttribute('aria-expanded', 'true'); openKey = key;
  }
  function closeAll() { document.querySelectorAll('.mbar').forEach(b => { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling.hidden = true; }); openKey = null; }
  function initMenubar() {
    const bar = $('menubar'); if (!bar) return;
    const keys = [...bar.querySelectorAll('.mbar')].map(b => b.dataset.mb);
    bar.querySelectorAll('.mbar').forEach(b => {
      b.addEventListener('click', e => { e.stopPropagation(); if (openKey === b.dataset.mb) closeAll(); else openMenu(b.dataset.mb); });
      b.addEventListener('mouseenter', () => { if (openKey && openKey !== b.dataset.mb) openMenu(b.dataset.mb); });       // like Blender: once one is open, moving along the bar opens the others
      b.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); openMenu(b.dataset.mb); const f = b.nextElementSibling.querySelector('.mbitem:not(:disabled)'); if (f) f.focus(); }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const i = keys.indexOf(b.dataset.mb), n = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length]; const nb = bar.querySelector(`[data-mb="${n}"]`); nb.focus(); if (openKey) openMenu(n); }
      });
    });
    bar.addEventListener('keydown', e => {                                     // arrow keys inside an open menu
      const it = e.target.closest('.mbitem'); if (!it) return;
      const box = it.parentElement, list = [...box.querySelectorAll(':scope > .mbitem:not(:disabled)')], i = list.indexOf(it);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const n = list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]; if (n) n.focus(); }
      if (e.key === 'ArrowLeft' && box.classList.contains('mbsub')) { e.preventDefault(); e.stopPropagation(); box.hidden = true; box.parentElement.focus(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const k = openKey; closeAll(); const b = bar.querySelector(`[data-mb="${k}"]`); if (b) b.focus(); }
    });
    document.addEventListener('pointerdown', e => { if (openKey && !e.target.closest('#menubar')) closeAll(); }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && openKey) closeAll(); });
    // another pop-up opening (Options, right-click menu ...) closes the menu bar
    new MutationObserver(() => { if (openKey && document.querySelector('.ctxmenu')) closeAll(); }).observe(document.body, { childList: true });
  }

  /* ---------- the mode select of the 3D view (Object mode / Edit mode), kept in step with the Edit button and Tab ---------- */
  function initMode() {
    const ms = $('modeSel'), eb = $('editBtn'); if (!ms || !eb) return;
    const sync = () => { ms.value = eb.getAttribute('aria-pressed') === 'true' ? 'edit' : 'object'; };
    ms.addEventListener('change', () => { const want = ms.value === 'edit'; if ((eb.getAttribute('aria-pressed') === 'true') !== want) eb.click(); setTimeout(sync, 0); ms.blur(); });
    new MutationObserver(sync).observe(eb, { attributes: true, attributeFilter: ['aria-pressed'] }); sync();
  }

  /* ---------- the status bar: the keys for what is going on now ---------- */
  const HINTS = {
    fly: () => 'Test flight · pointer steers · right button or Up thrust · left button or Space fire · Down reverse · Ctrl RCS on / off · Alt or E weapon · Shift next weapon · Esc end',
    op: s => `${{ move: 'Move', rotate: 'Rotate', scale: 'Scale', ref: 'Reference' }[s.op] || 'Edit'}: X / Y / Z one axis · Shift+X / Y / Z all but one · type a number · Ctrl snap · click or Enter apply · right click or Esc cancel` + (s.rings && s.prop ? ' · wheel: proportional radius' : ''),
    cut: () => 'Loop cut: wheel more / fewer cuts · click cut · Esc leave',
    edit: s => (s.ring ? 'Edit mode · G move · S scale · Shift+click add a ring · Alt+click one point · A all rings · O proportional' + (s.prop ? ' (drag the circle\'s edge for the radius)' : '') + ' · Ctrl+R loop cut · Ctrl+B bevel · X delete rings'
      : 'Edit mode · click a ring · Shift+click adds · Alt+click one point · A all rings · Ctrl+R loop cut') + ' · Tab object mode',
    object: s => (s.sel ? 'G move · R rotate · S scale · Shift+D duplicate · X delete · H hide · Tab edit mode · F frame · Ctrl+P parent'
      : 'Click a part to select it · Shift+click adds · left drag box select · Shift+A add') + ' · right drag turn the view · Shift+right drag move it · wheel zoom',
  };
  function initStatus() {
    const hint = $('sbHint'), selOut = $('sbSel'); if (!hint || typeof Workspace === 'undefined' || !Workspace.uiState) return;
    let last = '';
    const tick = () => {
      let s; try { s = Workspace.uiState(); } catch (e) { return; }
      const h = window.StudioFlight && StudioFlight.active() ? HINTS.fly() : s.op ? HINTS.op(s) : s.cut ? HINTS.cut(s) : s.edit ? HINTS.edit(s) : HINTS.object(s), sl = s.sel ? (s.sel === 1 ? s.name : s.sel + ' parts') + ' selected' : '';
      const k = h + '|' + sl; if (k === last) return; last = k; hint.textContent = h; selOut.textContent = sl;
    };
    setInterval(tick, 200); tick();
  }

  /* ---------- Properties: a click on a section title folds the section (remembered) ---------- */
  function initFolds() {
    const box = $('props'); if (!box) return;
    const KEY = 'ship-studio:folds'; let folded = new Set();
    try { folded = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify([...folded])); } catch (e) {} };
    const keyOf = h => { const t = [...h.childNodes].filter(n => n.nodeType === 3).map(english).join('').trim(); return t.replace(/\d+/g, '#').replace(/\s+/g, ' ').toLowerCase(); };
    const bodyOf = h => { const out = []; for (let n = h.nextElementSibling; n && n.tagName !== 'H3'; n = n.nextElementSibling) out.push(n); return out; };
    const apply = h => { const k = keyOf(h); if (!k) return; const f = folded.has(k); h.classList.add('fold'); h.classList.toggle('folded', f); h.setAttribute('aria-expanded', String(!f)); bodyOf(h).forEach(n => n.classList.toggle('foldhide', f)); };
    let busy = false;
    const all = () => { if (busy) return; busy = true; box.querySelectorAll('h3').forEach(apply); busy = false; };
    new MutationObserver(all).observe(box, { childList: true, subtree: true });
    box.addEventListener('click', e => {
      const h = e.target.closest('h3'); if (!h || !box.contains(h) || e.target.closest('label, button, input, select, a')) return;
      const k = keyOf(h); if (!k) return; if (folded.has(k)) folded.delete(k); else folded.add(k); save(); apply(h);
    });
    box.addEventListener('keydown', e => { const h = e.target.closest && e.target.closest('h3.fold'); if (h && (e.key === 'Enter' || e.key === ' ') && e.target === h) { e.preventDefault(); h.click(); } });
    all();
  }

  // the English of a label or text node, whatever language is shown
  const english = n => (window.I18n ? [...(n.nodeType === 3 ? [n] : n.childNodes)].map(window.I18n.source).join('') : n.textContent);

  // open a menu (and one of its submenus) from a key, e.g. Ctrl+E: File > Export
  window.StudioMenus = {
    open(key, subLabel) {
      if (!document.querySelector(`.mbar[data-mb="${key}"]`)) return false;
      openMenu(key); const box = document.querySelector(`.mbar[data-mb="${key}"]`).nextElementSibling;
      const it = subLabel ? [...box.querySelectorAll(':scope > .mbitem')].find(b => english(b.querySelector('.mblbl')) === subLabel) : null;
      if (it) { it.dispatchEvent(new Event('pointermove')); const f = it.querySelector('.mbsub .mbitem'); if (f) f.focus(); }
      else { const f = box.querySelector('.mbitem:not(:disabled)'); if (f) f.focus(); }
      return true;
    },
  };
  /* ---------- pop-up menus always fit the window ----------
     An open menu is placed on the screen itself (fixed), under its button, moved left / up or given a scroll bar when it would run out of the window, so it is
     never cut off by the panel it belongs to (on a phone the header rows of the 3D view scroll sideways). Small or short windows show submenus inside their menu. */
  function placePopup(m) {
    if (m.hidden || m.classList.contains('mbsub')) return;
    const wrap = m.parentElement, anchor = wrap && (wrap.querySelector(':scope > button') || wrap); if (!anchor) return;
    Object.assign(m.style, { position: 'fixed', right: 'auto', bottom: 'auto', left: '0px', top: '0px', maxHeight: '', overflowY: '', zIndex: '1000' });
    const a = anchor.getBoundingClientRect(), r = m.getBoundingClientRect(), g = 6, vw = innerWidth, vh = innerHeight;
    const left = Math.max(g, Math.min(a.left, vw - g - r.width));
    let top = a.bottom + 4;
    if (top + r.height > vh - g) {
      if (a.top - 4 - r.height >= g) top = a.top - 4 - r.height;                                     // room above: open upwards
      else { top = Math.max(g, Math.min(top, vh - g - r.height)); if (r.height > vh - 2 * g) { top = g; m.style.maxHeight = (vh - 2 * g) + 'px'; m.style.overflowY = 'auto'; } }
    }
    m.style.left = left + 'px'; m.style.top = top + 'px';
  }
  function initPopups() {
    const small = () => document.documentElement.classList.toggle('mbinline', innerWidth < 700 || innerHeight < 520);
    small(); addEventListener('resize', small);
    const menus = [...document.querySelectorAll('.menu')].filter(m => !m.classList.contains('mbsub'));
    const mo = new MutationObserver(list => { for (const r of list) if (!r.target.hidden) placePopup(r.target); });
    menus.forEach(m => mo.observe(m, { attributes: true, attributeFilter: ['hidden'] }));
    const again = () => menus.forEach(m => { if (!m.hidden) placePopup(m); });
    addEventListener('resize', again); addEventListener('scroll', e => { if (!(e.target instanceof Element && e.target.closest('.menu'))) again(); }, true);
  }

  function init() { initMenubar(); initMode(); initStatus(); initFolds(); initPopups(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
