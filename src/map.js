import { randInt } from './rng.js';
import { getBiomeForSector } from './upgrades.js';
import { pickFacilityObjective } from './facilityObjectives.js';
import { pickHiddenDocuments, pickRareRelic } from './secretsEncounters.js';

export const GRID_W = 28;
export const GRID_H = 22;
export const TILE = 48;

const ROOM_ARCHETYPES = [
  { archetype: 'turbine', names: ['GENERATOR HALL', 'TURBINE ROOM', 'REACTOR WING'], minW: 5, maxW: 7, minH: 4, maxH: 5 },
  { archetype: 'storage', names: ['CRYO STORAGE', 'SUB-DEPOT', 'SUPPLY BAY'], minW: 4, maxW: 5, minH: 4, maxH: 5 },
  { archetype: 'security', names: ['SECURITY POST', 'WATCH STATION'], minW: 4, maxW: 5, minH: 4, maxH: 4 },
  { archetype: 'biolab', names: ['BIO LAB', 'MED QUARANTINE'], minW: 4, maxW: 6, minH: 4, maxH: 5 },
  { archetype: 'maintenance', names: ['MAINTENANCE BAY', 'COOLANT VAULT'], minW: 4, maxW: 6, minH: 4, maxH: 5 },
  { archetype: 'hazard', names: ['CONTAINMENT HALL', 'BREACH CORRIDOR'], minW: 5, maxW: 6, minH: 4, maxH: 5 },
];

const LOOT_TIERS = [
  { name: 'Data Drive', rarity: 'common', value: 45, weight: 0.06, color: '#38bdf8', radius: 9 },
  { name: 'Encrypted Ledger', rarity: 'common', value: 70, weight: 0.09, color: '#22d3ee', radius: 10 },
  { name: 'Fusion Cell', rarity: 'uncommon', value: 95, weight: 0.14, color: '#f59e0b', radius: 11 },
  { name: 'Bio-Sample Canister', rarity: 'uncommon', value: 130, weight: 0.17, color: '#34d399', radius: 11 },
  { name: 'Reactor Core', rarity: 'rare', value: 165, weight: 0.24, color: '#fb7185', radius: 13 },
  { name: 'Relic Fragment', rarity: 'epic', value: 195, weight: 0.22, color: '#c084fc', radius: 13 },
];

export const LOOT_RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export function getLootRarity(item) {
  if (!item || typeof item !== 'object') return 'common';
  if (typeof item.rarity === 'string' && LOOT_RARITY_ORDER.includes(item.rarity)) {
    return item.rarity;
  }
  if (item.name === 'Relic Core') return 'legendary';
  if (item.name === 'Prototype Core' || item.name === 'Relic Fragment') return 'epic';
  if (item.name === 'Reactor Core') return 'rare';
  if (item.name === 'Fusion Cell' || item.name === 'Bio-Sample Canister') return 'uncommon';
  if (item.name === 'Data Drive' || item.name === 'Encrypted Ledger') return 'common';
  const val = Number(item.value) || 0;
  if (val >= 260) return 'legendary';
  if (val >= 195) return 'epic';
  if (val >= 145) return 'rare';
  if (val >= 85) return 'uncommon';
  return 'common';
}

export function isWall(map, tx, ty) {
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  if (tx < 0 || ty < 0 || tx >= gw || ty >= gh) return true;
  return map.grid[ty][tx] === 1;
}

function carveRect(grid, x, y, w, h, gw, gh) {
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      if (tx > 0 && ty > 0 && tx < gw - 1 && ty < gh - 1) {
        grid[ty][tx] = 0;
      }
    }
  }
}

function carveCorridor(grid, x1, y1, x2, y2, gw, gh, width = 2) {
  let cx = x1;
  let cy = y1;
  const stepX = x2 >= x1 ? 1 : -1;
  while (cx !== x2) {
    carveRect(grid, Math.min(cx, cx + width - 1), cy, width, width, gw, gh);
    cx += stepX;
  }
  const stepY = y2 >= y1 ? 1 : -1;
  while (cy !== y2) {
    carveRect(grid, cx, Math.min(cy, cy + width - 1), width, width, gw, gh);
    cy += stepY;
  }
  carveRect(grid, cx, cy, width, width, gw, gh);
}

function computeDistances(grid, startTx, startTy, gw, gh, blockedSet = null) {
  const dist = new Int32Array(gw * gh).fill(-1);
  const queue = [startTx, startTy];
  dist[startTy * gw + startTx] = 0;
  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (head < queue.length) {
    const cx = queue[head++];
    const cy = queue[head++];
    const cd = dist[cy * gw + cx];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx <= 0 || ny <= 0 || nx >= gw - 1 || ny >= gh - 1) continue;
      if (grid[ny][nx] !== 0) continue;
      const k = ny * gw + nx;
      if (blockedSet && blockedSet.has(k)) continue;
      if (dist[k] !== -1) continue;
      dist[k] = cd + 1;
      queue.push(nx, ny);
    }
  }
  return dist;
}

function buildMergedSegments(grid, gw, gh) {
  const segments = [];

  for (let ty = 0; ty < gh; ty++) {
    let runStart = -1;
    for (let tx = 0; tx < gw; tx++) {
      const isW = grid[ty][tx] === 1;
      const topExposed = isW && ty > 0 && grid[ty - 1][tx] === 0;
      if (topExposed) {
        if (runStart === -1) runStart = tx;
      } else if (runStart !== -1) {
        segments.push({ x1: runStart * TILE, y1: ty * TILE, x2: tx * TILE, y2: ty * TILE });
        runStart = -1;
      }
    }
    if (runStart !== -1) {
      segments.push({ x1: runStart * TILE, y1: ty * TILE, x2: gw * TILE, y2: ty * TILE });
    }

    runStart = -1;
    for (let tx = 0; tx < gw; tx++) {
      const isW = grid[ty][tx] === 1;
      const botExposed = isW && ty < gh - 1 && grid[ty + 1][tx] === 0;
      if (botExposed) {
        if (runStart === -1) runStart = tx;
      } else if (runStart !== -1) {
        segments.push({
          x1: runStart * TILE,
          y1: (ty + 1) * TILE,
          x2: tx * TILE,
          y2: (ty + 1) * TILE,
        });
        runStart = -1;
      }
    }
    if (runStart !== -1) {
      segments.push({
        x1: runStart * TILE,
        y1: (ty + 1) * TILE,
        x2: gw * TILE,
        y2: (ty + 1) * TILE,
      });
    }
  }

  for (let tx = 0; tx < gw; tx++) {
    let runStart = -1;
    for (let ty = 0; ty < gh; ty++) {
      const isW = grid[ty][tx] === 1;
      const leftExposed = isW && tx > 0 && grid[ty][tx - 1] === 0;
      if (leftExposed) {
        if (runStart === -1) runStart = ty;
      } else if (runStart !== -1) {
        segments.push({ x1: tx * TILE, y1: runStart * TILE, x2: tx * TILE, y2: ty * TILE });
        runStart = -1;
      }
    }
    if (runStart !== -1) {
      segments.push({ x1: tx * TILE, y1: runStart * TILE, x2: tx * TILE, y2: gh * TILE });
    }

    runStart = -1;
    for (let ty = 0; ty < gh; ty++) {
      const isW = grid[ty][tx] === 1;
      const rightExposed = isW && tx < gw - 1 && grid[ty][tx + 1] === 0;
      if (rightExposed) {
        if (runStart === -1) runStart = ty;
      } else if (runStart !== -1) {
        segments.push({
          x1: (tx + 1) * TILE,
          y1: runStart * TILE,
          x2: (tx + 1) * TILE,
          y2: ty * TILE,
        });
        runStart = -1;
      }
    }
    if (runStart !== -1) {
      segments.push({
        x1: (tx + 1) * TILE,
        y1: runStart * TILE,
        x2: (tx + 1) * TILE,
        y2: gh * TILE,
      });
    }
  }

  return segments;
}

function makeDoor(id, tx, ty, horizontal, locked = false) {
  const x = (tx + 0.5) * TILE;
  const y = (ty + 0.5) * TILE;
  const seg = horizontal
    ? { x1: tx * TILE, y1: y, x2: (tx + 1) * TILE, y2: y }
    : { x1: x, y1: ty * TILE, x2: x, y2: (ty + 1) * TILE };
  return {
    id,
    tx,
    ty,
    x,
    y,
    horizontal,
    open: false,
    openAnim: 0,
    hp: locked ? 99 : 3,
    maxHp: locked ? 99 : 3,
    broken: false,
    locked,
    seg,
  };
}

export function invalidateSegments(map) {
  map.segmentsDirty = true;
}

export function rebuildWallSegments(map) {
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  map.segments = buildMergedSegments(map.grid, gw, gh);
  map.revision = (map.revision || 0) + 1;
  invalidateSegments(map);
}

export function getActiveSegments(map) {
  if (!map.doors || map.doors.length === 0) return map.segments;
  if (!map.segmentsDirty && map.cachedSegments) return map.cachedSegments;
  const segs = map.segments.slice();
  for (let i = 0; i < map.doors.length; i++) {
    const d = map.doors[i];
    if (!d.open && !d.broken) {
      segs.push(d.seg);
    }
  }
  map.cachedSegments = segs;
  map.segmentsDirty = false;
  return segs;
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function getTotalMonsterCount(sectorConfig) {
  if (!sectorConfig) return 0;
  return (
    (sectorConfig.stalkers || 0) +
    (sectorConfig.watchers || 0) +
    (sectorConfig.husks || 0) +
    (sectorConfig.lurkers || 0) +
    (sectorConfig.wardens || 0)
  );
}

function selectUniqueMonsterSpawns({
  grid,
  walkableTiles,
  stdDist,
  doors,
  liftRoom,
  occupied,
  totalMonsters,
  wardensCount,
  gw,
  gh,
  rng,
}) {
  if (totalMonsters <= 0) return [];
  const doorKeys = new Set((doors || []).map((d) => d.ty * gw + d.tx));
  const isInsideLiftRoom = (tx, ty) =>
    tx >= liftRoom.x &&
    tx < liftRoom.x + liftRoom.w &&
    ty >= liftRoom.y &&
    ty < liftRoom.y + liftRoom.h;

  const isEligible = (t, minPathDist, minEuclid) => {
    const k = t.ty * gw + t.tx;
    if (grid[t.ty][t.tx] !== 0) return false;
    if (doorKeys.has(k)) return false;
    if (occupied.has(k)) return false;
    if (stdDist[k] === -1) return false;
    if (isInsideLiftRoom(t.tx, t.ty)) return false;
    if (t.d < minPathDist) return false;
    return Math.hypot(t.tx - liftRoom.cx, t.ty - liftRoom.cy) >= minEuclid;
  };

  const countOpenNeighbors = (tx, ty) => {
    let n = 0;
    if (ty > 1 && grid[ty - 1][tx] === 0) n++;
    if (ty < gh - 2 && grid[ty + 1][tx] === 0) n++;
    if (tx > 1 && grid[ty][tx - 1] === 0) n++;
    if (tx < gw - 2 && grid[ty][tx + 1] === 0) n++;
    return n;
  };

  const primaryPool = shuffleInPlace(
    walkableTiles.filter((t) => isEligible(t, 12, 7.5)),
    rng
  );
  const secondaryPool = shuffleInPlace(
    walkableTiles.filter((t) => !isEligible(t, 12, 7.5) && isEligible(t, 8, 5.5)),
    rng
  );
  const emergencyPool = shuffleInPlace(
    walkableTiles.filter((t) => !isEligible(t, 8, 5.5) && isEligible(t, 5, 4.5)),
    rng
  );

  const selected = [];
  const usedKeys = new Set();

  const tryPickFromPool = (pool, minSpacing, preferOpen = false, isBossSpawn = false) => {
    for (let i = 0; i < pool.length; i++) {
      const t = pool[i];
      const k = t.ty * gw + t.tx;
      if (usedKeys.has(k)) continue;
      if (preferOpen && countOpenNeighbors(t.tx, t.ty) < 3) continue;
      let tooClose = false;
      for (let j = 0; j < selected.length; j++) {
        if (Math.hypot(selected[j].tx - t.tx, selected[j].ty - t.ty) < minSpacing) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      usedKeys.add(k);
      occupied.add(k);
      selected.push({
        x: (t.tx + 0.5) * TILE,
        y: (t.ty + 0.5) * TILE,
        tx: t.tx,
        ty: t.ty,
        isBossSpawn,
      });
      return true;
    }
    return false;
  };

  // Reserve deep, open spawn tiles first for Boss Wardens
  if (wardensCount > 0) {
    const deepPrimary = primaryPool
      .slice()
      .sort((a, b) => b.d - a.d);
    const deepSecondary = secondaryPool
      .slice()
      .sort((a, b) => b.d - a.d);
    for (let w = 0; w < wardensCount; w++) {
      const placed =
        tryPickFromPool(deepPrimary, 6, true, true) ||
        tryPickFromPool(deepPrimary, 4, false, true) ||
        tryPickFromPool(deepSecondary, 4, false, true) ||
        tryPickFromPool(emergencyPool, 2, false, true);
      if (!placed) break;
    }
  }

  // Assign remaining monsters with progressive spacing relaxation (never duplicating a tile)
  const spacingTiers = [5.5, 4.0, 3.0, 2.0, 1.0];
  const pools = [primaryPool, secondaryPool, emergencyPool];
  for (const minSpacing of spacingTiers) {
    for (const pool of pools) {
      while (selected.length < totalMonsters) {
        if (!tryPickFromPool(pool, minSpacing, false, false)) break;
      }
      if (selected.length >= totalMonsters) break;
    }
    if (selected.length >= totalMonsters) break;
  }

  return selected;
}

export function validateGeneratedMap(map, sectorConfig) {
  const errors = [];
  if (!map || !map.grid || !map.playerStart || !map.lift) {
    return { valid: false, errors: ['Missing required map structures'], stats: {} };
  }

  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  const startTx = Math.floor(map.playerStart.x / TILE);
  const startTy = Math.floor(map.playerStart.y / TILE);
  const doorKeys = new Set((map.doors || []).map((d) => d.ty * gw + d.tx));

  if (isWall(map, startTx, startTy)) {
    errors.push(`Player start (${startTx},${startTy}) is inside a wall`);
  }
  if (doorKeys.has(startTy * gw + startTx)) {
    errors.push(`Player start (${startTx},${startTy}) overlaps a door`);
  }

  const fullDist = computeDistances(map.grid, startTx, startTy, gw, gh, null);
  const lockedDoorKeys = new Set(
    (map.doors || []).filter((d) => d.locked && !d.open && !d.broken).map((d) => d.ty * gw + d.tx)
  );
  const stdDist = computeDistances(
    map.grid,
    startTx,
    startTy,
    gw,
    gh,
    lockedDoorKeys.size > 0 ? lockedDoorKeys : null
  );

  // Lift & console accessibility
  const liftTx = map.lift.tx ?? Math.floor(map.lift.x / TILE);
  const liftTy = map.lift.ty ?? Math.floor(map.lift.y / TILE);
  const conTx = Math.floor(map.lift.consoleX / TILE);
  const conTy = Math.floor(map.lift.consoleY / TILE);
  if (isWall(map, liftTx, liftTy) || stdDist[liftTy * gw + liftTx] === -1) {
    errors.push('Extraction lift bay is unreachable');
  }
  if (isWall(map, conTx, conTy) || stdDist[conTy * gw + conTx] === -1) {
    errors.push('Extraction lift console is unreachable');
  }

  // Room connectivity
  for (const r of map.rooms || []) {
    if (isWall(map, r.cx, r.cy) || fullDist[r.cy * gw + r.cx] === -1) {
      errors.push(`Room ${r.id} (${r.name}) center is unreachable`);
    }
  }

  // Door placement & locked-door progression
  for (const d of map.doors || []) {
    if (isWall(map, d.tx, d.ty)) {
      errors.push(`Door ${d.id} placed inside a wall at (${d.tx},${d.ty})`);
    }
    if (fullDist[d.ty * gw + d.tx] === -1) {
      errors.push(`Door ${d.id} at (${d.tx},${d.ty}) is unreachable`);
    }
  }

  if (lockedDoorKeys.size > 0) {
    const breakerReachable =
      map.breaker &&
      !isWall(map, map.breaker.tx, map.breaker.ty) &&
      stdDist[map.breaker.ty * gw + map.breaker.tx] !== -1;
    const keycardReachable = (map.keycards || []).some(
      (kc) => !isWall(map, kc.tx, kc.ty) && stdDist[kc.ty * gw + kc.tx] !== -1
    );
    if (!breakerReachable && !keycardReachable) {
      errors.push('Locked vault has no reachable breaker or keycard outside the vault');
    }
  }

  // Loot accessibility & quota fairness
  let reachableStdLootValue = 0;
  for (const item of map.loot || []) {
    if (item.inSecretRoom) continue;
    const itx = item.tx ?? Math.floor(item.x / TILE);
    const ity = item.ty ?? Math.floor(item.y / TILE);
    if (isWall(map, itx, ity) || fullDist[ity * gw + itx] === -1) {
      errors.push(`Loot item ${item.id} (${item.name}) is unreachable at (${itx},${ity})`);
    } else if (stdDist[ity * gw + itx] !== -1) {
      reachableStdLootValue += item.value || 0;
    }
  }
  const quota = sectorConfig?.quota || 0;
  if (quota > 0 && reachableStdLootValue < quota) {
    errors.push(
      `Reachable non-vault loot ($${reachableStdLootValue}) is below sector quota ($${quota})`
    );
  }

  // Monster spawn uniqueness, safety, and capacity (including Wardens)
  const expectedMonsters = getTotalMonsterCount(sectorConfig);
  const spawns = map.monsterSpawns || [];
  const minPlayerTileDist = map.isTutorial ? 4 : 4.5;
  const seenSpawnKeys = new Set();
  for (let i = 0; i < spawns.length; i++) {
    const ms = spawns[i];
    const tx = ms.tx ?? Math.floor(ms.x / TILE);
    const ty = ms.ty ?? Math.floor(ms.y / TILE);
    const k = ty * gw + tx;
    if (seenSpawnKeys.has(k)) {
      errors.push(`Duplicate monster spawn position at (${tx},${ty})`);
    }
    seenSpawnKeys.add(k);
    if (isWall(map, tx, ty)) {
      errors.push(`Monster spawn ${i} is inside a wall at (${tx},${ty})`);
    }
    if (doorKeys.has(k)) {
      errors.push(`Monster spawn ${i} overlaps a door at (${tx},${ty})`);
    }
    if (stdDist[k] === -1) {
      errors.push(`Monster spawn ${i} at (${tx},${ty}) is inaccessible from player area`);
    }
    if (Math.hypot(tx - startTx, ty - startTy) < minPlayerTileDist) {
      errors.push(`Monster spawn ${i} at (${tx},${ty}) is too close to player start`);
    }
  }
  const expectedWardens = sectorConfig?.wardens || 0;
  const bossSpawnCount = spawns.filter((s) => s.isBossSpawn).length;
  if (expectedWardens > 0 && bossSpawnCount < expectedWardens) {
    errors.push(
      `Insufficient boss spawns for Wardens: got ${bossSpawnCount}, need ${expectedWardens}`
    );
  }
  if (spawns.length < expectedMonsters) {
    errors.push(
      `Insufficient monster spawns: got ${spawns.length}, need ${expectedMonsters} (including Wardens)`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    stats: {
      reachableStdLootValue,
      quota,
      uniqueMonsterSpawns: seenSpawnKeys.size,
      expectedMonsters,
      bossSpawnCount,
    },
  };
}

function attachFacilityFeatures({
  grid,
  gw,
  gh,
  walkableTiles,
  stdDist,
  doors,
  occupied,
  loot,
  batteries,
  liftRoom,
  sectorConfig,
  rng,
}) {
  const sectorNum = sectorConfig?.sector || 0;
  const doorKeys = new Set((doors || []).map((d) => d.ty * gw + d.tx));
  const isInsideLiftRoom = (tx, ty) =>
    tx >= liftRoom.x &&
    tx < liftRoom.x + liftRoom.w &&
    ty >= liftRoom.y &&
    ty < liftRoom.y + liftRoom.h;

  const eligibleTiles = walkableTiles.filter((t) => {
    const k = t.ty * gw + t.tx;
    return (
      stdDist[k] !== -1 &&
      !doorKeys.has(k) &&
      !occupied.has(k) &&
      !isInsideLiftRoom(t.tx, t.ty)
    );
  });

  // 1. Randomized Facility Objective + Interactive Nodes
  const facilityObjective = sectorNum > 0 ? pickFacilityObjective(sectorNum, rng) : null;
  const objectiveNodes = [];
  if (facilityObjective) {
    const farPool = shuffleInPlace(
      eligibleTiles.filter((t) => t.d >= 8),
      rng
    );
    const midPool = shuffleInPlace(
      eligibleTiles.filter((t) => t.d >= 4 && t.d < 8),
      rng
    );
    const pools = [farPool, midPool];
    for (const pool of pools) {
      for (const t of pool) {
        if (objectiveNodes.length >= facilityObjective.targetCount) break;
        const k = t.ty * gw + t.tx;
        if (occupied.has(k)) continue;
        if (objectiveNodes.some((n) => Math.hypot(n.tx - t.tx, n.ty - t.ty) < 5)) continue;
        occupied.add(k);
        objectiveNodes.push({
          id: objectiveNodes.length + 1,
          tx: t.tx,
          ty: t.ty,
          x: (t.tx + 0.5) * TILE,
          y: (t.ty + 0.5) * TILE,
          kind: facilityObjective.nodeKind,
          accent: facilityObjective.accent,
          completed: false,
        });
      }
      if (objectiveNodes.length >= facilityObjective.targetCount) break;
    }
    if (objectiveNodes.length < facilityObjective.targetCount) {
      facilityObjective.targetCount = Math.max(1, objectiveNodes.length);
    }
  }

  // 2. Hidden Lore Documents (1 on S01, 2 on S02+)
  const documents = [];
  if (sectorNum > 0) {
    const docCount = sectorNum >= 2 ? 2 : 1;
    const chosenDocs = pickHiddenDocuments(docCount, rng, sectorConfig?.collectedDocuments || {});
    const docPool = shuffleInPlace(
      eligibleTiles.filter((t) => t.d >= 5 && !occupied.has(t.ty * gw + t.tx)),
      rng
    );
    for (let i = 0; i < chosenDocs.length; i++) {
      const doc = chosenDocs[i];
      const pick = docPool.find((t) => {
        const k = t.ty * gw + t.tx;
        if (occupied.has(k)) return false;
        return !documents.some((d) => Math.hypot(d.tx - t.tx, d.ty - t.ty) < 5);
      });
      if (!pick) break;
      occupied.add(pick.ty * gw + pick.tx);
      documents.push({
        id: doc.id,
        code: doc.code,
        title: doc.title,
        cashBonus: doc.cashBonus,
        excerpt: doc.excerpt,
        tx: pick.tx,
        ty: pick.ty,
        x: (pick.tx + 0.5) * TILE,
        y: (pick.ty + 0.5) * TILE,
        collected: false,
      });
    }
  }

  // 3. Boss Containment Overload Pylons (on Boss Sectors S04, S08, etc.)
  const bossPylons = [];
  if (sectorConfig?.isBossSector) {
    const countOpen = (tx, ty) => {
      let n = 0;
      if (ty > 1 && grid[ty - 1][tx] === 0) n++;
      if (ty < gh - 2 && grid[ty + 1][tx] === 0) n++;
      if (tx > 1 && grid[ty][tx - 1] === 0) n++;
      if (tx < gw - 2 && grid[ty][tx + 1] === 0) n++;
      return n;
    };
    const pylonPool = shuffleInPlace(
      eligibleTiles.filter((t) => t.d >= 5 && !occupied.has(t.ty * gw + t.tx)),
      rng
    ).sort((a, b) => countOpen(b.tx, b.ty) - countOpen(a.tx, a.ty));

    for (const minDist of [6, 4, 2]) {
      for (const t of pylonPool) {
        if (bossPylons.length >= 3) break;
        const k = t.ty * gw + t.tx;
        if (occupied.has(k)) continue;
        if (bossPylons.some((p) => Math.hypot(p.tx - t.tx, p.ty - t.ty) < minDist)) continue;
        occupied.add(k);
        bossPylons.push({
          id: bossPylons.length + 1,
          tx: t.tx,
          ty: t.ty,
          x: (t.tx + 0.5) * TILE,
          y: (t.ty + 0.5) * TILE,
          armed: false,
          discharged: false,
          radius: 138,
        });
      }
      if (bossPylons.length >= 3) break;
    }
  }

  // 4. Secret Room Alcove behind a breacheable Cracked Panel Wall
  const secretWalls = [];
  if (sectorNum > 0) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const isSurroundedExcept = (cx, cy, ex, ey) => {
      if (cx < 1 || cy < 1 || cx >= gw - 1 || cy >= gh - 1) return false;
      if (grid[cy][cx] !== 1) return false;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx === ex && ny === ey) continue;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) return false;
        if (grid[ny][nx] !== 1) return false;
      }
      return true;
    };

    const secretCandidates = [];
    for (let wy = 2; wy < gh - 2; wy++) {
      for (let wx = 2; wx < gw - 2; wx++) {
        if (grid[wy][wx] !== 1) continue;
        for (const [dx, dy] of dirs) {
          const entryTx = wx - dx;
          const entryTy = wy - dy;
          const alcoveTx = wx + dx;
          const alcoveTy = wy + dy;
          if (entryTx <= 0 || entryTy <= 0 || entryTx >= gw - 1 || entryTy >= gh - 1) continue;
          if (grid[entryTy][entryTx] !== 0) continue;
          const entryKey = entryTy * gw + entryTx;
          if (stdDist[entryKey] < 5 || doorKeys.has(entryKey) || isInsideLiftRoom(entryTx, entryTy)) continue;
          if (!isSurroundedExcept(alcoveTx, alcoveTy, wx, wy)) continue;
          // Ensure wall itself doesn't touch another open corridor laterally
          const perpX = -dy;
          const perpY = dx;
          if (grid[wy + perpY][wx + perpX] !== 1 || grid[wy - perpY][wx - perpX] !== 1) continue;
          secretCandidates.push({ wx, wy, dx, dy, entryTx, entryTy, alcoveTx, alcoveTy });
        }
      }
    }

    if (secretCandidates.length > 0) {
      shuffleInPlace(secretCandidates, rng);
      const picked = secretCandidates[0];
      const alcoveTiles = [{ tx: picked.alcoveTx, ty: picked.alcoveTy, d: stdDist[picked.entryTy * gw + picked.entryTx] + 2 }];
      grid[picked.alcoveTy][picked.alcoveTx] = 0;

      // Try extending to a 2-tile alcove if solid wall continues cleanly
      const extTx = picked.alcoveTx + picked.dx;
      const extTy = picked.alcoveTy + picked.dy;
      if (isSurroundedExcept(extTx, extTy, picked.alcoveTx, picked.alcoveTy)) {
        grid[extTy][extTx] = 0;
        alcoveTiles.push({ tx: extTx, ty: extTy, d: alcoveTiles[0].d + 1 });
      }

      const relic = pickRareRelic(sectorNum, rng);
      const relicTile = alcoveTiles[0];
      loot.push({
        id: loot.length + 1,
        x: (relicTile.tx + 0.5) * TILE,
        y: (relicTile.ty + 0.5) * TILE,
        tx: relicTile.tx,
        ty: relicTile.ty,
        collected: false,
        inSecretRoom: true,
        isRareRelic: true,
        relicId: relic.id,
        name: relic.name,
        rarity: 'legendary',
        value: relic.value,
        weight: relic.weight,
        color: relic.color,
        radius: 13,
      });

      if (alcoveTiles.length > 1) {
        const batTile = alcoveTiles[1];
        batteries.push({
          id: batteries.length + 1,
          x: (batTile.tx + 0.5) * TILE,
          y: (batTile.ty + 0.5) * TILE,
          collected: false,
        });
      }

      secretWalls.push({
        id: 1,
        tx: picked.wx,
        ty: picked.wy,
        x: (picked.wx + 0.5) * TILE,
        y: (picked.wy + 0.5) * TILE,
        entryTx: picked.entryTx,
        entryTy: picked.entryTy,
        horizontal: picked.dy !== 0,
        alcoveTiles,
        breached: false,
        relicId: relic.id,
      });
    }
  }

  return {
    facilityObjective,
    objectiveNodes,
    documents,
    bossPylons,
    secretWalls,
  };
}

function buildMapOnce(sectorConfig, rng = Math.random) {
  const gw = Math.max(GRID_W, Math.min(40, Math.floor(Number(sectorConfig?.gridW) || GRID_W)));
  const gh = Math.max(GRID_H, Math.min(32, Math.floor(Number(sectorConfig?.gridH) || GRID_H)));
  const areaRatio = (gw * gh) / (GRID_W * GRID_H);
  const grid = Array.from({ length: gh }, () => Array(gw).fill(1));
  const rooms = [];
  const biome = sectorConfig.biome || getBiomeForSector(sectorConfig.sector);

  const liftCorners = [
    { x: 2, y: 2, consoleDx: 1, consoleDy: 1 },
    { x: gw - 7, y: 2, consoleDx: 3, consoleDy: 1 },
    { x: 2, y: gh - 7, consoleDx: 1, consoleDy: 3 },
    { x: gw - 7, y: gh - 7, consoleDx: 3, consoleDy: 3 },
  ];
  const corner = liftCorners[randInt(rng, 0, liftCorners.length - 1)];

  const liftRoom = {
    id: 0,
    name: 'LIFT BAY',
    archetype: 'lift',
    x: corner.x,
    y: corner.y,
    w: 5,
    h: 5,
    cx: corner.x + 2,
    cy: corner.y + 2,
    consoleTx: corner.x + corner.consoleDx,
    consoleTy: corner.y + corner.consoleDy,
  };
  rooms.push(liftRoom);
  carveRect(grid, liftRoom.x, liftRoom.y, liftRoom.w, liftRoom.h, gw, gh);

  const roomMin = Math.max(8, Math.floor(Number(sectorConfig?.roomMin) || 8));
  const roomMax = Math.max(roomMin, Math.floor(Number(sectorConfig?.roomMax) || 10));
  const targetRooms = randInt(rng, roomMin, roomMax);
  const maxAttempts = Math.round(180 * Math.max(1, areaRatio * 1.15));
  let attempts = 0;
  while (rooms.length < targetRooms && attempts < maxAttempts) {
    attempts++;
    const archDef = ROOM_ARCHETYPES[(rooms.length - 1 + randInt(rng, 0, 1)) % ROOM_ARCHETYPES.length];
    const w = randInt(rng, archDef.minW, archDef.maxW);
    const h = randInt(rng, archDef.minH, archDef.maxH);
    const x = randInt(rng, 2, gw - w - 2);
    const y = randInt(rng, 2, gh - h - 2);

    let overlaps = false;
    for (const r of rooms) {
      if (x < r.x + r.w + 2 && x + w + 2 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const room = {
      id: rooms.length,
      name: archDef.names[randInt(rng, 0, archDef.names.length - 1)],
      archetype: archDef.archetype,
      x,
      y,
      w,
      h,
      cx: Math.floor(x + w / 2),
      cy: Math.floor(y + h / 2),
    };
    rooms.push(room);
    carveRect(grid, x, y, w, h, gw, gh);
  }

  // Reserve the room farthest from liftRoom as a 1-tile-choke Vault room
  let vaultRoom = null;
  if (rooms.length >= 5) {
    let bestD = -1;
    for (let i = 1; i < rooms.length; i++) {
      const d = Math.hypot(rooms[i].cx - liftRoom.cx, rooms[i].cy - liftRoom.cy);
      if (d > bestD) {
        bestD = d;
        vaultRoom = rooms[i];
      }
    }
    if (vaultRoom) {
      vaultRoom.archetype = 'vault';
      vaultRoom.name = 'SEALED VAULT';
    }
  }

  const nonVaultRooms = vaultRoom ? rooms.filter((r) => r !== vaultRoom) : rooms.slice();
  const pathHitsVault = (a, b, width = 1) => {
    if (!vaultRoom) return false;
    const vx1 = vaultRoom.x - 1;
    const vy1 = vaultRoom.y - 1;
    const vx2 = vaultRoom.x + vaultRoom.w + width;
    const vy2 = vaultRoom.y + vaultRoom.h + width;
    const hMinX = Math.min(a.cx, b.cx);
    const hMaxX = Math.max(a.cx, b.cx);
    const hHit = a.cy >= vy1 && a.cy <= vy2 && hMaxX >= vx1 && hMinX <= vx2;
    const vMinY = Math.min(a.cy, b.cy);
    const vMaxY = Math.max(a.cy, b.cy);
    const vHit = b.cx >= vx1 && b.cx <= vx2 && vMaxY >= vy1 && vMinY <= vy2;
    return hHit || vHit;
  };

  for (let i = 1; i < nonVaultRooms.length; i++) {
    const prev = nonVaultRooms[i - 1];
    const curr = nonVaultRooms[i];
    const cWidth = rng() < 0.56 ? 1 : 2;
    if (!pathHitsVault(prev, curr, cWidth)) {
      carveCorridor(grid, prev.cx, prev.cy, curr.cx, curr.cy, gw, gh, cWidth);
    } else if (!pathHitsVault(curr, prev, cWidth)) {
      carveCorridor(grid, curr.cx, curr.cy, prev.cx, prev.cy, gw, gh, cWidth);
    }
  }

  for (let i = 0; i < Math.min(3, Math.floor(nonVaultRooms.length / 2)); i++) {
    const a = nonVaultRooms[randInt(rng, 0, nonVaultRooms.length - 1)];
    const b = nonVaultRooms[randInt(rng, 0, nonVaultRooms.length - 1)];
    if (a !== b && !pathHitsVault(a, b, 1)) {
      carveCorridor(grid, a.cx, a.cy, b.cx, b.cy, gw, gh, 1);
    } else if (a !== b && !pathHitsVault(b, a, 1)) {
      carveCorridor(grid, b.cx, b.cy, a.cx, a.cy, gw, gh, 1);
    }
  }

  // Ensure non-vault rooms are connected before hooking up the 1-tile Vault choke
  const preDist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh);
  for (const r of nonVaultRooms) {
    if (preDist[r.cy * gw + r.cx] === -1) {
      if (!pathHitsVault(liftRoom, r, 1)) {
        carveCorridor(grid, liftRoom.cx, liftRoom.cy, r.cx, r.cy, gw, gh, 1);
      } else {
        carveCorridor(grid, r.cx, r.cy, liftRoom.cx, liftRoom.cy, gw, gh, 1);
      }
    }
  }

  // Connect vaultRoom last with a single 1-tile choke corridor to its nearest non-vault room
  if (vaultRoom && nonVaultRooms.length > 0) {
    let nearest = nonVaultRooms[0];
    let bestD = Infinity;
    for (const r of nonVaultRooms) {
      const d = Math.hypot(r.cx - vaultRoom.cx, r.cy - vaultRoom.cy);
      if (d < bestD) {
        bestD = d;
        nearest = r;
      }
    }
    carveCorridor(grid, nearest.cx, nearest.cy, vaultRoom.cx, vaultRoom.cy, gw, gh, 1);
  }

  // Ensure full connectivity
  let dist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh);
  for (const r of rooms) {
    if (dist[r.cy * gw + r.cx] === -1) {
      carveCorridor(grid, liftRoom.cx, liftRoom.cy, r.cx, r.cy, gw, gh, 2);
    }
  }

  // Interior pillars
  for (let i = 1; i < rooms.length; i++) {
    const r = rooms[i];
    if (r.w >= 5 && r.h >= 5 && rng() < 0.7) {
      const px = r.x + 2;
      const py = r.y + 2;
      grid[py][px] = 1;
      const testDist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh);
      if (testDist[(r.y + 1) * gw + (r.x + 1)] === -1) {
        grid[py][px] = 0;
      }
    }
  }

  dist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh);
  const walkableTiles = [];
  for (let ty = 1; ty < gh - 1; ty++) {
    for (let tx = 1; tx < gw - 1; tx++) {
      if (grid[ty][tx] === 0 && dist[ty * gw + tx] >= 0) {
        walkableTiles.push({ tx, ty, d: dist[ty * gw + tx] });
      }
    }
  }

  const lift = {
    tx: liftRoom.cx,
    ty: liftRoom.cy,
    x: (liftRoom.cx + 0.5) * TILE,
    y: (liftRoom.cy + 0.5) * TILE,
    consoleX: (liftRoom.consoleTx + 0.5) * TILE,
    consoleY: (liftRoom.consoleTy + 0.5) * TILE,
    halfSize: TILE * 1.35,
  };

  const occupied = new Set();
  occupied.add(liftRoom.cy * gw + liftRoom.cx);
  occupied.add(liftRoom.consoleTy * gw + liftRoom.consoleTx);

  const findRoomAt = (tx, ty) => {
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) return r;
    }
    return null;
  };

  // Detect 1-tile doorway bottlenecks for interactive doors
  const doors = [];
  const doorCandidates = [];
  for (const t of walkableTiles) {
    if (t.d < 4) continue;
    const up = grid[t.ty - 1][t.tx] === 1;
    const down = grid[t.ty + 1][t.tx] === 1;
    const left = grid[t.ty][t.tx - 1] === 1;
    const right = grid[t.ty][t.tx + 1] === 1;
    if (left && right && !up && !down) {
      doorCandidates.push({ tx: t.tx, ty: t.ty, horizontal: true, d: t.d });
    } else if (up && down && !left && !right) {
      doorCandidates.push({ tx: t.tx, ty: t.ty, horizontal: false, d: t.d });
    }
  }

  const shuffledCandidates = doorCandidates.slice();
  for (let i = shuffledCandidates.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i);
    const tmp = shuffledCandidates[i];
    shuffledCandidates[i] = shuffledCandidates[j];
    shuffledCandidates[j] = tmp;
  }

  // Pick Locked Vault Door across ALL choke candidates first, then add up to 6 normal doors
  let breaker = null;
  let lockedVaultDoor = null;
  if (doorCandidates.length > 0) {
    let bestCand = null;
    let bestScore = -1;
    for (const dc of doorCandidates) {
      const blocked = new Set([dc.ty * gw + dc.tx]);
      const testD = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh, blocked);
      let behindCount = 0;
      for (const wt of walkableTiles) {
        if (testD[wt.ty * gw + wt.tx] === -1) behindCount++;
      }
      if (behindCount >= 5 && behindCount <= 45 && behindCount > bestScore) {
        bestScore = behindCount;
        bestCand = dc;
      }
    }

    if (bestCand) {
      const blocked = new Set([bestCand.ty * gw + bestCand.tx]);
      const reachableDist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh, blocked);
      const breakerPool = walkableTiles.filter(
        (t) =>
          reachableDist[t.ty * gw + t.tx] >= 6 &&
          !occupied.has(t.ty * gw + t.tx) &&
          Math.hypot(t.tx - bestCand.tx, t.ty - bestCand.ty) >= 5
      );
      if (breakerPool.length > 0) {
        const bp = breakerPool[randInt(rng, 0, breakerPool.length - 1)];
        occupied.add(bp.ty * gw + bp.tx);
        occupied.add(bestCand.ty * gw + bestCand.tx);
        lockedVaultDoor = makeDoor(1, bestCand.tx, bestCand.ty, bestCand.horizontal, true);
        doors.push(lockedVaultDoor);
        breaker = {
          tx: bp.tx,
          ty: bp.ty,
          x: (bp.tx + 0.5) * TILE,
          y: (bp.ty + 0.5) * TILE,
          activated: false,
        };
      }
    }
  }

  const maxDoors = Math.round(7 * Math.min(1.6, areaRatio));
  for (let i = 0; i < shuffledCandidates.length && doors.length < maxDoors; i++) {
    const dc = shuffledCandidates[i];
    const k = dc.ty * gw + dc.tx;
    if (occupied.has(k)) continue;
    const nearDoor = doors.some((d) => Math.hypot(d.tx - dc.tx, d.ty - dc.ty) < 3);
    if (nearDoor) continue;
    occupied.add(k);
    doors.push(makeDoor(doors.length + 1, dc.tx, dc.ty, dc.horizontal, false));
  }

  // Spawn Loot (Relic Core in Sector 3+ or Threat Tier II+ Vaults, Prototype Core in early Vaults)
  const loot = [];
  if (lockedVaultDoor) {
    const blocked = new Set([lockedVaultDoor.ty * gw + lockedVaultDoor.tx]);
    const reach = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh, blocked);
    const vaultTiles = walkableTiles.filter(
      (t) => reach[t.ty * gw + t.tx] === -1 && !occupied.has(t.ty * gw + t.tx)
    );
    if (vaultTiles.length > 0) {
      const vt = vaultTiles[randInt(rng, 0, vaultTiles.length - 1)];
      occupied.add(vt.ty * gw + vt.tx);
      const isRelic = sectorConfig.sector >= 3 || (sectorConfig.threatTier || 1) >= 2;
      loot.push({
        id: 1,
        x: (vt.tx + 0.5) * TILE,
        y: (vt.ty + 0.5) * TILE,
        tx: vt.tx,
        ty: vt.ty,
        collected: false,
        name: isRelic ? 'Relic Core' : 'Prototype Core',
        rarity: isRelic ? 'legendary' : 'epic',
        value: isRelic ? 310 : 210,
        weight: isRelic ? 0.30 : 0.28,
        color: isRelic ? '#eab308' : '#f43f5e',
        radius: 14,
      });
    }
  }

  // Ensure standard loot is placed outside locked vault so quota is always fair
  const blockedForStd = lockedVaultDoor
    ? new Set([lockedVaultDoor.ty * gw + lockedVaultDoor.tx])
    : null;
  const stdDist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh, blockedForStd);
  const lootCandidates = walkableTiles.filter(
    (t) => t.d >= 6 && stdDist[t.ty * gw + t.tx] !== -1
  );

  let totalLootValue = 0;
  let lootSafety = 0;
  let relicFragmentPlaced = false;
  while (
    (totalLootValue < sectorConfig.lootTargetTotal || loot.length < 6) &&
    lootCandidates.length > 0 &&
    lootSafety < 240
  ) {
    lootSafety++;
    const pick = lootCandidates[randInt(rng, 0, lootCandidates.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);

    const roomHere = findRoomAt(pick.tx, pick.ty);
    const arch = roomHere?.archetype || 'corridor';
    const roll = rng();
    let tierIdx = 0;
    if (sectorConfig.sector >= 2 && !relicFragmentPlaced && pick.d > 17 && roll < 0.14) {
      tierIdx = 5; // Relic Fragment ($195)
      relicFragmentPlaced = true;
    } else if (pick.d > 14 && (arch === 'turbine' || arch === 'hazard' || roll < 0.24)) {
      tierIdx = roll < 0.55 ? 4 : 3; // Reactor Core ($165) or Bio-Sample ($130)
    } else if (arch === 'biolab' && roll < 0.65) {
      tierIdx = 3; // Bio-Sample Canister ($130)
    } else if (arch === 'security' && roll < 0.65) {
      tierIdx = 1; // Encrypted Ledger ($70)
    } else if (roll < 0.24) {
      tierIdx = 3; // Bio-Sample Canister
    } else if (roll < 0.56) {
      tierIdx = 2; // Fusion Cell
    } else if (roll < 0.78) {
      tierIdx = 1; // Encrypted Ledger
    } else {
      tierIdx = 0; // Data Drive
    }
    const tier = LOOT_TIERS[tierIdx];
    totalLootValue += tier.value;

    loot.push({
      id: loot.length + 1,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      tx: pick.tx,
      ty: pick.ty,
      collected: false,
      ...tier,
    });
  }

  // Batteries (scaled with map size)
  const batteries = [];
  const batteryCount = randInt(rng, Math.round(2 * Math.min(1.5, areaRatio)), Math.round(3 * Math.min(1.6, areaRatio)));
  for (let i = 0; i < batteryCount * 6 && batteries.length < batteryCount; i++) {
    const pick = lootCandidates[randInt(rng, 0, lootCandidates.length - 1)];
    if (!pick) break;
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);
    batteries.push({
      id: batteries.length + 1,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      collected: false,
    });
  }

  // Lockers against walls
  const lockers = [];
  const targetLockers = randInt(rng, Math.round(6 * Math.min(1.5, areaRatio)), Math.round(8 * Math.min(1.5, areaRatio)));
  const lockerCandidates = walkableTiles.filter((t) => {
    if (t.d < 4 || occupied.has(t.ty * gw + t.tx)) return false;
    const up = grid[t.ty - 1][t.tx] === 1;
    const down = grid[t.ty + 1][t.tx] === 1;
    const left = grid[t.ty][t.tx - 1] === 1;
    const right = grid[t.ty][t.tx + 1] === 1;
    return (up && !down) || (down && !up) || (left && !right) || (right && !left);
  });

  for (let i = 0; i < lockerCandidates.length * 2 && lockers.length < targetLockers; i++) {
    if (lockerCandidates.length === 0) break;
    const pick = lockerCandidates[randInt(rng, 0, lockerCandidates.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    const tooClose = lockers.some((l) => Math.hypot(l.tx - pick.tx, l.ty - pick.ty) < 4);
    if (tooClose) continue;
    occupied.add(k);

    let dir = 0;
    if (grid[pick.ty - 1][pick.tx] === 1) dir = Math.PI / 2;
    else if (grid[pick.ty + 1][pick.tx] === 1) dir = -Math.PI / 2;
    else if (grid[pick.ty][pick.tx - 1] === 1) dir = 0;
    else dir = Math.PI;

    lockers.push({
      id: lockers.length + 1,
      tx: pick.tx,
      ty: pick.ty,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      facing: dir,
    });
  }

  // Sound Hazards (Broken Glass or Water Puddles depending on Biome)
  const hazards = [];
  const targetHazards = randInt(rng, Math.round(5 * Math.min(1.6, areaRatio)), Math.round(8 * Math.min(1.6, areaRatio)));
  const hazardPool = walkableTiles.filter((t) => t.d >= 5 && !occupied.has(t.ty * gw + t.tx));
  for (let i = 0; i < hazardPool.length * 2 && hazards.length < targetHazards; i++) {
    if (hazardPool.length === 0) break;
    const pick = hazardPool[randInt(rng, 0, hazardPool.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    const tooClose = hazards.some((h) => Math.hypot(h.tx - pick.tx, h.ty - pick.ty) < 3);
    if (tooClose) continue;
    occupied.add(k);
    hazards.push({
      id: hazards.length + 1,
      tx: pick.tx,
      ty: pick.ty,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      r: randInt(rng, 18, 22),
      type: biome.hazard,
      cooldown: 0,
    });
  }

  // Steam Vents (mask footsteps while hissing)
  const steamVents = [];
  const targetVents = randInt(rng, Math.round(3 * Math.min(1.5, areaRatio)), Math.round(5 * Math.min(1.5, areaRatio)));
  for (let i = 0; i < hazardPool.length * 2 && steamVents.length < targetVents; i++) {
    if (hazardPool.length === 0) break;
    const pick = hazardPool[randInt(rng, 0, hazardPool.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    const tooClose = steamVents.some((v) => Math.hypot(v.tx - pick.tx, v.ty - pick.ty) < 5);
    if (tooClose) continue;
    occupied.add(k);
    steamVents.push({
      id: steamVents.length + 1,
      tx: pick.tx,
      ty: pick.ty,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      r: 58,
      phase: rng() * 11,
      active: false,
    });
  }

  // Unique monster spawns far from Lift Bay (includes Wardens, never stacked or inside walls/doors/vault)
  const totalMonsters = getTotalMonsterCount(sectorConfig);
  const monsterSpawns = selectUniqueMonsterSpawns({
    grid,
    walkableTiles,
    stdDist,
    doors,
    liftRoom,
    occupied,
    totalMonsters,
    wardensCount: sectorConfig.wardens || 0,
    gw,
    gh,
    rng,
  });

  // Security CCTV Terminals (1-3)
  const terminals = [];
  const termPool = walkableTiles.filter((t) => t.d >= 5 && stdDist[t.ty * gw + t.tx] !== -1 && !occupied.has(t.ty * gw + t.tx));
  const targetTerms = randInt(rng, 1, Math.min(3, Math.round(2 * areaRatio)));
  for (let i = 0; i < termPool.length * 2 && terminals.length < targetTerms; i++) {
    if (termPool.length === 0) break;
    const pick = termPool[randInt(rng, 0, termPool.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);
    terminals.push({
      id: terminals.length + 1,
      tx: pick.tx,
      ty: pick.ty,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      used: false,
    });
  }

  // Floor Shock Traps (2-6, never near monster spawns)
  const traps = [];
  const trapPool = walkableTiles.filter(
    (t) =>
      t.d >= 6 &&
      stdDist[t.ty * gw + t.tx] !== -1 &&
      !occupied.has(t.ty * gw + t.tx) &&
      !monsterSpawns.some((ms) => Math.hypot(ms.tx - t.tx, ms.ty - t.ty) < 2)
  );
  const targetTraps = randInt(rng, Math.round(2 * Math.min(1.5, areaRatio)), Math.round(4 * Math.min(1.6, areaRatio)));
  for (let i = 0; i < trapPool.length * 2 && traps.length < targetTraps; i++) {
    if (trapPool.length === 0) break;
    const pick = trapPool[randInt(rng, 0, trapPool.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    const nearTrap = traps.some((tr) => Math.hypot(tr.tx - pick.tx, tr.ty - pick.ty) < 4);
    if (nearTrap) continue;
    occupied.add(k);
    traps.push({
      id: traps.length + 1,
      tx: pick.tx,
      ty: pick.ty,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      armed: true,
    });
  }

  // Optional Security Keycard for silent Vault unlock
  const keycards = [];
  if (lockedVaultDoor && lootCandidates.length > 0) {
    for (let i = 0; i < 40; i++) {
      const pick = lootCandidates[randInt(rng, 0, lootCandidates.length - 1)];
      const k = pick.ty * gw + pick.tx;
      if (occupied.has(k)) continue;
      occupied.add(k);
      keycards.push({
        id: 1,
        tx: pick.tx,
        ty: pick.ty,
        x: (pick.tx + 0.5) * TILE,
        y: (pick.ty + 0.5) * TILE,
        collected: false,
      });
      break;
    }
  }

  // Floor grime decals
  const decals = [];
  for (const t of walkableTiles) {
    if (rng() < 0.16) {
      decals.push({
        x: (t.tx + 0.2 + rng() * 0.6) * TILE,
        y: (t.ty + 0.2 + rng() * 0.6) * TILE,
        r: randInt(rng, 5, 14),
        alpha: 0.06 + rng() * 0.08,
      });
    }
  }

  const segments = buildMergedSegments(grid, gw, gh);

  // Flickering ceiling emergency lamps in rooms
  const ceilingLights = [];
  const lightCount = randInt(rng, 4, 6);
  for (let i = 0; i < rooms.length && ceilingLights.length < lightCount; i++) {
    const r = rooms[i];
    if (i > 0 && rng() > 0.72) continue;
    ceilingLights.push({
      id: ceilingLights.length + 1,
      x: (r.cx + 0.5) * TILE,
      y: (r.cy + 0.5) * TILE,
      r: 95,
      color: i === 0 ? '#f59e0b' : biome.accent,
      phase: rng() * 20,
      broken: true,
      lit: 0,
    });
  }

  // Storytelling room props matched to room archetype (crates, blood smears, dead monitors)
  const props = [];
  const propPool = walkableTiles.filter((t) => t.d >= 3 && !occupied.has(t.ty * gw + t.tx));
  const targetProps = randInt(rng, 7, 12);
  for (let i = 0; i < propPool.length * 2 && props.length < targetProps; i++) {
    if (propPool.length === 0) break;
    const pick = propPool[randInt(rng, 0, propPool.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);
    const roomHere = findRoomAt(pick.tx, pick.ty);
    const arch = roomHere?.archetype || 'corridor';
    const rRoll = rng();
    let kind;
    if (arch === 'security') kind = rRoll < 0.65 ? 'monitor' : 'crate';
    else if (arch === 'biolab' || arch === 'hazard') kind = rRoll < 0.55 ? 'blood' : rRoll < 0.85 ? 'monitor' : 'crate';
    else if (arch === 'storage' || arch === 'maintenance') kind = rRoll < 0.72 ? 'crate' : 'blood';
    else kind = rRoll < 0.48 ? 'crate' : rRoll < 0.78 ? 'blood' : 'monitor';
    props.push({
      id: props.length + 1,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      kind,
      angle: rng() * Math.PI * 2,
    });
  }

  const features = attachFacilityFeatures({
    grid,
    gw,
    gh,
    walkableTiles,
    stdDist,
    doors,
    occupied,
    loot,
    batteries,
    liftRoom,
    sectorConfig,
    rng,
  });

  const finalSegments = buildMergedSegments(grid, gw, gh);

  return {
    gridW: gw,
    gridH: gh,
    width: gw * TILE,
    height: gh * TILE,
    biome,
    isTutorial: false,
    revision: 0,
    grid,
    rooms,
    segments: finalSegments,
    segmentsDirty: true,
    cachedSegments: null,
    doors,
    breaker,
    hazards,
    steamVents,
    terminals,
    traps,
    keycards,
    ceilingLights,
    props,
    walkableTiles,
    lift,
    loot,
    batteries,
    lockers,
    monsterSpawns,
    decals,
    facilityObjective: features.facilityObjective,
    objectiveNodes: features.objectiveNodes,
    documents: features.documents,
    bossPylons: features.bossPylons,
    secretWalls: features.secretWalls,
    playerStart: {
      x: (liftRoom.cx + 0.5) * TILE,
      y: (liftRoom.cy + 0.5) * TILE,
    },
    explored: new Uint8Array(gw * gh),
  };
}

export function buildGuaranteedFallbackMap(sectorConfig = {}, rng = Math.random, failureReasons = []) {
  const gw = GRID_W;
  const gh = GRID_H;
  const grid = Array.from({ length: gh }, () => Array(gw).fill(1));
  const biome = sectorConfig.biome || getBiomeForSector(sectorConfig.sector || 1);

  const liftRoom = {
    id: 0,
    name: 'LIFT BAY',
    archetype: 'lift',
    x: 2,
    y: 2,
    w: 5,
    h: 5,
    cx: 4,
    cy: 4,
    consoleTx: 3,
    consoleTy: 3,
  };

  const rooms = [
    liftRoom,
    { id: 1, name: 'GENERATOR HALL', archetype: 'turbine', x: 9, y: 2, w: 6, h: 4, cx: 12, cy: 4 },
    { id: 2, name: 'BIO LAB', archetype: 'biolab', x: 17, y: 2, w: 6, h: 5, cx: 20, cy: 4 },
    { id: 3, name: 'SECURITY POST', archetype: 'security', x: 2, y: 10, w: 5, h: 5, cx: 4, cy: 12 },
    { id: 4, name: 'CONTAINMENT HALL', archetype: 'hazard', x: 9, y: 9, w: 6, h: 5, cx: 12, cy: 11 },
    { id: 5, name: 'SUB-DEPOT', archetype: 'storage', x: 17, y: 10, w: 5, h: 5, cx: 19, cy: 12 },
    { id: 6, name: 'MAINTENANCE BAY', archetype: 'maintenance', x: 2, y: 16, w: 7, h: 4, cx: 5, cy: 18 },
    { id: 7, name: 'REACTOR WING', archetype: 'turbine', x: 11, y: 16, w: 7, h: 4, cx: 14, cy: 18 },
    { id: 8, name: 'SEALED VAULT', archetype: 'vault', x: 21, y: 16, w: 5, h: 4, cx: 23, cy: 18 },
  ];

  for (const r of rooms) {
    carveRect(grid, r.x, r.y, r.w, r.h, gw, gh);
  }

  // Spine corridors connecting all non-vault rooms cleanly
  carveRect(grid, 7, 3, 2, 2, gw, gh);    // Lift -> Generator Hall
  carveRect(grid, 15, 3, 2, 2, gw, gh);   // Generator Hall -> Bio Lab
  carveRect(grid, 4, 7, 1, 3, gw, gh);    // Lift -> Security Post (1-tile door choke)
  carveRect(grid, 12, 6, 1, 3, gw, gh);   // Generator Hall -> Containment Hall (1-tile choke)
  carveRect(grid, 19, 7, 1, 3, gw, gh);   // Bio Lab -> Sub-Depot (1-tile choke)
  carveRect(grid, 7, 12, 2, 1, gw, gh);   // Security Post -> Containment Hall
  carveRect(grid, 15, 12, 2, 1, gw, gh);  // Containment Hall -> Sub-Depot
  carveRect(grid, 4, 15, 1, 1, gw, gh);   // Security Post -> Maintenance Bay (1-tile choke)
  carveRect(grid, 9, 18, 2, 1, gw, gh);   // Maintenance Bay -> Reactor Wing
  carveRect(grid, 12, 14, 1, 2, gw, gh);  // Containment Hall -> Reactor Wing
  // Single 1-tile choke into Sealed Vault at (20, 18)
  carveRect(grid, 18, 18, 3, 1, gw, gh);  // Reactor Wing -> Vault choke (18,19,20)

  const vaultDoor = makeDoor(1, 20, 18, false, true);
  const doors = [
    vaultDoor,
    makeDoor(2, 4, 8, false, false),
    makeDoor(3, 12, 7, false, false),
    makeDoor(4, 19, 8, false, false),
    makeDoor(5, 8, 12, true, false),
    makeDoor(6, 16, 12, true, false),
  ];

  const blockedSet = new Set([vaultDoor.ty * gw + vaultDoor.tx]);
  const stdDist = computeDistances(grid, liftRoom.cx, liftRoom.cy, gw, gh, blockedSet);
  const walkableTiles = [];
  for (let ty = 1; ty < gh - 1; ty++) {
    for (let tx = 1; tx < gw - 1; tx++) {
      if (grid[ty][tx] === 0) {
        const d = stdDist[ty * gw + tx];
        walkableTiles.push({ tx, ty, d: d >= 0 ? d : 99 });
      }
    }
  }

  const occupied = new Set([
    liftRoom.cy * gw + liftRoom.cx,
    liftRoom.consoleTy * gw + liftRoom.consoleTx,
    ...doors.map((d) => d.ty * gw + d.tx),
  ]);

  const breaker = {
    tx: 10,
    ty: 10,
    x: 10.5 * TILE,
    y: 10.5 * TILE,
    activated: false,
  };
  occupied.add(breaker.ty * gw + breaker.tx);

  const keycards = [
    {
      id: 1,
      tx: 21,
      ty: 3,
      x: 21.5 * TILE,
      y: 3.5 * TILE,
      collected: false,
    },
  ];
  occupied.add(21 + 3 * gw);

  const loot = [];
  const isRelic = (sectorConfig.sector || 1) >= 3;
  loot.push({
    id: 1,
    x: 24.5 * TILE,
    y: 18.5 * TILE,
    tx: 24,
    ty: 18,
    collected: false,
    name: isRelic ? 'Relic Core' : 'Prototype Core',
    rarity: isRelic ? 'legendary' : 'epic',
    value: isRelic ? 310 : 210,
    weight: isRelic ? 0.30 : 0.28,
    color: isRelic ? '#eab308' : '#f43f5e',
    radius: 14,
  });
  occupied.add(18 * gw + 24);

  const quota = sectorConfig?.quota || 240;
  const targetStdLoot = Math.max(Math.ceil(quota * 1.45), sectorConfig?.lootTargetTotal || 0, 320);
  const stdLootPool = walkableTiles
    .filter((t) => stdDist[t.ty * gw + t.tx] >= 5 && !occupied.has(t.ty * gw + t.tx))
    .sort((a, b) => b.d - a.d);

  let stdLootValue = 0;
  for (let i = 0; i < stdLootPool.length && (stdLootValue < targetStdLoot || loot.length < 8); i++) {
    const t = stdLootPool[i];
    const k = t.ty * gw + t.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);
    const tier = LOOT_TIERS[(i + 1) % LOOT_TIERS.length];
    stdLootValue += tier.value;
    loot.push({
      id: loot.length + 1,
      x: (t.tx + 0.5) * TILE,
      y: (t.ty + 0.5) * TILE,
      tx: t.tx,
      ty: t.ty,
      collected: false,
      ...tier,
    });
  }

  const totalMonsters = getTotalMonsterCount(sectorConfig);
  const wardensCount = sectorConfig?.wardens || 0;
  let monsterSpawns = selectUniqueMonsterSpawns({
    grid,
    walkableTiles,
    stdDist,
    doors,
    liftRoom,
    occupied,
    totalMonsters,
    wardensCount,
    gw,
    gh,
    rng,
  });

  // Safety guarantee if an extreme config requests more monsters than standard spacing allows
  if (monsterSpawns.length < totalMonsters) {
    const seen = new Set(monsterSpawns.map((s) => s.ty * gw + s.tx));
    const doorSet = new Set(doors.map((d) => d.ty * gw + d.tx));
    const fallbackTiles = walkableTiles
      .filter(
        (t) =>
          stdDist[t.ty * gw + t.tx] !== -1 &&
          !doorSet.has(t.ty * gw + t.tx) &&
          !seen.has(t.ty * gw + t.tx) &&
          Math.hypot(t.tx - liftRoom.cx, t.ty - liftRoom.cy) >= 4.5
      )
      .sort((a, b) => b.d - a.d);
    let bossLeft = Math.max(0, wardensCount - monsterSpawns.filter((s) => s.isBossSpawn).length);
    for (const t of fallbackTiles) {
      if (monsterSpawns.length >= totalMonsters) break;
      const k = t.ty * gw + t.tx;
      seen.add(k);
      occupied.add(k);
      monsterSpawns.push({
        x: (t.tx + 0.5) * TILE,
        y: (t.ty + 0.5) * TILE,
        tx: t.tx,
        ty: t.ty,
        isBossSpawn: bossLeft > 0,
      });
      if (bossLeft > 0) bossLeft--;
    }
  }

  const batteries = [];
  for (const [btx, bty] of [[10, 3], [17, 13], [6, 17]]) {
    const k = bty * gw + btx;
    if (!occupied.has(k)) {
      occupied.add(k);
      batteries.push({ id: batteries.length + 1, x: (btx + 0.5) * TILE, y: (bty + 0.5) * TILE, collected: false });
    }
  }

  const lockers = [];
  for (const [ltx, lty, facing] of [
    [3, 10, Math.PI / 2],
    [13, 2, Math.PI / 2],
    [17, 10, Math.PI / 2],
    [2, 19, -Math.PI / 2],
  ]) {
    const k = lty * gw + ltx;
    if (!occupied.has(k)) {
      occupied.add(k);
      lockers.push({ id: lockers.length + 1, tx: ltx, ty: lty, x: (ltx + 0.5) * TILE, y: (lty + 0.5) * TILE, facing });
    }
  }

  const hazards = [
    { id: 1, tx: 11, ty: 3, x: 11.5 * TILE, y: 3.5 * TILE, r: 20, type: biome.hazard, cooldown: 0 },
    { id: 2, tx: 14, ty: 11, x: 14.5 * TILE, y: 11.5 * TILE, r: 20, type: biome.hazard, cooldown: 0 },
    { id: 3, tx: 6, ty: 18, x: 6.5 * TILE, y: 18.5 * TILE, r: 20, type: biome.hazard, cooldown: 0 },
  ];

  const steamVents = [
    { id: 1, tx: 9, ty: 4, x: 9.5 * TILE, y: 4.5 * TILE, r: 58, phase: 0.5, active: false },
    { id: 2, tx: 18, ty: 12, x: 18.5 * TILE, y: 12.5 * TILE, r: 58, phase: 2.1, active: false },
    { id: 3, tx: 12, ty: 17, x: 12.5 * TILE, y: 17.5 * TILE, r: 58, phase: 4.0, active: false },
  ];

  const terminals = [
    { id: 1, tx: 3, ty: 13, x: 3.5 * TILE, y: 13.5 * TILE, used: false },
  ];

  const traps = [
    { id: 1, tx: 13, ty: 13, x: 13.5 * TILE, y: 13.5 * TILE, armed: true },
    { id: 2, tx: 18, ty: 5, x: 18.5 * TILE, y: 5.5 * TILE, armed: true },
  ];

  const ceilingLights = rooms.slice(0, 6).map((r, idx) => ({
    id: idx + 1,
    x: (r.cx + 0.5) * TILE,
    y: (r.cy + 0.5) * TILE,
    r: 95,
    color: idx === 0 ? '#f59e0b' : biome.accent,
    phase: idx * 2.1,
    broken: true,
    lit: 0,
  }));

  const props = [
    { id: 1, x: 9.5 * TILE, y: 2.5 * TILE, kind: 'crate', angle: 0.3 },
    { id: 2, x: 5.5 * TILE, y: 11.5 * TILE, kind: 'monitor', angle: 1.2 },
    { id: 3, x: 20.5 * TILE, y: 5.5 * TILE, kind: 'blood', angle: 0.7 },
    { id: 4, x: 3.5 * TILE, y: 17.5 * TILE, kind: 'crate', angle: 2.1 },
    { id: 5, x: 15.5 * TILE, y: 17.5 * TILE, kind: 'monitor', angle: 0.4 },
    { id: 6, x: 22.5 * TILE, y: 17.5 * TILE, kind: 'crate', angle: 1.5 },
  ];

  const decals = [];
  for (const t of walkableTiles) {
    if ((t.tx * 7 + t.ty * 13) % 7 === 0) {
      decals.push({
        x: (t.tx + 0.5) * TILE,
        y: (t.ty + 0.5) * TILE,
        r: 8,
        alpha: 0.08,
      });
    }
  }

  const features = attachFacilityFeatures({
    grid,
    gw,
    gh,
    walkableTiles,
    stdDist,
    doors,
    occupied,
    loot,
    batteries,
    liftRoom,
    sectorConfig,
    rng,
  });

  const map = {
    gridW: gw,
    gridH: gh,
    width: gw * TILE,
    height: gh * TILE,
    biome,
    isTutorial: false,
    revision: 0,
    grid,
    rooms,
    segments: buildMergedSegments(grid, gw, gh),
    segmentsDirty: true,
    cachedSegments: null,
    doors,
    breaker,
    hazards,
    steamVents,
    terminals,
    traps,
    keycards,
    ceilingLights,
    props,
    walkableTiles,
    lift: {
      tx: liftRoom.cx,
      ty: liftRoom.cy,
      x: (liftRoom.cx + 0.5) * TILE,
      y: (liftRoom.cy + 0.5) * TILE,
      consoleX: (liftRoom.consoleTx + 0.5) * TILE,
      consoleY: (liftRoom.consoleTy + 0.5) * TILE,
      halfSize: TILE * 1.35,
    },
    loot,
    batteries,
    lockers,
    monsterSpawns,
    decals,
    facilityObjective: features.facilityObjective,
    objectiveNodes: features.objectiveNodes,
    documents: features.documents,
    bossPylons: features.bossPylons,
    secretWalls: features.secretWalls,
    playerStart: {
      x: (liftRoom.cx + 0.5) * TILE,
      y: (liftRoom.cy + 0.5) * TILE,
    },
    explored: new Uint8Array(gw * gh),
  };

  const validation = validateGeneratedMap(map, sectorConfig);
  map.validation = {
    ...validation,
    attempts: 1,
    failureReasons: Array.isArray(failureReasons) ? failureReasons.slice() : [],
    fallbackUsed: true,
  };
  return map;
}

function repairCandidateMap(map, sectorConfig, rng) {
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  const startTx = Math.floor(map.playerStart.x / TILE);
  const startTy = Math.floor(map.playerStart.y / TILE);
  const lockedDoors = (map.doors || []).filter((d) => d.locked && !d.open && !d.broken);
  const lockedKeys = new Set(lockedDoors.map((d) => d.ty * gw + d.tx));
  const stdDist = computeDistances(
    map.grid,
    startTx,
    startTy,
    gw,
    gh,
    lockedKeys.size > 0 ? lockedKeys : null
  );
  const doorKeys = new Set((map.doors || []).map((d) => d.ty * gw + d.tx));
  const usedLootKeys = new Set((map.loot || []).map((l) => l.ty * gw + l.tx));

  if (lockedKeys.size > 0) {
    const breakerOk =
      map.breaker &&
      !isWall(map, map.breaker.tx, map.breaker.ty) &&
      stdDist[map.breaker.ty * gw + map.breaker.tx] !== -1;
    const keycardOk = (map.keycards || []).some(
      (kc) => !isWall(map, kc.tx, kc.ty) && stdDist[kc.ty * gw + kc.tx] !== -1
    );
    if (!breakerOk && !keycardOk) {
      const candidate = (map.walkableTiles || []).find(
        (t) => t.d >= 5 && stdDist[t.ty * gw + t.tx] !== -1 && !doorKeys.has(t.ty * gw + t.tx)
      );
      if (candidate) {
        map.breaker = {
          tx: candidate.tx,
          ty: candidate.ty,
          x: (candidate.tx + 0.5) * TILE,
          y: (candidate.ty + 0.5) * TILE,
          activated: false,
        };
      }
    }
  }

  let reachableVal = (map.loot || []).reduce(
    (acc, l) => acc + (stdDist[l.ty * gw + l.tx] !== -1 ? l.value || 0 : 0),
    0
  );
  const quota = sectorConfig?.quota || 0;
  if (reachableVal < quota) {
    const safeTiles = (map.walkableTiles || []).filter(
      (t) =>
        t.d >= 4 &&
        stdDist[t.ty * gw + t.tx] !== -1 &&
        !doorKeys.has(t.ty * gw + t.tx) &&
        !usedLootKeys.has(t.ty * gw + t.tx)
    );
    shuffleInPlace(safeTiles, rng);
    for (const t of safeTiles) {
      if (reachableVal >= quota) break;
      const tier = LOOT_TIERS[2];
      usedLootKeys.add(t.ty * gw + t.tx);
      map.loot.push({
        id: map.loot.length + 1,
        x: (t.tx + 0.5) * TILE,
        y: (t.ty + 0.5) * TILE,
        tx: t.tx,
        ty: t.ty,
        collected: false,
        ...tier,
      });
      reachableVal += tier.value;
    }
  }

  const expectedMonsters = getTotalMonsterCount(sectorConfig);
  const expectedWardens = sectorConfig?.wardens || 0;
  const seenSpawn = new Set((map.monsterSpawns || []).map((ms) => ms.ty * gw + ms.tx));
  let bossSpawns = (map.monsterSpawns || []).filter((ms) => ms.isBossSpawn).length;
  if ((map.monsterSpawns || []).length < expectedMonsters || bossSpawns < expectedWardens) {
    const candidates = (map.walkableTiles || [])
      .filter(
        (t) =>
          stdDist[t.ty * gw + t.tx] !== -1 &&
          !doorKeys.has(t.ty * gw + t.tx) &&
          !seenSpawn.has(t.ty * gw + t.tx) &&
          Math.hypot(t.tx - startTx, t.ty - startTy) >= 4.5
      )
      .sort((a, b) => b.d - a.d);
    for (const t of candidates) {
      if (map.monsterSpawns.length >= expectedMonsters) break;
      seenSpawn.add(t.ty * gw + t.tx);
      const isBoss = bossSpawns < expectedWardens;
      if (isBoss) bossSpawns++;
      map.monsterSpawns.push({
        x: (t.tx + 0.5) * TILE,
        y: (t.ty + 0.5) * TILE,
        tx: t.tx,
        ty: t.ty,
        isBossSpawn: isBoss,
      });
    }
  }
}

export function generateMap(sectorConfig, rng = Math.random) {
  const MAX_ATTEMPTS = 12;
  let bestMap = null;
  let bestErrorCount = Infinity;
  const failureReasons = [];

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const candidate = buildMapOnce(sectorConfig, rng);
    const validation = validateGeneratedMap(candidate, sectorConfig);
    if (validation.valid) {
      candidate.validation = {
        ...validation,
        attempts: attempt + 1,
        failureReasons,
        fallbackUsed: false,
      };
      return candidate;
    }
    for (const err of validation.errors) {
      if (!failureReasons.includes(err)) {
        failureReasons.push(err);
      }
    }
    if (validation.errors.length < bestErrorCount) {
      bestErrorCount = validation.errors.length;
      bestMap = candidate;
    }
  }

  // Deterministic repair pass on closest candidate
  if (bestMap) {
    repairCandidateMap(bestMap, sectorConfig, rng);
    const repairedValidation = validateGeneratedMap(bestMap, sectorConfig);
    if (repairedValidation.valid) {
      bestMap.validation = {
        ...repairedValidation,
        attempts: MAX_ATTEMPTS,
        failureReasons,
        fallbackUsed: false,
      };
      return bestMap;
    }
    for (const err of repairedValidation.errors) {
      if (!failureReasons.includes(err)) {
        failureReasons.push(err);
      }
    }
  }

  // Guaranteed deterministic fallback layout if all procedural attempts + repairs still fail
  const fallbackMap = buildGuaranteedFallbackMap(sectorConfig, rng, failureReasons);
  fallbackMap.validation.attempts = MAX_ATTEMPTS;
  return fallbackMap;
}

export function generateTutorialMap(sectorConfig) {
  const gw = 18;
  const gh = 12;
  const grid = Array.from({ length: gh }, () => Array(gw).fill(1));
  const biome = getBiomeForSector(0);

  // Room 1: Lift Bay (left)
  carveRect(grid, 1, 2, 5, 8, gw, gh);
  // Central doorway at (6, 5)
  grid[5][6] = 0;
  // Room 2: Training Storage (right)
  carveRect(grid, 7, 2, 9, 8, gw, gh);
  // Central pillar for stealth/shadow practice
  grid[5][11] = 1;
  grid[6][11] = 1;

  const dist = computeDistances(grid, 3, 5, gw, gh);
  const walkableTiles = [];
  for (let ty = 1; ty < gh - 1; ty++) {
    for (let tx = 1; tx < gw - 1; tx++) {
      if (grid[ty][tx] === 0) walkableTiles.push({ tx, ty, d: dist[ty * gw + tx] });
    }
  }

  const lift = {
    tx: 3,
    ty: 5,
    x: 3.5 * TILE,
    y: 5.5 * TILE,
    consoleX: 2.0 * TILE,
    consoleY: 3.5 * TILE,
    halfSize: TILE * 1.25,
  };

  const doors = [makeDoor(1, 6, 5, false, false)];
  const hazards = [
    { id: 1, tx: 8, ty: 5, x: 8.5 * TILE, y: 5.5 * TILE, r: 20, type: 'glass', cooldown: 0 },
  ];
  const steamVents = [
    { id: 1, tx: 9, ty: 8, x: 9.5 * TILE, y: 8.5 * TILE, r: 58, phase: 0, active: true },
  ];
  const lockers = [
    { id: 1, tx: 8, ty: 2, x: 8.5 * TILE, y: 2.5 * TILE, facing: Math.PI / 2 },
  ];
  const loot = [
    {
      id: 1,
      tx: 14,
      ty: 5,
      x: 14.5 * TILE,
      y: 5.5 * TILE,
      collected: false,
      name: 'Fusion Cell',
      rarity: 'uncommon',
      value: 140,
      weight: 0.14,
      color: '#f59e0b',
      radius: 11,
    },
  ];
  const batteries = [
    { id: 1, tx: 4, ty: 8, x: 4.5 * TILE, y: 8.5 * TILE, collected: false },
  ];
  const monsterSpawns = [{ x: 14.5 * TILE, y: 8.5 * TILE, tx: 14, ty: 8 }];

  return {
    gridW: gw,
    gridH: gh,
    width: gw * TILE,
    height: gh * TILE,
    biome,
    isTutorial: true,
    revision: 0,
    grid,
    rooms: [
      { id: 0, name: 'TRAINING LIFT', x: 1, y: 2, w: 5, h: 8, cx: 3, cy: 5 },
      { id: 1, name: 'TEST VAULT', x: 7, y: 2, w: 9, h: 8, cx: 11, cy: 5 },
    ],
    segments: buildMergedSegments(grid, gw, gh),
    segmentsDirty: true,
    cachedSegments: null,
    doors,
    breaker: null,
    hazards,
    steamVents,
    terminals: [
      { id: 1, tx: 12, ty: 3, x: 12.5 * TILE, y: 3.5 * TILE, used: false },
    ],
    traps: [
      { id: 1, tx: 10, ty: 2, x: 10.5 * TILE, y: 2.5 * TILE, armed: true },
    ],
    keycards: [],
    ceilingLights: [
      { id: 1, x: 3.5 * TILE, y: 5.5 * TILE, r: 95, color: '#f59e0b', phase: 1.5, broken: true, lit: 0 },
    ],
    props: [
      { id: 1, x: 10.5 * TILE, y: 3.5 * TILE, kind: 'crate', angle: 0.2 },
      { id: 2, x: 13.5 * TILE, y: 4.5 * TILE, kind: 'blood', angle: 1.1 },
    ],
    walkableTiles,
    lift,
    loot,
    batteries,
    lockers,
    monsterSpawns,
    decals: [],
    facilityObjective: null,
    objectiveNodes: [],
    documents: [],
    bossPylons: [],
    secretWalls: [],
    playerStart: { x: 3.5 * TILE, y: 5.5 * TILE },
    explored: new Uint8Array(gw * gh),
  };
}

export function resolveCircleWorldCollision(map, x, y, radius, ignoreDoors = false) {
  let nx = x;
  let ny = y;
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;

  const collideRect = (rx, ry, rw, rh, horizontal) => {
    const closestX = Math.max(rx, Math.min(nx, rx + rw));
    const closestY = Math.max(ry, Math.min(ny, ry + rh));
    const dx = nx - closestX;
    const dy = ny - closestY;
    const d2 = dx * dx + dy * dy;
    if (d2 < radius * radius) {
      const d = Math.sqrt(d2);
      if (d > 0.0001) {
        const overlap = radius - d;
        nx += (dx / d) * overlap;
        ny += (dy / d) * overlap;
      } else if (horizontal) {
        nx += nx < rx + rw * 0.5 ? -radius : radius;
      } else {
        ny += ny < ry + rh * 0.5 ? -radius : radius;
      }
    }
  };

  const resolveAxis = (horizontal) => {
    const minTx = Math.max(0, Math.floor((nx - radius) / TILE) - 1);
    const maxTx = Math.min(gw - 1, Math.floor((nx + radius) / TILE) + 1);
    const minTy = Math.max(0, Math.floor((ny - radius) / TILE) - 1);
    const maxTy = Math.min(gh - 1, Math.floor((ny + radius) / TILE) + 1);

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!isWall(map, tx, ty)) continue;
        collideRect(tx * TILE, ty * TILE, TILE, TILE, horizontal);
      }
    }

    if (!ignoreDoors && map.doors) {
      for (let i = 0; i < map.doors.length; i++) {
        const d = map.doors[i];
        if (d.open || d.broken) continue;
        const thick = 10;
        if (d.horizontal) {
          collideRect(d.tx * TILE, d.y - thick * 0.5, TILE, thick, horizontal);
        } else {
          collideRect(d.x - thick * 0.5, d.ty * TILE, thick, TILE, horizontal);
        }
      }
    }
  };

  resolveAxis(true);
  resolveAxis(false);
  return { x: nx, y: ny };
}

const BFS_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function isCorridorClearForMonster(map, x1, y1, x2, y2, blockedSet, gw, gh, clearance = 13) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return true;
  const steps = Math.max(2, Math.ceil(dist / 10));
  const nx = (-dy / dist) * clearance;
  const ny = (dx / dist) * clearance;

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    for (let side = -1; side <= 1; side++) {
      const px = cx + nx * side;
      const py = cy + ny * side;
      const tx = Math.floor(px / TILE);
      const ty = Math.floor(py / TILE);
      if (tx <= 0 || ty <= 0 || tx >= gw - 1 || ty >= gh - 1) return false;
      if (map.grid[ty][tx] !== 0) return false;
      if (blockedSet && blockedSet.has(ty * gw + tx)) return false;
    }
  }
  return true;
}

export function bfsNextStep(map, sx, sy, gx, gy, options = false) {
  const allowLockedDoors =
    typeof options === 'object' && options !== null
      ? Boolean(options.allowLockedDoors)
      : Boolean(options);
  const avoidClosedDoors =
    typeof options === 'object' && options !== null ? Boolean(options.avoidClosedDoors) : false;
  const smoothPath =
    typeof options === 'object' && options !== null && options.smooth !== undefined
      ? Boolean(options.smooth)
      : true;

  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  const stx = Math.max(1, Math.min(gw - 2, Math.floor(sx / TILE)));
  const sty = Math.max(1, Math.min(gh - 2, Math.floor(sy / TILE)));
  const gtx = Math.max(1, Math.min(gw - 2, Math.floor(gx / TILE)));
  const gty = Math.max(1, Math.min(gh - 2, Math.floor(gy / TILE)));

  if (stx === gtx && sty === gty) {
    return { x: gx, y: gy, reachable: true };
  }
  if (map.grid[gty][gtx] !== 0) {
    return null;
  }

  let blockedSet = null;
  if (map.doors) {
    for (let i = 0; i < map.doors.length; i++) {
      const d = map.doors[i];
      if (d.open || d.broken) continue;
      if ((!allowLockedDoors && d.locked) || avoidClosedDoors) {
        if (!blockedSet) blockedSet = new Set();
        blockedSet.add(d.ty * gw + d.tx);
      }
    }
  }

  const total = gw * gh;
  let scratch = map._bfsScratch;
  if (
    !scratch ||
    scratch.total !== total ||
    !(scratch.parent instanceof Int32Array) ||
    !(scratch.visited instanceof Uint8Array) ||
    !(scratch.queue instanceof Int32Array)
  ) {
    scratch = {
      total,
      parent: new Int32Array(total),
      visited: new Uint8Array(total),
      queue: new Int32Array(total),
    };
    map._bfsScratch = scratch;
  }
  const { parent, visited, queue } = scratch;
  parent.fill(-1);
  visited.fill(0);

  let head = 0;
  let tail = 0;

  const startIdx = sty * gw + stx;
  const goalIdx = gty * gw + gtx;
  if (blockedSet && blockedSet.has(goalIdx)) {
    return null;
  }
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  let found = false;
  while (head < tail) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % gw;
    const cy = (cur - cx) / gw;
    for (let i = 0; i < 4; i++) {
      const nx = cx + BFS_DIRS[i][0];
      const ny = cy + BFS_DIRS[i][1];
      if (nx <= 0 || ny <= 0 || nx >= gw - 1 || ny >= gh - 1) continue;
      if (map.grid[ny][nx] !== 0) continue;
      const nIdx = ny * gw + nx;
      if (blockedSet && blockedSet.has(nIdx)) continue;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue[tail++] = nIdx;
    }
  }

  if (!found) {
    return null;
  }

  // Reconstruct tile chain from start -> goal for smooth corner-safe lookahead
  const chain = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    chain.push(cur);
    cur = parent[cur];
  }
  if (chain.length === 0) {
    return { x: gx, y: gy, reachable: true };
  }
  chain.reverse();

  let chosenIdx = chain[0];
  let chosenX = ((chosenIdx % gw) + 0.5) * TILE;
  let chosenY = (((chosenIdx - (chosenIdx % gw)) / gw) + 0.5) * TILE;

  if (smoothPath && chain.length > 1) {
    const maxLook = Math.min(chain.length - 1, 4);
    for (let k = maxLook; k >= 1; k--) {
      const idx = chain[k];
      const tx = idx % gw;
      const ty = (idx - tx) / gw;
      const wx = idx === goalIdx ? gx : (tx + 0.5) * TILE;
      const wy = idx === goalIdx ? gy : (ty + 0.5) * TILE;
      if (isCorridorClearForMonster(map, sx, sy, wx, wy, blockedSet, gw, gh, 14)) {
        chosenX = wx;
        chosenY = wy;
        break;
      }
    }
  } else if (chosenIdx === goalIdx) {
    chosenX = gx;
    chosenY = gy;
  }

  return {
    x: chosenX,
    y: chosenY,
    reachable: true,
  };
}
