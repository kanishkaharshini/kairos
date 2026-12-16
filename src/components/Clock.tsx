import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, useHoverGesture, usePanGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Image } from 'expo-image';
import Svg, { Circle, Defs, Line, LinearGradient, Stop, Path, Text as SvgText, TextPath } from 'react-native-svg';

import { arcsForClock, type ClockArc } from '@/lib/clockArcs';
import { formatRange } from '@/lib/dates';
import { tap } from '@/lib/haptics';
import { useWallpaper } from '@/lib/wallpaper';
import { useTasks } from '@/store/TasksProvider';
import { fonts, useTheme } from '@/theme';

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Tick on the second boundary so the hands never drift.
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => clearTimeout(timer);
  }, []);
  return now;
}

// The face is drawn on a 200 × 200 grid and scaled to fit.
const C = 100;

/** Point at `radius` from the centre, `angle` degrees clockwise from 12 o'clock. */
function polar(angle: number, radius: number) {
  const rad = (angle * Math.PI) / 180;
  return { x: C + radius * Math.sin(rad), y: C - radius * Math.cos(rad) };
}

/** A hand pointing at `angle` degrees (0 = 12 o'clock), with a short tail past the centre. */
function Hand({
  angle,
  length,
  tail,
  width,
  color,
}: {
  angle: number;
  length: number;
  tail: number;
  width: number;
  color: string;
}) {
  const tip = polar(angle, length);
  const end = polar(angle + 180, tail);
  return (
    <Line
      x1={end.x}
      y1={end.y}
      x2={tip.x}
      y2={tip.y}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
    />
  );
}

// The schedule ring sits just inside the minute marks.
const RING = 73;
const RING_WIDTH = 12;
const RING_WIDTH_OPEN = 18;
// The name and time of a touched block show just outside the face.
const OUTER = 105;
const DETAIL_SIZE = 6.6;
// Room around the 200 × 200 face for that detail.
const PAD = 12;
const VIEW = 200 + PAD * 2;

/** SVG arc of `radius` from `start`, `span` degrees clockwise. Reversed arcs run anticlockwise so text on the lower half reads upright. */
function arcPath(start: number, span: number, reverse = false, radius = RING) {
  const a = polar(start, radius);
  const b = polar(start + span, radius);
  const large = span > 180 ? 1 : 0;
  return reverse
    ? `M ${b.x} ${b.y} A ${radius} ${radius} 0 ${large} 0 ${a.x} ${a.y}`
    : `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${large} 1 ${b.x} ${b.y}`;
}

/** Which block is under a point on the face (in face units), if any. Later arcs are on top. */
function arcAt(arcs: ClockArc[], x: number, y: number): ClockArc | null {
  const dx = x - C;
  const dy = y - C;
  const r = Math.hypot(dx, dy);
  // A generous band around the ring, so a fingertip finds it easily.
  if (r < RING - RING_WIDTH / 2 - 8 || r > RING + RING_WIDTH / 2 + 10) return null;
  const at = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
  for (let i = arcs.length - 1; i >= 0; i--) {
    const a = arcs[i];
    const slop = a.span === 0 ? 6 : 3;
    const d = (((at - a.start) % 360) + 360) % 360;
    if (d <= a.span + slop || 360 - d <= slop) return a;
  }
  return null;
}

function ScheduleArcs({ arcs, open }: { arcs: ClockArc[]; open: string | null }) {
  const theme = useTheme();
  const selected = arcs.find((a) => a.key === open) ?? null;
  // Draw the touched block last so it sits on top of its neighbours.
  const ordered = selected ? [...arcs.filter((a) => a !== selected), selected] : arcs;

  return (
    <>
      {ordered.map((a) => {
        const isOpen = a === selected;
        const over = a.done || a.progress >= 1;
        const now = !over && a.progress > 0;
        const width = isOpen ? RING_WIDTH_OPEN : RING_WIDTH;
        if (a.span === 0) {
          const p = polar(a.start, RING);
          return (
            <Circle
              key={a.key}
              cx={p.x}
              cy={p.y}
              r={isOpen ? 4.4 : 2.6}
              fill={a.color}
              opacity={isOpen ? 0.9 : over ? 0.33 : 0.6}
            />
          );
        }
        // One solid colour per block: faint once over, brightest while it's happening.
        const opacity = over ? 0.15 : now ? 0.5 : 0.32;
        return (
          <Path
            key={a.key}
            d={arcPath(a.start, a.span)}
            stroke={a.color}
            strokeOpacity={isOpen ? Math.min(opacity + 0.3, 0.85) : opacity}
            strokeWidth={width}
            fill="none"
          />
        );
      })}
      {selected ? <Detail arc={selected} color={theme.text} /> : null}
    </>
  );
}

/** "DSA · 9:30 – 10:30 PM", curved just outside the face, centred on the block. */
function Detail({ arc, color }: { arc: ClockArc; color: string }) {
  const text = `${arc.title}  ·  ${formatRange(arc.time, arc.endTime)}`;
  // Leave the path a little longer than the text so it never gets clipped.
  const length = text.length * (DETAIL_SIZE * 0.6 + 0.3) + 10;
  const span = Math.min((length * 180) / (Math.PI * OUTER), 300);
  const mid = arc.start + arc.span / 2;
  const from = mid - span / 2;
  const m = ((mid % 360) + 360) % 360;
  const reverse = m > 90 && m < 270;
  return (
    <>
      <Defs>
        <Path id="clock-detail" d={arcPath(from, span, reverse, OUTER)} />
      </Defs>
      <SvgText
        fill={color}
        fontSize={DETAIL_SIZE}
        fontFamily={fonts.regular}
        letterSpacing={0.3}
        dy={DETAIL_SIZE * 0.35}
      >
        <TextPath href="#clock-detail" startOffset="50%" textAnchor="middle">
          {text}
        </TextPath>
      </SvgText>
    </>
  );
}

export function Clock() {
  const now = useNow();
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const { state } = useTasks();
  const wallpaper = useWallpaper();

  // The block under a finger, or under the mouse on the web.
  const [touched, setTouched] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const open = touched ?? hovered;

  const s = now.getSeconds();
  const m = now.getMinutes() + s / 60;
  const h = (now.getHours() % 12) + m / 60;

  const date = now.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const spoken = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  const arcs = arcsForClock(state, now);
  const upcoming = arcs.filter((a) => !a.done && a.progress < 1).map((a) => a.title);
  const label =
    `The time is ${spoken}.` + (upcoming.length ? ` Coming up: ${upcoming.join(', ')}.` : '');

  // Big on a phone, but never overwhelming on a wide or short window.
  const face = Math.min(width * 0.74, height * 0.48, 340);
  const size = (face * VIEW) / 200;

  /** Screen point inside the clock → the block under it. */
  const find = (x: number, y: number) => {
    const scale = VIEW / size;
    return arcAt(arcs, x * scale - PAD, y * scale - PAD)?.key ?? null;
  };
  const touch = (x: number, y: number) => {
    const key = find(x, y);
    if (key !== touched) {
      if (key) tap();
      setTouched(key);
    }
  };

  const press = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => touch(e.x, e.y),
    onUpdate: (e) => touch(e.x, e.y),
    onFinalize: () => setTouched(null),
  });
  const hover = useHoverGesture({
    runOnJS: true,
    onUpdate: (e) => setHovered(find(e.x, e.y)),
    onFinalize: () => setHovered(null),
  });
  const gesture = useSimultaneousGestures(press, hover);

  return (
    <Animated.View entering={FadeIn.duration(900)} style={styles.wrap}>
      <GestureDetector gesture={gesture}>
        <View accessible accessibilityRole="image" accessibilityLabel={label}>
          {wallpaper ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: ((PAD + C - 97) * size) / VIEW,
                top: ((PAD + C - 97) * size) / VIEW,
                width: (194 * size) / VIEW,
                height: (194 * size) / VIEW,
                borderRadius: (97 * size) / VIEW,
                overflow: 'hidden',
              }}
            >
              <Image source={{ uri: wallpaper.uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={300} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background, opacity: wallpaper.fade }]} />
            </View>
          ) : null}
          <Svg width={size} height={size} viewBox={`${-PAD} ${-PAD} ${VIEW} ${VIEW}`} style={styles.face}>
            {/* Face */}
            <Defs>
              <LinearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={theme.accent} />
                <Stop offset="1" stopColor={theme.pop} />
              </LinearGradient>
            </Defs>
            <Circle cx={C} cy={C} r={97} stroke="url(#rim)" strokeWidth={2.5} fill="none" />

            {/* Scheduled blocks: colour only; touch one to see its name and time */}
            <ScheduleArcs arcs={arcs} open={open} />

            {/* Minute marks, with longer marks for the hours */}
            {Array.from({ length: 60 }, (_, i) => {
              const hour = i % 5 === 0;
              const quarter = i % 15 === 0;
              const len = quarter ? 9 : hour ? 6 : 2;
              const outer = polar(i * 6, 90);
              const inner = polar(i * 6, 90 - len);
              return (
                <Line
                  key={i}
                  x1={outer.x}
                  y1={outer.y}
                  x2={inner.x}
                  y2={inner.y}
                  stroke={quarter ? (i % 30 === 0 ? theme.accent : theme.pop) : hour ? theme.muted : theme.faint}
                  strokeWidth={quarter ? 2.6 : hour ? 1.2 : 0.6}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Hands: hour, minute, then a fine second hand in the accent colour */}
            <Hand angle={h * 30} length={44} tail={8} width={3.2} color={theme.text} />
            <Hand angle={m * 6} length={68} tail={10} width={2} color={theme.text} />
            <Hand angle={s * 6} length={76} tail={16} width={1.1} color={theme.pop} />

            {/* Centre cap */}
            <Circle cx={C} cy={C} r={4.2} fill={theme.pop} />
            <Circle cx={C} cy={C} r={1.8} fill={theme.background} />
          </Svg>
        </View>
      </GestureDetector>

      <Text style={[styles.date, { color: theme.muted }]}>{date}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Above the wallpaper.
  face: { position: 'relative', zIndex: 1 },
  wrap: { alignItems: 'center' },
  date: {
    marginTop: 20,
    fontFamily: fonts.light,
    fontSize: 15,
    letterSpacing: 0.5,
  },
});
