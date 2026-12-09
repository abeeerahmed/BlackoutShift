import { drawSheetCell, drawSheetFrame, getMonsterFrame, getPlayerFrame } from './animator.js';
import { assets } from './assets.js';
import { getBeamParams } from './entities.js';
import { GRID_W, GRID_H, TILE, getActiveSegments } from './map.js';
import { computeFlashlightCone, hasLineOfSight, pointInCone } from './raycast.js';
import { drawArticulatedMonster, drawArticulatedPlayer } from './spriteEngine.js';
import {
  getBiomeTextures,
  getFilmGrainCanvas,
  getHazardChevronPattern,
} from './textures.js';

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.darkCanvas = document.createElement('canvas');
    this.darkCtx = this.darkCanvas.getContext('2d');
    this.darkScale = 0.5;
    this.quality = 'high';
    this.showFps = false;
    this.fpsSmooth = 60;
    this.camX = 0;
    this.camY = 0;
    this.camInit = false;
    this.dpr = 1;
    this.viewW = 1280;
    this.viewH = 720;
    this.zoom = 1;
    this.hudSafeTop = 94;
    this.showMinimap = true;
    this.hazardPattern = null;
    this.grainPattern = null;
    this.floatingTexts = [];
    this.footPuffs = [];
    this._puffTimer = 0;

    this.dustMotes = Array.from({ length: 64 }, () => ({
      dx: (Math.random() - 0.5) * 900,
      dy: (Math.random() - 0.5) * 900,
      vx: (Math.random() - 0.5) * 16,
      vy: (Math.random() - 0.5) * 16,
      r: 0.8 + Math.random() * 1.5,
      a: 0.14 + Math.random() * 0.24,
    }));
    this.mistClouds = Array.from({ length: 14 }, () => ({
      x: Math.random() * 1400,
      y: Math.random() * 1100,
      r: 90 + Math.random() * 90,
      vx: 6 + Math.random() * 10,
      a: 0.045 + Math.random() * 0.04,
    }));
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    const isPortrait = this.viewH > this.viewW;
    this.zoom = isPortrait
      ? Math.max(0.88, Math.min(1.18, this.viewW / 430))
      : this.viewH < 480
        ? Math.max(0.76, Math.min(1.0, this.viewH / 480))
        : Math.max(0.84, Math.min(1.18, Math.min(this.viewW, this.viewH) / 620));
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);

    // 0.5x mobile-optimized soft darkness lighting buffer
    this.darkCanvas.width = Math.max(1, Math.floor(this.viewW * this.darkScale));
    this.darkCanvas.height = Math.max(1, Math.floor(this.viewH * this.darkScale));
  }

  setQuality(q) {
    this.quality = q === 'low' || q === 'med' || q === 'high' ? q : 'high';
    this.darkScale = this.quality === 'low' ? 0.35 : this.quality === 'med' ? 0.5 : 0.65;
    this.resize();
  }

  screenToWorld(sx, sy) {
    return {
      x: this.camX + sx / this.zoom,
      y: this.camY + sy / this.zoom,
    };
  }

  _drawPropFrame(ctx, frameIdx, x, y, drawSize, angle = 0) {
    if (!assets.propsSheet) return false;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.imageSmoothingEnabled = false;
    drawSheetFrame(ctx, assets.propsSheet, frameIdx, 128, drawSize);
    ctx.restore();
    return true;
  }

  addFloatingText(x, y, text, color = '#4ade80') {
    const nearby = this.floatingTexts.filter((f) => Math.hypot(f.x - x, f.y - (y - 34)) < 55).length;
    this.floatingTexts.push({ x, y: y - 34 - nearby * 15, text, color, life: 1.15, maxLife: 1.15 });
    if (this.floatingTexts.length > 24) this.floatingTexts.shift();
  }

  _drawPlayerSprite(ctx, p, beamActive, time, suitId) {
    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    const moving = speed > 8;
    const stride = moving ? Math.sin(p.walkPhase) : 0;
    const walkBob = moving ? Math.abs(stride) * (p.sprinting ? 3.8 : p.crouching ? 1.4 : 2.8) : 0;
    const breath = !moving ? Math.sin(time * 3.0) * 0.022 : 0;
    const squashX = moving
      ? 1 - Math.abs(stride) * (p.sprinting ? 0.05 : 0.032) + (p.crouching ? 0.035 : 0)
      : 1 - breath * 0.65 + (p.crouching ? 0.03 : 0);
    const squashY = moving
      ? 1 + Math.abs(stride) * (p.sprinting ? 0.062 : 0.042) - (p.crouching ? 0.045 : 0)
      : 1 + breath - (p.crouching ? 0.04 : 0);
    const tilt = moving ? Math.max(-0.11, Math.min(0.11, (p.vx || 0) / (p.sprinting ? 1100 : 1450))) : 0;

    // Subtle sprint / fast-step dust puffs behind combat boots
    if (p.sprinting && moving && time - this._puffTimer > 0.14) {
      this._puffTimer = time;
      this.footPuffs.push({
        x: p.x - Math.cos(p.aimAngle) * 10 + (Math.random() - 0.5) * 6,
        y: p.y + 6 + (Math.random() - 0.5) * 4,
        r: 4.5,
        maxR: 13,
        life: 0.38,
        maxLife: 0.38,
        col: 'rgba(148, 163, 184, 0.34)',
      });
      if (this.footPuffs.length > 28) this.footPuffs.shift();
    }

    if (p.crouching) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 5, 21, 11.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    // Grounded elliptical shadow at player's feet (scales subtly with stride bounce)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 7, (p.crouching ? 17 : 15) * (1 - walkBob * 0.025), (p.crouching ? 9 : 7.5), 0, 0, Math.PI * 2);
    ctx.fill();

    // Pixel-art operator sprite sheet (with seamless fallback to articulated rig before load)
    const suitSheet = assets.playerSuits[suitId] || assets.sheets.player;
    ctx.save();
    ctx.translate(p.x, p.y + 8 - walkBob * 0.35);
    ctx.rotate(tilt * 0.45);
    if (suitSheet && suitSheet.width >= 768 && suitSheet.height >= 640) {
      const { col, row, flipX } = getPlayerFrame(p, time);
      ctx.scale((flipX ? -1 : 1) * squashX, squashY);
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      drawSheetCell(ctx, suitSheet, col, row, 128, 56, 56, 0.5, 0.92);
      ctx.imageSmoothingEnabled = prevSmooth;
    } else {
      ctx.scale(squashX, squashY);
      drawArticulatedPlayer(ctx, p, beamActive, time, suitId);
    }
    ctx.restore();

    if (p.invulnTimer > 0) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + Math.abs(Math.sin(time * 22)) * 0.55})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 6, 22, 17, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.carryWeight > 0.14) {
      ctx.fillStyle = p.carryWeight > 0.35 ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(p.x - Math.cos(p.aimAngle) * 10, p.y - 18 - walkBob * 0.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (beamActive) {
      const hx = p.x + Math.cos(p.aimAngle) * 17;
      const hy = p.y - (p.crouching ? 10 : 17) + Math.sin(p.aimAngle) * 8 - walkBob * 0.4;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createRadialGradient(hx, hy, 1, hx, hy, p.beamMode === 'high' ? 15 : 11);
      lg.addColorStop(0, 'rgba(255, 252, 224, 0.94)');
      lg.addColorStop(0.5, 'rgba(253, 224, 130, 0.4)');
      lg.addColorStop(1, 'rgba(253, 224, 130, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(hx, hy, p.beamMode === 'high' ? 15 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawMonsterSprite(ctx, m, time) {
    const hoverBob = m.type === 'watcher' ? Math.sin(time * 3.5 + m.x) * 2.2 : 0;
    const shakeX =
      (m.type === 'husk' || m.type === 'lurker') && m.wakeTimer > 0
        ? (Math.random() - 0.5) * 4.5
        : 0;
    const lungeY = m.bashing ? Math.abs(Math.sin(time * 18)) * -4 : 0;
    const mSheet = assets.sheets[m.type];
    const usePixelSheet = Boolean(mSheet && mSheet.width === 768 && mSheet.height === 640);
    const drawSize =
      m.type === 'warden'
        ? 88
        : m.type === 'lurker'
          ? (m.disguised ? 52 : 64)
          : 66;
    const anchorY = m.type === 'warden' ? 0.94 : 0.92;

    // Ghost afterimage trails for Husk / chasing predators
    if (m.trail && m.trail.length > 0 && (m.type === 'husk' || m.state === 'CHASE')) {
      for (let i = 0; i < m.trail.length; i++) {
        const tr = m.trail[i];
        const a = ((i + 1) / (m.trail.length + 1)) * 0.24;
        const trTime = time - (m.trail.length - i) * 0.04;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(tr.x, tr.y + 8);
        if (usePixelSheet) {
          const { col, row, flipX } = getMonsterFrame(m, trTime);
          ctx.scale((flipX ? -1 : 1) * 0.95, 0.95);
          ctx.imageSmoothingEnabled = false;
          drawSheetCell(ctx, mSheet, col, row, 128, drawSize, drawSize, 0.5, anchorY);
        } else {
          ctx.scale(0.95, 0.95);
          drawArticulatedMonster(ctx, m, trTime);
        }
        ctx.restore();
      }
    }

    ctx.save();
    ctx.fillStyle = m.type === 'watcher' ? 'rgba(20, 6, 36, 0.52)' : 'rgba(0, 0, 0, 0.62)';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y + 7, m.radius + 5, (m.radius + 3) * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    if (m.type === 'warden') {
      const wPulse = 0.5 + 0.5 * Math.sin(time * 8);
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.45 + 0.45 * wPulse})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 5, m.radius + 12 + wPulse * 4, (m.radius + 9) * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.type === 'stalker' && m.state === 'CHASE') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 4, m.radius + 11, (m.radius + 8) * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.type === 'watcher') {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 5, m.radius + 8 + Math.sin(time * 9) * 2, (m.radius + 5) * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.type === 'husk' && m.frozen) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 5, m.radius + 7, (m.radius + 5) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.type === 'lurker' && !m.disguised) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.68)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 5, m.radius + 9, (m.radius + 6) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const chasePulse = m.state === 'CHASE' && m.stunTimer <= 0 && !m.frozen ? Math.sin(time * 13 + m.x) : 0;
    const mScaleX = 1 - Math.abs(chasePulse) * 0.035;
    const mScaleY = 1 + Math.abs(chasePulse) * 0.05;
    const mTilt = m.state === 'CHASE' && m.stunTimer <= 0 && !m.frozen ? Math.cos(m.angle || 0) * 0.06 : 0;
    ctx.translate(m.x + shakeX, m.y + 8 + hoverBob + lungeY - Math.abs(chasePulse) * 1.8);
    ctx.rotate(mTilt);

    if (usePixelSheet) {
      const { col, row, flipX } = getMonsterFrame(m, time);
      ctx.save();
      ctx.scale((flipX ? -1 : 1) * mScaleX, mScaleY);
      ctx.imageSmoothingEnabled = false;
      drawSheetCell(ctx, mSheet, col, row, 128, drawSize, drawSize, 0.5, anchorY);
      ctx.restore();
    } else {
      ctx.scale(mScaleX, mScaleY);
      drawArticulatedMonster(ctx, m, time);
    }

    // Rising furnace ember sparks for The Warden
    if (m.type === 'warden' && this.quality !== 'low') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const ep = (time * 1.6 + i * 0.33) % 1;
        ctx.fillStyle = `rgba(251, 113, 133, ${(1 - ep) * 0.85})`;
        ctx.beginPath();
        ctx.arc(Math.sin(time * 4 + i * 2.4) * 10, -24 - ep * 22, 1.8 * (1 - ep * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Crackling EMP Stun Arcs
    if (m.stunTimer > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, -14, m.radius + 8, m.radius + 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      for (let a = 0; a < 3; a++) {
        const ang = time * 14 + a * 2.1;
        const rx = Math.cos(ang) * (m.radius + 6);
        const ry = -14 + Math.sin(ang) * (m.radius + 2);
        ctx.beginPath();
        ctx.moveTo(rx * 0.5, ry - 4);
        ctx.lineTo(rx, ry);
        ctx.lineTo(rx * 0.8 + (Math.random() - 0.5) * 6, ry + 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawLootItem(ctx, item, time) {
    const pulse = 1 + Math.sin(time * 4.5 + item.id) * 0.1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(item.x, item.y, 2, item.x, item.y, item.radius * 2.5);
    g.addColorStop(0, `${item.color}66`);
    g.addColorStop(1, `${item.color}00`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.radius * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.scale(pulse, pulse);
    if (assets.itemsSheet) {
      const frameMap = {
        'Data Drive': 0,
        'Encrypted Ledger': 0,
        'Fusion Cell': 1,
        'Bio-Sample Canister': 1,
        'Reactor Core': 2,
        'Relic Fragment': 3,
        'Prototype Core': 3,
        'Relic Core': 6,
      };
      const fIdx = frameMap[item.name] ?? 1;
      drawSheetFrame(ctx, assets.itemsSheet, fIdx, 128, item.radius * 2.3);
    } else if (item.name === 'Data Drive' || item.name === 'Encrypted Ledger') {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-8, -6, 16, 12);
      ctx.strokeRect(-8, -6, 16, 12);
      ctx.fillStyle = Math.sin(time * 8 + item.id) > 0 ? '#38bdf8' : '#0284c7';
      ctx.fillRect(2, -3, 3, 3);
    } else if (item.name === 'Fusion Cell') {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#1f1218';
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 + time * 0.6;
        const px = Math.cos(a) * item.radius;
        const py = Math.sin(a) * item.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDiegeticPrompt(ctx, state) {
    // Draw circular channel ring if actively channeling Heavy Core / Breaker
    const ch = state.player.channel;
    if (ch && ch.target) {
      const pct = Math.min(1, ch.progress / ch.duration);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(ch.target.x, ch.target.y, 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(ch.target.x, ch.target.y, 24, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (!state.prompt || !state.prompt.target) return;
    const pr = state.prompt;
    if (state.map.isTutorial && pr.kind === 'quota_locked' && (state.tutorialStep || 0) < 5) {
      return;
    }
    let tx = pr.target.x;
    let ty = pr.target.y;
    if (pr.kind === 'call_lift' || pr.kind === 'quota_locked') {
      tx = pr.target.consoleX;
      ty = pr.target.consoleY;
    }
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;

    let shortTag = 'USE';
    let ringCol = '#f59e0b';
    if (pr.kind === 'loot') shortTag = `GRAB $${pr.target.value}`;
    else if (pr.kind === 'keycard') {
      shortTag = 'KEYCARD';
      ringCol = '#fbbf24';
    } else if (pr.kind === 'trap') {
      shortTag = `DISARM +$${state.stats?.trapScrapBonus || 45}`;
      ringCol = '#4ade80';
    } else if (pr.kind === 'terminal') {
      shortTag = 'HACK CCTV';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'unlock_door_keycard') {
      shortTag = 'KEYCARD UNLOCK';
      ringCol = '#4ade80';
    } else if (pr.kind === 'battery') {
      shortTag = '+55% CELL';
      ringCol = '#4ade80';
    } else if (pr.kind === 'enter_locker') {
      shortTag = 'HIDE';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'exit_locker') {
      shortTag = 'EXIT';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'door') {
      shortTag = pr.target.open ? 'CLOSE' : 'OPEN';
    } else if (pr.kind === 'locked_door') {
      shortTag = 'LOCKED';
      ringCol = '#ef4444';
    } else if (pr.kind === 'breaker') {
      shortTag = 'FLIP BREAKER';
    } else if (pr.kind === 'call_lift') {
      shortTag = 'CALL LIFT';
      ringCol = '#4ade80';
    } else if (pr.kind === 'quota_locked') {
      shortTag = `NEED $${state.sectorConfig.quota - state.player.bagValue}`;
      ringCol = '#ef4444';
    }

    const pulseR = 19 + Math.sin(state.time * 7) * 3;
    ctx.save();
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '800 10px Consolas, monospace';
    const w = Math.max(46, ctx.measureText(shortTag).width + 14);
    ctx.fillStyle = 'rgba(6, 9, 14, 0.9)';
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(tx - w * 0.5, ty - 38, w, 18, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ringCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortTag, tx, ty - 29);
    ctx.restore();
  }

  _drawMinimap(ctx, state) {
    if (!this.showMinimap) return;
    const map = state.map;
    const gw = map.gridW || GRID_W;
    const gh = map.gridH || GRID_H;
    const cell = this.viewW < 640 || this.viewH < 480 ? 2.4 : 3.4;
    const w = gw * cell;
    const h = gh * cell;
    const mx = 10;
    const maxSafeY = Math.max(58, this.viewH - 166 - h);
    const my = Math.min(maxSafeY, Math.max(58, this.hudSafeTop));

    ctx.save();
    ctx.fillStyle = 'rgba(6, 9, 14, 0.8)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.fillRect(mx - 4, my - 4, w + 8, h + 8);
    ctx.strokeRect(mx - 4, my - 4, w + 8, h + 8);

    for (let ty = 0; ty < gh; ty++) {
      for (let tx = 0; tx < gw; tx++) {
        if (!map.explored[ty * gw + tx]) continue;
        ctx.fillStyle = map.grid[ty][tx] === 0 ? 'rgba(148, 163, 184, 0.36)' : 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(mx + tx * cell, my + ty * cell, cell, cell);
      }
    }

    ctx.fillStyle = state.extraction.active ? '#ef4444' : '#22c55e';
    ctx.fillRect(mx + (map.lift.tx - 1) * cell, my + (map.lift.ty - 1) * cell, cell * 3, cell * 3);

    if (map.breaker && !map.breaker.activated && map.explored[map.breaker.ty * gw + map.breaker.tx]) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(mx + map.breaker.tx * cell, my + map.breaker.ty * cell, cell, cell);
    }

    if (state.cctvRevealTimer > 0) {
      ctx.fillStyle = '#fbbf24';
      for (const item of map.loot) {
        if (item.collected) continue;
        ctx.fillRect(mx + (item.x / TILE) * cell - 1, my + (item.y / TILE) * cell - 1, 2.6, 2.6);
      }
      if (map.keycards) {
        ctx.fillStyle = '#38bdf8';
        for (const kc of map.keycards) {
          if (kc.collected) continue;
          ctx.fillRect(mx + (kc.x / TILE) * cell - 1, my + (kc.y / TILE) * cell - 1, 2.8, 2.8);
        }
      }
    }

    for (const m of state.monsters) {
      if (m.pingTimer <= 0) continue;
      ctx.fillStyle =
        m.type === 'stalker'
          ? '#ef4444'
          : m.type === 'husk'
            ? '#ffffff'
            : m.type === 'lurker'
              ? '#f59e0b'
              : '#c084fc';
      ctx.beginPath();
      ctx.arc(mx + (m.x / TILE) * cell, my + (m.y / TILE) * cell, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(mx + (state.player.x / TILE) * cell, my + (state.player.y / TILE) * cell, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawJumpscare(ctx, state) {
    const prog = Math.max(0, Math.min(1, 1 - state.deathTimer / 0.62));
    const rush = Math.pow(prog, 0.72);
    const scale = 1.04 + rush * 0.68;
    const killerType = state.killer?.type || 'stalker';
    const jsImg = assets.jumpscares[killerType] || assets.jumpscares.stalker;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#030102';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (jsImg) {
      const base = Math.max(this.viewW, this.viewH) * scale;
      const jitter = 20 + prog * 28;
      const jx = (this.viewW - base) * 0.5 + (Math.random() - 0.5) * jitter;
      const jy = (this.viewH - base) * 0.5 + (Math.random() - 0.5) * jitter;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(jsImg, jx, jy, base, base);

      // Subtle red chromatic offset echo during peak lunge
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.22 + prog * 0.16;
      const shift = (Math.random() - 0.5) * 18;
      ctx.drawImage(jsImg, jx + shift, jy, base, base);
      ctx.restore();
    }

    // Dark horror tunnel vignette to focus terror directly on the monster's face
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.48,
      Math.min(this.viewW, this.viewH) * 0.18,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.68, 'rgba(30, 2, 6, 0.42)');
    vig.addColorStop(1, 'rgba(4, 0, 2, 0.92)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Impact white-red strobe on first 90ms + crimson horror tint
    if (prog < 0.14) {
      ctx.fillStyle = `rgba(255, 228, 230, ${(1 - prog / 0.14) * 0.42})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
    ctx.fillStyle = `rgba(220, 38, 38, ${0.14 + prog * 0.22})`;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    for (let i = 0; i < 12; i++) {
      const y = Math.random() * this.viewH;
      const h = 2 + Math.random() * 11;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(239, 68, 68, 0.34)' : 'rgba(56, 189, 248, 0.18)';
      ctx.fillRect(0, y, this.viewW, h);
    }
    ctx.restore();
  }

  renderAttractBackdrop(time) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#040609';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (assets.titleBg) {
      const scale = Math.max(this.viewW / 1280, this.viewH / 720) * (1.03 + Math.sin(time * 0.25) * 0.025);
      const dw = 1280 * scale;
      const dh = 720 * scale;
      const dx = (this.viewW - dw) * 0.5 + Math.cos(time * 0.18) * 14;
      const dy = (this.viewH - dh) * 0.5;
      ctx.drawImage(assets.titleBg, dx, dy, dw, dh);
    }

    ctx.save();
    for (let i = 0; i < 24; i++) {
      const px = ((i * 173 + time * 18) % (this.viewW + 40)) - 20;
      const py = ((i * 97 - time * 12) % (this.viewH + 40) + this.viewH) % this.viewH;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(253, 224, 130, 0.35)' : 'rgba(239, 68, 68, 0.25)';
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  render(state, dt = 0.016) {
    if (!state) return;
    if (dt > 0.0005 && dt < 0.5) {
      this.fpsSmooth += (1 / dt - this.fpsSmooth) * 0.08;
    }
    const ctx = this.ctx;
    const dctx = this.darkCtx;
    const p = state.player;
    const map = state.map;
    const biome = map.biome;
    const gw = map.gridW || GRID_W;
    const gh = map.gridH || GRID_H;
    const activeSegs = getActiveSegments(map);
    const procTex = getBiomeTextures(biome.id);
    const floorImg = assets.floors[biome.id];
    const wallTopImg = assets.wallsTop[biome.id];
    const wallFrontImg = assets.wallsFront[biome.id];

    const viewWorldW = this.viewW / this.zoom;
    const viewWorldH = this.viewH / this.zoom;
    const isPortrait = this.viewH > this.viewW;
    const camAnchorY = isPortrait ? 0.42 : 0.5;

    const leadX = p.hidingLocker ? 0 : Math.cos(p.aimAngle) * 46;
    const leadY = p.hidingLocker ? 0 : Math.sin(p.aimAngle) * 46;
    const targetCamX = p.x + leadX - viewWorldW * 0.5;
    const targetCamY = p.y + leadY - viewWorldH * camAnchorY;
    if (!this.camInit) {
      this.camX = targetCamX;
      this.camY = targetCamY;
      this.camInit = true;
    } else {
      const camBlend = 1 - Math.exp(-9 * Math.max(0.001, dt));
      this.camX += (targetCamX - this.camX) * camBlend;
      this.camY += (targetCamY - this.camY) * camBlend;
    }

    const shakeX = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 2 : 0;
    const shakeY = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 2 : 0;
    const ox = -this.camX + shakeX;
    const oy = -this.camY + shakeY;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#040609';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(ox, oy);

    const startTx = Math.max(0, Math.floor((this.camX - 64) / TILE));
    const endTx = Math.min(gw - 1, Math.ceil((this.camX + viewWorldW + 64) / TILE));
    const startTy = Math.max(0, Math.floor((this.camY - 64) / TILE));
    const endTy = Math.min(gh - 1, Math.ceil((this.camY + viewWorldH + 64) / TILE));

    // Crisp Pixel-Art Environment Floors + Contact Shadows
    const floorCellW = floorImg ? Math.max(64, Math.floor(floorImg.width / 4)) : 64;
    const floorCellH = floorImg ? Math.max(64, Math.floor(floorImg.height / 4)) : 64;
    const prevFloorSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        if (map.grid[ty][tx] === 0) {
          const x = tx * TILE;
          const y = ty * TILE;
          if (floorImg) {
            const sx = (tx % 4) * floorCellW;
            const sy = (ty % 4) * floorCellH;
            ctx.drawImage(floorImg, sx, sy, floorCellW, floorCellH, x, y, TILE, TILE);
          } else if (procTex) {
            ctx.drawImage(procTex.floors[(tx * 7 + ty * 13) & 3], x, y);
          } else {
            ctx.fillStyle = (tx + ty) % 2 === 0 ? biome.floorA : biome.floorB;
            ctx.fillRect(x, y, TILE, TILE);
          }

          if (ty > 0 && map.grid[ty - 1][tx] === 1) {
            const sg = ctx.createLinearGradient(x, y, x, y + 16);
            sg.addColorStop(0, 'rgba(0,0,0,0.58)');
            sg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = sg;
            ctx.fillRect(x, y, TILE, 16);
          }
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          if (tx > 0 && map.grid[ty][tx - 1] === 1) ctx.fillRect(x, y, 7, TILE);
          if (tx < gw - 1 && map.grid[ty][tx + 1] === 1) ctx.fillRect(x + TILE - 7, y, 7, TILE);
        }
      }
    }
    ctx.imageSmoothingEnabled = prevFloorSmooth;

    for (const d of map.decals) {
      ctx.fillStyle = `rgba(0, 0, 0, ${d.alpha})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Storytelling Floor Decals & Grounded Monitor Props
    if (map.props) {
      for (const pr of map.props) {
        if (pr.kind === 'blood') {
          if (!this._drawPropFrame(ctx, 8, pr.x, pr.y, 38, pr.angle)) {
            ctx.save();
            ctx.translate(pr.x, pr.y);
            ctx.rotate(pr.angle);
            ctx.fillStyle = 'rgba(127, 29, 29, 0.45)';
            ctx.beginPath();
            ctx.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        } else if (pr.kind === 'monitor') {
          if (!this._drawPropFrame(ctx, 7, pr.x, pr.y, 30, 0)) {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(pr.x - 10, pr.y - 7, 20, 14);
          }
        }
      }
    }

    if (this.footPuffs.length > 0) {
      for (let i = this.footPuffs.length - 1; i >= 0; i--) {
        const pf = this.footPuffs[i];
        pf.life -= dt;
        if (pf.life <= 0) {
          this.footPuffs.splice(i, 1);
          continue;
        }
        const prog = 1 - pf.life / pf.maxLife;
        const rad = pf.r + (pf.maxR - pf.r) * prog;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.72;
        ctx.fillStyle = pf.col;
        ctx.beginPath();
        ctx.arc(pf.x, pf.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.footprints) {
      for (const fp of state.footprints) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, (fp.life / fp.maxLife) * 0.48);
        ctx.translate(fp.x, fp.y);
        ctx.rotate(fp.angle);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-3, -5, 5, 3);
        ctx.fillRect(1, 2, 5, 3);
        ctx.restore();
      }
    }

    // Sound Hazards (PNG Sprites)
    if (map.hazards) {
      for (const h of map.hazards) {
        if (h.type === 'glass') {
          if (!this._drawPropFrame(ctx, 4, h.x, h.y, h.r * 2.1, h.id)) {
            ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
            for (let i = 0; i < 7; i++) {
              const a = (Math.PI * 2 * i) / 7 + h.id;
              const px = h.x + Math.cos(a) * (h.r * 0.55);
              const py = h.y + Math.sin(a) * (h.r * 0.55);
              ctx.beginPath();
              ctx.moveTo(px, py - 4);
              ctx.lineTo(px + 5, py + 3);
              ctx.lineTo(px - 3, py + 4);
              ctx.closePath();
              ctx.fill();
            }
          }
        } else if (h.type === 'electric') {
          if (!this._drawPropFrame(ctx, 13, h.x, h.y, h.r * 2.2, h.id)) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.38)';
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.r, h.r * 0.72, h.id, 0, Math.PI * 2);
            ctx.fill();
          }
          if (Math.sin(state.time * 11 + h.id) > 0.4) {
            ctx.strokeStyle = 'rgba(110, 231, 183, 0.65)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.r * 0.78, h.r * 0.55, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          if (!this._drawPropFrame(ctx, 5, h.x, h.y, h.r * 2.2, h.id)) {
            ctx.fillStyle = 'rgba(14, 116, 144, 0.34)';
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.r, h.r * 0.72, h.id, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    }

    // Steam Vents (3D Grate + Animated Volumetric Steam Plumes)
    if (map.steamVents) {
      for (const v of map.steamVents) {
        if (!this._drawPropFrame(ctx, 6, v.x, v.y, 30, 0)) {
          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.5;
          ctx.fillRect(v.x - 10, v.y - 10, 20, 20);
          ctx.strokeRect(v.x - 10, v.y - 10, 20, 20);
        }
        if (v.active) {
          if (assets.sheets.fx) {
            const sFrame = 4 + (Math.floor(state.time * 6 + v.id) % 4);
            const puffScale = v.r * (1.85 + Math.sin(state.time * 5 + v.id) * 0.25);
            ctx.save();
            ctx.globalAlpha = 0.62;
            ctx.translate(v.x, v.y - 4);
            drawSheetFrame(ctx, assets.sheets.fx, sFrame, 128, puffScale);
            ctx.restore();
          } else {
            const puff = 0.5 + 0.5 * Math.sin(state.time * 8 + v.id);
            ctx.fillStyle = `rgba(226, 232, 240, ${0.15 + puff * 0.1})`;
            ctx.beginPath();
            ctx.arc(v.x, v.y, v.r * (0.75 + puff * 0.2), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Lift Bay (Cached Pattern)
    const lift = map.lift;
    const lx = lift.x - lift.halfSize;
    const ly = lift.y - lift.halfSize;
    const lSize = lift.halfSize * 2;
    if (!this.hazardPattern) this.hazardPattern = getHazardChevronPattern(ctx);
    if (this.hazardPattern) {
      ctx.fillStyle = this.hazardPattern;
      ctx.fillRect(lx - 4, ly - 4, lSize + 8, lSize + 8);
    }
    ctx.fillStyle = state.extraction.active
      ? 'rgba(127, 29, 29, 0.45)'
      : p.bagValue >= state.sectorConfig.quota
        ? 'rgba(20, 83, 45, 0.42)'
        : 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(lx + 4, ly + 4, lSize - 8, lSize - 8);
    ctx.strokeStyle = state.extraction.active
      ? '#ef4444'
      : p.bagValue >= state.sectorConfig.quota
        ? '#22c55e'
        : '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ly, lSize, lSize);

    // Smoothly Animated Blast Doors + Living Facility Pressurized Lift Steam Mist
    const doorOpenGap = (state.extraction.doorAnim || 0) * 22;
    ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
    ctx.fillRect(lx + 8, ly + 8, Math.max(4, lSize * 0.5 - 10 - doorOpenGap), 6);
    ctx.fillRect(lift.x + 2 + doorOpenGap, ly + 8, Math.max(4, lSize * 0.5 - 10 - doorOpenGap), 6);
    if (doorOpenGap > 3 && this.quality !== 'low') {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const drift = ((state.time * 22 + i * 17) % 36);
        const a = Math.max(0, 1 - drift / 36) * 0.28;
        ctx.fillStyle = `rgba(186, 230, 253, ${a})`;
        ctx.beginPath();
        ctx.arc(lift.x + Math.sin(state.time * 3 + i * 2) * 18, ly + 14 + drift * 0.6, 8 + drift * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.fillStyle = state.extraction.active && state.extraction.stage === 'OPEN'
      ? '#4ade80'
      : 'rgba(255,255,255,0.78)';
    ctx.font = '700 10px Consolas, monospace';
    ctx.textAlign = 'center';
    const liftLabel = !state.extraction.active
      ? 'EXTRACTION LIFT'
      : state.extraction.stage === 'OPEN'
        ? 'BOARD LIFT NOW!'
        : `HOLD BAY ${state.extraction.timer.toFixed(1)}s`;
    ctx.fillText(liftLabel, lift.x, lift.y - 4);

    if (state.extraction.active) {
      const totalDur = Math.max(1, state.sectorConfig.extractDuration || 10);
      const prog = Math.max(0, Math.min(1, 1 - state.extraction.timer / totalDur));
      const isOpen = state.extraction.stage === 'OPEN';
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y + 8, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isOpen ? '#4ade80' : state.extraction.stage === 'FINAL_HOLD' ? '#fb7185' : '#ef4444';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y + 8, 22, -Math.PI * 0.5, -Math.PI * 0.5 + prog * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Beveled Lift Console Terminal + Pulsing Beacon
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = state.extraction.active ? '#ef4444' : p.bagValue >= state.sectorConfig.quota ? '#4ade80' : '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.fillRect(lift.consoleX - 10, lift.consoleY - 10, 20, 20);
    ctx.strokeRect(lift.consoleX - 10, lift.consoleY - 10, 20, 20);
    ctx.fillStyle = state.extraction.active ? '#ef4444' : p.bagValue >= state.sectorConfig.quota ? '#4ade80' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(lift.consoleX, lift.consoleY, 3.8 + Math.sin(state.time * 6) * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Smooth Sliding Blast Doors (Dedicated Horizontal Frame 1 / Vertical Frame 9 3D Sprites)
    if (map.doors) {
      for (const d of map.doors) {
        if (d.broken) continue;
        ctx.save();
        ctx.translate(d.x, d.y);
        const slideDist = d.openAnim * (TILE * 0.72);
        if (d.horizontal) ctx.translate(slideDist, 0);
        else ctx.translate(0, slideDist);
        const doorFrame = d.horizontal ? 1 : 9;
        if (!this._drawPropFrame(ctx, doorFrame, 0, 0, TILE * 1.15, 0)) {
          if (!d.horizontal) ctx.rotate(Math.PI / 2);
          ctx.fillStyle = d.locked ? '#991b1b' : '#475569';
          ctx.fillRect(-TILE * 0.5 + 2, -5.5, TILE - 4, 11);
        }
        if (d.locked) {
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(-5, -4, 10, 8);
        } else if (d.hp < d.maxHp) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-10, -4);
          ctx.lineTo(2, 4);
          ctx.lineTo(12, -3);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Loot & Batteries
    for (const item of map.loot) {
      if (!item.collected) this._drawLootItem(ctx, item, state.time);
    }
    for (const bat of map.batteries) {
      if (bat.collected) continue;
      if (assets.itemsSheet) {
        ctx.save();
        ctx.translate(bat.x, bat.y);
        drawSheetFrame(ctx, assets.itemsSheet, 4, 128, 22);
        ctx.restore();
      } else {
        ctx.fillStyle = '#15803d';
        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = 1.4;
        ctx.fillRect(bat.x - 8, bat.y - 6, 16, 12);
        ctx.strokeRect(bat.x - 8, bat.y - 6, 16, 12);
        ctx.fillStyle = '#bbf7d0';
        ctx.fillRect(bat.x + 8, bat.y - 3, 3, 6);
      }
    }

    if (map.keycards) {
      for (const kc of map.keycards) {
        if (kc.collected) continue;
        const kPulse = 1 + Math.sin(state.time * 6) * 0.08;
        ctx.save();
        ctx.translate(kc.x, kc.y);
        ctx.scale(kPulse, kPulse);
        if (assets.itemsSheet) {
          drawSheetFrame(ctx, assets.itemsSheet, 5, 128, 24);
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(-8, -5, 16, 10);
        }
        ctx.restore();
      }
    }

    if (map.traps) {
      for (const tr of map.traps) {
        if (!tr.armed) continue;
        this._drawPropFrame(ctx, 11, tr.x, tr.y, 26, 0);
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.38 + Math.sin(state.time * 10 + tr.x) * 0.25})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 13, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (state.sensors) {
      for (const s of state.sensors) {
        this._drawPropFrame(ctx, 12, s.x, s.y, 24, 0);
        const pulse = (state.time * 2.2) % 1;
        ctx.strokeStyle = `rgba(34, 211, 238, ${(1 - pulse) * 0.55})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 10 + pulse * 48, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 2.5D Extruded Pixel-Art Biome Walls + Detailed Front Bulkhead Faces + Beveled Top Rim
    const wallTopCellW = wallTopImg ? Math.max(64, Math.floor(wallTopImg.width / 4)) : 64;
    const wallTopCellH = wallTopImg ? Math.max(64, Math.floor(wallTopImg.height / 4)) : 64;
    const wallFrontCellW = wallFrontImg ? Math.max(64, Math.floor(wallFrontImg.width / 4)) : 64;
    const wallFrontCellH = wallFrontImg ? wallFrontImg.height : 64;
    const wallFrontDrawH = 22;
    const prevWallSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        if (map.grid[ty][tx] === 1) {
          const x = tx * TILE;
          const y = ty * TILE;
          const hasFloorBelow = ty < gh - 1 && map.grid[ty + 1][tx] === 0;
          if (wallTopImg) {
            const sx = (tx % 4) * wallTopCellW;
            const sy = (ty % 4) * wallTopCellH;
            ctx.drawImage(wallTopImg, sx, sy, wallTopCellW, wallTopCellH, x, y, TILE, TILE);
            if (hasFloorBelow && wallFrontImg) {
              const fsx = (tx % 4) * wallFrontCellW;
              ctx.drawImage(wallFrontImg, fsx, 0, wallFrontCellW, wallFrontCellH, x, y + TILE - wallFrontDrawH, TILE, wallFrontDrawH);
              // Crisp architectural rim bevel where wall roof meets bulkhead face
              ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
              ctx.fillRect(x, y + TILE - wallFrontDrawH, TILE, 1.5);
            }
          } else if (procTex) {
            ctx.drawImage(procTex.wall, x, y);
            if (hasFloorBelow && procTex.wallFront) {
              ctx.drawImage(procTex.wallFront, x, y + TILE - 16);
            }
          }
        }
      }
    }
    ctx.imageSmoothingEnabled = prevWallSmooth;

    // Drifting Atmospheric Mist
    for (const mc of this.mistClouds) {
      const mx = (mc.x + state.time * mc.vx) % map.width;
      const mg = ctx.createRadialGradient(mx, mc.y, 10, mx, mc.y, mc.r);
      mg.addColorStop(0, `rgba(148, 163, 184, ${mc.a})`);
      mg.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, mc.y, mc.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flashlight Cone
    const envFlic = state.envBeamFlicker || 0;
    const flickerNoise =
      state.watcherFlicker > 0.15 && Math.random() < state.watcherFlicker * 0.45
        ? 0.25 + Math.random() * 0.5
        : envFlic > 0.1 && Math.random() < envFlic * 0.35
          ? 0.62 + Math.random() * 0.32
          : p.battery < 18 && Math.random() < 0.18
            ? 0.45
            : 1;

    const beamParams = getBeamParams(state);
    const beamActive = p.flashlightOn && !p.hidingLocker && p.battery > 0;
    const effectiveRange = beamParams.range * (0.75 + 0.25 * flickerNoise);
    const effectiveHalfAngle = beamParams.halfAngle;
    const pMoveSpd = Math.hypot(p.vx || 0, p.vy || 0);
    const beamSway = pMoveSpd > 12 && !p.crouching ? Math.sin(p.walkPhase) * (p.sprinting ? 0.026 : 0.014) : 0;
    const coneVerts = beamActive
      ? computeFlashlightCone(
          p.x,
          p.y,
          p.aimAngle + beamSway,
          effectiveHalfAngle,
          effectiveRange,
          activeSegs
        )
      : null;

    // 2.5D Y-Sorted Upright Actors & Props (Crates, Lockers, Breaker, Monsters, Player)
    const yDrawList = [];

    if (map.props) {
      for (const pr of map.props) {
        if (pr.kind === 'crate') {
          yDrawList.push({
            y: pr.y,
            draw: () => {
              if (!this._drawPropFrame(ctx, 3, pr.x, pr.y, 36, 0)) {
                ctx.fillStyle = '#44403c';
                ctx.fillRect(pr.x - 10, pr.y - 10, 20, 20);
              }
            },
          });
        }
      }
    }

    if (map.breaker) {
      const brk = map.breaker;
      yDrawList.push({
        y: brk.y,
        draw: () => {
          ctx.save();
          ctx.translate(brk.x, brk.y + 6);
          if (assets.propsSheet) {
            ctx.imageSmoothingEnabled = false;
            drawSheetCell(ctx, assets.propsSheet, 2, 0, 128, 38, 38, 0.5, 0.78);
          } else {
            ctx.fillStyle = brk.activated ? '#14532d' : '#7c2d12';
            ctx.fillRect(-10, -16, 20, 20);
          }
          ctx.fillStyle = brk.activated ? '#4ade80' : '#fbbf24';
          ctx.beginPath();
          ctx.arc(0, -14, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    }

    if (map.terminals) {
      for (const tm of map.terminals) {
        yDrawList.push({
          y: tm.y,
          draw: () => {
            ctx.save();
            ctx.translate(tm.x, tm.y + 6);
            if (assets.propsSheet) {
              ctx.imageSmoothingEnabled = false;
              drawSheetCell(ctx, assets.propsSheet, 10, 0, 128, 36, 36, 0.5, 0.78);
            } else {
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(-10, -16, 20, 20);
            }
            ctx.fillStyle = tm.used ? '#64748b' : '#38bdf8';
            ctx.beginPath();
            ctx.arc(0, -14, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          },
        });
      }
    }

    for (const l of map.lockers) {
      yDrawList.push({
        y: l.y,
        draw: () => {
          ctx.save();
          ctx.translate(l.x, l.y + 8);
          if (assets.propsSheet) {
            ctx.imageSmoothingEnabled = false;
            drawSheetCell(ctx, assets.propsSheet, 0, 0, 128, 42, 42, 0.5, 0.78);
          } else {
            ctx.fillStyle = p.hidingLocker === l ? '#0ea5e9' : '#334155';
            ctx.fillRect(-13, -22, 26, 30);
          }
          ctx.restore();
          if (p.hidingLocker === l) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.strokeRect(l.x - 14, l.y - 14, 28, 28);
          }
        },
      });
    }

    // Visibility-gated Monsters (includes Ceiling Light reveal + Watcher Gaze Cone)
    for (const m of state.monsters) {
      const dist = Math.hypot(m.x - p.x, m.y - p.y);
      const inCloseHalo = dist < 66 && hasLineOfSight(p.x, p.y, m.x, m.y, activeSegs);
      const inCone =
        beamActive &&
        pointInCone(
          m.x,
          m.y,
          p.x,
          p.y,
          p.aimAngle,
          effectiveHalfAngle,
          effectiveRange,
          activeSegs
        );
      const inFlare = state.flares.some(
        (f) =>
          Math.hypot(m.x - f.x, m.y - f.y) <= f.radius &&
          hasLineOfSight(f.x, f.y, m.x, m.y, activeSegs)
      );
      const underCeiling =
        map.ceilingLights &&
        map.ceilingLights.some(
          (cl) => cl.lit > 0.22 && Math.hypot(m.x - cl.x, m.y - cl.y) <= cl.r * 0.9
        );

      const visible = inCloseHalo || inCone || inFlare || underCeiling || m.pingTimer > 0;
      if (visible && m.type === 'watcher' && m.stunTimer <= 0) {
        // Draw Watcher's eerie raycast violet gaze cone
        const gazeVerts = computeFlashlightCone(m.x, m.y, m.angle, 0.58, 250, activeSegs);
        if (gazeVerts.length > 2) {
          ctx.save();
          const wg = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, 250);
          wg.addColorStop(0, 'rgba(192, 132, 252, 0.26)');
          wg.addColorStop(1, 'rgba(192, 132, 252, 0)');
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(gazeVerts[0].x, gazeVerts[0].y);
          for (let k = 1; k < gazeVerts.length; k++) ctx.lineTo(gazeVerts[k].x, gazeVerts[k].y);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      if (!visible) continue;
      yDrawList.push({
        y: m.y,
        draw: () => this._drawMonsterSprite(ctx, m, state.time),
      });
    }

    if (!p.hidingLocker) {
      yDrawList.push({
        y: p.y,
        draw: () => this._drawPlayerSprite(ctx, p, beamActive, state.time, state.suitId),
      });
    }

    yDrawList.sort((a, b) => a.y - b.y);
    for (let i = 0; i < yDrawList.length; i++) {
      yDrawList[i].draw();
    }

    // Animated PNG Flare Fire
    const fxFrame = Math.floor(state.time * 12) % 4;
    for (const f of state.flares) {
      if (assets.sheets.fx) {
        ctx.save();
        ctx.translate(f.x, f.y);
        drawSheetFrame(ctx, assets.sheets.fx, fxFrame, 128, 30);
        ctx.restore();
      } else {
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (state.smokes && state.smokes.length > 0) {
      for (const sm of state.smokes) {
        const sAlpha = Math.min(0.88, (sm.life / Math.max(1, sm.maxLife)) * 1.15);
        ctx.save();
        ctx.globalAlpha = sAlpha;
        const puffs = 5;
        for (let i = 0; i < puffs; i++) {
          const ang = (Math.PI * 2 * i) / puffs + state.time * 0.4;
          const dist = i === 0 ? 0 : sm.radius * 0.36;
          const px = sm.x + Math.cos(ang) * dist;
          const py = sm.y + Math.sin(ang) * dist;
          if (assets.sheets.fx) {
            ctx.save();
            ctx.translate(px, py);
            drawSheetFrame(ctx, assets.sheets.fx, 4 + ((i + Math.floor(state.time * 4)) % 4), 128, sm.radius * 1.15);
            ctx.restore();
          } else {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
            ctx.beginPath();
            ctx.arc(px, py, sm.radius * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // === 0.5x SOFT VOLUMETRIC DARKNESS MASK ===
    dctx.setTransform(this.darkScale, 0, 0, this.darkScale, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, this.viewW, this.viewH);
    dctx.fillStyle = 'rgba(2, 4, 7, 0.995)';
    dctx.fillRect(0, 0, this.viewW, this.viewH);

    dctx.save();
    dctx.scale(this.zoom, this.zoom);
    dctx.translate(ox, oy);
    dctx.globalCompositeOperation = 'destination-out';

    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        if (map.grid[ty][tx] === 0 && map.explored[ty * gw + tx]) {
          dctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
          dctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
        }
      }
    }

    if (map.ceilingLights && state.sectorConfig.contract?.id !== 'blackout') {
      for (const cl of map.ceilingLights) {
        if (!cl.lit || cl.lit <= 0) continue;
        const cg = dctx.createRadialGradient(cl.x, cl.y, 6, cl.x, cl.y, cl.r);
        cg.addColorStop(0, `rgba(0, 0, 0, ${cl.lit})`);
        cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dctx.fillStyle = cg;
        dctx.beginPath();
        dctx.arc(cl.x, cl.y, cl.r, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    const haloRad = p.hidingLocker ? 56 : 96;
    const haloGrad = dctx.createRadialGradient(p.x, p.y, 12, p.x, p.y, haloRad);
    haloGrad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
    haloGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.62)');
    haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dctx.fillStyle = haloGrad;
    dctx.beginPath();
    dctx.arc(p.x, p.y, haloRad, 0, Math.PI * 2);
    dctx.fill();

    for (const f of state.flares) {
      const fPulse = 0.9 + Math.sin(state.time * 18 + f.x) * 0.08;
      const fg = dctx.createRadialGradient(f.x, f.y, 10, f.x, f.y, f.radius * fPulse);
      fg.addColorStop(0, 'rgba(0, 0, 0, 0.95)');
      fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = fg;
      dctx.beginPath();
      dctx.arc(f.x, f.y, f.radius * fPulse, 0, Math.PI * 2);
      dctx.fill();
    }

    if (map.terminals) {
      for (const tm of map.terminals) {
        if (tm.used) continue;
        const tg = dctx.createRadialGradient(tm.x, tm.y, 4, tm.x, tm.y, 46);
        tg.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
        tg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dctx.fillStyle = tg;
        dctx.beginPath();
        dctx.arc(tm.x, tm.y, 46, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    if (coneVerts && coneVerts.length > 2) {
      const coneGrad = dctx.createRadialGradient(p.x, p.y, 12, p.x, p.y, effectiveRange);
      coneGrad.addColorStop(0, `rgba(0, 0, 0, ${0.99 * flickerNoise})`);
      coneGrad.addColorStop(0.68, `rgba(0, 0, 0, ${0.88 * flickerNoise})`);
      coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = coneGrad;
      dctx.beginPath();
      dctx.moveTo(coneVerts[0].x, coneVerts[0].y);
      for (let i = 1; i < coneVerts.length; i++) dctx.lineTo(coneVerts[i].x, coneVerts[i].y);
      dctx.closePath();
      dctx.fill();
    }
    dctx.restore();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.darkCanvas, 0, 0, this.viewW, this.viewH);

    // Volumetric Warm Cone + Dust Motes
    if (coneVerts && coneVerts.length > 2) {
      ctx.save();
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(ox, oy);
      ctx.beginPath();
      ctx.moveTo(coneVerts[0].x, coneVerts[0].y);
      for (let i = 1; i < coneVerts.length; i++) ctx.lineTo(coneVerts[i].x, coneVerts[i].y);
      ctx.closePath();
      ctx.clip();

      ctx.globalCompositeOperation = 'lighter';
      const tint = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, effectiveRange);
      if (beamParams.mode === 'high') {
        tint.addColorStop(0, `rgba(255, 250, 210, ${0.24 * flickerNoise})`);
        tint.addColorStop(0.6, `rgba(253, 224, 130, ${0.1 * flickerNoise})`);
        tint.addColorStop(1, 'rgba(253, 224, 130, 0)');
      } else if (beamParams.mode === 'stealth') {
        tint.addColorStop(0, `rgba(251, 191, 36, ${0.1 * flickerNoise})`);
        tint.addColorStop(0.55, `rgba(217, 119, 6, ${0.04 * flickerNoise})`);
        tint.addColorStop(1, 'rgba(217, 119, 6, 0)');
      } else {
        tint.addColorStop(0, `rgba(253, 224, 130, ${0.18 * flickerNoise})`);
        tint.addColorStop(0.55, `rgba(251, 191, 36, ${0.07 * flickerNoise})`);
        tint.addColorStop(1, 'rgba(253, 224, 130, 0)');
      }
      ctx.fillStyle = tint;
      ctx.fillRect(p.x - effectiveRange, p.y - effectiveRange, effectiveRange * 2, effectiveRange * 2);

      for (const m of this.dustMotes) {
        const mx = p.x + (((m.dx + state.time * m.vx) % 600 + 600) % 600) - 300;
        const my = p.y + (((m.dy + state.time * m.vy) % 600 + 600) % 600) - 300;
        ctx.fillStyle = `rgba(254, 243, 199, ${m.a * flickerNoise})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Colored Additive Lighting Pools (High / Med quality)
    if (this.quality !== 'low') {
      ctx.save();
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(ox, oy);
      ctx.globalCompositeOperation = 'lighter';
      for (const f of state.flares) {
        const fg = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, f.radius * 0.9);
        fg.addColorStop(0, 'rgba(251, 146, 60, 0.22)');
        fg.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      if (map.terminals) {
        for (const tm of map.terminals) {
          if (tm.used) continue;
          const tg = ctx.createRadialGradient(tm.x, tm.y, 4, tm.x, tm.y, 42);
          tg.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
          tg.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(tm.x, tm.y, 42, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (map.hazards) {
        for (const h of map.hazards) {
          if (h.type !== 'electric') continue;
          const eg = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.r * 1.45);
          eg.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
          eg.addColorStop(1, 'rgba(16, 185, 129, 0)');
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // === ABOVE-DARKNESS ELEMENTS ===
    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(ox, oy);

    // Eerie Monster Eye / Optic Glints Piercing the Shadows (with line-of-sight)
    for (const m of state.monsters) {
      if (m.disguised || m.stunTimer > 0) continue;
      const md = Math.hypot(m.x - p.x, m.y - p.y);
      if (md > 240 || !hasLineOfSight(p.x, p.y, m.x, m.y, activeSegs)) continue;
      const alpha = Math.min(0.9, (1 - md / 240) * (m.state === 'CHASE' ? 1.25 : 0.72));
      const glintCol =
        m.type === 'watcher'
          ? `rgba(216, 114, 255, ${alpha})`
          : m.type === 'lurker'
            ? `rgba(251, 191, 36, ${alpha})`
            : m.type === 'husk'
              ? `rgba(226, 232, 240, ${alpha * 0.55})`
              : `rgba(244, 63, 94, ${alpha})`;
      const gx = m.x + Math.cos(m.angle || 0) * 6;
      const gy = m.y - (m.type === 'warden' ? 24 : 16);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const eg = ctx.createRadialGradient(gx, gy, 1, gx, gy, m.type === 'warden' ? 16 : 11);
      eg.addColorStop(0, glintCol);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(gx, gy, m.type === 'warden' ? 16 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating World-Space Action & Loot Popups
    if (this.floatingTexts.length > 0) {
      ctx.save();
      ctx.font = '800 11px Consolas, monospace';
      ctx.textAlign = 'center';
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        ft.y -= 28 * dt;
        if (ft.life <= 0) {
          this.floatingTexts.splice(i, 1);
          continue;
        }
        const a = Math.min(1, (ft.life / ft.maxLife) * 1.6);
        ctx.globalAlpha = a;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4, 7, 12, 0.9)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }

    if (state.extraction.active) {
      const rot = state.time * 4.8;
      for (let s = 0; s < 2; s++) {
        const ang = rot + s * Math.PI;
        const beamPoly = computeFlashlightCone(lift.x, lift.y, ang, 0.36, 195, activeSegs);
        if (beamPoly.length > 2) {
          const ag = ctx.createRadialGradient(lift.x, lift.y, 8, lift.x, lift.y, 195);
          ag.addColorStop(0, 'rgba(239, 68, 68, 0.36)');
          ag.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.moveTo(beamPoly[0].x, beamPoly[0].y);
          for (let i = 1; i < beamPoly.length; i++) ctx.lineTo(beamPoly[i].x, beamPoly[i].y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    if (p.bagValue >= state.sectorConfig.quota || state.extraction.active) {
      const beaconAlpha = 0.25 + 0.25 * Math.sin(state.time * 5);
      ctx.strokeStyle = state.extraction.active
        ? `rgba(239, 68, 68, ${beaconAlpha + 0.3})`
        : `rgba(34, 197, 94, ${beaconAlpha + 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y, 24 + Math.sin(state.time * 4) * 5, 0, Math.PI * 2);
      ctx.stroke();

      const dx = lift.x - p.x;
      const dy = lift.y - p.y;
      if (Math.hypot(dx, dy) > 140) {
        const a = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(p.x + Math.cos(a) * 52, p.y + Math.sin(a) * 52);
        ctx.rotate(a);
        ctx.fillStyle = state.extraction.active ? '#ef4444' : '#4ade80';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Play-Store Interactive Tutorial 3D World Waypoint Chevrons & Target Diamond
    if (state.map.isTutorial && state.tutorialObj && typeof state.tutorialObj.targetX === 'number') {
      const tx = state.tutorialObj.targetX;
      const ty = state.tutorialObj.targetY;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      const pulse = 0.65 + 0.35 * Math.sin(state.time * 7);

      if (dist > 44) {
        const ang = Math.atan2(dy, dx);
        const step = 36;
        const offset = (state.time * 48) % step;
        const maxSteps = Math.min(12, Math.floor((dist - 28) / step));
        ctx.save();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i <= maxSteps; i++) {
          const d = 28 + i * step + offset;
          if (d >= dist - 22) continue;
          const fade = Math.min(1, (d - 24) / 36) * Math.min(1, (dist - 18 - d) / 42);
          ctx.globalAlpha = Math.max(0.18, fade * 0.85);
          const cx = p.x + Math.cos(ang) * d;
          const cy = p.y + Math.sin(ang) * d;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(-5, -6);
          ctx.lineTo(4, 0);
          ctx.lineTo(-5, 6);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      // Pulsing golden target beacon + floating diamond
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 + 0.45 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 18 + Math.sin(state.time * 6) * 5, 0, Math.PI * 2);
      ctx.stroke();

      const bobY = ty - 26 + Math.sin(state.time * 5.5) * 4;
      ctx.translate(tx, bobY);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 9);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

      // Living Facility FX: Flickering Electrical Conduit Sparks & Wet-Floor Flashlight Sheen
      if (this.quality !== 'low') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (map.breaker && !map.breaker.activated) {
          const sparkPhase = (state.time * 2.6) % 1;
          if (sparkPhase < 0.28) {
            for (let s = 0; s < 3; s++) {
              const ang = s * 2.2 + Math.floor(state.time * 2.6) * 1.7;
              const dist = sparkPhase * 42;
              const sx = map.breaker.x + Math.cos(ang) * dist;
              const sy = map.breaker.y + Math.sin(ang) * dist + sparkPhase * 18;
              ctx.fillStyle = `rgba(253, 224, 71, ${1 - sparkPhase / 0.28})`;
              ctx.beginPath();
              ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        if (map.hazards && beamActive) {
          for (const h of map.hazards) {
            if (h.type !== 'water' && h.type !== 'electric') continue;
            if (Math.hypot(h.x - p.x, h.y - p.y) > effectiveRange) continue;
            const sg = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, h.r * 0.9);
            sg.addColorStop(0, h.type === 'electric' ? 'rgba(52, 211, 153, 0.34)' : 'rgba(254, 243, 199, 0.22)');
            sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(h.x, h.y, h.r * 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Biome-Tinted Floating Ambient Embers / Spores
    if (this.quality !== 'low') {
      const biomeId = state.sectorConfig?.biome?.id || 'bunker';
      const sporeCol =
        biomeId === 'hospital'
          ? 'rgba(56, 189, 248, 0.28)'
          : biomeId === 'subway'
            ? 'rgba(129, 140, 248, 0.28)'
            : biomeId === 'reactor'
              ? 'rgba(52, 211, 153, 0.32)'
              : 'rgba(251, 191, 36, 0.24)';
      const spanW = this.viewW / this.zoom + 120;
      const spanH = this.viewH / this.zoom + 120;
      const baseX = this.camX - spanW * 0.5;
      const baseY = this.camY - spanH * 0.5;
      ctx.save();
      ctx.fillStyle = sporeCol;
      for (let i = 0; i < 18; i++) {
        const seedX = (i * 197.3 + state.time * (8 + (i % 4) * 3)) % spanW;
        const seedY = (i * 131.7 - state.time * (5 + (i % 3) * 2.5)) % spanH;
        const px = baseX + ((seedX + spanW) % spanW);
        const py = baseY + ((seedY + spanH) % spanH);
        const r = 1.1 + (i % 3) * 0.55;
        ctx.globalAlpha = 0.22 + 0.18 * Math.sin(state.time * 2.2 + i);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const r of state.ripples) {
      ctx.save();
      ctx.globalAlpha = r.alpha * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.source === 'alarm' ? 3 : 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const e of state.empRings) {
      ctx.save();
      ctx.globalAlpha = e.alpha;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const w of state.sonarWaves) {
      ctx.save();
      ctx.globalAlpha = w.alpha * 0.85;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const m of state.monsters) {
      if (m.pingTimer <= 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, m.pingTimer / 1.5);
      const col =
        m.type === 'warden'
          ? '#f43f5e'
          : m.type === 'stalker'
            ? '#ef4444'
            : m.type === 'husk'
              ? '#e2e8f0'
              : m.type === 'lurker'
                ? '#f59e0b'
                : '#c084fc';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '700 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(m.type.toUpperCase(), m.x, m.y - 22);
      ctx.restore();
    }

    for (const b of state.bolts) {
      const ang = Math.atan2(b.vy || 0, b.vx || 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x - Math.cos(ang) * 16, b.y - Math.sin(ang) * 16);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this._drawDiegeticPrompt(ctx, state);

    if (state.floaters) {
      ctx.font = '800 11px Consolas, monospace';
      ctx.textAlign = 'center';
      for (const fl of state.floaters) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, fl.life / fl.maxLife);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillText(fl.text, fl.x + 1, fl.y + 1);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }
    }

    ctx.restore();

    // === SCREEN-SPACE OVERLAYS ===
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (!this.grainPattern) {
      const grain = getFilmGrainCanvas();
      if (grain) this.grainPattern = ctx.createPattern(grain, 'repeat');
    }
    if (this.grainPattern) {
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    if (state.envEvent) {
      if (state.envEvent.kind === 'emergency_lights') {
        const emPulse = 0.05 + 0.04 * Math.sin(state.time * 5);
        ctx.fillStyle = `rgba(245, 158, 11, ${emPulse})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      } else if (state.envEvent.kind === 'breaker_interference' && Math.random() < 0.32) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.09)';
        const iy = Math.random() * this.viewH;
        ctx.fillRect(0, iy, this.viewW, 2 + Math.random() * 5);
      }
    }

    if (state.watcherFlicker > 0.2 && Math.random() < state.watcherFlicker * 0.6) {
      ctx.fillStyle = `rgba(192, 132, 252, ${0.14 * state.watcherFlicker})`;
      const gy = Math.random() * this.viewH;
      ctx.fillRect(0, gy, this.viewW, 3 + Math.random() * 8);
    }

    if (p.hidingLocker) {
      const slitGap = 64;
      for (let y = 0; y < this.viewH; y += slitGap) {
        ctx.fillStyle = 'rgba(2, 4, 8, 0.84)';
        ctx.fillRect(0, y, this.viewW, slitGap - 18);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.fillRect(0, y + slitGap - 20, this.viewW, 2);
      }
      const breathAlpha = 0.05 + 0.05 * Math.sin(state.time * 2.4);
      const bg = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.6,
        20,
        this.viewW * 0.5,
        this.viewH * 0.6,
        240
      );
      bg.addColorStop(0, `rgba(226, 232, 240, ${breathAlpha})`);
      bg.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    if (state.closestMonsterDist < 240) {
      const danger = Math.pow(1 - state.closestMonsterDist / 240, 1.4);
      const pulse = 0.65 + 0.35 * Math.sin(state.time * 10);
      const vGrad = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.28,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.max(this.viewW, this.viewH) * 0.72
      );
      vGrad.addColorStop(0, 'rgba(220, 38, 38, 0)');
      vGrad.addColorStop(1, `rgba(220, 38, 38, ${danger * 0.45 * pulse})`);
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    this._drawMinimap(ctx, state);

    // Off-screen directional threat chevrons (alerted Stalker / Watcher / door bash)
    if (state.threatPings && state.threatPings.length > 0) {
      const margin = 28;
      const cx = this.viewW * 0.5;
      const cy = this.viewH * 0.5;
      for (const tp of state.threatPings) {
        const sx = (tp.x - this.camX) * this.zoom;
        const sy = (tp.y - this.camY) * this.zoom;
        if (sx >= margin && sx <= this.viewW - margin && sy >= margin && sy <= this.viewH - margin) {
          continue;
        }
        const ang = Math.atan2(sy - cy, sx - cx);
        const ix = Math.max(margin, Math.min(this.viewW - margin, sx));
        const iy = Math.max(margin + 54, Math.min(this.viewH - margin, sy));
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, (tp.life / tp.maxLife) * 0.9);
        ctx.translate(ix, iy);
        ctx.rotate(ang);
        ctx.fillStyle = tp.color || '#ef4444';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -7);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.phase === 'DYING') {
      this._drawJumpscare(ctx, state);
    }

    if (this.showFps) {
      const fx = this.viewW - 76;
      const fy = Math.max(76, this.hudSafeTop - 10);
      ctx.save();
      ctx.font = '700 11px Consolas, monospace';
      ctx.fillStyle = 'rgba(6, 9, 14, 0.78)';
      ctx.fillRect(fx, fy, 66, 20);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.strokeRect(fx, fy, 66, 20);
      ctx.fillStyle = this.fpsSmooth >= 50 ? '#4ade80' : this.fpsSmooth >= 30 ? '#fbbf24' : '#ef4444';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(this.fpsSmooth)} FPS`, fx + 33, fy + 10);
      ctx.restore();
    }
  }
}
