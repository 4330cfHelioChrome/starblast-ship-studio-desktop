// Draws a small picture of a ship from its file text. It runs in a hidden window (no Node, no access to files): a ship file is code, and the
// code runs in a Worker here, as it does in the Studio itself, and is stopped after 3 seconds.
(function () {
  const W0 = 240, H0 = 150;

  function runEditorCode(js) {
    return new Promise((resolve, reject) => {
      const src = `const arrayMult = (a, n) => a.map(x => x * n);
        self.onmessage = e => { try { let r = new Function(e.data)(); if (r === undefined) r = new Function(e.data + '\\n;return typeof model !== "undefined" ? model : undefined')();
          self.postMessage({ ok: true, ship: JSON.parse(JSON.stringify(r)) }); } catch (err) { self.postMessage({ ok: false, error: String(err && err.message || err) }); } };`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url);
      const done = () => { clearTimeout(t); w.terminate(); URL.revokeObjectURL(url); };
      const t = setTimeout(() => { done(); reject(new Error('timeout')); }, 3000);
      w.onmessage = e => { done(); e.data.ok ? resolve(e.data.ship) : reject(new Error(e.data.error)); };
      w.onerror = e => { done(); reject(new Error('error')); };
      w.postMessage(js);
    });
  }

  async function shipOf(text) {
    const d = ShipParse.detectCode(text);
    if (d.kind === 'json' || d.kind === 'mod') return d.ships[0] && d.ships[0].ship;
    if (d.kind !== 'editor') return null;
    let js; try { js = CoffeeScript.compile(text, { bare: true }); } catch (e) { js = text; }
    const ship = await runEditorCode(js);
    return ship && typeof ship === 'object' && (ship.bodies || ship.wings) ? ship : null;
  }

  // flat shaded faces, from above and a little to the side (the nose of the ship points to the upper right)
  function draw(m, W, H) {
    const yaw = -0.62, pitch = 0.95, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rot = v => { const x = v[1], y = v[0], z = v[2];                                  // model [L, F, A] -> x sideways, y along, z up
      const x1 = x * cy - y * sy, y1 = x * sy + y * cy;
      return [x1, y1 * cp - z * sp, y1 * sp + z * cp]; };                                    // screen x, screen y (down), depth (towards the viewer is bigger)
    const V = m.vertices.map(rot);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const v of V) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
    const k = Math.min((W - 16) / Math.max(1e-6, x1 - x0), (H - 16) / Math.max(1e-6, y1 - y0)), ox = (W - (x1 - x0) * k) / 2 - x0 * k, oy = (H - (y1 - y0) * k) / 2 - y0 * k;
    const light = [0.35, -0.5, 0.8], ll = Math.hypot(...light);
    const F = [];
    for (const f of m.faces) {
      const a = V[f.i[0]], b = V[f.i[1]], c = V[f.i[2]]; if (!a || !b || !c) continue;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      const facing = nz;                                                                      // two sided: use the side that looks at the viewer
      const s = Math.abs(nx * light[0] + ny * light[1] + nz * light[2]) / ll;
      F.push({ p: [a, b, c], d: (a[2] + b[2] + c[2]) / 3, s: s, back: facing < 0 });
    }
    F.sort((p, q) => p.d - q.d);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    g.lineJoin = 'round';
    for (const f of F) {
      const l = 30 + f.s * 52;                                                                // lightness 30..82
      g.fillStyle = `hsl(205, ${f.back ? 14 : 22}%, ${f.back ? l - 8 : l}%)`; g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
      g.beginPath(); f.p.forEach((v, i) => (i ? g.lineTo(v[0] * k + ox, v[1] * k + oy) : g.moveTo(v[0] * k + ox, v[1] * k + oy))); g.closePath(); g.fill(); g.stroke();
    }
    return cv.toDataURL('image/png');
  }

  const b64 = data => {                                                                       // text or bytes -> base64
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data; let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const toEditorCode = ship => {                                                              // a ship object as ship editor code (as the Studio's Open code does)
    const o = { ...ship }; const vl = ShipParse.viewLasers(ship); delete o.typespec; if (vl) o.lasers = vl;
    return ShipParse.compactCoffee('return ' + js2coffee.build('model=' + JSON5.stringify(o)).code);
  };
  const plain = ship => { const o = JSON.parse(JSON.stringify(ship)), vl = ShipParse.viewLasers(ship); delete o.typespec; if (vl) o.lasers = vl; return o; };
  const place = (ship, n) => { const o = { ...ship, level: n.level, model: n.model }; if (n.next) o.next = n.next; else delete o.next; return o; };
  window.readShip = async text => { try { const s = await shipOf(text); return s ? { ship: plain(s) } : { error: 'not a ship' }; } catch (e) { return { error: String(e && e.message || e) }; } };
  // every ship of a file: { name, level, code }
  window.shipsOf = async function (text) {
    const d = ShipParse.detectCode(text), list = d.kind === 'json' || d.kind === 'mod' ? d.ships.map(s => s.ship) : [await shipOf(text)].filter(Boolean);
    return list.map(s => ({ name: s.name, level: s.level, code: d.kind === 'editor' ? text : toEditorCode(s) }));
  };
  // The code with another tier, model and list of upgrades. Only these words change (the comments and the layout stay); if that does not give exactly the right ship, the code is written anew.
  const same = (a, b) => { const sort = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sort(v[k])])) : Array.isArray(v) ? v.map(sort) : v); return JSON.stringify(sort(a)) === JSON.stringify(sort(b)); };
  window.renumber = async function (text, n) {
    const old = await shipOf(text); if (!old) return {}; const want = plain(place(old, n)), d = ShipParse.detectCode(text); if (same(plain(old), want)) return { text };
    if (d.kind === 'editor') {
      const NEXT = /(^|[\s,{])(["']?next["']?\s*:\s*)\[[^\]]*\]/, num = k => new RegExp(`((?:^|[\\s,{])["']?${k}["']?\\s*:\\s*)-?\\d+(?:\\.\\d+)?`); let t = text.replace(num('level'), `$1${n.level}`).replace(num('model'), `$1${n.model}`);
      if (n.next) t = NEXT.test(t) ? t.replace(NEXT, `$1$2[${n.next}]`) : t.replace(/^([ \t]*)(["']?)model\2(\s*:\s*\d+[ \t]*)(,?)/m, (m, pad, q, v, c) => `${m}\n${pad}${q}next${q}: [${n.next}]${c}`); else t = t.replace(/^[ \t]*["']?next["']?\s*:\s*\[[^\]]*\][ \t]*,?[ \t]*\r?\n/m, '');
      try { if (same(plain(await shipOf(t)), want)) return { text: t }; } catch (e) {}
    }
    return { text: toEditorCode(want) };
  };
  window.seriesCode = (ships, name, game) => ShipEdit.modCode(ships, name, GameCore.writer(game.mode, game.set));                  // game: { mode, set } (gamemode.js)
  // the files of one ship in the formats asked for: [{ suffix, b64 }]
  window.exportShip = async function (text, formats, stem, numbers) {                         // numbers: { level, model, next } of its place in a series
    try {
      const d = ShipParse.detectCode(text); let ship = await shipOf(text); if (!ship) return { error: 'not a ship' };
      if (numbers) { text = (await window.renumber(text, numbers)).text; ship = place(ship, numbers); }
      const files = [], add = (suffix, data) => files.push({ suffix, b64: b64(data) });
      for (const f of formats) {
        if (f === 'mod') add('_mod.js', ShipEdit.modCode(ship));
        else if (f === 'code') add('.txt', d.kind === 'editor' ? text : toEditorCode(ship));
        else if (f === 'obj') {
          const m = ShipModel.build(ship);
          add('.obj', ShipEdit.toOBJ(m, ship, { tile: ShipTextures.tile, mtl: stem + '.mtl' }));
          add('.mtl', '# Starblast Ship Studio\nnewmtl ship_texture\nKa 1 1 1\nKd 0.8 0.85 0.9\nd 1\n' + ShipEdit.paintMTL(m));
        }
        else if (f === 'fbx') add('.fbx', ShipEdit.toFBX(ShipModel.build(ship), ship, { tile: ShipTextures.tile }));
        else if (f === 'png') { const url = draw(ShipModel.build(ship), 960, 600); add('.png', Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0))); }
      }
      return { files };
    } catch (e) { return { error: String(e && e.message || e) }; }
  };

  window.renderThumb = async function (text) {
    try {
      const ship = await shipOf(text); if (!ship) return null;
      const m = ShipModel.build(ship); if (!m.faces.length) return null;
      return draw(m, W0, H0);
    } catch (e) { return null; }
  };
})();
