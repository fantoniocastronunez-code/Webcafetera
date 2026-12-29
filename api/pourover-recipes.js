import { get, put } from '@vercel/blob';
import { metric } from '@vercel/functions';

const LIBRARY_PATH = 'pourover-recipes/library.json';
const SCHEMA_ID = 'esp-resso-pourover-recipe/v1';
const MAX_SAVED_RECIPES = 48;
const MAX_RECIPE_BYTES = 65536;
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

function isStorageConfigured() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function sanitizeSlug(raw) {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned || `po_${Date.now()}`;
}

function stripEphemeralFields(recipe) {
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) return null;
  const copy = { ...recipe };
  delete copy._instanceId;
  delete copy._variant;
  return copy;
}

function validateRecipePayload(raw) {
  const candidate = (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.recipe && typeof raw.recipe === 'object')
    ? raw.recipe
    : raw;

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ok: false, error: 'El cuerpo debe ser un objeto JSON de receta válido.' };
  }

  const clean = stripEphemeralFields(candidate);
  if (clean.schema && String(clean.schema).trim() !== SCHEMA_ID) {
    return { ok: false, error: `Esquema no compatible (${clean.schema}). Se esperaba ${SCHEMA_ID}.` };
  }

  const brew = (clean.brew && typeof clean.brew === 'object') ? clean.brew : {};
  const doseG = Number(String(brew.doseG ?? clean.doseG ?? '').replace(',', '.'));
  const totalWaterG = Number(String(brew.totalWaterG ?? clean.totalWaterG ?? '').replace(',', '.'));
  if (!Number.isFinite(doseG) || doseG < 5 || doseG > 75) {
    return { ok: false, error: 'La dosis (brew.doseG) debe estar entre 5g y 75g.' };
  }
  if (!Number.isFinite(totalWaterG) || totalWaterG < 50 || totalWaterG > 1500) {
    return { ok: false, error: 'El agua total (brew.totalWaterG) debe estar entre 50g y 1500g.' };
  }
  if (!Array.isArray(clean.stages) || clean.stages.length === 0) {
    return { ok: false, error: 'La receta debe incluir al menos una etapa en "stages".' };
  }

  const fallbackName = (clean.coffee && clean.coffee.name) || clean.title || '';
  clean.id = sanitizeSlug(clean.id || fallbackName);
  clean.schema = SCHEMA_ID;

  const serialized = JSON.stringify(clean);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_RECIPE_BYTES) {
    return { ok: false, error: 'La receta excede el tamaño máximo permitido (64 KB).' };
  }

  return { ok: true, recipe: clean };
}

async function readLibrary() {
  const result = await get(LIBRARY_PATH, {
    access: 'private',
    useCache: false
  });
  if (!result || result.statusCode !== 200 || !result.stream) {
    return { version: 1, updatedAt: null, recipes: [] };
  }
  const text = await new Response(result.stream).text();
  if (!text.trim()) {
    return { version: 1, updatedAt: null, recipes: [] };
  }
  try {
    const parsed = JSON.parse(text);
    const recipes = Array.isArray(parsed?.recipes) ? parsed.recipes : [];
    return {
      version: 1,
      updatedAt: parsed?.updatedAt || null,
      recipes
    };
  } catch (err) {
    console.error('[pourover-recipes] Biblioteca corrupta en Blob, reiniciando lectura vacía:', err);
    return { version: 1, updatedAt: null, recipes: [] };
  }
}

async function writeLibrary(recipes) {
  const trimmed = (Array.isArray(recipes) ? recipes : [])
    .slice()
    .sort((a, b) => Number(b?.updatedAt || 0) - Number(a?.updatedAt || 0))
    .slice(0, MAX_SAVED_RECIPES);
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    recipes: trimmed
  };
  await put(LIBRARY_PATH, JSON.stringify(payload), {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json; charset=utf-8'
  });
  return payload;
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
    const lib = await readLibrary();
    metric('pourover_recipes.list', 1, { outcome: 'success' });
    return Response.json(
      {
        ok: true,
        recipes: lib.recipes,
        updatedAt: lib.updatedAt,
        storage: 'vercel-blob'
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[pourover-recipes] GET error:', err);
    metric('pourover_recipes.list', 1, { outcome: 'error' });
    return Response.json(
      { ok: false, error: 'BLOB_READ_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('pourover_recipes.duration_ms', performance.now() - startedAt, { op: 'list' });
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

    const validated = validateRecipePayload(body);
    if (!validated.ok) {
      metric('pourover_recipes.save', 1, { outcome: 'invalid' });
      return Response.json(
        { ok: false, error: validated.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanRecipe = validated.recipe;
    const lib = await readLibrary();
    const now = Date.now();
    const existing = lib.recipes.find((x) => x && x.id === cleanRecipe.id);
    const entry = {
      id: cleanRecipe.id,
      savedAt: existing && Number(existing.savedAt) > 0 ? Number(existing.savedAt) : now,
      updatedAt: now,
      recipe: cleanRecipe
    };
    const nextList = [entry, ...lib.recipes.filter((x) => x && x.id !== cleanRecipe.id)];
    const nextLib = await writeLibrary(nextList);

    metric('pourover_recipes.save', 1, { outcome: 'success' });
    return Response.json(
      {
        ok: true,
        saved: entry,
        recipes: nextLib.recipes,
        updatedAt: nextLib.updatedAt,
        storage: 'vercel-blob'
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[pourover-recipes] POST error:', err);
    metric('pourover_recipes.save', 1, { outcome: 'error' });
    return Response.json(
      { ok: false, error: 'BLOB_WRITE_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('pourover_recipes.duration_ms', performance.now() - startedAt, { op: 'save' });
  }
}

export async function DELETE(request) {
  const startedAt = performance.now();
  if (!isStorageConfigured()) {
    return Response.json(
      { ok: false, error: 'STORAGE_NOT_CONFIGURED' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
  try {
    const url = new URL(request.url);
    let rawId = url.searchParams.get('id');
    if (!rawId) {
      try {
        const body = await request.json();
        rawId = body && body.id ? String(body.id) : '';
      } catch {
        rawId = '';
      }
    }
    const id = rawId ? sanitizeSlug(rawId) : '';
    if (!rawId || !id) {
      return Response.json(
        { ok: false, error: 'Falta el parámetro "id" para eliminar.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const lib = await readLibrary();
    const nextList = lib.recipes.filter((x) => x && x.id !== id);
    const found = nextList.length !== lib.recipes.length;
    const nextLib = found ? await writeLibrary(nextList) : lib;

    metric('pourover_recipes.delete', 1, { outcome: found ? 'success' : 'not_found' });
    return Response.json(
      {
        ok: true,
        deleted: found,
        id,
        recipes: nextLib.recipes,
        updatedAt: nextLib.updatedAt,
        storage: 'vercel-blob'
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error('[pourover-recipes] DELETE error:', err);
    metric('pourover_recipes.delete', 1, { outcome: 'error' });
    return Response.json(
      { ok: false, error: 'BLOB_DELETE_ERROR' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  } finally {
    metric('pourover_recipes.duration_ms', performance.now() - startedAt, { op: 'delete' });
  }
}
