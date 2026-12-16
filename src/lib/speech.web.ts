import type { ListenOptions, Listener } from './speech';

export type { ListenOptions, Listener } from './speech';

// The browser's built-in recogniser (Chrome and Edge; Safari partly; Firefox not at all).
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

const Ctor: RecognitionCtor | undefined =
  typeof window === 'undefined'
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition);

export const speechSupported = !!Ctor;

const MESSAGES: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it in the browser’s address bar and try again.',
  'service-not-allowed': 'Microphone access was blocked. Allow it in the browser’s address bar and try again.',
  'no-speech': 'Didn’t hear anything. Try again a little closer to the mic.',
  network: 'Speech-to-text needs an internet connection.',
  'language-not-supported': 'This browser can’t recognise that language. Try Chrome.',
};

export function listen({ lang, onText, onPartial, onEnd, onError }: ListenOptions): Listener | null {
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  let stopped = false;

  rec.onresult = (e) => {
    let partial = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) onText(r[0].transcript.trim());
      else partial += r[0].transcript;
    }
    onPartial(partial.trim());
  };
  rec.onerror = (e) => {
    if (e.error === 'aborted') return;
    // A pause is fine (we restart below); anything else ends the session.
    if (e.error === 'no-speech') return;
    stopped = true;
    onError(MESSAGES[e.error] ?? 'Speech-to-text stopped unexpectedly.');
  };
  // Chrome ends a session after a pause; keep listening until the user taps Stop.
  rec.onend = () => {
    if (stopped) {
      onPartial('');
      onEnd();
      return;
    }
    try {
      rec.start();
    } catch {
      onEnd();
    }
  };

  try {
    rec.start();
  } catch {
    return null;
  }
  return {
    stop: () => {
      stopped = true;
      rec.stop();
    },
  };
}
