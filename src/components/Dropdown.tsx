import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';

import { tap } from '@/lib/haptics';
import { fonts, useTheme } from '@/theme';

type Props = {
  label: string;
  accessibilityLabel: string;
  /** Menu contents; call `close` once a choice is made. */
  children: (close: () => void) => ReactNode;
  menuWidth?: number;
  /** The first dropdown in a row reads a little stronger. */
  strong?: boolean;
};

/** A quiet pill that opens a small menu just below it. */
export function Dropdown({ label, accessibilityLabel, children, menuWidth = 260, strong }: Props) {
  const theme = useTheme();
  const { width: winW, height: winH } = useWindowDimensions();
  const trigger = useRef<ComponentRef<typeof Pressable>>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  const open = () => {
    tap();
    trigger.current?.measureInWindow((x, y, _w, h) => setAt({ x, y: y + h + 6 }));
  };
  const close = () => setAt(null);

  const left = at ? Math.max(12, Math.min(at.x, winW - menuWidth - 12)) : 0;
  const top = at?.y ?? 0;

  return (
    <>
      <Pressable
        ref={trigger}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}: ${label}`}
        accessibilityState={{ expanded: at !== null }}
        style={({ pressed }) => [
          styles.trigger,
          {
            borderColor: strong ? theme.text : theme.border,
            backgroundColor: strong ? theme.text : 'transparent',
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Text
          style={[styles.triggerText, { color: strong ? theme.background : theme.text }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        <Text style={[styles.chevron, { color: strong ? theme.background : theme.muted }]}>⌄</Text>
      </Pressable>

      <Modal visible={at !== null} transparent animationType="none" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close menu">
          <Animated.View entering={FadeIn.duration(120)} style={StyleSheet.absoluteFill} />
        </Pressable>
        {at ? (
          <Animated.View
            entering={FadeInUp.duration(160)}
            style={[
              styles.menu,
              {
                left,
                top,
                width: menuWidth,
                maxHeight: winH - top - 24,
                backgroundColor: theme.background,
                borderColor: theme.border,
              },
            ]}
          >
            <ScrollView bounces={false} contentContainerStyle={styles.menuInner}>
              {children(close)}
            </ScrollView>
          </Animated.View>
        ) : null}
      </Modal>
    </>
  );
}

export function MenuOption({
  label,
  hint,
  selected,
  onPress,
}: {
  label: string;
  hint?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="menuitem"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.option,
        { backgroundColor: selected ? theme.surface : pressed ? theme.surface : 'transparent' },
      ]}
    >
      <View style={[styles.mark, { backgroundColor: selected ? theme.accent : 'transparent' }]} />
      <Text
        style={[
          styles.optionText,
          { color: selected ? theme.text : theme.muted, fontFamily: selected ? fonts.regular : fonts.light },
        ]}
      >
        {label}
      </Text>
      {hint ? <Text style={[styles.hint, { color: theme.faint }]}>{hint}</Text> : null}
    </Pressable>
  );
}

export function MenuHeader({ children, right }: { children: string; right?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      <Text style={[styles.headerText, { color: theme.faint }]}>{children}</Text>
      {right}
    </View>
  );
}

export function MenuDivider() {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.border }]} />;
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 12,
    height: 38,
    maxWidth: 230,
  },
  triggerText: { fontFamily: fonts.regular, fontSize: 14, flexShrink: 1 },
  chevron: { fontSize: 14, lineHeight: 14, marginTop: -6 },
  menu: {
    position: 'absolute',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  menuInner: { padding: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  mark: { width: 5, height: 5, borderRadius: 3, marginRight: 12 },
  optionText: { fontSize: 15, flex: 1 },
  hint: { fontFamily: fonts.light, fontSize: 12, marginLeft: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 6,
  },
  headerText: { fontFamily: fonts.regular, fontSize: 11, letterSpacing: 1.1, textTransform: 'uppercase' },
  divider: { height: StyleSheet.hairlineWidth * 2, marginVertical: 6, marginHorizontal: 10 },
});
