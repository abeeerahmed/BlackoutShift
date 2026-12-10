import { getCustomizationVisuals } from './customization.js';
import { computeExtractBannerFxState, createArrivalSparkBurst } from './extractBannerFx.js';
import { formatObjectiveHudText } from './facilityObjectives.js';
import {
  buildSectorEntryIntroPlan,
  computeHudStatChanges,
  getBatteryHudLevel,
  getQuotaHudState,
  getStaminaHudLevel,
} from './hudFeedback.js';
import { getOverQuotaTier } from './upgrades.js';

const HUD_PULSE_CLASSES = [
  'hud-pulse-up',
  'hud-pulse-down',
  'hud-card-up',
  'hud-card-down',
  'hud-card-milestone',
  'hud-bar-up',
  'hud-bar-down',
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
  let arrivalSparkLoopTimer = 0;
  let sectorIntroActive = false;
  let quotaEnterTimer = null;
  let bannerIntroHoldTimer = null;
  let bannerIntroExitTimer = null;
  let extractEnterTimer = null;
  const sparkCleanupTimers = new Set();
  const hudPulseTimers = new WeakMap();

  function clearSectorIntroTimers() {
    if (quotaEnterTimer) {
      clearTimeout(quotaEnterTimer);
      quotaEnterTimer = null;
    }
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
    sectorIntroActive = false;
    if (elements.quotaPill) {
      elements.quotaPill.classList.remove('hud-sector-enter');
      elements.quotaPill.style.removeProperty('--enter-delay');
    }
    if (elements.extractBanner) {
      elements.extractBanner.classList.remove(
        'hud-sector-enter',
        'hud-sector-exit',
        'hud-extract-enter',
        'is-sector-intro'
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
        'hud-extract-enter'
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
    clearSectorIntroTimers();
    clearExtractSparks();
    document.body.classList.remove('rig-crit');
    if (elements.quotaPill) {
      elements.quotaPill.classList.remove('quota-met', 'quota-almost', 'quota-overdrive', 'quota-apex');
      elements.quotaPill.dataset.quotaState = 'normal';
      elements.quotaPill.dataset.overQuota = 'none';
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
      }, plan.quotaDelayMs + plan.quotaDurationMs + 80);
    }

    if (elements.extractBanner && !extractionActive) {
      sectorIntroActive = true;
      elements.extractBanner.dataset.stage = plan.stage;
      elements.extractBanner.classList.remove('hidden', 'is-arrived', 'stage-final-hold', 'arrival-burst', 'hud-sector-exit');
      elements.extractBanner.classList.add('is-sector-intro');
      elements.extractBanner.style.setProperty('--enter-delay', `${plan.bannerDelayMs}ms`);
      if (elements.extractText) {
        elements.extractText.textContent = plan.bannerText;
        elements.extractText.dataset.text = plan.bannerText;
      }
      void elements.extractBanner.offsetWidth;
      elements.extractBanner.classList.add('hud-sector-enter');

      bannerIntroHoldTimer = setTimeout(() => {
        bannerIntroHoldTimer = null;
        if (!sectorIntroActive || !elements.extractBanner) return;
        elements.extractBanner.classList.remove('hud-sector-enter');
        void elements.extractBanner.offsetWidth;
        elements.extractBanner.classList.add('hud-sector-exit');
        bannerIntroExitTimer = setTimeout(() => {
          bannerIntroExitTimer = null;
          if (!sectorIntroActive || !elements.extractBanner) return;
          sectorIntroActive = false;
          elements.extractBanner.classList.remove('is-sector-intro', 'hud-sector-exit');
          elements.extractBanner.style.removeProperty('--enter-delay');
          elements.extractBanner.dataset.stage = 'IDLE';
          elements.extractBanner.classList.add('hidden');
        }, plan.bannerExitMs + 40);
      }, plan.bannerDelayMs + plan.bannerDurationMs + plan.bannerHoldMs);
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
    elements.radioText.textContent = text;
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
    const quotaPct = Math.min(100, Math.round((p.bagValue / Math.max(1, cfg.quota)) * 100));
    const quotaState = getQuotaHudState(p.bagValue, cfg.quota);
    const isQuotaAlmost = quotaState === 'almost';
    const isQuotaMet = quotaState === 'met';
    elements.hudQuotaBar.style.width = `${quotaPct}%`;
    elements.hudQuotaBar.classList.toggle('almost-full', isQuotaAlmost);
    elements.hudQuotaBar.parentElement?.classList.toggle('quota-track-almost', isQuotaAlmost);
    elements.quotaPill.classList.toggle('quota-almost', isQuotaAlmost);
    elements.quotaPill.classList.toggle('quota-met', isQuotaMet && oq.tier < 2);
    elements.quotaPill.classList.toggle('quota-overdrive', oq.tier === 2);
    elements.quotaPill.classList.toggle('quota-apex', oq.tier >= 3);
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
    }

    const qRect = elements.quotaPill.getBoundingClientRect();
    let leftStackBottom = qRect.bottom;
    if (
      elements.hudObjectiveCard &&
      !elements.hudObjectiveCard.classList.contains('hidden')
    ) {
      const objRect = elements.hudObjectiveCard.getBoundingClientRect();
      if (objRect.bottom > leftStackBottom) leftStackBottom = objRect.bottom;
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

    const hudDiff = computeHudStatChanges(hudPrevState, p, cfg);
    hudPrevState = hudDiff.nextState;
    if (hudDiff.events.length > 0) {
      applyHudPulseEvents(hudDiff.events);
    }

    elements.touchBoltVal.textContent = String(p.decoys);
    elements.touchLightVal.textContent = p.flashlightOn ? 'ON' : 'OFF';
    elements.btnTouchLight.classList.toggle('active', p.flashlightOn);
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
    elements.touchUseLabel.textContent = getShortContextLabel(runState.prompt);
    const promptKind = runState.prompt?.kind;
    const isBlockedPrompt =
      promptKind === 'quota_locked' ||
      promptKind === 'locked_door' ||
      promptKind === 'boss_locked';
    elements.btnTouchUse.classList.toggle('active', Boolean(runState.prompt) && !isBlockedPrompt);
    elements.btnTouchUse.classList.toggle('blocked', isBlockedPrompt);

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
      if (sectorIntroActive) {
        if (bannerIntroHoldTimer) {
          clearTimeout(bannerIntroHoldTimer);
          bannerIntroHoldTimer = null;
        }
        if (bannerIntroExitTimer) {
          clearTimeout(bannerIntroExitTimer);
          bannerIntroExitTimer = null;
        }
        sectorIntroActive = false;
        elements.extractBanner.classList.remove('is-sector-intro', 'hud-sector-enter', 'hud-sector-exit');
        elements.extractBanner.style.removeProperty('--enter-delay');
      }
      const fx = computeExtractBannerFxState(
        runState.extraction,
        runState.sectorConfig?.extractDuration || 10
      );
      const customVis = getCustomizationVisuals(runState.customization || getSave()?.customization);
      const extractAccent = customVis?.extractFx?.ringColor || '#4ade80';
      const extractSparkColor = customVis?.extractFx?.particleColor || '#86efac';

      const enteringExtraction = prevExtractStage === 'IDLE';
      elements.extractBanner.classList.remove('hidden');
      elements.extractBanner.dataset.stage = fx.stage;
      elements.extractBanner.classList.toggle('is-arrived', fx.isArrived);
      elements.extractBanner.classList.toggle('stage-final-hold', fx.stage === 'FINAL_HOLD');
      elements.extractBanner.style.setProperty('--chroma-x', `${fx.chromaOffsetPx}px`);
      elements.extractBanner.style.setProperty('--chroma-speed', `${fx.pulsePeriodSec}s`);
      elements.extractBanner.style.setProperty('--chroma-alpha', String(fx.chromaAlpha));
      elements.extractBanner.style.setProperty('--extract-accent', extractAccent);

      if (enteringExtraction) {
        elements.extractBanner.classList.remove('hud-extract-enter');
        void elements.extractBanner.offsetWidth;
        elements.extractBanner.classList.add('hud-extract-enter');
        if (extractEnterTimer) clearTimeout(extractEnterTimer);
        extractEnterTimer = setTimeout(() => {
          extractEnterTimer = null;
          elements.extractBanner?.classList.remove('hud-extract-enter');
        }, 540);
      }

      const tStr = runState.extraction.timer.toFixed(1);
      const bannerLabel = fx.isArrived
        ? 'ELEVATOR OPEN — STEP INSIDE LIFT BAY!'
        : fx.stage === 'FINAL_HOLD'
          ? `FINAL HOLD: ${tStr}s — BRACE FOR CONTACT!`
          : fx.stage === 'APPROACHING'
            ? `LIFT APPROACHING: ${tStr}s — HOLD BAY!`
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
      if (prevExtractStage !== 'IDLE') {
        clearExtractSparks();
      }
      if (!sectorIntroActive) {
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
