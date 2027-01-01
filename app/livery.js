// The new textures of the ship editor (December 2026), used by the `livery` of a part: plates, stripes, markings and lights, numbers 0 to 23 and 36 to 57.
// They are drawn here from plain shapes to look like those of the game: no picture of the game is used or stored. Every tile is made when it is first needed.
// As in textures.js red marks what follows the ship color. The top of a tile points to the front of a body; on a wing the left edge touches the ship and the bottom is the front.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShipLivery = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const S = 192, COLS = 8, ROWS = 8, LAST = 57;                                     // the size of a tile in pixels, and the sheet of them for the graphics card
  const has = n => Number.isInteger(n) && (n >= 0 && n <= 23 || n >= 36 && n <= LAST);
  const NUMBERS = Array.from({ length: LAST + 1 }, (_, n) => n).filter(has);
  const FIXED = new Set([6, 12, 15]);                                               // these have colors of their own; nothing in them follows the ship
  const LIT = new Set([10, 11, 16, 21, 36, 37, 38, 39, 55]);                        // these have lights, which show the `glow` of the part
  const WHITE = [212, 212, 216], GREY = [140, 140, 143], DARK = [58, 58, 62], RED = [214, 37, 38], BAND = [42, 46, 51], BLACK = [30, 33, 37], LAMP = [255, 150, 160];
  const LEVEL = .95;                                                                // how bright the tiles are beside the classic ones

  function pen(seed) {
    const d = new Float32Array(S * S * 3); let x = seed * 7919 + 13;
    const rnd = () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296;
    const dot = (px, py, c, a) => { const i = 3 * (py * S + px); for (let k = 0; k < 3; k++) d[i + k] += (c[k] - d[i + k]) * a; };
    // a shape: `far(x, y)` is the distance to its edge in tile units (negative inside); inside the box [x0, y0, x1, y1]; soft: how wide the edge fades (tile units)
    const shape = (x0, y0, x1, y1, far, c, a = 1, soft = 1 / S) => {
      for (let py = Math.max(0, Math.floor(y0 * S) - 1); py < Math.min(S, Math.ceil(y1 * S) + 1); py++) for (let px = Math.max(0, Math.floor(x0 * S) - 1); px < Math.min(S, Math.ceil(x1 * S) + 1); px++) {
        const t = .5 - far((px + .5) / S, (py + .5) / S) / soft; if (t > 0) dot(px, py, c, a * Math.min(1, t));
      }
    };
    const box = (X, Y, w, h, c, a) => shape(X, Y, X + w, Y + h, (u, v) => Math.max(X - u, u - X - w, Y - v, v - Y - h), c, a);
    const disc = (cx, cy, r, c, a) => shape(cx - r, cy - r, cx + r, cy + r, (u, v) => Math.hypot(u - cx, v - cy) - r, c, a);
    const ring = (cx, cy, r, w, c, a) => shape(cx - r, cy - r, cx + r, cy + r, (u, v) => Math.abs(Math.hypot(u - cx, v - cy) - r + w / 2) - w / 2, c, a);
    const halo = (cx, cy, r, c, a) => { for (let py = Math.max(0, Math.floor((cy - r) * S)); py < Math.min(S, (cy + r) * S); py++) for (let px = Math.max(0, Math.floor((cx - r) * S)); px < Math.min(S, (cx + r) * S); px++) { const t = 1 - Math.hypot((px + .5) / S - cx, (py + .5) / S - cy) / r; if (t > 0) dot(px, py, c, a * t * t * (3 - 2 * t)); } };
    // an angle pointing up: its tip at (cx, y), w to each side, dropping by h, t thick
    const roof = (cx, y, w, h, t, c, a) => shape(cx - w, y, cx + w, y + h + t, (u, v) => { const e = y + h * Math.abs(u - cx) / w; return Math.max(e - v, v - e - t, Math.abs(u - cx) - w); }, c, a);
    const fade = (x0, x1, y0, y1, f) => { for (let py = Math.round(y0 * S); py < Math.round(y1 * S); py++) for (let px = Math.round(x0 * S); px < Math.round(x1 * S); px++) { const c = f((px + .5) / S, (py + .5) / S); dot(px, py, c, 1); } };
    return { d, rnd, box, disc, ring, halo, roof, shape, fade };
  }
  const mul = (c, k) => c.map(v => Math.min(255, v * k));

  // rows: [top, height, number of plates across, shift of the row (0 .. 1 plate)]; every plate has its own shade, a dark seam and a light edge
  function plates(p, c, rows, edge = c === DARK ? [104, 104, 102] : mul(c, 1.06)) {
    const seam = mul(c, .5), w = 1.1 / 160;
    for (const [y, h, n, shift] of rows) for (let i = shift ? -1 : 0; i < n; i++) {
      const X = (i + shift) / n, W = 1 / n; p.box(X, y, W, h, mul(c, .965 + .07 * p.rnd()));
      p.box(X + w, y + w, W - 2 * w, w, edge, .8); p.box(X + w, y + w, w, h - 2 * w, edge, .8);
      p.box(X, y + h - w, W, w * 1.6, seam); p.box(X + W - w, y, w * 1.6, h, seam); if (y === 0) p.box(X, 0, W, w, seam, .5);
    }
  }
  const THREE = [[0, 1 / 3, 3, 0], [1 / 3, 1 / 3, 3, .5], [2 / 3, 1 / 3, 3, 0]], BIG = [[0, .5, 2, 0], [.5, .5, 2, .5]], WIDE = [[0, 1 / 3, 2, 0], [1 / 3, 1 / 3, 2, .5], [2 / 3, 1 / 3, 2, 0]], FOUR = [[0, 1 / 3, 4, 0], [1 / 3, 1 / 3, 4, .5], [2 / 3, 1 / 3, 4, 0]];
  const rivets = (p, nx, ny, c, a) => { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) p.disc((i + .5) / nx, (j + .5) / ny, .009, c, a); };
  const streaks = (p, n, c, a, long = .3) => { for (let i = 0; i < n; i++) p.box(p.rnd(), p.rnd() * .95, .006 + p.rnd() * .012, .06 + p.rnd() * long, c, a * (.4 + .6 * p.rnd())); };
  const lamp = (p, x, y, w, h, r) => { if (r) p.halo(x, y, r, LAMP, .75); p.box(x - w / 2, y - h / 2, w, h, [255, 176, 180]); };
  const red = (p, x, y, w, h) => p.box(x, y, w, h, [216, 44, 45], .95);

  const hull = p => { plates(p, WHITE, THREE); rivets(p, 6, 6, [110, 110, 114], .75); }, grey = p => { plates(p, GREY, THREE); rivets(p, 6, 6, [90, 90, 92], .8); }, dark = p => { plates(p, DARK, BIG); rivets(p, 4, 8, [130, 130, 130], .8); };
  const worn = p => { plates(p, WHITE, THREE); streaks(p, 46, [140, 134, 126], .55); for (let i = 0; i < 18; i++) { const x = p.rnd(), y = p.rnd(); p.box(x, y, .022, .014, [70, 70, 74], .9); p.box(x - .008, y + .009, .012, .01, [90, 90, 94], .7); } };
  const scratched = p => { plates(p, DARK, WIDE); streaks(p, 40, [28, 28, 30], .6); streaks(p, 34, [120, 121, 125], .55); };
  const wing = p => { plates(p, WHITE, FOUR); p.box(0, .215, 1, .016, [84, 84, 86]); p.box(0, .231, 1, .006, [232, 232, 236]); for (const x of [.25, .5, .75]) p.box(x - .004, 0, .01, .22, [60, 60, 62]); };
  const front = p => { plates(p, WHITE, [[0, .5, 4, 0], [.5, .3, 4, .5]]); p.box(0, .8, 1, .035, [230, 234, 236]); p.box(0, .835, 1, .165, BAND); for (const x of [.125, .375, .625, .875]) lamp(p, x, .92, .066, .036, .085); };

  const DRAW = {
    0: hull, 1: grey, 2: dark, 3: p => plates(p, RED, THREE),
    4: p => { plates(p, RED, [[0, .5, 3, 0], [.5, .5, 3, .5]]); for (const y of [.25, .75]) p.roof(.5, y, .2, .12, .06, [20, 4, 5]); },
    5: p => { plates(p, WHITE, FOUR); p.box(.4, 0, .2, 1, [36, 40, 43]); red(p, .36, 0, .022, 1); red(p, .618, 0, .022, 1); },
    6: p => { scratched(p); p.shape(0, 0, 1, .215, (u, v) => v - .215, [20, 20, 22]); p.shape(0, 0, 1, .215, (u, v) => { const k = ((u + v) * 8 % 1 + 1) % 1; return Math.max(v - .215, (Math.abs(k - .5) - .25) / 11); }, [232, 180, 26]); },
    7: p => { plates(p, WHITE, THREE); const c = [34, 37, 41];                       // the number 47 in stencil strokes
      for (const [x, y, w, h] of [[.3, .305, .07, .165], [.325, .465, .195, .065], [.47, .305, .07, .165], [.47, .525, .07, .165], [.68, .28, .195, .065], [.825, .305, .07, .165], [.825, .525, .07, .165]]) p.box(x, y, w, h, c); red(p, .25, .8, .5, .038); },
    8: p => { p.box(0, 0, 1, 1, [74, 80, 88]); p.box(.11, .07, .78, .86, [16, 18, 20]); p.box(.125, .085, .75, .83, [24, 26, 29]); for (let i = 0; i < 9; i++) { const y = .092 + i * .0935; p.box(.13, y, .74, .03, [112, 119, 128]); p.box(.13, y, .74, .01, [146, 153, 161]); p.box(.13, y + .03, .74, .02, [12, 13, 15]); } },
    9: p => { p.box(0, 0, 1, 1, [58, 63, 70]); p.box(.07, .09, .86, .82, [43, 46, 51]); p.box(.088, .108, .824, .784, [13, 14, 16]);
      p.shape(.088, .108, .912, .892, (u, v) => { const a = ((u + v) * 17 % 1 + 1) % 1, b = ((u - v) * 17 % 1 + 1) % 1; return Math.max((Math.min(Math.abs(a - .5), Math.abs(b - .5)) - .07) / 24, .088 - u, u - .912, .108 - v, v - .892); }, [66, 70, 76]); },
    10: p => { plates(p, WHITE, [[0, .36, 3, 0], [.64, .36, 3, .5]]); p.box(0, .36, 1, .28, BAND); [0, 1, 0, 0, 1, 1].forEach((on, i) => { const x = (i + .5) / 6; p.disc(x, .5, .08, [140, 150, 160]); p.disc(x, .5, .068, [30, 32, 36]); p.disc(x, .5, .06, on ? [255, 152, 164] : [82, 58, 68]); }); },
    11: p => { plates(p, WHITE, THREE); for (let i = 0; i < 5; i++) p.halo(.5, .1 + i * .2, .19, [255, 236, 238], 1); p.box(.44, 0, .12, 1, [70, 52, 57]); for (let i = 0; i < 5; i++) { p.halo(.5, .1 + i * .2, .08, LAMP, .5); lamp(p, .5, .1 + i * .2, .055, .08); } },
    12: p => { const K = [[0, [122, 126, 134]], [.25, [122, 120, 120]], [.6, [128, 98, 76]], [.78, [88, 82, 88]], [1, [62, 76, 112]]];
      p.fade(0, 1, 0, 1, (u, v) => { let i = 0; while (v > K[i + 1][0]) i++; const t = (v - K[i][0]) / (K[i + 1][0] - K[i][0]), q = (u * 12 + .08) % 1, k = q < .2 ? .28 : 1 - .22 * Math.abs(q - .6); return K[i][1].map((a, j) => (a + (K[i + 1][1][j] - a) * t) * k); }); p.box(0, .038, 1, .026, [176, 184, 194], .75); },
    13: worn, 14: scratched,
    15: p => { p.fade(0, 1, 0, 1, (u, v) => { const t = Math.max(0, 1 - Math.hypot(u, v * .9) / .62); return [27 + 34 * t, 44 + 52 * t, 66 + 60 * t]; }); for (const [x, y, w, h] of [[0, .02, 1, .05], [0, .93, 1, .05], [.47, 0, .06, 1]]) p.box(x, y, w, h, BAND); },
    16: front, 17: wing,
    18: p => { plates(p, RED, FOUR); p.box(0, .218, 1, .02, [20, 3, 4]); p.roof(.7, .5, .15, .09, .06, [20, 4, 5]); },
    19: p => { plates(p, RED, [[0, 1 / 3, 1, 0], [1 / 3, 1 / 3, 6, 0], [2 / 3, 1 / 3, 1, 0]]); for (const x of [.305, .665]) p.box(x, 0, .034, 1, [14, 2, 3]); },
    20: p => { p.box(0, 0, 1, 1, [46, 50, 56]); for (let i = 0; i < 6; i++) { p.box(i / 6, .12, 1 / 6, .76, i % 2 ? [60, 65, 72] : [68, 76, 83]); for (const y of [.25, .75]) p.box((i + .5) / 6 - .011, y - .011, .022, .022, [158, 166, 172]); } p.box(0, .46, 1, .08, [126, 133, 141]); },
    21: p => { p.box(0, 0, 1, 1, [46, 50, 56]); for (let i = 0; i < 8; i++) p.box(.2, .025 + i * .125, .6, .02, [98, 106, 114]); p.box(.46, 0, .08, 1, [18, 19, 21]); for (const i of [0, 1, 2, 3, 4, 5, 7]) lamp(p, .5, .062 + i * .125, .038, .038, .06); },
    22: p => { plates(p, WHITE, THREE); p.ring(.5, .46, .22, .042, [32, 35, 40]); p.shape(.4, .34, .6, .53, (u, v) => Math.max(v - .53, Math.abs(u - .5) - (v - .335) * .51), [32, 35, 40]); p.box(.3, .75, .4, .032, [32, 35, 40]); p.box(.36, .82, .28, .032, [32, 35, 40]); },
    23: p => { plates(p, RED, THREE); p.ring(.5, .46, .22, .042, [20, 4, 5]); p.shape(.4, .34, .6, .53, (u, v) => Math.max(v - .53, Math.abs(u - .5) - (v - .335) * .51), [20, 4, 5]); },
    36: p => { p.fade(0, 1, 0, 1, u => { const t = Math.max(0, 1 - Math.max(0, Math.abs(u - .5) - .05) / .14); return BAND.map((a, k) => a + ([150, 84, 92][k] - a) * t * t); }); p.box(.45, 0, .1, 1, [255, 255, 255]); },
    37: p => { plates(p, DARK, BIG); ['011111', '011010', '110100', '111001', '100111'].forEach((r, j) => [...r].forEach((on, i) => p.box((i + .5) / 6 - .032, .1 + j * .2 - .037, .064, .074, +on ? [255, 158, 168] : [14, 24, 34]))); },
    38: p => { plates(p, DARK, BIG); for (const y of [.2, .5, .8]) lamp(p, .5, y, .08, .08, .13); },
    39: p => { p.box(0, 0, 1, 1, [32, 37, 44]); p.box(.2, .12, .6, .76, [184, 200, 230]); p.box(.212, .132, .576, .736, [255, 255, 255]); for (let i = 0; i < 4; i++) { const y = .27 + i * .152; p.box(.2, y - .011, .6, .022, [188, 84, 96]); for (const x of [.2, .788]) p.box(x, y - .008, .012, .016, [20, 20, 26]); } },
    40: p => { hull(p); red(p, .43, 0, .14, 1); }, 41: p => { hull(p); red(p, 0, 0, 1, .4); }, 42: p => { hull(p); p.roof(.5, .1, .5, .325, .155, [216, 44, 45], .95); },
    43: p => { worn(p); red(p, .27, 0, .13, 1); }, 44: p => { worn(p); red(p, 0, .42, 1, .16); }, 45: p => { worn(p); red(p, 0, 0, 1, .4); },
    46: p => { grey(p); red(p, .43, 0, .14, 1); }, 47: p => { grey(p); red(p, 0, 0, 1, .4); }, 48: p => { grey(p); red(p, 0, .42, 1, .16); },
    49: p => { dark(p); red(p, .43, 0, .14, 1); }, 50: p => { dark(p); red(p, 0, 0, 1, .4); }, 51: p => { dark(p); red(p, 0, .42, 1, .16); },
    52: p => { wing(p); red(p, 0, .75, 1, .25); }, 53: p => { wing(p); red(p, .72, 0, .28, 1); }, 54: p => { wing(p); p.shape(0, 0, 1, 1, (u, v) => Math.min(.72 - u, .75 - v), [216, 44, 45], .95); },
    55: p => { front(p); red(p, .72, 0, .28, .835); }, 56: p => { scratched(p); red(p, .72, 0, .28, 1); }, 57: p => { scratched(p); red(p, 0, .75, 1, .25); },
  };

  const made = new Map();
  // the picture of livery n: S x S pixels, four bytes each
  function pixels(n) {
    let out = made.get(n); if (out) return out; if (!has(n)) return null;
    const p = pen([13, 43, 44, 45].includes(n) ? 13 : [6, 14, 56, 57].includes(n) ? 14 : n < 36 ? n : [40, 41, 42].includes(n) ? 0 : [46, 47, 48].includes(n) ? 1 : n >= 52 && n <= 54 ? 17 : n === 55 ? 16 : 2);   // (a marked tile has the plates of the plain one)
    DRAW[n](p); out = new Uint8ClampedArray(S * S * 4); for (let i = 0, j = 0; i < p.d.length; i += 3, j += 4) { out[j] = p.d[i] * LEVEL; out[j + 1] = p.d[i + 1] * LEVEL; out[j + 2] = p.d[i + 2] * LEVEL; out[j + 3] = 255; }
    made.set(n, out); return out;
  }
  // where livery n is on the sheet, whether it follows the ship color and whether it has lights; null for a number that does not exist
  const tile = n => (has(n) ? { col: n % COLS, row: Math.floor(n / COLS), tint: FIXED.has(n) ? 0 : 1, lit: LIT.has(n) } : null);
  // the average color of a tile, for the view without WebGL: [grey, grey, grey], how much of the ship color is on it (0 .. 1)
  const flats = new Map();
  function flat(n, ship) {
    let f = flats.get(n); if (!f) { const p = pixels(n); if (!p) return null; const sum = [0, 0, 0, 0]; for (let i = 0; i < p.length; i += 4) { const low = Math.min(p[i + 1], p[i + 2]), red = FIXED.has(n) ? 0 : Math.max(0, p[i] - low); sum[0] += p[i] - red; sum[1] += p[i + 1]; sum[2] += p[i + 2]; sum[3] += red; } f = sum.map(v => v * 4 / p.length); flats.set(n, f); }
    return [0, 1, 2].map(k => Math.min(255, f[k] + ship[k] * f[3] / 255));
  }
  return { flat, S, COLS, ROWS, NUMBERS, FIXED, LIT, has, tile, pixels };
});
