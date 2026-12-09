export const FACILITY_OBJECTIVE_DEFS = [
  {
    id: 'research_data',
    code: 'OBJ-DATA',
    name: 'RECOVER RESEARCH DATA',
    shortName: 'RESEARCH DATA',
    desc: 'Download encrypted Site-09 logs from 2 Research Servers.',
    promptVerb: 'DOWNLOAD',
    promptLabel: '[E] Download Research Data',
    targetCount: 2,
    channelDuration: 0.9,
    rewardCash: 175,
    rewardCores: 1,
    accent: '#38bdf8',
    nodeKind: 'server',
  },
  {
    id: 'restore_power',
    code: 'OBJ-PWR',
    name: 'RESTORE SECTOR POWER',
    shortName: 'RESTORE POWER',
    desc: 'Re-engage 2 Auxiliary Power Relays to restore emergency lights.',
    promptVerb: 'RESTORE',
    promptLabel: '[E] Restore Power Relay',
    targetCount: 2,
    channelDuration: 0.9,
    rewardCash: 185,
    rewardCores: 1,
    accent: '#fbbf24',
    nodeKind: 'relay',
  },
  {
    id: 'disable_security',
    code: 'OBJ-SEC',
    name: 'DISABLE SECURITY GRID',
    shortName: 'DISABLE SECURITY',
    desc: 'Sever 2 Security Nodes to shut down all floor Shock Traps.',
    promptVerb: 'SEVER',
    promptLabel: '[E] Disable Security Node',
    targetCount: 2,
    channelDuration: 0.85,
    rewardCash: 170,
    rewardCores: 1,
    accent: '#4ade80',
    nodeKind: 'security_node',
  },
  {
    id: 'special_prototype',
    code: 'OBJ-PROTO',
    name: 'RECOVER SPECIAL PROTOTYPE',
    shortName: 'SPECIAL PROTOTYPE',
    desc: 'Extract the sealed Experimental Prototype from the deep wing.',
    promptVerb: 'RECOVER',
    promptLabel: '[E] Recover Experimental Prototype',
    targetCount: 1,
    channelDuration: 1.0,
    rewardCash: 220,
    rewardCores: 1,
    accent: '#c084fc',
    nodeKind: 'prototype',
  },
];

export const OBJECTIVE_BY_ID = Object.fromEntries(
  FACILITY_OBJECTIVE_DEFS.map((def) => [def.id, def])
);

export function pickFacilityObjective(sector = 1, rng = Math.random) {
  if (sector <= 0) return null;
  const idx = Math.floor(rng() * FACILITY_OBJECTIVE_DEFS.length);
  const def = FACILITY_OBJECTIVE_DEFS[Math.max(0, Math.min(FACILITY_OBJECTIVE_DEFS.length - 1, idx))];
  return {
    id: def.id,
    code: def.code,
    name: def.name,
    shortName: def.shortName,
    desc: def.desc,
    promptVerb: def.promptVerb,
    promptLabel: def.promptLabel,
    targetCount: def.targetCount,
    channelDuration: def.channelDuration,
    rewardCash: def.rewardCash + Math.min(120, Math.max(0, sector - 1) * 18),
    rewardCores: def.rewardCores,
    accent: def.accent,
    nodeKind: def.nodeKind,
    completedCount: 0,
    completed: false,
  };
}

export function advanceFacilityObjective(objective) {
  if (!objective || objective.completed) {
    return { completedNow: false, completedCount: objective?.completedCount || 0 };
  }
  objective.completedCount = Math.min(
    objective.targetCount,
    (objective.completedCount || 0) + 1
  );
  const completedNow = objective.completedCount >= objective.targetCount;
  if (completedNow) {
    objective.completed = true;
  }
  return {
    completedNow,
    completedCount: objective.completedCount,
    targetCount: objective.targetCount,
  };
}

export function formatObjectiveHudText(objective) {
  if (!objective) return null;
  if (objective.completed) {
    return {
      status: 'COMPLETE',
      label: `${objective.shortName} ✓`,
      sub: `+$${objective.rewardCash} & +${objective.rewardCores}◆ on extract`,
      accent: '#4ade80',
    };
  }
  return {
    status: 'ACTIVE',
    label: `${objective.shortName} ${objective.completedCount}/${objective.targetCount}`,
    sub: `Bonus +$${objective.rewardCash}`,
    accent: objective.accent || '#38bdf8',
  };
}
