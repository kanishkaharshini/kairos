import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { formatTime } from '@/lib/dates';
import { topicFor, type StudyPlan } from '@/lib/studyPlan';
import { TASK_COLORS, isDone, tasksForDay, type State } from '@/lib/tasks';
import { fonts, useTheme } from '@/theme';

/** Open a day in the Daily view. */
export const openDay = (key: string) => router.replace({ pathname: '/daily', params: { day: key } });

/** A compact, read-only list of a day's tasks (with study-plan topics). Tap to open the day. */
export function DayTasks({
  state,
  plans,
  day,
  today,
}: {
  state: State;
  plans: StudyPlan[];
  day: string;
  today: string;
}) {
  const theme = useTheme();
  const list = tasksForDay(state.tasks, day);
  if (!list.length) return null;
  return (
    <Pressable onPress={() => openDay(day)} style={({ pressed }) => [styles.list, { opacity: pressed ? 0.6 : 1 }]}>
      {list.map((task) => {
        const done = isDone(state, task.id, day);
        const plan = plans.find((p) => p.taskId === task.id);
        const topic = plan ? topicFor(plan, task, day, today) : null;
        const color = task.time === null ? theme.faint : TASK_COLORS[task.color];
        return (
          <View key={task.id} style={styles.row}>
            <View style={[styles.dot, { borderColor: color, backgroundColor: done ? color : 'transparent' }]} />
            <Text style={[styles.time, { color: theme.faint }]}>{task.time === null ? '' : formatTime(task.time)}</Text>
            <Text
              numberOfLines={1}
              style={[
                styles.title,
                { color: done ? theme.faint : theme.text },
                done ? styles.struck : null,
              ]}
            >
              {task.title}
              {topic ? <Text style={{ color: theme.muted }}>{`  ·  ${topic.title}`}</Text> : null}
            </Text>
          </View>
        );
      })}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  time: { fontFamily: fonts.regular, fontSize: 11, width: 58, fontVariant: ['tabular-nums'] },
  title: { flex: 1, fontFamily: fonts.light, fontSize: 14 },
  struck: { textDecorationLine: 'line-through' },
});
