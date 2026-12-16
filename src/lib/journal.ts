import type { ImagePickerAsset } from 'expo-image-picker';

import { useCollection } from '@/lib/collection';
import { keepLocally, readBytes } from '@/lib/localFiles';
import { supabase } from '@/lib/supabase';
import { assertRoomToUpload, checkUsage } from '@/lib/usage';
import { imageType } from '@/lib/vision';

export type Entry = {
  id: string;
  day: string;
  author: 'me' | 'kai';
  body: string;
  /** Storage path in the "journal" bucket, or "local:<uri>" without sync. */
  image: string | null;
  mood: string | null;
  createdAt: number;
  updatedAt: number;
};

export type EntryRow = {
  id: string;
  day: string;
  author: 'me' | 'kai';
  body: string;
  image_path: string | null;
  mood: string | null;
  created_at: number;
  updated_at: number;
};

export const entryFromRow = (r: EntryRow): Entry => ({
  id: r.id,
  day: r.day,
  author: r.author,
  body: r.body ?? '',
  image: r.image_path,
  mood: r.mood,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

export const entryToRow = (e: Entry): EntryRow => ({
  id: e.id,
  day: e.day,
  author: e.author,
  body: e.body,
  image_path: e.image,
  mood: e.mood,
  created_at: e.createdAt,
  updated_at: e.updatedAt,
});

export const useJournal = () =>
  useCollection<Entry, EntryRow>({ table: 'journal', fromRow: entryFromRow, toRow: entryToRow });

const BUCKET = 'journal';
const LOCAL = 'local:';

/** Keep a picked photo: in your private folder, or on this device without sync. */
export async function savePhoto(userId: string | null, id: string, asset: ImagePickerAsset): Promise<string> {
  const { type, ext } = imageType(asset.mimeType, asset.fileName);
  if (!supabase || !userId) return LOCAL + (await keepLocally(asset, id, ext));
  assertRoomToUpload();
  const path = `${userId}/${id}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, await readBytes(asset), { contentType: type });
  if (error) throw new Error('Photo not saved');
  void checkUsage();
  return path;
}

/** Viewable URLs for photos (signed for a day). */
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const remote = paths.filter((p) => !p.startsWith(LOCAL));
  for (const p of paths) if (p.startsWith(LOCAL)) out[p] = p.slice(LOCAL.length);
  if (remote.length && supabase) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(remote, 60 * 60 * 24);
    data?.forEach((s, i) => {
      if (s.signedUrl) out[remote[i]] = s.signedUrl;
    });
  }
  return out;
}

export async function removePhoto(path: string) {
  if (path.startsWith(LOCAL) || !supabase) return;
  await supabase.storage.from(BUCKET).remove([path]);
}
