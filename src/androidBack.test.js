import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAndroidBackAction } from './androidBack.js';

test('resolveAndroidBackAction closes open modals first, toggles pause during gameplay, and double-back confirms exit on lobby', () => {
  assert.deepEqual(
    resolveAndroidBackAction({ activeOverlay: 'settings', isPlaying: true, isPaused: true }),
    { action: 'close_overlay', target: 'settings' }
  );

  assert.deepEqual(
    resolveAndroidBackAction({ activeOverlay: null, isPlaying: true, isPaused: false }),
    { action: 'pause_game' }
  );

  assert.deepEqual(
    resolveAndroidBackAction({ activeOverlay: null, isPlaying: true, isPaused: true }),
    { action: 'resume_game' }
  );

  const first = resolveAndroidBackAction({ activeOverlay: null, isPlaying: false, nowMs: 10000, lastLobbyBackMs: 0 });
  assert.equal(first.action, 'confirm_exit');
  assert.equal(first.nextLastLobbyBackMs, 10000);

  const secondFast = resolveAndroidBackAction({ activeOverlay: null, isPlaying: false, nowMs: 11500, lastLobbyBackMs: 10000 });
  assert.equal(secondFast.action, 'exit_app');

  const secondExpired = resolveAndroidBackAction({ activeOverlay: null, isPlaying: false, nowMs: 15000, lastLobbyBackMs: 10000 });
  assert.equal(secondExpired.action, 'confirm_exit');
});
