import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { PeriodNav } from '@/components/PeriodNav';
import { ScheduleSwitch } from '@/components/ScheduleSwitch';
import { Screen } from '@/components/Screen';
import { dateKey } from '@/lib/dates';
import { dayStats, doneShare, monthGrid, monthKey } from '@/lib/schedule';
import { useTasks } from '@/store/TasksProvider';
import { fonts, useTheme } from '@/theme';

export default function Yearly() {
  const theme = useTheme();
  const { state } = useTasks();
  const today = dateKey();
  const [year, setYear] = useState(() => new Date().getFullYear());

  const all = Array.from({ length: 12 }, (_, m) => monthGrid(year, m).filter((d): d is Date => d !== null)).flat();
  const share = doneShare(state, all, today);

  return (
    <Screen headerExtra={<ScheduleSwitch current="/yearly" />}>
      <PeriodNav
        title={String(year)}
        subtitle={share !== null ? `${Math.round(share * 100)}%` : undefined}
        onPrev={() => setYear(year - 1)}
        onNext={() => setYear(year + 1)}
        onReset={() => setYear(new Date().getFullYear())}
      />
      <ScrollView contentContainerStyle={styles.body}>
        {Array.from({ length: 12 }, (_, m) => {
          const grid = monthGrid(year, m);
          const first = new Date(year, m, 1);
          const monthShare = doneShare(state, grid.filter((d): d is Date => d !== null), today);
          const isNow = monthKey(first) === today.slice(0, 7);
          return (
            <Pressable
              key={m}
              onPress={() => router.replace({ pathname: '/monthly', params: { month: monthKey(first) } })}
              style={({ pressed }) => [styles.month, { opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="button"
            >
              <View style={styles.monthHead}>
                <Text style={[styles.monthName, { color: isNow ? theme.text : theme.muted }]}>
                  {first.toLocaleDateString(undefined, { month: 'short' })}
                </Text>
                {monthShare !== null ? (
                  <Text style={[styles.monthShare, { color: theme.faint }]}>{Math.round(monthShare * 100)}%</Text>
                ) : null}
              </View>
              <View style={styles.grid}>
                {grid.map((d, i) => {
                  if (!d) return <View key={i} style={styles.cell} />;
                  const key = dateKey(d);
                  const s = dayStats(state, key);
                  const past = key <= today;
                  const ratio = s.total && past ? s.done / s.total : 0;
                  return (
                    <View key={i} style={styles.cell}>
                      <View
                        style={[
                          styles.square,
                          { backgroundColor: theme.border },
                          key === today ? { borderWidth: 1, borderColor: theme.text } : null,
                        ]}
                      >
                        {ratio > 0 ? (
                          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.chart, opacity: 0.25 + ratio * 0.75, borderRadius: 2 }]} />
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 24,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 80,
  },
  month: { width: 150 },
  monthHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 },
  monthName: { fontFamily: fonts.regular, fontSize: 14 },
  monthShare: { fontFamily: fonts.regular, fontSize: 11, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 1.5 },
  square: { flex: 1, borderRadius: 2, overflow: 'hidden' },
});
