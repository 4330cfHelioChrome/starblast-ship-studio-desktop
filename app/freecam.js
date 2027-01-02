// The free camera of a match or a duel that you only watch: drag to move it, the wheel or two fingers to zoom, W A S D or the arrow keys, F to start and end it. FreeCamCore holds the sums and has no page in it;
// StudioFreeCam turns fingers, mouse and keys into them for match-ui.js and flight-hud.js.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.FreeCamCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const Q = Math.PI / 8, LEAST = 8, MOST = 130;                // half the height of the view in map units: nearest and farthest
  // the zoom with which the view is f times as high as with the zoom z (the height goes with tan(Q z))
  const turn = (z, f) => Math.atan(Math.tan(Q * z) * f) / Q;
  // f, held within the limits; half: the half height now
  const hold = (half, f, most = MOST) => Math.max(Math.min(LEAST, half), Math.min(Math.max(LEAST, most), half * f)) / half;
  // moves the camera with the picture under the finger: dx, dy in pixels, h: the height of the picture in pixels
  function pan(cam, dx, dy, half, h) { const k = 2 * half / Math.max(1, h); cam.x -= dx * k; cam.y += dy * k; }
  // zooms and keeps the point px, py (pixels from the middle, y down) where it is
  function zoom(cam, f, half, h, px = 0, py = 0) { const k = 2 * half * (1 - f) / Math.max(1, h); cam.x += px * k; cam.y -= py * k; cam.zoom = turn(cam.zoom, f); }
  return { LEAST, MOST, Q, turn, hold, pan, zoom };
});

if (typeof window !== 'undefined') window.StudioFreeCam = (() => {
  const C = window.FreeCamCore, MOVE = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }, NEAR = { Equal: 1 / 1.2, NumpadAdd: 1 / 1.2, Minus: 1.2, NumpadSubtract: 1.2 };
  // h: { canvas(), live(): you only watch, cam(): { x, y, zoom }, half(), most(): the farthest half height, wrap(cam), tap(x, y): a touch without a drag, in pixels from the middle, changed(on) }
  function create(h) {
    const pts = new Map(), held = new Set(); let on = false, went = 0, scale = 1;
    const rect = () => h.canvas().getBoundingClientRect(), from = (x, y) => { const r = rect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
    function set(want) { want = !!want && h.live(); held.clear(); if (want === on) return; on = want; if (!on) scale = 1; h.changed(on); }
    function reset() { pts.clear(); held.clear(); on = false; scale = 1; }
    // zoomed while the camera follows a ship: it goes on following, and scale keeps the choice
    function zoom(f, px, py) { const c = h.cam(), was = c.zoom, half = h.half(); C.zoom(c, C.hold(half, f, h.most ? h.most() : C.MOST), half, rect().height, on ? px : 0, on ? py : 0); scale *= c.zoom / was; if (h.wrap) h.wrap(c); }
    function down(e) { if (!h.live()) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); went = pts.size > 1 ? 1e9 : 0; }
    function move(e) {
      const p = pts.get(e.pointerId); if (!p || !h.live()) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (pts.size === 2) {
        const q = [...pts.values()].find(v => v !== p), far = (x, y) => Math.max(20, Math.hypot(x - q.x, y - q.y)), f = far(p.x, p.y) / far(e.clientX, e.clientY), [px, py] = from((e.clientX + q.x) / 2, (e.clientY + q.y) / 2);
        if (on) C.pan(h.cam(), dx / 2, dy / 2, h.half(), rect().height); zoom(f, px, py); p.x = e.clientX; p.y = e.clientY; return;
      }
      went = Math.max(went, Math.hypot(dx, dy)); if (!on && went < (e.pointerType === 'touch' ? 8 : 4)) return;       // so far it is a touch that chooses a ship
      set(true); C.pan(h.cam(), dx, dy, h.half(), rect().height); if (h.wrap) h.wrap(h.cam()); p.x = e.clientX; p.y = e.clientY;
    }
    function up(e) { if (!pts.delete(e.pointerId)) return; if (e.type === 'pointerup' && went < (e.pointerType === 'touch' ? 8 : 4) && h.live() && h.tap) h.tap(...from(e.clientX, e.clientY)); }
    // straight to a place of the map (a press on the radar)
    function jump(x, y) { if (!h.live()) return; set(true); const c = h.cam(); c.x = x; c.y = y; if (h.wrap) h.wrap(c); }
    // how much smaller than usual the plates and marks of the ships are drawn: as the picture, once it shows more than usual
    const shrink = () => (on || scale > 1 ? Math.min(1, Math.tan(1.25 * C.Q) / Math.tan(C.Q * h.cam().zoom)) : 1);
    function wheel(e) { if (h.live()) zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 33 : 1))) * .0025), ...from(e.clientX, e.clientY)); }
    // a key; true: it was one of these
    function key(e) {
      if (!h.live() || e.ctrlKey || e.metaKey || e.altKey) return false; if (e.code === 'KeyF') { if (!e.repeat) set(!on); return true; } if (NEAR[e.code]) { zoom(NEAR[e.code], 0, 0); return true; }
      if (!MOVE[e.code] || !on && e.code.startsWith('Arrow')) return false; if (!on) set(true); held.add(e.code); return true;
    }
    function step(dt) {                                        // the keys that are held: about one and a half half views a second
      if (on && !h.live()) { reset(); h.changed(false); } if (!on || !held.size) return; const c = h.cam(); let x = 0, y = 0; for (const k of held) { x += MOVE[k][0]; y += MOVE[k][1]; } const n = Math.hypot(x, y); if (!n) return;
      const v = 1.5 * h.half() * Math.min(.1, dt) / n; c.x += x * v; c.y += y * v; if (h.wrap) h.wrap(c);
    }
    document.addEventListener('keyup', e => held.delete(e.code), true); addEventListener('blur', () => { held.clear(); pts.clear(); });
    return { down, move, up, wheel, key, step, set, reset, jump, shrink, get on() { return on; }, get scale() { return scale; } };
  }
  const hint = () => (matchMedia('(pointer: coarse)').matches ? 'Free camera: drag to move, pinch to zoom' : 'Free camera: drag or W A S D to move, the wheel to zoom');
  return { create, hint };
})();
