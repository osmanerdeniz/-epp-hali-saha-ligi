import { createClient } from '@supabase/supabase-js';
import { previewConfig } from './previewEnv.mjs';

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isolatedPreview = previewConfig(import.meta.env.VITE_EPP_STAGING, url);
export const isSupabaseConfigured = Boolean(url && publishableKey && isolatedPreview.valid);
export const supabase = isSupabaseConfigured
  ? createClient(url, publishableKey)
  : null;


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
