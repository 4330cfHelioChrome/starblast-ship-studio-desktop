// A complete mod from ships: the ships themselves plus everything a game mode of Starblast.io needs to start with them (`this.options`, `this.tick`, `this.event`), to paste at starblast.io/modding.html.
// The modes, the names of the options, their limits and standard values are those of the official modding documentation (github.com/pmgl/starblast-modding, read in January 2027).
// Nothing in here touches the page, so the page (mods.js), the desktop program and the MCP server use the same rules.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TIERS = 7;
  const MODES = [
    { id: 'survival', name: 'Survival', about: 'Everyone for themselves: collect gems, upgrade, and be the last one when survival mode begins.' },
    { id: 'team', name: 'Team', about: 'Teams with stations: gems fill the station, and its level opens the next tiers.' },
    { id: 'invasion', name: 'Invasion', about: 'A few players together against waves of aliens.' },
    { id: 'deathmatch', name: 'Deathmatch', about: 'Short rounds: everyone picks one of a few ships, fully upgraded. There are no upgrades in the game.' },
    { id: 'battleroyale', name: 'Battle Royale', about: 'One life, no regeneration: the last ship wins. There are no upgrades in the game.' },
    { id: 'free', root: '', name: 'No preset mode', about: 'Only ships, asteroids and gems. For rules of your own, written in this.tick and this.event.' },
  ];
  const modeOf = id => MODES.find(m => m.id === id);
  const not = (...L) => MODES.map(m => m.id).filter(id => !L.includes(id));
  // key: the option of the game; name: on the screen; help: the comment in the code; type: int, num, bool, text, or a list of [value, name]; std: the standard value, or { mode: value, else: value };
  // main: shown at once and always written, the others only when they are changed; modes: those that have it
  const FIELDS = [
    { key: 'map_name', name: 'Map name', help: 'name of the map', type: 'text', std: '', main: true },
    { key: 'max_players', name: 'Players at most', help: 'players at most, 1 to 240', type: 'int', min: 1, max: 240, std: { team: 70, survival: 60, free: 40, battleroyale: 30, deathmatch: 20, invasion: 6 }, main: true },
    { key: 'map_size', name: 'Map size', help: 'size of the map, 20 to 200, even numbers', type: 'int', min: 20, max: 200, step: 2, std: { survival: 100, team: 80, battleroyale: 80, free: 60, invasion: 30, deathmatch: 20 }, main: true },
    { key: 'friendly_colors', name: 'Teams', help: 'how many teams, 1 to 5', type: 'int', min: 1, max: 5, std: 3, modes: ['team'], main: true },
    { key: 'station_size', name: 'Station size', help: 'size of the stations, 1 to 5', type: 'int', min: 1, max: 5, std: 2, modes: ['team'], main: true },
    { key: 'station_crystal_capacity', name: 'Gems a station needs ×', help: 'gems a station needs, 0.1 to 10 times the usual', type: 'num', min: .1, max: 10, std: 1, modes: ['team'], main: true },
    { key: 'crystal_value', name: 'Gems of asteroids ×', help: 'gems out of asteroids, 0 to 10', type: 'num', min: 0, max: 10, std: { team: 2, deathmatch: 0, battleroyale: 0, else: 1 }, main: true },
    { key: 'lives', name: 'Lives', help: 'number of lives, 1 to 5', type: 'int', min: 1, max: 5, std: { team: 4, else: 3 }, modes: not('deathmatch', 'battleroyale'), main: true },
    { key: 'survival_time', name: 'Survival mode after (minutes)', help: 'minutes until survival mode begins, 1 to 600; 0: never by time', type: 'int', min: 0, max: 600, std: 60, modes: ['survival'], main: true },
    { key: 'survival_level', name: 'Survival mode at tier (8: never)', help: 'a ship of this tier starts survival mode, 2 to 8; 8: never', type: 'int', min: 2, max: 8, std: { survival: 7, else: 8 }, modes: ['survival'], main: true },
    { key: 'weapons_store', name: 'Weapon store', help: 'rockets, mines and pods can be bought', type: 'bool', std: true, modes: not('invasion', 'deathmatch', 'battleroyale'), main: true },
    { key: 'hues', name: 'Colors of the teams (hues 0 to 359)', help: 'one hue for each team', type: 'hues', std: '', modes: ['team'] },
    { key: 'station_regeneration', name: 'Station regeneration ×', help: 'regeneration of the station shields, 0 to 2', type: 'num', min: 0, max: 2, std: 1, modes: ['team'] },
    { key: 'station_repair_threshold', name: 'Repair of a lost module (0 to 1)', help: 'share of the gems that must be refilled to repair a module, 0 to 1', type: 'num', min: 0, max: 1, std: .25, modes: ['team'] },
    { key: 'auto_assign_teams', name: 'The game chooses the team', help: 'the game puts players into teams', type: 'bool', std: false, modes: ['team'] },
    { key: 'all_ships_can_dock', name: 'Every tier can dock', help: 'ships above the level of the station can dock', type: 'bool', std: false, modes: ['team'] },
    { key: 'all_ships_can_respawn', name: 'Every tier respawns at the station', help: 'ships above the level of the station respawn there', type: 'bool', std: false, modes: ['team'] },
    { key: 'maxtierlives', name: 'Lives in the highest tier', help: 'lives with a ship of the highest tier, 1 to 5', type: 'int', min: 0, max: 5, std: { team: 0, else: 3 }, modes: not('deathmatch', 'battleroyale') },
    { key: 'max_level', name: 'Highest tier', help: 'the highest tier that can be reached, 1 to 7', type: 'int', min: 1, max: 7, std: 7, modes: not('deathmatch', 'battleroyale') },
    { key: 'starting_ship_maxed', name: 'The first ship is fully upgraded', help: 'the first ship is fully upgraded', type: 'bool', std: false, modes: not('deathmatch', 'battleroyale') },
    { key: 'speed_mod', name: 'Speed of the ships ×', help: 'speed of all ships, 0 to 2', type: 'num', min: 0, max: 2, std: { deathmatch: 1.25, survival: 1.2, team: 1.2, else: 1 } },
    { key: 'friction_ratio', name: 'Friction ×', help: 'friction, 0 to 2', type: 'num', min: 0, max: 2, std: 1 },
    { key: 'strafe', name: 'Strafing (0 to 1)', help: 'strafing speed, 0 to 1', type: 'num', min: 0, max: 1, std: 0 },
    { key: 'rcs_toggle', name: 'RCS can be switched', help: 'RCS can be switched', type: 'bool', std: true },
    { key: 'shield_regen_factor', name: 'Shield regeneration ×', help: 'shield regeneration', type: 'num', min: 0, max: 1000, std: 1 },
    { key: 'power_regen_factor', name: 'Energy regeneration ×', help: 'energy regeneration', type: 'num', min: 0, max: 1000, std: 1 },
    { key: 'invulnerable_ships', name: 'Ships cannot be destroyed', help: 'ships cannot be destroyed', type: 'bool', std: false },
    { key: 'healing_enabled', name: 'Healing lasers', help: 'lasers can heal allies', type: 'bool', std: { team: true, else: false } },
    { key: 'healing_ratio', name: 'Healing ×', help: 'healing in relation to the damage, 0 to 2', type: 'num', min: 0, max: 2, std: { team: .5, else: 1 } },
    { key: 'bouncing_lasers', name: 'Bouncing lasers (0 to 1)', help: 'damage a laser keeps when it bounces, 0 to 1', type: 'num', min: 0, max: 1, std: .9, modes: ['survival'] },
    { key: 'asteroids', name: 'Asteroids', help: 'an empty map', type: 'bool', std: true },
    { key: 'asteroids_strength', name: 'Strength of asteroids ×', help: 'strength of the asteroids', type: 'num', min: 0, max: 1e6, std: { deathmatch: 5, battleroyale: .5, else: 1 } },
    { key: 'map_id', name: 'Map number (0 to 9999)', help: 'seed of the map, 0 to 9999: the same number gives the same map', type: 'int', min: 0, max: 9999, std: '' },
    { key: 'map_density', name: 'Density of the map (0 to 2)', help: 'density of the asteroids, 0 to 2', type: 'num', min: 0, max: 2, std: '' },
    { key: 'weapon_drop', name: 'Weapons out of asteroids (0 to 10)', help: 'how often an asteroid leaves a weapon, 0 to 10', type: 'num', min: 0, max: 10, std: 0 },
    { key: 'crystal_drop', name: 'Gems lost by ships (0 to 1)', help: 'share of the gems of a hit ship that can be collected, 0 to 1', type: 'num', min: 0, max: 1, std: { deathmatch: .5, else: 1 } },
    { key: 'release_crystal', name: 'Gems can be dropped (V)', help: 'V releases gems', type: 'bool', std: { team: true, else: false } },
    { key: 'mines_self_destroy', name: 'Mines disappear after a while', help: 'mines disappear after a while', type: 'bool', std: true },
    { key: 'mines_destroy_delay', name: 'Mines stay (seconds)', help: 'how long mines stay, in ticks (60 a second)', type: 'int', min: 0, max: 36000, times: 60, std: { battleroyale: 60, else: 300 } },
    { key: 'projectile_speed', name: 'Speed of rockets ×', help: 'speed of rockets, missiles and torpedoes', type: 'num', min: 0, max: 1000, std: 1 },
    { key: 'auto_refill', name: 'Energy and shield pills work at once', help: 'energy and shield pills work at once', type: 'bool', std: false },
    { key: 'radar_zoom', name: 'Radar zoom', help: 'zoom of the radar: 1, 2 or 4', type: [[1, '1'], [2, '2'], [4, '4']], std: 2 },
    { key: 'soundtrack', name: 'Music', help: 'music', type: [['', 'The music of the mode'], ['procedurality.mp3', 'Procedurality'], ['argon.mp3', 'Argon'], ['crystals.mp3', 'Crystals'], ['red_mist.mp3', 'Red Mist'], ['civilisation.mp3', 'Civilisation'], ['warp_drive.mp3', 'Warp Drive'], ['none', 'No music']], std: '' },
    { key: 'reset_tree', name: 'Only these ships', help: 'true: only these ships; false: they replace ships of the game with the same numbers', type: 'bool', std: true },
  ];
  const fields = mode => FIELDS.filter(f => !f.modes || f.modes.includes(mode));
  const tiersOf = ships => [...new Set(ships.map(s => s.level))].sort((a, b) => a - b);
  // the standard value of an option in a mode. ships: [{ name, code, level }]; a series that ends below tier 7 ends the game there
  function std(f, mode, ships = []) {
    const v = f.std && typeof f.std === 'object' ? (mode in f.std ? f.std[mode] : f.std.else) : f.std, top = ships.length ? Math.max(...ships.map(s => s.level)) : TIERS;
    if (f.key === 'max_level') return Math.min(v, Math.max(1, top)); if (f.key === 'survival_level' && mode === 'survival') return Math.max(2, Math.min(v, top)); return v;
  }
  // one value as the game takes it, or undefined (then the standard value counts)
  function value(f, v) {
    if (v === undefined || v === null || v === '') return undefined;
    if (f.type === 'bool') return typeof v === 'boolean' ? v : undefined;
    if (f.type === 'text') { const t = String(v).replace(/[\r\n\u2028\u2029]/g, ' ').trim().slice(0, 60); return t || undefined; }
    if (f.type === 'hues') { const L = (Array.isArray(v) ? v : String(v).split(/[\s,;]+/)).filter(x => x !== '').map(Number).filter(Number.isFinite).map(x => ((Math.round(x) % 360) + 360) % 360).slice(0, 5); return L.length ? L : undefined; }
    if (Array.isArray(f.type)) { const o = f.type.find(q => String(q[0]) === String(v)); return o ? o[0] : undefined; }
    let n = Number(typeof v === 'string' ? v.replace(',', '.') : v); if (!Number.isFinite(n)) return undefined; n = Math.max(f.min, Math.min(f.max, n)); if (f.type === 'int') n = f.step ? Math.round(n / f.step) * f.step : Math.round(n); return Math.round(n * 1000) / 1000;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // what the user has set, without what is not an option of the mode or is the standard value anyway. start: 'first', a number of a ship, or 'tier:3' (the players choose a ship of that tier); tiers: those of a deathmatch
  function clean(mode, set, ships) {
    const out = {}; if (!set || typeof set !== 'object') return out;
    for (const f of fields(mode)) { const v = value(f, set[f.key]); if (v !== undefined && !same(v, std(f, mode, ships))) out[f.key] = v; }
    if (/^(\d{3}|tier:[1-7])$/.test(String(set.start)) && !['deathmatch', 'battleroyale'].includes(mode)) out.start = String(set.start);
    if (mode === 'deathmatch' && Array.isArray(set.tiers)) { const L = [...new Set(set.tiers.map(Number))].filter(t => t >= 1 && t <= TIERS).sort(); if (L.length) out.tiers = L; } return out;
  }
  const game = o => { const mode = o && modeOf(o.mode) ? o.mode : 'survival'; return { mode, set: clean(mode, o && o.set) }; };

  /* ----- deathmatch ----- */
  // the tiers the rounds are played in: those chosen, else from tier 3 on as in the game, else all
  function roundTiers(ships, set) { const all = tiersOf(ships), mine = ((set && set.tiers) || []).filter(t => all.includes(t)), high = all.filter(t => t >= 3); return mine.length ? mine : high.length ? high : all; }
  // groups of two or three ships of one tier (one round each), none left alone where it can be avoided
  function groups(ships, set) {
    const out = []; for (const t of roundTiers(ships, set)) { const L = ships.filter(s => s.level === t).map(s => s.name); while (L.length) out.push(L.splice(0, L.length === 4 ? 2 : 3)); } return out;
  }
  // in a deathmatch the ships are found by their names, so no two may be the same
  function named(ships) { const used = new Set(); return ships.map(s => { const n = String(s.name || 'Ship'); let q = n; for (let i = 2; used.has(q); i++) q = `${n} ${i}`; used.add(q); return q; }); }

  /* ----- writing ----- */
  // [text with {0}, value]: what will not work in a game of this mode
  function problems(mode, set, ships) {
    const out = [], top = ships.length ? Math.max(...ships.map(s => s.level)) : 0, by = new Set(ships.map(s => s.code)); set = clean(mode, set, ships);
    if (set.start && !/^tier/.test(set.start) && !by.has(+set.start)) out.push(['The first ship {0} is not among the ships', set.start]);
    if (/^tier/.test(set.start || '') && !ships.some(s => s.level === +set.start.slice(5))) out.push(['Tier {0} has no ship to choose from', set.start.slice(5)]);
    if (mode === 'team' && set.hues && set.hues.length !== (set.friendly_colors || 3)) out.push(['Colors: one hue is needed for each of the {0} teams', set.friendly_colors || 3]);
    if (mode === 'survival' && top < 2) out.push(['Only tier 1: survival mode begins by time only']); return out;
  }
  const line = s => String(s).replace(/[\r\n\u2028\u2029]/g, ' ');
  const PLACE = { name: 'Placeholder', level: 1, model: 1, size: 1, next: [], specs: { shield: { capacity: [50, 50], reload: [2, 2] }, generator: { capacity: [20, 20], reload: [10, 10] }, ship: { mass: 50, speed: [100, 100], rotation: [60, 60], acceleration: [80, 80] } },
    bodies: { main: { section_segments: 6, offset: { x: 0, y: 0, z: 0 }, position: { x: [0, 0, 0, 0], y: [-40, -20, 20, 40], z: [0, 0, 0, 0] }, width: [0, 12, 12, 0], height: [0, 8, 8, 0], texture: [3] } } };
  // For ShipEdit.modCode(ships, title, writer(...)): what has to be added to the ships, and the code behind them
  function writer(mode, set) {
    const M = modeOf(mode); if (!M) throw new Error('there is no game mode ' + mode);
    return {
      mode: M,
      // before the ships are written: names made unique where the mode needs it, and a ship 101 where there is none (without one the screen of the game stays black)
      prepare(ships) {
        const keep = value({ type: 'bool' }, (set || {}).reset_tree) === false, L = mode === 'deathmatch' ? named(ships).map((name, i) => ({ ...ships[i], name })) : ships.slice();
        return keep || L.some(s => 100 * s.level + s.model === 101) ? { ships: L, extra: null } : { ships: L, extra: JSON.parse(JSON.stringify(PLACE)) };
      },
      // ships: [{ name, code, level }] as they are in the code, vars: the names of their variables (with that of the placeholder)
      code(ships, vars) {
        const mine = clean(mode, set, ships), rows = [], put = (key, v, help) => rows.push([`  ${key}: ${typeof v === 'string' ? JSON.stringify(v).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') : Array.isArray(v) ? JSON.stringify(v).replace(/,/g, ', ') : v},`, help]), keep = mine.reset_tree === false;
        const first = ships.reduce((a, s) => (s.code < a ? s.code : a), ships[0].code), fight = mode === 'deathmatch' || mode === 'battleroyale';
        put('root_mode', M.root === undefined ? M.id : M.root, M.root === '' ? 'no preset mode: the rules are yours' : `the rules of ${M.name}`); rows.push(['  ships: ships,', 'the ships above']); put('reset_tree', !keep, FIELDS.find(f => f.key === 'reset_tree').help);
        if (mode === 'deathmatch') { const G = groups(ships, mine); rows.push(['  ship_groups: [\n' + G.map(g => '    ' + JSON.stringify(g).replace(/","/g, '", "')).join(',\n') + '\n  ],', 'the ships to choose from, one group for each round (by name)']); }
        if (!fight) {
          const t = /^tier:(\d)$/.exec(mine.start || ''), choose = t ? ships.filter(s => s.level === +t[1]).map(s => s.code) : [];
          if (choose.length) { put('choose_ship', choose, 'the players choose one of these before they start'); put('starting_ship', choose[0], 'the first ship'); } else { const c = mine.start && !t ? +mine.start : first; if (c !== 101) put('starting_ship', c, 'the first ship'); }
        }
        for (const f of fields(mode)) {
          if (f.key === 'reset_tree') continue; const own = mine[f.key], s = std(f, mode, ships), v = own === undefined ? s : own;
          if (f.key === 'asteroids') { if (v === false) put('custom_map', '', f.help); continue; }
          if (v === '' || (own === undefined && !f.main && !(f.key === 'max_level' && v < TIERS))) continue;
          put(f.key, f.key === 'soundtrack' && v === 'none' ? '' : f.times ? v * f.times : v, f.help);
        }
        const wide = Math.min(44, Math.max(...rows.map(r => r[0].split('\n').pop().length))), body = rows.map(([a, b]) => { const i = a.indexOf('\n'); return i < 0 ? `${a.padEnd(wide)} // ${b}` : `${a.slice(0, i)} // ${b}${a.slice(i)}`; }).join('\n');
        return `\nvar ships = [${vars.join(', ')}];\n\n// ----- ${M.name} -----\n// All options: https://github.com/pmgl/starblast-modding\nthis.options = {\n${body}\n};\n\n` +
          '// runs 60 times a second\nthis.tick = function (game) {\n  // if (game.step % 60 === 0) { /* once a second */ }\n};\n\n' +
          'this.event = function (event, game) {\n  switch (event.name) {\n' + (mode === 'free' ? '    case "ship_spawned": // event.ship\n      break;\n' : '') +
          '    case "ship_destroyed": // event.ship, event.killer (can be null)\n      break;\n    case "alien_destroyed": // event.alien, event.killer\n      break;\n    case "asteroid_destroyed": // event.asteroid, event.killer\n      break;\n    case "collectible_picked": // event.collectible, event.ship\n      break;\n    case "ui_component_clicked": // event.ship, event.id\n      break;\n  }\n};\n';
      },
      note: `// Game mode: ${line(M.name)}.\n`,
    };
  }
  return { MODES, FIELDS, fields, std, value, clean, game, tiersOf, roundTiers, groups, problems, writer };
});
