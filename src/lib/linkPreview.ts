import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export type LinkPreview = { title: string | null; image: string | null; price: number | null };

/** Adds https:// to "amazon.in/…" and checks it's a web link. */
export function normaliseUrl(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.includes('.') ? url.toString() : null;
  } catch {
    return null;
  }
}

export function siteName(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function meta(html: string, names: string[]): string | null {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name|itemprop)=["']${name}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${name}["']`,
      'i',
    );
    const m = html.match(re);
    if (m) return (m[1] ?? m[2]).trim();
  }
  return null;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** On a phone the app can read the shop page itself. */
async function direct(url: string): Promise<LinkPreview> {
  const res = await fetch(url, { headers: { Accept: 'text/html' } });
  const html = (await res.text()).slice(0, 600_000);
  const title = meta(html, ['og:title', 'twitter:title']) ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? null;
  let image = meta(html, ['og:image:secure_url', 'og:image', 'twitter:image']);
  if (image) image = new URL(decode(image), res.url || url).toString();
  const price = meta(html, ['product:price:amount', 'og:price:amount']);
  return {
    title: title ? decode(title) : null,
    image,
    price: price ? Number(price.replace(/[^\d.]/g, '')) || null : null,
  };
}

/** Browsers can't read other sites, so the web app asks the link-preview function on Supabase. */
async function viaServer(url: string): Promise<LinkPreview> {
  if (!supabase) throw new Error('no server');
  const { data, error } = await supabase.functions.invoke('link-preview', { body: { url } });
  if (error) throw error;
  return data as LinkPreview;
}

/** Title, picture and price for a shop link, as far as the page reveals them. Never throws. */
export async function fetchPreview(url: string): Promise<LinkPreview> {
  const empty = { title: null, image: null, price: null };
  const attempts = Platform.OS === 'web' ? [viaServer] : [direct, viaServer];
  for (const attempt of attempts) {
    try {
      const preview = await attempt(url);
      if (preview.title || preview.image) return preview;
    } catch {
      // Try the next way.
    }
  }
  return empty;
}
