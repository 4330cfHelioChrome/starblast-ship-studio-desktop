// Small helpers for the code editor: colouring, Tab / Enter indentation and key suggestions.
// They work on plain strings and return plain data, so the page only has to apply the result (and tests can run them in Node).

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShipEditor = factory();
})(typeof self !== 'undefined' ? self : this, function () {

const INDENT = '  ';

// ---------- colouring (VS Code "Dark+"-like) ----------
const KEYWORDS = new Set(['return', 'model', 'true', 'false', 'null', 'undefined', 'yes', 'no', 'on', 'off', 'new', 'if', 'else', 'then',
  'unless', 'for', 'in', 'of', 'while', 'and', 'or', 'not', 'is', 'isnt', 'do', 'when', 'switch', 'by']);
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// one alternative per token class; the first one that matches at a position wins
const TOKEN = /(#[^\n]*)|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(-?\d+(?:\.\d+)?(?:e-?\d+)?)|([A-Za-z_$][\w$]*)(?=[ \t]*:(?!:))|([A-Za-z_$][\w$]*)|([[\]{}()])/g;

// Returns HTML (escaped text wrapped in <span class="tk-...">) with exactly the same characters as the input.
function highlight(text) {
  let out = '', last = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    out += esc(text.slice(last, m.index));
    const s = esc(m[0]);
    if (m[1] !== undefined) out += `<span class="tk-c">${s}</span>`;
    else if (m[2] !== undefined) out += `<span class="tk-s">${s}</span>`;
    else if (m[3] !== undefined) out += `<span class="tk-n">${s}</span>`;
    else if (m[4] !== undefined) out += `<span class="tk-k">${s}</span>`;
    else if (m[5] !== undefined) out += KEYWORDS.has(m[5]) ? `<span class="tk-w">${s}</span>` : s;
    else out += `<span class="tk-b">${s}</span>`;
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

// ---------- Tab and Enter ----------
// Each helper returns an edit {start, end, insert, selStart, selEnd}: replace text[start..end) by `insert`, then select [selStart, selEnd].
const lineStart = (t, i) => t.lastIndexOf('\n', i - 1) + 1;

function tabEdit(text, s, e, shift) {
  const multi = text.slice(s, e).includes('\n');
  if (!multi && !shift) {                                              // a caret or a one-line selection: insert spaces up to the next stop
    const col = s - lineStart(text, s), n = INDENT.length - (col % INDENT.length);
    return { start: s, end: e, insert: ' '.repeat(n), selStart: s + n, selEnd: s + n };
  }
  const from = lineStart(text, s), to = e > s && text[e - 1] === '\n' ? e - 1 : e;     // whole lines touched by the selection
  const end = text.indexOf('\n', to) < 0 ? text.length : text.indexOf('\n', to);
  const lines = text.slice(from, end).split('\n');
  let first = 0, total = 0;
  const out = lines.map((ln, i) => {
    let next;
    if (!shift) next = ln.length ? INDENT + ln : ln;
    else { const cut = Math.min(INDENT.length, /^ */.exec(ln)[0].length); next = ln.slice(cut); }
    const d = next.length - ln.length; if (i === 0) first = d; total += d;
    return next;
  });
  const insert = out.join('\n');
  return { start: from, end, insert, selStart: Math.max(from, s + first), selEnd: Math.max(from, e + total) };
}

function enterEdit(text, s, e) {
  const ls = lineStart(text, s), line = text.slice(ls, s), base = /^ */.exec(line)[0];
  const opens = /[:=\[{(]$/.test(line.replace(/\s+#.*$/, '').trimEnd());                // the line asks for a nested block
  const ind = '\n' + base + (opens ? INDENT : '');
  return { start: s, end: e, insert: ind, selStart: s + ind.length, selEnd: s + ind.length };
}

// ---------- brackets and quotes close themselves ----------
const CLOSE = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
const wordChar = c => /[\w$]/.test(c || '');
// Typing an opening bracket or quote: wrap the selection, or add the closing one after it. Typing a closing one that is already next: step over it.
// Returns an edit {start, end, insert, selStart, selEnd} or null to let the key through.
function pairEdit(text, s, e, ch) {
  const close = CLOSE[ch], next = text[e], prev = text[s - 1];
  if (s === e && next === ch && (ch === ')' || ch === ']' || ch === '}' || ch === '"' || ch === "'")) return { start: s, end: s, insert: '', selStart: s + 1, selEnd: s + 1, skip: true };
  if (!close) return null;
  if (s !== e) { const sel = text.slice(s, e); return { start: s, end: e, insert: ch + sel + close, selStart: s + 1, selEnd: s + 1 + sel.length }; }
  if ((ch === '"' || ch === "'") && (wordChar(prev) || wordChar(next))) return null;       // an apostrophe in a word, not a string
  if (wordChar(next) && !(ch === '"' || ch === "'")) return null;                          // in front of a word: do not wrap
  return { start: s, end: s, insert: ch + close, selStart: s + 1, selEnd: s + 1 };
}
// Backspace between an empty pair "()" removes both
function backspacePair(text, s, e) {
  if (s !== e || s < 1) return null;
  const a = text[s - 1], b = text[s];
  return CLOSE[a] && CLOSE[a] === b ? { start: s - 1, end: s + 1, insert: '', selStart: s - 1, selEnd: s - 1 } : null;
}

// ---------- suggestions ----------
const XYZ = ['x', 'y', 'z'];
const SCHEMA = {
  root: ['name', 'level', 'model', 'size', 'next', 'specs', 'bodies', 'wings', 'tori', 'typespec', 'scale', 'lasers'],
  specs: ['shield', 'generator', 'ship'],
  'specs.shield': ['capacity', 'reload'],
  'specs.generator': ['capacity', 'reload'],
  'specs.ship': ['mass', 'speed', 'rotation', 'acceleration'],
  body: ['section_segments', 'offset', 'position', 'width', 'height', 'texture', 'livery', 'color', 'glow', 'zone', 'angle', 'laser', 'propeller', 'vertical', 'tilt'],
  wing: ['length', 'width', 'angle', 'position', 'doubleside', 'offset', 'bump', 'texture', 'livery', 'color', 'glow', 'zone', 'vertical'],
  torus: ['segments', 'section_segments', 'radius', 'width', 'height', 'position', 'offset', 'angle', 'texture', 'livery', 'color', 'glow', 'zone'],
  laser: ['damage', 'rate', 'type', 'speed', 'number', 'error', 'angle', 'recoil'],
  bump: ['position', 'size'],
  xyz: XYZ,
};
// Where is a line in the file? Keys of the lines above it that are indented less, outermost first.
function pathAt(text, pos) {
  const lines = text.slice(0, pos).split('\n'), cur = lines.pop();
  let ind = /^ */.exec(cur)[0].length; const path = [];
  for (let i = lines.length - 1; i >= 0 && ind > 0; i--) {
    const m = /^( *)([A-Za-z_$][\w$]*)\s*:\s*(?:#.*)?$/.exec(lines[i]);
    if (m && m[1].length < ind) { path.unshift(m[2]); ind = m[1].length; }
  }
  return path;
}
function contextKeys(path) {
  const [a, b, c] = path;
  if (!path.length) return SCHEMA.root;
  if (a === 'specs') return path.length === 1 ? SCHEMA.specs : path.length === 2 ? SCHEMA['specs.' + b] || [] : [];
  const item = { bodies: 'body', wings: 'wing', tori: 'torus' }[a];
  if (!item) return [];
  if (path.length === 1) return [];                                    // names of bodies / wings / tori are the user's own
  if (path.length === 2) return SCHEMA[item];
  if (path.length === 3) return c === 'laser' ? SCHEMA.laser : c === 'bump' ? SCHEMA.bump : c === 'offset' || (c === 'position' && a !== 'wings') ? XYZ : [];     // a wing's position is a plain list
  return [];
}
const BLOCK = new Set(['specs', 'shield', 'generator', 'ship', 'bodies', 'wings', 'tori', 'laser', 'bump', 'offset', 'position']);   // keys whose value is a nested block

// Inside `zone: '...'` (one value or a list): the names of the zones
const ZONES = ['hull', 'trim', 'accent', 'glass', 'metal', 'gun', 'nozzle'];
function suggestZone(text, pos, before, force) {
  const m = /^\s*zone\s*:.*?(['"]?)([A-Za-z]*)$/.exec(before); if (!m) return null;
  const word = m[2], quoted = (before.slice(before.indexOf(':')).match(/['"]/g) || []).length % 2 === 1;
  if (!quoted && !force && !word) return null;
  const items = ZONES.filter(z => z.startsWith(word.toLowerCase()) && z !== word).map(z => ({ label: z, insert: quoted ? z : `'${z}'` }));
  return items.length ? { from: pos - word.length, to: pos, items } : null;
}

// What can be typed at the caret? {from, to, items:[{label, insert}]} or null. `force` (Ctrl+Space) also offers a list on an empty word.
function suggest(text, pos, force) {
  const ls = lineStart(text, pos), before = text.slice(ls, pos);
  if (/^\s*zone\s*:/.test(before)) return suggestZone(text, pos, before, force);
  const m = /([A-Za-z_$][\w$]*)$/.exec(before), word = m ? m[1] : '';
  if (!word && !force) return null;
  if (before.slice(0, before.length - word.length).trim() !== '') return null;        // only at the start of a line (after the indentation)
  if (/^\s*#/.test(before) || /^\s*"|^\s*'/.test(before)) return null;
  const rest = text.slice(pos, text.indexOf('\n', pos) < 0 ? text.length : text.indexOf('\n', pos));
  if (/^[\w$]/.test(rest)) return null;                                // the caret is inside a word
  const path = pathAt(text, pos), used = new Set();
  // keys already written at this level are not offered again
  const ind = /^ */.exec(before)[0].length, all = text.split('\n'), row = text.slice(0, pos).split('\n').length - 1;
  for (let i = row - 1; i >= 0; i--) { const L = all[i], li = /^ */.exec(L)[0].length; if (L.trim() && li < ind) break; if (li === ind) { const k = /^ *([A-Za-z_$][\w$]*)\s*:/.exec(L); if (k) used.add(k[1]); } }
  for (let i = row + 1; i < all.length; i++) { const L = all[i], li = /^ */.exec(L)[0].length; if (L.trim() && li < ind) break; if (li === ind) { const k = /^ *([A-Za-z_$][\w$]*)\s*:/.exec(L); if (k) used.add(k[1]); } }
  const items = contextKeys(path).filter(k => !used.has(k) && k.startsWith(word.toLowerCase()) && k !== word)
    .map(k => ({ label: k, insert: BLOCK.has(k) && !(k === 'position' && path[0] === 'wings') ? k + ':\n' + ' '.repeat(ind) + INDENT : k + ': ' }));
  if (!items.length) return null;
  return { from: pos - word.length, to: pos, items };
}

// ---------- where a part is in the code ----------
// The lines of the part "bodies.main" (its key line and everything indented under it), as { from, to } line numbers (0-based), or null.
function blockRange(text, id) {
  const dot = id.indexOf('.'), group = id.slice(0, dot), key = id.slice(dot + 1), lines = text.split('\n');
  const indentOf = l => /^ */.exec(l)[0].length, blank = l => !l.trim();
  const keyRe = k => new RegExp('^\\s*(["\']?)' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\1\\s*:');
  const gRe = keyRe(group);
  const esc = k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), chainRe = new RegExp('^\\s*(["\']?)' + esc(group) + '\\1\\s*:\\s+(["\']?)' + esc(key) + '\\2\\s*:\\s*$');   // "wings: main:" on one line (a lone child is written that way)
  for (let g = 0; g < lines.length; g++) {
    if (!chainRe.test(lines[g])) continue;
    const gi = indentOf(lines[g]); let end = g;
    for (let j = g + 1; j < lines.length; j++) { if (blank(lines[j])) continue; if (indentOf(lines[j]) <= gi) break; end = j; }
    return { from: g, to: end };
  }
  for (let g = 0; g < lines.length; g++) {
    if (!gRe.test(lines[g])) continue;
    const gi = indentOf(lines[g]); let ci = -1, start = -1, end = -1;
    for (let i = g + 1; i < lines.length; i++) {
      if (blank(lines[i])) continue;
      const ind = indentOf(lines[i]); if (ind <= gi) break;
      if (ci < 0) ci = ind;
      if (ind === ci && keyRe(key).test(lines[i])) { start = i; end = i; for (let j = i + 1; j < lines.length; j++) { if (blank(lines[j])) continue; if (indentOf(lines[j]) <= ci) break; end = j; } break; }
    }
    if (start >= 0) return { from: start, to: end };
  }
  return null;
}

return { blockRange, pairEdit, backspacePair, INDENT, highlight, tabEdit, enterEdit, pathAt, suggest, contextKeys };
});
