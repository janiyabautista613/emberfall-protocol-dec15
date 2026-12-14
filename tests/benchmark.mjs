// SPDX-License-Identifier: MIT
// Emberfall Protocol — AI planning benchmark + long balance run.
// Run: node tests/benchmark.mjs
import { MISSIONS, DIFFICULTIES } from '../game/src/data.js';
import {
  buildMission, makeRng, initiativeOrder, battleOutcome, startOfActivation,
  endOfActivation, finishActivation, unitAt, living,
} from '../game/src/rules.js';
import { performAttack, performAbility } from '../game/src/actions.js';
import { planActivation } from '../game/src/ai.js';

function simulate(mission, seed, diff, maxRounds = 60) {
  const rng = makeRng(seed);
  const state = buildMission(mission, null, {});
  let rounds = 0, plans = 0, planMs = 0;
  while (!battleOutcome(state, mission) && rounds < maxRounds) {
    rounds++;
    for (const unit of initiativeOrder(state)) {
      if (!unit.alive || battleOutcome(state, mission)) continue;
      const events = [];
      startOfActivation(state, unit, events);
      if (!unit.alive) continue;
      const t0 = performance.now();
      const plan = planActivation(state, unit, diff);
      planMs += performance.now() - t0;
      plans++;
      const dest = plan.path[plan.path.length - 1];
      if (dest && (!unitAt(state, dest.x, dest.y) || unitAt(state, dest.x, dest.y) === unit)) {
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
  return {
    outcome: battleOutcome(state, mission) || 'timeout', rounds, plans, planMs,
    survivors: state.units.filter((u) => u.alive)
      .map((u) => u.name + ' hp' + u.hp + ' @' + u.x + ',' + u.y).join(' | '),
    playersLeft: living(state, 'player').length,
  };
}

for (const diffKey of ['story', 'standard', 'brutal']) {
  console.log('Difficulty: ' + diffKey);
  for (const mission of MISSIONS) {
    const N = 40;
    let wins = 0, timeouts = 0, rounds = 0, plans = 0, planMs = 0;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      const r = simulate(mission, 5000 + i * 91, DIFFICULTIES[diffKey]);
      if (r.outcome === 'victory') wins++;
      if (r.outcome === 'timeout') { timeouts++; console.log('  timeout seed ' + (5000 + i * 91) + ': ' + r.survivors); }
      rounds += r.rounds; plans += r.plans; planMs += r.planMs;
    }
    console.log('  ' + mission.title + ': win ' + wins + '/' + N +
      ', avg rounds ' + (rounds / N).toFixed(1) + ', timeouts ' + timeouts +
      ', AI plan avg ' + (planMs / plans).toFixed(2) + 'ms, total ' +
      (performance.now() - t0).toFixed(0) + 'ms');
  }
}
