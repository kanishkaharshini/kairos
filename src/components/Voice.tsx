import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';

import { formatSeconds } from '@/lib/ideas';
import { tap } from '@/lib/haptics';
import { fonts, useTheme } from '@/theme';

const RED = '#C0605A';

/** Record one voice note. Calls onDone with the file once you stop. */
export function Recorder({ onDone }: { onDone: (uri: string, seconds: number) => void }) {
  const theme = useTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setError('Microphone blocked');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      tap();
    } catch {
      setError('Can’t record');
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    const seconds = Math.round(state.durationMillis / 1000);
    setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      tap();
      if (recorder.uri) onDone(recorder.uri, seconds);
      else setError('Not saved');
    } finally {
      setBusy(false);
    }
  };

  const recording = state.isRecording;
  return (
    <View style={styles.recorder}>
      <Pressable
        onPress={recording ? stop : start}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
        style={({ pressed }) => [
          styles.bigButton,
          { borderColor: recording ? RED : theme.text, opacity: busy ? 0.5 : pressed ? 0.7 : 1 },
        ]}
      >
        <View
          style={
            recording
              ? [styles.stopSquare, { backgroundColor: RED }]
              : [styles.recordDot, { backgroundColor: RED }]
          }
        />
      </Pressable>
      <Text style={[styles.timer, { color: recording ? theme.text : theme.muted }]}>
        {formatSeconds(recording ? state.durationMillis / 1000 : 0)}
      </Text>
      {error ? <Text style={[styles.hint, { color: RED }]}>{error}</Text> : null}
    </View>
  );
}

/** Play a voice note. `load` gives its address the first time you press play. */
export function VoicePlayer({ load, seconds }: { load: () => Promise<string | null>; seconds: number | null }) {
  const theme = useTheme();
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Back to the start when it finishes, ready to play again.
  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      void player.seekTo(0);
    }
  }, [status.didJustFinish, player]);

  const toggle = async () => {
    tap();
    if (status.playing) {
      player.pause();
      return;
    }
    if (!loaded) {
      const url = await load();
      if (!url) {
        setFailed(true);
        return;
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      player.replace({ uri: url });
      setLoaded(true);
    }
    player.play();
  };

  const total = Number.isFinite(status.duration) && status.duration > 0 ? status.duration : (seconds ?? 0);
  const progress = total ? Math.min(1, status.currentTime / total) : 0;

  return (
    <View style={[styles.player, { borderColor: theme.border }]}>
      <Pressable
        onPress={toggle}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause voice note' : 'Play voice note'}
        style={[styles.playButton, { backgroundColor: theme.text }]}
      >
        {status.playing ? (
          <View style={styles.pauseIcon}>
            <View style={[styles.pauseBar, { backgroundColor: theme.background }]} />
            <View style={[styles.pauseBar, { backgroundColor: theme.background }]} />
          </View>
        ) : (
          <View style={[styles.playIcon, { borderLeftColor: theme.background }]} />
        )}
      </Pressable>
      <View style={[styles.track, { backgroundColor: theme.border }]}>
        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: theme.chart }]} />
      </View>
      <Text style={[styles.time, { color: theme.muted }]}>
        {failed
          ? 'Can’t load'
          : status.playing || status.currentTime > 0
            ? formatSeconds(status.currentTime)
            : total
              ? formatSeconds(total)
              : 'Voice'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  recorder: { alignItems: 'center', gap: 10, paddingVertical: 18 },
  bigButton: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  recordDot: { width: 28, height: 28, borderRadius: 14 },
  stopSquare: { width: 24, height: 24, borderRadius: 5 },
  timer: { fontFamily: fonts.light, fontSize: 22, fontVariant: ['tabular-nums'] },
  hint: { fontFamily: fonts.light, fontSize: 13, textAlign: 'center', lineHeight: 19, maxWidth: 300 },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: 999,
    padding: 6,
    paddingRight: 16,
  },
  playButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  playIcon: {
    marginLeft: 3,
    width: 0,
    height: 0,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 11,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  pauseIcon: { flexDirection: 'row', gap: 4 },
  pauseBar: { width: 4, height: 13, borderRadius: 1 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%' },
  time: { fontFamily: fonts.regular, fontSize: 12, fontVariant: ['tabular-nums'], minWidth: 36, textAlign: 'right' },
});
