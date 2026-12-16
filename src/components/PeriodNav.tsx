import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/lib/haptics';
import { fonts, useTheme } from '@/theme';

/** ‹ Title › with a subtitle; tapping the title jumps back to the current period. */
export function PeriodNav({
  title,
  subtitle,
  onPrev,
  onNext,
  onReset,
}: {
  title: string;
  subtitle?: string;
  onPrev: () => void;
  onNext: () => void;
  onReset: () => void;
}) {
  const theme = useTheme();
  const go = (fn: () => void) => () => {
    tap();
    fn();
  };
  return (
    <View style={styles.row}>
      <Pressable onPress={go(onPrev)} hitSlop={12} accessibilityLabel="Previous">
        <Text style={[styles.chevron, { color: theme.faint }]}>‹</Text>
      </Pressable>
      <Pressable onPress={onReset} style={styles.titleWrap}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: theme.muted }]}>{subtitle}</Text> : null}
      </Pressable>
      <Pressable onPress={go(onNext)} hitSlop={12} accessibilityLabel="Next">
        <Text style={[styles.chevron, { color: theme.faint }]}>›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 },
  chevron: { fontSize: 28, paddingHorizontal: 8, fontFamily: fonts.thin },
  titleWrap: { flex: 1, alignItems: 'center' },
  title: { fontFamily: fonts.light, fontSize: 28, letterSpacing: -0.5 },
  subtitle: { fontFamily: fonts.light, fontSize: 13, marginTop: 2, letterSpacing: 0.3 },
});
