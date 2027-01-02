import { createClient } from '@supabase/supabase-js';
import { previewConfig } from './previewEnv.mjs';
import {createPasswordRecoveryState,isRecoveryCallback,withoutRecoveryMarker} from './passwordRecovery.mjs';

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isolatedPreview = previewConfig(import.meta.env.VITE_EPP_STAGING, url);
export const isSupabaseConfigured = Boolean(url && publishableKey && isolatedPreview.valid);
// Capture the callback shape before the SDK consumes the URL. Do not persist tokens or recovery mode.
export const passwordRecovery = createPasswordRecoveryState(typeof window !== 'undefined' && isRecoveryCallback(window.location.href));
export function clearPasswordRecoveryMarker() {
  if (typeof window === 'undefined') return;
  const cleaned = withoutRecoveryMarker(window.location.href);
  if (cleaned) {
    try { window.history.replaceState(window.history.state, '', cleaned); } catch {}
  }
}
export const supabase = isSupabaseConfigured
  ? createClient(url, publishableKey)
  : null;

// Subscribe immediately, before lazy screens or league membership checks can
// miss PASSWORD_RECOVERY. The callback is synchronous and makes no auth calls.
if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    passwordRecovery.receive(event, session);
    if (event === 'INITIAL_SESSION' || event === 'PASSWORD_RECOVERY') clearPasswordRecoveryMarker();
  });
}

// Short-lived, session-scoped snapshots for read-only screens.
// Never use these for permissions, write validation, polls or payments.
const viewSnapshots = new Map();
let snapshotGeneration = 0;
const SNAPSHOT_TTL = 30000;
export function clearViewSnapshots() {
  viewSnapshots.clear();
  snapshotGeneration++;
}
export function viewSnapshotGeneration() { return snapshotGeneration; }
export function readViewSnapshot(userId, key) {
  if (!userId) return null;
  const id = userId + ':' + key;
  const entry = viewSnapshots.get(id);
  if (!entry || Date.now() - entry.time > SNAPSHOT_TTL) {
    viewSnapshots.delete(id);
    return null;
  }
  return entry.value;
}
export function writeViewSnapshot(userId, key, value, generation) {
  if (!userId || generation !== snapshotGeneration) return;
  viewSnapshots.set(userId + ':' + key, { value, time: Date.now() });
  if (viewSnapshots.size > 24) viewSnapshots.delete(viewSnapshots.keys().next().value);
}
