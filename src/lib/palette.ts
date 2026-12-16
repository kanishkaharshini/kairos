import { unzlibSync } from 'fflate';
import { Platform } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Colours read from a picture: its two liveliest hues and how dark it is overall. */
export type Palette = { primary: string; secondary: string; dark: boolean };

type RGB = [number, number, number];

const SIZE = 32;

/** Decode a small 8-bit RGB/RGBA PNG (what the image manipulator writes) into pixels. */
function decodePng(bytes: Uint8Array): RGB[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const idat: Uint8Array[] = [];
  while (pos < bytes.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      const depth = data[8];
      const color = data[9];
      if (depth !== 8 || (color !== 2 && color !== 6)) throw new Error('Unsupported PNG');
      channels = color === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const joined = new Uint8Array(idat.reduce((n, d) => n + d.length, 0));
  let o = 0;
  for (const d of idat) {
    joined.set(d, o);
    o += d.length;
  }
  const raw = unzlibSync(joined);
  const stride = width * channels;
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[y * stride + x - channels] : 0;
      const b = y > 0 ? out[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels] : 0;
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  const px: RGB[] = [];
  for (let i = 0; i < out.length; i += channels) px.push([out[i], out[i + 1], out[i + 2]]);
  return px;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hsl(h: number, s: number, l: number): string {
  s = Math.min(1, Math.max(0, s));
  l = Math.min(1, Math.max(0, l));
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

export function hexToHsl(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgbToHsl([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
}

/** The liveliest hue families in the picture, weighted by how much and how vivid they are. */
export function paletteFrom(px: RGB[]): Palette {
  const bins = Array.from({ length: 18 }, () => ({ score: 0, r: 0, g: 0, b: 0, n: 0 }));
  let light = 0;
  for (const p of px) {
    const [h, s, l] = rgbToHsl(p);
    light += l;
    if (s < 0.3 || l < 0.15 || l > 0.9) continue;
    const bin = bins[Math.floor(h / 20) % 18];
    const w = s * (1 - Math.abs(l - 0.55));
    bin.score += w;
    bin.r += p[0] * w;
    bin.g += p[1] * w;
    bin.b += p[2] * w;
    bin.n += w;
  }
  const ranked = bins.map((b, i) => ({ ...b, i })).sort((a, b) => b.score - a.score);
  const colorOf = (b: (typeof ranked)[number]): RGB => [b.r / b.n, b.g / b.n, b.b / b.n];
  const dark = light / Math.max(1, px.length) < 0.45;

  const first = ranked[0];
  if (!first || first.score === 0) {
    // A grey picture: keep it calm, with a soft blue to stay lively.
    return { primary: '#7A8CA8', secondary: '#C98B6B', dark };
  }
  const [h1, s1] = rgbToHsl(colorOf(first));
  const far = ranked.find((b) => b.score > first.score * 0.08 && Math.min(Math.abs(b.i - first.i), 18 - Math.abs(b.i - first.i)) >= 4);
  const primary = hsl(h1, Math.max(s1, 0.65), dark ? 0.6 : 0.5);
  const secondary = far
    ? (() => {
        const [h2, s2] = rgbToHsl(colorOf(far));
        return hsl(h2, Math.max(s2, 0.6), dark ? 0.62 : 0.48);
      })()
    : hsl((h1 + 160) % 360, 0.65, dark ? 0.62 : 0.48);
  return { primary, secondary, dark };
}

/** Read the colours of a picture (any URI the image manipulator can open). */
export async function readPalette(uri: string): Promise<Palette | null> {
  try {
    const ctx = ImageManipulator.manipulate(uri).resize({ width: SIZE, height: SIZE });
    const image = await ctx.renderAsync();
    const out = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
    if (!out.base64) return null;
    const bytes = base64ToBytes(out.base64.replace(/^data:image\/png;base64,/, ''));
    return paletteFrom(decodePng(bytes));
  } catch (e) {
    if (Platform.OS === 'web' && __DEV__) console.warn('palette', e);
    return null;
  }
}
