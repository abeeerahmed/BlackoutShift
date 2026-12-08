import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_QUEST_POOL,
  DAILY_SWEEP_BONUS,
  getDailyQuestLineup,
  createDailyMissionState,
  syncDailyMissionState,
  applyQuestDelta,
  claimDailyQuest,
  claimDailySweepBonus,
  rerollDailyQuest,
  getClaimableDailyCount,
  isDailySweepReady,
  formatTimeUntilNextUtcDay,
} from './dailyQuests.js';

test('getDailyQuestLineup returns 3 deterministic tiered quests and rotates across consecutive days', () => {
  const day1a = getDailyQuestLineup('2026-12-08');
  const day1b = getDailyQuestLineup('2026-12-08');
  const day2 = getDailyQuestLineup('2026-12-09');

  assert.equal(day1a.length, 3);
  assert.deepEqual(day1a.map((q) => q.id), day1b.map((q) => q.id));
  assert.deepEqual(day1a.map((q) => q.tier), ['standard', 'tactical', 'elite']);
  assert.deepEqual(day2.map((q) => q.tier), ['standard', 'tactical', 'elite']);

  // Consecutive days avoid repeating any of the prior day's quests
  const day1Ids = new Set(day1a.map((q) => q.id));
  for (const q of day2) {
    assert.equal(day1Ids.has(q.id), false, `Expected ${q.id} to rotate away from previous day`);
  }
});

test('syncDailyMissionState resets cleanly on day rollover and migrates legacy mission saves', () => {
  const legacy = {
    dateKey: '2026-12-08',
    progress: { m_loot: 4, m_tech: 1, m_extract: 0 },
    claimed: {},
  };
  const migrated = syncDailyMissionState(legacy, '2026-12-08');
  assert.equal(migrated.questIds.length, 3);
  assert.equal(migrated.dateKey, '2026-12-08');
  assert.equal(migrated.rerollsLeft, 1);

  const rolled = syncDailyMissionState(migrated, '2026-12-09');
  assert.equal(rolled.dateKey, '2026-12-09');
  assert.notDeepEqual(rolled.questIds, migrated.questIds);
  assert.equal(rolled.bonusClaimed, false);
});

test('applyQuestDelta tracks progress, caps at goal, reports newly completed quests, and enables claiming + sweep bonus', () => {
  const dateKey = '2026-12-08';
  let state = createDailyMissionState(dateKey);
  const active = state.questIds.map((id) => DAILY_QUEST_POOL.find((q) => q.id === id));

  // Complete first quest
  const q0 = active[0];
  let res = applyQuestDelta(state, { [q0.metric]: q0.goal + 5 }, dateKey);
  state = res.missions;
  assert.equal(state.progress[q0.id], q0.goal);
  assert.equal(res.newlyCompleted.length, 1);
  assert.equal(res.newlyCompleted[0].id, q0.id);
  assert.equal(getClaimableDailyCount(state, dateKey), 1);

  // Claiming once pays reward; claiming twice is rejected
  const claim1 = claimDailyQuest(state, q0.id, dateKey);
  assert.equal(claim1.ok, true);
  assert.equal(claim1.reward, q0.reward);
  state = claim1.missions;
  const claimDup = claimDailyQuest(state, q0.id, dateKey);
  assert.equal(claimDup.ok, false);
  assert.equal(claimDup.reason, 'already_claimed');

  // Complete remaining two quests -> sweep bonus becomes ready
  const deltaRest = {
    [active[1].metric]: active[1].goal,
    [active[2].metric]: active[2].goal,
  };
  res = applyQuestDelta(state, deltaRest, dateKey);
  state = res.missions;
  assert.equal(isDailySweepReady(state), true);
  // 2 unclaimed quests + 1 unclaimed daily sweep bonus = 3 claimable
  assert.equal(getClaimableDailyCount(state, dateKey), 3);

  const bonus = claimDailySweepBonus(state, dateKey);
  assert.equal(bonus.ok, true);
  assert.equal(bonus.reward, DAILY_SWEEP_BONUS.reward);
  assert.equal(bonus.coreReward, DAILY_SWEEP_BONUS.coreReward);
  state = bonus.missions;
  assert.equal(isDailySweepReady(state), false);
});

test('rerollDailyQuest replaces an unclaimed slot with a same-tier quest and spends the daily reroll', () => {
  const dateKey = '2026-12-10';
  const initial = createDailyMissionState(dateKey);
  const oldId = initial.questIds[1];
  const oldTier = DAILY_QUEST_POOL.find((q) => q.id === oldId).tier;

  const rerolled = rerollDailyQuest(initial, 1, dateKey);
  assert.equal(rerolled.ok, true);
  assert.equal(rerolled.missions.rerollsLeft, 0);
  assert.notEqual(rerolled.missions.questIds[1], oldId);
  assert.equal(rerolled.quest.tier, oldTier);
  assert.equal(rerolled.missions.progress[rerolled.quest.id], 0);

  // Second reroll on the same day is blocked
  const second = rerollDailyQuest(rerolled.missions, 0, dateKey);
  assert.equal(second.ok, false);
  assert.equal(second.reason, 'no_rerolls');
});

test('formatTimeUntilNextUtcDay formats remaining UTC countdown cleanly', () => {
  const sample = new Date('2026-12-08T21:15:30Z');
  assert.equal(formatTimeUntilNextUtcDay(sample), '02h 44m 30s');
});
