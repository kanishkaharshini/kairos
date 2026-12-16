import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { hexToHsl, hsl, type Palette } from '@/lib/palette';
import { useWallpaper } from '@/lib/wallpaper';

export type Theme = {
  background: string;
  surface: string;
  text: string;
  muted: string;
  faint: string;
  border: string;
  accent: string;
  overlay: string;
  /** Chart marks (checked for contrast and colour-blind safety on this background). */
  chart: string;
  /** A second lively colour, for playful touches. */
  pop: string;
};

export type ThemeName = 'sand' | 'slate' | 'wallpaper';
type FixedTheme = Exclude<ThemeName, 'wallpaper'>;

/** Two fixed palettes: warm yellows (light) and greys (dark). The third follows the clock wallpaper. */
export const THEMES: Record<FixedTheme, { label: string; isDark: boolean; colors: Theme; swatches: string[] }> = {
  sand: {
    label: 'Sand',
    isDark: false,
    colors: {
      background: '#FFFFE0', // LightYellow
      surface: '#FFFACD', // LemonChiffon
      text: '#3B3824', // deep khaki, for reading
      muted: '#7E784A',
      faint: '#C9C287',
      border: '#EEE8AA', // PaleGoldenrod
      accent: '#BDB76B', // DarkKhaki
      overlay: 'rgba(60, 56, 30, 0.18)',
      chart: '#A3821C',
      pop: '#E9806E',
    },
    swatches: ['#FFFFE0', '#FFFACD', '#FFEFD5', '#FFE4B5', '#FFDAB9', '#EEE8AA', '#F0E68C', '#BDB76B'],
  },
  slate: {
    label: 'Slate',
    isDark: true,
    colors: {
      background: '#000000', // Black
      surface: '#1A1D1D',
      text: '#DCDCDC', // Gainsboro
      muted: '#A9A9A9', // DarkGray
      faint: '#696969', // DimGray
      border: '#2F4F4F', // DarkSlateGray
      accent: '#778899', // LightSlateGray
      overlay: 'rgba(0, 0, 0, 0.55)',
      chart: '#6690D8',
      pop: '#E0A458',
    },
    swatches: ['#DCDCDC', '#D3D3D3', '#C0C0C0', '#A9A9A9', '#808080', '#696969', '#778899', '#2F4F4F'],
  },
};

const KEY = 'kairos/theme/v1';

/** A whole theme built around the wallpaper's two liveliest colours, light or dark like the picture. */
export function themeFromPalette(p: Palette): { isDark: boolean; colors: Theme; swatches: string[] } {
  const [h, s] = hexToHsl(p.primary);
  const tint = Math.min(s, 0.9);
  const colors: Theme = p.dark
    ? {
        background: hsl(h, tint * 0.45, 0.07),
        surface: hsl(h, tint * 0.4, 0.12),
        text: hsl(h, 0.2, 0.93),
        muted: hsl(h, 0.18, 0.72),
        faint: hsl(h, 0.16, 0.46),
        border: hsl(h, tint * 0.4, 0.2),
        accent: p.primary,
        overlay: 'rgba(0, 0, 0, 0.55)',
        chart: p.primary,
        pop: p.secondary,
      }
    : {
        background: hsl(h, Math.max(tint, 0.6), 0.965),
        surface: hsl(h, Math.max(tint, 0.6), 0.925),
        text: hsl(h, 0.4, 0.15),
        muted: hsl(h, 0.28, 0.36),
        faint: hsl(h, 0.3, 0.66),
        border: hsl(h, 0.55, 0.85),
        accent: p.primary,
        overlay: 'rgba(0, 0, 0, 0.2)',
        chart: p.primary,
        pop: p.secondary,
      };
  return {
    isDark: p.dark,
    colors,
    swatches: [colors.background, colors.surface, colors.border, p.primary, p.secondary, colors.muted, colors.text],
  };
}

type ThemeContext = { name: ThemeName; setTheme: (name: ThemeName) => void };
const Ctx = createContext<ThemeContext>({ name: 'sand', setTheme: () => {} });

/** Holds the chosen theme and remembers it on this device. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState<ThemeName | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((saved) => setName(saved === 'slate' || saved === 'wallpaper' ? saved : 'sand'))
      .catch(() => setName('sand'));
  }, []);

  const value = useMemo<ThemeContext>(
    () => ({
      name: name ?? 'sand',
      setTheme: (next) => {
        setName(next);
        void AsyncStorage.setItem(KEY, next);
      },
    }),
    [name],
  );

  // Wait for the saved choice so the app doesn't flash the other theme.
  if (name === null) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useThemeChoice() {
  return useContext(Ctx);
}

export function useTheme(): Theme & { isDark: boolean } {
  const { name } = useContext(Ctx);
  const wallpaper = useWallpaper();
  const palette = wallpaper?.palette;
  return useMemo(() => {
    const theme = name === 'wallpaper' && palette ? themeFromPalette(palette) : THEMES[name === 'slate' ? 'slate' : 'sand'];
    return { ...theme.colors, isDark: theme.isDark };
  }, [name, palette]);
}

export const fonts = {
  thin: 'Inter_200ExtraLight',
  light: 'Inter_300Light',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  /** Handwriting, for the journal. */
  hand: 'Caveat_500Medium',
};
