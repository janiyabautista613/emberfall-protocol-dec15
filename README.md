# Emberfall Protocol

[![make.fun · best-turn-based-tactics-game-20261214-1600](https://make.fun/badge/best-turn-based-tactics-game-20261214-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261214-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261214-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261214-1600/janiyabautista613/emberfall-protocol-dec15/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261214-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261214-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261214-1600/janiyabautista613/emberfall-protocol-dec15/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261214-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261214-1600)

Rogue weather machines have seized a terraced skyfarm. Command five robot
gardeners — Warden, Lancer, Bloom Mortar, Patchdrone and Longshade — through
three turn-based battles and destroy the **Monsoon Engine**.

![Cover battle](screenshots/1-cover-battle.jpg)

## About

Built for the **make.fun** bounty *“Make the best turn-based tactics game”*
(`best-turn-based-tactics-game-20261214-1600`) on makefun: a complete,
original, offline browser game handed in as static files under `game/`, with
`main.ts` writing `game/`, `screenshots/` and `dossier.json` to the output
directory via the vendored make.fun game library.

## How to play

```bash
node serve.ts          # then open http://localhost:8080
```

- Units act in **speed order** — the turn-order bar at the top always shows
  who is next. On a gardener's activation: click a cyan tile to move, then
  attack, use its ability, set overwatch, defend, or end activation.
  Undoing a move is free until you act.
- Hover any enemy for an exact **damage forecast**: hit %, damage, crit
  chance, lethality, and every modifier. The battle log explains every miss
  with the actual roll.
- **Terrain matters:** crop rows give cover, terraces give high ground
  (+hit, +range), solar panels block shots, irrigation channels conduct
  lightning for +3, ember vents burn whoever ends a turn on them, and the
  repair relay heals.
- **Combos:** Longshade marks a target (+20% hit, double crits), Bloom
  splashes the cluster and sets it burning, Pike skewers the line,
  Bastion-9's guard aura and aegis shield hold the front, Mend repairs
  whoever the storm focuses.
- Three missions, a permanent upgrade choice between battles, three
  difficulties, score and an S–D rank. Keyboard: arrows + Enter, `A` attack,
  `Q` ability, `O` overwatch, `F` defend, `D` danger zone, `H` help.
- All art is drawn in code; all sound is synthesized with WebAudio.
  No network requests, no dependencies.

![Ember Seed](screenshots/2-ember-seed.jpg)
![The Monsoon Engine](screenshots/3-monsoon-engine.jpg)

## Structure

| File | Job |
| --- | --- |
| `game/src/data.js` | Classes, terrain, missions, upgrades, difficulties |
| `game/src/rules.js` | Pathfinding, line of sight, forecasting, statuses, outcomes |
| `game/src/actions.js` | Attacks, abilities, overwatch reactions |
| `game/src/ai.js` | Enemy planner: scores every tile × shot (damage, kills, cover, exposure) |
| `game/src/render.js` | Canvas terrain, unit silhouettes, overlays, particles |
| `game/src/audio.js` | Synthesized music and effects |
| `game/src/main.js` | Campaign flow, input, HUD, screenshot staging |
| `main.ts` | make.fun entry: copies `game/` + `screenshots/`, writes `dossier.json` |

## Tests and balance

```bash
node tests/logic.test.mjs   # 36 checks + AI-vs-AI balance simulation
node tests/benchmark.mjs    # win rates per difficulty + AI planning time
```

Latest run: **36 passed, 0 failed.** AI-vs-AI on Standard (60 battles per
mission, no player upgrades): gardeners win 93% / 63% / 60% across the three
missions, averaging 6.9 / 8.1 / 11.2 rounds, zero timeouts. AI planning
averages ~0.4 ms per activation.

## License

MIT — see [LICENSE](LICENSE).
