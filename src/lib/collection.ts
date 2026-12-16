import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';
import { useAuth } from '@/store/AuthProvider';

type Options<T, Row> = {
  /** Supabase table; rows are limited to the signed-in user by row-level security. */
  table: string;
  fromRow: (row: Row) => T;
  toRow: (item: T) => Row;
  /** Column to sort by on the server (newest first). */
  orderBy?: string;
};

function friendly(err: { message?: string; code?: string } | null | undefined, table: string): string {
  const message = err?.message ?? 'Something went wrong.';
  if (err?.code === '42P01' || err?.code === 'PGRST205' || message.includes(table)) {
    const file = table === 'study_plans' ? 'study_plans.sql' : table === 'journal' ? 'journal.sql' : table === 'ideas' ? 'ideas.sql' : 'wishlist_budget.sql';
    return `Not set up yet. Run supabase/${file} in Supabase.`;
  }
  if (/network|fetch/i.test(message)) return 'Can’t reach the server. Check your connection.';
  return message;
}

/**
 * A list kept in a Supabase table (or only on this device without sync).
 * Shows a saved copy straight away, then the server's; changes show at once and
 * roll back if the server refuses them.
 */
export function useCollection<T extends { id: string }, Row extends object>({
  table,
  fromRow,
  toRow,
  orderBy = 'created_at',
}: Options<T, Row>) {
  const { userId } = useAuth();
  const owner = userId ?? 'local';
  const key = `kairos/${table}/v1/${owner}`;

  const [items, setItems] = useState<T[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const itemsRef = useRef<T[]>([]);
  // Keep the row mappers out of effect dependencies; they're plain functions.
  const map = useRef({ fromRow, toRow });

  const commit = useCallback(
    (next: T[]) => {
      itemsRef.current = next;
      setItems(next);
      void AsyncStorage.setItem(key, JSON.stringify(next));
    },
    [key],
  );

  const refresh = useCallback(async () => {
    if (!supabase || !userId) return;
    const { data, error: err } = await supabase.from(table).select('*').order(orderBy, { ascending: false });
    if (err) {
      setError(friendly(err, table));
      return;
    }
    setError(null);
    commit((data as Row[]).map(map.current.fromRow));
  }, [commit, orderBy, table, userId]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!alive) return;
        const cached = raw ? (JSON.parse(raw) as T[]) : [];
        itemsRef.current = cached;
        setItems(cached);
        setReady(true);
        void refresh();
      })
      .catch(() => setReady(true));
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void refresh();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [key, refresh]);

  /** Apply a change locally, send it, and undo it if the server says no. */
  const attempt = useCallback(
    async (next: T[], send: () => PromiseLike<{ error: { message: string; code?: string } | null }> | null) => {
      const before = itemsRef.current;
      setError(null);
      commit(next);
      const request = supabase && userId ? send() : null;
      if (!request) return true;
      const { error: err } = await request;
      if (err) {
        commit(before);
        setError(friendly(err, table));
        return false;
      }
      return true;
    },
    [commit, table, userId],
  );

  const add = useCallback(
    (item: T) => attempt([item, ...itemsRef.current], () => supabase!.from(table).insert(map.current.toRow(item))),
    [attempt, table],
  );

  const update = useCallback(
    (id: string, patch: Partial<T>) => {
      const current = itemsRef.current.find((i) => i.id === id);
      if (!current) return Promise.resolve(false);
      const merged = { ...current, ...patch };
      return attempt(
        itemsRef.current.map((i) => (i.id === id ? merged : i)),
        () => supabase!.from(table).update(map.current.toRow(merged)).eq('id', id),
      );
    },
    [attempt, table],
  );

  const remove = useCallback(
    (id: string) =>
      attempt(
        itemsRef.current.filter((i) => i.id !== id),
        () => supabase!.from(table).delete().eq('id', id),
      ),
    [attempt, table],
  );

  return { items, ready, error, add, update, remove, refresh };
}
