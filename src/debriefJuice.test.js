import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExtractionDebriefModel,
  buildLobbyLoadoutSummary,
  computeCountUpValue,
} from './debriefJuice.js';
import { formatCompactHudBanner, formatCompactRadioCallout } from './hudFeedback.js';
import { sanitizeSave } from './upgrades.js';

test('computeCountUpValue smoothly interpolates with ease-out cubic and clamps bounds', () => {
  assert.equal(computeCountUpValue(450, 0), 0);
  assert.equal(computeCountUpValue(450, -0.5), 0);
  assert.equal(computeCountUpValue(450, 1), 450);
  assert.equal(computeCountUpValue(450, 1.5), 450);
  const mid = computeCountUpValue(450, 0.5);
  assert.ok(mid > 350 && mid < 450, `Expected ease-out midpoint > 350, got ${mid}`);
});

test('buildExtractionDebriefModel builds stars, metrics, level-up & talent-ready state', () => {
  const save = sanitizeSave({});
  save.equippedSuit = 'scavenger';
  save.operatorXp.scavenger = 260; // Lv.2+

  const model = buildExtractionDebriefModel(
    {
      sector: 1,
      cash: 340,
      scrapEarned: 14,
      coresEarned: 1,
      xpGain: 180,
      earnedStars: 3,
      oldLevel: 1,
      newLevel: 2,
      leveledUp: true,
      suitKey: 'scavenger',
      firstClearCoreAwarded: true,
      surplusBonus: 65,
      streakBonus: 30,
    },
    save
  );

  assert.equal(model.stars, 3);
  assert.equal(model.leveledUp, true);
  assert.equal(model.newLevel, 2);
  assert.equal(model.operatorCodename, 'VEX');
  assert.equal(model.talentReady, true);
  assert.equal(model.metrics.length, 4);
  assert.deepEqual(
    model.metrics.map((m) => [m.key, m.target]),
    [
      ['cash', 340],
      ['scrap', 14],
      ['cores', 1],
      ['xp', 180],
    ]
  );
  assert.ok(model.bonusTags.includes('1ST-CLEAR CORE'));
  assert.ok(model.bonusTags.includes('SURPLUS +$65'));
  assert.ok(model.bonusTags.includes('STREAK +$30'));
});

test('buildLobbyLoadoutSummary merges packed belt gadgets with operator free shift perk', () => {
  const save = sanitizeSave({});
  save.equippedSuit = 'scavenger'; // Free +1 Flare
  save.inventory = { flare: 1, emp: 1, cell: 0, adrenaline: 0, sensor: 0, smoke: 0 };

  const summary = buildLobbyLoadoutSummary(save);
  const flare = summary.items.find((i) => i.id === 'flare');
  const emp = summary.items.find((i) => i.id === 'emp');
  assert.ok(flare);
  assert.equal(flare.packedQty, 1);
  assert.equal(flare.freeQty, 1);
  assert.equal(flare.totalQty, 2);
  assert.equal(flare.hasFreeBonus, true);
  assert.ok(emp);
  assert.equal(emp.totalQty, 1);
  assert.equal(emp.hasFreeBonus, false);
  assert.equal(summary.beltUsed, 2);
  assert.ok(summary.beltCap >= 2);
});

test('formatCompactHudBanner and formatCompactRadioCallout condense long mobile landscape copy cleanly', () => {
  const full = 'EXTRACTION STANDBY · COLLECT $180 TO CALL LIFT';
  assert.equal(formatCompactHudBanner(full, false), full);
  const compact = formatCompactHudBanner(full, true);
  assert.equal(compact, 'QUOTA $180 · CALL LIFT');
  assert.ok(compact.length < 28);

  const boss = formatCompactHudBanner('EXTRACTION LOCKED · COLLECT $525 & ARM PYLON', true);
  assert.equal(boss, 'QUOTA $525 · ARM PYLON');

  const quotaMet = formatCompactHudBanner('QUOTA MET · REACH EXTRACTION LIFT TO DEPLOY', true);
  assert.equal(quotaMet, 'QUOTA MET · REACH LIFT');

  const radio = formatCompactRadioCallout(
    'HQ: OPERATOR DEPLOYED — MEET SALVAGE QUOTA & STAY QUIET.',
    true
  );
  assert.equal(radio, 'HQ: MEET QUOTA · STAY QUIET');
  assert.ok(radio.length <= 34);
});
