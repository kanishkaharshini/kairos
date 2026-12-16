import { useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { success } from '@/lib/haptics';
import { saveWallpaper, type Wallpaper } from '@/lib/wallpaper';
import { fonts, useTheme } from '@/theme';

export type Draft = Omit<Wallpaper, 'uri' | 'palette'>;

const MAX_ZOOM = 4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keep the picture covering the whole dial. */
function fit(d: Draft): Draft {
  const short = Math.min(d.width, d.height);
  const zoom = clamp(d.zoom, 1, MAX_ZOOM);
  const maxX = ((d.width / short) * zoom - 1) / 2;
  const maxY = ((d.height / short) * zoom - 1) / 2;
  return { ...d, zoom, x: clamp(d.x, -maxX, maxX), y: clamp(d.y, -maxY, maxY) };
}

/** Move, zoom and soften a picture inside the clock's dial, then save the crop. */
export function WallpaperEditor({
  draft,
  onClose,
  onSaved,
}: {
  draft: Draft | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  return (
    <Modal visible={draft !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* A modal is its own window on Android, so gestures need their own root here. */}
      <GestureHandlerRootView style={styles.root}>
        {draft ? <Editor key={draft.original} start={draft} onClose={onClose} onSaved={onSaved} /> : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

function Editor({ start, onClose, onSaved }: { start: Draft; onClose: () => void; onSaved?: () => void }) {
  const theme = useTheme();
  const { width: screen } = useWindowDimensions();
  const V = Math.min(screen - 48, 340);
  const [d, setD] = useState<Draft>(() => fit(start));
  const [from, setFrom] = useState<Draft>(d);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  const short = Math.min(d.width, d.height);
  const scale = (V / short) * d.zoom; // screen px per picture px
  const shownW = d.width * scale;
  const shownH = d.height * scale;

  const pan = usePanGesture({
    runOnJS: true,
    onBegin: () => setFrom(d),
    onUpdate: (e) => setD(fit({ ...from, x: from.x + e.translationX / V, y: from.y + e.translationY / V })),
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onBegin: () => setFrom(d),
    onUpdate: (e) => setD(fit({ ...from, zoom: from.zoom * e.scale })),
  });
  const gesture = useSimultaneousGestures(pan, pinch);

  const save = async () => {
    setSaving(true);
    setError(false);
    try {
      await saveWallpaper(d);
      success();
      onSaved?.();
      onClose();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  // Mouse wheel zoom on the web.
  const wheel =
    Platform.OS === 'web'
      ? ({
          onWheel: (e: { deltaY: number; preventDefault?: () => void }) => {
            e.preventDefault?.();
            setD((cur) => fit({ ...cur, zoom: cur.zoom * (e.deltaY > 0 ? 0.94 : 1.06) }));
          },
        } as object)
      : null;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={[styles.head, { borderBottomColor: theme.border }]}>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.cancel, { color: theme.muted }]}>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={save}
          disabled={saving}
          accessibilityRole="button"
          style={({ pressed }) => [styles.save, { backgroundColor: theme.text, opacity: pressed ? 0.7 : 1 }]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={theme.background} />
          ) : (
            <Text style={[styles.saveText, { color: theme.background }]}>Save</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.body}>
        <GestureDetector gesture={gesture}>
          <View style={[styles.frame, { width: V, height: V }]} {...wheel}>
            <Image
              source={{ uri: d.original }}
              style={{
                position: 'absolute',
                width: shownW,
                height: shownH,
                left: V / 2 - shownW / 2 + d.x * V,
                top: V / 2 - shownH / 2 + d.y * V,
              }}
              contentFit="fill"
            />
            {/* The dial: softened like it will be, with the clock's marks on top. */}
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { borderRadius: V / 2, backgroundColor: theme.background, opacity: d.fade }]}
            />
            <Svg pointerEvents="none" width={V} height={V} viewBox="0 0 200 200" style={StyleSheet.absoluteFill}>
              <Path d="M0 0H200V200H0Z M100 0A100 100 0 1 0 100.01 0Z" fill={theme.background} fillRule="evenodd" opacity={0.82} />
              <Circle cx={100} cy={100} r={99.5} stroke={theme.border} strokeWidth={1} fill="none" />
              {Array.from({ length: 12 }, (_, i) => {
                const a = (i * 30 * Math.PI) / 180;
                const len = i % 3 === 0 ? 9 : 6;
                return (
                  <Line
                    key={i}
                    x1={100 + Math.sin(a) * 92}
                    y1={100 - Math.cos(a) * 92}
                    x2={100 + Math.sin(a) * (92 - len)}
                    y2={100 - Math.cos(a) * (92 - len)}
                    stroke={theme.text}
                    strokeWidth={i % 3 === 0 ? 1.6 : 1.2}
                    strokeLinecap="round"
                  />
                );
              })}
            </Svg>
          </View>
        </GestureDetector>

        <View style={[styles.controls, { width: V }]}>
          <Slider
            label="Zoom"
            value={(d.zoom - 1) / (MAX_ZOOM - 1)}
            onChange={(v) => setD((cur) => fit({ ...cur, zoom: 1 + v * (MAX_ZOOM - 1) }))}
          />
          <Slider label="Fade" value={d.fade / 0.8} onChange={(v) => setD((cur) => ({ ...cur, fade: v * 0.8 }))} />
          <Pressable
            onPress={() => setD((cur) => fit({ ...cur, zoom: 1, x: 0, y: 0 }))}
            hitSlop={8}
            accessibilityRole="button"
            style={styles.reset}
          >
            <Text style={[styles.resetText, { color: theme.muted }]}>Reset</Text>
          </Pressable>
          {error ? <Text style={[styles.resetText, { color: '#C0605A' }]}>Not saved</Text> : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

/** A plain 0–1 slider: tap or drag along the track. */
export function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const theme = useTheme();
  const [w, setW] = useState(1);
  const set = (x: number) => onChange(clamp(x / w, 0, 1));
  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => set(e.x),
    onUpdate: (e) => set(e.x),
  });
  return (
    <View style={styles.sliderRow}>
      <Text style={[styles.sliderLabel, { color: theme.muted }]}>{label}</Text>
      <GestureDetector gesture={drag}>
        <View
          style={styles.sliderHit}
          onLayout={(e) => setW(e.nativeEvent.layout.width || 1)}
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => onChange(clamp(value + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1), 0, 1))}
        >
          <View style={[styles.track, { backgroundColor: theme.border }]}>
            <View style={[styles.trackFill, { backgroundColor: theme.text, width: `${value * 100}%` }]} />
          </View>
          <View style={[styles.knob, { left: value * w - 10, backgroundColor: theme.background, borderColor: theme.text }]} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cancel: { fontFamily: fonts.regular, fontSize: 15 },
  save: { borderRadius: 999, paddingHorizontal: 20, height: 36, minWidth: 76, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontFamily: fonts.medium, fontSize: 14 },
  body: { flex: 1, alignItems: 'center', paddingTop: 32, gap: 28 },
  frame: { overflow: 'hidden', cursor: 'grab' } as object,
  controls: { gap: 18 },
  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  sliderLabel: { fontFamily: fonts.regular, fontSize: 13, width: 44 },
  sliderHit: { flex: 1, height: 32, justifyContent: 'center' },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  trackFill: { height: 3 },
  knob: { position: 'absolute', width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, top: 6 },
  reset: { alignSelf: 'center', padding: 4 },
  resetText: { fontFamily: fonts.regular, fontSize: 14, textAlign: 'center' },
});
