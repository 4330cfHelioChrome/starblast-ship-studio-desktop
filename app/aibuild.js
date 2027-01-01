// Shows how an AI builds: the desktop program hands over every change that the AI makes through the MCP server (mcp/), and here the parts that are new grow one after another,
// the ones that changed move into their new shape, each selected while it is worked on. BuildCore has no page in it and is tested on its own; AiBuild plays the steps in the 3D view.
const BuildCore = (() => {
  const GROUPS = ['bodies', 'wings', 'tori'], KEEP = new Set(['texture', 'livery', 'color', 'glow', 'zone', 'type', 'section_segments', 'segments', 'number', 'model', 'level', 'rate', 'laser', 'dash', 'radial']);        // (numbers that are a choice or a count, not a shape)
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), num = v => typeof v === 'number' && Number.isFinite(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const all = (v, f) => (Array.isArray(v) ? v.map(x => all(x, f)) : num(v) ? f(v) : v);
  // what a new part looks like at its start: no thickness, everything at its first section
  function seed(group, part) {
    const p = clone(part); for (const k of ['width', 'height', 'length', 'size', 'radius']) if (p[k] !== undefined) p[k] = all(p[k], () => 0);
    if (group === 'bodies' && p.position && typeof p.position === 'object') for (const k of ['x', 'y', 'z']) if (Array.isArray(p.position[k]) && num(p.position[k][0])) p.position[k] = p.position[k].map(v => (num(v) ? p.position[k][0] : v));
    return p;
  }
  // between two versions of a part: shapes that match go over smoothly, the rest is as in the new one
  function blend(a, b, t, key) {
    if (KEEP.has(key)) return clone(b); if (num(a) && num(b)) return t >= 1 ? b : a + (b - a) * t;
    if (Array.isArray(b)) return b.map((v, i) => blend(Array.isArray(a) && a.length === b.length ? a[i] : v, v, t));
    if (b && typeof b === 'object') { const o = {}; for (const k of Object.keys(b)) o[k] = blend(a && typeof a === 'object' && a[k] !== undefined ? a[k] : b[k], b[k], t, k); return o; }
    return b;
  }
  // from: the ship before, or null for a new one -> [{ id, name, frame(t) }]: the whole ship at any moment of each step (0 .. 1). The last frame of the last step is `to`.
  function plan(from, to) {
    const now = clone(to), was = {}, steps = []; for (const g of GROUPS) { was[g] = clone(from && from[g]) || {}; if (to[g]) now[g] = {}; }
    const gone = []; for (const g of GROUPS) for (const k of Object.keys(was[g])) { if (to[g] && to[g][k] !== undefined) (now[g] = now[g] || {})[k] = was[g][k]; else gone.push([g, k]); }
    for (const [g, k] of gone) (now[g] = now[g] || {})[k] = was[g][k];
    const step = (g, k, a, b) => { const base = clone(now); steps.push({ id: g + '.' + k, name: k, gone: !b, frame: t => { const s = clone(base); if (!b && t >= 1) delete s[g][k]; else (s[g] = s[g] || {})[k] = b ? blend(a, b, t) : blend(a, seed(g, a), t); return s; } }); if (b) (now[g] = now[g] || {})[k] = clone(b); else delete now[g][k]; };
    for (const [g, k] of gone) step(g, k, was[g][k], null);
    for (const g of GROUPS) for (const k of Object.keys(to[g] || {})) { const a = was[g][k], b = to[g][k]; if (!b || typeof b !== 'object') { now[g][k] = b; continue; } if (a === undefined || !a || typeof a !== 'object') step(g, k, seed(g, b), b); else if (!same(a, b)) step(g, k, a, b); }
    return steps;
  }
  // milliseconds for one step: 0.7 seconds, less when there are many (the whole takes at most about 12 seconds)
  const pace = n => Math.max(60, Math.min(700, 12000 / Math.max(1, n)));
  return { plan, blend, seed, pace };
})();
if (typeof module !== 'undefined') module.exports = BuildCore;

const AiBuild = typeof document === 'undefined' ? null : (() => {
  const $ = id => document.getElementById(id); let o = null, chain = Promise.resolve(), waiting = 0, finish = null;
  const calm = () => document.hidden || StudioFlight.active() || Workspace.uiState().edit || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // plays from the ship on the screen to `to`; any click or key that would change something ends it at once, with the whole ship in place
  function play(from, to) {
    const steps = BuildCore.plan(from, to); if (!steps.length || calm()) return Promise.resolve();
    return new Promise(ok => {
      const say = $('aiBuild'), ms = BuildCore.pace(steps.length); let i = -1, start = 0, raf = 0, timer = 0;
      const end = () => { if (!finish) return; finish = null; cancelAnimationFrame(raf); clearTimeout(timer); document.removeEventListener('pointerdown', stop, true); document.removeEventListener('keydown', stop, true); say.hidden = true; Workspace.loaded(to, false, true); Workspace.select([]); o.viewer.show(Workspace.build(to), true); ok(); };
      const stop = e => { if (e.type === 'keydown' ? /^(Control|Shift|Alt|Meta)$/.test(e.key) : e.button > 0) return; end(); };          // (turning the view with the other buttons and zooming go on)
      const next = now => { i++; if (i >= steps.length) { end(); return false; } start = now; const s = steps[i]; Workspace.loaded(s.gone ? s.frame(0) : s.frame(1), false, true); Workspace.select([s.id]); say.textContent = `The AI is building: ${s.name} (${i + 1} of ${steps.length})`; say.hidden = false; $('codeTitle').textContent = to.name || 'Ship'; return true; };
      const tick = now => {
        clearTimeout(timer); if (!finish) return; if (document.hidden) { end(); return; } const long = waiting ? ms / 4 : ms; if (i < 0 ? !next(now) : now - start >= long && !next(now)) return;       // (hurries when the AI is already further)
        const t = Math.min(1, (now - start) / (long * .8)), e = 1 - (1 - t) ** 3; try { o.viewer.show(Workspace.build(steps[i].frame(e)), true); } catch (err) { end(); return; }
        raf = requestAnimationFrame(tick); timer = setTimeout(() => { cancelAnimationFrame(raf); end(); }, 1500);                                                  // a covered window draws nothing: do not wait for it
      };
      finish = end; document.addEventListener('pointerdown', stop, true); document.addEventListener('keydown', stop, true); tick(performance.now());
    });
  }
  // text: ship editor code; fresh: another ship than the one in the window. -> false if the window has work of the user, which stays as it is
  function show(text, fresh) {
    waiting++;
    const job = chain.then(async () => {
      const ship = await o.read(text); waiting--; if (o.busy()) return false; if (o.text() === text) return true;
      const from = fresh ? null : JSON.parse(JSON.stringify(Workspace.ship())); if (!calm()) o.viewer.show(Workspace.build(ship), false);                    // the view fits the finished ship from the start (angle and zoom stay)
      await play(from, ship); await o.done(text, fresh && calm()); return true;
    });
    chain = job.catch(() => {}); return job;
  }
  return { init: x => { o = x; }, show, playing: () => !!finish, end: () => finish && finish() };
})();
