/* The Studio's language. The page is written in English; this translates what is on screen (text, titles, labels, placeholders, confirm boxes) with the
   dictionaries of lang.js (built from lang/*.txt), and keeps translating what changes. English stays the source: switching back is exact.
   Not translated: the ship code, the names of parts and ships, and anything inside [data-noi18n]. A string with no translation stays in English. */
(function () {
  const DICTS = window.I18N_DICTS || {};
  const NAMES = { en: 'English', ko: '한국어', es: 'Español', fr: 'Français', pt: 'Português', ru: 'Русский' };
  const KEY = 'ship-studio:lang';
  const SKIP = 'script,style,textarea,kbd,#codeColor,#codeTitle,#langSel,.wsrow:not(.group) .nm,[data-noi18n]';
  const HTML = '#aboutBox p';                    // sentences with keys inside them: translated as a whole
  const ATTRS = ['title', 'aria-label', 'placeholder', 'label'];
  let lang = 'en', dict = {}, patterns = [];

  const squash = s => s.replace(/\s+/g, ' ').trim();
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function compile() {
    patterns = [];
    for (const en in dict) {
      if (!/\{\d+\}/.test(en)) continue;
      const literal = en.replace(/\{\d+\}/g, '');
      if (!/[A-Za-z]{3}/.test(literal)) continue;                                  // too loose to match safely
      const ids = [];
      const re = new RegExp('^' + en.split(/(\{\d+\})/).map(p => (/^\{\d+\}$/.test(p) ? (ids.push(p), '(.*?)') : esc(p))).join('') + '$');
      patterns.push({ re, ids, out: dict[en], size: literal.length });
    }
    patterns.sort((a, b) => b.size - a.size);                                      // the most specific first
  }

  function core(s) {
    if (dict[s]) return dict[s];
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (m) return p.ids.reduce((out, id, i) => out.split(id).join(dict[m[i + 1]] || (m[i + 1].includes(' · ') ? core(m[i + 1]) : m[i + 1])), p.out);
    }
    if (s.includes(' · ')) return s.split(' · ').map(core).join(' · ');
    if (s.startsWith('· ')) return '· ' + core(s.slice(2));
    return s;
  }
  function tr(text) {
    if (lang === 'en' || !text) return text;
    const s = squash(text); if (!s) return text;
    const out = core(s);
    return out === s ? text : text.match(/^\s*/)[0] + out + text.match(/\s*$/)[0];
  }

  // each thing remembers its English and what was last written, so a change made by the Studio is told from our own
  function swap(store, key, current, write) {
    const m = store[key] || (store[key] = {});
    if (m.out !== current) m.en = current;
    m.out = tr(m.en);
    if (m.out !== current) write(m.out);
  }
  const memo = new WeakMap(), of = n => memo.get(n) || (memo.set(n, {}), memo.get(n));
  const skipped = el => !el || !!el.closest(SKIP);

  function text(n) {
    const el = n.parentElement;
    if (skipped(el) || el.closest(HTML)) return;
    if (el.tagName === 'OPTION' && !el.hasAttribute('value')) el.setAttribute('value', el.textContent);   // the value must not change with the language
    swap(of(n), 'text', n.data, v => { n.data = v; });
  }
  function attrs(el) {
    if (skipped(el) && el.tagName !== 'TEXTAREA') return;
    for (const a of ATTRS) if (el.hasAttribute(a)) swap(of(el), a, el.getAttribute(a), v => el.setAttribute(a, v));
  }
  function html(el) {
    const m = of(el), current = squash(el.innerHTML);
    swap(m, 'html', current, v => { el.innerHTML = v; m.html.out = squash(el.innerHTML); });
  }
  function walk(node) {
    if (node.nodeType === 3) return text(node);
    if (node.nodeType !== 1) return;
    attrs(node);
    if (node.matches(HTML)) return html(node);
    for (const c of node.childNodes) walk(c);
  }

  function setLang(next) {
    lang = next === 'en' || DICTS[next] ? next : 'en';
    dict = DICTS[lang] || {};
    compile();
    document.documentElement.lang = lang;
    walk(document.body);
  }

  function start() {
    let saved; try { saved = localStorage.getItem(KEY); } catch (e) {}
    const first = saved || (navigator.language || 'en').slice(0, 2);
    for (const name of ['confirm', 'alert']) { const real = window[name].bind(window); window[name] = msg => real(tr(String(msg))); }
    new MutationObserver(list => {
      for (const r of list) {
        if (r.type === 'characterData') text(r.target);
        else if (r.type === 'attributes') attrs(r.target);
        else { r.addedNodes.forEach(walk); const box = r.target.closest && r.target.closest(HTML); if (box) html(box); }
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    // the guide of the chosen language
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href^="guide"]');
      if (a) a.setAttribute('href', lang === 'en' ? 'guide.html' : `guide-${lang}.html`);
    }, true);
    const sel = document.getElementById('langSel');
    const list = ['en', ...Object.keys(NAMES).filter(k => DICTS[k])];
    if (sel) {
      sel.innerHTML = list.map(k => `<option value="${k}">${NAMES[k]}</option>`).join('');
      sel.hidden = list.length < 2;
      sel.onchange = () => { try { localStorage.setItem(KEY, sel.value); } catch (e) {} setLang(sel.value); };
    }
    setLang(first);
    if (sel) sel.value = lang;
  }

  // the English text of a node: for code that looks a label up
  const source = n => { const m = memo.get(n); return m && m.text ? m.text.en : n.textContent; };
  window.I18n = { tr, source, setLang, get lang() { return lang; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
