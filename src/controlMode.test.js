import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTouchControlsPref,
  cycleTouchControlsPref,
  formatTouchControlsLabel,
  resolveTouchControlsActive,
  getLobbyControlsHint,
} from './controlMode.js';

test('normalizeTouchControlsPref and cycleTouchControlsPref handle valid and invalid inputs safely', () => {
  assert.equal(normalizeTouchControlsPref('auto'), 'auto');
  assert.equal(normalizeTouchControlsPref('ON'), 'on');
  assert.equal(normalizeTouchControlsPref('off'), 'off');
  assert.equal(normalizeTouchControlsPref('bogus'), 'auto');
  assert.equal(normalizeTouchControlsPref(null), 'auto');

  assert.equal(cycleTouchControlsPref('auto'), 'on');
  assert.equal(cycleTouchControlsPref('on'), 'off');
  assert.equal(cycleTouchControlsPref('off'), 'auto');
  assert.equal(formatTouchControlsLabel('on'), 'ON');
});

test('resolveTouchControlsActive respects manual overrides and dynamically switches in auto mode', () => {
  // Manual overrides ignore device capabilities and recent input
  assert.equal(
    resolveTouchControlsActive({ pref: 'on', hasCoarsePointer: false, hasTouchPoints: false, lastInputType: 'mouse' }),
    true
  );
  assert.equal(
    resolveTouchControlsActive({ pref: 'off', hasCoarsePointer: true, hasTouchPoints: true, lastInputType: 'touch' }),
    false
  );

  // Auto mode defaults based on device capabilities before any input
  assert.equal(
    resolveTouchControlsActive({ pref: 'auto', hasCoarsePointer: false, hasTouchPoints: false, lastInputType: null }),
    false
  );
  assert.equal(
    resolveTouchControlsActive({ pref: 'auto', hasCoarsePointer: true, hasTouchPoints: false, lastInputType: null }),
    true
  );

  // Auto mode switches cleanly on active input device changes (e.g., 2-in-1 / desktop with mouse)
  assert.equal(
    resolveTouchControlsActive({ pref: 'auto', hasCoarsePointer: true, hasTouchPoints: true, lastInputType: 'keyboard' }),
    false
  );
  assert.equal(
    resolveTouchControlsActive({ pref: 'auto', hasCoarsePointer: false, hasTouchPoints: false, lastInputType: 'touch' }),
    true
  );
});

test('getLobbyControlsHint matches active input mode', () => {
  assert.match(getLobbyControlsHint(true), /Left Stick/i);
  assert.match(getLobbyControlsHint(false), /WASD/i);
});
