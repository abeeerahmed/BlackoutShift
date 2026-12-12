import { resolveAndroidBackAction } from './androidBack.js';
import { ensureAssetsForSector, loadGameAssets, loadOperatorSuitAsset } from './assets.js';
import { audio } from './audio.js';
import { createAudioSpectrumVisualizer } from './audioVisualizer.js';
import { computeFlashlightGlitchState } from './beamGlitch.js';
import {
  getLobbyControlsHint,
  normalizeTouchControlsPref,
  resolveTouchControlsActive,
} from './controlMode.js';
import { buildLobbyLoadoutSummary, computeCountUpValue } from './debriefJuice.js';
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
import {
  FIXED_DT,
  applyRenderInterpolation,
  captureSimulationSnapshot,
  createFixedTimestepLoop,
  resetRenderInterpolation,
} from './gameLoop.js';
import { createHudManager } from './hudManager.js';
import { createInputManager } from './inputManager.js';
import { generateMap, generateTutorialMap } from './map.js';
import { createMetaModalsManager } from './metaModalsManager.js';
import { createMinimapOverlay } from './minimap.js';
import { createMissionsManager } from './missionsManager.js';
import { getOperatorPortraitUrl } from './tacticalPolish.js';
import { createPerformanceMonitor } from './performanceMonitor.js';
import { computeDeepShiftFloorPreview, getDeepShiftMultiplier } from './progressionSystems.js';
import { GameRenderer } from './renderer.js';
import { createRng, getDailyDateKey, getDailySeed } from './rng.js';
import { createSafeRoomManager } from './safeRoomManager.js';
import { decodeSaveBackup, encodeSaveBackup } from './saveBackup.js';
import { RARE_VARIANT_LIST } from './secretsEncounters.js';
import { createShopManager } from './shopManager.js';
import { DAILY_SWEEP_BONUS, getActiveDailyQuests } from './dailyQuests.js';
import {
  ACHIEVEMENT_DEFS,
  SHIFT_CONTRACTS,
  STORY_CHAPTER_DEFS,
  SUIT_DEFS,
  advanceBlackMarketAfterShift,
  clearMidRun,
  calculateExtractionRewards,
  getCareerRank,
  getOperatorLevelInfo,
  getPlayerStats,
  getSectorConfig,
  loadMidRun,
  loadSave,
  resetSave,
  resolveDeathLoadoutStakes,
  saveMidRun,
  writeSave,
} from './upgrades.js';
import { createWorldObjectsManager } from './worldObjectsManager.js';
import { restockBeltFromStash } from './gameplayCraft.js';

const canvas = document.getElementById('gameCanvas');
const renderer = new GameRenderer(canvas);

// HUD Elements
const hud = document.getElementById('hud');
const hudSectorChip = document.getElementById('hudSectorChip');
const hudBag = document.getElementById('hudBag');
const hudQuota = document.getElementById('hudQuota');
const hudQuotaBar = document.getElementById('hudQuotaBar');
const hudOverQuotaRow = document.getElementById('hudOverQuotaRow');
const hudOverQuotaBadge = document.getElementById('hudOverQuotaBadge');
const hudOverQuotaNext = document.getElementById('hudOverQuotaNext');
const quotaPill = document.getElementById('quotaPill');
const hudPerkBadge = document.getElementById('hudPerkBadge');
const hudPerkKey = document.getElementById('hudPerkKey');
const hudPerkEffect = document.getElementById('hudPerkEffect');
const hudPerkStatus = document.getElementById('hudPerkStatus');
const hudObjectiveCard = document.getElementById('hudObjectiveCard');
const hudObjCode = document.getElementById('hudObjCode');
const hudObjStatus = document.getElementById('hudObjStatus');
const hudObjName = document.getElementById('hudObjName');
const hudObjSub = document.getElementById('hudObjSub');
const hudPinnedQuest = document.getElementById('hudPinnedQuest');
const hudPinProgress = document.getElementById('hudPinProgress');
const hudPinName = document.getElementById('hudPinName');
const hudPinBar = document.getElementById('hudPinBar');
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
const extractSparks = document.getElementById('extractSparks');
const extractText = document.getElementById('extractText');
const bossBanner = document.getElementById('bossBanner');
const bossStatusText = document.getElementById('bossStatusText');
const radioComms = document.getElementById('radioComms');
const radioText = document.getElementById('radioText');
const hidingBanner = document.getElementById('hidingBanner');
const toastEl = document.getElementById('toast');

// Front Inventory Hotbar & Beam Mode
const packContainer = document.getElementById('packContainer');
const quickBar = document.getElementById('quickBar');
const btnPackToggle = document.getElementById('btnPackToggle');
const btnQuickDrop = document.getElementById('btnQuickDrop');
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
const titleScrap = document.getElementById('titleScrap');
const titleCores = document.getElementById('titleCores');
const titleBestPill = document.getElementById('titleBestPill');
const titleRankPill = document.getElementById('titleRankPill');
const titleStreakPill = document.getElementById('titleStreakPill');
const titleStats = document.getElementById('titleStats');
const btnTitleMute = document.getElementById('btnTitleMute');
const btnResumeRun = document.getElementById('btnResumeRun');
const btnStartRun = document.getElementById('btnStartRun');
const btnOpenSafeRoom = document.getElementById('btnOpenSafeRoom');
const btnDailyRun = document.getElementById('btnDailyRun');
const btnOpenCodex = document.getElementById('btnOpenCodex');
const btnOpenSettings = document.getElementById('btnOpenSettings');
const btnTutorialRun = document.getElementById('btnTutorialRun');
const safeRoomOverlay = document.getElementById('safeRoomOverlay');
const safeRoomBank = document.getElementById('safeRoomBank');
const safeRoomScrap = document.getElementById('safeRoomScrap');
const safeRoomCores = document.getElementById('safeRoomCores');
const safeRoomSubtitle = document.getElementById('safeRoomSubtitle');
const safeRoomScrollBody = document.getElementById('safeRoomScrollBody');
const tabSafeVault = document.getElementById('tabSafeVault');
const tabSafeIntel = document.getElementById('tabSafeIntel');
const tabSafeSpecimens = document.getElementById('tabSafeSpecimens');
const tabSafeCustomize = document.getElementById('tabSafeCustomize');
const safeVaultPane = document.getElementById('safeVaultPane');
const safeIntelPane = document.getElementById('safeIntelPane');
const safeSpecimensPane = document.getElementById('safeSpecimensPane');
const safeCustomizePane = document.getElementById('safeCustomizePane');
const relicAugmentSlotsBar = document.getElementById('relicAugmentSlotsBar');
const safeVaultGrid = document.getElementById('safeVaultGrid');
const safeIntelGrid = document.getElementById('safeIntelGrid');
const safeStoryStrip = document.getElementById('safeStoryStrip');
const safeAnomaliesGrid = document.getElementById('safeAnomaliesGrid');
const safeBestiaryGrid = document.getElementById('safeBestiaryGrid');
const safeRoomPreviewCanvas = document.getElementById('safeRoomPreviewCanvas');
const safePreviewSummary = document.getElementById('safePreviewSummary');
const safeCustomizeControls = document.getElementById('safeCustomizeControls');
const btnSafeRoomArmory = document.getElementById('btnSafeRoomArmory');
const btnCloseSafeRoom = document.getElementById('btnCloseSafeRoom');
const btnShopSafeRoom = document.getElementById('btnShopSafeRoom');
const lobbyOpPortrait = document.getElementById('lobbyOpPortrait');
const lobbyOpLevel = document.getElementById('lobbyOpLevel');
const lobbyOpName = document.getElementById('lobbyOpName');
const lobbyOpPerk = document.getElementById('lobbyOpPerk');
const lobbyOpXpBar = document.getElementById('lobbyOpXpBar');
const lobbyLoadoutStrip = document.getElementById('lobbyLoadoutStrip');
const btnQuickMale = document.getElementById('btnQuickMale');
const btnQuickFemale = document.getElementById('btnQuickFemale');
const btnLobbySwitchOp = document.getElementById('btnLobbySwitchOp');
const btnOpenMissions = document.getElementById('btnOpenMissions');
const missionBadge = document.getElementById('missionBadge');
const missionsOverlay = document.getElementById('missionsOverlay');
const missionsBank = document.getElementById('missionsBank');
const missionsScrap = document.getElementById('missionsScrap');
const missionsCores = document.getElementById('missionsCores');
const tabOpsDaily = document.getElementById('tabOpsDaily');
const tabOpsWeekly = document.getElementById('tabOpsWeekly');
const tabOpsMastery = document.getElementById('tabOpsMastery');
const opsDailyPane = document.getElementById('opsDailyPane');
const opsWeeklyPane = document.getElementById('opsWeeklyPane');
const opsMasteryPane = document.getElementById('opsMasteryPane');
const missionsDateTag = document.getElementById('missionsDateTag');
const missionsCountdown = document.getElementById('missionsCountdown');
const missionsRerollChip = document.getElementById('missionsRerollChip');
const missionsGrid = document.getElementById('missionsGrid');
const dailySweepBanner = document.getElementById('dailySweepBanner');
const dailySweepProgressText = document.getElementById('dailySweepProgressText');
const dailySweepBar = document.getElementById('dailySweepBar');
const btnClaimDailySweep = document.getElementById('btnClaimDailySweep');
const weeklyWeekTag = document.getElementById('weeklyWeekTag');
const weeklyCountdown = document.getElementById('weeklyCountdown');
const weeklyOpsGrid = document.getElementById('weeklyOpsGrid');
const weeklySweepBanner = document.getElementById('weeklySweepBanner');
const weeklySweepProgressText = document.getElementById('weeklySweepProgressText');
const weeklySweepBar = document.getElementById('weeklySweepBar');
const btnClaimWeeklySweep = document.getElementById('btnClaimWeeklySweep');
const masteryGrid = document.getElementById('masteryGrid');
const opsBriefStrip = document.getElementById('opsBriefStrip');
const opsBriefHeadline = document.getElementById('opsBriefHeadline');
const opsBriefSub = document.getElementById('opsBriefSub');
const btnOpsQuickDeploy = document.getElementById('btnOpsQuickDeploy');
const btnMissionsDeploy = document.getElementById('btnMissionsDeploy');
const btnCloseMissions = document.getElementById('btnCloseMissions');
const btnOpenSectorMap = document.getElementById('btnOpenSectorMap');
const sectorMapOverlay = document.getElementById('sectorMapOverlay');
const sectorPayoutBadge = document.getElementById('sectorPayoutBadge');
const sectorPayoutVal = document.getElementById('sectorPayoutVal');
const sectorStarsTotal = document.getElementById('sectorStarsTotal');
const threatTierBar = document.getElementById('threatTierBar');
const directivesBar = document.getElementById('directivesBar');
const sectorMapGrid = document.getElementById('sectorMapGrid');
const btnCloseSectorMap = document.getElementById('btnCloseSectorMap');

const deepShiftOverlay = document.getElementById('deepShiftOverlay');
const deepShiftTag = document.getElementById('deepShiftTag');
const deepShiftRigChip = document.getElementById('deepShiftRigChip');
const deepShiftTitle = document.getElementById('deepShiftTitle');
const deepShiftSubtitle = document.getElementById('deepShiftSubtitle');
const deepShiftPotGrid = document.getElementById('deepShiftPotGrid');
const deepShiftNextCard = document.getElementById('deepShiftNextCard');
const btnDeepBankExtract = document.getElementById('btnDeepBankExtract');
const btnDeepDescend = document.getElementById('btnDeepDescend');

const shopHeadline = document.getElementById('shopHeadline');
const shopSubhead = document.getElementById('shopSubhead');
const shopBank = document.getElementById('shopBank');
const shopScrap = document.getElementById('shopScrap');
const shopCores = document.getElementById('shopCores');
const shopSummary = document.getElementById('shopSummary');
const armoryDebriefStrip = document.getElementById('armoryDebriefStrip');
const tabShopFeatured = document.getElementById('tabShopFeatured');
const tabShopSuits = document.getElementById('tabShopSuits');
const tabShopTalents = document.getElementById('tabShopTalents');
const tabShopUpgrades = document.getElementById('tabShopUpgrades');
const tabShopGear = document.getElementById('tabShopGear');
const shopFeaturedPane = document.getElementById('shopFeaturedPane');
const shopSuitsPane = document.getElementById('shopSuitsPane');
const shopTalentsPane = document.getElementById('shopTalentsPane');
const shopUpgradesPane = document.getElementById('shopUpgradesPane');
const shopGearPane = document.getElementById('shopGearPane');
const armoryFeaturedRoot = document.getElementById('armoryFeaturedRoot');
const armoryTalentRoot = document.getElementById('armoryTalentRoot');
const armoryRigsToolbar = document.getElementById('armoryRigsToolbar');
const rigsSectionBlock = document.getElementById('rigsSectionBlock');
const blueprintsSectionBlock = document.getElementById('blueprintsSectionBlock');
const armoryUpgradeInspector = document.getElementById('armoryUpgradeInspector');
const armoryMarketToolbar = document.getElementById('armoryMarketToolbar');
const marketBlackSection = document.getElementById('marketBlackSection');
const marketBundlesSection = document.getElementById('marketBundlesSection');
const marketGearSection = document.getElementById('marketGearSection');
const armoryGearSubfilters = document.getElementById('armoryGearSubfilters');
const shopBeltBar = document.getElementById('shopBeltBar');
const shopStashDeck = document.getElementById('shopStashDeck');
const btnRerollMarket = document.getElementById('btnRerollMarket');
const blackMarketGrid = document.getElementById('blackMarketGrid');
const btnQuickRestock = document.getElementById('btnQuickRestock');
const suitGrid = document.getElementById('suitGrid');
const upgradeGrid = document.getElementById('upgradeGrid');
const blueprintGrid = document.getElementById('blueprintGrid');
const bundleGrid = document.getElementById('bundleGrid');
const consumableGrid = document.getElementById('consumableGrid');
const btnNextSector = document.getElementById('btnNextSector');
const btnRestockRedeploy = document.getElementById('btnRestockRedeploy');
const btnDeathRestock = document.getElementById('btnDeathRestock');
const btnShareExtract = document.getElementById('btnShareExtract');

const codexProgress = document.getElementById('codexProgress');
const tabBestiary = document.getElementById('tabBestiary');
const tabAchievements = document.getElementById('tabAchievements');
const bestiaryGrid = document.getElementById('bestiaryGrid');
const achievementsGrid = document.getElementById('achievementsGrid');
const btnCloseCodex = document.getElementById('btnCloseCodex');

const tabSetControls = document.getElementById('tabSetControls');
const tabSetAudio = document.getElementById('tabSetAudio');
const tabSetDisplay = document.getElementById('tabSetDisplay');
const tabSetPrivacy = document.getElementById('tabSetPrivacy');
const settingsControlsPane = document.getElementById('settingsControlsPane');
const settingsAudioPane = document.getElementById('settingsAudioPane');
const settingsDisplayPane = document.getElementById('settingsDisplayPane');
const settingsPrivacyPane = document.getElementById('settingsPrivacyPane');
const btnExportSave = document.getElementById('btnExportSave');
const btnCopySaveCode = document.getElementById('btnCopySaveCode');
const btnImportSave = document.getElementById('btnImportSave');
const saveBackupInput = document.getElementById('saveBackupInput');
const saveBackupStatus = document.getElementById('saveBackupStatus');
const audioSpectrumChart = document.getElementById('audioSpectrumChart');
const btnVizAmbient = document.getElementById('btnVizAmbient');
const btnVizMic = document.getElementById('btnVizMic');
const btnVizMode = document.getElementById('btnVizMode');
const btnVizPing = document.getElementById('btnVizPing');
const vizGainSlider = document.getElementById('vizGainSlider');
const vizGainVal = document.getElementById('vizGainVal');
const vizDbReadout = document.getElementById('vizDbReadout');
const vizPeakReadout = document.getElementById('vizPeakReadout');
const vizStatusBadge = document.getElementById('vizStatusBadge');
const vizSourceNote = document.getElementById('vizSourceNote');
const segQuality = document.getElementById('segQuality');
const segTouchControls = document.getElementById('segTouchControls');
const setAutoAimWalk = document.getElementById('setAutoAimWalk');
const setSfxVol = document.getElementById('setSfxVol');
const setAmbVol = document.getElementById('setAmbVol');
const setMusicVol = document.getElementById('setMusicVol');
const valSfxVol = document.getElementById('valSfxVol');
const valAmbVol = document.getElementById('valAmbVol');
const valMusicVol = document.getElementById('valMusicVol');
const setRadioComms = document.getElementById('setRadioComms');
const setLeftHanded = document.getElementById('setLeftHanded');
const setHaptics = document.getElementById('setHaptics');
const setFps = document.getElementById('setFps');
const btnResetSave = document.getElementById('btnResetSave');
const btnCloseSettings = document.getElementById('btnCloseSettings');
const btnCloseSettingsTop = document.getElementById('btnCloseSettingsTop');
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
const minimapHud = document.getElementById('minimapHud');
const minimapCanvas = document.getElementById('minimapCanvas');
const minimapStatus = document.getElementById('minimapStatus');
const minimapExplored = document.getElementById('minimapExplored');
const btnMinimapZoom = document.getElementById('btnMinimapZoom');
const btnMinimapHide = document.getElementById('btnMinimapHide');
const btnMinimapReopen = document.getElementById('btnMinimapReopen');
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

renderer.useExternalMinimap = true;
const minimapOverlay = createMinimapOverlay({
  container: minimapHud,
  canvas: minimapCanvas,
  statusEl: minimapStatus,
  exploredEl: minimapExplored,
  zoomBtn: btnMinimapZoom,
  hideBtn: btnMinimapHide,
  reopenBtn: btnMinimapReopen,
  onVisibilityChange: (vis) => {
    renderer.showMinimap = vis;
    syncSettingsLabels();
  },
  onUiTap: (accent) => audio.playUiTap(accent),
});
if (minimapHud) {
  minimapHud.addEventListener('pointerdown', (e) => e.stopPropagation());
}

let save = loadSave();
loadGameAssets({ suitId: save.equippedSuit || 'scavenger', biomeId: 'bunker' });
let currentSector = 1;
let isDailyMode = false;
let runState = null;
let lastReport = null;
let deepShiftState = null;
let lastDeployedKit = null;
let abortConfirmPending = false;
let lastTs = performance.now();
let autosaveTimer = 0;
let settingsReturnTo = 'title';
let resetConfirmPending = false;
let transitionTimeout = null;
let lastAndroidBackExitAt = 0;

let lastInputType = null;
let touchEnabled = false;

function detectTouchCapabilities() {
  const hasCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouchPoints =
    typeof navigator !== 'undefined' && Number(navigator.maxTouchPoints || 0) > 0;
  return { hasCoarsePointer, hasTouchPoints };
}

function setHardwareSwitch(btn, isOn) {
  if (!btn) return;
  const on = Boolean(isOn);
  btn.setAttribute('aria-checked', on ? 'true' : 'false');
  btn.classList.toggle('is-on', on);
  const lbl = btn.querySelector('.hw-switch-lbl');
  if (lbl) lbl.textContent = on ? 'ON' : 'OFF';
}

function setSegmentedValue(groupEl, activeVal) {
  if (!groupEl) return;
  groupEl.querySelectorAll('.seg-opt').forEach((opt) => {
    const match = opt.dataset.val === activeVal;
    opt.classList.toggle('active', match);
    opt.setAttribute('aria-pressed', match ? 'true' : 'false');
  });
}

function syncRangeSlider(inputEl, readoutEl, unitVal) {
  if (!inputEl) return;
  const pct = Math.max(0, Math.min(100, Math.round(unitVal * 100)));
  inputEl.value = String(pct);
  inputEl.style.setProperty('--val', `${pct}%`);
  if (readoutEl) readoutEl.textContent = `${pct}%`;
}

const audioSpectrumViz = createAudioSpectrumVisualizer({
  container: audioSpectrumChart,
  btnAmbient: btnVizAmbient,
  btnMic: btnVizMic,
  btnMode: btnVizMode,
  btnPing: btnVizPing,
  gainSlider: vizGainSlider,
  gainReadout: vizGainVal,
  dbReadout: vizDbReadout,
  peakReadout: vizPeakReadout,
  statusBadge: vizStatusBadge,
  sourceNote: vizSourceNote,
  audio,
  getMixerState: () => ({
    sfxVol: save.settings?.sfxVol ?? 0.9,
    ambVol: save.settings?.ambVol ?? 0.7,
    musicVol: save.settings?.musicVol ?? 0.55,
    muted: audio.muted,
  }),
});

function switchSettingsTab(tabKey = 'controls') {
  const tabs = [
    ['controls', tabSetControls, settingsControlsPane],
    ['audio', tabSetAudio, settingsAudioPane],
    ['display', tabSetDisplay, settingsDisplayPane],
    ['privacy', tabSetPrivacy, settingsPrivacyPane],
  ];
  for (const [key, tabBtn, pane] of tabs) {
    const active = key === tabKey;
    if (tabBtn) {
      tabBtn.classList.toggle('active', active);
      tabBtn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    if (pane) pane.classList.toggle('hidden', !active);
  }
  const settingsOpen = settingsOverlay && !settingsOverlay.classList.contains('hidden');
  if (tabKey === 'audio' && settingsOpen) {
    audioSpectrumViz.start();
  } else {
    audioSpectrumViz.stop();
  }
}

function syncTouchModeUI() {
  const pref = normalizeTouchControlsPref(save.settings?.touchControls);
  const { hasCoarsePointer, hasTouchPoints } = detectTouchCapabilities();
  const nextTouch = resolveTouchControlsActive({
    pref,
    hasCoarsePointer,
    hasTouchPoints,
    lastInputType,
  });
  touchEnabled = nextTouch;
  document.body.classList.toggle('touch-mode', touchEnabled);
  setSegmentedValue(segTouchControls, pref);
  if (titleStats) {
    titleStats.textContent = `Extractions: ${save.totalExtracts} • Best S${String(save.bestSector || 1).padStart(2, '0')} • ${touchEnabled ? 'GUIDE shows full controls' : getLobbyControlsHint(false)}`;
  }
}

syncTouchModeUI();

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

function clearCoachHighlights() {
  for (const el of [joyMove, btnTouchUse, btnTouchCrouch, btnTouchDecoy, quickBar, btnPackToggle]) {
    if (el) el.classList.remove('coach-highlight');
  }
}

const hudManager = createHudManager({
  elements: {
    toastEl,
    radioComms,
    radioText,
    hudBag,
    hudQuotaBar,
    hudOverQuotaRow,
    hudOverQuotaBadge,
    hudOverQuotaNext,
    quotaPill,
    minimapHud,
    hudPerkBadge,
    hudPerkKey,
    hudPerkEffect,
    hudPerkStatus,
    hudObjectiveCard,
    hudObjCode,
    hudObjStatus,
    hudObjName,
    hudObjSub,
    hudPinnedQuest,
    hudPinProgress,
    hudPinName,
    hudPinBar,
    hudSectorChip,
    hudQuota,
    hudWeight,
    hudDecoys,
    hudBatteryPct,
    hudBatteryBar,
    hudStaminaBar,
    hudNoiseState,
    hudRigState,
    statusCard,
    noiseEqBars,
    btnBeamMode,
    qFlare,
    qEmp,
    qCell,
    qAdren,
    qSensor,
    qSmoke,
    touchBoltVal,
    touchLightVal,
    btnTouchLight,
    btnTouchCrouch,
    touchCrouchVal,
    btnTouchSprint,
    joyMove,
    joyAimCone,
    joyMoveMode,
    touchSonarVal,
    touchUseLabel,
    btnTouchUse,
    coachBar,
    coachTitle,
    coachSub,
    coachDots,
    btnTouchDecoy,
    btnPackToggle,
    quickBar,
    btnQuickDrop,
    extractBanner,
    extractSparks,
    extractText,
    bossBanner,
    bossStatusText,
    hidingBanner,
  },
  audio,
  createEl: (tag, className, text) => createEl(tag, className, text),
  getSave: () => save,
  clearCoachHighlights,
});

function showToast(msg, duration = 2.8) {
  hudManager.showToast(msg, duration);
}

function showRadioCallout(text, duration = 3.6, voKey = null) {
  hudManager.showRadioCallout(text, duration, voKey);
}

const inputManager = createInputManager({
  isTouchEnabled: () => touchEnabled,
  onInputDeviceChange: (kind) => {
    if (lastInputType !== kind) {
      lastInputType = kind;
      if (normalizeTouchControlsPref(save.settings?.touchControls) === 'auto') {
        syncTouchModeUI();
      }
    }
  },
  joyMove,
  joyMoveKnob,
  joyAim,
  joyAimKnob,
  touchPadLayer,
  btnPackToggle,
  quickBar,
  btnTouchUse,
  btnTouchLight,
  btnTouchDecoy,
  btnTouchSonar,
  btnTouchCrouch,
  btnTouchSprint,
  btnQuickDrop,
  btnBeamMode,
  getRunState: () => runState,
  getRenderer: () => renderer,
  getSave: () => save,
  actions: {
    triggerFlashlight,
    cycleBeamMode,
    performInteract,
    quickFlipAim,
    throwDecoyBolt,
    triggerSonar,
    dropHeaviestLoot,
    useConsumable,
    showToast,
    vibrate,
    unlockAudio: () => audio.unlock({ fromGesture: true }),
    playToggle: (on) => audio.playToggle(on),
    playUiTap: (accent) => audio.playUiTap(accent),
    toggleMinimap: () => {
      minimapOverlay.toggleVisible();
    },
    onTitleStart: () => {
      if (!titleOverlay.classList.contains('hidden')) {
        activatePrimaryShift();
      }
    },
    onEscape: () => {
      if (!sectorMapOverlay.classList.contains('hidden')) {
        sectorMapOverlay.classList.add('hidden');
        refreshTitleUI();
        titleOverlay.classList.remove('hidden');
        syncBodyState();
        return;
      }
      if (!missionsOverlay.classList.contains('hidden')) {
        missionsOverlay.classList.add('hidden');
        refreshTitleUI();
        titleOverlay.classList.remove('hidden');
        syncBodyState();
        return;
      }
      if (!guideOverlay.classList.contains('hidden')) {
        guideOverlay.classList.add('hidden');
        if (worldObjectsManager.getGuideReturnTo() === 'pause') pauseOverlay.classList.remove('hidden');
        syncBodyState();
        return;
      }
      if (safeRoomOverlay && !safeRoomOverlay.classList.contains('hidden')) {
        safeRoomManager.closeSafeRoom();
        syncBodyState();
        return;
      }
      if (!settingsOverlay.classList.contains('hidden')) {
        settingsOverlay.classList.add('hidden');
        if (settingsReturnTo === 'pause') pauseOverlay.classList.remove('hidden');
        syncBodyState();
        return;
      }
      togglePause();
    },
  },
});

const touchState = inputManager.touchState;

function applySettings() {
  const s = save.settings || {};
  renderer.setQuality(s.graphics || 'high');
  renderer.showFps = Boolean(s.showFps);
  audio.setVolumes(s.sfxVol ?? 0.9, s.ambVol ?? 0.7, s.musicVol ?? 0.55);
  document.body.classList.toggle('left-handed', Boolean(s.leftHanded));

  setSegmentedValue(segQuality, s.graphics || 'high');
  syncRangeSlider(setSfxVol, valSfxVol, s.sfxVol ?? 0.9);
  syncRangeSlider(setAmbVol, valAmbVol, s.ambVol ?? 0.7);
  syncRangeSlider(setMusicVol, valMusicVol, s.musicVol ?? 0.55);
  setHardwareSwitch(setRadioComms, s.radioComms !== false);
  setHardwareSwitch(setAutoAimWalk, s.autoAimWalk !== false);
  syncTouchModeUI();
  setHardwareSwitch(setLeftHanded, Boolean(s.leftHanded));
  setHardwareSwitch(setHaptics, s.haptics !== false);
  setHardwareSwitch(setFps, Boolean(s.showFps));
}

function hideAllOverlays() {
  titleOverlay.classList.add('hidden');
  shopOverlay.classList.add('hidden');
  missionsOverlay.classList.add('hidden');
  stopMissionsCountdown();
  sectorMapOverlay.classList.add('hidden');
  if (deepShiftOverlay) deepShiftOverlay.classList.add('hidden');
  if (storyOverlay) storyOverlay.classList.add('hidden');
  deathOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  codexOverlay.classList.add('hidden');
  settingsOverlay.classList.add('hidden');
  audioSpectrumViz.stop();
  guideOverlay.classList.add('hidden');
  if (safeRoomOverlay) {
    safeRoomOverlay.classList.add('hidden');
    if (typeof safeRoomManager !== 'undefined') safeRoomManager.stopPreview();
  }
}

function setGameplayChromeVisible(visible) {
  hud.classList.toggle('hidden', !visible);
  if (minimapHud) minimapHud.classList.toggle('hidden', !visible);
  packContainer.classList.toggle('hidden', !visible);
  touchControls.classList.toggle('hidden', !visible);
  try {
    window.BlackoutAndroid?.setKeepScreenOn?.(Boolean(visible));
  } catch {
    // Non-Android browser environment
  }
  if (!visible) {
    if (coachBar) coachBar.classList.add('hidden');
    if (bossBanner) bossBanner.classList.add('hidden');
    hudManager.clearRadio();
    clearCoachHighlights();
    inputManager.closePackDrawer();
  }
}

function syncBodyState() {
  let stateName = 'title';
  if (!deathOverlay.classList.contains('hidden') || runState?.phase === 'DEAD') {
    stateName = 'gameover';
  } else if (runState && (runState.phase === 'PLAYING' || runState.phase === 'DYING')) {
    stateName = runState.paused ? 'paused' : 'playing';
  }
  document.body.dataset.state = stateName;
}

function isShiftAbandonRisky() {
  if (!runState || currentSector <= 0) return false;
  return Boolean(runState.leftLiftBay || (deepShiftState && deepShiftState.floors.length > 0));
}

function syncPauseAbortButton() {
  abortConfirmPending = false;
  if (!btnAbortRun) return;
  const risky = isShiftAbandonRisky();
  btnAbortRun.classList.toggle('is-risky-abort', risky);
  btnAbortRun.textContent = risky
    ? 'ABANDON SHIFT (LOSES BELT & STREAK)'
    : currentSector === 0
      ? 'EXIT TUTORIAL TO LOBBY'
      : 'ABORT TO LOBBY (SAFE — LIFT BAY)';
}

function togglePause(forceState = null) {
  if (!runState || runState.phase !== 'PLAYING') return;
  runState.paused = forceState !== null ? forceState : !runState.paused;
  pauseOverlay.classList.toggle('hidden', !runState.paused);
  audio.setAmbient(!runState.paused);
  if (runState.paused) {
    audio.updateFlashlightStatic(null, 0.016);
    syncPauseAbortButton();
  }
  if (runState.paused && currentSector > 0) {
    saveMidRun(serializeRunState(runState));
  }
  syncBodyState();
}

function syncSettingsLabels() {
  syncTouchModeUI();
  btnMapToggle.textContent = `MINIMAP: ${renderer.showMinimap ? 'ON' : 'OFF'}`;
  if (btnPauseLeftHand) {
    btnPauseLeftHand.textContent = `LEFT-HAND: ${save.settings?.leftHanded ? 'ON' : 'OFF'}`;
  }
  const sfxTxt = audio.muted ? 'SFX: OFF' : 'SFX: ON';
  btnMute.textContent = sfxTxt;
  btnTitleMute.textContent = audio.muted ? 'MUTED' : 'SFX ON';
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

const missionsManager = createMissionsManager({
  els: {
    missionsOverlay,
    missionsBank,
    missionsScrap,
    missionsCores,
    tabOpsDaily,
    tabOpsWeekly,
    tabOpsMastery,
    opsDailyPane,
    opsWeeklyPane,
    opsMasteryPane,
    missionsDateTag,
    missionsCountdown,
    missionsRerollChip,
    missionsGrid,
    dailySweepBanner,
    dailySweepProgressText,
    dailySweepBar,
    btnClaimDailySweep,
    weeklyWeekTag,
    weeklyCountdown,
    weeklyOpsGrid,
    weeklySweepBanner,
    weeklySweepProgressText,
    weeklySweepBar,
    btnClaimWeeklySweep,
    masteryGrid,
    opsBriefStrip,
    opsBriefHeadline,
    opsBriefSub,
  },
  audio,
  createEl,
  getSave: () => save,
  showToast,
  onPinnedChanged: () => {
    if (runState) updateHUD();
  },
});

const shopManager = createShopManager({
  els: {
    shopOverlay,
    shopBank,
    shopScrap,
    shopCores,
    btnShareExtract,
    shopHeadline,
    shopSubhead,
    shopSummary,
    armoryDebriefStrip,
    btnNextSector,
    btnRestockRedeploy,
    tabShopFeatured,
    tabShopSuits,
    tabShopTalents,
    tabShopUpgrades,
    tabShopGear,
    shopFeaturedPane,
    shopSuitsPane,
    shopTalentsPane,
    shopUpgradesPane,
    shopGearPane,
    armoryFeaturedRoot,
    armoryTalentRoot,
    armoryRigsToolbar,
    rigsSectionBlock,
    blueprintsSectionBlock,
    armoryUpgradeInspector,
    armoryMarketToolbar,
    marketBlackSection,
    marketBundlesSection,
    marketGearSection,
    armoryGearSubfilters,
    shopBeltBar,
    shopStashDeck,
    btnRerollMarket,
    blackMarketGrid,
    btnQuickRestock,
    suitGrid,
    upgradeGrid,
    blueprintGrid,
    bundleGrid,
    consumableGrid,
  },
  audio,
  createEl,
  getSave: () => save,
  getCurrentSector: () => currentSector,
  getLastReport: () => lastReport,
  hideAllOverlays,
  setGameplayChromeVisible,
  showToast,
});

const metaModalsManager = createMetaModalsManager({
  els: {
    sectorPayoutBadge,
    sectorPayoutVal,
    sectorStarsTotal,
    threatTierBar,
    directivesBar,
    sectorMapGrid,
    tabBestiary,
    tabAchievements,
    bestiaryGrid,
    achievementsGrid,
    codexProgress,
    storyProgress,
    storyReaderPane,
    storyArchivePane,
    storyGrid,
    storyChapter,
    storyBackdrop,
    storyTitle,
    storyText,
    btnStoryNext,
    storyDots,
  },
  audio,
  createEl,
  getSave: () => save,
  startSector: (sec, daily) => startSector(sec, daily),
  showToast,
});

const worldObjectsManager = createWorldObjectsManager({
  els: {
    guideOverlay,
    pauseOverlay,
    tabGuideBasics,
    tabGuideItems,
    tabGuideThreats,
    guideBasicsPane,
    guideItemsPane,
    guideThreatsPane,
    guideScrollBody,
    worldObjectsGrid,
    worldObjDrawer,
    worldObjLogCount,
    btnWorldCtxAll,
    btnWorldCtxTraining,
  },
  audio,
  createEl,
  getSave: () => save,
  getRunState: () => runState,
  hideAllOverlays,
});

const safeRoomManager = createSafeRoomManager({
  els: {
    safeRoomOverlay,
    safeRoomBank,
    safeRoomScrap,
    safeRoomCores,
    safeRoomSubtitle,
    safeRoomScrollBody,
    tabSafeVault,
    tabSafeIntel,
    tabSafeSpecimens,
    tabSafeCustomize,
    safeVaultPane,
    safeIntelPane,
    safeSpecimensPane,
    safeCustomizePane,
    relicAugmentSlotsBar,
    safeVaultGrid,
    safeIntelGrid,
    safeStoryStrip,
    safeAnomaliesGrid,
    safeBestiaryGrid,
    safeRoomPreviewCanvas,
    safePreviewSummary,
    safeCustomizeControls,
  },
  audio,
  createEl,
  getSave: () => save,
  hideAllOverlays,
  openArmory: () => renderShop('PREP', 'suits'),
  returnToLobby: () => {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  },
  showToast,
  onCustomizationChanged: (updatedSave) => {
    if (runState) {
      runState.customization = { ...updatedSave.customization };
    }
    refreshTitleUI();
  },
});

const ensureDailyMissions = () => missionsManager.ensureDailyMissions();
const advanceMissions = (delta) => missionsManager.advanceMissions(delta);
const getClaimableMissionCount = () => missionsManager.getClaimableMissionCount();
const stopMissionsCountdown = () => missionsManager.stopMissionsCountdown();
const startMissionsCountdown = () => missionsManager.startMissionsCountdown();
const renderMissionsModal = () => missionsManager.renderMissionsModal();
const switchShopTab = (tab) => shopManager.switchShopTab(tab);
const renderShop = (mode, initialTab = null) => shopManager.renderShop(mode, initialTab);
const renderSectorMap = () => metaModalsManager.renderSectorMap();
const getUnlockedStoryChapters = () => metaModalsManager.getUnlockedStoryChapters();
const getUnreadStoryCount = () => metaModalsManager.getUnreadStoryCount();
const renderCodex = (activeTab = 'bestiary') => metaModalsManager.renderCodex(activeTab);
const renderStoryArchive = () => metaModalsManager.renderStoryArchive();
const shareReportCard = (report) => metaModalsManager.shareReportCard(report);
const markWorldObjectDiscovered = (objectId) => worldObjectsManager.markWorldObjectDiscovered(objectId);
const renderWorldObjectsPanel = () => worldObjectsManager.renderWorldObjectsPanel();
const switchGuideTab = (tab) => worldObjectsManager.switchGuideTab(tab);
const openGuideModal = (returnTo) => worldObjectsManager.openGuideModal(returnTo);

function refreshTitleUI() {
  ensureDailyMissions();
  titleBank.textContent = `$${save.bankedCash}`;
  if (titleScrap) titleScrap.textContent = `${save.salvageScrap || 0}⚙`;
  if (titleCores) titleCores.textContent = `${save.relicCores || 0}◆`;
  setLabeledStrong(titleBestPill, 'BEST', `S${String(save.bestSector).padStart(2, '0')}`);
  setLabeledStrong(titleRankPill, 'RANK', getCareerRank(save.totalExtracts));
  setLabeledStrong(titleStreakPill, 'STREAK', String(save.streak || 0));
  // Progressive disclosure: hide career-only stats until the first extraction so
  // the fresh lobby isn't a wall of zeroed counters.
  const hasRunHistory = (save.totalExtracts || 0) > 0;
  titleRankPill?.classList.toggle('hidden', !hasRunHistory);
  titleStreakPill?.classList.toggle('hidden', !hasRunHistory);

  // Update Lobby Operator Showcase Card + Level & XP bar + Male/Female Instant Switcher
  const activeOp = SUIT_DEFS.find((s) => s.id === save.equippedSuit) || SUIT_DEFS[0];
  const lvInfo = getOperatorLevelInfo(save.operatorXp?.[activeOp.id] || 0);
  if (lobbyOpPortrait) lobbyOpPortrait.src = getOperatorPortraitUrl(activeOp.id);
  if (lobbyOpLevel) lobbyOpLevel.textContent = `LV.${lvInfo.level}`;
  if (lobbyOpName) lobbyOpName.textContent = `${activeOp.codename} • ${activeOp.gender}`;
  if (lobbyOpPerk) lobbyOpPerk.textContent = activeOp.perk;
  if (lobbyOpXpBar) lobbyOpXpBar.style.width = `${lvInfo.pct}%`;
  if (btnQuickMale) btnQuickMale.classList.toggle('active', activeOp.id === 'scavenger');
  if (btnQuickFemale) btnQuickFemale.classList.toggle('active', activeOp.id === 'medic');

  // Compact Pre-Run Belt Loadout Preview on Active Operator Card
  if (lobbyLoadoutStrip) {
    const kit = buildLobbyLoadoutSummary(save);
    lobbyLoadoutStrip.replaceChildren();
    lobbyLoadoutStrip.appendChild(
      createEl('span', 'lobby-kit-lbl', `KIT ${kit.beltUsed}/${kit.beltCap}`)
    );
    const itemsWrap = createEl('div', 'lobby-kit-items');
    if (kit.items.length === 0) {
      itemsWrap.appendChild(createEl('span', 'lobby-kit-empty', 'No gadgets packed'));
    } else {
      for (const item of kit.items.slice(0, 4)) {
        const chip = createEl('span', `lobby-kit-chip${item.hasFreeBonus ? ' has-perk' : ''}`);
        chip.title = item.hasFreeBonus
          ? `${item.label} ×${item.totalQty} (includes +1 Operator shift bonus)`
          : `${item.label} ×${item.totalQty} packed on Belt`;
        if (item.art) {
          const ico = document.createElement('img');
          ico.src = item.art;
          ico.alt = '';
          ico.className = 'lobby-kit-ico';
          ico.draggable = false;
          chip.appendChild(ico);
        }
        chip.appendChild(createEl('strong', '', `×${item.totalQty}`));
        itemsWrap.appendChild(chip);
      }
    }
    const packBtn = document.createElement('button');
    packBtn.type = 'button';
    packBtn.className = 'lobby-kit-edit';
    packBtn.textContent = 'BELT ▸';
    packBtn.addEventListener('click', () => {
      audio.unlock();
      audio.playClick(true);
      renderShop('PREP', 'gear');
    });
    lobbyLoadoutStrip.append(itemsWrap, packBtn);
  }

  // Tutorial stays available as a replay entry point. The primary CTA already
  // routes brand-new players into it, so no second pulsing button competes.
  if (btnTutorialRun) {
    btnTutorialRun.textContent = 'TUTORIAL';
    btnTutorialRun.classList.remove('dock-pulse');
  }

  // Operations claimable badge (Daily + Weekly + Mastery)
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
          : `Daily ${doneQ}/${activeQ.length} · Weekly & Mastery`;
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

  // One adaptive primary CTA: resume a saved shift, onboard new players with the
  // tutorial, or deploy normally. The primary button never silently discards a run.
  const mid = loadMidRun();
  const hasSavedRun = Boolean(mid && mid.sector > 0);
  if (btnStartRun) {
    const tTier = save.selectedThreatTier || 1;
    const dirCount = Array.isArray(save.activeDirectives) ? save.activeDirectives.length : 0;
    const mods = [];
    if (tTier > 1) mods.push(`T${tTier}`);
    if (dirCount > 0) mods.push(`${dirCount} DIR`);

    if (hasSavedRun) {
      btnStartRun.dataset.startMode = 'resume';
      btnStartRun.textContent = `RESUME S${String(mid.sector).padStart(2, '0')} · $${mid.player?.bagValue || 0}`;
    } else if (!save.tutorialDone) {
      btnStartRun.dataset.startMode = 'tutorial';
      btnStartRun.textContent = 'START TRAINING';
    } else {
      btnStartRun.dataset.startMode = 'sector';
      btnStartRun.textContent = mods.length > 0 ? `PLAY SECTOR 01 · ${mods.join(' · ')}` : 'PLAY SECTOR 01';
    }
  }

  // Secondary action is only offered when there is a saved run to abandon, so
  // "PLAY" and "RESUME" never compete for the same tap.
  if (btnResumeRun) {
    if (hasSavedRun) {
      btnResumeRun.classList.remove('hidden');
      btnResumeRun.classList.add('cta-fresh');
      btnResumeRun.dataset.action = 'fresh';
      btnResumeRun.textContent = `START FRESH S01 · DISCARD S$${mid.player?.bagValue || 0} RUN`;
    } else {
      btnResumeRun.classList.add('hidden');
      btnResumeRun.classList.remove('cta-fresh');
      btnResumeRun.dataset.action = '';
    }
  }

  const today = getDailyDateKey();
  const dailyDone = save.dailyBest.dateKey === today && save.dailyBest.score > 0;
  btnDailyRun.textContent = dailyDone ? `DAILY ($${save.dailyBest.score})` : 'DAILY SHIFT';
  titleStats.textContent = `Extractions: ${save.totalExtracts} • Best S${String(save.bestSector || 1).padStart(2, '0')} • ${touchEnabled ? 'GUIDE shows full controls' : getLobbyControlsHint(false)}`;
  syncSettingsLabels();
  syncBodyState();
}

function playTransition(cfg) {
  transSector.textContent = cfg.sector === 0 ? 'TRAINING BAY' : `SECTOR ${String(cfg.sector).padStart(2, '0')}`;
  transBiome.textContent = cfg.biome.name;
  transContract.textContent = `${cfg.contract.name} • QUOTA $${cfg.quota}`;
  const bKey = ['bunker', 'hospital', 'subway', 'reactor'].includes(cfg.biome?.id) ? cfg.biome.id : 'bunker';
  if (transBg) transBg.style.backgroundImage = `url('./assets/bg_${bKey}.webp')`;
  transitionOverlay.classList.remove('hidden');
  transitionOverlay.style.animation = 'none';
  void transitionOverlay.offsetWidth;
  transitionOverlay.style.animation = '';
  if (transitionTimeout) clearTimeout(transitionTimeout);
  transitionTimeout = setTimeout(() => {
    transitionOverlay.classList.add('hidden');
  }, 900);
}

function startSector(sectorNum, daily = false, options = {}) {
  audio.unlock();
  audio.setAmbient(true);
  clearMidRun();
  if (!options.deepChain) {
    deepShiftState = null;
  }
  currentSector = sectorNum;
  isDailyMode = daily;
  const rng = daily ? createRng(getDailySeed()) : Math.random;
  const isStandard = sectorNum > 0 && !daily;
  const threatTier = isStandard ? save.selectedThreatTier || 1 : 1;
  const directives = isStandard ? save.activeDirectives || [] : [];
  const deepFloor = options.deepChain && deepShiftState ? deepShiftState.floorIndex : 1;
  const cfg = getSectorConfig(currentSector, daily, rng, {
    threatTier,
    directives,
    deepFloor,
  });
  cfg.collectedDocuments = save.recoveredDocuments || {};
  const stats = getPlayerStats(save);
  const suitId = save.equippedSuit || 'scavenger';
  ensureAssetsForSector(cfg, suitId);
  audio.ensureRunAudioPack();
  const map =
    currentSector === 0
      ? generateTutorialMap(cfg)
      : generateMap(cfg, rng);
  if (currentSector >= 1 && !options.deepChain) {
    lastDeployedKit = { ...(save.inventory || {}) };
  }
  const startInv =
    currentSector === 0
      ? { ...save.inventory, flare: Math.max(1, save.inventory.flare || 0), emp: Math.max(1, save.inventory.emp || 0) }
      : save.inventory;
  runState = createRunState(map, cfg, stats, startInv, rng);
  runState.suitId = suitId;

  // Carry over Deep Shift continuity (partial Rig Shield & Battery restoration, no duplicated shiftBonus)
  if (options.deepChain && options.carryState) {
    const cs = options.carryState;
    const shieldGain = stats.deepShiftFullShield ? 2 : 1;
    const batGain = stats.deepShiftFullShield ? 50 : 35;
    runState.player.hp = Math.min(runState.player.maxHp, Math.max(1, (cs.hp || 1) + shieldGain));
    runState.player.battery = Math.min(100, Math.max(25, (cs.battery || 25) + batGain));
    // Replace freshly-granted shiftBonus with whatever remained from previous floor so chaining can't farm free items
    if (cs.shiftBonus) {
      const prevBonus = cs.shiftBonus;
      const newBonus = runState.player.shiftBonus || {};
      for (const id of Object.keys(newBonus)) {
        const diff = (newBonus[id] || 0) - (prevBonus[id] || 0);
        if (diff > 0) {
          runState.player.inventory[id] = Math.max(0, (runState.player.inventory[id] || 0) - diff);
        }
      }
      runState.player.shiftBonus = { ...prevBonus };
    }
  }

  resetRenderInterpolation(runState);
  simLoop.reset();
  autosaveTimer = 0;
  renderer.camInit = false;
  inputManager.resetTouchForNewRun();
  hudManager.resetHudState();

  hideAllOverlays();
  setGameplayChromeVisible(true);
  hudManager.triggerSectorEntryAnimations(cfg, {
    isResume: false,
    extractionActive: Boolean(runState?.extraction?.active),
  });
  syncSettingsLabels();
  syncBodyState();
  const tierPart = threatTier > 1 ? ` · T${threatTier}` : '';
  const chainPart = deepFloor > 1 ? ` · DS F${deepFloor}` : '';
  pauseContractLine.textContent = `${cfg.sector === 0 ? 'TUTORIAL' : `S${String(cfg.sector).padStart(2, '0')}`}${tierPart}${chainPart} • ${cfg.contract.name}`;
  audio.playElevatorDescent();
  playTransition(cfg);

  if (currentSector !== 0) {
    const cTag = cfg.contract.id !== 'standard' ? ` • ${cfg.contract.name}` : '';
    const dTag = deepFloor > 1 ? ` • DEEP SHIFT F${deepFloor} (${getDeepShiftMultiplier(deepFloor).toFixed(2)}×)` : '';
    showToast(
      `${cfg.isDaily ? 'DAILY SHIFT' : `SECTOR ${String(currentSector).padStart(2, '0')}`} (${cfg.biome.name}) — Quota $${cfg.quota}${cTag}${dTag}`,
      3.4
    );
    if (cfg.isBossSector) {
      showRadioCallout('HQ: CRITICAL — APEX WARDEN DETECTED ON THIS FLOOR!', 4.8, 'vo_boss');
    } else if (deepFloor > 1) {
      showRadioCallout(`HQ: DEEP SHIFT FLOOR ${deepFloor} — UNBANKED POT AT RISK!`, 4.2, 'vo_deploy');
    } else {
      showRadioCallout('HQ: OPERATOR DEPLOYED — MEET SALVAGE QUOTA & STAY QUIET.', 4.0, 'vo_deploy');
    }
  }
  audio.setLobbyMusic(false);
}

// Big lobby CTA: resumes a saved shift, runs the tutorial for first-timers, or
// deploys to Sector 01. This keeps new-player onboarding and run safety intact.
function activatePrimaryShift() {
  let mode =
    btnStartRun?.dataset.startMode || (save.tutorialDone ? 'sector' : 'tutorial');
  // Guard against a stale label if the saved snapshot was cleared elsewhere.
  if (mode === 'resume' && !loadMidRun()) {
    mode = save.tutorialDone ? 'sector' : 'tutorial';
  }
  audio.unlock();
  if (mode === 'resume') {
    resumeSavedShift();
  } else if (mode === 'tutorial') {
    startSector(0, false);
  } else {
    startSector(1, false);
  }
}

// Secondary lobby action: "START FRESH" discards a saved run on purpose.
function activateSecondaryShift() {
  if (btnResumeRun?.dataset.action === 'fresh') {
    audio.unlock();
    startSector(1, false);
  } else {
    resumeSavedShift();
  }
}

function resumeSavedShift() {
  const snap = loadMidRun();
  if (!snap) return;
  audio.unlock();
  audio.setAmbient(true);
  deepShiftState = null;
  currentSector = snap.sector || 1;
  isDailyMode = Boolean(snap.isDaily);
  const cfg = getSectorConfig(currentSector, isDailyMode, Math.random, {
    threatTier: snap.threatTier || 1,
    directives: snap.directives || [],
    deepFloor: snap.deepFloor || 1,
  });
  if (snap.contractId && SHIFT_CONTRACTS[snap.contractId]) {
    cfg.contract = SHIFT_CONTRACTS[snap.contractId];
  }
  const stats = getPlayerStats(save);
  const suitId = save.equippedSuit || snap.suitId || 'scavenger';
  ensureAssetsForSector(cfg, suitId);
  audio.ensureRunAudioPack();
  runState = hydrateRunState(snap, stats, cfg, save.inventory, Math.random);
  runState.suitId = suitId;
  resetRenderInterpolation(runState);
  simLoop.reset();
  autosaveTimer = 0;
  renderer.camInit = false;
  inputManager.resetTouchForNewRun();
  hudManager.resetHudState();

  hideAllOverlays();
  setGameplayChromeVisible(true);
  hudManager.triggerSectorEntryAnimations(cfg, {
    isResume: true,
    extractionActive: Boolean(runState?.extraction?.active),
  });
  syncSettingsLabels();
  syncBodyState();
  pauseContractLine.textContent = `${cfg.sector === 0 ? 'TUTORIAL' : `S${String(cfg.sector).padStart(2, '0')}`} • ${cfg.contract.name}`;
  showToast(`Resumed Sector ${String(currentSector).padStart(2, '0')} ($${runState.player.bagValue})`, 3.0);
}

function showDeathScreen() {
  audio.setAmbient(false);
  setGameplayChromeVisible(false);

  const lostAmount = runState ? Math.max(0, Math.round(runState.player.bagValue || 0)) : 0;
  deathBank.textContent = `$${save.bankedCash}`;
  deathSector.textContent = String(currentSector).padStart(2, '0');
  deathLost.textContent = `$${lostAmount}`;
  deathCloseCalls.textContent = String(runState ? runState.closeCalls : 0);
  deathReason.textContent =
    (runState && runState.deathReason) ||
    'Killed in the dark. All unextracted bag loot was lost.';
  deathOverlay.classList.remove('hidden');
  syncBodyState();

  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (lostAmount > 0 && !reduceMotion) {
    const startTs = performance.now();
    const durMs = 560;
    const tickLoss = (now) => {
      if (deathOverlay.classList.contains('hidden')) return;
      const p = Math.min(1, (now - startTs) / durMs);
      deathLost.textContent = `$${computeCountUpValue(lostAmount, p)}`;
      if (p < 1) requestAnimationFrame(tickLoss);
    };
    requestAnimationFrame(tickLoss);
  }
}

function updateHUD() {
  hudManager.updateHUD(runState, { touchState, touchEnabled, renderer });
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
    ghost_shift: prevSector > 0 && (runState?.stalkerAlerts ?? 1) === 0,
    vault_breaker: Boolean(runState?.player?.usedVault),
    close_shave: (runState?.closeCalls || 0) >= 3,
    trap_master: (save.stats.trapsDisarmed || 0) >= 3,
    deep_diver: currentSector >= 6 || save.bestSector >= 6,
    rich_haul: (runState?.player?.bagValue || 0) >= 420 || earned >= 420,
    daily_survivor: isDailyMode || Boolean(save.dailyBest?.extracted),
    husk_tamer: prevSector >= 2,
    streak_3: (save.bestStreak || 0) >= 3,
    cctv_hacker: (save.stats.terminalsHacked || 0) >= 2,
    keycard_pro: Boolean(runState?.player?.usedKeycardVault),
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
      if (currentSector > 0) {
        advanceMissions({ vaults: 1 });
        missionsManager.advanceWeeklyAndMastery({ weekly: { vault: 1 } });
      }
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
      if (currentSector > 0) {
        advanceMissions({ tech: 1 });
        missionsManager.advanceWeeklyAndMastery({ mastery: { tech_actions: 1 } });
      }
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
      if (currentSector > 0) {
        advanceMissions({ tech: 1 });
        missionsManager.advanceWeeklyAndMastery({ weekly: { disarm: 1 }, mastery: { tech_actions: 1 } });
      }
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
      if (ev.vaultUnlock && currentSector > 0) {
        advanceMissions({ vaults: 1 });
        missionsManager.advanceWeeklyAndMastery({ weekly: { vault: 1 } });
      }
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
      if (runState) {
        runState.shake = Math.max(runState.shake || 0, 5.2);
        renderer.addFloatingText(runState.player.x, runState.player.y - 12, 'CLOSE CALL!', '#fbbf24');
      }
      vibrate([20, 25, 20]);
    } else if (ev.type === 'decoy_impact') {
      audio.playDecoyImpact(ev.pan, ev.distFactor);
      if (runState && Number.isFinite(ev.x) && Number.isFinite(ev.y)) {
        const lured = (runState.monsters || []).some(
          (m) => Math.hypot(m.x - ev.x, m.y - ev.y) <= 360
        );
        if (lured) {
          renderer.addFloatingText(ev.x, ev.y - 6, 'BOLT LURED!', '#38bdf8');
        }
      }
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
      if (runState) {
        runState.hitstopTimer = Math.max(runState.hitstopTimer || 0, 0.055);
        runState.shake = Math.max(runState.shake || 0, 11);
        renderer.addFloatingText(runState.player.x, runState.player.y - 14, 'WARDEN SHOCKWAVE!', '#f43f5e');
      }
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
    } else if (ev.type === 'objective_progress') {
      audio.playCctvHack();
      vibrate(25);
      if (runState) {
        renderer.addFloatingText(
          runState.player.x,
          runState.player.y - 8,
          `OBJ ${ev.completedCount}/${ev.targetCount}`,
          ev.objective?.accent || '#38bdf8'
        );
      }
    } else if (ev.type === 'objective_complete') {
      audio.playKeycardBeep();
      vibrate([30, 30, 50]);
      if (runState) {
        renderer.addFloatingText(
          runState.player.x,
          runState.player.y - 12,
          'OBJECTIVE COMPLETE!',
          '#4ade80'
        );
      }
    } else if (ev.type === 'secret_breached') {
      audio.playDoorBang(0, 0.9, false);
      vibrate([35, 25, 45]);
      if (currentSector > 0) {
        missionsManager.advanceWeeklyAndMastery({ mastery: { tech_actions: 1 } });
      }
      if (runState) {
        renderer.addFloatingText(runState.player.x, runState.player.y - 10, 'SECRET BREACHED!', '#fbbf24');
      }
    } else if (ev.type === 'document_found') {
      audio.playPickup('tutorial');
      vibrate(20);
      if (ev.doc?.id) {
        if (!save.recoveredDocuments) save.recoveredDocuments = {};
        save.recoveredDocuments[ev.doc.id] = true;
        writeSave(save);
      }
      if (runState) {
        renderer.addFloatingText(
          runState.player.x,
          runState.player.y - 10,
          `INTEL +$${ev.doc?.cashBonus || 55}`,
          '#fde68a'
        );
      }
    } else if (ev.type === 'rare_encounter') {
      audio.playWatcherStatic(0.65);
      vibrate([25, 30, 40]);
      if (ev.monster?.variantName) {
        showRadioCallout(
          `HQ: ANOMALY DETECTED — ${ev.monster.variantName}! SURVIVE FOR +$${ev.monster.variantBounty || 140} BOUNTY.`,
          4.4
        );
      }
    } else if (ev.type === 'rare_relic_pickup') {
      audio.playLootPickup({ rarity: 'legendary', combo: 2, quotaMet: false });
      vibrate([30, 35, 55]);
      if (runState) {
        renderer.addFloatingText(
          runState.player.x,
          runState.player.y - 12,
          `RELIC: ${(ev.name || 'RARE').toUpperCase()}`,
          '#fbbf24'
        );
      }
    } else if (ev.type === 'boss_pylon_armed') {
      audio.playBreaker();
      vibrate(30);
      if (runState) {
        renderer.addFloatingText(runState.player.x, runState.player.y - 10, 'PYLON ARMED!', '#38bdf8');
      }
    } else if (ev.type === 'boss_pylon_hit') {
      audio.playEmp();
      vibrate([50, 35, 70]);
      if (runState) {
        renderer.addFloatingText(
          runState.player.x,
          runState.player.y - 14,
          ev.lockdownBroken ? 'LOCKDOWN BROKEN!' : 'WARDEN STUNNED!',
          '#38bdf8'
        );
      }
    } else if (ev.type === 'dying') {
      audio.playDeath();
      vibrate([120, 40, 180]);
    } else if (ev.type === 'extracted') {
      audio.playExtractSuccess();
      setTimeout(() => audio.playVoiceover('vo_extract'), 450);
      vibrate([40, 40, 90]);
      clearMidRun();
      const prevSector = currentSector;
      const cfg = runState.sectorConfig;
      const encounteredRareEntries = Array.from(runState.encounteredRareVariants || []);
      const encounteredRareIds = [];
      let rareEncounterBounty = 0;
      for (const entry of encounteredRareEntries) {
        const vid = typeof entry === 'string' ? entry : entry?.variantId;
        if (!vid) continue;
        encounteredRareIds.push(vid);
        const spec = RARE_VARIANT_LIST.find((v) => v.variantId === vid);
        rareEncounterBounty += Number(entry?.bounty ?? spec?.bounty ?? 0);
      }
      const obj = runState.facilityObjective;
      const effectiveFloor = deepShiftState ? deepShiftState.floorIndex : 1;
      const rewards = calculateExtractionRewards({
        baseBag: runState.player.bagValue,
        sectorConfig: cfg,
        stalkerAlerts: runState.stalkerAlerts || 0,
        closeCalls: runState.closeCalls || 0,
        usedVault: Boolean(runState.player.usedVault),
        hp: runState.player.hp ?? 2,
        maxHp: runState.player.maxHp ?? 2,
        prevStreak: (save.streak || 0) + (deepShiftState ? deepShiftState.floors.length : 0),
        objectiveCompleted: Boolean(obj?.completed),
        objectiveRewardCash: obj?.rewardCash || 0,
        objectiveRewardCores: obj?.rewardCores || 0,
        rareEncounterBounty,
        bossLockdownBroken: Boolean(cfg.isBossSector && !runState.bossLockdown?.active),
        activeBountyContract: prevSector > 0 && effectiveFloor === 1 ? save.activeBountyContract : null,
        disarmCount: runState.player.disarmCount || 0,
        hackCount: runState.player.hackCount || 0,
        secretsBreached: runState.secretsBreached || 0,
        threatTier: cfg.threatTier || 1,
        activeDirectives: cfg.directives || [],
        deepFloor: effectiveFloor,
        bestSector: save.bestSector || 1,
        firstClearCores: save.firstClearCores || {},
        playerStats: runState.stats,
      });

      const floorRecord = {
        prevSector,
        cfg,
        rewards,
        isDaily: isDailyMode,
        suitKey: runState.suitId || save.equippedSuit || 'scavenger',
        stalkerAlerts: runState.stalkerAlerts || 0,
        closeCalls: runState.closeCalls || 0,
        usedVault: Boolean(runState.player.usedVault),
        usedKeycardVault: Boolean(runState.player.usedKeycardVault),
        hp: runState.player.hp ?? 2,
        maxHp: runState.player.maxHp ?? 2,
        objectiveCompleted: Boolean(obj?.completed),
        disarmCount: runState.player.disarmCount || 0,
        hackCount: runState.player.hackCount || 0,
        secretsBreached: runState.secretsBreached || 0,
        pylonsDischargedCount: runState.pylonsDischargedCount || 0,
        collectedRelics: Array.from(runState.collectedRelics || []),
        collectedDocuments: Array.from(runState.collectedDocuments || []),
        encounteredRareIds,
      };
      recordSeenBestiary();

      if (prevSector === 0 || isDailyMode) {
        audio.setLobbyMusic(true);
        finalizeExtractionBatch([floorRecord]);
      } else {
        // Multi-Floor Deep Shift Push-Your-Luck Lift Decision!
        if (!deepShiftState) {
          deepShiftState = {
            floorIndex: 1,
            floors: [],
            unbankedCash: 0,
            unbankedScrap: 0,
            unbankedCores: 0,
            carryState: null,
          };
        }
        deepShiftState.floors.push(floorRecord);
        deepShiftState.unbankedCash += rewards.totalCash;
        deepShiftState.unbankedScrap += rewards.scrapEarned;
        deepShiftState.unbankedCores += rewards.coresEarned;
        deepShiftState.carryState = {
          hp: runState.player.hp ?? 2,
          maxHp: runState.player.maxHp ?? 2,
          battery: runState.player.battery ?? 50,
          shiftBonus: { ...(runState.player.shiftBonus || {}) },
          fullShieldTalent: Boolean(runState.stats?.deepShiftFullShield),
        };
        openDeepShiftDecisionModal();
      }
    } else if (ev.type === 'dead') {
      clearMidRun();
      const lostDeepPot =
        deepShiftState && deepShiftState.floors.length > 0
          ? {
              floors: deepShiftState.floors.length,
              cash: deepShiftState.unbankedCash,
              scrap: deepShiftState.unbankedScrap,
              cores: deepShiftState.unbankedCores,
            }
          : null;
      deepShiftState = null;

      save.streak = 0;
      const stakes = resolveDeathLoadoutStakes(save, currentSector === 0, {
        sector: currentSector,
        threatTier: runState?.sectorConfig?.threatTier || 1,
        abandoned: false,
      });
      if (currentSector > 0) {
        advanceBlackMarketAfterShift(save);
      }
      ensureDailyMissions();
      recordSeenBestiary();
      if (!save.recoveredDocuments) save.recoveredDocuments = {};
      for (const docId of runState.collectedDocuments || []) {
        save.recoveredDocuments[docId] = true;
      }
      if (!save.rareEncounters) save.rareEncounters = {};
      for (const entry of runState.encounteredRareVariants || []) {
        const vid = typeof entry === 'string' ? entry : entry?.variantId;
        if (!vid) continue;
        if (!save.rareEncounters[vid]) save.rareEncounters[vid] = { seen: 0, survived: 0 };
        save.rareEncounters[vid].seen += 1;
      }
      const killerType = runState.killer?.type || 'stalker';
      if (save.bestiary[killerType]) {
        save.bestiary[killerType].deaths = (save.bestiary[killerType].deaths || 0) + 1;
      }
      const stakesNotes = [];
      if (lostDeepPot) {
        stakesNotes.push(
          `Lost unbanked ${lostDeepPot.floors}-floor Deep Shift pot ($${lostDeepPot.cash}, ${lostDeepPot.scrap}⚙, ${lostDeepPot.cores}◆).`
        );
      }
      if (stakes.insuredSaved) {
        stakesNotes.push(`Rig Insurance drone recovered ${stakes.preservedCount} belt item(s).`);
      } else if (stakes.lostCount > 0) {
        stakesNotes.push(`${stakes.lostCount} uninsured belt item(s) lost on KIA (Safe Room Stash intact).`);
      }
      if (stakes.wagerForfeited) {
        stakesNotes.push(`High-Stakes Wager (${stakes.wagerForfeited.name}) forfeited.`);
      }
      if (stakes.pityScrap > 0) {
        stakesNotes.push(`Recovered +${stakes.pityScrap}⚙ Salvage Scrap from rig telemetry.`);
      }
      if (runState && stakesNotes.length > 0) {
        const baseReason =
          runState.deathReason || 'Killed in the dark. All unextracted bag loot was lost.';
        runState.deathReason = `${baseReason} ${stakesNotes.join(' ')}`;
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

function openDeepShiftDecisionModal() {
  if (!deepShiftState || !deepShiftOverlay) {
    if (deepShiftState) finalizeExtractionBatch(deepShiftState.floors);
    return;
  }
  audio.setAmbient(false);
  setGameplayChromeVisible(false);
  hideAllOverlays();

  const lastFloor = deepShiftState.floors[deepShiftState.floors.length - 1];
  const cs = deepShiftState.carryState || {};
  const preview = computeDeepShiftFloorPreview({
    currentFloorIndex: deepShiftState.floorIndex,
    currentSector: lastFloor.prevSector,
    threatTier: lastFloor.cfg.threatTier || 1,
    unbankedCash: deepShiftState.unbankedCash,
    unbankedScrap: deepShiftState.unbankedScrap,
    unbankedCores: deepShiftState.unbankedCores,
    fullShieldTalent: Boolean(cs.fullShieldTalent),
  });

  if (deepShiftTag) {
    deepShiftTag.textContent = `FLOOR ${String(preview.currentFloorIndex).padStart(2, '0')} CLEARED · ${preview.currentMult.toFixed(2)}× CHAIN`;
  }
  if (deepShiftRigChip) {
    deepShiftRigChip.textContent = `RIG ${cs.hp || 1}/${cs.maxHp || 2} · BAT ${Math.round(cs.battery || 0)}%`;
  }
  if (deepShiftTitle) {
    deepShiftTitle.textContent = `SECTOR ${String(lastFloor.prevSector).padStart(2, '0')} LIFT SECURED`;
  }
  if (deepShiftSubtitle) {
    deepShiftSubtitle.textContent =
      preview.currentFloorIndex === 1
        ? 'Bank your haul safely to the Armory, or stay in the lift and descend straight into the next sector for a 1.35× Deep Shift multiplier!'
        : `You are ${preview.currentFloorIndex} floors deep! Bank everything now, or gamble the entire unbanked pot on Floor ${preview.nextFloorIndex} (${preview.nextMult.toFixed(2)}×).`;
  }
  if (deepShiftPotGrid) {
    deepShiftPotGrid.replaceChildren(
      createEl('div', 'deep-pot-cell', null),
      createEl('div', 'deep-pot-cell', null),
      createEl('div', 'deep-pot-cell', null)
    );
    const cells = deepShiftPotGrid.children;
    cells[0].append(createEl('span', '', 'UNBANKED CREDITS'), createEl('strong', '', `$${preview.unbankedCash}`));
    cells[1].append(createEl('span', '', 'UNBANKED SCRAP'), createEl('strong', 'scrap-val', `${preview.unbankedScrap}⚙`));
    cells[2].append(createEl('span', '', 'UNBANKED CORES'), createEl('strong', 'core-val', `${preview.unbankedCores}◆`));
  }
  if (deepShiftNextCard) {
    deepShiftNextCard.replaceChildren();
    const coreTxt = preview.bonusCoreNext > 0 ? ` +${preview.bonusCoreNext}◆ Chain Core` : '';
    deepShiftNextCard.append(
      createEl(
        'strong',
        '',
        `NEXT DESCENT: SECTOR ${String(preview.nextSector).padStart(2, '0')} · ${preview.nextMult.toFixed(2)}× PAYOUT${coreTxt}`
      ),
      createEl(
        'p',
        'upgrade-desc',
        `Lift restores +${preview.shieldRecovery} Rig Shield & +${preview.batteryRecoveryPct}% Battery. Remaining Belt carries over. Dying forfeits the ENTIRE unbanked pot above!`
      )
    );
  }
  if (btnDeepBankExtract) {
    btnDeepBankExtract.textContent = `BANK $${preview.unbankedCash} + ${preview.unbankedScrap}⚙ + ${preview.unbankedCores}◆ & EXTRACT`;
  }
  if (btnDeepDescend) {
    btnDeepDescend.textContent = `DESCEND TO S${String(preview.nextSector).padStart(2, '0')} (${preview.nextMult.toFixed(2)}×)`;
  }

  deepShiftOverlay.classList.remove('hidden');
  syncBodyState();
}

function finalizeExtractionBatch(floors) {
  if (!Array.isArray(floors) || floors.length === 0) return;
  deepShiftState = null;

  let totalCash = 0;
  let totalScrap = 0;
  let totalCores = 0;
  let totalBaseBag = 0;
  let totalSurplusBonus = 0;
  let totalContractBonus = 0;
  let totalWagerBonusCash = 0;
  let totalStreakBonus = 0;
  let totalCloseCallBonus = 0;
  let totalObjectiveBonus = 0;
  let totalRareBonus = 0;
  let totalBossBounty = 0;
  let totalCloseCalls = 0;
  let totalXp = 0;
  let anyFirstClearCore = false;
  let anyFarmingPenalty = false;
  let lastWagerResult = null;

  const firstFloor = floors[0];
  const lastFloor = floors[floors.length - 1];
  const suitKey = lastFloor.suitKey || save.equippedSuit || 'scavenger';
  if (!save.operatorXp) save.operatorXp = {};
  const oldLv = getOperatorLevelInfo(save.operatorXp[suitKey] || 0).level;

  let weeklyGhost = 0;
  let weeklyObjectives = 0;
  let weeklyDirectiveExtracts = 0;
  let masteryHighThreat = 0;
  let masteryApexFeats = 0;

  for (const fl of floors) {
    const { prevSector, cfg, rewards } = fl;
    totalCash += rewards.totalCash;
    totalScrap += rewards.scrapEarned || 0;
    totalCores += rewards.coresEarned || 0;
    totalBaseBag += rewards.baseBag;
    totalSurplusBonus += rewards.surplusBonus || 0;
    totalContractBonus += rewards.contractBonus || 0;
    totalWagerBonusCash += rewards.wagerBonusCash || 0;
    totalStreakBonus += rewards.streakBonus || 0;
    totalCloseCallBonus += rewards.closeCallBonus || 0;
    totalObjectiveBonus += rewards.objectiveBonus || 0;
    totalRareBonus += rewards.rareBonus || 0;
    totalBossBounty += rewards.bossBounty || 0;
    totalCloseCalls += fl.closeCalls || 0;
    totalXp += rewards.xpGain || 0;
    if (rewards.firstClearCoreAwarded) anyFirstClearCore = true;
    if (rewards.farmingPenaltyApplied) anyFarmingPenalty = true;
    if (rewards.wagerResult?.active) lastWagerResult = rewards.wagerResult;

    if (prevSector > 0) {
      save.streak = (save.streak || 0) + 1;
      save.bestStreak = Math.max(save.bestStreak || 0, save.streak);
      const prevStars = save.sectorStars?.[String(prevSector)] || 0;
      if (!save.sectorStars) save.sectorStars = {};
      save.sectorStars[String(prevSector)] = Math.max(prevStars, rewards.earnedStars);

      if (!save.clearedSectors) save.clearedSectors = {};
      const wasCleared = Boolean(save.clearedSectors[String(prevSector)]);
      save.clearedSectors[String(prevSector)] = true;
      if (!wasCleared) {
        const unlockedCh = STORY_CHAPTER_DEFS.find((c) => c.reqSector === prevSector);
        if (unlockedCh) {
          showToast(`NEW STORY FILE UNLOCKED: ${unlockedCh.code} — ${unlockedCh.title}!`, 4.6);
        }
      }
      if (rewards.firstClearCoreAwarded) {
        if (!save.firstClearCores) save.firstClearCores = {};
        save.firstClearCores[String(prevSector)] = true;
      }

      if (rewards.wagerResult?.active) {
        if (rewards.wagerResult.won) {
          const cTxt = rewards.wagerResult.coresWon > 0 ? ` & +${rewards.wagerResult.coresWon}◆` : '';
          showToast(
            `BOUNTY WAGER WON! +$${rewards.wagerResult.cashWon}, +${rewards.wagerResult.scrapWon}⚙${cTxt}`,
            4.2
          );
        } else {
          showToast(
            `Bounty Wager missed (${rewards.wagerResult.contract?.shortRule || 'condition not met'}).`,
            3.4
          );
        }
      }
    }

    if (!save.recoveredRelics) save.recoveredRelics = {};
    for (const relicId of fl.collectedRelics || []) {
      save.recoveredRelics[relicId] = (save.recoveredRelics[relicId] || 0) + 1;
    }
    if (!save.recoveredDocuments) save.recoveredDocuments = {};
    for (const docId of fl.collectedDocuments || []) {
      save.recoveredDocuments[docId] = true;
    }
    if (!save.rareEncounters) save.rareEncounters = {};
    for (const vid of fl.encounteredRareIds || []) {
      if (!save.rareEncounters[vid]) save.rareEncounters[vid] = { seen: 0, survived: 0 };
      save.rareEncounters[vid].seen += 1;
      save.rareEncounters[vid].survived += 1;
    }
    if (fl.objectiveCompleted) {
      save.stats.objectivesCompleted = (save.stats.objectivesCompleted || 0) + 1;
      weeklyObjectives += 1;
    }
    save.stats.secretsFound = (save.stats.secretsFound || 0) + (fl.secretsBreached || 0);
    save.stats.bossPylonsUsed = (save.stats.bossPylonsUsed || 0) + (fl.pylonsDischargedCount || 0);
    save.stats.trapsDisarmed = (save.stats.trapsDisarmed || 0) + (fl.disarmCount || 0);
    save.stats.terminalsHacked = (save.stats.terminalsHacked || 0) + (fl.hackCount || 0);
    if (fl.usedVault) {
      save.stats.vaultsOpened = (save.stats.vaultsOpened || 0) + 1;
      markWorldObjectDiscovered('keycard_vault');
    }
    save.stats.closeCalls = (save.stats.closeCalls || 0) + (fl.closeCalls || 0);

    if (prevSector > 0) {
      if (fl.stalkerAlerts === 0) weeklyGhost += 1;
      if ((cfg.directives || []).length > 0) weeklyDirectiveExtracts += 1;
      if ((cfg.threatTier || 1) >= 2 || (cfg.directives || []).length > 0) masteryHighThreat += 1;
      if (cfg.isBossSector || (fl.encounteredRareIds || []).length > 0 || (rewards.overQuotaTier || 0) >= 3) {
        masteryApexFeats += 1;
      }

      advanceMissions({
        extracts: 1,
        bagValue: rewards.baseBag,
        ghostExtracts: fl.stalkerAlerts === 0 ? 1 : 0,
        flawlessExtracts: fl.hp >= fl.maxHp ? 1 : 0,
        overQuotaExtracts: (rewards.surplus || 0) >= 100 ? 1 : 0,
        dailyExtracts: fl.isDaily ? 1 : 0,
      });
    }
  }

  if (lastFloor.prevSector > 0) {
    save.activeBountyContract = null;
    advanceBlackMarketAfterShift(save);

    if (floors.length >= 2) {
      save.deepShiftBestChain = Math.max(save.deepShiftBestChain || 0, floors.length);
      save.deepShiftTotalFloors = (save.deepShiftTotalFloors || 0) + floors.length;
    }

    missionsManager.advanceWeeklyAndMastery({
      weekly: {
        extract: floors.length,
        deep_chain: floors.length >= 2 ? 1 : 0,
        ghost_extract: weeklyGhost,
        objective: weeklyObjectives,
        directive_extract: weeklyDirectiveExtracts,
        cash_hauled: totalBaseBag,
      },
      mastery: {
        ghost_extracts: weeklyGhost,
        deep_floors: floors.length >= 2 ? floors.length : 0,
        high_threat_extracts: masteryHighThreat,
        apex_feats: masteryApexFeats,
      },
    });
  }

  save.bankedCash += totalCash;
  save.salvageScrap = (save.salvageScrap || 0) + totalScrap;
  save.relicCores = (save.relicCores || 0) + totalCores;
  save.totalExtracts += floors.length;

  save.operatorXp[suitKey] = (save.operatorXp[suitKey] || 0) + totalXp;
  const newLv = getOperatorLevelInfo(save.operatorXp[suitKey]).level;
  if (newLv > oldLv) {
    showToast(`OPERATOR LEVEL UP! LV.${newLv} (Check Talent Tree in Armory!)`, 4.2);
  }

  lastReport = {
    status: 'EXTRACTED',
    sector: lastFloor.prevSector,
    biome: lastFloor.cfg.biome.name,
    contractName: lastFloor.rewards.contractName,
    baseBag: totalBaseBag,
    surplusBonus: totalSurplusBonus,
    overQuotaTier: lastFloor.rewards.overQuotaTier,
    overQuotaLabel: lastFloor.rewards.overQuotaLabel,
    contractBonus: totalContractBonus,
    wagerResult: lastWagerResult,
    wagerBonusCash: totalWagerBonusCash,
    streakBonus: totalStreakBonus,
    closeCallBonus: totalCloseCallBonus,
    objectiveBonus: totalObjectiveBonus,
    rareBonus: totalRareBonus,
    bossBounty: totalBossBounty,
    coresEarned: totalCores,
    scrapEarned: totalScrap,
    firstClearCoreAwarded: anyFirstClearCore,
    farmingPenaltyApplied: anyFarmingPenalty,
    threatTier: lastFloor.cfg.threatTier || 1,
    deepFloorsCleared: floors.length,
    earnedStars: lastFloor.rewards.earnedStars,
    xpGain: totalXp,
    oldLevel: oldLv,
    newLevel: newLv,
    leveledUp: newLv > oldLv,
    suitKey,
    isDaily: firstFloor.isDaily,
    cash: totalCash,
    closeCalls: totalCloseCalls,
  };

  if (lastFloor.prevSector === 0) {
    save.tutorialDone = true;
    markWorldObjectDiscovered('cctv_terminal');
    markWorldObjectDiscovered('steam_vent_glass');
    currentSector = 1;
  } else if (firstFloor.isDaily) {
    const today = getDailyDateKey();
    if (save.dailyBest.dateKey !== today || totalCash > save.dailyBest.score) {
      save.dailyBest = { dateKey: today, score: totalCash, extracted: true };
    }
    currentSector = 1;
    isDailyMode = false;
  } else {
    currentSector = lastFloor.prevSector + 1;
    if (currentSector > save.bestSector) save.bestSector = currentSector;
  }

  evaluateAchievements(totalCash, lastFloor.prevSector);
  writeSave(save);
  renderShop('EXTRACTED');
  syncBodyState();
}

const perfMonitor = createPerformanceMonitor({ windowSize: 120, spikeThresholdMs: 25 });
let frameSimMsAccum = 0;

const simLoop = createFixedTimestepLoop({
  fixedDt: FIXED_DT,
  shouldStep: () =>
    Boolean(runState && (runState.phase === 'PLAYING' || runState.phase === 'DYING') && !runState.paused),
  onCapture: () => captureSimulationSnapshot(runState),
  onStep: (fixedDt) => {
    if (!runState) return;
    const simStart = performance.now();
    if (runState.phase === 'PLAYING' && !runState.paused) {
      audio.maybePlayAmbientCreak(fixedDt);
      audio.updateMusic(fixedDt, runState.chaseIntensity || 0);
    }
    const input = inputManager.computeSimulationInput(runState, fixedDt);
    const events = stepSimulation(runState, input, fixedDt);
    handleEvents(events);
    if (runState && runState.phase === 'PLAYING' && !runState.paused) {
      const closeness = Math.max(0, 1 - (runState.closestMonsterDist || 999) / 360);
      audio.updateTension(closeness);
      const beamGlitch = computeFlashlightGlitchState(runState, runState.time || 0);
      audio.updateFlashlightStatic(beamGlitch, fixedDt);
      if (document.body.dataset.beamGlitch !== beamGlitch.cause) {
        document.body.dataset.beamGlitch = beamGlitch.cause;
      }
      const roundedIntensity = beamGlitch.active ? beamGlitch.intensity.toFixed(2) : '0';
      if (document.body.dataset.beamGlitchIntensity !== roundedIntensity) {
        document.body.dataset.beamGlitchIntensity = roundedIntensity;
      }
      if (currentSector > 0) {
        autosaveTimer += fixedDt;
        if (autosaveTimer >= 6) {
          autosaveTimer = 0;
          saveMidRun(serializeRunState(runState));
        }
      }
    } else {
      audio.updateFlashlightStatic(null, fixedDt);
      if (document.body.dataset.beamGlitch !== 'none') {
        document.body.dataset.beamGlitch = 'none';
        document.body.dataset.beamGlitchIntensity = '0';
      }
    }
    frameSimMsAccum += performance.now() - simStart;
  },
  onRender: (renderDt, alpha, _steps, prevSnap) => {
    if (!runState) return;
    applyRenderInterpolation(runState, prevSnap, alpha);
    const renderStart = performance.now();
    if (renderer.devPerfOverlay) {
      renderer.perfSummary = perfMonitor.getSummary();
    }
    renderer.render(runState, renderDt);
    minimapOverlay.render(runState, performance.now() / 1000);
    const renderMs = performance.now() - renderStart;

    let hudMs = 0;
    if (runState.phase === 'PLAYING') {
      const hudStart = performance.now();
      updateHUD();
      hudMs = performance.now() - hudStart;
    }

    perfMonitor.recordFrame({
      frameMs: renderDt * 1000,
      simMs: frameSimMsAccum,
      renderMs,
      hudMs,
      meta: renderer.frameStats,
    });
    frameSimMsAccum = 0;
  },
});

function tick(now) {
  const frameDt = Math.min(0.25, Math.max(0.0005, (now - lastTs) / 1000));
  lastTs = now;

  hudManager.tickTimers(frameDt);

  if (runState && (runState.phase === 'PLAYING' || runState.phase === 'DYING')) {
    simLoop.advance(frameDt);
  } else {
    simLoop.reset();
    if (!titleOverlay.classList.contains('hidden')) {
      renderer.renderAttractBackdrop(now / 1000);
    }
    audio.setLobbyMusic(true);
  }

  requestAnimationFrame(tick);
}

// === INPUT & LIFECYCLE LISTENERS ===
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

// Unlock Web Audio cleanly on the very first user gesture (pointer or keyboard)
const unlockAudioOnFirstGesture = () => {
  audio.unlock({ fromGesture: true });
};
window.addEventListener('pointerdown', unlockAudioOnFirstGesture, { passive: true });
window.addEventListener('keydown', unlockAudioOnFirstGesture, { passive: true });

// Global Tactile UI Sound Feedback on all menu & tab buttons
document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest ? e.target.closest('button, a.dock-btn') : null;
  if (!btn || btn.disabled) return;
  audio.unlock({ fromGesture: true });
  const isAccent = btn.classList.contains('cta-play') || btn.classList.contains('btn-primary');
  audio.playUiTap(isAccent);
});

function handleAppBackgrounded() {
  inputManager.clearKeys();
  flushMidRunProgress();
  audio.suspend();
  if (runState && runState.phase === 'PLAYING' && !runState.paused) {
    togglePause(true);
  }
}

function handleAppForegrounded() {
  lastTs = performance.now();
  audio.resume();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) handleAppBackgrounded();
  else handleAppForegrounded();
});

window.addEventListener('blackout:app-pause', handleAppBackgrounded);
window.addEventListener('blackout:app-resume', handleAppForegrounded);

function getTopOpenOverlayKey() {
  if (deepShiftOverlay && !deepShiftOverlay.classList.contains('hidden')) return 'deepShift';
  if (sectorMapOverlay && !sectorMapOverlay.classList.contains('hidden')) return 'sectorMap';
  if (missionsOverlay && !missionsOverlay.classList.contains('hidden')) return 'missions';
  if (storyOverlay && !storyOverlay.classList.contains('hidden')) {
    if (storyReaderPane && !storyReaderPane.classList.contains('hidden')) return 'storyReader';
    return 'storyArchive';
  }
  if (codexOverlay && !codexOverlay.classList.contains('hidden')) return 'codex';
  if (guideOverlay && !guideOverlay.classList.contains('hidden')) return 'guide';
  if (safeRoomOverlay && !safeRoomOverlay.classList.contains('hidden')) return 'safeRoom';
  if (settingsOverlay && !settingsOverlay.classList.contains('hidden')) return 'settings';
  if (shopOverlay && !shopOverlay.classList.contains('hidden')) return 'shop';
  if (deathOverlay && !deathOverlay.classList.contains('hidden')) return 'death';
  return null;
}

function handleAndroidBackNavigation() {
  const nowMs = Date.now();
  const isPlaying = Boolean(runState && runState.phase === 'PLAYING');
  const isPaused = Boolean(runState && runState.paused);
  const decision = resolveAndroidBackAction({
    activeOverlay: getTopOpenOverlayKey(),
    isPlaying,
    isPaused,
    nowMs,
    lastLobbyBackMs: lastAndroidBackExitAt || -Infinity,
  });

  if (decision.action === 'close_overlay') {
    const target = decision.target;
    if (target === 'deepShift') {
      showToast('Choose BANK & EXTRACT or DESCEND DEEPER.', 2.2);
      return;
    }
    if (target === 'storyReader') {
      renderStoryArchive();
      return;
    }
    if (target === 'guide') {
      btnCloseGuide?.click();
      return;
    }
    if (target === 'safeRoom') {
      safeRoomManager.closeSafeRoom();
      syncBodyState();
      return;
    }
    if (target === 'settings') {
      closeSettingsModal();
      syncBodyState();
      return;
    }
    if (target === 'death') {
      document.getElementById('btnDeathLobby')?.click();
      return;
    }
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
    syncBodyState();
    return;
  }

  if (decision.action === 'pause_game') {
    togglePause(true);
    return;
  }
  if (decision.action === 'resume_game') {
    togglePause(false);
    return;
  }
  if (decision.action === 'confirm_exit') {
    lastAndroidBackExitAt = decision.nextLastLobbyBackMs;
    showToast('Press Back again to exit BLACKOUT SHIFT', 2.2);
    return;
  }
  if (decision.action === 'exit_app') {
    flushMidRunProgress();
    writeSave(save);
    try {
      window.BlackoutAndroid?.exitApp?.();
    } catch {
      // Browser environment fallback
    }
  }
}

window.addEventListener('blackout:android-back', handleAndroidBackNavigation);

window.addEventListener('pagehide', () => {
  inputManager.clearKeys();
  flushMidRunProgress();
  audio.suspend();
});

inputManager.bindEvents();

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
  minimapOverlay.toggleVisible();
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

btnAbortRun.addEventListener('click', () => {
  const risky = isShiftAbandonRisky();
  if (risky && !abortConfirmPending) {
    abortConfirmPending = true;
    btnAbortRun.textContent = 'CONFIRM ABANDON? (FORFEITS BELT, WAGER & POT)';
    return;
  }
  abortConfirmPending = false;
  if (risky) {
    const stakes = resolveDeathLoadoutStakes(save, false, {
      sector: currentSector,
      threatTier: runState?.sectorConfig?.threatTier || 1,
      abandoned: true,
    });
    advanceBlackMarketAfterShift(save);
    deepShiftState = null;
    writeSave(save);
    const beltMsg = stakes.insuredSaved
      ? `Insurance saved ${stakes.preservedCount} belt item(s)`
      : stakes.lostCount > 0
        ? `${stakes.lostCount} uninsured belt item(s) lost`
        : 'Empty belt';
    showToast(`Shift abandoned: ${beltMsg}, streak reset (+${stakes.pityScrap}⚙).`, 3.4);
  }
  if (runState) runState.paused = false;
  runState = null;
  deepShiftState = null;
  clearMidRun();
  audio.setAmbient(false);
  setGameplayChromeVisible(false);
  hideAllOverlays();
  refreshTitleUI();
  titleOverlay.classList.remove('hidden');
});

if (btnDeepBankExtract) {
  btnDeepBankExtract.addEventListener('click', () => {
    audio.unlock();
    audio.setLobbyMusic(true);
    if (deepShiftState && deepShiftState.floors.length > 0) {
      finalizeExtractionBatch(deepShiftState.floors);
    }
  });
}

if (btnDeepDescend) {
  btnDeepDescend.addEventListener('click', () => {
    audio.unlock();
    if (!deepShiftState || deepShiftState.floors.length === 0) return;
    const lastFl = deepShiftState.floors[deepShiftState.floors.length - 1];
    deepShiftState.floorIndex += 1;
    startSector(lastFl.prevSector + 1, false, {
      deepChain: true,
      carryState: deepShiftState.carryState,
    });
  });
}

if (btnResumeRun) btnResumeRun.addEventListener('click', activateSecondaryShift);
if (btnStartRun) btnStartRun.addEventListener('click', activatePrimaryShift);
if (btnOpenSafeRoom) {
  btnOpenSafeRoom.addEventListener('click', () => {
    audio.unlock();
    safeRoomManager.openSafeRoom('title', 'vault');
  });
}
if (btnShopSafeRoom) {
  btnShopSafeRoom.addEventListener('click', () => {
    audio.unlock();
    safeRoomManager.openSafeRoom('shop', 'customize');
  });
}
if (tabSafeVault) tabSafeVault.addEventListener('click', () => safeRoomManager.switchSafeRoomTab('vault'));
if (tabSafeIntel) tabSafeIntel.addEventListener('click', () => safeRoomManager.switchSafeRoomTab('intel'));
if (tabSafeSpecimens) tabSafeSpecimens.addEventListener('click', () => safeRoomManager.switchSafeRoomTab('specimens'));
if (tabSafeCustomize) tabSafeCustomize.addEventListener('click', () => safeRoomManager.switchSafeRoomTab('customize'));
if (btnCloseSafeRoom) btnCloseSafeRoom.addEventListener('click', () => safeRoomManager.closeSafeRoom());
if (btnSafeRoomArmory) {
  btnSafeRoomArmory.addEventListener('click', () => {
    audio.unlock();
    safeRoomManager.stopPreview();
    renderShop('PREP', 'suits');
  });
}
btnDailyRun.addEventListener('click', () => startSector(1, true));
btnTutorialRun.addEventListener('click', () => startSector(0, false));
document.getElementById('btnOpenShopFromTitle').addEventListener('click', () => {
  audio.unlock();
  currentSector = 1;
  renderShop('PREP', 'featured');
});
if (btnQuickMale) {
  btnQuickMale.addEventListener('click', () => {
    audio.unlock();
    save.ownedSuits.scavenger = true;
    save.equippedSuit = 'scavenger';
    loadOperatorSuitAsset('scavenger');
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
    loadOperatorSuitAsset('medic');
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
  btnQuickRestock.addEventListener('click', () => shopManager.quickRestock());
}
if (btnRerollMarket) {
  btnRerollMarket.addEventListener('click', () => shopManager.rerollMarket());
}
if (tabShopFeatured) tabShopFeatured.addEventListener('click', () => switchShopTab('featured'));
tabShopSuits.addEventListener('click', () => switchShopTab('suits'));
if (tabShopTalents) tabShopTalents.addEventListener('click', () => switchShopTab('talents'));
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
  btnClaimDailySweep.addEventListener('click', () => missionsManager.claimDailySweep());
}
if (btnClaimWeeklySweep) {
  btnClaimWeeklySweep.addEventListener('click', () => missionsManager.claimWeeklySweep());
}
if (tabOpsDaily) tabOpsDaily.addEventListener('click', () => missionsManager.switchOpsTab('daily'));
if (tabOpsWeekly) tabOpsWeekly.addEventListener('click', () => missionsManager.switchOpsTab('weekly'));
if (tabOpsMastery) tabOpsMastery.addEventListener('click', () => missionsManager.switchOpsTab('mastery'));
if (btnCloseMissions) {
  btnCloseMissions.addEventListener('click', () => {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  });
}
const deployFromOperations = () => {
  audio.unlock();
  audio.playClick(true);
  hideAllOverlays();
  const targetSec = Math.min(6, Math.max(1, save.bestSector || 1));
  startSector(targetSec, false);
};
if (btnMissionsDeploy) btnMissionsDeploy.addEventListener('click', deployFromOperations);
if (btnOpsQuickDeploy) btnOpsQuickDeploy.addEventListener('click', deployFromOperations);
document.getElementById('btnCloseMissionsTop')?.addEventListener('click', () => btnCloseMissions?.click());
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
document.getElementById('btnCloseSectorMapTop')?.addEventListener('click', () => btnCloseSectorMap?.click());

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
document.getElementById('btnCloseStoryTop')?.addEventListener('click', () => btnCloseStory?.click());
if (btnStoryBackList) {
  btnStoryBackList.addEventListener('click', () => renderStoryArchive());
}
if (btnStoryNext) {
  btnStoryNext.addEventListener('click', () => metaModalsManager.nextStoryChapter());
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
document.getElementById('btnCloseCodexTop')?.addEventListener('click', () => btnCloseCodex?.click());

function openSettingsModal(returnTo) {
  settingsReturnTo = returnTo;
  resetConfirmPending = false;
  if (btnResetSave) btnResetSave.textContent = 'Reset Save';
  if (saveBackupStatus) {
    saveBackupStatus.textContent = '';
    saveBackupStatus.classList.remove('is-error', 'is-ok');
  }
  switchSettingsTab('controls');
  applySettings();
  if (returnTo === 'title') hideAllOverlays();
  else pauseOverlay.classList.add('hidden');
  settingsOverlay.classList.remove('hidden');
}

function closeSettingsModal() {
  audioSpectrumViz.stop();
  settingsOverlay.classList.add('hidden');
  if (settingsReturnTo === 'pause' && runState && runState.phase === 'PLAYING') {
    pauseOverlay.classList.remove('hidden');
  } else {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  }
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
  btnWorldCtxAll.addEventListener('click', () => worldObjectsManager.setContext('all'));
}
if (btnWorldCtxTraining) {
  btnWorldCtxTraining.addEventListener('click', () => worldObjectsManager.setContext('training'));
}
btnGuideStartTraining.addEventListener('click', () => startSector(0, false));
btnCloseGuide.addEventListener('click', () => {
  guideOverlay.classList.add('hidden');
  if (worldObjectsManager.getGuideReturnTo() === 'pause' && runState && runState.phase === 'PLAYING') {
    pauseOverlay.classList.remove('hidden');
  } else {
    hideAllOverlays();
    refreshTitleUI();
    titleOverlay.classList.remove('hidden');
  }
});
document.getElementById('btnCloseGuideTop')?.addEventListener('click', () => btnCloseGuide?.click());

btnOpenSettings.addEventListener('click', () => openSettingsModal('title'));
btnPauseSettings.addEventListener('click', () => openSettingsModal('pause'));

if (tabSetControls) tabSetControls.addEventListener('click', () => switchSettingsTab('controls'));
if (tabSetAudio) tabSetAudio.addEventListener('click', () => switchSettingsTab('audio'));
if (tabSetDisplay) tabSetDisplay.addEventListener('click', () => switchSettingsTab('display'));
if (tabSetPrivacy) tabSetPrivacy.addEventListener('click', () => switchSettingsTab('privacy'));

function setBackupFeedback(msg, isError = false) {
  if (!saveBackupStatus) return;
  saveBackupStatus.textContent = msg;
  saveBackupStatus.classList.toggle('is-error', isError);
  saveBackupStatus.classList.toggle('is-ok', !isError && Boolean(msg));
}

if (btnExportSave) {
  btnExportSave.addEventListener('click', () => {
    try {
      const code = encodeSaveBackup(save);
      if (saveBackupInput) {
        saveBackupInput.value = code;
        saveBackupInput.focus();
        saveBackupInput.select();
      }
      setBackupFeedback('Backup code ready. Copy and store safely.', false);
    } catch {
      setBackupFeedback('Could not generate backup code.', true);
    }
  });
}

if (btnCopySaveCode) {
  btnCopySaveCode.addEventListener('click', async () => {
    let code = saveBackupInput ? saveBackupInput.value.trim() : '';
    if (!code) {
      code = encodeSaveBackup(save);
      if (saveBackupInput) saveBackupInput.value = code;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(code);
        setBackupFeedback('Backup code copied to clipboard.', false);
        showToast('Save backup code copied.', 2.2);
      } else {
        if (saveBackupInput) {
          saveBackupInput.focus();
          saveBackupInput.select();
        }
        setBackupFeedback('Code selected — copy manually.', false);
      }
    } catch {
      if (saveBackupInput) {
        saveBackupInput.focus();
        saveBackupInput.select();
      }
      setBackupFeedback('Code selected — copy manually.', false);
    }
  });
}

if (btnImportSave) {
  btnImportSave.addEventListener('click', () => {
    const rawCode = saveBackupInput ? saveBackupInput.value : '';
    const parsed = decodeSaveBackup(rawCode);
    if (!parsed.ok) {
      setBackupFeedback(parsed.error || 'Invalid backup code.', true);
      return;
    }
    save = parsed.save;
    writeSave(save);
    loadOperatorSuitAsset(save.equippedSuit || 'scavenger');
    applySettings();
    refreshTitleUI();
    syncSettingsLabels();
    setBackupFeedback('Save restored successfully!', false);
    showToast('Progress restored from backup code.', 2.8);
  });
}

if (segQuality) {
  segQuality.querySelectorAll('.seg-opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      save.settings.graphics = opt.dataset.val || 'high';
      writeSave(save);
      audio.playUiTap(true);
      applySettings();
    });
  });
}
if (segTouchControls) {
  segTouchControls.querySelectorAll('.seg-opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      save.settings.touchControls = normalizeTouchControlsPref(opt.dataset.val);
      save.settings.mobileControlsV2 = true;
      writeSave(save);
      audio.playUiTap(true);
      applySettings();
    });
  });
}
if (setAutoAimWalk) {
  setAutoAimWalk.addEventListener('click', () => {
    save.settings.autoAimWalk = save.settings.autoAimWalk === false;
    writeSave(save);
    audio.playToggle(save.settings.autoAimWalk);
    applySettings();
  });
}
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
    audio.playToggle(save.settings.radioComms);
    applySettings();
  });
}
setLeftHanded.addEventListener('click', () => {
  save.settings.leftHanded = !save.settings.leftHanded;
  writeSave(save);
  audio.playToggle(save.settings.leftHanded);
  applySettings();
});
setHaptics.addEventListener('click', () => {
  save.settings.haptics = save.settings.haptics === false;
  writeSave(save);
  audio.playToggle(save.settings.haptics);
  applySettings();
});
setFps.addEventListener('click', () => {
  save.settings.showFps = !save.settings.showFps;
  writeSave(save);
  audio.playToggle(save.settings.showFps);
  applySettings();
});
btnResetSave.addEventListener('click', () => {
  if (!resetConfirmPending) {
    resetConfirmPending = true;
    btnResetSave.textContent = 'Confirm Reset';
    return;
  }
  save = resetSave();
  clearMidRun();
  resetConfirmPending = false;
  btnResetSave.textContent = 'Reset Save';
  applySettings();
  refreshTitleUI();
  showToast('Save data wiped.', 2.6);
});
btnCloseSettings.addEventListener('click', closeSettingsModal);
if (btnCloseSettingsTop) btnCloseSettingsTop.addEventListener('click', closeSettingsModal);

function handleRestockAndRedeploy(targetSector, daily = false) {
  audio.unlock();
  const res = restockBeltFromStash(save, lastDeployedKit);
  if (res.restocked > 0) {
    writeSave(save);
    audio.playPurchase();
    showToast(`Restocked ${res.restocked} gadget${res.restocked === 1 ? '' : 's'} from Stash — Deploying!`, 2.0);
  } else {
    showToast('Belt ready — Deploying!', 1.5);
  }
  startSector(targetSector, daily);
}

btnNextSector.addEventListener('click', () => startSector(currentSector, false));
if (btnRestockRedeploy) {
  btnRestockRedeploy.addEventListener('click', () => handleRestockAndRedeploy(currentSector, false));
}

document.getElementById('btnBackTitle').addEventListener('click', () => {
  hideAllOverlays();
  refreshTitleUI();
  titleOverlay.classList.remove('hidden');
});

document.getElementById('btnRetryRun').addEventListener('click', () => {
  startSector(currentSector === 0 ? 0 : 1, isDailyMode);
});
if (btnDeathRestock) {
  btnDeathRestock.addEventListener('click', () => {
    handleRestockAndRedeploy(currentSector === 0 ? 0 : 1, isDailyMode);
  });
}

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
  window.addEventListener('load', async () => {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      const registration = await navigator.serviceWorker.register('./sw.js', {
        updateViaCache: 'none',
      });

      const activateWaiting = (worker) => {
        if (worker && hadController) worker.postMessage({ type: 'SKIP_WAITING' });
      };
      activateWaiting(registration.waiting);

      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            worker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController) return;
        try {
          if (sessionStorage.getItem('bs-sw-reloaded') === '1') return;
          sessionStorage.setItem('bs-sw-reloaded', '1');
        } catch (err) {
          return;
        }
        location.reload();
      });
    } catch (err) {
      // The game still runs from the bundled assets if registration fails.
    }
  });
}

applySettings();
refreshTitleUI();
renderWorldObjectsPanel();

const urlParams = new URLSearchParams(window.location.search);
renderer.devPerfOverlay = urlParams.get('perf') === '1';

// Dev-only performance inspection handle for chrome://inspect and automated profiling
window.__BLACKOUT_PERF__ = {
  getSummary: () => perfMonitor.getSummary(),
  reset: () => perfMonitor.reset(),
  toggleOverlay: (on) => {
    renderer.devPerfOverlay = on === undefined ? !renderer.devPerfOverlay : Boolean(on);
    return renderer.devPerfOverlay;
  },
  setQuality: (q) => {
    renderer.setQuality(q);
    return renderer.quality;
  },
};

if (urlParams.get('autostart') === '1') {
  const rawSec = urlParams.get('sector');
  const parsedSec = rawSec !== null && rawSec !== '' ? Number(rawSec) : 1;
  const reqSec = Number.isFinite(parsedSec) ? Math.max(0, Math.min(8, parsedSec)) : 1;
  startSector(reqSec, false);
  const rawBat = urlParams.get('battery');
  if (rawBat !== null && rawBat !== '' && runState?.player) {
    const parsedBat = Number(rawBat);
    if (Number.isFinite(parsedBat)) {
      runState.player.battery = Math.max(1, Math.min(100, parsedBat));
    }
  }
  const rawStam = urlParams.get('stamina');
  if (rawStam !== null && rawStam !== '' && runState?.player) {
    const parsedStam = Number(rawStam);
    if (Number.isFinite(parsedStam)) {
      const pct = Math.max(1, Math.min(100, parsedStam));
      runState.player.stamina = (pct / 100) * (runState.player.maxStamina || 100);
    }
  }
  const rawBag = urlParams.get('bag');
  if (rawBag !== null && rawBag !== '' && runState?.player) {
    const parsedBag = Number(rawBag);
    if (Number.isFinite(parsedBag)) {
      const val = Math.max(0, Math.round(parsedBag));
      runState.player.scrapValue = val;
      runState.player.bagValue = val;
    }
  }
}

requestAnimationFrame(tick);
