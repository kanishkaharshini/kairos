import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import type { ImagePickerAsset } from 'expo-image-picker';

import { keepLocally, readBytes, removeLocal } from '@/lib/localFiles';
import { assertRoomToUpload, checkUsage } from '@/lib/usage';
import { supabase } from '@/lib/supabase';
import { newId } from '@/lib/tasks';
import {
  fromRow,
  imageType,
  loadCached,
  periodEnd,
  saveCached,
  toRow,
  type Period,
  type VisionItem,
  type VisionRow,
} from '@/lib/vision';
import { useAuth } from '@/store/AuthProvider';

const BUCKET = 'vision';

type VisionContext = {
  items: VisionItem[];
  /** Something to show for each item: a signed link, or the photo on this device. */
  urls: Record<string, string>;
  ready: boolean;
  /** A problem worth telling the user about, e.g. the database isn't set up yet. */
  error: string | null;
  /** Adds photos to a period; `endsAt` picks which one (defaults to the current one). */
  add: (period: Period, assets: ImagePickerAsset[], endsAt?: number) => Promise<void>;
  remove: (item: VisionItem) => Promise<void>;
  keep: (item: VisionItem) => Promise<void>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<VisionContext | null>(null);

function friendly(err: { message?: string; code?: string } | null | undefined): string {
  const message = err?.message ?? 'Something went wrong.';
  if (err?.code === '42P01' || err?.code === 'PGRST205' || /vision_items|bucket not found/i.test(message)) {
    return 'The vision board isn’t set up on the server yet. Run supabase/vision.sql in Supabase.';
  }
  if (/network|fetch/i.test(message)) return 'Can’t reach the server. Check your connection.';
  return message;
}

export function VisionProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const remote = Boolean(supabase && userId);
  const owner = userId ?? 'local';

  const [items, setItems] = useState<VisionItem[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const itemsRef = useRef<VisionItem[]>([]);

  const commit = useCallback(
    (next: VisionItem[]) => {
      itemsRef.current = next;
      setItems(next);
      void saveCached(owner, next);
    },
    [owner],
  );

  const refresh = useCallback(async () => {
    if (!supabase || !userId) return;
    const { data, error: err } = await supabase
      .from('vision_items')
      .select('*')
      .order('created_at', { ascending: false });
    if (err) {
      setError(friendly(err));
      return;
    }
    const next = (data as VisionRow[]).map(fromRow);
    commit(next);
    if (next.length) {
      const { data: signed } = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(next.map((i) => i.path), 60 * 60 * 24);
      if (signed) {
        setUrls((prev) => {
          const out = { ...prev };
          signed.forEach((s, n) => {
            // Keep a photo that's still showing from this device; it's already on screen.
            const local = out[next[n].id] && !out[next[n].id].startsWith('http');
            if (s.signedUrl && !local) out[next[n].id] = s.signedUrl;
          });
          return out;
        });
      }
    }
    setError(null);
  }, [commit, userId]);

  // Show the saved list straight away, then bring it up to date.
  useEffect(() => {
    let alive = true;
    loadCached(owner).then((cached) => {
      if (!alive) return;
      itemsRef.current = cached;
      setItems(cached);
      if (!remote) setUrls(Object.fromEntries(cached.map((i) => [i.id, i.path])));
      setReady(true);
      void refresh();
    });
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [owner, remote, refresh]);

  const add = useCallback(
    async (period: Period, assets: ImagePickerAsset[], ends?: number) => {
      setError(null);
      const endsAt = ends ?? periodEnd(period);
      const added: VisionItem[] = [];
      const shown: Record<string, string> = {};
      try {
        if (supabase && userId) assertRoomToUpload();
        for (const asset of assets) {
          const id = newId();
          const { type, ext } = imageType(asset.mimeType, asset.fileName);
          let path: string;
          if (supabase && userId) {
            path = `${userId}/${id}.${ext}`;
            const bytes = await readBytes(asset);
            const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: type });
            if (up.error) throw up.error;
            shown[id] = asset.uri;
          } else {
            path = await keepLocally(asset, id, ext);
            shown[id] = path;
          }
          const item: VisionItem = {
            id,
            path,
            period,
            endsAt,
            width: asset.width || 1,
            height: asset.height || 1,
            kept: false,
            createdAt: Date.now() + added.length,
          };
          if (supabase && userId) {
            const ins = await supabase.from('vision_items').insert(toRow(item));
            if (ins.error) {
              await supabase.storage.from(BUCKET).remove([path]);
              throw ins.error;
            }
          }
          added.push(item);
        }
      } catch (err) {
        setError(friendly(err as { message?: string; code?: string }));
      } finally {
        if (added.length) {
          if (supabase && userId) void checkUsage();
          setUrls((prev) => ({ ...prev, ...shown }));
          commit([...added.reverse(), ...itemsRef.current]);
        }
      }
    },
    [commit, userId],
  );

  const remove = useCallback(
    async (item: VisionItem) => {
      setError(null);
      if (supabase && userId) {
        const del = await supabase.from('vision_items').delete().eq('id', item.id);
        if (del.error) {
          setError(friendly(del.error));
          return;
        }
        await supabase.storage.from(BUCKET).remove([item.path]);
      } else {
        removeLocal(item.path);
      }
      commit(itemsRef.current.filter((i) => i.id !== item.id));
    },
    [commit, userId],
  );

  const keep = useCallback(
    async (item: VisionItem) => {
      setError(null);
      if (supabase && userId) {
        const up = await supabase.from('vision_items').update({ kept: true }).eq('id', item.id);
        if (up.error) {
          setError(friendly(up.error));
          return;
        }
      }
      commit(itemsRef.current.map((i) => (i.id === item.id ? { ...i, kept: true } : i)));
    },
    [commit, userId],
  );

  const value = useMemo<VisionContext>(
    () => ({ items, urls, ready, error, add, remove, keep, refresh }),
    [items, urls, ready, error, add, remove, keep, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVision(): VisionContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useVision must be used inside <VisionProvider>');
  return ctx;
}
