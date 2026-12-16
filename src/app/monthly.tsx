import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { DayTasks, openDay } from '@/components/DayTasks';
import { PeriodNav } from '@/components/PeriodNav';
import { ScheduleSwitch } from '@/components/ScheduleSwitch';
import { Screen } from '@/components/Screen';
import { dateKey, fromKey } from '@/lib/dates';
import { WEEK_LETTERS, dayStats, doneShare, fromMonthKey, monthGrid, monthKey } from '@/lib/schedule';
import { useStudyPlans } from '@/lib/studyPlan';
import { useTasks } from '@/store/TasksProvider';
import { fonts, useTheme } from '@/theme';

export default function Monthly() {
  const theme = useTheme();
  const { state } = useTasks();
  const plans = useStudyPlans();
  const today = dateKey();
  const { month: param } = useLocalSearchParams<{ month?: string }>();

  const [month, setMonth] = useState(() => param ?? monthKey(new Date()));
  const [seenParam, setSeenParam] = useState(param);
  const [selected, setSelected] = useState(today);
  // Opened again from Yearly with a different month.
  if (param !== seenParam) {
    setSeenParam(param);
    if (param) setMonth(param);
  }

  const first = fromMonthKey(month);
  const grid = monthGrid(first.getFullYear(), first.getMonth());
  const days = grid.filter((d): d is Date => d !== null);
  const share = doneShare(state, days, today);
  const shift = (n: number) => setMonth(monthKey(new Date(first.getFullYear(), first.getMonth() + n, 1)));
  const selectedInMonth = selected.startsWith(month);

  return (
    <Screen headerExtra={<ScheduleSwitch current="/monthly" />}>
      <PeriodNav
        title={first.toLocaleDateString(undefined, { month: 'long' })}
        subtitle={share !== null ? `${first.getFullYear()} · ${Math.round(share * 100)}%` : String(first.getFullYear())}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        onReset={() => {
          setMonth(monthKey(new Date()));
          setSelected(today);
        }}
      />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.grid}>
          {WEEK_LETTERS.map((l, i) => (
            <Text key={i} style={[styles.letter, { color: theme.faint }]}>
              {l}
            </Text>
          ))}
          {grid.map((d, i) => {
            if (!d) return <View key={`b${i}`} style={styles.cell} />;
            const key = dateKey(d);
            const s = dayStats(state, key);
            const isToday = key === today;
            const isSel = key === selected;
            const past = key <= today;
            return (
              <Pressable
                key={key}
                onPress={() => (isSel ? openDay(key) : setSelected(key))}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityLabel={d.toDateString()}
              >
                <View
                  style={[
                    styles.num,
                    isToday ? { backgroundColor: theme.text } : null,
                    isSel && !isToday ? { borderColor: theme.text, borderWidth: 1 } : null,
                  ]}
                >
                  <Text style={[styles.numText, { color: isToday ? theme.background : past ? theme.text : theme.muted }]}>
                    {d.getDate()}
                  </Text>
                </View>
                <View style={styles.bar}>
                  {s.total ? (
                    <View style={[styles.barTrack, { backgroundColor: theme.border }]}>
                      <View
                        style={[
                          styles.barFill,
                          { backgroundColor: past ? theme.accent : theme.faint, width: past ? `${(s.done / s.total) * 100}%` : '100%', opacity: past ? 1 : 0.5 },
                        ]}
                      />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        {selectedInMonth ? (
          <View style={[styles.detail, { borderTopColor: theme.border }]}>
            <Pressable onPress={() => openDay(selected)} accessibilityRole="button">
              <Text style={[styles.detailTitle, { color: theme.text }]}>
                {fromKey(selected).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} ›
              </Text>
            </Pressable>
            <DayTasks state={state} plans={plans.items} day={selected} today={today} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 80, width: '100%', maxWidth: 560, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  letter: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.medium, fontSize: 11, letterSpacing: 1, marginBottom: 8 },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 6, gap: 5 },
  num: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fonts.light, fontSize: 15, fontVariant: ['tabular-nums'] },
  bar: { height: 3, width: 22 },
  barTrack: { height: 3, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 3 },
  detail: { marginTop: 20, paddingTop: 20, borderTopWidth: StyleSheet.hairlineWidth, gap: 14 },
  detailTitle: { fontFamily: fonts.regular, fontSize: 15 },
});
