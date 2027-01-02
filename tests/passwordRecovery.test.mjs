import test from 'node:test';
import assert from 'node:assert/strict';
import {isRecoveryCallback, withoutRecoveryMarker, createPasswordRecoveryState} from '../src/passwordRecovery.mjs';

const session = id => ({user: {id}});
const base = 'https://example.com/';

test('a stale reset marker does not open password recovery for a signed-in account', () => {
  const url = base + '?reset=1&league=league-a';
  assert.equal(isRecoveryCallback(url), false);
  const state = createPasswordRecoveryState(isRecoveryCallback(url));
  state.receive('INITIAL_SESSION', session('a'));
  state.receive('SIGNED_IN', session('a'));
  assert.equal(state.getSnapshot(), null);
  assert.equal(state.isActiveFor('a'), false);
  assert.equal(withoutRecoveryMarker(url).href, base + '?league=league-a');
});

test('only a verified recovery event after an actual callback opens the form', () => {
  const url = base + '?reset=1#access_token=placeholder&refresh_token=placeholder&type=recovery';
  assert.equal(isRecoveryCallback(url), true);
  const state = createPasswordRecoveryState(isRecoveryCallback(url));
  let notifications = 0;
  const unsubscribe = state.subscribe(() => notifications++);
  state.receive('INITIAL_SESSION', session('a'));
  assert.equal(state.isActiveFor('a'), false);
  state.receive('PASSWORD_RECOVERY', session('a'));
  assert.equal(state.getSnapshot(), 'a');
  assert.equal(state.isActiveFor('a'), true);
  assert.equal(state.isActiveFor('b'), false);
  // Focus and token refresh should not reset a genuine recovery flow.
  state.receive('SIGNED_IN', session('a'));
  state.receive('TOKEN_REFRESHED', session('a'));
  assert.equal(state.isActiveFor('a'), true);
  assert.equal(notifications, 1);
  // Cancel/success must not be undone by later events or a component remount.
  state.clear('a');
  state.receive('PASSWORD_RECOVERY', session('a'));
  assert.equal(state.getSnapshot(), null);
  assert.equal(notifications, 2);
  unsubscribe();
});

test('a recovery broadcast in an ordinary document does not open the form', () => {
  const state = createPasswordRecoveryState(false);
  state.receive('PASSWORD_RECOVERY', session('a'));
  assert.equal(state.getSnapshot(), null);
});

test('PKCE callback still requires a verified event and is scoped to its account', () => {
  assert.equal(isRecoveryCallback(base + '?reset=1&code=placeholder'), true);
  assert.equal(isRecoveryCallback(base + '?code=placeholder'), false);
  const state = createPasswordRecoveryState(true);
  state.receive('PASSWORD_RECOVERY', session('a'));
  state.clear('b');
  assert.equal(state.isActiveFor('a'), true);
  state.receive('SIGNED_IN', session('b'));
  assert.equal(state.getSnapshot(), null);
  state.receive('PASSWORD_RECOVERY', session('a'));
  assert.equal(state.getSnapshot(), null);
});

test('sign-out clears an outstanding recovery', () => {
  const state = createPasswordRecoveryState(true);
  state.receive('PASSWORD_RECOVERY', session('a'));
  state.receive('SIGNED_OUT', null);
  assert.equal(state.getSnapshot(), null);
});

test('remove obsolete recovery metadata without breaking league and invite navigation', () => {
  const url = base + '?league=league-a&invite=inv&reset=1&section=participation#details';
  assert.equal(withoutRecoveryMarker(url).href, base + '?league=league-a&invite=inv&section=participation#details');
  assert.equal(withoutRecoveryMarker(base + '?league=league-a&invite=inv#details'), null);
  assert.equal(withoutRecoveryMarker(base + '?reset=1&league=league-a#type=recovery&access_token=placeholder').href, base + '?league=league-a');
  assert.equal(withoutRecoveryMarker(base + '?reset=1&code=placeholder&error_code=otp_expired&league=league-a#error=access_denied').href, base + '?league=league-a');
  assert.equal(isRecoveryCallback(base + '?reset=1#type=recovery'), false);
});
