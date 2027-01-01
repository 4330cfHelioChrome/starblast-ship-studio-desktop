// The secondary weapons of the test flight: rockets, missiles, torpedoes and mines. ArmsCore holds the numbers and the rules and has no page in it, so it can be tested on its own;
// StudioArms (at the end) reads the models.
// Damage, blast radius, shield, speed, agility, rate, arming delay and the way a weapon moves follow the public page of the game and the wiki (December 2026), written anew here. How a weapon finds its
// target, how the damage fades towards the edge of the blast, the push of a blast and how long a weapon flies are decided on the server of the game, so those are estimates.
// The models belong to Starblast.io (Neuronality). They are never stored here: they are read live from the game's page when the weapons are first used; until then shapes of our own, drawn after them, stand in.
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

  // s: the ship. Every weapon starts at its middle and with its speed; a mine comes out under it and comes to rest within a second.
  function make(type, s, id = 0) {
    const t = TYPES[type];
    return { type, t, id, x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.r, to: s.r, shield: t.shield, age: 0 };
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
  // how a mine rocks where it lies (radians)
  const rock = w => { const q = (every, k) => .25 * Math.sin(2 * Math.PI * (w.age / TICK / every + w.id * k)); return { r: q(8.6, .37), lean: { x: q(9.2, .61), y: q(9.9, .83) } }; };

  // The code of the models in the text of the game's page, as the body of a function that gives { kind: model }. The propelled weapons are plain objects; the spikes of a mine are added by loops after its
  // object. A kind that is not found is left out (our own shape stays for it): a change of the page must not take the others away.
  function find(text) {
    const end = (from, what) => { let depth = 0; for (let i = text.indexOf('{', from); i >= 0 && i < Math.min(text.length, from + 20000); i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) return i + 1; } throw new Error(what + ' has no end'); };
    const place = (s, from = 0) => { const i = text.indexOf(s, from); if (i < 0) throw new Error(s + ' is not in the page'); return i; };
    const parts = []; let why = null; const attempt = f => { try { parts.push(f()); } catch (e) { why = e; } }, guard = code => '(() => { try { ' + code + ' } catch (e) { return {}; } })()';
    for (const k of ['rocket', 'missile', 'torpedo']) attempt(() => { const at = place(TYPES[k].look + '={'); return guard('return { ' + k + ': ' + text.slice(at + TYPES[k].look.length + 1, end(at, k)) + ' };'); });
    attempt(() => {
      const from = place('MINE_MODEL={'), last = place('MINE2_MODEL.bodies["vert"', from); if (last - from > 20000) throw new Error('the mines are not in one piece');
      return guard('let i, asc, MINE_MODEL, MINE2_MODEL; for (' + text.slice(from, end(last, 'mine')) + '; return { mine: MINE_MODEL, heavy: MINE2_MODEL };');
    });
    if (!parts.length) throw why; return 'return Object.assign({}, ' + parts.join(', ') + ');';
  }

  /* ----- shapes of our own after the looks of the game's weapons: seen until the game's page is read, and when it cannot be ----- */
  const zero = n => new Array(n).fill(0);
  // a turned body. line: [y, radius] from nose to tail; n: its sides; more: other keys of a body (angle, vertical ...)
  const turned = (n, line, texture, more) => ({ section_segments: n, offset: { x: 0, y: 0, z: 0 }, position: { x: zero(line.length), y: line.map(q => q[0]), z: zero(line.length) }, width: line.map(q => q[1]), height: line.map(q => q[1]), texture, ...more });
  // four fins in a cross: two mirrored pairs, one turned up and one turned down
  const cross = (y, length, width, sweep, bump) => Object.fromEntries([['upper', 45], ['lower', -45]].map(([k, a]) => [k, { doubleside: true, offset: { x: 0, y, z: 0 }, length, width, angle: length.map(() => a), position: sweep, bump: { position: bump, size: 20 }, texture: [0] }]));
  const ROCKET = { size: 1, bodies: { hull: turned(10, [[-60, 0], [-46, 14], [-31, 20], [-26, 20], [0, 16], [15, 20], [58, 20], [70, 14], [61, 0]], [13, 63, 3, 10, 63, 4, 12, 17], { propeller: true }) }, wings: cross(40, [36], [40, 20], [0, 0], 30) };
  const MISSILE = { size: 1, bodies: { hull: turned(10, [[-100, 0], [-86, 19], [-61, 30], [-46, 30], [-41, 24], [-6, 22], [0, 26], [26, 20], [89, 20], [99, 20], [91, 0]], [13, 63, 3, 4, 10, 4, 63, 4, 3, 17], { propeller: true }) }, wings: cross(60, [25, 24], [60, 41, 29], [0, 0, 20], 30) };
  const TORPEDO = { size: 1.5, bodies: { hull: turned(10, [[-100, 0], [-91, 14], [-79, 20], [-26, 20], [0, 20], [60, 20], [79, 10], [109, 10], [101, 0]], [13, 63, 3, 10, 63, 4, 12, 17], { propeller: true }) }, wings: cross(95, [10, 25], [6, 30, 20], [0, 0, 0], 30) };
  // a mine: a ball with spikes, which are bars through its middle; flat: the directions of those in the plane of the map, up: the leaning of those that stand in it (degrees)
  const globe = (n, r, steps, texture) => turned(n, Array.from({ length: steps + 1 }, (_, k) => [-r * Math.cos(Math.PI * k / steps), k % steps ? r * Math.sin(Math.PI * k / steps) : 0]), texture);
  const BAR = [[-115, 0], [-109, 10], [-100, 10], [-90, 20], [90, 20], [100, 10], [109, 10], [115, 0]], spike = more => turned(6, BAR, [4, 1, 17, 4, 17, 1, 4], more);
  const mined = (size, ball, flat, up) => ({ size, bodies: { ball, ...Object.fromEntries([...flat.map((a, i) => ['flat' + i, spike({ angle: a })]), ...up.map((a, i) => ['up' + i, spike({ vertical: true, angle: a })])]) } });
  const plain = { rocket: ROCKET, missile: MISSILE, torpedo: TORPEDO, mine: mined(.7, globe(6, 80, 6, [1, 1, 63, 63, 1]), [30, 90, 150], [-30, 30]), heavy: mined(1.05, globe(8, 80, 8, [1, 1, 63, 3, 3, 63, 1]), [0, 45, 90, 135], [-45, 0, 45]) };
  return { TYPES, KINDS, MOST, SEE, make, armed, spent, target, step, contact, harm, gap, push, fire, body, grown, rock, find, plain };
});

/* ---------- the page: the models, read live ---------- */
if (typeof document !== 'undefined') window.StudioArms = (function () {
  const built = {}; let asked = null;
  const build = o => ShipModel.build({ ...o, specs: undefined });
  const model = type => built[type] || (built[type] = build(ArmsCore.plain[type]));
  // run: as in StudioPods.load. What could be read takes the place of our own shapes, kind by kind. -> true when all of them are those of the game; without a connection the next call tries again
  function load(run) {
    if (!asked) asked = StudioPods.page().then(text => run('const deg = { DEG2RAD: Math.PI / 180, RAD2DEG: 180 / Math.PI }, THREE = { Math: deg, MathUtils: deg }; ' + ArmsCore.find(text))).then(o => {
      let n = 0; for (const k of ArmsCore.KINDS) try { const m = build(o[k]); if (m.faces.length) { built[k] = m; n++; } } catch (e) { /* this one keeps our shape */ } return n === ArmsCore.KINDS.length;
    }).catch(() => { asked = null; return false; });
    return asked;
  }
  return { load, model };
})();
