// The gems of the test flight. GemCore holds the numbers and the rules and has no page in it, so it can be tested on its own; flight.js uses it and the 3D view draws the gems (drawGems).
// A ship of tier L holds 20 x L x L gems. While it has some, damage that the shield cannot take costs that many gems instead of the ship; they fly off and any ship can pick them up.
// The cargo, the size of a gem, how it drifts, how long it stays, how it flies into a ship and the number that rises where it was taken follow the public page of the game (December 2026), written anew here; the rules of damage are those of the wiki.
// Into how many pieces a loss breaks, how far they fly, when they can be picked up and how many an asteroid holds are decided on the server of the game, so those are estimates.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'));
  else root.GemCore = factory(root.FlightCore);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TICK = C.TICK, STAY = 9 * TICK, SHRINK = TICK, FLY = TICK / 2;       // a gem lies there for nine seconds, shrinks away in one, and needs half a second to fly into the ship that takes it
  const WAIT = TICK / 2, BEAT = 6, MOST = 240, OUT = TICK / 8, NOTE = 2 * TICK, GRAB = 1.25;       // ticks until a lost gem can be picked up; ticks between two losses of a steady leak; how many lie around at most; how quickly a gem slides out from under the ship; how long the number of a pick-up shows; GRAB: how far beyond its outline a ship picks gems up, in map units

  const capacity = level => { const l = Math.max(1, Math.min(8, Math.round(Number(level)) || 1)); return 20 * l * l; };
  // Damage to a ship o { shield, gems }: first the shield, then the gems. Returns { lost: the gems it cost, dead, soaked: the share of the damage the shield took }.
  // A blow larger than both destroys the ship and all its gems fall out; a ship with nothing left at all still flies.
  function hit(o, damage) {
    const spill = Math.max(0, damage - o.shield), have = o.gems || 0, dead = spill > have, lost = dead ? have : spill;
    o.shield = Math.max(0, o.shield - damage); o.gems = have - lost; return { lost, dead, soaked: damage > 0 ? 1 - spill / damage : 1 };
  }
  const CARRY = .25 * TICK;                                      // the share of the ship's speed that its gems keep at first (the drift dies out within a second or two)
  // a loss breaks into a few pieces, more for a larger one: whole numbers that add up to n
  function split(n, rnd = Math.random) {
    const k = Math.max(1, Math.min(n, 14, Math.ceil(Math.sqrt(n) / 1.7))), w = Array.from({ length: k }, () => .5 + rnd()), sum = w.reduce((a, b) => a + b, 0); let left = n - k;
    return w.map((x, i) => { const v = i === k - 1 ? left : Math.min(left, Math.round((n - k) * x / sum)); left -= v; return 1 + v; });
  }
  // n gems leave the ship at s to all sides, as if they had been inside it: they start under the hull (edge(angle): how far its edge is), slide out quickly (ox, oy) and then drift out of the circle round it (reach: its radius), 3.2 to 6.8 units beyond, carried along a little by the speed of the ship. free(x, y): whether a gem may come to rest there (not inside an asteroid).
  function drop(n, s, edge, reach = 0, free = () => true, rnd = Math.random) {
    n = Math.floor(n); if (n < 1) return [];
    const P = split(n, rnd), turn = rnd();
    return P.map((value, i) => {
      let q = null;
      for (let t = 0; t < 8; t++) {
        const a = 2 * Math.PI * (turn + (i + .7 * rnd()) / P.length + t / 8), e = edge(a), far = Math.max(e, reach) + 3.2 + 3.6 * rnd() - e, from = e * (.1 + .4 * rnd()), c = Math.cos(a), k = Math.sin(a);
        q = { value, x: s.x + from * c, y: s.y + from * k, ox: (e - from) * c, oy: (e - from) * k, vx: far * c + CARRY * (s.vx || 0), vy: far * k + CARRY * (s.vy || 0), age: 0, seed: rnd(), by: null, eaten: 0 }; if (free(q.x + q.ox + q.vx, q.y + q.oy + q.vy)) break;
      }
      return q;
    });
  }
  // An asteroid r (x, y, r) that breaks sets its gems free: more for a large one, also for the damage it takes, and in larger pieces (wiki). The number is decided on the server, so it is an estimate: 1 up to radius 1.9, 8 at 3, 63 at 5.
  // They lie in the rock and drift apart to about its edge.
  const ore = r => Math.max(1, Math.round(.1 * Math.pow(r, 4)));
  function mine(r, free = () => true, rnd = Math.random, rich = 1) {        // rich: a factor for their number
    const n = ore(r.r) * rich, whole = Math.floor(n) + (rnd() < n % 1 ? 1 : 0); if (whole < 1) return []; const P = split(whole, rnd), turn = rnd(), one = P.length === 1;
    return P.map((value, i) => {
      let q = null;
      for (let t = 0; t < 8; t++) {
        const a = 2 * Math.PI * (turn + (i + .6 * rnd()) / P.length + t / 8), far = (one ? .5 : r.r * (.5 + .5 * rnd()) + .8) * (1 - t / 10), c = Math.cos(a), k = Math.sin(a);
        q = { value, x: r.x + .25 * far * c, y: r.y + .25 * far * k, ox: .25 * far * c, oy: .25 * far * k, vx: .5 * far * c, vy: .5 * far * k, age: 0, seed: rnd(), by: null, eaten: 0 }; if (free(r.x + far * c, r.y + far * k)) break;
      }
      return q;
    });
  }
  const size = g => .4 * Math.pow(g.value, .4) * (g.age > STAY ? Math.sqrt(Math.max(0, 1 - (g.age - STAY) / SHRINK)) : 1);
  const out = (g, late = 0) => 1 - Math.exp(-Math.max(0, g.age - late) / OUT);         // how far a gem has slid out from under the ship: 0 to 1
  // where a gem is, `late` ticks ago
  function at(g, late = 0) {
    const n = 1 - Math.exp(-Math.max(0, g.age - late) / TICK), o = out(g, late), x = g.x + (g.ox || 0) * o + g.vx * n, y = g.y + (g.oy || 0) * o + g.vy * n; if (!g.by) return [x, y];
    const e = Math.max(0, Math.min(1, (g.eaten - late) / FLY)); return [x + (g.by.s.x - x) * e, y + (g.by.s.y - y) * e];
  }
  // One tick of all gems that lie around. ships: those that can pick up, { s, gems, cargo, touch(x, y, r) }; a ship with a full cargo flies over them, and what does not fit any more is lost. The ship that lost a gem (g.from) gets it back only once the gem has been clear of it, or after two seconds, so that a ship that stands still does not swallow its gems on their way out. took(g, x, y, o): called for each gem that a ship o takes. Returns the gems that are left.
  function step(list, ships, took = () => {}) {
    return list.filter(g => {
      g.age++; if (g.by) return ++g.eaten < FLY; if (g.age >= STAY + SHRINK) return false; const [x, y] = at(g), r = size(g);
      if (g.from && (g.age >= 4 * WAIT || g.age > OUT && !g.from.touch(x, y, r))) g.from = null;
      if (g.age < WAIT) return true;
      for (const o of ships) if (o !== g.from && o.gems < o.cargo && o.touch(x, y, r)) { o.gems = Math.min(o.cargo, o.gems + g.value); g.by = o; took(g, x, y, o); break; }
      return true;
    }).slice(-MOST);
  }
  // The number of a pick-up, `age` ticks old: { rise: how far it has moved up, in heights of the view, fade, size }
  function note(age) { const t = Math.max(0, Math.min(1, age / NOTE)); return { rise: .2 * (1 - Math.exp(-t)), fade: Math.sqrt(1 - t), size: Math.pow(1 - t, .1) }; }
  return { capacity, hit, split, drop, ore, mine, size, out, at, step, note, NOTE, STAY, SHRINK, FLY, WAIT, BEAT, MOST, GRAB };
});
