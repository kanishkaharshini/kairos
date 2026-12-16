import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Line, Path } from 'react-native-svg';

type Pattern = 'stripes' | 'dots' | 'bands';

const FLAGS: { color: string; pattern: Pattern }[] = [
  { color: '#E9A93A', pattern: 'stripes' },
  { color: '#4F9BC9', pattern: 'bands' },
  { color: '#F193A4', pattern: 'dots' },
  { color: '#A99BD3', pattern: 'stripes' },
  { color: '#9CCB73', pattern: 'dots' },
];

// One flag drawn in a 26 × 32 box, stretched to its place on the string.
const FW = 26;
const FH = 32;
const STRING = '#B8946A';

// The string, as a share of the bunting's width: from the corner, dipping, then rising a little.
const P0 = [0, 0.02];
const P1 = [0.42, 0.4];
const P2 = [1, 0.3];

function curve(t: number, w: number) {
  const u = 1 - t;
  return [
    (u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0]) * w,
    (u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]) * w,
  ];
}

/** Points that split the string (after a bare tail tied to the corner) into equal lengths, so flags sit edge to edge. */
function splits(n: number, w: number, from = 0.12, to = 0.99) {
  const steps = 200;
  const pts = Array.from({ length: steps + 1 }, (_, i) => curve(i / steps, w));
  const cum = [0];
  for (let i = 1; i <= steps; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = cum[steps];
  return Array.from({ length: n + 1 }, (_, k) => {
    const target = total * (from + ((to - from) * k) / n);
    const i = Math.max(1, cum.findIndex((c) => c >= target));
    const f = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
  });
}

/** Party bunting hung from a top corner; it sways gently, each flag a little on its own. */
function Bunting({ side, width = 320 }: { side: 'left' | 'right'; width?: number }) {
  const cuts = splits(FLAGS.length, width);
  const flags = FLAGS.map((f, i) => {
    const [x1, y1] = cuts[i];
    const [x2, y2] = cuts[i + 1];
    const w = Math.hypot(x2 - x1, y2 - y1);
    return { ...f, mx: (x1 + x2) / 2, my: (y1 + y2) / 2, w, h: (w * FH) / FW, angle: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI };
  });
  const height = Math.max(...flags.map((f) => f.my + f.h)) + 4;
  const [a, b, c] = [curve(0, width), [P1[0] * width, P1[1] * width], curve(1, width)];

  const swing = useSharedValue(0);
  useEffect(() => {
    swing.value = withRepeat(
      withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
      undefined,
      ReduceMotion.System,
    );
  }, [swing]);
  // Swing around the corner the string is tied to (pivot done by translating, so it works on every platform).
  const swingStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -width / 2 },
      { translateY: -height / 2 },
      { rotate: `${-1 + swing.value * 2}deg` },
      { translateX: width / 2 },
      { translateY: height / 2 },
    ],
  }));

  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { width, height }, side === 'right' ? styles.flip : styles.left]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[{ width, height }, swingStyle]}>
        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Path d={`M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`} stroke={STRING} strokeWidth={2} strokeLinecap="round" fill="none" />
        </Svg>
        {flags.map((f, i) => (
          <Flag key={i} id={`${side}${i}`} index={i} {...f} />
        ))}
      </Animated.View>
    </View>
  );
}

function Flag({
  id,
  index,
  mx,
  my,
  w,
  h,
  angle,
  color,
  pattern,
}: {
  id: string;
  index: number;
  mx: number;
  my: number;
  w: number;
  h: number;
  angle: number;
  color: string;
  pattern: Pattern;
}) {
  const sway = useSharedValue(0);
  useEffect(() => {
    sway.value = withDelay(
      index * 300,
      withRepeat(
        withTiming(1, { duration: 2600 + index * 240, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
        undefined,
        ReduceMotion.System,
      ),
    );
  }, [sway, index]);
  // Lie along the string from the top edge's middle, and swing only the tip (skew keeps the top edge in place).
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: -h / 2 },
      { rotate: `${angle}deg` },
      { skewX: `${-4 + sway.value * 8}deg` },
      { translateY: h / 2 },
    ],
  }));

  const tri = `M0 0 L${FW} 0 L${FW / 2} ${FH} Z`;
  return (
    <Animated.View style={[styles.flag, { left: mx - w / 2, top: my, width: w, height: h }, style]}>
      <Svg width={w} height={h} viewBox={`0 0 ${FW} ${FH}`} preserveAspectRatio="none">
        <Defs>
          <ClipPath id={`flag-${id}`}>
            <Path d={tri} />
          </ClipPath>
        </Defs>
        <Path d={tri} fill={color} />
        <G clipPath={`url(#flag-${id})`} opacity={0.9}>
          {pattern === 'dots'
            ? [4, 10, 16, 22].flatMap((cy, r) =>
                [2, 8, 14, 20, 26].map((cx) => (
                  <Circle key={`${cx}-${cy}`} cx={cx + (r % 2) * 3} cy={cy} r={1.5} fill="#fff" />
                )),
              )
            : pattern === 'stripes'
              ? [-8, -3, 2, 7, 12, 17, 22, 27].map((o) => (
                  <Line key={o} x1={o} y1={0} x2={o + 7} y2={FH} stroke="#fff" strokeWidth={1.5} />
                ))
              : [3, 8, 13, 18, 23].map((o) => (
                  <Line key={o} x1={0} y1={o} x2={FW} y2={o + 3} stroke="#fff" strokeWidth={1.8} />
                ))}
        </G>
      </Svg>
    </Animated.View>
  );
}

/** Both corners of bunting, taking up their own space at the top of a page. */
export function BuntingRow({ width }: { width: number }) {
  return (
    <View style={{ height: width * 0.56 }} pointerEvents="none">
      <Bunting side="left" width={width} />
      <Bunting side="right" width={width} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0 },
  left: { left: 0 },
  flip: { right: 0, transform: [{ scaleX: -1 }] },
  flag: { position: 'absolute' },
});
