import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';

import { Screen } from '@/components/Screen';
import { Meter } from '@/components/StorageAlert';
import { WallpaperEditor, type Draft } from '@/components/WallpaperEditor';
import { tap } from '@/lib/haptics';
import { prepareOriginal, removeWallpaper, useWallpaper } from '@/lib/wallpaper';
import { checkUsage, fraction, lastUsage, LIMITS, levelOf, onUsage, type Usage } from '@/lib/usage';
import { useAuth } from '@/store/AuthProvider';
import { useTasks } from '@/store/TasksProvider';
import { THEMES, fonts, themeFromPalette, useTheme, useThemeChoice, type ThemeName } from '@/theme';

export default function Settings() {
  const theme = useTheme();
  return (
    <Screen title="Settings">
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.section, { color: theme.muted }]}>Account</Text>
        <Account />

        <StorageSection />


        <Text style={[styles.section, { color: theme.muted }]}>Theme</Text>
        <ThemePicker />

        <Text style={[styles.section, { color: theme.muted }]}>Clock wallpaper</Text>
        <WallpaperSection />
      </ScrollView>
    </Screen>
  );
}

/** A picture behind the clock's dial: choose, crop and soften it. */
function WallpaperSection() {
  const theme = useTheme();
  const wallpaper = useWallpaper();
  const { name, setTheme } = useThemeChoice();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const choose = async () => {
    tap();
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    setError(false);
    try {
      const o = await prepareOriginal(res.assets[0].uri);
      setDraft({ original: o.uri, width: o.width, height: o.height, zoom: 1, x: 0, y: 0, fade: wallpaper?.fade ?? 0.3 });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const adjust = () => {
    if (!wallpaper) return;
    tap();
    const { uri: _uri, palette: _palette, ...rest } = wallpaper;
    setDraft(rest);
  };

  const link = (label: string, onPress: () => void, color = theme.text) => (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={[styles.body, { color }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.card, styles.wallRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={[styles.wallPreview, { borderColor: theme.border, backgroundColor: theme.background }]}>
        {wallpaper ? (
          <>
            <Image source={{ uri: wallpaper.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background, opacity: wallpaper.fade }]} />
          </>
        ) : null}
      </View>
      <View style={styles.wallActions}>
        {busy ? (
          <ActivityIndicator color={theme.muted} />
        ) : (
          <>
            {link(wallpaper ? 'Change' : 'Choose picture', choose)}
            {wallpaper ? link('Adjust', adjust) : null}
            {wallpaper
              ? link('Remove', () => {
                  if (name === 'wallpaper') setTheme('sand');
                  void removeWallpaper();
                }, theme.muted)
              : null}
          </>
        )}
        {error ? <Text style={[styles.small, { color: '#C0605A' }]}>Couldn’t open this picture</Text> : null}
      </View>
      <WallpaperEditor draft={draft} onClose={() => setDraft(null)} onSaved={() => setTheme('wallpaper')} />
    </View>
  );
}

/** How full the Supabase project is, checked when Settings opens. */
function StorageSection() {
  const theme = useTheme();
  const auth = useAuth();
  const [usage, setUsage] = useState<Usage | null>(lastUsage);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!auth.enabled) return;
    const off = onUsage(setUsage);
    void checkUsage().then((r) => {
      if (r.ok) setProblem(null);
      else if (r.error === 'not-set-up') setProblem('Not set up');
      else if (r.error === 'offline') setProblem('Offline');
    });
    return off;
  }, [auth.enabled]);

  if (!auth.enabled) return null;
  const level = levelOf(usage);
  const f = usage ? fraction(usage) : null;

  return (
    <>
      <Text style={[styles.section, { color: theme.muted }]}>Storage</Text>
      <View style={[styles.card, { borderColor: level === 'ok' ? theme.border : '#C0605A', gap: 14 }]}>
        {usage && f ? (
          <>
            <Meter label="Photos & voice notes" used={usage.filesBytes} limit={LIMITS.files} f={f.files} />
            <Meter label="Data (tasks, budgets, ideas…)" used={usage.dbBytes} limit={LIMITS.db} f={f.db} />
            <Text style={[styles.body, { color: level === 'ok' ? theme.muted : '#C0605A' }]}>
              {level === 'full' ? '⚠ Full · uploads paused' : level === 'warn' ? '⚠ Over 80% used' : ''}
            </Text>
          </>
        ) : (
          <Text style={[styles.body, { color: theme.muted }]}>{problem ?? 'Checking…'}</Text>
        )}
      </View>
    </>
  );
}

function Account() {
  const theme = useTheme();
  const auth = useAuth();
  const { syncStatus, lastSynced, syncNow, signOut } = useTasks();
  const [note, setNote] = useState<string | null>(null);

  if (!auth.enabled) {
    return (
      <View style={[styles.card, { borderColor: theme.border }]}>
        <Text style={[styles.body, { color: theme.muted }]}>On this device only</Text>
      </View>
    );
  }

  const status =
    syncStatus === 'syncing'
      ? 'Syncing…'
      : syncStatus === 'offline'
        ? 'Offline · will sync when you are back online'
        : lastSynced
          ? `Synced at ${lastSynced.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
          : 'Synced';

  return (
    <View style={[styles.card, { borderColor: theme.border }]}>
      <Text style={[styles.faintLabel, { color: theme.faint }]}>Signed in as</Text>
      <Text style={[styles.email, { color: theme.text }]} numberOfLines={1}>
        {auth.email}
      </Text>

      <Pressable
        onPress={() => void syncNow()}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityHint="Syncs now"
        style={styles.statusRow}
      >
        <View
          style={[
            styles.statusDot,
            { backgroundColor: syncStatus === 'offline' ? '#D9A55B' : theme.accent },
          ]}
        />
        <Text style={[styles.small, { color: theme.muted }]}>{status}</Text>
      </Pressable>

      {note ? <Text style={[styles.small, { color: '#C0605A' }]}>{note}</Text> : null}

      <Pressable
        onPress={async () => {
          setNote(null);
          if (!(await signOut())) setNote("Couldn't upload your latest changes. Try again when online.");
        }}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.signOut,
          { borderColor: theme.border, opacity: pressed ? 0.5 : 1 },
        ]}
      >
        <Text style={[styles.signOutText, { color: theme.text }]}>Sign out</Text>
      </Pressable>
    </View>
  );
}

function ThemePicker() {
  const theme = useTheme();
  const { name, setTheme } = useThemeChoice();
  const wallpaper = useWallpaper();
  const options: { key: ThemeName; label: string; isDark: boolean; colors: (typeof THEMES)['sand']['colors']; swatches: string[] }[] = [
    { key: 'sand', ...THEMES.sand },
    { key: 'slate', ...THEMES.slate },
    ...(wallpaper?.palette ? [{ key: 'wallpaper' as const, label: 'Wallpaper', ...themeFromPalette(wallpaper.palette) }] : []),
  ];
  return (
    <View style={styles.themes}>
      {options.map((option) => {
        const key = option.key;
        const selected = key === name;
        return (
          <Pressable
            key={key}
            onPress={() => {
              tap();
              setTheme(key);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${option.label} theme`}
            style={({ pressed }) => [
              styles.themeCard,
              {
                backgroundColor: option.colors.background,
                borderColor: selected ? theme.accent : theme.border,
                borderWidth: selected ? 2 : StyleSheet.hairlineWidth * 2,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <View style={styles.swatches}>
              {option.swatches.map((c) => (
                <View
                  key={c}
                  style={[styles.swatch, { backgroundColor: c, borderColor: option.colors.border }]}
                />
              ))}
            </View>
            <Text style={[styles.themeName, { color: option.colors.text }]}>{option.label}</Text>
            <Text style={[styles.small, { color: option.colors.muted }]}>
              {option.isDark ? 'Dark' : 'Light'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 24, paddingBottom: 48 },
  section: {
    fontFamily: fonts.regular,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginTop: 12,
    marginBottom: 12,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 16,
    padding: 18,
    gap: 6,
    marginBottom: 24,
  },
  body: { fontFamily: fonts.light, fontSize: 15 },
  wallRow: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  wallPreview: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth * 2 },
  wallActions: { flex: 1, gap: 10 },
  faintLabel: { fontFamily: fonts.regular, fontSize: 12 },
  email: { fontFamily: fonts.regular, fontSize: 16 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  small: { fontFamily: fonts.light, fontSize: 13 },
  signOut: {
    marginTop: 14,
    alignSelf: 'flex-start',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  signOutText: { fontFamily: fonts.regular, fontSize: 14 },
  themes: { flexDirection: 'row', gap: 14 },
  themeCard: { flex: 1, borderRadius: 16, padding: 16, gap: 4 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  swatch: { width: 18, height: 18, borderRadius: 9, borderWidth: StyleSheet.hairlineWidth },
  themeName: { fontFamily: fonts.regular, fontSize: 16 },
});
