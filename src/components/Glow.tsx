import { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme';

/** One soft colour cloud that drifts slowly around its spot. */
function Cloud({ color, size, x, y, dx, dy, period, opacity }: {
  color: string;
  size: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  period: number;
  opacity: number;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(
      withRepeat(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }), -1, true),
    );
  }, [t, period]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: t.get() * dx }, { translateY: t.get() * dy }, { scale: 1 + t.get() * 0.12 }],
  }));
  const id = `g${color.replace('#', '')}${Math.round(size)}`;
  return (
    <Animated.View style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="0.55" stopColor={color} stopOpacity={opacity * 0.35} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** Soft, slowly moving colour behind every page, in the theme's two lively colours. */
export function Glow() {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const big = Math.max(width, height) * 0.75;
  const strength = theme.isDark ? 0.32 : 0.42;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      <Cloud color={theme.accent} size={big} x={width * 0.05} y={height * 0.08} dx={width * 0.12} dy={height * 0.06} period={9000} opacity={strength} />
      <Cloud color={theme.pop} size={big * 0.9} x={width * 0.98} y={height * 0.92} dx={-width * 0.14} dy={-height * 0.07} period={11000} opacity={strength} />
      <Cloud color={theme.pop} size={big * 0.45} x={width * 0.9} y={height * 0.18} dx={-width * 0.08} dy={height * 0.08} period={7000} opacity={strength * 0.7} />
      <Cloud color={theme.accent} size={big * 0.4} x={width * 0.12} y={height * 0.85} dx={width * 0.1} dy={-height * 0.05} period={8000} opacity={strength * 0.6} />
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
