import { Platform } from 'react-native';

import { readUri } from '@/lib/localFiles';
import { supabase } from '@/lib/supabase';
import { assertRoomToUpload, checkUsage } from '@/lib/usage';

export type Idea = {
  id: string;
  /** The file name shown in the list. */
  name: string | null;
  /** The day it was posted (YYYY-MM-DD), if set. */
  postedOn: string | null;
  refUrl: string | null;
  refTitle: string | null;
  refImage: string | null;
  /** The creator's own words: typed or spoken. */
  note: string;
  /** Outline made by an older version; kept but no longer shown. */
  script: string | null;
  /** Storage path of the voice note, or "local:<uri>" when sync is off. */
  voice: string | null;
  voiceSeconds: number | null;
  createdAt: number;
  updatedAt: number;
};

export type IdeaRow = {
  id: string;
  name: string | null;
  posted_on: string | null;
  ref_url: string | null;
  ref_title: string | null;
  ref_image: string | null;
  note: string;
  script: string | null;
  voice_path: string | null;
  voice_seconds: number | null;
  created_at: number;
  updated_at: number;
};

export const ideaFromRow = (r: IdeaRow): Idea => ({
  id: r.id,
  name: r.name ?? null,
  postedOn: r.posted_on ?? null,
  refUrl: r.ref_url,
  refTitle: r.ref_title,
  refImage: r.ref_image,
  note: r.note,
  script: r.script,
  voice: r.voice_path,
  voiceSeconds: r.voice_seconds,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

export const ideaToRow = (i: Idea): IdeaRow => ({
  id: i.id,
  name: i.name,
  posted_on: i.postedOn,
  ref_url: i.refUrl,
  ref_title: i.refTitle,
  ref_image: i.refImage,
  note: i.note,
  script: i.script,
  voice_path: i.voice,
  voice_seconds: i.voiceSeconds,
  created_at: i.createdAt,
  updated_at: i.updatedAt,
});

const BUCKET = 'ideas';
const LOCAL = 'local:';

const TYPES: Record<string, string> = {
  webm: 'audio/webm',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  '3gp': 'audio/3gpp',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
};

function extOf(uri: string): string {
  const m = uri.split('?')[0].match(/\.([a-z0-9]+)$/i);
  if (m && TYPES[m[1].toLowerCase()]) return m[1].toLowerCase();
  // Browsers record WebM (Chrome, Firefox) or MP4 (Safari).
  return Platform.OS === 'web' ? 'webm' : 'm4a';
}

function dataUrl(bytes: ArrayBuffer, type: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([bytes], { type }));
  });
}

/** Keep a fresh recording: upload it to your private folder, or keep it on this device without sync. */
export async function saveVoice(userId: string | null, id: string, uri: string): Promise<string> {
  const ext = extOf(uri);
  const type = TYPES[ext];
  if (!supabase || !userId) {
    // The web's blob: URL dies with the page, so keep the sound itself.
    if (Platform.OS === 'web') return LOCAL + (await dataUrl(await readUri(uri), type));
    return LOCAL + uri;
  }
  assertRoomToUpload();
  const path = `${userId}/${id}.${ext}`;
  const bytes = await readUri(uri);
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: true });
  if (error) {
    throw new Error(
      /bucket/i.test(error.message)
        ? 'Voice notes aren’t set up on the server yet. Run supabase/ideas.sql in Supabase.'
        : `Couldn’t upload the voice note: ${error.message}`,
    );
  }
  void checkUsage();
  return path;
}

/** A playable address for a saved voice note. */
export async function voiceUrl(voice: string): Promise<string | null> {
  if (voice.startsWith(LOCAL)) return voice.slice(LOCAL.length);
  if (!supabase) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(voice, 60 * 60);
  return data?.signedUrl ?? null;
}

export async function removeVoice(voice: string | null) {
  if (!voice || voice.startsWith(LOCAL) || !supabase) return;
  await supabase.storage.from(BUCKET).remove([voice]);
}

/** The chosen name, or the first few words for ideas saved before names existed. */
export function ideaName(i: Idea): string {
  if (i.name?.trim()) return i.name.trim();
  const words = i.note.trim().split(/\s+/).slice(0, 5).join(' ');
  return words || i.refTitle || (i.voice ? 'Voice note' : 'Untitled');
}

export const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
