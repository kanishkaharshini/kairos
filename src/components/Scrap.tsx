import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, { ZoomIn } from 'react-native-reanimated';

import type { Entry } from '@/lib/journal';
import { fonts } from '@/theme';

// Paper and ink stay the same in every theme, like a real scrapbook.
const PAPERS = ['#FFF3C9', '#FFDDE4', '#DDF0FB', '#E6F5D6', '#EBE3FA'];
const TAPES = ['#F193A4', '#7FBCE0', '#F2C14E', '#A9D585', '#B9A8E0'];
const INK = '#3A3340';
const INK_SOFT = '#857C8C';

/** A steady number from an entry's id, so it always gets the same tilt and colours. */
function seed(id: string) {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

function Tape({ color, angle }: { color: string; angle: number }) {
  return <View style={[styles.tape, { backgroundColor: color, transform: [{ rotate: `${angle}deg` }] }]} />;
}

/** One moment stuck on the page: a polaroid for a photo, a paper note for words. */
export function Scrap({
  entry,
  index,
  photo,
  time,
  onPress,
  onLongPress,
}: {
  entry: Entry;
  index: number;
  photo: string | null;
  time: string;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const s = seed(entry.id);
  const right = index % 2 === 1;
  const tape = TAPES[s % TAPES.length];
  const tapeAngle = (s % 9) - 4;
  const isPhoto = entry.image !== null;
  // Photos lean a little more than notes.
  const tilt = (right ? 1 : -1) * (isPhoto ? 1.5 + (s % 3) : 0.6 + (s % 2) * 0.6);

  return (
    <Animated.View entering={ZoomIn.duration(260).delay(Math.min(index, 6) * 50)} style={right ? styles.right : styles.left}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityRole="button"
        accessibilityLabel={`${time}. ${entry.body || 'Photo'}`}
        style={({ pressed }) => [
          styles.paper,
          isPhoto ? styles.polaroid : [styles.note, { backgroundColor: PAPERS[(s >> 3) % PAPERS.length] }],
          { transform: [{ rotate: `${tilt}deg` }, { scale: pressed ? 0.98 : 1 }] },
        ]}
      >
        <Tape color={tape} angle={tapeAngle} />
        {isPhoto ? (
          photo ? (
            <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" transition={200} />
          ) : (
            <View style={[styles.photo, styles.blank]} />
          )
        ) : null}
        {entry.body ? <Text style={isPhoto ? styles.caption : styles.words}>{entry.body}</Text> : null}
        <Text style={styles.time}>{time}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  left: { alignSelf: 'flex-start', maxWidth: '86%' },
  right: { alignSelf: 'flex-end', maxWidth: '86%' },
  paper: {
    borderRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  polaroid: { backgroundColor: '#FFFFFF', padding: 10, paddingBottom: 12, width: 250, maxWidth: '100%' },
  note: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 10, minWidth: 150 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 2 },
  blank: { backgroundColor: '#ECE8EE' },
  caption: { fontFamily: fonts.hand, fontSize: 22, lineHeight: 26, color: INK, marginTop: 10, textAlign: 'center' },
  words: { fontFamily: fonts.hand, fontSize: 24, lineHeight: 30, color: INK },
  time: { fontFamily: fonts.regular, fontSize: 11, color: INK_SOFT, textAlign: 'right', marginTop: 6 },
  tape: { position: 'absolute', top: -10, alignSelf: 'center', width: 74, height: 20, opacity: 0.75, zIndex: 1 },
});
