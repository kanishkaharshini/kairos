import { Pressable, StyleSheet } from 'react-native';
import { useNavigation } from 'expo-router';
import type { DrawerNavigationProp } from 'expo-router/drawer';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';

import { tap } from '@/lib/haptics';
import { useTheme } from '@/theme';

/** Three colourful lines that bounce; opens the side drawer. */
export function MenuButton() {
  const navigation = useNavigation<DrawerNavigationProp<Record<string, object | undefined>>>();
  const theme = useTheme();
  const squish = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: squish.get() }] }));

  return (
    <Pressable
      onPressIn={() => squish.set(withSpring(0.8, { damping: 12, stiffness: 400 }))}
      onPressOut={() => squish.set(withSequence(withSpring(1.12, { damping: 8, stiffness: 400 }), withSpring(1)))}
      onPress={() => {
        tap();
        navigation.openDrawer();
      }}
      hitSlop={16}
      accessibilityRole="button"
      accessibilityLabel="Open menu"
      style={styles.button}
    >
      <Animated.View style={[styles.lines, style]}>
        <Animated.View style={[styles.line, { backgroundColor: theme.accent }]} />
        <Animated.View style={[styles.line, { backgroundColor: theme.pop, width: 14 }]} />
        <Animated.View style={[styles.line, { backgroundColor: theme.accent, width: 18 }]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 40, height: 40, justifyContent: 'center' },
  lines: { gap: 5 },
  line: { width: 22, height: 2.5, borderRadius: 2 },
});
