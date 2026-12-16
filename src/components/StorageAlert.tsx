import { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

import { CHANNEL_ID } from '@/lib/reminders';
import { checkUsage, formatBytes, fraction, LIMITS, levelOf, onUsage, type Level, type Usage } from '@/lib/usage';
import { fonts, useTheme } from '@/theme';

const SEEN_KEY = 'kairos/storage-alert/v1';
const CHECK_EVERY = 30 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

type Seen = { level: Level; at: number };

/**
 * Checks how full the Supabase project is (on open, every 30 minutes, and after uploads)
 * and warns once a day while it's 80%+ full, with a phone notification the first time.
 */
export function StorageAlert() {
  const theme = useTheme();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [visible, setVisible] = useState(false);

  const consider = useCallback(async (u: Usage) => {
    setUsage(u);
    const level = levelOf(u);
    if (level === 'ok') return;
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    const seen: Seen | null = raw ? JSON.parse(raw) : null;
    const worse = !seen || (seen.level === 'warn' && level === 'full') || seen.level === 'ok';
    if (!worse && u.checkedAt - seen.at < DAY) return;
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify({ level, at: u.checkedAt } satisfies Seen));
    setVisible(true);
    if (worse && Platform.OS !== 'web') {
      const f = fraction(u);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: level === 'full' ? 'Kairos storage is full' : 'Kairos storage is filling up',
          body: `Photos & voice notes: ${Math.round(f.files * 100)}% used · Data: ${Math.round(f.db * 100)}% used`,
        },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
      }).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    const off = onUsage((u) => void consider(u));
    void checkUsage();
    const timer = setInterval(() => void checkUsage(), CHECK_EVERY);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void checkUsage();
    });
    return () => {
      off();
      clearInterval(timer);
      sub.remove();
    };
  }, [consider]);

  if (!usage) return null;
  const level = levelOf(usage);
  const f = fraction(usage);

  return (
    <Modal visible={visible && level !== 'ok'} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>
            {level === 'full' ? '⚠ Storage is full' : '⚠ Storage is filling up'}
          </Text>
          <Text style={[styles.body, { color: theme.muted }]}>
            {level === 'full'
              ? 'New uploads are paused.'
              : 'Over 80% used.'}
          </Text>
          <Meter label="Photos & voice notes" used={usage.filesBytes} limit={LIMITS.files} f={f.files} />
          <Meter label="Data (tasks, budgets, ideas…)" used={usage.dbBytes} limit={LIMITS.db} f={f.db} />
          <View style={styles.actions}>
            <Pressable onPress={() => setVisible(false)} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.later, { color: theme.muted }]}>Later</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setVisible(false);
                router.navigate('/settings');
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.go, { backgroundColor: theme.text, opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.goText, { color: theme.background }]}>See storage</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** A labelled bar: used / limit. Turns the warning colour at 80%. */
export function Meter({ label, used, limit, f }: { label: string; used: number; limit: number; f: number }) {
  const theme = useTheme();
  const high = f >= 0.8;
  return (
    <View style={styles.meter}>
      <View style={styles.meterHead}>
        <Text style={[styles.meterLabel, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.meterValue, { color: theme.muted }]}>
          {formatBytes(used)} of {formatBytes(limit)} · {Math.round(f * 100)}%
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.border }]}>
        <View
          style={[
            styles.fill,
            { width: `${Math.min(100, Math.max(f * 100, f > 0 ? 1 : 0))}%`, backgroundColor: high ? '#C0605A' : theme.chart },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth * 2, padding: 22, gap: 14 },
  title: { fontFamily: fonts.regular, fontSize: 18 },
  body: { fontFamily: fonts.light, fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  later: { fontFamily: fonts.regular, fontSize: 14 },
  go: { borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10 },
  goText: { fontFamily: fonts.medium, fontSize: 14 },
  meter: { gap: 6 },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  meterLabel: { fontFamily: fonts.regular, fontSize: 13 },
  meterValue: { fontFamily: fonts.light, fontSize: 12 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
