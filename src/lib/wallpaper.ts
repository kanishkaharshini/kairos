import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { readPalette, type Palette } from '@/lib/palette';
import { keepFile, dropFile } from '@/lib/wallpaperFiles';

/** The clock's dial picture, kept on this device. */
export type Wallpaper = {
  /** The cropped square shown in the dial. */
  uri: string;
  /** The picture it was cropped from, so it can be adjusted again. */
  original: string;
  width: number;
  height: number;
  /** Zoom (1 = just covers the dial) and offset of the picture's centre, as a share of the dial's size. */
  zoom: number;
  x: number;
  y: number;
  /** How much the dial's own colour softens the picture (0–0.8), so the hands stay readable. */
  fade: number;
  /** Colours read from the crop, for the Wallpaper theme. */
  palette?: Palette | null;
};

const KEY = 'kairos/wallpaper/v1';
const SIDE = 800;
const ORIGINAL_MAX = 1400;

let current: Wallpaper | null = null;
let loaded = false;
const listeners = new Set<(w: Wallpaper | null) => void>();

function emit(w: Wallpaper | null) {
  current = w;
  listeners.forEach((l) => l(w));
}

async function load() {
  if (loaded) return current;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    current = raw ? (JSON.parse(raw) as Wallpaper) : null;
  } catch {
    current = null;
  }
  // Wallpapers saved before colours were read get them now.
  if (current && current.palette === undefined) {
    const w = current;
    void readPalette(w.uri).then(async (palette) => {
      if (current !== w) return;
      const saved = { ...w, palette };
      await AsyncStorage.setItem(KEY, JSON.stringify(saved));
      emit(saved);
    });
  }
  return current;
}

export function useWallpaper() {
  const [w, setW] = useState<Wallpaper | null>(current);
  useEffect(() => {
    listeners.add(setW);
    void load().then(setW);
    return () => {
      listeners.delete(setW);
    };
  }, []);
  return w;
}

const stamp = () => Date.now();

async function render(ctx: ReturnType<typeof ImageManipulator.manipulate>, name: string, quality: number) {
  const image = await ctx.renderAsync();
  const web = Platform.OS === 'web';
  const out = await image.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: web });
  return {
    uri: web ? `data:image/jpeg;base64,${out.base64}` : await keepFile(out.uri, name),
    width: out.width,
    height: out.height,
  };
}

/** A picked photo, scaled down to a sensible size and kept so it can be cropped (and re-cropped). */
export async function prepareOriginal(uri: string) {
  const ctx = ImageManipulator.manipulate(uri, { maxWidth: ORIGINAL_MAX, maxHeight: ORIGINAL_MAX });
  return render(ctx, `wallpaper-original-${stamp()}.jpg`, 0.9);
}

/** Crop the square the dial shows and save it as the wallpaper. */
export async function saveWallpaper(next: Omit<Wallpaper, 'uri' | 'palette'>) {
  const { width: w, height: h, zoom, x, y } = next;
  const side = Math.min(w, h) / zoom;
  const cx = w / 2 - x * side;
  const cy = h / 2 - y * side;
  const crop = {
    originX: Math.max(0, Math.min(w - side, cx - side / 2)),
    originY: Math.max(0, Math.min(h - side, cy - side / 2)),
    width: Math.min(side, w),
    height: Math.min(side, h),
  };
  const ctx = ImageManipulator.manipulate(next.original).crop(crop).resize({ width: SIDE, height: SIDE });
  const out = await render(ctx, `wallpaper-${stamp()}.jpg`, 0.85);
  const prev = current;
  const palette = await readPalette(out.uri);
  const saved: Wallpaper = { ...next, uri: out.uri, palette };
  await AsyncStorage.setItem(KEY, JSON.stringify(saved));
  emit(saved);
  if (prev && prev.uri !== saved.uri) dropFile(prev.uri);
  if (prev && prev.original !== saved.original) dropFile(prev.original);
}

/** Only the softening changed: no new crop needed. */
export async function setFade(fade: number) {
  if (!current) return;
  const saved = { ...current, fade };
  await AsyncStorage.setItem(KEY, JSON.stringify(saved));
  emit(saved);
}

export async function removeWallpaper() {
  const prev = current;
  await AsyncStorage.removeItem(KEY);
  emit(null);
  if (prev) {
    dropFile(prev.uri);
    dropFile(prev.original);
  }
}
