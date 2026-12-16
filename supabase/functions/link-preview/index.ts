// Kairos link preview: given a shop link, returns its title, picture and price.
// Browsers can't read other sites directly (CORS), so the web app asks this function.
// Deploy: Supabase → Edge Functions → Deploy a new function → "Via Editor",
// name it link-preview, paste this file, keep "Verify JWT" on, and Deploy.

const MAX_BYTES = 1_500_000;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

/** Only public web pages: no local or private network addresses. */
function allowed(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('[')
  ) {
    return null;
  }
  return url;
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
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const { url: raw } = await req.json().catch(() => ({ url: '' }));
  const url = allowed(String(raw ?? ''));
  if (!url) return json({ error: 'Not a public web link' }, 400);

  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; KairosLinkPreview/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!allowed(res.url)) return json({ error: 'Redirected somewhere private' }, 400);

    // Read only the start of the page; the tags we need are in <head>.
    const reader = res.body?.getReader();
    let html = '';
    let size = 0;
    const decoder = new TextDecoder();
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      html += decoder.decode(value, { stream: true });
      if (size > MAX_BYTES || /<\/head>/i.test(html)) break;
    }
    await reader?.cancel().catch(() => {});

    const title =
      meta(html, ['og:title', 'twitter:title']) ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? null;
    let image = meta(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']);
    if (image) image = new URL(decode(image), res.url).toString();
    const price = meta(html, ['product:price:amount', 'og:price:amount', 'price']);
    const currency = meta(html, ['product:price:currency', 'og:price:currency', 'priceCurrency']);

    return json({
      title: title ? decode(title) : null,
      image,
      price: price ? Number(price.replace(/[^\d.]/g, '')) || null : null,
      currency,
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Could not read that page' }, 502);
  }
});
