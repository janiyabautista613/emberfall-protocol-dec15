// SPDX-License-Identifier: MIT
// Emberfall Protocol — canvas renderer: terraced skyfarm terrain, distinct
// vector silhouettes for every class, range overlays that never hide the
// board, particles, projectiles, lightning and floating combat text.

import { BOARD_W, BOARD_H, CLASSES } from './data.js';
import { key } from './rules.js';

export const TILE = 72;
export const BOARD_PX_W = BOARD_W * TILE;
export const BOARD_PX_H = BOARD_H * TILE;

function hash(x, y, n) {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTerrain(ctx, state, time) {
  for (let y = 0; y < BOARD_H; y++) {
    for (let x = 0; x < BOARD_W; x++) {
      const ch = state.grid[y][x];
      const px = x * TILE, py = y * TILE;
      const alt = (x + y) % 2 === 0;
      // Base loam deck with furrows.
      ctx.fillStyle = alt ? '#3d5a34' : '#37522f';
      ctx.fillRect(px, py, TILE, TILE);
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(px + 4, py + i * 18);
        ctx.lineTo(px + TILE - 4, py + i * 18);
        ctx.stroke();
      }
      // Scattered pebbles / sprouts for texture.
      for (let i = 0; i < 3; i++) {
        const sx = px + 8 + hash(x, y, i) * (TILE - 16);
        const sy = py + 8 + hash(y, x, i + 9) * (TILE - 16);
        ctx.fillStyle = 'rgba(190,230,150,0.35)';
        ctx.fillRect(sx, sy, 3, 5);
      }

      if (ch === ',') {
        // Crop rows: golden wheat tufts.
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            const cx = px + 12 + c * 16 + hash(x, y, r * 4 + c) * 5;
            const cy = py + 16 + r * 20;
            const sway = Math.sin(time / 700 + cx * 0.05) * 2;
            ctx.strokeStyle = '#e8c65a';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(cx, cy + 10);
            ctx.quadraticCurveTo(cx + sway, cy, cx + sway * 1.6, cy - 9);
            ctx.stroke();
            ctx.fillStyle = '#f7dc8a';
            ctx.beginPath(); ctx.ellipse(cx + sway * 1.6, cy - 10, 3.4, 5, 0.4, 0, 7); ctx.fill();
          }
        }
      } else if (ch === '~') {
        const grad = ctx.createLinearGradient(px, py, px, py + TILE);
        grad.addColorStop(0, '#1d6f9e'); grad.addColorStop(1, '#155a85');
        ctx.fillStyle = grad;
        ctx.fillRect(px, py, TILE, TILE);
        ctx.strokeStyle = 'rgba(190,240,255,0.55)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
          const wy = py + 14 + i * 22 + Math.sin(time / 500 + x + i) * 2;
          ctx.beginPath();
          ctx.moveTo(px + 6, wy);
          ctx.quadraticCurveTo(px + TILE / 2, wy - 6, px + TILE - 6, wy);
          ctx.stroke();
        }
      } else if (ch === '=') {
        ctx.fillStyle = '#1d6f9e'; ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = '#9a6b3f';
        for (let i = 0; i < 4; i++) ctx.fillRect(px + 4, py + 6 + i * 17, TILE - 8, 12);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        for (let i = 0; i < 4; i++) ctx.fillRect(px + 4, py + 16 + i * 17, TILE - 8, 2);
      } else if (ch === '^') {
        // Terrace: raised stone-edged platform.
        ctx.fillStyle = '#6d7a4a'; ctx.fillRect(px, py, TILE, TILE);
        ctx.fillStyle = '#7f8f57'; ctx.fillRect(px + 5, py + 5, TILE - 10, TILE - 14);
        ctx.fillStyle = '#4c3a26'; ctx.fillRect(px + 5, py + TILE - 12, TILE - 10, 7);
        ctx.strokeStyle = '#a9bd7a'; ctx.lineWidth = 2;
        ctx.strokeRect(px + 5, py + 5, TILE - 10, TILE - 14);
        ctx.fillStyle = '#ffe9a8';
        ctx.font = 'bold 15px system-ui';
        ctx.fillText('▲', px + TILE - 22, py + 22);
      } else if (ch === '#') {
        // Solar panel: tilted blue cells on a frame.
        ctx.fillStyle = '#2c3e50'; ctx.fillRect(px + 6, py + 10, TILE - 12, TILE - 24);
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
          const g = ctx.createLinearGradient(px, py + r * 14, px + TILE, py + r * 14 + 14);
          g.addColorStop(0, '#2e7fc2'); g.addColorStop(1, '#174a75');
          ctx.fillStyle = g;
          ctx.fillRect(px + 10 + c * 18, py + 14 + r * 14, 15, 11);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.moveTo(px + 14, py + TILE - 16); ctx.lineTo(px + 38, py + 12);
        ctx.lineTo(px + 48, py + 12); ctx.lineTo(px + 26, py + TILE - 16);
        ctx.fill();
        ctx.fillStyle = '#57606a'; ctx.fillRect(px + TILE / 2 - 3, py + TILE - 14, 6, 12);
      } else if (ch === '*') {
        // Ember vent: cracked glowing grate.
        ctx.fillStyle = '#3a2c28'; ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
        const pulse = 0.65 + Math.sin(time / 260 + x * 2 + y) * 0.35;
        ctx.fillStyle = 'rgba(255,' + Math.floor(90 + pulse * 70) + ',30,' + pulse + ')';
        for (let i = 0; i < 3; i++) ctx.fillRect(px + 12, py + 14 + i * 18, TILE - 24, 7);
        ctx.strokeStyle = '#191210'; ctx.lineWidth = 3;
        ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
        ctx.fillStyle = '#ffd9a0';
        ctx.font = 'bold 14px system-ui';
        ctx.fillText('🔥'.length ? '!' : '!', px + TILE - 18, py + 20);
      } else if (ch === 'R') {
        ctx.fillStyle = '#2e5a4c'; ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
        ctx.strokeStyle = '#7dffc8'; ctx.lineWidth = 2.5;
        ctx.strokeRect(px + 8, py + 8, TILE - 16, TILE - 16);
        ctx.fillStyle = '#7dffc8';
        ctx.fillRect(px + TILE / 2 - 4, py + 18, 8, TILE - 36);
        ctx.fillRect(px + 18, py + TILE / 2 - 4, TILE - 36, 8);
      }
      ctx.strokeStyle = 'rgba(10,20,10,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    }
  }
}

function drawOverlays(ctx, view, time) {
  const { reach, aimTiles, danger, hover, pathPreview, selected, active } = view;
  if (danger) {
    for (const [k, n] of danger) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,60,205,' + Math.min(0.30, 0.10 + n * 0.06) + ')';
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
  }
  if (reach) {
    for (const node of reach.values()) {
      if (selected && node.x === selected.x && node.y === selected.y) continue;
      ctx.fillStyle = 'rgba(80,220,255,0.30)';
      roundRect(ctx, node.x * TILE + 4, node.y * TILE + 4, TILE - 8, TILE - 8, 9);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,240,255,0.75)';
      ctx.lineWidth = 1.6; ctx.stroke();
    }
  }
  if (aimTiles) {
    const pulse = 0.55 + Math.sin(time / 180) * 0.3;
    for (const t of aimTiles) {
      ctx.strokeStyle = 'rgba(255,84,84,' + pulse + ')';
      ctx.lineWidth = 3.4;
      roundRect(ctx, t.x * TILE + 3, t.y * TILE + 3, TILE - 6, TILE - 6, 8);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,84,84,0.13)';
      ctx.fill();
    }
  }
  if (pathPreview && pathPreview.length > 1) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.4;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    pathPreview.forEach((p, i) => {
      const cx = p.x * TILE + TILE / 2, cy = p.y * TILE + TILE / 2;
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const end = pathPreview[pathPreview.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(end.x * TILE + TILE / 2, end.y * TILE + TILE / 2, 6, 0, 7);
    ctx.fill();
  }
  if (hover) {
    ctx.strokeStyle = '#ffe45e';
    ctx.lineWidth = 3;
    roundRect(ctx, hover.x * TILE + 2, hover.y * TILE + 2, TILE - 4, TILE - 4, 8);
    ctx.stroke();
  }
  const focus = selected || active;
  if (focus && focus.alive) {
    const cx = focus.px * TILE + TILE / 2, cy = focus.py * TILE + TILE / 2;
    ctx.strokeStyle = focus.side === 'player' ? '#ffe45e' : '#ff5e5e';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 24, 27 + Math.sin(time / 200) * 2.4, 10, 0, 0, 7);
    ctx.stroke();
  }
}

// Distinct vector silhouette per class — readable at thumbnail size.
function drawUnitBody(ctx, unit, cx, cy, time) {
  const c = CLASSES[unit.cls];
  const bob = Math.sin(time / 420 + unit.id * 1.7) * 2;
  const y = cy + bob;
  const flip = unit.side === 'player' ? 1 : -1;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(flip, 1);
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 26 - bob, 22, 7, 0, 0, 7); ctx.fill();
  const main = unit.flash > 0.4 ? '#ffffff' : c.color;
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(10,16,24,0.85)';

  switch (unit.cls) {
    case 'warden': { // broad shield mech
      ctx.fillStyle = c.dark; ctx.fillRect(-14, 8, 10, 18); ctx.fillRect(5, 8, 10, 18);
      ctx.fillStyle = main; roundRect(ctx, -17, -16, 34, 30, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe9c4'; roundRect(ctx, -9, -12, 18, 10, 4); ctx.fill();
      ctx.fillStyle = '#22303f'; ctx.fillRect(-6, -9, 4, 4); ctx.fillRect(3, -9, 4, 4);
      ctx.fillStyle = '#8a4d16'; roundRect(ctx, 12, -20, 15, 38, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(19, -1, 5, 0, 7); ctx.fill();
      break;
    }
    case 'lancer': { // slim spear mech
      ctx.fillStyle = c.dark; ctx.fillRect(-11, 6, 8, 20); ctx.fillRect(4, 6, 8, 20);
      ctx.fillStyle = main; roundRect(ctx, -12, -14, 24, 26, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e6fbff'; ctx.beginPath(); ctx.arc(2, -19, 9, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#22303f'; ctx.fillRect(4, -21, 5, 4);
      ctx.strokeStyle = '#d9f6ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-6, 8); ctx.lineTo(30, -16); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(30, -16); ctx.lineTo(20, -15); ctx.lineTo(27, -7); ctx.fill();
      break;
    }
    case 'mortar': { // round bloom cannon
      ctx.fillStyle = c.dark; ctx.beginPath(); ctx.ellipse(0, 16, 19, 11, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.arc(-2, -2, 17, 0, 7); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(6, -12); ctx.rotate(-0.7);
      ctx.fillStyle = '#5a3350'; roundRect(ctx, -6, -24, 13, 26, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1c1420'; ctx.beginPath(); ctx.ellipse(0, -24, 6.5, 3.4, 0, 0, 7); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffe3f1';
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        ctx.beginPath(); ctx.arc(-12 + Math.cos(a) * 6, 2 + Math.sin(a) * 6, 4, 0, 7); ctx.fill();
      }
      break;
    }
    case 'drone': { // hovering patchdrone
      ctx.strokeStyle = 'rgba(200,255,220,0.8)'; ctx.lineWidth = 3;
      const spin = Math.sin(time / 40 + unit.id) * 8;
      ctx.beginPath(); ctx.moveTo(-22, -16); ctx.lineTo(-6 + spin * 0.2, -16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(6 - spin * 0.2, -16); ctx.lineTo(22, -16); ctx.stroke();
      ctx.fillStyle = main; roundRect(ctx, -15, -13, 30, 22, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#eaffef'; ctx.fillRect(-3, -9, 6, 14); ctx.fillRect(-8, -4, 16, 5);
      ctx.fillStyle = c.dark; ctx.fillRect(-10, 10, 5, 9); ctx.fillRect(6, 10, 5, 9);
      break;
    }
    case 'sniper': { // hooded long-rifle
      ctx.fillStyle = c.dark;
      ctx.beginPath(); ctx.moveTo(-13, 26); ctx.lineTo(-8, -14); ctx.lineTo(10, -14); ctx.lineTo(15, 26); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.arc(1, -17, 11, Math.PI, 0); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2a1d40'; ctx.beginPath(); ctx.arc(3, -15, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffe45e'; ctx.fillRect(5, -17, 5, 3);
      ctx.strokeStyle = '#e9ddff'; ctx.lineWidth = 4.4;
      ctx.beginPath(); ctx.moveTo(-4, 2); ctx.lineTo(34, -8); ctx.stroke();
      ctx.fillStyle = '#ffe45e'; ctx.beginPath(); ctx.arc(16, -9, 3.4, 0, 7); ctx.fill();
      break;
    }
    case 'gusthound': { // four-legged cyclone hound
      ctx.strokeStyle = c.dark; ctx.lineWidth = 5;
      for (const lx of [-14, -6, 8, 15]) { ctx.beginPath(); ctx.moveTo(lx, 8); ctx.lineTo(lx - 3, 25); ctx.stroke(); }
      ctx.fillStyle = main; ctx.beginPath(); ctx.ellipse(0, 0, 21, 12, -0.08, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(19, -8, 10, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = c.dark;
      ctx.beginPath(); ctx.moveTo(13, -16); ctx.lineTo(17, -27); ctx.lineTo(21, -15); ctx.fill();
      ctx.fillStyle = '#10233a'; ctx.fillRect(21, -11, 5, 4);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(-6, 0, 8, time / 300, time / 300 + 4); ctx.stroke();
      break;
    }
    case 'hailspitter': { // spiky ice turret
      ctx.fillStyle = c.dark; ctx.fillRect(-13, 10, 9, 16); ctx.fillRect(5, 10, 9, 16);
      ctx.fillStyle = main; roundRect(ctx, -15, -12, 30, 27, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(-13 + i * 8, -12); ctx.lineTo(-9 + i * 8, -26 - (i % 2) * 5); ctx.lineTo(-4 + i * 8, -12);
        ctx.fill();
      }
      ctx.fillStyle = '#174a75'; ctx.beginPath(); ctx.arc(4, 0, 7, 0, 7); ctx.fill();
      ctx.fillStyle = '#bfe9ff'; ctx.beginPath(); ctx.arc(6, -2, 3, 0, 7); ctx.fill();
      break;
    }
    case 'frosthulk': { // huge ice golem
      ctx.fillStyle = c.dark; ctx.fillRect(-17, 10, 13, 17); ctx.fillRect(6, 10, 13, 17);
      ctx.fillStyle = main; roundRect(ctx, -21, -18, 42, 34, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#bfe9ff'; roundRect(ctx, -27, -12, 13, 30, 6); ctx.fill(); ctx.stroke();
      roundRect(ctx, 15, -12, 13, 30, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(-8, -18); ctx.lineTo(-3, -32); ctx.lineTo(2, -18); ctx.fill();
      ctx.beginPath(); ctx.moveTo(4, -18); ctx.lineTo(10, -29); ctx.lineTo(14, -18); ctx.fill();
      ctx.fillStyle = '#174a75'; ctx.fillRect(-8, -9, 5, 5); ctx.fillRect(4, -9, 5, 5);
      break;
    }
    case 'stormcaller': { // robed lightning rod
      ctx.fillStyle = c.dark;
      ctx.beginPath(); ctx.moveTo(-14, 26); ctx.lineTo(-7, -12); ctx.lineTo(9, -12); ctx.lineTo(15, 26); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.arc(1, -17, 10, 0, 7); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#fff3a0'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(16, -30); ctx.lineTo(9, -10); ctx.lineTo(17, -10); ctx.lineTo(8, 8); ctx.stroke();
      ctx.fillStyle = '#7a6414'; ctx.beginPath(); ctx.arc(16, -32, 5, 0, 7); ctx.fill();
      break;
    }
    case 'monsoon': { // the Engine: storm core with rain rings
      const pulse = 1 + Math.sin(time / 300) * 0.05;
      ctx.scale(pulse, pulse);
      ctx.strokeStyle = 'rgba(160,220,255,0.85)'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.ellipse(0, -4, 30, 11, -0.25, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 8, 26, 9, 0.2, 0, 7); ctx.stroke();
      ctx.fillStyle = c.dark; roundRect(ctx, -19, -24, 38, 46, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.arc(0, -6, 15, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff1f1'; ctx.beginPath(); ctx.arc(0, -6, 8, 0, 7); ctx.fill();
      ctx.fillStyle = '#7a1d1d'; ctx.beginPath(); ctx.arc(0, -6, 4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ffd9d9'; ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(i * 11, 24); ctx.lineTo(i * 11 - 4, 33); ctx.stroke();
      }
      break;
    }
    default: {
      ctx.fillStyle = main; ctx.beginPath(); ctx.arc(0, 0, 17, 0, 7); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawUnitPlate(ctx, unit) {
  const cx = unit.px * TILE + TILE / 2;
  const top = unit.py * TILE + 2;
  const w = 58;
  // Name + HP bar plate.
  ctx.fillStyle = 'rgba(8,14,20,0.82)';
  roundRect(ctx, cx - w / 2, top, w, 21, 5); ctx.fill();
  ctx.fillStyle = unit.side === 'player' ? '#bfe9ff' : '#ffc4c4';
  ctx.font = 'bold 9.5px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(unit.name.toUpperCase().slice(0, 11), cx, top + 9.5);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = '#26313d'; ctx.fillRect(cx - w / 2 + 4, top + 13, w - 8, 5);
  ctx.fillStyle = frac > 0.5 ? '#57e389' : frac > 0.25 ? '#ffc857' : '#ff5e5e';
  ctx.fillRect(cx - w / 2 + 4, top + 13, (w - 8) * frac, 5);
  if (unit.shield > 0) {
    ctx.fillStyle = '#7dd8ff';
    ctx.fillRect(cx - w / 2 + 4, top + 13, Math.min(w - 8, unit.shield * 2.2), 2.4);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px system-ui';
  ctx.textAlign = 'right';
  ctx.fillText(unit.hp + '', cx + w / 2 - 2, top + 9.5);
  ctx.textAlign = 'left';
  // Status pips.
  const pips = [];
  if (unit.burn > 0) pips.push(['BURN', '#ff8c42']);
  if (unit.chill > 0) pips.push(['CHILL', '#9ad1ff']);
  if (unit.root > 0) pips.push(['ROOT', '#bfe9ff']);
  if (unit.mark > 0) pips.push(['MARK', '#ffe45e']);
  if (unit.overwatch) pips.push(['WATCH', '#7dff9a']);
  if (unit.defend > 0) pips.push(['GUARD', '#c9a7ff']);
  pips.slice(0, 2).forEach(([label, color], i) => {
    ctx.fillStyle = 'rgba(8,14,20,0.85)';
    roundRect(ctx, cx - w / 2, top + 23 + i * 13, 38, 11.5, 4); ctx.fill();
    ctx.fillStyle = color;
    ctx.font = 'bold 8.5px system-ui';
    ctx.fillText(label, cx - w / 2 + 4, top + 32 + i * 13);
  });
  if (unit.side === 'player' && unit.acted) {
    ctx.fillStyle = 'rgba(8,14,20,0.45)';
    ctx.beginPath(); ctx.arc(cx, unit.py * TILE + TILE / 2, 26, 0, 7); ctx.fill();
    ctx.fillStyle = '#dfe9f2'; ctx.font = 'bold 17px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('✓', cx, unit.py * TILE + TILE / 2 + 6);
    ctx.textAlign = 'left';
  }
}

export function drawBoard(ctx, view) {
  const { state, time, particles, floaters, projectiles, shake } = view;
  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }
  drawTerrain(ctx, state, time);
  drawOverlays(ctx, view, time);

  const sorted = state.units.filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    drawUnitBody(ctx, unit, unit.px * TILE + TILE / 2, unit.py * TILE + TILE / 2 + 4, time);
  }
  for (const unit of sorted) drawUnitPlate(ctx, unit);

  // Projectiles: arcing shells and straight shots.
  for (const p of projectiles) {
    const t = Math.min(1, p.t);
    const x = p.x0 + (p.x1 - p.x0) * t;
    const y = p.y0 + (p.y1 - p.y0) * t - (p.arc ? Math.sin(t * Math.PI) * 90 : 0);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, p.r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x - (p.x1 - p.x0) * 0.06, y - (p.y1 - p.y0) * 0.06 + (p.arc ? 14 : 0));
    ctx.stroke();
  }
  // Lightning bolts.
  for (const bolt of view.bolts || []) {
    ctx.strokeStyle = 'rgba(255,240,150,' + Math.max(0, bolt.life) + ')';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    bolt.points.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    ctx.stroke();
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Floating combat text.
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.font = '900 ' + f.size + 'px system-ui';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(6,10,16,0.9)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  ctx.restore();

  // Storm vignette.
  const grad = ctx.createRadialGradient(BOARD_PX_W / 2, BOARD_PX_H / 2, BOARD_PX_H * 0.45,
    BOARD_PX_W / 2, BOARD_PX_H / 2, BOARD_PX_W * 0.72);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(4,10,20,0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, BOARD_PX_W, BOARD_PX_H);
}

export const tileCenter = (x, y) => ({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 });
export { key as tileKey };
