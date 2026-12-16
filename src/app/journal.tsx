import { useEffect, useMemo, useState } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BuntingRow } from '@/components/Bunting';
import { Scrap } from '@/components/Scrap';
import { Screen } from '@/components/Screen';
import { addDays, dateKey, formatTime, fromKey } from '@/lib/dates';
import { success, tap } from '@/lib/haptics';
import { photoUrls, removePhoto, savePhoto, useJournal, type Entry } from '@/lib/journal';
import { WEEK_LETTERS, monthGrid } from '@/lib/schedule';
import { newId } from '@/lib/tasks';
import { useAuth } from '@/store/AuthProvider';
import { fonts, useTheme } from '@/theme';

const RED = '#C0605A';
/** Timestamps from handlers (kept out of render for the React Compiler). */
const stamp = () => Date.now();

const dayTitle = (key: string, today: string) => {
  if (key === today) return 'Today';
  if (key === dateKey(addDays(fromKey(today), -1))) return 'Yesterday';
  return fromKey(key).toLocaleDateString(undefined, { weekday: 'long' });
};

const clock = (ms: number) => {
  const d = new Date(ms);
  return formatTime(d.getHours() * 60 + d.getMinutes());
};

type Writing = { entry: Entry | null };

export default function Journal() {
  const theme = useTheme();
  const { userId } = useAuth();
  const journal = useJournal();
  const today = dateKey();
  const { width } = useWindowDimensions();

  const [day, setDay] = useState(today);
  const [back, setBack] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [month, setMonth] = useState<Date | null>(null);
  const [viewing, setViewing] = useState<Entry | null>(null);
  const [writing, setWriting] = useState<Writing | null>(null);

  const mine = useMemo(
    () => journal.items.filter((e) => e.author === 'me' && !e.mood).sort((a, b) => a.createdAt - b.createdAt),
    [journal.items],
  );
  const entries = mine.filter((e) => e.day === day);

  // Signed links for the photos on screen: this day's, and the open month's.
  const monthPrefix = month ? dateKey(month).slice(0, 7) : null;
  const missing = mine
    .filter((e) => e.image && !urls[e.image] && (e.day === day || (monthPrefix !== null && e.day.startsWith(monthPrefix))))
    .map((e) => e.image)
    .join('|');
  useEffect(() => {
    if (!missing) return;
    let live = true;
    void photoUrls(missing.split('|')).then((found) => {
      if (live) setUrls((prev) => ({ ...prev, ...found }));
    });
    return () => {
      live = false;
    };
  }, [missing]);

  const go = (key: string) => {
    if (key > today || key === day) return;
    tap();
    setBack(key < day);
    setDay(key);
  };
  const shift = (n: number) => go(dateKey(addDays(fromKey(day), n)));

  // Swipe sideways to turn the page.
  const swipe = usePanGesture({
    runOnJS: true,
    activeOffsetX: [-30, 30],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      if (e.translationX > 60) shift(-1);
      else if (e.translationX < -60) shift(1);
    },
  });

  const save = async (body: string, photo: ImagePicker.ImagePickerAsset | null) => {
    const before = writing?.entry ?? null;
    const at = stamp();
    if (before) return journal.update(before.id, { body, updatedAt: at });
    const id = newId();
    const image = photo ? await savePhoto(userId, id, photo) : null;
    if (photo && image) setUrls((prev) => ({ ...prev, [image]: photo.uri }));
    const ok = await journal.add({ id, day, author: 'me', body, image, mood: null, createdAt: at, updatedAt: at });
    if (!ok && image) void removePhoto(image);
    return ok;
  };

  const remove = async (e: Entry) => {
    setWriting(null);
    const ok = await journal.remove(e.id);
    if (ok && e.image) void removePhoto(e.image);
  };

  return (
    <Screen
      headerExtra={
        <View style={styles.nav}>
          <Pressable onPress={() => shift(-1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous day">
            <Text style={[styles.chevron, { color: theme.muted }]}>‹</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              tap();
              const d = fromKey(day);
              setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
            }}
            style={[styles.dayPill, { backgroundColor: theme.surface }]}
            accessibilityRole="button"
            accessibilityLabel="Open calendar"
          >
            <Text style={[styles.dayText, { color: theme.text }]}>{dayTitle(day, today)}</Text>
          </Pressable>
          <Pressable
            onPress={() => shift(1)}
            hitSlop={10}
            disabled={day >= today}
            accessibilityRole="button"
            accessibilityLabel="Next day"
            style={{ opacity: day >= today ? 0.25 : 1 }}
          >
            <Text style={[styles.chevron, { color: theme.muted }]}>›</Text>
          </Pressable>
        </View>
      }
    >
      <GestureDetector gesture={swipe}>
        <View style={styles.flex}>
          <ScrollView contentContainerStyle={styles.page}>
            <BuntingRow width={Math.min(300, width * 0.44)} />
            <Animated.View key={day} entering={(back ? FadeInLeft : FadeInRight).duration(260)} style={styles.scraps}>
              <Text style={[styles.date, { color: theme.text }]}>
                {fromKey(day).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
              </Text>
              {entries.map((e, i) => (
                <Scrap
                  key={e.id}
                  entry={e}
                  index={i}
                  photo={e.image ? (urls[e.image] ?? null) : null}
                  time={clock(e.createdAt)}
                  onPress={() => (e.image ? setViewing(e) : setWriting({ entry: e }))}
                  onLongPress={() => setWriting({ entry: e })}
                />
              ))}
            </Animated.View>
          </ScrollView>
        </View>
      </GestureDetector>

      {journal.error ? <Text style={[styles.error, { color: RED }]}>{journal.error}</Text> : null}

      <Pressable
        onPress={() => {
          tap();
          setWriting({ entry: null });
        }}
        accessibilityRole="button"
        accessibilityLabel="Add to journal"
        style={({ pressed }) => [styles.fab, { backgroundColor: theme.chart, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
      >
        <Text style={styles.fabText}>＋</Text>
      </Pressable>

      <Modal visible={writing !== null} transparent animationType="fade" onRequestClose={() => setWriting(null)}>
        {writing ? (
          <Writer
            entry={writing.entry}
            photoUrl={writing.entry?.image ? (urls[writing.entry.image] ?? null) : null}
            onSave={save}
            onDelete={remove}
            onClose={() => setWriting(null)}
          />
        ) : null}
      </Modal>

      <Modal visible={month !== null} animationType="slide" onRequestClose={() => setMonth(null)}>
        {month ? (
          <PhotoCalendar
            month={month}
            day={day}
            today={today}
            entries={mine}
            urls={urls}
            onMonth={setMonth}
            onPick={(k) => {
              setMonth(null);
              go(k);
            }}
            onClose={() => setMonth(null)}
          />
        ) : null}
      </Modal>

      <Modal visible={viewing !== null} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewing(null)} accessibilityLabel="Close photo">
          {viewing?.image && urls[viewing.image] ? (
            <Image source={{ uri: urls[viewing.image] }} style={StyleSheet.absoluteFill} contentFit="contain" />
          ) : null}
        </Pressable>
      </Modal>
    </Screen>
  );
}

/** The paper you write on; it always sits above the keyboard. */
function Writer({
  entry,
  photoUrl,
  onSave,
  onDelete,
  onClose,
}: {
  entry: Entry | null;
  photoUrl: string | null;
  onSave: (body: string, photo: ImagePicker.ImagePickerAsset | null) => Promise<boolean>;
  onDelete: (e: Entry) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState(entry?.body ?? '');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const shown = photo?.uri ?? photoUrl;
  const canSave = !saving && (text.trim() !== '' || photo !== null || !!entry?.image);

  const pick = async () => {
    tap();
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!res.canceled && res.assets[0]) setPhoto(res.assets[0]);
  };

  const submit = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      if (await onSave(text.trim(), photo)) {
        success();
        onClose();
        return;
      }
      setError('Not saved');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Not saved');
    }
    setSaving(false);
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.writerWrap, { backgroundColor: theme.overlay }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <SafeAreaView edges={['top', 'bottom']} style={styles.writerSafe}>
        <View style={styles.writer}>
          {shown ? (
            <View style={styles.writerPhotoWrap}>
              <Image source={{ uri: shown }} style={styles.writerPhoto} contentFit="cover" />
              {photo ? (
                <Pressable onPress={() => setPhoto(null)} hitSlop={10} style={styles.writerX} accessibilityRole="button" accessibilityLabel="Remove photo">
                  <Text style={styles.writerXText}>×</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            multiline
            placeholder="Write…"
            placeholderTextColor="#B9A98A"
            textAlignVertical="top"
            style={[styles.writerInput, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            accessibilityLabel="Journal text"
          />
          {error ? <Text style={[styles.error, { color: RED }]}>{error}</Text> : null}
          <View style={styles.writerBar}>
            {entry ? (
              <Pressable onPress={() => (confirm ? onDelete(entry) : setConfirm(true))} hitSlop={10} accessibilityRole="button">
                <Text style={[styles.writerAction, { color: confirm ? RED : '#857C8C' }]}>{confirm ? 'Tap to delete' : 'Delete'}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={pick} hitSlop={10} accessibilityRole="button">
                <Text style={styles.writerAction}>{photo ? 'Change photo' : '＋ Photo'}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={submit}
              disabled={!canSave}
              accessibilityRole="button"
              style={({ pressed }) => [styles.writerSave, { opacity: !canSave ? 0.3 : pressed ? 0.7 : 1 }]}
            >
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.writerSaveText}>Save</Text>}
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

/** A month of days, each showing its first photo; days with only words get a coloured square. */
function PhotoCalendar({
  month,
  day,
  today,
  entries,
  urls,
  onMonth,
  onPick,
  onClose,
}: {
  month: Date;
  day: string;
  today: string;
  entries: Entry[];
  urls: Record<string, string>;
  onMonth: (d: Date) => void;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const days = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const e of entries) if (!map.get(e.day)) map.set(e.day, e.image);
    return map;
  }, [entries]);
  const shift = (n: number) => onMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.calHead}>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.calAction, { color: theme.muted }]}>Close</Text>
        </Pressable>
        <Pressable onPress={() => onPick(today)} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.calAction, { color: theme.text }]}>Today</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.calBody}>
        <View style={styles.calNav}>
          <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Previous month">
            <Text style={[styles.chevron, { color: theme.muted }]}>‹</Text>
          </Pressable>
          <Text style={[styles.calTitle, { color: theme.text }]}>
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </Text>
          <Pressable onPress={() => shift(1)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Next month">
            <Text style={[styles.chevron, { color: theme.muted }]}>›</Text>
          </Pressable>
        </View>
        <View style={styles.grid}>
          {WEEK_LETTERS.map((l, i) => (
            <Text key={i} style={[styles.letter, { color: theme.muted }]}>
              {l}
            </Text>
          ))}
          {monthGrid(month.getFullYear(), month.getMonth()).map((d, i) => {
            if (!d) return <View key={`b${i}`} style={styles.cell} />;
            const key = dateKey(d);
            const future = key > today;
            const image = days.get(key);
            const url = image ? urls[image] : null;
            return (
              <Pressable
                key={key}
                disabled={future}
                onPress={() => (key === day ? onClose() : onPick(key))}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityLabel={d.toDateString()}
              >
                <View
                  style={[
                    styles.cellInner,
                    { backgroundColor: days.has(key) ? theme.pop : theme.surface, opacity: future ? 0.35 : 1 },
                    key === day ? { borderWidth: 2, borderColor: theme.accent } : null,
                  ]}
                >
                  {url ? (
                    <>
                      <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      <View style={[StyleSheet.absoluteFill, styles.cellShade]} />
                    </>
                  ) : null}
                  <Text
                    style={[
                      styles.cellNum,
                      { color: days.has(key) ? '#FFFFFF' : key === today ? theme.accent : theme.text },
                    ]}
                  >
                    {d.getDate()}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chevron: { fontSize: 28, paddingHorizontal: 8, fontFamily: fonts.light },
  dayPill: { borderRadius: 999, paddingHorizontal: 18, height: 38, justifyContent: 'center' },
  dayText: { fontFamily: fonts.medium, fontSize: 15 },
  page: { paddingBottom: 120, flexGrow: 1 },
  scraps: { paddingHorizontal: 22, gap: 30, width: '100%', maxWidth: 560, alignSelf: 'center' },
  date: { fontFamily: fonts.hand, fontSize: 32, textAlign: 'center', marginTop: 4 },
  error: { textAlign: 'center', fontFamily: fonts.regular, fontSize: 13, paddingVertical: 6 },
  fab: {
    position: 'absolute',
    right: 22,
    bottom: 22,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: { color: '#FFFFFF', fontSize: 26, lineHeight: 32, fontFamily: fonts.medium },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  writerWrap: { flex: 1, justifyContent: 'flex-end' },
  writerSafe: { width: '100%', maxWidth: 560, alignSelf: 'center', flexShrink: 1 },
  writer: { margin: 14, padding: 18, borderRadius: 18, backgroundColor: '#FFF8E1', flexShrink: 1 },
  writerPhotoWrap: { alignSelf: 'flex-start', marginBottom: 10 },
  writerPhoto: { width: 96, height: 96, borderRadius: 8 },
  writerX: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#3A3340',
    alignItems: 'center',
    justifyContent: 'center',
  },
  writerXText: { color: '#FFFFFF', fontSize: 14, lineHeight: 18 },
  writerInput: { fontFamily: fonts.hand, fontSize: 24, lineHeight: 30, color: '#3A3340', minHeight: 110, maxHeight: 220, padding: 0 },
  writerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  writerAction: { fontFamily: fonts.medium, fontSize: 15, color: '#3A3340' },
  writerSave: { backgroundColor: '#3A3340', borderRadius: 999, height: 40, minWidth: 84, alignItems: 'center', justifyContent: 'center' },
  writerSaveText: { fontFamily: fonts.medium, fontSize: 15, color: '#FFFFFF' },
  calHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 14 },
  calAction: { fontFamily: fonts.medium, fontSize: 15 },
  calBody: { paddingHorizontal: 14, paddingBottom: 40, width: '100%', maxWidth: 560, alignSelf: 'center' },
  calNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, paddingHorizontal: 6 },
  calTitle: { fontFamily: fonts.hand, fontSize: 32 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  letter: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.medium, fontSize: 11, marginBottom: 8 },
  cell: { width: `${100 / 7}%`, padding: 3 },
  cellInner: { aspectRatio: 0.82, borderRadius: 10, overflow: 'hidden', padding: 6 },
  cellShade: { backgroundColor: 'rgba(0,0,0,0.18)' },
  cellNum: { fontFamily: fonts.medium, fontSize: 13 },
});
