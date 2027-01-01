// Panel textures for the 3D preview, drawn here with the 2D canvas to look like the texture chart of the Starblast ship editor:
// grays 0-5, flat misc colors 6-9 and 12-15, lit panels 10, 11, 16, 17, 18, whites 42-50, a rainbow 39, a fixed red 62 and the plain
// ship-color texture 63. These are new drawings of the same kind of patterns, not the game's image files.
// Textures that follow the ship color are drawn with red marking the part that changes; the viewer swaps red for the ship color.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShipTextures = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TW = 256, TH = 64, COLS = 8, ROWS = 8;
  const GREY = [200, 166, 133, 96, 44, 6];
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

  const rgb = (r, g, b) => `rgb(${r},${g},${b})`;
  function rng(seed) { let x = seed; return () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296; }

  function draw(g, n) {                                   // g: 2D context already translated to the tile's corner
    const W = TW, H = TH;
    const fill = (c, x = 0, y = 0, w = W, h = H) => { g.fillStyle = c; g.fillRect(x * W, y * H, w * W, h * H); };
    const dashes = (c, rows, xs, y0, y1, w) => { g.fillStyle = c; for (let r = 0; r < rows; r++) for (const x of xs) g.fillRect(x * W, (y0 + (y1 - y0) * r / Math.max(1, rows - 1)) * H, w * W, Math.max(1, H * 0.035)); };
    // a lit dash as the game draws it: a dark rim round a pale pink core that is brightest in the middle and fades towards its ends (the red part follows the ship colour)
    const glow = (x, y, w, h, pale) => {
      const X = x * W, Y = y * H, WW = w * W, HH = Math.max(2, h * H);
      g.fillStyle = rgb(70, 26, 26); g.fillRect(X, Y - HH * .18, WW, HH * 1.36);
      const gr = g.createLinearGradient(X, 0, X + WW, 0); gr.addColorStop(0, 'rgb(110,40,40)'); gr.addColorStop(.18, 'rgb(240,120,118)'); gr.addColorStop(.5, pale ? 'rgb(255,215,210)' : 'rgb(255,160,152)'); gr.addColorStop(.82, 'rgb(240,120,118)'); gr.addColorStop(1, 'rgb(110,40,40)');
      g.fillStyle = gr; g.fillRect(X, Y, WW, HH);
    };
    if (n >= 0 && n <= 5) return fill(rgb(GREY[n], GREY[n], GREY[n]));
    switch (n) {
      case 6: return fill(rgb(200, 173, 132));
      case 7: return fill(rgb(53, 70, 90));
      case 8: {                                            // gray with two framed dark windows
        fill(rgb(112, 112, 116));
        for (const cx of [.245, .735]) { fill(rgb(168, 168, 170), cx - .15, .1, .3, .8); fill(rgb(40, 40, 42), cx - .1, .15, .2, .7); }
        return;
      }
      case 9: {                                            // dark blue windows with light frames and a ticked divider
        fill(rgb(188, 188, 194));
        for (const x0 of [.05, .54]) fill(rgb(40, 56, 72), x0, .1, .4, .8);
        g.fillStyle = rgb(90, 90, 96); for (let i = 0; i < 12; i++) g.fillRect(.47 * W, (.12 + i * .066) * H, .06 * W, 1);
        return;
      }
      case 12: {                                           // soft vertical light bars on dark
        fill(rgb(24, 24, 27));
        for (let i = 0; i < 8; i++) { const x = (i + .08) / 8 * W, w = W / 8 * .6, gr = g.createLinearGradient(x, 0, x + w, 0);
          gr.addColorStop(0, 'rgb(90,90,94)'); gr.addColorStop(.5, 'rgb(170,170,174)'); gr.addColorStop(1, 'rgb(90,90,94)'); g.fillStyle = gr; g.fillRect(x, 0, w, H); }
        return;
      }
      case 13: {                                           // dark with thin pale stripes
        fill(rgb(54, 54, 58));
        g.fillStyle = rgb(190, 190, 194); for (let i = 0; i < 10; i++) g.fillRect(((i + .5) / 10) * W - 1.5, 0, 3, H);
        return;
      }
      case 14: {                                           // blue lens shapes with light vertical lines
        fill(rgb(22, 52, 104));
        for (const [y0, y1] of [[.04, .5], [.5, .96]]) { const gr = g.createLinearGradient(0, y0 * H, 0, y1 * H);
          gr.addColorStop(0, 'rgb(20,50,100)'); gr.addColorStop(.5, 'rgb(44,92,160)'); gr.addColorStop(1, 'rgb(20,50,100)'); g.fillStyle = gr; g.fillRect(0, y0 * H, W, (y1 - y0) * H); }
        g.fillStyle = rgb(120, 170, 220); for (const x of [.19, .39, .6, .8]) g.fillRect(x * W - 1, 0, 2, H);
        return;
      }
      case 15: { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgb(48,48,55)'); gr.addColorStop(1, 'rgb(28,28,34)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); return; }
      case 39: { const gr = g.createLinearGradient(0, 0, W, 0);
        [[0, 'hsl(40,75%,42%)'], [.15, 'hsl(75,75%,38%)'], [.3, 'hsl(120,75%,38%)'], [.5, 'hsl(180,65%,42%)'], [.7, 'hsl(240,70%,42%)'], [.85, 'hsl(275,65%,40%)'], [1, 'hsl(300,65%,42%)']].forEach(([p, c]) => gr.addColorStop(p, c));
        g.fillStyle = gr; g.fillRect(0, 0, W, H); return; }
      case 62: return fill(rgb(168, 32, 32));
      case 63: return fill(rgb(220, 40, 40));
      case 10: {                                           // gray with two black panels of glowing red light lines
        fill(rgb(158, 158, 162));
        for (const x0 of [.1, .685]) { fill(rgb(18, 14, 14), x0, .06, .22, .8); for (const dx of [.02, .115]) for (let r = 0; r < 9; r++) glow(x0 + dx, .1 + r * .082, .085, .05); }
        fill(rgb(120, 120, 124), 0, .93, 1, .07); return;
      }
      case 11: case 18: {                                  // gray with three glowing dashes on top and bottom and a framed inset between them
        const dark = n === 18;
        fill(rgb(160, 160, 164));
        fill(rgb(44, 44, 46), 0, .02, 1, .05); fill(rgb(dark ? 150 : 214, dark ? 150 : 214, dark ? 154 : 218), 0, .12, 1, .03);
        for (const [x0, x1] of [[0, .19], [.4, .6], [.81, 1]]) glow(x0, .07, x1 - x0, .1, dark);
        fill(rgb(48, 48, 50), 0, .3, 1, .03); fill(rgb(48, 48, 50), 0, .69, 1, .03);
        fill(rgb(dark ? 44 : 164, dark ? 44 : 164, dark ? 46 : 168), .12, .33, .76, .36);
        fill(rgb(44, 44, 46), .065, .3, .055, .42); fill(rgb(44, 44, 46), .88, .3, .055, .42);
        fill(rgb(54, 54, 56), 0, .76, 1, .03);
        for (const [x0, x1] of [[0, .19], [.4, .6], [.81, 1]]) glow(x0, .83, x1 - x0, .09, dark);
        return;
      }
      case 16: {                                           // dark rows with gray bars and scattered red dashes
        fill(rgb(28, 24, 24));
        g.fillStyle = rgb(120, 120, 124); for (let i = 0; i < 11; i++) g.fillRect((i / 10.5) * W, 0, .018 * W, H);
        const r = rng(16); g.fillStyle = rgb(240, 90, 90);
        for (let i = 0; i < 60; i++) g.fillRect(r() * W * .97, Math.floor(r() * 12) * H / 12 + 1, (.03 + r() * .06) * W, Math.max(1.5, H / 20));
        g.fillStyle = rgb(60, 52, 52); for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
        return;
      }
      case 17: {                                           // salmon fading to dark, with two rows of dashes
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgb(255,150,142)'); gr.addColorStop(.5, 'rgb(255,150,142)'); gr.addColorStop(.85, 'rgb(60,34,34)'); gr.addColorStop(1, 'rgb(30,26,26)');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        for (const y of [.62, .76]) dashes(rgb(255, 150, 142), 1, [.0, .15, .3, .46, .62, .78, .94].map(x => x + .01), y, y, .09);
        return;
      }
      case 42: { fill(rgb(204, 204, 204)); dashes(rgb(255, 225, 225), 8, [.12, .2, .7, .78], .08, .8, .06); return; }
      case 43: { fill(rgb(204, 204, 204)); g.fillStyle = rgb(255, 215, 215); for (const cx of [.12, .5, .92]) { g.beginPath(); g.ellipse(cx * W, .12 * H, .1 * W, .08 * H, 0, 0, 7); g.fill(); } return; }
      case 48: { fill(rgb(204, 204, 204)); const r = rng(48); g.fillStyle = rgb(255, 225, 225);
        for (let i = 0; i < 70; i++) g.fillRect(r() * W * .93, (.28 + Math.floor(r() * 9) * .07) * H, (.04 + r() * .06) * W, Math.max(1.5, H / 22));
        return; }
      case 49: { fill(rgb(255, 255, 255)); fill(rgb(255, 225, 225), 0, .94, 1, .06); return; }
      case 50: { fill(rgb(204, 204, 204)); g.fillStyle = rgb(255, 215, 215); for (const [cx, cy] of [[.1, .12], [.74, .15], [.92, .12]]) { g.beginPath(); g.ellipse(cx * W, cy * H, .09 * W, .07 * H, 0, 0, 7); g.fill(); } return; }
      default: { const l = 104 + ((n * 37) % 7) * 9; return fill(rgb(l, l + 4, l + 10)); }   // numbers the chart does not show
    }
  }

  // The top of a picture points to the front of a body (so the help of the ship editor says, and its pictures of December 2026 show it). The drawings below and the wiki's chart have
  // the tiles upside down, which shows on 11, 12, 17, 18, 42, 43 and 48 to 50: they are turned over on their way to the sheet.
  const over = g => ({ set fillStyle(v) { g.fillStyle = v; }, fillRect: (x, y, w, h) => g.fillRect(x, TH - y - h, w, h), createLinearGradient: (x0, y0, x1, y1) => g.createLinearGradient(x0, TH - y0, x1, TH - y1),
    beginPath: () => g.beginPath(), ellipse: (x, y, ...rest) => g.ellipse(x, TH - y, ...rest), fill: () => g.fill() });

  // one canvas holding all 64 textures: 8 columns x 8 rows of TW x TH tiles, number n at column n % 8, row floor(n / 8)
  // (cv: another canvas to draw on; the MCP server, which has no page, brings its own)
  function atlas(cv = document.createElement('canvas')) {
    cv.width = COLS * TW; cv.height = ROWS * TH;
    const g = cv.getContext('2d');
    for (let n = 0; n < COLS * ROWS; n++) {
      g.save(); g.translate((n % COLS) * TW, Math.floor(n / COLS) * TH); g.beginPath(); g.rect(0, 0, TW, TH); g.clip(); draw(over(g), n); g.restore();
    }
    return cv;
  }
  // The texture chart on the Starblast wiki (File:Ship_Editor_Textures.png) shows the game's own panels. The page reads that picture live
  // from the wiki and cuts the tiles out of it, so the preview matches the game; nothing is copied into this site. Where the picture is
  // not available, the drawn tiles above stay. Each group: texture numbers, left, width, and the row boundaries in the chart image.
  const CHART_URL = 'https://static.wikia.nocookie.net/starblastio_gamepedia_en/images/0/0f/Ship_Editor_Textures.png/revision/latest?cb=20200409210218';
  const CHART = [
    { ns: [0, 1, 2, 3, 4, 5], x: 8, w: 514, ys: [102, 170, 238, 307, 375, 441, 509] },
    { ns: [6, 7, 8, 9, 12, 13, 14, 15, 39, 62], x: 668, w: 514, ys: [102, 170, 238, 306, 376, 445, 518, 592, 665, 754, 834] },
    { ns: [10, 11, 16, 17, 18, 63], x: 1281, w: 514, ys: [94, 164, 233, 306, 385, 450, 531] },
    { ns: [42, 43, 48, 49, 50], x: 8, w: 444, ys: [903, 982, 1060, 1138, 1217, 1297] }
  ];
  // draws the chart's tiles over an atlas canvas (img: the loaded chart); returns how many tiles were replaced
  function fromChart(cv, img) {
    const g = cv.getContext('2d'); let n = 0;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    for (const grp of CHART) grp.ns.forEach((t, i) => {
      const y0 = grp.ys[i] + 2, y1 = grp.ys[i + 1] - 2;                       // skip the thin separator lines
      g.save(); g.translate((t % COLS) * TW, (Math.floor(t / COLS) + 1) * TH); g.scale(1, -1); g.drawImage(img, grp.x + 3, y0, grp.w - 6, y1 - y0, 0, 0, TW, TH); g.restore(); n++;
    });
    return n;
  }
  return { atlas, tile, canon, TW, TH, COLS, ROWS, TINTED, LIT, CHART, CHART_URL, fromChart };
});
