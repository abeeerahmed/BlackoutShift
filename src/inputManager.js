import { pollGamepadInput } from './gamepad.js';

export function createInputManager({
  touchEnabled = true,
  isTouchEnabled = null,
  onInputDeviceChange = null,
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
  getRunState,
  getRenderer,
  getSave,
  actions,
}) {
  const getTouchActive = () =>
    typeof isTouchEnabled === 'function' ? Boolean(isTouchEnabled()) : Boolean(touchEnabled);
  let lastTouchEventTs = 0;
  let prevGamepadPressed = {};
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

  let selectedSlotTimer = null;
  let lightHoldTimer = null;
  let lightLongPressed = false;
  let lightPointerId = null;
  const maxJoyR = 48;

  function highlightHotbarSlot(slotEl) {
    if (!slotEl) return;
    document.querySelectorAll('.q-slot.slot-selected').forEach((n) => n.classList.remove('slot-selected'));
    slotEl.classList.add('slot-selected');
    if (selectedSlotTimer) clearTimeout(selectedSlotTimer);
    selectedSlotTimer = setTimeout(() => {
      slotEl.classList.remove('slot-selected');
    }, 520);
  }

  function resetTouchForNewRun() {
    touchState.aimHoldTimer = 0;
    touchState.lastManualAim = null;
    touchState.crouchToggle = false;
    touchState.sprintHold = false;
    prevGamepadPressed = {};
  }

  function closePackDrawer() {
    if (selectedSlotTimer) {
      clearTimeout(selectedSlotTimer);
      selectedSlotTimer = null;
    }
    document.querySelectorAll('.q-slot.slot-selected').forEach((n) => n.classList.remove('slot-selected'));
  }

  function clearKeys() {
    keys.clear();
    if (lightHoldTimer) {
      clearTimeout(lightHoldTimer);
      lightHoldTimer = null;
    }
    lightLongPressed = false;
    lightPointerId = null;
    touchState.moveId = null;
    touchState.moveDx = 0;
    touchState.moveDy = 0;
    touchState.aimId = null;
    touchState.aimAngle = null;
    touchState.sprintHold = false;
    if (joyMoveKnob) joyMoveKnob.style.transform = 'translate(0px, 0px)';
    if (joyMove) {
      joyMove.classList.remove('floating', 'active');
      joyMove.style.left = '';
      joyMove.style.top = '';
    }
    if (joyAimKnob) joyAimKnob.style.transform = 'translate(0px, 0px)';
    if (joyAim) joyAim.classList.add('hidden');
  }

  function showJoy(el, x, y) {
    if (!el) return;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.classList.remove('hidden');
  }

  function tryTapInteract(clientX, clientY) {
    const runState = getRunState();
    const renderer = getRenderer();
    if (!runState || !runState.prompt || !runState.prompt.target) return false;
    const pt = renderer.screenToWorld(clientX, clientY);
    const t = runState.prompt.target;
    const tx =
      runState.prompt.kind === 'call_lift' || runState.prompt.kind === 'quota_locked'
        ? t.consoleX
        : t.x;
    const ty =
      runState.prompt.kind === 'call_lift' || runState.prompt.kind === 'quota_locked'
        ? t.consoleY
        : t.y;
    if (Math.hypot(pt.x - tx, pt.y - ty) <= 44) {
      actions.performInteract(runState);
      return true;
    }
    return false;
  }

  function readActiveGamepad() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    try {
      const pads = navigator.getGamepads();
      if (!pads) return null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) return pads[i];
      }
    } catch {
      // Ignore blocked gamepad access
    }
    return null;
  }

  function computeSimulationInput(runState, dt) {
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

    let gpAimAngle = null;
    let gpSprint = false;
    const pad = readActiveGamepad();
    if (pad) {
      const gp = pollGamepadInput(pad, prevGamepadPressed);
      prevGamepadPressed = gp.nextPressed;
      if (gp.active) {
        actions.unlockAudio();
        if (Math.abs(gp.mx) > 0.01 || Math.abs(gp.my) > 0.01) {
          mx = gp.mx;
          my = gp.my;
        }
        gpAimAngle = gp.aimAngle;
        gpSprint = gp.sprint;
        if (gp.edges.pause) {
          actions.onEscape();
        } else if (!runState.paused) {
          if (gp.edges.interact) actions.performInteract(runState);
          if (gp.edges.crouchToggle) {
            if (!touchState.crouchToggle && runState.player.sneakExhausted) {
              actions.showToast('Winded! Wait for stamina to recover before sneaking.', 1.6);
            } else {
              touchState.crouchToggle = !touchState.crouchToggle;
              actions.playToggle(touchState.crouchToggle);
            }
          }
          if (gp.edges.bolt) actions.throwDecoyBolt(runState);
          if (gp.edges.light) actions.triggerFlashlight(runState);
          if (gp.edges.sonar) actions.triggerSonar(runState);
          if (gp.edges.beamMode) actions.cycleBeamMode(runState);
          if (gp.edges.minimap) actions.toggleMinimap();
          if (gp.edges.quickFlip && typeof actions.quickFlipAim === 'function') {
            actions.quickFlipAim(runState);
          }
          if (gp.edges.gadget) {
            highlightHotbarSlot(document.querySelector(`.q-slot[data-use="${gp.edges.gadget}"]`));
            actions.useConsumable(runState, gp.edges.gadget);
          }
        }
      }
    } else if (Object.keys(prevGamepadPressed).length > 0) {
      prevGamepadPressed = {};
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

    const save = getSave();
    const autoAimWalk = save?.settings?.autoAimWalk !== false;

    if (gpAimAngle !== null) {
      aimAngle = smoothAim(gpAimAngle, 16);
      mouse.active = false;
    } else if (autoAimWalk) {
      if (touchState.aimId !== null && touchState.aimAngle !== null) {
        aimAngle = smoothAim(touchState.aimAngle, 16);
      } else if (moveMag > 0.1) {
        touchState.aimHoldTimer = 0;
        touchState.lastManualAim = null;
        mouse.active = false;
        aimAngle = smoothAim(Math.atan2(my, mx), 14);
      } else if (touchState.aimHoldTimer > 0 && touchState.lastManualAim !== null) {
        aimAngle = smoothAim(touchState.lastManualAim, 14);
      } else if (!getTouchActive() && mouse.active) {
        const worldPt = getRenderer().screenToWorld(mouse.x, mouse.y);
        aimAngle = Math.atan2(worldPt.y - runState.player.y, worldPt.x - runState.player.x);
      }
    } else if (touchState.aimId !== null && touchState.aimAngle !== null) {
      aimAngle = smoothAim(touchState.aimAngle, 16);
    } else if (!getTouchActive() && mouse.active) {
      const worldPt = getRenderer().screenToWorld(mouse.x, mouse.y);
      aimAngle = Math.atan2(worldPt.y - runState.player.y, worldPt.x - runState.player.x);
    } else if (moveMag > 0.12) {
      aimAngle = smoothAim(Math.atan2(my, mx), 14);
    } else if (touchState.aimHoldTimer > 0 && touchState.lastManualAim !== null) {
      aimAngle = smoothAim(touchState.lastManualAim, 14);
    }

    return {
      mx,
      my,
      aimAngle,
      crouch:
        keys.has('ControlLeft') ||
        keys.has('ControlRight') ||
        keys.has('KeyC') ||
        touchState.crouchToggle,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || touchState.sprintHold || gpSprint,
    };
  }

  function bindEvents() {
    window.addEventListener('blur', () => {
      clearKeys();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearKeys();
    });

    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') {
          lastTouchEventTs = performance.now();
          if (typeof onInputDeviceChange === 'function') onInputDeviceChange('touch');
        }
      },
      { passive: true }
    );

    window.addEventListener('mousemove', (e) => {
      if (performance.now() - lastTouchEventTs < 650) return;
      if (touchState.moveId !== null || touchState.aimId !== null) return;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
      if (typeof onInputDeviceChange === 'function') onInputDeviceChange('mouse');
    });

    window.addEventListener('contextmenu', (e) => {
      const runState = getRunState();
      if (runState && runState.phase === 'PLAYING' && !runState.paused) {
        e.preventDefault();
        actions.unlockAudio();
        actions.throwDecoyBolt(runState);
      }
    });

    window.addEventListener('keydown', (e) => {
      actions.unlockAudio();
      if (typeof onInputDeviceChange === 'function') onInputDeviceChange('keyboard');
      if (e.repeat) return;
      keys.add(e.code);

      const runState = getRunState();
      if (!runState || runState.phase !== 'PLAYING') {
        if (
          (e.code === 'Enter' || e.code === 'Space') &&
          typeof actions.onTitleStart === 'function' &&
          (!e.target || e.target === document.body || e.target === document.documentElement)
        ) {
          e.preventDefault();
          actions.onTitleStart();
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        actions.onEscape();
        return;
      }
      if (runState.paused) return;

      if (e.code === 'KeyF') actions.triggerFlashlight(runState);
      else if (e.code === 'KeyV') actions.cycleBeamMode(runState);
      else if (e.code === 'KeyR' && typeof actions.quickFlipAim === 'function') {
        mouse.active = false;
        touchState.aimAngle = null;
        touchState.lastManualAim = null;
        touchState.aimHoldTimer = 0;
        actions.quickFlipAim(runState);
      } else if (e.code === 'KeyE' || e.code === 'Space') {
        e.preventDefault();
        actions.performInteract(runState);
      } else if (e.code === 'KeyG') actions.throwDecoyBolt(runState);
      else if (e.code === 'KeyQ') actions.triggerSonar(runState);
      else if (e.code === 'KeyX') actions.dropHeaviestLoot(runState);
      else if (e.code === 'KeyM') {
        actions.toggleMinimap();
      } else if (e.code === 'Digit1') {
        highlightHotbarSlot(document.querySelector('.q-slot[data-use="flare"]'));
        actions.useConsumable(runState, 'flare');
      } else if (e.code === 'Digit2') {
        highlightHotbarSlot(document.querySelector('.q-slot[data-use="emp"]'));
        actions.useConsumable(runState, 'emp');
      } else if (e.code === 'Digit3') {
        highlightHotbarSlot(document.querySelector('.q-slot[data-use="cell"]'));
        actions.useConsumable(runState, 'cell');
      } else if (e.code === 'Digit4') {
        highlightHotbarSlot(document.querySelector('.q-slot[data-use="adrenaline"]'));
        actions.useConsumable(runState, 'adrenaline');
      } else if (e.code === 'Digit5') {
        highlightHotbarSlot(document.querySelector('.q-slot[data-use="sensor"]'));
        actions.useConsumable(runState, 'sensor');
      } else if (e.code === 'Digit6') {
        highlightHotbarSlot(document.querySelector('.q-slot[data-use="smoke"]'));
        actions.useConsumable(runState, 'smoke');
      }
    });

    window.addEventListener('keyup', (e) => {
      keys.delete(e.code);
    });

    document.querySelectorAll('.q-slot[data-use]').forEach((el) => {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        actions.unlockAudio();
        highlightHotbarSlot(el);
        const runState = getRunState();
        if (runState && runState.phase === 'PLAYING' && !runState.paused) {
          actions.useConsumable(runState, el.getAttribute('data-use'));
        }
      });
    });

    if (btnQuickDrop) {
      btnQuickDrop.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        actions.unlockAudio();
        highlightHotbarSlot(btnQuickDrop);
        const runState = getRunState();
        if (runState && runState.phase === 'PLAYING' && !runState.paused) {
          actions.dropHeaviestLoot(runState);
        }
      });
    }

    if (touchPadLayer) {
      touchPadLayer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        try {
          touchPadLayer.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointers
        }
        const save = getSave();
        const isMoveZone = save.settings?.leftHanded
          ? e.clientX >= window.innerWidth * 0.5
          : e.clientX < window.innerWidth * 0.5;
        if (isMoveZone && touchState.moveId === null) {
          touchState.moveId = e.pointerId;
          touchState.moveOriginX = e.clientX;
          touchState.moveOriginY = e.clientY;
          touchState.moveStartTime = performance.now();
          if (joyMove) joyMove.classList.add('floating', 'active');
          showJoy(joyMove, e.clientX, e.clientY);
          if (joyMoveKnob) joyMoveKnob.style.transform = 'translate(0px, 0px)';
        } else if (!isMoveZone && touchState.aimId === null) {
          touchState.aimId = e.pointerId;
          touchState.aimOriginX = e.clientX;
          touchState.aimOriginY = e.clientY;
          touchState.aimStartTime = performance.now();
          showJoy(joyAim, e.clientX, e.clientY);
          if (joyAimKnob) joyAimKnob.style.transform = 'translate(0px, 0px)';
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
          if (joyMoveKnob) joyMoveKnob.style.transform = `translate(${kx}px, ${ky}px)`;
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
          if (joyAimKnob) joyAimKnob.style.transform = `translate(${kx}px, ${ky}px)`;
          if (d > 8) {
            touchState.aimAngle = ang;
            touchState.lastManualAim = ang;
            touchState.aimHoldTimer = 1.25;
            mouse.active = false;
          }
        }
      });

      const releasePointerStick = (e) => {
        if (e.pointerId === touchState.moveId) {
          const quickTap =
            performance.now() - touchState.moveStartTime < 220 &&
            Math.hypot(e.clientX - touchState.moveOriginX, e.clientY - touchState.moveOriginY) < 12;
          if (quickTap) tryTapInteract(e.clientX, e.clientY);
          touchState.moveId = null;
          touchState.moveDx = 0;
          touchState.moveDy = 0;
          if (joyMoveKnob) joyMoveKnob.style.transform = 'translate(0px, 0px)';
          if (joyMove) {
            joyMove.classList.remove('floating', 'active');
            joyMove.style.left = '';
            joyMove.style.top = '';
          }
        } else if (e.pointerId === touchState.aimId) {
          const quickTap =
            performance.now() - touchState.aimStartTime < 220 &&
            Math.hypot(e.clientX - touchState.aimOriginX, e.clientY - touchState.aimOriginY) < 12;
          if (quickTap) tryTapInteract(e.clientX, e.clientY);
          touchState.aimId = null;
          touchState.aimAngle = null;
          if (joyAim) joyAim.classList.add('hidden');
        }
      };
      touchPadLayer.addEventListener('pointerup', releasePointerStick);
      touchPadLayer.addEventListener('pointercancel', releasePointerStick);
    }

    if (btnTouchUse) {
      btnTouchUse.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (runState && !runState.paused) actions.performInteract(runState);
      });
    }
    if (btnTouchLight) {
      const cancelLightHold = () => {
        if (lightHoldTimer) {
          clearTimeout(lightHoldTimer);
          lightHoldTimer = null;
        }
        lightPointerId = null;
        lightLongPressed = false;
      };
      btnTouchLight.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (!runState || runState.paused) return;
        cancelLightHold();
        lightPointerId = e.pointerId;
        lightLongPressed = false;
        lightHoldTimer = setTimeout(() => {
          lightHoldTimer = null;
          lightLongPressed = true;
          const activeRun = getRunState();
          if (activeRun && activeRun.phase === 'PLAYING' && !activeRun.paused) {
            actions.cycleBeamMode(activeRun);
            actions.vibrate(18);
          }
        }, 320);
      });
      btnTouchLight.addEventListener('pointerup', (e) => {
        if (e.pointerId !== lightPointerId) return;
        e.preventDefault();
        const didLongPress = lightLongPressed;
        cancelLightHold();
        if (!didLongPress) {
          const runState = getRunState();
          if (runState && !runState.paused) actions.triggerFlashlight(runState);
        }
      });
      btnTouchLight.addEventListener('pointercancel', cancelLightHold);
      btnTouchLight.addEventListener('pointerleave', cancelLightHold);
    }
    if (btnTouchDecoy) {
      btnTouchDecoy.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (runState && !runState.paused) actions.throwDecoyBolt(runState);
      });
    }
    if (btnTouchSonar) {
      btnTouchSonar.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (runState && !runState.paused) actions.triggerSonar(runState);
      });
    }
    if (btnTouchCrouch) {
      btnTouchCrouch.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (!runState || runState.paused) return;
        if (!touchState.crouchToggle && runState.player.sneakExhausted) {
          actions.showToast('Winded! Wait for stamina to recover before sneaking.', 1.6);
          actions.vibrate(20);
          return;
        }
        touchState.crouchToggle = !touchState.crouchToggle;
        if (touchState.crouchToggle) touchState.sprintHold = false;
        actions.playToggle(touchState.crouchToggle);
        actions.vibrate(14);
      });
    }
    if (btnTouchSprint) {
      const stopSprint = (e) => {
        e.preventDefault();
        touchState.sprintHold = false;
      };
      btnTouchSprint.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (!runState || runState.paused) return;
        touchState.sprintHold = true;
        touchState.crouchToggle = false;
        actions.playUiTap(true);
        actions.vibrate(14);
      });
      btnTouchSprint.addEventListener('pointerup', stopSprint);
      btnTouchSprint.addEventListener('pointercancel', stopSprint);
      btnTouchSprint.addEventListener('pointerleave', stopSprint);
    }
    if (btnBeamMode) {
      btnBeamMode.addEventListener('click', (e) => {
        e.preventDefault();
        actions.unlockAudio();
        const runState = getRunState();
        if (runState && runState.phase === 'PLAYING' && !runState.paused) {
          actions.cycleBeamMode(runState);
        }
      });
    }
  }

  return {
    keys,
    mouse,
    touchState,
    bindEvents,
    clearKeys,
    closePackDrawer,
    computeSimulationInput,
    resetTouchForNewRun,
  };
}
