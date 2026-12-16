import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';

import { PlanSheet } from '@/components/PlanSheet';
import { ScheduleSwitch } from '@/components/ScheduleSwitch';
import { Screen } from '@/components/Screen';
import { TaskSheet } from '@/components/TaskSheet';
import {
  addDays,
  dateKey,
  formatDayLabel,
  formatLongDate,
  formatTime,
  fromKey,
  minutesNow,
} from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import {
  isFinished,
  markDay,
  topicFor,
  useStudyPlans,
  type Topic,
} from '@/lib/studyPlan';
import {
  TASK_COLORS,
  describeRepeat,
  isDone,
  newId,
  tasksForDay,
  type Task,
  type TaskDraft,
} from '@/lib/tasks';
import { useTasks, type Removed } from '@/store/TasksProvider';
import { fonts, useTheme } from '@/theme';

/** Timestamps from handlers (kept out of render for the React Compiler). */
const stamp = () => Date.now();

export default function Daily() {
  const theme = useTheme();
  const { state, addTask, updateTask, removeTask, restoreTask, toggleDone } = useTasks();

  const { day: param } = useLocalSearchParams<{ day?: string }>();
  const [day, setDay] = useState(() => param ?? dateKey());
  const [seenParam, setSeenParam] = useState(param);
  // Opened again from Weekly or Monthly with a different day.
  if (param !== seenParam) {
    setSeenParam(param);
    if (param) setDay(param);
  }
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const plans = useStudyPlans();
  const [planFor, setPlanFor] = useState<Task | null>(null);
  const planOf = (taskId: string) => plans.items.find((p) => p.taskId === taskId) ?? null;

  const today = dateKey();
  const date = fromKey(day);
  const isToday = day === today;
  const list = useMemo(() => tasksForDay(state.tasks, day), [state.tasks, day]);
  const doneCount = list.filter((t) => isDone(state, t.id, day)).length;

  // Where the faint "now" line goes: before the first timed task still ahead.
  const nowIndex = useMemo(() => {
    if (!isToday) return -1;
    const mins = minutesNow();
    const i = list.findIndex((t) => t.time === null || t.time > mins);
    return i === -1 ? list.length : i;
  }, [list, isToday]);

  const firstAnytime = list.findIndex((t) => t.time === null);

  const openNew = () => {
    tap();
    setEditing(null);
    setSheetOpen(true);
  };

  const openEdit = (task: Task) => {
    setEditing(task);
    setSheetOpen(true);
  };

  const toggle = (task: Task, done: boolean) => {
    if (!done) success();
    else tap();
    toggleDone(task.id, day);
    const plan = planOf(task.id);
    if (!plan) return;
    const topics = markDay(plan, task, day, today, !done);
    if (topics !== plan.topics) {
      void plans.update(plan.id, { topics, finishedAck: false, updatedAt: stamp() });
    }
  };

  const savePlan = async (topics: Topic[]) => {
    const task = planFor;
    setPlanFor(null);
    if (!task) return;
    const plan = planOf(task.id);
    if (plan) await plans.update(plan.id, { topics, updatedAt: stamp() });
    else {
      const at = stamp();
      await plans.add({ id: newId(), taskId: task.id, topics, finishedAck: false, createdAt: at, updatedAt: at });
    }
  };

  const deletePlan = async () => {
    const plan = planFor ? planOf(planFor.id) : null;
    setPlanFor(null);
    if (plan) await plans.remove(plan.id);
  };

  // A plan whose every topic is done, waiting for "remove from schedule?".
  const finished = plans.items.find((p) => isFinished(p) && !p.finishedAck) ?? null;
  const finishedTask = finished ? (state.tasks.find((t) => t.id === finished.taskId) ?? null) : null;

  const finishRemove = async () => {
    if (!finished || !finishedTask) return;
    await plans.remove(finished.id);
    await removeTask(finishedTask.id);
  };

  const finishKeep = () => {
    if (finished) void plans.update(finished.id, { finishedAck: true, updatedAt: stamp() });
  };

  const save = async (draft: TaskDraft) => {
    setSheetOpen(false);
    if (editing) await updateTask(editing.id, draft);
    else await addTask(draft);
  };

  // The last removed task, so it can be brought back for a few seconds.
  const [removed, setRemoved] = useState<Removed | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(undoTimer.current ?? undefined), []);

  const removeById = async (id: string) => {
    tap();
    const snapshot = await removeTask(id);
    if (!snapshot) return;
    setRemoved(snapshot);
    clearTimeout(undoTimer.current ?? undefined);
    undoTimer.current = setTimeout(() => setRemoved(null), 5000);
  };

  const remove = async () => {
    if (!editing) return;
    setSheetOpen(false);
    await removeById(editing.id);
  };

  const undo = async () => {
    if (!removed) return;
    clearTimeout(undoTimer.current ?? undefined);
    setRemoved(null);
    await restoreTask(removed);
  };

  const shiftDay = (delta: number) => {
    tap();
    setDay(dateKey(addDays(date, delta)));
  };

  return (
    <Screen headerExtra={<ScheduleSwitch current="/daily" />}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Pressable onPress={() => shiftDay(-1)} hitSlop={12} accessibilityLabel="Previous day">
            <Text style={[styles.chevron, { color: theme.faint }]}>‹</Text>
          </Pressable>
          <Pressable
            onPress={() => setDay(dateKey())}
            style={styles.titleWrap}
            accessibilityHint="Jump to today"
          >
            <Text style={[styles.title, { color: theme.text }]}>{formatDayLabel(date)}</Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>{formatLongDate(date)}</Text>
          </Pressable>
          <Pressable onPress={() => shiftDay(1)} hitSlop={12} accessibilityLabel="Next day">
            <Text style={[styles.chevron, { color: theme.faint }]}>›</Text>
          </Pressable>
        </View>

        {list.length > 0 ? (
          <View style={styles.progress}>
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.fill,
                  { backgroundColor: theme.accent, width: `${(doneCount / list.length) * 100}%` },
                ]}
              />
            </View>
            <Text style={[styles.progressText, { color: theme.muted }]}>
              {doneCount} of {list.length}
            </Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {list.length === 0 ? (
          <Animated.View entering={FadeIn.duration(500)} style={styles.empty}>
            <Text style={[styles.emptyText, { color: theme.muted }]}>
              Nothing planned{isToday ? ' for today' : ''}.
            </Text>
          </Animated.View>
        ) : null}

        {list.map((task, i) => {
          const done = isDone(state, task.id, day);
          return (
            <Fragment key={task.id}>
              {i === nowIndex && i !== firstAnytime ? <NowLine /> : null}
              {i === firstAnytime ? (
                <Text style={[styles.groupLabel, { color: theme.faint }]}>Anytime</Text>
              ) : null}
              <Animated.View
                entering={FadeIn.duration(300)}
                exiting={FadeOut.duration(200)}
                layout={LinearTransition.duration(250)}
              >
                <Pressable
                  onPress={() => openEdit(task)}
                  style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <View style={styles.timeCol}>
                    <Text style={[styles.time, { color: done ? theme.faint : theme.muted }]}>
                      {task.time === null ? '' : formatTime(task.time)}
                    </Text>
                    {task.endTime !== null ? (
                      <Text style={[styles.time, styles.endTime, { color: theme.faint }]}>
                        {formatTime(task.endTime)}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => toggle(task, done)}
                    hitSlop={12}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done }}
                    accessibilityLabel={`Mark ${task.title} ${done ? 'not done' : 'done'}`}
                    style={[
                      styles.check,
                      {
                        borderColor: task.time === null ? theme.faint : TASK_COLORS[task.color],
                        backgroundColor: done
                          ? task.time === null
                            ? theme.accent
                            : TASK_COLORS[task.color]
                          : 'transparent',
                      },
                    ]}
                  >
                    {done ? <Text style={[styles.tick, { color: theme.background }]}>✓</Text> : null}
                  </Pressable>
                  <View style={styles.rowText}>
                    <Text
                      style={[
                        styles.taskTitle,
                        {
                          color: done ? theme.faint : theme.text,
                          textDecorationLine: done ? 'line-through' : 'none',
                        },
                      ]}
                      numberOfLines={2}
                    >
                      {task.title}
                    </Text>
                    {(() => {
                      const plan = planOf(task.id);
                      const topic = plan ? topicFor(plan, task, day, today) : null;
                      return topic ? (
                        <Text style={[styles.topic, { color: done ? theme.faint : theme.muted }]} numberOfLines={2}>
                          {topic.title}
                        </Text>
                      ) : null;
                    })()}
                    <Text style={[styles.meta, { color: theme.faint }]}>
                      {describeRepeat(task)}
                      {task.reminder !== null && task.time !== null
                        ? task.reminder === 0
                          ? ' · reminder'
                          : ` · ${task.reminder} min before`
                        : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => removeById(task.id)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${task.title}`}
                    style={({ pressed }) => [styles.remove, { opacity: pressed ? 0.4 : 1 }]}
                  >
                    <Text style={[styles.removeText, { color: theme.faint }]}>×</Text>
                  </Pressable>
                </Pressable>
              </Animated.View>
            </Fragment>
          );
        })}
        {nowIndex === list.length && list.length > 0 && firstAnytime === -1 ? <NowLine /> : null}
      </ScrollView>

      <Pressable
        onPress={openNew}
        accessibilityRole="button"
        accessibilityLabel="Add task"
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Text style={[styles.fabText, { color: theme.text }]}>+</Text>
      </Pressable>

      {removed ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(200)}
          style={[styles.toast, { backgroundColor: theme.text }]}
        >
          <Text style={[styles.toastText, { color: theme.background }]} numberOfLines={1}>
            Removed “{removed.task.title}”
          </Text>
          <Pressable onPress={undo} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.toastAction, { color: theme.background }]}>Undo</Text>
          </Pressable>
        </Animated.View>
      ) : null}

      <TaskSheet
        visible={sheetOpen}
        task={editing}
        date={day}
        onClose={() => setSheetOpen(false)}
        onSave={save}
        onDelete={editing ? remove : undefined}
        onPlan={
          editing
            ? () => {
                const task = editing;
                setSheetOpen(false);
                setPlanFor(task);
              }
            : undefined
        }
        planLabel={(() => {
          const plan = editing ? planOf(editing.id) : null;
          return plan ? `${plan.topics.filter((t) => t.doneOn).length} / ${plan.topics.length}` : null;
        })()}
      />

      <PlanSheet
        visible={planFor !== null}
        task={planFor}
        plan={planFor ? planOf(planFor.id) : null}
        today={today}
        onClose={() => setPlanFor(null)}
        onSave={savePlan}
        onDelete={deletePlan}
      />

      <Modal visible={finishedTask !== null} transparent animationType="fade" onRequestClose={finishKeep}>
        <View style={styles.scrim}>
          <View style={[styles.dialog, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <Text style={[styles.dialogTitle, { color: theme.text }]}>{finishedTask?.title} ✓</Text>
            <Text style={[styles.meta, { color: theme.muted }]}>
              {finished?.topics.length} / {finished?.topics.length}
            </Text>
            <Pressable
              onPress={finishRemove}
              accessibilityRole="button"
              style={({ pressed }) => [styles.dialogMain, { backgroundColor: theme.text, opacity: pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.dialogMainText, { color: theme.background }]}>Remove from schedule</Text>
            </Pressable>
            <Pressable onPress={finishKeep} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.dialogKeep, { color: theme.muted }]}>Keep</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function NowLine() {
  const theme = useTheme();
  return (
    <View style={styles.now} accessibilityLabel="Now">
      <View style={[styles.nowDot, { backgroundColor: theme.accent }]} />
      <View style={[styles.nowLine, { backgroundColor: theme.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  chevron: { fontSize: 28, paddingHorizontal: 8, fontFamily: fonts.thin },
  titleWrap: { flex: 1, alignItems: 'center' },
  title: { fontFamily: fonts.light, fontSize: 28, letterSpacing: -0.5 },
  subtitle: { fontFamily: fonts.light, fontSize: 13, marginTop: 2, letterSpacing: 0.3 },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
    paddingHorizontal: 8,
  },
  track: { flex: 1, height: 2, borderRadius: 1, overflow: 'hidden' },
  fill: { height: 2 },
  progressText: { fontFamily: fonts.regular, fontSize: 12, fontVariant: ['tabular-nums'] },
  list: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 120 },
  empty: { alignItems: 'center', marginTop: 120, gap: 6 },
  emptyText: { fontFamily: fonts.light, fontSize: 16 },
  emptyHint: { fontFamily: fonts.light, fontSize: 13 },
  groupLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginTop: 24,
    marginBottom: 4,
    marginLeft: 72,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 14 },
  timeCol: { width: 64, paddingTop: 3 },
  time: {
    fontFamily: fonts.regular,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  endTime: { fontFamily: fonts.light, fontSize: 11, marginTop: 2 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  tick: { fontSize: 12, fontFamily: fonts.medium, lineHeight: 14 },
  rowText: { flex: 1, gap: 3 },
  taskTitle: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22 },
  meta: { fontFamily: fonts.light, fontSize: 12 },
  topic: { fontFamily: fonts.light, fontSize: 14, lineHeight: 19 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    gap: 10,
    alignItems: 'center',
  },
  dialogTitle: { fontFamily: fonts.light, fontSize: 22 },
  dialogMain: { alignSelf: 'stretch', height: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  dialogMainText: { fontFamily: fonts.medium, fontSize: 15 },
  dialogKeep: { fontFamily: fonts.regular, fontSize: 14, paddingVertical: 6 },
  remove: { paddingHorizontal: 6, paddingTop: 0, marginLeft: 8 },
  removeText: { fontFamily: fonts.thin, fontSize: 22, lineHeight: 24 },
  toast: {
    position: 'absolute',
    left: 24,
    right: 96,
    bottom: 36,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    maxWidth: 420,
  },
  toastText: { flex: 1, fontFamily: fonts.regular, fontSize: 14 },
  toastAction: { fontFamily: fonts.medium, fontSize: 14, letterSpacing: 0.3 },
  now: { flexDirection: 'row', alignItems: 'center', marginVertical: 4, marginLeft: 56 },
  nowDot: { width: 6, height: 6, borderRadius: 3 },
  nowLine: { flex: 1, height: 1, opacity: 0.5 },
  fab: {
    position: 'absolute',
    right: 24,
    bottom: 32,
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  fabText: { fontFamily: fonts.thin, fontSize: 30, lineHeight: 34 },
});
