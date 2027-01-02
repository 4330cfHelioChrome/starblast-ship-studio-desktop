// Starting points for "New ship": small ships made for this Studio (they are not copies of any ship of the game). Each `code` is ship editor code,
// the same text the Code tab shows; the example ship of the game (Fly) stays the first choice of the New ship menu.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShipTemplates = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const head = (name, size, speed, rot, acc, mass, extra) => `return model =
  name: '${name}'
  level: 1
  model: 1
  size: ${size}
  specs:
    shield:
      capacity: [75, 100]
      reload: [2, 3]
    generator:
      capacity: [40, 60]
      reload: [10, 15]
    ship:
      mass: ${mass}
      speed: [${speed}, ${speed + 20}]
      rotation: [${rot}, ${rot + 20}]
      acceleration: [${acc}, ${acc + 20}]${extra || ''}
`;
  const arr = a => '[' + a.join(', ') + ']';
  // one body: name, section_segments, offset [x, y, z], rings as [y, width, height] (and an optional sideways / up shift), textures, extra lines (laser, propeller ...)
  const body = (name, seg, off, rings, tex, extra, shift) => {
    const z = shift || rings.map(() => 0);
    return `    ${name}:
      section_segments: ${seg}
      offset:
        x: ${off[0]}
        y: ${off[1]}
        z: ${off[2]}
      position:
        x: ${arr(rings.map(() => 0))}
        y: ${arr(rings.map(r => r[0]))}
        z: ${arr(z)}
      width: ${arr(rings.map(r => r[1]))}
      height: ${arr(rings.map(r => r[2]))}
      texture: ${arr(tex)}${extra ? '\n' + extra : ''}
`;
  };
  const laser = (dmg, rate, speed, num, err) => `      laser:
        damage: ${arr(dmg)}
        rate: ${rate}
        type: 1
        speed: ${arr(speed)}
        number: ${num || 1}
        error: ${err || 0}`;
  const wing = (name, len, wid, ang, pos, off, bump, tex) => `    ${name}:
      length: ${arr(len)}
      width: ${arr(wid)}
      angle: ${arr(ang)}
      position: ${arr(pos)}
      doubleside: true
      offset:
        x: ${off[0]}
        y: ${off[1]}
        z: ${off[2]}
      bump:
        position: ${bump[0]}
        size: ${bump[1]}
      texture: ${arr(tex)}
`;
  // a glass cockpit that sits on top of the hull
  const cockpit = (y, z, w, h, len) => body('cockpit', 10, [0, y, z],
    [[-len, 0, 0], [-len * 0.6, w * 0.7, h * 0.7], [-len * 0.1, w, h], [len * 0.5, w * 0.8, h * 0.8], [len, w * 0.4, h * 0.4]].map(r => r.map(Math.round)), [9, 9, 9, 4]);
  const TEMPLATES = [
    { id: 'blank', name: 'Blank', desc: 'One body with a booster and one cannon: the smallest ship that works.',
      code: head('My Ship', 1.2, 125, 110, 100, 60) + `  bodies:
` + body('main', 8, [0, 0, 0], [[-50, 0, 0], [-30, 12, 8], [20, 14, 10], [40, 8, 6]], [4, 4, 1], '      propeller: true\n' + laser([6, 8], 3, [140, 170], 1, 0)) },

    { id: 'fighter', name: 'Fighter', desc: 'Swept wings, small front wings, a glass cockpit, two engines and two wing cannons.',
      code: head('My Fighter', 1.2, 125, 110, 100, 60) + `  bodies:
` + body('main', 12, [0, 0, 0], [[-70, 0, 0], [-62, 8, 6], [-40, 14, 10], [-5, 20, 14], [30, 22, 14], [52, 16, 11], [60, 12, 9]], [4, 4, 10, 10, 2, 4], '', null)
 + cockpit(-22, 9, 9, 8, 20)
 + body('engine', 10, [14, 40, -2], [[-14, 0, 0], [-10, 7, 7], [10, 8, 8], [18, 6, 6]], [4, 2, 17], '      propeller: true')
 + body('cannon', 8, [34, -28, -2], [[-26, 0, 0], [-20, 3, 3], [14, 4, 4], [20, 3, 3]], [6, 4, 6], laser([6, 8], 3, [140, 170], 1, 0))
 + `  wings:
` + wing('main', [58, 22], [64, 34, 16], [-12, 8], [0, 18, 44], [10, 16, -2], [30, 12], [11, 63])
 + wing('canard', [24], [26, 10], [4], [0, 12], [10, -38, 0], [30, 8], [11]) },

    { id: 'interceptor', name: 'Interceptor', desc: 'Slim and fast: a thin hull, a long nose, swept-back wings with tip fins, a rapid light cannon.',
      code: head('My Interceptor', 1, 150, 130, 120, 40) + `  bodies:
` + body('main', 10, [0, 0, 0], [[-75, 0, 0], [-68, 5, 4], [-40, 9, 7], [0, 12, 9], [30, 11, 8], [48, 8, 7], [56, 5, 5]], [4, 4, 10, 10, 2, 4], laser([3, 4], 6, [160, 190], 1, 2) + '\n      propeller: true')
 + cockpit(-30, 6, 6, 6, 16)
 + body('pod', 8, [17, 36, 0], [[-16, 0, 0], [-10, 4, 4], [14, 5, 5], [20, 3, 3]], [4, 2, 17], '      propeller: true')
 + `  wings:
` + wing('main', [40, 14], [56, 28, 12], [-25, -8], [0, 22, 38], [8, 14, 0], [30, 8], [11, 63])
 + wing('fin', [16], [22, 8], [70], [0, 12], [28, 26, -9], [30, 6], [63]) },

    { id: 'gunship', name: 'Gunship', desc: 'A wide armoured hull with a nose cannon, two heavy side guns, big engines and short broad wings.',
      code: head('My Gunship', 1.6, 105, 90, 85, 110) + `  bodies:
` + body('main', 12, [0, 0, 0], [[-72, 0, 0], [-64, 12, 8], [-42, 22, 14], [-10, 30, 18], [28, 30, 18], [50, 22, 14], [62, 14, 10]], [4, 10, 10, 1, 2, 4], laser([10, 14], 2, [130, 150], 1, 0))
 + cockpit(-34, 13, 11, 9, 22)
 + body('engine', 10, [22, 48, 0], [[-16, 0, 0], [-12, 8, 8], [14, 10, 10], [22, 7, 7]], [4, 2, 17], '      propeller: true')
 + body('gun', 8, [40, -16, -4], [[-40, 0, 0], [-34, 4, 4], [10, 6, 6], [20, 5, 5]], [6, 4, 6], laser([6, 8], 4, [140, 170], 1, 1))
 + `  wings:
` + wing('main', [26, 14], [64, 40, 24], [0, 4], [0, 12, 28], [26, 14, -2], [30, 10], [11, 63])
 + wing('plate', [14], [36, 24], [0], [0, 10], [16, -34, 0], [30, 6], [10]) },

    { id: 'ram', name: 'Ramming ship', desc: 'A tough pointed hull with an armoured ram, big swept wings and strong engines (set Attack to Ramming).',
      code: head('My Rammer', 1.4, 120, 100, 90, 120, `
      dash:
        rate: 2
        burst_speed: [160, 200]
        speed: [120, 150]
        acceleration: [70, 70]
        initial_energy: [30, 45]
        energy: [20, 30]`) + `  bodies:
` + body('main', 10, [0, 0, 0], [[-70, 0, 0], [-64, 8, 6], [-46, 22, 14], [-10, 30, 18], [30, 28, 17], [52, 20, 13], [60, 14, 10]], [10, 4, 10, 1, 2, 4], '      propeller: true')
 + body('ram', 8, [0, -62, 0], [[-14, 0, 0], [-8, 6, 6], [4, 12, 10], [14, 12, 10]], [10, 4, 10])
 + cockpit(-20, 12, 9, 8, 18)
 + body('engine', 10, [16, 44, 0], [[-16, 0, 0], [-12, 8, 8], [12, 10, 10], [20, 7, 7]], [4, 2, 17], '      propeller: true')
 + `  wings:
` + wing('main', [50, 22], [84, 44, 20], [-18, 12], [0, 28, 48], [16, 4, 0], [30, 14], [11, 63])
 + wing('fin', [16], [30, 12], [60], [0, 16], [22, 30, 6], [30, 8], [63]) },
  ];
  return { TEMPLATES };
});
