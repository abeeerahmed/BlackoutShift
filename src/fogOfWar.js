// Tactical Minimap Fog-of-War & Corridor Exploration Logic
import { GRID_H, GRID_W, TILE } from './map.js';
import { hasLineOfSight, pointInCone } from './raycast.js';

export const FOG_UNEXPLORED = 0;
export const FOG_EXPLORED = 1;
export const FOG_VISIBLE = 2;

export const DEFAULT_WALK_REVEAL_RADIUS_TILES = 2.35;

export function ensureFogBuffers(map) {
  if (!map) return { gw: GRID_W, gh: GRID_H, explored: null, visible: null };
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  const total = gw * gh;
  if (!map.explored || map.explored.length !== total) {
    map.explored = new Uint8Array(total);
  }
  if (!map.visible || map.visible.length !== total) {
    map.visible = new Uint8Array(total);
  }
  return { gw, gh, explored: map.explored, visible: map.visible };
}

function hasGridLineOfSight(grid, gw, gh, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist / (TILE * 0.35)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = x0 + dx * t;
    const sy = y0 + dy * t;
    const tx = Math.floor(sx / TILE);
    const ty = Math.floor(sy / TILE);
    if (tx < 0 || ty < 0 || tx >= gw || ty >= gh) return false;
    if (grid[ty]?.[tx] !== 0) return false;
  }
  return true;
}

function canSeePoint(map, gw, gh, px, py, cx, cy, activeSegs) {
  if (Array.isArray(activeSegs) && activeSegs.length > 0) {
    return hasLineOfSight(px, py, cx, cy, activeSegs);
  }
  return hasGridLineOfSight(map.grid, gw, gh, px, py, cx, cy);
}

export function revealAdjacentWalls(map, tx, ty, markVisible = true) {
  const { gw, gh, explored, visible } = ensureFogBuffers(map);
  if (!explored || !map.grid) return 0;
  let newlyRevealed = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ny = ty + dy;
    if (ny < 0 || ny >= gh) continue;
    const row = map.grid[ny];
    if (!row) continue;
    const rowOff = ny * gw;
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = tx + dx;
      if (nx < 0 || nx >= gw) continue;
      if (row[nx] !== 0) {
        const nIdx = rowOff + nx;
        if (!explored[nIdx]) {
          explored[nIdx] = 1;
          newlyRevealed++;
        }
        if (markVisible && visible) {
          visible[nIdx] = 1;
        }
      }
    }
  }
  return newlyRevealed;
}

export function revealFogOfWar(map, player, options = {}) {
  if (!map || !map.grid || !player) {
    return { newlyRevealed: 0, visibleCount: 0 };
  }
  const { gw, gh, explored, visible } = ensureFogBuffers(map);
  visible.fill(0);

  const ptx = Math.floor(player.x / TILE);
  const pty = Math.floor(player.y / TILE);
  const walkRadiusTiles = Number.isFinite(options.walkRadiusTiles)
    ? Math.max(1.2, options.walkRadiusTiles)
    : DEFAULT_WALK_REVEAL_RADIUS_TILES;
  const walkRadiusPx = walkRadiusTiles * TILE;
  const flashlightOn = options.flashlightOn !== undefined ? Boolean(options.flashlightOn) : Boolean(player.flashlightOn);
  const beamRange = Number.isFinite(options.beamRange) ? options.beamRange : 280;
  const beamHalfAngle = Number.isFinite(options.beamHalfAngle) ? options.beamHalfAngle : 0.48;
  const activeSegs = options.activeSegs || null;
  const hasSegs = Array.isArray(activeSegs) && activeSegs.length > 0;

  const rad = flashlightOn
    ? Math.max(Math.ceil(walkRadiusTiles) + 1, Math.ceil(beamRange / TILE) + 1)
    : Math.ceil(walkRadiusTiles) + 1;

  let newlyRevealed = 0;
  let visibleCount = 0;

  for (let dy = -rad; dy <= rad; dy++) {
    const ty = pty + dy;
    if (ty < 0 || ty >= gh) continue;
    const row = map.grid[ty];
    if (!row) continue;
    const rowOff = ty * gw;

    for (let dx = -rad; dx <= rad; dx++) {
      const tx = ptx + dx;
      if (tx < 0 || tx >= gw) continue;
      if (dx * dx + dy * dy > rad * rad + 1) continue;
      if (row[tx] !== 0) continue; // Only ray-check floor tiles; bordering walls reveal automatically

      const cx = (tx + 0.5) * TILE;
      const cy = (ty + 0.5) * TILE;
      const dist = Math.hypot(cx - player.x, cy - player.y);

      let isSeen = false;
      if (dist <= TILE * 0.9) {
        isSeen = true;
      } else if (dist <= walkRadiusPx) {
        isSeen = canSeePoint(map, gw, gh, player.x, player.y, cx, cy, activeSegs);
      } else if (flashlightOn && dist <= beamRange) {
        if (hasSegs) {
          isSeen = pointInCone(
            cx,
            cy,
            player.x,
            player.y,
            player.aimAngle || 0,
            beamHalfAngle + 0.14,
            beamRange,
            activeSegs
          );
        } else {
          // Grid fallback when wall segments aren't supplied
          const ang = Math.atan2(cy - player.y, cx - player.x);
          let diff = ((ang - (player.aimAngle || 0) + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= beamHalfAngle + 0.14) {
            isSeen = hasGridLineOfSight(map.grid, gw, gh, player.x, player.y, cx, cy);
          }
        }
      }

      if (!isSeen) continue;

      const idx = rowOff + tx;
      if (!explored[idx]) {
        explored[idx] = 1;
        newlyRevealed++;
      }
      visible[idx] = 1;
      visibleCount++;
      newlyRevealed += revealAdjacentWalls(map, tx, ty, true);
    }
  }

  return { newlyRevealed, visibleCount };
}

export function getTileFogState(map, tx, ty) {
  if (!map || !map.explored) return FOG_UNEXPLORED;
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  if (tx < 0 || ty < 0 || tx >= gw || ty >= gh) return FOG_UNEXPLORED;
  const idx = ty * gw + tx;
  if (!map.explored[idx]) return FOG_UNEXPLORED;
  if (map.visible && map.visible[idx]) return FOG_VISIBLE;
  return FOG_EXPLORED;
}

export function isFogFrontierTile(map, tx, ty) {
  if (!map || !map.explored) return false;
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  if (tx < 0 || ty < 0 || tx >= gw || ty >= gh) return false;
  const idx = ty * gw + tx;
  if (map.explored[idx]) return false;

  if (tx > 0 && map.explored[idx - 1]) return true;
  if (tx + 1 < gw && map.explored[idx + 1]) return true;
  if (ty > 0 && map.explored[idx - gw]) return true;
  if (ty + 1 < gh && map.explored[idx + gw]) return true;
  return false;
}

export function computeExplorationStats(map) {
  if (!map || !map.grid) {
    return { exploredWalkable: 0, totalWalkable: 0, exploredPct: 0 };
  }
  const { gw, gh, explored } = ensureFogBuffers(map);
  let totalWalkable = 0;
  let exploredWalkable = 0;

  for (let ty = 0; ty < gh; ty++) {
    const row = map.grid[ty];
    if (!row) continue;
    const rowOff = ty * gw;
    for (let tx = 0; tx < gw; tx++) {
      if (row[tx] === 0) {
        totalWalkable++;
        if (explored[rowOff + tx]) exploredWalkable++;
      }
    }
  }

  const exploredPct =
    totalWalkable > 0 ? Math.min(100, Math.round((exploredWalkable / totalWalkable) * 100)) : 0;

  return {
    exploredWalkable,
    totalWalkable,
    exploredPct,
  };
}
