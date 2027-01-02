// Recovery mode is a one-time, in-memory UI state. A URL marker alone is not an
// authenticated password-recovery event, and cross-tab events must not open it.
export function isRecoveryCallback(href) {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const implicit = hash.get('type') === 'recovery' && Boolean(hash.get('access_token') && hash.get('refresh_token'));
  const pkce = url.searchParams.has('reset') && Boolean(url.searchParams.get('code'));
  return implicit || pkce;
}

// Only after Supabase has initialized/processed the callback; preserve league,
// invite, notification routes and unrelated fragments and history state.
export function withoutRecoveryMarker(href) {
  const url = new URL(href);
  const hadReset = url.searchParams.has('reset');
  const hash = new URLSearchParams(url.hash.slice(1));
  const recoveryHash = hash.get('type') === 'recovery' ||
    (hadReset && (hash.has('error') || hash.has('error_code') || hash.has('error_description')));
  if (!hadReset && !recoveryHash) return null;
  url.searchParams.delete('reset');
  if (hadReset) {
    for (const key of ['code', 'error', 'error_code', 'error_description']) url.searchParams.delete(key);
  }
  if (recoveryHash) url.hash = '';
  return url;
}

export function createPasswordRecoveryState(callbackExpected = false) {
  let expected = Boolean(callbackExpected);
  let userId = null;
  const listeners = new Set();
  const set = next => {
    if (next === userId) return;
    userId = next;
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: () => userId,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    receive(event, session) {
      const id = session?.user?.id ?? null;
      if (event === 'PASSWORD_RECOVERY') {
        // Only an actual SDK-verified event following a recovery callback in
        // this document may open the form. Consume it so cancel cannot reopen.
        if (expected && id) {
          expected = false;
          set(id);
        } else if (userId && userId !== id) {
          set(null);
        }
      } else if (event === 'SIGNED_OUT' || (userId && userId !== id)) {
        expected = false;
        set(null);
      }
    },
    isActiveFor(id) {
      return Boolean(id && userId === id);
    },
    clear(id) {
      if (id && id === userId) {
        expected = false;
        set(null);
      }
    }
  };
}
