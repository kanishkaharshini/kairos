import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Glow } from './Glow';
import { MenuButton } from './MenuButton';
import { fonts, useTheme } from '@/theme';

type Props = {
  title?: string;
  /** Shown beside the menu button, e.g. a view switcher. */
  headerExtra?: ReactNode;
  children?: ReactNode;
};

/** Page frame shared by every screen: menu button, optional title, content. */
export function Screen({ title, headerExtra, children }: Props) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <Glow />
      <View style={styles.header}>
        <MenuButton />
        {headerExtra}
      </View>
      {title ? <Text style={[styles.title, { color: theme.text }]}>{title}</Text> : null}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

/** Placeholder for sections still to be built: intentionally empty. */
export function ComingSoon(_props: { note?: string }) {
  return null;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 8, height: 56, flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: {
    paddingHorizontal: 24,
    marginTop: 8,
    marginBottom: 16,
    fontFamily: fonts.light,
    fontSize: 30,
    letterSpacing: -0.5,
  },
  body: { flex: 1 },
  soon: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  soonText: { fontFamily: fonts.light, fontSize: 15, textAlign: 'center', lineHeight: 22 },
});
