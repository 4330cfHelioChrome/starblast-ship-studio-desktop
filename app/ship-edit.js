// Editing a ship as data: the list of parts, moving / turning / scaling them, the fields of the properties panel, and the exporters
// (modding code, OBJ, FBX). Nothing here touches the page, so it runs in Node for the tests.
// Units: ship data numbers are the editor's (model units = data * 0.01 * scale). A model vertex is [L, F, A] = (data y, data x, data z).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./model.js'));
  else root.ShipEdit = factory(() => root.ShipModel);
})(typeof self !== 'undefined' ? self : this, function (shipModel) {

const GROUPS = { bodies: 'body', wings: 'wing', tori: 'torus' };
const r2 = x => Math.round(x * 100) / 100;
const clone = o => JSON.parse(JSON.stringify(o));
// A copy for a working step that only touches the parts in `ids`: the rest of the ship is shared with the original, not copied (a big ship has a hundred parts).
function cloneFor(ship, ids) {
  const out = { ...ship };
  for (const g of ['bodies', 'wings', 'tori']) if (ship[g]) out[g] = { ...ship[g] };
  for (const id of ids) { if (!id) continue; const [g, k] = id.split('.'); if (out[g] && out[g][k] !== undefined) out[g][k] = clone(out[g][k]); }
  return out;
}

// ---------- the parts ----------
// A part id is "group.key", e.g. "bodies.main". The ship itself is the root of the workspace.
function parts(ship) {
  const out = [];
  for (const g of Object.keys(GROUPS)) for (const key of Object.keys((ship && ship[g]) || {})) {
    const p = ship[g][key] || {};
    out.push({ id: g + '.' + key, group: g, key, kind: GROUPS[g], laser: !!p.laser, propeller: !!p.propeller, mirrored: isMirrored(g, p), grp: typeof p.group === 'string' ? p.group : '', parent: typeof p.parent === 'string' && partOf(ship, p.parent) && p.parent !== g + '.' + key ? p.parent : '' });
  }
  return out;
}
// Starblast builds a body that sits off center (offset.x not 0), and every wing, twice: the part and its mirror image. `mirror: false` (this Studio's own
// key) turns that off, so the part is a single, free object. (The game itself ignores the key and still mirrors: see the export note.)
const isMirrored = (g, p) => g === 'wings' || (g === 'bodies' && p.mirror !== false && !!(p.offset && Number(p.offset.x) !== 0));
const canMirror = (g, p) => g === 'bodies';          // the game always mirrors a wing and cannot make a single one
const split = id => { const i = id.indexOf('.'); return [id.slice(0, i), id.slice(i + 1)]; };
const partOf = (ship, id) => { const [g, k] = split(id); return ship && ship[g] && ship[g][k]; };

// get / set / delete a value by a dotted path ("bodies.main.offset.x"); keys never contain dots here
function getIn(o, path) { for (const k of path.split('.')) { if (o == null) return undefined; o = o[k]; } return o; }
function setIn(o, path, v) {
  const ks = path.split('.'); let c = o;
  for (let i = 0; i < ks.length - 1; i++) { if (c[ks[i]] == null || typeof c[ks[i]] !== 'object') c[ks[i]] = {}; c = c[ks[i]]; }
  c[ks[ks.length - 1]] = v;
}
function delIn(o, path) {
  const ks = path.split('.'); let c = o;
  for (let i = 0; i < ks.length - 1; i++) { c = c && c[ks[i]]; if (c == null) return; }
  delete c[ks[ks.length - 1]];
}

// ---------- transforms ----------
// d is a move in model units along [L, F, A] (model units are data * 0.01 * scale). Returns true if something moved.
// A `vertical` body is stood on end (the model swaps its A and L): what its data call "length" (position.y, offset.y) runs UP, and what they call "height" (height,
// position.z, offset.z) runs ALONG the ship, backwards. Every move or scale in the 3D view, which works in model axes (along, sideways, up), maps through this.
const isVert = (g, p) => g === 'bodies' && !!(p && p.vertical);
function move(ship, id, d) {
  const p = partOf(ship, id); if (!p) return false;
  const k = 1 / (0.01 * (Number(ship.scale) || 1));
  const off = p.offset = Object.assign({ x: 0, y: 0, z: 0 }, p.offset);
  if (isVert(split(id)[0], p)) { off.z = r2((Number(off.z) || 0) - d[0] * k); off.y = r2((Number(off.y) || 0) + d[2] * k); }
  else { off.y = r2((Number(off.y) || 0) + d[0] * k); off.z = r2((Number(off.z) || 0) + d[2] * k); }
  addX(p, split(id)[0], d[1] * k);
  return true;
}
// Sideways placement. The game mirrors a body only when its offset.x is not 0, so a body on one side only is a body with offset.x = 0 whose
// sections (position.x) sit to that side. Moving such a body sideways therefore shifts its sections; a mirrored body moves its offset.
function shiftBodyX(p, X) {                                          // shift the sections by X sideways; the body's angle turns about its offset, so the shift is turned back by it
  const a = (Number(p.angle) || 0) * Math.PI / 180, r = Math.cos(a), v = Math.sin(a);
  p.position = p.position || {};
  const px = listOf(p.position.x), py = listOf(p.position.y), n = Math.max(px.length, py.length, 1);
  const r3 = x => Math.round(x * 1000) / 1000;
  p.position.x = Array.from({ length: n }, (_, i) => r3((Number(px[i < px.length ? i : px.length - 1]) || 0) + r * X));
  p.position.y = Array.from({ length: n }, (_, i) => r3((Number(py[i < py.length ? i : py.length - 1]) || 0) + v * X));
}
// What the Location X box shows and sets. A body on one side only (offset.x = 0) sits where its sections are (position.x), so its Location X is the
// middle of those; setting it shifts the sections. Everything else uses offset.x.
function singleBody(kind, p) { return kind === 'body' && !(Number(p.offset && p.offset.x) || 0); }
// Location of a `vertical` body: its data Y runs up and its data Z runs backwards along the ship, but the Location boxes show the axes you see in the 3D view (X sideways,
// Y along the ship, Z up), so they match G, X, Y, Z. Y is the data z turned round, Z is the data y.
const vertPath = (p, kind, path) => (kind === 'body' && p && p.vertical && (path === 'offset.y' || path === 'offset.z') ? (path === 'offset.y' ? 'offset.z' : 'offset.y') : null);
function fieldValue(p, kind, path) {
  const vp = vertPath(p, kind, path); if (vp) { const v = getIn(p, vp); return v === undefined ? undefined : (path === 'offset.y' ? r2(-Number(v)) : v); }
  if (path === 'offset.x' && p && singleBody(kind, p)) { const l = listOf(p.position && p.position.x).map(Number).filter(Number.isFinite); return l.length ? r2(l.reduce((a, b) => a + b, 0) / l.length) : 0; }
  return getIn(p, path);
}
function setField(p, kind, path, v) {
  const vp = vertPath(p, kind, path); if (vp) { if (v === undefined) delIn(p, vp); else setIn(p, vp, path === 'offset.y' ? r2(-Number(v)) : v); return; }
  if (path === 'offset.x' && p && singleBody(kind, p) && v !== undefined) {
    const d = Number(v) - Number(fieldValue(p, kind, path)); if (!d) return;
    const px = listOf(p.position && p.position.x), n = Math.max(px.length, listOf(p.position && p.position.y).length, 1);
    p.position = p.position || {}; p.position.x = Array.from({ length: n }, (_, i) => Math.round(((Number(px[i < px.length ? i : px.length - 1]) || 0) + d) * 1000) / 1000);
    return;
  }
  if (v === undefined) delIn(p, path); else setIn(p, path, v);
}
function addX(p, g, dx) {
  if (!dx) return;
  if (g === 'bodies' && !(Number(p.offset && p.offset.x) || 0)) { shiftBodyX(p, dx); return; }        // a single (not mirrored) body: shift its sections
  p.offset.x = r2((Number(p.offset.x) || 0) + dx);
}
// A body that sits off center is mirrored by the game. Bake the right half into a single body: offset.x becomes 0 and the sections take over the sideways place.
function bakeBody(p) {
  const X = Number(p.offset && p.offset.x) || 0; delete p.mirror;
  if (X) { shiftBodyX(p, X); p.offset.x = 0; }
}
// Older code (and the wings) may carry `mirror: false`; for bodies that is turned into the game's own way (above). Returns true if something changed.
function normalizeMirror(ship) {
  let n = 0;
  for (const k of Object.keys((ship && ship.bodies) || {})) { const b = ship.bodies[k]; if (b && b.mirror === false) { b.offset = Object.assign({ x: 0, y: 0, z: 0 }, b.offset); bakeBody(b); n++; } }
  return n > 0;
}
// turn about the vertical axis: a body's `angle`; a wing's `angle` list (its tilt, every segment); a ring has none
function rotate(ship, id, deg) {
  const p = partOf(ship, id); if (!p) return false;
  const [g] = split(id);
  if (g === 'bodies') { p.angle = r2((Number(p.angle) || 0) + deg); return true; }
  if (g === 'wings') { const a = Array.isArray(p.angle) ? p.angle : [Number(p.angle) || 0]; p.angle = a.map(x => r2((Number(x) || 0) + deg)); return true; }
  return false;
}
const mul = (a, f) => (Array.isArray(a) ? a.map(x => r2((Number(x) || 0) * f)) : typeof a === 'number' ? r2(a * f) : a);
// f: one factor for all sizes, or per axis { x, y, z } (x sideways, y along the ship, z up). A body's width follows x, its length (position.y) y, its height z.
const factors = f => (typeof f === 'number' ? { x: f, y: f, z: f } : { x: f.x === undefined ? 1 : f.x, y: f.y === undefined ? 1 : f.y, z: f.z === undefined ? 1 : f.z });
function scaleBy(ship, id, f) {
  const p = partOf(ship, id), F = p && factors(f); if (!p || !(F.x > 0 && F.y > 0 && F.z > 0)) return false;
  const [g] = split(id);
  if (g === 'bodies') {
    const V = !!p.vertical, FL = V ? F.z : F.y, FH = V ? F.y : F.z;                         // length (position.y) and height (height, position.z) follow the axis they run along
    p.width = mul(p.width, F.x); p.height = mul(p.height, FH);
    if (p.position) { if (p.position.x !== undefined) p.position.x = mul(p.position.x, F.x); if (p.position.y !== undefined) p.position.y = mul(p.position.y, FL); if (p.position.z !== undefined) p.position.z = mul(p.position.z, FH); }
  } else if (g === 'tori') {
    p.width = mul(p.width, F.y); p.height = mul(p.height, F.x);                 // a ring's width runs along the ship, its height across it
    if (p.radius !== undefined) p.radius = mul(p.radius, F.x);
    if (p.position) { if (p.position.x !== undefined) p.position.x = mul(p.position.x, F.x); if (p.position.y !== undefined) p.position.y = mul(p.position.y, F.y); }
  } else {
    p.length = mul(p.length, F.x); p.width = mul(p.width, F.y); p.position = mul(p.position, F.y);
    if (p.bump && typeof p.bump.size === 'number') p.bump.size = r2(p.bump.size * F.z);
  }
  return true;
}
// scale the distances between several parts about a centre c (data units), per axis: used when more than one part is scaled together
function scaleOffsets(ship, ids, c, f) {
  const F = factors(f);
  for (const id of ids) {
    const p = partOf(ship, id); if (!p) continue;
    const o = p.offset = Object.assign({ x: 0, y: 0, z: 0 }, p.offset);
    if (isVert(split(id)[0], p)) {                                                          // a vertical body: data y runs up, data z runs backwards along the ship
      o.x = r2(c.x + ((Number(o.x) || 0) - c.x) * F.x); o.y = r2(c.z + ((Number(o.y) || 0) - c.z) * F.z); o.z = r2(-c.y + ((Number(o.z) || 0) + c.y) * F.y); continue;
    }
    for (const a of ['x', 'y', 'z']) o[a] = r2(c[a] + ((Number(o[a]) || 0) - c[a]) * F[a]);
  }
}

// ---------- one section (one value of each list) ----------
// A body, wing or ring is described by lists with one entry per section; Alt+click in the 3D view picks one section, and only
// that entry of each list is shown and edited. Lists shorter than the index are padded with their last entry, as the game does.
const SECTION = {
  body: [['width', 'Width'], ['height', 'Height'], ['position.x', 'Pos X'], ['position.y', 'Pos Y'], ['position.z', 'Pos Z'], ['texture', 'Texture']],
  wing: [['width', 'Width'], ['position', 'Position'], ['length', 'Length'], ['angle', 'Angle'], ['texture', 'Texture']],
  torus: [['width', 'Width'], ['height', 'Height'], ['position.x', 'Pos X'], ['position.y', 'Pos Y'], ['texture', 'Texture']],
};
// The looks of a part, one value per segment: the texture, and what the ship editor has beside it since December 2026 (see `look` in model.js)
const LOOKS = ['livery', 'color', 'glow', 'zone'], SEGS = ['texture', ...LOOKS];
// the entry of a look for segment i; one value is for every segment, a short list repeats its last entry (null: nothing set)
const lookOf = (p, k, i) => shipModel().lookAt(p[k], i);
// sets a look on the segments `segs` of `n`; a part with the same value everywhere keeps one value, and one without any loses the key
function setLook(p, k, segs, v, n) {
  const a = Array.from({ length: Math.max(1, n) }, (_, i) => (segs.includes(i) ? v : lookOf(p, k, i))), none = k === 'livery' ? -1 : null, fix = a.map(x => (x === null || x === undefined || x === '' ? none : x));
  if (fix.every(x => x === none)) delete p[k]; else p[k] = fix.every(x => x === fix[0]) ? fix[0] : fix;
}
// how many segments a part has (the strips between its sections)
function segments(ship, id) {
  const p = partOf(ship, id), [g] = split(id), len = v => listOf(v).length; if (!p) return 0;
  if (g === 'bodies') return Math.max(0, Math.min(len(p.position && p.position.y), len(p.width), len(p.height)) - 1);
  if (g === 'wings') return Math.max(0, Math.min(len(p.length), len(p.width) - 1));
  return Array.isArray(p.segments) ? Math.max(0, p.segments.length - 1) : Math.max(0, Math.round(Number(p.segments) || 0));
}
const copyLooks = (from, to) => { for (const k of LOOKS) if (from[k] != null) to[k] = clone(from[k]); };
const listOf = v => (Array.isArray(v) ? v : v == null ? [] : [v]);
// fields that exist for this section (a wing has one fewer length / angle than widths: the last section has none)
function sectionFields(ship, id, i) {
  const p = partOf(ship, id); if (!p) return [];
  const kind = GROUPS[split(id)[0]];
  return SECTION[kind].filter(([k]) => { if (kind === 'wing' && (k === 'length' || k === 'angle')) return i < listOf(getIn(p, k)).length; return true; });
}
function getAt(o, path, i) { const a = listOf(getIn(o, path)); return a.length ? (a[i] !== undefined ? a[i] : a[a.length - 1]) : undefined; }
function setAt(o, path, i, v) {
  const a = listOf(getIn(o, path)).slice(), last = a.length ? a[a.length - 1] : 0;
  while (a.length <= i) a.push(last);
  a[i] = v; setIn(o, path, a);
}
// d = move in model units [L, F, A]; side = which half (-1: the mirrored left half, whose sideways axis is flipped)
function moveSection(ship, id, i, d, side) {
  const p = partOf(ship, id); if (!p) return false;
  const [g] = split(id), k = 1 / (0.01 * (Number(ship.scale) || 1)), add = (path, dv) => setAt(p, path, i, r2((Number(getAt(p, path, i)) || 0) + dv));
  if (g === 'bodies') { const V = !!p.vertical; add('position.y', (V ? d[2] : d[0]) * k); add('position.x', d[1] * k * (side || 1)); add('position.z', (V ? -d[0] : d[2]) * k); return true; }
  if (g === 'wings') { add('position', d[0] * k); return true; }
  return false;
}
// One point of one section of a body. The game stores a body as sections with a width, a height and a middle, so the point cannot leave its ring on its own:
// the ring is stretched towards the point and its middle follows, the opposite side stays where it is (exact for the left / right / top / bottom points).
// d = model units [L, F, A]; along the ship the whole section moves (a ring cannot be pulled apart lengthways).
function movePoint(ship, id, i, u, d, side) {
  const p = partOf(ship, id), [g] = split(id); if (!p || g !== 'bodies') return moveSection(ship, id, i, d, side);
  const k = 1 / (0.01 * (Number(ship.scale) || 1)), ss = p.section_segments;
  const n = typeof ss === 'number' ? ss : Array.isArray(ss) ? ss.length : 8;
  const ang = Array.isArray(ss) ? (Number(ss[u]) || 0) * Math.PI / 180 : u / n * 2 * Math.PI, s = ang + Math.PI / 2, a = Math.cos(s), b = Math.sin(s);
  const add = (path, dv) => setAt(p, path, i, r2((Number(getAt(p, path, i)) || 0) + dv));
  const V = !!p.vertical, dx = d[1] * k * (side || 1), dz = (V ? -d[0] : d[2]) * k;
  add('position.y', (V ? d[2] : d[0]) * k);
  if (Math.abs(a) > .2 && dx) { add('position.x', dx / 2); const w = Number(getAt(p, 'width', i)) || 0; setAt(p, 'width', i, r2(Math.max(.5, w + Math.sign(a) * dx / (2 * Math.abs(a))))); }
  if (Math.abs(b) > .2 && dz) { add('position.z', dz / 2); const h = Number(getAt(p, 'height', i)) || 0; setAt(p, 'height', i, r2(Math.max(.5, h + Math.sign(b) * dz / (2 * Math.abs(b))))); }
  return true;
}
function scaleSection(ship, id, i, f) {
  const p = partOf(ship, id), F = p && factors(f); if (!p || !(F.x > 0 && F.y > 0 && F.z > 0)) return false;
  const [g] = split(id), mulAt = (path, k) => { const v = getAt(p, path, i); if (typeof v === 'number') setAt(p, path, i, r2(v * k)); };
  if (g === 'tori') { mulAt('width', F.y); mulAt('height', F.x); }
  else { mulAt('width', g === 'wings' ? F.y : F.x); if (g !== 'wings') mulAt('height', p.vertical ? F.y : F.z); else if (i < listOf(p.length).length) mulAt('length', F.x); }
  return true;
}

// ---------- loop cut: new sections inside a segment ----------
// Between section `seg` and the next, add `n` new sections spaced evenly; every list of the part gets interpolated entries (like Ctrl+R in Blender). Bodies and wings.
function cutSegment(ship, id, seg, n) {
  const p = partOf(ship, id); if (!p) return false; const [g] = split(id); n = Math.max(1, Math.min(30, Math.round(n)));
  const lerp = (a, b, t) => r2(a + (b - a) * t);
  const grow = (path, valid) => {                                                    // a list with one entry per section: insert the in-between values after seg
    const a = listOf(getIn(p, path)).map(Number); if (a.length < seg + 2) return;
    const out = a.slice(0, seg + 1);
    for (let k = 1; k <= n; k++) out.push(lerp(a[seg], a[seg + 1], k / (n + 1)));
    setIn(p, path, out.concat(a.slice(seg + 1)));
  };
  const dup = (path) => {                                                            // a list with one entry per segment: the cut segment becomes n + 1 of the same kind
    const v = getIn(p, path); if (!Array.isArray(v) || v.length <= seg) return;
    setIn(p, path, v.slice(0, seg + 1).concat(Array(n).fill(v[seg]), v.slice(seg + 1)));
  };
  if (g === 'bodies') {
    if (listOf(p.position && p.position.y).length < seg + 2) return false;
    for (const k of ['position.x', 'position.y', 'position.z', 'width', 'height']) grow(k);
    SEGS.forEach(dup); return true;
  }
  if (g === 'wings') {
    if (listOf(p.width).length < seg + 2) return false;
    grow('width'); grow('position');
    const len = listOf(p.length).map(Number);                                      // the segment's length is shared out between the parts
    if (len.length > seg) { const part = r2(len[seg] / (n + 1)); setIn(p, 'length', len.slice(0, seg).concat(Array(n + 1).fill(part), len.slice(seg + 1))); }
    dup('angle'); SEGS.forEach(dup); return true;
  }
  return false;
}

// ---------- one section: delete it, or copy it (the copy sits on the same spot: move it afterwards) ----------
function sectionLists(p, g) {
  return g === 'bodies' ? { per: ['position.x', 'position.y', 'position.z', 'width', 'height'], seg: SEGS, n: listOf(p.position && p.position.y).length }
    : g === 'wings' ? { per: ['width', 'position'], seg: ['length', 'angle', ...SEGS], n: listOf(p.width).length } : null;
}
function removeSection(ship, id, i) {
  const p = partOf(ship, id), [g] = split(id), L = p && sectionLists(p, g); if (!L || L.n < 3 || i < 0 || i >= L.n) return false;
  for (const k of L.per) { const a = getIn(p, k); if (Array.isArray(a) && a.length > i) setIn(p, k, a.filter((_, j) => j !== i)); }
  for (const k of L.seg) { const a = getIn(p, k); if (Array.isArray(a) && a.length > 1) { const j = Math.min(i, a.length - 1); setIn(p, k, a.filter((_, q) => q !== j)); } }
  return true;
}
function dupSection(ship, id, i) {
  const p = partOf(ship, id), [g] = split(id), L = p && sectionLists(p, g); if (!L || i < 0 || i >= L.n) return false;
  for (const k of L.per) { const a = getIn(p, k); if (Array.isArray(a) && a.length > i) setIn(p, k, a.slice(0, i + 1).concat(a[i], a.slice(i + 1))); }
  for (const k of L.seg) { const a = getIn(p, k); if (Array.isArray(a) && a.length > i) setIn(p, k, a.slice(0, i + 1).concat(a[i], a.slice(i + 1))); }
  return true;
}
// copies the run of sections lo..hi as one block, put after the run (before it: the copy takes the place of the run and the run moves up)
function dupRun(ship, id, lo, hi, before) {
  const p = partOf(ship, id), [g] = split(id), L = p && sectionLists(p, g); if (!L || lo < 0 || hi >= L.n || lo > hi) return false;
  const at = before ? lo : hi + 1, ins = (a, ok) => ok(a) ? a.slice(0, at).concat(a.slice(lo, hi + 1), a.slice(at)) : a;
  for (const k of L.per) { const a = getIn(p, k); if (Array.isArray(a) && a.length > hi) setIn(p, k, ins(a, () => true)); }
  for (const k of L.seg) { const a = getIn(p, k); if (Array.isArray(a) && a.length > Math.min(hi, lo)) { const b = a.slice(); const part = b.slice(lo, hi + 1); setIn(p, k, b.slice(0, Math.min(at, b.length)).concat(part.length ? part : [b[b.length - 1]], b.slice(at))); } }
  return true;
}

// ---------- adding, copying, removing ----------
const DEFAULTS = {
  body: () => ({ section_segments: 12, offset: { x: 0, y: 0, z: 0 }, position: { x: [0, 0, 0, 0], y: [-50, -30, 30, 50], z: [0, 0, 0, 0] }, width: [0, 20, 20, 0], height: [0, 15, 15, 0], texture: [4] }),
  wing: () => ({ length: [40], width: [60, 30], angle: [-10], position: [0, 20], doubleside: true, offset: { x: 20, y: 0, z: 0 }, bump: { position: 0, size: 10 }, texture: [63] }),
  torus: () => ({ segments: 16, section_segments: 8, radius: 30, width: [6], height: [6], position: { x: [0], y: [0] }, offset: { x: 0, y: 0, z: 0 }, texture: [4] }),
};
function freeKey(ship, group, base) {
  const used = (ship && ship[group]) || {}; let k = base, n = 2;
  while (used[k] !== undefined) k = base + n++;
  return k;
}
function add(ship, kind) {
  const group = Object.keys(GROUPS).find(g => GROUPS[g] === kind); if (!group) return null;
  ship[group] = ship[group] || {};
  const key = freeKey(ship, group, kind); ship[group][key] = DEFAULTS[kind]();
  return group + '.' + key;
}
// basic shapes as bodies: cube, sphere, cylinder, plane (half-size 20 around the middle, ready for G / S / Edit mode)
function addPrimitive(ship, kind) {
  const R = 20, sq = [45, 135, 225, 315], cap = (w, h, seg) => ({ section_segments: seg, offset: { x: 0, y: 0, z: 0 }, position: { x: [0, 0, 0, 0], y: [-R, -R, R, R], z: [0, 0, 0, 0] }, width: [0, w, w, 0], height: [0, h, h, 0], texture: [4] });
  let b;
  if (kind === 'cube') b = cap(r2(R / Math.SQRT1_2), r2(R / Math.SQRT1_2), sq);
  else if (kind === 'plane') b = cap(r2(R / Math.SQRT1_2), .7, sq);
  else if (kind === 'cylinder') b = cap(R, R, 12);
  else if (kind === 'sphere') {
    const n = 8, t = k => k * Math.PI / n;
    b = { section_segments: 12, offset: { x: 0, y: 0, z: 0 }, position: { x: Array(n + 1).fill(0), y: Array.from({ length: n + 1 }, (_, k) => r2(-R * Math.cos(t(k)))), z: Array(n + 1).fill(0) },
      width: Array.from({ length: n + 1 }, (_, k) => r2(R * Math.sin(t(k)))), height: Array.from({ length: n + 1 }, (_, k) => r2(R * Math.sin(t(k)))), texture: [4] };
  } else return null;
  ship.bodies = ship.bodies || {}; const key = freeKey(ship, 'bodies', kind); ship.bodies[key] = b; return 'bodies.' + key;
}
function duplicate(ship, id, shift) {
  const p = partOf(ship, id); if (!p) return null;
  const [g, k] = split(id), key = freeKey(ship, g, k.replace(/\d+$/, '') + '_copy');
  const c = ship[g][key] = clone(p);
  if (shift) { c.offset = Object.assign({ x: 0, y: 0, z: 0 }, c.offset); c.offset.y = r2((Number(c.offset.y) || 0) + 10); }
  return g + '.' + key;
}
// the mirror image of a body as a body of its own (the game's left half: x flipped and turned the other way)
function mirrorBody(b) {
  const c = clone(b); c.mirror = false;
  c.offset = Object.assign({ x: 0, y: 0, z: 0 }, c.offset); c.offset.x = r2(-(Number(c.offset.x) || 0));
  if (c.angle) c.angle = r2(-c.angle);
  if (c.position && c.position.x !== undefined) c.position.x = listOf(c.position.x).map(v => r2(-(Number(v) || 0)));
  // the game's left half is the right half turned half a round about its own length (its sections are turned 180 degrees as well as flipped)
  const f = c.section_segments;
  if (Array.isArray(f)) c.section_segments = f.map(a => r2(a + 180));
  else if (typeof f === 'number' && f % 2) c.section_segments = Array.from({ length: f }, (_, u) => r2(u / f * 360 + 180));
  if (c.laser && c.laser.angle) c.laser.angle = r2(-c.laser.angle);
  return c;
}
// Separate: one part with its mirror image becomes two independent parts, KEY_R and KEY_L. Returns [rightId, leftId] or null.
function separate(ship, id) {
  const p = partOf(ship, id); if (!p) return null;
  const [g, k] = split(id); if (g === 'wings' || !isMirrored(g, p)) return null;          // a wing cannot be separated: the game mirrors every wing, whatever the code says
  const left = g === 'bodies' ? mirrorBody(p) : Object.assign(clone(p), { mirror: false, flip: true });
  if (g === 'wings') { left.offset = Object.assign({ x: 0, y: 0, z: 0 }, left.offset); left.offset.x = r2(-(Number(left.offset.x) || 0)); p.mirror = false; delete p.flip; }
  else { bakeBody(left); bakeBody(p); }                                   // bodies: two ordinary single bodies, as the game itself can show
  const out = {}; let lk = freeKey(ship, g, k + '_L');
  for (const key of Object.keys(ship[g])) { out[key] = ship[g][key]; if (key === k) out[lk] = left; }
  ship[g] = out; return [id, g + '.' + lk];
}
// Wing to body: the game cannot make a one-sided wing, but it can make a body, and a body turned 90 degrees lies sideways like a wing. Every ring of the wing becomes a
// section of the body: a flat diamond (leading edge, the bump on top and below, trailing edge), spaced along the span. The body replaces the wing (same key if free).
// A wing on the middle line (offset.x 0) gets offset.x 0.01, because the game only mirrors a body that sits off center. Returns the new ids [right, left] (a mirrored wing becomes two single bodies, KEY and KEY_L), or null.
// Why a wing cannot become bodies, or '' when it can.
function bodyBlock(ship, id) {
  const [g, k] = split(id), w = partOf(ship, id); if (g !== 'wings' || !w) return 'Select a wing.';
  const p = Math.min(listOf(w.length).length, listOf(w.width).length - 1, listOf(w.angle).length, listOf(w.position).length - 1);
  if (p < 1) return `${k} has fewer than two rings (its length, width, angle and position lists are too short): there is nothing to turn into a body. Add a segment first.`;
  return '';
}
function wingToBody(ship, id) {
  const [g, k] = split(id); const w = partOf(ship, id); if (g !== 'wings' || !w) return null;
  const len = listOf(w.length), wid = listOf(w.width), ang = listOf(w.angle), pos = listOf(w.position);
  const p = Math.min(len.length, wid.length - 1, ang.length, pos.length - 1); if (p < 1) return null;
  const bump = Object.assign({ size: 0, position: 0 }, w.bump), off = Object.assign({ x: 0, y: 0, z: 0 }, w.offset);
  const cosT = Math.max(-1, Math.min(1, -.02 * (Number(bump.position) || 0))), sT = Math.sqrt(1 - cosT * cosT) || 1e-6, aT = Math.acos(cosT) * 180 / Math.PI;
  const b = { section_segments: 4, position: { x: [], y: [], z: [] }, width: [], height: [], texture: [], angle: 90, offset: { x: Number(off.x) || 0.01, y: Number(off.y) || 0, z: Number(off.z) || 0 } };
  // section angle s (degrees) = segment + 90: leading edge s 0, top s aT, trailing edge s 180, bottom s 360 - aT
  b.section_segments = [-90, r2(aT - 90), 90, r2(270 - aT)];
  let v = 0, T = 0;
  for (let o = 0; o <= p; o++) {
    const wd = Number(wid[o]) || 0;
    b.position.x.push(r2(-(Number(pos[o]) || 0))); b.position.y.push(r2(v)); b.position.z.push(r2(T));
    b.width.push(r2(wd / 2)); b.height.push(o < p ? r2((Number(bump.size) || 0) * wd * .01 / sT) : 0);
    if (len[o] != null) { const a = (Number(ang[o]) || 0) * Math.PI / 180; v += (Number(len[o]) || 0) * Math.cos(a); T += (Number(len[o]) || 0) * Math.sin(a); }
  }
  b.texture = listOf(w.texture).length ? listOf(w.texture).slice() : [w.texture || 0];
  copyLooks(w, b);
  if (typeof w.group === 'string') b.group = w.group; if (typeof w.parent === 'string') b.parent = w.parent;
  ship.bodies = ship.bodies || {};
  const key = freeKey(ship, 'bodies', k); ship.bodies[key] = b;
  const out = {}; for (const kk of Object.keys(ship.wings)) if (kk !== k) out[kk] = ship.wings[kk]; ship.wings = out;
  for (const q of ['wings', 'bodies', 'tori']) for (const pk of Object.keys(ship[q] || {})) if (ship[q][pk] && ship[q][pk].parent === id) ship[q][pk].parent = 'bodies.' + key;
  const two = separate(ship, 'bodies.' + key);                                     // a mirrored wing becomes the pair KEY and KEY_L at once, two single bodies the game can show
  return two || ['bodies.' + key];
}
// Body to wing: the other way round. A body becomes a wing as if it lay sideways (angle 90; -90 is the left half of a pair; any other angle is turned to 90): its sections become the rings of the wing (the
// spacing along the body is the span, the height of a section the dihedral, width and position the chord). A wing is mirrored by the game, so the left twin (NAME_L) goes away.
// Returns { id } or { fail: the reason }.
// Why a body cannot become a wing, or '' when it can (the Properties panel shows this before anything is pressed).
function wingBlock(ship, id) {
  const [g, k] = split(id), b = partOf(ship, id); if (g !== 'bodies' || !b) return 'Select a body.';
  if (b.laser) return `${k} carries a cannon (laser): a wing cannot shoot. Move the cannon to another body first, or take it off this one.`;
  if (b.propeller) return `${k} carries a booster (propeller): a wing cannot. Switch the booster off on this body first.`;
  if (b.vertical) return `${k} is vertical (stood on end): a wing cannot be. Switch Vertical off first.`;
  const n = Math.min(listOf(b.position && b.position.x).length, listOf(b.position && b.position.y).length, listOf(b.width).length, listOf(b.height).length);
  if (n < 2) return `${k} has fewer than two sections: a wing needs at least two.`;
  return '';
}
function bodyToWing(ship, id) {
  const [g, k] = split(id); let b = partOf(ship, id); const why = wingBlock(ship, id); if (why) return { fail: why };
  const turn = (((Number(b.angle) || 0) % 360) + 360) % 360, near = (x, y) => Math.abs(x - y) < 1;
  const turned = !near(turn, 90) && !near(turn, 270);                                                    // a body along the ship is turned sideways: its length becomes the span
  const left = near(turn, 270);
  if (left) { b = mirrorBody(b); b.offset = Object.assign({ x: 0, y: 0, z: 0 }, b.offset); }                // the right-hand version of the left half
  const px = listOf(b.position && b.position.x), py = listOf(b.position && b.position.y), pz = listOf(b.position && b.position.z), W = listOf(b.width), H = listOf(b.height);
  const n = Math.min(px.length, py.length, W.length, H.length);
  const off = Object.assign({ x: 0, y: 0, z: 0 }, b.offset), z = i => Number(listOf(pz)[Math.min(i, pz.length - 1)]) || 0;
  const wing = { length: [], width: [], angle: [], position: [], offset: { x: r2((Number(off.x) || 0) + (Number(py[0]) || 0)), y: r2(Number(off.y) || 0), z: r2((Number(off.z) || 0) + z(0)) }, doubleside: true, bump: { position: 0, size: 0 }, texture: listOf(b.texture).length ? listOf(b.texture).slice() : [b.texture || 0] };
  const ss = b.section_segments;
  if (Array.isArray(ss) && ss.length === 4) { const c = Math.cos((Number(ss[1]) + 90) * Math.PI / 180); wing.bump.position = r2(-c / .02); }
  const sT = Math.sqrt(1 - Math.pow(.02 * wing.bump.position, 2)) || 1, sizes = [];
  for (let i = 0; i < n; i++) {
    wing.width.push(r2(2 * (Number(W[i]) || 0))); wing.position.push(r2(-(Number(px[i]) || 0)));
    if (i < n - 1) { const dS = (Number(py[i + 1]) || 0) - (Number(py[i]) || 0), dT = z(i + 1) - z(i); wing.length.push(r2(Math.hypot(dS, dT))); wing.angle.push(r2(Math.atan2(dT, dS) * 180 / Math.PI)); if (wing.width[i] > 0) sizes.push((Number(H[i]) || 0) * sT * 100 / wing.width[i]); }
  }
  sizes.sort((x, y) => x - y); wing.bump.size = r2(sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0);
  copyLooks(b, wing);
  if (typeof b.group === 'string') wing.group = b.group; if (typeof b.parent === 'string') wing.parent = b.parent;
  ship.wings = ship.wings || {};
  const base = left ? k.replace(/_L$/, '') : k, wk = freeKey(ship, 'wings', base); ship.wings[wk] = wing;
  const gone = new Set([k]); const mate = left ? base : k + '_L';                                            // the other half of the pair: the wing is mirrored by the game
  if (ship.bodies[mate] && mate !== k) { const o = ship.bodies[mate], ot = (((Number(o.angle) || 0) % 360) + 360) % 360; if ((left ? near(ot, 90) : near(ot, 270)) && listOf(o.width).length === listOf(b.width).length) gone.add(mate); }
  const bodies = {}; for (const bk of Object.keys(ship.bodies)) if (!gone.has(bk)) bodies[bk] = ship.bodies[bk]; ship.bodies = bodies;
  for (const q of ['wings', 'bodies', 'tori']) for (const pk of Object.keys(ship[q] || {})) if (ship[q][pk] && gone.has(split(ship[q][pk].parent || '.x')[1]) && String(ship[q][pk].parent).startsWith('bodies.')) ship[q][pk].parent = 'wings.' + wk;
  return { id: 'wings.' + wk, removed: [...gone], turned };
}
// mirror on / off for a part (off: a single free part)
const MIRROR_STEP = 0.01;                                                                      // the game only mirrors a body whose offset.x is not 0: a body on the middle line gets this tiny offset, so both halves lie on top of each other
function setMirror(ship, id, on) {
  const p = partOf(ship, id); if (!p) return false; const [g] = split(id); if (!canMirror(g, p)) return false;
  if (g === 'wings') { if (on) { delete p.mirror; delete p.flip; } else p.mirror = false; return true; }
  p.offset = Object.assign({ x: 0, y: 0, z: 0 }, p.offset);
  if (!on) { if (!isMirrored(g, p)) return false; bakeBody(p); return true; }                // off: only the right half stays, as a single body
  if (isMirrored(g, p)) return false;
  const xs = listOf(p.position && p.position.x).map(Number).filter(Number.isFinite), X = xs.length ? r2(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
  if (!X) { p.offset.x = MIRROR_STEP; return 'moved'; }                                      // on the middle line: a tiny offset.x (the game's condition for mirroring) keeps both halves where the body is, on top of each other
  shiftBodyX(p, -X); p.offset.x = X; return true;
}
// Array: `count` copies in all (the original included), each one moved by `off` (data units) from the one before. Returns the ids of the new parts.
function array(ship, ids, count, off) {
  const made = [];
  for (const id of ids) {
    const p = partOf(ship, id); if (!p) continue; const [g, k] = split(id);
    for (let i = 1; i < count; i++) {
      const key = freeKey(ship, g, k.replace(/_a\d+$/, '') + '_a' + i), c = clone(p);
      if (c.group) c.group = c.group + '_a' + i;
      c.offset = Object.assign({ x: 0, y: 0, z: 0 }, c.offset);
      for (const a of ['y', 'z']) c.offset[a] = r2((Number(c.offset[a]) || 0) + i * (Number(off[a]) || 0));
      addX(c, g, i * (Number(off.x) || 0));
      ship[g][key] = c; made.push(g + '.' + key);
    }
  }
  return made;
}
// ---------- parent and children: a part that follows another (this Studio's own `parent` key holding the parent's id; the game ignores it) ----------
const parentOf = (ship, id) => { const p = partOf(ship, id), q = p && typeof p.parent === 'string' ? p.parent : ''; return q && q !== id && partOf(ship, q) ? q : ''; };
const childrenOf = (ship, id) => parts(ship).filter(p => p.parent === id).map(p => p.id);
function descendants(ship, id) {
  const out = [], seen = new Set([id]), todo = [id];
  while (todo.length) for (const c of childrenOf(ship, todo.pop())) if (!seen.has(c)) { seen.add(c); out.push(c); todo.push(c); }
  return out;
}
// the parts together with everything that follows them
function withDescendants(ship, ids) { const out = new Set(); for (const i of ids) { if (!partOf(ship, i)) continue; out.add(i); descendants(ship, i).forEach(d => out.add(d)); } return [...out]; }
// make `parent` the parent of each id (not of itself, and never of one of its own ancestors: that would be a loop); returns how many were set
function setParent(ship, ids, parent) {
  if (!partOf(ship, parent)) return 0; let n = 0;
  for (const i of ids) { if (i === parent || !partOf(ship, i) || descendants(ship, i).includes(parent)) continue; partOf(ship, i).parent = parent; n++; }
  return n;
}
function clearParent(ship, ids) { let n = 0; for (const i of ids) { const p = partOf(ship, i); if (p && p.parent !== undefined) { delete p.parent; n++; } } return n; }
// turn the positions of several parts about a centre c (data units) by deg degrees, the way a body's own angle turns (mirrored parts keep their place)
function rotateOffsets(ship, ids, c, deg) {
  const a = deg * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
  for (const id of ids) {
    const p = partOf(ship, id); if (!p || isMirrored(split(id)[0], p)) continue;
    const o = p.offset = Object.assign({ x: 0, y: 0, z: 0 }, p.offset), V = isVert(split(id)[0], p), F = (Number(o.x) || 0) - c.x, L = (V ? -(Number(o.z) || 0) : Number(o.y) || 0) - c.y;
    const nl = c.y + cs * L - sn * F; o.x = r2(c.x + cs * F + sn * L); if (V) o.z = r2(-nl); else o.y = r2(nl);
  }
}

// ---------- groups: parts that belong together (this Studio's own `group` key; the game ignores it) ----------
const cleanName = n => String(n).trim().replace(/[^\w$ -]/g, '_').slice(0, 40);
function groupNames(ship) { return [...new Set(parts(ship).map(p => p.grp).filter(Boolean))]; }
function freeGroup(ship, base) { const used = new Set(groupNames(ship)); let k = base, n = 2; while (used.has(k)) k = base + n++; return k; }
function group(ship, ids, name) {
  const list = ids.filter(i => partOf(ship, i)); if (list.length < 2) return null;
  const g = name ? cleanName(name) : freeGroup(ship, 'group');
  for (const i of list) partOf(ship, i).group = g;
  return g;
}
function ungroup(ship, ids) { let n = 0; for (const i of ids) { const p = partOf(ship, i); if (p && p.group !== undefined) { delete p.group; n++; } } return n; }
function renameGroup(ship, from, to) {
  to = cleanName(to); if (!to || to === from || groupNames(ship).includes(to)) return null;
  for (const p of parts(ship)) if (p.grp === from) partOf(ship, p.id).group = to;
  return to;
}
const members = (ship, name) => parts(ship).filter(p => p.grp === name).map(p => p.id);
// the ids to act on when `ids` are picked: every member of the group of each one
function expand(ship, ids) { const out = new Set(); for (const i of ids) { const p = partOf(ship, i); if (!p) continue; if (p.group) members(ship, p.group).forEach(m => out.add(m)); else out.add(i); } return [...out]; }

function remove(ship, id) {
  const [g, k] = split(id); if (!ship[g] || ship[g][k] === undefined) return false;
  delete ship[g][k]; if (!Object.keys(ship[g]).length) delete ship[g];
  for (const q of parts(ship)) if (partOf(ship, q.id).parent === id) delete partOf(ship, q.id).parent;                // the children of a deleted part become free parts
  return true;
}
// Join (Ctrl+J): bodies with the same number of sides become one body: their sections follow each other, front to back by where they start. Everything is
// written into the first one (offsets are folded into the section positions). Returns { id, msg } or { fail }.
function joinBodies(ship, ids) {
  const bs = ids.filter(i => split(i)[0] === 'bodies' && partOf(ship, i));
  if (bs.length < 2) return { fail: 'Select two or more bodies to join them (wings and rings cannot be joined: Group them instead, Ctrl+G).' };
  const info = bs.map(id => {
    const p = partOf(ship, id), px = listOf(p.position && p.position.x).map(Number), py = listOf(p.position && p.position.y).map(Number), pz = listOf(p.position && p.position.z).map(Number);
    const W = listOf(p.width).map(Number), H = listOf(p.height).map(Number), n = Math.min(px.length || 1e9, py.length, W.length, H.length), o = Object.assign({ x: 0, y: 0, z: 0 }, p.offset);
    return { id, p, px, py, pz, W, H, n, o: { x: Number(o.x) || 0, y: Number(o.y) || 0, z: Number(o.z) || 0 } };
  });
  for (const b of info) {
    if (isMirrored('bodies', b.p)) return { fail: `${split(b.id)[1]} is mirrored by the game: use Separate mirror (P) first.` };
    if (!(b.n >= 2) || !isFinite(b.n)) return { fail: `${split(b.id)[1]} has no sections to join.` };
  }
  const ref = info[0].p, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const b of info.slice(1)) {
    if (!same(b.p.section_segments, ref.section_segments)) return { fail: `${split(b.id)[1]} has a different number of sides (Sides): the bodies must match.` };
    if ((Number(b.p.angle) || 0) !== (Number(ref.angle) || 0) || !!b.p.vertical !== !!ref.vertical) return { fail: `${split(b.id)[1]} is turned differently (angle / vertical).` };
    if (b.p.laser || b.p.propeller) return { fail: `${split(b.id)[1]} has a cannon or booster: it would be lost. Remove it first, or join the other way round.` };
  }
  info.sort((a, b) => (a.py[0] + a.o.y) - (b.py[0] + b.o.y));
  const first = info[0], X = [], Y = [], Z = [], W = [], H = [], T = []; let warn = false;
  const texOf = (b, nseg) => { const t = b.p.texture, a = t == null ? [4] : Array.isArray(t) ? t : [t]; return Array.from({ length: nseg }, (_, i) => (a[i] !== undefined ? a[i] : a[a.length - 1])); };
  info.forEach((b, j) => {
    const dx = b.o.x - first.o.x, dy = b.o.y - first.o.y, dz = b.o.z - first.o.z;
    if (j > 0) { const lastW = W[W.length - 1], lastH = H[H.length - 1]; if (lastW > 0 || lastH > 0 || b.W[0] > 0 || b.H[0] > 0) warn = true; T.push(T.length ? T[T.length - 1] : 4); }
    for (let i = 0; i < b.n; i++) { X.push(r2((b.px[i] !== undefined ? b.px[i] : 0) + dx)); Y.push(r2(b.py[i] + dy)); Z.push(r2((b.pz[i] !== undefined ? b.pz[i] : b.pz.length ? b.pz[b.pz.length - 1] : 0) + dz)); W.push(b.W[i]); H.push(b.H[i]); }
    T.push(...texOf(b, b.n - 1));
  });
  const looks = {}; for (const k of LOOKS) {                                                                // the looks follow their segments; the band that joins two bodies takes the look before it, like its texture
    if (!info.some(b => b.p[k] != null)) continue; const a = looks[k] = [];
    info.forEach((b, j) => { if (j > 0) a.push(a[a.length - 1]); for (let i = 0; i < b.n - 1; i++) { const v = lookOf(b.p, k, i); a.push(v === null && k === 'livery' ? -1 : v); } });
  }
  const p = first.p; Object.assign(p, looks); p.position = { x: X, y: Y, z: Z }; p.width = W; p.height = H; p.texture = T;
  for (const b of info.slice(1)) remove(ship, b.id);
  return { id: first.id, msg: `Joined ${info.length} bodies into ${split(first.id)[1]}${warn ? '. Where the ends are not closed (width 0) a connecting band appears.' : '.'}` };
}
// Fill (F): close an open end of a body with a flat cap: a new section of width and height 0 on the same spot. Returns 'start' | 'end' | false.
function capSection(ship, id, i) {
  const p = partOf(ship, id), [g] = split(id); if (!p || g !== 'bodies') return false;
  const L = sectionLists(p, g); if (i !== 0 && i !== L.n - 1) return false; const end = i !== 0;
  if (!(Number(getAt(p, 'width', i)) > 0 || Number(getAt(p, 'height', i)) > 0)) return false;                    // already closed
  for (const k of L.per) {
    const a = getIn(p, k); if (!Array.isArray(a) || a.length <= i) continue; const z = k === 'width' || k === 'height' ? 0 : a[i];
    setIn(p, k, end ? a.concat(z) : [z].concat(a));
  }
  for (const k of L.seg) { const a = getIn(p, k); if (Array.isArray(a) && a.length) setIn(p, k, end ? a.concat(a[a.length - 1]) : [a[0]].concat(a)); }
  return end ? 'end' : 'start';
}
// Merge at center (M): the sections come together in one point (their middle), their width and height 0.
function mergeSections(ship, id, list) {
  const p = partOf(ship, id), [g] = split(id); if (!p || g !== 'bodies' || !list.length) return false;
  const get = (k, i) => Number(getAt(p, k, i)) || 0, mid = k => r2(list.reduce((t, i) => t + get(k, i), 0) / list.length);
  const x = mid('position.x'), y = mid('position.y'), z = mid('position.z');
  for (const i of list) { setAt(p, 'position.x', i, x); setAt(p, 'position.y', i, y); setAt(p, 'position.z', i, z); setAt(p, 'width', i, 0); setAt(p, 'height', i, 0); }
  return true;
}
// Bevel: the section i (not an end one) is replaced by two, one `t` of the way towards the section before it and one towards the section after it
// (t = 0.5 would meet in the middle), which cuts the corner of the profile like Blender's bevel. Bodies only.
function bevelSection(ship, id, i, t) {
  const p = partOf(ship, id), [g] = split(id); if (!p || g !== 'bodies') return false;
  const L = sectionLists(p, g); if (i < 1 || i >= L.n - 1) return false; t = Math.max(0.02, Math.min(0.5, Number(t) || 0.3));
  for (const k of L.per) { const a = getIn(p, k); if (!Array.isArray(a) || a.length <= i + 1) continue; setIn(p, k, a.slice(0, i).concat(r2(a[i] + (a[i - 1] - a[i]) * t), r2(a[i] + (a[i + 1] - a[i]) * t), a.slice(i + 1))); }
  for (const k of L.seg) { const a = getIn(p, k); if (Array.isArray(a) && a.length > i) setIn(p, k, a.slice(0, i).concat(a[i], a.slice(i))); }
  return true;
}

// Things that are likely to go wrong in the game. [{ id (a part, or ''), level: 'error' | 'warn', msg }]
function validate(ship) {
  const out = [], add = (id, level, msg) => out.push({ id: id || '', level, msg });
  if (!ship || typeof ship !== 'object') return [{ id: '', level: 'error', msg: 'There is no ship.' }];
  const P = parts(ship); if (!P.length) add('', 'error', 'The ship has no parts.');
  if (P.length > 150) add('', 'warn', `The ship has ${P.length} parts: very many parts make it heavy to draw.`);
  const hasGun = P.some(q => { const p = partOf(ship, q.id); return p && p.laser; }) || (Array.isArray(ship.lasers) && ship.lasers.length > 0);
  if (!hasGun && !hasDash(ship)) add('', 'warn', 'No part has a cannon (laser): the ship cannot shoot. (A ramming ship has a dash: set Attack to Ramming in Basics.)');
  if (!(Number(ship.size) > 0)) add('', 'warn', 'The ship has no size.');
  if (hasDash(ship)) {
    const ends = v => (Array.isArray(v) ? [v[0], v[v.length - 1]] : [v, v]).map(Number), need = ends(ship.specs.ship.dash.initial_energy), have = ends((ship.specs.generator || {}).capacity);
    if (need.some((n, i) => n > have[i])) add('', 'warn', 'The dash needs more energy to start (Initial energy) than the ship can hold (Energy): it can never dash.');
  }
  if (!(Number(ship.mass) > 0) && !(ship.specs && ship.specs.ship && ship.specs.ship.mass)) add('', 'warn', 'The ship has no mass.');
  for (const q of P) {
    const p = partOf(ship, q.id), [g, k] = split(q.id), name = k;
    if (g === 'wings' && p.mirror === false) add(q.id, 'warn', `Wing ${name} has "mirror": false. The game ignores it and builds the wing on both sides, as the preview now does. For a one-sided shape use a body.`);
    if (g === 'bodies') {
      const py = listOf(p.position && p.position.y), W = listOf(p.width), H = listOf(p.height), px = listOf(p.position && p.position.x);
      if (Math.min(py.length, W.length, H.length) < 2) add(q.id, 'error', `${name}: a body needs at least two sections (Pos Y, Width and Height lists).`);
      else if (new Set([py.length, W.length, H.length]).size > 1) add(q.id, 'warn', `${name}: Pos Y, Width and Height have different lengths (${py.length}, ${W.length}, ${H.length}): the shortest one counts.`);
      if (px.length && px.length < Math.min(py.length, W.length, H.length)) add(q.id, 'warn', `${name}: Pos X is shorter than the other lists.`);
      const ss = p.section_segments; if ((typeof ss === 'number' && ss < 3) || (Array.isArray(ss) && ss.length < 3)) add(q.id, 'error', `${name}: Sides must be at least 3.`);
      if ([...W, ...H].some(v => Number(v) < 0)) add(q.id, 'warn', `${name}: a negative width or height turns the surface inside out.`);
      if (W.length && W.every(v => !Number(v)) ) add(q.id, 'warn', `${name}: every width is 0: nothing can be seen.`);
    } else if (g === 'wings') {
      if (listOf(p.width).length < 2 || listOf(p.length).length < 1) add(q.id, 'error', `${name}: a wing needs two widths and one length.`);
    } else if (g === 'tori') {
      if (!(Number(p.radius) > 0)) add(q.id, 'warn', `${name}: the radius is 0 or less.`);
    }
    for (const t of listOf(p.texture)) if (!((Number(t) >= 0 && Number(t) < 64) || Math.floor(Number(t)) === 111)) { add(q.id, 'warn', `${name}: texture ${t} does not exist (0 to 63).`); break; }
    const M = shipModel(), nseg = segments(ship, q.id), vals = k => (Array.isArray(p[k]) ? p[k] : p[k] == null ? [] : [p[k]]);
    for (const k of ['color', 'glow']) for (const v of vals(k)) if (v !== null && !M.rgb(v)) { add(q.id, 'warn', `${name}: ${k} ${v} is not a color (write '#ff8800', '#f80' or 0xff8800).`); break; }
    for (const v of vals('zone')) if (v !== null && !M.ZONES.includes(v)) { add(q.id, 'warn', `${name}: zone ${v} does not exist (hull, trim, accent, glass, metal, gun, nozzle).`); break; }
    for (const v of vals('livery')) if (v !== null && !(Number.isInteger(v) && (v >= -1 && v <= 23 || v >= 36 && v <= 57))) { add(q.id, 'warn', `${name}: livery ${v} does not exist (0 to 23 and 36 to 57; -1 keeps the texture).`); break; }
    if (vals('glow').some(v => v !== null)) {                                            // a glow without any light to colour
      let lit = false; for (let i = 0; i < Math.min(nseg, 200); i++) { const lv = lookOf(p, 'livery', i); if (M.rgb(lookOf(p, 'glow', i)) && !M.rgb(lookOf(p, 'color', i)) && (lv !== null && lv >= 0 ? [10, 11, 16, 21, 36, 37, 38, 39, 55] : [10, 11, 16, 17, 18]).includes(Math.floor(lv !== null && lv >= 0 ? lv : M.texAt(p.texture, i)))) lit = true; }
      if (!lit && nseg) add(q.id, 'warn', `${name}: glow has no lights to color (textures 10, 11, 16, 17, 18 and liveries 10, 11, 16, 21, 36 to 39, 55 have lights).`);
    }
    const par = p.parent; if (typeof par === 'string' && par && !partOf(ship, par)) add(q.id, 'warn', `${name}: its parent ${par} does not exist.`);
  }
  return out;
}
function rename(ship, id, name) {
  const [g, k] = split(id); name = String(name).trim().replace(/[^\w$]/g, '_');
  if (!name || name === k || !ship[g] || ship[g][k] === undefined || ship[g][name] !== undefined) return null;
  const out = {}; for (const key of Object.keys(ship[g])) out[key === k ? name : key] = ship[g][key];   // keeps the order
  ship[g] = out;
  const nid = g + '.' + name; for (const q of parts(ship)) if (partOf(ship, q.id).parent === id) partOf(ship, q.id).parent = nid;       // children follow the new name
  return nid;
}

// ---------- the fields of the properties panel ----------
// t: num = one number, arr = list of numbers, na = a number or a list (a plain number when there is one value), int, bool, text
const XYZ = (p, t) => ['x', 'y', 'z'].map(a => ({ k: p + '.' + a, l: a.toUpperCase(), t }));
const FIELDS = {
  body: [
    { h: 'Location', f: XYZ('offset', 'num') },
    { h: 'Rotation', f: [{ k: 'angle', l: 'Angle', t: 'num', u: '°' }] },
    { h: 'Shape', f: [{ k: 'section_segments', l: 'Sides', t: 'na' }, { k: 'width', l: 'Width', t: 'arr', wide: 1 }, { k: 'height', l: 'Height', t: 'arr', wide: 1 },
      { k: 'position.x', l: 'Pos X', t: 'arr', wide: 1 }, { k: 'position.y', l: 'Pos Y', t: 'arr', wide: 1 }, { k: 'position.z', l: 'Pos Z', t: 'arr', wide: 1 },
      { k: 'texture', l: 'Texture', t: 'na', wide: 1 }, { k: 'vertical', l: 'Vertical', t: 'bool' }] },
    { h: 'Look', looks: true, f: [{ k: 'livery', l: 'Livery', t: 'na', wide: 1 }] },
    { h: 'Booster', f: [{ k: 'propeller', l: 'Propeller', t: 'bool' }] },
    { h: 'Cannon', toggle: 'laser', f: [{ k: 'laser.damage', l: 'Damage', t: 'pair' }, { k: 'laser.rate', l: 'Rate', t: 'num' }, { k: 'laser.type', l: 'Type', t: 'int' },
      { k: 'laser.speed', l: 'Speed', t: 'pair' }, { k: 'laser.number', l: 'Number', t: 'int' }, { k: 'laser.error', l: 'Error', t: 'num' },
      { k: 'laser.angle', l: 'Angle', t: 'num', u: '°' }, { k: 'laser.recoil', l: 'Recoil', t: 'num' }] },
  ],
  wing: [
    { h: 'Location', f: XYZ('offset', 'num') },
    { h: 'Shape', f: [{ k: 'length', l: 'Length', t: 'arr', wide: 1 }, { k: 'width', l: 'Width', t: 'arr', wide: 1 }, { k: 'angle', l: 'Angle', t: 'arr', wide: 1 },
      { k: 'position', l: 'Position', t: 'arr', wide: 1 }, { k: 'doubleside', l: 'Double side', t: 'bool' }, { k: 'texture', l: 'Texture', t: 'na', wide: 1 }] },
    { h: 'Look', looks: true, f: [{ k: 'livery', l: 'Livery', t: 'na', wide: 1 }] },
    { h: 'Bump', f: [{ k: 'bump.position', l: 'Position', t: 'num' }, { k: 'bump.size', l: 'Size', t: 'num' }] },
  ],
  torus: [
    { h: 'Location', f: XYZ('offset', 'num') },
    { h: 'Shape', f: [{ k: 'segments', l: 'Steps', t: 'na' }, { k: 'section_segments', l: 'Sides', t: 'na' }, { k: 'radius', l: 'Radius', t: 'num' },
      { k: 'width', l: 'Width', t: 'arr', wide: 1 }, { k: 'height', l: 'Height', t: 'arr', wide: 1 }, { k: 'position.x', l: 'Pos X', t: 'arr', wide: 1 },
      { k: 'position.y', l: 'Pos Y', t: 'arr', wide: 1 }, { k: 'texture', l: 'Texture', t: 'na', wide: 1 }] },
    { h: 'Look', looks: true, f: [{ k: 'livery', l: 'Livery', t: 'na', wide: 1 }] },
  ],
  ship: [
    { h: 'Ship', f: [{ k: 'name', l: 'Name', t: 'text', wide: 1 }, { k: 'level', l: 'Tier', t: 'int' }, { k: 'model', l: 'Model', t: 'int' }, { k: 'size', l: 'Size', t: 'num' }, { k: 'scale', l: 'Scale', t: 'num' }] },
    { h: 'Shield', f: [{ k: 'specs.shield.capacity', l: 'Capacity', t: 'arr' }, { k: 'specs.shield.reload', l: 'Reload', t: 'arr' }] },
    { h: 'Generator', f: [{ k: 'specs.generator.capacity', l: 'Capacity', t: 'arr' }, { k: 'specs.generator.reload', l: 'Reload', t: 'arr' }] },
    { h: 'Movement', f: [{ k: 'specs.ship.mass', l: 'Mass', t: 'num' }, { k: 'specs.ship.speed', l: 'Speed', t: 'arr' }, { k: 'specs.ship.rotation', l: 'Turning', t: 'arr' }, { k: 'specs.ship.acceleration', l: 'Accel', t: 'arr' }] },
  ],
};
// Upgrades: most numbers are a pair [no upgrade, full upgrade]. These are the ship's stats, in the order the Index shows them.
const BASICS = [{ k: 'name', l: 'Name', t: 'text', wide: 1 }, { k: 'level', l: 'Tier', t: 'int' }, { k: 'model', l: 'Model', t: 'int' }, { k: 'size', l: 'Size', t: 'num' }, { k: 'scale', l: 'Scale', t: 'num' }, { k: 'specs.ship.mass', l: 'Mass', t: 'num' }];
// The dash of a ramming ship, as the Barracuda's code has it: specs.ship.dash { rate, burst_speed, speed, acceleration, initial_energy, energy } (the lists are [no upgrade, full upgrade])
const DASH_DEFAULT = () => ({ rate: 2, burst_speed: [160, 200], speed: [120, 150], acceleration: [70, 70], initial_energy: [50, 75], energy: [20, 30] });
const DASH = [['specs.ship.dash.burst_speed', 'Burst speed'], ['specs.ship.dash.speed', 'Dash speed'], ['specs.ship.dash.acceleration', 'Dash acceleration'], ['specs.ship.dash.initial_energy', 'Initial energy'], ['specs.ship.dash.energy', 'Energy per dash']];
const hasDash = ship => !!(ship && ship.specs && ship.specs.ship && ship.specs.ship.dash && typeof ship.specs.ship.dash === 'object');
const STATS = [['specs.shield.capacity', 'Shield'], ['specs.shield.reload', 'Shield regen'], ['specs.generator.capacity', 'Energy'], ['specs.generator.reload', 'Energy regen'],
  ['specs.ship.speed', 'Speed'], ['specs.ship.rotation', 'Turning'], ['specs.ship.acceleration', 'Accel']];
// [no upgrade, full upgrade] of a value that may be a number or a list (first and last entry)
function pairOf(v) { const a = Array.isArray(v) ? v.filter(Number.isFinite) : Number.isFinite(v) ? [v] : []; return a.length ? [a[0], a[a.length - 1]] : [undefined, undefined]; }
// damage of one volley of every cannon, and damage per second, for no upgrade and for full upgrades (guns as ShipModel.build lists them)
function weaponStats(guns) {
  if (!guns || !guns.length) return null;
  let damage = [0, 0], dps = [0, 0];
  for (const g of guns) { const n = g.number || 1, r = g.rate || 1; damage = damage.map((x, i) => x + g.damage[i] * n); dps = dps.map((x, i) => x + g.damage[i] * n * r); }
  const rd = x => Math.round(x * 10) / 10;
  return { guns: guns.length, damage: damage.map(rd), dps: dps.map(rd) };
}
const DEFAULT_LASER = { damage: [6, 8], rate: 3, type: 1, speed: [140, 170], number: 1, error: 0 };

// A small calculator for the number boxes: + - * / % ^ ( ) and decimals ("20 + 60 * 2" is 140). Returns NaN for anything else (nothing is ever run as code).
function evalExpr(text) {
  const src = String(text).replace(/,/g, '.').replace(/\s+/g, ''); if (!src) return NaN;
  let i = 0;
  const peek = () => src[i];
  function num() {
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i)); if (!m) return NaN; i += m[0].length; return parseFloat(m[0]);
  }
  function atom() {
    if (peek() === '(') { i++; const v = sum(); if (peek() !== ')') return NaN; i++; return v; }
    if (peek() === '-') { i++; return -atom(); } if (peek() === '+') { i++; return atom(); }
    if (/^pi/i.test(src.slice(i, i + 2))) { i += 2; return Math.PI; }
    return num();
  }
  function pow() { let v = atom(); while (peek() === '^') { i++; v = Math.pow(v, atom()); } return v; }
  function prod() { let v = pow(); while (peek() === '*' || peek() === '/' || peek() === '%') { const o = src[i++], r = pow(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; }
  function sum() { let v = prod(); while (peek() === '+' || peek() === '-') { const o = src[i++], r = prod(); v = o === '+' ? v + r : v - r; } return v; }
  const v = sum(); return i === src.length && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : NaN;
}
const hasMath = t => /[*/%^()]|[0-9.)]\s*[+-]\s*[0-9.(]|^\s*[+-]?\s*\(/i.test(t) || /pi/i.test(t);
// text in a field -> value; undefined means "remove the key". Throws Error for text that is not a number / list.
function parseField(t, text) {
  text = String(text).trim();
  if (t === 'bool') return text === 'true';
  if (t === 'text') return text || undefined;
  if (!text) return undefined;
  const body = text.replace(/^\[|\]$/g, '');
  // with a calculation in it ("20 + 60 * 2, 5 * 3") the entries are split at commas or semicolons only; plain lists may also use spaces
  const nums = (hasMath(body) ? body.split(/;|,(?![^()]*\))/).map(x => x.trim()).filter(Boolean).map(evalExpr) : body.split(/[\s,;]+/).filter(Boolean).map(Number));
  if (!nums.length || nums.some(n => !Number.isFinite(n))) throw new Error('Numbers or a calculation like 20 + 60 * 2 (commas make a list)');
  if (t === 'num') { if (nums.length !== 1) throw new Error('One number'); return nums[0]; }
  if (t === 'int') { if (nums.length !== 1) throw new Error('One number'); return Math.round(nums[0]); }
  if (t === 'arr') return nums;
  const listy = hasMath(body) ? /;|,(?![^()]*\))/.test(body) : /[,;\s]/.test(body.trim());
  return nums.length === 1 && !listy ? nums[0] : nums;
}
function fmtField(t, v) {
  if (v === undefined || v === null) return t === 'bool' ? 'false' : '';
  if (t === 'bool') return String(!!v);
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

// ---------- exporters ----------
function fileName(ship, ext) { return (String(ship && ship.name || 'ship').replace(/[^\w.-]+/g, '_') || 'ship') + ext; }

// What the game itself needs beside the drawing of a ship, and what the "Mod Export" of the ship editor adds: the `typespec`. A ship without it is left out of a game.
// shape: how far the ship reaches in 50 directions (0 = ahead), lasers: the cannons where they really are; both in the units of the game's map. The rules are those of the editor's
// compiler, written anew here (December 2026).
function typespec(ship, model) {
  model = model || shipModel().build(ship);
  const three = x => Math.round(x * 1000) / 1000, num = (x, d = 0) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : d), two = x => (Array.isArray(x) ? (x.length > 1 ? x.slice(0, 2) : [x[0], x[0]]) : [num(x), num(x)]);
  const N = 50, shape = new Array(N).fill(0), V = model.vertices;
  const point = (x, y) => { const i = Math.round((Math.atan2(y, -x) / (2 * Math.PI) + 1) * N) % N; shape[i] = Math.max(shape[i], Math.hypot(x, y)); };
  for (const f of model.faces) for (let e = 0; e < 3; e++) { const a = V[f.i[e]], b = V[f.i[(e + 1) % 3]]; for (let k = 0; k < 100; k++) { const t = k / 100; point(a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t)); } }
  const size = num(ship.size, 1), k = .02 * size, lasers = [];
  const gun = (x, y, z, angle, l, spread) => lasers.push({ x: three(x * k), y: three(y * k), z: three(z * k), angle: three(angle), damage: two(l.damage), rate: num(l.rate, 1), type: num(l.type, 1), speed: two(l.speed), number: num(l.number, 1), spread: num(spread), error: num(l.error), recoil: num(l.recoil) });
  for (const l of Array.isArray(ship.lasers) ? ship.lasers : []) gun(num(l.x), num(l.y), num(l.z), num(l.angle), l, l.spread);
  for (const key of Object.keys(ship.bodies || {})) {
    const b = ship.bodies[key]; if (!b || !b.laser) continue;
    const P = b.position || {}, py = [].concat(P.y === undefined ? 0 : P.y).map(v => num(v)), px = [].concat(P.x === undefined ? 0 : P.x), i = py.indexOf(Math.min(...py)), o = { x: 0, y: 0, z: 0, ...b.offset }, a = num(b.angle) * Math.PI / 180, x0 = num(px[i]);
    const x = num(o.x) + x0 * Math.cos(a) + py[i] * Math.sin(a), y = num(o.y) + py[i] * Math.cos(a) - x0 * Math.sin(a);
    gun(x, y, num(o.z), num(b.angle), b.laser, b.laser.angle); if (num(o.x) !== 0) gun(-x, y, num(o.z), -num(b.angle), b.laser, b.laser.angle);
  }
  const spec = { name: ship.name, level: ship.level, model: ship.model, code: 100 * ship.level + ship.model, specs: ship.specs, shape: shape.map(r => three(r * 2 * size)), lasers, radius: three(Math.max(...shape) * 2 * size) };
  if (Array.isArray(ship.next)) spec.next = ship.next;
  return spec;
}
// a ship as a mod needs it: with the `typespec`, its numbers as they are
function gameShip(ship) { ship = clone(ship); normalizeMirror(ship); delete ship.typespec; ship.typespec = typespec(ship); return ship; }
// Code for the modding page (starblast.io/modding.html) that starts a game with these ships: one ship, or a whole series (a list) with its name.
// game: the game mode with its options (GameCore.writer, gamemode.js); without it a small survival game.
function modCode(ships, title, game) {
  const many = Array.isArray(ships), notes = [], names = new Set(), codes = [], all = [], flat = s => String(s).replace(/[\r\n\u2028\u2029]/g, ' '), ready = game ? game.prepare(many ? ships : [ships]) : { ships: many ? ships : [ships] };
  const write = (ship, extra) => {
    ship = clone(ship); normalizeMirror(ship); delete ship.typespec; for (const k of ['level', 'model']) ship[k] = Math.round(Number(ship[k])) || 1;
    const free = parts(ship).filter(p => (p.group === 'bodies' || p.group === 'wings') && ship[p.group][p.key].mirror === false).map(p => flat(p.key)), named = flat(ship.name || 'Ship');
    if (free.length) notes.push(`// NOTE: ${(many ? named + ': ' : '') + free.join(', ')} ${free.length > 1 ? 'have' : 'has'} "mirror": false (a Studio setting). The game ignores it and still mirrors wings and off-center bodies,\n// so these parts will appear on both sides in the game.\n`);
    ship.typespec = typespec(ship); const code = ship.typespec.code; if (!extra) { codes.push(code); all.push({ name: ship.name || 'Ship', code, level: ship.level }); } let v = many ? 'ship_' + code : 'ship_code'; if (extra) v = 'placeholder_101'; for (let n = 2; names.has(v); n++) v = `ship_${code}_${n}`; names.add(v);
    return (extra ? '// The game needs a ship 101 to start. Nobody flies this one.\n' : many ? `// ${named}\n` : '') + `var ${v} = ${JSON.stringify(JSON.stringify(ship)).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')};\n`;
  };
  const list = ready.ships.map(s => write(s)); if (ready.extra) list.push(write(ready.extra, true));
  const first = Math.min(...codes), head = (many ? `// Ship series "${flat(title || 'Series')}": ${codes.length} ship${codes.length === 1 ? '' : 's'}, exported from Starblast Ship Studio.\n` : `// Ship "${flat(ships.name || 'Ship')}", exported from Starblast Ship Studio.\n`) + (game ? game.note : '');
  return head + notes.join('') + (game ? '// Paste everything at starblast.io/modding.html and run it there.\n' : `// Paste this into a mod's code (starblast.io/modding.html), or add the string${many ? 's' : ''} to the \`ships\` list of an existing mod.\n`) + list.join('') +
    (game ? game.code(all, [...names]) : `\nthis.options = {\n  root_mode: "survival",\n  ships: [${[...names].join(', ')}],\n  reset_tree: true,\n${first === 101 ? '' : `  starting_ship: ${first},\n`}  max_players: 10\n};\n\n` +
    `this.tick = function (game) {\n  // your mod code here\n};\n`);
}

// Wavefront OBJ. Axes: X = sideways, Y = up, Z = along the ship (the nose points to -Z). Parts become groups; units are model units.
// The texture coordinates of a face as the game's texture sheet (8 x 8 tiles) sees them, so the sheet exported as a picture fits the model: u across the sheet
// (the tile column, its decimal slide and the position in the tile; it may pass 1: the sheet repeats), v down the sheet (flipped for OBJ / FBX).
// A face with a livery points into the sheet of the liveries (livery.js, 8 x 8 tiles too) when `livery` is given (number -> { col, row }, or null).
// Without `tile` (a function: texture number -> { col, row, frac }) the raw per-part coordinates are given.
const liveryOf = (f, livery) => (livery && f.look && f.look.livery !== null ? livery(f.look.livery) : null);
function faceUV(f, tile, livery) {
  const raw = f.uv || [[0, 0], [0, 0], [0, 0]], lv = tile && liveryOf(f, livery);
  if (lv) { const at = Math.floor(Math.min(raw[0][0], raw[1][0], raw[2][0]) + 1e-6); return raw.map(q => [(lv.col + q[0] - at) / 8, 1 - (lv.row + Math.min(1, Math.max(0, (q[1] - .1) / .8))) / 8]); }
  if (!tile) return raw.map(q => [q[0], 1 - q[1]]);
  const t = tile(f.tex), base = Math.floor(Math.min(raw[0][0], raw[1][0], raw[2][0]) + 1e-6);
  return raw.map(q => [(t.col + t.frac + (q[0] - base)) / 8, 1 - (t.row + Math.min(1, Math.max(0, q[1]))) / 8]);
}
const hex6 = c => c.map(x => x.toString(16).padStart(2, '0')).join('');
// the materials of the OBJ: the texture sheet, the sheet of the liveries (liveryPng, where the ship has some) and one plain material for every exact colour of the ship
function paintMTL(model) {
  const own = new Map(); for (const f of model.faces) if (f.look && f.look.paint) own.set(hex6(f.look.paint), f.look.paint);
  return [...own].map(([h, c]) => `\nnewmtl paint_${h}\nKa 1 1 1\nKd ${c.map(x => +(x / 255).toFixed(4)).join(' ')}\nd 1\n`).join('');
}
function toMTL(model, png, liveryPng) {
  return `# Starblast Ship Studio\nnewmtl ship_texture\nKa 1 1 1\nKd 1 1 1\nd 1\nmap_Kd ${png}\n` + (liveryPng ? `\nnewmtl ship_livery\nKa 1 1 1\nKd 1 1 1\nd 1\nmap_Kd ${liveryPng}\n` : '') + paintMTL(model);
}
function toOBJ(model, ship, opts) {
  opts = opts || {};
  const nm = String(ship && ship.name || 'ship');
  const lines = [`# ${nm.replace(/[\r\n]/g, ' ')}, exported from Starblast Ship Studio (model units: 1 = 100 data units)`]; if (opts.mtl) lines.push('mtllib ' + opts.mtl); lines.push('o ' + nm.replace(/\s+/g, '_')); if (opts.mtl) lines.push('usemtl ship_texture');
  for (const v of model.vertices) lines.push(`v ${+v[1].toFixed(5)} ${+v[2].toFixed(5)} ${+v[0].toFixed(5)}`);
  let nt = 0; const uvs = [];
  for (const f of model.faces) for (const q of faceUV(f, opts.tile, opts.mtl && opts.livery)) { uvs.push(q); lines.push(`vt ${+q[0].toFixed(5)} ${+q[1].toFixed(5)}`); nt++; }
  let t = 0, g = null, mat = 'ship_texture';
  for (const f of model.faces) {
    if (f.key !== g) { g = f.key; lines.push('g ' + String(g || 'part').replace(/\./g, '_')); }
    const pm = f.look && f.look.paint ? 'paint_' + hex6(f.look.paint) : liveryOf(f, opts.livery) ? 'ship_livery' : 'ship_texture'; if (opts.mtl && pm !== mat) { mat = pm; lines.push('usemtl ' + pm); }
    const a = f.i.map((vi, k) => `${vi + 1}/${t + k + 1}`); t += 3;
    lines.push('f ' + a.join(' '));
  }
  return lines.join('\n') + '\n';
}

// Binary FBX 7.4 (the format Blender, Unity, Maya and others read): one mesh with its triangles and UVs. Returns a Uint8Array.
function toFBX(model, ship, opts) {
  opts = opts || {};
  const enc = new TextEncoder();
  const cat = list => { const n = list.reduce((a, b) => a + b.length, 0), out = new Uint8Array(n); let o = 0; for (const b of list) { out.set(b, o); o += b.length; } return out; };
  const buf = n => { const u = new Uint8Array(n); return [u, new DataView(u.buffer)]; };
  const hex = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
  const prop = (type, v) => {
    let u, d;
    switch (type) {
      case 'I': [u, d] = buf(5); u[0] = 73; d.setInt32(1, v, true); return u;
      case 'L': [u, d] = buf(9); u[0] = 76; d.setBigInt64(1, BigInt(v), true); return u;
      case 'D': [u, d] = buf(9); u[0] = 68; d.setFloat64(1, v, true); return u;
      case 'S': { const s = enc.encode(String(v)); [u, d] = buf(5 + s.length); u[0] = 83; d.setUint32(1, s.length, true); u.set(s, 5); return u; }
      case 'd': [u, d] = buf(13 + 8 * v.length); u[0] = 100; d.setUint32(1, v.length, true); d.setUint32(9, 8 * v.length, true); v.forEach((x, i) => d.setFloat64(13 + 8 * i, x, true)); return u;
      case 'i': [u, d] = buf(13 + 4 * v.length); u[0] = 105; d.setUint32(1, v.length, true); d.setUint32(9, 4 * v.length, true); v.forEach((x, i) => d.setInt32(13 + 4 * i, x, true)); return u;
    }
    throw new Error('property type ' + type);
  };
  // a node is [name, props, children]; props is a list of [type, value]; `pos` is where it starts in the file (end offsets are absolute)
  function write(n, pos) {
    const [name, props, kids] = n, nameB = enc.encode(name), pb = cat(props.map(([t, v]) => prop(t, v)));
    let p = pos + 13 + nameB.length + pb.length; const body = [];
    for (const k of kids || []) { const b = write(k, p); body.push(b); p += b.length; }
    if ((kids || []).length) { body.push(new Uint8Array(13)); p += 13; }
    const [head, d] = buf(13); d.setUint32(0, p, true); d.setUint32(4, props.length, true); d.setUint32(8, pb.length, true); head[12] = nameB.length;
    return cat([head, nameB, pb, ...body]);
  }
  const verts = [], idx = [], uv = [], uvi = []; let t = 0;
  for (const v of model.vertices) verts.push(v[1], v[2], v[0]);                               // X sideways, Y up, Z along the ship
  for (const f of model.faces) {
    idx.push(f.i[0], f.i[1], -f.i[2] - 1);                                                    // the last index of a polygon is stored as -(i + 1)
    const fq = faceUV(f, opts.tile); for (let k = 0; k < 3; k++) { const q = fq[k]; uv.push(q[0], q[1]); uvi.push(t++); }
  }
  const nm = String(ship && ship.name || 'Ship'), gid = 100001, mid = 100002, P = (...a) => ['P', a.map(x => (typeof x === 'number' ? ['I', x] : ['S', x]))];
  const top = [
    ['FBXHeaderExtension', [], [['FBXHeaderVersion', [['I', 1003]]], ['FBXVersion', [['I', 7400]]], ['Creator', [['S', 'Starblast Ship Studio']]]]],
    ['GlobalSettings', [], [['Version', [['I', 1000]]], ['Properties70', [], [P('UpAxis', 'int', 'Integer', '', 1), P('UpAxisSign', 'int', 'Integer', '', 1), P('FrontAxis', 'int', 'Integer', '', 2),
      P('FrontAxisSign', 'int', 'Integer', '', 1), P('CoordAxis', 'int', 'Integer', '', 0), P('CoordAxisSign', 'int', 'Integer', '', 1)]]]],
    ['Objects', [], [
      ['Geometry', [['L', gid], ['S', nm + '\u0000\u0001Geometry'], ['S', 'Mesh']], [
        ['Vertices', [['d', verts]]], ['PolygonVertexIndex', [['i', idx]]], ['GeometryVersion', [['I', 124]]],
        ['LayerElementUV', [['I', 0]], [['Version', [['I', 101]]], ['Name', [['S', 'UVMap']]], ['MappingInformationType', [['S', 'ByPolygonVertex']]],
          ['ReferenceInformationType', [['S', 'IndexToDirect']]], ['UV', [['d', uv]]], ['UVIndex', [['i', uvi]]]]],
        ['Layer', [['I', 0]], [['Version', [['I', 100]]], ['LayerElement', [], [['Type', [['S', 'LayerElementUV']]], ['TypedIndex', [['I', 0]]]]]]]]],
      ['Model', [['L', mid], ['S', nm + '\u0000\u0001Model'], ['S', 'Mesh']], [['Version', [['I', 232]]]]]]],
    ['Connections', [], [['C', [['S', 'OO'], ['L', mid], ['L', 0]]], ['C', [['S', 'OO'], ['L', gid], ['L', mid]]]]],
  ];
  const head = cat([enc.encode('Kaydara FBX Binary  '), Uint8Array.of(0, 26, 0), (() => { const [u, d] = buf(4); d.setUint32(0, 7400, true); return u; })()]);
  let pos = head.length; const out = [head];
  for (const n of top) { const b = write(n, pos); out.push(b); pos += b.length; }
  out.push(new Uint8Array(13)); pos += 13;                                                      // end of the top-level list
  const id = hex('fabcab09d0c8d466b176fb831cf7267e'); out.push(id, new Uint8Array(4)); pos += 20;
  const padN = (16 - (pos % 16)) % 16; out.push(new Uint8Array(padN));
  const [ver, vd] = buf(4); vd.setUint32(0, 7400, true);
  out.push(ver, new Uint8Array(120), hex('f85a8c6adef5d97eece90ce3758f290b'));
  return cat(out);
}

return { paintMTL, MIRROR_STEP, wingToBody, bodyToWing, wingBlock, bodyBlock, fieldValue, setField, cloneFor, DASH, DASH_DEFAULT, hasDash, capSection, mergeSections, bevelSection, validate, faceUV, joinBodies, addPrimitive, removeSection, dupSection, dupRun, movePoint, evalExpr, cutSegment, shiftBodyX, bakeBody, normalizeMirror, parentOf, childrenOf, descendants, withDescendants, setParent, clearParent, rotateOffsets, scaleOffsets, factors, groupNames, freeGroup, group, ungroup, renameGroup, members, expand, isMirrored, mirrorBody, separate, setMirror, array, BASICS, STATS, pairOf, weaponStats, SECTION, sectionFields, getAt, setAt, moveSection, scaleSection, GROUPS, parts, partOf, split, getIn, setIn, delIn, move, rotate, scaleBy, add, duplicate, remove, rename, FIELDS, DEFAULT_LASER, parseField, fmtField, modCode, gameShip, typespec, LOOKS, lookOf, setLook, segments, toMTL, toOBJ, toFBX, fileName, clone };
});
