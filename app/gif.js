// A small GIF writer for the turning picture of a ship: all frames share one palette of up to 255 colours (the most used ones, from the pictures themselves),
// index 255 is kept for nothing, the frames loop for ever. No library: LZW coding as the GIF format describes it.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GifWriter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // frames: list of RGBA arrays (Uint8ClampedArray, w*h*4), delay in 1/100 s. Returns the file as a Uint8Array.
  function encode(frames, w, h, delay) {
    const hist = new Map();
    for (const f of frames) for (let i = 0; i < f.length; i += 8) { const k = ((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3); hist.set(k, (hist.get(k) || 0) + 1); }
    const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 255).map(e => e[0]);
    const pal = top.map(k => [((k >> 10) & 31) << 3 | 4, ((k >> 5) & 31) << 3 | 4, (k & 31) << 3 | 4]); while (pal.length < 256) pal.push([0, 0, 0]);
    const cache = new Map(), near = k => {
      let c = cache.get(k); if (c !== undefined) return c;
      const r = ((k >> 10) & 31) << 3 | 4, g = ((k >> 5) & 31) << 3 | 4, b = (k & 31) << 3 | 4; let best = 0, bd = 1e9;
      for (let i = 0; i < top.length; i++) { const p = pal[i], d = (p[0] - r) * (p[0] - r) + (p[1] - g) * (p[1] - g) + (p[2] - b) * (p[2] - b); if (d < bd) { bd = d; best = i; } }
      cache.set(k, best); return best;
    };
    const out = []; const u16 = v => out.push(v & 255, (v >> 8) & 255);
    out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); u16(w); u16(h); out.push(0xf7, 0, 0);                                                   // header, screen, global colour table of 256
    for (const p of pal) out.push(p[0], p[1], p[2]);
    out.push(0x21, 0xff, 0x0b, 0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, 3, 1, 0, 0, 0);                         // loop for ever
    for (const f of frames) {
      out.push(0x21, 0xf9, 4, 0, delay & 255, (delay >> 8) & 255, 0, 0);                                                                  // frame delay
      out.push(0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0);
      const idx = new Uint8Array(w * h);
      for (let i = 0, j = 0; j < idx.length; i += 4, j++) idx[j] = near(((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3));
      lzw(idx, out);
    }
    out.push(0x3b);
    return Uint8Array.from(out);
  }
  function lzw(idx, out) {
    const MIN = 8; out.push(MIN);
    let clear = 1 << MIN, end = clear + 1, next = end + 1, bits = MIN + 1, dict = new Map(), buf = 0, nbuf = 0; const bytes = [];
    const put = code => { buf |= code << nbuf; nbuf += bits; while (nbuf >= 8) { bytes.push(buf & 255); buf >>= 8; nbuf -= 8; } };
    put(clear); let cur = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const c = idx[i], key = cur * 256 + c, hit = dict.get(key);
      if (hit !== undefined) { cur = hit; continue; }
      put(cur);
      if (next < 4096) { dict.set(key, next++); if (next > (1 << bits) && bits < 12) bits++; }
      else { put(clear); dict = new Map(); next = end + 1; bits = MIN + 1; }
      cur = c;
    }
    put(cur); put(end); if (nbuf > 0) bytes.push(buf & 255);
    for (let i = 0; i < bytes.length; i += 255) { const n = Math.min(255, bytes.length - i); out.push(n); for (let k = 0; k < n; k++) out.push(bytes[i + k]); }
    out.push(0);
  }
  return { encode };
});
