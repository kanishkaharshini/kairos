// Kairos plan-extract: reads the text out of an uploaded PDF or Word (.docx) study plan.
// Free: runs on Supabase's free Edge Functions, no paid APIs.
// Deploy: Supabase → Edge Functions → Deploy a new function → editor, name it plan-extract,
// paste this file, keep "Verify JWT" on, and Deploy.

import { extractText, getDocumentProxy } from 'npm:unpdf';
import mammoth from 'npm:mammoth';
import { Buffer } from 'node:buffer';

const MAX_BYTES = 10 * 1024 * 1024;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-file-name',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const name = (req.headers.get('x-file-name') ?? '').toLowerCase();
  const type = (req.headers.get('content-type') ?? '').toLowerCase();
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) return json({ error: 'Empty file' }, 400);
  if (bytes.length > MAX_BYTES) return json({ error: 'File too large' }, 413);

  try {
    if (type.includes('pdf') || name.endsWith('.pdf')) {
      const pdf = await getDocumentProxy(bytes);
      const { text } = await extractText(pdf, { mergePages: false });
      return json({ text: (Array.isArray(text) ? text : [text]).join('\n') });
    }
    if (type.includes('wordprocessingml') || name.endsWith('.docx')) {
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      return json({ text: value });
    }
    // Anything else: treat as plain text.
    return json({ text: new TextDecoder().decode(bytes) });
  } catch {
    return json({ error: 'Could not read this file' }, 422);
  }
});
