import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MiniCalendar } from '@/components/MiniCalendar';
import { Screen } from '@/components/Screen';
import { Recorder, VoicePlayer } from '@/components/Voice';
import { useCollection } from '@/lib/collection';
import { dateKey, fromKey } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import {
  ideaFromRow,
  ideaName,
  ideaToRow,
  removeVoice,
  saveVoice,
  voiceUrl,
  type Idea,
  type IdeaRow,
} from '@/lib/ideas';
import { fetchPreview, normaliseUrl, siteName } from '@/lib/linkPreview';
import { listen, speechSupported, type Listener } from '@/lib/speech';
import { newId } from '@/lib/tasks';
import { useAuth } from '@/store/AuthProvider';
import { fonts, useTheme } from '@/theme';

const RED = '#C0605A';

/** The current time, for saving (only called from event handlers). */
const stamp = () => Date.now();

const day = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** The open sheet: reading an idea, or writing one (new when there's no id). */
type Sheet = { mode: 'read'; id: string } | { mode: 'write'; id: string | null };

export default function IdeasScreen() {
  const theme = useTheme();
  const { userId } = useAuth();
  const ideas = useCollection<Idea, IdeaRow>({ table: 'ideas', fromRow: ideaFromRow, toRow: ideaToRow });
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const current = sheet?.id ? (ideas.items.find((i) => i.id === sheet.id) ?? null) : null;

  /** Fill in the reference's title and picture in the background. */
  const previewRef = async (id: string, url: string) => {
    const p = await fetchPreview(url);
    if (p.title || p.image) {
      await ideas.update(id, { refTitle: p.title?.slice(0, 200) ?? null, refImage: p.image, updatedAt: stamp() });
    }
  };

  const save = async (data: SaveData, before: Idea | null) => {
    const now = stamp();
    const id = before?.id ?? newId();
    let voice = before?.voice ?? null;
    let voiceSeconds = before?.voiceSeconds ?? null;
    if (data.voice === 'removed') {
      voice = null;
      voiceSeconds = null;
    } else if (data.voice) {
      voice = await saveVoice(userId, id, data.voice.uri);
      voiceSeconds = data.voice.seconds;
    }
    const refChanged = data.refUrl !== (before?.refUrl ?? null);
    const idea: Idea = {
      id,
      name: data.name,
      postedOn: data.postedOn,
      refUrl: data.refUrl,
      refTitle: refChanged ? null : (before?.refTitle ?? null),
      refImage: refChanged ? null : (before?.refImage ?? null),
      note: data.note,
      script: before?.script ?? null,
      voice,
      voiceSeconds,
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
    };
    const ok = before ? await ideas.update(id, idea) : await ideas.add(idea);
    if (!ok) return false;
    if (before?.voice && before.voice !== voice) void removeVoice(before.voice);
    success();
    if (data.refUrl && refChanged) void previewRef(id, data.refUrl);
    return true;
  };

  const remove = (idea: Idea) => {
    setSheet(null);
    void ideas.remove(idea.id).then((ok) => {
      if (ok) void removeVoice(idea.voice);
    });
  };

  return (
    <Screen title="Content ideas">
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable
          onPress={() => {
            tap();
            setSheet({ mode: 'write', id: null });
          }}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.newIdea,
            { borderColor: theme.border, backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[styles.newIdeaPlus, { color: theme.text }]}>+</Text>
          <Text style={[styles.newIdeaTitle, { color: theme.text }]}>New idea</Text>
        </Pressable>

        {ideas.error ? <Text style={[styles.error, { color: RED }]}>{ideas.error}</Text> : null}

        {ideas.items.map((idea) => (
          <Animated.View key={idea.id} entering={FadeInDown.duration(300)} layout={LinearTransition.duration(220)}>
            <Pressable
              onPress={() => {
                tap();
                setSheet({ mode: 'read', id: idea.id });
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.file,
                { borderColor: theme.border, backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <View style={[styles.spine, { backgroundColor: idea.postedOn ? theme.pop : theme.accent }]} />
              <View style={styles.flex}>
                <Text style={[styles.fileName, { color: theme.text }]} numberOfLines={1}>
                  {ideaName(idea)}
                </Text>
                <Text style={[styles.date, { color: theme.muted }]}>
                  {day(new Date(idea.createdAt))}
                  {idea.postedOn ? `  ·  Posted ${day(fromKey(idea.postedOn))}` : ''}
                </Text>
              </View>
              <Text style={[styles.chevron, { color: theme.faint }]}>›</Text>
            </Pressable>
          </Animated.View>
        ))}
      </ScrollView>

      <Modal
        visible={sheet !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSheet(null)}
      >
        {sheet?.mode === 'read' && current ? (
          <Reader
            idea={current}
            onClose={() => setSheet(null)}
            onEdit={() => setSheet({ mode: 'write', id: current.id })}
            onDelete={() => remove(current)}
          />
        ) : sheet?.mode === 'write' ? (
          <Composer
            key={sheet.id ?? 'new'}
            idea={current}
            onClose={() => setSheet(sheet.id ? { mode: 'read', id: sheet.id } : null)}
            onSave={save}
          />
        ) : null}
      </Modal>
    </Screen>
  );
}

/** One idea, opened: exactly as it was written. */
function Reader({
  idea,
  onClose,
  onEdit,
  onDelete,
}: {
  idea: Idea;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const [confirm, setConfirm] = useState(false);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
  }, []);

  return (
    <SafeAreaView style={[styles.sheet, { backgroundColor: theme.background }]}>
      <View style={[styles.sheetHead, { borderBottomColor: theme.border }]}>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.cancel, { color: theme.muted }]}>Close</Text>
        </Pressable>
        <View style={styles.headActions}>
          <Pressable
            onPress={() => {
              if (confirm) {
                onDelete();
                return;
              }
              setConfirm(true);
              confirmTimer.current = setTimeout(() => setConfirm(false), 3000);
            }}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={[styles.cancel, { color: confirm ? RED : theme.muted }]}>{confirm ? 'Tap to delete' : 'Delete'}</Text>
          </Pressable>
          <Pressable
            onPress={onEdit}
            accessibilityRole="button"
            style={({ pressed }) => [styles.save, { backgroundColor: theme.text, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.saveText, { color: theme.background }]}>Edit</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.sheetBody, styles.reader]}>
        <View>
          <Text style={[styles.readerName, { color: theme.text }]}>{ideaName(idea)}</Text>
          <Text style={[styles.date, { color: theme.muted }]}>
            {day(new Date(idea.createdAt))}
            {idea.postedOn ? `  ·  Posted ${day(fromKey(idea.postedOn))}` : ''}
          </Text>
        </View>

        {idea.refUrl ? (
          <Pressable
            onPress={() => void Linking.openURL(idea.refUrl!)}
            accessibilityRole="link"
            accessibilityLabel={`Open reference: ${idea.refTitle ?? siteName(idea.refUrl)}`}
            style={[styles.ref, { borderColor: theme.border, backgroundColor: theme.surface }]}
          >
            <View style={[styles.refThumb, { backgroundColor: theme.border }]}>
              {idea.refImage ? (
                <Image source={{ uri: idea.refImage }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Text style={[styles.refInitial, { color: theme.muted }]}>↗</Text>
              )}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.refTitle, { color: theme.text }]} numberOfLines={1}>
                {idea.refTitle ?? 'Reference'}
              </Text>
              <Text style={[styles.refSite, { color: theme.muted }]} numberOfLines={1}>
                {siteName(idea.refUrl)} ↗
              </Text>
            </View>
          </Pressable>
        ) : null}

        {idea.voice ? <VoicePlayer load={() => voiceUrl(idea.voice!)} seconds={idea.voiceSeconds} /> : null}

        {idea.note ? (
          <Text style={[styles.body, { color: theme.text }]} selectable>
            {idea.note}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type SaveData = {
  name: string | null;
  postedOn: string | null;
  refUrl: string | null;
  note: string;
  /** A new recording, 'removed', or null for no change. */
  voice: { uri: string; seconds: number } | 'removed' | null;
};

type Mode = 'write' | 'speak' | 'record';

const LANGS = [
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'en-IN', label: 'English' },
];

function Composer({
  idea,
  onClose,
  onSave,
}: {
  idea: Idea | null;
  onClose: () => void;
  onSave: (data: SaveData, before: Idea | null) => Promise<boolean>;
}) {
  const theme = useTheme();
  const [name, setName] = useState(idea ? ideaName(idea) : '');
  const [postedOn, setPostedOn] = useState(idea?.postedOn ?? null);
  const [picking, setPicking] = useState(false);
  const [today] = useState(() => new Date());
  const [ref, setRef] = useState(idea?.refUrl ?? '');
  const [note, setNote] = useState(idea?.note ?? '');
  const [mode, setMode] = useState<Mode>(idea?.voice && !idea.note ? 'record' : 'write');
  const [lang, setLang] = useState('ta-IN');
  const [partial, setPartial] = useState('');
  const [listening, setListening] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [recording, setRecording] = useState<{ uri: string; seconds: number } | null>(null);
  const [voiceRemoved, setVoiceRemoved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listener = useRef<Listener | null>(null);
  const noteInput = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => () => listener.current?.stop(), []);

  const refUrl = ref.trim() ? normaliseUrl(ref) : null;
  const refBad = ref.trim() !== '' && !refUrl;
  const hasVoice = recording !== null || (!!idea?.voice && !voiceRemoved);
  const canSave = !saving && !refBad && (note.trim() !== '' || hasVoice || !!refUrl);

  const toggleListening = () => {
    setSpeechError(null);
    if (listening) {
      listener.current?.stop();
      return;
    }
    const l = listen({
      lang,
      onText: (t) => setNote((n) => (n.trim() ? `${n.trimEnd()} ${t}` : t)),
      onPartial: setPartial,
      onEnd: () => {
        listener.current = null;
        setListening(false);
      },
      onError: setSpeechError,
    });
    if (!l) {
      setSpeechError('Speech-to-text isn’t available in this browser. Try Chrome.');
      return;
    }
    tap();
    listener.current = l;
    setListening(true);
  };

  const submit = async () => {
    listener.current?.stop();
    setSaving(true);
    setError(null);
    try {
      const ok = await onSave(
        {
          name: name.trim() || null,
          postedOn,
          refUrl,
          note,
          voice: recording ?? (voiceRemoved ? 'removed' : null),
        },
        idea,
      );
      if (ok) onClose();
      else setError('Couldn’t save. Check your connection and try again.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save.');
    } finally {
      setSaving(false);
    }
  };

  const webInput = Platform.OS === 'web' && ({ outlineStyle: 'none' } as object);

  return (
    <SafeAreaView style={[styles.sheet, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={[styles.sheetHead, { borderBottomColor: theme.border }]}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.cancel, { color: theme.muted }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.sheetTitle, { color: theme.text }]}>{idea ? 'Edit idea' : 'New idea'}</Text>
          <Pressable
            onPress={submit}
            disabled={!canSave}
            accessibilityRole="button"
            style={({ pressed }) => [styles.save, { backgroundColor: theme.text, opacity: !canSave ? 0.25 : pressed ? 0.7 : 1 }]}
          >
            {saving ? <ActivityIndicator size="small" color={theme.background} /> : <Text style={[styles.saveText, { color: theme.background }]}>Save</Text>}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="File name"
            placeholderTextColor={theme.faint}
            maxLength={80}
            style={[styles.nameInput, { color: theme.text, borderColor: theme.border }, webInput]}
            accessibilityLabel="File name"
          />
          <TextInput
            value={ref}
            onChangeText={setRef}
            placeholder="Reference link (optional)"
            placeholderTextColor={theme.faint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={[styles.refInput, { color: theme.text, borderColor: refBad ? RED : theme.border, backgroundColor: theme.surface }, webInput]}
            accessibilityLabel="Reference link"
          />
          {refBad ? <Text style={[styles.small, { color: RED }]}>Invalid link</Text> : null}

          <View style={{ height: 18 }} />
          <View style={[styles.modes, { borderColor: theme.border }]}>
            {(
              [
                ['write', 'Write'],
                ...(speechSupported ? ([['speak', 'Speak']] as const) : []),
                ['record', 'Record'],
              ] as const
            ).map(([m, label]) => (
              <Pressable
                key={m}
                onPress={() => {
                  if (listening) listener.current?.stop();
                  setMode(m);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === m }}
                style={[styles.mode, mode === m && { backgroundColor: theme.text }]}
              >
                <Text style={[styles.modeText, { color: mode === m ? theme.background : theme.muted }]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {mode === 'speak' ? (
            speechSupported ? (
              <View style={styles.speak}>
                <View style={styles.langs}>
                  {LANGS.map((l) => (
                    <Pressable
                      key={l.code}
                      onPress={() => setLang(l.code)}
                      disabled={listening}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: lang === l.code }}
                      style={[styles.lang, { borderColor: lang === l.code ? theme.text : theme.border, opacity: listening && lang !== l.code ? 0.4 : 1 }]}
                    >
                      <Text style={[styles.langText, { color: lang === l.code ? theme.text : theme.muted }]}>{l.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  onPress={toggleListening}
                  accessibilityRole="button"
                  accessibilityLabel={listening ? 'Stop listening' : 'Start speaking'}
                  style={({ pressed }) => [
                    styles.mic,
                    { borderColor: listening ? RED : theme.text, backgroundColor: listening ? RED : 'transparent', opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <Text style={[styles.micText, { color: listening ? '#FFFFFF' : theme.text }]}>{listening ? 'Stop' : 'Speak'}</Text>
                </Pressable>
                {listening ? (
                  <Text style={[styles.small, { color: theme.muted, textAlign: 'center' }]}>{partial || '…'}</Text>
                ) : null}
                {speechError ? <Text style={[styles.small, { color: RED, textAlign: 'center' }]}>{speechError}</Text> : null}
              </View>
            ) : null
          ) : null}

          {mode === 'record' ? (
            <View style={styles.recordBox}>
              {hasVoice ? (
                <View style={styles.recorded}>
                  <VoicePlayer
                    key={recording?.uri ?? idea?.voice ?? ''}
                    load={async () => (recording ? recording.uri : idea?.voice ? voiceUrl(idea.voice) : null)}
                    seconds={recording?.seconds ?? idea?.voiceSeconds ?? null}
                  />
                  <Pressable
                    onPress={() => {
                      setRecording(null);
                      if (idea?.voice) setVoiceRemoved(true);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.small, { color: theme.muted, textAlign: 'center' }]}>Delete and record again</Text>
                  </Pressable>
                </View>
              ) : (
                <Recorder onDone={(uri, seconds) => setRecording({ uri, seconds })} />
              )}
            </View>
          ) : null}

          {mode !== 'record' ? (
            <TextInput
              ref={noteInput}
              value={note}
              onChangeText={setNote}
              multiline
              placeholder="Paste your content idea here"
              placeholderTextColor={theme.faint}
              textAlignVertical="top"
              style={[styles.note, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }, webInput]}
              accessibilityLabel="Idea notes"
            />
          ) : null}

          <View style={styles.postedRow}>
            <Pressable onPress={() => setPicking((x) => !x)} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.postedText, { color: postedOn ? theme.text : theme.muted }]}>
                {postedOn ? `Posted ${day(fromKey(postedOn))}` : 'Posted on…'}
              </Text>
            </Pressable>
            {postedOn ? (
              <Pressable onPress={() => setPostedOn(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear posted date">
                <Text style={[styles.postedText, { color: theme.faint }]}>×</Text>
              </Pressable>
            ) : null}
          </View>
          {picking ? (
            <MiniCalendar
              value={postedOn ? fromKey(postedOn) : today}
              today={today}
              onSelect={(d) => {
                setPostedOn(dateKey(d));
                setPicking(false);
              }}
            />
          ) : null}

          {error ? <Text style={[styles.error, { color: RED }]}>{error}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 24, paddingBottom: 80, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'flex-start' },
  newIdea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 20,
    padding: 18,
  },
  newIdeaPlus: { fontFamily: fonts.thin, fontSize: 34, lineHeight: 38 },
  newIdeaTitle: { fontFamily: fonts.regular, fontSize: 17 },
  error: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  spine: { width: 5, height: 36, borderRadius: 3 },
  fileName: { fontFamily: fonts.medium, fontSize: 16, marginBottom: 3 },
  chevron: { fontFamily: fonts.thin, fontSize: 26 },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  reader: { gap: 18 },
  readerName: { fontFamily: fonts.light, fontSize: 26, marginBottom: 6 },
  nameInput: { fontFamily: fonts.medium, fontSize: 20, borderBottomWidth: 1, paddingVertical: 10, marginBottom: 18 },
  postedRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18, marginBottom: 8 },
  postedText: { fontFamily: fonts.regular, fontSize: 15 },
  ref: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 14, padding: 8 },
  refThumb: { width: 48, height: 48, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  refInitial: { fontSize: 18 },
  refTitle: { fontFamily: fonts.regular, fontSize: 14 },
  refSite: { fontFamily: fonts.light, fontSize: 12, marginTop: 2 },
  body: { fontFamily: fonts.light, fontSize: 15, lineHeight: 23 },
  date: { fontFamily: fonts.light, fontSize: 12 },
  sheet: { flex: 1 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cancel: { fontFamily: fonts.regular, fontSize: 15 },
  sheetTitle: { fontFamily: fonts.regular, fontSize: 16 },
  save: { borderRadius: 999, paddingHorizontal: 20, height: 36, minWidth: 72, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.medium, fontSize: 14 },
  sheetBody: { padding: 20, paddingBottom: 60, width: '100%', maxWidth: 640, alignSelf: 'center' },
  label: { fontFamily: fonts.regular, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 },
  refInput: { fontFamily: fonts.light, fontSize: 15, borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 14, paddingHorizontal: 14, height: 48 },
  small: { fontFamily: fonts.light, fontSize: 13, lineHeight: 19, marginTop: 6 },
  modes: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 999, padding: 3, marginBottom: 14 },
  mode: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  modeText: { fontFamily: fonts.regular, fontSize: 14 },
  speak: { alignItems: 'center', gap: 12, marginBottom: 14 },
  langs: { flexDirection: 'row', gap: 8 },
  lang: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  langText: { fontFamily: fonts.regular, fontSize: 13 },
  mic: { width: 88, height: 88, borderRadius: 44, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  micText: { fontFamily: fonts.medium, fontSize: 15 },
  tip: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 14, padding: 14, marginBottom: 14 },
  recordBox: { gap: 8, marginBottom: 8 },
  recorded: { gap: 10, paddingVertical: 14 },
  note: {
    fontFamily: fonts.light,
    fontSize: 16,
    lineHeight: 24,
    minHeight: 200,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 16,
    padding: 14,
  },
});
