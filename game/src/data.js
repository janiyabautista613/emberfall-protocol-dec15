// SPDX-License-Identifier: MIT
// Emberfall Protocol — unit classes, terrain legend and the three skyfarm missions.
// Pure data: no DOM, so the Node test-suite imports this file directly.

export const BOARD_W = 11;
export const BOARD_H = 8;

export const TERRAIN = {
  '.': { name: 'Loam deck', cost: 1, cover: 0, elev: 0, blurb: 'Open ground.' },
  ',': { name: 'Crop rows', cost: 1, cover: 20, elev: 0, blurb: 'Cover: attackers suffer -20% hit.' },
  '~': { name: 'Irrigation channel', cost: 2, cover: 0, elev: 0, blurb: 'Slow to wade. Lightning conducts: +3 damage here.' },
  '^': { name: 'Terrace', cost: 2, cover: 10, elev: 1, blurb: 'High ground: +10% hit and +1 range; light cover.' },
  '#': { name: 'Solar panel', cost: 99, cover: 30, elev: 0, blurb: 'Impassable. Blocks shots; adjacent units gain heavy cover.' },
  '*': { name: 'Ember vent', cost: 1, cover: 0, elev: 0, blurb: 'Ending a turn here burns for 4. Mortars love it.' },
  '=': { name: 'Canal bridge', cost: 1, cover: 0, elev: 0, blurb: 'Dry crossing over the channel.' },
  'R': { name: 'Repair relay', cost: 1, cover: 10, elev: 0, blurb: 'A unit ending its turn here repairs 4 HP.' },
};

export const CLASSES = {
  warden: {
    name: 'Warden', side: 'player', glyph: 'W', hp: 36, move: 4, speed: 5, armor: 2,
    weapon: { name: 'Pile-driver', range: 1, minRange: 1, dmg: 9, acc: 95, kind: 'melee' },
    ability: { id: 'aegis', name: 'Aegis Field', cd: 3, kind: 'self', blurb: 'Shield self and adjacent allies for 7.' },
    passive: 'Guard aura: adjacent allies take -2 damage.',
    color: '#ffb454', dark: '#8a4d16',
  },
  lancer: {
    name: 'Lancer', side: 'player', glyph: 'L', hp: 25, move: 5, speed: 8, armor: 1,
    weapon: { name: 'Arc lance', range: 2, minRange: 1, dmg: 8, acc: 92, kind: 'melee' },
    ability: { id: 'skewer', name: 'Skewer Line', cd: 3, kind: 'line', range: 3, dmg: 7, acc: 90, blurb: 'Pierce every enemy in a line of 3 for 7.' },
    passive: 'Reach 2: strikes over crop rows and channels.',
    color: '#4dd8ff', dark: '#14607a',
  },
  mortar: {
    name: 'Bloom Mortar', side: 'player', glyph: 'B', hp: 21, move: 3, speed: 4, armor: 0,
    weapon: { name: 'Seed mortar', range: 5, minRange: 2, dmg: 7, acc: 85, kind: 'lob', aoe: 1 },
    ability: { id: 'ember', name: 'Ember Seed', cd: 3, kind: 'lob', range: 5, minRange: 2, dmg: 5, acc: 90, aoe: 1, blurb: 'Lobbed blast that sets every victim burning.' },
    passive: 'Splash: mortar shells hit the target tile and its neighbours.',
    color: '#ff7ab6', dark: '#7a2450',
  },
  drone: {
    name: 'Patchdrone', side: 'player', glyph: 'P', hp: 19, move: 6, speed: 9, armor: 0,
    weapon: { name: 'Arc welder', range: 3, minRange: 1, dmg: 5, acc: 92, kind: 'shot' },
    ability: { id: 'mend', name: 'Mend Beam', cd: 2, kind: 'ally', range: 3, heal: 9, blurb: 'Repair an ally for 9 HP (or itself).' },
    passive: 'Hover: channels and vents cost it nothing, and never burn it.',
    color: '#7dff9a', dark: '#1d6b38',
  },
  sniper: {
    name: 'Longshade', side: 'player', glyph: 'S', hp: 20, move: 4, speed: 7, armor: 0,
    weapon: { name: 'Prism rifle', range: 6, minRange: 2, dmg: 11, acc: 82, kind: 'shot' },
    ability: { id: 'mark', name: 'Paint Target', cd: 2, kind: 'enemy', range: 6, blurb: 'Mark an enemy: +20% to be hit, crits against it double.' },
    passive: 'Deadeye: +15% hit from a terrace instead of +10%.',
    color: '#c9a7ff', dark: '#4d2f7a',
  },
  gusthound: {
    name: 'Gusthound', side: 'enemy', glyph: 'G', hp: 17, move: 6, speed: 10, armor: 0,
    weapon: { name: 'Cyclone jaws', range: 1, minRange: 1, dmg: 7, acc: 92, kind: 'melee' },
    ability: { id: 'pounce', name: 'Pounce', cd: 3, kind: 'self', blurb: 'Gains +3 move this activation.' },
    passive: 'Fastest thing on the farm. It will reach your back line.',
    color: '#9ad1ff', dark: '#2b4d7a',
  },
  hailspitter: {
    name: 'Hailspitter', side: 'enemy', glyph: 'H', hp: 19, move: 4, speed: 6, armor: 0,
    weapon: { name: 'Hail volley', range: 4, minRange: 1, dmg: 6, acc: 86, kind: 'shot', chill: true },
    ability: { id: 'sleet', name: 'Sleet Burst', cd: 3, kind: 'lob', range: 4, minRange: 2, dmg: 4, acc: 88, aoe: 1, blurb: 'Chilling splash that slows everyone it touches.' },
    passive: 'Its hits chill: -2 move next activation.',
    color: '#bfe9ff', dark: '#3a6b8a',
  },
  frosthulk: {
    name: 'Frost Hulk', side: 'enemy', glyph: 'F', hp: 42, move: 3, speed: 3, armor: 2,
    weapon: { name: 'Glacier fist', range: 1, minRange: 1, dmg: 10, acc: 88, kind: 'melee' },
    ability: { id: 'slam', name: 'Permafrost Slam', cd: 3, kind: 'self', dmg: 5, blurb: 'Roots and chills every adjacent enemy for 5.' },
    passive: 'Armour 2. Rooting your Warden is its whole personality.',
    color: '#e8f6ff', dark: '#5a7d99',
  },
  stormcaller: {
    name: 'Stormcaller', side: 'enemy', glyph: 'T', hp: 21, move: 4, speed: 6, armor: 0,
    weapon: { name: 'Chain lightning', range: 4, minRange: 1, dmg: 6, acc: 90, kind: 'chain' },
    ability: { id: 'tempest', name: 'Tempest Call', cd: 4, kind: 'lob', range: 5, minRange: 2, dmg: 6, acc: 85, aoe: 1, blurb: 'A lightning strike that loves wet ground.' },
    passive: 'Lightning arcs to an adjacent unit; +3 in a channel.',
    color: '#ffe45e', dark: '#7a6414',
  },
  monsoon: {
    name: 'MONSOON ENGINE', side: 'enemy', glyph: 'M', hp: 58, move: 2, speed: 5, armor: 2, boss: true,
    weapon: { name: 'Deluge cannon', range: 5, minRange: 2, dmg: 8, acc: 84, kind: 'lob', aoe: 1 },
    ability: { id: 'summon', name: 'Seed a Gusthound', cd: 4, kind: 'self', blurb: 'Assembles a fresh Gusthound beside it.' },
    passive: 'The rogue weather heart. Destroy it to end the storm.',
    color: '#ff5e5e', dark: '#7a1d1d',
  },
};

export const SQUAD = [
  { cls: 'warden', name: 'Bastion-9' },
  { cls: 'lancer', name: 'Pike' },
  { cls: 'mortar', name: 'Bloom' },
  { cls: 'drone', name: 'Mend' },
  { cls: 'sniper', name: 'Longshade' },
];

export const MISSIONS = [
  {
    id: 1, title: 'Mission 1 — First Frost on the Terraces',
    brief: 'Rogue weather machines have seized the lower skyfarm. Drive them off the terraces: defeat every machine. Crop rows and terraces are cover — use them, and keep Bloom behind Bastion-9.',
    objective: 'Defeat every weather machine',
    enemyMods: { hp: 3, dmg: 0, acc: 2 },
    rows: [
      '..,,..^....',
      '.#..,..^,,.',
      '..~~=~~....',
      'R.,~~..,,,.',
      '..~~=~~.#..',
      '.,,..*..,..',
      '..#.,,..^..',
      '....,,.....',
    ],
    playerAt: [[0, 2], [1, 3], [0, 5], [1, 6], [0, 1]],
    enemies: [
      { cls: 'gusthound', name: 'Gusthound', x: 9, y: 1 },
      { cls: 'hailspitter', name: 'Hailspitter', x: 9, y: 3 },
      { cls: 'gusthound', name: 'Gusthound', x: 8, y: 6 },
      { cls: 'stormcaller', name: 'Stormcaller', x: 10, y: 4 },
      { cls: 'hailspitter', name: 'Hailspitter', x: 8, y: 0 },
      { cls: 'gusthound', name: 'Gusthound', x: 10, y: 7 },
    ],
  },
  {
    id: 2, title: 'Mission 2 — The Irrigation War',
    brief: 'The channels are live and the Stormcallers know it: lightning conducts through water for +3. Cross at the bridges, hold the repair relay, and break the Frost Hulk anchoring their line.',
    objective: 'Defeat every weather machine',
    enemyMods: { hp: 5, dmg: 1, acc: 5 },
    rows: [
      '.,^..~~..,.',
      '..#..~~.#..',
      '....=~~....',
      ',,R.~~..,,.',
      '....~~=..*.',
      '.#..~~..#..',
      '..,,~~..^,.',
      '....~~.....',
    ],
    playerAt: [[0, 2], [1, 4], [0, 6], [1, 1], [0, 0]],
    enemies: [
      { cls: 'frosthulk', name: 'Frost Hulk', x: 7, y: 3 },
      { cls: 'stormcaller', name: 'Stormcaller', x: 9, y: 2 },
      { cls: 'stormcaller', name: 'Stormcaller', x: 9, y: 5 },
      { cls: 'gusthound', name: 'Gusthound', x: 8, y: 0 },
      { cls: 'gusthound', name: 'Gusthound', x: 8, y: 7 },
      { cls: 'hailspitter', name: 'Hailspitter', x: 10, y: 4 },
    ],
  },
  {
    id: 3, title: 'Mission 3 — Kill the Monsoon Engine',
    brief: 'Above the ember vents sits the Monsoon Engine, seeding Gusthounds and drowning the harvest. Destroy the Engine — its escorts do not matter if it falls. Watch the vents: they burn friend and foe alike.',
    objective: 'Destroy the MONSOON ENGINE',
    rows: [
      '..,,^...,,.',
      '.#...*..#..',
      '...~~=~~...',
      ',,R.~~...,,',
      '...~~=~~.*.',
      '.#..*...#..',
      '..,,^..,,..',
      '....,,.....',
    ],
    playerAt: [[0, 2], [1, 3], [0, 5], [1, 6], [0, 1]],
    enemies: [
      { cls: 'monsoon', name: 'MONSOON ENGINE', x: 9, y: 3 },
      { cls: 'frosthulk', name: 'Frost Hulk', x: 7, y: 3 },
      { cls: 'stormcaller', name: 'Stormcaller', x: 9, y: 1 },
      { cls: 'hailspitter', name: 'Hailspitter', x: 9, y: 6 },
      { cls: 'gusthound', name: 'Gusthound', x: 7, y: 5 },
      { cls: 'gusthound', name: 'Gusthound', x: 8, y: 0 },
    ],
  },
];

export const UPGRADES = [
  { id: 'plating', name: 'Ceramic Plating', blurb: 'Every gardener: +6 max HP and heal 6 now.' },
  { id: 'servos', name: 'Overclocked Servos', blurb: 'Every gardener: +1 move, permanently.' },
  { id: 'optics', name: 'Prism Optics', blurb: 'Every gardener: +8% hit chance, permanently.' },
  { id: 'capacitors', name: 'Hot Capacitors', blurb: 'Every gardener: +1 weapon damage, permanently.' },
];

export const DIFFICULTIES = {
  story: { name: 'Story', enemyDmg: 0.75, enemyAcc: -10, scoreMul: 0.8, blurb: 'Machines hit softer. Learn the farm.' },
  standard: { name: 'Standard', enemyDmg: 1, enemyAcc: 0, scoreMul: 1, blurb: 'The intended storm.' },
  brutal: { name: 'Brutal', enemyDmg: 1.2, enemyAcc: 8, scoreMul: 1.5, blurb: 'The Engine is angry. +50% score.' },
};
