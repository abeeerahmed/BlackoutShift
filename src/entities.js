import {
  GRID_W,
  GRID_H,
  TILE,
  bfsNextStep,
  getActiveSegments,
  getLootRarity,
  invalidateSegments,
  rebuildWallSegments,
  resolveCircleWorldCollision,
} from './map.js';
import { hasLineOfSight, normalizeAngle, pointInCone } from './raycast.js';
import {
  classifySoundWave,
  getItemSoundRippleSpec,
  getMonsterSoundRippleSpec,
} from './soundWaves.js';
import { advanceFacilityObjective } from './facilityObjectives.js';
import { maybeMutateMonsterVariant, RARE_RELIC_CATALOG } from './secretsEncounters.js';
import { revealFogOfWar } from './fogOfWar.js';
import { getOverQuotaTier } from './upgrades.js';
import { computeDirectiveModifiers } from './progressionSystems.js';
import {
  getActiveAnomalyModifiers,
  pickMidShiftAnomaly,
  stepBoltPhysics,
} from './gameplayCraft.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function computeSpatial(px, py, sx, sy, maxHear = 620, activeSegs = null) {
  const dx = sx - px;
  const dy = sy - py;
  const dist = Math.hypot(dx, dy);
  const pan = Math.max(-0.95, Math.min(0.95, dx / 260));
  const distFactor = Math.max(0.05, Math.min(1, 1 - dist / maxHear));
  const occluded = activeSegs ? !hasLineOfSight(px, py, sx, sy, activeSegs) : false;
  return { pan, distFactor, occluded };
}

function lineIntersectsCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy + 1e-8;
  const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / l2));
  return Math.hypot(x1 + t * dx - cx, y1 + t * dy - cy) <= r;
}

export function getBeamParams(state) {
  const mode = state.player.beamMode || 'normal';
  const multRange = mode === 'high' ? 1.32 : mode === 'stealth' ? 0.56 : 1.0;
  const multAngle = mode === 'high' ? 0.78 : mode === 'stealth' ? 0.86 : 1.0;
  const multDrain = mode === 'high' ? 1.85 : mode === 'stealth' ? 0.42 : 1.0;
  const anomMods = getActiveAnomalyModifiers(state.envEvent);
  return {
    range: state.stats.beamRange * multRange * (anomMods.beamRangeMult || 1),
    halfAngle: state.stats.beamHalfAngle * multAngle,
    drainRate: state.stats.batteryDrainRate * multDrain,
    mode,
  };
}

export function createRunState(map, sectorConfig, stats, inventory = {}, rng = Math.random) {
  const dirMods = computeDirectiveModifiers(sectorConfig.directives || []);
  const effectiveStats = { ...stats };
  if (sectorConfig.contract?.id === 'fog') {
    effectiveStats.beamRange = Math.round(stats.beamRange * 0.85);
  }
  if (dirMods.batteryDrainMult && dirMods.batteryDrainMult !== 1) {
    effectiveStats.batteryDrainRate = (effectiveStats.batteryDrainRate || 1.65) * dirMods.batteryDrainMult;
  }
  // Face player toward the most open cardinal direction at spawn so the flashlight doesn't shine into a wall
  let initialAim = 0;
  {
    const ptx = Math.floor(map.playerStart.x / TILE);
    const pty = Math.floor(map.playerStart.y / TILE);
    const gw0 = map.gridW || GRID_W;
    const gh0 = map.gridH || GRID_H;
    const dirs = [
      { dx: 1, dy: 0, ang: 0 },
      { dx: 0, dy: 1, ang: Math.PI * 0.5 },
      { dx: -1, dy: 0, ang: Math.PI },
      { dx: 0, dy: -1, ang: -Math.PI * 0.5 },
    ];
    let bestScore = -1;
    for (const d of dirs) {
      let openTiles = 0;
      for (let step = 1; step <= 6; step++) {
        const nx = ptx + d.dx * step;
        const ny = pty + d.dy * step;
        if (nx <= 0 || ny <= 0 || nx >= gw0 - 1 || ny >= gh0 - 1 || map.grid[ny][nx] !== 0) break;
        openTiles++;
      }
      if (openTiles > bestScore) {
        bestScore = openTiles;
        initialAim = d.ang;
      }
    }
  }
  const player = {
    x: map.playerStart.x,
    y: map.playerStart.y,
    vx: 0,
    vy: 0,
    radius: 13,
    aimAngle: initialAim,
    visualAngle: initialAim,
    beamMode: 'normal',
    flashlightOn: true,
    hasKeycard: false,
    disarmCount: 0,
    hackCount: 0,
    usedVault: false,
    usedKeycardVault: false,
    slowTimer: 0,
    hp: stats.maxHp || 2,
    maxHp: stats.maxHp || 2,
    invulnTimer: 0,
    lootGrabbedCount: 0,
    lastLootTime: -99,
    lootCombo: 0,
    battery: 100,
    stamina: stats.maxStamina,
    maxStamina: stats.maxStamina,
    crouching: false,
    sneakExhausted: false,
    sneakCooldown: 0,
    sprinting: false,
    hidingLocker: null,
    bagItems: [],
    bagValue: 0,
    scrapValue: 0,
    carryWeight: 0,
    decoys: stats.startingDecoys,
    sonarCooldown: 0,
    sonarMaxCooldown: stats.sonarCooldown,
    sonarRange: stats.sonarRange,
    stepTimer: 0,
    walkPhase: 0,
    noiseLevel: 'QUIET',
    noiseMeter: 0,
    wetTimer: 0,
    adrenalineTimer: 0,
    freeBeamTimer: 0,
    interactBufferTimer: 0,
    channel: null,
    // Free Operator shift bonus charges are consumed FIRST before touching paid Active Belt stock!
    shiftBonus: {
      flare: !map.isTutorial && stats.bonusItem === 'flare' ? Math.max(1, stats.bonusItemQty || 1) : 0,
      emp: !map.isTutorial && stats.bonusItem === 'emp' ? Math.max(1, stats.bonusItemQty || 1) : 0,
      cell: !map.isTutorial && stats.bonusItem === 'cell' ? Math.max(1, stats.bonusItemQty || 1) : 0,
      adrenaline: !map.isTutorial && stats.bonusItem === 'adrenaline' ? Math.max(1, stats.bonusItemQty || 1) : 0,
      sensor: !map.isTutorial && stats.bonusItem === 'sensor' ? Math.max(1, stats.bonusItemQty || 1) : 0,
      smoke: !map.isTutorial && stats.bonusItem === 'smoke' ? Math.max(1, stats.bonusItemQty || 1) : 0,
    },
    inventory: {
      flare: (inventory.flare || 0) + (!map.isTutorial && stats.bonusItem === 'flare' ? Math.max(1, stats.bonusItemQty || 1) : 0),
      emp: (inventory.emp || 0) + (!map.isTutorial && stats.bonusItem === 'emp' ? Math.max(1, stats.bonusItemQty || 1) : 0),
      cell: (inventory.cell || 0) + (!map.isTutorial && stats.bonusItem === 'cell' ? Math.max(1, stats.bonusItemQty || 1) : 0),
      adrenaline: (inventory.adrenaline || 0) + (!map.isTutorial && stats.bonusItem === 'adrenaline' ? Math.max(1, stats.bonusItemQty || 1) : 0),
      sensor: (inventory.sensor || 0) + (!map.isTutorial && stats.bonusItem === 'sensor' ? Math.max(1, stats.bonusItemQty || 1) : 0),
      smoke: (inventory.smoke || 0) + (!map.isTutorial && stats.bonusItem === 'smoke' ? Math.max(1, stats.bonusItemQty || 1) : 0),
    },
  };

  const monsters = [];
  const gw = map.gridW || GRID_W;
  const usedSpawnKeys = new Set();
  const doorKeys = new Set((map.doors || []).map((d) => d.ty * gw + d.tx));
  const spawnPool = Array.isArray(map.monsterSpawns) ? map.monsterSpawns : [];

  const keyFor = (sp) => {
    const tx = sp.tx ?? Math.floor(sp.x / TILE);
    const ty = sp.ty ?? Math.floor(sp.y / TILE);
    return ty * gw + tx;
  };

  const claimUniqueSpawn = (preferBoss = false) => {
    // 1. Prefer explicitly tagged boss spawn for Wardens
    if (preferBoss) {
      for (let i = 0; i < spawnPool.length; i++) {
        const sp = spawnPool[i];
        const k = keyFor(sp);
        if (sp.isBossSpawn && !usedSpawnKeys.has(k)) {
          usedSpawnKeys.add(k);
          return sp;
        }
      }
      // Otherwise choose the farthest unused pre-selected spawn from playerStart
      let bestSp = null;
      let bestD = -1;
      for (let i = 0; i < spawnPool.length; i++) {
        const sp = spawnPool[i];
        const k = keyFor(sp);
        if (usedSpawnKeys.has(k)) continue;
        const d = Math.hypot(sp.x - map.playerStart.x, sp.y - map.playerStart.y);
        if (d > bestD) {
          bestD = d;
          bestSp = sp;
        }
      }
      if (bestSp) {
        usedSpawnKeys.add(keyFor(bestSp));
        return bestSp;
      }
    }

    // 2. Normal monsters claim the next unused non-boss spawn (or any unused spawn)
    for (let i = 0; i < spawnPool.length; i++) {
      const sp = spawnPool[i];
      const k = keyFor(sp);
      if (!sp.isBossSpawn && !usedSpawnKeys.has(k)) {
        usedSpawnKeys.add(k);
        return sp;
      }
    }
    for (let i = 0; i < spawnPool.length; i++) {
      const sp = spawnPool[i];
      const k = keyFor(sp);
      if (!usedSpawnKeys.has(k)) {
        usedSpawnKeys.add(k);
        return sp;
      }
    }

    // 3. Safe fallback if custom/test map supplied fewer spawn entries than monsters:
    // find the farthest unused open tile from playerStart & existing monsters (never stack!).
    const fallbackTiles = (map.walkableTiles || [])
      .filter((t) => {
        const k = t.ty * gw + t.tx;
        if (usedSpawnKeys.has(k) || doorKeys.has(k)) return false;
        const wx = (t.tx + 0.5) * TILE;
        const wy = (t.ty + 0.5) * TILE;
        return Math.hypot(wx - map.playerStart.x, wy - map.playerStart.y) >= TILE * 6.5;
      })
      .sort((a, b) => (b.d || 0) - (a.d || 0));

    if (fallbackTiles.length > 0) {
      const pick = fallbackTiles[0];
      usedSpawnKeys.add(pick.ty * gw + pick.tx);
      return {
        x: (pick.tx + 0.5) * TILE,
        y: (pick.ty + 0.5) * TILE,
        tx: pick.tx,
        ty: pick.ty,
      };
    }
    return null;
  };

  const sectorNum = Math.max(0, sectorConfig.sector || 0);
  const diffScale = Math.min(1, Math.max(0, sectorNum - 1) / 6);
  const aiSpeedMult = Math.max(0.85, Number(sectorConfig.aiSpeedMult) || 1);
  const aiHearingMult = Math.max(0.85, Number(sectorConfig.hearingMult) || 1);
  const aiSearchMult = Math.max(0.85, Number(sectorConfig.searchDurationMult) || 1);
  const aiDoorBashMult = Math.max(0.85, Number(sectorConfig.doorBashMult) || 1);
  const gazeScale = 1 + Math.max(0, aiHearingMult - 1) * 0.45;
  const bonusSearchPts = aiSearchMult >= 1.25 ? 1 : 0;
  const makeAiMemory = (sp, type) => {
    const searchBaseByType = {
      warden: 6.2,
      stalker: 5.0,
      watcher: 4.8,
      husk: 4.0,
      lurker: 3.2,
    };
    const searchPtsByType = {
      warden: 4,
      stalker: 3,
      watcher: 3,
      husk: 2,
      lurker: 2,
    };
    return {
      vx: 0,
      vy: 0,
      roarTimer: 0,
      lungeTimer: 0,
      alertCueTimer: 0,
      gazeRange: Math.round(280 * gazeScale),
      gazeHalfAngle: Math.min(0.72, 0.58 + Math.max(0, aiSpeedMult - 1) * 0.25),
      dazzled: false,
      patrolScanTimer: 0,
      reDisguiseCooldown: 0,
      postStunOverdrive: false,
      lastKnownX: sp.x,
      lastKnownY: sp.y,
      searchWaypoints: [],
      searchDurationBase: ((searchBaseByType[type] || 4.2) + diffScale * 1.6) * aiSearchMult,
      searchMaxPoints: (searchPtsByType[type] || 3) + bonusSearchPts,
      searchPauseTimer: 0,
      searchBaseAngle: 0,
      stuckTimer: 0,
      lastProgressX: sp.x,
      lastProgressY: sp.y,
      hearingMult: (1 + diffScale * 0.2) * aiHearingMult,
      doorBashMult: aiDoorBashMult,
    };
  };

  for (let i = 0; i < (sectorConfig.wardens || 0); i++) {
    const sp = claimUniqueSpawn(true);
    if (!sp) break;
    const wAng = rng() * Math.PI * 2;
    monsters.push({
      id: `warden-${i + 1}`,
      type: 'warden',
      isBoss: true,
      x: sp.x,
      y: sp.y,
      radius: 18,
      angle: wAng,
      visualAngle: wAng,
      state: 'PATROL',
      targetX: sp.x,
      targetY: sp.y,
      patrolSpeed: 70 + Math.min(20, sectorNum * 2.2),
      investigateSpeed: 128 + Math.min(24, sectorNum * 3.0),
      searchSpeed: 98 + Math.min(20, sectorNum * 2.4),
      chaseSpeed: 170 + Math.min(24, sectorNum * 3.2),
      roarCooldown: Math.max(4.0, 6.5 / aiSpeedMult),
      stateTimer: 0,
      stepTimer: 0,
      pathTimer: 0,
      cachedStep: null,
      pingTimer: 0,
      stunTimer: 0,
      bashTimer: 0,
      bashing: false,
      wakeTimer: 0,
      frozen: false,
      sawChaseLocker: false,
      wasCloseChase: false,
      trail: [],
      trailTimer: 0,
      ...makeAiMemory(sp, 'warden'),
    });
  }

  for (let i = 0; i < (sectorConfig.stalkers || 0); i++) {
    const sp = claimUniqueSpawn(false);
    if (!sp) break;
    const sAng = rng() * Math.PI * 2;
    monsters.push({
      id: `stalker-${i + 1}`,
      type: 'stalker',
      x: sp.x,
      y: sp.y,
      radius: 15,
      angle: sAng,
      visualAngle: sAng,
      state: 'PATROL',
      targetX: sp.x,
      targetY: sp.y,
      patrolSpeed: (map.isTutorial ? 46 : 72) + Math.min(22, sectorNum * 3.0),
      investigateSpeed: (map.isTutorial ? 82 : 120) + Math.min(28, sectorNum * 4.0),
      searchSpeed: (map.isTutorial ? 66 : 92) + Math.min(22, sectorNum * 3.2),
      chaseSpeed: (map.isTutorial ? 105 : 152) + Math.min(34, sectorNum * 4.8),
      stateTimer: 0,
      stepTimer: 0,
      pathTimer: 0,
      cachedStep: null,
      pingTimer: 0,
      stunTimer: 0,
      bashTimer: 0,
      bashing: false,
      wakeTimer: 0,
      frozen: false,
      sawChaseLocker: false,
      wasCloseChase: false,
      trail: [],
      trailTimer: 0,
      ...makeAiMemory(sp, 'stalker'),
    });
  }

  for (let i = 0; i < (sectorConfig.watchers || 0); i++) {
    const sp = claimUniqueSpawn(false);
    if (!sp) break;
    const wAng = rng() * Math.PI * 2;
    monsters.push({
      id: `watcher-${i + 1}`,
      type: 'watcher',
      x: sp.x,
      y: sp.y,
      radius: 14,
      angle: wAng,
      visualAngle: wAng,
      state: 'PATROL',
      targetX: sp.x,
      targetY: sp.y,
      patrolSpeed: 58 + Math.min(18, sectorNum * 2.2),
      investigateSpeed: 100 + Math.min(22, sectorNum * 3.0),
      searchSpeed: 76 + Math.min(18, sectorNum * 2.4),
      chaseSpeed: 142 + Math.min(28, sectorNum * 4.0),
      stateTimer: 0,
      stepTimer: 0,
      pathTimer: 0,
      cachedStep: null,
      pingTimer: 0,
      stunTimer: 0,
      bashTimer: 0,
      bashing: false,
      wakeTimer: 0,
      frozen: false,
      sawChaseLocker: false,
      wasCloseChase: false,
      trail: [],
      trailTimer: 0,
      ...makeAiMemory(sp, 'watcher'),
    });
  }

  for (let i = 0; i < (sectorConfig.husks || 0); i++) {
    const sp = claimUniqueSpawn(false);
    if (!sp) break;
    const hAng = rng() * Math.PI * 2;
    monsters.push({
      id: `husk-${i + 1}`,
      type: 'husk',
      x: sp.x,
      y: sp.y,
      radius: 14,
      angle: hAng,
      visualAngle: hAng,
      state: 'PATROL',
      targetX: sp.x,
      targetY: sp.y,
      patrolSpeed: 74 + Math.min(18, sectorNum * 2.2),
      investigateSpeed: 138 + Math.min(26, sectorNum * 3.8),
      searchSpeed: 104 + Math.min(22, sectorNum * 3.0),
      chaseSpeed: 178 + Math.min(34, sectorNum * 4.8),
      stateTimer: 0,
      stepTimer: 0,
      pathTimer: 0,
      cachedStep: null,
      pingTimer: 0,
      stunTimer: 0,
      bashTimer: 0,
      bashing: false,
      wakeTimer: 0,
      frozen: false,
      sawChaseLocker: false,
      wasCloseChase: false,
      trail: [],
      trailTimer: 0,
      ...makeAiMemory(sp, 'husk'),
    });
  }

  for (let i = 0; i < (sectorConfig.lurkers || 0); i++) {
    const sp = claimUniqueSpawn(false);
    if (!sp) break;
    const lAng = rng() * Math.PI * 2;
    monsters.push({
      id: `lurker-${i + 1}`,
      type: 'lurker',
      x: sp.x,
      y: sp.y,
      radius: 15,
      angle: lAng,
      visualAngle: lAng,
      state: 'PATROL',
      disguised: true,
      targetX: sp.x,
      targetY: sp.y,
      patrolSpeed: 40 + Math.min(14, sectorNum * 1.8),
      investigateSpeed: 96 + Math.min(20, sectorNum * 2.8),
      searchSpeed: 74 + Math.min(16, sectorNum * 2.2),
      chaseSpeed: 156 + Math.min(30, sectorNum * 4.2),
      stateTimer: 0,
      stepTimer: 0,
      pathTimer: 0,
      cachedStep: null,
      pingTimer: 0,
      stunTimer: 0,
      bashTimer: 0,
      bashing: false,
      wakeTimer: 0,
      frozen: false,
      sawChaseLocker: false,
      wasCloseChase: false,
      trail: [],
      trailTimer: 0,
      ...makeAiMemory(sp, 'lurker'),
    });
  }

  // Apply Threat Tier & Directive speed scaling across spawned hostiles
  if (!map.isTutorial && aiSpeedMult !== 1) {
    for (const m of monsters) {
      m.patrolSpeed = Math.round(m.patrolSpeed * aiSpeedMult);
      m.investigateSpeed = Math.round(m.investigateSpeed * aiSpeedMult);
      m.searchSpeed = Math.round(m.searchSpeed * aiSpeedMult);
      m.chaseSpeed = Math.round(m.chaseSpeed * aiSpeedMult);
    }
  }

  // Roll at most one unusual/rare anomaly variant on non-tutorial sectors
  let mutatedAny = false;
  for (let i = 0; i < monsters.length; i++) {
    if (maybeMutateMonsterVariant(monsters[i], sectorNum, rng, mutatedAny)) {
      mutatedAny = true;
      break;
    }
  }

  const hasBossPylons = Boolean(sectorConfig.isBossSector && (map.bossPylons?.length || 0) > 0);
  const reqPylons = hasBossPylons
    ? Math.min(map.bossPylons.length, Math.max(1, Number(sectorConfig.requiredPylons) || 1))
    : 1;

  // Reveal initial Extraction Lift room and immediate corridor view on frame 0
  revealFogOfWar(map, player, {
    beamRange: effectiveStats.beamRange,
    beamHalfAngle: effectiveStats.beamHalfAngle,
    flashlightOn: player.flashlightOn,
    activeSegs: getActiveSegments(map),
  });

  return {
    phase: 'PLAYING', // PLAYING, DYING, EXTRACTED, DEAD
    paused: false,
    leftLiftBay: false,
    radarJammed: Boolean(dirMods.radarJammed),
    blackoutDirective: Boolean(dirMods.blackoutGrid),
    rng,
    suitId: stats.suitId || 'scavenger',
    customization: stats.customization || null,
    bossStatus: {
      present: (sectorConfig.wardens || 0) > 0,
      stunned: false,
      chasing: false,
      dist: 9999,
      stunTimer: 0,
      phase: 1,
      lockdownActive: hasBossPylons,
      pylonsDischarged: 0,
      requiredPylons: reqPylons,
    },
    bossLockdown: {
      active: hasBossPylons,
      pylonsDischarged: 0,
      requiredPylons: reqPylons,
      phase: 1,
    },
    facilityObjective: map.facilityObjective ? { ...map.facilityObjective } : null,
    powerRestored: false,
    encounteredRareVariants: [],
    collectedRelics: [],
    collectedDocuments: [],
    secretsBreached: 0,
    pylonsDischargedCount: 0,
    chaseIntensity: 0,
    wardenAnnounced: false,
    overQuotaTier: 0,
    sectorConfig,
    stats: effectiveStats,
    map,
    player,
    monsters,
    ripples: [],
    bolts: [],
    lureBeacons: [],
    flares: [],
    sensors: [],
    smokes: [],
    empRings: [],
    particles: [],
    footprints: [],
    floaters: [],
    sonarWaves: [],
    threatPings: [],
    seenTypes: [],
    cctvRevealTimer: 0,
    sonarRevealTimer: 0,
    extraction: {
      active: false,
      timer: sectorConfig.extractDuration,
      alarmTimer: 0,
      doorAnim: 0,
      stage: 'IDLE',
      halfwayAnnounced: false,
      finalHoldAnnounced: false,
      openAnnounced: false,
    },
    envEvent: null,
    envEventCooldown: map.isTutorial ? 9999 : 24 + rng() * 10,
    envBeamFlicker: 0,
    heartbeatTimer: 0,
    lockerBreathTimer: 0,
    watcherStaticTimer: 0,
    closestMonsterDist: 9999,
    watcherFlicker: 0,
    shake: 0,
    hitstopTimer: 0,
    shieldFlashTimer: 0,
    deathTimer: 0,
    killer: null,
    deathReason: '',
    closeCalls: 0,
    stalkerAlerts: 0,
    tutorialStep: 0,
    tutorialObj: null,
    tutorialHint: map.isTutorial
      ? 'WALK & AIM: Drag Left Stick — light aims as you walk!'
      : '',
    prompt: null,
    time: 0,
    events: [],
  };
}

function buildSearchWaypoints(map, originX, originY, rng, count = 3) {
  const candidates = [];
  const searchRadiusPx = TILE * 5.2;

  // Prioritize nearby lockers & doors (monsters check obvious hiding spots & thresholds without cheating)
  if (map.lockers) {
    for (let i = 0; i < map.lockers.length; i++) {
      const l = map.lockers[i];
      const d = Math.hypot(l.x - originX, l.y - originY);
      if (d > 24 && d <= searchRadiusPx) {
        candidates.push({ x: l.x, y: l.y, priority: 2 });
      }
    }
  }
  if (map.doors) {
    for (let i = 0; i < map.doors.length; i++) {
      const dr = map.doors[i];
      if (dr.locked && !dr.open) continue;
      const d = Math.hypot(dr.x - originX, dr.y - originY);
      if (d > 24 && d <= searchRadiusPx) {
        candidates.push({ x: dr.x, y: dr.y, priority: 2 });
      }
    }
  }
  if (map.walkableTiles) {
    for (let i = 0; i < map.walkableTiles.length; i++) {
      const wt = map.walkableTiles[i];
      const wx = (wt.tx + 0.5) * TILE;
      const wy = (wt.ty + 0.5) * TILE;
      const d = Math.hypot(wx - originX, wy - originY);
      if (d >= TILE * 1.5 && d <= searchRadiusPx) {
        candidates.push({ x: wx, y: wy, priority: 1 });
      }
    }
  }

  // Deterministic Fisher-Yates shuffle within priority groups
  const high = candidates.filter((c) => c.priority === 2);
  const normal = candidates.filter((c) => c.priority === 1);
  const shuf = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };
  const ordered = [...shuf(high), ...shuf(normal)];
  const picked = [];
  for (let i = 0; i < ordered.length && picked.length < count; i++) {
    const pt = ordered[i];
    if (picked.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < TILE * 1.6)) continue;
    if (!bfsNextStep(map, originX, originY, pt.x, pt.y)) continue;
    picked.push({ x: pt.x, y: pt.y });
  }
  return picked;
}

function enterSearchState(m, state, originX, originY) {
  const rng = state.rng || Math.random;
  m.state = 'SEARCH';
  m.lastKnownX = originX;
  m.lastKnownY = originY;
  m.sawChaseLocker = false;
  m.searchPauseTimer = 0.45;
  m.searchBaseAngle = m.angle || 0;
  m.stateTimer = m.searchDurationBase || 4.5;
  m.searchWaypoints = buildSearchWaypoints(
    state.map,
    originX,
    originY,
    rng,
    m.searchMaxPoints || 3
  );
  if (m.searchWaypoints.length > 0) {
    const nextWp = m.searchWaypoints.shift();
    m.targetX = nextWp.x;
    m.targetY = nextWp.y;
  } else {
    m.targetX = originX;
    m.targetY = originY;
  }
  m.cachedStep = null;
  m.pathTimer = 0;
}

export function emitRipple(state, x, y, maxRadius, color, source, notifyMonsters = false, options = {}) {
  const wave = classifySoundWave({
    maxRadius,
    source,
    subKind: options.subKind,
    color,
    accentColor: options.accentColor,
    ringCount: options.ringCount,
  });
  if (state.ripples.length >= 48) state.ripples.shift();
  state.ripples.push({
    x,
    y,
    radius: 6,
    maxRadius,
    color: wave.color,
    accentColor: wave.accentColor || wave.color,
    alpha: 0.9,
    source,
    subKind: options.subKind || '',
    monsterType: options.monsterType || '',
    waveform: wave.waveform,
    ringCount: wave.ringCount,
    lineWidth: wave.lineWidth,
    baseAlpha: wave.baseAlpha,
    speedMult: wave.speedMult,
    dash: wave.dash,
    wobbleLobes: wave.wobbleLobes,
    wobbleAmp: wave.wobbleAmp,
    staggered: Boolean(wave.staggered),
    showPropagationBound: Boolean(wave.showPropagationBound),
    glowAlpha: wave.glowAlpha ?? 0.18,
    shockwaveFillAlpha: wave.shockwaveFillAlpha ?? 0,
  });

  if (!notifyMonsters) return;

  for (const m of state.monsters) {
    if (m.stunTimer > 0) continue;
    const d = Math.hypot(m.x - x, m.y - y);
    const hearMult = m.hearingMult || 1;
    if (m.type === 'stalker' || m.type === 'warden') {
      const hearReach = maxRadius * (m.type === 'warden' ? 1.28 : 1.18) * hearMult + 55;
      if (d <= hearReach) {
        const wasPassive = m.state === 'PATROL';
        m.lastKnownX = x;
        m.lastKnownY = y;
        m.searchPauseTimer = 0;
        if (source === 'decoy') {
          m.state = 'INVESTIGATE';
          m.targetX = x;
          m.targetY = y;
          m.stateTimer = 4.6;
          m.searchWaypoints = [];
          m.cachedStep = null;
        } else if (source === 'alarm' || source === 'breaker' || source === 'env_event') {
          if (m.state !== 'CHASE') {
            m.state = 'INVESTIGATE';
            m.targetX = x;
            m.targetY = y;
            m.stateTimer = 4.2;
            m.searchWaypoints = [];
            m.cachedStep = null;
          }
        } else if (source === 'player' || source === 'hazard' || source === 'door') {
          if (d < 165 || maxRadius >= 210) {
            if (m.state !== 'CHASE') state.stalkerAlerts += 1;
            m.state = 'CHASE';
            m.stateTimer = m.type === 'warden' ? 4.0 : 3.2;
          } else if (m.state !== 'CHASE') {
            m.state = 'INVESTIGATE';
            m.stateTimer = 3.6;
          }
          m.targetX = x;
          m.targetY = y;
          m.cachedStep = null;
        }
        if (wasPassive && m.state !== 'PATROL') {
          m.alertCueTimer = 1.25;
          const sp = computeSpatial(state.player.x, state.player.y, m.x, m.y, 620, getActiveSegments(state.map));
          state.events.push({ type: 'monster_alert', monster: m, ...sp });
          state.threatPings.push({
            x: m.x,
            y: m.y,
            color: m.type === 'warden' ? '#f43f5e' : '#ef4444',
            life: 1.5,
            maxLife: 1.5,
          });
        }
      }
    } else if (m.type === 'watcher' || m.type === 'husk') {
      const respondsTo =
        source === 'decoy' ||
        source === 'alarm' ||
        source === 'breaker' ||
        source === 'env_event' ||
        (m.type === 'watcher' && (source === 'hazard' || source === 'door' || (source === 'player' && maxRadius >= 180)));
      const reachMult = source === 'alarm' ? 1.22 : 0.92;
      if (respondsTo && d <= maxRadius * reachMult * hearMult) {
        if (m.state !== 'CHASE') {
          if (m.state === 'PATROL') m.alertCueTimer = 1.1;
          m.state = 'INVESTIGATE';
          m.lastKnownX = x;
          m.lastKnownY = y;
          m.targetX = x;
          m.targetY = y;
          m.stateTimer = source === 'alarm' ? 4.4 : 3.2;
          m.searchPauseTimer = 0;
          m.patrolScanTimer = 0;
          m.cachedStep = null;
        }
      }
    } else if (m.type === 'lurker' && (source === 'alarm' || (!m.disguised && (source === 'hazard' || source === 'decoy')))) {
      const reachMult = source === 'alarm' ? 1.12 : 0.78;
      if (d <= maxRadius * reachMult && m.state !== 'CHASE') {
        if (m.disguised && source === 'alarm') {
          m.disguised = false;
          m.wakeTimer = 0.45;
          m.reDisguiseCooldown = 12;
        }
        if (m.state === 'PATROL') m.alertCueTimer = 1.1;
        m.state = 'INVESTIGATE';
        m.lastKnownX = x;
        m.lastKnownY = y;
        m.targetX = x;
        m.targetY = y;
        m.stateTimer = source === 'alarm' ? 4.2 : 2.6;
        m.searchPauseTimer = 0;
        m.cachedStep = null;
      }
    }
  }
}

function spawnParticles(state, x, y, color, count = 8) {
  const cap = 160;
  for (let i = 0; i < count; i++) {
    if (state.particles.length >= cap) state.particles.shift();
    const a = Math.random() * Math.PI * 2;
    const sp = 35 + Math.random() * 110;
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 0.3 + Math.random() * 0.35,
      maxLife: 0.65,
      color,
      size: 2 + Math.random() * 2.5,
    });
  }
}

function addFloater(state, x, y, text, color = '#fde68a') {
  if (state.floaters.length >= 24) state.floaters.shift();
  state.floaters.push({
    x,
    y: y - 10,
    vy: -26,
    life: 1.35,
    maxLife: 1.35,
    text,
    color,
  });
}

function syncBagTotals(player) {
  let val = player.scrapValue || 0;
  let weight = 0;
  for (const item of player.bagItems) {
    val += item.value;
    weight += item.weight;
  }
  player.bagValue = val;
  player.carryWeight = Math.min(0.65, weight);
}

export function triggerFlashlight(state) {
  const p = state.player;
  if (p.hidingLocker) return;
  if (!p.flashlightOn && p.battery <= 0.5) {
    state.events.push({ type: 'toast', text: 'Flashlight battery depleted! Use Spare Cell [3] or find battery.' });
    return;
  }
  p.flashlightOn = !p.flashlightOn;
  state.events.push({ type: 'click', on: p.flashlightOn });
}

export function cycleBeamMode(state) {
  const p = state.player;
  if (p.hidingLocker) return;
  const order = ['normal', 'high', 'stealth'];
  const next = order[(order.indexOf(p.beamMode || 'normal') + 1) % order.length];
  p.beamMode = next;
  state.events.push({ type: 'beam_mode', mode: next });
  const label =
    next === 'high'
      ? 'BEAM: HIGH (Long Range + Slows Watchers, High Drain)'
      : next === 'stealth'
        ? 'BEAM: STEALTH (Low Drain, Harder for Watchers to Spot)'
        : 'BEAM: STANDARD';
  state.events.push({ type: 'toast', text: label });
}

export function quickFlipAim(state) {
  const p = state.player;
  if (p.hidingLocker) return null;
  p.aimAngle = normalizeAngle(p.aimAngle + Math.PI);
  state.events.push({ type: 'click', on: true });
  return p.aimAngle;
}

export function throwDecoyBolt(state) {
  const p = state.player;
  if (p.hidingLocker) {
    state.events.push({ type: 'toast', text: 'Exit the locker first to throw a Decoy Bolt.' });
    return;
  }
  if (p.decoys <= 0) {
    state.events.push({ type: 'toast', text: 'No Decoy Bolts remaining.' });
    return;
  }
  p.decoys -= 1;
  const speed = 455;
  state.bolts.push({
    x: p.x + Math.cos(p.aimAngle) * 16,
    y: p.y + Math.sin(p.aimAngle) * 16,
    vx: Math.cos(p.aimAngle) * speed,
    vy: Math.sin(p.aimAngle) * speed,
    life: 0.6,
    maxLife: 0.6,
    age: 0,
    z: 6,
    spin: 0,
    bounces: 0,
    trail: [],
  });
  emitRipple(state, p.x, p.y, 68, '#38bdf8', 'player', false, { subKind: 'decoy_thrown' });
  state.events.push({ type: 'click', on: true });
  state.events.push({ type: 'decoy_thrown' });
}

export function triggerSonar(state) {
  const p = state.player;
  if (p.sonarCooldown > 0) return;
  p.sonarCooldown = p.sonarMaxCooldown;
  const scanRange = Math.max(680, p.sonarRange || 680);
  state.sonarRevealTimer = Math.max(state.sonarRevealTimer || 0, 6.0);
  state.sonarWaves.push({
    x: p.x,
    y: p.y,
    radius: 12,
    maxRadius: scanRange,
    alpha: 0.95,
  });
  let scannedHostiles = 0;
  for (const m of state.monsters) {
    if (Math.hypot(m.x - p.x, m.y - p.y) <= scanRange) {
      m.pingTimer = Math.max(m.pingTimer || 0, 6.0);
      scannedHostiles++;
    }
  }
  let scannedLoot = 0;
  for (const item of state.map?.loot || []) {
    if (!item.collected && !item.inSecretRoom && Math.hypot(item.x - p.x, item.y - p.y) <= scanRange) {
      scannedLoot++;
    }
  }
  let secretsPinged = 0;
  if (state.stats?.revealSecretsOnSonar && Array.isArray(state.map?.secretWalls)) {
    for (const sw of state.map.secretWalls) {
      if (!sw.breached && Math.hypot(sw.x - p.x, sw.y - p.y) <= scanRange) {
        state.threatPings.push({ x: sw.x, y: sw.y, color: '#fb923c', life: 6.0, maxLife: 6.0 });
        secretsPinged++;
      }
    }
  }
  state.events.push({ type: 'sonar' });
  const secretSuffix = secretsPinged > 0 ? ` · ${secretsPinged} SECRET WALL` : '';
  state.events.push({
    type: 'toast',
    text:
      scannedHostiles > 0
        ? `SONAR SCAN: ${scannedHostiles} HOSTILE${scannedHostiles > 1 ? 'S' : ''} · ${scannedLoot} LOOT${secretSuffix} (6s)`
        : `SONAR SCAN: CLEAR · ${scannedLoot} LOOT${secretSuffix} (6s)`,
  });
}

export function dropHeaviestLoot(state) {
  const p = state.player;
  if (p.hidingLocker) {
    state.events.push({ type: 'toast', text: 'Exit locker before dropping loot.' });
    return false;
  }
  if (p.bagItems.length === 0) {
    state.events.push({ type: 'toast', text: 'Your bag is empty.' });
    return false;
  }
  let bestIdx = 0;
  for (let i = 1; i < p.bagItems.length; i++) {
    if (p.bagItems[i].weight > p.bagItems[bestIdx].weight) bestIdx = i;
  }
  const [dropped] = p.bagItems.splice(bestIdx, 1);
  dropped.collected = false;
  dropped.x = p.x;
  dropped.y = p.y;
  if (!state.map.loot.includes(dropped)) {
    state.map.loot.push(dropped);
  }
  syncBagTotals(p);

  emitRipple(state, p.x, p.y, 175 * state.stats.noiseScale, '#f59e0b', 'player', true, {
    subKind: 'loot_drop',
  });
  spawnParticles(state, p.x, p.y, dropped.color, 6);
  state.events.push({ type: 'loot_drop', rarity: getLootRarity(dropped) });
  state.events.push({
    type: 'toast',
    text: `Dropped ${dropped.name} ($${dropped.value}) — running lighter!`,
  });
  return true;
}

function emitItemSoundRipple(state, itemId) {
  const p = state.player;
  const spec = getItemSoundRippleSpec(itemId, state.stats?.noiseScale ?? 1);
  if (!p || !spec) return;
  p.noiseMeter = Math.max(p.noiseMeter || 0, Math.min(1, spec.maxRadius / 245));
  emitRipple(state, p.x, p.y, spec.maxRadius, spec.color, 'player', spec.notifyMonsters, {
    subKind: spec.subKind,
  });
}

function spendGadgetCharge(state, id) {
  const p = state.player;
  p.inventory[id] = Math.max(0, (p.inventory[id] || 0) - 1);
  // Consume Operator's free shift bonus FIRST before deducting from paid Active Belt stock!
  if (p.shiftBonus && (p.shiftBonus[id] || 0) > 0) {
    p.shiftBonus[id] -= 1;
    return 'bonus';
  }
  state.events.push({ type: 'consume_item', id });
  return 'belt';
}

export function useConsumable(state, id) {
  const p = state.player;
  const st = state.stats || {};
  if ((p.inventory[id] || 0) <= 0) {
    state.events.push({ type: 'toast', text: `Out of ${id.toUpperCase()} charges!` });
    return false;
  }

  if (id === 'flare') {
    if (p.hidingLocker) {
      state.events.push({ type: 'toast', text: 'Exit locker before dropping a Flare.' });
      return false;
    }
    spendGadgetCharge(state, 'flare');
    const flareLife = st.flareDuration || 18;
    const flareRad = st.flareRadius || 155;
    state.flares.push({
      x: p.x,
      y: p.y,
      life: flareLife,
      maxLife: flareLife,
      radius: flareRad,
    });
    spawnParticles(state, p.x, p.y, '#fb923c', 12);
    emitItemSoundRipple(state, 'flare');
    state.events.push({ type: 'flare' });
    return true;
  }

  if (id === 'emp') {
    spendGadgetCharge(state, 'emp');
    const empRad = st.empRadius || 220;
    const empDur = st.empDuration || 4.5;
    state.empRings.push({ x: p.x, y: p.y, radius: 10, maxRadius: empRad, alpha: 1 });
    emitItemSoundRipple(state, 'emp');
    let stunned = 0;
    for (const m of state.monsters) {
      if (Math.hypot(m.x - p.x, m.y - p.y) <= empRad) {
        m.stunTimer = Math.max(m.stunTimer || 0, empDur);
        m.state = 'PATROL';
        if (m.type === 'warden' && empDur >= 5.8) {
          m.overdrive = false;
        }
        spawnParticles(state, m.x, m.y, '#38bdf8', 12);
        stunned++;
      }
    }
    state.shake = Math.max(state.shake, 6);
    addFloater(state, p.x, p.y, stunned > 0 ? `EMP STUN x${stunned}` : 'EMP PULSE', '#38bdf8');
    state.events.push({ type: 'emp' });
    state.events.push({
      type: 'toast',
      text:
        stunned > 0
          ? `EMP stunned ${stunned} entity for ${empDur.toFixed(1)}s!`
          : `EMP discharged (no targets in ${empRad}px).`,
    });
    return true;
  }

  if (id === 'cell') {
    if (p.battery >= 98) {
      state.events.push({ type: 'toast', text: 'Battery is already full.' });
      return false;
    }
    spendGadgetCharge(state, 'cell');
    const restore = st.cellRestore || 65;
    p.battery = Math.min(100, p.battery + restore);
    if ((st.cellFreeBeamSec || 0) > 0) {
      p.freeBeamTimer = Math.max(p.freeBeamTimer || 0, st.cellFreeBeamSec);
    }
    emitItemSoundRipple(state, 'cell');
    state.events.push({ type: 'pickup', isBattery: true, itemKind: 'battery' });
    state.events.push({
      type: 'toast',
      text:
        st.cellFreeBeamSec > 0
          ? `Spare Cell loaded (+${restore}% battery & ${st.cellFreeBeamSec}s zero drain).`
          : `Spare Cell loaded (+${restore}% beam battery).`,
    });
    return true;
  }

  if (id === 'adrenaline') {
    spendGadgetCharge(state, 'adrenaline');
    const dur = st.adrenalineDuration || 6.0;
    p.adrenalineTimer = Math.max(p.adrenalineTimer || 0, dur);
    p.stamina = p.maxStamina;
    if (st.blueprints?.adrenaline) p.slowTimer = 0;
    emitItemSoundRipple(state, 'adrenaline');
    state.events.push({ type: 'pickup', isBattery: false, itemKind: 'adrenaline' });
    state.events.push({ type: 'toast', text: `ADRENALINE: ${dur.toFixed(1)}s infinite stamina + speed!` });
    return true;
  }

  if (id === 'sensor') {
    if (p.hidingLocker) {
      state.events.push({ type: 'toast', text: 'Exit locker before placing a Motion Sensor.' });
      return false;
    }
    spendGadgetCharge(state, 'sensor');
    const dur = st.sensorDuration || 45;
    const rad = st.sensorRadius || 120;
    state.sensors.push({ x: p.x, y: p.y, life: dur, maxLife: dur, radius: rad, cooldown: 0 });
    spawnParticles(state, p.x, p.y, '#38bdf8', 8);
    emitItemSoundRipple(state, 'sensor');
    state.events.push({ type: 'click', on: true });
    state.events.push({ type: 'toast', text: `Motion Sensor armed (${dur}s) — pings within ${rad}px.` });
    return true;
  }

  if (id === 'smoke') {
    if (p.hidingLocker) {
      state.events.push({ type: 'toast', text: 'Exit locker before tossing Smoke Canister.' });
      return false;
    }
    spendGadgetCharge(state, 'smoke');
    const dur = st.smokeDuration || 9.0;
    const rad = st.smokeRadius || 115;
    state.smokes.push({ x: p.x, y: p.y, radius: rad, life: dur, maxLife: dur });
    spawnParticles(state, p.x, p.y, '#cbd5e1', 14);
    emitItemSoundRipple(state, 'smoke');
    state.events.push({ type: 'smoke_hiss' });
    state.events.push({ type: 'toast', text: `SMOKE DEPLOYED (${dur}s): Blocks Watcher sight & Husk aggro!` });
    return true;
  }

  return false;
}

export function findNearestInteractable(state) {
  const p = state.player;
  if (p.hidingLocker) {
    return { kind: 'exit_locker', target: p.hidingLocker, label: '[E] Exit Locker' };
  }

  let bestLoot = null;
  let bestLootDist = 50;
  for (const item of state.map.loot) {
    if (item.collected || item.inSecretRoom) continue;
    const d = Math.hypot(item.x - p.x, item.y - p.y);
    if (d < bestLootDist) {
      bestLootDist = d;
      bestLoot = item;
    }
  }
  if (bestLoot) {
    return {
      kind: 'loot',
      target: bestLoot,
      label: `[E] Grab ${bestLoot.name} ($${bestLoot.value})`,
    };
  }

  let bestBat = null;
  let bestBatDist = 48;
  for (const bat of state.map.batteries) {
    if (bat.collected) continue;
    const d = Math.hypot(bat.x - p.x, bat.y - p.y);
    if (d < bestBatDist) {
      bestBatDist = d;
      bestBat = bat;
    }
  }
  if (bestBat) {
    return { kind: 'battery', target: bestBat, label: '[E] Take Battery (+55%)' };
  }

  // Keycards
  if (state.map.keycards) {
    for (const kc of state.map.keycards) {
      if (!kc.collected && Math.hypot(kc.x - p.x, kc.y - p.y) < 48) {
        return { kind: 'keycard', target: kc, label: '[E] Take Security Keycard' };
      }
    }
  }

  // Hidden Lore Documents
  if (state.map.documents) {
    for (const doc of state.map.documents) {
      if (!doc.collected && Math.hypot(doc.x - p.x, doc.y - p.y) < 48) {
        return { kind: 'document', target: doc, label: `[E] Recover Intel (${doc.code})` };
      }
    }
  }

  // Facility Objective Nodes
  if (state.map.objectiveNodes && state.facilityObjective && !state.facilityObjective.completed) {
    for (const node of state.map.objectiveNodes) {
      if (!node.completed && Math.hypot(node.x - p.x, node.y - p.y) < 52) {
        return {
          kind: 'objective_node',
          target: node,
          verb: state.facilityObjective.promptVerb || 'SYNC',
          label: state.facilityObjective.promptLabel || '[E] Complete Objective',
        };
      }
    }
  }

  // Boss Containment Pylons
  if (state.map.bossPylons) {
    for (const pylon of state.map.bossPylons) {
      if (!pylon.armed && !pylon.discharged && Math.hypot(pylon.x - p.x, pylon.y - p.y) < 52) {
        return {
          kind: 'boss_pylon',
          target: pylon,
          label: '[E] Arm Containment Pylon (Stuns Warden)',
        };
      }
    }
  }

  // Cracked Secret Bulkhead Walls (measured to solid wall center, TILE=48)
  if (state.map.secretWalls) {
    for (const sw of state.map.secretWalls) {
      if (!sw.breached && Math.hypot(sw.x - p.x, sw.y - p.y) < 62) {
        return {
          kind: 'secret_wall',
          target: sw,
          label: '[E] Breach Cracked Bulkhead',
        };
      }
    }
  }

  // Disarm Armed Floor Shock Traps while Crouched
  if (state.map.traps && p.crouching) {
    for (const tr of state.map.traps) {
      if (tr.armed && Math.hypot(tr.x - p.x, tr.y - p.y) < 48) {
        return { kind: 'trap', target: tr, label: '[E] Disarm Shock Trap (+$45 Scrap)' };
      }
    }
  }

  // Security CCTV Terminals
  if (state.map.terminals) {
    for (const tm of state.map.terminals) {
      if (!tm.used && Math.hypot(tm.x - p.x, tm.y - p.y) < 46) {
        return { kind: 'terminal', target: tm, label: '[E] Hack CCTV Terminal (Reveals Map 10s)' };
      }
    }
  }

  // Vault Breaker Console
  const brk = state.map.breaker;
  if (brk && !brk.activated && Math.hypot(brk.x - p.x, brk.y - p.y) < 46) {
    return { kind: 'breaker', target: brk, label: '[E] Flip Vault Breaker (Loud!)' };
  }

  // Extraction Lift Console
  const lift = state.map.lift;
  const distLift = Math.hypot(lift.consoleX - p.x, lift.consoleY - p.y);
  const inBay =
    Math.abs(p.x - lift.x) <= lift.halfSize && Math.abs(p.y - lift.y) <= lift.halfSize;
  if ((distLift < 56 || inBay) && !state.extraction.active) {
    if (p.bagValue >= state.sectorConfig.quota) {
      if (state.bossLockdown?.active) {
        return {
          kind: 'boss_locked',
          target: lift,
          label: 'WARDEN LOCKDOWN: Overload 1 Containment Pylon to Unlock Lift',
        };
      }
      return {
        kind: 'call_lift',
        target: lift,
        label: `[E] Call Extraction Lift (${state.sectorConfig.extractDuration}s Alarm!)`,
      };
    }
    const need = state.sectorConfig.quota - p.bagValue;
    return {
      kind: 'quota_locked',
      target: lift,
      label: `Quota Locked: Need $${need} more loot`,
    };
  }

  // Interactive Doors
  if (state.map.doors) {
    let bestDoor = null;
    let bestDoorDist = 54;
    for (const d of state.map.doors) {
      if (d.broken) continue;
      const dist = Math.hypot(d.x - p.x, d.y - p.y);
      if (dist < bestDoorDist) {
        bestDoorDist = dist;
        bestDoor = d;
      }
    }
    if (bestDoor) {
      if (bestDoor.locked) {
        if (p.hasKeycard) {
          return {
            kind: 'unlock_door_keycard',
            target: bestDoor,
            label: '[E] Unlock Vault Silently (Keycard)',
          };
        }
        return {
          kind: 'locked_door',
          target: bestDoor,
          label: 'Vault Locked — Find Keycard or Flip Breaker Console',
        };
      }
      return {
        kind: 'door',
        target: bestDoor,
        label: bestDoor.open
          ? '[E] Close Door (Blocks Sight & Stalkers)'
          : p.crouching
            ? '[E] Open Door Quietly'
            : '[E] Open Door',
      };
    }
  }

  // Lockers
  let bestLocker = null;
  let bestLockerDist = 50;
  for (const l of state.map.lockers) {
    const d = Math.hypot(l.x - p.x, l.y - p.y);
    if (d < bestLockerDist) {
      bestLockerDist = d;
      bestLocker = l;
    }
  }
  if (bestLocker) {
    return { kind: 'enter_locker', target: bestLocker, label: '[E] Hide in Locker' };
  }

  return null;
}

function completeLootPickup(state, item) {
  const p = state.player;
  if (item.collected) return;
  item.collected = true;
  p.lootGrabbedCount = (p.lootGrabbedCount || 0) + 1;
  const rarity = getLootRarity(item);
  if (state.time - (p.lastLootTime ?? -99) <= 12) {
    p.lootCombo = Math.min(4, (p.lootCombo || 0) + 1);
  } else {
    p.lootCombo = 0;
  }
  p.lastLootTime = state.time;

  p.bagItems.push(item);
  syncBagTotals(p);
  if (item.isRareRelic && item.relicId) {
    if (!state.collectedRelics) state.collectedRelics = [];
    if (!state.collectedRelics.includes(item.relicId)) {
      state.collectedRelics.push(item.relicId);
    }
    state.events.push({ type: 'rare_relic_pickup', relicId: item.relicId, name: item.name });
  }
  const particleCounts = { common: 10, uncommon: 12, rare: 15, epic: 18, legendary: 24 };
  spawnParticles(state, item.x, item.y, item.color, particleCounts[rarity] || 12);
  addFloater(state, item.x, item.y, `+$${item.value} ${item.name.toUpperCase()}`, item.color);
  const quotaMet =
    p.bagValue >= state.sectorConfig.quota &&
    p.bagValue - item.value < state.sectorConfig.quota;
  state.events.push({
    type: 'pickup',
    isBattery: false,
    rarity,
    value: item.value,
    color: item.color,
    name: item.name,
    combo: p.lootCombo,
    quotaMet,
  });
  if (quotaMet) {
    state.events.push({
      type: 'toast',
      text: 'QUOTA MET! Return to the Lift Bay or keep looting for extra cash.',
    });
  }
}

function completeBreaker(state, brk) {
  if (brk.activated) return;
  brk.activated = true;
  state.player.usedVault = true;
  for (const d of state.map.doors) {
    if (d.locked) {
      d.locked = false;
      d.open = true;
    }
  }
  invalidateSegments(state.map);
  emitRipple(state, brk.x, brk.y, 330, '#f59e0b', 'breaker', true);
  spawnParticles(state, brk.x, brk.y, '#4ade80', 14);
  addFloater(state, brk.x, brk.y, 'VAULT UNLOCKED!', '#4ade80');
  state.shake = Math.max(state.shake, 5);
  state.events.push({ type: 'breaker' });
  state.events.push({ type: 'toast', text: 'VAULT UNLOCKED! Vault Core exposed — Stalkers alerted!' });
}

function completeTerminalHack(state, tm) {
  if (tm.used) return;
  tm.used = true;
  state.player.hackCount += 1;
  state.cctvRevealTimer = 10.0;
  for (const m of state.monsters) m.pingTimer = 10.0;
  emitRipple(state, tm.x, tm.y, 260, '#38bdf8', 'breaker', true, { subKind: 'cctv' });
  spawnParticles(state, tm.x, tm.y, '#38bdf8', 12);
  addFloater(state, tm.x, tm.y, 'CCTV LINKED (10s)', '#38bdf8');
  state.events.push({ type: 'cctv_hack' });
  state.events.push({ type: 'toast', text: 'CCTV OVERRIDE: All loot & entities marked on Minimap for 10s!' });
}

function completeTrapDisarm(state, tr) {
  if (!tr.armed) return;
  tr.armed = false;
  const p = state.player;
  const prevBag = p.bagValue;
  const scrapAmt = state.stats.trapScrapBonus || 45;
  p.disarmCount += 1;
  p.scrapValue = (p.scrapValue || 0) + scrapAmt;
  syncBagTotals(p);
  spawnParticles(state, tr.x, tr.y, '#4ade80', 10);
  addFloater(state, tr.x, tr.y, `+$${scrapAmt} TRAP SCRAP`, '#4ade80');
  state.events.push({ type: 'trap_disarm' });
  if (p.bagValue >= state.sectorConfig.quota && prevBag < state.sectorConfig.quota) {
    state.events.push({
      type: 'toast',
      text: 'QUOTA MET! Return to the Lift Bay or keep looting for extra cash.',
    });
  }
}

function completeObjectiveNode(state, node) {
  if (!node || node.completed || !state.facilityObjective) return;
  node.completed = true;
  const obj = state.facilityObjective;
  const res = advanceFacilityObjective(obj);
  emitRipple(state, node.x, node.y, 195, obj.accent || '#38bdf8', 'breaker', true, {
    subKind: 'cctv',
  });
  spawnParticles(state, node.x, node.y, obj.accent || '#38bdf8', 16);
  addFloater(
    state,
    node.x,
    node.y,
    res.completedNow
      ? `OBJECTIVE COMPLETE!`
      : `${obj.shortName} ${res.completedCount}/${res.targetCount}`,
    res.completedNow ? '#4ade80' : obj.accent || '#38bdf8'
  );
  state.events.push({
    type: 'objective_progress',
    objective: obj,
    node,
    completedCount: res.completedCount,
    targetCount: res.targetCount,
    completedNow: res.completedNow,
  });

  if (res.completedNow) {
    if (obj.id === 'restore_power') {
      state.powerRestored = true;
      state.events.push({
        type: 'radio',
        callout: 'HQ: AUXILIARY POWER ONLINE — EMERGENCY LIGHTING RESTORED!',
      });
    } else if (obj.id === 'disable_security') {
      if (state.map.traps) {
        for (const tr of state.map.traps) tr.armed = false;
      }
      state.cctvRevealTimer = Math.max(state.cctvRevealTimer || 0, 12);
      for (const m of state.monsters) m.pingTimer = Math.max(m.pingTimer || 0, 10);
      state.events.push({
        type: 'radio',
        callout: 'HQ: SECURITY GRID SEVERED — ALL SHOCK TRAPS DISARMED!',
      });
    } else if (obj.id === 'special_prototype') {
      if (!state.collectedRelics) state.collectedRelics = [];
      if (!state.collectedRelics.includes('aegis_prototype')) {
        state.collectedRelics.push('aegis_prototype');
      }
      const proto = RARE_RELIC_CATALOG.find((r) => r.id === 'aegis_prototype');
      const bonusVal = proto ? Math.round(proto.value * 0.5) : 120;
      const p = state.player;
      p.scrapValue = (p.scrapValue || 0) + bonusVal;
      syncBagTotals(p);
      state.events.push({
        type: 'radio',
        callout: 'HQ: AEGIS PROTOTYPE SECURED — EXTRACT TO LOG IT IN SAFE ROOM!',
      });
    } else {
      state.cctvRevealTimer = Math.max(state.cctvRevealTimer || 0, 6);
      state.events.push({
        type: 'radio',
        callout: 'HQ: RESEARCH DATA UPLINKED — BONUS PAYOUT CONFIRMED!',
      });
    }
    state.events.push({ type: 'objective_complete', objective: obj });
    state.events.push({
      type: 'toast',
      text: `OBJECTIVE COMPLETE: +$${obj.rewardCash} & +${obj.rewardCores}◆ on extraction!`,
    });
  } else {
    state.events.push({
      type: 'toast',
      text: `${obj.shortName}: ${res.completedCount}/${res.targetCount} complete.`,
    });
  }
}

function completeSecretWall(state, sw) {
  if (!sw || sw.breached) return;
  sw.breached = true;
  state.map.grid[sw.ty][sw.tx] = 0;
  rebuildWallSegments(state.map);

  if (Array.isArray(state.map.walkableTiles)) {
    state.map.walkableTiles.push({ tx: sw.tx, ty: sw.ty, d: 10 });
    for (const tile of sw.alcoveTiles || []) {
      state.map.walkableTiles.push({ tx: tile.tx, ty: tile.ty, d: tile.d || 11 });
    }
  }
  const alcoveKeySet = new Set(
    (sw.alcoveTiles || []).map((t) => `${t.tx},${t.ty}`)
  );
  for (const item of state.map.loot || []) {
    if (item.inSecretRoom && alcoveKeySet.has(`${item.tx},${item.ty}`)) {
      item.inSecretRoom = false;
    }
  }

  state.secretsBreached = (state.secretsBreached || 0) + 1;
  emitRipple(state, sw.x, sw.y, 215, '#fbbf24', 'door', true, { subKind: 'door_slam' });
  spawnParticles(state, sw.x, sw.y, '#fbbf24', 20);
  addFloater(state, sw.x, sw.y, 'SECRET CHAMBER BREACHED!', '#fbbf24');
  state.shake = Math.max(state.shake, 7);
  state.events.push({ type: 'secret_breached', wall: sw });
  state.events.push({
    type: 'radio',
    callout: 'HQ: HIDDEN BULKHEAD OPENED — RARE RELIC SIGNAL INSIDE!',
  });
  state.events.push({
    type: 'toast',
    text: 'SECRET ROOM DISCOVERED! Grab the Rare Relic inside!',
  });
}

function dischargeBossPylon(state, pylon, warden) {
  if (!pylon || pylon.discharged) return;
  pylon.armed = false;
  pylon.discharged = true;
  state.pylonsDischargedCount = (state.pylonsDischargedCount || 0) + 1;

  if (warden) {
    warden.stunTimer = 6.5;
    warden.frozen = true;
    warden.vx = 0;
    warden.vy = 0;
    warden.roarTimer = 0;
    warden.lungeTimer = 0;
    warden.state = 'PATROL';
    warden.postStunOverdrive = true;
    if (!warden.overdrive) {
      warden.overdrive = true;
      warden.chaseSpeed = Math.round(warden.chaseSpeed * 1.08);
      warden.patrolSpeed = Math.round(warden.patrolSpeed * 1.08);
      warden.roarCooldown = 4.0;
    }
    spawnParticles(state, warden.x, warden.y, '#38bdf8', 24);
  }

  if (state.bossLockdown) {
    state.bossLockdown.pylonsDischarged += 1;
    state.bossLockdown.phase = 2;
    const justUnlocked =
      state.bossLockdown.active &&
      state.bossLockdown.pylonsDischarged >= state.bossLockdown.requiredPylons;
    if (justUnlocked) {
      state.bossLockdown.active = false;
    }
    state.empRings.push({ x: pylon.x, y: pylon.y, radius: 14, maxRadius: 215, alpha: 1 });
    spawnParticles(state, pylon.x, pylon.y, '#38bdf8', 22);
    addFloater(state, pylon.x, pylon.y - 10, 'WARDEN OVERLOADED! (6.5s)', '#38bdf8');
    state.shake = Math.max(state.shake, 13);
    state.events.push({ type: 'emp' });
    state.events.push({ type: 'boss_pylon_hit', pylon, lockdownBroken: justUnlocked });
    if (justUnlocked) {
      state.events.push({
        type: 'radio',
        callout: 'HQ: CONTAINMENT LOCK BROKEN — LIFT UNLOCKED! WARDEN ENTERING OVERDRIVE!',
      });
      state.events.push({
        type: 'toast',
        text: 'WARDEN STUNNED 6.5s! Extraction Lift unlocked — beware Phase 2 Overdrive!',
      });
    } else {
      state.events.push({
        type: 'toast',
        text: 'CONTAINMENT PYLON DISCHARGED — Warden stunned 6.5s!',
      });
    }
  }
}

function completeBossPylon(state, pylon) {
  if (!pylon || pylon.armed || pylon.discharged) return;
  pylon.armed = true;
  emitRipple(state, pylon.x, pylon.y, 290, '#38bdf8', 'breaker', true, { subKind: 'cctv' });
  spawnParticles(state, pylon.x, pylon.y, '#38bdf8', 14);
  addFloater(state, pylon.x, pylon.y, 'PYLON ARMED — LURE WARDEN!', '#38bdf8');
  state.events.push({ type: 'boss_pylon_armed', pylon });
  state.events.push({
    type: 'toast',
    text: 'CONTAINMENT PYLON ARMED! Lure THE WARDEN into the cyan arc field!',
  });

  // Immediate discharge if Warden is already inside arc range
  const nearWarden = state.monsters.find(
    (m) => m.type === 'warden' && m.stunTimer <= 0 && Math.hypot(m.x - pylon.x, m.y - pylon.y) <= (pylon.radius || 138) + 20
  );
  if (nearWarden) {
    dischargeBossPylon(state, pylon, nearWarden);
  }
}

export function performInteract(state) {
  const p = state.player;
  if (p.channel) {
    p.channel = null;
    return;
  }
  const action = findNearestInteractable(state);
  if (!action) {
    if (!p.hidingLocker && !p.channel) {
      p.interactBufferTimer = 0.16;
    }
    return;
  }
  p.interactBufferTimer = 0;

  if (action.kind === 'exit_locker') {
    p.hidingLocker = null;
    for (const m of state.monsters) {
      m.sawChaseLocker = false;
    }
    state.events.push({ type: 'locker', enter: false });
    emitRipple(state, p.x, p.y, 90 * state.stats.noiseScale, '#e2e8f0', 'player', true, {
      subKind: 'locker_exit',
    });
    return;
  }

  if (action.kind === 'enter_locker') {
    const prevX = p.x;
    const prevY = p.y;
    const activeSegs = getActiveSegments(state.map);
    p.hidingLocker = action.target;
    p.x = action.target.x;
    p.y = action.target.y;
    p.flashlightOn = false;
    p.sprinting = false;
    state.lockerBreathTimer = 0.8;
    for (const m of state.monsters) {
      const distPrev = Math.hypot(m.x - prevX, m.y - prevY);
      const distL = Math.hypot(m.x - p.x, m.y - p.y);
      m.sawChaseLocker =
        m.state === 'CHASE' &&
        distPrev < 120 &&
        hasLineOfSight(m.x, m.y, prevX, prevY, activeSegs);
      if (m.sawChaseLocker) {
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
      } else if (m.stunTimer <= 0 && distL < 145 && m.state !== 'CHASE') {
        m.state = 'INVESTIGATE';
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
        m.stateTimer = 2.0;
        m.cachedStep = null;
      }
    }
    emitRipple(state, p.x, p.y, 52, '#94a3b8', 'player', false, { subKind: 'locker_enter' });
    state.events.push({ type: 'locker', enter: true });
    return;
  }

  if (action.kind === 'unlock_door_keycard') {
    const d = action.target;
    p.hasKeycard = false;
    p.usedVault = true;
    p.usedKeycardVault = true;
    d.locked = false;
    d.open = true;
    invalidateSegments(state.map);
    addFloater(state, d.x, d.y, 'SILENT UNLOCK!', '#4ade80');
    spawnParticles(state, d.x, d.y, '#fbbf24', 12);
    state.events.push({ type: 'keycard_beep', vaultUnlock: true });
    state.events.push({ type: 'radio', callout: 'HQ: VAULT CLEARANCE ACCEPTED — GRAB THE RELIC!' });
    state.events.push({ type: 'toast', text: 'Keycard accepted! Vault unlocked silently.' });
    return;
  }

  if (action.kind === 'door') {
    const d = action.target;
    if (d.open && Math.hypot(d.x - p.x, d.y - p.y) < p.radius + 12) {
      state.events.push({ type: 'toast', text: 'Step slightly clear of the doorway to shut it.' });
      return;
    }
    d.open = !d.open;
    invalidateSegments(state.map);
    const slam = !p.crouching && !d.open;
    const rippleRad = p.crouching ? 42 : slam ? 225 : 135;
    emitRipple(
      state,
      d.x,
      d.y,
      rippleRad * state.stats.noiseScale,
      slam ? '#fbbf24' : '#cbd5e1',
      'door',
      !p.crouching,
      { subKind: slam ? 'door_slam' : p.crouching ? 'crouch' : 'door' }
    );
    state.events.push({ type: 'door', open: d.open, slam, pan: 0, distFactor: 1 });
    return;
  }

  if (action.kind === 'locked_door') {
    state.events.push({ type: 'toast', text: action.label });
    return;
  }

  if (action.kind === 'breaker') {
    p.channel = { kind: 'breaker', target: action.target, progress: 0, duration: 0.75 };
    state.events.push({ type: 'click', on: true });
    return;
  }

  if (action.kind === 'objective_node') {
    const dur = state.facilityObjective?.channelDuration || 0.9;
    p.channel = { kind: 'objective_node', target: action.target, progress: 0, duration: dur };
    state.events.push({ type: 'click', on: true });
    return;
  }

  if (action.kind === 'secret_wall') {
    p.channel = { kind: 'secret_wall', target: action.target, progress: 0, duration: 0.75 };
    state.events.push({ type: 'click', on: true });
    return;
  }

  if (action.kind === 'boss_pylon') {
    p.channel = { kind: 'boss_pylon', target: action.target, progress: 0, duration: 0.65 };
    state.events.push({ type: 'click', on: true });
    return;
  }

  if (action.kind === 'document') {
    const doc = action.target;
    doc.collected = true;
    const prevBag = p.bagValue;
    p.scrapValue = (p.scrapValue || 0) + (doc.cashBonus || 55);
    syncBagTotals(p);
    if (!state.collectedDocuments) state.collectedDocuments = [];
    if (!state.collectedDocuments.includes(doc.id)) {
      state.collectedDocuments.push(doc.id);
    }
    spawnParticles(state, doc.x, doc.y, '#38bdf8', 12);
    addFloater(state, doc.x, doc.y, `INTEL ${doc.code} (+$${doc.cashBonus})`, '#38bdf8');
    state.events.push({ type: 'document_found', doc });
    state.events.push({
      type: 'toast',
      text: `INTEL RECOVERED: ${doc.code} — "${doc.title}" (Stored in Safe Room)`,
    });
    if (p.bagValue >= state.sectorConfig.quota && prevBag < state.sectorConfig.quota) {
      state.events.push({
        type: 'toast',
        text: 'QUOTA MET! Return to the Lift Bay or keep looting for extra cash.',
      });
    }
    return;
  }

  if (action.kind === 'terminal') {
    p.channel = { kind: 'terminal', target: action.target, progress: 0, duration: 0.8 };
    state.events.push({ type: 'click', on: true });
    return;
  }

  if (action.kind === 'trap') {
    p.channel = { kind: 'trap', target: action.target, progress: 0, duration: 0.5 };
    state.events.push({ type: 'click', on: true });
    return;
  }

  if (action.kind === 'keycard') {
    action.target.collected = true;
    p.hasKeycard = true;
    spawnParticles(state, action.target.x, action.target.y, '#fbbf24', 12);
    addFloater(state, action.target.x, action.target.y, 'SECURITY KEYCARD', '#fbbf24');
    state.events.push({ type: 'keycard_beep' });
    state.events.push({ type: 'toast', text: 'Security Keycard picked up! Open locked Vault silently.' });
    return;
  }

  if (action.kind === 'loot') {
    const item = action.target;
    if (item.weight >= 0.22) {
      p.channel = { kind: 'loot', target: item, progress: 0, duration: 0.55 };
      state.events.push({ type: 'loot_channel', rarity: getLootRarity(item) });
      return;
    }
    completeLootPickup(state, item);
    return;
  }

  if (action.kind === 'battery') {
    action.target.collected = true;
    p.battery = Math.min(100, p.battery + 55);
    spawnParticles(state, action.target.x, action.target.y, '#4ade80', 10);
    addFloater(state, action.target.x, action.target.y, '+55% BATTERY', '#4ade80');
    state.events.push({ type: 'pickup', isBattery: true, itemKind: 'battery', source: 'field' });
    return;
  }

  if (action.kind === 'call_lift') {
    state.extraction.active = true;
    state.extraction.timer = state.sectorConfig.extractDuration;
    state.extraction.alarmTimer = 0.05;
    state.extraction.stage = 'CALLING';
    state.extraction.halfwayAnnounced = false;
    state.extraction.finalHoldAnnounced = false;
    state.extraction.openAnnounced = false;
    state.envEvent = null;
    state.shake = Math.max(state.shake, 7);
    state.events.push({
      type: 'radio',
      callout: `HQ: LIFT INBOUND (${state.sectorConfig.extractDuration}s) — HOLD THE BAY!`,
    });
    state.events.push({
      type: 'toast',
      text: `ALARM TRIPPED! Hold the Lift Bay for ${state.sectorConfig.extractDuration}s!`,
    });
    return;
  }

  if (action.kind === 'quota_locked' || action.kind === 'boss_locked') {
    state.events.push({ type: 'toast', text: action.label });
  }
}

function pickRandomWalkable(map, rng = Math.random, minTx = 0) {
  let list = map.walkableTiles;
  if (minTx > 0) {
    const filtered = list.filter((t) => t.tx >= minTx);
    if (filtered.length > 0) list = filtered;
  }
  const pick = list[Math.floor(rng() * list.length)];
  return {
    x: (pick.tx + 0.5) * TILE,
    y: (pick.ty + 0.5) * TILE,
  };
}

function markExplored(state, activeSegs) {
  const p = state.player;
  const last = state._exploreCache;
  if (last) {
    const moved = Math.hypot(p.x - last.x, p.y - last.y);
    const turned = Math.abs(normalizeAngle(p.aimAngle - last.aim));
    const dtSince = state.time - last.time;
    if (
      moved < 6 &&
      turned < 0.08 &&
      p.flashlightOn === last.light &&
      p.beamMode === last.mode &&
      dtSince < 0.08
    ) {
      return;
    }
  }
  state._exploreCache = {
    x: p.x,
    y: p.y,
    aim: p.aimAngle,
    light: p.flashlightOn,
    mode: p.beamMode,
    time: state.time,
  };

  const bp = getBeamParams(state);
  revealFogOfWar(state.map, p, {
    beamRange: bp.range,
    beamHalfAngle: bp.halfAngle,
    flashlightOn: p.flashlightOn,
    activeSegs,
  });
}

function updateTutorialHint(state) {
  if (!state.map.isTutorial) {
    state.tutorialObj = null;
    return;
  }
  const p = state.player;
  const door = state.map.doors[0];
  const glass = state.map.hazards[0];
  const cell = state.map.loot[0];
  const lift = state.map.lift;

  const prevStep = state.tutorialStep || 0;
  let step = prevStep;

  if (state.extraction.active) {
    step = 6;
  } else {
    if (step === 0 && Math.hypot(p.x - state.map.playerStart.x, p.y - state.map.playerStart.y) > 42) {
      step = 1;
    }
    if (step <= 1 && door && door.open) {
      step = 2;
    }
    if (step === 2 && (p.crouching || p.x > (glass ? glass.x + 24 : 999))) {
      step = 3;
    }
    if (step <= 3 && p.bagValue >= state.sectorConfig.quota) {
      step = 4;
    }
    if (step === 4 && (p.decoys < state.stats.startingDecoys || Math.hypot(p.x - lift.consoleX, p.y - lift.consoleY) < 70)) {
      step = 5;
    }
  }

  if (step > prevStep) {
    state.tutorialStep = step;
    addFloater(state, p.x, p.y - 16, 'STEP DONE!', '#4ade80');
    state.events.push({ type: 'pickup', isBattery: false, itemKind: 'tutorial' });
  }

  const steps = [
    { step: 1, total: 6, control: 'move', title: 'WALK & AIM', sub: 'Drag Left Stick — light aims automatically!', targetX: door.x, targetY: door.y },
    { step: 2, total: 6, control: 'use', title: 'OPEN DOOR', sub: 'Walk to door & tap USE', targetX: door.x, targetY: door.y },
    { step: 3, total: 6, control: 'crouch', title: 'SNEAK SILENTLY', sub: 'Tap SNEAK to cross broken glass quietly', targetX: glass.x, targetY: glass.y },
    { step: 4, total: 6, control: 'use', title: 'GRAB SALVAGE', sub: 'Follow golden arrows to Fusion Cell ($140)', targetX: cell.x, targetY: cell.y },
    { step: 5, total: 6, control: 'bolt', title: 'LURE STALKER', sub: 'Tap BOLT to distract the blind Stalker', targetX: lift.consoleX, targetY: lift.consoleY },
    { step: 6, total: 6, control: 'use', title: 'CALL LIFT', sub: 'Return to Lift Console & tap LIFT', targetX: lift.consoleX, targetY: lift.consoleY },
    { step: 6, total: 6, control: 'pack', title: 'HOLD LIFT BAY', sub: 'Stay inside bay! Tap PACK for EMP Blast', targetX: lift.x, targetY: lift.y },
  ];
  state.tutorialObj = steps[Math.min(step, steps.length - 1)];
  state.tutorialHint = `${state.tutorialObj.title}: ${state.tutorialObj.sub}`;
}

export function stepSimulation(state, input, dt) {
  if (!state.events) state.events = [];
  const flushEvents = () => {
    const out = state.events;
    state.events = [];
    return out;
  };

  if (state.phase === 'DYING') {
    state.time += dt;
    state.deathTimer -= dt;
    state.shake = Math.max(0, state.shake - dt * 16);
    if (state.deathTimer <= 0) {
      state.phase = 'DEAD';
      state.events.push({ type: 'dead' });
    }
    return flushEvents();
  }

  if (state.paused) return flushEvents();
  if (state.phase !== 'PLAYING') return flushEvents();

  if (state.shieldFlashTimer > 0) {
    state.shieldFlashTimer = Math.max(0, state.shieldFlashTimer - dt);
  }
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    state.shake = Math.max(0, state.shake - dt * 10);
    return flushEvents();
  }

  state.time += dt;
  const p = state.player;
  const stats = state.stats;
  const activeSegs = getActiveSegments(state.map);

  if (p.sonarCooldown > 0) p.sonarCooldown = Math.max(0, p.sonarCooldown - dt);
  if (p.adrenalineTimer > 0) p.adrenalineTimer = Math.max(0, p.adrenalineTimer - dt);
  if (p.freeBeamTimer > 0) p.freeBeamTimer = Math.max(0, p.freeBeamTimer - dt);
  if (p.wetTimer > 0) p.wetTimer = Math.max(0, p.wetTimer - dt);
  if (p.slowTimer > 0) p.slowTimer = Math.max(0, p.slowTimer - dt);
  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.interactBufferTimer > 0) p.interactBufferTimer = Math.max(0, p.interactBufferTimer - dt);
  if (state.cctvRevealTimer > 0) state.cctvRevealTimer = Math.max(0, state.cctvRevealTimer - dt);
  if (state.sonarRevealTimer > 0) state.sonarRevealTimer = Math.max(0, state.sonarRevealTimer - dt);
  p.noiseMeter = Math.max(0, p.noiseMeter - dt * 1.4);
  state.shake = Math.max(0, state.shake - dt * 18);

  // Track once the operator commits past the Lift Bay (locks in abandonment stakes on Pause -> Abort)
  if (!state.leftLiftBay && state.map?.lift) {
    const distFromLift = Math.hypot(p.x - state.map.lift.x, p.y - state.map.lift.y);
    if (distFromLift > (state.map.lift.halfSize || 64) + 46 || p.bagItems.length > 0 || state.stalkerAlerts > 0) {
      state.leftLiftBay = true;
    }
  }

  // Over-Quota Push-Your-Luck escalation (150% Overdrive / 200% Apex Haul)
  const overQuota = state.map?.isTutorial
    ? { tier: 0, threatSpeedMult: 1, growlRateMult: 1 }
    : getOverQuotaTier(p.bagValue, state.sectorConfig?.quota || 0);
  if (!state.map?.isTutorial && overQuota.tier > (state.overQuotaTier || 0)) {
    state.overQuotaTier = overQuota.tier;
    if (overQuota.tier === 2) {
      addFloater(state, p.x, p.y - 26, '150% OVERDRIVE HAUL! (+35% & +1◆)', '#fbbf24');
      state.events.push({
        type: 'radio',
        callout: 'HQ: 150% OVER-QUOTA BONUS LOCKED (+1◆) — HOSTILES AGITATED (+10% SPEED)!',
      });
    } else if (overQuota.tier >= 3) {
      addFloater(state, p.x, p.y - 26, '200% APEX HAUL! (+75% & +2◆)', '#f43f5e');
      state.events.push({
        type: 'radio',
        callout: 'HQ: 200% APEX HAUL LOCKED (+2◆) — MAXIMUM THREAT SPEED (+18%)! EXTRACT NOW!',
      });
    }
  }

  // Balanced Environmental Events (fair, non-lethal tactical tension outside tutorial/extraction)
  state.envBeamFlicker = 0;
  if (!state.map.isTutorial && !state.extraction.active) {
    if (state.envEvent) {
      state.envEvent.remaining -= dt;
      if (state.envEvent.kind === 'power_flicker' || state.envEvent.kind === 'blackout_flicker') {
        state.envBeamFlicker = 0.45 + 0.35 * Math.abs(Math.sin(state.time * 18));
      } else if (state.envEvent.kind === 'breaker_interference') {
        state.envBeamFlicker = 0.22;
      }
      if (state.envEvent.remaining <= 0) {
        state.envEvent = null;
        state.envEventCooldown = 26 + (state.rng ? state.rng() : Math.random()) * 12;
      }
    } else {
      state.envEventCooldown = (state.envEventCooldown ?? 28) - dt;
      if (state.envEventCooldown <= 0) {
        const r = state.rng || Math.random;
        const chosen = pickMidShiftAnomaly(state.sectorConfig?.sector || 1, r, state.map, p);
        let ex = chosen.targetX ?? p.x;
        let ey = chosen.targetY ?? p.y;
        if (chosen.kind === 'machinery_clank' && state.map.rooms && state.map.rooms.length > 1) {
          const farRooms = state.map.rooms.filter(
            (rm) => Math.hypot((rm.cx + 0.5) * TILE - p.x, (rm.cy + 0.5) * TILE - p.y) >= TILE * 6
          );
          const pickRoom = farRooms.length > 0
            ? farRooms[Math.floor(r() * farRooms.length)]
            : state.map.rooms[state.map.rooms.length - 1];
          ex = (pickRoom.cx + 0.5) * TILE;
          ey = (pickRoom.cy + 0.5) * TILE;
          emitRipple(state, ex, ey, 340, '#94a3b8', 'env_event', true, { subKind: 'machinery' });
        }
        state.envEvent = {
          ...chosen,
          remaining: chosen.duration,
          x: ex,
          y: ey,
        };
        const sp = computeSpatial(p.x, p.y, ex, ey, 720, activeSegs);
        state.events.push({
          type: 'env_event',
          kind: chosen.kind,
          label: chosen.label,
          ...sp,
        });
      }
    }
  }

  // Smooth Door Slide & Ceiling Light Flicker State
  if (state.map.doors) {
    for (const d of state.map.doors) {
      const target = d.open || d.broken ? 1 : 0;
      d.openAnim += (target - d.openAnim) * Math.min(1, dt * 8);
    }
  }
  const activeEnvKind = state.envEvent?.kind || null;
  if (state.map.ceilingLights) {
    const blackout = state.sectorConfig.contract?.id === 'blackout' || Boolean(state.blackoutDirective);
    for (const cl of state.map.ceilingLights) {
      if (state.powerRestored) {
        cl.lit = 0.72 + 0.08 * Math.sin(state.time * 4 + cl.phase);
        continue;
      }
      if (blackout && activeEnvKind !== 'emergency_lights') {
        cl.lit = 0;
        continue;
      }
      if (activeEnvKind === 'emergency_lights') {
        cl.lit = 0.62 + 0.16 * Math.sin(state.time * 6 + cl.phase);
      } else if (activeEnvKind === 'power_flicker') {
        const surge = Math.sin(state.time * 29 + cl.phase);
        cl.lit = surge > 0.25 ? 0.55 : 0.04;
      } else {
        const flick = Math.sin(state.time * 17 + cl.phase) * Math.sin(state.time * 5.3 + cl.id);
        cl.lit = flick < -0.15 ? 0 : 0.28 + Math.max(0, flick) * 0.35;
      }
    }
  }

  // Steam Vent cycles (Steam Surge pressurizes all vents simultaneously)
  let inActiveSteam = activeEnvKind === 'steam_surge';
  if (state.map.steamVents) {
    for (const v of state.map.steamVents) {
      const cycle = (state.time + v.phase) % 11;
      v.active = state.map.isTutorial || activeEnvKind === 'steam_surge' ? true : cycle < 5.0;
      if (v.active && Math.hypot(p.x - v.x, p.y - v.y) <= v.r) {
        inActiveSteam = true;
      }
    }
  }

  // Hazard cooldowns
  if (state.map.hazards) {
    for (const h of state.map.hazards) {
      if (h.cooldown > 0) h.cooldown = Math.max(0, h.cooldown - dt);
    }
  }

  const beamParams = getBeamParams(state);

  // Movement & Stamina (Both Sprint AND moving Sneak cost stamina!)
  const isMovingInput = Math.hypot(input.mx, input.my) > 0.08;
  const tutorialReadingGrace = Boolean(
    state.map.isTutorial && (state.tutorialStep || 0) === 0 && !isMovingInput
  );

  // Flashlight battery drain (paused while Cell Mk.II / Supercharged zero-drain timer is active,
  // or on Tutorial Step 1 while the player is stationary reading the initial controls coach bar)
  if (p.flashlightOn && !p.hidingLocker && (p.freeBeamTimer || 0) <= 0 && !tutorialReadingGrace) {
    p.battery = Math.max(0, p.battery - beamParams.drainRate * dt);
    if (p.battery <= 0) {
      p.flashlightOn = false;
      state.events.push({ type: 'click', on: false });
      state.events.push({ type: 'toast', text: 'Battery dead! Flashlight shut off.' });
    }
  }
  p.sneakCooldown = Math.max(0, (p.sneakCooldown || 0) - dt);
  if (p.sneakExhausted && p.sneakCooldown <= 0 && p.stamina >= p.maxStamina * 0.22) {
    p.sneakExhausted = false;
  }

  const canSneak = !p.hidingLocker && !p.sneakExhausted && (p.adrenalineTimer > 0 || p.stamina > 2);
  p.crouching = Boolean(input.crouch) && canSneak;
  const wantsSprint =
    Boolean(input.sprint) && !p.crouching && !p.hidingLocker && isMovingInput;

  const wasSprinting = Boolean(p.sprinting);
  if (wantsSprint && (p.adrenalineTimer > 0 || p.stamina > 4)) {
    p.sprinting = true;
    if (!wasSprinting) {
      p.stepTimer = Math.max(p.stepTimer || 0, 0.23);
    }
    if (p.adrenalineTimer <= 0) {
      p.stamina = Math.max(0, p.stamina - 30 * dt);
    }
  } else if (p.crouching && isMovingInput) {
    p.sprinting = false;
    if (p.adrenalineTimer <= 0) {
      const baseDrain = stats.crouchDrainRate || 14.5;
      const loadMult = 1 + p.carryWeight * 0.45;
      p.stamina = Math.max(0, p.stamina - baseDrain * loadMult * dt);
      if (p.stamina <= 0.1) {
        p.stamina = 0;
        p.crouching = false;
        p.sneakExhausted = true;
        p.sneakCooldown = 1.6;
        emitRipple(state, p.x, p.y, 118 * stats.noiseScale, '#f59e0b', 'player', true, {
          subKind: 'exhausted',
        });
        addFloater(state, p.x, p.y, 'WINDED!', '#f59e0b');
        state.events.push({ type: 'sneak_exhausted' });
      }
    }
  } else if (p.crouching && !isMovingInput) {
    // Holding still in crouch catches breath slowly
    p.sprinting = false;
    p.stamina = Math.min(p.maxStamina, p.stamina + stats.staminaRegen * 0.35 * dt);
  } else {
    p.sprinting = false;
    const lockerMult = p.hidingLocker ? 1.35 : 1.0;
    p.stamina = Math.min(p.maxStamina, p.stamina + stats.staminaRegen * lockerMult * dt);
  }

  const weightSlow = Math.max(0.62, 1 - p.carryWeight * stats.weightPenaltyScale);
  const adrenBoost = p.adrenalineTimer > 0 ? (stats.adrenalineSpeedMult || 1.25) : 1;
  const trapSlow = p.slowTimer > 0 ? 0.55 : 1;
  let moveSpeed = stats.walkSpeed;
  if (p.crouching) moveSpeed = stats.crouchSpeed;
  else if (p.sprinting) moveSpeed = stats.sprintSpeed;
  moveSpeed *= weightSlow * adrenBoost * trapSlow;

  if (!p.hidingLocker) {
    const mag = Math.hypot(input.mx, input.my);
    const targetVx = mag > 0.05 ? (input.mx / Math.max(1, mag)) * moveSpeed : 0;
    const targetVy = mag > 0.05 ? (input.my / Math.max(1, mag)) * moveSpeed : 0;
    const accel = mag > 0.05 ? 16 : 14;
    const blend = Math.min(1, accel * dt);
    p.vx += (targetVx - p.vx) * blend;
    p.vy += (targetVy - p.vy) * blend;

    const speedMag = Math.hypot(p.vx, p.vy);
    if (speedMag > 4) {
      const resolved = resolveCircleWorldCollision(
        state.map,
        p.x + p.vx * dt,
        p.y + p.vy * dt,
        p.radius
      );
      p.x = resolved.x;
      p.y = resolved.y;
      p.walkPhase += dt * (p.sprinting ? 14 : p.crouching ? 6 : 9);

      // Floor Sound & Electric Hazards (Glass / Water / Electric Coolant)
      if (state.map.hazards) {
        for (const h of state.map.hazards) {
          if (Math.hypot(p.x - h.x, p.y - h.y) <= h.r + p.radius * 0.4) {
            if (h.type === 'electric' && stats.shockRecharge) {
              p.battery = Math.min(100, p.battery + 12 * dt);
            }
            if (h.type === 'water' || h.type === 'electric') p.wetTimer = 5.5;
            if (!p.crouching && !stats.hazardImmune && h.cooldown <= 0) {
              h.cooldown = 1.1;
              const hRad = (inActiveSteam ? 110 : 265) * stats.noiseScale;
              emitRipple(
                state,
                p.x,
                p.y,
                hRad,
                h.type === 'electric' ? '#34d399' : h.type === 'water' ? '#38bdf8' : '#fbbf24',
                'hazard',
                true,
                { subKind: h.type }
              );
              p.noiseMeter = Math.min(1, p.noiseMeter + 0.85);
              if (h.type === 'electric' && !stats.shockImmune) {
                p.battery = Math.max(0, p.battery - 7);
                addFloater(state, p.x, p.y, '-7% SHOCK', '#34d399');
              }
              spawnParticles(
                state,
                p.x,
                p.y,
                h.type === 'glass' ? '#e2e8f0' : h.type === 'electric' ? '#34d399' : '#38bdf8',
                7
              );
              state.events.push({
                type: h.type === 'glass' ? 'glass_crunch' : 'water_splash',
                pan: 0,
                distFactor: 1,
              });
            }
          }
        }
      }

      // Floor Shock Traps (uncrouched triggers loud stun/slow!)
      if (state.map.traps && !p.crouching) {
        for (const tr of state.map.traps) {
          if (tr.armed && Math.hypot(p.x - tr.x, p.y - tr.y) <= 18) {
            tr.armed = false;
            p.slowTimer = 1.8;
            emitRipple(state, tr.x, tr.y, 290, '#38bdf8', 'hazard', true, { subKind: 'trap_snap' });
            spawnParticles(state, tr.x, tr.y, '#38bdf8', 14);
            addFloater(state, tr.x, tr.y, 'SHOCK TRAP!', '#ef4444');
            state.shake = Math.max(state.shake, 7);
            state.events.push({ type: 'trap_snap', pan: 0, distFactor: 1 });
          }
        }
      }

      const stepInterval = p.sprinting ? 0.25 : p.crouching ? 0.56 : 0.39;
      p.stepTimer += dt;
      if (p.stepTimer >= stepInterval) {
        p.stepTimer = 0;
        const baseRadius = p.sprinting ? 225 : p.crouching ? 44 : 98;
        const weightNoise = 1 + p.carryWeight * 0.45;
        const steamMask = inActiveSteam ? 0.35 : 1;
        const anomNoise = getActiveAnomalyModifiers(state.envEvent).noiseMult || 1;
        const rippleRadius = baseRadius * stats.noiseScale * weightNoise * steamMask * anomNoise;
        p.noiseMeter = Math.max(
          p.noiseMeter,
          Math.min(1, rippleRadius / 245)
        );
        const color = inActiveSteam
          ? '#64748b'
          : p.sprinting
            ? '#fbbf24'
            : p.crouching
              ? '#94a3b8'
              : '#e2e8f0';
        emitRipple(
          state,
          p.x,
          p.y,
          rippleRadius,
          color,
          'player',
          !p.crouching || p.carryWeight > 0.35,
          { subKind: p.sprinting ? 'sprint' : p.crouching ? 'crouch' : 'walk' }
        );
        if (p.wetTimer > 0) {
          if (state.footprints.length >= 36) state.footprints.shift();
          state.footprints.push({
            x: p.x,
            y: p.y,
            angle: Math.atan2(p.vy, p.vx),
            life: 5.5,
            maxLife: 5.5,
          });
        }
        state.events.push({
          type: 'footstep',
          intensity: p.sprinting ? 0.9 : p.crouching ? 0.2 : 0.5,
          biomeId: state.sectorConfig?.biome?.id || 'bunker',
          stance: p.sprinting ? 'sprint' : p.crouching ? 'crouch' : 'walk',
          wet: p.wetTimer > 0,
        });
      }
      p.noiseLevel = inActiveSteam
        ? 'MASKED'
        : p.sprinting
          ? 'LOUD'
          : p.crouching
            ? 'STEALTH'
            : 'NORMAL';
    } else {
      p.vx = 0;
      p.vy = 0;
      p.stepTimer = 0.25;
      p.noiseLevel = inActiveSteam ? 'MASKED' : p.crouching ? 'CROUCH' : 'QUIET';
    }
  } else {
    p.vx = 0;
    p.vy = 0;
    p.noiseLevel = 'HIDDEN';
    state.lockerBreathTimer -= dt;
    if (state.lockerBreathTimer <= 0) {
      state.lockerBreathTimer = 2.6;
      state.events.push({ type: 'locker_breath' });
    }
  }

  if (typeof input.aimAngle === 'number' && Number.isFinite(input.aimAngle)) {
    p.aimAngle = input.aimAngle;
  }
  p.visualAngle = lerpAngle(
    p.visualAngle ?? p.aimAngle,
    p.aimAngle,
    1 - Math.exp(-16 * dt)
  );

  markExplored(state, activeSegs);

  // Update Active Channeling (Heavy Loot / Breaker / Objectives / Secret Walls / Pylons)
  if (p.channel) {
    const ch = p.channel;
    const dist = Math.hypot(ch.target.x - p.x, ch.target.y - p.y);
    const maxChDist = ch.kind === 'secret_wall' ? 66 : 56;
    if (p.sprinting || p.hidingLocker || dist > maxChDist) {
      p.channel = null;
    } else {
      const chMult = ch.kind === 'loot' ? 1 : state.stats.channelSpeedMult || 1;
      ch.progress += dt * chMult;
      if (ch.progress >= ch.duration) {
        p.channel = null;
        if (ch.kind === 'loot') completeLootPickup(state, ch.target);
        else if (ch.kind === 'breaker') completeBreaker(state, ch.target);
        else if (ch.kind === 'terminal') completeTerminalHack(state, ch.target);
        else if (ch.kind === 'trap') completeTrapDisarm(state, ch.target);
        else if (ch.kind === 'objective_node') completeObjectiveNode(state, ch.target);
        else if (ch.kind === 'secret_wall') completeSecretWall(state, ch.target);
        else if (ch.kind === 'boss_pylon') completeBossPylon(state, ch.target);
      }
    }
  }

  // Update Decoy Bolts (3D parabolic flight + 1 wall ricochet spark bounce + lingering lure beacon)
  if (!Array.isArray(state.lureBeacons)) state.lureBeacons = [];
  for (let i = state.lureBeacons.length - 1; i >= 0; i--) {
    state.lureBeacons[i].life -= dt;
    if (state.lureBeacons[i].life <= 0) state.lureBeacons.splice(i, 1);
  }
  for (let i = state.bolts.length - 1; i >= 0; i--) {
    const b = state.bolts[i];
    const step = stepBoltPhysics(b, state.map, dt, resolveCircleWorldCollision);
    if (step.ricocheted) {
      emitRipple(state, b.x, b.y, 210, '#fde047', 'decoy', true, { subKind: 'decoy_impact' });
      spawnParticles(state, b.x, b.y, '#fde047', 8);
      spawnParticles(state, b.x, b.y, '#38bdf8', 5);
      const sp = computeSpatial(p.x, p.y, b.x, b.y);
      state.events.push({ type: 'decoy_impact', x: b.x, y: b.y, ...sp });
    } else if (step.landed) {
      emitRipple(state, b.x, b.y, 365, '#38bdf8', 'decoy', true, { subKind: 'decoy_impact' });
      spawnParticles(state, b.x, b.y, '#38bdf8', 12);
      spawnParticles(state, b.x, b.y, '#fde047', 6);
      state.lureBeacons.push({ x: b.x, y: b.y, life: 1.45, maxLife: 1.45 });
      const sp = computeSpatial(p.x, p.y, b.x, b.y);
      state.events.push({ type: 'decoy_impact', x: b.x, y: b.y, ...sp });
      state.bolts.splice(i, 1);
    }
  }

  // Update Flares
  for (let i = state.flares.length - 1; i >= 0; i--) {
    const f = state.flares[i];
    f.life -= dt;
    if (Math.random() < 0.35) {
      spawnParticles(state, f.x, f.y, '#fb923c', 1);
    }
    if (f.life <= 0) state.flares.splice(i, 1);
  }

  // Update EMP Rings
  for (let i = state.empRings.length - 1; i >= 0; i--) {
    const e = state.empRings[i];
    e.radius += 620 * dt;
    e.alpha = Math.max(0, 1 - e.radius / e.maxRadius);
    if (e.radius >= e.maxRadius) state.empRings.splice(i, 1);
  }

  // Extraction Countdown, Staged Readability & Alarm
  if (state.extraction.active) {
    const totalDur = Math.max(1, state.sectorConfig.extractDuration || 10);
    state.extraction.timer = Math.max(0, state.extraction.timer - dt);
    if (state.extraction.timer <= 1.2) {
      state.extraction.doorAnim = Math.min(1, (1.2 - state.extraction.timer) / 1.2);
    }

    if (state.extraction.timer <= 0) {
      state.extraction.stage = 'OPEN';
      if (!state.extraction.openAnnounced) {
        state.extraction.openAnnounced = true;
        spawnParticles(state, state.map.lift.x, state.map.lift.y, '#4ade80', 18);
        spawnParticles(state, state.map.lift.x, state.map.lift.y, '#fef08a', 12);
        state.events.push({ type: 'door', open: true, slam: false, pan: 0, distFactor: 1 });
        state.events.push({
          type: 'radio',
          callout: 'HQ: LIFT DOORS OPEN — GET INSIDE THE BAY NOW!',
        });
      }
    } else if (state.extraction.timer <= 3.2) {
      state.extraction.stage = 'FINAL_HOLD';
      if (!state.extraction.finalHoldAnnounced) {
        state.extraction.finalHoldAnnounced = true;
        state.events.push({
          type: 'radio',
          callout: 'HQ: LIFT 3 SECONDS OUT — BRACE FOR FINAL CONTACT!',
        });
      }
    } else if (state.extraction.timer <= totalDur * 0.55) {
      state.extraction.stage = 'APPROACHING';
      if (!state.extraction.halfwayAnnounced) {
        state.extraction.halfwayAnnounced = true;
        state.events.push({
          type: 'radio',
          callout: 'HQ: LIFT AT 50% DESCENT — HOSTILES CONVERGING!',
        });
      }
    } else {
      state.extraction.stage = 'CALLING';
    }

    state.extraction.alarmTimer -= dt;
    if (state.extraction.alarmTimer <= 0) {
      state.extraction.alarmTimer = state.extraction.stage === 'FINAL_HOLD' ? 1.05 : 1.45;
      const alarmRad = state.extraction.stage === 'FINAL_HOLD' ? 960 : 780;
      emitRipple(state, state.map.lift.x, state.map.lift.y, alarmRad, '#f87171', 'alarm', true);
      // Ensure distant patrolling monsters on large sectors still rally toward the active lift
      for (const rm of state.monsters) {
        if (rm.stunTimer > 0 || rm.state === 'CHASE') continue;
        if (rm.state === 'PATROL') {
          if (rm.type === 'lurker' && rm.disguised) {
            rm.disguised = false;
            rm.wakeTimer = 0.45;
            rm.reDisguiseCooldown = 14;
          }
          rm.state = 'INVESTIGATE';
          rm.targetX = state.map.lift.x;
          rm.targetY = state.map.lift.y;
          rm.lastKnownX = state.map.lift.x;
          rm.lastKnownY = state.map.lift.y;
          rm.stateTimer = 5.0;
          rm.cachedStep = null;
        }
      }
      state.events.push({ type: 'alarm' });
      const prog = 1 - state.extraction.timer / totalDur;
      state.events.push({ type: 'lift_rumble', intensity: 0.35 + prog * 0.65 });
    }

    if (state.extraction.timer <= 0) {
      const lift = state.map.lift;
      const inBay =
        Math.abs(p.x - lift.x) <= lift.halfSize && Math.abs(p.y - lift.y) <= lift.halfSize;
      if (inBay && !p.hidingLocker) {
        state.phase = 'EXTRACTED';
        state.events.push({ type: 'extracted' });
        return flushEvents();
      }
      state.extraction.timer = 0;
    }
  }

  // Update Smoke Clouds & Motion Sensors
  if (state.smokes) {
    for (let i = state.smokes.length - 1; i >= 0; i--) {
      state.smokes[i].life -= dt;
      if (state.smokes[i].life <= 0) state.smokes.splice(i, 1);
    }
  }
  if (state.sensors) {
    for (let i = state.sensors.length - 1; i >= 0; i--) {
      const s = state.sensors[i];
      s.life -= dt;
      if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
      if (s.cooldown <= 0) {
        const sRad = s.radius || 120;
        const triggered = state.monsters.filter((m) => Math.hypot(m.x - s.x, m.y - s.y) <= sRad);
        if (triggered.length > 0) {
          s.cooldown = 3.2;
          for (const tm of triggered) tm.pingTimer = Math.max(tm.pingTimer, 6.0);
          state.threatPings.push({ x: s.x, y: s.y, color: '#38bdf8', life: 2.0, maxLife: 2.0 });
          emitRipple(state, s.x, s.y, Math.max(145, sRad + 25), '#38bdf8', 'decoy', false, { subKind: 'cctv' });
          const sp = computeSpatial(p.x, p.y, s.x, s.y, 620, activeSegs);
          state.events.push({ type: 'sensor_ping', ...sp });
        }
      }
      if (s.life <= 0) state.sensors.splice(i, 1);
    }
  }

  const beamActive = p.flashlightOn && !p.hidingLocker && p.battery > 0;
  const effectiveRange = beamParams.range;
  const effectiveHalfAngle = beamParams.halfAngle;

  // Update Monsters
  let minDist = 9999;
  let watcherNear = 9999;

  for (const m of state.monsters) {
    if (m.pingTimer > 0) m.pingTimer = Math.max(0, m.pingTimer - dt);
    if (m.roarTimer > 0) m.roarTimer = Math.max(0, m.roarTimer - dt);
    if (m.alertCueTimer > 0) m.alertCueTimer = Math.max(0, m.alertCueTimer - dt);
    if (m.reDisguiseCooldown > 0) m.reDisguiseCooldown = Math.max(0, m.reDisguiseCooldown - dt);

    if (m.stunTimer > 0) {
      m.stunTimer = Math.max(0, m.stunTimer - dt);
      m.frozen = true;
      m.vx = 0;
      m.vy = 0;
      m.lungeTimer = 0;
      if (m.stunTimer <= 0 && m.type === 'warden' && m.postStunOverdrive) {
        // Recovering from Containment Pylon -> roar into Phase 2 Overdrive hunt!
        m.postStunOverdrive = false;
        m.frozen = false;
        m.roarTimer = 0.9;
        m.roarCooldown = 5.0;
        const rallyX = state.extraction.active ? state.map.lift.x : p.x;
        const rallyY = state.extraction.active ? state.map.lift.y : p.y;
        m.state = 'INVESTIGATE';
        m.targetX = rallyX;
        m.targetY = rallyY;
        m.lastKnownX = rallyX;
        m.lastKnownY = rallyY;
        m.stateTimer = 5.5;
        m.cachedStep = null;
        const sp = computeSpatial(p.x, p.y, m.x, m.y, 780, activeSegs);
        const roarSpec = getMonsterSoundRippleSpec('warden', 'roar', {
          overdrive: true,
          variantColor: m.variantRipple,
        });
        emitRipple(state, m.x, m.y, roarSpec.maxRadius, roarSpec.color, 'monster', false, {
          subKind: roarSpec.subKind,
          accentColor: roarSpec.accentColor,
          ringCount: roarSpec.ringCount,
          monsterType: m.type,
        });
        state.shake = Math.max(state.shake, 11 * sp.distFactor);
        addFloater(state, m.x, m.y - 24, 'OVERDRIVE HUNT!', '#f43f5e');
        state.events.push({ type: 'warden_roar', ...sp });
      }
      continue;
    }
    if (m.type !== 'husk') m.frozen = false;
    m.dazzled = false;

    const distToPlayer = Math.hypot(m.x - p.x, m.y - p.y);
    if (distToPlayer < minDist) minDist = distToPlayer;
    if (m.type === 'watcher' && distToPlayer < watcherNear) watcherNear = distToPlayer;

    // Bestiary Seen & Rare Variant Encounter tracking when illuminated
    const monsterLit =
      beamActive &&
      pointInCone(m.x, m.y, p.x, p.y, p.aimAngle, effectiveHalfAngle, effectiveRange, activeSegs);
    if (state.seenTypes && !state.seenTypes.includes(m.type) && monsterLit) {
      state.seenTypes.push(m.type);
    }
    if (
      m.isRareVariant &&
      !m.rareAnnounced &&
      (monsterLit || (distToPlayer < 165 && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)))
    ) {
      m.rareAnnounced = true;
      if (!state.encounteredRareVariants) state.encounteredRareVariants = [];
      if (!state.encounteredRareVariants.some((e) => e.variantId === m.variantId)) {
        state.encounteredRareVariants.push({
          variantId: m.variantId,
          name: m.variantName,
          bounty: m.variantBounty || 140,
        });
      }
      addFloater(state, m.x, m.y - 22, `RARE: ${m.variantName}`, m.variantTint || '#fbbf24');
      state.events.push({ type: 'rare_encounter', monster: m });
      state.events.push({
        type: 'radio',
        callout: `HQ: ANOMALY DETECTED — ${m.variantName}! SURVIVE FOR +$${m.variantBounty || 140} BOUNTY!`,
      });
    }

    // Ashen Husk battery drain aura when close
    if (m.batteryDrainAura && !m.frozen && distToPlayer < 115 && p.flashlightOn && !p.hidingLocker) {
      p.battery = Math.max(0, p.battery - m.batteryDrainAura * dt);
    }

    // Smoke cloud sight break
    const inSmoke =
      state.smokes &&
      state.smokes.some((sm) => lineIntersectsCircle(p.x, p.y, m.x, m.y, sm.x, sm.y, sm.radius));

    // Armed Boss Containment Pylons stun THE WARDEN for 6.5s and unlock extraction lift
    if (m.type === 'warden' && state.map.bossPylons) {
      for (const pylon of state.map.bossPylons) {
        if (pylon.armed && !pylon.discharged && Math.hypot(m.x - pylon.x, m.y - pylon.y) <= (pylon.radius || 138)) {
          dischargeBossPylon(state, pylon, m);
          break;
        }
      }
      if (m.stunTimer > 0) {
        m.frozen = true;
        m.vx = 0;
        m.vy = 0;
        continue;
      }
    }

    // Monsters triggering armed Floor Shock Traps get stunned 5.5s!
    if (state.map.traps) {
      for (const tr of state.map.traps) {
        if (tr.armed && Math.hypot(m.x - tr.x, m.y - tr.y) <= 22) {
          tr.armed = false;
          m.stunTimer = 5.5;
          m.vx = 0;
          m.vy = 0;
          m.lungeTimer = 0;
          m.state = 'PATROL';
          spawnParticles(state, tr.x, tr.y, '#38bdf8', 14);
          emitRipple(state, tr.x, tr.y, 290, '#38bdf8', 'hazard', false, { subKind: 'trap_snap' });
          addFloater(state, tr.x, tr.y, 'MONSTER SHOCKED!', '#38bdf8');
          const sp = computeSpatial(p.x, p.y, tr.x, tr.y, 620, activeSegs);
          state.events.push({ type: 'trap_snap', ...sp });
        }
      }
    }
    if (m.stunTimer > 0) {
      m.frozen = true;
      m.vx = 0;
      m.vy = 0;
      continue;
    }

    let hasActiveContact = false;

    // Husk Weeping Angel Check: freezes when hit by Flashlight Cone OR Flare, with 0.35s wake telegraph
    if (m.type === 'husk') {
      const inBeam =
        beamActive &&
        !inSmoke &&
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
      if (inBeam || inFlare) {
        if (!m.frozen) {
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 620, activeSegs);
          const scrapeSpec = getMonsterSoundRippleSpec('husk', 'growl', {
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, scrapeSpec.maxRadius, scrapeSpec.color, 'monster', false, {
            subKind: scrapeSpec.subKind,
            accentColor: scrapeSpec.accentColor,
            ringCount: scrapeSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({ type: 'husk_scrape', ...sp });
        }
        m.frozen = true;
        m.vx = 0;
        m.vy = 0;
        m.lungeTimer = 0;
        m.wakeTimer = 0.35;
        continue;
      }
      if (m.frozen) {
        m.frozen = false;
        const sp = computeSpatial(p.x, p.y, m.x, m.y, 620, activeSegs);
        const wakeSpec = getMonsterSoundRippleSpec('husk', 'growl', {
          chasing: true,
          variantColor: m.variantRipple,
        });
        emitRipple(state, m.x, m.y, wakeSpec.maxRadius, wakeSpec.color, 'monster', false, {
          subKind: wakeSpec.subKind,
          accentColor: wakeSpec.accentColor,
          ringCount: wakeSpec.ringCount,
          monsterType: m.type,
        });
        state.events.push({ type: 'husk_scrape', ...sp });
      }
      if (m.wakeTimer > 0) {
        m.wakeTimer = Math.max(0, m.wakeTimer - dt);
        m.vx = 0;
        m.vy = 0;
        continue;
      }
      const huskHasLos = !inSmoke && distToPlayer < 420 && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs);
      const huskCloseSense = !inSmoke && distToPlayer < 165;
      if (!p.hidingLocker && (huskHasLos || huskCloseSense)) {
        if (m.state !== 'CHASE') {
          m.state = 'CHASE';
          m.alertCueTimer = 1.1;
        }
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
        m.stateTimer = 2.4;
        hasActiveContact = true;
      }
    }

    // Lurker (4th Monster): Disguised Ambush Predator
    if (m.type === 'lurker') {
      if (m.disguised) {
        m.vx = 0;
        m.vy = 0;
        const illuminated =
          beamActive &&
          pointInCone(m.x, m.y, p.x, p.y, p.aimAngle, effectiveHalfAngle, 210, activeSegs);
        if (illuminated && Math.random() < dt * 1.4) {
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 620, activeSegs);
          const chitterSpec = getMonsterSoundRippleSpec('lurker', 'growl', {
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, chitterSpec.maxRadius, chitterSpec.color, 'monster', false, {
            subKind: chitterSpec.subKind,
            accentColor: chitterSpec.accentColor,
            ringCount: chitterSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({ type: 'lurker_growl', ...sp });
        }
        const ambushDist = p.sprinting ? 132 : p.crouching ? 56 : 86;
        if (!p.hidingLocker && !inSmoke && distToPlayer < ambushDist && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)) {
          m.disguised = false;
          m.wakeTimer = 0.45;
          m.reDisguiseCooldown = 8.5;
          m.alertCueTimer = 1.3;
          m.state = 'CHASE';
          m.targetX = p.x;
          m.targetY = p.y;
          m.lastKnownX = p.x;
          m.lastKnownY = p.y;
          m.stateTimer = 4.2;
          hasActiveContact = true;
          if (m.extraSlow && distToPlayer < 120) {
            p.slowTimer = Math.max(p.slowTimer, m.extraSlow);
            addFloater(state, p.x, p.y, 'VENOM SLOW!', '#4ade80');
          }
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 620, activeSegs);
          const ambushSpec = getMonsterSoundRippleSpec('lurker', 'alert', {
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, ambushSpec.maxRadius, ambushSpec.color, 'monster', false, {
            subKind: ambushSpec.subKind,
            accentColor: ambushSpec.accentColor,
            ringCount: ambushSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({ type: 'lurker_growl', ...sp });
          state.threatPings.push({ x: m.x, y: m.y, color: m.variantTint || '#fb923c', life: 1.8, maxLife: 1.8 });
        } else {
          continue;
        }
      }
      if (m.wakeTimer > 0) {
        m.wakeTimer = Math.max(0, m.wakeTimer - dt);
        m.vx = 0;
        m.vy = 0;
        continue;
      }
      if (!p.hidingLocker && !inSmoke && distToPlayer < 220 && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)) {
        if (m.state !== 'CHASE') m.alertCueTimer = 1.0;
        m.state = 'CHASE';
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
        m.stateTimer = Math.max(m.stateTimer, 2.4);
        m.reDisguiseCooldown = Math.max(m.reDisguiseCooldown || 0, 6.0);
        hasActiveContact = true;
      }
      if (
        m.state === 'PATROL' &&
        !state.extraction.active &&
        (m.reDisguiseCooldown || 0) <= 0 &&
        distToPlayer > 300 &&
        !hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)
      ) {
        m.disguised = true;
        m.vx = 0;
        m.vy = 0;
        continue;
      }
    }

    // Watcher Directional Gaze Cone Detection (synced live with renderer cone & High Beam dazzle)
    let watcherDazzled = false;
    if (m.type === 'watcher') {
      watcherDazzled =
        beamActive &&
        beamParams.mode === 'high' &&
        pointInCone(m.x, m.y, p.x, p.y, p.aimAngle, effectiveHalfAngle, effectiveRange, activeSegs);
      m.dazzled = watcherDazzled;
      const detectMult = beamParams.mode === 'stealth' ? 0.52 : beamParams.mode === 'high' ? 1.15 : 1.0;
      const gazeRange = 280 * detectMult;
      const gazeHalfAngle = 0.58 * detectMult;
      m.gazeRange = gazeRange;
      m.gazeHalfAngle = gazeHalfAngle;
      const inGaze = pointInCone(p.x, p.y, m.x, m.y, m.angle, gazeHalfAngle, gazeRange, activeSegs);
      const canSee =
        !inSmoke &&
        (!p.hidingLocker || m.sawChaseLocker) &&
        ((beamActive && inGaze) ||
          (distToPlayer <= 78 && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)));
      if (canSee) {
        if (m.state !== 'CHASE') {
          m.alertCueTimer = 1.25;
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 620, activeSegs);
          const alertSpec = getMonsterSoundRippleSpec('watcher', 'alert', {
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, alertSpec.maxRadius, alertSpec.color, 'monster', false, {
            subKind: alertSpec.subKind,
            accentColor: alertSpec.accentColor,
            ringCount: alertSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({ type: 'monster_alert', monster: m, ...sp });
          state.threatPings.push({ x: m.x, y: m.y, color: alertSpec.color, life: 1.5, maxLife: 1.5 });
        }
        m.state = 'CHASE';
        m.patrolScanTimer = 0;
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
        m.stateTimer = 2.8;
        hasActiveContact = true;
      }
    } else if (m.type === 'warden') {
      const canSpot =
        !inSmoke &&
        (!p.hidingLocker || m.sawChaseLocker) &&
        distToPlayer < (beamActive ? 220 : 138) &&
        hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs);
      if (canSpot) {
        if (m.state !== 'CHASE') {
          m.alertCueTimer = 1.4;
          m.roarTimer = 0.85;
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 720, activeSegs);
          const spotRoarSpec = getMonsterSoundRippleSpec('warden', 'alert', {
            overdrive: Boolean(m.overdrive),
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, spotRoarSpec.maxRadius, spotRoarSpec.color, 'monster', false, {
            subKind: spotRoarSpec.subKind,
            accentColor: spotRoarSpec.accentColor,
            ringCount: spotRoarSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({ type: 'warden_roar', ...sp });
          state.threatPings.push({ x: m.x, y: m.y, color: spotRoarSpec.color, life: 2.0, maxLife: 2.0 });
          if (!state.wardenAnnounced) {
            state.wardenAnnounced = true;
            state.events.push({ type: 'radio', callout: 'HQ: APEX WARDEN LOCKED ON — USE EMP OR BREAK LOS!' });
          }
        }
        m.state = 'CHASE';
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
        m.stateTimer = 4.2;
        hasActiveContact = true;
      }
      m.roarCooldown = Math.max(0, (m.roarCooldown ?? 6) - dt);
      if (m.state === 'CHASE' && distToPlayer < 260 && m.roarCooldown <= 0) {
        m.roarCooldown = m.overdrive ? 6.2 : 8.5;
        m.roarTimer = 0.85;
        const sp = computeSpatial(p.x, p.y, m.x, m.y, 720, activeSegs);
        const chaseRoarSpec = getMonsterSoundRippleSpec('warden', 'roar', {
          overdrive: Boolean(m.overdrive),
          variantColor: m.variantRipple,
        });
        emitRipple(state, m.x, m.y, chaseRoarSpec.maxRadius, chaseRoarSpec.color, 'monster', false, {
          subKind: chaseRoarSpec.subKind,
          accentColor: chaseRoarSpec.accentColor,
          ringCount: chaseRoarSpec.ringCount,
          monsterType: m.type,
        });
        state.shake = Math.max(state.shake, (m.overdrive ? 11 : 9) * sp.distFactor);
        state.watcherFlicker = Math.max(state.watcherFlicker, 0.72 * sp.distFactor);
        addFloater(state, m.x, m.y - 24, m.overdrive ? 'OVERDRIVE ROAR!' : 'APEX ROAR!', '#f43f5e');
        state.events.push({ type: 'warden_roar', ...sp });
      }
    } else if (m.type === 'stalker') {
      if ((!p.hidingLocker || m.sawChaseLocker) && distToPlayer < 48 && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)) {
        if (m.state !== 'CHASE') {
          m.alertCueTimer = 1.2;
          state.stalkerAlerts += 1;
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 620, activeSegs);
          const stalkerAlertSpec = getMonsterSoundRippleSpec('stalker', 'alert', {
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, stalkerAlertSpec.maxRadius, stalkerAlertSpec.color, 'monster', false, {
            subKind: stalkerAlertSpec.subKind,
            accentColor: stalkerAlertSpec.accentColor,
            ringCount: stalkerAlertSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({ type: 'monster_alert', monster: m, ...sp });
          state.threatPings.push({ x: m.x, y: m.y, color: stalkerAlertSpec.color, life: 1.5, maxLife: 1.5 });
        }
        m.state = 'CHASE';
        m.targetX = p.x;
        m.targetY = p.y;
        m.lastKnownX = p.x;
        m.lastKnownY = p.y;
        m.stateTimer = 2.2;
        hasActiveContact = true;
      }
    }

    // Track Close Calls
    if (m.state === 'CHASE' && distToPlayer < 95) {
      m.wasCloseChase = true;
    } else if (m.wasCloseChase && (distToPlayer > 165 || m.state === 'PATROL')) {
      m.wasCloseChase = false;
      state.closeCalls += 1;
      state.events.push({ type: 'close_call' });
    }

    // If player hid unseen inside a locker during a chase, monster searches around last known position
    if (m.state === 'CHASE' && p.hidingLocker && !m.sawChaseLocker) {
      enterSearchState(m, state, m.lastKnownX ?? m.targetX, m.lastKnownY ?? m.targetY);
    }

    const tutMinTx = state.map.isTutorial && p.bagValue === 0 ? 11 : 0;

    if (m.state === 'CHASE' || m.state === 'INVESTIGATE' || m.state === 'SEARCH') {
      m.stateTimer -= dt;
      if (m.state === 'CHASE' && (!p.hidingLocker || m.sawChaseLocker)) {
        if (m.type === 'watcher' && !inSmoke && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)) {
          m.targetX = p.x;
          m.targetY = p.y;
          m.lastKnownX = p.x;
          m.lastKnownY = p.y;
          hasActiveContact = true;
        } else if (m.type === 'warden' && !inSmoke && (hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs) || (distToPlayer < 165 && !p.crouching))) {
          m.targetX = p.x;
          m.targetY = p.y;
          m.lastKnownX = p.x;
          m.lastKnownY = p.y;
          hasActiveContact = true;
        } else if (m.type === 'stalker' && distToPlayer < 130 && !p.crouching) {
          m.targetX = p.x;
          m.targetY = p.y;
          m.lastKnownX = p.x;
          m.lastKnownY = p.y;
          hasActiveContact = true;
        } else if (m.type === 'lurker' && !inSmoke && distToPlayer < 175 && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs)) {
          m.targetX = p.x;
          m.targetY = p.y;
          m.lastKnownX = p.x;
          m.lastKnownY = p.y;
          hasActiveContact = true;
        }
      }

      if (m.stateTimer <= 0) {
        if (m.state === 'CHASE' || m.state === 'INVESTIGATE') {
          enterSearchState(m, state, m.lastKnownX ?? m.targetX, m.lastKnownY ?? m.targetY);
        } else {
          // Gradually lose interest and return to PATROL
          m.state = 'PATROL';
          m.sawChaseLocker = false;
          m.searchWaypoints = [];
          m.searchPauseTimer = 0;
          const wp = pickRandomWalkable(state.map, state.rng || Math.random, tutMinTx);
          m.targetX = wp.x;
          m.targetY = wp.y;
          m.cachedStep = null;
        }
      }
    }

    if (Math.hypot(m.targetX - m.x, m.targetY - m.y) < 24) {
      if (m.state === 'PATROL') {
        if (m.type === 'watcher' && (m.patrolScanTimer || 0) <= 0 && !m._justScannedPatrol) {
          m.patrolScanTimer = 0.7;
          m.searchBaseAngle = m.angle || 0;
          m._justScannedPatrol = true;
        } else {
          m._justScannedPatrol = false;
          const wp = pickRandomWalkable(state.map, state.rng || Math.random, tutMinTx);
          m.targetX = wp.x;
          m.targetY = wp.y;
          m.cachedStep = null;
        }
      } else if (m.state === 'INVESTIGATE') {
        // Reached heard sound without sighting player -> sweep surrounding area
        enterSearchState(m, state, m.targetX, m.targetY);
      } else if (m.state === 'SEARCH') {
        if (m.searchPauseTimer <= 0) {
          m.searchPauseTimer = m.type === 'watcher' ? 0.85 : 0.55;
          m.searchBaseAngle = m.angle || 0;
        }
        if (m.searchWaypoints && m.searchWaypoints.length > 0) {
          const nextWp = m.searchWaypoints.shift();
          m.targetX = nextWp.x;
          m.targetY = nextWp.y;
          m.cachedStep = null;
        } else {
          m.stateTimer = Math.min(m.stateTimer, 0.9);
        }
      } else if (m.state === 'CHASE' && !hasActiveContact) {
        // Reached stale last-known position without sighting player -> immediately fan out into SEARCH
        enterSearchState(m, state, m.targetX, m.targetY);
      }
    }

    // Door Bashing Check when CHASE / INVESTIGATE / SEARCH (never bashes locked vault doors)
    let bashingDoor = null;
    if (
      state.map.doors &&
      (m.state === 'CHASE' || m.state === 'INVESTIGATE' || m.state === 'SEARCH')
    ) {
      for (const d of state.map.doors) {
        if (
          !d.open &&
          !d.broken &&
          !d.locked &&
          Math.hypot(d.x - m.x, d.y - m.y) < 34 &&
          hasLineOfSight(m.x, m.y, d.x, d.y, state.map.segments)
        ) {
          bashingDoor = d;
          break;
        }
      }
    }

    m.bashing = Boolean(bashingDoor);
    if (bashingDoor) {
      m.stuckTimer = 0;
      m.vx = 0;
      m.vy = 0;
      m.angle = Math.atan2(bashingDoor.y - m.y, bashingDoor.x - m.x);
      m.visualAngle = lerpAngle(m.visualAngle ?? m.angle, m.angle, 1 - Math.exp(-14 * dt));
      m.bashTimer -= dt * (m.doorBashMult || 1);
      if (m.bashTimer <= 0) {
        m.bashTimer = m.type === 'warden' ? 0.65 : 0.9;
        bashingDoor.hp -= m.type === 'warden' ? 2 : 1;
        spawnParticles(state, bashingDoor.x, bashingDoor.y, '#f59e0b', 8);
        const bashSpec = getMonsterSoundRippleSpec(m.type, 'door_bash', {
          variantColor: m.variantRipple,
        });
        emitRipple(state, bashingDoor.x, bashingDoor.y, bashSpec.maxRadius, bashSpec.color, 'monster', false, {
          subKind: bashSpec.subKind,
          accentColor: bashSpec.accentColor,
          ringCount: bashSpec.ringCount,
          monsterType: m.type,
        });
        state.threatPings.push({
          x: bashingDoor.x,
          y: bashingDoor.y,
          color: '#ef4444',
          life: 1.5,
          maxLife: 1.5,
        });
        const sp = computeSpatial(p.x, p.y, bashingDoor.x, bashingDoor.y, 620, activeSegs);
        state.events.push({ type: 'door_bang', ...sp });
        state.shake = Math.max(state.shake, 4 * sp.distFactor);
        if (bashingDoor.hp <= 0) {
          bashingDoor.broken = true;
          bashingDoor.open = true;
          invalidateSegments(state.map);
          addFloater(state, bashingDoor.x, bashingDoor.y, 'DOOR BREACHED!', '#ef4444');
          spawnParticles(state, bashingDoor.x, bashingDoor.y, '#ef4444', 14);
        }
      }
    } else if (m.state === 'PATROL' && m.type === 'watcher' && (m.patrolScanTimer || 0) > 0) {
      // Watcher pauses at patrol corners to sweep its gaze cone across corridors
      m.patrolScanTimer = Math.max(0, m.patrolScanTimer - dt);
      m.vx = 0;
      m.vy = 0;
      m.stuckTimer = 0;
      m.angle = (m.searchBaseAngle || 0) + Math.sin(state.time * 3.8 + m.x * 0.02) * 1.1;
      m.visualAngle = lerpAngle(m.visualAngle ?? m.angle, m.angle, 1 - Math.exp(-9 * dt));
    } else if (m.state === 'SEARCH' && m.searchPauseTimer > 0) {
      // Head-scanning sweep pause at search point (especially tense for Watchers!)
      m.searchPauseTimer = Math.max(0, m.searchPauseTimer - dt);
      m.vx = 0;
      m.vy = 0;
      m.stuckTimer = 0;
      const sweepSpeed = m.type === 'watcher' ? 4.4 : 3.2;
      const sweepSpan = m.type === 'watcher' ? 1.15 : 0.85;
      m.angle = (m.searchBaseAngle || 0) + Math.sin(state.time * sweepSpeed + m.x * 0.03) * sweepSpan;
      m.visualAngle = lerpAngle(m.visualAngle ?? m.angle, m.angle, 1 - Math.exp(-10 * dt));
    } else {
      const pathOpts = { avoidClosedDoors: m.state === 'PATROL', smooth: true };
      m.pathTimer -= dt;
      if (
        !m.cachedStep ||
        m.pathTimer <= 0 ||
        Math.hypot(m.cachedStep.x - m.x, m.cachedStep.y - m.y) < 14
      ) {
        m.pathTimer = m.state === 'CHASE' ? 0.2 : m.state === 'SEARCH' ? 0.34 : 0.45;
        m.cachedStep = bfsNextStep(state.map, m.x, m.y, m.targetX, m.targetY, pathOpts);
        if (!m.cachedStep) {
          // Target is unreachable (locked vault door or closed door while patrolling): pick reachable waypoint
          if (m.state === 'SEARCH' && m.searchWaypoints && m.searchWaypoints.length > 0) {
            const alt = m.searchWaypoints.shift();
            m.targetX = alt.x;
            m.targetY = alt.y;
            m.cachedStep = bfsNextStep(state.map, m.x, m.y, m.targetX, m.targetY, pathOpts);
          } else {
            let foundStep = null;
            for (let attempt = 0; attempt < 6; attempt++) {
              const wp = pickRandomWalkable(state.map, state.rng || Math.random, tutMinTx);
              const candidate = bfsNextStep(state.map, m.x, m.y, wp.x, wp.y, pathOpts);
              if (candidate) {
                m.targetX = wp.x;
                m.targetY = wp.y;
                foundStep = candidate;
                break;
              }
            }
            if (!foundStep) {
              const wp = pickRandomWalkable(state.map, state.rng || Math.random, tutMinTx);
              m.targetX = wp.x;
              m.targetY = wp.y;
              foundStep = bfsNextStep(state.map, m.x, m.y, wp.x, wp.y, { avoidClosedDoors: false, smooth: true });
            }
            if (m.state !== 'PATROL') {
              m.state = 'PATROL';
              m.stateTimer = 0;
              m.searchWaypoints = [];
            }
            m.cachedStep = foundStep;
          }
        }
      }

      let speed =
        m.state === 'CHASE'
          ? m.chaseSpeed
          : m.state === 'INVESTIGATE'
            ? m.investigateSpeed
            : m.state === 'SEARCH'
              ? m.searchSpeed || m.patrolSpeed * 1.15
              : m.patrolSpeed;
      if (watcherDazzled) speed *= 0.45;
      if (m.lungeTimer > 0) speed *= 1.16;
      if (overQuota.threatSpeedMult > 1) speed *= overQuota.threatSpeedMult;

      const stepTarget = m.cachedStep || { x: m.x, y: m.y };
      const dx = stepTarget.x - m.x;
      const dy = stepTarget.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d > 1) {
        m.trailTimer = (m.trailTimer || 0) - dt;
        if (m.trailTimer <= 0) {
          m.trailTimer = 0.04;
          if (m.type === 'husk' || m.state === 'CHASE') {
            const ang = Number.isFinite(m.visualAngle) ? m.visualAngle : m.angle || 0;
            const norm = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            const row = Math.round(norm / (Math.PI / 4)) % 8;
            const col = m.type === 'husk' ? 2 + (Math.floor(state.time * 12) % 4) : 3 + (Math.floor(state.time * 12) % 3);
            m.trail.push({ x: m.x, y: m.y, angle: m.angle, row, col });
            if (m.trail.length > 6) m.trail.shift();
          } else if (m.trail.length > 0) {
            m.trail.shift();
          }
        }

        // Soft monster-to-monster separation steering so packs flank instead of stacking into one blob
        let sepX = 0;
        let sepY = 0;
        for (const other of state.monsters) {
          if (other === m || other.disguised) continue;
          const odx = m.x - other.x;
          const ody = m.y - other.y;
          const od = Math.hypot(odx, ody);
          const minSep = (m.radius + other.radius) * 1.65;
          if (od > 0.001 && od < minSep) {
            const push = (minSep - od) / minSep;
            sepX += (odx / od) * push;
            sepY += (ody / od) * push;
          }
        }
        let dirX = dx / d + sepX * 0.65;
        let dirY = dy / d + sepY * 0.65;
        const dirLen = Math.hypot(dirX, dirY) || 1;
        dirX /= dirLen;
        dirY /= dirLen;

        const prevX = m.x;
        const prevY = m.y;
        const stepX = dirX * speed * dt;
        const stepY = dirY * speed * dt;
        const res = resolveCircleWorldCollision(state.map, m.x + stepX, m.y + stepY, m.radius);
        m.x = res.x;
        m.y = res.y;
        m.vx = dt > 0 ? (m.x - prevX) / dt : 0;
        m.vy = dt > 0 ? (m.y - prevY) / dt : 0;
        m.angle = Math.atan2(dy, dx);
        m.visualAngle = lerpAngle(m.visualAngle ?? m.angle, m.angle, 1 - Math.exp(-14 * dt));

        // Stuck detection & smooth recovery
        const movedSinceCheck = Math.hypot(m.x - (m.lastProgressX ?? m.x), m.y - (m.lastProgressY ?? m.y));
        if (movedSinceCheck < 6) {
          m.stuckTimer = (m.stuckTimer || 0) + dt;
          if (m.stuckTimer >= 0.75) {
            m.stuckTimer = 0;
            m.lastProgressX = m.x;
            m.lastProgressY = m.y;
            m.cachedStep = null;
            m.pathTimer = 0;
            if (m.state === 'SEARCH' && m.searchWaypoints && m.searchWaypoints.length > 0) {
              const alt = m.searchWaypoints.shift();
              m.targetX = alt.x;
              m.targetY = alt.y;
            } else {
              const wp = pickRandomWalkable(state.map, state.rng || Math.random, tutMinTx);
              m.targetX = wp.x;
              m.targetY = wp.y;
            }
          }
        } else {
          m.stuckTimer = 0;
          m.lastProgressX = m.x;
          m.lastProgressY = m.y;
        }
      } else {
        m.vx = 0;
        m.vy = 0;
      }

      // Monster footsteps emit archetype-colored soundwave ripples + directional stereo SFX
      const monsterMoving = Math.hypot(m.vx || 0, m.vy || 0) > 8;
      if (monsterMoving) {
        m.stepTimer += dt;
        const mInterval = m.state === 'CHASE' ? 0.30 : m.state === 'INVESTIGATE' ? 0.44 : 0.68;
        if (m.stepTimer >= mInterval) {
          m.stepTimer = 0;
          const stepSpec = getMonsterSoundRippleSpec(m.type, 'step', {
            chasing: m.state === 'CHASE',
            investigating: m.state === 'INVESTIGATE',
            overdrive: Boolean(m.overdrive),
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, stepSpec.maxRadius, stepSpec.color, 'monster', false, {
            subKind: stepSpec.subKind,
            accentColor: stepSpec.accentColor,
            ringCount: stepSpec.ringCount,
            monsterType: m.type,
          });
          if (distToPlayer < 520) {
            const sp = computeSpatial(p.x, p.y, m.x, m.y, 520, activeSegs);
            state.events.push({
              type: 'monster_step',
              monsterType: m.type,
              chasing: m.state === 'CHASE',
              ...sp,
            });
          }
        }
      }

      // Periodic spatialized monster vocal growls/roars when stalking or chasing nearby
      if (typeof m.growlTimer !== 'number') {
        m.growlTimer = 2.4 + Math.random() * 4.8;
      }
      m.growlTimer -= dt * (m.state === 'CHASE' ? 1.55 : 1.0) * (overQuota.growlRateMult || 1);
      if (m.growlTimer <= 0) {
        m.growlTimer = m.state === 'CHASE' ? 3.2 + Math.random() * 2.2 : 5.8 + Math.random() * 4.2;
        if (distToPlayer < 480) {
          const sp = computeSpatial(p.x, p.y, m.x, m.y, 480, activeSegs);
          const growlSpec = getMonsterSoundRippleSpec(m.type, 'growl', {
            chasing: m.state === 'CHASE',
            overdrive: Boolean(m.overdrive),
            variantColor: m.variantRipple,
          });
          emitRipple(state, m.x, m.y, growlSpec.maxRadius, growlSpec.color, 'monster', false, {
            subKind: growlSpec.subKind,
            accentColor: growlSpec.accentColor,
            ringCount: growlSpec.ringCount,
            monsterType: m.type,
          });
          state.events.push({
            type: 'monster_growl',
            monsterType: m.type,
            mood: m.state === 'CHASE' ? 'chase' : 'ambient',
            ...sp,
          });
        }
      }
    }

    // Readable attack lunge windup telegraph + contact check
    const postMoveDist = Math.hypot(m.x - p.x, m.y - p.y);
    const killDist = m.radius + p.radius - 2;
    const canStrikePlayer = (!p.hidingLocker || m.sawChaseLocker) && hasLineOfSight(m.x, m.y, p.x, p.y, activeSegs);
    if (canStrikePlayer && postMoveDist < killDist + 28 && m.state === 'CHASE') {
      m.lungeTimer = Math.min(0.32, (m.lungeTimer || 0) + dt);
    } else {
      m.lungeTimer = Math.max(0, (m.lungeTimer || 0) - dt * 2.0);
    }

    const lungeReady = m.lungeTimer >= 0.22 || postMoveDist < killDist * 0.62;
    if (postMoveDist < killDist && (!p.hidingLocker || m.sawChaseLocker) && lungeReady) {
      if (p.invulnTimer > 0) continue;
      if ((p.hp ?? 2) > 1) {
        p.hp = (p.hp ?? 2) - 1;
        p.invulnTimer = 1.85;
        p.adrenalineTimer = Math.max(p.adrenalineTimer, 2.5 + ((stats.adrenalineDuration || 6) > 6 ? 0.8 : 0));
        p.stamina = p.maxStamina;
        if ((stats.shieldBatteryRestore || 0) > 0) {
          p.battery = Math.min(100, p.battery + stats.shieldBatteryRestore);
        }
        const shieldStun = 2.4 + (stats.shieldStunBonus || 0);
        const shieldBlastRad = 105 + (stats.shieldRadiusBonus || 0);
        m.stunTimer = Math.max(m.stunTimer || 0, shieldStun);
        m.frozen = true;
        m.lungeTimer = 0;
        m.vx = 0;
        m.vy = 0;
        m.state = 'PATROL';
        // Physical Rig Shield arc knockback pushing attacker & nearby threats back cleanly
        const pushBack = (target, distPx) => {
          const ka = Math.atan2(target.y - p.y, target.x - p.x);
          const pushed = resolveCircleWorldCollision(
            state.map,
            target.x + Math.cos(ka) * distPx,
            target.y + Math.sin(ka) * distPx,
            target.radius
          );
          target.x = pushed.x;
          target.y = pushed.y;
          target.cachedStep = null;
        };
        pushBack(m, 44);
        for (const other of state.monsters) {
          if (other !== m && Math.hypot(other.x - p.x, other.y - p.y) < shieldBlastRad) {
            other.stunTimer = Math.max(other.stunTimer, Math.max(1.8, shieldStun - 0.5));
            other.frozen = true;
            other.lungeTimer = 0;
            other.vx = 0;
            other.vy = 0;
            other.state = 'PATROL';
            pushBack(other, 34);
          }
        }
        state.hitstopTimer = 0.075;
        state.shieldFlashTimer = 0.48;
        state.empRings.push({ x: p.x, y: p.y, radius: 12, maxRadius: Math.max(138, shieldBlastRad + 33), alpha: 1 });
        spawnParticles(state, p.x, p.y, '#ef4444', 18);
        spawnParticles(state, p.x, p.y, '#38bdf8', 12);
        addFloater(state, p.x, p.y, 'RIG SHIELD BLOWN!', '#ef4444');
        state.shake = 15;
        state.events.push({ type: 'emp' });
        state.events.push({
          type: 'radio',
          callout: 'HQ: RIG SHIELD BREACHED — EVADE! NEXT HIT IS FATAL!',
        });
        state.events.push({
          type: 'toast',
          text: 'RIG SHIELD BLOWN! Escape now — next hit is fatal!',
        });
        continue;
      }
      state.phase = 'DYING';
      state.deathTimer = 0.62;
      state.killer = m;
      state.deathReason =
        m.type === 'warden'
          ? 'THE WARDEN crushed your rig in the dark.'
          : m.type === 'stalker'
            ? 'A blind Stalker tracked your noise in the dark.'
            : m.type === 'husk'
              ? 'A Husk rushed you the moment your beam left it.'
              : m.type === 'lurker'
                ? 'An ambush Lurker erupted from the shadows.'
                : 'A Watcher spotted your light beam and hunted you down.';
      state.shake = 22;
      state.events.push({ type: 'dying', monster: m });
      return flushEvents();
    }
  }

  state.closestMonsterDist = minDist;
  let anyChase = false;
  let bossInfo = {
    present: false,
    stunned: false,
    chasing: false,
    dist: 9999,
    stunTimer: 0,
    phase: state.bossLockdown?.phase || 1,
    lockdownActive: Boolean(state.bossLockdown?.active),
    pylonsDischarged: state.bossLockdown?.pylonsDischarged || 0,
    requiredPylons: state.bossLockdown?.requiredPylons || 1,
  };
  for (const m of state.monsters) {
    if (m.state === 'CHASE' && m.stunTimer <= 0) anyChase = true;
    if (m.type === 'warden') {
      bossInfo = {
        present: true,
        stunned: m.stunTimer > 0,
        chasing: m.state === 'CHASE' && m.stunTimer <= 0,
        dist: Math.hypot(m.x - p.x, m.y - p.y),
        stunTimer: Math.max(0, m.stunTimer),
        phase: m.overdrive ? 2 : state.bossLockdown?.phase || 1,
        lockdownActive: Boolean(state.bossLockdown?.active),
        pylonsDischarged: state.bossLockdown?.pylonsDischarged || 0,
        requiredPylons: state.bossLockdown?.requiredPylons || 1,
      };
    }
  }
  state.bossStatus = bossInfo;
  const targetIntensity = state.extraction.active
    ? 1.0
    : anyChase
      ? 0.85
      : Math.max(0, 1 - minDist / 340) * 0.55;
  state.chaseIntensity = (state.chaseIntensity || 0) + (targetIntensity - (state.chaseIntensity || 0)) * Math.min(1, dt * 3.5);
  state.watcherFlicker = watcherNear < 260 ? Math.max(0, (260 - watcherNear) / 260) : 0;

  if (state.watcherFlicker > 0.25) {
    state.watcherStaticTimer -= dt;
    if (state.watcherStaticTimer <= 0) {
      state.watcherStaticTimer = 0.45;
      state.events.push({ type: 'watcher_static', intensity: state.watcherFlicker });
    }
  }

  // Heartbeat pacing by proximity
  if (minDist < 310) {
    const closeness = 1 - minDist / 310;
    const beatInterval = 0.95 - closeness * 0.58;
    state.heartbeatTimer -= dt;
    if (state.heartbeatTimer <= 0) {
      state.heartbeatTimer = beatInterval;
      state.events.push({ type: 'heartbeat', intensity: 0.35 + closeness * 0.65 });
    }
  } else {
    state.heartbeatTimer = 0.2;
  }

  // Update Ripples, Sonar Waves & Particles
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    const r = state.ripples[i];
    const growth = Math.max(150, r.maxRadius * (r.speedMult || 1.45));
    r.radius += growth * dt;
    r.alpha = Math.max(0, 1 - r.radius / r.maxRadius);
    if (r.radius >= r.maxRadius) state.ripples.splice(i, 1);
  }

  for (let i = state.sonarWaves.length - 1; i >= 0; i--) {
    const w = state.sonarWaves[i];
    w.radius += 560 * dt;
    w.alpha = Math.max(0, 1 - w.radius / w.maxRadius);
    if (w.radius >= w.maxRadius) state.sonarWaves.splice(i, 1);
  }

  const pDrag = Math.pow(0.008, dt);
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= pDrag;
    pt.vy *= pDrag;
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }

  if (state.threatPings) {
    for (let i = state.threatPings.length - 1; i >= 0; i--) {
      state.threatPings[i].life -= dt;
      if (state.threatPings[i].life <= 0) state.threatPings.splice(i, 1);
    }
  }

  for (let i = state.footprints.length - 1; i >= 0; i--) {
    state.footprints[i].life -= dt;
    if (state.footprints[i].life <= 0) state.footprints.splice(i, 1);
  }

  for (let i = state.floaters.length - 1; i >= 0; i--) {
    const fl = state.floaters[i];
    fl.y += fl.vy * dt;
    fl.life -= dt;
    if (fl.life <= 0) state.floaters.splice(i, 1);
  }

  updateTutorialHint(state);
  state.prompt = findNearestInteractable(state);
  if (
    p.interactBufferTimer > 0 &&
    !p.channel &&
    state.prompt &&
    state.prompt.kind !== 'quota_locked' &&
    state.prompt.kind !== 'locked_door' &&
    state.prompt.kind !== 'boss_locked'
  ) {
    p.interactBufferTimer = 0;
    performInteract(state);
    state.prompt = findNearestInteractable(state);
  }
  return flushEvents();
}

export function serializeRunState(state) {
  if (!state || state.phase !== 'PLAYING' || state.map.isTutorial) return null;
  return {
    v: 1,
    sector: state.sectorConfig.sector,
    isDaily: state.sectorConfig.isDaily,
    threatTier: state.sectorConfig.threatTier || 1,
    directives: state.sectorConfig.directives || [],
    deepFloor: state.sectorConfig.deepFloor || 1,
    leftLiftBay: Boolean(state.leftLiftBay),
    suitId: state.suitId || 'scavenger',
    contractId: state.sectorConfig.contract?.id || 'standard',
    map: {
      ...state.map,
      explored: Array.from(state.map.explored),
      segments: undefined,
      cachedSegments: undefined,
      _bfsScratch: undefined,
    },
    player: {
      x: state.player.x,
      y: state.player.y,
      aimAngle: state.player.aimAngle,
      beamMode: state.player.beamMode,
      flashlightOn: state.player.flashlightOn,
      hp: state.player.hp ?? 2,
      battery: state.player.battery,
      stamina: state.player.stamina,
      decoys: state.player.decoys,
      hasKeycard: state.player.hasKeycard,
      disarmCount: state.player.disarmCount,
      hackCount: state.player.hackCount,
      usedVault: state.player.usedVault,
      usedKeycardVault: state.player.usedKeycardVault,
      bagItems: state.player.bagItems,
      bagValue: state.player.bagValue,
      scrapValue: state.player.scrapValue || 0,
      carryWeight: state.player.carryWeight,
      shiftBonus: state.player.shiftBonus ? { ...state.player.shiftBonus } : null,
      freeBeamTimer: state.player.freeBeamTimer || 0,
    },
    extraction: {
      active: Boolean(state.extraction.active),
      timer: state.extraction.timer,
      alarmTimer: state.extraction.alarmTimer,
      doorAnim: state.extraction.doorAnim,
    },
    monsters: state.monsters.map((m) => ({
      id: m.id,
      type: m.type,
      x: m.x,
      y: m.y,
      angle: m.angle,
      state: 'PATROL',
      disguised: m.type === 'lurker',
      overdrive: Boolean(m.overdrive),
      isRareVariant: Boolean(m.isRareVariant),
      variantId: m.variantId || null,
      variantName: m.variantName || null,
      variantTint: m.variantTint || null,
      variantAura: m.variantAura || null,
      variantRipple: m.variantRipple || null,
      variantBounty: m.variantBounty || 0,
      rareAnnounced: Boolean(m.rareAnnounced),
    })),
    facilityObjective: state.facilityObjective ? { ...state.facilityObjective } : null,
    powerRestored: Boolean(state.powerRestored),
    bossLockdown: state.bossLockdown ? { ...state.bossLockdown } : null,
    encounteredRareVariants: state.encounteredRareVariants || [],
    collectedRelics: state.collectedRelics || [],
    collectedDocuments: state.collectedDocuments || [],
    secretsBreached: state.secretsBreached || 0,
    pylonsDischargedCount: state.pylonsDischargedCount || 0,
    closeCalls: state.closeCalls,
    stalkerAlerts: state.stalkerAlerts,
    seenTypes: state.seenTypes || [],
  };
}

export function hydrateRunState(snap, stats, sectorConfig, inventory = {}, rng = Math.random) {
  const map = {
    ...snap.map,
    explored: Uint8Array.from(snap.map.explored || []),
    segmentsDirty: true,
    cachedSegments: null,
    _bfsScratch: null,
  };
  // Rebuild merged wall segments using shared map helper for optimal raycast performance
  rebuildWallSegments(map);
  const st = createRunState(map, sectorConfig, stats, inventory, rng);
  const validSuits = new Set(['scavenger', 'medic', 'engineer', 'hazmat', 'ghost', 'specops']);
  const validBeamModes = new Set(['normal', 'high', 'stealth']);
  const numOr = (v, fb) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);

  st.suitId =
    typeof snap.suitId === 'string' && validSuits.has(snap.suitId)
      ? snap.suitId
      : stats.suitId || 'scavenger';

  const sp = snap.player && typeof snap.player === 'object' ? snap.player : {};
  st.player.x = numOr(sp.x, st.player.x);
  st.player.y = numOr(sp.y, st.player.y);
  st.player.aimAngle = numOr(sp.aimAngle, st.player.aimAngle);
  st.player.beamMode =
    typeof sp.beamMode === 'string' && validBeamModes.has(sp.beamMode) ? sp.beamMode : 'normal';
  st.player.flashlightOn = Boolean(sp.flashlightOn);
  st.player.hp = Math.max(1, Math.min(st.player.maxHp, Math.floor(numOr(sp.hp, st.player.hp))));
  st.player.battery = Math.max(0, Math.min(100, numOr(sp.battery, st.player.battery)));
  st.player.stamina = Math.max(0, Math.min(st.player.maxStamina, numOr(sp.stamina, st.player.stamina)));
  st.player.decoys = Math.max(0, Math.min(20, Math.floor(numOr(sp.decoys, st.player.decoys))));
  st.player.hasKeycard = Boolean(sp.hasKeycard);
  st.player.disarmCount = Math.max(0, Math.floor(numOr(sp.disarmCount, 0)));
  st.player.hackCount = Math.max(0, Math.floor(numOr(sp.hackCount, 0)));
  st.player.usedVault = Boolean(sp.usedVault);
  st.player.usedKeycardVault = Boolean(sp.usedKeycardVault);

  const lootMap = new Map(st.map.loot.map((l) => [l.id, l]));
  st.player.bagItems = Array.isArray(sp.bagItems)
    ? sp.bagItems.map((bi) => (bi && lootMap.has(bi.id) ? lootMap.get(bi.id) : null)).filter(Boolean)
    : [];
  st.player.scrapValue = Math.max(0, Math.floor(numOr(sp.scrapValue, 0)));
  st.leftLiftBay = Boolean(snap.leftLiftBay);
  if (sp.shiftBonus && typeof sp.shiftBonus === 'object') {
    for (const k of ['flare', 'emp', 'cell', 'adrenaline', 'sensor', 'smoke']) {
      const savedBonus = Math.max(0, Math.min(5, Math.floor(numOr(sp.shiftBonus[k], 0))));
      const baseBelt = Math.max(0, Math.floor(numOr(inventory?.[k], 0)));
      st.player.shiftBonus[k] = savedBonus;
      st.player.inventory[k] = baseBelt + savedBonus;
    }
  }
  st.player.freeBeamTimer = Math.max(0, numOr(sp.freeBeamTimer, 0));
  syncBagTotals(st.player);

  if (snap.extraction && typeof snap.extraction === 'object') {
    st.extraction.active = Boolean(snap.extraction.active);
    st.extraction.timer = Math.max(0, numOr(snap.extraction.timer, st.extraction.timer));
    st.extraction.alarmTimer = Math.max(0, numOr(snap.extraction.alarmTimer, st.extraction.alarmTimer));
    st.extraction.doorAnim = Math.max(0, Math.min(1, numOr(snap.extraction.doorAnim, 0)));
  }
  st.player.visualAngle = st.player.aimAngle;
  if (Array.isArray(snap.monsters) && snap.monsters.length === st.monsters.length) {
    snap.monsters.forEach((sm, idx) => {
      if (!sm || typeof sm !== 'object') return;
      st.monsters[idx].x = numOr(sm.x, st.monsters[idx].x);
      st.monsters[idx].y = numOr(sm.y, st.monsters[idx].y);
      st.monsters[idx].angle = numOr(sm.angle, st.monsters[idx].angle);
      st.monsters[idx].visualAngle = st.monsters[idx].angle;
      st.monsters[idx].disguised = Boolean(sm.disguised);
      if (sm.overdrive) st.monsters[idx].overdrive = true;
      if (sm.isRareVariant && sm.variantId) {
        st.monsters[idx].isRareVariant = true;
        st.monsters[idx].variantId = sm.variantId;
        st.monsters[idx].variantName = sm.variantName || '';
        st.monsters[idx].variantTint = sm.variantTint || '#fbbf24';
        st.monsters[idx].variantAura = sm.variantAura || 'rgba(251,191,36,0.5)';
        st.monsters[idx].variantRipple = sm.variantRipple || '#fbbf24';
        st.monsters[idx].variantBounty = numOr(sm.variantBounty, 140);
        st.monsters[idx].rareAnnounced = Boolean(sm.rareAnnounced);
      }
    });
  }
  if (snap.facilityObjective && typeof snap.facilityObjective === 'object') {
    st.facilityObjective = { ...snap.facilityObjective };
  }
  st.powerRestored = Boolean(snap.powerRestored);
  if (snap.bossLockdown && typeof snap.bossLockdown === 'object') {
    st.bossLockdown = {
      active: Boolean(snap.bossLockdown.active),
      pylonsDischarged: Math.max(0, Math.floor(numOr(snap.bossLockdown.pylonsDischarged, 0))),
      requiredPylons: Math.max(1, Math.floor(numOr(snap.bossLockdown.requiredPylons, 1))),
      phase: Math.max(1, Math.floor(numOr(snap.bossLockdown.phase, 1))),
    };
  }
  st.encounteredRareVariants = Array.isArray(snap.encounteredRareVariants) ? snap.encounteredRareVariants : [];
  st.collectedRelics = Array.isArray(snap.collectedRelics) ? snap.collectedRelics : [];
  st.collectedDocuments = Array.isArray(snap.collectedDocuments) ? snap.collectedDocuments : [];
  st.secretsBreached = Math.max(0, Math.floor(numOr(snap.secretsBreached, 0)));
  st.pylonsDischargedCount = Math.max(0, Math.floor(numOr(snap.pylonsDischargedCount, 0)));
  st.closeCalls = Math.max(0, Math.floor(numOr(snap.closeCalls, 0)));
  st.stalkerAlerts = Math.max(0, Math.floor(numOr(snap.stalkerAlerts, 0)));
  const validMonsters = new Set(['stalker', 'watcher', 'husk', 'lurker', 'warden']);
  st.seenTypes = Array.isArray(snap.seenTypes)
    ? snap.seenTypes.filter((t) => typeof t === 'string' && validMonsters.has(t))
    : [];
  return st;
}
