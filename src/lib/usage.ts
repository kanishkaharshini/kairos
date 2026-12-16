import { supabase } from '@/lib/supabase';

/**
 * Supabase Free plan limits. If you upgrade your plan (or Supabase changes them),
 * update these two numbers.
 */
export const LIMITS = {
  db: 500 * 1024 * 1024, // 500 MB database
  files: 1024 * 1024 * 1024, // 1 GB file storage (photos, voice notes)
};

/** Warn from 80% full; stop new uploads from 95%, so the project never hits the hard limit. */
export const WARN_AT = 0.8;
export const BLOCK_AT = 0.95;

export type Usage = { dbBytes: number; filesBytes: number; checkedAt: number };
export type Level = 'ok' | 'warn' | 'full';

let latest: Usage | null = null;
const listeners = new Set<(u: Usage) => void>();

/** Hear about every fresh check (the alert and Settings use this). */
export function onUsage(fn: (u: Usage) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const lastUsage = () => latest;

export function fraction(u: Usage) {
  return { db: u.dbBytes / LIMITS.db, files: u.filesBytes / LIMITS.files };
}

export function levelOf(u: Usage | null): Level {
  if (!u) return 'ok';
  const f = Math.max(fraction(u).db, fraction(u).files);
  return f >= BLOCK_AT ? 'full' : f >= WARN_AT ? 'warn' : 'ok';
}

export type UsageResult = { ok: true; usage: Usage } | { ok: false; error: 'not-set-up' | 'offline' | 'no-sync' };

/** Ask the server how full the project is. */
export async function checkUsage(): Promise<UsageResult> {
  if (!supabase) return { ok: false, error: 'no-sync' };
  const { data, error } = await supabase.rpc('kairos_usage');
  if (error) {
    return { ok: false, error: error.code === 'PGRST202' || /kairos_usage/.test(error.message) ? 'not-set-up' : 'offline' };
  }
  const d = data as { db_bytes: number; storage_bytes: number };
  latest = { dbBytes: Number(d.db_bytes), filesBytes: Number(d.storage_bytes), checkedAt: Date.now() };
  listeners.forEach((fn) => fn(latest!));
  return { ok: true, usage: latest };
}

/** Throw before an upload if storage is (nearly) full, with a message to show. */
export function assertRoomToUpload() {
  if (latest && fraction(latest).files >= BLOCK_AT) {
    throw new Error(
      'Your photo and voice storage is almost full, so new uploads are paused. Remove some old vision photos or voice notes (Settings → Storage shows how much is used).',
    );
  }
}

export function formatBytes(n: number) {
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
