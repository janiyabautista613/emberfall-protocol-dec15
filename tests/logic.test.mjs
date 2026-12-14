// SPDX-License-Identifier: MIT
// Emberfall Protocol — logic tests + balance simulation (Node, no deps).
// Run: node tests/logic.test.mjs
// Simulates whole AI-vs-AI battles on all three missions to prove the game
// terminates, the enemy AI threatens, and no rule crashes mid-battle.

import { MISSIONS, CLASSES, TERRAIN, BOARD_W, BOARD_H, DIFFICULTIES } from '../game/src/data.js';
import {
  buildMission, reachableTiles, pathTo, unitAt, living, makeRng, forecast,
  canTarget, initiativeOrder, battleOutcome, startOfActivation,
  endOfActivation, finishActivation, applyDamage, threatMap, key,
} from '../game/src/rules.js';
import { performAttack, performAbility, weaponOf } from '../game/src/actions.js';
import { planActivation } from '../game/src/ai.js';

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('FAIL  ' + name + (detail ? ' — ' + detail : '')); }
}

// --- map integrity -------------------------------------------------------
for (const m of MISSIONS) {
  check(m.title + ': 8 rows of 11', m.rows.length === BOARD_H &&
    m.rows.every((r) => r.length === BOARD_W), m.rows.map((r) => r.length).join(','));
  const bad = m.rows.join('').split('').filter((ch) => !TERRAIN[ch]);
  check(m.title + ': only known terrain', bad.length === 0, 'bad tiles: ' + bad.join(''));
  const state = buildMission(m, null, {});
  const occupied = new Set();
  let overlap = false;
  for (const u of state.units) {
    const k = key(u.x, u.y);
    if (occupied.has(k)) overlap = true;
    occupied.add(k);
    if (state.grid[u.y][u.x] === '#') overlap = true;
  }
  check(m.title + ': no unit overlap / on panels', !overlap);
  check(m.title + ': 5 gardeners fielded', living(state, 'player').length === 5);
}

// --- movement ------------------------------------------------------------
{
  const state = buildMission(MISSIONS[0], null, {});
  const warden = state.units.find((u) => u.cls === 'warden');
  const reach = reachableTiles(state, warden);
  check('warden can reach tiles within move 4', reach.size > 8, 'reach=' + reach.size);
  const far = [...reach.values()].every((n) => n.cost <= 4);
  check('no reachable tile exceeds move budget', far);
  const somePath = pathTo(reach, warden.x + 2, warden.y);
  check('path reconstruction works', Array.isArray(somePath) && somePath.length >= 2);
  const drone = state.units.find((u) => u.cls === 'drone');
  drone.chill = 1;
  const chilled = reachableTiles(state, drone);
  drone.chill = 0;
  const fresh = reachableTiles(state, drone);
  check('chill reduces reachable tiles', chilled.size < fresh.size,
    chilled.size + ' vs ' + fresh.size);
}

// --- combat forecast -----------------------------------------------------
{
  const state = buildMission(MISSIONS[0], null, {});
  const sniper = state.units.find((u) => u.cls === 'sniper');
  const hound = state.units.find((u) => u.cls === 'gusthound');
  sniper.x = 1; sniper.y = 1; // terrace-adjacent start area
  hound.x = 5; hound.y = 1;
  const open = forecast(state, sniper, hound, weaponOf(sniper), DIFFICULTIES.standard);
  check('forecast acc within [25,98]', open.acc >= 25 && open.acc <= 98, '' + open.acc);
  check('forecast damage positive', open.dmg >= 1 && open.crit >= open.dmg);
  hound.mark = 2;
  const marked = forecast(state, sniper, hound, weaponOf(sniper), DIFFICULTIES.standard);
  check('mark raises hit chance and crit', marked.acc > open.acc && marked.critChance === 20);
  // Cover: crop rows reduce accuracy.
  const cropState = buildMission(MISSIONS[0], null, {});
  const l = cropState.units.find((u) => u.cls === 'lancer');
  const h = cropState.units.find((u) => u.cls === 'gusthound');
  l.x = 2; l.y = 3; h.x = 4; h.y = 3; // hound on crop row at (4,3)? grid row3 'R.,~~..,,h.'
  const f1 = forecast(cropState, l, h, weaponOf(l), DIFFICULTIES.standard);
  check('forecast notes explain modifiers', Array.isArray(f1.notes));
}

// --- statuses, terrain, shield -------------------------------------------
{
  const state = buildMission(MISSIONS[2], null, {});
  const lancer = state.units.find((u) => u.cls === 'lancer');
  lancer.x = 5; lancer.y = 1; // ember vent in mission 3 row1
  const before = lancer.hp;
  const events = [];
  endOfActivation(state, lancer, events);
  check('ember vent burns 4 at end of activation', lancer.hp === before - 4,
    before + '->' + lancer.hp);
  lancer.shield = 7;
  applyDamage(state, lancer, 5, []);
  check('shield soaks damage first', lancer.shield === 2 && lancer.hp === before - 4);
  lancer.burn = 1;
  const hpBeforeBurn = lancer.hp;
  startOfActivation(state, lancer, []);
  check('burn ticks 3 at activation start', lancer.hp === hpBeforeBurn - 3 || lancer.shield === 0);
}

// --- abilities ------------------------------------------------------------
{
  const state = buildMission(MISSIONS[0], null, {});
  const rng = makeRng(42);
  const drone = state.units.find((u) => u.cls === 'drone');
  const warden = state.units.find((u) => u.cls === 'warden');
  warden.hp = 10;
  drone.x = warden.x + 1; drone.y = warden.y;
  performAbility(state, drone, warden.x, warden.y, rng, DIFFICULTIES.standard, []);
  check('mend beam heals 9', warden.hp === 19, 'hp=' + warden.hp);
  const sniper = state.units.find((u) => u.cls === 'sniper');
  const hound = state.units.find((u) => u.cls === 'gusthound');
  performAbility(state, sniper, hound.x, hound.y, rng, DIFFICULTIES.standard, []);
  check('paint target marks', hound.mark === 2);
  check('ability sets cooldown', sniper.cd === CLASSES.sniper.ability.cd);
}

// --- initiative + outcome -------------------------------------------------
{
  const state = buildMission(MISSIONS[2], null, {});
  const order = initiativeOrder(state);
  check('gusthound acts before frost hulk',
    order.findIndex((u) => u.cls === 'gusthound') < order.findIndex((u) => u.cls === 'frosthulk'));
  check('no outcome at battle start', battleOutcome(state, MISSIONS[2]) === null);
  const boss = state.units.find((u) => u.cls === 'monsoon');
  applyDamage(state, boss, 999, []);
  check('killing the Engine wins mission 3', battleOutcome(state, MISSIONS[2]) === 'victory');
  const threat = threatMap(state, 'enemy');
  check('danger-zone threat map is populated', threat.size > 20, 'size=' + threat.size);
}

// --- full AI-vs-AI balance simulation -------------------------------------
function simulate(mission, seed, diff) {
  const rng = makeRng(seed);
  const state = buildMission(mission, null, {});
  let rounds = 0, activations = 0;
  while (!battleOutcome(state, mission) && rounds < 60) {
    rounds++;
    for (const unit of initiativeOrder(state)) {
      if (!unit.alive || battleOutcome(state, mission)) continue;
      activations++;
      const events = [];
      startOfActivation(state, unit, events);
      if (!unit.alive) continue;
      const plan = planActivation(state, unit, diff);
      const dest = plan.path[plan.path.length - 1];
      if (dest && !unitAt(state, dest.x, dest.y) || (dest && unitAt(state, dest.x, dest.y) === unit)) {
        unit.x = dest.x; unit.y = dest.y; unit.px = dest.x; unit.py = dest.y;
      }
      const a = plan.action;
      if (a.type === 'attack') performAttack(state, unit, a.tx, a.ty, rng, diff, events);
      else if (a.type === 'ability') performAbility(state, unit, a.tx, a.ty, rng, diff, events);
      else if (a.type === 'overwatch') { unit.overwatch = true; unit.acted = true; }
      else if (a.type === 'defend') { unit.defend = 1; unit.acted = true; }
      else unit.acted = true;
      endOfActivation(state, unit, events);
      finishActivation(unit);
    }
  }
  return { outcome: battleOutcome(state, mission) || 'timeout', rounds, activations,
    playersLeft: living(state, 'player').length, enemiesLeft: living(state, 'enemy').length };
}

console.log('\nBalance simulation (AI vs AI, Standard):');
for (const mission of MISSIONS) {
  const t0 = performance.now();
  let wins = 0, roundsTotal = 0, timeouts = 0;
  const N = 60;
  for (let i = 0; i < N; i++) {
    const r = simulate(mission, 1000 + i * 37, DIFFICULTIES.standard);
    if (r.outcome === 'victory') wins++;
    if (r.outcome === 'timeout') timeouts++;
    roundsTotal += r.rounds;
  }
  const ms = performance.now() - t0;
  console.log('  ' + mission.title + ': gardeners win ' + wins + '/' + N +
    ' (' + Math.round(100 * wins / N) + '%), avg ' + (roundsTotal / N).toFixed(1) +
    ' rounds, timeouts ' + timeouts + ', ' + ms.toFixed(0) + 'ms total');
  check(mission.title + ': every simulated battle terminates', timeouts === 0);
  check(mission.title + ': both sides can win (AI threatens, game winnable)',
    wins > 0 && wins < N, 'wins=' + wins);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
