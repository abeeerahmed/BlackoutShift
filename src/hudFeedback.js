// Pure HUD stat-delta detector for smooth pulse animations & CSS transitions.
// Decoupled from DOM so stat transition thresholds and edge cases are 100% unit-testable.

const CONSUMABLE_KEYS = ['flare', 'emp', 'cell', 'adrenaline', 'sensor', 'smoke'];
const HACKABLE_PROMPT_KINDS = new Set([
  'trap',
  'terminal',
  'breaker',
  'objective_node',
  'secret_wall',
  'boss_pylon',
]);

export const OPERATOR_PERK_SPECS = {
  scavenger: {
    suitId: 'scavenger',
    key: 'VEX',
    operatorName: 'Vex',
    accent: '#f59e0b',
    baseDetail: '-12% Heavy-Loot Slowdown + 1 Free Flare',
  },
  medic: {
    suitId: 'medic',
    key: 'KIRA',
    operatorName: 'Dr. Kira',
    accent: '#ef4444',
    baseDetail: 'RIG 3/3 Trauma Shield + Fast Stamina Recovery',
  },
  engineer: {
    suitId: 'engineer',
    key: 'JAX',
    operatorName: 'Jax',
    accent: '#fb923c',
    baseDetail: '2× Fast Hack & Disarm (+$65 Scrap) + Free Sensor',
  },
  hazmat: {
    suitId: 'hazmat',
    key: 'SATO',
    operatorName: 'Dr. Sato',
    accent: '#34d399',
    baseDetail: 'Shock Immunity + 25% Beam Life + Free Cell',
  },
  ghost: {
    suitId: 'ghost',
    key: 'NYX',
    operatorName: 'Nyx',
    accent: '#38bdf8',
    baseDetail: '-28% Noise + -30% Sneak Drain + Free Smoke',
  },
  specops: {
    suitId: 'specops',
    key: 'KANE',
    operatorName: 'Cmdr. Kane',
    accent: '#f43f5e',
    baseDetail: '+10% Sprint Speed + 2 Extra Bolts + Free EMP',
  },
};

function isPlayerInsideElectricHazard(runState, p) {
  const hazards = runState?.map?.hazards;
  if (!Array.isArray(hazards) || hazards.length === 0) return false;
  const radiusPad = (Number(p?.radius) || 13) * 0.4 + 4;
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    if (!h || h.type !== 'electric') continue;
    const d = Math.hypot((p.x || 0) - (h.x || 0), (p.y || 0) - (h.y || 0));
    if (d <= (Number(h.r) || 0) + radiusPad) return true;
  }
  return false;
}

/**
 * Evaluates the active operator's real-time passive bonus state for the HUD quota card.
 * Pure & deterministic so it can be unit-tested independently of DOM APIs.
 */
export function computeOperatorPerkStatus(runState) {
  const rawSuitId = runState?.suitId || runState?.stats?.suitId || 'scavenger';
  const spec = OPERATOR_PERK_SPECS[rawSuitId] || OPERATOR_PERK_SPECS.scavenger;
  const p = runState?.player || {};
  const stats = runState?.stats || {};
  const shiftBonus = p.shiftBonus || {};
  const speedSq = (Number(p.vx) || 0) ** 2 + (Number(p.vy) || 0) ** 2;
  const isMoving = speedSq > 64; // > 8 px/s

  let state = 'standby';
  let effect = '';
  let status = 'PASSIVE';
  let detail = spec.baseDetail;

  switch (spec.suitId) {
    case 'scavenger': {
      const hasFlareBonus = (shiftBonus.flare || 0) > 0;
      const carryWeight = Number(p.carryWeight) || 0;
      if (carryWeight >= 0.14) {
        state = 'active';
        effect = '-12% HAUL';
        status = 'ACTIVE';
        detail = 'Reducing heavy salvage movement penalty by 12%';
      } else if (hasFlareBonus) {
        state = 'ready';
        effect = '+1 FLARE';
        status = 'READY';
        detail = 'Free shift Flare stocked · -12% Heavy-Loot Slowdown';
      } else {
        state = 'standby';
        effect = '-12% HAUL';
        status = 'PASSIVE';
      }
      break;
    }

    case 'medic': {
      const hp = Math.round(p.hp ?? 3);
      const maxHp = Math.round(p.maxHp ?? stats.maxHp ?? 3);
      const maxStam = Math.max(1, Number(p.maxStamina) || 100);
      const stam = Number(p.stamina) ?? maxStam;
      const recoveringStamina =
        stam < maxStam - 0.5 && (Boolean(p.hidingLocker) || (!p.sprinting && !p.crouching));

      if (recoveringStamina) {
        state = 'active';
        effect = '+25% REGEN';
        status = 'ACTIVE';
        detail = `Fast Trauma Stamina Recovery active · RIG ${hp}/${maxHp}`;
      } else if (hp >= maxHp && maxHp >= 3) {
        state = 'ready';
        effect = `RIG ${hp}/${maxHp}`;
        status = 'SHIELD';
        detail = 'Trauma Exo-Armor intact (absorbs 2 hits) + Fast Stamina';
      } else if (hp >= 2) {
        state = 'ready';
        effect = `RIG ${hp}/${maxHp}`;
        status = 'ARMOR';
        detail = `Trauma Armor ${hp}/${maxHp} remaining · Fast Stamina Recovery`;
      } else {
        state = 'standby';
        effect = 'FAST REGEN';
        status = 'CRIT';
        detail = 'Trauma Armor depleted · Fast Stamina Recovery still online';
      }
      break;
    }

    case 'engineer': {
      const hasSensorBonus = (shiftBonus.sensor || 0) > 0;
      const ch = p.channel;
      const promptKind = runState?.prompt?.kind;
      if (ch && ch.kind && ch.kind !== 'loot') {
        state = 'active';
        effect = '2× HACK';
        status = 'ACTIVE';
        detail = 'Channeling tech objective at 2× speed';
      } else if (promptKind && HACKABLE_PROMPT_KINDS.has(promptKind)) {
        state = 'ready';
        effect = '2× SPEED';
        status = 'READY';
        detail = 'Target in range: 2× fast hack/disarm (+$65 bonus)';
      } else if (hasSensorBonus) {
        state = 'ready';
        effect = '2× + SNSR';
        status = 'READY';
        detail = 'Free Motion Sensor ready · 2× Hack & Disarm speed';
      } else {
        state = 'standby';
        effect = '2× HACK';
        status = 'PASSIVE';
      }
      break;
    }

    case 'hazmat': {
      const hasCellBonus = (shiftBonus.cell || 0) > 0;
      const inElectric = isPlayerInsideElectricHazard(runState, p);
      if (inElectric) {
        state = 'active';
        if (stats.shockRecharge) {
          effect = 'VOLT CHRG';
          status = 'RECHARGE';
          detail = 'Absorbing electric hazard into battery charge';
        } else {
          effect = 'SHOCK NULL';
          status = 'IMMUNE';
          detail = 'Insulated rig blocking electric hazard battery drain';
        }
      } else if (p.flashlightOn) {
        state = 'active';
        effect = '+25% BEAM';
        status = 'ACTIVE';
        detail = 'Conserving 25% flashlight battery drain while beam is active';
      } else if (hasCellBonus) {
        state = 'ready';
        effect = '+1 CELL';
        status = 'READY';
        detail = 'Free Spare Cell ready · Shock Immunity + 25% Beam Life';
      } else {
        state = 'standby';
        effect = 'SHOCK NULL';
        status = 'PASSIVE';
      }
      break;
    }

    case 'ghost': {
      const hasSmokeBonus = (shiftBonus.smoke || 0) > 0;
      if (p.crouching) {
        state = 'active';
        effect = '-30% SNEAK';
        status = 'ACTIVE';
        detail = 'Acoustic Weave: -30% sneak drain, +20% crouch speed, -28% noise';
      } else if (isMoving) {
        state = 'active';
        effect = '-28% NOISE';
        status = 'ACTIVE';
        detail = 'Acoustic Weave suppressing footstep noise ripples by 28%';
      } else if (hasSmokeBonus) {
        state = 'ready';
        effect = '-28% + SMK';
        status = 'READY';
        detail = 'Free Smoke Canister ready · -28% Noise & -30% Sneak Drain';
      } else {
        state = 'standby';
        effect = '-28% NOISE';
        status = 'PASSIVE';
      }
      break;
    }

    case 'specops': {
      const hasEmpBonus = (shiftBonus.emp || 0) > 0;
      const decoys = Math.max(0, Math.round(Number(p.decoys) || 0));
      if (p.sprinting && isMoving) {
        state = 'active';
        effect = '+10% SPRNT';
        status = 'ACTIVE';
        detail = 'Assault rig sprint overdrive active (+10% speed)';
      } else if (hasEmpBonus) {
        state = 'ready';
        effect = '+1 EMP';
        status = 'READY';
        detail = 'Free EMP Charge ready · +10% Sprint Speed + 2 Extra Bolts';
      } else if (decoys > 0) {
        state = 'ready';
        effect = '+10% SPRNT';
        status = `${decoys} BOLT${decoys === 1 ? '' : 'S'}`;
        detail = `+10% Sprint Speed · ${decoys} Decoy Bolt${decoys === 1 ? '' : 's'} remaining`;
      } else {
        state = 'standby';
        effect = '+10% SPRNT';
        status = 'PASSIVE';
      }
      break;
    }
  }

  return {
    suitId: spec.suitId,
    key: spec.key,
    operatorName: spec.operatorName,
    accent: spec.accent,
    state,
    effect,
    status,
    detail,
    signature: `${spec.suitId}:${state}:${effect}:${status}`,
  };
}

export const BATTERY_LOW_THRESHOLD = 25;
export const BATTERY_CRITICAL_THRESHOLD = 20;
export const STAMINA_LOW_THRESHOLD = 25;
export const STAMINA_CRITICAL_THRESHOLD = 20;
export const QUOTA_NEAR_FULL_RATIO = 0.8;

export function getQuotaHudState(bagValue, quota) {
  const bag = Math.max(0, Number(bagValue) || 0);
  const target = Math.max(1, Number(quota) || 1);
  if (bag >= target) return 'met';
  if (bag / target >= QUOTA_NEAR_FULL_RATIO) return 'almost';
  return 'normal';
}

export function getBatteryHudLevel(batteryPct) {
  const pct = Math.max(0, Math.round(Number(batteryPct) || 0));
  if (pct < BATTERY_CRITICAL_THRESHOLD) return 'critical';
  if (pct <= BATTERY_LOW_THRESHOLD) return 'low';
  return 'normal';
}

export function getStaminaHudLevel(staminaPct, sneakExhausted = false) {
  const pct = Math.max(0, Math.round(Number(staminaPct) || 0));
  if (Boolean(sneakExhausted) || pct < STAMINA_CRITICAL_THRESHOLD) return 'critical';
  if (pct <= STAMINA_LOW_THRESHOLD) return 'low';
  return 'normal';
}

export function getCarryWeightTier(carryWeight) {
  const w = Number(carryWeight) || 0;
  if (w >= 0.36) return 2; // HEAVY
  if (w >= 0.14) return 1; // MEDIUM
  return 0; // LIGHT
}

export function extractHudSnapshot(player, sectorConfig, extra = null) {
  const maxStam = Math.max(1, Number(player.maxStamina) || 100);
  const stamPct = Math.round(((Number(player.stamina) || 0) / maxStam) * 100);
  const stamLevel = getStaminaHudLevel(stamPct, player.sneakExhausted);
  const batPct = Math.round(Number(player.battery) || 0);
  const batLevel = getBatteryHudLevel(batPct);
  const bagValue = Math.round(Number(player.bagValue) || 0);
  const quota = Math.max(1, Math.round(Number(sectorConfig?.quota) || 1));
  const quotaState = getQuotaHudState(bagValue, quota);
  const inv = player.inventory || {};
  const consumables = {};
  for (const key of CONSUMABLE_KEYS) {
    consumables[key] = Math.max(0, Math.round(Number(inv[key]) || 0));
  }
  const perk = extra?.perk || null;

  return {
    bagValue,
    quotaState,
    quotaAlmost: quotaState === 'almost',
    quotaMet: quotaState === 'met',
    decoys: Math.max(0, Math.round(Number(player.decoys) || 0)),
    batPct,
    batLevel,
    batLow: batLevel !== 'normal',
    batCritical: batLevel === 'critical',
    stamPct,
    stamLevel,
    stamLow: stamLevel !== 'normal',
    stamCritical: stamLevel === 'critical',
    hp: Math.round(player.hp ?? 2),
    weightTier: getCarryWeightTier(player.carryWeight),
    beamMode: player.beamMode || 'normal',
    perkSignature: perk ? perk.signature : null,
    perkState: perk ? perk.state : null,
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
export function computeHudStatChanges(prev, player, sectorConfig, extra = null) {
  const cur = extractHudSnapshot(player, sectorConfig, extra);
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
  } else if (cur.quotaAlmost && !prev.quotaAlmost) {
    events.push({ key: 'quota', dir: 'almost' });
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

  // 6. Stamina meter (pulse on meaningful sprint drop, recovery burst, or low/critical-threshold crossing)
  const stamDelta = cur.stamPct - prev.stamAnchor;
  if (cur.stamCritical && !prev.stamCritical) {
    events.push({ key: 'stamina', dir: 'down' });
    nextState.stamAnchor = cur.stamPct;
  } else if (!cur.stamCritical && prev.stamCritical) {
    events.push({ key: 'stamina', dir: 'up' });
    nextState.stamAnchor = cur.stamPct;
  } else if (cur.stamLow && !prev.stamLow) {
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

  // 9. Active operator passive perk state transition
  if (cur.perkSignature && prev.perkSignature && cur.perkSignature !== prev.perkSignature) {
    events.push({
      key: 'perk',
      dir: cur.perkState === 'active' ? 'up' : cur.perkState === 'standby' ? 'down' : 'shift',
    });
  }

  return { nextState, events };
}

export function buildSectorEntryIntroPlan(sectorConfig, { isResume = false } = {}) {
  const cfg = sectorConfig || {};
  const quota = Math.max(0, Math.round(Number(cfg.quota) || 0));
  const sectorNum = Number(cfg.sector) || 0;
  const isTutorial = sectorNum === 0;
  const isBoss = Boolean(cfg.isBossSector);
  const isDaily = Boolean(cfg.isDaily);

  let bannerText;
  if (isTutorial) {
    bannerText = `TRAINING BAY · COLLECT $${quota} TO CALL EXTRACTION LIFT`;
  } else if (isBoss) {
    bannerText = `EXTRACTION LOCKED · COLLECT $${quota} & ARM PYLON`;
  } else if (isDaily) {
    bannerText = `DAILY EXTRACTION · COLLECT $${quota} TO CALL LIFT`;
  } else {
    bannerText = `EXTRACTION STANDBY · COLLECT $${quota} TO CALL LIFT`;
  }

  return {
    bannerText,
    stage: 'SECTOR_INTRO',
    // Fresh deploys wait until the 900ms elevator shutter begins lifting (~680ms)
    // so the player actually sees the staggered AAA HUD entrance live on screen.
    quotaDelayMs: isResume ? 50 : 660,
    quotaDurationMs: 520,
    bannerDelayMs: isResume ? 150 : 760,
    bannerDurationMs: 480,
    bannerHoldMs: isResume ? 2100 : 2800,
    bannerExitMs: 320,
  };
}

export function buildQuotaMetBannerPlan(sectorConfig, { bossLockdown = false } = {}) {
  const cfg = sectorConfig || {};
  const isBossLocked = Boolean(bossLockdown || cfg.isBossSector);
  return {
    bannerText: isBossLocked
      ? 'QUOTA MET · CHARGE PYLON TO UNLOCK EXTRACTION LIFT'
      : 'QUOTA MET · REACH EXTRACTION LIFT TO DEPLOY',
    stage: 'QUOTA_READY',
    enterDurationMs: 460,
    holdMs: 2400,
    exitDurationMs: 320,
  };
}

export function getExtractBannerTransition(prevStage, nextStage, isActive) {
  const prev = prevStage || 'IDLE';
  if (!isActive) {
    return {
      action: prev !== 'IDLE' ? 'exit' : 'none',
      stageChanged: prev !== 'IDLE',
      isArrival: false,
    };
  }
  const next = nextStage || 'CALLING';
  if (prev === 'IDLE') {
    return {
      action: 'enter',
      stageChanged: true,
      isArrival: next === 'OPEN',
    };
  }
  if (prev !== next) {
    return {
      action: next === 'OPEN' ? 'arrive' : 'shift',
      stageChanged: true,
      isArrival: next === 'OPEN',
    };
  }
  return {
    action: 'steady',
    stageChanged: false,
    isArrival: false,
  };
}

/**
 * Condenses wide desktop HUD banners for compact mobile landscape viewports so
 * telemetry stays single-line, untruncated, and clear of the center playfield.
 */
export function formatCompactHudBanner(text, compact = false) {
  const raw = String(text || '').trim();
  if (!compact || !raw) return raw;

  const standbyMatch = raw.match(/COLLECT \$(\d+) TO CALL/i);
  if (/TRAINING BAY/i.test(raw) && standbyMatch) {
    return `TRAINING · QUOTA $${standbyMatch[1]}`;
  }
  if (standbyMatch) {
    return `QUOTA $${standbyMatch[1]} · CALL LIFT`;
  }

  const bossMatch = raw.match(/COLLECT \$(\d+) & ARM PYLON/i);
  if (bossMatch) {
    return `QUOTA $${bossMatch[1]} · ARM PYLON`;
  }

  if (/QUOTA MET.*CHARGE PYLON/i.test(raw)) {
    return 'QUOTA MET · ARM PYLON';
  }
  if (/QUOTA MET.*REACH EXTRACTION LIFT/i.test(raw)) {
    return 'QUOTA MET · REACH LIFT';
  }
  if (/ELEVATOR ARRIVING/i.test(raw)) {
    return raw.replace(/ELEVATOR ARRIVING:/i, 'LIFT IN');
  }
  if (/ELEVATOR OPEN/i.test(raw)) {
    return raw.replace(/ELEVATOR OPEN\s*[—·-]\s*/i, 'LIFT OPEN · ');
  }
  return raw;
}

/**
 * Condenses long HQ radio callout transmissions on compact mobile landscape viewports.
 */
export function formatCompactRadioCallout(text, compact = false) {
  const raw = String(text || '').trim();
  if (!compact || !raw) return raw;

  if (/OPERATOR DEPLOYED/i.test(raw)) {
    return 'HQ: MEET QUOTA · STAY QUIET';
  }
  if (/QUOTA REACHED/i.test(raw)) {
    return 'HQ: QUOTA MET · CALL THE LIFT';
  }
  if (raw.length > 36) {
    return `${raw.slice(0, 34).trimEnd()}…`;
  }
  return raw;
}



