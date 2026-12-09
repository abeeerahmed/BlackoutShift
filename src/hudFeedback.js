// Pure HUD stat-delta detector for smooth pulse animations & CSS transitions.
// Decoupled from DOM so stat transition thresholds and edge cases are 100% unit-testable.

const CONSUMABLE_KEYS = ['flare', 'emp', 'cell', 'adrenaline', 'sensor', 'smoke'];
export const BATTERY_LOW_THRESHOLD = 22;
export const BATTERY_CRITICAL_THRESHOLD = 15;

export function getBatteryHudLevel(batteryPct) {
  const pct = Math.max(0, Math.round(Number(batteryPct) || 0));
  if (pct <= BATTERY_CRITICAL_THRESHOLD) return 'critical';
  if (pct <= BATTERY_LOW_THRESHOLD) return 'low';
  return 'normal';
}

export function getCarryWeightTier(carryWeight) {
  const w = Number(carryWeight) || 0;
  if (w >= 0.36) return 2; // HEAVY
  if (w >= 0.14) return 1; // MEDIUM
  return 0; // LIGHT
}

export function extractHudSnapshot(player, sectorConfig) {
  const maxStam = Math.max(1, Number(player.maxStamina) || 100);
  const stamPct = Math.round(((Number(player.stamina) || 0) / maxStam) * 100);
  const batPct = Math.round(Number(player.battery) || 0);
  const batLevel = getBatteryHudLevel(batPct);
  const bagValue = Math.round(Number(player.bagValue) || 0);
  const quota = Math.max(1, Math.round(Number(sectorConfig?.quota) || 1));
  const inv = player.inventory || {};
  const consumables = {};
  for (const key of CONSUMABLE_KEYS) {
    consumables[key] = Math.max(0, Math.round(Number(inv[key]) || 0));
  }

  return {
    bagValue,
    quotaMet: bagValue >= quota,
    decoys: Math.max(0, Math.round(Number(player.decoys) || 0)),
    batPct,
    batLevel,
    batLow: batLevel !== 'normal',
    batCritical: batLevel === 'critical',
    stamPct,
    stamLow: Boolean(player.sneakExhausted) || stamPct <= 22,
    hp: Math.round(player.hp ?? 2),
    weightTier: getCarryWeightTier(player.carryWeight),
    beamMode: player.beamMode || 'normal',
    consumables,
    // Anchor values used for thresholded continuous meters (battery/stamina)
    batAnchor: batPct,
    stamAnchor: stamPct,
  };
}

/**
 * Compares previous HUD snapshot against current player/sector state and emits
 * discrete UI pulse events without firing false positives on initial mount or
 * spamming every single 60Hz tick during smooth meter drain.
 */
export function computeHudStatChanges(prev, player, sectorConfig) {
  const cur = extractHudSnapshot(player, sectorConfig);
  if (!prev) {
    return { nextState: cur, events: [] };
  }

  const events = [];
  const nextState = {
    ...cur,
    batAnchor: prev.batAnchor,
    stamAnchor: prev.stamAnchor,
  };

  // 1. Salvage bag cash & quota milestone
  if (cur.bagValue !== prev.bagValue) {
    events.push({
      key: 'bag',
      dir: cur.bagValue > prev.bagValue ? 'up' : 'down',
    });
  }
  if (cur.quotaMet && !prev.quotaMet) {
    events.push({ key: 'quota', dir: 'milestone' });
  } else if (!cur.quotaMet && prev.quotaMet) {
    events.push({ key: 'quota', dir: 'down' });
  }

  // 2. Decoy bolts
  if (cur.decoys !== prev.decoys) {
    events.push({
      key: 'decoys',
      dir: cur.decoys > prev.decoys ? 'up' : 'down',
    });
  }

  // 3. Carry weight load tier
  if (cur.weightTier !== prev.weightTier) {
    events.push({
      key: 'weight',
      // Heavier load is a penalty ('down'), lighter load is relief ('up')
      dir: cur.weightTier > prev.weightTier ? 'down' : 'up',
    });
  }

  // 4. Rig health / shield integrity
  if (cur.hp !== prev.hp) {
    events.push({
      key: 'rig',
      dir: cur.hp > prev.hp ? 'up' : 'down',
    });
  }

  // 5. Battery meter (continuous drain/recharge — pulse on meaningful steps or low/critical-threshold crossing)
  const batDelta = cur.batPct - prev.batAnchor;
  if (cur.batCritical && !prev.batCritical) {
    events.push({ key: 'battery', dir: 'down' });
    nextState.batAnchor = cur.batPct;
  } else if (!cur.batCritical && prev.batCritical) {
    events.push({ key: 'battery', dir: 'up' });
    nextState.batAnchor = cur.batPct;
  } else if (cur.batLow && !prev.batLow) {
    events.push({ key: 'battery', dir: 'down' });
    nextState.batAnchor = cur.batPct;
  } else if (!cur.batLow && prev.batLow) {
    events.push({ key: 'battery', dir: 'up' });
    nextState.batAnchor = cur.batPct;
  } else if (batDelta >= 5) {
    events.push({ key: 'battery', dir: 'up' });
    nextState.batAnchor = cur.batPct;
  } else if (batDelta <= -6) {
    events.push({ key: 'battery', dir: 'down' });
    nextState.batAnchor = cur.batPct;
  }

  // 6. Stamina meter (pulse on meaningful sprint drop, recovery burst, or low/exhausted crossing)
  const stamDelta = cur.stamPct - prev.stamAnchor;
  if (cur.stamLow && !prev.stamLow) {
    events.push({ key: 'stamina', dir: 'down' });
    nextState.stamAnchor = cur.stamPct;
  } else if (!cur.stamLow && prev.stamLow) {
    events.push({ key: 'stamina', dir: 'up' });
    nextState.stamAnchor = cur.stamPct;
  } else if (stamDelta >= 18) {
    events.push({ key: 'stamina', dir: 'up' });
    nextState.stamAnchor = cur.stamPct;
  } else if (stamDelta <= -14) {
    events.push({ key: 'stamina', dir: 'down' });
    nextState.stamAnchor = cur.stamPct;
  }

  // 7. Beam mode switch
  if (cur.beamMode !== prev.beamMode) {
    events.push({
      key: 'beamMode',
      dir: cur.beamMode === 'high' ? 'up' : 'down',
    });
  }

  // 8. Quick-pack consumables
  for (const key of CONSUMABLE_KEYS) {
    const prevCount = prev.consumables?.[key] ?? 0;
    const curCount = cur.consumables[key];
    if (curCount !== prevCount) {
      events.push({
        key: `consumable:${key}`,
        dir: curCount > prevCount ? 'up' : 'down',
      });
    }
  }

  return { nextState, events };
}
