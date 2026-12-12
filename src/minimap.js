import { GRID_H, GRID_W, TILE } from './map.js';
import {
  FOG_UNEXPLORED,
  FOG_VISIBLE,
  computeExplorationStats,
  ensureFogBuffers,
  getTileFogState,
  isFogFrontierTile,
} from './fogOfWar.js';
import { getActiveAnomalyModifiers } from './gameplayCraft.js';

export const MINIMAP_RADAR_RADIUS_TILES = 4.2;
export const MINIMAP_CHASE_RADIUS_TILES = 11.5;
export const MINIMAP_CRITICAL_RADIUS_TILES = 3.2;
export const MINIMAP_BOSS_RADIUS_TILES = 14;

const ACTIVE_THREAT_STATES = new Set(['chase', 'alert', 'bash', 'stalk', 'lunge', 'enraged']);

export function getMonsterBlipStyle(monster) {
  const type = monster?.type || 'stalker';
  const base =
    type === 'warden'
      ? { color: '#f43f5e', shape: 'boss', label: 'WARDEN', radiusScale: 1.45 }
      : type === 'stalker'
        ? { color: '#ef4444', shape: 'diamond', label: 'STALKER', radiusScale: 1.1 }
        : type === 'watcher'
          ? { color: '#c084fc', shape: 'triangle', label: 'WATCHER', radiusScale: 1.05 }
          : type === 'lurker'
            ? { color: '#f59e0b', shape: 'dot', label: 'LURKER', radiusScale: 0.95 }
            : type === 'husk'
              ? { color: '#e2e8f0', shape: 'square', label: 'HUSK', radiusScale: 1.0 }
              : { color: '#ef4444', shape: 'dot', label: 'HOSTILE', radiusScale: 1.0 };

  return {
    ...base,
    color: monster?.variantTint || base.color,
  };
}

export function collectMinimapMonsterBlips(monsters, player, options = {}) {
  if (!Array.isArray(monsters) || !player) return [];
  const radarRadius = Number.isFinite(options.radarRadiusTiles)
    ? options.radarRadiusTiles
    : MINIMAP_RADAR_RADIUS_TILES;
  const chaseRadius = Number.isFinite(options.chaseRadiusTiles)
    ? options.chaseRadiusTiles
    : MINIMAP_CHASE_RADIUS_TILES;
  const cctvActive = (options.cctvRevealTimer || 0) > 0;
  const radarJammed = Boolean(options.radarJammed);
  const ptx = player.x / TILE;
  const pty = player.y / TILE;
  const blips = [];

  for (const m of monsters) {
    if (!m || m.dead || m.removed) continue;
    const mtx = m.x / TILE;
    const mty = m.y / TILE;
    const dx = mtx - ptx;
    const dy = mty - pty;
    const distTiles = Math.hypot(dx, dy);
    const isBoss = m.type === 'warden';
    const isChasing = ACTIVE_THREAT_STATES.has(m.state);
    const hasSonarPing = (m.pingTimer || 0) > 0;
    const isDisguisedLurker = m.type === 'lurker' && m.state === 'disguised';
    const effectiveRadius = isDisguisedLurker ? Math.min(radarRadius, 2.0) : radarRadius;

    let source = null;
    if (!radarJammed && distTiles <= effectiveRadius) {
      source = isChasing ? 'chase' : 'proximity';
    } else if (!radarJammed && isChasing && distTiles <= chaseRadius) {
      source = 'chase';
    } else if (!radarJammed && isBoss && distTiles <= MINIMAP_BOSS_RADIUS_TILES) {
      source = isChasing ? 'chase' : 'boss';
    } else if (hasSonarPing) {
      source = 'sonar';
    } else if (cctvActive) {
      source = 'cctv';
    }

    if (!source) continue;

    const isNearby = source === 'proximity' || source === 'chase' || (source === 'boss' && distTiles <= radarRadius);
    let threat = 'remote';
    if (isChasing && distTiles <= chaseRadius) {
      threat = 'chase';
    } else if (distTiles <= MINIMAP_CRITICAL_RADIUS_TILES) {
      threat = 'critical';
    } else if (isNearby) {
      threat = 'near';
    }

    let alpha = 1;
    if (source === 'proximity' && distTiles > effectiveRadius * 0.72) {
      const fadeSpan = Math.max(0.5, effectiveRadius * 0.28);
      alpha = Math.max(0.45, 1 - ((distTiles - effectiveRadius * 0.72) / fadeSpan) * 0.55);
    } else if (source === 'sonar') {
      alpha = Math.max(0.35, Math.min(1, (m.pingTimer || 0) / 1.5));
    } else if (source === 'cctv') {
      alpha = 0.78;
    }

    let heading = null;
    if (Number.isFinite(m.vx) && Number.isFinite(m.vy) && Math.hypot(m.vx, m.vy) > 4) {
      heading = Math.atan2(m.vy, m.vx);
    } else if (Number.isFinite(m.angle)) {
      heading = m.angle;
    } else if (Number.isFinite(m.facing)) {
      heading = m.facing;
    }

    const style = getMonsterBlipStyle(m);
    blips.push({
      id: m.id ?? `${m.type}_${Math.round(mtx)}_${Math.round(mty)}`,
      type: m.type || 'stalker',
      tx: mtx,
      ty: mty,
      distTiles,
      source,
      threat,
      isNearby,
      isBoss,
      isChasing,
      alpha,
      heading,
      color: style.color,
      shape: style.shape,
      radiusScale: style.radiusScale,
    });
  }

  blips.sort((a, b) => b.distTiles - a.distTiles);
  return blips;
}

export function summarizeMinimapThreats(blips) {
  if (!Array.isArray(blips) || blips.length === 0) {
    return {
      nearbyCount: 0,
      totalTracked: 0,
      closestTiles: null,
      dangerLevel: 'clear',
      statusText: 'CLEAR',
    };
  }

  let nearbyCount = 0;
  let chasingCount = 0;
  let criticalCount = 0;
  let closestTiles = Infinity;

  for (const blip of blips) {
    if (blip.distTiles < closestTiles) closestTiles = blip.distTiles;
    if (blip.isNearby) nearbyCount++;
    if (blip.threat === 'chase') chasingCount++;
    if (blip.threat === 'critical') criticalCount++;
  }

  if (chasingCount > 0) {
    return {
      nearbyCount: Math.max(nearbyCount, chasingCount),
      totalTracked: blips.length,
      closestTiles,
      dangerLevel: 'chase',
      statusText: chasingCount > 1 ? `${chasingCount} HUNT` : 'HUNT',
    };
  }
  if (criticalCount > 0) {
    return {
      nearbyCount,
      totalTracked: blips.length,
      closestTiles,
      dangerLevel: 'critical',
      statusText: `${nearbyCount} CLOSE`,
    };
  }
  if (nearbyCount > 0) {
    return {
      nearbyCount,
      totalTracked: blips.length,
      closestTiles,
      dangerLevel: 'near',
      statusText: `${nearbyCount} NEAR`,
    };
  }
  return {
    nearbyCount: 0,
    totalTracked: blips.length,
    closestTiles,
    dangerLevel: 'ping',
    statusText: `${blips.length} PING`,
  };
}

export function computeMinimapTransform(map, player, width, height, zoomMode = 'sector') {
  const gw = map?.gridW || GRID_W;
  const gh = map?.gridH || GRID_H;
  const pad = 6;
  const innerW = Math.max(24, width - pad * 2);
  const innerH = Math.max(24, height - pad * 2);

  if (zoomMode === 'radar' && player) {
    const visibleSpanTiles = 20;
    const scale = Math.min(innerW, innerH) / visibleSpanTiles;
    const ptx = player.x / TILE;
    const pty = player.y / TILE;
    const halfTilesX = innerW / (2 * scale);
    const halfTilesY = innerH / (2 * scale);

    const centerTx =
      gw <= halfTilesX * 2
        ? gw * 0.5
        : Math.max(halfTilesX, Math.min(gw - halfTilesX, ptx));
    const centerTy =
      gh <= halfTilesY * 2
        ? gh * 0.5
        : Math.max(halfTilesY, Math.min(gh - halfTilesY, pty));

    const offsetX = width * 0.5 - centerTx * scale;
    const offsetY = height * 0.5 - centerTy * scale;
    return { gw, gh, scale, offsetX, offsetY, zoomMode: 'radar' };
  }

  const scale = Math.min(innerW / gw, innerH / gh);
  const mapW = gw * scale;
  const mapH = gh * scale;
  const offsetX = (width - mapW) * 0.5;
  const offsetY = (height - mapH) * 0.5;
  return { gw, gh, scale, offsetX, offsetY, zoomMode: 'sector' };
}

export function computeRadarSweepState(nowSec, width, height, dangerLevel = 'clear') {
  const safeT = Number.isFinite(nowSec) ? Math.max(0, nowSec) : 0;
  const safeW = Math.max(1, Number(width) || 156);
  const safeH = Math.max(1, Number(height) || 112);

  const isAlert = dangerLevel === 'chase' || dangerLevel === 'critical';
  const isNear = dangerLevel === 'near';
  const periodSec = isAlert ? 1.85 : isNear ? 2.35 : 2.9;
  const radialSpeed = isAlert ? 2.25 : isNear ? 1.8 : 1.45;

  const progress = (safeT % periodSec) / periodSec;
  const trailWidth = Math.max(20, Math.min(42, safeW * 0.25));
  const span = safeW + trailWidth * 0.45;
  const lineX = progress * span - trailWidth * 0.15;
  const radialAngle = ((safeT * radialSpeed) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);

  const palette = isAlert
    ? {
        rgb: '244, 63, 94',
        coreColor: '#fda4af',
        lineAlpha: 0.84,
        trailAlpha: 0.24,
      }
    : isNear
      ? {
          rgb: '245, 158, 11',
          coreColor: '#fde68a',
          lineAlpha: 0.78,
          trailAlpha: 0.2,
        }
      : {
          rgb: '56, 189, 248',
          coreColor: '#bae6fd',
          lineAlpha: 0.76,
          trailAlpha: 0.19,
        };

  return {
    progress,
    lineX,
    trailWidth,
    height: safeH,
    radialAngle,
    periodSec,
    palette,
  };
}

export function computeSweepBlipBoost(blipX, sweepX, trailWidth) {
  if (!Number.isFinite(blipX) || !Number.isFinite(sweepX) || !(trailWidth > 0)) return 0;
  const delta = sweepX - blipX;
  if (delta < 0 || delta > trailWidth) return 0;
  const norm = 1 - delta / trailWidth;
  return Math.max(0, Math.min(1, Math.pow(norm, 1.6)));
}

function drawBlipShape(ctx, shape, x, y, r) {
  ctx.beginPath();
  if (shape === 'diamond' || shape === 'boss') {
    ctx.moveTo(x, y - r * 1.25);
    ctx.lineTo(x + r * 1.15, y);
    ctx.lineTo(x, y + r * 1.25);
    ctx.lineTo(x - r * 1.15, y);
    ctx.closePath();
  } else if (shape === 'triangle') {
    ctx.moveTo(x, y - r * 1.25);
    ctx.lineTo(x + r * 1.15, y + r * 0.95);
    ctx.lineTo(x - r * 1.15, y + r * 0.95);
    ctx.closePath();
  } else if (shape === 'square') {
    ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
  } else {
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
}

function createFogShroudPattern(ctx) {
  if (typeof document === 'undefined' || !ctx) return null;
  const tile = document.createElement('canvas');
  tile.width = 8;
  tile.height = 8;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;
  // Deep tactical fog-of-war shroud with crisp diagonal reconnaissance hatch
  tctx.fillStyle = '#04070d';
  tctx.fillRect(0, 0, 8, 8);
  tctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
  tctx.lineWidth = 1;
  tctx.beginPath();
  tctx.moveTo(-2, 8);
  tctx.lineTo(8, -2);
  tctx.moveTo(2, 10);
  tctx.lineTo(10, 2);
  tctx.stroke();
  tctx.fillStyle = 'rgba(56, 189, 248, 0.055)';
  tctx.fillRect(2, 2, 1, 1);
  tctx.fillRect(6, 6, 1, 1);
  return ctx.createPattern(tile, 'repeat');
}

export function createMinimapOverlay({
  container,
  canvas,
  statusEl,
  exploredEl,
  zoomBtn,
  hideBtn,
  reopenBtn,
  onVisibilityChange,
  onUiTap,
}) {
  const ctx = canvas ? canvas.getContext('2d') : null;
  const fogPattern = createFogShroudPattern(ctx);
  let visible = true;
  let zoomMode = 'sector';
  let lastStatusText = '';
  let lastDangerLevel = '';
  let lastNearbyCount = -1;
  let lastExploredPct = -1;
  let lastStatsAt = -1;
  let cachedCssW = 0;
  let cachedCssH = 0;
  let cachedDpr = 1;

  function syncShellState() {
    if (container) {
      container.classList.toggle('minimap-collapsed', !visible);
      container.dataset.visible = visible ? 'true' : 'false';
      container.dataset.zoom = zoomMode;
    }
    if (zoomBtn) {
      zoomBtn.textContent = zoomMode === 'radar' ? '2×' : '1×';
      zoomBtn.setAttribute(
        'aria-label',
        zoomMode === 'radar' ? 'Switch minimap to full sector view' : 'Zoom minimap onto nearby area'
      );
      zoomBtn.setAttribute('aria-pressed', zoomMode === 'radar' ? 'true' : 'false');
    }
    if (reopenBtn) {
      reopenBtn.classList.toggle('hidden', visible);
    }
  }

  function setVisible(nextVisible, silent = false) {
    visible = Boolean(nextVisible);
    syncShellState();
    if (!silent && typeof onVisibilityChange === 'function') {
      onVisibilityChange(visible);
    }
  }

  function toggleVisible() {
    setVisible(!visible);
    return visible;
  }

  function toggleZoom() {
    zoomMode = zoomMode === 'sector' ? 'radar' : 'sector';
    syncShellState();
    if (typeof onUiTap === 'function') onUiTap(false);
    return zoomMode;
  }

  if (zoomBtn) {
    zoomBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleZoom();
    });
  }
  if (hideBtn) {
    hideBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof onUiTap === 'function') onUiTap(false);
      setVisible(false);
    });
  }
  if (reopenBtn) {
    reopenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof onUiTap === 'function') onUiTap(false);
      setVisible(true);
    });
  }
  if (canvas) {
    canvas.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleZoom();
    });
  }

  function ensureCanvasSize() {
    if (!canvas || !ctx) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(96, Math.round(rect.width || canvas.clientWidth || 156));
    const cssH = Math.max(72, Math.round(rect.height || canvas.clientHeight || 112));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cssW !== cachedCssW || cssH !== cachedCssH || dpr !== cachedDpr) {
      cachedCssW = cssW;
      cachedCssH = cssH;
      cachedDpr = dpr;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(cachedDpr, 0, 0, cachedDpr, 0, 0);
    return { width: cachedCssW, height: cachedCssH };
  }

  function render(state, nowSec = performance.now() / 1000) {
    if (!state || !state.map || !state.player) return;

    const blips = collectMinimapMonsterBlips(state.monsters, state.player, {
      cctvRevealTimer: state.cctvRevealTimer || 0,
      radarJammed: Boolean(state.radarJammed),
    });
    const summary = summarizeMinimapThreats(blips);
    const displayStatus =
      state.radarJammed && summary.dangerLevel === 'clear' ? 'JAMMED' : summary.statusText;

    if (container) {
      if (summary.nearbyCount !== lastNearbyCount) {
        container.dataset.nearbyCount = String(summary.nearbyCount);
        lastNearbyCount = summary.nearbyCount;
      }
      if (summary.dangerLevel !== lastDangerLevel) {
        container.dataset.threatLevel = summary.dangerLevel;
        lastDangerLevel = summary.dangerLevel;
      }
    }
    if (statusEl && displayStatus !== lastStatusText) {
      statusEl.textContent = displayStatus;
      lastStatusText = displayStatus;
    }

    // Update sector exploration percentage readout (throttled lightly to ~6Hz)
    if (nowSec - lastStatsAt >= 0.16 || lastExploredPct < 0) {
      lastStatsAt = nowSec;
      const fogStats = computeExplorationStats(state.map);
      if (fogStats.exploredPct !== lastExploredPct) {
        lastExploredPct = fogStats.exploredPct;
        if (container) {
          container.dataset.exploredPct = String(lastExploredPct);
        }
        if (exploredEl) {
          exploredEl.textContent = `MAP ${lastExploredPct}%`;
        }
      }
    }

    if (!visible || !ctx) return;
    const dims = ensureCanvasSize();
    if (!dims) return;

    const { width, height } = dims;
    const map = state.map;
    const player = state.player;
    ensureFogBuffers(map);
    const xf = computeMinimapTransform(map, player, width, height, zoomMode);
    const { gw, gh, scale, offsetX, offsetY } = xf;
    const toX = (tx) => offsetX + tx * scale;
    const toY = (ty) => offsetY + ty * scale;

    ctx.clearRect(0, 0, width, height);

    // Subtle tactical instrument backing & faint coordinate grid
    ctx.fillStyle = '#060a10';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    const gridStep = Math.max(14, scale * 4);
    ctx.beginPath();
    for (let gx = (offsetX % gridStep + gridStep) % gridStep; gx < width; gx += gridStep) {
      const px = Math.round(gx) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let gy = (offsetY % gridStep + gridStep) % gridStep; gy < height; gy += gridStep) {
      const py = Math.round(gy) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // 1. Explored Corridors, Walls (Active Vision vs. Explored Memory) & Unexplored Fog-of-War Shroud
    const cellDraw = Math.max(1.5, scale + 0.4);
    const explored = map.explored;
    const grid = map.grid;

    for (let ty = 0; ty < gh; ty++) {
      const py = offsetY + ty * scale;
      if (py + scale < 0 || py > height) continue;
      const rowOffset = ty * gw;
      for (let tx = 0; tx < gw; tx++) {
        const px = offsetX + tx * scale;
        if (px + scale < 0 || px > width) continue;
        const fogState = getTileFogState(map, tx, ty);

        if (fogState === FOG_UNEXPLORED) {
          // Unexplored Fog-of-War Shroud Layer
          ctx.fillStyle = fogPattern || '#04070d';
          ctx.fillRect(px, py, cellDraw, cellDraw);
          if (isFogFrontierTile(map, tx, ty)) {
            // Soft tactical mist edge where discovered corridors meet uncharted fog
            ctx.fillStyle = 'rgba(56, 189, 248, 0.13)';
            ctx.fillRect(px, py, cellDraw, cellDraw);
            ctx.fillStyle = 'rgba(2, 6, 12, 0.52)';
            ctx.fillRect(px + 0.5, py + 0.5, Math.max(0.5, cellDraw - 1), Math.max(0.5, cellDraw - 1));
          }
          continue;
        }

        const isActive = fogState === FOG_VISIBLE;
        if (grid[ty][tx] === 0) {
          // Walkable corridor / room floor: brighter steel-cyan in live view, dimmed slate in memory
          ctx.fillStyle = isActive ? 'rgba(148, 206, 245, 0.58)' : 'rgba(92, 122, 156, 0.36)';
          ctx.fillRect(px, py, cellDraw, cellDraw);
        } else {
          // Structural wall bordering explored corridors
          ctx.fillStyle = isActive ? 'rgba(20, 32, 52, 0.98)' : 'rgba(13, 21, 36, 0.95)';
          ctx.fillRect(px, py, cellDraw, cellDraw);
          const touchesFloor =
            (tx > 0 && grid[ty][tx - 1] === 0 && explored[rowOffset + tx - 1]) ||
            (tx + 1 < gw && grid[ty][tx + 1] === 0 && explored[rowOffset + tx + 1]) ||
            (ty > 0 && grid[ty - 1][tx] === 0 && explored[rowOffset - gw + tx]) ||
            (ty + 1 < gh && grid[ty + 1][tx] === 0 && explored[rowOffset + gw + tx]);
          if (touchesFloor) {
            ctx.fillStyle = isActive ? 'rgba(186, 230, 253, 0.56)' : 'rgba(148, 178, 210, 0.30)';
            ctx.fillRect(px, py, cellDraw, Math.max(1, scale * 0.3));
          }
        }
      }
    }

    // Explored Bulkhead Doors along corridors
    if (Array.isArray(map.doors)) {
      for (const door of map.doors) {
        if (!explored[door.ty * gw + door.tx]) continue;
        const dx = toX(door.tx + 0.5);
        const dy = toY(door.ty + 0.5);
        if (dx < -4 || dx > width + 4 || dy < -4 || dy > height + 4) continue;
        ctx.fillStyle = door.open ? 'rgba(56, 189, 248, 0.72)' : 'rgba(245, 158, 11, 0.82)';
        const ds = Math.max(2, scale * 0.72);
        ctx.fillRect(dx - ds * 0.5, dy - ds * 0.5, ds, ds);
      }
    }

    // Subtle sector blueprint boundary frame around the fogged facility perimeter
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(
      Math.round(offsetX) + 0.5,
      Math.round(offsetY) + 0.5,
      Math.max(4, Math.round(gw * scale) - 1),
      Math.max(4, Math.round(gh * scale) - 1)
    );
    ctx.restore();

    // Extraction Lift
    if (map.lift) {
      const lx = toX(map.lift.tx - 1);
      const ly = toY(map.lift.ty - 1);
      const lw = scale * 3;
      const pulse = 0.72 + Math.sin(nowSec * 5.2) * 0.28;
      ctx.fillStyle = state.extraction?.active
        ? `rgba(239, 68, 68, ${pulse})`
        : 'rgba(34, 197, 94, 0.88)';
      ctx.fillRect(lx, ly, lw, lw);
      ctx.strokeStyle = state.extraction?.active ? '#fecaca' : '#bbf7d0';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, ly + 0.5, Math.max(2, lw - 1), Math.max(2, lw - 1));
    }

    // Power Breaker
    if (map.breaker && !map.breaker.activated && explored[map.breaker.ty * gw + map.breaker.tx]) {
      ctx.fillStyle = '#f59e0b';
      const bs = Math.max(3, scale * 1.15);
      ctx.fillRect(toX(map.breaker.tx + 0.5) - bs * 0.5, toY(map.breaker.ty + 0.5) - bs * 0.5, bs, bs);
    }

    // Facility Objective Nodes
    if (map.objectiveNodes) {
      for (const node of map.objectiveNodes) {
        if (node.completed) continue;
        const nx = toX(node.tx + 0.5);
        const ny = toY(node.ty + 0.5);
        ctx.fillStyle = node.accent || '#38bdf8';
        ctx.beginPath();
        ctx.arc(nx, ny, Math.max(2.2, scale * 0.58), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Boss Containment Pylons
    if (map.bossPylons) {
      for (const pylon of map.bossPylons) {
        if (pylon.discharged) continue;
        const px = toX(pylon.tx + 0.5);
        const py = toY(pylon.ty + 0.5);
        ctx.fillStyle = pylon.armed ? '#38bdf8' : '#fbbf24';
        ctx.fillRect(px - 2.2, py - 2.2, 4.4, 4.4);
      }
    }

    // CCTV / Explored Lore Documents & Loot
    if (map.documents) {
      ctx.fillStyle = '#38bdf8';
      for (const doc of map.documents) {
        if (doc.collected) continue;
        if ((state.cctvRevealTimer || 0) > 0 || explored[doc.ty * gw + doc.tx]) {
          ctx.fillRect(toX(doc.tx + 0.5) - 1.5, toY(doc.ty + 0.5) - 1.5, 3, 3);
        }
      }
    }
    const sonarScanActive = (state.sonarRevealTimer || 0) > 0;
    const sonarRangePx = player.sonarRange || 680;
    const cctvActive = (state.cctvRevealTimer || 0) > 0;

    if (cctvActive || sonarScanActive) {
      const scanAlpha = cctvActive ? 0.85 : Math.min(0.9, (state.sonarRevealTimer || 0) / 1.8);
      ctx.fillStyle = `rgba(251, 191, 36, ${scanAlpha.toFixed(2)})`;
      for (const item of map.loot || []) {
        if (item.collected || item.inSecretRoom) continue;
        if (!cctvActive && Math.hypot(item.x - player.x, item.y - player.y) > sonarRangePx) continue;
        ctx.fillRect(toX(item.x / TILE) - 1.2, toY(item.y / TILE) - 1.2, 2.4, 2.4);
      }
      ctx.fillStyle = `rgba(56, 189, 248, ${scanAlpha.toFixed(2)})`;
      for (const kc of map.keycards || []) {
        if (kc.collected) continue;
        if (!cctvActive && Math.hypot(kc.x - player.x, kc.y - player.y) > sonarRangePx) continue;
        ctx.fillRect(toX(kc.x / TILE) - 1.6, toY(kc.y / TILE) - 1.6, 3.2, 3.2);
      }
      if (sonarScanActive && Array.isArray(map.traps)) {
        ctx.fillStyle = `rgba(249, 115, 22, ${scanAlpha.toFixed(2)})`;
        for (const trap of map.traps) {
          if (trap.disarmed) continue;
          if (Math.hypot(trap.x - player.x, trap.y - player.y) > sonarRangePx) continue;
          ctx.fillRect(toX(trap.x / TILE) - 1.3, toY(trap.y / TILE) - 1.3, 2.6, 2.6);
        }
      }
    }

    // Active Expanding Sonar Pulse Rings on Minimap
    if (Array.isArray(state.sonarWaves) && state.sonarWaves.length > 0) {
      ctx.save();
      for (const wave of state.sonarWaves) {
        const wx = toX(wave.x / TILE);
        const wy = toY(wave.y / TILE);
        const wr = (wave.radius / TILE) * scale;
        const wAlpha = Math.max(0, Math.min(0.9, (1 - wave.radius / Math.max(1, wave.maxRadius)) * 0.95));
        ctx.strokeStyle = `rgba(56, 189, 248, ${wAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wx, wy, wr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player coordinates & Live Proximity Radar Ring + Radial Sweep Arm
    const plX = toX(player.x / TILE);
    const plY = toY(player.y / TILE);
    const radarPx = MINIMAP_RADAR_RADIUS_TILES * scale;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sweep = computeRadarSweepState(
      reducedMotion ? 0.65 : nowSec,
      width,
      height,
      summary.dangerLevel
    );
    const sweepRgb = sweep.palette.rgb;

    ctx.save();
    ctx.strokeStyle =
      summary.dangerLevel === 'chase' || summary.dangerLevel === 'critical'
        ? 'rgba(239, 68, 68, 0.36)'
        : summary.dangerLevel === 'near'
          ? 'rgba(245, 158, 11, 0.30)'
          : 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(plX, plY, radarPx, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Player's live flashlight FOV wedge on radar for instant corridor orientation
    if (player && !player.hidingLocker) {
      const aim = Number.isFinite(player.visualAngle) ? player.visualAngle : (player.aimAngle || 0);
      const fovLen = Math.max(12, radarPx * (player.flashlightOn ? 1.08 : 0.45));
      const fovHalf = player.flashlightOn ? 0.48 : 0.34;
      const fovGrad = ctx.createRadialGradient(plX, plY, 2, plX, plY, fovLen);
      fovGrad.addColorStop(0, player.flashlightOn ? 'rgba(254, 240, 138, 0.32)' : 'rgba(148, 163, 184, 0.16)');
      fovGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = fovGrad;
      ctx.beginPath();
      ctx.moveTo(plX, plY);
      ctx.arc(plX, plY, fovLen, aim - fovHalf, aim + fovHalf);
      ctx.closePath();
      ctx.fill();
    }

    // Active Decoy Bolt lure beacons on radar
    if (Array.isArray(state.lureBeacons) && state.lureBeacons.length > 0) {
      for (const lb of state.lureBeacons) {
        const lbx = toX(lb.x / TILE);
        const lby = toY(lb.y / TILE);
        const frac = Math.max(0, Math.min(1, lb.life / Math.max(0.1, lb.maxLife)));
        ctx.strokeStyle = `rgba(56, 189, 248, ${(frac * 0.92).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(lbx, lby, 2.5 + (1 - frac) * 7.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Vault Override Mid-Shift Anomaly golden cache beacon
    const anomMods = getActiveAnomalyModifiers(state.envEvent);
    if (anomMods.vaultMarker) {
      const vx = toX(anomMods.vaultMarker.x / TILE);
      const vy = toY(anomMods.vaultMarker.y / TILE);
      const vp = 0.5 + 0.5 * Math.sin(nowSec * 7.5);
      ctx.strokeStyle = `rgba(251, 191, 36, ${(0.55 + vp * 0.45).toFixed(2)})`;
      ctx.fillStyle = '#fde047';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(vx, vy, 3.2 + vp * 3.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillRect(vx - 1.8, vy - 1.8, 3.6, 3.6);
    }

    // Tapered radial phosphor trail + crisp rotating radar arm inside proximity ring
    const sweepAngle = sweep.radialAngle;
    const trailSteps = 3;
    const trailArc = 0.62;
    for (let s = 0; s < trailSteps; s++) {
      const a0 = sweepAngle - trailArc * ((s + 1) / trailSteps);
      const a1 = sweepAngle - trailArc * (s / trailSteps);
      const alpha = (0.11 * (trailSteps - s)) / trailSteps;
      ctx.fillStyle = `rgba(${sweepRgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(plX, plY);
      ctx.arc(plX, plY, radarPx, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    const armTipX = plX + Math.cos(sweepAngle) * radarPx;
    const armTipY = plY + Math.sin(sweepAngle) * radarPx;
    ctx.strokeStyle = `rgba(${sweepRgb}, 0.52)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(plX, plY);
    ctx.lineTo(armTipX, armTipY);
    ctx.stroke();
    ctx.restore();

    // Full-Canvas Tactical Sweeping Radar Scanline + Phosphor Trail
    ctx.save();
    const trailLeft = sweep.lineX - sweep.trailWidth;
    const scanGrad = ctx.createLinearGradient(trailLeft, 0, sweep.lineX, 0);
    scanGrad.addColorStop(0, `rgba(${sweepRgb}, 0)`);
    scanGrad.addColorStop(0.55, `rgba(${sweepRgb}, ${(sweep.palette.trailAlpha * 0.38).toFixed(3)})`);
    scanGrad.addColorStop(0.92, `rgba(${sweepRgb}, ${sweep.palette.trailAlpha.toFixed(3)})`);
    scanGrad.addColorStop(1, `rgba(${sweepRgb}, ${(sweep.palette.trailAlpha * 1.45).toFixed(3)})`);
    ctx.fillStyle = scanGrad;
    ctx.fillRect(trailLeft, 0, sweep.trailWidth, height);

    if (sweep.lineX >= -2 && sweep.lineX <= width + 2) {
      const lx = Math.round(sweep.lineX) + 0.5;
      // Soft halo behind leading scan line
      ctx.strokeStyle = `rgba(${sweepRgb}, 0.28)`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, height);
      ctx.stroke();

      // Razor-sharp tactical leading sweep line
      ctx.strokeStyle = `rgba(${sweepRgb}, ${sweep.palette.lineAlpha.toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, height);
      ctx.stroke();

      // Top & bottom optical calibration pips tracking along the scan head
      ctx.fillStyle = sweep.palette.coreColor;
      ctx.fillRect(lx - 1.5, 0, 3, 2.5);
      ctx.fillRect(lx - 1.5, height - 2.5, 3, 2.5);
    }
    ctx.restore();

    // Real-Time Nearby & Tracked Monster Blips
    for (const blip of blips) {
      const bx = toX(blip.tx);
      const by = toY(blip.ty);
      if (bx < -8 || bx > width + 8 || by < -8 || by > height + 8) continue;

      const baseR = Math.max(2.6, Math.min(4.8, scale * 0.72)) * blip.radiusScale;
      const sweepBoost = computeSweepBlipBoost(bx, sweep.lineX, sweep.trailWidth * 1.15);
      ctx.save();
      ctx.globalAlpha = Math.min(1, blip.alpha + sweepBoost * 0.25);

      // Momentary radar lock echo when the sweeping scanline crosses a hostile blip
      if (sweepBoost > 0.08) {
        ctx.strokeStyle = `rgba(${sweepRgb}, ${(sweepBoost * 0.85).toFixed(3)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(bx, by, baseR + 1.4 + (1 - sweepBoost) * 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Pulsing danger halo for close, chasing, or boss monsters
      if (blip.threat === 'chase' || blip.threat === 'critical' || blip.isBoss) {
        const pulseSpeed = blip.threat === 'chase' ? 7.5 : 4.5;
        const ringWave = (nowSec * pulseSpeed * 0.25) % 1;
        ctx.strokeStyle = blip.color;
        ctx.globalAlpha = blip.alpha * (1 - ringWave) * 0.85;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(bx, by, baseR + 1.5 + ringWave * 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = Math.min(1, blip.alpha + sweepBoost * 0.25);
      }

      // Heading indicator for moving nearby monsters
      if (blip.heading !== null && blip.isNearby) {
        ctx.strokeStyle = blip.color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(blip.heading) * (baseR + 3.2), by + Math.sin(blip.heading) * (baseR + 3.2));
        ctx.stroke();
      }

      // Blip core shape
      drawBlipShape(ctx, blip.shape, bx, by, baseR);
      if (blip.source === 'sonar' && !blip.isNearby) {
        ctx.strokeStyle = blip.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        ctx.fillStyle = blip.color;
        ctx.fill();
        ctx.strokeStyle = '#05070a';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Player Flashlight Facing Wedge
    const aim = Number.isFinite(player.aimAngle) ? player.aimAngle : 0;
    const coneLen = Math.max(12, Math.min(24, scale * 3.8));
    const halfCone = 0.42;
    ctx.save();
    ctx.fillStyle = player.flashlightOn
      ? 'rgba(253, 224, 71, 0.24)'
      : 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(plX, plY);
    ctx.arc(plX, plY, coneLen, aim - halfCone, aim + halfCone);
    ctx.closePath();
    ctx.fill();

    // Player High-Contrast Directional Chevron Marker
    ctx.translate(plX, plY);
    ctx.rotate(aim);
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#05070a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(5.2, 0);
    ctx.lineTo(-3.6, -3.4);
    ctx.lineTo(-2.0, 0);
    ctx.lineTo(-3.6, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  syncShellState();

  return {
    render,
    setVisible,
    toggleVisible,
    toggleZoom,
    isVisible: () => visible,
    getZoomMode: () => zoomMode,
  };
}
