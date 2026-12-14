// SPDX-License-Identifier: MIT
// Emberfall Protocol — the weather-machine AI. It scores every reachable tile
// against every shot it could take from there (expected damage, kill value,
// cover, high ground, hazards, exposure to return fire) and picks the best
// plan. It uses abilities, focus-fires wounded gardeners, and will not stand
// on an ember vent unless the kill is worth it. Same planner drives the
// enemy turn in the browser and the balance simulations in the tests.

import { CLASSES } from './data.js';
import {
  reachableTiles, pathTo, unitAt, living, dist, forecast, canTarget,
  terrainAt, threatMap, key, splashTiles,
} from './rules.js';
import { weaponOf, abilityOf } from './actions.js';

function tileValue(state, unit, x, y, threat) {
  const t = terrainAt(state, x, y);
  let v = 0;
  v += t.cover * 0.06;                 // cover is worth real expected HP
  if (t.elev > 0) v += 1.2;            // high ground
  if (state.grid[y][x] === '*') v -= 5; // ember vent burns 4
  if (state.grid[y][x] === '~') v -= 0.7; // conductive water
  if (state.grid[y][x] === 'R') v += 0.6;
  const watchers = threat.get(key(x, y)) || 0;
  // Melee units must close to fight at all, so they discount exposure.
  const exposure = CLASSES[unit.cls].weapon.range <= 2 ? 0.18 : 0.45;
  v -= watchers * exposure;            // exposure to return fire
  // Wounded units value safety more; tanks value the front line.
  if (unit.hp <= unit.maxHp * 0.35) v -= watchers * 0.8;
  return v;
}

function shotValue(state, unit, fromX, fromY, target, weapon, diff) {
  const ghost = { ...unit, x: fromX, y: fromY };
  const f = forecast(state, ghost, target, weapon, diff);
  let v = f.expected * 1.35;
  if (f.lethal) v += 9 + target.maxHp * 0.12;      // finishing a unit is huge
  v += (1 - target.hp / target.maxHp) * 2.2;        // focus fire the wounded
  if (target.cls === 'drone') v += 1.6;             // kill the healer first
  if (target.cls === 'mortar' || target.cls === 'sniper') v += 0.8;
  if (weapon.aoe) {
    // Splash value: neighbours of the aim tile, friend or foe.
    for (const t of splashTiles(target.x, target.y)) {
      const occ = unitAt(state, t.x, t.y);
      if (!occ || occ === target || occ === unit) continue;
      const splash = forecast(state, ghost, occ, weapon, diff);
      v += (occ.side !== unit.side ? 1 : -1.4) * splash.expected * 1.1;
      if (occ.side !== unit.side && splash.lethal) v += 7;
    }
  }
  if (weapon.kind === 'chain') {
    const arc = state.units.some((u) => u.alive && u !== target && u !== unit &&
      u.side !== unit.side && dist(u, target) === 1);
    if (arc) v += 2.4;
  }
  return v;
}

// Plan one activation. Returns { path, action } where action is one of
// attack / ability / overwatch / defend / wait with an aim tile.
export function planActivation(state, unit, diff) {
  const foes = living(state, unit.side === 'player' ? 'enemy' : 'player');
  const weapon = weaponOf(unit);
  const ab = abilityOf(unit);
  const threat = threatMap(state, foes[0] ? foes[0].side : 'player');
  const reach = reachableTiles(state, unit);

  let best = null;
  const consider = (score, x, y, action) => {
    if (!best || score > best.score) best = { score, x, y, action };
  };

  for (const node of reach.values()) {
    const { x, y } = node;
    const base = tileValue(state, unit, x, y, threat) - node.cost * 0.04;
    const ghost = { ...unit, x, y };

    // Weapon shots from this tile.
    for (const foe of foes) {
      if (!canTarget(state, ghost, foe.x, foe.y, weapon)) continue;
      consider(base + shotValue(state, unit, x, y, foe, weapon, diff),
        x, y, { type: 'attack', tx: foe.x, ty: foe.y, target: foe });
    }

    // Ability plays from this tile.
    if (unit.cd <= 0) {
      if (ab.id === 'slam') {
        const adj = foes.filter((f) => dist(f, ghost) === 1);
        if (adj.length) consider(base + adj.length * 6.5, x, y, { type: 'ability', tx: x, ty: y });
      } else if (ab.id === 'summon') {
        const room = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const sx = x + dx, sy = y + dy;
          return sx >= 0 && sy >= 0 && sx < 11 && sy < 8 &&
            state.grid[sy][sx] !== '#' && !unitAt(state, sx, sy);
        });
        if (room && living(state, unit.side).length < 8) {
          consider(base + 8.5, x, y, { type: 'ability', tx: x, ty: y });
        }
      } else if (ab.kind === 'lob') {
        for (const foe of foes) {
          const d = Math.abs(foe.x - x) + Math.abs(foe.y - y);
          if (d < (ab.minRange || 1) || d > ab.range) continue;
          const abWeapon = { name: ab.name, dmg: ab.dmg, acc: ab.acc, kind: 'lob', aoe: 1 };
          consider(base + shotValue(state, unit, x, y, foe, abWeapon, diff) + 1.2,
            x, y, { type: 'ability', tx: foe.x, ty: foe.y, target: foe });
        }
      } else if (ab.id === 'aegis') {
        const near = living(state, unit.side).filter((a) => dist(a, ghost) <= 1).length;
        if (near >= 2) consider(base + near * 2.4, x, y, { type: 'ability', tx: x, ty: y });
      } else if (ab.id === 'mend') {
        for (const ally of living(state, unit.side)) {
          if (dist(ally, ghost) <= ab.range && ally.hp <= ally.maxHp - 5) {
            consider(base + Math.min(ab.heal, ally.maxHp - ally.hp) * 1.15,
              x, y, { type: 'ability', tx: ally.x, ty: ally.y, target: ally });
          }
        }
      } else if (ab.id === 'mark') {
        for (const foe of foes) {
          const d = Math.abs(foe.x - x) + Math.abs(foe.y - y);
          if (d <= ab.range && foe.mark <= 0 && foe.hp > 10) {
            consider(base + 4.2, x, y, { type: 'ability', tx: foe.x, ty: foe.y, target: foe });
          }
        }
      } else if (ab.id === 'skewer') {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let hits = 0;
          for (let i = 1; i <= ab.range; i++) {
            const occ = unitAt(state, x + dx * i, y + dy * i);
            if (occ && occ.side !== unit.side) hits++;
          }
          if (hits >= 2) consider(base + hits * 6, x, y,
            { type: 'ability', tx: x + dx * ab.range, ty: y + dy * ab.range });
        }
      }
    }

    // No shot? Advance toward the nearest foe, preferring cover on the way,
    // and set overwatch if the foe is about to enter range.
    const nearest = Math.min(...foes.map((f) => Math.abs(f.x - x) + Math.abs(f.y - y)));
    const advance = base - nearest * (weapon.range <= 2 ? 1.75 : 1.3);
    if (weapon.range >= 3 && nearest <= weapon.range + 2 &&
        (terrainAt(state, x, y).cover > 0 || terrainAt(state, x, y).elev > 0)) {
      consider(advance + 0.45, x, y, { type: 'overwatch' });
    }
    consider(advance, x, y, { type: 'wait' });
    if (unit.hp <= unit.maxHp * 0.3 && nearest <= 3) {
      consider(advance + 0.9, x, y, { type: 'defend' });
    }
  }

  if (!best) return { path: [{ x: unit.x, y: unit.y }], action: { type: 'wait' } };
  return { path: pathTo(reach, best.x, best.y), action: best.action, score: best.score };
}

export const classOf = (unit) => CLASSES[unit.cls];
