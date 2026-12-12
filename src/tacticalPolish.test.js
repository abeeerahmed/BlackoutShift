import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OPERATOR_PORTRAIT_MAP,
  SECTOR_BANNER_MAP,
  computeDeploymentPayoutSummary,
  computeExtractionTensionFx,
  getOperatorPortraitUrl,
  getOperatorTalentPaths,
  getSectorBannerUrl,
  resolvePinnedMissionHud,
} from './tacticalPolish.js';
import { getActiveDailyQuests } from './dailyQuests.js';
import { sanitizeSave } from './upgrades.js';

test('operator portrait map and talent paths cover all 6 operators with safe fallbacks', () => {
  const ids = ['scavenger', 'medic', 'engineer', 'hazmat', 'ghost', 'specops'];
  for (const id of ids) {
    assert.ok(OPERATOR_PORTRAIT_MAP[id].endsWith('.png'));
    assert.equal(getOperatorPortraitUrl(id), OPERATOR_PORTRAIT_MAP[id]);
    const paths = getOperatorTalentPaths(id);
    assert.ok(paths.top.length > 4 && paths.bottom.length > 4);
    assert.notEqual(paths.top, paths.bottom);
  }
  assert.equal(getOperatorPortraitUrl('unknown_op'), OPERATOR_PORTRAIT_MAP.scavenger);
});

test('all 6 sectors resolve to unique banner artwork URLs', () => {
  const urls = [1, 2, 3, 4, 5, 6].map((sec) => getSectorBannerUrl(sec, 'bunker'));
  assert.equal(new Set(urls).size, 6, 'Expected 6 unique sector banner images for S01–S06');
  assert.equal(SECTOR_BANNER_MAP[2], './assets/bg_saferoom_vault.jpg');
  assert.equal(SECTOR_BANNER_MAP[5], './assets/bg_sector_shaft.jpg');
  assert.equal(getSectorBannerUrl(9, 'subway'), './assets/bg_subway.webp');
});

test('computeDeploymentPayoutSummary combines Threat Tier and Hazard Directives accurately', () => {
  const base = computeDeploymentPayoutSummary(
    { tier: 1, cashMult: 1.0, scrapMult: 1.0, coreBonus: 0 },
    { count: 0, cashMult: 1.0, scrapMult: 1.0, bonusCores: 0 }
  );
  assert.equal(base.riskLevel, 'STANDARD');
  assert.equal(base.label, '1.00×$ · 1.00×⚙');

  const boosted = computeDeploymentPayoutSummary(
    { tier: 2, cashMult: 1.35, scrapMult: 1.25, coreBonus: 1 },
    { count: 2, cashMult: 1.45, scrapMult: 1.25, bonusCores: 1 }
  );
  assert.equal(boosted.riskLevel, 'HIGH RISK');
  assert.equal(boosted.bonusCores, 2);
  assert.ok(Math.abs(boosted.cashMult - 1.9575) < 0.001);
  assert.ok(boosted.label.includes('+2◆'));
});

test('resolvePinnedMissionHud tracks live progress and handles unpinned or stale IDs cleanly', () => {
  const save = sanitizeSave({});
  assert.equal(resolvePinnedMissionHud(save), null);

  const quests = getActiveDailyQuests(save.missions);
  const first = quests[0];
  save.pinnedQuestId = first.id;
  save.missions.progress[first.id] = Math.max(1, Math.floor(first.goal / 2));

  const hud = resolvePinnedMissionHud(save);
  assert.ok(hud);
  assert.equal(hud.id, first.id);
  assert.equal(hud.name, first.name);
  assert.equal(hud.completed, false);
  assert.ok(hud.pct > 0 && hud.pct <= 100);

  save.missions.progress[first.id] = first.goal;
  const doneHud = resolvePinnedMissionHud(save);
  assert.equal(doneHud.completed, true);
  assert.equal(doneHud.statusText, 'READY TO CLAIM');

  save.pinnedQuestId = 'non_existent_quest';
  assert.equal(resolvePinnedMissionHud(save), null);
});

test('computeExtractionTensionFx ramps urgency during final 10 seconds and respects reduced motion', () => {
  assert.equal(computeExtractionTensionFx({ active: false, timer: 4 }, 1).active, false);
  const early = computeExtractionTensionFx({ active: true, timer: 14 }, 2);
  assert.equal(early.finalTenSec, false);
  assert.equal(early.edgeAlpha, 0);

  const late = computeExtractionTensionFx({ active: true, timer: 2 }, 3.2, false);
  assert.equal(late.finalTenSec, true);
  assert.ok(Math.abs(late.urgency01 - 0.8) < 0.001);
  assert.ok(late.edgeAlpha > 0);

  const reduced = computeExtractionTensionFx({ active: true, timer: 2 }, 3.2, true);
  assert.equal(reduced.scanlineAlpha, 0);
  assert.ok(reduced.edgeAlpha > 0);
});
