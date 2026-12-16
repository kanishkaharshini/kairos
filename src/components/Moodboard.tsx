import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import {
  GestureDetector,
  useExclusiveGestures,
  useHoverGesture,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { success, tap } from '@/lib/haptics';
import type { VisionItem } from '@/lib/vision';
import { useAuth } from '@/store/AuthProvider';
import { fonts, useTheme } from '@/theme';

/** Where a polaroid sits: x and y as fractions of the board's width, so it scales with the screen. */
type Spot = { x: number; y: number; rot: number; z: number };
type Layout = { seed: number; spots: Record<string, Spot> };

const FRAME = 7; // white border around the photo
const CAPTION = 24; // the deeper strip at the bottom of a polaroid

// The arrangement is remembered on this device (screens differ, so each keeps its own).
const layoutKey = (owner: string) => `kairos/vision-layout/v1/${owner}`;

/** Small, stable pseudo-random numbers from an id, so the scatter doesn't jump around. */
function rand(id: string, seed: number, salt: number) {
  let h = 2166136261 ^ (seed * 31 + salt);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function cardSize(item: VisionItem, cardW: number) {
  const ratio = Math.min(1.35, Math.max(0.75, item.height / item.width));
  return { w: cardW, h: (cardW - FRAME * 2) * ratio + FRAME + CAPTION };
}

/** A loose, overlapping scatter: columns like a pinboard, each card nudged and tilted a little. */
function scatter(items: VisionItem[], width: number, cardW: number, cols: number, seed: number) {
  const colW = width / cols;
  const heights = Array(cols).fill(12) as number[];
  const spots: Record<string, Spot> = {};
  items.forEach((item, i) => {
    const { h } = cardSize(item, cardW);
    const c = heights.indexOf(Math.min(...heights));
    const x = c * colW + (colW - cardW) / 2 + (rand(item.id, seed, 1) - 0.5) * 22;
    const y = heights[c] + rand(item.id, seed, 2) * 14;
    spots[item.id] = {
      x: Math.min(Math.max(0, x), width - cardW) / width,
      y: y / width,
      rot: (rand(item.id, seed, 3) - 0.5) * 11,
      z: i,
    };
    heights[c] = y + h * 0.84; // overlap the next one a touch, like pinned prints
  });
  return spots;
}

/** The board's arrangement on this device, plus a way to re-scatter some cards. */
export function useBoardLayout() {
  const { userId } = useAuth();
  const owner = userId ?? 'local';
  const [layout, setLayout] = useState<Layout | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(layoutKey(owner))
      .then((raw) => setLayout(raw ? (JSON.parse(raw) as Layout) : { seed: 1, spots: {} }))
      .catch(() => setLayout({ seed: 1, spots: {} }));
  }, [owner]);

  const save = useCallback(
    (next: Layout) => {
      setLayout(next);
      void AsyncStorage.setItem(layoutKey(owner), JSON.stringify(next));
    },
    [owner],
  );

  /** Forget where these cards were placed and scatter them afresh. */
  const shuffle = useCallback(
    (ids: string[]) => {
      if (!layout) return;
      const spots = { ...layout.spots };
      ids.forEach((id) => delete spots[id]);
      save({ seed: layout.seed + 1, spots });
    },
    [layout, save],
  );

  /** Forget every spot saved under a board key prefix (e.g. old mixed boards). */
  const forget = useCallback(
    (prefix: string) => {
      if (!layout) return;
      const spots = Object.fromEntries(
        Object.entries(layout.spots).filter(([key]) => !key.startsWith(prefix)),
      );
      if (Object.keys(spots).length !== Object.keys(layout.spots).length) save({ ...layout, spots });
    },
    [layout, save],
  );

  return { layout, save, shuffle, forget };
}

export type BoardLayout = ReturnType<typeof useBoardLayout>;

export function Moodboard({
  items,
  urls,
  width,
  onOpen,
  board,
  boardKey,
  caption,
  seed = 0,
}: {
  items: VisionItem[];
  urls: Record<string, string>;
  width: number;
  onOpen: (item: VisionItem) => void;
  board: BoardLayout;
  /** Keeps a separate arrangement, e.g. 'home' for the mixed board. */
  boardKey?: string;
  /** Text on the polaroid's strip; defaults to the date it was added. */
  caption?: (item: VisionItem) => string;
  /** Extra randomness for the scatter (the mixed board changes it every visit). */
  seed?: number;
}) {
  const { layout, save } = board;
  if (!layout) return null;

  const cols = width > 640 ? 3 : 2;
  const cardW = (width / cols) * 0.88;
  const fallback = scatter(items, width, cardW, cols, layout.seed + seed);
  // The category boards use plain ids; other boards keep their own spots.
  const keyOf = (id: string) => (boardKey ? `${boardKey}/${id}` : id);
  const spotOf = (id: string) => layout.spots[keyOf(id)] ?? fallback[id];
  const topZ = Math.max(0, ...items.map((i) => spotOf(i.id).z));

  const height =
    Math.max(...items.map((i) => spotOf(i.id).y * width + cardSize(i, cardW).h + 12)) + 40;

  const place = (id: string, x: number, y: number) => {
    const prev = spotOf(id);
    save({
      ...layout,
      spots: { ...layout.spots, [keyOf(id)]: { ...prev, x: x / width, y: y / width, z: topZ + 1 } },
    });
  };

  // Draw lower cards first; the most recently moved sits on top.
  const ordered = [...items].sort((a, b) => spotOf(a.id).z - spotOf(b.id).z);

  return (
    <View style={{ width, height }}>
      {ordered.map((item, index) => {
        const spot = spotOf(item.id);
        return (
          <Polaroid
            key={item.id}
            item={item}
            caption={caption?.(item)}
            url={urls[item.id]}
            x={spot.x * width}
            y={spot.y * width}
            rot={spot.rot}
            z={index}
            size={cardSize(item, cardW)}
            board={width}
            onOpen={onOpen}
            onPlace={place}
          />
        );
      })}
    </View>
  );
}

function Polaroid({
  item,
  url,
  x,
  y,
  rot,
  z,
  size,
  board,
  onOpen,
  caption,
  onPlace,
}: {
  item: VisionItem;
  url: string | undefined;
  x: number;
  y: number;
  rot: number;
  z: number;
  size: { w: number; h: number };
  board: number;
  onOpen: (item: VisionItem) => void;
  caption?: string;
  onPlace: (id: string, x: number, y: number) => void;
}) {
  const theme = useTheme();
  const px = useSharedValue(x);
  const py = useSharedValue(y);
  const scale = useSharedValue(1);
  const tilt = useSharedValue(rot);
  const lifted = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  // Follow the saved spot (after a drop elsewhere, a shuffle, or the screen changing size).
  useEffect(() => {
    px.set(withSpring(x, { damping: 18, stiffness: 160 }));
    py.set(withSpring(y, { damping: 18, stiffness: 160 }));
    tilt.set(withSpring(rot));
  }, [x, y, rot, px, py, tilt]);

  const id = item.id;
  const maxX = board - size.w;

  // Hold to pick it up, then drag it anywhere on the board.
  const drag = usePanGesture({
    activateAfterLongPress: 220,
    onBegin: () => {
      'worklet';
      scale.set(withTiming(0.97, { duration: 120 }));
    },
    onActivate: () => {
      'worklet';
      startX.set(px.get());
      startY.set(py.get());
      lifted.set(withTiming(1, { duration: 160 }));
      scale.set(withSpring(1.08));
      tilt.set(withSpring(0));
      scheduleOnRN(tap);
    },
    onUpdate: (e) => {
      'worklet';
      px.set(Math.min(Math.max(0, startX.get() + e.translationX), maxX));
      py.set(Math.max(0, startY.get() + e.translationY));
    },
    onDeactivate: () => {
      'worklet';
      scheduleOnRN(onPlace, id, px.get(), py.get());
      scheduleOnRN(success);
    },
    onFinalize: () => {
      'worklet';
      lifted.set(withTiming(0, { duration: 220 }));
      scale.set(withSpring(1));
      tilt.set(withSpring(rot));
    },
  });

  const open = useTapGesture({
    onActivate: () => {
      'worklet';
      scheduleOnRN(onOpen, item);
    },
  });

  // On the web, a card leans in and straightens a little under the mouse.
  const hover = useHoverGesture({
    onActivate: () => {
      'worklet';
      if (lifted.get() === 0) {
        scale.set(withSpring(1.04));
        tilt.set(withSpring(rot * 0.3));
      }
    },
    onFinalize: () => {
      'worklet';
      if (lifted.get() === 0) {
        scale.set(withSpring(1));
        tilt.set(withSpring(rot));
      }
    },
  });

  const gesture = useSimultaneousGestures(useExclusiveGestures(drag, open), hover);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: px.get() },
      { translateY: py.get() },
      { rotate: `${tilt.get()}deg` },
      { scale: scale.get() },
    ],
    zIndex: lifted.get() > 0 ? 1000 : z,
    shadowOpacity: 0.12 + lifted.get() * 0.18,
    shadowRadius: 6 + lifted.get() * 14,
    elevation: 3 + lifted.get() * 12,
  }));

  const paper = theme.isDark ? '#E4E4E4' : '#FFFFFF';
  const added = new Date(item.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        entering={FadeIn.delay(Math.min(z, 10) * 50).duration(400)}
        accessible
        accessibilityRole="imagebutton"
        accessibilityLabel={`Vision photo added ${added}`}
        accessibilityHint="Opens the photo. Press and hold, then drag, to move it."
        style={[
          styles.card,
          { width: size.w, height: size.h, backgroundColor: paper },
          Platform.OS === 'web' && ({ cursor: 'grab' } as object),
          style,
        ]}
      >
        <View style={[styles.photo, { backgroundColor: theme.isDark ? '#BDBDBD' : theme.surface }]}>
          {url ? (
            <Image
              source={{ uri: url, cacheKey: item.id }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={300}
            />
          ) : null}
        </View>
        <Text style={styles.caption}>{caption ?? added}</Text>
        {/* A strip of tape holding it to the board */}
        <View
          style={[
            styles.tape,
            {
              left: size.w / 2 - 22,
              backgroundColor: theme.accent,
              transform: [{ rotate: `${(rot > 0 ? -1 : 1) * 4}deg` }],
            },
          ]}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 0,
    top: 0,
    padding: FRAME,
    paddingBottom: CAPTION,
    borderRadius: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
  },
  photo: { flex: 1, overflow: 'hidden', borderRadius: 1 },
  caption: {
    position: 'absolute',
    bottom: 5,
    right: 10,
    fontFamily: fonts.light,
    fontSize: 10,
    letterSpacing: 0.4,
    color: '#8A8A80',
  },
  tape: {
    position: 'absolute',
    top: -8,
    width: 44,
    height: 16,
    opacity: 0.45,
    borderRadius: 2,
  },
});
