import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ScrollView as BoardScroll } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Dropdown, MenuDivider, MenuOption } from '@/components/Dropdown';
import { Moodboard, useBoardLayout } from '@/components/Moodboard';
import { PeriodMenu } from '@/components/PeriodMenu';
import { Screen } from '@/components/Screen';
import { success, tap } from '@/lib/haptics';
import {
  describePeriod,
  inPeriod,
  isExpired,
  periodAt,
  periodTag,
  type Period,
  type VisionItem,
} from '@/lib/vision';
import { useVision } from '@/store/VisionProvider';
import { fonts, useTheme } from '@/theme';

type Board = 'home' | Period | 'kept';

const BOARDS: { key: Board; label: string; hint?: string }[] = [
  { key: 'home', label: 'Home', hint: 'All, mixed' },
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'year', label: 'Year' },
];

const isPeriod = (b: Board): b is Period => b !== 'home' && b !== 'kept';

/** Stable shuffle: the same seed gives the same order. */
function mix(items: VisionItem[], seed: number) {
  const score = (id: string) => {
    let h = 2166136261 ^ seed;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  return [...items].sort((a, b) => score(a.id) - score(b.id));
}

const newSeed = () => Math.floor(Math.random() * 100000);

export default function Vision() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { items, urls, error, add } = useVision();
  const [boardName, setBoardName] = useState<Board>('home');
  // Any date inside the day / week / month / year being shown.
  const [anchor, setAnchor] = useState(() => Date.now());
  // The mixed Home board is dealt afresh on every visit.
  const [homeSeed, setHomeSeed] = useState(newSeed);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<VisionItem | null>(null);
  const board = useBoardLayout();

  // Re-check every half minute so a finished day drops off the board.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const today = new Date(now);

  const choose = (next: Board) => {
    setBoardName(next);
    setAnchor(now);
    if (next === 'home') reshuffleHome();
  };
  const reshuffleHome = () => {
    board.forget('home-');
    setHomeSeed(newSeed());
  };

  const view = isPeriod(boardName) ? periodAt(boardName, new Date(anchor), today) : null;
  const shown =
    boardName === 'home'
      ? mix(items.filter((i) => i.kept || !isExpired(i, now)), homeSeed)
      : boardName === 'kept'
        ? items.filter((i) => i.kept)
        : items.filter(
            (i) => view && inPeriod(i, boardName, view.endsAt) && (view.past || (!i.kept && !isExpired(i, now))),
          );
  const canAdd = view !== null && !view.past;

  const pick = async () => {
    if (!view || view.past || !isPeriod(boardName) || busy) return;
    const target = view.endsAt;
    const period = boardName;
    tap();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 0.8,
    });
    if (result.canceled) return;
    setBusy(true);
    await add(period, result.assets, target);
    setBusy(false);
    success();
  };

  const content = Math.min(width, 900) - 48;
  const boardLabel = boardName === 'kept' ? 'Kept' : BOARDS.find((b) => b.key === boardName)!.label;

  return (
    <Screen title="Vision board">
      <View style={styles.controls}>
        <View style={styles.dropdowns}>
          <Dropdown label={boardLabel} accessibilityLabel="Board" strong menuWidth={220}>
            {(close) => (
              <>
                {BOARDS.map((b) => (
                  <MenuOption
                    key={b.key}
                    label={b.label}
                    hint={b.hint}
                    selected={boardName === b.key}
                    onPress={() => {
                      choose(b.key);
                      close();
                    }}
                  />
                ))}
                <MenuDivider />
                <MenuOption
                  label="Kept"
                  hint="Achieved"
                  selected={boardName === 'kept'}
                  onPress={() => {
                    choose('kept');
                    close();
                  }}
                />
              </>
            )}
          </Dropdown>

          {view && isPeriod(boardName) ? (
            <Dropdown
              key={boardName}
              label={view.label}
              accessibilityLabel={`Which ${boardName}`}
              menuWidth={boardName === 'day' ? 300 : 270}
            >
              {(close) => (
                <PeriodMenu
                  period={boardName}
                  anchor={new Date(anchor)}
                  today={today}
                  onPick={(date) => {
                    setAnchor(date.getTime());
                    close();
                  }}
                />
              )}
            </Dropdown>
          ) : null}
        </View>

        <View style={styles.noteRow}>
          <Text style={[styles.note, { color: theme.faint }]}>
            {view ? view.note : ''}
          </Text>
          {shown.length > 1 ? (
            <Pressable
              onPress={() => {
                tap();
                if (boardName === 'home') reshuffleHome();
                else board.shuffle(shown.map((i) => i.id));
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Shuffle the board"
            >
              <Text style={[styles.shuffle, { color: theme.muted }]}>Shuffle</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {error ? <Text style={[styles.error, { color: '#C0605A' }]}>{error}</Text> : null}

      <BoardScroll contentContainerStyle={styles.scroll}>
        {shown.length ? (
          <Moodboard
            key={boardName === 'home' ? `home-${homeSeed}` : 'board'}
            items={shown}
            urls={urls}
            width={content}
            onOpen={setOpen}
            board={board}
            boardKey={boardName === 'home' ? `home-${homeSeed}` : undefined}
            seed={boardName === 'home' ? homeSeed : 0}
            caption={boardName === 'home' || boardName === 'kept' ? periodTag : undefined}
          />
        ) : (
          <Empty board={boardName} view={view} today={today} onAdd={pick} />
        )}
      </BoardScroll>

      {canAdd ? (
        <Pressable
          onPress={pick}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Add photos to ${view?.label}`}
          style={({ pressed }) => [
            styles.fab,
            { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={theme.text} />
          ) : (
            <Text style={[styles.fabText, { color: theme.text }]}>+</Text>
          )}
        </Pressable>
      ) : null}

      <Viewer item={open} url={open ? urls[open.id] : undefined} onClose={() => setOpen(null)} />
    </Screen>
  );
}

function Empty({
  board,
  view,
  today,
  onAdd,
}: {
  board: Board;
  view: ReturnType<typeof periodAt> | null;
  today: Date;
  onAdd: () => void;
}) {
  const theme = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(500)} style={styles.empty}>
      {view && !view.past ? (
        <Pressable onPress={onAdd} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.emptyLink, { color: theme.text, borderBottomColor: theme.faint }]}>
            Add photos
          </Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/** One photo, large, with a way to remove it. */
function Viewer({ item, url, onClose }: { item: VisionItem | null; url?: string; onClose: () => void }) {
  const { remove } = useVision();
  const [busy, setBusy] = useState(false);
  return (
    <Modal visible={item !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        <SafeAreaView style={styles.viewerInner}>
          <Pressable style={styles.viewerImage} onPress={onClose} accessibilityLabel="Close">
            {item && url ? (
              <Image source={{ uri: url, cacheKey: item.id }} style={StyleSheet.absoluteFill} contentFit="contain" />
            ) : null}
          </Pressable>
          {item ? (
            <View style={styles.viewerBar}>
              <Text style={styles.viewerNote}>
                {item.kept ? 'Kept · ' : ''}
                {describePeriod(item)}
              </Text>
              <View style={styles.viewerActions}>
                <Pressable
                  disabled={busy}
                  onPress={async () => {
                    setBusy(true);
                    await remove(item);
                    setBusy(false);
                    onClose();
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={styles.viewerAction}>{busy ? 'Removing…' : 'Remove'}</Text>
                </Pressable>
                <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
                  <Text style={[styles.viewerAction, styles.viewerStrong]}>Close</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  controls: { paddingBottom: 8 },
  dropdowns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 24 },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginTop: 12,
    gap: 12,
  },
  note: { fontFamily: fonts.light, fontSize: 12, letterSpacing: 0.3, flexShrink: 1 },
  shuffle: { fontFamily: fonts.regular, fontSize: 12, letterSpacing: 0.4 },
  error: { fontFamily: fonts.regular, fontSize: 13, paddingHorizontal: 24, marginTop: 4, lineHeight: 19 },
  scroll: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 120, alignSelf: 'center', width: '100%', maxWidth: 900 },
  empty: { alignItems: 'center', paddingTop: 96, paddingHorizontal: 24, gap: 18 },
  emptyText: { fontFamily: fonts.light, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  emptyLink: { fontFamily: fonts.regular, fontSize: 14, borderBottomWidth: 1, paddingBottom: 2 },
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
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  viewerInner: { flex: 1 },
  viewerImage: { flex: 1, margin: 16 },
  viewerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 20,
    paddingTop: 8,
  },
  viewerNote: { color: '#A9A9A9', fontFamily: fonts.light, fontSize: 13, flexShrink: 1 },
  viewerActions: { flexDirection: 'row', gap: 24 },
  viewerAction: { color: '#DCDCDC', fontFamily: fonts.regular, fontSize: 14 },
  viewerStrong: { fontFamily: fonts.medium },
});
