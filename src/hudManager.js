import { getCustomizationVisuals } from './customization.js';
import { computeExtractBannerFxState, createArrivalSparkBurst } from './extractBannerFx.js';
import { formatObjectiveHudText } from './facilityObjectives.js';
import {
  buildQuotaMetBannerPlan,
  buildSectorEntryIntroPlan,
  computeHudStatChanges,
  computeOperatorPerkStatus,
  formatCompactHudBanner,
  formatCompactRadioCallout,
  getBatteryHudLevel,
  getExtractBannerTransition,
  getQuotaHudState,
  getStaminaHudLevel,
} from './hudFeedback.js';
import { resolvePinnedMissionHud } from './tacticalPolish.js';
import { computeOverQuotaMeter } from './gameplayCraft.js';
import { getOverQuotaTier } from './upgrades.js';

const HUD_PULSE_CLASSES = [
  'hud-pulse-up',
  'hud-pulse-down',
  'hud-card-up',
  'hud-card-down',
  'hud-card-milestone',
  'hud-bar-up',
  'hud-bar-down',
  'hud-perk-pulse',
];

export function getShortContextLabel(prompt) {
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
    case 'boss_locked':
      return 'LOCKED';
    case 'quota_locked':
      return 'QUOTA';
    case 'document':
      return 'SCAN';
    case 'objective_node':
      return prompt.verb || 'SYNC';
    case 'secret_wall':
      return 'BREACH';
    case 'boss_pylon':
      return 'PYLON';
    default:
      return 'USE';
  }
}

export function createHudManager({
  elements,
  audio,
  createEl,
  getSave,
  clearCoachHighlights,
}) {
  let toastTimer = 0;
  let radioTimer = 0;
  let hudPrevState = null;
  let prevExtractStage = 'IDLE';
  let prevOverQuotaTier = 0;
  let arrivalSparkLoopTimer = 0;
  let sectorIntroActive = false;
  let quotaEnterTimer = null;
  let quotaTierTimer = null;
  let bannerIntroHoldTimer = null;
  let bannerIntroExitTimer = null;
  let extractEnterTimer = null;
  let extractShiftTimer = null;
  let extractExitTimer = null;
  let lastMinimapTopPx = -1;
  const sparkCleanupTimers = new Set();
  const hudPulseTimers = new WeakMap();

  function clearBannerTimers() {
    if (bannerIntroHoldTimer) {
      clearTimeout(bannerIntroHoldTimer);
      bannerIntroHoldTimer = null;
    }
    if (bannerIntroExitTimer) {
      clearTimeout(bannerIntroExitTimer);
      bannerIntroExitTimer = null;
    }
    if (extractEnterTimer) {
      clearTimeout(extractEnterTimer);
      extractEnterTimer = null;
    }
    if (extractShiftTimer) {
      clearTimeout(extractShiftTimer);
      extractShiftTimer = null;
    }
    if (extractExitTimer) {
      clearTimeout(extractExitTimer);
      extractExitTimer = null;
    }
  }

  function clearSectorIntroTimers() {
    if (quotaEnterTimer) {
      clearTimeout(quotaEnterTimer);
      quotaEnterTimer = null;
    }
    if (quotaTierTimer) {
      clearTimeout(quotaTierTimer);
      quotaTierTimer = null;
    }
    clearBannerTimers();
    sectorIntroActive = false;
    if (elements.quotaPill) {
      elements.quotaPill.classList.remove('hud-sector-enter', 'quota-tier-shift');
      elements.quotaPill.style.removeProperty('--enter-delay');
    }
    if (elements.extractBanner) {
      elements.extractBanner.classList.remove(
        'hud-sector-enter',
        'hud-sector-exit',
        'hud-extract-enter',
        'hud-extract-exit',
        'hud-extract-stage-shift',
        'is-sector-intro',
        'is-quota-ready'
      );
      elements.extractBanner.style.removeProperty('--enter-delay');
    }
  }

  function clearExtractSparks() {
    for (const id of sparkCleanupTimers) clearTimeout(id);
    sparkCleanupTimers.clear();
    if (elements.extractSparks) elements.extractSparks.replaceChildren();
    if (elements.extractBanner) {
      elements.extractBanner.classList.remove(
        'is-arrived',
        'stage-final-hold',
        'arrival-burst',
        'hud-extract-enter',
        'hud-extract-stage-shift'
      );
      if (!sectorIntroActive) {
        elements.extractBanner.dataset.stage = 'IDLE';
      }
    }
    prevExtractStage = 'IDLE';
    arrivalSparkLoopTimer = 0;
  }

  function spawnExtractSparks(count, accentColor, secondaryColor) {
    const host = elements.extractSparks;
    if (!host) return;
    const sparks = createArrivalSparkBurst(count, Math.random, accentColor, secondaryColor);
    for (const sp of sparks) {
      const node = createEl('span', 'extract-spark');
      node.style.setProperty('--sx', `${sp.xPct}%`);
      node.style.setProperty('--sy', `${sp.yPct}%`);
      node.style.setProperty('--dx', `${sp.dx}px`);
      node.style.setProperty('--dy', `${sp.dy}px`);
      node.style.setProperty('--rot', `${sp.rotDeg}deg`);
      node.style.setProperty('--len', `${sp.length}px`);
      node.style.setProperty('--thk', `${sp.thickness}px`);
      node.style.setProperty('--dur', `${sp.durationMs}ms`);
      node.style.setProperty('--delay', `${sp.delayMs}ms`);
      node.style.setProperty('--spark-color', sp.color);
      host.appendChild(node);
      const tId = setTimeout(() => {
        sparkCleanupTimers.delete(tId);
        if (node.parentNode) node.remove();
      }, sp.durationMs + sp.delayMs + 80);
      sparkCleanupTimers.add(tId);
    }
  }

  function resetHudState() {
    hudPrevState = null;
    prevOverQuotaTier = 0;
    clearSectorIntroTimers();
    clearExtractSparks();
    document.body.classList.remove('rig-crit');
    if (elements.quotaPill) {
      elements.quotaPill.classList.remove(
        'quota-met',
        'quota-almost',
        'quota-overdrive',
        'quota-apex',
        'quota-tier-shift'
      );
      elements.quotaPill.dataset.quotaState = 'normal';
      elements.quotaPill.dataset.overQuota = 'none';
    }
    if (elements.hudPerkBadge) {
      elements.hudPerkBadge.classList.remove('hud-perk-pulse');
      elements.hudPerkBadge.dataset.perkState = 'standby';
      elements.hudPerkBadge.dataset.operator = 'scavenger';
      elements.hudPerkBadge.style.removeProperty('--perk-accent');
    }
    lastMinimapTopPx = -1;
    if (elements.minimapHud) {
      elements.minimapHud.style.removeProperty('top');
    }
    if (elements.hudQuotaBar) {
      elements.hudQuotaBar.classList.remove('almost-full');
      elements.hudQuotaBar.parentElement?.classList.remove('quota-track-almost');
    }
    if (elements.statusCard) {
      elements.statusCard.dataset.batteryLevel = 'normal';
      elements.statusCard.dataset.staminaLevel = 'normal';
    }
    if (elements.hudBatteryBar) {
      elements.hudBatteryBar.classList.remove('low', 'critical');
      elements.hudBatteryBar.parentElement?.classList.remove('battery-critical');
    }
    if (elements.hudBatteryPct) {
      elements.hudBatteryPct.classList.remove('low', 'critical');
    }
    if (elements.hudStaminaBar) {
      elements.hudStaminaBar.classList.remove('low', 'critical');
      elements.hudStaminaBar.parentElement?.classList.remove('stamina-critical');
    }
    if (elements.hudNoiseState) {
      elements.hudNoiseState.classList.remove('low', 'critical');
    }
  }

  function isCompactHudViewport() {
    if (typeof window === 'undefined') return false;
    return window.innerWidth <= 780 || window.innerHeight <= 460;
  }

  function showTemporaryExtractBanner(plan, { modeClass = 'is-sector-intro', delayMs = 0 } = {}) {
    if (!elements.extractBanner) return;
    clearBannerTimers();
    sectorIntroActive = true;
    elements.extractBanner.dataset.stage = plan.stage;
    elements.extractBanner.classList.remove(
      'hidden',
      'is-arrived',
      'stage-final-hold',
      'arrival-burst',
      'hud-sector-enter',
      'hud-sector-exit',
      'hud-extract-enter',
      'hud-extract-exit',
      'hud-extract-stage-shift',
      'is-sector-intro',
      'is-quota-ready'
    );
    elements.extractBanner.classList.add(modeClass);
    elements.extractBanner.style.setProperty('--enter-delay', `${delayMs}ms`);
    if (elements.extractText) {
      const displayText = formatCompactHudBanner(plan.bannerText, isCompactHudViewport());
      elements.extractText.textContent = displayText;
      elements.extractText.dataset.text = displayText;
    }
    void elements.extractBanner.offsetWidth;
    elements.extractBanner.classList.add('hud-sector-enter');

    const enterMs = plan.bannerDurationMs ?? plan.enterDurationMs ?? 480;
    const holdMs = plan.bannerHoldMs ?? plan.holdMs ?? 2400;
    const exitMs = plan.bannerExitMs ?? plan.exitDurationMs ?? 320;

    bannerIntroHoldTimer = setTimeout(() => {
      bannerIntroHoldTimer = null;
      if (!sectorIntroActive || !elements.extractBanner) return;
      elements.extractBanner.classList.remove('hud-sector-enter');
      elements.extractBanner.style.removeProperty('--enter-delay');
      void elements.extractBanner.offsetWidth;
      elements.extractBanner.classList.add('hud-sector-exit');
      bannerIntroExitTimer = setTimeout(() => {
        bannerIntroExitTimer = null;
        if (!sectorIntroActive || !elements.extractBanner) return;
        sectorIntroActive = false;
        elements.extractBanner.classList.remove(modeClass, 'hud-sector-exit');
        elements.extractBanner.dataset.stage = 'IDLE';
        elements.extractBanner.classList.add('hidden');
      }, exitMs + 40);
    }, delayMs + enterMs + holdMs);
  }

  function triggerSectorEntryAnimations(sectorConfig, { isResume = false, extractionActive = false } = {}) {
    clearSectorIntroTimers();
    const plan = buildSectorEntryIntroPlan(sectorConfig, { isResume });

    if (elements.quotaPill) {
      elements.quotaPill.style.setProperty('--enter-delay', `${plan.quotaDelayMs}ms`);
      void elements.quotaPill.offsetWidth;
      elements.quotaPill.classList.add('hud-sector-enter');
      quotaEnterTimer = setTimeout(() => {
        quotaEnterTimer = null;
        if (elements.quotaPill) {
          elements.quotaPill.classList.remove('hud-sector-enter');
          elements.quotaPill.style.removeProperty('--enter-delay');
        }
      }, plan.quotaDelayMs + plan.quotaDurationMs + 90);
    }

    if (elements.extractBanner && !extractionActive) {
      showTemporaryExtractBanner(plan, {
        modeClass: 'is-sector-intro',
        delayMs: plan.bannerDelayMs,
      });
    }
  }

  function clearRadio() {
    if (elements.radioComms) elements.radioComms.classList.add('hidden');
    radioTimer = 0;
  }

  function showToast(msg, duration = 2.8) {
    if (!elements.toastEl) return;
    elements.toastEl.textContent = msg;
    elements.toastEl.classList.remove('hidden');
    toastTimer = duration;
  }

  function showRadioCallout(text, duration = 3.6, voKey = null) {
    const save = getSave();
    if (save.settings && save.settings.radioComms === false) return;
    if (!elements.radioComms || !elements.radioText) return;
    elements.radioText.textContent = formatCompactRadioCallout(text, isCompactHudViewport());
    elements.radioComms.classList.remove('hidden');
    radioTimer = duration;
    if (voKey) audio.playVoiceover(voKey);
    else audio.playRadioChirp();
  }

  function tickTimers(dt) {
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0 && elements.toastEl) {
        elements.toastEl.classList.add('hidden');
      }
    }
    if (radioTimer > 0) {
      radioTimer -= dt;
      if (radioTimer <= 0 && elements.radioComms) {
        elements.radioComms.classList.add('hidden');
      }
    }
    if (arrivalSparkLoopTimer > 0) {
      arrivalSparkLoopTimer = Math.max(0, arrivalSparkLoopTimer - dt);
    }
  }

  function triggerHudPulse(el, cls) {
    if (!el) return;
    const prevTimer = hudPulseTimers.get(el);
    if (prevTimer) clearTimeout(prevTimer);
    el.classList.remove(...HUD_PULSE_CLASSES);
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
        triggerHudPulse(elements.hudBag, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
        triggerHudPulse(elements.hudQuotaBar, isUp ? 'hud-bar-up' : 'hud-bar-down');
        triggerHudPulse(elements.quotaPill, isUp ? 'hud-card-up' : 'hud-card-down');
      } else if (ev.key === 'quota') {
        const cls =
          ev.dir === 'milestone'
            ? 'hud-card-milestone'
            : ev.dir === 'almost'
              ? 'hud-card-up'
              : 'hud-card-down';
        triggerHudPulse(elements.quotaPill, cls);
      } else if (ev.key === 'decoys') {
        triggerHudPulse(elements.hudDecoys, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
        triggerHudPulse(elements.quotaPill, isUp ? 'hud-card-up' : 'hud-card-down');
      } else if (ev.key === 'weight') {
        triggerHudPulse(elements.hudWeight, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      } else if (ev.key === 'rig') {
        triggerHudPulse(elements.hudRigState, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
        triggerHudPulse(elements.statusCard, isUp ? 'hud-card-up' : 'hud-card-down');
      } else if (ev.key === 'battery') {
        triggerHudPulse(elements.hudBatteryPct, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
        triggerHudPulse(elements.hudBatteryBar, isUp ? 'hud-bar-up' : 'hud-bar-down');
        triggerHudPulse(elements.statusCard, isUp ? 'hud-card-up' : 'hud-card-down');
      } else if (ev.key === 'stamina') {
        triggerHudPulse(elements.hudStaminaBar, isUp ? 'hud-bar-up' : 'hud-bar-down');
        triggerHudPulse(elements.hudNoiseState, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      } else if (ev.key === 'beamMode') {
        triggerHudPulse(elements.btnBeamMode, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
      } else if (ev.key === 'perk') {
        if (ev.dir === 'up' || ev.dir === 'shift') {
          triggerHudPulse(elements.hudPerkBadge, 'hud-perk-pulse');
        }
      } else if (ev.key.startsWith('consumable:')) {
        const itemKey = ev.key.slice('consumable:'.length);
        const slotEl = document.querySelector(`.q-slot[data-use="${itemKey}"]`);
        const countEl = slotEl?.querySelector('.slot-count') || slotEl?.querySelector('span:last-child');
        triggerHudPulse(countEl || slotEl, isUp ? 'hud-pulse-up' : 'hud-pulse-down');
        if (slotEl) triggerHudPulse(slotEl, isUp ? 'hud-card-up' : 'hud-card-down');
      }
    }
  }

  function updateHUD(runState, { touchState, touchEnabled, renderer }) {
    if (!runState) return;
    const p = runState.player;
    const cfg = runState.sectorConfig;
    const secTag = cfg.isDaily ? 'DAILY' : `S${String(cfg.sector).padStart(2, '0')}`;
    const shortBiomeMap = {
      training: 'TRAINING',
      bunker: 'BUNKER',
      hospital: 'HOSPITAL',
      subway: 'SUBWAY',
      reactor: 'REACTOR',
    };
    const biomeShort = shortBiomeMap[cfg.biome.id] || cfg.biome.name.split(' ')[0];
    const hudTags = [`${secTag} · ${biomeShort}`];
    if ((cfg.threatTier || 1) > 1) hudTags.push(`T${cfg.threatTier}`);
    if ((cfg.deepFloor || 1) > 1) hudTags.push(`DS F${cfg.deepFloor}`);
    if (Array.isArray(cfg.directives) && cfg.directives.length > 0) {
      hudTags.push(`${cfg.directives.length} DIR`);
    }
    elements.hudSectorChip.textContent = hudTags.join(' · ');
    elements.hudBag.textContent = `$${p.bagValue}`;
    const oq = runState.map?.isTutorial
      ? { tier: 0, id: 'none', bonusCores: 0, bonusScrap: 0 }
      : getOverQuotaTier(p.bagValue, cfg.quota);
    const coresAllowed =
      cfg.sector >= 3 || (cfg.threatTier || 1) >= 2 || (cfg.deepFloor || 1) >= 3 || Boolean(cfg.isBossSector);
    elements.hudQuota.textContent =
      oq.tier === 3
        ? `$${cfg.quota} · 200% ${coresAllowed ? '+2◆' : `+${oq.bonusScrap || 12}⚙`}`
        : oq.tier === 2
          ? `$${cfg.quota} · 150% ${coresAllowed ? '+1◆' : `+${oq.bonusScrap || 6}⚙`}`
          : `$${cfg.quota}`;
    const oqMeter = computeOverQuotaMeter(p.bagValue, cfg.quota);
    const quotaState = getQuotaHudState(p.bagValue, cfg.quota);
    const isQuotaAlmost = quotaState === 'almost';
    const isQuotaMet = quotaState === 'met';
    elements.hudQuotaBar.style.width = `${oqMeter.barFillPct}%`;
    elements.hudQuotaBar.classList.toggle('almost-full', isQuotaAlmost);
    elements.hudQuotaBar.classList.toggle('is-overdrive', oqMeter.overdriveMode);
    elements.hudQuotaBar.parentElement?.classList.toggle('quota-track-almost', isQuotaAlmost);
    elements.hudQuotaBar.parentElement?.classList.toggle('is-overdrive', oqMeter.overdriveMode);
    if (elements.hudOverQuotaRow) {
      elements.hudOverQuotaRow.classList.toggle('hidden', !oqMeter.overdriveMode);
      elements.hudOverQuotaRow.dataset.stage = oqMeter.stage;
      if (elements.hudOverQuotaBadge) elements.hudOverQuotaBadge.textContent = oqMeter.badgeText;
      if (elements.hudOverQuotaNext) elements.hudOverQuotaNext.textContent = oqMeter.nextTargetText;
    }
    elements.quotaPill.classList.toggle('quota-almost', isQuotaAlmost);
    elements.quotaPill.classList.toggle('quota-met', isQuotaMet && oq.tier < 2);
    elements.quotaPill.classList.toggle('quota-overdrive', oq.tier === 2);
    elements.quotaPill.classList.toggle('quota-apex', oq.tier >= 3);
    if (oq.tier > prevOverQuotaTier && oq.tier >= 2) {
      elements.quotaPill.classList.remove('quota-tier-shift');
      void elements.quotaPill.offsetWidth;
      elements.quotaPill.classList.add('quota-tier-shift');
      if (quotaTierTimer) clearTimeout(quotaTierTimer);
      quotaTierTimer = setTimeout(() => {
        quotaTierTimer = null;
        elements.quotaPill?.classList.remove('quota-tier-shift');
      }, 640);
    }
    prevOverQuotaTier = oq.tier;
    if (elements.quotaPill.dataset.quotaState !== quotaState) {
      elements.quotaPill.dataset.quotaState = quotaState;
    }
    if (elements.quotaPill.dataset.overQuota !== oq.id) {
      elements.quotaPill.dataset.overQuota = oq.id;
    }

    // Optional Randomized Facility Objective HUD card
    if (elements.hudObjectiveCard) {
      const obj = !runState.map?.isTutorial ? runState.facilityObjective : null;
      const formatted = formatObjectiveHudText(obj);
      if (obj && formatted) {
        elements.hudObjectiveCard.classList.remove('hidden');
        elements.hudObjectiveCard.classList.toggle('is-complete', Boolean(obj.completed));
        elements.hudObjectiveCard.style.borderColor = obj.completed
          ? 'rgba(74, 222, 128, 0.72)'
          : `${formatted.accent}77`;
        if (elements.hudObjCode) {
          elements.hudObjCode.textContent = obj.code || 'OBJ';
          elements.hudObjCode.style.color = formatted.accent;
        }
        if (elements.hudObjStatus) {
          elements.hudObjStatus.textContent = obj.completed
            ? 'DONE ✓'
            : `${obj.completedCount || 0}/${obj.targetCount || 1}`;
        }
        if (elements.hudObjName) elements.hudObjName.textContent = obj.shortName || obj.name;
        if (elements.hudObjSub) elements.hudObjSub.textContent = formatted.sub;
      } else {
        elements.hudObjectiveCard.classList.add('hidden');
      }
      const hudRoot = elements.hudObjectiveCard.closest('#hud');
      if (hudRoot) {
        hudRoot.dataset.hasObj = obj && formatted ? 'true' : 'false';
      }
    }

    // Optional Pinned Daily Quest HUD Tracker
    if (elements.hudPinnedQuest) {
      const pinned = !runState.map?.isTutorial ? resolvePinnedMissionHud(getSave()) : null;
      if (pinned && !pinned.claimed) {
        elements.hudPinnedQuest.classList.remove('hidden');
        elements.hudPinnedQuest.classList.toggle('is-complete', Boolean(pinned.completed));
        if (elements.hudPinProgress) {
          elements.hudPinProgress.textContent = pinned.completed ? 'READY ✓' : pinned.statusText;
        }
        if (elements.hudPinName) {
          elements.hudPinName.textContent = pinned.name.toUpperCase();
        }
        if (elements.hudPinBar) {
          elements.hudPinBar.style.width = `${pinned.pct}%`;
        }
      } else {
        elements.hudPinnedQuest.classList.add('hidden');
      }
    }

    const qRect = elements.quotaPill.getBoundingClientRect();
    let leftStackBottom = qRect.bottom;
    let hasVisibleObj = false;
    if (
      elements.hudObjectiveCard &&
      !elements.hudObjectiveCard.classList.contains('hidden')
    ) {
      hasVisibleObj = true;
      const objRect = elements.hudObjectiveCard.getBoundingClientRect();
      if (objRect.bottom > leftStackBottom) leftStackBottom = objRect.bottom;
    }
    if (
      elements.hudPinnedQuest &&
      !elements.hudPinnedQuest.classList.contains('hidden')
    ) {
      hasVisibleObj = true;
      const pinRect = elements.hudPinnedQuest.getBoundingClientRect();
      if (pinRect.bottom > leftStackBottom) leftStackBottom = pinRect.bottom;
    }
    if (
      elements.minimapHud &&
      qRect.bottom > 0 &&
      !elements.quotaPill.classList.contains('hud-sector-enter')
    ) {
      const hudLeftEl = elements.quotaPill.parentElement;
      const isPortraitStack =
        Boolean(hudLeftEl) && window.getComputedStyle(hudLeftEl).flexDirection === 'column';
      const anchorBottom = isPortraitStack && hasVisibleObj ? leftStackBottom : qRect.bottom;
      const nextTop = Math.ceil(anchorBottom + 6);
      if (nextTop !== lastMinimapTopPx) {
        lastMinimapTopPx = nextTop;
        elements.minimapHud.style.top = `${nextTop}px`;
      }
    }
    if (leftStackBottom > 0) renderer.hudSafeTop = Math.ceil(leftStackBottom + 10);

    const wLabel = p.carryWeight >= 0.36 ? 'HEAVY' : p.carryWeight >= 0.14 ? 'MEDIUM' : 'LIGHT';
    elements.hudWeight.textContent = `${wLabel} LOAD`;
    elements.hudWeight.classList.toggle('heavy', p.carryWeight >= 0.25);
    elements.hudDecoys.textContent = String(p.decoys);

    const batPct = Math.round(p.battery);
    const batLevel = getBatteryHudLevel(batPct);
    const isBatCritical = batLevel === 'critical';
    elements.hudBatteryPct.textContent = p.flashlightOn ? `${batPct}%` : `${batPct}% OFF`;
    elements.hudBatteryPct.classList.toggle('low', batLevel === 'low');
    elements.hudBatteryPct.classList.toggle('critical', isBatCritical);
    elements.hudBatteryBar.style.width = `${batPct}%`;
    elements.hudBatteryBar.classList.toggle('low', batLevel === 'low');
    elements.hudBatteryBar.classList.toggle('critical', isBatCritical);
    elements.hudBatteryBar.parentElement?.classList.toggle('battery-critical', isBatCritical);
    if (elements.statusCard && elements.statusCard.dataset.batteryLevel !== batLevel) {
      elements.statusCard.dataset.batteryLevel = batLevel;
    }

    const bm = p.beamMode || 'normal';
    elements.btnBeamMode.textContent = bm === 'high' ? 'HIGH' : bm === 'stealth' ? 'STLT' : 'STD';
    elements.btnBeamMode.classList.toggle('high', bm === 'high');
    elements.btnBeamMode.classList.toggle('stealth', bm === 'stealth');

    const stamPct = Math.round((p.stamina / p.maxStamina) * 100);
    const stamLevel = getStaminaHudLevel(stamPct, p.sneakExhausted);
    const isStamCritical = stamLevel === 'critical';
    elements.hudStaminaBar.style.width = `${stamPct}%`;
    elements.hudStaminaBar.classList.toggle('low', stamLevel === 'low');
    elements.hudStaminaBar.classList.toggle('critical', isStamCritical);
    elements.hudStaminaBar.parentElement?.classList.toggle('stamina-critical', isStamCritical);
    if (elements.statusCard && elements.statusCard.dataset.staminaLevel !== stamLevel) {
      elements.statusCard.dataset.staminaLevel = stamLevel;
    }
    elements.hudNoiseState.textContent =
      p.adrenalineTimer > 0 ? 'ADREN' : p.sneakExhausted ? 'WINDED' : p.noiseLevel;
    elements.hudNoiseState.classList.toggle('low', stamLevel === 'low');
    elements.hudNoiseState.classList.toggle('critical', isStamCritical);

    const hp = p.hp ?? 2;
    const maxHp = p.maxHp ?? 2;
    if (elements.hudRigState) {
      elements.hudRigState.textContent = hp > 1 ? `RIG ${hp}/${maxHp}` : 'RIG CRIT';
      elements.hudRigState.classList.toggle('crit', hp <= 1);
    }
    document.body.classList.toggle('rig-crit', hp <= 1);

    const nm = p.noiseMeter || 0;
    elements.noiseEqBars.forEach((bar, idx) => {
      const threshold = (idx + 1) * 0.18;
      const h = nm > threshold ? 4 + Math.min(6, Math.round((nm - threshold + 0.25) * 9)) : 2.5;
      bar.style.height = `${h}px`;
      bar.style.backgroundColor = nm > 0.65 ? '#ef4444' : nm > 0.3 ? '#f59e0b' : '#38bdf8';
    });

    elements.qFlare.textContent = String(p.inventory.flare || 0);
    elements.qEmp.textContent = String(p.inventory.emp || 0);
    elements.qCell.textContent = String(p.inventory.cell || 0);
    elements.qAdren.textContent = String(p.inventory.adrenaline || 0);
    elements.qSensor.textContent = String(p.inventory.sensor || 0);
    elements.qSmoke.textContent = String(p.inventory.smoke || 0);
    document.querySelectorAll('.q-slot[data-use]').forEach((el) => {
      const k = el.getAttribute('data-use');
      el.classList.toggle('empty', (p.inventory[k] || 0) <= 0);
    });
    if (elements.btnQuickDrop) {
      elements.btnQuickDrop.classList.toggle('empty', !p.bag || p.bag.length === 0);
    }

    const perk = computeOperatorPerkStatus(runState);
    if (elements.hudPerkBadge) {
      if (elements.hudPerkBadge.dataset.operator !== perk.suitId) {
        elements.hudPerkBadge.dataset.operator = perk.suitId;
        elements.hudPerkBadge.style.setProperty('--perk-accent', perk.accent);
      } else if (!elements.hudPerkBadge.style.getPropertyValue('--perk-accent')) {
        elements.hudPerkBadge.style.setProperty('--perk-accent', perk.accent);
      }
      if (elements.hudPerkBadge.dataset.perkState !== perk.state) {
        elements.hudPerkBadge.dataset.perkState = perk.state;
      }
      if (elements.hudPerkKey && elements.hudPerkKey.textContent !== perk.key) {
        elements.hudPerkKey.textContent = perk.key;
      }
      if (elements.hudPerkEffect && elements.hudPerkEffect.textContent !== perk.effect) {
        elements.hudPerkEffect.textContent = perk.effect;
      }
      if (elements.hudPerkStatus && elements.hudPerkStatus.textContent !== perk.status) {
        elements.hudPerkStatus.textContent = perk.status;
      }
      const nextAria = `${perk.operatorName}: ${perk.detail} (${perk.status})`;
      if (elements.hudPerkBadge.getAttribute('aria-label') !== nextAria) {
        elements.hudPerkBadge.setAttribute('aria-label', nextAria);
        elements.hudPerkBadge.title = nextAria;
      }
    }

    const hudDiff = computeHudStatChanges(hudPrevState, p, cfg, { perk });
    hudPrevState = hudDiff.nextState;
    if (hudDiff.events.length > 0) {
      applyHudPulseEvents(hudDiff.events);
      const hitQuotaMilestone = hudDiff.events.some(
        (ev) => ev.key === 'quota' && ev.dir === 'milestone'
      );
      if (hitQuotaMilestone && !runState.extraction?.active && !runState.map?.isTutorial) {
        const readyPlan = buildQuotaMetBannerPlan(cfg, {
          bossLockdown: Boolean(runState.bossLockdown?.active),
        });
        showTemporaryExtractBanner(readyPlan, {
          modeClass: 'is-quota-ready',
          delayMs: 0,
        });
      }
    }

    elements.touchBoltVal.textContent = String(p.decoys);
    elements.touchLightVal.textContent = p.flashlightOn
      ? bm === 'high'
        ? 'HIGH'
        : bm === 'stealth'
          ? 'STLT'
          : 'STD'
      : 'OFF';
    elements.btnTouchLight.classList.toggle('active', p.flashlightOn);
    elements.btnTouchLight.classList.toggle('beam-high', p.flashlightOn && bm === 'high');
    elements.btnTouchLight.classList.toggle('beam-stealth', p.flashlightOn && bm === 'stealth');
    if (elements.btnTouchCrouch) {
      const tired = Boolean(p.sneakExhausted);
      elements.btnTouchCrouch.classList.toggle('active', Boolean(p.crouching));
      elements.btnTouchCrouch.classList.toggle('exhausted', tired);
      if (elements.touchCrouchVal) {
        elements.touchCrouchVal.textContent = tired ? 'TIRED' : p.crouching ? 'ON' : 'OFF';
      }
    }
    if (elements.btnTouchSprint) {
      elements.btnTouchSprint.classList.toggle('active', touchState.sprintHold);
    }
    elements.joyMove.classList.toggle('mode-sneak', Boolean(p.crouching));
    elements.joyMove.classList.toggle('mode-run', touchState.sprintHold);
    if (elements.joyAimCone) {
      const aimDeg = (p.aimAngle * 180) / Math.PI + 90;
      elements.joyAimCone.style.transform = `rotate(${aimDeg.toFixed(1)}deg)`;
      elements.joyAimCone.style.opacity = p.flashlightOn ? '0.82' : '0.18';
    }
    elements.joyMoveMode.textContent = touchState.sprintHold
      ? 'RUN'
      : p.crouching
        ? 'SNEAK'
        : 'WALK';
    elements.touchSonarVal.textContent =
      p.sonarCooldown > 0.05 ? `${Math.ceil(p.sonarCooldown)}s` : 'RDY';
    const promptKind = runState.prompt?.kind;
    const isQuotaWait = promptKind === 'quota_locked';
    const isQuotaZeroSpawn = isQuotaWait && (p.bagValue || 0) <= 0;
    elements.touchUseLabel.textContent = isQuotaZeroSpawn
      ? 'USE'
      : getShortContextLabel(runState.prompt);
    const isBlockedPrompt =
      promptKind === 'locked_door' || promptKind === 'boss_locked';
    elements.btnTouchUse.classList.toggle(
      'active',
      Boolean(runState.prompt) && !isBlockedPrompt && !isQuotaWait
    );
    elements.btnTouchUse.classList.toggle('blocked', isBlockedPrompt);
    elements.btnTouchUse.classList.toggle('quota-wait', isQuotaWait && !isQuotaZeroSpawn);

    if (runState.tutorialObj && runState.map.isTutorial) {
      const obj = runState.tutorialObj;
      elements.coachBar.classList.remove('hidden');
      elements.coachTitle.textContent = obj.title;
      elements.coachSub.textContent = obj.sub;
      if (elements.coachDots.dataset.step !== String(obj.step)) {
        elements.coachDots.replaceChildren();
        for (let i = 1; i <= obj.total; i++) {
          const cls = i < obj.step ? 'done' : i === obj.step ? 'active' : '';
          elements.coachDots.appendChild(createEl('span', `coach-dot${cls ? ` ${cls}` : ''}`));
        }
        elements.coachDots.dataset.step = String(obj.step);
      }
      clearCoachHighlights();
      const mapCtrl = {
        move: elements.joyMove,
        use: elements.btnTouchUse,
        crouch: elements.btnTouchCrouch,
        bolt: elements.btnTouchDecoy,
        pack: elements.quickBar || elements.btnPackToggle,
      };
      const targetEl = mapCtrl[obj.control];
      if (targetEl && touchEnabled && !runState.paused) {
        targetEl.classList.add('coach-highlight');
      }
    } else {
      elements.coachBar.classList.add('hidden');
      clearCoachHighlights();
    }

    if (runState.extraction.active) {
      if (sectorIntroActive || extractExitTimer) {
        clearBannerTimers();
        sectorIntroActive = false;
        elements.extractBanner.classList.remove(
          'is-sector-intro',
          'is-quota-ready',
          'hud-sector-enter',
          'hud-sector-exit',
          'hud-extract-exit'
        );
        elements.extractBanner.style.removeProperty('--enter-delay');
      }
      const fx = computeExtractBannerFxState(
        runState.extraction,
        runState.sectorConfig?.extractDuration || 10
      );
      const customVis = getCustomizationVisuals(runState.customization || getSave()?.customization);
      const extractAccent = customVis?.extractFx?.ringColor || '#4ade80';
      const extractSparkColor = customVis?.extractFx?.particleColor || '#86efac';

      const transition = getExtractBannerTransition(prevExtractStage, fx.stage, true);
      elements.extractBanner.classList.remove('hidden', 'hud-extract-exit');
      elements.extractBanner.dataset.stage = fx.stage;
      elements.extractBanner.classList.toggle('is-arrived', fx.isArrived);
      elements.extractBanner.classList.toggle('stage-final-hold', fx.stage === 'FINAL_HOLD');
      elements.extractBanner.style.setProperty('--chroma-x', `${fx.chromaOffsetPx}px`);
      elements.extractBanner.style.setProperty('--chroma-speed', `${fx.pulsePeriodSec}s`);
      elements.extractBanner.style.setProperty('--chroma-alpha', String(fx.chromaAlpha));
      elements.extractBanner.style.setProperty('--extract-accent', extractAccent);

      if (transition.action === 'enter') {
        elements.extractBanner.classList.remove('hud-extract-enter', 'hud-extract-stage-shift');
        void elements.extractBanner.offsetWidth;
        elements.extractBanner.classList.add('hud-extract-enter');
        if (extractEnterTimer) clearTimeout(extractEnterTimer);
        extractEnterTimer = setTimeout(() => {
          extractEnterTimer = null;
          elements.extractBanner?.classList.remove('hud-extract-enter');
        }, 560);
      } else if (transition.action === 'shift') {
        elements.extractBanner.classList.remove('hud-extract-stage-shift');
        void elements.extractBanner.offsetWidth;
        elements.extractBanner.classList.add('hud-extract-stage-shift');
        if (extractShiftTimer) clearTimeout(extractShiftTimer);
        extractShiftTimer = setTimeout(() => {
          extractShiftTimer = null;
          elements.extractBanner?.classList.remove('hud-extract-stage-shift');
        }, 420);
      }

      const tStr = runState.extraction.timer.toFixed(1);
      const compact = isCompactHudViewport();
      const bannerLabel = fx.isArrived
        ? compact
          ? 'LIFT OPEN · STEP INSIDE!'
          : 'ELEVATOR OPEN — STEP INSIDE LIFT BAY!'
        : fx.stage === 'FINAL_HOLD'
          ? compact
            ? `FINAL HOLD · ${tStr}s`
            : `FINAL HOLD: ${tStr}s — BRACE FOR CONTACT!`
          : fx.stage === 'APPROACHING'
            ? compact
              ? `LIFT IN ${tStr}s · HOLD BAY`
              : `LIFT APPROACHING: ${tStr}s — HOLD BAY!`
            : compact
              ? `LIFT INBOUND · ${tStr}s`
              : `LIFT INBOUND: ${tStr}s — HOLD BAY!`;
      elements.extractText.textContent = bannerLabel;
      elements.extractText.dataset.text = bannerLabel;

      if (fx.stage === 'FINAL_HOLD' && prevExtractStage !== 'FINAL_HOLD') {
        spawnExtractSparks(8, '#fb7185', '#fef08a');
      }

      if (fx.isArrived && prevExtractStage !== 'OPEN') {
        elements.extractBanner.classList.remove('arrival-burst');
        void elements.extractBanner.offsetWidth;
        elements.extractBanner.classList.add('arrival-burst');
        spawnExtractSparks(34, extractAccent, extractSparkColor);
        arrivalSparkLoopTimer = 0.82;
      } else if (fx.isArrived && arrivalSparkLoopTimer <= 0) {
        spawnExtractSparks(12, extractAccent, extractSparkColor);
        arrivalSparkLoopTimer = 0.85;
      }

      prevExtractStage = fx.stage;
    } else {
      const transition = getExtractBannerTransition(prevExtractStage, 'IDLE', false);
      if (transition.action === 'exit') {
        clearExtractSparks();
        if (!sectorIntroActive && elements.extractBanner) {
          elements.extractBanner.classList.remove('hud-extract-enter', 'hud-extract-stage-shift');
          void elements.extractBanner.offsetWidth;
          elements.extractBanner.classList.add('hud-extract-exit');
          if (extractExitTimer) clearTimeout(extractExitTimer);
          extractExitTimer = setTimeout(() => {
            extractExitTimer = null;
            if (!sectorIntroActive && elements.extractBanner) {
              elements.extractBanner.classList.remove('hud-extract-exit');
              elements.extractBanner.classList.add('hidden');
            }
          }, 340);
        }
      } else if (!sectorIntroActive && !extractExitTimer) {
        elements.extractBanner.classList.add('hidden');
      }
    }

    const bs = runState.bossStatus;
    if (elements.bossBanner && bs && bs.present && !runState.extraction.active) {
      elements.bossBanner.classList.remove('hidden');
      elements.bossBanner.classList.toggle('stunned', Boolean(bs.stunned));
      elements.bossStatusText.textContent = bs.stunned
        ? `STUNNED ${bs.stunTimer.toFixed(1)}s`
        : bs.lockdownActive
          ? `LOCKDOWN · ARM PYLON (${bs.pylonsDischarged || 0}/${bs.requiredPylons || 1})`
          : bs.phase >= 2
            ? `P2 OVERDRIVE · ${bs.chasing ? 'PURSUING!' : 'HUNTING'}`
            : bs.chasing
              ? 'PURSUING!'
              : bs.dist < 260
                ? 'NEARBY'
                : 'PATROLLING';
    } else if (elements.bossBanner) {
      elements.bossBanner.classList.add('hidden');
    }

    elements.hidingBanner.classList.toggle('hidden', !p.hidingLocker);
  }

  return {
    clearRadio,
    resetHudState,
    showRadioCallout,
    showToast,
    tickTimers,
    triggerSectorEntryAnimations,
    updateHUD,
  };
}
