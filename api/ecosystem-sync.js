import { get, put } from '@vercel/blob';
import { metric } from '@vercel/functions';

const STATE_PATH = 'ecosystem/state.json';
const MAX_STATE_BYTES = 262144; // 256 KB
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };
const ALLOWED_SECTIONS = new Set([
  'beanExtMeta',
  'pastBeansArchive',
  'poGrinderOffsets',
  'poGrinderPrefs',
  'poWaterChem',
  'bbwProfiles',
  'shotOverrides',
  'sprofilerProfiles',
  'maintenance'
]);
const MERGE_OBJECT_SECTIONS = new Set(['beanExtMeta', 'poGrinderOffsets', 'shotOverrides']);

function isStorageConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

async function readEcoState() {
  const result = await get(STATE_PATH, {
    access: 'private',
    useCache: false
  });
  if (!result || result.statusCode !== 200 || !result.stream) {
    return { version: 1, updatedAt: null, sections: {} };
  }
  const text = await new Response(result.stream).text();
  if (!text.trim()) {
    return { version: 1, updatedAt: null, sections: {} };
  }
  try {
    const parsed = JSON.parse(text);
    const sections = (parsed && parsed.sections && typeof parsed.sections === 'object' && !Array.isArray(parsed.sections))
      ? parsed.sections
      : {};
    return { version: 1, updatedAt: parsed?.updatedAt || null, sections };
  } catch (err) {
    console.error('[ecosystem-sync] Estado corrupto en Blob, reiniciando lectura vacía:', err);
    return { version: 1, updatedAt: null, sections: {} };
  }
}

async function writeEcoState(sections) {
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    sections
  };
  const serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_STATE_BYTES) {
    throw new Error('STATE_TOO_LARGE');
  }
  await put(STATE_PATH, serialized, {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json; charset=utf-8'
  });
  return payload;
}

function buildFlatState(sections) {
  const flat = {};
  for (const key of ALLOWED_SECTIONS) {
    const entry = sections[key];
    if (entry && entry.data !== undefined) {
      flat[key] = entry.data;
    }
  }
  return flat;
}

export async function GET() {
  const startedAt = performance.now();
  if (!isStorageConfigured()) {
    return Response.json(
      { ok: false, error: 'STORAGE_NOT_CONFIGURED' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
  try {
    const doc = await readEcoState();
    metric('ecosystem_sync.get', 1, { outcome: 'success' });
    return Response.json(
      {
        ok: true,
        state: buildFlatState(doc.sections),
        sections: doc.sections,
        updatedAt: doc.updatedAt,
        storage: 'vercel-blob'
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[ecosystem-sync] GET error:', err);
    metric('ecosystem_sync.get', 1, { outcome: 'error' });
    return Response.json(
      { ok: false, error: 'BLOB_READ_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('ecosystem_sync.duration_ms', performance.now() - startedAt, { op: 'get' });
  }
}

export async function POST(request) {
  const startedAt = performance.now();
  if (!isStorageConfigured()) {
    return Response.json(
      { ok: false, error: 'STORAGE_NOT_CONFIGURED' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { ok: false, error: 'JSON inválido en el cuerpo de la solicitud.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const incoming = (body && body.sections && typeof body.sections === 'object' && !Array.isArray(body.sections))
      ? body.sections
      : null;
    if (!incoming) {
      return Response.json(
        { ok: false, error: 'Se esperaba el objeto "sections".' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const doc = await readEcoState();
    const nextSections = { ...doc.sections };
    let changed = false;

    for (const [key, patch] of Object.entries(incoming)) {
      if (!ALLOWED_SECTIONS.has(key)) continue;
      if (!patch || typeof patch !== 'object' || patch.data === undefined) continue;
      const inTs = Math.max(0, Number(patch.updatedAt || Date.now()));
      const cur = nextSections[key];
      const curTs = cur ? Math.max(0, Number(cur.updatedAt || 0)) : 0;

      if (MERGE_OBJECT_SECTIONS.has(key) && patch.data && typeof patch.data === 'object' && !Array.isArray(patch.data)) {
        const curObj = (cur && cur.data && typeof cur.data === 'object' && !Array.isArray(cur.data)) ? cur.data : {};
        const merged = inTs >= curTs
          ? { ...curObj, ...patch.data }
          : { ...patch.data, ...curObj };
        nextSections[key] = {
          updatedAt: Math.max(curTs, inTs),
          data: merged
        };
        changed = true;
      } else if (inTs >= curTs) {
        nextSections[key] = {
          updatedAt: inTs,
          data: patch.data
        };
        changed = true;
      }
    }

    const savedDoc = changed ? await writeEcoState(nextSections) : doc;
    metric('ecosystem_sync.post', 1, { outcome: 'success' });
    return Response.json(
      {
        ok: true,
        changed,
        state: buildFlatState(savedDoc.sections),
        sections: savedDoc.sections,
        updatedAt: savedDoc.updatedAt,
        storage: 'vercel-blob'
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err && err.message === 'STATE_TOO_LARGE') {
      return Response.json(
        { ok: false, error: 'STATE_TOO_LARGE' },
        { status: 413, headers: NO_STORE_HEADERS }
      );
    }
    console.error('[ecosystem-sync] POST error:', err);
    metric('ecosystem_sync.post', 1, { outcome: 'error' });
    return Response.json(
      { ok: false, error: 'BLOB_WRITE_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('ecosystem_sync.duration_ms', performance.now() - startedAt, { op: 'post' });
  }
}
