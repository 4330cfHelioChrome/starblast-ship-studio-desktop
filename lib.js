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

// The ship file named on the command line (double-click with "Open with", or `program file.txt`), if any.
const OPENABLE = /\.(txt|js|json|coffee)$/i;
function fileFromArgv(argv, exists = fs.existsSync, isFile = p => fs.statSync(p).isFile()) {
  for (const a of argv.slice(1)) {
    if (!a || a.startsWith('-') || !OPENABLE.test(a)) continue;
    try { if (exists(a) && isFile(a)) return path.resolve(a); } catch (e) {}
  }
  return null;
}

// The recent-files list: newest first, no repeats, at most `max`.
function pushRecent(list, file, max = 10) { return [file, ...(list || []).filter(x => x !== file)].slice(0, max); }

// A path inside the ship library folder: `rel` (like "Clan ships/fighters") joined to `root`, or null when it would leave the library.
function resolveInside(root, rel) {
  if (typeof rel !== 'string' || rel.includes('\0')) return null;
  const full = path.resolve(root, rel === '' ? '.' : rel), back = path.relative(root, full);
  if (back.startsWith('..') || path.isAbsolute(back)) return null;
  return full;
}

// The name for a new folder, or null if it is not a plain, usable name.
function safeFolderName(name) {
  const n = String(name || '').trim();
  if (!n || n.length > 80 || /[<>:"/\\|?*\x00-\x1f]/.test(n) || /^\.+$/.test(n) || /[. ]$/.test(n)) return null;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n)) return null;
  return n;
}

// Entries of one library folder: sub folders first (A to Z), then ship files (newest first or by name). Hidden entries (.name) are left out.
function sortEntries(list, by) {
  const dirs = list.filter(e => e.type === 'dir').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  const files = list.filter(e => e.type === 'file').sort(by === 'name' ? (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) : (a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
  return dirs.concat(files);
}

// A folder's look: a colour (#rrggbb) and one icon of a fixed set (or a picture, kept apart). Anything else is dropped.
const FOLDER_ICONS = ['folder', 'ship', 'rocket', 'star', 'flag', 'shield', 'bolt', 'cube', 'wrench', 'crown', 'target', 'gem'];
const HEX = /^#[0-9a-f]{6}$/i;
function cleanStyle(x) {
  const o = {}; if (!x || typeof x !== 'object') return o;
  if (typeof x.color === 'string' && HEX.test(x.color)) o.color = x.color.toLowerCase();
  if (typeof x.icon === 'string' && FOLDER_ICONS.includes(x.icon)) o.icon = x.icon;
  if (x.image === true) o.image = true;
  return o;
}

module.exports = { FOLDER_ICONS, cleanStyle, resolveInside, safeFolderName, sortEntries, resolveAppPath, uniquePath, usableBounds, fileFromArgv, pushRecent, OPENABLE };
