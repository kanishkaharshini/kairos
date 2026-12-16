import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tap } from '@/lib/haptics';
import { fonts, useTheme } from '@/theme';

type Props = {
  /** Minutes since midnight. */
  value: number;
  onChange: (minutes: number) => void;
  /** Smaller digits, for showing two pickers together. */
  compact?: boolean;
  /** Prefix for screen-reader labels, e.g. "Start". */
  name?: string;
};

const DAY = 24 * 60;
const wrap = (m: number) => ((m % DAY) + DAY) % DAY;

/** A quiet hour : minute picker that works the same on phone and web. */
export function TimeStepper({ value, onChange, compact, name }: Props) {
  const n = name ? `${name} ` : "";
  const digitSize = compact ? { fontSize: 34 } : null;
  const theme = useTheme();
  const h24 = Math.floor(value / 60);
  const minute = value % 60;
  const hour = h24 % 12 || 12;
  const pm = h24 >= 12;

  const shift = (delta: number) => {
    tap();
    onChange(wrap(value + delta));
  };

  return (
    <View style={styles.row}>
      <View style={styles.col}>
        <Arrow label="︿" onPress={() => shift(60)} a11y={`${n}hour later`} />
        <Text style={[styles.digit, digitSize, { color: theme.text }]}>{hour}</Text>
        <Arrow label="﹀" onPress={() => shift(-60)} a11y={`${n}hour earlier`} />
      </View>
      <Text style={[styles.colon, digitSize, { color: theme.faint }]}>:</Text>
      <View style={styles.col}>
        <Arrow label="︿" onPress={() => shift(5 - (minute % 5 || 0) || 5)} a11y={`${n}five minutes later`} />
        <Text style={[styles.digit, digitSize, { color: theme.text }]}>{minute.toString().padStart(2, '0')}</Text>
        <Arrow label="﹀" onPress={() => shift(-(minute % 5 || 5))} a11y={`${n}five minutes earlier`} />
      </View>
      <Pressable
        onPress={() => shift(pm ? -720 : 720)}
        accessibilityRole="button"
        accessibilityLabel={pm ? 'Switch to AM' : 'Switch to PM'}
        style={[styles.period, { borderColor: theme.border }]}
      >
        <Text style={[styles.periodText, { color: pm ? theme.faint : theme.text }]}>AM</Text>
        <Text style={[styles.periodText, { color: pm ? theme.text : theme.faint }]}>PM</Text>
      </Pressable>
    </View>
  );
}

function Arrow({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [styles.arrow, { opacity: pressed ? 0.4 : 1 }]}
    >
      <Text style={[styles.arrowText, { color: theme.muted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  col: { alignItems: 'center', width: 64 },
  arrow: { paddingVertical: 6, paddingHorizontal: 16 },
  arrowText: { fontSize: 16 },
  digit: { fontFamily: fonts.thin, fontSize: 48, fontVariant: ['tabular-nums'] },
  colon: { fontFamily: fonts.thin, fontSize: 40, marginBottom: 4 },
  period: {
    marginLeft: 14,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 6,
  },
  periodText: { fontFamily: fonts.medium, fontSize: 12, letterSpacing: 1 },
});
