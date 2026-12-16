import { Pressable, StyleSheet, Text } from 'react-native';

import { fonts, useTheme } from '@/theme';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  round?: boolean;
};

/** Small pill used for choices like repeat and reminder. */
export function Chip({ label, selected, onPress, disabled, round }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        round ? styles.round : styles.chip,
        {
          borderColor: selected ? theme.text : theme.border,
          backgroundColor: selected ? theme.text : 'transparent',
          opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          { color: selected ? theme.background : theme.muted },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  round: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontFamily: fonts.regular, fontSize: 13, letterSpacing: 0.2 },
});
