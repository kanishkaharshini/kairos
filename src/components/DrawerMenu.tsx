import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, usePathname } from 'expo-router';
import { DrawerContentScrollView, type DrawerContentComponentProps } from 'expo-router/drawer';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { isSchedulePath } from '@/components/ScheduleSwitch';
import { success, tap } from '@/lib/haptics';
import { hexToHsl, hsl } from '@/lib/palette';
import { fonts, useTheme } from '@/theme';

export const MENU = [
  { href: '/', label: 'Clock' },
  { href: '/journal', label: 'Journal' },
  // One entry for Daily / Weekly / Monthly / Yearly; the dropdown on those screens switches between them.
  { href: '/daily', label: 'Schedule' },
  { href: '/vision', label: 'Vision board' },
  { href: '/ideas', label: 'Content ideas' },
  { href: '/wishlist', label: 'Wishlist' },
  { href: '/budget', label: 'Budget' },
] as const;

type Href = (typeof MENU)[number]['href'];
type Item = (typeof MENU)[number];

const ORDER_KEY = 'kairos/menu-order/v1';
const ROW = 48;
const STEP = ROW + 6;

/** The saved order, with any new menu entries added at the end. */
function arrange(saved: string[] | null): Item[] {
  const known = new Map<string, Item>(MENU.map((m) => [m.href, m]));
  const out = (saved ?? []).map((h) => known.get(h)).filter((m): m is Item => !!m);
  for (const m of MENU) if (!out.includes(m)) out.push(m);
  return out;
}

const indexOf = (items: Item[]) => Object.fromEntries(items.map((m, i) => [m.href, i])) as Record<string, number>;

export function DrawerMenu(props: DrawerContentComponentProps) {
  const theme = useTheme();
  const pathname = usePathname();
  const [items, setItems] = useState<Item[]>(() => arrange(null));
  const positions = useSharedValue<Record<string, number>>(indexOf(items));

  useEffect(() => {
    void AsyncStorage.getItem(ORDER_KEY).then((raw) => {
      const next = arrange(raw ? (JSON.parse(raw) as string[]) : null);
      setItems(next);
      positions.set(indexOf(next));
    });
  }, [positions]);

  const save = useCallback((map: Record<string, number>) => {
    const next = [...MENU].sort((x, y) => map[x.href] - map[y.href]);
    setItems(next);
    void AsyncStorage.setItem(ORDER_KEY, JSON.stringify(next.map((m) => m.href)));
  }, []);

  const open = useCallback(
    (href: Href) => {
      props.navigation.closeDrawer();
      if (pathname !== href) router.navigate(href);
    },
    [props.navigation, pathname],
  );

  return (
    <DrawerContentScrollView
      {...props}
      contentContainerStyle={[styles.container, { backgroundColor: theme.background }]}
    >
      <View style={styles.inner}>
        <Text style={styles.brand}>
          {'kairos'.split('').map((ch, i) => (
            <Text key={i} style={{ color: hueFor(theme, i, 6) }}>
              {ch}
            </Text>
          ))}
        </Text>

        <View style={{ height: items.length * STEP }}>
          {items.map((item) => (
            <MenuRow
              key={item.href}
              item={item}
              count={MENU.length}
              positions={positions}
              active={pathname === item.href || (item.label === 'Schedule' && isSchedulePath(pathname))}
              onOpen={open}
              onMoved={save}
            />
          ))}
        </View>
      </View>
      <SettingsLink onNavigate={() => props.navigation.closeDrawer()} />
    </DrawerContentScrollView>
  );
}

/** Each entry gets its own colour, stepping from the theme's accent to its second colour. */
function hueFor(theme: { accent: string; pop: string; isDark: boolean }, i: number, n: number) {
  const [h1, s1] = hexToHsl(theme.accent);
  const [h2, s2] = hexToHsl(theme.pop);
  let d = h2 - h1;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  const t = n <= 1 ? 0 : i / (n - 1);
  return hsl((h1 + d * t + 360) % 360, Math.max(0.55, s1 + (s2 - s1) * t), theme.isDark ? 0.62 : 0.52);
}

/** A menu entry: tap to open, or press and hold, then drag, to move it. */
function MenuRow({
  item,
  count,
  positions,
  active,
  onOpen,
  onMoved,
}: {
  item: Item;
  count: number;
  positions: SharedValue<Record<string, number>>;
  active: boolean;
  onOpen: (href: Href) => void;
  onMoved: (map: Record<string, number>) => void;
}) {
  const theme = useTheme();
  const href = item.href;
  const color = hueFor(theme, MENU.findIndex((m) => m.href === href), MENU.length);
  const pop = useSharedValue(1);
  const top = useSharedValue(0);
  const startY = useSharedValue(0);
  const lifted = useSharedValue(0);

  // Slide into place when another entry is moved past this one.
  useAnimatedReaction(
    () => positions.get()[href],
    (i, prev) => {
      if (i === prev || lifted.get() !== 0) return;
      // First placement jumps straight there; later moves slide.
      top.set(prev === null ? i * STEP : withSpring(i * STEP, { damping: 20, stiffness: 220 }));
    },
  );

  const drag = usePanGesture({
    activateAfterLongPress: 250,
    onActivate: () => {
      'worklet';
      startY.set(top.get());
      lifted.set(withTiming(1, { duration: 150 }));
      scheduleOnRN(tap);
    },
    onUpdate: (e) => {
      'worklet';
      const y = Math.min(Math.max(0, startY.get() + e.translationY), (count - 1) * STEP);
      top.set(y);
      const map = positions.get();
      const from = map[href];
      const to = Math.round(y / STEP);
      if (to === from) return;
      const next: Record<string, number> = {};
      for (const key of Object.keys(map)) {
        const i = map[key];
        if (key === href) next[key] = to;
        else if (from < to && i > from && i <= to) next[key] = i - 1;
        else if (to < from && i >= to && i < from) next[key] = i + 1;
        else next[key] = i;
      }
      positions.set(next);
    },
    onDeactivate: () => {
      'worklet';
      scheduleOnRN(onMoved, positions.get());
      scheduleOnRN(success);
    },
    onFinalize: () => {
      'worklet';
      lifted.set(withTiming(0, { duration: 200 }));
      top.set(withSpring(positions.get()[href] * STEP, { damping: 20, stiffness: 220 }));
    },
  });

  const press = useTapGesture({
    onBegin: () => {
      'worklet';
      pop.set(withSpring(0.94, { damping: 12, stiffness: 500 }));
    },
    onFinalize: () => {
      'worklet';
      pop.set(withSequence(withSpring(1.04, { damping: 8, stiffness: 500 }), withSpring(1)));
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(tap);
      scheduleOnRN(onOpen, href);
    },
  });

  const gesture = useExclusiveGestures(drag, press);

  const style = useAnimatedStyle(() => ({
    top: top.get(),
    zIndex: lifted.get() > 0 ? 10 : 0,
    transform: [{ scale: (1 + lifted.get() * 0.03) * pop.get() }],
    shadowOpacity: lifted.get() * 0.12,
    elevation: lifted.get() * 6,
  }));
  const card = useAnimatedStyle(() => ({ opacity: lifted.get() }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[styles.row, style]}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
        accessibilityHint="Press and hold, then drag, to reorder"
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, styles.rowCard, { backgroundColor: theme.surface, borderColor: theme.border }, card]}
        />
        {active ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rowCard, { backgroundColor: color, opacity: 0.16, borderWidth: 0 }]} />
        ) : null}
        <View style={[styles.chip, { backgroundColor: color, transform: [{ scale: active ? 1.25 : 1 }] }]} />
        <Text
          style={[
            styles.label,
            { color: active ? theme.text : theme.muted, fontFamily: active ? fonts.medium : fonts.regular },
          ]}
        >
          {item.label}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
}

/** Settings sits apart from the schedule views, at the bottom of the menu. */
function SettingsLink({ onNavigate }: { onNavigate: () => void }) {
  const theme = useTheme();
  const pathname = usePathname();
  const active = pathname === '/settings';
  return (
    <View style={[styles.footer, { borderTopColor: theme.border }]}>
      <Pressable
        onPress={() => {
          onNavigate();
          if (!active) router.navigate('/settings');
        }}
        style={({ pressed }) => [styles.item, { opacity: pressed ? 0.5 : 1 }]}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
      >
        <View style={[styles.chip, styles.gear, { borderColor: theme.pop, backgroundColor: active ? theme.pop : 'transparent' }]} />
        <Text
          style={[
            styles.label,
            { color: active ? theme.text : theme.muted, fontFamily: active ? fonts.medium : fonts.regular },
          ]}
        >
          Settings
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1 },
  inner: { paddingHorizontal: 20, paddingTop: 32 },
  brand: {
    fontFamily: fonts.medium,
    fontSize: 24,
    letterSpacing: 5,
    textTransform: 'lowercase',
    marginBottom: 48,
  },
  row: {
    position: 'absolute',
    left: -12,
    right: -12,
    height: ROW,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  rowCard: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  chip: { width: 10, height: 10, borderRadius: 5, marginRight: 16 },
  gear: { borderWidth: 2 },
  label: { fontSize: 17, letterSpacing: 0.3 },
  footer: {
    marginTop: 'auto',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
