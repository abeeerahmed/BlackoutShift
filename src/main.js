import { loadGameAssets } from './assets.js';
import { audio } from './audio.js';
import {
  createRunState,
  cycleBeamMode,
  dropHeaviestLoot,
  hydrateRunState,
  performInteract,
  quickFlipAim,
  serializeRunState,
  stepSimulation,
  throwDecoyBolt,
  triggerFlashlight,
  triggerSonar,
  useConsumable,
} from './entities.js';
import { computeHudStatChanges } from './hudFeedback.js';
import { generateMap, generateTutorialMap } from './map.js';
import { GameRenderer } from './renderer.js';
import { createRng, getDailyDateKey, getDailySeed } from './rng.js';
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
import {
  ACHIEVEMENT_DEFS,
  BUNDLE_DEFS,
  CONSUMABLE_DEFS,
  SECTOR_MAP_DEFS,
  SHIFT_CONTRACTS,
  STORY_CHAPTER_DEFS,
  SUIT_DEFS,
  UPGRADE_DEFS,
  clearMidRun,
  calculateExtractionRewards,
  getCareerRank,
  getOperatorLevelInfo,
  getPlayerStats,
  getSectorConfig,
  getUpgradeCost,
  getUpgradePreview,
  loadMidRun,
  loadSave,
  resetSave,
  saveMidRun,
  tryPurchaseBundle,
  tryPurchaseConsumable,
  tryPurchaseSuit,
  tryPurchaseUpgrade,
  trySellConsumable,
  writeSave,
} from './upgrades.js';
import {
  VALID_WORLD_OBJECT_IDS,
  getDiscoveredCount,
  resolveWorldObjectStates,
} from './worldObjectsGuide.js';

const canvas = document.getElementById('gameCanvas');
const renderer = new GameRenderer(canvas);
loadGameAssets();

// HUD Elements
const hud = document.getElementById('hud');
const hudSectorChip = document.getElementById('hudSectorChip');
const hudBag = document.getElementById('hudBag');
const hudQuota = document.getElementById('hudQuota');
const hudQuotaBar = document.getElementById('hudQuotaBar');
const quotaPill = document.getElementById('quotaPill');
const hudWeight = document.getElementById('hudWeight');
const hudDecoys = document.getElementById('hudDecoys');
const hudBatteryPct = document.getElementById('hudBatteryPct');
const hudBatteryBar = document.getElementById('hudBatteryBar');
const hudStaminaBar = document.getElementById('hudStaminaBar');
const hudNoiseState = document.getElementById('hudNoiseState');
const hudRigState = document.getElementById('hudRigState');
const statusCard = document.querySelector('.status-card');
const noiseEqBars = Array.from(document.querySelectorAll('#noiseEq i'));
const coachBar = document.getElementById('coachBar');
const coachDots = document.getElementById('coachDots');
const coachTitle = document.getElementById('coachTitle');
const coachSub = document.getElementById('coachSub');
const btnSkipTutorial = document.getElementById('btnSkipTutorial');
const extractBanner = document.getElementById('extractBanner');
const extractText = document.getElementById('extractText');
const bossBanner = document.getElementById('bossBanner');
const bossStatusText = document.getElementById('bossStatusText');
const radioComms = document.getElementById('radioComms');
const radioText = document.getElementById('radioText');
const hidingBanner = document.getElementById('hidingBanner');
const toastEl = document.getElementById('toast');

// Pack Drawer & Beam Mode
const packContainer = document.getElementById('packContainer');
const quickBar = document.getElementById('quickBar');
const btnPackToggle = document.getElementById('btnPackToggle');
const btnBeamMode = document.getElementById('btnBeamMode');
const qFlare = document.getElementById('qFlare');
const qEmp = document.getElementById('qEmp');
const qCell = document.getElementById('qCell');
const qAdren = document.getElementById('qAdren');
const qSensor = document.getElementById('qSensor');
const qSmoke = document.getElementById('qSmoke');

// Overlays
const titleOverlay = document.getElementById('titleOverlay');
const shopOverlay = document.getElementById('shopOverlay');
const deathOverlay = document.getElementById('deathOverlay');
const pauseOverlay = document.getElementById('pauseOverlay');
const codexOverlay = document.getElementById('codexOverlay');
const settingsOverlay = document.getElementById('settingsOverlay');
const guideOverlay = document.getElementById('guideOverlay');
const btnOpenGuide = document.getElementById('btnOpenGuide');
const btnPauseGuide = document.getElementById('btnPauseGuide');
const tabGuideBasics = document.getElementById('tabGuideBasics');
const tabGuideItems = document.getElementById('tabGuideItems');
const tabGuideThreats = document.getElementById('tabGuideThreats');
const guideBasicsPane = document.getElementById('guideBasicsPane');
const guideItemsPane = document.getElementById('guideItemsPane');
const guideThreatsPane = document.getElementById('guideThreatsPane');
const guideScrollBody = guideOverlay ? guideOverlay.querySelector('.guide-scroll-body') : null;
const worldObjectsGrid = document.getElementById('worldObjectsGrid');
const worldObjDrawer = document.getElementById('worldObjDrawer');
const worldObjLogCount = document.getElementById('worldObjLogCount');
const btnWorldCtxAll = document.getElementById('btnWorldCtxAll');
const btnWorldCtxTraining = document.getElementById('btnWorldCtxTraining');
const btnGuideStartTraining = document.getElementById('btnGuideStartTraining');
const btnCloseGuide = document.getElementById('btnCloseGuide');
const transitionOverlay = document.getElementById('transitionOverlay');
const transBg = document.getElementById('transBg');
const transSector = document.getElementById('transSector');
const transBiome = document.getElementById('transBiome');
const transContract = document.getElementById('transContract');
const storyOverlay = document.getElementById('storyOverlay');
const storyArchivePane = document.getElementById('storyArchivePane');
const storyReaderPane = document.getElementById('storyReaderPane');
const storyProgress = document.getElementById('storyProgress');
const storyGrid = document.getElementById('storyGrid');
const btnCloseStory = document.getElementById('btnCloseStory');
const storyBackdrop = document.getElementById('storyBackdrop');
const storyChapter = document.getElementById('storyChapter');
const storyTitle = document.getElementById('storyTitle');
const storyText = document.getElementById('storyText');
const storyDots = document.getElementById('storyDots');
const btnOpenStory = document.getElementById('btnOpenStory');
const storyBadge = document.getElementById('storyBadge');
const btnStoryNext = document.getElementById('btnStoryNext');
const btnStoryBackList = document.getElementById('btnStoryBackList');

const titleBank = document.getElementById('titleBank');
const titleCores = document.getElementById('titleCores');
const titleBestPill = document.getElementById('titleBestPill');
const titleRankPill = document.getElementById('titleRankPill');
const titleStreakPill = document.getElementById('titleStreakPill');
const titleStats = document.getElementById('titleStats');
const btnTitleMute = document.getElementById('btnTitleMute');
const btnResumeRun = document.getElementById('btnResumeRun');
const btnDailyRun = document.getElementById('btnDailyRun');
const btnOpenCodex = document.getElementById('btnOpenCodex');
const btnOpenSettings = document.getElementById('btnOpenSettings');
const btnTutorialRun = document.getElementById('btnTutorialRun');
const lobbyOpPortrait = document.getElementById('lobbyOpPortrait');
const lobbyOpLevel = document.getElementById('lobbyOpLevel');
const lobbyOpName = document.getElementById('lobbyOpName');
const lobbyOpPerk = document.getElementById('lobbyOpPerk');
const lobbyOpXpBar = document.getElementById('lobbyOpXpBar');
const btnQuickMale = document.getElementById('btnQuickMale');
const btnQuickFemale = document.getElementById('btnQuickFemale');
const btnLobbySwitchOp = document.getElementById('btnLobbySwitchOp');
const btnOpenMissions = document.getElementById('btnOpenMissions');
const missionBadge = document.getElementById('missionBadge');
const missionsOverlay = document.getElementById('missionsOverlay');
const missionsBank = document.getElementById('missionsBank');
const missionsCores = document.getElementById('missionsCores');
const missionsDateTag = document.getElementById('missionsDateTag');
const missionsCountdown = document.getElementById('missionsCountdown');
const missionsRerollChip = document.getElementById('missionsRerollChip');
const missionsGrid = document.getElementById('missionsGrid');
const dailySweepBanner = document.getElementById('dailySweepBanner');
const dailySweepProgressText = document.getElementById('dailySweepProgressText');
const dailySweepBar = document.getElementById('dailySweepBar');
const btnClaimDailySweep = document.getElementById('btnClaimDailySweep');
const btnCloseMissions = document.getElementById('btnCloseMissions');
let missionsTimerId = null;
const btnOpenSectorMap = document.getElementById('btnOpenSectorMap');
const sectorMapOverlay = document.getElementById('sectorMapOverlay');
const sectorStarsTotal = document.getElementById('sectorStarsTotal');
const sectorMapGrid = document.getElementById('sectorMapGrid');
const btnCloseSectorMap = document.getElementById('btnCloseSectorMap');

const shopHeadline = document.getElementById('shopHeadline');
const shopSubhead = document.getElementById('shopSubhead');
const shopBank = document.getElementById('shopBank');
const shopCores = document.getElementById('shopCores');
const shopSummary = document.getElementById('shopSummary');
const tabShopSuits = document.getElementById('tabShopSuits');
const tabShopUpgrades = document.getElementById('tabShopUpgrades');
const tabShopGear = document.getElementById('tabShopGear');
const shopSuitsPane = document.getElementById('shopSuitsPane');
const shopUpgradesPane = document.getElementById('shopUpgradesPane');
const shopGearPane = document.getElementById('shopGearPane');
const btnQuickRestock = document.getElementById('btnQuickRestock');
const suitGrid = document.getElementById('suitGrid');
const upgradeGrid = document.getElementById('upgradeGrid');
const bundleGrid = document.getElementById('bundleGrid');
const consumableGrid = document.getElementById('consumableGrid');
const btnNextSector = document.getElementById('btnNextSector');
const btnShareExtract = document.getElementById('btnShareExtract');

const codexProgress = document.getElementById('codexProgress');
const tabBestiary = document.getElementById('tabBestiary');
const tabAchievements = document.getElementById('tabAchievements');
const bestiaryGrid = document.getElementById('bestiaryGrid');
const achievementsGrid = document.getElementById('achievementsGrid');
const btnCloseCodex = document.getElementById('btnCloseCodex');

const setQuality = document.getElementById('setQuality');
const setSfxVol = document.getElementById('setSfxVol');
const setAmbVol = document.getElementById('setAmbVol');
const setMusicVol = document.getElementById('setMusicVol');
const setRadioComms = document.getElementById('setRadioComms');
const setLeftHanded = document.getElementById('setLeftHanded');
const setHaptics = document.getElementById('setHaptics');
const setFps = document.getElementById('setFps');
const btnResetSave = document.getElementById('btnResetSave');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnPauseSettings = document.getElementById('btnPauseSettings');

const deathBank = document.getElementById('deathBank');
const deathReason = document.getElementById('deathReason');
const deathSector = document.getElementById('deathSector');
const deathLost = document.getElementById('deathLost');
const deathCloseCalls = document.getElementById('deathCloseCalls');
const btnShareDeath = document.getElementById('btnShareDeath');

// Touch & Pause Controls
const touchControls = document.getElementById('touchControls');
const touchPadLayer = document.getElementById('touchPadLayer');
const btnMapToggle = document.getElementById('btnMapToggle');
const btnPauseLeftHand = document.getElementById('btnPauseLeftHand');
const btnMute = document.getElementById('btnMute');
const btnPause = document.getElementById('btnPause');
const btnResume = document.getElementById('btnResume');
const btnAbortRun = document.getElementById('btnAbortRun');
const pauseContractLine = document.getElementById('pauseContractLine');

const joyMove = document.getElementById('joyMove');
const joyMoveKnob = document.getElementById('joyMoveKnob');
const joyMoveMode = document.getElementById('joyMoveMode');
const joyAimCone = document.getElementById('joyAimCone');
const joyAim = document.getElementById('joyAim');
const joyAimKnob = document.getElementById('joyAimKnob');

const btnTouchUse = document.getElementById('btnTouchUse');
const touchUseLabel = document.getElementById('touchUseLabel');
const btnTouchLight = document.getElementById('btnTouchLight');
const touchLightVal = document.getElementById('touchLightVal');
const btnTouchDecoy = document.getElementById('btnTouchDecoy');
const touchBoltVal = document.getElementById('touchBoltVal');
const btnTouchSonar = document.getElementById('btnTouchSonar');
const touchSonarVal = document.getElementById('touchSonarVal');
const btnTouchCrouch = document.getElementById('btnTouchCrouch');
const touchCrouchVal = document.getElementById('touchCrouchVal');
const btnTouchSprint = document.getElementById('btnTouchSprint');

let save = loadSave();
let currentSector = 1;
let isDailyMode = false;
let runState = null;
let lastReport = null;
let lastTs = performance.now();
let toastTimer = 0;
let radioTimer = 0;
let autosaveTimer = 0;
let packOpen = false;
let touchOverride = null;
let settingsReturnTo = 'title';
let guideReturnTo = 'title';
let shopMode = 'PREP';
let shopActiveTab = 'suits';
let resetConfirmPending = false;
let transitionTimeout = null;

// 100% Mobile-First Game: Pro Touch Controller is ALWAYS active
let touchEnabled = true;
document.body.classList.add('touch-mode');

const keys = new Set();
const mouse = {
  x: window.innerWidth * 0.65,
  y: window.innerHeight * 0.5,
  active: false,
};

const touchState = {
  moveId: null,
  moveOriginX: 0,
  moveOriginY: 0,
  moveStartTime: 0,
  moveDx: 0,
  moveDy: 0,
  crouchToggle: false,
  sprintHold: false,
  aimId: null,
  aimOriginX: 0,
  aimOriginY: 0,
  aimStartTime: 0,
  aimAngle: null,
  lastManualAim: null,
  aimHoldTimer: 0,
};

function vibrate(pattern) {
  if (save.settings && save.settings.haptics === false) return;
  if (navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore blocked vibration calls
    }
  }
}

function showToast(msg, duration = 2.8) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastTimer = duration;
}

function showRadioCallout(text, duration = 3.6, voKey = null) {
  if (save.settings && save.settings.radioComms === false) return;
  if (!radioComms || !radioText) return;
  radioText.textContent = text;
  radioComms.classList.remove('hidden');
  radioTimer = duration;
  if (voKey) audio.playVoiceover(voKey);
  else audio.playRadioChirp();
}

function applySettings() {
  const s = save.settings || {};
  renderer.setQuality(s.graphics || 'high');
  renderer.showFps = Boolean(s.showFps);
  audio.setVolumes(s.sfxVol ?? 0.9, s.ambVol ?? 0.7, s.musicVol ?? 0.55);
  document.body.classList.toggle('left-handed', Boolean(s.leftHanded));

  setQuality.textContent = (s.graphics || 'high').toUpperCase();
  setSfxVol.value = String(Math.round((s.sfxVol ?? 0.9) * 100));
  setAmbVol.value = String(Math.round((s.ambVol ?? 0.7) * 100));
  if (setMusicVol) setMusicVol.value = String(Math.round((s.musicVol ?? 0.55) * 100));
  if (setRadioComms) setRadioComms.textContent = s.radioComms !== false ? 'ON' : 'OFF';
  setLeftHanded.textContent = s.leftHanded ? 'ON' : 'OFF';
  setHaptics.textContent = s.haptics !== false ? 'ON' : 'OFF';
  setFps.textContent = s.showFps ? 'ON' : 'OFF';
}

function hideAllOverlays() {
  titleOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  missionsOverlay.classList.add('hidden');
  stopMissionsCountdown();
  sectorMapOverlay.classList.add('hidden');
  if (storyOverlay) storyOverlay.classList.add('hidden');
  deathOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  codexOverlay.classList.add('hidden');
  settingsOverlay.classList.add('hidden');
  guideOverlay.classList.add('hidden');
}

function clearCoachHighlights() {
  for (const el of [joyMove, btnTouchUse, btnTouchCrouch, btnTouchDecoy, btnPackToggle]) {
    if (el) el.classList.remove('coach-highlight');
  }
}

function setGameplayChromeVisible(visible) {
  hud.classList.toggle('hidden', !visible);
  packContainer.classList.toggle('hidden', !visible);
  touchControls.classList.toggle('hidden', !visible);
  if (!visible) {
    if (coachBar) coachBar.classList.add('hidden');
    if (bossBanner) bossBanner.classList.add('hidden');
    if (radioComms) radioComms.classList.add('hidden');
    radioTimer = 0;
    clearCoachHighlights();
    packOpen = false;
    quickBar.classList.add('hidden');
    btnPackToggle.textContent = 'PACK ▲';
  }
}

function togglePause(forceState = null) {
  if (!runState || runState.phase !== 'PLAYING') return;
  runState.paused = forceState !== null ? forceState : !runState.paused;
  pauseOverlay.classList.toggle('hidden', !runState.paused);
  audio.setAmbient(!runState.paused);
  if (runState.paused && currentSector > 0) {
    saveMidRun(serializeRunState(runState));
  }
}

function syncSettingsLabels() {
  document.body.classList.add('touch-mode');
  btnMapToggle.textContent = `MINIMAP: ${renderer.showMinimap ? 'ON' : 'OFF'}`;
  if (btnPauseLeftHand) {
    btnPauseLeftHand.textContent = `LEFT-HAND: ${save.settings?.leftHanded ? 'ON' : 'OFF'}`;
  }
  const sfxTxt = audio.muted ? 'SFX: OFF' : 'SFX: ON';
  btnMute.textContent = sfxTxt;
  btnTitleMute.textContent = audio.muted ? 'MUTED' : 'SFX ON';
}

function ensureDailyMissions() {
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
  if (missionsOverlay && !missionsOverlay.classList.contains('hidden')) {
    renderMissionsModal();
  }
}

function getClaimableMissionCount() {
  ensureDailyMissions();
  return getClaimableDailyCount(save.missions, getDailyDateKey());
}

function stopMissionsCountdown() {
  if (missionsTimerId !== null) {
    clearInterval(missionsTimerId);
    missionsTimerId = null;
  }
}

function updateMissionsCountdown() {
  const today = getDailyDateKey();
  if (save.missions?.dateKey !== today) {
    ensureDailyMissions();
    renderMissionsModal();
    return;
  }
  if (missionsCountdown) {
    missionsCountdown.textContent = `RESETS IN ${formatTimeUntilNextUtcDay()}`;
  }
}

function startMissionsCountdown() {
  stopMissionsCountdown();
  updateMissionsCountdown();
  missionsTimerId = setInterval(updateMissionsCountdown, 1000);
}

function createEl(tag, className = '', text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

function setLabeledStrong(el, label, value) {
  if (!el) return;
  el.replaceChildren(document.createTextNode(`${label} `), createEl('strong', '', value));
}

function renderMissionsModal() {
  ensureDailyMissions();
  missionsBank.textContent = `$${save.bankedCash}`;
  if (missionsCores) missionsCores.textContent = `${save.relicCores || 0}◆`;
  if (missionsDateTag) missionsDateTag.textContent = `ROTATION • ${save.missions.dateKey}`;
  if (missionsCountdown) missionsCountdown.textContent = `RESETS IN ${formatTimeUntilNextUtcDay()}`;
  const rerollsLeft = save.missions.rerollsLeft || 0;
  if (missionsRerollChip) {
    missionsRerollChip.textContent =
      rerollsLeft > 0 ? `${rerollsLeft} FREE REROLL LEFT` : 'DAILY REROLL USED';
  }

  const activeQuests = getActiveDailyQuests(save.missions);
  let completedCount = 0;
  missionsGrid.replaceChildren();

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
    missionsGrid.appendChild(card);
  });

  // Update Daily Sweep Bonus Banner
  const sweepReady = isDailySweepReady(save.missions);
  const sweepClaimed = Boolean(save.missions.bonusClaimed);
  if (dailySweepBanner) {
    dailySweepBanner.classList.toggle('ready', sweepReady);
    dailySweepBanner.classList.toggle('claimed', sweepClaimed);
  }
  if (dailySweepProgressText) {
    dailySweepProgressText.textContent = `${completedCount} / ${activeQuests.length} COMPLETED`;
  }
  if (dailySweepBar) {
    const pct = activeQuests.length > 0 ? Math.round((completedCount / activeQuests.length) * 100) : 0;
    dailySweepBar.style.width = `${pct}%`;
  }
  if (btnClaimDailySweep) {
    if (sweepClaimed) {
      btnClaimDailySweep.textContent = 'SWEEP CLAIMED ✓';
      btnClaimDailySweep.disabled = true;
    } else if (sweepReady) {
      btnClaimDailySweep.textContent = `CLAIM +$${DAILY_SWEEP_BONUS.reward} & +${DAILY_SWEEP_BONUS.coreReward}◆`;
      btnClaimDailySweep.disabled = false;
    } else {
      btnClaimDailySweep.textContent = `COMPLETE ALL 3 (${completedCount}/3)`;
      btnClaimDailySweep.disabled = true;
    }
  }
}

function renderSectorMap() {
  const biomeColors = {
    bunker: '#f59e0b',
    hospital: '#38bdf8',
    subway: '#818cf8',
    reactor: '#34d399',
  };
  let totalStars = 0;
  for (const def of SECTOR_MAP_DEFS) {
    totalStars += Math.min(3, save.sectorStars?.[String(def.sector)] || 0);
  }
  sectorStarsTotal.textContent = `${totalStars} / ${SECTOR_MAP_DEFS.length * 3} ★`;
  sectorMapGrid.replaceChildren();

  for (const def of SECTOR_MAP_DEFS) {
    const unlocked = def.sector <= Math.max(1, save.bestSector || 1);
    const stars = Math.min(3, save.sectorStars?.[String(def.sector)] || 0);
    const card = createEl('div', `sector-floor-card${def.boss ? ' boss' : ''}${unlocked ? '' : ' locked'}`);
    card.style.setProperty('--sec-accent', biomeColors[def.biome] || '#f59e0b');

    const body = createEl('div');
    const thumb = createEl('img', 'sector-thumb');
    thumb.src = `./assets/bg_${def.biome}.png`;
    thumb.alt = def.name;
    const top = createEl('div', 'upgrade-top');
    const title = createEl('span', 'upgrade-title', `${def.code} • ${def.name}`);
    if (def.boss) title.appendChild(createEl('span', 'boss-tag-pill', 'BOSS'));
    const starsSpan = createEl('span', 'sector-stars');
    for (let i = 1; i <= 3; i++) {
      if (i <= stars) starsSpan.appendChild(document.createTextNode('★'));
      else starsSpan.appendChild(createEl('span', 'star-off', '★'));
    }
    top.append(title, starsSpan);
    const desc = createEl('p', 'upgrade-desc', def.threats);
    body.append(thumb, top, desc);
    card.appendChild(body);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upgrade-btn';
    if (unlocked) {
      btn.textContent = `DEPLOY ${def.code}`;
      btn.addEventListener('click', () => startSector(def.sector, false));
    } else {
      btn.textContent = `LOCKED (CLEAR S0${def.sector - 1})`;
      btn.disabled = true;
    }
    card.appendChild(btn);
    sectorMapGrid.appendChild(card);
  }
}

function getUnlockedStoryChapters() {
  return STORY_CHAPTER_DEFS.filter((ch) => Boolean(save.clearedSectors?.[String(ch.reqSector)]));
}

function getUnreadStoryCount() {
  return getUnlockedStoryChapters().filter((ch) => !save.readStory?.[ch.id]).length;
}

function refreshTitleUI() {
  ensureDailyMissions();
  titleBank.textContent = `$${save.bankedCash}`;
  if (titleCores) titleCores.textContent = `${save.relicCores || 0}◆`;
  setLabeledStrong(titleBestPill, 'BEST', `S${String(save.bestSector).padStart(2, '0')}`);
  setLabeledStrong(titleRankPill, 'RANK', getCareerRank(save.totalExtracts));
  setLabeledStrong(titleStreakPill, 'STREAK', String(save.streak || 0));

  // Update Lobby Operator Showcase Card + Level & XP bar + Male/Female Instant Switcher
  const activeOp = SUIT_DEFS.find((s) => s.id === save.equippedSuit) || SUIT_DEFS[0];
  const lvInfo = getOperatorLevelInfo(save.operatorXp?.[activeOp.id] || 0);
  if (lobbyOpPortrait) lobbyOpPortrait.src = `./assets/portrait_${activeOp.id}.png`;
  if (lobbyOpLevel) lobbyOpLevel.textContent = `LV.${lvInfo.level}`;
  if (lobbyOpName) lobbyOpName.textContent = `${activeOp.codename} • ${activeOp.gender}`;
  if (lobbyOpPerk) lobbyOpPerk.textContent = activeOp.perk;
  if (lobbyOpXpBar) lobbyOpXpBar.style.width = `${lvInfo.pct}%`;
  if (btnQuickMale) btnQuickMale.classList.toggle('active', activeOp.id === 'scavenger');
  if (btnQuickFemale) btnQuickFemale.classList.toggle('active', activeOp.id === 'medic');

  // Highlight Interactive Tutorial for brand-new players
  if (btnTutorialRun) {
    btnTutorialRun.textContent = save.tutorialDone ? 'TUTORIAL' : 'START TUTORIAL';
    btnTutorialRun.classList.toggle('dock-pulse', !save.tutorialDone);
  }

  // Rotating Daily Quests claimable badge & live tile summary
  const claimable = getClaimableMissionCount();
  if (missionBadge) {
    missionBadge.textContent = String(claimable);
    missionBadge.classList.toggle('hidden', claimable <= 0);
  }
  if (btnOpenMissions) {
    const sub = btnOpenMissions.querySelector('small');
    if (sub) {
      const activeQ = getActiveDailyQuests(save.missions);
      const doneQ = activeQ.filter((q) => (save.missions.progress?.[q.id] || 0) >= q.goal).length;
      sub.textContent =
        claimable > 0
          ? `${claimable} Reward${claimable > 1 ? 's' : ''} Ready to Claim!`
          : `${doneQ}/${activeQ.length} Daily Quests • +$${DAILY_SWEEP_BONUS.reward} Bonus`;
    }
  }

  // Story Archive unlocked count & unread badge
  const unlockedCount = getUnlockedStoryChapters().length;
  const unreadStory = getUnreadStoryCount();
  if (btnOpenStory) {
    const sub = btnOpenStory.querySelector('small');
    if (sub) sub.textContent = `Sector Files (${unlockedCount}/${STORY_CHAPTER_DEFS.length})`;
  }
  if (storyBadge) {
    storyBadge.textContent = String(unreadStory);
    storyBadge.classList.toggle('hidden', unreadStory <= 0);
  }

  const mid = loadMidRun();
  if (mid && mid.sector > 0) {
    btnResumeRun.classList.remove('hidden');
    btnResumeRun.textContent = `RESUME S${String(mid.sector).padStart(2, '0')} ($${mid.player?.bagValue || 0})`;
  } else {
    btnResumeRun.classList.add('hidden');
  }

  const today = getDailyDateKey();
  const dailyDone = save.dailyBest.dateKey === today && save.dailyBest.score > 0;
  btnDailyRun.textContent = dailyDone ? `DAILY ($${save.dailyBest.score})` : 'DAILY SHIFT';
  titleStats.textContent = `Extractions: ${save.totalExtracts} • Left Stick: Walk & Auto-Aim Light • Tap SNEAK • Hold RUN • Tap USE`;
  syncSettingsLabels();
}

const UPGRADE_ICON_MAP = {
  lens: { sheet: 'ico-fx', idx: 0 },
  boots: { sheet: 'ico-props', idx: 6 },
  exo: { sheet: 'ico-items', idx: 1 },
  decoys: { sheet: 'ico-props', idx: 11 },
  sonar: { sheet: 'ico-props', idx: 12 },
};

const CONSUMABLE_ICON_MAP = {
  flare: { sheet: 'ico-fx', idx: 0 },
  emp: { sheet: 'ico-props', idx: 13 },
  cell: { sheet: 'ico-items', idx: 4 },
  adrenaline: { sheet: 'ico-items', idx: 1 },
  sensor: { sheet: 'ico-props', idx: 12 },
  smoke: { sheet: 'ico-fx', idx: 5 },
};

function switchShopTab(tab) {
  shopActiveTab = tab;
  tabShopSuits.classList.toggle('active', tab === 'suits');
  tabShopUpgrades.classList.toggle('active', tab === 'upgrades');
  tabShopGear.classList.toggle('active', tab === 'gear');
  shopSuitsPane.classList.toggle('hidden', tab !== 'suits');
  shopUpgradesPane.classList.toggle('hidden', tab !== 'upgrades');
  shopGearPane.classList.toggle('hidden', tab !== 'gear');
}

function createStatBarEl(label, val) {
  const pct = Math.min(100, Math.max(15, (val / 5) * 100));
  const row = createEl('div', 'op-stat-row');
  const track = createEl('div', 'op-stat-track');
  const fill = createEl('div', 'op-stat-fill');
  fill.style.width = `${pct}%`;
  track.appendChild(fill);
  row.append(createEl('span', '', label), track);
  return row;
}

function computeRestockPlan() {
  const targets = ['flare', 'cell', 'emp'];
  const plan = [];
  let budget = save.bankedCash;
  for (const id of targets) {
    const def = CONSUMABLE_DEFS.find((c) => c.id === id);
    if (!def) continue;
    const count = save.inventory[id] || 0;
    if (count < def.maxCarry && budget >= def.cost) {
      plan.push(def);
      budget -= def.cost;
    }
  }
  const totalCost = plan.reduce((acc, d) => acc + d.cost, 0);
  const allFull = targets.every((id) => {
    const def = CONSUMABLE_DEFS.find((c) => c.id === id);
    return (save.inventory[id] || 0) >= (def ? def.maxCarry : 3);
  });
  return { plan, totalCost, allFull };
}

function renderShop(mode, initialTab = null) {
  shopMode = mode;
  if (initialTab) shopActiveTab = initialTab;
  hideAllOverlays();
  shopOverlay.classList.remove('hidden');
  setGameplayChromeVisible(false);
  audio.setAmbient(false);
  switchShopTab(shopActiveTab);

  shopBank.textContent = `$${save.bankedCash}`;
  if (shopCores) shopCores.textContent = `${save.relicCores || 0}◆`;
  btnShareExtract.classList.toggle('hidden', mode !== 'EXTRACTED' || !lastReport);

  if (mode === 'EXTRACTED') {
    const prevSec = lastReport ? lastReport.sector : currentSector - 1;
    shopHeadline.textContent = lastReport?.isDaily
      ? `DAILY SHIFT EXTRACTED (+$${lastReport.cash})`
      : prevSec === 0
        ? `TUTORIAL COMPLETE (+$${lastReport?.cash || 0})`
        : `SECTOR ${String(prevSec).padStart(2, '0')} EXTRACTED (+$${lastReport?.cash || 0})`;
    shopSubhead.textContent = 'ARMORY & OPERATORS';
    const extras = [];
    if (lastReport?.surplusBonus > 0) extras.push(`Surplus +$${lastReport.surplusBonus}`);
    if (lastReport?.contractBonus > 0) {
      extras.push(`${lastReport.contractName} +$${lastReport.contractBonus}`);
    }
    if (lastReport?.streakBonus > 0) extras.push(`Streak +$${lastReport.streakBonus}`);
    if (lastReport?.closeCallBonus > 0) extras.push(`Close Calls +$${lastReport.closeCallBonus}`);
    if (lastReport?.bossBounty > 0) extras.push(`Warden Bounty +$${lastReport.bossBounty}`);
    if (lastReport?.coresEarned > 0) extras.push(`+${lastReport.coresEarned}◆ Cores`);
    const bonusLine = extras.length > 0 ? ` (${extras.join(', ')})` : '';
    shopSummary.textContent = `Base $${lastReport?.baseBag || 0}${bonusLine} • Streak: ${save.streak || 0}. Spend Credits ($) or Relic Cores (◆) below.`;
    btnNextSector.textContent = `DESCEND TO SECTOR ${String(currentSector).padStart(2, '0')}`;
  } else {
    shopHeadline.textContent = 'ARMORY & STORE';
    shopSubhead.textContent = 'OPERATORS, UPGRADES & GEAR';
    shopSummary.textContent = 'Vex (Male) & Dr. Kira (Female) are FREE starters. Recruit specialists with Credits ($) or Relic Cores (◆).';
    btnNextSector.textContent = `PLAY SECTOR ${String(currentSector).padStart(2, '0')}`;
  }

  // Tab 1: 6 Playable Operators (Dual-Currency Recruit: Credits OR Relic Cores)
  suitGrid.replaceChildren();
  for (const def of SUIT_DEFS) {
    const owned = Boolean(save.ownedSuits?.[def.id]);
    const equipped = save.equippedSuit === def.id;
    const lvInfo = getOperatorLevelInfo(save.operatorXp?.[def.id] || 0);
    const isStarter = def.cost === 0;
    const card = createEl('div', `shop-op-card${equipped ? ' equipped' : ''}`);
    card.style.setProperty('--op-accent', def.accent || '#f59e0b');

    const opTop = createEl('div', 'shop-op-top');
    const portrait = createEl('img', 'op-portrait-lg');
    portrait.src = `./assets/portrait_${def.id}.png`;
    portrait.alt = def.name;
    const meta = createEl('div', 'shop-op-meta');
    const cardTop = createEl('div', 'op-card-top');
    const code = createEl('div', 'shop-op-code', `${def.codename} • ${def.gender}`);
    if (isStarter) code.appendChild(createEl('span', 'op-starter-tag', 'FREE'));
    cardTop.append(code, createEl('span', 'op-lv-pill', `LV.${lvInfo.level}`));
    const xpTrack = createEl('div', 'op-xp-track');
    const xpFill = createEl('div', 'op-xp-fill');
    xpFill.style.width = `${lvInfo.pct}%`;
    xpTrack.appendChild(xpFill);
    meta.append(cardTop, createEl('div', 'shop-op-name', def.name), createEl('span', 'op-perk-pill', def.perk), xpTrack);
    opTop.append(portrait, meta);

    const bars = createEl('div', 'op-stat-bars');
    bars.append(
      createStatBarEl('SPD', def.stats.speed),
      createStatBarEl('STLT', def.stats.stealth),
      createStatBarEl('SHLD', def.stats.shield),
      createStatBarEl('BAT', def.stats.battery)
    );
    card.append(opTop, bars, createEl('p', 'upgrade-desc', def.desc));
    if (equipped) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      btn.textContent = 'EQUIPPED ✓';
      btn.disabled = true;
      card.appendChild(btn);
    } else if (owned) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      btn.textContent = `EQUIP ${def.codename}`;
      btn.addEventListener('click', () => {
        audio.unlock();
        save.equippedSuit = def.id;
        writeSave(save);
        audio.playPickup(false);
        renderShop(mode);
      });
      card.appendChild(btn);
    } else {
      const row = document.createElement('div');
      row.className = 'op-dual-actions';

      const cashBtn = document.createElement('button');
      cashBtn.type = 'button';
      cashBtn.className = 'upgrade-btn';
      const cashShort = Math.max(0, def.cost - save.bankedCash);
      cashBtn.textContent = cashShort > 0 ? `NEED $${cashShort}` : `RECRUIT $${def.cost}`;
      cashBtn.disabled = cashShort > 0;
      cashBtn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseSuit(save, def.id, 'cash');
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`${def.codename} (${def.name}) recruited & equipped!`, 2.6);
        renderShop(mode);
      });

      const coreBtn = document.createElement('button');
      coreBtn.type = 'button';
      coreBtn.className = 'upgrade-btn btn-core';
      const coreNeed = def.coreCost || 4;
      const coreShort = Math.max(0, coreNeed - (save.relicCores || 0));
      coreBtn.textContent = coreShort > 0 ? `NEED ${coreShort}◆` : `UNLOCK ${coreNeed}◆`;
      coreBtn.disabled = coreShort > 0;
      coreBtn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseSuit(save, def.id, 'cores');
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`${def.codename} unlocked with ${coreNeed}◆ Relic Cores!`, 2.6);
        renderShop(mode);
      });

      row.appendChild(cashBtn);
      row.appendChild(coreBtn);
      card.appendChild(row);
    }
    suitGrid.appendChild(card);
  }

  // Tab 2: 5 Permanent Upgrades with Live Before -> After Stat Preview & Affordability Clarity
  upgradeGrid.replaceChildren();
  for (const def of UPGRADE_DEFS) {
    const lvl = save.upgrades[def.id] || 0;
    const cost = getUpgradeCost(def, lvl);
    const preview = getUpgradePreview(save, def);
    const ico = UPGRADE_ICON_MAP[def.id] || { sheet: 'ico-items', idx: 0 };
    const card = createEl('div', 'upgrade-card');
    const body = createEl('div');
    const headRow = createEl('div', 'upgrade-head-row');
    const icoSpan = createEl('span', `sprite-ico sprite-ico-sm ${ico.sheet}`);
    icoSpan.style.setProperty('--idx', String(ico.idx));
    const headBody = createEl('div', 'upgrade-head-body');
    const top = createEl('div', 'upgrade-top');
    top.append(createEl('span', 'upgrade-title', def.name), createEl('span', 'upgrade-lvl', `LVL ${lvl}/${def.maxLevel}`));
    const pips = createEl('div', 'level-pips');
    for (let i = 0; i < def.maxLevel; i++) {
      pips.appendChild(createEl('span', `level-pip${i < lvl ? ' filled' : ''}`));
    }
    headBody.append(top, pips);
    headRow.append(icoSpan, headBody);
    body.append(headRow, createEl('span', 'upgrade-preview-pill', preview), createEl('p', 'upgrade-desc', def.desc));
    card.appendChild(body);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upgrade-btn';
    if (cost === null) {
      btn.textContent = 'MAXED OUT ✓';
      btn.disabled = true;
    } else {
      const short = Math.max(0, cost - save.bankedCash);
      btn.textContent = short > 0 ? `NEED $${short} MORE ($${cost})` : `UPGRADE — $${cost}`;
      btn.disabled = short > 0;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseUpgrade(save, def.id);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`${def.name} upgraded to LVL ${res.newLevel}!`, 2.2);
        renderShop(mode);
      });
    }
    card.appendChild(btn);
    upgradeGrid.appendChild(card);
  }

  // Tab 3 Quick 1-Tap Restock Pack Header Button
  if (btnQuickRestock) {
    const restock = computeRestockPlan();
    if (restock.allFull) {
      btnQuickRestock.textContent = 'CORE GEAR FULL ✓';
      btnQuickRestock.disabled = true;
    } else if (restock.plan.length === 0) {
      btnQuickRestock.textContent = 'RESTOCK (NEED $80+)';
      btnQuickRestock.disabled = true;
    } else {
      btnQuickRestock.textContent = `1-TAP RESTOCK (${restock.plan.length}x) — $${restock.totalCost}`;
      btnQuickRestock.disabled = false;
    }
  }

  // Tab 3a: Discounted Supply Crate Bundles (Credits & Relic Cores)
  bundleGrid.replaceChildren();
  for (const b of BUNDLE_DEFS) {
    const isCoreCrate = (b.coreCost || 0) > 0;
    const card = createEl('div', 'upgrade-card bundle-card');
    const body = createEl('div');
    const headRow = createEl('div', 'upgrade-head-row');
    const icoSpan = createEl('span', 'sprite-ico sprite-ico-sm ico-items');
    icoSpan.style.setProperty('--idx', String(isCoreCrate ? 5 : 3));
    const headBody = createEl('div', 'upgrade-head-body');
    const top = createEl('div', 'upgrade-top');
    top.append(createEl('span', 'upgrade-title', b.name), createEl('span', 'bundle-save-badge', b.saveText));
    headBody.append(top, createEl('p', 'upgrade-desc', b.desc));
    headRow.append(icoSpan, headBody);
    body.appendChild(headRow);
    card.appendChild(body);
    const canFit = Object.entries(b.items).some(([id]) => {
      const cdef = CONSUMABLE_DEFS.find((c) => c.id === id);
      return (save.inventory[id] || 0) < (cdef ? cdef.maxCarry : 3);
    });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `upgrade-btn${isCoreCrate ? ' btn-core' : ''}`;
    if (!canFit) {
      btn.textContent = 'PACK STOCK FULL';
      btn.disabled = true;
    } else if (isCoreCrate) {
      const shortC = Math.max(0, b.coreCost - (save.relicCores || 0));
      btn.textContent = shortC > 0 ? `NEED ${shortC}◆ CORE` : `OPEN CRATE — ${b.coreCost}◆`;
      btn.disabled = shortC > 0;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseBundle(save, b.id);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Opened ${b.name}!`, 2.2);
        renderShop(mode);
      });
    } else {
      const short = Math.max(0, b.cost - save.bankedCash);
      btn.textContent = short > 0 ? `NEED $${short} MORE` : `BUY CRATE — $${b.cost}`;
      btn.disabled = short > 0;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseBundle(save, b.id);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Purchased ${b.name}!`, 2.2);
        renderShop(mode);
      });
    }
    card.appendChild(btn);
    bundleGrid.appendChild(card);
  }

  // Tab 3b: Single-Run Consumables (Buy + Sell 50% Refund)
  consumableGrid.replaceChildren();
  for (const def of CONSUMABLE_DEFS) {
    const count = save.inventory[def.id] || 0;
    const sellPrice = Math.round(def.cost * 0.5);
    const ico = CONSUMABLE_ICON_MAP[def.id] || { sheet: 'ico-items', idx: 0 };
    const card = createEl('div', 'upgrade-card');
    const body = createEl('div');
    const headRow = createEl('div', 'upgrade-head-row');
    const icoSpan = createEl('span', `sprite-ico sprite-ico-sm ${ico.sheet}`);
    icoSpan.style.setProperty('--idx', String(ico.idx));
    const headBody = createEl('div', 'upgrade-head-body');
    const top = createEl('div', 'upgrade-top');
    top.append(createEl('span', 'upgrade-title', def.name), createEl('span', 'upgrade-lvl', `${count}/${def.maxCarry}`));
    headBody.append(top, createEl('p', 'upgrade-desc', def.desc));
    headRow.append(icoSpan, headBody);
    body.appendChild(headRow);
    card.appendChild(body);
    const row = document.createElement('div');
    row.className = 'consumable-actions';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upgrade-btn';
    if (count >= def.maxCarry) {
      btn.textContent = 'STOCK FULL';
      btn.disabled = true;
    } else {
      const short = Math.max(0, def.cost - save.bankedCash);
      btn.textContent = short > 0 ? `NEED $${short}` : `BUY — $${def.cost}`;
      btn.disabled = short > 0;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseConsumable(save, def.id);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        renderShop(mode);
      });
    }
    row.appendChild(btn);

    if (count > 0) {
      const sellBtn = document.createElement('button');
      sellBtn.type = 'button';
      sellBtn.className = 'upgrade-btn btn-sell';
      sellBtn.textContent = `SELL +$${sellPrice}`;
      sellBtn.addEventListener('click', () => {
        audio.unlock();
        const res = trySellConsumable(save, def.id);
        if (!res.ok) return;
        writeSave(save);
        audio.playPickup(false);
        showToast(`Sold 1x ${def.name} for +$${res.refund}`, 1.8);
        renderShop(mode);
      });
      row.appendChild(sellBtn);
    }

    card.appendChild(row);
    consumableGrid.appendChild(card);
  }
}

function playTransition(cfg) {
  transSector.textContent = cfg.sector === 0 ? 'TRAINING BAY' : `SECTOR ${String(cfg.sector).padStart(2, '0')}`;
  transBiome.textContent = cfg.biome.name;
  transContract.textContent = `${cfg.contract.name} • QUOTA $${cfg.quota}`;
  const bKey = ['bunker', 'hospital', 'subway', 'reactor'].includes(cfg.biome?.id) ? cfg.biome.id : 'bunker';
  if (transBg) transBg.style.backgroundImage = `url('./assets/bg_${bKey}.png')`;
  transitionOverlay.classList.remove('hidden');
  transitionOverlay.style.animation = 'none';
  void transitionOverlay.offsetWidth;
  transitionOverlay.style.animation = '';
  if (transitionTimeout) clearTimeout(transitionTimeout);
  transitionTimeout = setTimeout(() => {
    transitionOverlay.classList.add('hidden');
  }, 900);
}

function renderCodex(activeTab = 'bestiary') {
  tabBestiary.classList.toggle('active', activeTab === 'bestiary');
  tabAchievements.classList.toggle('active', activeTab === 'achievements');
  bestiaryGrid.classList.toggle('hidden', activeTab !== 'bestiary');
  achievementsGrid.classList.toggle('hidden', activeTab !== 'achievements');

  const unlockedCount = ACHIEVEMENT_DEFS.filter((a) => save.achievements?.[a.id]).length;
  codexProgress.textContent = `${unlockedCount} / ${ACHIEVEMENT_DEFS.length} BADGES`;

  const monsterCatalog = [
    {
      id: 'stalker',
      name: 'THE STALKER',
      role: 'Acoustic Hunter (All Sectors)',
      tip: 'Blind but hears running steps, glass, doors & lift sirens. Tap BOLT to lure it away from your path.',
    },
    {
      id: 'watcher',
      name: 'THE WATCHER',
      role: 'Optic Sentinel (All Sectors)',
      tip: 'Scans corridors with violet gaze and jams flashlights. Tap LIGHT off or drop a Smoke Canister.',
    },
    {
      id: 'husk',
      name: 'THE HUSK',
      role: 'Photophobic Ambusher (Sector 02+)',
      tip: 'Freezes solid inside your flashlight cone or a Flare. Never turn your back without dropping a Flare.',
    },
    {
      id: 'lurker',
      name: 'THE LURKER',
      role: 'Camouflaged Pouncer (Sector 03+)',
      tip: 'Curls into a dark shell mimicking salvage. Shocks nearby operators then rushes on all fours. EMP stuns it.',
    },
    {
      id: 'warden',
      name: 'THE WARDEN (BOSS)',
      role: 'Apex Containment Juggernaut (Sector 04, 08+)',
      tip: 'Tracks both sound & light, smashes doors in 2 hits, and unleashes crimson roar shockwaves. Stun with EMP for 5.5s & extract for +$350 Bounty!',
    },
  ];

  bestiaryGrid.replaceChildren();
  for (const m of monsterCatalog) {
    const rec = save.bestiary?.[m.id] || { seen: 0, deaths: 0 };
    const card = createEl('div', 'codex-card');
    const thumb = createEl('img', 'codex-thumb');
    thumb.src = `./assets/jumpscare_${m.id}.png`;
    thumb.alt = m.name;
    const body = createEl('div', 'codex-body');
    body.append(
      createEl('div', 'codex-title', m.name),
      createEl('div', 'codex-meta', `${m.role} • SEEN ${rec.seen} • KIA ${rec.deaths}`),
      createEl('p', 'codex-desc', m.tip)
    );
    card.append(thumb, body);
    bestiaryGrid.appendChild(card);
  }

  achievementsGrid.replaceChildren();
  for (const a of ACHIEVEMENT_DEFS) {
    const unlocked = Boolean(save.achievements?.[a.id]);
    const card = createEl('div', `codex-card${unlocked ? ' unlocked' : ''}`);
    const body = createEl('div', 'codex-body');
    body.append(
      createEl('div', 'codex-title', a.name),
      createEl('div', 'codex-meta', unlocked ? 'UNLOCKED' : `LOCKED • REWARD +$${a.reward}`),
      createEl('p', 'codex-desc', a.desc)
    );
    card.appendChild(body);
    achievementsGrid.appendChild(card);
  }
}

function startSector(sectorNum, daily = false) {
  audio.unlock();
  audio.setAmbient(true);
  clearMidRun();
  currentSector = sectorNum;
  isDailyMode = daily;
  const rng = daily ? createRng(getDailySeed()) : Math.random;
  const cfg = getSectorConfig(currentSector, daily, rng);
  const stats = getPlayerStats(save);
  const map =
    currentSector === 0
      ? generateTutorialMap(cfg)
      : generateMap(cfg, rng);
  const startInv =
    currentSector === 0
      ? { ...save.inventory, flare: Math.max(1, save.inventory.flare || 0), emp: Math.max(1, save.inventory.emp || 0) }
      : save.inventory;
  runState = createRunState(map, cfg, stats, startInv, rng);
  runState.suitId = save.equippedSuit || 'scavenger';
  autosaveTimer = 0;
  renderer.camInit = false;
  touchState.aimHoldTimer = 0;
  touchState.lastManualAim = null;
  touchState.crouchToggle = false;
  touchState.sprintHold = false;
  hudPrevState = null;
  document.body.classList.remove('rig-crit');

  hideAllOverlays();
  setGameplayChromeVisible(true);
  syncSettingsLabels();
  pauseContractLine.textContent = `${cfg.sector === 0 ? 'TUTORIAL' : `S${String(cfg.sector).padStart(2, '0')}`} • ${cfg.contract.name}`;
  audio.playElevatorDescent();
  playTransition(cfg);

  if (currentSector !== 0) {
    const cTag = cfg.contract.id !== 'standard' ? ` • ${cfg.contract.name}` : '';
    showToast(
      `${cfg.isDaily ? 'DAILY SHIFT' : `SECTOR ${String(currentSector).padStart(2, '0')}`} (${cfg.biome.name}) — Quota $${cfg.quota}${cTag}`,
      3.4
    );
    if (cfg.isBossSector) {
      showRadioCallout('HQ: CRITICAL — APEX WARDEN DETECTED ON THIS FLOOR!', 4.8, 'vo_boss');
    } else {
      showRadioCallout('HQ: OPERATOR DEPLOYED — MEET SALVAGE QUOTA & STAY QUIET.', 4.0, 'vo_deploy');
    }
  }
  audio.setLobbyMusic(false);
}

function resumeSavedShift() {
  const snap = loadMidRun();
  if (!snap) return;
  audio.unlock();
  audio.setAmbient(true);
  currentSector = snap.sector || 1;
  isDailyMode = Boolean(snap.isDaily);
  const cfg = getSectorConfig(currentSector, isDailyMode);
  if (snap.contractId && SHIFT_CONTRACTS[snap.contractId]) {
    cfg.contract = SHIFT_CONTRACTS[snap.contractId];
  }
  const stats = getPlayerStats(save);
  runState = hydrateRunState(snap, stats, cfg, save.inventory, Math.random);
  runState.suitId = save.equippedSuit || snap.suitId || 'scavenger';
  autosaveTimer = 0;
  renderer.camInit = false;
  touchState.aimHoldTimer = 0;
  touchState.lastManualAim = null;
  touchState.crouchToggle = false;
  touchState.sprintHold = false;
  hudPrevState = null;
  document.body.classList.remove('rig-crit');

  hideAllOverlays();
  setGameplayChromeVisible(true);
  syncSettingsLabels();
  pauseContractLine.textContent = `${cfg.sector === 0 ? 'TUTORIAL' : `S${String(cfg.sector).padStart(2, '0')}`} • ${cfg.contract.name}`;
  showToast(`Resumed Sector ${String(currentSector).padStart(2, '0')} ($${runState.player.bagValue})`, 3.0);
}

function showDeathScreen() {
  audio.setAmbient(false);
  setGameplayChromeVisible(false);

  deathBank.textContent = `$${save.bankedCash}`;
  deathSector.textContent = String(currentSector).padStart(2, '0');
  deathLost.textContent = `$${runState ? runState.player.bagValue : 0}`;
  deathCloseCalls.textContent = String(runState ? runState.closeCalls : 0);
  deathReason.textContent =
    (runState && runState.deathReason) ||
    'Killed in the dark. All unextracted bag loot was lost.';
  deathOverlay.classList.remove('hidden');
}

async function shareReportCard(report) {
  if (!report) return;
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#05070b';
  ctx.fillRect(0, 0, 640, 360);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 640; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 360);
    ctx.stroke();
  }
  for (let y = 0; y < 360; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(640, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.fillRect(14, 14, 612, 16);
  ctx.strokeStyle = report.status === 'EXTRACTED' ? '#22c55e' : '#ef4444';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(14, 14, 612, 332);

  ctx.fillStyle = '#f59e0b';
  ctx.font = '900 28px Consolas, monospace';
  ctx.fillText('BLACKOUT SHIFT', 34, 64);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 13px Consolas, monospace';
  ctx.fillText(
    `${report.isDaily ? `DAILY SHIFT (${getDailyDateKey()})` : `SECTOR ${String(report.sector).padStart(2, '0')}`}  //  ${report.biome}`,
    34,
    88
  );

  ctx.fillStyle = report.status === 'EXTRACTED' ? '#4ade80' : '#f87171';
  ctx.font = '900 36px Consolas, monospace';
  ctx.fillText(report.status === 'EXTRACTED' ? 'STATUS: EXTRACTED' : 'STATUS: KIA IN DARK', 34, 152);

  ctx.fillStyle = '#e5e7eb';
  ctx.font = '700 20px Consolas, monospace';
  ctx.fillText(
    report.status === 'EXTRACTED'
      ? `LOOT EXTRACTED: $${report.cash}`
      : `UNEXTRACTED LOST: $${report.cash}`,
    34,
    210
  );
  ctx.fillText(`CLOSE CALLS: ${report.closeCalls}`, 34, 244);

  ctx.fillStyle = '#64748b';
  ctx.font = '700 12px Consolas, monospace';
  ctx.fillText(`FLASHLIGHT STEALTH-HORROR EXTRACTION  •  ${getDailyDateKey()}`, 34, 320);

  c.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], 'blackout-shift-report.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: 'BLACKOUT SHIFT Report',
          text: `${report.status} in ${report.biome} ($${report.cash})!`,
          files: [file],
        });
        return;
      } catch {
        // Fallback to download
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'blackout-shift-report.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Saved Shift Report Card PNG!');
  });
}

function getShortContextLabel(prompt) {
  if (!prompt) return 'USE';
  switch (prompt.kind) {
    case 'loot':
      return 'GRAB';
    case 'keycard':
      return 'CARD';
    case 'trap':
      return 'DISARM';
    case 'terminal':
      return 'HACK';
    case 'unlock_door_keycard':
      return 'UNLOCK';
    case 'battery':
      return 'CELL';
    case 'enter_locker':
      return 'HIDE';
    case 'exit_locker':
      return 'EXIT';
    case 'door':
      return prompt.target.open ? 'CLOSE' : 'OPEN';
    case 'locked_door':
      return 'LOCKED';
    case 'breaker':
      return 'FLIP';
    case 'call_lift':
      return 'LIFT';
    case 'quota_locked':
      return 'QUOTA';
    default:
      return 'USE';
  }
}

let hudPrevState = null;
const HUD_PULSE_CLASSES = [
  'hud-pulse-up',
  'hud-pulse-down',
  'hud-card-up',
  'hud-card-down',
  'hud-card-milestone',
  'hud-bar-up',
  'hud-bar-down',
];
const hudPulseTimers = new WeakMap();

function triggerHudPulse(el, cls) {
  if (!el) return;
  const prevTimer = hudPulseTimers.get(el);
  if (prevTimer) clearTimeout(prevTimer);
  el.classList.remove(...HUD_PULSE_CLASSES);
  // Force clean animation restart only when a discrete stat change occurs
  void el.offsetWidth;
  el.classList.add(cls);
  const cleanup = () => {
    el.classList.remove(cls);
    hudPulseTimers.delete(el);
  };
  el.addEventListener('animationend', cleanup, { once: true });
  hudPulseTimers.set(el, setTimeout(cleanup, 900));
}

function applyHudPulseEvents(events) {
  for (const ev of events) {
    const isUp = ev.dir === 'up';
    if (ev.key === 'bag') {
      triggerHudPulse(hudBag, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      triggerHudPulse(hudQuotaBar, isUp ? 'hud-bar-up' : 'hud-bar-down');
      triggerHudPulse(quotaPill, isUp ? 'hud-card-up' : 'hud-card-down');
    } else if (ev.key === 'quota') {
      triggerHudPulse(quotaPill, ev.dir === 'milestone' ? 'hud-card-milestone' : 'hud-card-down');
    } else if (ev.key === 'decoys') {
      triggerHudPulse(hudDecoys, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      triggerHudPulse(quotaPill, isUp ? 'hud-card-up' : 'hud-card-down');
    } else if (ev.key === 'weight') {
      triggerHudPulse(hudWeight, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
    } else if (ev.key === 'rig') {
      triggerHudPulse(hudRigState, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      triggerHudPulse(statusCard, isUp ? 'hud-card-up' : 'hud-card-down');
    } else if (ev.key === 'battery') {
      triggerHudPulse(hudBatteryPct, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      triggerHudPulse(hudBatteryBar, isUp ? 'hud-bar-up' : 'hud-bar-down');
      triggerHudPulse(statusCard, isUp ? 'hud-card-up' : 'hud-card-down');
    } else if (ev.key === 'stamina') {
      triggerHudPulse(hudStaminaBar, isUp ? 'hud-bar-up' : 'hud-bar-down');
      triggerHudPulse(hudNoiseState, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
    } else if (ev.key === 'beamMode') {
      triggerHudPulse(btnBeamMode, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
    } else if (ev.key.startsWith('consumable:')) {
      const itemKey = ev.key.slice('consumable:'.length);
      const slotEl = document.querySelector(`.q-slot[data-use="${itemKey}"]`);
      const countEl = slotEl?.querySelector('span:last-child');
      triggerHudPulse(countEl || slotEl, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      if (slotEl) triggerHudPulse(slotEl, isUp ? 'hud-card-up' : 'hud-card-down');
    }
  }
}

function updateHUD() {
  if (!runState) return;
  const p = runState.player;
  const cfg = runState.sectorConfig;
  const qRect = quotaPill.getBoundingClientRect();
  if (qRect.bottom > 0) renderer.hudSafeTop = Math.ceil(qRect.bottom + 10);

  const secTag = cfg.isDaily ? 'DAILY' : `S${String(cfg.sector).padStart(2, '0')}`;
  hudSectorChip.textContent = `${secTag} • ${cfg.biome.name.split(' ')[0]}`;
  hudBag.textContent = `$${p.bagValue}`;
  hudQuota.textContent = `$${cfg.quota}`;
  const quotaPct = Math.min(100, Math.round((p.bagValue / Math.max(1, cfg.quota)) * 100));
  hudQuotaBar.style.width = `${quotaPct}%`;
  quotaPill.classList.toggle('quota-met', p.bagValue >= cfg.quota);

  const wLabel = p.carryWeight >= 0.36 ? 'HEAVY' : p.carryWeight >= 0.14 ? 'MEDIUM' : 'LIGHT';
  hudWeight.textContent = `${wLabel} LOAD`;
  hudWeight.classList.toggle('heavy', p.carryWeight >= 0.25);
  hudDecoys.textContent = String(p.decoys);

  const batPct = Math.round(p.battery);
  hudBatteryPct.textContent = p.flashlightOn ? `${batPct}%` : `${batPct}% OFF`;
  hudBatteryBar.style.width = `${batPct}%`;
  hudBatteryBar.classList.toggle('low', batPct <= 22);

  const bm = p.beamMode || 'normal';
  btnBeamMode.textContent = bm === 'high' ? 'HIGH' : bm === 'stealth' ? 'STLT' : 'STD';
  btnBeamMode.classList.toggle('high', bm === 'high');
  btnBeamMode.classList.toggle('stealth', bm === 'stealth');

  const stamPct = Math.round((p.stamina / p.maxStamina) * 100);
  hudStaminaBar.style.width = `${stamPct}%`;
  hudStaminaBar.classList.toggle('low', Boolean(p.sneakExhausted) || stamPct <= 22);
  hudNoiseState.textContent = p.adrenalineTimer > 0 ? 'ADREN' : p.sneakExhausted ? 'WINDED' : p.noiseLevel;

  const hp = p.hp ?? 2;
  const maxHp = p.maxHp ?? 2;
  if (hudRigState) {
    hudRigState.textContent = hp > 1 ? `RIG ${hp}/${maxHp}` : 'RIG CRIT';
    hudRigState.classList.toggle('crit', hp <= 1);
  }
  document.body.classList.toggle('rig-crit', hp <= 1);

  const nm = p.noiseMeter || 0;
  noiseEqBars.forEach((bar, idx) => {
    const threshold = (idx + 1) * 0.18;
    const h = nm > threshold ? 4 + Math.min(6, Math.round((nm - threshold + 0.25) * 9)) : 2.5;
    bar.style.height = `${h}px`;
    bar.style.backgroundColor = nm > 0.65 ? '#ef4444' : nm > 0.3 ? '#f59e0b' : '#38bdf8';
  });

  // Update Quick Pack Counts
  qFlare.textContent = String(p.inventory.flare || 0);
  qEmp.textContent = String(p.inventory.emp || 0);
  qCell.textContent = String(p.inventory.cell || 0);
  qAdren.textContent = String(p.inventory.adrenaline || 0);
  qSensor.textContent = String(p.inventory.sensor || 0);
  qSmoke.textContent = String(p.inventory.smoke || 0);
  document.querySelectorAll('.q-slot[data-use]').forEach((el) => {
    const k = el.getAttribute('data-use');
    el.classList.toggle('empty', (p.inventory[k] || 0) <= 0);
  });

  // Smooth directional pulse animations when any HUD stat drops or increases
  const hudDiff = computeHudStatChanges(hudPrevState, p, cfg);
  hudPrevState = hudDiff.nextState;
  if (hudDiff.events.length > 0) {
    applyHudPulseEvents(hudDiff.events);
  }

  // Update Touch Action Cluster Buttons
  touchBoltVal.textContent = String(p.decoys);
  touchLightVal.textContent = p.flashlightOn ? 'ON' : 'OFF';
  btnTouchLight.classList.toggle('active', p.flashlightOn);
  if (btnTouchCrouch) {
    const tired = Boolean(p.sneakExhausted);
    btnTouchCrouch.classList.toggle('active', Boolean(p.crouching));
    btnTouchCrouch.classList.toggle('exhausted', tired);
    if (touchCrouchVal) touchCrouchVal.textContent = tired ? 'TIRED' : p.crouching ? 'ON' : 'OFF';
  }
  if (btnTouchSprint) {
    btnTouchSprint.classList.toggle('active', touchState.sprintHold);
  }
  joyMove.classList.toggle('mode-sneak', Boolean(p.crouching));
  joyMove.classList.toggle('mode-run', touchState.sprintHold);
  if (joyAimCone) {
    const aimDeg = (p.aimAngle * 180) / Math.PI + 90;
    joyAimCone.style.transform = `rotate(${aimDeg.toFixed(1)}deg)`;
    joyAimCone.style.opacity = p.flashlightOn ? '0.82' : '0.18';
  }
  joyMoveMode.textContent = touchState.sprintHold
    ? 'RUN'
    : p.crouching
      ? 'SNEAK'
      : 'WALK';
  touchSonarVal.textContent = p.sonarCooldown > 0.05 ? `${Math.ceil(p.sonarCooldown)}s` : 'RDY';
  touchUseLabel.textContent = getShortContextLabel(runState.prompt);
  const promptKind = runState.prompt?.kind;
  const isBlockedPrompt = promptKind === 'quota_locked' || promptKind === 'locked_door';
  btnTouchUse.classList.toggle('active', Boolean(runState.prompt) && !isBlockedPrompt);
  btnTouchUse.classList.toggle('blocked', isBlockedPrompt);

  if (runState.tutorialObj && runState.map.isTutorial) {
    const obj = runState.tutorialObj;
    coachBar.classList.remove('hidden');
    coachTitle.textContent = obj.title;
    coachSub.textContent = obj.sub;
    if (coachDots.dataset.step !== String(obj.step)) {
      coachDots.replaceChildren();
      for (let i = 1; i <= obj.total; i++) {
        const cls = i < obj.step ? 'done' : i === obj.step ? 'active' : '';
        coachDots.appendChild(createEl('span', `coach-dot${cls ? ` ${cls}` : ''}`));
      }
      coachDots.dataset.step = String(obj.step);
    }
    clearCoachHighlights();
    const mapCtrl = {
      move: joyMove,
      use: btnTouchUse,
      crouch: btnTouchCrouch,
      bolt: btnTouchDecoy,
      pack: btnPackToggle,
    };
    const targetEl = mapCtrl[obj.control];
    if (targetEl && touchEnabled && !runState.paused) {
      targetEl.classList.add('coach-highlight');
    }
  } else {
    coachBar.classList.add('hidden');
    clearCoachHighlights();
  }

  if (runState.extraction.active) {
    extractBanner.classList.remove('hidden');
    const stg = runState.extraction.stage;
    const tStr = runState.extraction.timer.toFixed(1);
    extractText.textContent =
      runState.extraction.timer <= 0 || stg === 'OPEN'
        ? 'ELEVATOR OPEN — STEP INSIDE LIFT BAY!'
        : stg === 'FINAL_HOLD'
          ? `FINAL HOLD: ${tStr}s — BRACE FOR CONTACT!`
          : stg === 'APPROACHING'
            ? `LIFT APPROACHING: ${tStr}s — HOLD BAY!`
            : `LIFT INBOUND: ${tStr}s — HOLD BAY!`;
  } else {
    extractBanner.classList.add('hidden');
  }

  const bs = runState.bossStatus;
  if (bossBanner && bs && bs.present && !runState.extraction.active) {
    bossBanner.classList.remove('hidden');
    bossBanner.classList.toggle('stunned', Boolean(bs.stunned));
    bossStatusText.textContent = bs.stunned
      ? `STUNNED ${bs.stunTimer.toFixed(1)}s`
      : bs.chasing
        ? 'PURSUING!'
        : bs.dist < 260
          ? 'NEARBY'
          : 'PATROLLING';
  } else if (bossBanner) {
    bossBanner.classList.add('hidden');
  }

  hidingBanner.classList.toggle('hidden', !p.hidingLocker);
}

function recordSeenBestiary() {
  if (!runState || !runState.seenTypes) return;
  for (const t of runState.seenTypes) {
    if (save.bestiary[t]) {
      save.bestiary[t].seen = (save.bestiary[t].seen || 0) + 1;
    }
  }
}

function evaluateAchievements(earned, prevSector) {
  const newlyUnlocked = [];
  const checks = {
    first_extract: save.totalExtracts >= 1,
    ghost_shift: prevSector > 0 && runState.stalkerAlerts === 0,
    vault_breaker: Boolean(runState.player.usedVault),
    close_shave: (runState.closeCalls || 0) >= 3,
    trap_master: (save.stats.trapsDisarmed || 0) >= 3,
    deep_diver: currentSector >= 6 || save.bestSector >= 6,
    rich_haul: runState.player.bagValue >= 420 || earned >= 420,
    daily_survivor: isDailyMode || Boolean(save.dailyBest?.extracted),
    husk_tamer: prevSector >= 2,
    streak_3: (save.bestStreak || 0) >= 3,
    cctv_hacker: (save.stats.terminalsHacked || 0) >= 2,
    keycard_pro: Boolean(runState.player.usedKeycardVault),
  };
  for (const a of ACHIEVEMENT_DEFS) {
    if (!save.achievements[a.id] && checks[a.id]) {
      save.achievements[a.id] = true;
      save.bankedCash += a.reward;
      newlyUnlocked.push(`${a.name} (+$${a.reward})`);
    }
  }
  if (newlyUnlocked.length > 0) {
    showToast(`BADGE UNLOCKED: ${newlyUnlocked[0]}`, 4.0);
  }
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev.type === 'click') audio.playClick(ev.on);
    else if (ev.type === 'footstep') {
      audio.playFootstep(ev.intensity, {
        biomeId: ev.biomeId,
        stance: ev.stance,
        wet: ev.wet,
      });
    } else if (ev.type === 'monster_step') {
      audio.playMonsterStep(ev.monsterType, ev.pan, ev.distFactor, ev.occluded, ev.chasing);
    } else if (ev.type === 'monster_growl') {
      audio.playMonsterGrowl(ev.monsterType, ev.pan, ev.distFactor, ev.occluded, ev.mood);
    }
    else if (ev.type === 'glass_crunch') {
      audio.playGlassCrunch(ev.pan, ev.distFactor);
      markWorldObjectDiscovered('steam_vent_glass');
    }
    else if (ev.type === 'water_splash') audio.playSplash(ev.pan, ev.distFactor);
    else if (ev.type === 'door') audio.playDoor(ev.open, ev.slam, ev.pan, ev.distFactor);
    else if (ev.type === 'door_bang') audio.playDoorBang(ev.pan, ev.distFactor, ev.occluded);
    else if (ev.type === 'breaker') {
      audio.playBreaker();
      if (currentSector > 0) advanceMissions({ vaults: 1 });
    }
    else if (ev.type === 'emp') {
      audio.playEmp();
      if (runState) renderer.addFloatingText(runState.player.x, runState.player.y, 'EMP BLAST!', '#38bdf8');
    }
    else if (ev.type === 'flare') {
      audio.playFlare();
      if (runState) renderer.addFloatingText(runState.player.x, runState.player.y, 'FLARE LIT', '#fb923c');
    }
    else if (ev.type === 'cctv_hack') {
      audio.playCctvHack();
      markWorldObjectDiscovered('cctv_terminal');
      if (runState) renderer.addFloatingText(runState.player.x, runState.player.y, 'CCTV HACKED!', '#38bdf8');
      if (currentSector > 0) advanceMissions({ tech: 1 });
    }
    else if (ev.type === 'trap_snap') {
      audio.playTrapSnap(ev.pan, ev.distFactor);
      markWorldObjectDiscovered('shock_trap');
      vibrate(35);
    } else if (ev.type === 'trap_disarm') {
      audio.playTrapDisarm();
      markWorldObjectDiscovered('shock_trap');
      vibrate(15);
      if (runState) renderer.addFloatingText(runState.player.x, runState.player.y, `+$${runState.stats?.trapScrapBonus || 45} SCRAP`, '#4ade80');
      if (currentSector > 0) advanceMissions({ tech: 1 });
    } else if (ev.type === 'smoke_hiss') {
      audio.playSmokeHiss();
      if (runState) renderer.addFloatingText(runState.player.x, runState.player.y, 'SMOKE SCREEN', '#cbd5e1');
    }
    else if (ev.type === 'sensor_ping') audio.playSensorPing(ev.pan, ev.distFactor);
    else if (ev.type === 'lurker_growl') audio.playLurkerGrowl(ev.pan, ev.distFactor, ev.occluded);
    else if (ev.type === 'keycard_beep') {
      audio.playKeycardBeep();
      markWorldObjectDiscovered('keycard_vault');
      if (runState) renderer.addFloatingText(runState.player.x, runState.player.y, 'KEYCARD!', '#fbbf24');
      if (ev.vaultUnlock && currentSector > 0) advanceMissions({ vaults: 1 });
    }
    else if (ev.type === 'beam_mode') audio.playBeamMode(ev.mode);
    else if (ev.type === 'watcher_static') audio.playWatcherStatic(ev.intensity);
    else if (ev.type === 'husk_scrape') audio.playHuskScrape(ev.pan, ev.distFactor);
    else if (ev.type === 'lift_rumble') audio.playLiftRumble(ev.intensity);
    else if (ev.type === 'locker_breath') audio.playLockerBreath();
    else if (ev.type === 'heartbeat') {
      audio.playHeartbeat(ev.intensity);
      if (ev.intensity > 0.65) vibrate(25);
    } else if (ev.type === 'pickup') {
      if (ev.itemKind === 'tutorial') {
        audio.playPickup('tutorial');
        vibrate(18);
      } else if (ev.isBattery || ev.itemKind === 'battery') {
        audio.playPickup('battery');
        vibrate(20);
      } else if (ev.rarity) {
        audio.playLootPickup({
          rarity: ev.rarity,
          combo: ev.combo || 0,
          quotaMet: Boolean(ev.quotaMet),
        });
        const rarityHaptics = {
          common: 16,
          uncommon: 22,
          rare: [22, 28, 28],
          epic: [28, 34, 42],
          legendary: [34, 38, 52, 34, 68],
        };
        vibrate(rarityHaptics[ev.rarity] || 20);
      } else {
        audio.playPickup(ev.itemKind || 'gear');
        vibrate(20);
      }
      if (runState && ev.itemKind !== 'tutorial') {
        renderer.addFloatingText(
          runState.player.x,
          runState.player.y,
          ev.isBattery || ev.itemKind === 'battery'
            ? '+55% CELL'
            : ev.itemKind === 'adrenaline'
              ? 'ADRENALINE!'
              : ev.value
                ? `+$${ev.value}`
                : 'LOOT +$',
          ev.isBattery || ev.itemKind === 'battery'
            ? '#4ade80'
            : ev.itemKind === 'adrenaline'
              ? '#38bdf8'
              : ev.color || '#fbbf24'
        );
      }
      if (currentSector > 0) {
        if (ev.rarity) {
          const isHighValue =
            ev.rarity === 'rare' || ev.rarity === 'epic' || ev.rarity === 'legendary';
          advanceMissions({ loot: 1, rareLoot: isHighValue ? 1 : 0 });
        } else if (ev.source === 'field' && (ev.isBattery || ev.itemKind === 'battery')) {
          advanceMissions({ batteries: 1 });
        }
      }
    } else if (ev.type === 'loot_channel') {
      audio.playLootChannelStart(ev.rarity);
      vibrate(12);
    } else if (ev.type === 'loot_drop') {
      audio.playLootDrop(ev.rarity);
      vibrate(18);
    } else if (ev.type === 'locker') {
      audio.playLocker(ev.enter);
      vibrate(15);
      if (ev.enter && currentSector > 0) advanceMissions({ lockerHides: 1 });
    } else if (ev.type === 'decoy_thrown') {
      if (currentSector > 0) advanceMissions({ decoysThrown: 1 });
    } else if (ev.type === 'close_call') {
      if (currentSector > 0) advanceMissions({ closeCalls: 1 });
    } else if (ev.type === 'decoy_impact') {
      audio.playDecoyImpact(ev.pan, ev.distFactor);
    } else if (ev.type === 'sonar') {
      audio.playSonar();
      vibrate(30);
      if (currentSector > 0) advanceMissions({ sonarUses: 1 });
    } else if (ev.type === 'alarm') {
      audio.playAlarm();
      vibrate([40, 60, 40]);
    } else if (ev.type === 'monster_alert') {
      audio.playMonsterAlert(ev.pan, ev.distFactor, ev.occluded, ev.monster?.type || ev.monsterType || 'stalker');
      vibrate(45);
    } else if (ev.type === 'warden_roar') {
      audio.playWardenRoar(ev.pan, ev.distFactor, ev.occluded);
      vibrate([60, 40, 80]);
    } else if (ev.type === 'env_event') {
      if (ev.kind === 'steam_surge') {
        audio.playSmokeHiss();
        markWorldObjectDiscovered('steam_vent_glass');
      }
      else if (ev.kind === 'machinery_clank') audio.playDoorBang(ev.pan || 0, ev.distFactor ?? 0.55, Boolean(ev.occluded));
      else if (ev.kind === 'breaker_interference') audio.playWatcherStatic(0.55);
      else if (ev.kind === 'power_flicker' || ev.kind === 'emergency_lights') audio.playClick(ev.kind === 'emergency_lights');
      if (ev.label) showToast(ev.label, 3.2);
    } else if (ev.type === 'radio') {
      const txt = ev.callout || '';
      const voKey = /LIFT/i.test(txt)
        ? 'vo_lift'
        : /SHIELD/i.test(txt)
          ? 'vo_shield'
          : /VAULT/i.test(txt)
            ? 'vo_vault'
            : /WARDEN/i.test(txt)
              ? 'vo_boss'
              : null;
      showRadioCallout(txt, 4.2, voKey);
    } else if (ev.type === 'consume_item') {
      save.inventory[ev.id] = Math.max(0, (save.inventory[ev.id] || 0) - 1);
      writeSave(save);
    } else if (ev.type === 'toast') {
      showToast(ev.text);
      if (runState && /\$(\d+)/.test(ev.text)) {
        const m = ev.text.match(/\+?\$(\d+)/);
        if (m) renderer.addFloatingText(runState.player.x, runState.player.y - 10, `+$${m[1]}`, '#fbbf24');
      } else if (runState && /RIG SHIELD/i.test(ev.text)) {
        renderer.addFloatingText(runState.player.x, runState.player.y - 10, 'SHIELD HIT!', '#f43f5e');
      }
    } else if (ev.type === 'sneak_exhausted') {
      touchState.crouchToggle = false;
      audio.playLockerBreath();
      vibrate([25, 35, 25]);
      showToast('Out of stamina! Stand or pause in shadows to catch your breath.', 2.2);
    } else if (ev.type === 'dying') {
      audio.playDeath();
      vibrate([120, 40, 180]);
    } else if (ev.type === 'extracted') {
      audio.playExtractSuccess();
      setTimeout(() => audio.playVoiceover('vo_extract'), 450);
      audio.setLobbyMusic(true);
      vibrate([40, 40, 90]);
      clearMidRun();
      const prevSector = currentSector;
      const cfg = runState.sectorConfig;
      const rewards = calculateExtractionRewards({
        baseBag: runState.player.bagValue,
        sectorConfig: cfg,
        stalkerAlerts: runState.stalkerAlerts || 0,
        closeCalls: runState.closeCalls || 0,
        usedVault: Boolean(runState.player.usedVault),
        hp: runState.player.hp ?? 2,
        maxHp: runState.player.maxHp ?? 2,
        prevStreak: save.streak || 0,
      });
      const {
        baseBag,
        surplus,
        surplusBonus,
        contractBonus,
        contractName,
        streakBonus,
        closeCallBonus,
        bossBounty,
        totalCash: earned,
        earnedStars,
        coresEarned,
        xpGain,
      } = rewards;
      if (prevSector > 0) {
        save.streak = rewards.newStreak;
        save.bestStreak = Math.max(save.bestStreak || 0, save.streak);
        const prevStars = save.sectorStars?.[String(prevSector)] || 0;
        if (!save.sectorStars) save.sectorStars = {};
        save.sectorStars[String(prevSector)] = Math.max(prevStars, earnedStars);

        // Unlock matching Sector Story Chapter on first clear!
        if (!save.clearedSectors) save.clearedSectors = {};
        const wasCleared = Boolean(save.clearedSectors[String(prevSector)]);
        save.clearedSectors[String(prevSector)] = true;
        if (!wasCleared) {
          const unlockedCh = STORY_CHAPTER_DEFS.find((c) => c.reqSector === prevSector);
          if (unlockedCh) {
            showToast(`NEW STORY FILE UNLOCKED: ${unlockedCh.code} — ${unlockedCh.title}!`, 4.6);
          }
        }
      }
      save.relicCores = (save.relicCores || 0) + coresEarned;

      const suitKey = runState.suitId || save.equippedSuit || 'scavenger';
      if (!save.operatorXp) save.operatorXp = {};
      const oldLv = getOperatorLevelInfo(save.operatorXp[suitKey] || 0).level;
      save.operatorXp[suitKey] = (save.operatorXp[suitKey] || 0) + xpGain;
      const newLv = getOperatorLevelInfo(save.operatorXp[suitKey]).level;
      if (newLv > oldLv) {
        showToast(`OPERATOR LEVEL UP! LV.${newLv} (+Speed, Stealth & Battery)`, 4.2);
      }

      lastReport = {
        status: 'EXTRACTED',
        sector: prevSector,
        biome: cfg.biome.name,
        contractName,
        baseBag,
        surplusBonus,
        contractBonus,
        streakBonus,
        closeCallBonus,
        bossBounty,
        coresEarned,
        earnedStars,
        xpGain,
        isDaily: isDailyMode,
        cash: earned,
        closeCalls: runState.closeCalls,
      };
      save.bankedCash += earned;
      save.totalExtracts += 1;
      save.stats.trapsDisarmed = (save.stats.trapsDisarmed || 0) + (runState.player.disarmCount || 0);
      save.stats.terminalsHacked = (save.stats.terminalsHacked || 0) + (runState.player.hackCount || 0);
      if (runState.player.usedVault) {
        save.stats.vaultsOpened = (save.stats.vaultsOpened || 0) + 1;
        markWorldObjectDiscovered('keycard_vault');
      }
      save.stats.closeCalls = (save.stats.closeCalls || 0) + (runState.closeCalls || 0);
      if (prevSector > 0) {
        advanceMissions({
          extracts: 1,
          bagValue: baseBag,
          ghostExtracts: runState.stalkerAlerts === 0 ? 1 : 0,
          flawlessExtracts: (runState.player.hp ?? 2) >= (runState.player.maxHp ?? 2) ? 1 : 0,
          overQuotaExtracts: surplus >= 100 ? 1 : 0,
          dailyExtracts: isDailyMode ? 1 : 0,
        });
      }
      recordSeenBestiary();

      if (prevSector === 0) {
        save.tutorialDone = true;
        markWorldObjectDiscovered('cctv_terminal');
        markWorldObjectDiscovered('steam_vent_glass');
        currentSector = 1;
      } else if (isDailyMode) {
        const today = getDailyDateKey();
        if (save.dailyBest.dateKey !== today || earned > save.dailyBest.score) {
          save.dailyBest = { dateKey: today, score: earned, extracted: true };
        }
        currentSector = 1;
        isDailyMode = false;
      } else {
        currentSector += 1;
        if (currentSector > save.bestSector) save.bestSector = currentSector;
      }
      evaluateAchievements(earned, prevSector);
      writeSave(save);
      renderShop('EXTRACTED');
    } else if (ev.type === 'dead') {
      clearMidRun();
      save.streak = 0;
      ensureDailyMissions();
      recordSeenBestiary();
      const killerType = runState.killer?.type || 'stalker';
      if (save.bestiary[killerType]) {
        save.bestiary[killerType].deaths = (save.bestiary[killerType].deaths || 0) + 1;
      }
      writeSave(save);
      lastReport = {
        status: 'KIA',
        sector: currentSector,
        biome: runState.sectorConfig.biome.name,
        isDaily: isDailyMode,
        cash: runState.player.bagValue,
        closeCalls: runState.closeCalls,
      };
      showDeathScreen();
    }
  }
}

function tick(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
  lastTs = now;

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) toastEl.classList.add('hidden');
  }
  if (radioTimer > 0) {
    radioTimer -= dt;
    if (radioTimer <= 0 && radioComms) radioComms.classList.add('hidden');
  }

  if (runState && (runState.phase === 'PLAYING' || runState.phase === 'DYING')) {
    if (!runState.paused && runState.phase === 'PLAYING') {
      audio.maybePlayAmbientCreak(dt);
      audio.updateMusic(dt, runState.chaseIntensity || 0);
    }
    let mx = 0;
    let my = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;

    if (Math.abs(touchState.moveDx) > 0.08 || Math.abs(touchState.moveDy) > 0.08) {
      mx = touchState.moveDx;
      my = touchState.moveDy;
    }

    if (touchState.aimHoldTimer > 0) {
      touchState.aimHoldTimer = Math.max(0, touchState.aimHoldTimer - dt);
    }

    let aimAngle = runState.player.aimAngle;
    const moveMag = Math.hypot(mx, my);
    const smoothAim = (target, rate = 14) => {
      const diff = ((target - runState.player.aimAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      return runState.player.aimAngle + diff * Math.min(1, rate * dt);
    };
    if (touchEnabled) {
      if (moveMag > 0.12) {
        // Mobile auto-rotating flashlight follows the walk joystick smoothly!
        touchState.aimHoldTimer = 0;
        touchState.lastManualAim = null;
        aimAngle = smoothAim(Math.atan2(my, mx), 14);
      } else if (touchState.aimAngle !== null) {
        aimAngle = smoothAim(touchState.aimAngle, 16);
      } else if (touchState.aimHoldTimer > 0 && touchState.lastManualAim !== null) {
        aimAngle = smoothAim(touchState.lastManualAim, 14);
      }
    } else if (mouse.active) {
      const worldPt = renderer.screenToWorld(mouse.x, mouse.y);
      aimAngle = Math.atan2(worldPt.y - runState.player.y, worldPt.x - runState.player.x);
    } else if (moveMag > 0.15) {
      aimAngle = smoothAim(Math.atan2(my, mx), 14);
    }

    const input = {
      mx,
      my,
      aimAngle,
      crouch: keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC') || touchState.crouchToggle,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sprintHold,
    };

    const events = stepSimulation(runState, input, dt);
    handleEvents(events);
    if (runState.phase === 'PLAYING' && !runState.paused) {
      const closeness = Math.max(0, 1 - (runState.closestMonsterDist || 999) / 360);
      audio.updateTension(closeness);
      if (currentSector > 0) {
        autosaveTimer += dt;
        if (autosaveTimer >= 6) {
          autosaveTimer = 0;
          saveMidRun(serializeRunState(runState));
        }
      }
    }
    renderer.render(runState, dt);
    if (runState.phase === 'PLAYING') updateHUD();
  } else {
    if (!titleOverlay.classList.contains('hidden')) {
      renderer.renderAttractBackdrop(now / 1000);
    }
    audio.setLobbyMusic(true);
  }

  requestAnimationFrame(tick);
}

// === INPUT LISTENERS ===
const handleViewportResize = () => {
  renderer.resize();
};
window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => {
  handleViewportResize();
  setTimeout(handleViewportResize, 140);
});

const flushMidRunProgress = () => {
  if (runState && runState.phase === 'PLAYING' && !runState.map?.isTutorial) {
    saveMidRun(serializeRunState(runState));
  }
  writeSave(save);
};

// Global Tactile UI Sound Feedback on all menu & tab buttons
document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest ? e.target.closest('button, a.dock-btn') : null;
  if (!btn || btn.disabled) return;
  audio.unlock();
  const isAccent = btn.classList.contains('cta-play') || btn.classList.contains('btn-primary');
  audio.playUiTap(isAccent);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    keys.clear();
    flushMidRunProgress();
    audio.suspend();
    if (runState && runState.phase === 'PLAYING' && !runState.paused) {
      togglePause(true);
    }
  } else {
    audio.resume();
  }
});

window.addEventListener('pagehide', () => {
  keys.clear();
  flushMidRunProgress();
  audio.suspend();
});

window.addEventListener('blur', () => {
  keys.clear();
});

window.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.active = true;
});

window.addEventListener('contextmenu', (e) => {
  if (runState && runState.phase === 'PLAYING' && !runState.paused) {
    e.preventDefault();
    audio.unlock();
    throwDecoyBolt(runState);
  }
});

function performQuickFlip() {
  if (!runState || runState.phase !== 'PLAYING' || runState.paused) return;
  const flipped = quickFlipAim(runState);
  if (flipped === null) return;
  mouse.active = false;
  touchState.lastManualAim = flipped;
  touchState.aimHoldTimer = 1.6;
  vibrate(18);
}

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.repeat) return;
  keys.add(e.code);

  if (!runState || runState.phase !== 'PLAYING') return;

  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (!sectorMapOverlay.classList.contains('hidden')) {
      sectorMapOverlay.classList.add('hidden');
      refreshTitleUI();
      titleOverlay.classList.remove('hidden');
      return;
    }
    if (!missionsOverlay.classList.contains('hidden')) {
      missionsOverlay.classList.add('hidden');
      refreshTitleUI();
      titleOverlay.classList.remove('hidden');
      return;
    }
    if (!guideOverlay.classList.contains('hidden')) {
      guideOverlay.classList.add('hidden');
      if (guideReturnTo === 'pause') pauseOverlay.classList.remove('hidden');
      return;
    }
    if (!settingsOverlay.classList.contains('hidden')) {
      settingsOverlay.classList.add('hidden');
      if (settingsReturnTo === 'pause') pauseOverlay.classList.remove('hidden');
      return;
    }
    togglePause();
    return;
  }
  if (runState.paused) return;

  if (e.code === 'KeyF') triggerFlashlight(runState);
  else if (e.code === 'KeyV') cycleBeamMode(runState);
  else if (e.code === 'KeyE' || e.code === 'Space') {
    e.preventDefault();
    performInteract(runState);
  } else if (e.code === 'KeyG') throwDecoyBolt(runState);
  else if (e.code === 'KeyQ') triggerSonar(runState);
  else if (e.code === 'KeyX') dropHeaviestLoot(runState);
  else if (e.code === 'KeyM') {
    renderer.showMinimap = !renderer.showMinimap;
    syncSettingsLabels();
  } else if (e.code === 'Digit1') useConsumable(runState, 'flare');
  else if (e.code === 'Digit2') useConsumable(runState, 'emp');
  else if (e.code === 'Digit3') useConsumable(runState, 'cell');
  else if (e.code === 'Digit4') useConsumable(runState, 'adrenaline');
  else if (e.code === 'Digit5') useConsumable(runState, 'sensor');
  else if (e.code === 'Digit6') useConsumable(runState, 'smoke');
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// Pack Drawer & Slots
btnPackToggle.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  packOpen = !packOpen;
  quickBar.classList.toggle('hidden', !packOpen);
  btnPackToggle.textContent = packOpen ? 'PACK ▼' : 'PACK ▲';
  audio.playToggle(packOpen);
  vibrate(12);
});

document.querySelectorAll('.q-slot[data-use]').forEach((el) => {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (runState && runState.phase === 'PLAYING' && !runState.paused) {
      useConsumable(runState, el.getAttribute('data-use'));
    }
  });
});

document.getElementById('btnQuickDrop').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (runState && runState.phase === 'PLAYING' && !runState.paused) {
    dropHeaviestLoot(runState);
  }
});

// Ergonomic Floating Dual-Stick Touch Pad (Auto-Sneak & Auto-Sprint + Tap-to-Interact)
const maxJoyR = 48;
function showJoy(el, x, y) {
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.classList.remove('hidden');
}

function tryTapInteract(clientX, clientY) {
  if (!runState || !runState.prompt || !runState.prompt.target) return false;
  const pt = renderer.screenToWorld(clientX, clientY);
  const t = runState.prompt.target;
  const tx = runState.prompt.kind === 'call_lift' || runState.prompt.kind === 'quota_locked'
    ? t.consoleX
    : t.x;
  const ty = runState.prompt.kind === 'call_lift' || runState.prompt.kind === 'quota_locked'
    ? t.consoleY
    : t.y;
  if (Math.hypot(pt.x - tx, pt.y - ty) <= 44) {
    performInteract(runState);
    return true;
  }
  return false;
}

touchPadLayer.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  try {
    touchPadLayer.setPointerCapture(e.pointerId);
  } catch {
    // Ignore if synthetic pointer
  }
  const isMoveZone = save.settings?.leftHanded
    ? e.clientX >= window.innerWidth * 0.5
    : e.clientX < window.innerWidth * 0.5;
  if (isMoveZone && touchState.moveId === null) {
    touchState.moveId = e.pointerId;
    touchState.moveOriginX = e.clientX;
    touchState.moveOriginY = e.clientY;
    touchState.moveStartTime = performance.now();
    joyMove.classList.add('floating', 'active');
    showJoy(joyMove, e.clientX, e.clientY);
    joyMoveKnob.style.transform = 'translate(0px, 0px)';
  } else if (!isMoveZone && touchState.aimId === null) {
    touchState.aimId = e.pointerId;
    touchState.aimOriginX = e.clientX;
    touchState.aimOriginY = e.clientY;
    touchState.aimStartTime = performance.now();
    showJoy(joyAim, e.clientX, e.clientY);
    joyAimKnob.style.transform = 'translate(0px, 0px)';
  }
});

touchPadLayer.addEventListener('pointermove', (e) => {
  if (e.pointerId === touchState.moveId) {
    e.preventDefault();
    const dx = e.clientX - touchState.moveOriginX;
    const dy = e.clientY - touchState.moveOriginY;
    const d = Math.hypot(dx, dy);
    const clamped = Math.min(maxJoyR, d);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    joyMoveKnob.style.transform = `translate(${kx}px, ${ky}px)`;
    touchState.moveDx = kx / maxJoyR;
    touchState.moveDy = ky / maxJoyR;
  } else if (e.pointerId === touchState.aimId) {
    e.preventDefault();
    const dx = e.clientX - touchState.aimOriginX;
    const dy = e.clientY - touchState.aimOriginY;
    const d = Math.hypot(dx, dy);
    const clamped = Math.min(maxJoyR, d);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    joyAimKnob.style.transform = `translate(${kx}px, ${ky}px)`;
    if (d > 8) {
      touchState.aimAngle = ang;
      touchState.lastManualAim = ang;
      touchState.aimHoldTimer = 1.25;
      mouse.active = false;
    }
  }
});

function releasePointerStick(e) {
  if (e.pointerId === touchState.moveId) {
    const quickTap =
      performance.now() - touchState.moveStartTime < 220 &&
      Math.hypot(e.clientX - touchState.moveOriginX, e.clientY - touchState.moveOriginY) < 12;
    if (quickTap) tryTapInteract(e.clientX, e.clientY);
    touchState.moveId = null;
    touchState.moveDx = 0;
    touchState.moveDy = 0;
    joyMoveKnob.style.transform = 'translate(0px, 0px)';
    joyMove.classList.remove('floating', 'active');
    joyMove.style.left = '';
    joyMove.style.top = '';
  } else if (e.pointerId === touchState.aimId) {
    const nowMs = performance.now();
    const quickTap =
      nowMs - touchState.aimStartTime < 220 &&
      Math.hypot(e.clientX - touchState.aimOriginX, e.clientY - touchState.aimOriginY) < 12;
    if (quickTap) {
      tryTapInteract(e.clientX, e.clientY);
    }
    touchState.aimId = null;
    touchState.aimAngle = null;
    joyAim.classList.add('hidden');
  }
}
touchPadLayer.addEventListener('pointerup', releasePointerStick);
touchPadLayer.addEventListener('pointercancel', releasePointerStick);

// Ergonomic Arc Action Buttons
btnTouchUse.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (runState && !runState.paused) performInteract(runState);
});

btnTouchLight.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (runState && !runState.paused) triggerFlashlight(runState);
});

btnTouchDecoy.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (runState && !runState.paused) throwDecoyBolt(runState);
});

btnTouchSonar.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  audio.unlock();
  if (runState && !runState.paused) triggerSonar(runState);
});

if (btnTouchCrouch) {
  btnTouchCrouch.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (!runState || runState.paused) return;
    if (!touchState.crouchToggle && runState.player.sneakExhausted) {
      showToast('Winded! Wait for stamina to recover before sneaking.', 1.6);
      vibrate(20);
      return;
    }
    touchState.crouchToggle = !touchState.crouchToggle;
    if (touchState.crouchToggle) touchState.sprintHold = false;
    audio.playToggle(touchState.crouchToggle);
    vibrate(14);
  });
}

if (btnTouchSprint) {
  const stopSprint = (e) => {
    e.preventDefault();
    touchState.sprintHold = false;
  };
  btnTouchSprint.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (!runState || runState.paused) return;
    touchState.sprintHold = true;
    touchState.crouchToggle = false;
    audio.playUiTap(true);
    vibrate(14);
  });
  btnTouchSprint.addEventListener('pointerup', stopSprint);
  btnTouchSprint.addEventListener('pointercancel', stopSprint);
  btnTouchSprint.addEventListener('pointerleave', stopSprint);
}

if (btnSkipTutorial) {
  btnSkipTutorial.addEventListener('click', () => {
    audio.unlock();
    save.tutorialDone = true;
    writeSave(save);
    startSector(1, false);
  });
}

// UI & Pause Buttons
btnMapToggle.addEventListener('click', () => {
  renderer.showMinimap = !renderer.showMinimap;
  syncSettingsLabels();
});

if (btnPauseLeftHand) {
  btnPauseLeftHand.addEventListener('click', () => {
    save.settings.leftHanded = !save.settings.leftHanded;
    writeSave(save);
    applySettings();
    syncSettingsLabels();
  });
}

function toggleMute() {
  audio.unlock();
  audio.setMuted(!audio.muted);
  syncSettingsLabels();
}

btnMute.addEventListener('click', toggleMute);
btnTitleMute.addEventListener('click', toggleMute);

btnPause.addEventListener('click', () => togglePause());
btnResume.addEventListener('click', () => togglePause(false));
btnBeamMode.addEventListener('click', (e) => {
  e.preventDefault();
  audio.unlock();
  if (runState && runState.phase === 'PLAYING' && !runState.paused) {
    cycleBeamMode(runState);
  }
});

btnAbortRun.addEventListener('click', () => {
  if (runState) runState.paused = false;
  runState = null;
  clearMidRun();
  audio.setAmbient(false);
  setGameplayChromeVisible(false);
  hideAllOverlays();
  refreshTitleUI();
  titleOverlay.classList.remove('hidden');
});

btnResumeRun.addEventListener('click', () => resumeSavedShift());
document.getElementById('btnStartRun').addEventListener('click', () => startSector(1, false));
btnDailyRun.addEventListener('click', () => startSector(1, true));
btnTutorialRun.addEventListener('click', () => startSector(0, false));
document.getElementById('btnOpenShopFromTitle').addEventListener('click', () => {
  audio.unlock();
  currentSector = 1;
  renderShop('PREP', 'suits');
});
if (btnQuickMale) {
  btnQuickMale.addEventListener('click', () => {
    audio.unlock();
    save.ownedSuits.scavenger = true;
    save.equippedSuit = 'scavenger';
    writeSave(save);
    audio.playPickup(false);
    refreshTitleUI();
    showToast('Equipped Male Starter: VEX (Scavenger)', 1.8);
  });
}
if (btnQuickFemale) {
  btnQuickFemale.addEventListener('click', () => {
    audio.unlock();
    save.ownedSuits.medic = true;
    save.equippedSuit = 'medic';
    writeSave(save);
    audio.playPickup(false);
    refreshTitleUI();
    showToast('Equipped Female Starter: DR. KIRA (RIG 3/3 Shield)', 1.8);
  });
}
if (btnLobbySwitchOp) {
  btnLobbySwitchOp.addEventListener('click', () => {
    audio.unlock();
    currentSector = 1;
    renderShop('PREP', 'suits');
  });
}
if (btnQuickRestock) {
  btnQuickRestock.addEventListener('click', () => {
    audio.unlock();
    const restock = computeRestockPlan();
    if (restock.plan.length === 0 || save.bankedCash < restock.totalCost) return;
    save.bankedCash -= restock.totalCost;
    for (const def of restock.plan) {
      save.inventory[def.id] = Math.min(def.maxCarry, (save.inventory[def.id] || 0) + 1);
    }
    writeSave(save);
    audio.playPurchase();
    showToast(`Restocked ${restock.plan.map((d) => d.name).join(', ')}!`, 2.4);
    renderShop(shopMode, 'gear');
  });
}
tabShopSuits.addEventListener('click', () => switchShopTab('suits'));
tabShopUpgrades.addEventListener('click', () => switchShopTab('upgrades'));
tabShopGear.addEventListener('click', () => switchShopTab('gear'));

if (btnOpenMissions) {
  btnOpenMissions.addEventListener('click', () => {
    audio.unlock();
    hideAllOverlays();
    renderMissionsModal();
    missionsOverlay.classList.remove('hidden');
    startMissionsCountdown();
  });
}
if (btnClaimDailySweep) {
  btnClaimDailySweep.addEventListener('click', () => {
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
  });
}
if (btnCloseMissions) {
  btnCloseMissions.addEventListener('click', () => {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  });
}
if (btnOpenSectorMap) {
  btnOpenSectorMap.addEventListener('click', () => {
    audio.unlock();
    hideAllOverlays();
    renderSectorMap();
    sectorMapOverlay.classList.remove('hidden');
  });
}
if (btnCloseSectorMap) {
  btnCloseSectorMap.addEventListener('click', () => {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  });
}

// Sector-Unlocked 6-Chapter Story Archive
let activeStoryId = null;

function openStoryReader(chId) {
  const unlocked = getUnlockedStoryChapters();
  const ch = unlocked.find((c) => c.id === chId) || unlocked[0];
  if (!ch) return;
  activeStoryId = ch.id;
  if (!save.readStory) save.readStory = {};
  save.readStory[ch.id] = true;
  writeSave(save);

  storyChapter.textContent = `${ch.code} • SECTOR 0${ch.reqSector} CLEARED`;
  storyBackdrop.style.backgroundImage = `url('${ch.bg}')`;
  storyTitle.textContent = ch.title;
  storyText.textContent = ch.text;

  const idx = unlocked.findIndex((c) => c.id === ch.id);
  const hasNext = idx >= 0 && idx < unlocked.length - 1;
  btnStoryNext.textContent = hasNext ? 'NEXT UNLOCKED ▶' : 'BACK TO ARCHIVE ✓';
  storyDots.replaceChildren();
  for (const item of STORY_CHAPTER_DEFS) {
    const isUnl = Boolean(save.clearedSectors?.[String(item.reqSector)]);
    const cls = item.id === ch.id ? 'active' : isUnl ? 'done' : '';
    storyDots.appendChild(createEl('span', `coach-dot${cls ? ` ${cls}` : ''}`));
  }

  storyArchivePane.classList.add('hidden');
  storyReaderPane.classList.remove('hidden');
}

function renderStoryArchive() {
  const unlockedCount = getUnlockedStoryChapters().length;
  if (storyProgress) storyProgress.textContent = `${unlockedCount} / ${STORY_CHAPTER_DEFS.length}`;
  storyReaderPane.classList.add('hidden');
  storyArchivePane.classList.remove('hidden');
  storyGrid.replaceChildren();

  for (const ch of STORY_CHAPTER_DEFS) {
    const unlocked = Boolean(save.clearedSectors?.[String(ch.reqSector)]);
    const isNew = unlocked && !save.readStory?.[ch.id];
    const card = createEl('div', `story-card${unlocked ? ' unlocked' : ' locked'}`);
    const body = createEl('div');
    const thumb = createEl('img', 'story-thumb');
    thumb.src = ch.bg;
    thumb.alt = ch.title;
    const top = createEl('div', 'upgrade-top');
    top.appendChild(createEl('span', 'upgrade-title', ch.code));
    if (isNew) {
      top.appendChild(createEl('span', 'story-new-pill', 'NEW'));
    } else {
      top.appendChild(createEl('span', 'upgrade-lvl', unlocked ? 'DECRYPTED' : `SECTOR 0${ch.reqSector}`));
    }
    const desc = createEl(
      'p',
      'upgrade-desc',
      unlocked ? ch.title : `Encrypted transmission. Extract from Sector 0${ch.reqSector} to unlock this story file.`
    );
    body.append(thumb, top, desc);
    card.appendChild(body);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upgrade-btn';
    if (unlocked) {
      btn.textContent = 'READ TRANSMISSION ▶';
      btn.addEventListener('click', () => {
        audio.unlock();
        openStoryReader(ch.id);
      });
    } else {
      btn.textContent = `CLEAR SECTOR 0${ch.reqSector} TO UNLOCK`;
      btn.disabled = true;
    }
    card.appendChild(btn);
    storyGrid.appendChild(card);
  }
}

if (btnOpenStory) {
  btnOpenStory.addEventListener('click', () => {
    audio.unlock();
    hideAllOverlays();
    renderStoryArchive();
    storyOverlay.classList.remove('hidden');
  });
}
if (btnCloseStory) {
  btnCloseStory.addEventListener('click', () => {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  });
}
if (btnStoryBackList) {
  btnStoryBackList.addEventListener('click', () => {
    renderStoryArchive();
  });
}
if (btnStoryNext) {
  btnStoryNext.addEventListener('click', () => {
    const unlocked = getUnlockedStoryChapters();
    const idx = unlocked.findIndex((c) => c.id === activeStoryId);
    if (idx >= 0 && idx < unlocked.length - 1) {
      openStoryReader(unlocked[idx + 1].id);
    } else {
      renderStoryArchive();
    }
  });
}

btnOpenCodex.addEventListener('click', () => {
  audio.unlock();
  hideAllOverlays();
  renderCodex('bestiary');
  codexOverlay.classList.remove('hidden');
});
tabBestiary.addEventListener('click', () => renderCodex('bestiary'));
tabAchievements.addEventListener('click', () => renderCodex('achievements'));
btnCloseCodex.addEventListener('click', () => {
  hideAllOverlays();
  refreshTitleUI();
  titleOverlay.classList.remove('hidden');
});

function openSettingsModal(returnTo) {
  settingsReturnTo = returnTo;
  resetConfirmPending = false;
  btnResetSave.textContent = 'WIPE SAVE';
  applySettings();
  if (returnTo === 'title') hideAllOverlays();
  else pauseOverlay.classList.add('hidden');
  settingsOverlay.classList.remove('hidden');
}

let selectedWorldObjectId = null;
let worldObjectContext = 'all';

function markWorldObjectDiscovered(objectId) {
  if (!VALID_WORLD_OBJECT_IDS.includes(objectId)) return;
  if (!save.discoveredObjects || typeof save.discoveredObjects !== 'object') {
    save.discoveredObjects = {};
  }
  if (!save.discoveredObjects[objectId]) {
    save.discoveredObjects[objectId] = true;
    writeSave(save);
    if (guideOverlay && !guideOverlay.classList.contains('hidden')) {
      renderWorldObjectsPanel();
    }
  }
}

function renderWorldObjectsPanel() {
  if (!worldObjectsGrid) return;
  const liveRunMap = runState && runState.phase === 'PLAYING' ? runState.map : null;
  const contextMode = worldObjectContext === 'all' && liveRunMap ? 'live' : worldObjectContext;
  const items = resolveWorldObjectStates({
    discoveredObjects: save.discoveredObjects,
    sectorContext: contextMode,
    runMap: liveRunMap,
  });

  if (worldObjLogCount) {
    worldObjLogCount.textContent = `${getDiscoveredCount(save.discoveredObjects)} / ${VALID_WORLD_OBJECT_IDS.length} LOGGED`;
  }
  if (btnWorldCtxAll) {
    const active = worldObjectContext === 'all';
    btnWorldCtxAll.classList.toggle('active', active);
    btnWorldCtxAll.setAttribute('aria-pressed', String(active));
  }
  if (btnWorldCtxTraining) {
    const active = worldObjectContext === 'training';
    btnWorldCtxTraining.classList.toggle('active', active);
    btnWorldCtxTraining.setAttribute('aria-pressed', String(active));
  }

  worldObjectsGrid.replaceChildren();
  for (const obj of items) {
    const isExpanded = selectedWorldObjectId === obj.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `world-obj-card is-${obj.status}${isExpanded ? ' is-expanded' : ''}`;
    btn.dataset.objId = obj.id;
    btn.dataset.status = obj.status;
    btn.setAttribute('aria-expanded', String(isExpanded));

    const art = createEl('span', 'world-obj-art');
    const img = document.createElement('img');
    img.src = obj.icon;
    img.alt = obj.iconAlt;
    art.appendChild(img);
    if (obj.status === 'undiscovered') {
      const sealed = createEl('span', 'world-obj-sealed-badge', 'CLASSIFIED');
      sealed.setAttribute('aria-hidden', 'true');
      art.appendChild(sealed);
    }

    const body = createEl('span', 'world-obj-body');
    const meta = createEl('span', 'world-obj-meta');
    meta.append(
      createEl('span', 'world-obj-code', obj.code),
      createEl('span', 'world-obj-status', obj.statusLabel)
    );
    const title = createEl('span', 'world-obj-title', obj.name);
    const desc = createEl(
      'span',
      'world-obj-desc',
      obj.status === 'disabled' ? obj.disabledReason : obj.displayDesc
    );

    const effectsRow = createEl('span', 'world-obj-effects');
    obj.effects.forEach((eff, idx) => {
      if (idx > 0) effectsRow.appendChild(createEl('span', 'spec-sep', '/'));
      effectsRow.appendChild(createEl('span', '', eff));
    });

    body.append(meta, title, desc, effectsRow);
    btn.append(art, body);
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playClick(true);
      selectedWorldObjectId = selectedWorldObjectId === obj.id ? null : obj.id;
      renderWorldObjectsPanel();
      if (selectedWorldObjectId && worldObjDrawer) {
        worldObjDrawer.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
    worldObjectsGrid.appendChild(btn);
  }

  if (!worldObjDrawer) return;
  const selected = items.find((o) => o.id === selectedWorldObjectId);
  if (!selected) {
    worldObjDrawer.classList.add('hidden');
    worldObjDrawer.replaceChildren();
    return;
  }

  worldObjDrawer.classList.remove('hidden');
  worldObjDrawer.classList.toggle('is-disabled-drawer', selected.status === 'disabled');
  worldObjDrawer.replaceChildren();

  const head = createEl('div', 'world-drawer-head');
  const lead = createEl('div', 'world-drawer-lead');
  const dArt = createEl('div', 'world-drawer-art');
  const dImg = document.createElement('img');
  dImg.src = selected.icon;
  dImg.alt = selected.iconAlt;
  dArt.appendChild(dImg);

  const headText = createEl('div');
  headText.appendChild(createEl('div', 'world-drawer-title', `${selected.code} // ${selected.name}`));
  const subText =
    selected.status === 'disabled'
      ? `${selected.statusLabel} — ${selected.disabledReason}`
      : selected.status === 'undiscovered'
        ? 'UNVERIFIED FIELD ENTRY — BRIEFING SPEC UNSEALED'
        : 'VERIFIED FIELD ENTRY — ACTIVE SECTOR HARDWARE';
  headText.appendChild(createEl('div', 'world-drawer-sub', subText));
  lead.append(dArt, headText);

  const actions = createEl('div', 'world-drawer-actions');
  if (selected.status === 'undiscovered') {
    const verifyBtn = document.createElement('button');
    verifyBtn.type = 'button';
    verifyBtn.className = 'world-drawer-verify';
    verifyBtn.textContent = 'LOG AS VERIFIED';
    verifyBtn.addEventListener('click', () => {
      audio.unlock();
      audio.playPickup('keycard');
      markWorldObjectDiscovered(selected.id);
      renderWorldObjectsPanel();
    });
    actions.appendChild(verifyBtn);
  }
  const closeDrawerBtn = document.createElement('button');
  closeDrawerBtn.type = 'button';
  closeDrawerBtn.className = 'world-drawer-close';
  closeDrawerBtn.textContent = 'COLLAPSE';
  closeDrawerBtn.addEventListener('click', () => {
    selectedWorldObjectId = null;
    renderWorldObjectsPanel();
  });
  actions.appendChild(closeDrawerBtn);
  head.append(lead, actions);

  const specs = createEl('div', 'world-drawer-specs');
  const specEntries = [
    ['INTERACTION', selected.promptSpec],
    ['OUTPUT / DURATION', selected.outputSpec],
    ['RISK / COUNTER', selected.riskSpec],
  ];
  for (const [label, val] of specEntries) {
    const cell = createEl('div', 'world-spec-cell');
    cell.append(createEl('span', '', label), createEl('strong', '', val));
    specs.appendChild(cell);
  }

  const note = createEl('p', 'world-drawer-note', selected.tacticalNote);
  worldObjDrawer.append(head, specs, note);
}

function switchGuideTab(tab) {
  tabGuideBasics.classList.toggle('active', tab === 'basics');
  tabGuideItems.classList.toggle('active', tab === 'items');
  tabGuideThreats.classList.toggle('active', tab === 'threats');
  guideBasicsPane.classList.toggle('hidden', tab !== 'basics');
  guideItemsPane.classList.toggle('hidden', tab !== 'items');
  guideThreatsPane.classList.toggle('hidden', tab !== 'threats');
  if (tab === 'items') {
    renderWorldObjectsPanel();
  }
  if (guideScrollBody) {
    guideScrollBody.scrollTop = 0;
  }
}

function openGuideModal(returnTo) {
  guideReturnTo = returnTo;
  selectedWorldObjectId = null;
  worldObjectContext = runState && runState.phase === 'PLAYING' && runState.map?.isTutorial ? 'training' : 'all';
  switchGuideTab('basics');
  if (returnTo === 'title') hideAllOverlays();
  else pauseOverlay.classList.add('hidden');
  guideOverlay.classList.remove('hidden');
}

btnOpenGuide.addEventListener('click', () => {
  audio.unlock();
  openGuideModal('title');
});
btnPauseGuide.addEventListener('click', () => openGuideModal('pause'));
tabGuideBasics.addEventListener('click', () => switchGuideTab('basics'));
tabGuideItems.addEventListener('click', () => switchGuideTab('items'));
tabGuideThreats.addEventListener('click', () => switchGuideTab('threats'));
if (btnWorldCtxAll) {
  btnWorldCtxAll.addEventListener('click', () => {
    worldObjectContext = 'all';
    renderWorldObjectsPanel();
  });
}
if (btnWorldCtxTraining) {
  btnWorldCtxTraining.addEventListener('click', () => {
    worldObjectContext = 'training';
    renderWorldObjectsPanel();
  });
}
btnGuideStartTraining.addEventListener('click', () => startSector(0, false));
btnCloseGuide.addEventListener('click', () => {
  guideOverlay.classList.add('hidden');
  if (guideReturnTo === 'pause' && runState && runState.phase === 'PLAYING') {
    pauseOverlay.classList.remove('hidden');
  } else {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  }
});

btnOpenSettings.addEventListener('click', () => openSettingsModal('title'));
btnPauseSettings.addEventListener('click', () => openSettingsModal('pause'));

setQuality.addEventListener('click', () => {
  const order = ['high', 'med', 'low'];
  const next = order[(order.indexOf(save.settings.graphics || 'high') + 1) % order.length];
  save.settings.graphics = next;
  writeSave(save);
  applySettings();
});
setSfxVol.addEventListener('input', () => {
  save.settings.sfxVol = Number(setSfxVol.value) / 100;
  writeSave(save);
  applySettings();
});
setAmbVol.addEventListener('input', () => {
  save.settings.ambVol = Number(setAmbVol.value) / 100;
  writeSave(save);
  applySettings();
});
if (setMusicVol) {
  setMusicVol.addEventListener('input', () => {
    save.settings.musicVol = Number(setMusicVol.value) / 100;
    writeSave(save);
    applySettings();
  });
}
if (setRadioComms) {
  setRadioComms.addEventListener('click', () => {
    save.settings.radioComms = save.settings.radioComms === false;
    writeSave(save);
    applySettings();
  });
}
setLeftHanded.addEventListener('click', () => {
  save.settings.leftHanded = !save.settings.leftHanded;
  writeSave(save);
  applySettings();
});
setHaptics.addEventListener('click', () => {
  save.settings.haptics = save.settings.haptics === false;
  writeSave(save);
  applySettings();
});
setFps.addEventListener('click', () => {
  save.settings.showFps = !save.settings.showFps;
  writeSave(save);
  applySettings();
});
btnResetSave.addEventListener('click', () => {
  if (!resetConfirmPending) {
    resetConfirmPending = true;
    btnResetSave.textContent = 'CLICK AGAIN TO WIPE';
    return;
  }
  save = resetSave();
  clearMidRun();
  resetConfirmPending = false;
  btnResetSave.textContent = 'WIPE SAVE';
  applySettings();
  refreshTitleUI();
  showToast('Save data wiped.', 2.6);
});
btnCloseSettings.addEventListener('click', () => {
  settingsOverlay.classList.add('hidden');
  if (settingsReturnTo === 'pause' && runState && runState.phase === 'PLAYING') {
    pauseOverlay.classList.remove('hidden');
  } else {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  }
});

btnNextSector.addEventListener('click', () => startSector(currentSector, false));

document.getElementById('btnBackTitle').addEventListener('click', () => {
  hideAllOverlays();
  refreshTitleUI();
  titleOverlay.classList.remove('hidden');
});

document.getElementById('btnRetryRun').addEventListener('click', () => {
  startSector(currentSector === 0 ? 0 : 1, isDailyMode);
});

document.getElementById('btnDeathLobby').addEventListener('click', () => {
  runState = null;
  audio.setAmbient(false);
  setGameplayChromeVisible(false);
  hideAllOverlays();
  refreshTitleUI();
  titleOverlay.classList.remove('hidden');
});

document.getElementById('btnDeathShop').addEventListener('click', () => {
  currentSector = 1;
  renderShop('PREP');
});

btnShareExtract.addEventListener('click', () => shareReportCard(lastReport));
btnShareDeath.addEventListener('click', () => shareReportCard(lastReport));

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

applySettings();
refreshTitleUI();
renderWorldObjectsPanel();
requestAnimationFrame(tick);
