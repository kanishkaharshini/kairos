import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Chip } from './Chip';
import { TimeStepper } from './TimeStepper';
import { WEEKDAY_LETTERS, formatRange, minutesNow } from '@/lib/dates';
import { TASK_COLORS, type Repeat, type Task, type TaskColor, type TaskDraft } from '@/lib/tasks';
import { fonts, useTheme } from '@/theme';

type Props = {
  visible: boolean;
  /** The task being edited, or null to add a new one. */
  task: Task | null;
  /** Day a new task starts on. */
  date: string;
  onClose: () => void;
  onSave: (draft: TaskDraft) => void;
  onDelete?: () => void;
  /** Shown when editing: opens the study plan. Label like "3 / 12" or null for none yet. */
  onPlan?: () => void;
  planLabel?: string | null;
};

const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'once', label: 'Once' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'custom', label: 'Custom' },
];

const REMINDERS: { value: number | null; label: string }[] = [
  { value: null, label: 'Off' },
  { value: 0, label: 'On time' },
  { value: 5, label: '5 min before' },
  { value: 15, label: '15 min before' },
  { value: 30, label: '30 min before' },
];

const DAY = 24 * 60;

function formatLength(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

/** Next round half hour, as a sensible default time. */
function defaultTime(): number {
  return (Math.ceil((minutesNow() + 1) / 30) * 30) % (24 * 60);
}

export function TaskSheet(props: Props) {
  // A fresh form every time the sheet opens, filled from the task being edited.
  return <TaskSheetBody key={`${props.visible}-${props.task?.id ?? 'new'}`} {...props} />;
}

function TaskSheetBody({ visible, task, date, onClose, onSave, onDelete, onPlan, planLabel }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [start] = useState(() => task?.time ?? defaultTime());
  const [title, setTitle] = useState(task?.title ?? '');
  const [hasTime, setHasTime] = useState(task ? task.time !== null : true);
  const [time, setTime] = useState(start);
  const [repeat, setRepeat] = useState<Repeat>(task?.repeat ?? 'once');
  const [days, setDays] = useState<number[]>(() =>
    task?.days.length ? task.days : [new Date().getDay()],
  );
  const [reminder, setReminder] = useState<number | null>(task ? task.reminder : 0);
  const [endTime, setEndTime] = useState(task?.endTime ?? (start + 60) % DAY);
  const [color, setColor] = useState<TaskColor>(task?.color ?? 'amber');

  const canSave =
    title.trim().length > 0 &&
    (repeat !== 'custom' || days.length > 0) &&
    (!hasTime || endTime !== time);

  /** Moving the start keeps the same length, like a calendar does. */
  const changeStart = (next: number) => {
    const length = (endTime - time + DAY) % DAY || 60;
    setTime(next);
    setEndTime((next + length) % DAY);
  };

  const save = () => {
    if (!canSave) return;
    onSave({
      title: title.trim(),
      time: hasTime ? time : null,
      endTime: hasTime ? endTime : null,
      color,
      repeat,
      days: repeat === 'custom' ? [...days].sort() : [],
      date: task?.date ?? date,
      reminder: hasTime ? reminder : null,
    });
  };

  const toggleDay = (d: number) =>
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior="padding"
        style={styles.flex}
      >
        <Pressable style={[styles.backdrop, { backgroundColor: theme.overlay }]} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.surface, paddingBottom: insets.bottom + 20 },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="What needs doing?"
              placeholderTextColor={theme.faint}
              autoFocus={!task}
              returnKeyType="done"
              onSubmitEditing={save}
              style={[
                styles.input,
                { color: theme.text, borderBottomColor: theme.border },
                Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
              ]}
            />

            <Section label="Time">
              <View style={styles.chips}>
                <Chip label="At a time" selected={hasTime} onPress={() => setHasTime(true)} />
                <Chip label="Anytime" selected={!hasTime} onPress={() => setHasTime(false)} />
              </View>
              {hasTime ? (
                <View style={styles.range}>
                  <View style={styles.rangeRow}>
                    <Text style={[styles.rangeLabel, { color: theme.faint }]}>From</Text>
                    <TimeStepper compact name="Start" value={time} onChange={changeStart} />
                  </View>
                  <View style={styles.rangeRow}>
                    <Text style={[styles.rangeLabel, { color: theme.faint }]}>To</Text>
                    <TimeStepper compact name="End" value={endTime} onChange={setEndTime} />
                  </View>
                  <Text style={[styles.hint, styles.rangeHint, { color: theme.faint }]}>
                    {formatRange(time, endTime)} · {formatLength((endTime - time + DAY) % DAY)}
                  </Text>
                </View>
              ) : null}
            </Section>

            {hasTime ? (
              <Section label="Colour on the clock">
                <View style={styles.swatches}>
                  {(Object.keys(TASK_COLORS) as TaskColor[]).map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setColor(c)}
                      accessibilityRole="button"
                      accessibilityLabel={c}
                      accessibilityState={{ selected: color === c }}
                      style={[
                        styles.swatchRing,
                        { borderColor: color === c ? TASK_COLORS[c] : 'transparent' },
                      ]}
                    >
                      <View style={[styles.swatch, { backgroundColor: TASK_COLORS[c] }]} />
                    </Pressable>
                  ))}
                </View>
              </Section>
            ) : null}

            <Section label="Repeat">
              <View style={styles.chips}>
                {REPEATS.map((r) => (
                  <Chip
                    key={r.value}
                    label={r.label}
                    selected={repeat === r.value}
                    onPress={() => setRepeat(r.value)}
                  />
                ))}
              </View>
              {repeat === 'custom' ? (
                <View style={[styles.chips, styles.days]}>
                  {WEEKDAY_LETTERS.map((letter, d) => (
                    <Chip
                      key={d}
                      round
                      label={letter}
                      selected={days.includes(d)}
                      onPress={() => toggleDay(d)}
                    />
                  ))}
                </View>
              ) : null}
            </Section>

            {hasTime ? (
              <Section
                label="Reminder"
              >
                <View style={styles.chips}>
                  {REMINDERS.map((r) => (
                    <Chip
                      key={String(r.value)}
                      label={r.label}
                      selected={reminder === r.value}
                      onPress={() => setReminder(r.value)}
                    />
                  ))}
                </View>
              </Section>
            ) : null}

            {onPlan ? (
              <Pressable
                onPress={onPlan}
                accessibilityRole="button"
                style={({ pressed }) => [styles.planRow, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
              >
                <Text style={[styles.planLabel, { color: theme.text }]}>Study plan</Text>
                <Text style={[styles.planValue, { color: theme.muted }]}>{planLabel ?? 'Add'} ›</Text>
              </Pressable>
            ) : null}

            <View style={styles.actions}>
              {onDelete ? (
                <Pressable onPress={onDelete} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.delete, { color: theme.muted }]}>Delete</Text>
                </Pressable>
              ) : (
                <View />
              )}
              <Pressable
                onPress={save}
                disabled={!canSave}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.save,
                  { backgroundColor: theme.text, opacity: !canSave ? 0.25 : pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.saveText, { color: theme.background }]}>
                  {task ? 'Save' : 'Add'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Section({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionLabel, { color: theme.muted }]}>{label}</Text>
      {children}
      {hint ? <Text style={[styles.hint, { color: theme.faint }]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 10 },
  content: { paddingHorizontal: 24, paddingTop: 16 },
  input: {
    fontFamily: fonts.light,
    fontSize: 22,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
  },
  section: { marginTop: 24 },
  sectionLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  hint: { fontFamily: fonts.light, fontSize: 12, marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  days: { marginTop: 14, justifyContent: 'space-between' },
  range: { marginTop: 12, gap: 4 },
  rangeRow: { flexDirection: 'row', alignItems: 'center' },
  rangeLabel: {
    width: 44,
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  rangeHint: { textAlign: 'center', marginTop: 4 },
  swatches: { flexDirection: 'row', gap: 10 },
  swatchRing: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: { width: 24, height: 24, borderRadius: 12 },
  planRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginTop: 8,
  },
  planLabel: { fontFamily: fonts.regular, fontSize: 15 },
  planValue: { fontFamily: fonts.regular, fontSize: 14 },
  actions: {
    marginTop: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  delete: { fontFamily: fonts.regular, fontSize: 14 },
  save: { paddingHorizontal: 28, paddingVertical: 12, borderRadius: 999 },
  saveText: { fontFamily: fonts.medium, fontSize: 14, letterSpacing: 0.5 },
});
