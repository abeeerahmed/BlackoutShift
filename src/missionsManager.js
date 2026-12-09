import {
  DAILY_SWEEP_BONUS,
  applyQuestDelta,
  claimDailyQuest,
  claimDailySweepBonus,
  formatTimeUntilNextUtcDay,
  getActiveDailyQuests,
  getClaimableDailyCount,
  isDailySweepReady,
  rerollDailyQuest,
  syncDailyMissionState,
} from './dailyQuests.js';
import { getDailyDateKey } from './rng.js';
import { writeSave } from './upgrades.js';

export function createMissionsManager({ els, audio, createEl, getSave, showToast }) {
  let missionsTimerId = null;

  function ensureDailyMissions() {
    const save = getSave();
    const today = getDailyDateKey();
    const prevKey = save.missions?.dateKey;
    const prevIds = Array.isArray(save.missions?.questIds) ? save.missions.questIds.join(',') : '';
    const synced = syncDailyMissionState(save.missions, today);
    save.missions = synced;
    if (prevKey !== today || prevIds !== synced.questIds.join(',')) {
      writeSave(save);
    }
    return synced;
  }

  function advanceMissions(delta = {}) {
    const save = getSave();
    const today = getDailyDateKey();
    const res = applyQuestDelta(save.missions, delta, today);
    save.missions = res.missions;
    writeSave(save);
    if (res.newlyCompleted.length > 0) {
      for (const q of res.newlyCompleted) {
        const rewardTxt = q.coreReward > 0 ? `+$${q.reward} & +${q.coreReward}◆` : `+$${q.reward}`;
        showToast(`DAILY QUEST COMPLETE: ${q.name} (${rewardTxt}) — Claim in Missions!`, 3.8);
      }
      audio.playPickup('keycard');
    }
    if (els.missionsOverlay && !els.missionsOverlay.classList.contains('hidden')) {
      renderMissionsModal();
    }
  }

  function getClaimableMissionCount() {
    ensureDailyMissions();
    return getClaimableDailyCount(getSave().missions, getDailyDateKey());
  }

  function stopMissionsCountdown() {
    if (missionsTimerId !== null) {
      clearInterval(missionsTimerId);
      missionsTimerId = null;
    }
  }

  function updateMissionsCountdown() {
    const save = getSave();
    const today = getDailyDateKey();
    if (save.missions?.dateKey !== today) {
      ensureDailyMissions();
      renderMissionsModal();
      return;
    }
    if (els.missionsCountdown) {
      els.missionsCountdown.textContent = `RESETS IN ${formatTimeUntilNextUtcDay()}`;
    }
  }

  function startMissionsCountdown() {
    stopMissionsCountdown();
    updateMissionsCountdown();
    missionsTimerId = setInterval(updateMissionsCountdown, 1000);
  }

  function claimDailySweep() {
    const save = getSave();
    audio.unlock();
    const res = claimDailySweepBonus(save.missions, getDailyDateKey());
    if (!res.ok) return;
    save.missions = res.missions;
    save.bankedCash += res.reward;
    if (res.coreReward > 0) save.relicCores = (save.relicCores || 0) + res.coreReward;
    writeSave(save);
    audio.playExtractSuccess();
    showToast(`DAILY SWEEP CLAIMED: +$${res.reward} Credits & +${res.coreReward}◆ Relic Core!`, 3.4);
    renderMissionsModal();
  }

  function renderMissionsModal() {
    const save = getSave();
    ensureDailyMissions();
    els.missionsBank.textContent = `$${save.bankedCash}`;
    if (els.missionsCores) els.missionsCores.textContent = `${save.relicCores || 0}◆`;
    if (els.missionsDateTag) els.missionsDateTag.textContent = `ROTATION • ${save.missions.dateKey}`;
    if (els.missionsCountdown) els.missionsCountdown.textContent = `RESETS IN ${formatTimeUntilNextUtcDay()}`;
    const rerollsLeft = save.missions.rerollsLeft || 0;
    if (els.missionsRerollChip) {
      els.missionsRerollChip.textContent =
        rerollsLeft > 0 ? `${rerollsLeft} FREE REROLL LEFT` : 'DAILY REROLL USED';
    }

    const activeQuests = getActiveDailyQuests(save.missions);
    let completedCount = 0;
    els.missionsGrid.replaceChildren();

    activeQuests.forEach((m, slotIdx) => {
      const val = Math.min(m.goal, save.missions.progress?.[m.id] || 0);
      const completed = val >= m.goal;
      if (completed) completedCount += 1;
      const claimed = Boolean(save.missions.claimed?.[m.id]);
      const ready = completed && !claimed;
      const pct = Math.round((val / m.goal) * 100);
      const card = createEl('div', `mission-card${ready ? ' ready' : claimed ? ' claimed' : ''}`);
      const coreBonus = m.coreReward || 0;
      const rewardLabel = coreBonus > 0 ? `+$${m.reward} & +${coreBonus}◆` : `+$${m.reward}`;

      const body = createEl('div');
      const tierRow = createEl('div', 'quest-tier-row');
      tierRow.append(
        createEl('span', `quest-tier-tag tier-${m.tier}`, `${m.tier.toUpperCase()} QUEST`),
        createEl('span', 'upgrade-lvl', rewardLabel)
      );
      const top = createEl('div', 'upgrade-top');
      top.append(createEl('span', 'upgrade-title', m.name));
      const unitPrefix = m.metric === 'bagValue' ? '$' : '';
      const desc = createEl(
        'p',
        'upgrade-desc',
        `${m.desc} (${unitPrefix}${val}/${unitPrefix}${m.goal})`
      );
      const track = createEl('div', 'mission-prog-track');
      const fill = createEl('div', 'mission-prog-fill');
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      body.append(tierRow, top, desc, track);
      card.appendChild(body);

      const actions = createEl('div', 'mission-card-actions');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (claimed) {
        btn.textContent = 'CLAIMED ✓';
        btn.disabled = true;
      } else if (ready) {
        btn.textContent = coreBonus > 0 ? `CLAIM +$${m.reward} & +${coreBonus}◆` : `CLAIM +$${m.reward}`;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = claimDailyQuest(save.missions, m.id, getDailyDateKey());
          if (!res.ok) return;
          save.missions = res.missions;
          save.bankedCash += res.reward;
          if (res.coreReward > 0) save.relicCores = (save.relicCores || 0) + res.coreReward;
          writeSave(save);
          audio.playExtractSuccess();
          showToast(
            res.coreReward > 0
              ? `Quest Claimed: +$${res.reward} & +${res.coreReward}◆ Relic Core!`
              : `Quest Claimed: +$${res.reward} Credits!`,
            2.8
          );
          renderMissionsModal();
        });
      } else {
        btn.textContent = `IN PROGRESS (${unitPrefix}${val}/${unitPrefix}${m.goal})`;
        btn.disabled = true;
      }
      actions.appendChild(btn);

      if (!claimed && !ready) {
        const rerollBtn = document.createElement('button');
        rerollBtn.type = 'button';
        rerollBtn.className = 'mission-reroll-btn';
        rerollBtn.textContent = '↻ SWAP';
        rerollBtn.title = rerollsLeft > 0 ? 'Swap for a different quest of the same tier (1/day)' : 'Daily reroll used';
        rerollBtn.disabled = rerollsLeft <= 0;
        rerollBtn.addEventListener('click', () => {
          audio.unlock();
          const res = rerollDailyQuest(save.missions, slotIdx, getDailyDateKey());
          if (!res.ok) return;
          save.missions = res.missions;
          writeSave(save);
          audio.playClick(true);
          showToast(`Quest swapped: ${res.quest.name} (+$${res.quest.reward})`, 2.4);
          renderMissionsModal();
        });
        actions.appendChild(rerollBtn);
      }

      card.appendChild(actions);
      els.missionsGrid.appendChild(card);
    });

    const sweepReady = isDailySweepReady(save.missions);
    const sweepClaimed = Boolean(save.missions.bonusClaimed);
    if (els.dailySweepBanner) {
      els.dailySweepBanner.classList.toggle('ready', sweepReady);
      els.dailySweepBanner.classList.toggle('claimed', sweepClaimed);
    }
    if (els.dailySweepProgressText) {
      els.dailySweepProgressText.textContent = `${completedCount} / ${activeQuests.length} COMPLETED`;
    }
    if (els.dailySweepBar) {
      const pct = activeQuests.length > 0 ? Math.round((completedCount / activeQuests.length) * 100) : 0;
      els.dailySweepBar.style.width = `${pct}%`;
    }
    if (els.btnClaimDailySweep) {
      if (sweepClaimed) {
        els.btnClaimDailySweep.textContent = 'SWEEP CLAIMED ✓';
        els.btnClaimDailySweep.disabled = true;
      } else if (sweepReady) {
        els.btnClaimDailySweep.textContent = `CLAIM +$${DAILY_SWEEP_BONUS.reward} & +${DAILY_SWEEP_BONUS.coreReward}◆`;
        els.btnClaimDailySweep.disabled = false;
      } else {
        els.btnClaimDailySweep.textContent = `COMPLETE ALL 3 (${completedCount}/3)`;
        els.btnClaimDailySweep.disabled = true;
      }
    }
  }

  return {
    ensureDailyMissions,
    advanceMissions,
    getClaimableMissionCount,
    stopMissionsCountdown,
    startMissionsCountdown,
    claimDailySweep,
    renderMissionsModal,
  };
}
