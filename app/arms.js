// The secondary weapons of the test flight: rockets, missiles, torpedoes and mines. ArmsCore holds the numbers and the rules and has no page in it, so it can be tested on its own;
// StudioArms (at the end) reads the models.
// Damage, blast radius, shield, speed, agility, rate, arming delay and the way a weapon moves follow the public page of the game and the wiki (December 2026), written anew here. How a weapon finds its
// target, how the damage fades towards the edge of the blast, the push of a blast and how long a weapon flies are decided on the server of the game, so those are estimates.
// The models belong to Starblast.io (Neuronality). They are never stored here: they are read live from the game's page when the weapons are first used.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flight.js'), require('./aliens.js'));
  else root.ArmsCore = factory(root.FlightCore, root.AlienCore);
})(typeof self !== 'undefined' ? self : this, function (C, A) {
  const TICK = C.TICK, wrap = C.wrap;
  // damage: at the point it hits; area: radius of the blast; shield: what it takes before it goes off; agility: how fast it reaches its speed (a mine: how fast it comes to rest); rate: how many a second;
  // delay: seconds until it is armed; seek: turns to a target; life: seconds until it goes off by itself (mines: wiki, the others are estimates); wide: half its thickness, in map units
  const TYPES = {
    rocket: { name: 'Rocket', damage: 50, area: 20, shield: 20, speed: 250, agility: 250, rate: .5, delay: 0, seek: true, life: 5, wide: .3, look: 'ROCKET_MODEL' },
    missile: { name: 'Missile', damage: 150, area: 30, shield: 75, speed: 160, agility: 200, rate: .2, delay: 1, seek: true, life: 8, wide: .45, look: 'MISSILE_MODEL' },
    torpedo: { name: 'Torpedo', damage: 500, area: 35, shield: 300, speed: 140, agility: 20, rate: 1, delay: 2, seek: false, life: 12, wide: .5, look: 'TORPEDO_MODEL' },
    mine: { name: 'Light mine', damage: 50, area: 15, shield: 30, speed: 0, agility: 200, rate: 4, delay: 2, seek: false, life: 300, wide: 1.5, still: true, look: 'MINE_MODEL' },
    heavy: { name: 'Heavy mine', damage: 200, area: 30, shield: 100, speed: 0, agility: 150, rate: 1, delay: 4, seek: false, life: 300, wide: 2.5, still: true, look: 'MINE2_MODEL' },
  };
  const KINDS = Object.keys(TYPES), MOST = 200, POP = 30;           // weapons out at once; ticks a weapon takes to grow to its size
  const SEE = 45, CONE = 1.2;                                     // how far a rocket sees a target, and how far to the side (radians)

  // s: the ship, size: its radius. A rocket starts at the ship and with its speed; a mine is laid behind it and comes to rest within a second.
  function make(type, s, size, id = 0) {
    const t = TYPES[type], back = t.still ? size + t.wide : 0;
    return { type, t, id, x: s.x - back * Math.cos(s.r), y: s.y - back * Math.sin(s.r), vx: s.vx, vy: s.vy, r: s.r, to: s.r, shield: t.shield, age: 0 };
  }
  const armed = w => w.age >= w.t.delay * TICK;
  const spent = w => w.shield <= 0 || w.age >= w.t.life * TICK;     // shot down, or out for too long: it goes off
  // the target ahead that is nearest, one to the side counting as farther away. foes: bodies as from AlienCore.body
  function target(w, foes) {
    let best = null, least = Infinity;
    for (const f of foes) { const d = Math.hypot(f.x - w.x, f.y - w.y), a = Math.abs(wrap(Math.atan2(f.y - w.y, f.x - w.x) - w.r)), v = d * (1 + a); if (d - f.k * f.reach < SEE && a < CONE && v < least) { least = v; best = f; } }
    return best;
  }
  function step(w, foes) {                                      // one tick
    const t = w.t, hold = Math.pow(.5, t.agility / 3000), f = t.seek ? target(w, foes) : null; w.age++;
    if (f) {                                                    // its course lags behind its nose, so it aims against its own drift past the target; without that it would only circle round it
      const dx = f.x - w.x, dy = f.y - w.y, d = Math.hypot(dx, dy) || 1e-6, ux = dx / d, uy = dy / d, across = ((f.vy || 0) - w.vy) * ux - ((f.vx || 0) - w.vx) * uy, side = Math.max(-1.5 * d, Math.min(1.5 * d, across / (1 - hold)));
      w.to = Math.atan2(dy + side * ux, dx - side * uy);
    }
    w.r = wrap(w.r + .06 * wrap(w.to - w.r));
    const v = .004 * t.speed * (1 - hold); w.vx = w.vx * hold + v * Math.cos(w.r); w.vy = w.vy * hold + v * Math.sin(w.r); w.x += w.vx; w.y += w.vy;
  }
  // What an armed weapon meets on the way of its last tick: { x, y } or null. A mine only goes off at a ship or an alien, the others at asteroids too (at: square of the map -> asteroid or null).
  function contact(w, foes, at) {
    if (!armed(w)) return null; const b = [w.x, w.y], a = [w.x - w.vx, w.y - w.vy], h = !w.t.still && at ? C.hit(a, b, at) : null, f = A.struck(a, b, foes, w.t.wide);
    return f && !(h && Math.hypot(h.x - a[0], h.y - a[1]) < f.far) ? f : h;
  }
  // the damage at a distance from the blast: all of it at the middle, falling quickly, nothing at the edge
  const harm = (t, d) => { const q = 1 - Math.max(0, d) / t.area; return q > 0 ? t.damage * q * q : 0; };
  const gap = (w, f) => Math.max(0, Math.hypot(f.x - w.x, f.y - w.y) - A.radius(f, Math.atan2(w.y - f.y, w.x - f.x)));      // from the blast to the hull
  const push = (damage, mass) => Math.min(.9, damage / Math.max(20, mass));       // the speed a blast gives, in map units per tick: light ships are thrown far
  // the radius of the "asteroid" whose explosion is as large as the fireball of this weapon (FlightCore.explosion), 0.3 of the blast radius
  const fire = t => -1 + Math.sqrt(1 + 1.5 * t.area);
  const body = w => ({ x: w.x, y: w.y, r: 0, k: 1, radii: new Array(8).fill(Math.max(.6, w.t.wide)), reach: Math.max(.6, w.t.wide), arm: w });      // what a shot of an enemy can hit
  const grown = w => Math.sqrt(Math.min(1, w.age / POP));
  // how a mine rocks where it lies (radians), and whether its light is on: half a second on, half a second off once it is armed, dark before
  const rock = w => { const q = (every, k) => .25 * Math.sin(2 * Math.PI * (w.age / TICK / every + w.id * k)); return { r: q(8.6, .37), lean: { x: q(9.2, .61), y: q(9.9, .83) } }; };
  const light = (w, calm) => (!w.t.still || !armed(w) ? 0 : calm ? .5 : w.age % 60 < 30 ? 1 : 0);

  // The code of the models in the text of the game's page, as the body of a function. The propelled weapons are plain objects; the spikes of a mine are added by loops after its object.
  function find(text) {
    const end = (from, what) => { let depth = 0; for (let i = text.indexOf('{', from); i >= 0 && i < Math.min(text.length, from + 20000); i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) return i + 1; } throw new Error(what + ' has no end'); };
    const place = (s, from = 0) => { const i = text.indexOf(s, from); if (i < 0) throw new Error(s + ' is not in the page'); return i; };
    const parts = ['rocket', 'missile', 'torpedo'].map(k => { const at = place(TYPES[k].look + '={'); return k + ': ' + text.slice(at + TYPES[k].look.length + 1, end(at, k)); });
    const from = place('MINE_MODEL={'), last = place('MINE2_MODEL.bodies["vert"', from); if (last - from > 20000) throw new Error('the mines are not in one piece');
    return 'let i, asc, MINE_MODEL, MINE2_MODEL; for (' + text.slice(from, end(last, 'mine')) + '; return { ' + parts.join(', ') + ', mine: MINE_MODEL, heavy: MINE2_MODEL };';
  }
  // small shapes of our own, used when the game's page cannot be read
  const zero = n => new Array(n).fill(0), tube = (y, width, texture, n = 8) => ({ section_segments: n, offset: { x: 0, y: 0, z: 0 }, position: { x: zero(y.length), y, z: zero(y.length) }, width, height: width, texture });
  const ball = r => { const a = Array.from({ length: 9 }, (_, k) => Math.PI * k / 8); return tube(a.map(x => -r * Math.cos(x)), a.map(x => r * Math.sin(x)), [4, 63, 3, 3, 63, 4]); };
  const dart = (l, w, size) => ({ size, bodies: { main: { ...tube([-l, -.75 * l, .7 * l, l, .9 * l], [0, w, w, .8 * w, 0], [63, 3, 4, 17]), propeller: true } } });
  const plain = { rocket: dart(60, 18, 1), missile: dart(90, 24, 1), torpedo: dart(95, 18, 1.5), mine: { size: .7, bodies: { main: ball(95) } }, heavy: { size: 1.05, bodies: { main: ball(100) } } };
  return { TYPES, KINDS, MOST, SEE, make, armed, spent, target, step, contact, harm, gap, push, fire, body, grown, rock, light, find, plain };
});

/* ---------- the page: the models, read live ---------- */
if (typeof document !== 'undefined') window.StudioArms = (function () {
  const built = {}; let asked = null;
  const build = o => ShipModel.build({ ...o, specs: undefined });
  const model = type => built[type] || (built[type] = build(ArmsCore.plain[type]));
  // run: as in StudioPods.load. -> true when the models are those of the game; without a connection the next call tries again
  function load(run) {
    if (!asked) asked = StudioPods.page().then(text => run('const deg = { DEG2RAD: Math.PI / 180, RAD2DEG: 180 / Math.PI }, THREE = { Math: deg, MathUtils: deg }; ' + ArmsCore.find(text))).then(o => {
      const out = {}; for (const k of ArmsCore.KINDS) { out[k] = build(o[k]); if (!out[k].faces.length) throw new Error('empty model'); } Object.assign(built, out); return true;
    }).catch(() => { asked = null; return false; });
    return asked;
  }
  return { load, model };
})();
