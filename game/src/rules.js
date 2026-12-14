// SPDX-License-Identifier: MIT
// Emberfall Protocol — pure tactics rules: pathfinding, line of sight, combat
// forecasting and resolution, statuses and win/lose. No DOM anywhere in here,
// so tests/logic.test.mjs can simulate whole battles under Node.

import { BOARD_W, BOARD_H, TERRAIN, CLASSES, SQUAD } from './data.js';

export const key = (x, y) => x + ',' + y;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let nextId = 1;
export function makeUnit(cls, name, x, y, mods = {}) {
  const c = CLASSES[cls];
  return {
    id: nextId++, cls, name, x, y, side: c.side,
    hp: c.hp + (mods.hp || 0), maxHp: c.hp + (mods.hp || 0),
    move: c.move + (mods.move || 0), speed: c.speed, armor: c.armor,
    dmgBonus: mods.dmg || 0, accBonus: mods.acc || 0,
    shield: 0, burn: 0, chill: 0, root: 0, mark: 0, defend: 0,
    cd: 0, moved: false, acted: false, overwatch: false, alive: true,
    flash: 0, px: x, py: y,
  };
}

export function buildMission(mission, squadState, mods) {
  nextId = 1;
  const grid = mission.rows.map((r) => r.split(''));
  const units = [];
  SQUAD.forEach((s, i) => {
    const [x, y] = mission.playerAt[i];
    const u = makeUnit(s.cls, s.name, x, y, mods);
    if (squadState && squadState[i] != null) {
      u.hp = Math.max(1, Math.min(u.maxHp, squadState[i]));
    }
    units.push(u);
  });
  for (const e of mission.enemies) {
    units.push(makeUnit(e.cls, e.name, e.x, e.y, mission.enemyMods || {}));
  }
  return { grid, units };
}

export const terrainAt = (state, x, y) => TERRAIN[state.grid[y][x]] || TERRAIN['.'];
export const unitAt = (state, x, y) => state.units.find((u) => u.alive && u.x === x && u.y === y);
export const living = (state, side) => state.units.filter((u) => u.alive && u.side === side);

export function movePoints(unit) {
  let m = unit.move;
  if (unit.chill > 0) m -= 2;
  if (unit.root > 0) m = 0;
  return Math.max(0, m);
}

// Dijkstra over terrain costs. Enemies block passage; allies can be passed
// through but not stopped on. Returns Map key -> {x,y,cost,prev}.
export function reachableTiles(state, unit) {
  const budget = movePoints(unit);
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const t = terrainAt(state, x, y);
      if (t.cost >= 99) continue;
      const occ = unitAt(state, x, y);
      if (occ && occ.side !== unit.side) continue;
      let step = t.cost;
      if (unit.cls === 'drone') step = 1; // hover
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(x, y);
      if (!best.has(k) || best.get(k).cost > cost) {
        const node = { x, y, cost, prev: cur };
        best.set(k, node);
        frontier.push(node);
      }
    }
  }
  // Cannot end on an occupied tile (except its own).
  for (const [k, n] of [...best]) {
    const occ = unitAt(state, n.x, n.y);
    if (occ && occ !== unit) best.delete(k);
  }
  return best;
}

export function pathTo(reach, x, y) {
  let node = reach.get(key(x, y));
  if (!node) return null;
  const path = [];
  while (node) { path.unshift({ x: node.x, y: node.y }); node = node.prev; }
  return path;
}

// Bresenham line; solar panels block shots (not lobbed shells or melee reach).
export function lineBlocked(state, a, b) {
  let x0 = a.x, y0 = a.y;
  const dx = Math.abs(b.x - x0), dy = -Math.abs(b.y - y0);
  const sx = x0 < b.x ? 1 : -1, sy = y0 < b.y ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 40; guard++) {
    if (!(x0 === a.x && y0 === a.y) && !(x0 === b.x && y0 === b.y)) {
      if (state.grid[y0][x0] === '#') return true;
    }
    if (x0 === b.x && y0 === b.y) return false;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return false;
}

export function effectiveRange(state, unit, weapon) {
  let r = weapon.range;
  if (terrainAt(state, unit.x, unit.y).elev > 0 && weapon.kind !== 'melee') r += 1;
  return r;
}

export function canTarget(state, attacker, tx, ty, weapon) {
  const d = Math.abs(attacker.x - tx) + Math.abs(attacker.y - ty);
  if (d < weapon.minRange || d > effectiveRange(state, attacker, weapon)) return false;
  if (weapon.kind === 'shot' || weapon.kind === 'chain') {
    if (lineBlocked(state, attacker, { x: tx, y: ty })) return false;
  }
  return true;
}

// Every tile a weapon could be aimed at from the unit's current position.
export function targetTiles(state, unit, weapon) {
  const tiles = [];
  for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
    if (canTarget(state, unit, x, y, weapon)) tiles.push({ x, y });
  }
  return tiles;
}

function adjacentCover(state, unit) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = unit.x + dx, y = unit.y + dy;
    if (inBoard(x, y) && state.grid[y][x] === '#') return 30;
  }
  return 0;
}

export function guardAura(state, defender) {
  if (defender.side !== 'player') return 0;
  const warden = state.units.find((u) => u.alive && u.cls === 'warden' && u !== defender);
  return warden && dist(warden, defender) === 1 ? 2 : 0;
}

// The full forecast a player sees before committing — and the AI scores with.
export function forecast(state, attacker, defender, weapon, diff) {
  const notes = [];
  let acc = weapon.acc + (attacker.accBonus || 0);
  if (attacker.side === 'enemy' && diff) acc += diff.enemyAcc;
  const aElev = terrainAt(state, attacker.x, attacker.y).elev;
  const dElev = terrainAt(state, defender.x, defender.y).elev;
  if (aElev > dElev && weapon.kind !== 'melee') {
    const bonus = attacker.cls === 'sniper' ? 15 : 10;
    acc += bonus; notes.push('high ground +' + bonus + '%');
  }
  const cover = Math.max(terrainAt(state, defender.x, defender.y).cover, adjacentCover(state, defender));
  if (cover > 0 && weapon.kind !== 'lob') { acc -= cover; notes.push('cover -' + cover + '%'); }
  if (defender.mark > 0) { acc += 20; notes.push('marked +20%'); }
  acc = Math.max(25, Math.min(98, acc));

  let dmg = weapon.dmg + (attacker.dmgBonus || 0);
  if (attacker.side === 'enemy' && diff) dmg = Math.round(dmg * diff.enemyDmg);
  if ((weapon.kind === 'chain' || attacker.cls === 'stormcaller') &&
      state.grid[defender.y][defender.x] === '~') {
    dmg += 3; notes.push('channel conducts +3');
  }
  const armor = defender.armor + (defender.defend > 0 ? 2 : 0) + guardAura(state, defender);
  if (armor > 0) notes.push('armour -' + armor);
  const net = Math.max(1, dmg - armor);
  const critChance = defender.mark > 0 ? 20 : 10;
  const crit = Math.max(1, Math.round(dmg * 1.5) - armor);
  return {
    acc, dmg: net, crit, critChance, notes,
    lethal: net >= defender.hp + defender.shield,
    expected: (acc / 100) * (net * (1 - critChance / 100) + crit * (critChance / 100)),
  };
}

// Applies damage through shield then HP. Returns {dealt, killed}.
export function applyDamage(state, target, amount, events) {
  let left = amount;
  if (target.shield > 0) {
    const soaked = Math.min(target.shield, left);
    target.shield -= soaked; left -= soaked;
  }
  target.hp -= left;
  target.flash = 1;
  let killed = false;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0; target.alive = false; killed = true;
    if (events) events.push({ type: 'death', unit: target });
  }
  return { dealt: amount, killed };
}

// Resolves one weapon strike on one defender. Events describe what happened
// so the renderer can animate and the log can explain a miss.
export function resolveStrike(state, attacker, defender, weapon, rng, diff, events) {
  const f = forecast(state, attacker, defender, weapon, diff);
  const roll = Math.floor(rng() * 100) + 1;
  if (roll > f.acc) {
    const why = f.notes.length ? ' (' + f.notes.join(', ') + ')' : '';
    events.push({ type: 'miss', attacker, defender, roll, acc: f.acc,
      text: attacker.name + ' misses ' + defender.name + ' — rolled ' + roll + ' vs ' + f.acc + '%' + why });
    return { hit: false, dmg: 0, killed: false };
  }
  const crit = rng() * 100 < f.critChance;
  const dmg = crit ? f.crit : f.dmg;
  const res = applyDamage(state, defender, dmg, events);
  events.push({ type: 'hit', attacker, defender, dmg, crit,
    text: attacker.name + ' hits ' + defender.name + ' for ' + dmg + (crit ? ' CRIT' : '') +
      (res.killed ? ' — destroyed!' : '') });
  if (weapon.chill && defender.alive) defender.chill = Math.max(defender.chill, 1);
  return { hit: true, dmg, crit, killed: res.killed };
}

// Tiles splashed by an AoE weapon aimed at (tx,ty): the tile plus neighbours.
export function splashTiles(tx, ty) {
  const out = [{ x: tx, y: ty }];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (inBoard(tx + dx, ty + dy)) out.push({ x: tx + dx, y: ty + dy });
  }
  return out;
}

// End-of-activation terrain and status ticks for one unit.
export function endOfActivation(state, unit, events) {
  const tile = state.grid[unit.y][unit.x];
  if (unit.alive && tile === '*' && unit.cls !== 'drone') {
    const r = applyDamage(state, unit, 4, events);
    events.push({ type: 'terrain', unit, dmg: 4,
      text: unit.name + ' stands on an ember vent and burns for 4' + (r.killed ? ' — destroyed!' : '') });
  }
  if (unit.alive && tile === 'R') {
    const healed = Math.min(4, unit.maxHp - unit.hp);
    if (healed > 0) {
      unit.hp += healed;
      events.push({ type: 'heal', unit, amount: healed, text: unit.name + ' repairs ' + healed + ' at the relay' });
    }
  }
}

// Start-of-activation ticks: burning, cooldowns, expiring stances.
export function startOfActivation(state, unit, events) {
  unit.moved = false; unit.acted = false; unit.overwatch = false;
  if (unit.cd > 0) unit.cd--;
  if (unit.defend > 0) unit.defend--;
  if (unit.alive && unit.burn > 0) {
    unit.burn--;
    const r = applyDamage(state, unit, 3, events);
    events.push({ type: 'terrain', unit, dmg: 3,
      text: unit.name + ' burns for 3' + (r.killed ? ' — destroyed!' : '') });
  }
}

export function finishActivation(unit) {
  if (unit.chill > 0) unit.chill--;
  if (unit.root > 0) unit.root--;
  if (unit.mark > 0) unit.mark--;
}

// Speed-ordered initiative for a round; player wins ties.
export function initiativeOrder(state) {
  return state.units.filter((u) => u.alive)
    .sort((a, b) => (b.speed - a.speed) || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1));
}

export function battleOutcome(state, mission) {
  if (living(state, 'player').length === 0) return 'defeat';
  if (mission.id === 3) {
    const boss = state.units.find((u) => u.cls === 'monsoon');
    if (boss && !boss.alive) return 'victory';
  } else if (living(state, 'enemy').length === 0) return 'victory';
  return null;
}

// How many enemy weapons could reach a tile next activation (danger zone).
export function threatMap(state, side) {
  const threat = new Map();
  for (const u of living(state, side)) {
    const w = CLASSES[u.cls].weapon;
    const reach = reachableTiles(state, u);
    const seen = new Set();
    for (const node of reach.values()) {
      const ghost = { ...u, x: node.x, y: node.y };
      for (let y = 0; y < BOARD_H; y++) for (let x = 0; x < BOARD_W; x++) {
        const d = Math.abs(x - node.x) + Math.abs(y - node.y);
        if (d >= w.minRange && d <= w.range + 1 && !seen.has(key(x, y))) {
          seen.add(key(x, y));
          threat.set(key(x, y), (threat.get(key(x, y)) || 0) + 1);
        }
      }
      void ghost;
    }
  }
  return threat;
}
