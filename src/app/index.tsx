import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Clock } from '@/components/Clock';
import { Screen } from '@/components/Screen';
import { nowAndNext, type Slot } from '@/lib/clockArcs';
import { formatRange } from '@/lib/dates';
import { useTasks } from '@/store/TasksProvider';
import { fonts, useTheme } from '@/theme';

export default function Home() {
  // Keep the screen on while the clock is showing, like a desk clock.
  useKeepAwake();
  const { state } = useTasks();

  // Re-check what's on as time passes.
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    const id = setInterval(() => setMinute(Math.floor(Date.now() / 60000)), 15000);
    return () => clearInterval(id);
  }, []);
  const { current, next } = nowAndNext(state, new Date(minute * 60000));

  return (
    <Screen>
      <View style={styles.center}>
        <Clock />
        {current || next ? (
          <Animated.View entering={FadeIn.delay(400).duration(800)}>
            <Pressable
              onPress={() => router.navigate('/daily')}
              hitSlop={12}
              accessibilityRole="link"
              accessibilityHint="Opens your daily schedule"
              style={styles.slots}
            >
              {current ? <SlotRow label="Now" slot={current} strong /> : null}
              {next ? <SlotRow label="Next" slot={next} /> : null}
            </Pressable>
          </Animated.View>
        ) : null}
      </View>
    </Screen>
  );
}

function SlotRow({ label, slot, strong }: { label: string; slot: Slot; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: theme.faint }]}>{label}</Text>
      <View style={[styles.dot, { backgroundColor: slot.color }]} />
      <Text
        style={[
          styles.title,
          { color: strong ? theme.text : theme.muted, fontFamily: strong ? fonts.regular : fonts.light },
        ]}
        numberOfLines={1}
      >
        {slot.title}
      </Text>
      <Text style={[styles.time, { color: theme.muted }]}>
        {formatRange(slot.time, slot.endTime)}
        {slot.tomorrow ? ' · tomorrow' : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 56 },
  slots: { marginTop: 28, gap: 12, paddingHorizontal: 32 },
  row: { flexDirection: 'row', alignItems: 'center' },
  label: {
    width: 44,
    fontFamily: fonts.regular,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 10 },
  title: { fontSize: 15, maxWidth: 160, marginRight: 10 },
  time: { fontFamily: fonts.light, fontSize: 13 },
});
