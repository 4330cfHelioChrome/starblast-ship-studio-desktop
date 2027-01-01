// Panel textures of the 3D view: grays 0-5, flat colors 6 and 7, windows 8 and 9, panels with lights 10, 11, 16, 17, 18, bars 12 and 13, a solar panel 14, a weave 15,
// whites 42-50, a rainbow 39, a fixed red 62 and the plain ship color 63. They are painted here from rectangles and dots, with the colors and proportions of the game's
// panels (read off the pictures that the ship editor shows); no image file of the game is in this project.
// Like the game, every texture has two layers: its surface (red, green, blue) and its lights (alpha: 0 = dark, 255 = lit), which shine in the ship color.
// The plain ship color is stored as pure red (255, 0, 0); no other texture has that color.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShipTextures = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TW = 256, TH = 128, COLS = 8, ROWS = 8;
  const TINTED = new Set([10, 11, 16, 17, 18, 42, 43, 48, 49, 50, 63]);

  const LIT = new Set([10, 11, 16, 17, 18]);                                         // the textures with lights: only these show a part's own `glow` colour

  // the editor shows texture 15 as 13 (15.1 shows the real 15) and 31 is the same as 63
  function canon(raw) {
    const t = raw === 15 ? 13 : Math.floor(raw);
    if (t === 111) return 39;                                                       // 111 is the rainbow (the KEST ships use it): drawn like tile 39
    return t === 31 ? 63 : (t >= 0 && t < 64 ? t : 0);
  }
  // A texture number with a decimal part (3.9 on the Aries, 10.24 on the Xenon...) is not a different texture: the ship editor reads the sheet at
  // `number * 1/8` across, so the decimal part slides the window sideways over the sheet. 3.9 shows (almost) texture 4, 10.5 the right half of 10 next to
  // the left half of 11. `frac` is that slide (0 to 0.99), in tiles; the tint follows whichever tile fills most of the window.
  const tile = raw => {
    const t = canon(raw), frac = Math.max(0, Math.min(.999, raw - Math.floor(raw))), col = t % COLS, row = Math.floor(t / COLS);
    const near = frac < .5 ? t : row * COLS + (col + 1) % COLS;
    return { t, col, row, frac, tint: TINTED.has(near) ? 1 : 0, lit: LIT.has(near) };
  };

  function rng(seed) { let x = seed; return () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296; }
  const hex = c => [1, 2, 3].map(i => parseInt(c[i], 16) * 17);                       // '#ccc' -> [204, 204, 204]
  const hsl = (h, s, l) => [0, 8, 4].map(n => { const k = (n + h * 12) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });

  // One texture as TW x TH pixels (red, green, blue, light). The body of a ship shows the whole width and the heights .1 to .9 of a tile, so the picture (0 to 1 both ways,
  // its top towards the front of the body) is laid over that part, and what touches its edge goes on into the margin.
  function paint(n) {
    const d = new Float32Array(4 * TW * TH), Y0 = .1 * TH, YS = .8 * TH;
    // a rectangle with soft pixel edges; to: 0 = surface, 1 = light; a: how much it covers
    const rect = (x, y, w, h, c, a = 1, to = 0) => {
      const edge = (v, size, whole) => (v <= 0 ? -1e4 : v >= 1 ? 1e4 : v * size + whole), x0 = edge(x, TW, 0), x1 = edge(x + w, TW, 0), y0 = edge(y, YS, Y0), y1 = edge(y + h, YS, Y0);
      for (let j = Math.max(0, Math.floor(y0)); j < Math.min(TH, y1); j++) for (let i = Math.max(0, Math.floor(x0)); i < Math.min(TW, x1); i++) {
        const k = a * (Math.min(i + 1, x1) - Math.max(i, x0)) * (Math.min(j + 1, y1) - Math.max(j, y0));
        const o = 4 * (j * TW + i); if (to) d[o + 3] += (c - d[o + 3]) * k; else for (let q = 0; q < 3; q++) d[o + q] += (c[q] - d[o + q]) * k;
      }
    };
    const each = fn => { for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) fn((i + .5) / TW, (j + .5 - Y0) / YS, 4 * (j * TW + i)); };
    const fill = c => rect(-1, -1, 3, 3, typeof c === 'string' ? hex(c) : c), box = (x, y, w, h, c) => rect(x, y, w, h, hex(c));
    const put = (o, c, k) => { for (let q = 0; q < 3; q++) d[o + q] += (c[q] - d[o + q]) * k; };
    // a lamp: its own rectangle and a round glow about it
    const lamp = (x, y, w, h, on = true) => {
      const cx = x + w / 2, cy = y + h / 2, R = Math.max(w, h);
      each((u, v, o) => { const r = Math.hypot(u - cx, v - cy) / R; if (r < 1) d[o + 3] = Math.min(255, d[o + 3] + 255 * (on ? .7 : .3) * (1 - r)); });
      rect(x, y, w, h, on ? 255 : 68, 1, 1);
    };
    const flat = { 0: '#fff', 1: '#ccc', 2: '#999', 3: '#666', 4: '#333', 5: '#000', 6: '#fda', 7: '#456' }[n];
    if (flat) fill(flat);
    else switch (n) {
      case 8: fill('#666'); for (const x of [.1, .6]) { box(x, .1, .3, .8, '#ccc'); box(x + .05, .15, .2, .7, '#333'); } break;                    // two framed dark slots
      case 9:                                                                                                                                       // windows in a riveted frame
        fill('#ddd'); for (const x of [.05, .55]) { box(x, .05, .4, .9, '#000'); box(x + .01, .06, .38, .88, '#345'); }
        each((u, v, o) => { const a = Math.round(u * 2) / 2, b = Math.round(v), i = Math.round(u * 10) / 10, j = Math.round(v * 10) / 10, r = Math.min(Math.hypot(u - a, v - j), Math.hypot(u - i, v - b)); put(o, hex('#333'), Math.max(0, Math.min(1, (.0155 - r) / .006))); }); break;
      case 10: {                                                                                                                                    // two black strips with rows of lamps
        fill('#ccc'); const r = rng(10); for (const x of [.1, .7]) box(x, .1, .2, .76, '#111');
        for (const x of [.16, .24, .76, .84]) for (let i = 0; i < 9; i++) lamp(x - .02, .14 + .08 * i, .04, .04, r() < .9); break;
      }
      case 11: case 18: {                                                                                                                           // a framed panel between two rows of lamps
        const dark = n === 18, line = dark ? '#ccc' : '#222', edge = dark ? '#000' : '#fff'; fill(dark ? '#333' : '#ccc');
        box(-1, -1, 3, 1.1, line); for (const [x, w] of dark ? [] : [[.21, .18], [.61, .18]]) box(x, -1, w, 1.08, '#fff');
        if (dark) for (const x of [.21, .6]) box(x, -1, .19, 1.08, '#111'); box(-1, .9, 3, 2, line); box(-1, .92, 3, 2, edge); for (const x of [.2, .5, .8]) box(x - .01, .9, .02, 1, line);
        box(.075, .225, .85, .55, dark ? '#bbb' : '#333'); box(.125, .275, .75, .45, dark ? '#333' : '#ccc');
        for (const x of [0, .4, .8]) box(x, .8, .2, .1, dark ? '#ccc' : '#222'); if (dark) box(.61, .8, .18, .1, '#222');
        for (const [x, y] of dark ? [[.3, .05], [.7, .05], [.1, .05], [.7, .85], [.9, .85], [.1, .85]] : [[.1, .05], [.5, .05], [.9, .05], [.1, .85], [.5, .85], [.9, .85]]) lamp(x - .05, y - .025, .1, .05); break;
      }
      case 12: fill('#ccc'); box(-1, -1, 3, 1.05, '#222'); for (let i = 0; i < 10; i++) box(i / 10 - .005, 0, .05, 2, '#222'); break;                // wide bars
      case 13: fill('#333'); for (let i = 0; i < 10; i++) box(.09 + i / 10, -1, .02, 3, '#fff'); break;                                            // thin pale lines
      case 14:                                                                                                                                      // a solar panel of four cells
        each((u, v, o) => { const r = Math.hypot((u * 2 % 1) - .5, ((v + 1) * 2 % 1) - .5) / .72; put(o, [47, 89, 158], 1); put(o, [5, 18, 69], Math.min(1, r)); if (((v + 1) * 20) % 1 < .16) put(o, [147, 197, 216], .1); });
        for (const x of [.195, .395, .595, .795]) rect(x - .006, -1, .012, 3, hex('#9cd'), .8);
        for (const a of [0, .5, 1]) { rect(a - .018, -1, .036, 3, [56, 58, 74]); rect(-1, a - .018, 3, .036, [56, 58, 74]); }
        each((u, v, o) => { const r = Math.abs(u - Math.round(u * 2) / 2) + Math.abs(v - Math.round(v * 2) / 2); put(o, [0, 0, 0], Math.max(0, Math.min(1, (.1 - r) / .008))); }); break;
      case 15: fill('#222'); each((u, v, o) => { const a = (u * 16 + v * 16 + 64) % 2 < 1, b = (u * 16 - v * 16 + 64) % 2 < 1; put(o, hex(a === b ? '#333' : '#111'), 1); }); break;      // a dark diagonal weave
      case 16: {                                                                                                                                    // a grid with lamps behind some of its holes
        fill('#aaa'); const r = rng(16);
        for (let j = -1; j < 10; j++) for (let i = -1; i < 10; i++) { const x = .05 + i / 10, y = .05 + j / 10; rect(x, y, .07, .07, [0, 0, 0]); if (r() < .4) lamp(x, y, .06, .06, r() < .7); } break;
      }
      case 17: {                                                                                                                                    // dark at the front, all light behind, with two rows of lit windows
        fill('#111'); each((u, v, o) => { d[o + 3] = 255 * Math.max(0, Math.min(1, v / .6)); });
        for (const y of [.15, .35]) for (let i = 0; i <= 5; i++) rect(i / 5 - .05, y, .1, .1, 255, 1, 1); break;
      }
      case 39: each((u, v, o) => put(o, hsl(u % 1, .7, .5), 1)); break;                                                                              // every hue
      case 62: fill(hsl(0, .7, .5)); break;
      case 63: fill([255, 0, 0]); break;                                                                                                            // the ship color
      case 42: fill('#ccc'); for (const x of [.12, .2, .7, .78]) for (let i = 0; i < 8; i++) lamp(x, .1 + i * .103, .06, .035); break;
      case 43: fill('#ccc'); for (const x of [.12, .5, .88]) lamp(x - .05, .86, .1, .05); break;
      case 48: { fill('#ccc'); const r = rng(48); for (let i = 0; i < 40; i++) lamp(r() * .93, .1 + Math.floor(r() * 9) * .07, .05, .04, r() < .7); break; }
      case 49: fill('#fff'); rect(-1, -1, 3, 1.06, 255, 1, 1); break;
      case 50: fill('#ccc'); for (const [x, y] of [[.1, .88], [.74, .85], [.92, .88]]) lamp(x - .045, y - .025, .09, .05); break;
      default: { const l = 104 + ((n * 37) % 7) * 9; fill([l, l + 4, l + 10]); }                                                                     // numbers that the editor does not show
    }
    return Uint8ClampedArray.from(d);
  }

  // All 64 textures: 8 columns x 8 rows of TW x TH tiles, number n at column n % 8, row floor(n / 8), four bytes a pixel as in paint()
  let made = null;
  function sheet() {
    if (made) return made;
    const w = COLS * TW, data = new Uint8ClampedArray(4 * w * ROWS * TH);
    for (let n = 0; n < COLS * ROWS; n++) { const t = paint(n), x = (n % COLS) * TW, y = Math.floor(n / COLS) * TH; for (let j = 0; j < TH; j++) data.set(t.subarray(4 * j * TW, 4 * (j + 1) * TW), 4 * ((y + j) * w + x)); }
    return made = { w, h: ROWS * TH, data };
  }
  // The same sheet as a flat picture (opaque), for chips and exports: what follows the ship color is red there. `put` in the lights: pale red over the surface.
  function flatSheet() {
    const { w, h, data } = sheet(), out = new Uint8ClampedArray(data.length);
    for (let i = 0; i < data.length; i += 4) {
      const ship = data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 0, l = data[i + 3] / 255, c = ship ? [217, 38, 38] : [data[i], data[i + 1], data[i + 2]];
      out[i] = c[0] + (255 - c[0]) * l; out[i + 1] = c[1] + (150 - c[1]) * l; out[i + 2] = c[2] + (150 - c[2]) * l; out[i + 3] = 255;
    }
    return { w, h, data: out };
  }
  function atlas(cv = document.createElement('canvas')) {
    const f = flatSheet(); cv.width = f.w; cv.height = f.h; const g = cv.getContext('2d'), im = g.createImageData(f.w, f.h); im.data.set(f.data); g.putImageData(im, 0, 0); return cv;
  }
  return { atlas, sheet, flatSheet, paint, tile, canon, TW, TH, COLS, ROWS, TINTED, LIT };
});
