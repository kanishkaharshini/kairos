import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { success, tap } from '@/lib/haptics';
import { describePeriod, isExpired } from '@/lib/vision';
import { useVision } from '@/store/VisionProvider';
import { fonts, useTheme } from '@/theme';

const PERIOD_WORD = { day: 'day', week: 'week', month: 'month', year: 'year' } as const;

/**
 * When a vision's day, week, month or year is over, ask about it before it goes:
 * achieved it? Delete it, or keep it. One photo at a time.
 */
export function VisionReview() {
  const theme = useTheme();
  const { items, urls, ready, remove, keep } = useVision();
  const [later, setLater] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Notice when a period ends while the app is open (e.g. midnight).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const due = ready ? items.find((i) => isExpired(i, now) && !later.includes(i.id)) : undefined;
  if (!due) return null;

  const act = async (choice: 'delete' | 'keep') => {
    setBusy(true);
    if (choice === 'keep') {
      success();
      await keep(due);
    } else {
      tap();
      await remove(due);
    }
    setBusy(false);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      // Android back: ask again next time the app opens.
      onRequestClose={() => setLater((l) => [...l, due.id])}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <View style={[styles.photo, { backgroundColor: theme.surface }]}>
            {urls[due.id] ? (
              <Image
                source={{ uri: urls[due.id], cacheKey: due.id }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={250}
              />
            ) : null}
          </View>

          <Text style={[styles.kicker, { color: theme.faint }]}>
            Your {PERIOD_WORD[due.period]} is over · {describePeriod(due)}
          </Text>
          <Text style={[styles.question, { color: theme.text }]}>Did you achieve it?</Text>

          <View style={styles.actions}>
            <Pressable
              disabled={busy}
              onPress={() => act('delete')}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.button,
                { borderColor: theme.border, opacity: busy ? 0.4 : pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.buttonText, { color: theme.muted }]}>Delete</Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => act('keep')}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.button,
                {
                  backgroundColor: theme.text,
                  borderColor: theme.text,
                  opacity: busy ? 0.4 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Text style={[styles.buttonText, { color: theme.background }]}>Keep it</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth * 2,
    padding: 18,
  },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 16, overflow: 'hidden' },
  kicker: { fontFamily: fonts.regular, fontSize: 12, letterSpacing: 0.4, marginTop: 18 },
  question: { fontFamily: fonts.light, fontSize: 22, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 22 },
  button: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fonts.medium, fontSize: 15 },
});
