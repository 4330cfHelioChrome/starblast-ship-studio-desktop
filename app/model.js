// Ship model geometry for the 3D preview, ported from how the Starblast ship editor builds a ship from its data
// (bodies, wings, scale). Units are the editor's (the data's numbers times 0.01). A vertex is [L, F, A]:
//   L along the ship (negative = front), F sideways, A up. Faces keep the editor's triangles, with the texture number
//   of the section they belong to, so the viewer can color panels. Textures themselves are game art and not used.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShipModel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const D2R = Math.PI / 180;
  const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
  const list = v => (Array.isArray(v) ? v : []);
  // the editor's getTextureIndex: a number applies everywhere, a list is indexed by section (last entry repeats)
  // (as the game does it: a missing entry, and also a 0 in a list, takes the last entry of the list: [63, 0, 17] shows 63, 17, 17)
  const texAt = (t, i) => (t == null ? 0 : typeof t === 'number' ? t : t[i] || t[t.length - 1] || 0);

  // The looks of a part beside its texture, as the ship editor has them since December 2026: `livery` (a number, -1 = none), `color` (an exact colour), `glow` (the colour of
  // its lights) and `zone` (what the surface is). One value is for the whole part; a list has one per segment and repeats its last entry, and null leaves a segment as it is.
  const ZONES = ['hull', 'trim', 'accent', 'glass', 'metal', 'gun', 'nozzle'], LINED = new Set(['hull', 'trim', 'accent']);
  const lookAt = (v, i) => { const x = Array.isArray(v) ? (i < v.length ? v[i] : v[v.length - 1]) : v; return x === undefined ? null : x; };
  // '#ff8800', '#f80' or 0xff8800 -> [255, 136, 0]; anything else -> null
  function rgb(v) {
    if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 0xffffff ? [v >> 16, v >> 8 & 255, v & 255] : null;
    const m = typeof v === 'string' && /^#(?:([0-9a-f]{3})|([0-9a-f]{6}))$/i.exec(v.trim()); if (!m) return null;
    const h = m[2] || m[1].replace(/./g, '$&$&'); return [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16));
  }
  // segment i of a part: { paint, glow, lines, livery } or undefined when it has only its texture. Colour wins over livery, livery over texture; the fine panel lines of a zone come only without a livery.
  function look(e, i) {
    if (e.color == null && e.glow == null && e.zone == null && e.livery == null) return undefined;
    const paint = rgb(lookAt(e.color, i)), glow = rgb(lookAt(e.glow, i)), lv = lookAt(e.livery, i), livery = typeof lv === 'number' && lv >= 0 ? lv : null, lines = livery === null && LINED.has(lookAt(e.zone, i));
    return paint || glow || lines || livery !== null ? { paint, glow, lines, livery: paint ? null : livery } : undefined;
  }

  function addBody(m, e, t) {
    if (t === undefined) { addBody(m, e, 1); if (e.mirror !== false && num(e.offset && e.offset.x) !== 0) addBody(m, e, -1); return; }
    const off = Object.assign({ x: 0, y: 0, z: 0 }, e.offset), pos = e.position || {};
    const px = list(pos.x), py = list(pos.y), pz = list(pos.z), W = list(e.width), H = list(e.height);
    const d = Math.min(px.length, py.length, W.length, H.length) - 1;
    if (d < 1) return;
    const ang = (e.angle || 0) * D2R * t, r = Math.cos(ang), v = Math.sin(ang);
    let f = 8, o;
    if (typeof e.section_segments === 'number') { f = e.section_segments; o = Array.from({ length: f }, (_, u) => u / f * 2 * Math.PI); }
    else if (Array.isArray(e.section_segments)) { f = e.section_segments.length; o = e.section_segments.map(a => a * D2R); }
    else o = Array.from({ length: f }, (_, u) => u / f * 2 * Math.PI);
    if (f < 3) return;
    const D = m.vertices.length;
    for (let c = 0; c <= d; c++) {
      const C = .01 * py[c];
      for (let u = 0; u < f; u++) {
        const s = o[u] + Math.PI / 2;
        const k = (.01 * px[c] + Math.cos(s) * W[c] * .01) * t;
        const A = Math.sin(s) * H[c] * .01 * t + .01 * off.z + .01 * num(pz[c]);
        let F = r * k + v * C, L = r * C - v * k;
        L += .01 * off.y; F += .01 * off.x * t;
        m.vertices.push(e.vertical ? [-A, F, L] : [L, F, A]);   // a "vertical" body is stood on end: the editor swaps A and L
      }
    }
    for (let c = 0; c <= d; c++) m.sections.push({ sec: c, side: t, v: Array.from({ length: f }, (_, u) => D + c * f + u) });     // the vertices of each section (for picking one value)
    for (let c = 0; c < d; c++) {
      const tex = texAt(e.texture, c), lk = look(e, c);
      // texture coordinates as the editor sets them: across = angle round the section in half turns (repeated 2 or 4 times on long thin
      // bodies), down = once from section c (top of the texture) to section c+1 (bottom)
      const ring = .25 * (W[c] + W[c + 1] + H[c] + H[c + 1]) * 6.28, len = Math.abs(py[c] - py[c + 1]);
      const rep = len > 0 && ring / len > 4 && f % 8 === 0 ? 4 : len > 0 && ring / len > 2 && f % 4 === 0 ? 2 : 1;
      for (let u = 0; u < f; u++) {
        const a = D + (c + 1) * f + u, b = D + c * f + u, n = D + c * f + (u + 1) % f, q = D + (c + 1) * f + (u + 1) % f;
        const ua = ((o[u] - o[0] + Math.PI / 2) / Math.PI * rep) % 1;
        let span = o[(u + 1) % f] - o[u]; if (span < 0) span += 2 * Math.PI;
        const uh = ua + span / Math.PI * rep, T = .1, B = .9;           // T: section c (top of the texture), B: section c+1
        if (u < f / 2) m.faces.push({ i: [a, b, n], tex, look: lk, part: 'body', seg: c, side: t, uv: [[ua, B], [ua, T], [uh, T]] }, { i: [q, a, n], tex, look: lk, part: 'body', seg: c, side: t, uv: [[uh, B], [ua, B], [uh, T]] });
        else m.faces.push({ i: [a, b, q], tex, look: lk, part: 'body', seg: c, side: t, uv: [[ua, B], [ua, T], [uh, B]] }, { i: [b, n, q], tex, look: lk, part: 'body', seg: c, side: t, uv: [[ua, T], [uh, T], [uh, B]] });
      }
    }
  }

  // A ring (torus): a cross-section ring swept around the ship's length axis. `segments` is the number of steps round the
  // ring (or a list of angles); the per-step arrays are padded by repeating their last entry, like the editor does.
  function addTorus(m, e) {
    const off = Object.assign({ x: 0, y: 0, z: 0 }, e.offset), pos = e.position || {};
    let z;
    if (typeof e.segments === 'number') { const g = Math.max(1, Math.round(e.segments)); z = Array.from({ length: g + 1 }, (_, h) => h / g * 2 * Math.PI); }
    else z = list(e.segments).map(a => a * D2R);
    const a = z.length - 1;
    if (a < 1) return;
    let p = 8, s = Array.from({ length: p }, (_, h) => h / p * 2 * Math.PI);
    if (typeof e.section_segments === 'number') { p = e.section_segments; s = Array.from({ length: p }, (_, h) => h / p * 2 * Math.PI); }
    else if (Array.isArray(e.section_segments)) { p = e.section_segments.length; s = e.section_segments.map(d => d * D2R); }
    if (p < 3) return;
    const pad = arr => { const l = list(arr).slice(); if (!l.length) l.push(0); while (l.length < a + 1) l.push(l[l.length - 1]); return l; };
    const px = pad(pos.x), py = pad(pos.y), W = pad(e.width), H = pad(e.height), radius = num(e.radius);
    const base = m.vertices.length;
    for (let r = 0; r <= a; r++) {
      const S = Math.cos(z[r]), V = Math.sin(z[r]);
      for (let h = 0; h < p; h++) {
        const D = .01 * (off.x + px[r] + Math.cos(s[h]) * H[r] + radius);
        const F = .01 * (off.y + py[r] + Math.sin(s[h]) * W[r]);
        m.vertices.push([F, S * D, -V * D + .01 * off.z]);
      }
    }
    for (let r = 0; r <= a; r++) m.sections.push({ sec: r, side: 1, v: Array.from({ length: p }, (_, h) => base + r * p + h) });
    for (let r = 0; r < a; r++) {
      const tex = texAt(e.texture, r), lk = look(e, r);
      for (let h = 0; h < p; h++) {
        const n = (h + 1) % p;
        const ua = ((s[h] - s[0]) / Math.PI) % 1;
        let span = s[n] - s[h]; if (span < 0) span += 2 * Math.PI;
        const uh = ua + span / Math.PI, T = .1, B = .9;
        m.faces.push({ i: [base + (r + 1) * p + h, base + r * p + h, base + r * p + n], tex, look: lk, part: 'ring', seg: r, side: 1, uv: [[ua, B], [ua, T], [uh, T]] },
                     { i: [base + (r + 1) * p + n, base + (r + 1) * p + h, base + r * p + n], tex, look: lk, part: 'ring', seg: r, side: 1, uv: [[uh, B], [ua, B], [uh, T]] });
      }
    }
  }

  // One half of a wing; `side` is 1 for the right side and -1 for the mirrored one (the editor builds both).
  function addWing(m, e, side, free) {                        // free: a single wing (mirror off): offset.x is used as it is

    const off = Object.assign({ x: 0, y: 0, z: 0 }, e.offset), bump = Object.assign({ size: 0, position: 0 }, e.bump);
    const len = list(e.length), wid = list(e.width), ang = list(e.angle), pos = list(e.position);
    const p = Math.min(len.length, wid.length - 1, ang.length, pos.length - 1);
    if (p < 1) return;
    const R = m.vertices.length;
    let v = 0, T = 0;
    for (let o = 0; o <= p; o++) {
      const c = .01 * pos[o], y = .01 * wid[o];
      const ox = .01 * off.x * (free ? 1 : side);
      m.vertices.push([.01 * off.y + c - y / 2, ox + v, .01 * off.z + T]);
      if (o < p) {
        let t = Math.cos(ang[o] * D2R), s = Math.sin(ang[o] * D2R);
        if (o === 0) { t = 1; s = 0; }
        const up = .01 * bump.size * y * t, sd = .01 * bump.size * y * s * -side;
        m.vertices.push([.01 * off.y + c + y * bump.position * .01, ox + v + sd, .01 * off.z + T + up]);
        m.vertices.push([.01 * off.y + c + y * bump.position * .01, ox + v - sd, .01 * off.z + T - up]);
      }
      m.vertices.push([.01 * off.y + c + y / 2, ox + v, .01 * off.z + T]);
      if (len[o] != null) {
        const t = Math.cos(ang[o] * D2R), s = Math.sin(ang[o] * D2R), r = .01 * len[o];
        v += r * t * side; T += r * s;
      }
    }
    for (let o = 0; o <= p; o++) m.sections.push({ sec: o, side, v: o < p ? [R + 4 * o, R + 4 * o + 1, R + 4 * o + 2, R + 4 * o + 3] : [R + 4 * p, R + 4 * p + 1] });
    for (let o = 0; o < p; o++) {
      const tex = texAt(e.texture, o), lk = look(e, o), b = R + 4 * o, last = o >= p - 1;
      // texture coordinates by role: across the segment from its start (0) to its end (1); along the wing the leading edge is at the
      // bottom of the texture, the trailing edge at the top, and the bump line sits in between depending on bump.position
      const bumpV = 1 - (.1 + .8 * (.5 + .01 * bump.position));
      const uvOf = idx => {
        const li = idx - R, sec = Math.floor(li / 4), r = li % 4;
        const role = sec === p ? (r === 0 ? 'lead' : 'trail') : (r === 0 ? 'lead' : r === 3 ? 'trail' : 'bump');
        return [sec === o ? 0 : .9999, role === 'lead' ? .9 : role === 'trail' ? .1 : bumpV];
      };
      const tri = (a, b2, c) => { const i = side === 1 ? [a, b2, c] : [b2, a, c]; m.faces.push({ i, tex, look: lk, part: 'wing', seg: o, side, uv: i.map(uvOf) }); };
      tri(b, b + 1, b + 4); tri(b + 4, b + 1, b + 5); tri(b + 1, b + 3, b + 5);
      if (!last) tri(b + 5, b + 3, b + 7);
      if (e.doubleside) {
        tri(b, b + 4, b + 2);
        if (!last) { tri(b + 4, b + 6, b + 2); tri(b + 2, b + 6, b + 3); tri(b + 6, b + 7, b + 3); }
        else { tri(b + 4, b + 5, b + 2); tri(b + 2, b + 5, b + 3); }
      }
    }
  }

  // Booster flames: each body with `propeller: true` gets six flat quads crossing round the length axis behind its rearmost
  // section, as in the editor (mirrored when the body is off center). Flame size follows the body's width and height there.
  function addFlames(m, e) {
    const py = list(e.position && e.position.y), px = list(e.position && e.position.x), W = list(e.width), H = list(e.height);
    const n = Math.min(py.length, W.length, H.length, px.length);
    if (n < 1) return;
    let v = 0, rear = -200;
    for (let c = 0; c < n; c++) if (py[c] > rear) { rear = py[c]; v = c; }
    const off = Object.assign({ x: 0, y: 0, z: 0 }, e.offset);
    const j = .01 * W[v] * 2, p = .01 * H[v] * 2, I = 5 * j;
    if (!(j > 0) || !(I > 0)) return;
    const x0 = .01 * (py[v] + off.y) + I / 4, z0 = .01 * off.z;
    const sides = num(off.x) !== 0 && e.mirror !== false ? [1, -1] : [1];
    for (const side of sides) {
      const y0 = .01 * (px[v] + off.x) * side;
      for (let c = 0; c < 6; c++) {
        const o = (c + .5) / 6 * Math.PI, cy = j / 2 * Math.cos(o), sz = p / 2 * Math.sin(o);
        m.flames.push([[x0 - I / 2, y0 - cy, z0 - sz], [x0 + I / 2, y0 - cy, z0 - sz], [x0 + I / 2, y0 + cy, z0 + sz], [x0 - I / 2, y0 + cy, z0 + sz]]);
      }
    }
  }

  const PART_CACHE = new Map();
  function build(ship) {
    const m = { vertices: [], faces: [], lasers: [], flames: [], sections: [], parts: [] };
    const sc = num(ship.scale, 1);
    const cap = 2 * (Object.keys(ship.bodies || {}).length + Object.keys(ship.wings || {}).length + Object.keys(ship.tori || {}).length) + 60;
    // Every face remembers its part ("bodies.main"), so the Studio can select parts by clicking the model.
    // The geometry of each part is remembered while its data (and the ship's scale) stays the same: when one part is edited, only that part is built again.
    const addPart = (id, part, make) => {
      const ck = id + '|' + sc + '|' + JSON.stringify(part);
      let c = PART_CACHE.get(ck);
      if (c) { PART_CACHE.delete(ck); PART_CACHE.set(ck, c); }                   // most recently used last
      if (!c) {
        const pm = { vertices: [], faces: [], lasers: [], flames: [], sections: [] };
        make(pm);
        if (sc !== 1) { for (const p of pm.vertices) { p[0] *= sc; p[1] *= sc; p[2] *= sc; } for (const q of pm.flames) for (const p of q) { p[0] *= sc; p[1] *= sc; p[2] *= sc; } }
        c = pm; PART_CACHE.set(ck, c);
        while (PART_CACHE.size > cap) PART_CACHE.delete(PART_CACHE.keys().next().value);   // the oldest go: the parts of this ship stay, old shapes of an edited part do not pile up
      }
      const off = m.vertices.length;
      for (const v of c.vertices) m.vertices.push(v);                          // the points are shared, never changed
      // the faces and sections placed at this offset are kept too (nothing changes them): an unchanged part costs no new objects
      if (!c.placed || c.placed.off !== off) {
        c.placed = { off, faces: c.faces.map(f => { const i = f.i; return { i: [i[0] + off, i[1] + off, i[2] + off], tex: f.tex, look: f.look, part: f.part, seg: f.seg, side: f.side, uv: f.uv, key: id }; }),
          sections: c.sections.map(q => ({ sec: q.sec, side: q.side, v: q.v.map(x => x + off), key: id })) };
      }
      m.parts.push({ key: id, geo: c, f0: m.faces.length, nf: c.faces.length });          // where each part's faces are (the 3D view refreshes only the parts that changed)
      for (const f of c.placed.faces) m.faces.push(f);
      for (const q of c.placed.sections) m.sections.push(q);
      for (const q of c.flames) { const f2 = q.slice(); f2.key = id; m.flames.push(f2); }
    };
    for (const key in (ship.bodies || {})) {
      const b = ship.bodies[key];
      addPart('bodies.' + key, b, pm => { addBody(pm, b); if (b.propeller) addFlames(pm, b); });
    }
    for (const key in (ship.tori || {})) addPart('tori.' + key, ship.tori[key], pm => addTorus(pm, ship.tori[key]));
    for (const key in (ship.wings || {})) {
      const w = ship.wings[key];
      addPart('wings.' + key, w, pm => {
        addWing(pm, w, 1); addWing(pm, w, -1);                                  // the game builds every wing on both sides (it ignores `mirror: false`), so the preview does too
      });
    }
    m.guns = [];
    // cannons: the top-level `lasers` list (script mods) or, as in the editor's own ships, the `laser` of a body, placed at its first
    // section, mirrored when the body sits off center. Model axes are (editor y, editor x, editor z); the nose points to -x.
    const gun = (x, y, z, l, side) => {
      const sp = list(l.speed), dm = list(l.damage), ang = Math.PI / 180 * num(l.angle);
      m.lasers.push([.01 * y * sc, .01 * x * sc, .01 * z * sc]);
      m.guns.push({ p: [.01 * y * sc, .01 * x * sc, .01 * z * sc], d: [-Math.cos(ang), 0 - Math.sin(ang) * side, 0],
        rate: num(l.rate, 1), speed: [num(sp[0], 100), num(sp[sp.length - 1], 100)], damage: [num(dm[0], 0), num(dm[dm.length - 1], 0)],
        number: Math.max(1, Math.min(100, num(l.number, 1))), spread: num(l.spread), recoil: num(l.recoil), error: num(l.error, 0), type: num(l.type, 1), key: gunKey });
    };
    let gunKey = 'lasers';
    for (const l of list(ship.lasers)) gun(num(l.x), num(l.y), num(l.z), l, 1);   // (compiled lasers: `angle` is the direction, `spread` the fan)
    // a body's own `angle` turns it about its offset, so its gun points that way (Odyssey's side guns with angle 180 fire backward);
    // the mirrored twin turns the opposite way
    for (const key in (ship.bodies || {})) {
      const b = ship.bodies[key]; if (!b || !b.laser) continue; gunKey = 'bodies.' + key;
      const off = Object.assign({ x: 0, y: 0, z: 0 }, b.offset), P = b.position || {};
      const x0 = num(list(P.x)[0]), y0 = num(list(P.y)[0]), z = num(off.z) + num(list(P.z)[0]);
      for (const side of num(off.x) !== 0 && b.mirror !== false ? [1, -1] : [1]) {
        const ba = -side * Math.PI / 180 * num(b.angle), lx = side * x0, ly = y0;
        const bx = side * num(off.x) + lx * Math.cos(ba) - ly * Math.sin(ba), by = num(off.y) + lx * Math.sin(ba) + ly * Math.cos(ba);
        // the editor's `laser.angle` is the direction when there is one shot, and the whole fan (centered on the body's direction) when there are several
        const fan = num(b.laser.number, 1) > 1;
        gun(bx, by, z, Object.assign({}, b.laser, { angle: num(b.angle) + (fan ? 0 : num(b.laser.angle)), spread: fan ? num(b.laser.angle) : 0 }), side);
      }
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of m.vertices) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    m.bounds = m.vertices.length ? { lo, hi } : null;
    m.unit = 2 * (num(ship.size) > 0 ? ship.size : 1);                             // one model unit (100 of the code's numbers) in the units of the game's map; checked on all 34 vanilla ships
    return m;
  }

  return { build, texAt, lookAt, rgb, ZONES };
});
