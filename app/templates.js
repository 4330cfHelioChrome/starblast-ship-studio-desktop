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
  const TEMPLATES = [
    { id: 'blank', name: 'Blank', desc: 'One body with a booster and one cannon: the smallest ship that works.',
      code: head('My Ship', 1.2, 125, 110, 100, 60) + `  bodies:
    main:
      section_segments: 8
      offset:
        x: 0
        y: 0
        z: 0
      position:
        x: [0, 0, 0, 0]
        y: [-50, -30, 20, 40]
        z: [0, 0, 0, 0]
      width: [0, 12, 14, 8]
      height: [0, 8, 10, 6]
      texture: [4, 4, 1]
      propeller: true
      laser:
        damage: [6, 8]
        rate: 3
        type: 1
        speed: [140, 170]
        number: 1
        error: 0
` },
    { id: 'fighter', name: 'Fighter', desc: 'A body with swept wings, two side cannons and a booster.',
      code: head('My Fighter', 1.2, 125, 110, 100, 60) + `  bodies:
    main:
      section_segments: 10
      offset:
        x: 0
        y: 0
        z: 0
      position:
        x: [0, 0, 0, 0, 0]
        y: [-60, -50, 0, 40, 50]
        z: [0, 0, 0, 0, 0]
      width: [0, 14, 20, 14, 10]
      height: [0, 10, 14, 10, 8]
      texture: [4, 4, 10, 1]
      propeller: true
    cannon:
      section_segments: 6
      offset:
        x: 24
        y: -20
        z: 0
      position:
        x: [0, 0, 0]
        y: [-30, -20, 10]
        z: [0, 0, 0]
      width: [0, 3, 4]
      height: [0, 3, 4]
      texture: [6]
      laser:
        damage: [6, 8]
        rate: 3
        type: 1
        speed: [140, 170]
        number: 1
        error: 0
  wings:
    main:
      length: [50, 20]
      width: [60, 30, 20]
      angle: [-10, 10]
      position: [0, 20, 30]
      doubleside: true
      offset:
        x: 10
        y: 10
        z: 0
      bump:
        position: 30
        size: 10
      texture: [11, 63]
` },
    { id: 'interceptor', name: 'Interceptor', desc: 'Slim and fast: a thin body, small wings, a rapid light cannon.',
      code: head('My Interceptor', 1, 150, 130, 120, 40) + `  bodies:
    main:
      section_segments: 8
      offset:
        x: 0
        y: 0
        z: 0
      position:
        x: [0, 0, 0, 0, 0]
        y: [-55, -45, -10, 30, 45]
        z: [0, 0, 0, 0, 0]
      width: [0, 8, 10, 8, 5]
      height: [0, 6, 8, 6, 4]
      texture: [4, 4, 10, 1]
      propeller: true
      laser:
        damage: [3, 4]
        rate: 6
        type: 1
        speed: [160, 190]
        number: 1
        error: 2
  wings:
    main:
      length: [30, 10]
      width: [40, 20, 10]
      angle: [0, 15]
      position: [0, 15, 25]
      doubleside: true
      offset:
        x: 6
        y: 10
        z: 0
      bump:
        position: 30
        size: 8
      texture: [11, 63]
` },
    { id: 'gunship', name: 'Gunship', desc: 'A wide body with three cannons (one in the middle, two on the sides) and short wings.',
      code: head('My Gunship', 1.6, 105, 90, 85, 110) + `  bodies:
    main:
      section_segments: 12
      offset:
        x: 0
        y: 0
        z: 0
      position:
        x: [0, 0, 0, 0, 0, 0]
        y: [-60, -50, -20, 20, 50, 60]
        z: [0, 0, 0, 0, 0, 0]
      width: [0, 16, 26, 26, 18, 10]
      height: [0, 10, 16, 16, 12, 8]
      texture: [4, 10, 1, 1, 4]
      propeller: true
      laser:
        damage: [10, 14]
        rate: 2
        type: 1
        speed: [130, 150]
        number: 1
        error: 0
    side:
      section_segments: 6
      offset:
        x: 32
        y: -10
        z: 0
      position:
        x: [0, 0, 0]
        y: [-30, -20, 20]
        z: [0, 0, 0]
      width: [0, 4, 5]
      height: [0, 4, 5]
      texture: [6]
      laser:
        damage: [5, 7]
        rate: 4
        type: 1
        speed: [140, 170]
        number: 1
        error: 1
  wings:
    main:
      length: [20, 10]
      width: [50, 30, 20]
      angle: [0, 0]
      position: [0, 10, 20]
      doubleside: true
      offset:
        x: 22
        y: 15
        z: 0
      bump:
        position: 30
        size: 10
      texture: [11, 63]
` },
    { id: 'ram', name: 'Ramming ship', desc: 'A tough body with big wings and a dash instead of cannons (set Attack to Ramming).',
      code: head('My Rammer', 1.4, 120, 100, 90, 120, `
      dash:
        rate: 2
        burst_speed: [160, 200]
        speed: [120, 150]
        acceleration: [70, 70]
        initial_energy: [50, 75]
        energy: [20, 30]`) + `  bodies:
    main:
      section_segments: 8
      offset:
        x: 0
        y: 0
        z: 0
      position:
        x: [0, 0, 0, 0, 0]
        y: [-60, -50, 0, 40, 50]
        z: [0, 0, 0, 0, 0]
      width: [0, 18, 24, 16, 10]
      height: [0, 12, 16, 12, 8]
      texture: [4, 10, 1, 1]
      propeller: true
  wings:
    main:
      length: [45, 20]
      width: [80, 40, 20]
      angle: [-15, 10]
      position: [0, 25, 40]
      doubleside: true
      offset:
        x: 14
        y: 5
        z: 0
      bump:
        position: 30
        size: 12
      texture: [11, 63]
` },
  ];
  return { TEMPLATES };
});
