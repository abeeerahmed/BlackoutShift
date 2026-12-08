import { randInt } from './rng.js';
import { getBiomeForSector } from './upgrades.js';

export const GRID_W = 28;
export const GRID_H = 22;
export const TILE = 48;

const ROOM_NAMES = [
  'LIFT BAY',
  'GENERATOR HALL',
  'CRYO STORAGE',
  'REACTOR WING',
  'SECURITY POST',
  'BIO LAB',
  'COOLANT VAULT',
  'TURBINE ROOM',
  'SUB-DEPOT',
  'MAINTENANCE BAY',
];

const LOOT_TIERS = [
  { name: 'Data Drive', rarity: 'common', value: 45, weight: 0.06, color: '#38bdf8', radius: 9 },
  { name: 'Fusion Cell', rarity: 'uncommon', value: 90, weight: 0.14, color: '#f59e0b', radius: 11 },
  { name: 'Reactor Core', rarity: 'rare', value: 165, weight: 0.24, color: '#fb7185', radius: 13 },
];

export const LOOT_RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export function getLootRarity(item) {
  if (!item || typeof item !== 'object') return 'common';
  if (typeof item.rarity === 'string' && LOOT_RARITY_ORDER.includes(item.rarity)) {
    return item.rarity;
  }
  if (item.name === 'Relic Core') return 'legendary';
  if (item.name === 'Prototype Core') return 'epic';
  if (item.name === 'Reactor Core') return 'rare';
  if (item.name === 'Fusion Cell') return 'uncommon';
  if (item.name === 'Data Drive') return 'common';
  const val = Number(item.value) || 0;
  if (val >= 260) return 'legendary';
  if (val >= 195) return 'epic';
  if (val >= 145) return 'rare';
  if (val >= 75) return 'uncommon';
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

export function generateMap(sectorConfig, rng = Math.random) {
  const gw = GRID_W;
  const gh = GRID_H;
  const grid = Array.from({ length: gh }, () => Array(gw).fill(1));
  const rooms = [];
  const biome = sectorConfig.biome || getBiomeForSector(sectorConfig.sector);

  const liftRoom = {
    id: 0,
    name: ROOM_NAMES[0],
    x: 2,
    y: 2,
    w: 5,
    h: 5,
    cx: 4,
    cy: 4,
  };
  rooms.push(liftRoom);
  carveRect(grid, liftRoom.x, liftRoom.y, liftRoom.w, liftRoom.h, gw, gh);

  const targetRooms = randInt(rng, 8, 10);
  let attempts = 0;
  while (rooms.length < targetRooms && attempts < 150) {
    attempts++;
    const w = randInt(rng, 4, 6);
    const h = randInt(rng, 4, 5);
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
      name: ROOM_NAMES[rooms.length % ROOM_NAMES.length],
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
    const cWidth = i % 2 === 1 ? 1 : 2;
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
    consoleX: (liftRoom.x + 1.5) * TILE,
    consoleY: (liftRoom.y + 1.5) * TILE,
    halfSize: TILE * 1.35,
  };

  const occupied = new Set();
  occupied.add(liftRoom.cy * gw + liftRoom.cx);
  occupied.add((liftRoom.y + 1) * gw + (liftRoom.x + 1));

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

  for (let i = 0; i < shuffledCandidates.length && doors.length < 7; i++) {
    const dc = shuffledCandidates[i];
    const k = dc.ty * gw + dc.tx;
    if (occupied.has(k)) continue;
    const nearDoor = doors.some((d) => Math.hypot(d.tx - dc.tx, d.ty - dc.ty) < 3);
    if (nearDoor) continue;
    occupied.add(k);
    doors.push(makeDoor(doors.length + 1, dc.tx, dc.ty, dc.horizontal, false));
  }

  // Spawn Loot (Relic Core in Sector 3+ Vaults, Prototype Core in Sector 1-2 Vaults)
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
      const isRelic = sectorConfig.sector >= 3;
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
  while (
    (totalLootValue < sectorConfig.lootTargetTotal || loot.length < 6) &&
    lootCandidates.length > 0 &&
    lootSafety < 220
  ) {
    lootSafety++;
    const pick = lootCandidates[randInt(rng, 0, lootCandidates.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);

    let tierIdx = 0;
    const roll = rng();
    if (pick.d > 15 && roll < 0.28) tierIdx = 2;
    else if (roll < 0.50) tierIdx = 1;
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

  // Batteries (2-3)
  const batteries = [];
  const batteryCount = randInt(rng, 2, 3);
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
  const targetLockers = randInt(rng, 6, 8);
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
  const targetHazards = randInt(rng, 5, 8);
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
  const targetVents = randInt(rng, 3, 5);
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

  // Monster spawns far from Lift Bay (and not behind locked vault)
  const farTiles = walkableTiles.filter(
    (t) => t.d >= 12 && stdDist[t.ty * gw + t.tx] !== -1
  );
  const spawnPool =
    farTiles.length > 0
      ? farTiles
      : walkableTiles.filter((t) => t.d >= 7 && stdDist[t.ty * gw + t.tx] !== -1);
  const monsterSpawns = [];
  const totalMonsters =
    sectorConfig.stalkers + sectorConfig.watchers + (sectorConfig.husks || 0) + (sectorConfig.lurkers || 0);
  for (let i = 0; i < totalMonsters; i++) {
    const pick =
      spawnPool[randInt(rng, 0, spawnPool.length - 1)] ||
      walkableTiles[walkableTiles.length - 1];
    occupied.add(pick.ty * gw + pick.tx);
    monsterSpawns.push({
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      tx: pick.tx,
      ty: pick.ty,
    });
  }

  // Security CCTV Terminals (1-2)
  const terminals = [];
  const termPool = walkableTiles.filter((t) => t.d >= 5 && stdDist[t.ty * gw + t.tx] !== -1 && !occupied.has(t.ty * gw + t.tx));
  const targetTerms = randInt(rng, 1, 2);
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

  // Floor Shock Traps (2-4, never near monster spawns)
  const traps = [];
  const trapPool = walkableTiles.filter(
    (t) =>
      t.d >= 6 &&
      stdDist[t.ty * gw + t.tx] !== -1 &&
      !occupied.has(t.ty * gw + t.tx) &&
      !monsterSpawns.some((ms) => Math.hypot(ms.tx - t.tx, ms.ty - t.ty) < 2)
  );
  const targetTraps = randInt(rng, 2, 4);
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

  // Storytelling room props (crates, blood smears, dead monitors)
  const props = [];
  const propPool = walkableTiles.filter((t) => t.d >= 3 && !occupied.has(t.ty * gw + t.tx));
  const targetProps = randInt(rng, 6, 10);
  for (let i = 0; i < propPool.length * 2 && props.length < targetProps; i++) {
    if (propPool.length === 0) break;
    const pick = propPool[randInt(rng, 0, propPool.length - 1)];
    const k = pick.ty * gw + pick.tx;
    if (occupied.has(k)) continue;
    occupied.add(k);
    const rRoll = rng();
    const kind = rRoll < 0.48 ? 'crate' : rRoll < 0.8 ? 'blood' : 'monitor';
    props.push({
      id: props.length + 1,
      x: (pick.tx + 0.5) * TILE,
      y: (pick.ty + 0.5) * TILE,
      kind,
      angle: rng() * Math.PI * 2,
    });
  }

  return {
    gridW: gw,
    gridH: gh,
    width: gw * TILE,
    height: gh * TILE,
    biome,
    isTutorial: false,
    grid,
    rooms,
    segments,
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
    playerStart: {
      x: (liftRoom.cx + 0.5) * TILE,
      y: (liftRoom.cy + 0.5) * TILE,
    },
    explored: new Uint8Array(gw * gh),
  };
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

export function bfsNextStep(map, sx, sy, gx, gy, allowLockedDoors = false) {
  const gw = map.gridW || GRID_W;
  const gh = map.gridH || GRID_H;
  const stx = Math.max(1, Math.min(gw - 2, Math.floor(sx / TILE)));
  const sty = Math.max(1, Math.min(gh - 2, Math.floor(sy / TILE)));
  const gtx = Math.max(1, Math.min(gw - 2, Math.floor(gx / TILE)));
  const gty = Math.max(1, Math.min(gh - 2, Math.floor(gy / TILE)));

  if (stx === gtx && sty === gty) {
    return { x: gx, y: gy };
  }

  const lockedSet = new Set();
  if (!allowLockedDoors && map.doors) {
    for (const d of map.doors) {
      if (d.locked && !d.open && !d.broken) {
        lockedSet.add(d.ty * gw + d.tx);
      }
    }
  }

  const total = gw * gh;
  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const startIdx = sty * gw + stx;
  const goalIdx = gty * gw + gtx;
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let found = false;
  while (head < tail) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % gw;
    const cy = Math.floor(cur / gw);
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx <= 0 || ny <= 0 || nx >= gw - 1 || ny >= gh - 1) continue;
      if (map.grid[ny][nx] !== 0) continue;
      const nIdx = ny * gw + nx;
      if (lockedSet.has(nIdx)) continue;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue[tail++] = nIdx;
    }
  }

  if (!found) {
    return { x: gx, y: gy };
  }

  let step = goalIdx;
  while (parent[step] !== -1 && parent[step] !== startIdx) {
    step = parent[step];
  }
  const ntx = step % gw;
  const nty = Math.floor(step / gw);
  return {
    x: (ntx + 0.5) * TILE,
    y: (nty + 0.5) * TILE,
  };
}
