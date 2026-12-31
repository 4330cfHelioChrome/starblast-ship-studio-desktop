// Ship series that already exist in the game and its mods, as upgrade trees: which ships, their tiers and what they upgrade to come from the list of the Starblast Ship Index, and every ship is read live from
// its author's script. Nothing of them is stored here; the models belong to their authors. SetCore holds the rules and has no page in it; StudioSets reads.
// Used by the matches (match-ui.js) and, in the desktop program, by the Series window ("From an existing mod").
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SetCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const FIRST = ['vanilla', 'nautic', 'useries', 'alien', 'mcst'];
  const tier = s => { const l = Math.floor(Number(s.tier) || 0); return l >= 1 && l <= 7 ? l : 0; };
  const usable = set => set.ships.filter(s => s.code !== false && tier(s));
  // the sets that are a series: readable ships in at least three tiers, from the first tiers on. -> [{ id, name, count, classes }], the well-known ones first
  function list(index) {
    const at = id => { const i = FIRST.indexOf(id); return i < 0 ? FIRST.length : i; };
    return index.sets.filter(st => { const T = new Set(usable(st).map(tier)); return T.size >= 3 && T.has(1); }).map(st => ({ id: st.id, name: st.name, archive: st.archive, count: usable(st).length, classes: st.classes || [] })).sort((a, b) => at(a.id) - at(b.id));
  }
  // The ships of a set (cls: only this class and what belongs to none) in order, each with the number of its place in the tier and the numbers it upgrades to; next is empty where the list does not say
  function tree(set, cls) {
    const L = usable(set).filter(s => !cls || !s.cls || !s.cls.length || s.cls.includes(cls)), out = [], seen = new Map();
    for (let l = 1; l <= 7; l++) L.filter(s => tier(s) === l).slice(0, 99).forEach((s, i) => { const o = { id: s.id, name: s.name, level: l, model: i + 1, code: 100 * l + i + 1, from: s, next: [] }; out.push(o); if (!seen.has(s.id)) seen.set(s.id, o); });
    for (const o of out) o.next = (o.from.to || []).map(id => seen.get(id)).filter(n => n && n.level === o.level + 1).map(n => n.code); return out;
  }
  return { list, tree };
});

if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioSets = (() => {
  let read = null, live = null; const done = new Map();       // read(): the list of the Ship Index; live(set, ship): one ship as its author's script has it
  const init = o => { read = o.index; live = o.live; };
  const list = async () => SetCore.list(await read());
  // -> { name, ships: [{ code, level, model, name, next, ship }], failed: [names] }; step(done, all) tells how far it is
  async function load(id, cls = '', step = () => {}) {
    const key = id + '|' + cls; if (done.has(key)) return done.get(key);
    const set = (await read()).sets.find(s => s.id === id); if (!set) throw new Error('this series is not in the list any more'); const T = SetCore.tree(set, cls), failed = []; let n = 0, why = null;
    const one = async o => { try { const r = await live({ id, archive: set.archive }, o.from); o.ship = { ...r.ship, name: o.name }; } catch (e) { why = e; failed.push(o.name); } step(++n, T.length); };
    if (T.length) await one(T[0]); await Promise.all(T.slice(1).map(one));        // (the first one brings the script, the others are in it)
    const ships = T.filter(o => o.ship).map(({ from, ...o }) => o); if (!ships.length) throw why || new Error('no ship could be read');
    const r = { name: set.name + (cls ? ' · ' + cls : ''), ships, failed }; if (!failed.length) done.set(key, r); return r;
  }
  return { init, list, load };
})();
