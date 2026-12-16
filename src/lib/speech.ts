/**
 * Live speech-to-text. On phones the app doesn't have its own recogniser yet (that needs a
 * development build), so the Ideas screen points to the keyboard's microphone instead,
 * which understands Tamil too. The web version lives in speech.web.ts.
 */
export type Listener = { stop: () => void };

export type ListenOptions = {
  lang: string;
  /** Called with finished phrases, to append. */
  onText: (text: string) => void;
  /** Called with the phrase still being heard, to show live. */
  onPartial: (text: string) => void;
  onEnd: () => void;
  onError: (message: string) => void;
};

export const speechSupported = false;

export function listen(_options: ListenOptions): Listener | null {
  return null;
}
