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
import { createIconEl } from './armoryIcons.js';
import { getDailyDateKey } from './rng.js';
import { resolvePinnedMissionHud } from './tacticalPolish.js';
import { writeSave } from './upgrades.js';
import {
  MASTERY_CONTRACT_DEFS,
  WEEKLY_OP_BY_ID,
  WEEKLY_SWEEP_BONUS,
  canClaimWeeklySweep,
  countClaimableWeeklyAndMastery,
  formatTimeUntilNextUtcWeek,
  getIsoWeekKey,
  getNextClaimableMasteryStage,
  recordMasteryProgress,
  recordWeeklyOpsProgress,
  syncWeeklyOpsState,
  tryClaimMasteryStage,
  tryClaimWeeklyOp,
  tryClaimWeeklySweep,
} from './weeklyMastery.js';

export function createMissionsManager({ els, audio, createEl, getSave, showToast, onPinnedChanged }) {
  let missionsTimerId = null;
  let activeOpsTab = 'daily';

  function ensureDailyMissions() {
    const save = getSave();
    const today = getDailyDateKey();
    const prevKey = save.missions?.dateKey;
    const prevIds = Array.isArray(save.missions?.questIds) ? save.missions.questIds.join(',') : '';
    const synced = syncDailyMissionState(save.missions, today);
    save.missions = synced;

    const weekKey = getIsoWeekKey();
    const prevWeekKey = save.weeklyOps?.weekKey;
    const syncedWeekly = syncWeeklyOpsState(save.weeklyOps, weekKey);
    save.weeklyOps = syncedWeekly;

    if (prevKey !== today || prevIds !== synced.questIds.join(',') || prevWeekKey !== weekKey) {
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
        showToast(`DAILY QUEST COMPLETE: ${q.name} (${rewardTxt}) — Claim in Operations!`, 3.8);
      }
      audio.playPickup('keycard');
    }
    if (els.missionsOverlay && !els.missionsOverlay.classList.contains('hidden')) {
      renderMissionsModal();
    }
  }

  function advanceWeeklyAndMastery({ weekly = {}, mastery = {} } = {}) {
    const save = getSave();
    ensureDailyMissions();
    let changed = false;

    for (const [metric, amt] of Object.entries(weekly || {})) {
      if (!amt || amt <= 0) continue;
      const done = recordWeeklyOpsProgress(save.weeklyOps, metric, amt);
      changed = true;
      for (const op of done) {
        showToast(`WEEKLY OP COMPLETE: ${op.title} (+$${op.rewardCash}, +${op.rewardScrap}⚙, +${op.rewardCores}◆)!`, 4.0);
        audio.playPickup('keycard');
      }
    }

    for (const [metric, amt] of Object.entries(mastery || {})) {
      if (!amt || amt <= 0) continue;
      const ready = recordMasteryProgress(save.masteryContracts, metric, amt);
      changed = true;
      for (const { def, stage } of ready) {
        showToast(`MASTERY READY: ${def.name} STAGE ${stage.label} — Claim in Operations!`, 4.0);
        audio.playPickup('keycard');
      }
    }

    if (changed) {
      writeSave(save);
      if (els.missionsOverlay && !els.missionsOverlay.classList.contains('hidden')) {
        renderMissionsModal();
      }
    }
  }

  function getClaimableMissionCount() {
    ensureDailyMissions();
    const save = getSave();
    const dailyCount = getClaimableDailyCount(save.missions, getDailyDateKey());
    const longTermCount = countClaimableWeeklyAndMastery(save);
    return dailyCount + longTermCount;
  }

  function switchOpsTab(tab = 'daily') {
    activeOpsTab = tab;
    const tabs = [
      ['daily', els.tabOpsDaily, els.opsDailyPane],
      ['weekly', els.tabOpsWeekly, els.opsWeeklyPane],
      ['mastery', els.tabOpsMastery, els.opsMasteryPane],
    ];
    for (const [key, btn, pane] of tabs) {
      const isAct = key === tab;
      if (btn) {
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      }
      if (pane) pane.classList.toggle('hidden', !isAct);
    }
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
    const weekKey = getIsoWeekKey();
    if (save.missions?.dateKey !== today || save.weeklyOps?.weekKey !== weekKey) {
      ensureDailyMissions();
      renderMissionsModal();
      return;
    }
    if (els.missionsCountdown) {
      els.missionsCountdown.textContent = `RESETS IN ${formatTimeUntilNextUtcDay()}`;
    }
    if (els.weeklyCountdown) {
      els.weeklyCountdown.textContent = `WEEKLY RESET IN ${formatTimeUntilNextUtcWeek()}`;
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

  function claimWeeklySweep() {
    const save = getSave();
    audio.unlock();
    const res = tryClaimWeeklySweep(save);
    if (!res.ok) return;
    writeSave(save);
    audio.playExtractSuccess();
    showToast(
      `WEEKLY SWEEP CLAIMED: +$${res.cash}, +${res.scrap}⚙ Scrap & +${res.cores}◆ Relic Cores!`,
      3.8
    );
    renderMissionsModal();
  }

  function renderWeeklyPane(save) {
    const wk = save.weeklyOps;
    if (!wk) return;
    if (els.weeklyWeekTag) els.weeklyWeekTag.textContent = `WEEK • ${wk.weekKey}`;
    if (els.weeklyCountdown) els.weeklyCountdown.textContent = `WEEKLY RESET IN ${formatTimeUntilNextUtcWeek()}`;

    if (els.weeklyOpsGrid) {
      els.weeklyOpsGrid.replaceChildren();
      let claimedCount = 0;

      for (const id of wk.opIds || []) {
        const op = WEEKLY_OP_BY_ID[id];
        if (!op) continue;
        const val = Math.min(op.target, wk.progress?.[id] || 0);
        const done = val >= op.target;
        const claimed = Boolean(wk.claimed?.[id]);
        if (claimed) claimedCount += 1;
        const ready = done && !claimed;
        const pct = Math.round((val / op.target) * 100);

        const card = createEl('div', `mission-card${ready ? ' ready' : claimed ? ' claimed' : ''}`);
        const rewardLabel = `+$${op.rewardCash} · +${op.rewardScrap}⚙ · +${op.rewardCores}◆`;

        const body = createEl('div');
        const tierRow = createEl('div', 'quest-tier-row');
        tierRow.append(
          createEl('span', 'quest-tier-tag tier-hard', 'WEEKLY OP'),
          createEl('span', 'upgrade-lvl', rewardLabel)
        );
        const top = createEl('div', 'upgrade-top');
        top.appendChild(createEl('span', 'upgrade-title', op.title));
        const prefix = op.metric === 'cash_hauled' ? '$' : '';
        const desc = createEl('p', 'upgrade-desc', `${op.desc} (${prefix}${val}/${prefix}${op.target})`);
        const track = createEl('div', 'mission-prog-track');
        const fill = createEl('div', 'mission-prog-fill');
        fill.style.width = `${pct}%`;
        track.appendChild(fill);
        body.append(tierRow, top, desc, track);
        card.appendChild(body);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `upgrade-btn${ready ? ' btn-core' : ''}`;
        if (claimed) {
          btn.textContent = 'CLAIMED ✓';
          btn.disabled = true;
        } else if (ready) {
          btn.textContent = `CLAIM +$${op.rewardCash} · +${op.rewardScrap}⚙ · +${op.rewardCores}◆`;
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryClaimWeeklyOp(save, id);
            if (!res.ok) return;
            writeSave(save);
            audio.playExtractSuccess();
            showToast(`Weekly Op Claimed: +$${res.rewardCash}, +${res.rewardScrap}⚙ & +${res.rewardCores}◆!`, 3.2);
            renderMissionsModal();
          });
        } else {
          btn.textContent = `IN PROGRESS (${prefix}${val}/${prefix}${op.target})`;
          btn.disabled = true;
        }
        card.appendChild(btn);
        els.weeklyOpsGrid.appendChild(card);
      }

      const sweepReady = canClaimWeeklySweep(wk);
      const sweepClaimed = Boolean(wk.sweepClaimed);
      if (els.weeklySweepBanner) {
        els.weeklySweepBanner.classList.toggle('ready', sweepReady);
        els.weeklySweepBanner.classList.toggle('claimed', sweepClaimed);
      }
      if (els.weeklySweepProgressText) {
        els.weeklySweepProgressText.textContent = `${claimedCount} / ${(wk.opIds || []).length} CLAIMED`;
      }
      if (els.weeklySweepBar) {
        const pct = Math.round((claimedCount / Math.max(1, (wk.opIds || []).length)) * 100);
        els.weeklySweepBar.style.width = `${pct}%`;
      }
      if (els.btnClaimWeeklySweep) {
        if (sweepClaimed) {
          els.btnClaimWeeklySweep.textContent = 'WEEKLY SWEEP CLAIMED ✓';
          els.btnClaimWeeklySweep.disabled = true;
        } else if (sweepReady) {
          els.btnClaimWeeklySweep.textContent = `CLAIM +$${WEEKLY_SWEEP_BONUS.cash} · +${WEEKLY_SWEEP_BONUS.scrap}⚙ · +${WEEKLY_SWEEP_BONUS.cores}◆`;
          els.btnClaimWeeklySweep.disabled = false;
        } else {
          els.btnClaimWeeklySweep.textContent = `CLAIM ALL 3 (${claimedCount}/3)`;
          els.btnClaimWeeklySweep.disabled = true;
        }
      }
    }
  }

  function renderMasteryPane(save) {
    if (!els.masteryGrid) return;
    els.masteryGrid.replaceChildren();
    const mc = save.masteryContracts;
    if (!mc) return;

    for (const def of MASTERY_CONTRACT_DEFS) {
      const claimedStage = mc.claimedStage?.[def.id] || 0;
      const progress = mc.progress?.[def.id] || 0;
      const nextInfo = getNextClaimableMasteryStage(mc, def.id);
      const allDone = !nextInfo;
      const ready = Boolean(nextInfo?.claimable);

      const card = createEl(
        'div',
        `mission-card mastery-card${ready ? ' ready' : allDone ? ' claimed' : ''}`
      );
      const body = createEl('div');
      const headRow = createEl('div', 'quest-tier-row');
      const stagePips = createEl('div', 'mastery-stage-pips');
      for (const st of def.stages) {
        stagePips.appendChild(
          createEl(
            'span',
            `mastery-pip${st.stage <= claimedStage ? ' filled' : nextInfo && st.stage === nextInfo.stageDef.stage && ready ? ' ready' : ''}`,
            st.label
          )
        );
      }
      headRow.append(createEl('span', 'upgrade-title', def.name), stagePips);

      const target = nextInfo ? nextInfo.stageDef.target : def.stages[def.stages.length - 1].target;
      const pct = Math.min(100, Math.round((progress / Math.max(1, target)) * 100));
      const stageLabel = allDone
        ? `MASTERED (${progress}/${target})`
        : `STAGE ${nextInfo.stageDef.label}: ${Math.min(progress, target)}/${target} · Reward +$${nextInfo.stageDef.cash}, +${nextInfo.stageDef.scrap}⚙, +${nextInfo.stageDef.cores}◆`;

      const track = createEl('div', 'mission-prog-track');
      const fill = createEl('div', 'mission-prog-fill');
      fill.style.width = `${pct}%`;
      track.appendChild(fill);

      const capstoneEl = createEl(
        'div',
        `mastery-capstone${allDone ? ' unlocked' : ''}`,
        `${allDone ? 'ACTIVE ✓ · ' : ''}${def.capstoneDesc}`
      );

      body.append(
        headRow,
        createEl('p', 'upgrade-desc', `${def.desc} ${stageLabel}`),
        track,
        capstoneEl
      );
      card.appendChild(body);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${ready ? ' btn-core' : ''}`;
      if (allDone) {
        btn.textContent = 'STAGE IV MASTERED ✓';
        btn.disabled = true;
      } else if (ready) {
        const sd = nextInfo.stageDef;
        btn.textContent = `CLAIM STAGE ${sd.label} — +$${sd.cash} · +${sd.scrap}⚙ · +${sd.cores}◆`;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryClaimMasteryStage(save, def.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playExtractSuccess();
          showToast(
            `${def.name} Stage ${res.stageDef.label} Claimed: +$${res.rewardCash}, +${res.rewardScrap}⚙, +${res.rewardCores}◆!`,
            3.4
          );
          renderMissionsModal();
        });
      } else {
        btn.textContent = `STAGE ${nextInfo.stageDef.label} (${progress}/${nextInfo.stageDef.target})`;
        btn.disabled = true;
      }
      card.appendChild(btn);
      els.masteryGrid.appendChild(card);
    }
  }

  function renderMissionsModal() {
    const save = getSave();
    ensureDailyMissions();
    els.missionsBank.textContent = `$${save.bankedCash}`;
    if (els.missionsScrap) els.missionsScrap.textContent = `${save.salvageScrap || 0}`;
    if (els.missionsCores) els.missionsCores.textContent = `${save.relicCores || 0}`;

    // Update tab labels with claimable counts
    const dailyClaimable = getClaimableDailyCount(save.missions, getDailyDateKey());
    let weeklyClaimable = 0;
    if (save.weeklyOps?.opIds) {
      for (const id of save.weeklyOps.opIds) {
        const def = WEEKLY_OP_BY_ID[id];
        if (def && !save.weeklyOps.claimed?.[id] && (save.weeklyOps.progress?.[id] || 0) >= def.target) {
          weeklyClaimable += 1;
        }
      }
      if (canClaimWeeklySweep(save.weeklyOps)) weeklyClaimable += 1;
    }
    let masteryClaimable = 0;
    if (save.masteryContracts) {
      for (const def of MASTERY_CONTRACT_DEFS) {
        if (getNextClaimableMasteryStage(save.masteryContracts, def.id)?.claimable) {
          masteryClaimable += 1;
        }
      }
    }
    if (els.tabOpsDaily) {
      els.tabOpsDaily.textContent = dailyClaimable > 0 ? `DAILY QUESTS (${dailyClaimable})` : 'DAILY QUESTS';
    }
    if (els.tabOpsWeekly) {
      els.tabOpsWeekly.textContent = weeklyClaimable > 0 ? `WEEKLY OPS (${weeklyClaimable})` : 'WEEKLY OPS';
    }
    if (els.tabOpsMastery) {
      els.tabOpsMastery.textContent = masteryClaimable > 0 ? `MASTERY (${masteryClaimable})` : 'MASTERY CONTRACTS';
    }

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
      const isPinned = save.pinnedQuestId === m.id && !claimed;
      const card = createEl(
        'div',
        `mission-card tier-card-${m.tier}${ready ? ' ready' : claimed ? ' claimed' : ''}${isPinned ? ' is-pinned' : ''}`
      );
      const coreBonus = m.coreReward || 0;
      const rewardLabel = coreBonus > 0 ? `+$${m.reward} & +${coreBonus}◆` : `+$${m.reward}`;

      const body = createEl('div');
      const tierRow = createEl('div', 'quest-tier-row');
      const tierLeft = createEl('div', 'quest-tier-left');
      tierLeft.appendChild(createEl('span', `quest-tier-tag tier-${m.tier}`, `${m.tier.toUpperCase()} QUEST`));
      if (!claimed) {
        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = `mission-pin-btn${isPinned ? ' active' : ''}`;
        pinBtn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
        pinBtn.textContent = isPinned ? 'PINNED ✓' : 'PIN HUD';
        pinBtn.title = isPinned ? 'Unpin from in-game HUD' : 'Pin this quest to track live during shifts';
        pinBtn.addEventListener('click', () => {
          audio.unlock();
          save.pinnedQuestId = isPinned ? '' : m.id;
          writeSave(save);
          audio.playClick(!isPinned);
          showToast(
            isPinned ? 'Unpinned quest from HUD.' : `Pinned "${m.name}" to in-game HUD.`,
            2.1
          );
          if (typeof onPinnedChanged === 'function') onPinnedChanged();
          renderMissionsModal();
        });
        tierLeft.appendChild(pinBtn);
      }
      tierRow.append(tierLeft, createEl('span', 'upgrade-lvl', rewardLabel));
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
          if (save.pinnedQuestId === m.id) save.pinnedQuestId = '';
          save.bankedCash += res.reward;
          if (res.coreReward > 0) save.relicCores = (save.relicCores || 0) + res.coreReward;
          writeSave(save);
          if (typeof onPinnedChanged === 'function') onPinnedChanged();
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
        rerollBtn.append(createIconEl('reroll', 'mission-reroll-ico'), document.createTextNode('SWAP'));
        rerollBtn.title = rerollsLeft > 0 ? 'Swap for a different quest of the same tier (1/day)' : 'Daily reroll used';
        rerollBtn.disabled = rerollsLeft <= 0;
        rerollBtn.addEventListener('click', () => {
          audio.unlock();
          const wasPinned = save.pinnedQuestId === m.id;
          const res = rerollDailyQuest(save.missions, slotIdx, getDailyDateKey());
          if (!res.ok) return;
          save.missions = res.missions;
          if (wasPinned && res.quest?.id) save.pinnedQuestId = res.quest.id;
          writeSave(save);
          if (typeof onPinnedChanged === 'function') onPinnedChanged();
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

    const pinnedHud = resolvePinnedMissionHud(save);
    if (els.opsBriefHeadline && els.opsBriefSub) {
      if (pinnedHud) {
        els.opsBriefHeadline.textContent = `TRACKING: ${pinnedHud.name.toUpperCase()} (${pinnedHud.statusText})`;
        els.opsBriefSub.textContent = `${pinnedHud.desc} · Reward ${pinnedHud.rewardLabel}`;
      } else {
        els.opsBriefHeadline.textContent = 'Pin any Daily Quest to track live progress in your HUD';
        els.opsBriefSub.textContent = 'Pinned contracts appear below your Sector Objective during shifts and auto-clear once claimed.';
      }
    }
    if (els.opsBriefStrip) {
      els.opsBriefStrip.classList.toggle('is-tracking', Boolean(pinnedHud));
    }

    renderWeeklyPane(save);
    renderMasteryPane(save);
    switchOpsTab(activeOpsTab);
  }

  return {
    ensureDailyMissions,
    advanceMissions,
    advanceWeeklyAndMastery,
    getClaimableMissionCount,
    switchOpsTab,
    stopMissionsCountdown,
    startMissionsCountdown,
    claimDailySweep,
    claimWeeklySweep,
    renderMissionsModal,
  };
}
