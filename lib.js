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
const OPENABLE = /\.(txt|js|json|coffee|ship)$/i;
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


/* ---------- shortcuts ---------- */
// The actions of the program that can have a key. `def` is the key it has at the start ('' = none). Keys are written like "Ctrl+Shift+S".
const ACTIONS = [
  { id: 'newWindow', label: 'New window', def: 'Ctrl+N', group: 'File' },
  { id: 'open', label: 'Open file…', def: 'Ctrl+O', group: 'File' },
  { id: 'save', label: 'Save (to the same file)', def: 'Ctrl+S', group: 'File' },
  { id: 'saveAs', label: 'Save as…', def: 'Ctrl+Shift+S', group: 'File' },
  { id: 'saveToLibrary', label: 'Save to the ship library', def: 'Ctrl+Alt+S', group: 'File' },
  { id: 'library', label: 'Ship library', def: 'Ctrl+L', group: 'Ship' },
  { id: 'findShip', label: 'Find ship', def: 'Ctrl+K', group: 'Ship' },
  { id: 'copyCode', label: 'Copy the ship code', def: 'Ctrl+Shift+C', group: 'Ship' },
  { id: 'pasteCode', label: 'Paste a ship from the clipboard', def: 'Ctrl+Shift+V', group: 'Ship' },
  { id: 'exportFolder', label: 'Export a folder of ships…', def: 'Ctrl+Shift+E', group: 'Ship' },
  { id: 'settings', label: 'Settings', def: 'Ctrl+,', group: 'Program' },
  { id: 'guide', label: 'Guide', def: 'F1', group: 'Program' },
  { id: 'reload', label: 'Reload', def: 'F5', group: 'View' },
  { id: 'fullscreen', label: 'Full screen', def: 'F11', group: 'View' },
  { id: 'zoomIn', label: 'Zoom in', def: 'Ctrl+=', group: 'View' },
  { id: 'zoomOut', label: 'Zoom out', def: 'Ctrl+-', group: 'View' },
  { id: 'zoomReset', label: 'Actual size', def: 'Ctrl+0', group: 'View' },
];
const MOD_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const CODE_NAMES = { Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab', Escape: 'Esc', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Comma: ',', Period: '.', Minus: '-', Equal: '=', Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backquote: '`' };
// A key event ({ code, ctrlKey/control, altKey/alt, shiftKey/shift, metaKey/meta }) as "Ctrl+Shift+S", or null when it is only a modifier key.
function accelFromEvent(e) {
  const code = String(e.code || ''); let key = null;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3); else if (/^Digit\d$/.test(code)) key = code.slice(5); else if (/^Numpad\d$/.test(code)) key = 'Num' + code.slice(6);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(code)) key = code; else if (CODE_NAMES[code]) key = CODE_NAMES[code];
  if (!key) return null;
  const m = { Ctrl: !!(e.ctrlKey || e.control), Alt: !!(e.altKey || e.alt), Shift: !!(e.shiftKey || e.shift), Meta: !!(e.metaKey || e.meta) };
  return [...MOD_ORDER.filter(k => m[k]), key].join('+');
}
// Any written key ("ctrl + shift + s", "CommandOrControl+S") in the one form above, or null when it is not a key.
function normalizeAccel(str) {
  if (typeof str !== 'string') return null;
  const parts = str.split('+').map(x => x.trim()).filter(Boolean); if (str.trim().endsWith('++')) parts.push('=');
  if (!parts.length) return null;
  const mods = new Set(); let key = null;
  for (const p of parts) {
    const l = p.toLowerCase();
    if (l === 'ctrl' || l === 'control' || l === 'commandorcontrol' || l === 'cmdorctrl') mods.add('Ctrl'); else if (l === 'alt' || l === 'option') mods.add('Alt'); else if (l === 'shift') mods.add('Shift'); else if (l === 'meta' || l === 'super' || l === 'cmd' || l === 'command') mods.add('Meta');
    else if (key === null) key = p.length === 1 ? p.toUpperCase() : (p === 'Plus' ? '=' : p === 'Esc' || l === 'escape' ? 'Esc' : p[0].toUpperCase() + p.slice(1)); else return null;
  }
  if (key === null) return null;
  if (!/^([A-Z0-9]|F([1-9]|1\d|2[0-4])|Num\d|Space|Enter|Tab|Esc|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right|[,.\-=/\;'\[\]`])$/.test(key)) return null;
  return [...MOD_ORDER.filter(k => mods.has(k)), key].join('+');
}
// the same key for an Electron menu label
const toMenuAccel = a => (a ? a.replace(/\bNum(\d)\b/, 'num$1') : undefined);
// The key of every action: the start keys with the user's changes on top (a change of '' switches the key off). -> { keys: {id: accel|''}, byKey: Map(accel -> id), clashes: [[accel, id, id]] }
function resolveShortcuts(overrides) {
  const keys = {}, byKey = new Map(), clashes = [];
  for (const a of ACTIONS) {
    const o = overrides && Object.prototype.hasOwnProperty.call(overrides, a.id) ? overrides[a.id] : undefined;
    const k = o === '' ? '' : o === undefined ? a.def : normalizeAccel(o) || a.def; keys[a.id] = k;
    if (!k) continue; if (byKey.has(k)) clashes.push([k, byKey.get(k), a.id]); else byKey.set(k, a.id);
  }
  return { keys, byKey, clashes };
}
// Keys the Studio itself uses with Ctrl (so a program key on them would take the key away from the Studio's own tool).
const STUDIO_KEYS = new Set(['Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+I', 'Ctrl+R', 'Ctrl+D', 'Ctrl+J', 'Ctrl+M', 'Ctrl+P', 'Ctrl+G', 'Ctrl+Shift+G', 'Ctrl+B', 'Ctrl+F', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+E', 'Ctrl+Space', 'Ctrl+Tab', ',']);

/* ---------- names ---------- */
// A new name for a ship file: the extension of the old name is kept when the new one has none of the openable ones.
function safeFileName(input, oldName) {
  let n = String(input || '').trim(); if (!n) return null;
  const ext = path.extname(oldName || '') || '.txt';
  if (!OPENABLE.test(n)) n += ext;
  return safeFolderName(n) ? n : null;
}
// "ship.txt" -> "ship copy.txt", then "ship copy 2.txt" ... (the first one that is not taken)
function copyName(dir, name, exists = fs.existsSync) {
  const ext = path.extname(name), base = path.basename(name, ext);
  let out = `${base} copy${ext}`, n = 1;
  while (exists(path.join(dir, out))) out = `${base} copy ${++n}${ext}`;
  return out;
}
// Where a file is after `from` (it, or a folder it is in) became `to`; other files stay what they are.
function relocate(file, from, to) {
  if (!file) return file; const r = path.relative(from, file); return r === '' ? to : r.startsWith('..') || path.isAbsolute(r) ? file : path.join(to, r);
}
// a zip file of { 'folder/name': Buffer }
function zip(files) {
  const zlib = require('zlib'), T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), crc = b => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, day = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate(), out = [], list = []; let at = 0, count = 0;
  for (const name of Object.keys(files)) {
    const raw = files[name], data = zlib.deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(26);               // version, flags (names are UTF-8), method, time, date, crc, sizes, length of the name
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(day, 8); h.writeUInt32LE(crc(raw), 10); h.writeUInt32LE(data.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(14); c.writeUInt32LE(at, 10); const part = [Buffer.from('PK\x03\x04', 'latin1'), h, n, data]; out.push(...part); list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, c, n); at += part.reduce((a, b) => a + b.length, 0); count++;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22); end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...out, dir, end]);
}
const stemOf = name => name.replace(/\.[^.]+$/, '');

module.exports = { relocate, zip, ACTIONS, accelFromEvent, normalizeAccel, toMenuAccel, resolveShortcuts, STUDIO_KEYS, safeFileName, copyName, stemOf, FOLDER_ICONS, cleanStyle, resolveInside, safeFolderName, sortEntries, resolveAppPath, uniquePath, usableBounds, fileFromArgv, pushRecent, OPENABLE };
