// Pure desktop vs. mobile touch control mode resolution helpers

export const VALID_TOUCH_CONTROL_PREFS = ['auto', 'on', 'off'];

export function normalizeTouchControlsPref(value) {
  if (typeof value === 'string') {
    const v = value.toLowerCase();
    if (v === 'auto' || v === 'on' || v === 'off') return v;
  }
  return 'auto';
}

export function cycleTouchControlsPref(current) {
  const norm = normalizeTouchControlsPref(current);
  const idx = VALID_TOUCH_CONTROL_PREFS.indexOf(norm);
  return VALID_TOUCH_CONTROL_PREFS[(idx + 1) % VALID_TOUCH_CONTROL_PREFS.length];
}

export function formatTouchControlsLabel(pref) {
  return normalizeTouchControlsPref(pref).toUpperCase();
}

export function resolveTouchControlsActive({
  pref = 'auto',
  hasCoarsePointer = false,
  hasTouchPoints = false,
  lastInputType = null,
} = {}) {
  const mode = normalizeTouchControlsPref(pref);
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  if (lastInputType === 'touch') return true;
  if (lastInputType === 'keyboard' || lastInputType === 'mouse') return false;
  return Boolean(hasCoarsePointer || hasTouchPoints);
}

export function getLobbyControlsHint(touchActive) {
  if (touchActive) {
    return 'Left Stick: Walk & Auto-Aim Light • Bottom Hotbar: Gadgets • Tap SNEAK • Hold RUN • Tap USE';
  }
  return 'WASD: Walk & Auto-Aim Light • 1-6: Hotbar • E: Use • F: Light • V: Beam • R: 180° • Shift: Run • C: Sneak • Q: Sonar';
}
