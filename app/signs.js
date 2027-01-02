// The signals of the game (short words that ships say to each other), and the parts of the screen that the matches and the test flight share: pictures, speech bubbles, name plates, the mark of a destroyed
// ship and the ground of the radar. SignCore holds the words and has no page in it, so it can be tested on its own. Which words a mode has, and their keys, follow the public page of the game and the public
// scripts of its mods (December 2026); all pictures are our own.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SignCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const POLITE = { Y: 'Yes', N: 'No', X: 'Thanks', S: 'Sorry' }, ALL = { ...POLITE, P: 'No problem', G: 'Good game' }, FIGHT = { ...ALL, O: 'You!', E: 'Me', A: 'Attack', D: 'Defend', K: 'Kill', B: 'Base', F: 'Follow', T: 'Wait' };
  const ARENA = { ...FIGHT, H: 'Help me', Q: 'Hmm', L: 'Love', M: 'Bruh', W: 'WTF' };
  // mode -> key -> word. C opens the field, so no word has that key. solo: the test flight (the words of the game's training and Invasion); sdc is also used by the duels of the test flight
  const TALK = {
    team: { ...FIGHT, M: 'Mine', Q: 'Hmm' },
    survival: { ...ALL, O: 'Hello', B: 'Bye', T: 'Team up', F: 'Follow me', M: 'Mine', A: 'Attack', H: 'Help me', K: 'Kill', L: 'Leader', Q: 'Hmm' },
    solo: { ...ALL, L: 'Hello', B: 'Bye', O: 'You!', E: 'Me', M: 'Mine', A: 'Attack', H: 'Help me', F: 'Follow', K: 'Kill', Q: 'Hmm' },
    rumble: { ...ARENA, I: 'Why?' },
    ctf: { ...ARENA, I: 'Flag' },
    dtm: { ...ARENA, H: 'Mothership' },                         // (the mod gives Mine and Bruh the same key; only one of them can work)
    deathmatch: { ...POLITE, G: 'Good game', H: 'Hello', B: 'Bye', O: 'You!', E: 'Me', Q: 'Hmm' },
    src: { ...ALL, H: 'Hello', B: 'Bye', O: 'Overtake!', T: "I'm a torpedo!", Q: 'WTF', W: 'Wait' },
    sdc: { ...POLITE, G: 'Good game', D: 'Duel', E: 'Me', F: '$#%!&', H: 'Hello', I: 'Lag', L: 'Leader', O: 'You!', Q: 'How?!', T: 'Wait', U: 'Lose', W: 'Win' },
  };
  TALK.invasion = TALK.solo; TALK.battleroyale = TALK.deathmatch;
  const keyOf = (talk, word) => Object.keys(talk).find(k => talk[k] === word) || '';
  return { TALK, keyOf, MOST: 4, STAY: 6, SHOWN: 5 };            // MOST: words in a row; seconds: STAY the field stays open and words are added to the last ones, SHOWN they stand over the ship
});

/* ---------- the page ---------- */
if (typeof document !== 'undefined' && typeof module === 'undefined') window.StudioSigns = (() => {
  const FONT = '"IBM Plex Sans", sans-serif', shade = (h, s, l) => `hsl(${h || 0} ${h === null ? 0 : s}% ${l}%)`, tr = t => (window.I18n ? I18n.tr(t) : t);
  const SIGNS = { 'You!': 'you', Me: 'me', Yes: 'yes', No: 'no', Mine: 'pick', Follow: 'follow', 'Follow me': 'follow', Attack: 'attack', Defend: 'shield', Wait: 'wait', Kill: 'skull', Base: 'base', Hmm: 'hmm', 'Good game': 'cup', 'No problem': 'thumb', Thanks: 'heart', Sorry: 'sorry', Hello: 'smile', Bye: 'to', 'Team up': 'team', 'Help me': 'help', Leader: 'crown', 'Why?': 'why', Love: 'love', Bruh: 'bruh', WTF: 'wtf', Flag: 'flag', Mothership: 'mother', 'Overtake!': 'over', "I'm a torpedo!": 'torpedo', Duel: 'duel', Lag: 'lag', '$#%!&': 'curse', 'How?!': 'how', Lose: 'lose', Win: 'win' };
  const ART = {                                                 // small pictures of our own, 24 x 24
    heart: 'M12 21C5 15.500 2 12 2 7.800 2 4.600 4.400 2.500 7 2.500c2 0 3.900 1.100 5 3 1.100-1.900 3-3 5-3 2.600 0 5 2.100 5 5.300C22 12 19 15.500 12 21z', shield: 'M12 2 20.500 4.500V12c0 5-3.500 8.500-8.500 10.500C7 20.500 3.500 17 3.500 12V4.500zM12 5 6.300 6.700V12c0 3.400 2.100 5.800 5.700 7.500 3.600-1.700 5.700-4.100 5.700-7.500V6.700z',
    shieldUp: 'M10 3 17 5v6c0 4.300-2.800 7.300-7 9-4.200-1.700-7-4.700-7-9V5zM5.500 11h9V6.900L10 5.600 5.500 6.900zM20 5l3 5h-6z', bolt: 'M14.500 1 5 13.500h5.500L8.500 23 19 9.500h-6z', boltUp: 'M11.500 2 3 13h5l-2 9L16 10h-5.500zM20 5l3 5h-6z', gem: 'M6.500 4h11L22 9.500 12 21 2 9.500zM5.500 10l4.500 6-2.200-6zM10.300 10 12 16l1.700-6zM16.200 10 14 16l4.500-6zM8 6 6 8.200h3.200L10.500 6zM13.500 6l1.300 2.200H18L16 6z',
    burst: 'M12 1l1.400 4L17 3l-1.300 4L20 8.500l-4 1.200L17.500 14 14 11.500 13.200 23h-2.400L10 11.500 6.500 14 8 9.700 4 8.500 8.300 7 7 3l3.600 2z', beams: 'M8 1c1.500 3 1.500 7 0 11C6.500 8 6.500 4 8 1zM16 6c1.500 4 1.500 10 0 16-1.500-6-1.500-12 0-16zM8 15l1 7H7z', thrust: 'M12 1c3 2.500 4.500 6 4.500 10l3 4h-15l3-4C7.500 7 9 3.500 12 1zM8 17h2l-1 6zM11 17h2l-1 6zM14 17h2l-1 6z', turn: 'M4 13a8 8 0 0 1 13.500-5.800L20 4.500V12h-7.500l2.800-2.700A5 5 0 0 0 7 13zM2 15h6l-3 6z',
    card: 'M2 5h20v3.500H2zM2 10.500h20V19H2zM4.500 14.500v2h5v-2z', to: 'M3 10h9V5l9 7-9 7v-5H3z', skull: 'M12 2c5.500 0 9 3.600 9 8 0 3-1.500 5-4 6.300V21h-2.300v-2.500h-1.500V21h-2.400v-2.500H9.300V21H7v-4.700C4.500 15 3 13 3 10c0-4.400 3.500-8 9-8zM8.300 8.500a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zM15.700 8.500a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z', wreck: 'M12 1l4 7-3 2 2 3-3 2zM10.500 4v7l2 3-2 2v3l-7 4 2-9zM14 17l3-3 4 8-7-2z', radar: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
    pick2: 'M12 1 16 12l5 5-6-1-3 6-3-6-6 1 5-5z', back: 'M10 3v5h4a7 7 0 0 1 0 14H7v-3.500h7a3.500 3.500 0 0 0 0-7h-4v5L2 9.700z',
    pause: 'M5 3h5v18H5zM14 3h5v18h-5z', talk: 'M2 4h20v13H11l-5 5v-5H2zM6 8v2h12V8zM6 12v2h8v-2z', cart: 'M1 3h4l1 3h16l-2.500 9H8L5 5H1zM8 6l1.500 7h8.500l2-7zM9.500 17a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM17 17a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
    you: 'M10 1h3v10h1V6h3v6h1V8h3v8l-3 7H9L3 13l2-2 5 4z', me: 'M12 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM3 22c0-5 4-8 9-8s9 3 9 8z', yes: 'M9 20 1.500 12.500l3-3L9 14 19.500 3.500l3 3z', no: 'M5 2l7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z', pick: 'M3 9C7 3 15 1 21 4l-2 2 2 2-2 2-2-2L6 22l-3-3L14 7C10 6 6 7 3 9z', follow: 'M12 1l7 8h-4v4h-6V9H5zM7 15h2v2h6v-2h2v3l-5 5-5-5z',
    attack: 'M12 1l2 6h-4zM12 23l-2-6h4zM1 12l6-2v4zM23 12l-6 2v-4zM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 10.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z', smile: 'M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zM8 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM16 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 14c2 6 10 6 12 0z', team: 'M7 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM17 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM0 21c0-5 3-8 7-8 2 0 4 1 5 2 1-1 3-2 5-2 4 0 7 3 7 8z', help: 'M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zM10.500 5v9h3V5zM10.500 16v3h3v-3z', crown: 'M2 6l5 5 5-8 5 8 5-5-2 13H4zM4 20h16v2H4z', wait: 'M5 1h14v3l-5 8 5 8v3H5v-3l5-8-5-8zM8 4l4 6 4-6z', base: 'M12 2 23 11h-3v11h-6v-7h-4v7H4V11H1z', hmm: 'M7 7c0-3 2-5 5-5s6 2 6 5c0 4-4 4-4 8h-4c0-5 4-5 4-8 0-1-1-1.500-2-1.500S11 6 11 7zM10 18h4v4h-4z',
    cup: 'M6 2h12v2h4c0 5-2 8-5 8-1 2-2 3-3 3v3h4v4H6v-4h4v-3c-1 0-2-1-3-3-3 0-5-3-5-8h4zM4 6c0 2 1 3 2 4V6zM20 6h-2v4c1-1 2-2 2-4z', thumb: 'M1 10h5v12H1zM8 10l4-9c2 0 4 1 3 5l-.500 3H21c2 0 2 2 1.500 4L20 20c-.500 1.500-1 2-3 2H8z', sorry: 'M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zM8 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM16 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7 18h2c1-2 5-2 6 0h2c-1-5-9-5-10 0z',
    why: 'M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zM8 9h3c0-1 .5-1.500 1.200-1.500s1.300.5 1.300 1.200c0 1.500-3 1.800-3 5.300h3c0-2.300 3.200-2.800 3.200-5.500C16.700 6.300 15 4.500 12.200 4.500S8 6.300 8 9zM10.500 15.500h3v3h-3z',
    love: 'M8 15C3.500 11.500 1 9 1 6c0-2.200 1.700-4 3.800-4C6.200 2 7.400 2.700 8 4c.6-1.300 1.800-2 3.200-2C13.300 2 15 3.800 15 6c0 3-2.500 5.500-7 9zM17 22c-3.200-2.500-5-4.300-5-6.500 0-1.700 1.200-3 2.700-3 1 0 1.900.5 2.300 1.500.4-1 1.300-1.500 2.300-1.500 1.500 0 2.700 1.300 2.700 3 0 2.200-1.800 4-5 6.500z',
    bruh: 'M12 1a11 11 0 1 1 0 22 11 11 0 0 1 0-22zM5 8.500v2h5.500v-2zM13.500 8.500v2H19v-2zM7 15.500v2.300h10v-2.300z', wtf: 'M12 0l2.500 5 5-2.500-1 5.500 5.500 1-4 4 4 4-5.500 1 1 5.500-5-2.500L12 24l-2.500-4-5 2.500 1-5.500L0 16l4-4-4-3 5.500-1-1-5.500 5 2.500zM10.500 6l.5 8h2l.5-8zM10.500 15.500v3h3v-3z',
    flag: 'M4 1h2.500v22H4zM7.500 2.500c4-2 7 2 13.500 0l-2.500 5 2.500 5c-6.500 2-9.500-2-13.500 0z', mother: 'M12 1l3 6v4l8 5v3l-8-1.500L14 21h-4l-1-3.500L1 19v-3l8-5V7zM12 5.500l-1 2.500v3h2V8zM10 22h4v1.500h-4z', over: 'M12 1l9 9h-4.500L12 5.500 7.500 10H3zM12 8l9 9h-4.500L12 12.500 7.500 17H3zM12 15l7 7h-4l-3-3-3 3H5z',
    torpedo: 'M21.500 2.500c.5 4-1 8-4.500 11.500l-1 5-4 4-1.500-5.500-4-4L1 12l4-4 5-1c3.500-3.500 7.500-5 11.500-4.500zM15.500 6.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5.500 15.500l3 3L3 21z', duel: 'M2 2h4l7 7-2 2 2 2 2-2 3.500 3.500L21 12l1.500 1.500-3 3L23 20l-3 3-3.500-3.500-3 3L12 21l2.500-2.500L2 6zM22 2v4l-5.500 5.500-4-4L18 2zM9.500 13.500l1.500 1.500-3.500 3.500L10 21l-1.500 1.500-3-3L2 23l-1-3 3.500-3.500-3-3L3 12l2.500 2.500z',
    lag: 'M12 3C7.500 3 3.500 4.700.5 7.500L3 10c2.300-2.200 5.500-3.500 9-3.500s6.700 1.300 9 3.500l2.500-2.500C20.500 4.700 16.500 3 12 3zM12 10c-2.500 0-4.800 1-6.500 2.500L8 15c1-1 2.400-1.500 4-1.500s3 .5 4 1.500l2.500-2.500C16.800 11 14.500 10 12 10zM8.500 16.500l3.500 3.500 3.500-3.500 2 2-3.500 3.500 1.500 2-2 0-1.500-.5-1.500.5h-2l1.500-2L6.500 18.500z', curse: 'M2 2h20v14H12l-6 6v-6H2zM6 5v2H4.500v1.500H6v2H4.500V12H6v1.500h1.500V12h2v1.500H11V12h1.500v-1.500H11v-2h1.500V7H11V5H9.500v2h-2V5zM7.500 8.500h2v2h-2zM15.500 4.500l.5 5.500h2l.5-5.500zM15.500 11.300v2.500h3v-2.500z',
    how: 'M1 8c0-3.500 2.500-6 6-6s6 2.300 6 5.500c0 4-4.200 4.300-4.200 8H5.200c0-5 4-5.300 4-8C9.200 6.300 8.300 5.500 7 5.500S4.700 6.500 4.700 8zM5 18h4v4H5zM16.500 2h5L20.700 15.500h-3.400zM17 18h4v4h-4z', lose: 'M23 14h-5V2h5zM16 14l-4 9c-2 0-4-1-3-5l.5-3H3c-2 0-2-2-1.500-4L4 4c.5-1.500 1-2 3-2h9z', win: 'M6 0h4l2 5 2-5h4l-3.500 8a8 8 0 1 1-5 0zM12 10.500l-1.500 3-3.300.5 2.400 2.300-.6 3.200 3-1.500 3 1.500-.6-3.200 2.400-2.300-3.300-.5z',
  };
  const NS = 'http://www.w3.org/2000/svg', draw2 = (tag, o, ...inside) => { const e = document.createElementNS(NS, tag); for (const k in o) e.setAttribute(k, o[k]); e.append(...inside); return e; }, art = name => draw2('svg', { viewBox: '0 0 24 24', class: 'art', 'aria-hidden': 'true' }, draw2('path', { d: ART[name], 'fill-rule': 'evenodd' }));
  // a canvas as large as its place on the page, cleared
  function canvas(c, w, h) { const d = Math.min(2, devicePixelRatio || 1), W1 = Math.round(w * d), H1 = Math.round(h * d); if (c.width !== W1 || c.height !== H1) { c.width = W1; c.height = H1; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return g; }
  // the field of words at the left edge of the view
  function words(box, talk, say) {
    box.replaceChildren(...Object.keys(talk).map(c => { const b = document.createElement('button'), t = document.createElement('span'), k = document.createElement('kbd'); b.type = 'button'; t.textContent = talk[c]; k.textContent = c; k.dataset.noi18n = ''; b.append(art(SIGNS[talk[c]]), t, k); b.onclick = () => say(c); return b; }));
  }
  const paths = {}, pathOf = n => paths[n] || (paths[n] = new Path2D(ART[n]));
  // What a ship says. o: { x, y: the tip below the bubble, size: of one word, said, talk, hue (null: grey), alpha, w, h: of the view }
  function bubble(g, o) {
    const q = o.size, l = q * o.said.length, sat = o.hue === null ? 0 : 1, hue = o.hue || 0; if (o.x < -l || o.x > o.w + l || o.y < 0 || o.y > o.h + 2 * q) return;
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = o.alpha; g.translate(o.x - l / 2, o.y - q); g.beginPath(); g.roundRect(0, 0, l, q, .12 * q); g.moveTo(l / 2 - .1 * q, q); g.lineTo(l / 2, 1.12 * q); g.lineTo(l / 2 + .1 * q, q); g.fillStyle = `hsla(${hue}, ${50 * sat}%, 20%, .75)`; g.fill(); g.lineWidth = 1.5; g.strokeStyle = `hsla(${hue}, ${40 * sat}%, 55%, .8)`; g.stroke();
    [...o.said].forEach((c, i) => {
      const word = tr(o.talk[c]); let f = .2 * q; g.save(); g.translate(q * i, 0); g.fillStyle = shade(o.hue, 60, 84); g.font = `${f}px ${FONT}`; while (f > 7 && g.measureText(word).width > .9 * q) g.font = `${--f}px ${FONT}`;
      g.fillText(word, q / 2, .17 * q, .94 * q); g.translate(.25 * q, .34 * q); g.scale(.5 * q / 24, .5 * q / 24); g.fill(pathOf(SIGNS[o.talk[c]]), 'evenodd'); g.restore();
    }); g.restore();
  }
  // The plate under a ship. o: { x, y: its middle, w: its width, small, hue, name, level, rank, score, shield, gems (0 to 1), medals: [[sign, colour]] }
  function plate(g, o) {
    const s = o.scale || 1, u = o.w / 32, ph = 8 * u, l = o.x - o.w / 2 + 2 * u, t = o.y - (o.small ? 0 : ph / 2), bw = o.w - 4 * u, line = (n, v, c) => { const b = t + n * ph; g.fillStyle = 'rgba(0, 0, 0, .5)'; g.fillRect(l, b, bw, .13 * ph); g.fillStyle = c; g.fillRect(l, b, bw * Math.max(0, Math.min(1, v)), .13 * ph); };
    g.save(); g.textBaseline = 'top'; g.shadowColor = '#000'; g.shadowBlur = 3; g.fillStyle = shade(o.hue, 50, 80); g.font = `${Math.max(10 * s, 2 * u)}px ${FONT}`; g.textAlign = 'right'; g.fillText('Lv' + o.level, l + bw, t); if (o.rank) g.fillText('#' + o.rank, l + bw, t + .34 * ph); g.textAlign = 'left'; g.fillText(o.name, l, t, bw - 5.5 * u); g.fillText(String(Math.round(o.score)), l, t + .34 * ph);
    g.shadowBlur = 0; line(.7, o.shield, 'hsla(180, 100%, 75%, .85)'); line(.88, o.gems, 'hsla(0, 100%, 75%, .85)'); if (o.medals) { g.textAlign = 'center'; o.medals.forEach((m, i) => { g.fillStyle = m[1]; g.fillText(m[0], l + bw / 2 + (i - (o.medals.length - 1) / 2) * 3 * u, t + 1.08 * ph); }); } g.restore();
  }
  // The ground of a radar of width w: glow, squares that go by as the ship at (x, y) flies, arcs. k: half widths of the radar for one map unit
  function field(g, w, hue, x, y, k) {
    const tone = (l, a) => `hsla(${hue}, 45%, ${l}%, ${a})`, glow = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, .62 * w); glow.addColorStop(0, tone(65, .34)); glow.addColorStop(1, tone(50, 0)); g.fillStyle = glow; g.fillRect(0, 0, w, w);
    const step = w / 20, lag = (v, s) => ((s * v * k * w / 2) % step + step) % step; g.strokeStyle = tone(75, .13); g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 20; i++) { const a = Math.round(i * step + lag(x, -1)) + .5, b = Math.round(i * step + lag(y, 1)) + .5; g.moveTo(a, 0); g.lineTo(a, w); g.moveTo(0, b); g.lineTo(w, b); } g.stroke();
    g.strokeStyle = tone(80, .3); g.lineWidth = Math.max(1, w / 110); for (const r of [.1, .3, .5, .7]) for (const [a, b] of [[Math.PI, 1.3 * Math.PI], [1.7 * Math.PI, 2 * Math.PI], [.36 * Math.PI, .64 * Math.PI]]) { g.beginPath(); g.arc(w / 2, w / 2, r * w / 2, a, b); g.stroke(); }
  }
  // a ship on the radar: a cross in its colour; your own in the middle
  function blip(g, x, y, r, color) { g.lineCap = 'round'; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.strokeStyle = 'rgba(0, 0, 0, .7)'; g.lineWidth = 4; g.stroke(); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); }
  // what the free camera sees: half its height as a part of the radar's half width, and its width per height
  function frame(g, w, half, wide) { const v = w / 2 * half; g.strokeStyle = 'rgba(255, 255, 255, .8)'; g.lineWidth = 1; g.strokeRect(w / 2 - v * wide, w / 2 - v, 2 * v * wide, 2 * v); }
  function here(g, w, unit) { const c = w / 2, r = 1.1 * unit, q = .36 * unit; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 3; g.beginPath(); g.rect(c - r, c - q, 2 * r, 2 * q); g.rect(c - q, c - r, 2 * q, 2 * r); g.fill(); g.shadowBlur = 0; }
  // Where a ship was destroyed, for five seconds: a skull, R.I.P and its name. Places, size (12 units) and fading are those of the game; the drawing is ours. It lies below the ships
  function stone(r) {
    if (r.pic) return r.pic; const n = 512, c = r.pic = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = n; g.scale(n, n); g.translate(.5, 0); g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'round';
    const both = L => [...L, ...L.slice().reverse().map(([x, y]) => [-x, y])], area = L => { L.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); }, eye = [[.106, .217], [.153, .248], [.164, .319], [.106, .363], [.041, .32]];
    g.beginPath(); area(both([[0, .017], [.222, .119], [.208, .272], [.228, .337], [.167, .478], [.097, .45], [.111, .511], [.102, .55], [.083, .537], [.067, .548], [.05, .537], [.033, .548], [.016, .537], [0, .547]])); area(eye); area(eye.map(([x, y]) => [-x, y])); area(both([[0, .35], [.037, .428], [.015, .478], [.006, .47], [0, .443]])); g.fill('evenodd');
    g.setTransform(1, 0, 0, 1, 0, 0); g.font = `400 ${.1 * n}px ${FONT}`; g.textAlign = 'center'; g.fillText(r.name, n / 2, .83 * n, .98 * n); g.font = `600 ${.12 * n}px ${FONT}`; g.fillText('R.I.P', n / 2, .67 * n); return c;
  }
  /* the figures at the upper left: lives, points and tier, three rows of segments, RCS. Made once for each screen; figures of a match and of the test flight go in with fill() and count() */
  const el2 = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) { e.textContent = text; e.dataset.noi18n = ''; } return e; }, put = (e, t) => { if (e.textContent !== t) e.textContent = t; };
  const bar = (name, pic, cls) => { const d = el2('div', 'mline ' + cls), v = el2('b', '', ''), i = el2('i'), box = el2('span', 'mseg'); d.title = name; box.append(i); d.append(art(pic), box, v); return { d, v, i }; };
  function status(rcs) {
    const q = { box: el2('div', 'mfig'), lives: el2('b', '', ''), score: el2('span', 'mscore', ''), level: el2('span', 'mlv', ''), shield: bar('Shield', 'shield', 'bsh'), energy: bar('Energy', 'bolt', 'ben'), gems: bar('Gems', 'gem', 'bgem'), brake: el2('button', 'mrcs'), brakeOn: el2('span', '', ''), ship: el2('i') }, first = el2('div', 'mfirst'), heart = el2('span', 'mheart');
    heart.title = 'Lives'; heart.append(art('heart'), q.lives); q.score.append(el2('i'), el2('b')); first.append(heart, q.score, q.level); q.brake.type = 'button'; q.brake.title = 'RCS brakes the ship when it does not thrust; without it the ship glides on (Ctrl)'; q.brake.onclick = rcs; q.brake.append(q.brakeOn, q.ship, el2('kbd', '', 'CTRL')); q.box.append(first, q.shield.d, q.energy.d, q.gems.d, q.brake); return q;
  }
  // v: { lives, level, name, model, rcs, shield, energy, gems: [now, most], pulse: whether the main shot is ready (null: there is none) }
  function fill(q, v) {
    put(q.level, 'Lv' + v.level); q.level.title = v.name; put(q.lives, v.lives === Infinity ? '∞' : String(v.lives)); q.energy.d.className = 'mline ben' + (v.pulse === null ? '' : v.pulse ? ' ready' : ' wait');
    for (const key of ['shield', 'energy', 'gems']) { const r = q[key], [now, all] = v[key], n = key === 'gems' ? Math.floor(now) : Math.round(now); put(r.v, n > 9999 ? Math.ceil(n / 1000) + 'k' : String(n)); r.i.style.width = Math.max(0, Math.min(100, 100 * now / Math.max(1e-6, all))) + '%'; r.v.title = `${Math.floor(now)} / ${Math.round(all)}`; }
    put(q.brakeOn, 'RCS: ' + (v.rcs ? 'ON' : 'OFF')); q.brake.setAttribute('aria-pressed', String(!!v.rcs)); if (q.worn !== v.model) { q.worn = v.model; q.ship.style.setProperty('--p', `url(${outline(v.model)})`); } q.ship.title = v.name;
  }
  function count(q, to) {                                       // the points run up to a new value in about half a second
    if (q.sum === undefined || to < q.sum) q.sum = to; const now = performance.now(), dt = Math.min(200, now - (q.sumAt || now)); q.sumAt = now; if (q.sum < to) { q.gain = Math.max(q.gain || 0, (to - q.sum) / 600); q.sum = Math.min(to, q.sum + q.gain * dt); if (q.sum >= to) q.gain = 0; }
    const s = String(Math.round(q.sum)); put(q.score.firstChild, '0'.repeat(Math.max(0, 6 - s.length))); put(q.score.lastChild, s);
  }
  // the outline of a ship or weapon seen from above, its nose up
  const outlines = new WeakMap();
  function outline(model) {
    if (outlines.has(model)) return outlines.get(model); const c = document.createElement('canvas'), n = c.width = c.height = 96, g = c.getContext('2d'), P = model.vertices; let r = 1e-6; for (const v of P) r = Math.max(r, Math.abs(v[0]), Math.abs(v[1])); const k = .48 * n / r; g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = .6;
    for (const f of model.faces) { g.beginPath(); f.i.forEach((a, q) => g[q ? 'lineTo' : 'moveTo'](n / 2 + P[a][1] * k, n / 2 + P[a][0] * k)); g.closePath(); g.fill(); g.stroke(); } const u = c.toDataURL(); outlines.set(model, u); return u;
  }
  // the points for a destroyed ship, large and white where it was, rising and fading. o: { n, x, y, t: 0 to 1, small }
  function points(g, o) { g.save(); g.font = `800 ${o.small ? 24 : 34}px system-ui, sans-serif`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6; g.globalAlpha = Math.max(0, Math.min(1, 2 * (1 - o.t))); g.fillText('+' + o.n, o.x, o.y - 30 * o.t); g.restore(); }
  const STATS = [['Capacity', 'shield', 'sh'], ['Regen', 'shieldUp', 'sh'], ['Capacity', 'bolt', 'en'], ['Regen', 'boltUp', 'en'], ['Damage', 'burst', 'la'], ['Speed', 'beams', 'la'], ['Speed', 'thrust', 'fl'], ['Agility', 'turn', 'fl']];       // the eight upgrades in the order of their keys: short name, picture, color
  return { FONT, ART, SIGNS, STATS, art, draw2, shade, canvas, words, bubble, plate, field, blip, here, frame, stone, status, fill, count, outline, points };
})();
