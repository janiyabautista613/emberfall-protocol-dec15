// SPDX-License-Identifier: MIT
// Emberfall Protocol — game controller: campaign flow (3 missions, upgrades,
// difficulty, score and rank), initiative activations, player input with
// damage forecasting, animated enemy turns, and staged screenshot scenes.

import { MISSIONS, CLASSES, TERRAIN, UPGRADES, DIFFICULTIES, BOARD_W, BOARD_H } from './data.js';
import {
  buildMission, reachableTiles, pathTo, unitAt, living, dist, makeRng,
  targetTiles, canTarget, forecast, startOfActivation, endOfActivation,
  finishActivation, initiativeOrder, battleOutcome, threatMap, key, terrainAt,
} from './rules.js';
import { performAttack, performAbility, abilityAimTiles, weaponOf, abilityOf, overwatchShot } from './actions.js';
import { planActivation } from './ai.js';
import { drawBoard, TILE, tileCenter } from './render.js';
import { sfx, startMusic, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const rng = makeRng(Number(params.get('seed')) || 20261215);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const campaign = {
  missionIdx: 0, diffKey: 'standard', diff: DIFFICULTIES.standard,
  mods: { hp: 0, move: 0, dmg: 0, acc: 0 }, squadHp: null, score: 0,
  stats: { shots: 0, hits: 0, kills: 0, dealt: 0, taken: 0, rounds: 0 },
};
let battle = null;
const fx = { particles: [], floaters: [], projectiles: [], bolts: [], shake: 0 };
let hover = { x: 5, y: 4 };
let showDanger = false;
let bannerTimer = null;

function log(text, cls) {
  const el = $('log');
  const div = document.createElement('div');
  if (cls) div.className = cls;
  div.textContent = text;
  el.appendChild(div);
  while (el.children.length > 60) el.removeChild(el.firstChild);
  el.scrollTop = el.scrollHeight;
}

function banner(title, sub, ms = 1600) {
  const b = $('banner');
  b.innerHTML = title + (sub ? '<small>' + sub + '</small>' : '');
  b.classList.remove('hidden');
  clearTimeout(bannerTimer);
  if (ms > 0) bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
}

function burst(x, y, color, n = 16, speed = 2.6) {
  const c = tileCenter(x, y);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = (0.4 + rng()) * speed;
    fx.particles.push({
      x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1,
      r: 2 + rng() * 3.4, color, life: 1,
    });
  }
}

function floater(x, y, text, color, size = 21) {
  const c = tileCenter(x, y);
  fx.floaters.push({ x: c.x, y: c.y - 26, text, color, size, life: 1.25 });
}

function bolt(x0, y0, x1, y1) {
  const a = tileCenter(x0, y0), b = tileCenter(x1, y1);
  const points = [a];
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    points.push({
      x: a.x + (b.x - a.x) * t + (rng() - 0.5) * 26,
      y: a.y + (b.y - a.y) * t + (rng() - 0.5) * 26,
    });
  }
  points.push(b);
  fx.bolts.push({ points, life: 1 });
}

// Translate resolved events into log lines, floaters, particles and sound.
function presentEvents(events, attackerSide) {
  for (const e of events) {
    if (e.type === 'hit') {
      floater(e.defender.x, e.defender.y, '-' + e.dmg + (e.crit ? ' CRIT!' : ''),
        e.defender.side === 'player' ? '#ff8c8c' : '#ffe45e', e.crit ? 27 : 22);
      burst(e.defender.x, e.defender.y, e.crit ? '#ffe45e' : '#ffb454', e.crit ? 26 : 15);
      fx.shake = Math.max(fx.shake, e.crit ? 9 : 5);
      if (e.crit) sfx.crit(); else sfx.hit();
      log(e.text, e.defender.side === 'enemy' ? 'good' : 'bad');
      if (attackerSide === 'player') {
        campaign.stats.dealt += e.dmg;
        campaign.score += e.dmg * 10;
      } else campaign.stats.taken += e.dmg;
    } else if (e.type === 'miss') {
      floater(e.defender.x, e.defender.y, 'MISS', '#cfe6f7', 19);
      sfx.miss();
      log(e.text, e.defender.side === 'player' ? 'good' : 'bad');
    } else if (e.type === 'death') {
      burst(e.unit.x, e.unit.y, CLASSES[e.unit.cls].color, 38, 4);
      floater(e.unit.x, e.unit.y, 'DESTROYED', '#ffffff', 20);
      fx.shake = Math.max(fx.shake, 11);
      sfx.death();
      if (e.unit.side === 'enemy') { campaign.stats.kills++; campaign.score += 150; }
    } else if (e.type === 'heal') {
      floater(e.unit.x, e.unit.y, '+' + e.amount + ' HP', '#7dff9a');
      burst(e.unit.x, e.unit.y, '#7dff9a', 14, 1.8);
      sfx.heal();
      if (e.text) log(e.text, 'good');
    } else if (e.type === 'shield') {
      burst(e.unit.x, e.unit.y, '#7dd8ff', 12, 1.6);
      floater(e.unit.x, e.unit.y, 'SHIELD 7', '#7dd8ff', 16);
      sfx.shield();
      log(e.text, 'good');
    } else if (e.type === 'terrain') {
      floater(e.unit.x, e.unit.y, '-' + e.dmg, '#ff8c42');
      burst(e.unit.x, e.unit.y, '#ff8c42', 12);
      log(e.text, e.unit.side === 'player' ? 'bad' : 'good');
    } else if (e.type === 'arc') {
      bolt(e.from.x, e.from.y, e.to.x, e.to.y);
    } else if (e.type === 'status' || e.type === 'summon') {
      floater(e.unit.x, e.unit.y, e.type === 'summon' ? 'NEW HOUND!' : '!', '#ffe45e', 18);
      log(e.text, 'sys');
    } else if (e.type === 'text') {
      log(e.text);
    }
  }
  $('score').textContent = campaign.score;
}

// ---------------------------------------------------------------- campaign
function startCampaign(diffKey) {
  campaign.missionIdx = 0;
  campaign.diffKey = diffKey;
  campaign.diff = DIFFICULTIES[diffKey];
  campaign.mods = { hp: 0, move: 0, dmg: 0, acc: 0 };
  campaign.squadHp = null;
  campaign.score = 0;
  campaign.stats = { shots: 0, hits: 0, kills: 0, dealt: 0, taken: 0, rounds: 0 };
  $('score').textContent = '0';
  showBrief();
}

function showTitle() {
  const overlay = $('overlay');
  overlay.classList.remove('hidden');
  overlay.innerHTML = `
    <div class="panel">
      <h1>EMBERFALL<br><span>PROTOCOL</span></h1>
      <p class="tagline">Rogue weather machines have seized the terraced skyfarm.
      Command five robot gardeners — Warden, Lancer, Bloom Mortar, Patchdrone and Longshade —
      through three turn-based battles and destroy the <b>Monsoon Engine</b>.</p>
      <div class="squad-strip">
        <div class="member">🛡 BASTION-9<br>Warden · guard aura</div>
        <div class="member">⚔ PIKE<br>Lancer · reach 2</div>
        <div class="member">🌸 BLOOM<br>Mortar · splash + burn</div>
        <div class="member">✚ MEND<br>Patchdrone · heals</div>
        <div class="member">◎ LONGShade<br>Sniper · marks targets</div>
      </div>
      <div class="rules">
        <b>How it plays:</b> units act in speed order (see the turn-order bar). On a gardener's
        activation: click a <b>cyan tile</b> to move, then attack, use its ability, overwatch or defend.
        Hover any enemy for an exact <b>damage forecast</b> — hit %, damage, crit and why.
        Crop rows and terraces give cover, high ground extends range, channels conduct lightning,
        and ember vents burn whoever ends a turn on them.
      </div>
      <div class="diff-row">
        ${Object.entries(DIFFICULTIES).map(([k, d]) => `
          <button class="diff-card" data-diff="${k}">
            <h3>${d.name}</h3><p>${d.blurb}</p>
          </button>`).join('')}
      </div>
      <p class="tagline" style="font-size:13.5px">Mouse + keyboard · A attack · Q ability · O overwatch · D danger zone · H help</p>
    </div>`;
  overlay.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => { startMusic(); sfx.turn(); startCampaign(btn.dataset.diff); });
  });
}

function showBrief() {
  const mission = MISSIONS[campaign.missionIdx];
  const overlay = $('overlay');
  overlay.classList.remove('hidden');
  overlay.innerHTML = `
    <div class="panel">
      <h2>${mission.title}</h2>
      <p class="tagline">${mission.brief}</p>
      <p class="tagline"><b style="color:#ffb454">Objective:</b> ${mission.objective} ·
      Difficulty: ${campaign.diff.name} · Score so far: ${campaign.score}</p>
      <button class="big-btn" id="btn-begin">▶ Begin battle</button>
    </div>`;
  $('btn-begin').addEventListener('click', () => {
    overlay.classList.add('hidden');
    startMusic();
    startBattle();
  });
}

function showHelp() {
  const overlay = $('overlay');
  overlay.classList.remove('hidden');
  overlay.innerHTML = `
    <div class="panel">
      <h2>How to play</h2>
      <div class="rules">
        <p><b>Turn order:</b> every unit acts once per round in speed order — Gusthounds first,
        Frost Hulks last. The bar at the top always shows who is next.</p>
        <p><b>Activation:</b> move (cyan tiles, path previewed), then one action: attack, ability,
        overwatch (shoot the first enemy that moves in range), defend (+2 armour) or wait.
        Undo is free until you act.</p>
        <p><b>Forecast:</b> hover a target to see hit %, damage, crit chance and every modifier.
        The battle log explains every miss with the actual roll.</p>
        <p><b>Terrain:</b> crop rows −20% to be hit · terrace +10% hit, +1 range, light cover ·
        solar panels block shots and give heavy cover beside them · channels cost 2 move and
        conduct lightning for +3 · ember vents burn 4 · repair relay heals 4.</p>
        <p><b>Combos:</b> Longshade marks (+20% hit, double crits) → Bloom splashes a cluster →
        Pike skewers the line. Bastion-9's guard aura and aegis keep the back line alive;
        Mend repairs whoever the storm focuses.</p>
        <p><b>Keys:</b> arrows + Enter, A attack, Q ability, O overwatch, F defend, Space end,
        D danger zone, M mute, R restart.</p>
      </div>
      <button class="big-btn" id="btn-close-help">Back to the farm</button>
    </div>`;
  $('btn-close-help').addEventListener('click', () => overlay.classList.add('hidden'));
}

// ---------------------------------------------------------------- battle
function startBattle() {
  const mission = MISSIONS[campaign.missionIdx];
  const state = buildMission(mission, campaign.squadHp, campaign.mods);
  battle = {
    mission, state, round: 1, order: [], turnIdx: 0, active: null,
    mode: 'move', reach: null, busy: false, over: false, undoPos: null,
    missionStartHp: living(state, 'player').map((u) => u.hp),
  };
  $('mission-line').textContent = mission.title + ' · ' + campaign.diff.name;
  $('objective-bar').innerHTML = '🎯 <b>Objective:</b> ' + mission.objective +
    ' &nbsp;·&nbsp; Enemies left: <b id="enemies-left"></b>';
  $('log').innerHTML = '';
  log(mission.title + ' — ' + mission.objective + '.', 'sys');
  banner('ROUND 1', mission.objective, 1500);
  sfx.turn();
  beginRound();
}

function beginRound() {
  battle.order = initiativeOrder(battle.state);
  battle.turnIdx = 0;
  $('round-num').textContent = battle.round;
  campaign.stats.rounds = Math.max(campaign.stats.rounds, battle.round);
  nextActivation();
}

function currentUnit() { return battle.order[battle.turnIdx]; }

async function nextActivation() {
  if (!battle || battle.over) return;
  const outcome = battleOutcome(battle.state, battle.mission);
  if (outcome) return endBattle(outcome);
  while (battle.turnIdx < battle.order.length && !currentUnit().alive) battle.turnIdx++;
  if (battle.turnIdx >= battle.order.length) {
    battle.round++;
    banner('ROUND ' + battle.round, '', 1100);
    sfx.turn();
    await sleep(650);
    return beginRound();
  }
  const unit = currentUnit();
  battle.active = unit;
  battle.mode = 'move';
  battle.undoPos = null;
  const events = [];
  startOfActivation(battle.state, unit, events);
  if (events.length) { presentEvents(events, unit.side); await sleep(420); }
  if (!unit.alive) { battle.turnIdx++; return nextActivation(); }
  battle.reach = reachableTiles(battle.state, unit);
  updateHud();
  if (unit.side === 'enemy') {
    battle.busy = true;
    updateHud();
    await sleep(480);
    await enemyActivation(unit);
    battle.busy = false;
  }
  updateHud();
}

async function finishTurn(unit) {
  const events = [];
  endOfActivation(battle.state, unit, events);
  if (events.length) { presentEvents(events, unit.side); await sleep(420); }
  finishActivation(unit);
  unit.acted = true;
  battle.turnIdx++;
  updateHud();
  await sleep(240);
  nextActivation();
}

async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const from = { x: unit.px, y: unit.py };
    const to = path[i];
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = from.x + (to.x - from.x) * (s / steps);
      unit.py = from.y + (to.y - from.y) * (s / steps);
      await sleep(16);
    }
    unit.x = to.x; unit.y = to.y;
    burst(to.x, to.y, 'rgba(200,230,180,0.9)', 3, 1.1);
    // Overwatch reactions as the mover crosses watched ground.
    for (const watcher of living(battle.state, unit.side === 'player' ? 'enemy' : 'player')) {
      if (!watcher.overwatch || !unit.alive) continue;
      if (canTarget(battle.state, watcher, unit.x, unit.y, weaponOf(watcher))) {
        const events = [];
        await shootFx(watcher, unit.x, unit.y, weaponOf(watcher).kind);
        overwatchShot(battle.state, watcher, unit, rng, campaign.diff, events);
        presentEvents(events, watcher.side);
        await sleep(380);
      }
    }
    if (!unit.alive) break;
  }
  unit.px = unit.x; unit.py = unit.y;
  unit.moved = true;
}

async function shootFx(attacker, tx, ty, kind) {
  const a = tileCenter(attacker.x, attacker.y);
  const b = tileCenter(tx, ty);
  if (kind === 'chain') { bolt(attacker.x, attacker.y, tx, ty); sfx.shoot(); await sleep(260); return; }
  if (kind === 'melee') { await sleep(170); return; }
  const p = {
    x0: a.x, y0: a.y - 8, x1: b.x, y1: b.y - 4, t: 0,
    arc: kind === 'lob', r: kind === 'lob' ? 7 : 4.5,
    color: kind === 'lob' ? '#ff7ab6' : '#ffe45e',
  };
  fx.projectiles.push(p);
  if (kind === 'lob') sfx.lob(); else sfx.shoot();
  const dur = kind === 'lob' ? 520 : 230;
  const t0 = performance.now();
  while (performance.now() - t0 < dur) {
    p.t = (performance.now() - t0) / dur;
    await sleep(16);
  }
  fx.projectiles = fx.projectiles.filter((q) => q !== p);
}

async function doAttack(attacker, tx, ty) {
  await shootFx(attacker, tx, ty, weaponOf(attacker).kind);
  const events = [];
  const result = performAttack(battle.state, attacker, tx, ty, rng, campaign.diff, events);
  if (attacker.side === 'player') {
    campaign.stats.shots += result.shots;
    campaign.stats.hits += result.hits;
  }
  presentEvents(events, attacker.side);
  await sleep(460);
}

async function doAbility(unit, tx, ty) {
  const ab = abilityOf(unit);
  log(unit.name + ' uses ' + ab.name + '!', unit.side === 'player' ? 'good' : 'bad');
  if (ab.kind === 'lob') await shootFx(unit, tx, ty, 'lob');
  else if (ab.id === 'mend' || ab.id === 'aegis') sfx.shield();
  else await sleep(220);
  const events = [];
  performAbility(battle.state, unit, tx, ty, rng, campaign.diff, events);
  presentEvents(events, unit.side);
  burst(tx, ty, CLASSES[unit.cls].color, 18, 2.4);
  await sleep(460);
}

async function enemyActivation(unit) {
  // Gusthounds pounce when the gardeners are still far away.
  if (unit.cls === 'gusthound' && unit.cd <= 0) {
    const nearest = Math.min(...living(battle.state, 'player').map((p) => dist(p, unit)));
    if (nearest > 7) {
      unit.cd = 3;
      unit.move += 3;
      log(unit.name + ' pounces across the rows (+3 move)!', 'bad');
      floater(unit.x, unit.y, 'POUNCE!', '#9ad1ff', 18);
      const plan = planActivation(battle.state, unit, campaign.diff);
      unit.move -= 3;
      await animateMove(unit, plan.path);
      if (unit.alive && plan.action.type === 'attack') await doAttack(unit, plan.action.tx, plan.action.ty);
      else if (unit.alive && plan.action.type === 'ability') await doAbility(unit, plan.action.tx, plan.action.ty);
      else if (unit.alive) unit.acted = true;
      return finishTurn(unit);
    }
  }
  const plan = planActivation(battle.state, unit, campaign.diff);
  await animateMove(unit, plan.path);
  if (!unit.alive) return finishTurn(unit);
  const a = plan.action;
  if (a.type === 'attack') await doAttack(unit, a.tx, a.ty);
  else if (a.type === 'ability') await doAbility(unit, a.tx, a.ty);
  else if (a.type === 'overwatch') {
    unit.overwatch = true; unit.acted = true;
    floater(unit.x, unit.y, 'OVERWATCH', '#7dff9a', 16);
    log(unit.name + ' settles into overwatch.', 'bad');
    await sleep(340);
  } else if (a.type === 'defend') {
    unit.defend = 1; unit.acted = true;
    floater(unit.x, unit.y, 'GUARD', '#c9a7ff', 16);
    await sleep(300);
  } else {
    unit.acted = true;
    await sleep(220);
  }
  finishTurn(unit);
}

function endBattle(outcome) {
  battle.over = true;
  battle.busy = true;
  const survivors = living(battle.state, 'player');
  if (outcome === 'victory') {
    const bonus = Math.round((500 + survivors.length * 100) * campaign.diff.scoreMul);
    campaign.score += bonus;
    $('score').textContent = campaign.score;
    sfx.victory();
    banner('VICTORY!', battle.mission.objective + ' · +' + bonus + ' pts', 0);
    log('Mission complete. +' + bonus + ' points.', 'sys');
    campaign.squadHp = living(battle.state, 'player').length
      ? battle.state.units.filter((u) => u.side === 'player').map((u) => Math.max(0, u.hp))
      : null;
    setTimeout(() => {
      $('banner').classList.add('hidden');
      if (campaign.missionIdx >= MISSIONS.length - 1) showFinalVictory();
      else showUpgrade();
    }, 1900);
  } else {
    sfx.defeat();
    banner('THE STORM WINS', 'Your gardeners are scrap… this time.', 0);
    setTimeout(() => {
      $('banner').classList.add('hidden');
      showDefeat();
    }, 1900);
  }
  updateHud();
}

function showUpgrade() {
  // Repair 40% of missing HP, revive fallen gardeners at 40%.
  campaign.squadHp = campaign.squadHp.map((hp, i) => {
    const max = CLASSES[['warden', 'lancer', 'mortar', 'drone', 'sniper'][i]].hp + campaign.mods.hp;
    return hp <= 0 ? Math.ceil(max * 0.4) : Math.min(max, hp + Math.ceil((max - hp) * 0.4));
  });
  const picks = [...UPGRADES].sort(() => rng() - 0.5).slice(0, 3);
  const overlay = $('overlay');
  overlay.classList.remove('hidden');
  overlay.innerHTML = `
    <div class="panel">
      <h2>Mission complete!</h2>
      <p class="tagline">The crew patches up (40% repair, fallen gardeners rebuilt).
      Choose one permanent upgrade before the next battle:</p>
      <div class="upgrade-row">
        ${picks.map((u) => `
          <button class="upgrade-card" data-upgrade="${u.id}">
            <h3>${u.name}</h3><p>${u.blurb}</p>
          </button>`).join('')}
      </div>
    </div>`;
  overlay.querySelectorAll('[data-upgrade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.upgrade;
      if (id === 'plating') {
        campaign.mods.hp += 6;
        campaign.squadHp = campaign.squadHp.map((hp) => hp + 6);
      }
      if (id === 'servos') campaign.mods.move += 1;
      if (id === 'optics') campaign.mods.acc += 8;
      if (id === 'capacitors') campaign.mods.dmg += 1;
      campaign.missionIdx++;
      sfx.turn();
      showBrief();
    });
  });
}

function rankFor(score) {
  if (score >= 5200) return 'S';
  if (score >= 4200) return 'A';
  if (score >= 3200) return 'B';
  if (score >= 2200) return 'C';
  return 'D';
}

function showFinalVictory() {
  const acc = campaign.stats.shots ? Math.round(100 * campaign.stats.hits / campaign.stats.shots) : 0;
  const overlay = $('overlay');
  overlay.classList.remove('hidden');
  overlay.innerHTML = `
    <div class="panel">
      <h2>☀ THE SKYFARM IS YOURS</h2>
      <p class="tagline">The Monsoon Engine falls silent. Sunlight returns to the terraces,
      the channels run clear, and five very dented gardeners get back to the harvest.</p>
      <div class="rank">${rankFor(campaign.score)}</div>
      <div class="stats-grid">
        <div><b>${campaign.score}</b><span>FINAL SCORE</span></div>
        <div><b>${campaign.stats.kills}</b><span>MACHINES DOWN</span></div>
        <div><b>${acc}%</b><span>ACCURACY</span></div>
        <div><b>${campaign.stats.dealt}</b><span>DAMAGE DEALT</span></div>
        <div><b>${campaign.stats.taken}</b><span>DAMAGE TAKEN</span></div>
        <div><b>${campaign.diff.name}</b><span>DIFFICULTY</span></div>
      </div>
      <button class="big-btn" id="btn-again">↻ Play again</button>
    </div>`;
  $('btn-again').addEventListener('click', showTitle);
}

function showDefeat() {
  const overlay = $('overlay');
  overlay.classList.remove('hidden');
  overlay.innerHTML = `
    <div class="panel">
      <h2>🌩 THE STORM WINS</h2>
      <p class="tagline">The weather machines keep the skyfarm — for now.
      Use crop-row cover, mark targets before Bloom fires, and never end a turn on an ember vent.</p>
      <div class="stats-grid">
        <div><b>${campaign.score}</b><span>SCORE</span></div>
        <div><b>${campaign.stats.kills}</b><span>MACHINES DOWN</span></div>
        <div><b>${battle.round}</b><span>ROUNDS HELD</span></div>
      </div>
      <button class="big-btn" id="btn-retry">↻ Retry this mission</button>
      <button class="big-btn" id="btn-menu" style="background:#274763;color:#dcecf8;border-color:#4a6f96">Main menu</button>
    </div>`;
  $('btn-retry').addEventListener('click', () => {
    campaign.squadHp = battle.missionStartHp;
    overlay.classList.add('hidden');
    startBattle();
  });
  $('btn-menu').addEventListener('click', showTitle);
}

// ---------------------------------------------------------------- HUD
function aimTilesFor(unit) {
  if (!unit || unit.side !== 'player' || battle.busy || battle.over) return null;
  if (battle.mode === 'attack') return targetTiles(battle.state, unit, weaponOf(unit));
  if (battle.mode === 'ability') return abilityAimTiles(battle.state, unit);
  // Move mode: mark enemies already in weapon range.
  return living(battle.state, 'enemy')
    .filter((e) => canTarget(battle.state, unit, e.x, e.y, weaponOf(unit)))
    .map((e) => ({ x: e.x, y: e.y }));
}

function updateHud() {
  if (!battle) return;
  const { state, active } = battle;
  const left = $('enemies-left');
  if (left) left.textContent = living(state, 'enemy').length;

  // Turn order chips.
  const orderEl = $('turn-order');
  orderEl.innerHTML = battle.order.map((u, i) => {
    const cls = ['chip', u.side];
    if (i === battle.turnIdx && u.alive) cls.push('active');
    else if (!u.alive) cls.push('dead');
    else if (i < battle.turnIdx) cls.push('done');
    const frac = Math.max(0, Math.round(100 * u.hp / u.maxHp));
    return `<div class="${cls.join(' ')}" title="${u.name} (${CLASSES[u.cls].name})">
      <span class="glyph" style="color:${CLASSES[u.cls].color}">${CLASSES[u.cls].glyph}</span>
      <span>${u.name.split(' ')[0].slice(0, 5)}</span>
      <span class="hpmini"><i style="width:${frac}%"></i></span></div>`;
  }).join('');

  const phase = $('phase-card');
  if (battle.over) {
    $('phase-title').textContent = 'Battle over';
    $('phase-sub').textContent = '';
    phase.className = '';
  } else if (active && active.side === 'player') {
    phase.className = '';
    $('phase-title').textContent = '▶ ' + active.name + ' — your move';
    $('phase-sub').textContent = battle.mode === 'attack'
      ? 'Choose a target in the red range. Hover for the forecast.'
      : battle.mode === 'ability'
        ? 'Aim ' + abilityOf(active).name + '. Esc to cancel.'
        : active.moved
          ? 'Moved. Now attack, use an ability, overwatch, defend — or end activation.'
          : 'Click a cyan tile to move (optional), then act. Hover enemies for forecasts.';
  } else if (active) {
    phase.className = 'enemy';
    $('phase-title').textContent = '🌩 ' + active.name + ' acts…';
    $('phase-sub').textContent = CLASSES[active.cls].passive;
  }
  phase.id = 'phase-card';

  renderUnitCard(hoverUnit() || active);
  renderTerrainCard();
  renderForecast();

  const playerTurn = active && active.side === 'player' && !battle.busy && !battle.over;
  const ab = active ? abilityOf(active) : null;
  $('btn-attack').disabled = !playerTurn || active.acted;
  $('btn-attack').textContent = active ? '⚔ ' + weaponOf(active).name : '⚔ Attack';
  $('btn-attack').classList.toggle('armed', battle.mode === 'attack');
  $('btn-ability').disabled = !playerTurn || active.acted || active.cd > 0;
  $('btn-ability').textContent = ab
    ? '✦ ' + ab.name + (active.cd > 0 ? ' (' + active.cd + ')' : '') : '✦ Ability';
  $('btn-ability').classList.toggle('armed', battle.mode === 'ability');
  $('btn-overwatch').disabled = !playerTurn || active.acted;
  $('btn-defend').disabled = !playerTurn || active.acted;
  $('btn-undo').disabled = !playerTurn || !battle.undoPos || active.acted;
  $('btn-wait').disabled = !playerTurn;
}

function hoverUnit() {
  if (!battle || !hover) return null;
  return unitAt(battle.state, hover.x, hover.y);
}

function renderUnitCard(unit) {
  const el = $('unit-card');
  if (!unit) { el.innerHTML = '<span class="passive">Hover a unit to inspect it.</span>'; return; }
  const c = CLASSES[unit.cls];
  const w = c.weapon;
  const statuses = [];
  if (unit.shield > 0) statuses.push('🛡 shield ' + unit.shield);
  if (unit.burn > 0) statuses.push('🔥 burning');
  if (unit.chill > 0) statuses.push('❄ chilled');
  if (unit.root > 0) statuses.push('⛓ rooted');
  if (unit.mark > 0) statuses.push('◎ marked');
  if (unit.overwatch) statuses.push('👁 overwatch');
  if (unit.defend > 0) statuses.push('⛨ defending');
  el.innerHTML = `
    <div class="cls">${unit.side === 'player' ? 'GARDENER' : 'WEATHER MACHINE'} · ${c.name.toUpperCase()}</div>
    <h3 style="color:${c.color}">${unit.name}</h3>
    <div class="hpbar"><i style="width:${Math.max(0, 100 * unit.hp / unit.maxHp)}%"></i></div>
    <div class="statrow">
      <span>HP <b>${unit.hp}/${unit.maxHp}</b></span>
      <span>Move <b>${unit.move}</b></span>
      <span>Speed <b>${unit.speed}</b></span>
      <span>Armour <b>${unit.armor}</b></span>
    </div>
    <div>⚔ <b>${w.name}</b> — ${w.dmg + unit.dmgBonus} dmg · range ${w.minRange}–${w.range} · ${w.acc + unit.accBonus}% hit${w.aoe ? ' · splash' : ''}</div>
    <div>✦ <b>${c.ability.name}</b>${unit.cd > 0 ? ' (ready in ' + unit.cd + ')' : ''} — ${c.ability.blurb}</div>
    <div class="passive">${c.passive}</div>
    ${statuses.length ? '<div>' + statuses.join(' · ') + '</div>' : ''}`;
}

function renderTerrainCard() {
  const el = $('terrain-card');
  if (!battle || !hover) { el.textContent = ''; return; }
  const ch = battle.state.grid[hover.y][hover.x];
  const t = TERRAIN[ch] || TERRAIN['.'];
  el.innerHTML = '<b>' + t.name + '</b> — ' + t.blurb;
}

function renderForecast() {
  const el = $('forecast');
  const active = battle && battle.active;
  const target = hoverUnit();
  if (!active || active.side !== 'player' || battle.busy || battle.over ||
      !target || target.side !== 'enemy' ||
      !canTarget(battle.state, active, target.x, target.y, weaponOf(active))) {
    el.classList.add('hidden');
    return;
  }
  const ab = abilityOf(active);
  const usingAbility = battle.mode === 'ability' && ab.dmg;
  const shot = usingAbility
    ? { name: ab.name, dmg: ab.dmg, acc: ab.acc, kind: 'lob', aoe: ab.aoe }
    : weaponOf(active);
  const f = forecast(battle.state, active, target, shot, campaign.diff);
  el.classList.remove('hidden');
  el.innerHTML = `
    <h4>🎯 FORECAST — ${active.name} ${usingAbility ? '(' + ab.name + ')' : ''} → ${target.name}</h4>
    <span class="big">${f.acc}%</span> to hit · <b>${f.dmg} damage</b>
    (crit ${f.critChance}% for ${f.crit})
    ${f.lethal ? '<span class="lethal">· LETHAL ☠</span>' : ''}
    ${weaponOf(active).aoe ? '<div class="notes">Splash also hits neighbours of the target tile — friendly fire included.</div>' : ''}
    ${f.notes.length ? '<div class="notes">Modifiers: ' + f.notes.join(' · ') + '</div>' : ''}
    <div class="notes">Click the target to fire.</div>`;
}

// ---------------------------------------------------------------- input
async function playerMoveTo(x, y) {
  const unit = battle.active;
  const path = pathTo(battle.reach, x, y);
  if (!path || path.length < 2) return;
  battle.undoPos = { x: unit.x, y: unit.y };
  battle.busy = true;
  updateHud();
  await animateMove(unit, path);
  battle.busy = false;
  battle.reach = reachableTiles(battle.state, unit);
  if (!unit.alive) return finishTurn(unit);
  updateHud();
}

async function playerAction(kind, tx, ty) {
  const unit = battle.active;
  battle.busy = true;
  battle.mode = 'move';
  updateHud();
  if (kind === 'attack') await doAttack(unit, tx, ty);
  else if (kind === 'ability') await doAbility(unit, tx, ty);
  else if (kind === 'overwatch') {
    unit.overwatch = true; unit.acted = true;
    floater(unit.x, unit.y, 'OVERWATCH', '#7dff9a', 16);
    log(unit.name + ' sets overwatch.', 'good');
    await sleep(340);
  } else if (kind === 'defend') {
    unit.defend = 1; unit.acted = true;
    floater(unit.x, unit.y, 'GUARD +2', '#c9a7ff', 16);
    sfx.shield();
    await sleep(340);
  } else {
    unit.acted = true;
    await sleep(160);
  }
  battle.busy = false;
  finishTurn(unit);
}

function onTileClick(x, y) {
  if (!battle || battle.busy || battle.over) return;
  const unit = battle.active;
  if (!unit || unit.side !== 'player') return;
  startMusic();
  const clicked = unitAt(battle.state, x, y);

  if (battle.mode === 'attack') {
    const w = weaponOf(unit);
    if (canTarget(battle.state, unit, x, y, w) && (clicked && clicked.side === 'enemy' || w.aoe)) {
      playerAction('attack', x, y);
    } else { battle.mode = 'move'; updateHud(); }
    return;
  }
  if (battle.mode === 'ability') {
    const aims = abilityAimTiles(battle.state, unit);
    if (aims.some((t) => t.x === x && t.y === y)) playerAction('ability', x, y);
    else { battle.mode = 'move'; updateHud(); }
    return;
  }
  // Move mode: clicking an in-range enemy fires immediately.
  if (clicked && clicked.side === 'enemy' && !unit.acted &&
      canTarget(battle.state, unit, x, y, weaponOf(unit))) {
    playerAction('attack', x, y);
    return;
  }
  if (!unit.moved && battle.reach && battle.reach.has(key(x, y)) &&
      !(x === unit.x && y === unit.y)) {
    playerMoveTo(x, y);
    return;
  }
  sfx.select();
  updateHud();
}

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width) / TILE);
  const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height) / TILE);
  if (x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H && (x !== hover.x || y !== hover.y)) {
    hover = { x, y };
    updateHud();
  }
});
canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) * (canvas.width / rect.width) / TILE);
  const y = Math.floor((e.clientY - rect.top) * (canvas.height / rect.height) / TILE);
  if (x >= 0 && y >= 0 && x < BOARD_W && y < BOARD_H) { hover = { x, y }; onTileClick(x, y); }
});

$('btn-attack').addEventListener('click', () => {
  battle.mode = battle.mode === 'attack' ? 'move' : 'attack'; sfx.select(); updateHud();
});
$('btn-ability').addEventListener('click', () => {
  const unit = battle.active;
  if (abilityOf(unit).kind === 'self') { playerAction('ability', unit.x, unit.y); return; }
  battle.mode = battle.mode === 'ability' ? 'move' : 'ability'; sfx.select(); updateHud();
});
$('btn-overwatch').addEventListener('click', () => playerAction('overwatch'));
$('btn-defend').addEventListener('click', () => playerAction('defend'));
$('btn-wait').addEventListener('click', () => playerAction('wait'));
$('btn-undo').addEventListener('click', () => {
  const unit = battle.active;
  if (!battle.undoPos) return;
  unit.x = battle.undoPos.x; unit.y = battle.undoPos.y;
  unit.px = unit.x; unit.py = unit.y;
  unit.moved = false;
  battle.undoPos = null;
  battle.reach = reachableTiles(battle.state, unit);
  sfx.select();
  updateHud();
});
$('btn-danger').addEventListener('click', () => {
  showDanger = !showDanger;
  $('btn-danger').classList.toggle('toggled', showDanger);
});
$('btn-sound').addEventListener('click', () => {
  setMuted(!isMuted());
  $('btn-sound').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
});
$('btn-help').addEventListener('click', showHelp);
$('btn-restart').addEventListener('click', () => { $('banner').classList.add('hidden'); showTitle(); });

document.addEventListener('keydown', (e) => {
  if (!battle) return;
  const k = e.key.toLowerCase();
  if (k === 'arrowup') hover.y = Math.max(0, hover.y - 1);
  else if (k === 'arrowdown') hover.y = Math.min(BOARD_H - 1, hover.y + 1);
  else if (k === 'arrowleft') hover.x = Math.max(0, hover.x - 1);
  else if (k === 'arrowright') hover.x = Math.min(BOARD_W - 1, hover.x + 1);
  else if (k === 'enter') { onTileClick(hover.x, hover.y); return; }
  else if (k === 'escape') { battle.mode = 'move'; }
  else if (k === 'a') $('btn-attack').click();
  else if (k === 'q') $('btn-ability').click();
  else if (k === 'o') { if (!$('btn-overwatch').disabled) playerAction('overwatch'); return; }
  else if (k === 'f') { if (!$('btn-defend').disabled) playerAction('defend'); return; }
  else if (k === ' ') { e.preventDefault(); if (!$('btn-wait').disabled) playerAction('wait'); return; }
  else if (k === 'd') { $('btn-danger').click(); return; }
  else if (k === 'm') { $('btn-sound').click(); return; }
  else if (k === 'h') { showHelp(); return; }
  else if (k === 'r') { showTitle(); return; }
  else return;
  updateHud();
});

// ---------------------------------------------------------------- render loop
let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  fx.shake = Math.max(0, fx.shake - dt * 0.03);
  fx.particles = fx.particles.filter((p) => (p.life -= dt / 650) > 0);
  for (const p of fx.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.05; }
  fx.floaters = fx.floaters.filter((f) => (f.life -= dt / 1300) > 0);
  for (const f of fx.floaters) f.y -= dt * 0.035;
  fx.bolts = fx.bolts.filter((b) => (b.life -= dt / 320) > 0);
  if (battle) {
    for (const u of battle.state.units) u.flash = Math.max(0, u.flash - dt / 280);
    const active = battle.active;
    const playerTurn = active && active.side === 'player' && !battle.busy && !battle.over;
    drawBoard(ctx, {
      state: battle.state, time: now,
      selected: playerTurn ? active : null,
      active,
      reach: playerTurn && battle.mode === 'move' && !active.moved ? battle.reach : null,
      aimTiles: aimTilesFor(active),
      danger: showDanger ? threatMap(battle.state, 'enemy') : null,
      hover,
      pathPreview: playerTurn && battle.mode === 'move' && !active.moved && battle.reach
        ? pathTo(battle.reach, hover.x, hover.y) : null,
      particles: fx.particles, floaters: fx.floaters,
      projectiles: fx.projectiles, bolts: fx.bolts, shake: fx.shake,
    });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- screenshots
// ?shot=cover|ability|boss|victory stages a deterministic mid-battle scene
// using the real game state and renderer, for the entry screenshots.
function stageShot(name) {
  campaign.diff = DIFFICULTIES.standard;
  const setup = (missionIdx, round, score) => {
    campaign.missionIdx = missionIdx;
    campaign.score = score;
    $('score').textContent = score;
    const mission = MISSIONS[missionIdx];
    const state = buildMission(mission, null, campaign.mods);
    battle = {
      mission, state, round, order: [], turnIdx: 0, active: null,
      mode: 'move', reach: null, busy: false, over: false, undoPos: null,
      missionStartHp: [],
    };
    $('mission-line').textContent = mission.title + ' · Standard';
    $('objective-bar').innerHTML = '🎯 <b>Objective:</b> ' + mission.objective +
      ' &nbsp;·&nbsp; Enemies left: <b id="enemies-left"></b>';
    $('round-num').textContent = round;
    return state;
  };
  const place = (state, cls, x, y, hp) => {
    const u = state.units.find((q) => q.cls === cls && q.alive && !q._placed);
    u._placed = true;
    u.x = x; u.y = y; u.px = x; u.py = y;
    if (hp) u.hp = hp;
    return u;
  };
  const activate = (unit, mode, hoverTile) => {
    battle.order = initiativeOrder(battle.state);
    battle.turnIdx = battle.order.indexOf(unit);
    battle.active = unit;
    battle.mode = mode;
    battle.reach = reachableTiles(battle.state, unit);
    hover = hoverTile;
    updateHud();
  };

  if (name === 'cover') {
    const s = setup(0, 3, 1840);
    place(s, 'warden', 4, 3, 29); place(s, 'lancer', 5, 4, 25);
    place(s, 'mortar', 2, 5, 21); place(s, 'drone', 3, 2, 16);
    place(s, 'sniper', 1, 1, 20);
    place(s, 'gusthound', 7, 3, 11); place(s, 'hailspitter', 7, 4, 19);
    place(s, 'gusthound', 8, 6, 17); place(s, 'stormcaller', 9, 4, 14);
    place(s, 'hailspitter', 8, 1, 13);
    const lancer = s.units.find((u) => u.cls === 'lancer');
    s.units.find((u) => u.cls === 'warden').shield = 7;
    log('Bastion-9 raises an aegis shield over the line.', 'good');
    log('Hailspitter hits Pike for 5 — chilled, -2 move.', 'bad');
    log('Longshade paints the Stormcaller: +20% to be hit.', 'sys');
    s.units.find((u) => u.cls === 'stormcaller').mark = 2;
    floater(7, 3, '-8', '#ffe45e', 24);
    burst(7, 3, '#4dd8ff', 18);
    activate(lancer, 'move', { x: 7, y: 4 });
  } else if (name === 'ability') {
    const s = setup(1, 4, 3120);
    place(s, 'warden', 4, 3, 24); place(s, 'lancer', 5, 5, 19);
    place(s, 'mortar', 3, 4, 21); place(s, 'drone', 2, 2, 15);
    place(s, 'sniper', 2, 0, 20);
    place(s, 'frosthulk', 7, 3, 31); place(s, 'stormcaller', 8, 2, 21);
    place(s, 'stormcaller', 8, 5, 12); place(s, 'gusthound', 7, 1, 9);
    place(s, 'gusthound', 7, 6, 17); place(s, 'hailspitter', 9, 4, 19);
    showDanger = true;
    $('btn-danger').classList.add('toggled');
    log('Stormcaller arcs lightning through the channel: +3 conducted!', 'bad');
    log('Mend repairs Bastion-9 for 9.', 'good');
    log('Bloom loads an Ember Seed — splash will burn the cluster.', 'sys');
    bolt(8, 2, 4, 3);
    floater(4, 3, '-9', '#ff8c8c', 24);
    const mortar = s.units.find((u) => u.cls === 'mortar');
    activate(mortar, 'ability', { x: 7, y: 3 });
  } else if (name === 'boss') {
    const s = setup(2, 6, 4980);
    place(s, 'warden', 6, 3, 22); place(s, 'lancer', 6, 5, 14);
    place(s, 'mortar', 4, 6, 17); place(s, 'drone', 5, 2, 12);
    place(s, 'sniper', 6, 1, 20);
    const boss = place(s, 'monsoon', 9, 3, 27);
    place(s, 'frosthulk', 7, 4, 18); place(s, 'stormcaller', 9, 1, 10);
    place(s, 'hailspitter', 9, 6, 19); place(s, 'gusthound', 8, 5, 8);
    place(s, 'gusthound', 8, 2, 17);
    boss.mark = 2;
    s.units.find((u) => u.cls === 'warden').shield = 5;
    s.units.find((u) => u.cls === 'frosthulk').burn = 1;
    log('The Monsoon Engine seeds a fresh Gusthound!', 'sys');
    log('Longshade paints the Engine: +20% to be hit, double crits.', 'good');
    log('Bloom\'s Ember Seed sets the Frost Hulk burning.', 'good');
    floater(9, 3, '-11 CRIT!', '#ffe45e', 27);
    burst(9, 3, '#c9a7ff', 26, 3.4);
    banner('DESTROY THE MONSOON ENGINE', '27 HP left · marked · in Longshade\'s sights', 0);
    const sniper = s.units.find((u) => u.cls === 'sniper');
    activate(sniper, 'attack', { x: 9, y: 3 });
  } else if (name === 'victory') {
    const s = setup(2, 8, 5640);
    place(s, 'warden', 7, 3, 18); place(s, 'lancer', 8, 4, 11);
    place(s, 'mortar', 5, 6, 14); place(s, 'drone', 6, 2, 12);
    place(s, 'sniper', 5, 1, 20);
    for (const u of s.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    battle.order = initiativeOrder(s);
    battle.active = s.units[0];
    campaign.stats = { shots: 41, hits: 34, kills: 17, dealt: 286, taken: 121, rounds: 8 };
    updateHud();
    showFinalVictory();
  }
}

if (params.get('shot')) {
  stageShot(params.get('shot'));
} else {
  // Title over a live board backdrop.
  campaign.diff = DIFFICULTIES.standard;
  const mission = MISSIONS[0];
  battle = {
    mission, state: buildMission(mission, null, campaign.mods), round: 1,
    order: [], turnIdx: 0, active: null, mode: 'move', reach: null,
    busy: true, over: false, undoPos: null, missionStartHp: [],
  };
  battle.order = initiativeOrder(battle.state);
  battle.active = battle.order[0];
  updateHud();
  showTitle();
}
