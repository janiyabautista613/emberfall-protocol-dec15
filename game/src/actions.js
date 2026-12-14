// SPDX-License-Identifier: MIT
// Emberfall Protocol — performing attacks and abilities. The player UI, the
// enemy AI and the Node tests all resolve actions through these functions,
// so what the forecast promises is exactly what happens.

import { CLASSES } from './data.js';
import {
  unitAt, living, dist, forecast, resolveStrike, applyDamage, splashTiles,
  makeUnit, inBoard, key,
} from './rules.js';

export const weaponOf = (unit) => CLASSES[unit.cls].weapon;
export const abilityOf = (unit) => CLASSES[unit.cls].ability;

// Fire the unit's weapon at a tile. Handles splash, chain arcs and friendly
// fire (mortars do not care whose crops they burn).
export function performAttack(state, attacker, tx, ty, rng, diff, events) {
  const weapon = weaponOf(attacker);
  attacker.acted = true;
  events.push({ type: 'shoot', attacker, tx, ty, kind: weapon.kind });
  let total = 0, kills = 0, hits = 0, shots = 0;

  if (weapon.aoe) {
    for (const t of splashTiles(tx, ty)) {
      const victim = unitAt(state, t.x, t.y);
      if (!victim || victim === attacker) continue;
      shots++;
      const r = resolveStrike(state, attacker, victim, weapon, rng, diff, events);
      if (r.hit) { hits++; total += r.dmg; if (r.killed) kills++; }
    }
    if (shots === 0) events.push({ type: 'text', text: attacker.name + ' shells empty ground.' });
    return { total, kills, hits, shots };
  }

  const target = unitAt(state, tx, ty);
  if (!target) return { total, kills, hits, shots };
  shots++;
  const r = resolveStrike(state, attacker, target, weapon, rng, diff, events);
  if (r.hit) { hits++; total += r.dmg; if (r.killed) kills++; }

  if (weapon.kind === 'chain' && r.hit) {
    // Arc to the nearest other unit beside the target — either side.
    const near = state.units.filter((u) => u.alive && u !== target && u !== attacker && dist(u, target) === 1)
      .sort((a, b) => a.hp - b.hp)[0];
    if (near) {
      const arcWeapon = { ...weapon, dmg: Math.max(2, weapon.dmg - 2), acc: 100 };
      events.push({ type: 'arc', from: target, to: near });
      const r2 = resolveStrike(state, attacker, near, arcWeapon, rng, diff, events);
      if (r2.hit) { total += r2.dmg; if (r2.killed) kills++; }
    }
  }
  return { total, kills, hits, shots };
}

// Ability targeting shape, shared by UI highlighting and AI planning.
// Returns a list of aim tiles (empty for self abilities).
export function abilityAimTiles(state, unit) {
  const ab = abilityOf(unit);
  if (unit.cd > 0) return [];
  const tiles = [];
  if (ab.kind === 'self') return [{ x: unit.x, y: unit.y }];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 11; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (ab.kind === 'line') {
      if ((x === unit.x || y === unit.y) && d >= 1 && d <= ab.range) tiles.push({ x, y });
    } else if (d >= (ab.minRange || 1) && d <= ab.range) {
      const occ = unitAt(state, x, y);
      if (ab.kind === 'ally' && occ && occ.side === unit.side) tiles.push({ x, y });
      else if (ab.kind === 'enemy' && occ && occ.side !== unit.side) tiles.push({ x, y });
      else if (ab.kind === 'lob') tiles.push({ x, y });
    }
  }
  if (ab.id === 'mend') tiles.push({ x: unit.x, y: unit.y });
  return tiles;
}

export function performAbility(state, unit, tx, ty, rng, diff, events) {
  const ab = abilityOf(unit);
  unit.acted = true;
  unit.cd = ab.cd;
  events.push({ type: 'ability', unit, tx, ty, id: ab.id, name: ab.name });
  let total = 0, kills = 0;

  switch (ab.id) {
    case 'aegis': {
      for (const ally of living(state, unit.side)) {
        if (dist(ally, unit) <= 1) {
          ally.shield = Math.max(ally.shield, 7);
          events.push({ type: 'shield', unit: ally, text: ally.name + ' gains a 7-point aegis shield' });
        }
      }
      break;
    }
    case 'skewer': {
      const dx = Math.sign(tx - unit.x), dy = Math.sign(ty - unit.y);
      for (let i = 1; i <= ab.range; i++) {
        const x = unit.x + dx * i, y = unit.y + dy * i;
        if (!inBoard(x, y)) break;
        if (state.grid[y][x] === '#') break;
        const victim = unitAt(state, x, y);
        if (victim && victim.side !== unit.side) {
          const r = resolveStrike(state, unit, victim,
            { name: ab.name, dmg: ab.dmg, acc: ab.acc, kind: 'melee' }, rng, diff, events);
          if (r.hit) { total += r.dmg; if (r.killed) kills++; }
        }
      }
      break;
    }
    case 'ember': case 'sleet': case 'tempest': {
      for (const t of splashTiles(tx, ty)) {
        const victim = unitAt(state, t.x, t.y);
        if (!victim || victim === unit) continue;
        const r = resolveStrike(state, unit, victim,
          { name: ab.name, dmg: ab.dmg, acc: ab.acc, kind: 'lob' }, rng, diff, events);
        if (r.hit) {
          total += r.dmg; if (r.killed) kills++;
          if (victim.alive && ab.id === 'ember') {
            victim.burn = Math.max(victim.burn, 2);
            events.push({ type: 'status', unit: victim, text: victim.name + ' is burning (3/turn)' });
          }
          if (victim.alive && ab.id === 'sleet') {
            victim.chill = Math.max(victim.chill, 1);
            events.push({ type: 'status', unit: victim, text: victim.name + ' is chilled (-2 move)' });
          }
        }
      }
      break;
    }
    case 'mend': {
      const ally = unitAt(state, tx, ty) || unit;
      const healed = Math.min(ab.heal, ally.maxHp - ally.hp);
      ally.hp += healed;
      events.push({ type: 'heal', unit: ally, amount: healed,
        text: unit.name + ' repairs ' + ally.name + ' for ' + healed });
      break;
    }
    case 'mark': {
      const victim = unitAt(state, tx, ty);
      if (victim) {
        victim.mark = 2;
        events.push({ type: 'status', unit: victim,
          text: victim.name + ' is painted: +20% to be hit, double crits' });
      }
      break;
    }
    case 'pounce': {
      events.push({ type: 'text', text: unit.name + ' pounces across the rows!' });
      break; // extra movement is granted by the planner before it moves
    }
    case 'slam': {
      for (const victim of living(state, unit.side === 'player' ? 'enemy' : 'player')) {
        if (dist(victim, unit) === 1) {
          const r = applyDamage(state, victim, ab.dmg, events);
          if (victim.alive) { victim.root = Math.max(victim.root, 1); victim.chill = Math.max(victim.chill, 1); }
          events.push({ type: 'hit', attacker: unit, defender: victim, dmg: ab.dmg,
            text: unit.name + ' slams ' + victim.name + ' for ' + ab.dmg + ' — rooted!' });
          total += ab.dmg; if (r.killed) kills++;
        }
      }
      break;
    }
    case 'summon': {
      const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: unit.x + dx, y: unit.y + dy }))
        .find((p) => inBoard(p.x, p.y) && state.grid[p.y][p.x] !== '#' && !unitAt(state, p.x, p.y));
      if (spot) {
        const pup = makeUnit('gusthound', 'Gusthound', spot.x, spot.y);
        pup.speed = 10;
        state.units.push(pup);
        events.push({ type: 'summon', unit: pup, text: 'The Monsoon Engine seeds a fresh Gusthound!' });
      }
      break;
    }
    default:
      events.push({ type: 'text', text: unit.name + ' uses ' + ab.name });
  }
  return { total, kills };
}

// Overwatch reaction: a watching unit shoots a mover crossing its range.
export function overwatchShot(state, watcher, mover, rng, diff, events) {
  const weapon = { ...weaponOf(watcher), acc: weaponOf(watcher).acc - 15 };
  watcher.overwatch = false;
  events.push({ type: 'shoot', attacker: watcher, tx: mover.x, ty: mover.y, kind: weapon.kind, overwatch: true });
  events.push({ type: 'text', text: watcher.name + ' fires on overwatch!' });
  return resolveStrike(state, watcher, mover, weapon, rng, diff, events);
}

export function forecastFor(state, attacker, defender, diff) {
  return forecast(state, attacker, defender, weaponOf(attacker), diff);
}

export const tileKey = key;
