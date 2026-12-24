// The pods of the test flight: small helpers that fly with the ship. PodCore holds the numbers and the rules and has no page in it, so it can be tested on its own; StudioPods (at the end) reads the models.
// Shield, damage, rate of fire and the way a pod floats round its ship follow the public page of the game (December 2026), written anew here. How far a pod sees and how fast its shot is are decided on the
// server of the game, so those are estimates. What each pod does is told by the wiki.
// The models belong to Starblast.io (Neuronality). They are never stored here: they are read live from the game's page when the first pod is added.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'), require('./aliens.js'));
  else root.PodCore = factory(root.FlightCore, root.AlienCore);
})(typeof self !== 'undefined' ? self : this, function (C, A) {
  const TICK = C.TICK, wrap = C.wrap, SCALE = .63;                // the size of a pod as the `size` of a ship: 1.05 x 0.6 in the game
  // shield: what it takes before it breaks, it does not come back; damage, rate: of its shots; behind: how far it stays behind the ship, in map units; turn: seconds for one round of its path;
  // pull, drag: the spring that draws it to its place; spin: the same for its heading; phase: so that the kinds do not lie on each other
  const TYPES = {
    attack: { name: 'Attack pod', shield: 70, damage: 5, rate: 2, laser: 100, behind: 2, round: 10, pull: .02, drag: .2, spin: .1, phase: .3, look: 'ATTACK_POD_MODEL' },
    defense: { name: 'Defense pod', shield: 150, damage: 0, rate: 0, behind: 0, round: 20, pull: .05, drag: .3, spin: .05, phase: .6, look: 'DEFENCE_POD_MODEL' },
    mining: { name: 'Mining pod', shield: 50, damage: 10, rate: 1, laser: 160, behind: 4, round: 10, pull: .01, drag: .2, spin: .05, phase: 0, look: 'MINING_POD_MODEL' },
  };
  const SEE = 36, GUARD = 24;                                    // estimates, like laser, the speed of a shot: how far an attack pod sees an alien; how near one must be before a defense pod goes in its way

  const make = (type, s) => ({ type, t: TYPES[type], x: s.x, y: s.y, z: 0, r: s.r, vx: 0, vy: 0, vz: 0, w: 0, shield: TYPES[type].shield, next: 0 });
  // The place a pod floats to. k of n: which one of its kind; s: the ship, size: its radius; foe: the nearest alien or null
  function place(p, k, n, s, size, tick, foe) {
    const t = p.t, a = 2 * Math.PI * (tick / TICK / t.round + k / n + t.phase), c = Math.cos(s.r), q = Math.sin(s.r), z = Math.sin(a) + 4;
    if (p.type === 'defense' && foe) {                         // between the ship and the alien, swaying a little from side to side
      const w = Math.atan2(foe.y - s.y, foe.x - s.x) + Math.sin(a) * Math.PI / 8, d = size + 1.2 + .2 * Math.cos(a); return { x: s.x + d * Math.cos(w), y: s.y + d * Math.sin(w), z };
    }
    const round = p.type === 'defense', R = round ? size + 1 : size, ahead = round ? R * Math.sin(3.25 * a) : .5 * R * Math.sin(3.25 * a) - size - t.behind, right = R * Math.cos(a);
    return { x: s.x + ahead * c + right * q, y: s.y + ahead * q - right * c, z };
  }
  // The heading it wants: a mining pod looks at a point just ahead of the ship, an attack pod at its target, a defense pod away from the ship
  function look(p, s, size, foe) {
    if (p.type === 'mining') return Math.atan2(s.y + (size + 4) * Math.sin(s.r) - p.y, s.x + (size + 4) * Math.cos(s.r) - p.x);
    if (p.type === 'defense') return Math.atan2(p.y - s.y, p.x - s.x);
    return foe ? Math.atan2(foe.y - p.y, foe.x - p.x) : s.r;
  }
  function step(p, k, n, s, size, tick, foe) {                  // one tick
    const t = p.t, to = place(p, k, n, s, size, tick, foe);
    p.w = (p.w + wrap(look(p, s, size, foe) - p.r) * t.spin) * .7; p.r = wrap(p.r + p.w);
    for (const [v, x] of [['vx', 'x'], ['vy', 'y'], ['vz', 'z']]) { p[v] = (p[v] + (to[x] - p[x]) * t.pull) * (1 - t.drag); p[x] += p[v]; }
  }
  // The shot of one pod, in the form of FlightCore.shot, or null; due: its moment in ticks. A mining pod fires while the ship fires; it cannot hurt aliens (mine). An attack pod fires at an alien in reach, whatever the ship does.
  function shoot(p, foe, firing, due, rnd = Math.random) {
    const t = p.t; if (!t.rate || due < p.next - 1e-6) return null; let a = p.r;
    if (p.type === 'mining') { if (!firing) return null; } else {
      if (!foe) return null; a = A.lead(foe.x - p.x, foe.y - p.y, (foe.vx || 0) * TICK, (foe.vy || 0) * TICK, t.laser); if (a === null || Math.abs(wrap(a - p.r)) > .4) return null;
    }
    p.next = due + TICK / t.rate; const L = A.look(t.damage), nose = .6 * SCALE;
    return { x: p.x + nose * Math.cos(a), y: p.y + nose * Math.sin(a), z: 0, vx: 0, vy: 0, a, speed: t.laser, life: C.lifeOf(t.laser), damage: t.damage, lag: 0, size: L.size, body: L.body, dim: 1, age: 0, seed: rnd(), pod: true, mine: p.type === 'mining' };
  }
  // All pods of one kind in one tick: they do not fire together but one after the other, evenly spread. One mining pod fires once a second, two of them every half second, four every quarter.
  // The pod that has waited longest is next. clock: { next }, the moment of the next shot of this kind.
  function volley(pods, foe, firing, tick, clock, rnd = Math.random) {
    const out = [], n = pods.length; if (!n || !pods[0].t.rate) return out; if (clock.next < tick - 1) clock.next = tick;       // after a pause the first shot leaves at once
    while (clock.next <= tick) {
      let q = null; for (const p of pods.slice().sort((a, b) => a.next - b.next)) if ((q = shoot(p, foe, firing, clock.next, rnd))) break;
      if (!q) break; out.push(q); clock.next += TICK / pods[0].t.rate / n;
    }
    return out;
  }
  // the alien that is nearest to the ship, no farther than `far` from the edge of the ship
  function nearest(foes, s, size, far) { let best = null, d = far + size; for (const f of foes) { const e = Math.hypot(f.x - s.x, f.y - s.y) - A.size(f); if (e < d) { d = e; best = f; } } return best; }
  const RADII = new Array(8).fill(.62);
  const body = p => ({ x: p.x, y: p.y, r: 0, k: 1, radii: RADII, reach: .62, pod: p });      // what an alien's shot can hit

  // The model code of a pod in the text of the game's page: from "NAME={" to the brace that closes it
  function find(text, name) {
    const at = text.indexOf(name + '={'); if (at < 0) throw new Error(name + ' is not in the page'); let depth = 0;
    for (let i = at + name.length + 1; i < Math.min(text.length, at + 20000); i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) return text.slice(at + name.length + 1, i + 1); }
    throw new Error(name + ' has no end');
  }
  // small shapes of our own, used when the game's page cannot be read
  const zero = n => new Array(n).fill(0), tube = (y, width, height, texture, x = 0) => ({ section_segments: 8, offset: { x, y: 0, z: 0 }, position: { x: zero(y.length), y, z: zero(y.length) }, width, height, texture });
  const plain = {
    attack: { name: 'Attack pod', bodies: { main: tube([-70, -20, 30, 50], [2, 26, 30, 10], [2, 14, 18, 8], [4, 63, 3]) } },
    defense: { name: 'Defense pod', bodies: { main: tube([-35, -30, 10, 25], [50, 62, 40, 10], [6, 12, 16, 8], [4, 63, 3]) } },
    mining: { name: 'Mining pod', bodies: { main: tube([-65, -40, -38, 25, 45], [6, 14, 40, 44, 16], [6, 14, 34, 38, 14], [4, 17, 3, 63]) } },
  };
  return { TYPES, SCALE, SEE, GUARD, make, place, look, step, shoot, volley, nearest, body, find, plain };
});

/* ---------- the page: the models, read live ---------- */
if (typeof document !== 'undefined') window.StudioPods = (function () {
  const PAGE = 'https://starblast.io/', built = {}; let asked = null, text = null;
  // the text of the game's page, asked for once; the models of the weapons (arms.js) are in it too
  const page = () => text || (text = fetch(PAGE, { credentials: 'omit' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).catch(e => { text = null; throw e; }));
  const build = o => ShipModel.build({ ...o, size: PodCore.SCALE, specs: undefined });
  const model = type => built[type] || (built[type] = build(PodCore.plain[type]));
  // run: runs a piece of code away from the page (the worker that also runs pasted ship code). -> true when the models are those of the game; without a connection the next call tries again
  function load(run) {
    if (!asked) asked = page().then(text => {
      const parts = Object.entries(PodCore.TYPES).map(([k, t]) => k + ': ' + PodCore.find(text, t.look));
      return run('const deg = { DEG2RAD: Math.PI / 180, RAD2DEG: 180 / Math.PI }, THREE = { Math: deg, MathUtils: deg }; return { ' + parts.join(', ') + ' };');
    }).then(o => { const out = {}; for (const k in PodCore.TYPES) { out[k] = build(o[k]); if (!out[k].faces.length) throw new Error('empty model'); } Object.assign(built, out); return true; }).catch(() => { asked = null; return false; });
    return asked;
  }
  return { load, model, page };
})();
