import { useState } from 'react';
import {
  ActivityIndicator,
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
import * as DocumentPicker from 'expo-document-picker';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fromKey } from '@/lib/dates';
import { tap } from '@/lib/haptics';
import { parseTopics, readPlanFile, toTopics, topicFor, type StudyPlan, type Topic } from '@/lib/studyPlan';
import type { Task } from '@/lib/tasks';
import { fonts, useTheme } from '@/theme';

const RED = '#C0605A';

type Props = {
  visible: boolean;
  task: Task | null;
  plan: StudyPlan | null;
  today: string;
  onClose: () => void;
  onSave: (topics: Topic[]) => void;
  onDelete: () => void;
};

export function PlanSheet(props: Props) {
  return (
    <Modal visible={props.visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {props.visible && props.task ? <PlanBody key={props.plan?.id ?? 'new'} {...props} task={props.task} /> : null}
    </Modal>
  );
}

function PlanBody({ task, plan, today, onClose, onSave, onDelete }: Props & { task: Task }) {
  const theme = useTheme();
  const [topics, setTopics] = useState<Topic[]>(plan?.topics ?? []);
  const [importing, setImporting] = useState(!plan || plan.topics.length === 0);
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const parsed = parseTopics(text);
  const current = topicFor(
    { id: '', taskId: task.id, finishedAck: false, createdAt: 0, updatedAt: 0, ...plan, topics },
    task,
    today,
    today,
  );
  const doneCount = topics.filter((t) => t.doneOn).length;
  const webInput = Platform.OS === 'web' && ({ outlineStyle: 'none' } as object);

  const upload = async () => {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/*', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    setReading(true);
    try {
      const content = await readPlanFile(res.assets[0]);
      setText(content.trim());
      if (!parseTopics(content).length) setError('No topics found');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t read this file');
    } finally {
      setReading(false);
    }
  };

  const applyImport = () => {
    tap();
    // Replacing keeps what's already done, then adds the new list.
    setTopics((prev) => [...prev.filter((t) => t.doneOn), ...toTopics(parsed)]);
    setText('');
    setImporting(false);
  };

  const addOne = () => {
    const title = adding.trim();
    if (!title) return;
    setTopics((prev) => [...prev, ...toTopics([title])]);
    setAdding('');
  };

  const canSave = !importing && topics.length > 0;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={[styles.head, { borderBottomColor: theme.border }]}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.cancel, { color: theme.muted }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
            {task.title}
          </Text>
          <Pressable
            onPress={() => onSave(topics)}
            disabled={!canSave}
            accessibilityRole="button"
            style={({ pressed }) => [styles.save, { backgroundColor: theme.text, opacity: !canSave ? 0.25 : pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.saveText, { color: theme.background }]}>Save</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {importing ? (
            <>
              <Pressable
                onPress={upload}
                disabled={reading}
                accessibilityRole="button"
                style={({ pressed }) => [styles.upload, { borderColor: theme.border, backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 }]}
              >
                {reading ? <ActivityIndicator color={theme.muted} /> : <Text style={[styles.uploadText, { color: theme.text }]}>Upload file</Text>}
              </Pressable>
              <TextInput
                value={text}
                onChangeText={setText}
                multiline
                placeholder="Or paste topics, one per line"
                placeholderTextColor={theme.faint}
                textAlignVertical="top"
                style={[styles.paste, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }, webInput]}
                accessibilityLabel="Topics"
              />
              {error ? <Text style={[styles.small, { color: RED }]}>{error}</Text> : null}
              <View style={styles.importRow}>
                {topics.length ? (
                  <Pressable onPress={() => setImporting(false)} hitSlop={8} accessibilityRole="button">
                    <Text style={[styles.link, { color: theme.muted }]}>Back</Text>
                  </Pressable>
                ) : (
                  <View />
                )}
                <Pressable
                  onPress={applyImport}
                  disabled={!parsed.length}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.pill, { borderColor: theme.text, opacity: !parsed.length ? 0.3 : pressed ? 0.7 : 1 }]}
                >
                  <Text style={[styles.pillText, { color: theme.text }]}>
                    {parsed.length ? `Use ${parsed.length} topic${parsed.length === 1 ? '' : 's'}` : 'Use'}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={[styles.count, { color: theme.muted }]}>
                {doneCount} / {topics.length}
              </Text>
              {topics.map((t, i) => {
                const isCurrent = current?.id === t.id;
                return (
                  <View key={t.id} style={[styles.topic, { borderBottomColor: theme.border }]}>
                    <Text style={[styles.index, { color: theme.faint }]}>{i + 1}</Text>
                    <View style={styles.flex}>
                      <Text
                        style={[
                          styles.topicText,
                          { color: t.doneOn ? theme.faint : theme.text, fontFamily: isCurrent ? fonts.regular : fonts.light },
                          t.doneOn ? styles.struck : null,
                        ]}
                      >
                        {t.title}
                      </Text>
                      {t.doneOn ? (
                        <Text style={[styles.meta, { color: theme.faint }]}>
                          {fromKey(t.doneOn).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                        </Text>
                      ) : isCurrent ? (
                        <Text style={[styles.meta, { color: theme.chart }]}>Today</Text>
                      ) : null}
                    </View>
                    <Pressable
                      onPress={() => setTopics((prev) => prev.filter((x) => x.id !== t.id))}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${t.title}`}
                    >
                      <Text style={[styles.remove, { color: theme.faint }]}>×</Text>
                    </Pressable>
                  </View>
                );
              })}
              <TextInput
                value={adding}
                onChangeText={setAdding}
                onSubmitEditing={addOne}
                placeholder="Add topic"
                placeholderTextColor={theme.faint}
                returnKeyType="done"
                blurOnSubmit={false}
                style={[styles.add, { color: theme.text, borderBottomColor: theme.border }, webInput]}
                accessibilityLabel="Add topic"
              />
              <View style={styles.footer}>
                <Pressable onPress={() => setImporting(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={[styles.link, { color: theme.muted }]}>Import more</Text>
                </Pressable>
                {plan ? (
                  <Pressable
                    onPress={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
                    hitSlop={8}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.link, { color: confirmDelete ? RED : theme.faint }]}>
                      {confirmDelete ? 'Tap to delete plan' : 'Delete plan'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cancel: { fontFamily: fonts.regular, fontSize: 15 },
  title: { fontFamily: fonts.regular, fontSize: 16, flexShrink: 1 },
  save: { borderRadius: 999, paddingHorizontal: 20, height: 36, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.medium, fontSize: 14 },
  body: { padding: 20, paddingBottom: 60, width: '100%', maxWidth: 640, alignSelf: 'center', gap: 12 },
  upload: { height: 52, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth * 2, alignItems: 'center', justifyContent: 'center' },
  uploadText: { fontFamily: fonts.regular, fontSize: 15 },
  paste: {
    fontFamily: fonts.light,
    fontSize: 15,
    lineHeight: 22,
    minHeight: 220,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 14,
    padding: 14,
  },
  small: { fontFamily: fonts.light, fontSize: 13 },
  importRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  pillText: { fontFamily: fonts.regular, fontSize: 14 },
  link: { fontFamily: fonts.regular, fontSize: 14 },
  count: { fontFamily: fonts.regular, fontSize: 13 },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  index: { fontFamily: fonts.regular, fontSize: 12, minWidth: 22, textAlign: 'right' },
  topicText: { fontSize: 15 },
  struck: { textDecorationLine: 'line-through' },
  meta: { fontFamily: fonts.regular, fontSize: 11, marginTop: 2 },
  remove: { fontSize: 20, lineHeight: 22 },
  add: { fontFamily: fonts.light, fontSize: 15, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
});
