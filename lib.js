// Small pure helpers for main.js (kept apart so they can be tested without Electron).
const path = require('path');
const fs = require('fs');

// A studio://app/some/file URL path -> a file inside `root`, or null when it points outside it.
function resolveAppPath(root, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath || '/'); } catch (e) { return null; }
  if (p.includes('\0')) return null;
  if (p === '/' || p === '') p = '/index.html';
  const full = path.normalize(path.join(root, p));
  const rel = path.relative(root, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return full;
}

// name.ext -> name (1).ext, name (2).ext ... when the file already exists in dir.
function uniquePath(dir, name, exists = fs.existsSync) {
  const ext = path.extname(name), base = path.basename(name, ext);
  let n = 0, out = path.join(dir, name);
  while (exists(out)) out = path.join(dir, `${base} (${++n})${ext}`);
  return out;
}

// Keeps a saved window rectangle only if it is still (mostly) on a screen.
function usableBounds(b, displays) {
  if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 400 || b.height < 300) return null;
  const cx = b.x + b.width / 2, cy = b.y + 40;
  const on = displays.some(d => cx >= d.x && cx <= d.x + d.width && cy >= d.y && cy <= d.y + d.height);
  return on ? { x: b.x, y: b.y, width: b.width, height: b.height } : { width: b.width, height: b.height };
}

module.exports = { resolveAppPath, uniquePath, usableBounds };
