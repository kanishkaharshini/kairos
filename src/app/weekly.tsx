import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DayTasks, openDay } from '@/components/DayTasks';
import { PeriodNav } from '@/components/PeriodNav';
import { ScheduleSwitch } from '@/components/ScheduleSwitch';
import { Screen } from '@/components/Screen';
import { addDays, dateKey } from '@/lib/dates';
import { dayStats, doneShare, shortDate, startOfWeek, weekDays } from '@/lib/schedule';
import { useStudyPlans } from '@/lib/studyPlan';
import { useTasks } from '@/store/TasksProvider';
import { fonts, useTheme } from '@/theme';

export default function Weekly() {
  const theme = useTheme();
  const { state } = useTasks();
  const plans = useStudyPlans();
  const today = dateKey();
  const [start, setStart] = useState(() => startOfWeek(new Date()));

  const days = weekDays(start);
  const isThisWeek = dateKey(start) === dateKey(startOfWeek(new Date()));
  const share = doneShare(state, days, today);

  return (
    <Screen headerExtra={<ScheduleSwitch current="/weekly" />}>
      <PeriodNav
        title={isThisWeek ? 'This week' : `${shortDate(days[0])} – ${shortDate(days[6])}`}
        subtitle={isThisWeek ? `${shortDate(days[0])} – ${shortDate(days[6])}` : String(days[6].getFullYear())}
        onPrev={() => setStart(addDays(start, -7))}
        onNext={() => setStart(addDays(start, 7))}
        onReset={() => setStart(startOfWeek(new Date()))}
      />
      {share !== null ? (
        <View style={styles.progress}>
          <View style={[styles.track, { backgroundColor: theme.border }]}>
            <View style={[styles.fill, { backgroundColor: theme.accent, width: `${share * 100}%` }]} />
          </View>
          <Text style={[styles.progressText, { color: theme.muted }]}>{Math.round(share * 100)}%</Text>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={styles.list}>
        {days.map((d) => {
          const key = dateKey(d);
          const isToday = key === today;
          const stats = dayStats(state, key);
          return (
            <View key={key} style={[styles.day, { borderBottomColor: theme.border }]}>
              <Pressable onPress={() => openDay(key)} style={styles.dayHead} accessibilityRole="button">
                <Text style={[styles.weekday, { color: isToday ? theme.text : theme.muted }]}>
                  {d.toLocaleDateString(undefined, { weekday: 'short' })}
                </Text>
                <View style={[styles.dateBubble, isToday ? { backgroundColor: theme.text } : null]}>
                  <Text style={[styles.date, { color: isToday ? theme.background : theme.text }]}>{d.getDate()}</Text>
                </View>
                {stats.total ? (
                  <Text style={[styles.count, { color: theme.faint }]}>
                    {key <= today ? `${stats.done}/${stats.total}` : stats.total}
                  </Text>
                ) : null}
              </Pressable>
              <View style={styles.tasks}>
                <DayTasks state={state} plans={plans.items} day={key} today={today} />
              </View>
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, paddingHorizontal: 24 },
  track: { flex: 1, height: 2, borderRadius: 1, overflow: 'hidden' },
  fill: { height: 2 },
  progressText: { fontFamily: fonts.regular, fontSize: 12, fontVariant: ['tabular-nums'] },
  list: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 80, width: '100%', maxWidth: 760, alignSelf: 'center' },
  day: { flexDirection: 'row', gap: 16, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  dayHead: { width: 56, alignItems: 'center', gap: 4 },
  weekday: { fontFamily: fonts.medium, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase' },
  dateBubble: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  date: { fontFamily: fonts.light, fontSize: 18, fontVariant: ['tabular-nums'] },
  count: { fontFamily: fonts.regular, fontSize: 11, fontVariant: ['tabular-nums'] },
  tasks: { flex: 1, justifyContent: 'center', minHeight: 40 },
});
