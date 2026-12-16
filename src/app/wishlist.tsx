import { useEffect, useRef, useState } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';

import { Dropdown, MenuOption } from '@/components/Dropdown';
import { Screen } from '@/components/Screen';
import { useCollection } from '@/lib/collection';
import { success, tap } from '@/lib/haptics';
import { fetchPreview, normaliseUrl, siteName } from '@/lib/linkPreview';
import { money, parseMoney } from '@/lib/money';
import { newId } from '@/lib/tasks';
import { fonts, useTheme } from '@/theme';

type Status = 'want' | 'bought' | 'dropped';

type Wish = {
  id: string;
  url: string;
  title: string;
  image: string | null;
  price: number | null;
  status: Status;
  createdAt: number;
  updatedAt: number;
};

type WishRow = {
  id: string;
  url: string;
  title: string;
  image_url: string | null;
  price: number | null;
  status: Status;
  created_at: number;
  updated_at: number;
};

const fromRow = (r: WishRow): Wish => ({
  id: r.id,
  url: r.url,
  title: r.title,
  image: r.image_url,
  price: r.price === null ? null : Number(r.price),
  status: r.status,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
});

const toRow = (w: Wish): WishRow => ({
  id: w.id,
  url: w.url,
  title: w.title,
  image_url: w.image,
  price: w.price,
  status: w.status,
  created_at: w.createdAt,
  updated_at: w.updatedAt,
});

const FILTERS: { key: Status | 'all'; label: string }[] = [
  { key: 'want', label: 'Wishlist' },
  { key: 'bought', label: 'Bought' },
  { key: 'dropped', label: 'No longer wanted' },
  { key: 'all', label: 'Everything' },
];

const GAP = 12;

/** The current time, for saving when something changed (only called from event handlers). */
const stamp = () => Date.now();

export default function WishlistScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const wishes = useCollection<Wish, WishRow>({ table: 'wishlist_items', fromRow, toRow });
  const [filter, setFilter] = useState<Status | 'all'>('want');
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [loading, setLoading] = useState<string[]>([]);
  const [editing, setEditing] = useState<Wish | null>(null);
  const [moved, setMoved] = useState<{ wish: Wish; to: Status } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const shown = wishes.items.filter((w) => filter === 'all' || w.status === filter);
  const wantTotal = wishes.items
    .filter((w) => w.status === 'want' && w.price !== null)
    .reduce((sum, w) => sum + (w.price ?? 0), 0);
  const count = (s: Status) => wishes.items.filter((w) => w.status === s).length;

  const addLink = async () => {
    const url = normaliseUrl(link);
    if (!url) {
      setLinkError('Invalid link');
      return;
    }
    setLinkError(null);
    setLink('');
    tap();
    const now = stamp();
    const wish: Wish = {
      id: newId(),
      url,
      title: siteName(url),
      image: null,
      price: null,
      status: 'want',
      createdAt: now,
      updatedAt: now,
    };
    if (!(await wishes.add(wish))) return;
    setFilter((f) => (f === 'want' || f === 'all' ? f : 'want'));
    // Fill in the name, picture and price from the shop page.
    setLoading((l) => [...l, wish.id]);
    const preview = await fetchPreview(url);
    setLoading((l) => l.filter((id) => id !== wish.id));
    if (preview.title || preview.image || preview.price) {
      await wishes.update(wish.id, {
        title: preview.title?.slice(0, 200) || wish.title,
        image: preview.image,
        price: preview.price,
        updatedAt: stamp(),
      });
    }
  };

  const setStatus = async (wish: Wish, status: Status) => {
    const next = wish.status === status ? 'want' : status;
    if (next === 'bought') success();
    else tap();
    if (!(await wishes.update(wish.id, { status: next, updatedAt: stamp() }))) return;
    if (filter !== 'all' && next !== filter) {
      setMoved({ wish, to: next });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setMoved(null), 4500);
    }
  };

  const content = Math.min(width, 1000) - 48;
  const cols = content > 720 ? 3 : 2;
  const colW = (content - GAP * (cols - 1)) / cols;
  const columns: Wish[][] = Array.from({ length: cols }, () => []);
  const heights = Array(cols).fill(0) as number[];
  shown.forEach((w, i) => {
    // Alternate tall and square pictures so the wall has some rhythm.
    const h = colW * (i % 3 === 1 ? 1.3 : 1) + 110;
    const c = heights.indexOf(Math.min(...heights));
    columns[c].push(w);
    heights[c] += h + GAP;
  });

  const filterLabel = FILTERS.find((f) => f.key === filter)!.label;
  const note =
    filter === 'want'
      ? `${count('want')} ${count('want') === 1 ? 'thing' : 'things'}${wantTotal ? ` · ${money(wantTotal)} in all` : ''}`
      : filter === 'bought'
        ? `${count('bought')} bought`
        : filter === 'dropped'
          ? `${count('dropped')} let go`
          : `${wishes.items.length} saved`;

  return (
    <Screen title="Wishlist">
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View style={styles.top}>
          <View style={[styles.addRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <TextInput
              value={link}
              onChangeText={(t) => {
                setLink(t);
                setLinkError(null);
              }}
              placeholder="Paste a link"
              placeholderTextColor={theme.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="done"
              onSubmitEditing={addLink}
              style={[
                styles.input,
                { color: theme.text },
                Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
              ]}
              accessibilityLabel="Link to add"
            />
            <Pressable
              onPress={addLink}
              disabled={!link.trim()}
              accessibilityRole="button"
              accessibilityLabel="Add to wishlist"
              style={({ pressed }) => [
                styles.addButton,
                { backgroundColor: theme.text, opacity: !link.trim() ? 0.25 : pressed ? 0.7 : 1 },
              ]}
            >
              <Text style={[styles.addText, { color: theme.background }]}>Add</Text>
            </Pressable>
          </View>
          {linkError ? <Text style={[styles.error, { color: '#C0605A' }]}>{linkError}</Text> : null}
          {wishes.error ? <Text style={[styles.error, { color: '#C0605A' }]}>{wishes.error}</Text> : null}

          <View style={styles.filterRow}>
            <Dropdown label={filterLabel} accessibilityLabel="Show" strong menuWidth={240}>
              {(close) =>
                FILTERS.map((f) => (
                  <MenuOption
                    key={f.key}
                    label={f.label}
                    hint={String(f.key === 'all' ? wishes.items.length : count(f.key))}
                    selected={filter === f.key}
                    onPress={() => {
                      setFilter(f.key);
                      close();
                    }}
                  />
                ))
              }
            </Dropdown>
            <Text style={[styles.note, { color: theme.faint }]}>{note}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {shown.length ? (
            <View style={[styles.wall, { width: content }]}>
              {columns.map((col, c) => (
                <View key={c} style={{ width: colW, gap: GAP }}>
                  {col.map((w) => (
                    <WishCard
                      key={w.id}
                      wish={w}
                      width={colW}
                      tall={shown.indexOf(w) % 3 === 1}
                      loading={loading.includes(w.id)}
                      onStatus={(s) => setStatus(w, s)}
                      onEdit={() => setEditing(w)}
                    />
                  ))}
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {moved ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(200)}
          style={[styles.toast, { backgroundColor: theme.text }]}
        >
          <Text style={[styles.toastText, { color: theme.background }]} numberOfLines={1}>
            {moved.to === 'bought' ? 'Moved to Bought' : moved.to === 'dropped' ? 'Moved to No longer wanted' : 'Back on your wishlist'}
          </Text>
          <Pressable
            onPress={() => {
              void wishes.update(moved.wish.id, { status: moved.wish.status, updatedAt: stamp() });
              setMoved(null);
            }}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={[styles.toastAction, { color: theme.background }]}>Undo</Text>
          </Pressable>
        </Animated.View>
      ) : null}

      <EditSheet
        wish={editing}
        onClose={() => setEditing(null)}
        onSave={(patch) => {
          if (editing) void wishes.update(editing.id, { ...patch, updatedAt: stamp() });
          setEditing(null);
        }}
        onDelete={() => {
          if (editing) void wishes.remove(editing.id);
          setEditing(null);
        }}
      />
    </Screen>
  );
}

function WishCard({
  wish,
  width,
  tall,
  loading,
  onStatus,
  onEdit,
}: {
  wish: Wish;
  width: number;
  tall: boolean;
  loading: boolean;
  onStatus: (s: Status) => void;
  onEdit: () => void;
}) {
  const theme = useTheme();
  const settled = wish.status !== 'want';
  return (
    <Animated.View
      entering={FadeInDown.duration(400)}
      layout={LinearTransition.duration(250)}
      style={[styles.card, { width, backgroundColor: theme.surface, borderColor: theme.border }]}
    >
      <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={`Edit ${wish.title}`}>
        <View style={[styles.picture, { height: width * (tall ? 1.3 : 1), backgroundColor: theme.border }]}>
          {wish.image ? (
            <Image
              source={{ uri: wish.image }}
              style={[StyleSheet.absoluteFill, settled && { opacity: 0.55 }]}
              contentFit="cover"
              transition={300}
            />
          ) : (
            <Text style={[styles.initial, { color: theme.muted }]}>{siteName(wish.url).charAt(0).toUpperCase()}</Text>
          )}
          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={theme.text} />
            </View>
          ) : null}
          {wish.price !== null ? (
            <View style={[styles.price, { backgroundColor: theme.background }]}>
              <Text style={[styles.priceText, { color: theme.text }]}>{money(wish.price)}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>

      <View style={styles.body}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {wish.title}
        </Text>
        <Pressable
          onPress={() => void Linking.openURL(wish.url)}
          hitSlop={6}
          accessibilityRole="link"
          accessibilityLabel={`Open ${siteName(wish.url)}`}
        >
          <Text style={[styles.link, { color: theme.muted }]} numberOfLines={1}>
            {siteName(wish.url)} ↗
          </Text>
        </Pressable>

        <View style={styles.choices}>
          <Choice label="Bought" selected={wish.status === 'bought'} onPress={() => onStatus('bought')} />
          <Choice label="No longer wanted" selected={wish.status === 'dropped'} onPress={() => onStatus('dropped')} />
        </View>
      </View>
    </Animated.View>
  );
}

/** A small selectable circle with its label. */
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.choice, { opacity: pressed ? 0.6 : 1 }]}
    >
      <View style={[styles.circle, { borderColor: selected ? theme.text : theme.faint }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: theme.text }]} /> : null}
      </View>
      <Text style={[styles.choiceText, { color: selected ? theme.text : theme.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function EditSheet({
  wish,
  onClose,
  onSave,
  onDelete,
}: {
  wish: Wish | null;
  onClose: () => void;
  onSave: (patch: Partial<Wish>) => void;
  onDelete: () => void;
}) {
  return (
    <Modal visible={wish !== null} transparent animationType="fade" onRequestClose={onClose}>
      {wish ? <EditBody key={wish.id} wish={wish} onClose={onClose} onSave={onSave} onDelete={onDelete} /> : null}
    </Modal>
  );
}

function EditBody({
  wish,
  onClose,
  onSave,
  onDelete,
}: {
  wish: Wish;
  onClose: () => void;
  onSave: (patch: Partial<Wish>) => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState(wish.title);
  const [price, setPrice] = useState(wish.price === null ? '' : String(wish.price));
  const input = [
    styles.field,
    { color: theme.text, borderBottomColor: theme.border },
    Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
  ];
  return (
    <View style={[styles.sheetBackdrop, { backgroundColor: theme.overlay }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <Text style={[styles.sheetLabel, { color: theme.faint }]}>Name</Text>
        <TextInput value={title} onChangeText={setTitle} style={input} placeholderTextColor={theme.faint} />
        <Text style={[styles.sheetLabel, { color: theme.faint }]}>Price (₹)</Text>
        <TextInput
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
          placeholder="Optional"
          placeholderTextColor={theme.faint}
          style={input}
        />
        <Pressable onPress={() => void Linking.openURL(wish.url)} accessibilityRole="link" hitSlop={6}>
          <Text style={[styles.sheetLink, { color: theme.muted }]} numberOfLines={1}>
            {wish.url}
          </Text>
        </Pressable>
        <View style={styles.sheetActions}>
          <Pressable onPress={onDelete} accessibilityRole="button" hitSlop={8}>
            <Text style={[styles.delete, { color: '#C0605A' }]}>Delete</Text>
          </Pressable>
          <Pressable
            onPress={() => onSave({ title: title.trim() || wish.title, price: parseMoney(price) })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.save, { backgroundColor: theme.text, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text style={[styles.saveText, { color: theme.background }]}>Save</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingHorizontal: 24, gap: 10, paddingBottom: 8 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 999,
    paddingLeft: 18,
    paddingRight: 5,
    height: 50,
    maxWidth: 640,
  },
  input: { flex: 1, fontFamily: fonts.light, fontSize: 15, height: '100%' },
  addButton: { height: 40, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  addText: { fontFamily: fonts.medium, fontSize: 14 },
  error: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 },
  note: { fontFamily: fonts.light, fontSize: 12, letterSpacing: 0.3, flexShrink: 1 },
  scroll: { paddingHorizontal: 24, paddingTop: 14, paddingBottom: 120, alignItems: 'flex-start' },
  wall: { flexDirection: 'row', gap: GAP, alignItems: 'flex-start' },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth * 2, overflow: 'hidden' },
  picture: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { fontFamily: fonts.thin, fontSize: 48 },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  price: { position: 'absolute', left: 10, bottom: 10, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  priceText: { fontFamily: fonts.medium, fontSize: 12 },
  body: { padding: 12, gap: 4 },
  title: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19 },
  link: { fontFamily: fonts.light, fontSize: 12 },
  choices: { marginTop: 10, gap: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  circle: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  choiceText: { fontFamily: fonts.regular, fontSize: 12, flexShrink: 1 },
  empty: { paddingTop: 40, maxWidth: 420 },
  emptyText: { fontFamily: fonts.light, fontSize: 15, lineHeight: 22 },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 32,
    borderRadius: 999,
    paddingHorizontal: 20,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    maxWidth: 480,
    alignSelf: 'center',
  },
  toastText: { fontFamily: fonts.regular, fontSize: 14, flexShrink: 1 },
  toastAction: { fontFamily: fonts.medium, fontSize: 14, marginLeft: 16 },
  sheetBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  sheet: { width: '100%', maxWidth: 400, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth * 2, padding: 20 },
  sheetLabel: { fontFamily: fonts.regular, fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', marginTop: 10 },
  field: { fontFamily: fonts.light, fontSize: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth * 2 },
  sheetLink: { fontFamily: fonts.light, fontSize: 12, marginTop: 14 },
  sheetActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 },
  delete: { fontFamily: fonts.regular, fontSize: 14 },
  save: { borderRadius: 999, paddingHorizontal: 22, paddingVertical: 10 },
  saveText: { fontFamily: fonts.medium, fontSize: 14 },
});
