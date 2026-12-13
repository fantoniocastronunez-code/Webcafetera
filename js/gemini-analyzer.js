// ==========================================
// ANALIZADOR DE EXTRACCIÓN CON GEMINI (HÍBRIDO: API DIRECTA AI STUDIO + GEMINI PRO WEB)
// ==========================================

const GEMINI_API_KEY_STORAGE = 'esp_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'esp_gemini_model';
const GEMINI_DEFAULT_MODEL = 'gemini-4-hydrogen';

const GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Rápido y equilibrado · Recomendado)' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Razonamiento rápido)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Alta capacidad analítica)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Razonamiento profundo)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra ligero)' }
];

const GEMINI_INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';

const GEMINI_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    verdict_title: {
      type: 'string',
      description: 'Título breve del diagnóstico principal de esta extracción (ej. Canalización temprana y sub-extracción).'
    },
    score_overall: {
      type: 'integer',
      description: 'Puntuación estimada de calidad técnica de la extracción de 0 a 100.'
    },
    diagnosis_summary: {
      type: 'string',
      description: 'Resumen claro en español (2 a 4 frases) interpretando presión, caudal, 1ª gota, temperatura, ratio y preparación.'
    },
    key_findings: {
      type: 'array',
      items: { type: 'string' },
      description: '3 a 5 hallazgos puntuales citando segundos y valores reales de la curva.'
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: '3 a 5 recomendaciones accionables para mejorar la próxima taza.'
    },
    puck_prep_tip: {
      type: 'string',
      description: 'Consejo específico sobre WDT, nivelado, compactación, pre-flush o dosis.'
    },
    water_tip: {
      type: 'string',
      description: 'Consejo sobre el agua RO mineralizada (KH/GH) o temperatura si aplica.'
    },
    suggested_recipe: {
      type: 'object',
      properties: {
        temp: { type: 'integer', description: 'Temperatura objetivo en °C (80-105).' },
        ratio: { type: 'number', description: 'Ratio objetivo 1:X (1.0-4.0).' },
        expTime: { type: 'integer', description: 'Tiempo meta en segundos (10-90).' },
        pre: { type: 'integer', description: 'Segundos de pre-infusión (0-15).' },
        pausa: { type: 'integer', description: 'Segundos de pausa bloom (0-15).' },
        bPreP: { type: 'number', description: 'Presión de pre-infusión en bar (1.0-9.0).' },
        bMaxP: { type: 'number', description: 'Presión principal en bar (4.0-9.5).' },
        pLim: { type: 'number', description: 'Tope OPV digital en bar (3.0-15.0).' },
        grind: { type: 'number', description: 'Molienda DF54 en escala 0.0-9.0 (ej. 2.4 equivale a 24).' },
        rationale: { type: 'string', description: 'Explicación breve de por qué estos ajustes mejorarán la taza.' }
      },
      required: ['temp', 'ratio', 'expTime', 'pre', 'pausa', 'grind', 'rationale']
    }
  },
  required: [
    'verdict_title',
    'score_overall',
    'diagnosis_summary',
    'key_findings',
    'recommendations',
    'puck_prep_tip',
    'water_tip',
    'suggested_recipe'
  ]
};

const GEMINI_BARISTA_SYSTEM_INSTRUCTION = [
  'Eres un maestro barista especialista en extracción de espresso y calibración de máquinas con perfilado digital.',
  'Analizas telemetría real de una máquina Oster 7200 PRO modificada con ESP32-S3:',
  '- Control térmico PID a 4 Hz con termopar MAX6675 y SSR PWM de 1000ms (feed-forward 1500ms al 100% al iniciar bomba).',
  '- Control digital de presión mediante DimmerLink 8A y transductor de presión.',
  '- Balanza Timemore BLE en taza + balanza IKAPE BLE para dosis en grano.',
  '- Molino principal de espresso: Turin DF54 (muelas planas 54mm). IMPORTANTE: en este firmware/web el dial 0-90 se registra en escala 0,0 a 9,0 (ej: 2,5 = 25 en el dial físico; 0,1 = ~4-11 µm según zona).',
  '- Política habitual en modo Brew By Weight (BBW): presión principal fija en 9,0 bar con tope OPV digital en 9,5 bar (sin declinación de cola salvo indicación en Flow Profiling).',
  'Responde siempre en español claro, directo, sin relleno y basándote exclusivamente en los datos reales del shot.',
  'Cuando recomiendes cambios en suggested_recipe, mantén bMaxP=9.0 y pLim=9.5 si el modo es Brew By Weight, y propón ajustes realistas y graduales (ej. ±0.1–0.2 en DF54, ±1–2°C en temp, ±0.1–0.2 en ratio, ±1–2s en pre/pausa).'
].join('\n');

function sanitizeGeminiModel(rawModel) {
  const clean = String(rawModel || '').trim();
  const valid = GEMINI_MODELS.some((m) => m.id === clean);
  return valid ? clean : GEMINI_DEFAULT_MODEL;
}

function getStoredGeminiApiKey() {
  try {
    return String(localStorage.getItem(GEMINI_API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

function setStoredGeminiApiKey(key) {
  const clean = String(key || '').trim();
  try {
    if (clean) localStorage.setItem(GEMINI_API_KEY_STORAGE, clean);
    else localStorage.removeItem(GEMINI_API_KEY_STORAGE);
  } catch { }
  return clean;
}

function getStoredGeminiModel() {
  try {
    return sanitizeGeminiModel(localStorage.getItem(GEMINI_MODEL_STORAGE));
  } catch {
    return GEMINI_DEFAULT_MODEL;
  }
}

function setStoredGeminiModel(model) {
  const norm = sanitizeGeminiModel(model);
  try {
    localStorage.setItem(GEMINI_MODEL_STORAGE, norm);
  } catch { }
  return norm;
}

function maskApiKeyPreview(key) {
  const clean = String(key || '').trim();
  if (!clean) return 'Sin API Key configurada';
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••${clean.slice(-4)}`;
}

function construirSerieCurvaCompacta(log, stats) {
  const n = Number((stats && stats.n) || (log && log.temp && log.temp.length) || 0);
  if (n <= 0) return 'Sin puntos de curva registrados.';
  const temps = (stats && stats.temps) || (log && log.temp) || [];
  const press = (stats && stats.press) || (log && log.pres) || [];
  const weights = (stats && stats.weights) || (log && log.weight) || [];
  const flows = (stats && stats.flowArr) || [];
  const step = n > 95 ? 2 : 1;
  const rows = ['t(s) | Temp(C) | Pres(bar) | Peso(g) | Caudal(g/s)'];
  for (let i = 0; i < n; i += step) {
    const t = (i * 0.5).toFixed(1);
    const tp = Number(temps[i] || 0).toFixed(1);
    const pr = Number(press[i] || 0).toFixed(1);
    const wg = Number(weights[i] || 0).toFixed(1);
    const fl = Number(flows[i] || 0).toFixed(2);
    rows.push(`${t} | ${tp} | ${pr} | ${wg} | ${fl}`);
  }
  if ((n - 1) % step !== 0) {
    const last = n - 1;
    rows.push(`${(last * 0.5).toFixed(1)} | ${Number(temps[last] || 0).toFixed(1)} | ${Number(press[last] || 0).toFixed(1)} | ${Number(weights[last] || 0).toFixed(1)} | ${Number(flows[last] || 0).toFixed(2)}`);
  }
  return rows.join('\n');
}

function construirPromptAnalisisExtraccion(ctx) {
  const c = ctx || {};
  const log = c.log || {};
  const meta = c.meta || {};
  const stats = c.stats || {};
  const dosis = Number(c.dosis || 0);
  const diag = c.diag || null;
  const brake = c.brake || null;
  const bean = c.beanCtx || null;
  const water = c.waterChem || null;
  const pid = c.pid || null;
  const recentShots = Array.isArray(c.recentShots) ? c.recentShots : [];
  const userNote = String(c.userNote || '').trim();
  const recipe = c.recipe || {};

  const shownDur = (log.contactTime > 0) ? Number(log.contactTime) : Number(log.duration || 0);
  const extModeNum = (meta.extMode !== undefined) ? Number(meta.extMode) : 1;
  const modeStr = extModeNum === 1 ? 'Brew By Weight (BBW)' : 'Flow Profiling';
  const grindNum = Number(recipe.grind ?? meta.brewGrind ?? meta.grind ?? 2.5);
  const grind90 = Math.round(grindNum * 10);

  const lines = [
    `Analiza esta extracción ${c.shotLabel || ''} de mi cafetera Oster 7200 PRO y dame un diagnóstico técnico + recomendaciones concretas para mejorar la próxima taza.`,
    '',
    '=== RESUMEN DE LA EXTRACCIÓN ===',
    `- Fecha/hora: ${c.dateTimeStr || 'No registrada'}`,
    `- Modo: ${modeStr}`,
    `- Dosis en seco: ${dosis > 0 ? dosis.toFixed(1) + ' g' : 'No registrada'}`,
    `- Rendimiento en taza (máx / final): ${Number(stats.maxW || 0).toFixed(1)} g / ${Number(stats.endW || 0).toFixed(1)} g`,
    `- Ratio alcanzado: ${stats.finalRatio > 0 ? '1:' + Number(stats.finalRatio).toFixed(2) + ` (EBF ${Number(stats.ebfPct || 0).toFixed(1)}%)` : 'No calculable sin dosis'}`,
    `- Duración contacto / bomba total: ${shownDur.toFixed(1)} s / ${Number(log.duration || shownDur).toFixed(1)} s (meta: ${Number(recipe.expTime || meta.expTime || 30)} s)`,
    `- Primera gota (>=0.3g): ${stats.firstDropSec !== null && stats.firstDropSec !== undefined ? Number(stats.firstDropSec).toFixed(1) + ' s' : 'No detectada'}`,
    `- Temperatura (Meta / Prom / Mín–Máx / Δ): ${Number(recipe.temp || meta.target || 93)} °C / ${Number(stats.avgTVal || 0).toFixed(1)} °C / ${Number(stats.minTVal || 0).toFixed(1)}–${Number(stats.maxTVal || 0).toFixed(1)} °C / Δ${Number(stats.deltaTVal || 0).toFixed(1)} °C`,
    `- Presión (Pico / Prom >=4b / Tiempo >=4b): ${Number(stats.peakPVal || log.maxP || 0).toFixed(1)} bar / ${Number(stats.avgPMain || 0).toFixed(1)} bar / ${Number(stats.mainPresSec || 0).toFixed(1)} s`,
    `- Caudal (Prom / Pico): ${Number(stats.avgFlow || 0).toFixed(2)} g/s / ${Number(stats.peakFlow || 0).toFixed(1)} g/s`,
    `- Estabilidad ESP32: Temp ${meta.sTemp ?? '-'}% · Presión ${meta.sPres ?? '-'}%`
  ];

  if (c.physics) {
    lines.push(
      `- Física derivada: caída térmica inicio -${Number(c.physics.startTempDrop || 0).toFixed(1)} °C` +
      (c.physics.puckResistance ? ` · resistencia pastilla ${Number(c.physics.puckResistance).toFixed(1)} bar/(g/s)²` : '') +
      ` · ratio pico/prom caudal ${Number(c.physics.flowSpikeRatio || 1).toFixed(2)}x`
    );
  }
  if (brake) {
    lines.push(`- Freno manual activado: a los ${brake.secText} (${brake.temp !== undefined ? Number(brake.temp).toFixed(1) + '°C' : ''} ${brake.pres !== undefined ? Number(brake.pres).toFixed(1) + 'b' : ''})`);
  }
  if (diag && diag.badge) {
    lines.push(`- Diagnóstico automático previo: ${diag.badge} — ${diag.summary}`);
  }

  lines.push(
    '',
    '=== RECETA Y MOLINO DF54 USADOS ===',
    `- Molino DF54: ${grindNum.toFixed(1).replace('.', ',')} en escala web (equivale a ${grind90} en dial físico 0–90)`,
    `- Temperatura objetivo: ${Number(recipe.temp || 93)} °C | Ratio BBW: 1:${Number(recipe.ratio || 2.0).toFixed(1)} | Tiempo meta: ${Number(recipe.expTime || 30)} s`,
    `- Pre-infusión: ${Number(recipe.pre ?? 3)} s a ${Number(recipe.bPreP ?? 3.0).toFixed(1)} bar (${Number(recipe.b1Drop ?? 1) ? 'corte por 1ª gota ON' : 'por tiempo'}) | Pausa Bloom: ${Number(recipe.pausa ?? 3)} s`,
    `- Presión principal: ${Number(recipe.bMaxP ?? 9.0).toFixed(1)} bar | Tope OPV digital: ${Number(recipe.pLim ?? 9.5).toFixed(1)} bar`
  );

  if (meta.tasteFeedback && !meta.tasteFeedback.reverted) {
    lines.push(`- Calificación de sabor del usuario: ${meta.tasteFeedback.taste} (${meta.tasteFeedback.headline || ''})`);
  }
  if (userNote) {
    lines.push(`- Nota sensorial / observación del usuario: "${userNote}"`);
  }

  if (bean && bean.name) {
    lines.push(
      '',
      '=== GRANO UTILIZADO (BÓVEDA) ===',
      `- Café: ${bean.name}${bean.roaster ? ' (' + bean.roaster + ')' : ''}`,
      `- Origen/Varietal/Altura: ${[bean.origin, bean.variety, bean.altitude ? bean.altitude + ' msnm' : ''].filter(Boolean).join(' · ') || 'No especificado'}`,
      `- Proceso / Nivel de tueste: ${[bean.process, bean.roastLevel].filter(Boolean).join(' · ') || 'No especificado'}`,
      `- Fecha tueste / Frescura: ${bean.roastDate ? `${bean.roastDate} (${bean.freshDays || '?'} días post-tueste)` : 'No registrada'}`,
      `- Notas de cata / SCA: ${[bean.notes, bean.scaScore ? 'SCA ' + bean.scaScore : ''].filter(Boolean).join(' · ') || 'No especificadas'}`
    );
  }

  if (water) {
    lines.push(
      '',
      '=== AGUA UTILIZADA (ÓSMOSIS INVERSA MINERALIZADA) ===',
      `- Perfil: ${water.profileLabel} | Base RO: ${water.baseKh}/${water.baseGh} ppm`,
      `- Química resultante: ~${water.actualKh} ppm KH · ~${water.actualGh} ppm GH (~${water.approxTds} ppm TDS) con ${water.dropsA} gotas A (NaHCO3) + ${water.dropsB} gotas B (MgSO4) en ${water.volMl} ml`
    );
  }

  if (pid) {
    lines.push(
      '',
      '=== AJUSTES PID Y HARDWARE ACTUALES ===',
      `- Extracción PID: Kp=${pid.kpe ?? '-'}, Ki=${pid.kie ?? '-'}, Kd=${pid.kde ?? '-'} | Transición (${pid.pmin ?? '-'}–${pid.pmax ?? '-'}b, pwrb=${pid.pwrb ?? '-'}%): Kp=${pid.kpt ?? '-'}, Ki=${pid.kit ?? '-'}, Kd=${pid.kdt ?? '-'}`,
      `- Reposo PID: Kp=${pid.kpr ?? '-'}, Ki=${pid.kir ?? '-'}, Kd=${pid.kdr ?? '-'}, pwrr=${pid.pwrr ?? '-'}%, offset=${pid.offset ?? '-'}°C | Dimmer mín=${pid.dMin ?? '-'}%, OPV=${pid.pLim ?? '-'}b`
    );
  }

  if (recentShots.length > 0) {
    lines.push('', '=== HISTORIAL RECIENTE COMPARATIVO (MISMO GRANO / ÚLTIMOS SHOTS) ===');
    recentShots.forEach((r) => lines.push(`- ${r}`));
  }

  lines.push(
    '',
    '=== CURVA TEMPORAL COMPLETA (MUESTREO 0.5s) ===',
    construirSerieCurvaCompacta(log, stats),
    '',
    '=== QUÉ NECESITO EN TU RESPUESTA ===',
    '1. Diagnóstico técnico exacto de la curva (pre-infusión, canalización o resistencia, estabilidad térmica, caudal).',
    '2. Recomendaciones prácticas de preparación (WDT, tamp, pre-flush, agua RO) para mejorar dulzor y balance.',
    '3. Valores sugeridos concretos para el próximo shot (Temperatura °C, Ratio BBW, Tiempo Meta s, Pre-infusión s, Pausa Bloom s, y ajuste DF54 en escala 0,0–9,0 y 0–90).'
  );

  return lines.join('\n');
}

function extractInteractionOutputText(interaction) {
  if (!interaction || typeof interaction !== 'object') return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const chunks = [];
    interaction.steps.forEach((step) => {
      if (!step || step.type !== 'model_output' || !Array.isArray(step.content)) return;
      step.content.forEach((item) => {
        if (item && item.type === 'text' && typeof item.text === 'string') {
          chunks.push(item.text);
        }
      });
    });
    if (chunks.length > 0) return chunks.join('\n').trim();
  }
  return '';
}

function parseGeminiAnalysisPayload(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) throw new Error('Gemini devolvió una respuesta vacía.');
  const stripped = txt
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(stripped);
    if (parsed && typeof parsed === 'object') {
      return { structured: true, data: parsed, rawText: txt };
    }
  } catch { }
  return { structured: false, data: null, rawText: txt };
}

async function solicitarAnalisisGeminiApi(opts) {
  const apiKey = String((opts && opts.apiKey) || '').trim();
  if (!apiKey) throw new Error('Ingresa tu API Key de Google AI Studio primero.');
  const model = sanitizeGeminiModel(opts && opts.model);
  const promptText = String((opts && opts.promptText) || '').trim();
  if (!promptText) throw new Error('No hay datos de extracción para analizar.');
  const useSchema = (opts && opts.useStructured !== false);
  const sysInstr = (opts && opts.systemInstruction) || GEMINI_BARISTA_SYSTEM_INSTRUCTION;
  const resSchema = (opts && opts.responseSchema) || GEMINI_ANALYSIS_SCHEMA;

  const body = {
    model,
    store: false,
    system_instruction: sysInstr,
    input: promptText
  };
  if (useSchema) {
    body.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: resSchema
    };
  }

  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 45000);
  try {
    const resp = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(body),
      signal: ctrl.signal
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const apiMsg = (json && json.error && (json.error.message || json.error.status))
        || (Array.isArray(json.errors) && json.errors[0] && json.errors[0].message)
        || `HTTP ${resp.status}`;
      // Si el schema estricto falla con 400, reintentar sin response_format
      if (resp.status === 400 && useSchema && /response_format|schema/i.test(String(apiMsg))) {
        return await solicitarAnalisisGeminiApi({ ...opts, useStructured: false });
      }
      throw new Error(apiMsg);
    }
    const text = extractInteractionOutputText(json);
    const parsed = parseGeminiAnalysisPayload(text);
    return {
      model,
      analyzedAt: new Date().toISOString(),
      usage: json.usage || null,
      ...parsed
    };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado (45s) esperando respuesta de Gemini API.');
    }
    throw err;
  } finally {
    clearTimeout(tid);
  }
}

// ==========================================
// CONTROLADOR UI EN EL MODAL DE REPORTE & HISTORIAL
// ==========================================

function recolectarContextoShotParaGemini(idxOverride = null) {
  let idx = idxOverride;
  let log = null;
  let meta = null;
  let dosis = 0;

  if (idx !== null && idx !== undefined && typeof globalHistory !== 'undefined' && globalHistory[idx]) {
    log = globalHistory[idx];
    meta = (typeof metaPorShot !== 'undefined' && metaPorShot[idx]) || log.savedMeta || (log.bean ? { bean: log.bean } : null);
    const rawD = parseFloat((typeof dosisPorShot !== 'undefined' && dosisPorShot[idx]) || log.savedDose || log.dose || 0);
    dosis = rawD > 0 ? rawD : 0;
  } else if (typeof obtenerContextoShotActivoParaSabor === 'function') {
    const ctx = obtenerContextoShotActivoParaSabor();
    idx = ctx.idx;
    log = ctx.log;
    meta = ctx.meta;
    dosis = ctx.dosis;
  }

  if (!log) return null;

  const stats = (typeof calcularAnalisisShot === 'function') ? calcularAnalisisShot(log, dosis) : {};
  const diag = (typeof construirDiagnosticoShot === 'function') ? construirDiagnosticoShot(log, stats, meta, dosis) : null;
  const brakeRaw = (typeof obtenerDatosFreno === 'function') ? obtenerDatosFreno(log, meta) : null;
  const brake = (typeof formatearFrenoInfo === 'function') ? formatearFrenoInfo(brakeRaw) : null;
  const recipe = (typeof obtenerRecetaActualParaSabor === 'function') ? obtenerRecetaActualParaSabor(meta) : {};
  const physics = (typeof analizarFisicaShotParaSabor === 'function')
    ? analizarFisicaShotParaSabor(log, stats, meta, recipe.temp || 93)
    : null;
  const beanNameHint = (meta && meta.bean) || log.bean || '';
  const beanCtx = (typeof resolverContextoGranoCsv === 'function')
    ? resolverContextoGranoCsv({ beanName: beanNameHint, meta, dose: dosis })
    : (beanNameHint ? { name: beanNameHint } : null);
  const waterChem = (typeof calcularGotasAguaHervidor === 'function') ? calcularGotasAguaHervidor() : null;
  const pid = (typeof lastStatusData !== 'undefined' && lastStatusData)
    ? lastStatusData
    : ((typeof cachedPidSettings !== 'undefined' && cachedPidSettings) ? cachedPidSettings : null);

  const recentShots = [];
  if (typeof globalHistory !== 'undefined' && Array.isArray(globalHistory)) {
    const targetBean = String(beanNameHint || '').trim().toLowerCase();
    for (let i = 0; i < globalHistory.length && recentShots.length < 3; i++) {
      if (i === idx || !globalHistory[i] || globalHistory[i].isSteam) continue;
      const it = globalHistory[i];
      const im = (typeof metaPorShot !== 'undefined' && metaPorShot[i]) || it.savedMeta || {};
      const ib = String(im.bean || it.bean || '').trim().toLowerCase();
      if (targetBean && ib && ib !== targetBean) continue;
      const d = parseFloat((typeof dosisPorShot !== 'undefined' && dosisPorShot[i]) || it.savedDose || it.dose || 0) || 0;
      const st = (typeof calcularAnalisisShot === 'function') ? calcularAnalisisShot(it, d) : {};
      const tf = (im.tasteFeedback && !im.tasteFeedback.reverted) ? ` · Sabor: ${im.tasteFeedback.taste}` : '';
      recentShots.push(
        `Shot #${globalHistory.length - i}: ${Number(it.duration || 0).toFixed(1)}s, ` +
        `${d > 0 ? d.toFixed(1) + 'g→' : ''}${Number(st.maxW || 0).toFixed(1)}g, ` +
        `Pico ${Number(it.maxP || 0).toFixed(1)}b, Temp ${Number(st.avgTVal || it.maxT || 0).toFixed(1)}°C` +
        `${im.grind !== undefined ? `, DF54 ${String(im.grind).replace('.', ',')}` : ''}${tf}`
      );
    }
  }

  const shotNum = (idx !== null && idx !== undefined && typeof globalHistory !== 'undefined')
    ? `#${globalHistory.length - idx}`
    : '(En sesión)';
  const dtIso = log.recordedAt || (meta && meta.recordedAt) || '';
  const dateTimeStr = (typeof formatearFechaHoraShot === 'function' && dtIso)
    ? formatearFechaHoraShot(dtIso, false)
    : '';
  const noteEl = document.getElementById('geminiUserNoteInp');
  const userNote = noteEl ? noteEl.value.trim() : '';

  return {
    idx,
    log,
    meta,
    dosis,
    shotLabel: shotNum,
    dateTimeStr,
    stats,
    diag,
    brake,
    recipe,
    physics,
    beanCtx,
    waterChem,
    pid,
    recentShots,
    userNote
  };
}

function calcularCambiosSugeridosGemini(currentRecipe, suggested) {
  if (!suggested || typeof suggested !== 'object') return { nextRecipe: null, changes: [] };
  const normCur = (typeof normalizarRecetaSabor === 'function')
    ? normalizarRecetaSabor(currentRecipe)
    : currentRecipe;
  const mergedRaw = {
    ...normCur,
    temp: suggested.temp !== undefined ? Number(suggested.temp) : normCur.temp,
    ratio: suggested.ratio !== undefined ? Number(suggested.ratio) : normCur.ratio,
    expTime: suggested.expTime !== undefined ? Number(suggested.expTime) : normCur.expTime,
    pre: suggested.pre !== undefined ? Number(suggested.pre) : normCur.pre,
    pausa: suggested.pausa !== undefined ? Number(suggested.pausa) : normCur.pausa,
    bPreP: suggested.bPreP !== undefined ? Number(suggested.bPreP) : normCur.bPreP,
    bMaxP: suggested.bMaxP !== undefined ? Number(suggested.bMaxP) : normCur.bMaxP,
    pLim: suggested.pLim !== undefined ? Number(suggested.pLim) : normCur.pLim,
    grind: suggested.grind !== undefined ? Number(suggested.grind) : normCur.grind
  };
  const next = (typeof normalizarRecetaSabor === 'function')
    ? normalizarRecetaSabor(mergedRaw)
    : mergedRaw;

  const changes = [];
  const fmtC = (n) => Number(n).toFixed(1).replace('.', ',');
  if (next.temp !== normCur.temp) changes.push({ label: 'Temp', from: `${normCur.temp}°C`, to: `${next.temp}°C` });
  if (Math.abs(next.ratio - normCur.ratio) >= 0.05) changes.push({ label: 'Ratio', from: `1:${normCur.ratio.toFixed(1)}`, to: `1:${next.ratio.toFixed(1)}` });
  if (next.expTime !== normCur.expTime) changes.push({ label: 'Tiempo Meta', from: `${normCur.expTime}s`, to: `${next.expTime}s` });
  if (next.pre !== normCur.pre) changes.push({ label: 'Pre-infusión', from: `${normCur.pre}s`, to: `${next.pre}s` });
  if (next.pausa !== normCur.pausa) changes.push({ label: 'Pausa Bloom', from: `${normCur.pausa}s`, to: `${next.pausa}s` });
  if (Math.abs(next.bPreP - normCur.bPreP) >= 0.05) changes.push({ label: 'Pres. Pre-inf', from: `${normCur.bPreP.toFixed(1)}b`, to: `${next.bPreP.toFixed(1)}b` });
  if (Math.abs(next.grind - normCur.grind) >= 0.05) {
    const um = (typeof calcularMicrasDf54Js === 'function') ? calcularMicrasDf54Js(normCur.grind, next.grind) : 0;
    const umStr = um ? ` (${um > 0 ? '+' : ''}${um}µm)` : '';
    changes.push({ label: 'DF54 (Manual)', from: `${fmtC(normCur.grind)} (${Math.round(normCur.grind * 10)})`, to: `${fmtC(next.grind)} (${Math.round(next.grind * 10)})${umStr}`, manual: true });
  }
  return { nextRecipe: next, changes };
}

function guardarAnalisisGeminiEnShot(idx, meta, geminiAnalysis) {
  const nextMeta = { ...(meta || {}), geminiAnalysis };
  if (typeof activeReportMeta !== 'undefined') activeReportMeta = nextMeta;
  if (idx !== null && idx !== undefined && typeof globalHistory !== 'undefined' && globalHistory[idx]) {
    if (typeof metaPorShot !== 'undefined') metaPorShot[idx] = nextMeta;
    globalHistory[idx].savedMeta = nextMeta;
    if (typeof persistirHistorialLocal === 'function') persistirHistorialLocal();
    if (typeof renderHistoryCards === 'function') renderHistoryCards();
  } else if (typeof pendingShotMeta !== 'undefined' && pendingShotMeta) {
    pendingShotMeta = { ...pendingShotMeta, geminiAnalysis };
  }
  return nextMeta;
}

function syncGeminiConfigUi() {
  const key = getStoredGeminiApiKey();
  const model = getStoredGeminiModel();
  const statusPill = document.getElementById('geminiConfigBadge');
  const keyInput = document.getElementById('geminiApiKeyInp');
  const modelSel = document.getElementById('geminiModelSel');
  const clearKeyBtn = document.getElementById('btnClearGeminiKey');
  const apiBtn = document.getElementById('btnRunGeminiApi');

  if (statusPill) {
    const mInfo = GEMINI_MODELS.find((m) => m.id === model);
    const mShort = mInfo ? mInfo.label.split(' (')[0] : model;
    statusPill.textContent = key ? `🔑 ${maskApiKeyPreview(key)} · ${mShort}` : `⚠️ Sin API Key · ${mShort}`;
    statusPill.className = key ? 'gemini-status-pill is-ready' : 'gemini-status-pill is-nokey';
  }
  if (keyInput && document.activeElement !== keyInput) {
    keyInput.value = key;
  }
  if (modelSel) {
    modelSel.value = model;
  }
  if (clearKeyBtn) {
    clearKeyBtn.hidden = !key;
  }
  if (apiBtn) {
    apiBtn.textContent = key ? '✨ Analizar directo con API' : '🔑 Configurar API Key / Analizar';
  }
}

function renderizarPanelGeminiModal(cfg) {
  const panel = document.getElementById('chartGeminiPanel');
  const headerBtn = document.getElementById('btnAnalyzeShotGemini');
  if (!panel) return;

  const { mode, log, meta, diag } = cfg || {};
  const isSteam = Boolean(log && log.isSteam);
  const isPurge = Boolean(diag && diag.status === 'purge');
  const isLive = (mode === 'live');
  const allowed = !isLive && !isSteam && !isPurge;

  if (headerBtn) headerBtn.hidden = !allowed;
  if (!allowed) {
    panel.hidden = true;
    return;
  }

  syncGeminiConfigUi();

  const noteInp = document.getElementById('geminiUserNoteInp');
  const cached = (meta && meta.geminiAnalysis) ? meta.geminiAnalysis : null;
  if (noteInp && document.activeElement !== noteInp) {
    noteInp.value = (cached && cached.userNote) ? cached.userNote : '';
  }

  const webStatusEl = document.getElementById('geminiWebShortcutStatus');
  if (webStatusEl) {
    webStatusEl.hidden = true;
    webStatusEl.textContent = '';
  }
  const promptWrap = document.getElementById('geminiPromptPreviewWrap');
  if (promptWrap) promptWrap.hidden = true;

  const shareBtn = document.getElementById('btnShareGeminiPro');
  if (shareBtn) {
    shareBtn.hidden = !(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }

  // Mostrar automáticamente si ya existe un análisis guardado para este shot
  if (cached) {
    panel.hidden = false;
  }

  renderizarResultadoGemini(cached, meta);
}

function renderizarResultadoGemini(analysis, meta) {
  const box = document.getElementById('geminiResultBox');
  const errEl = document.getElementById('geminiErrorBanner');
  if (!box) return;
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = '';
  }
  if (!analysis) {
    box.hidden = true;
    return;
  }

  box.hidden = false;
  const titleEl = document.getElementById('geminiResTitle');
  const scoreEl = document.getElementById('geminiResScore');
  const metaEl = document.getElementById('geminiResMeta');
  const summaryEl = document.getElementById('geminiResSummary');
  const findingsList = document.getElementById('geminiResFindings');
  const recsList = document.getElementById('geminiResRecs');
  const tipsRow = document.getElementById('geminiResTips');
  const recipeWrap = document.getElementById('geminiSuggestedRecipeWrap');
  const diffRow = document.getElementById('geminiSuggestedDiffs');
  const rationaleEl = document.getElementById('geminiSuggestedRationale');
  const applyBtn = document.getElementById('btnApplyGeminiRecipe');
  const revertBtn = document.getElementById('btnRevertGeminiRecipe');
  const applyStatusEl = document.getElementById('geminiApplyStatus');
  const rawEl = document.getElementById('geminiResRawFallback');

  const dtTxt = analysis.analyzedAt && typeof formatearFechaHoraShot === 'function'
    ? formatearFechaHoraShot(analysis.analyzedAt, true)
    : '';
  const tokTxt = (analysis.usage && analysis.usage.total_tokens) ? ` · ${analysis.usage.total_tokens} tokens` : '';
  if (metaEl) metaEl.textContent = `${analysis.model || GEMINI_DEFAULT_MODEL}${dtTxt ? ' · ' + dtTxt : ''}${tokTxt}`;

  if (!analysis.structured || !analysis.data) {
    if (titleEl) titleEl.textContent = '✨ Análisis de Gemini';
    if (scoreEl) scoreEl.hidden = true;
    if (summaryEl) summaryEl.hidden = true;
    if (findingsList) findingsList.parentElement.hidden = true;
    if (recsList) recsList.parentElement.hidden = true;
    if (tipsRow) tipsRow.hidden = true;
    if (recipeWrap) recipeWrap.hidden = true;
    if (rawEl) {
      rawEl.hidden = false;
      rawEl.textContent = analysis.rawText || '';
    }
    return;
  }

  const d = analysis.data;
  if (rawEl) rawEl.hidden = true;
  if (titleEl) titleEl.textContent = d.verdict_title || 'Diagnóstico de Extracción';
  if (scoreEl) {
    const sc = Number(d.score_overall);
    if (Number.isFinite(sc) && sc > 0) {
      scoreEl.hidden = false;
      scoreEl.textContent = `${Math.max(0, Math.min(100, Math.round(sc)))}/100`;
      scoreEl.className = 'gemini-score-badge ' + (sc >= 82 ? 'is-good' : (sc >= 60 ? 'is-adjust' : 'is-bad'));
    } else {
      scoreEl.hidden = true;
    }
  }

  if (summaryEl) {
    summaryEl.hidden = false;
    summaryEl.textContent = d.diagnosis_summary || '';
  }

  if (findingsList) {
    findingsList.innerHTML = '';
    const arr = Array.isArray(d.key_findings) ? d.key_findings : [];
    findingsList.parentElement.hidden = arr.length === 0;
    arr.forEach((txt) => {
      const li = document.createElement('li');
      li.textContent = String(txt);
      findingsList.appendChild(li);
    });
  }

  if (recsList) {
    recsList.innerHTML = '';
    const arr = Array.isArray(d.recommendations) ? d.recommendations : [];
    recsList.parentElement.hidden = arr.length === 0;
    arr.forEach((txt) => {
      const li = document.createElement('li');
      li.textContent = String(txt);
      recsList.appendChild(li);
    });
  }

  if (tipsRow) {
    tipsRow.innerHTML = '';
    const tips = [];
    if (d.puck_prep_tip) tips.push({ icon: '🛠️ Preparación', text: d.puck_prep_tip });
    if (d.water_tip) tips.push({ icon: '💧 Agua RO', text: d.water_tip });
    tipsRow.hidden = tips.length === 0;
    tips.forEach((t) => {
      const div = document.createElement('div');
      div.className = 'gemini-tip-card';
      const strong = document.createElement('strong');
      strong.textContent = t.icon;
      const span = document.createElement('span');
      span.textContent = String(t.text);
      div.appendChild(strong);
      div.appendChild(span);
      tipsRow.appendChild(div);
    });
  }

  if (recipeWrap && diffRow) {
    const curRec = (typeof obtenerRecetaActualParaSabor === 'function')
      ? obtenerRecetaActualParaSabor(meta)
      : {};
    const { changes } = calcularCambiosSugeridosGemini(curRec, d.suggested_recipe);
    const hasSuggested = Boolean(d.suggested_recipe && (changes.length > 0 || d.suggested_recipe.rationale));
    recipeWrap.hidden = !hasSuggested;
    diffRow.innerHTML = '';
    changes.forEach((ch) => {
      const pill = document.createElement('span');
      pill.className = 'taste-diff-pill' + (ch.manual ? ' is-manual' : '');
      pill.textContent = `${ch.label}: ${ch.from} → ${ch.to}`;
      diffRow.appendChild(pill);
    });
    if (changes.length === 0 && d.suggested_recipe) {
      const pill = document.createElement('span');
      pill.className = 'taste-diff-pill';
      pill.textContent = 'Sin cambios respecto a la receta activa actual';
      diffRow.appendChild(pill);
    }
    if (rationaleEl) {
      rationaleEl.textContent = (d.suggested_recipe && d.suggested_recipe.rationale) ? d.suggested_recipe.rationale : '';
    }
    if (applyBtn) {
      applyBtn.hidden = changes.length === 0;
      applyBtn.disabled = false;
      applyBtn.textContent = analysis.appliedToHardware
        ? '✔ Re-aplicar ajustes a Oster & Bóveda'
        : '⚡ Aplicar ajustes sugeridos a Oster & Bóveda';
    }
    if (revertBtn) {
      revertBtn.hidden = !(analysis.appliedToHardware && analysis.beforeRecipe);
    }
    if (applyStatusEl) {
      applyStatusEl.textContent = analysis.applyStatusText || '';
    }
  }
}

async function copiarTextoSeguro(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { }
  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0;';
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  } catch {
    return false;
  }
}

function abrirPanelGeminiEnModal(autoRunIfKey = false) {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const panel = document.getElementById('chartGeminiPanel');
  if (!panel) return;
  panel.hidden = false;
  syncGeminiConfigUi();

  const ctx = recolectarContextoShotParaGemini();
  const existing = (ctx && ctx.meta && ctx.meta.geminiAnalysis) ? ctx.meta.geminiAnalysis : null;
  if (existing) renderizarResultadoGemini(existing, ctx.meta);

  requestAnimationFrame(() => {
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  const apiKey = getStoredGeminiApiKey();
  if (autoRunIfKey && apiKey && !existing) {
    ejecutarAnalisisGeminiDirecto();
  } else if (!apiKey && !existing) {
    const cfgDetails = document.getElementById('geminiApiConfigDetails');
    if (cfgDetails) cfgDetails.open = true;
  }
}

function analizarShotDesdeHistorial(index) {
  if (typeof verGraficoHistorial === 'function') {
    verGraficoHistorial(index);
  }
  setTimeout(() => {
    abrirPanelGeminiEnModal(true);
  }, 60);
}

async function ejecutarAnalisisGeminiDirecto() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const key = getStoredGeminiApiKey();
  if (!key) {
    const cfgDetails = document.getElementById('geminiApiConfigDetails');
    if (cfgDetails) cfgDetails.open = true;
    const keyInp = document.getElementById('geminiApiKeyInp');
    if (keyInp) keyInp.focus();
    if (typeof mostrarToast === 'function') {
      mostrarToast('Pega tu API Key de Google AI Studio o usa «Copiar + Abrir Gemini Pro»', '#f59e0b', 3500);
    }
    return;
  }

  const ctx = recolectarContextoShotParaGemini();
  if (!ctx) return;

  const btn = document.getElementById('btnRunGeminiApi');
  const loadingBox = document.getElementById('geminiLoadingBox');
  const errEl = document.getElementById('geminiErrorBanner');
  if (errEl) {
    errEl.hidden = true;
    errEl.textContent = '';
  }
  if (loadingBox) loadingBox.hidden = false;
  if (btn) btn.disabled = true;

  try {
    const model = getStoredGeminiModel();
    const promptText = construirPromptAnalisisExtraccion(ctx);
    const result = await solicitarAnalisisGeminiApi({
      apiKey: key,
      model,
      promptText,
      useStructured: true
    });
    result.userNote = ctx.userNote;
    const updatedMeta = guardarAnalisisGeminiEnShot(ctx.idx, ctx.meta, result);
    renderizarResultadoGemini(result, updatedMeta);
    if (typeof mostrarToast === 'function') {
      mostrarToast('✨ Análisis Gemini completado ✔', '#10b981', 2600);
    }
  } catch (err) {
    if (errEl) {
      errEl.hidden = false;
      errEl.textContent = `⚠️ Error consultando Gemini API: ${err && err.message ? err.message : 'Error desconocido'}`;
    }
  } finally {
    if (loadingBox) loadingBox.hidden = true;
    if (btn) btn.disabled = false;
  }
}

async function abrirEnGeminiProWeb() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const ctx = recolectarContextoShotParaGemini();
  if (!ctx) return;
  const promptText = construirPromptAnalisisExtraccion(ctx);
  const copied = await copiarTextoSeguro(promptText);
  const win = window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
  const statusEl = document.getElementById('geminiWebShortcutStatus');
  if (statusEl) {
    statusEl.hidden = false;
    statusEl.textContent = copied
      ? (win
        ? '✅ Prompt completo copiado al portapapeles. Pega (Ctrl+V / Pegar) en la pestaña de Gemini Pro que se acaba de abrir.'
        : '✅ Prompt copiado al portapapeles. El navegador bloqueó la ventana emergente: abre gemini.google.com/app y pega el prompt.')
      : '⚠️ No se pudo copiar automáticamente; pulsa «Ver / copiar prompt» para copiarlo manualmente.';
  }
  if (typeof mostrarToast === 'function') {
    mostrarToast(
      copied ? '📋 Prompt copiado — Pega en Gemini Pro ✔' : 'Abre Gemini Pro y copia el prompt manual',
      copied ? '#10b981' : '#f59e0b',
      3500
    );
  }
}

async function compartirExtraccionAGemini() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const ctx = recolectarContextoShotParaGemini();
  if (!ctx) return;
  const promptText = construirPromptAnalisisExtraccion(ctx);
  if (navigator.share) {
    try {
      await navigator.share({
        title: `Análisis Espresso ${ctx.shotLabel} - Oster 7200 PRO`,
        text: promptText
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  await copiarTextoSeguro(promptText);
  if (typeof mostrarToast === 'function') {
    mostrarToast('📋 Prompt copiado al portapapeles ✔', '#10b981', 3000);
  }
}

function alternarPreviewPromptGemini() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const wrap = document.getElementById('geminiPromptPreviewWrap');
  const area = document.getElementById('geminiPromptPreviewText');
  if (!wrap || !area) return;
  const opening = wrap.hidden;
  if (opening) {
    const ctx = recolectarContextoShotParaGemini();
    area.value = ctx ? construirPromptAnalisisExtraccion(ctx) : '';
  }
  wrap.hidden = !opening;
}

async function aplicarRecetaSugeridaGemini() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const ctx = recolectarContextoShotParaGemini();
  if (!ctx || !ctx.meta || !ctx.meta.geminiAnalysis || !ctx.meta.geminiAnalysis.data) return;
  const curRecipe = (typeof obtenerRecetaActualParaSabor === 'function')
    ? obtenerRecetaActualParaSabor(ctx.meta)
    : ctx.recipe;
  const suggested = ctx.meta.geminiAnalysis.data.suggested_recipe;
  const { nextRecipe, changes } = calcularCambiosSugeridosGemini(curRecipe, suggested);
  if (!nextRecipe || changes.length === 0) return;

  const syncRes = (typeof aplicarRecetaSaborEnHardware === 'function')
    ? await aplicarRecetaSaborEnHardware(nextRecipe, ctx.meta)
    : { osterOk: false, ikapeOk: false, hasBean: false };

  const targets = [syncRes.osterOk ? 'Oster (.189)' : 'perfil local (.189 offline)'];
  if (syncRes.hasBean) targets.push(syncRes.ikapeOk ? 'Bóveda IKAPE (.190)' : 'caché grano');

  const nextAnalysis = {
    ...ctx.meta.geminiAnalysis,
    appliedToHardware: true,
    beforeRecipe: curRecipe,
    appliedRecipe: nextRecipe,
    applyStatusText: `✔ Receta sugerida por Gemini aplicada en ${targets.join(' + ')}.`
  };
  const updatedMeta = guardarAnalisisGeminiEnShot(ctx.idx, ctx.meta, nextAnalysis);
  renderizarResultadoGemini(nextAnalysis, updatedMeta);
  if (typeof mostrarToast === 'function') {
    mostrarToast(`⚡ Ajustes Gemini aplicados (${changes.length}) ✔`, '#10b981', 3000);
  }
}

async function revertirRecetaSugeridaGemini() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const ctx = recolectarContextoShotParaGemini();
  const ga = ctx && ctx.meta && ctx.meta.geminiAnalysis;
  if (!ga || !ga.beforeRecipe) return;

  const syncRes = (typeof aplicarRecetaSaborEnHardware === 'function')
    ? await aplicarRecetaSaborEnHardware(ga.beforeRecipe, ctx.meta)
    : { osterOk: false };

  const nextAnalysis = {
    ...ga,
    appliedToHardware: false,
    applyStatusText: syncRes.osterOk
      ? '↩ Ajustes de Gemini revertidos en Oster (.189) y perfil.'
      : '↩ Ajustes revertidos en perfil local (Oster .189 sin red).'
  };
  const updatedMeta = guardarAnalisisGeminiEnShot(ctx.idx, ctx.meta, nextAnalysis);
  renderizarResultadoGemini(nextAnalysis, updatedMeta);
  if (typeof mostrarToast === 'function') {
    mostrarToast('↩ Ajustes de Gemini revertidos', '#94a3b8', 2500);
  }
}

(function initGeminiAnalyzerUi() {
  if (typeof document === 'undefined') return;

  document.getElementById('btnAnalyzeShotGemini')?.addEventListener('click', () => {
    const panel = document.getElementById('chartGeminiPanel');
    if (panel && !panel.hidden) {
      panel.hidden = true;
      return;
    }
    abrirPanelGeminiEnModal(false);
  });

  document.getElementById('btnCloseGeminiPanel')?.addEventListener('click', () => {
    const panel = document.getElementById('chartGeminiPanel');
    if (panel) panel.hidden = true;
  });

  document.getElementById('btnRunGeminiApi')?.addEventListener('click', ejecutarAnalisisGeminiDirecto);
  document.getElementById('btnOpenGeminiProWeb')?.addEventListener('click', abrirEnGeminiProWeb);
  document.getElementById('btnShareGeminiPro')?.addEventListener('click', compartirExtraccionAGemini);
  document.getElementById('btnToggleGeminiPrompt')?.addEventListener('click', alternarPreviewPromptGemini);
  document.getElementById('btnApplyGeminiRecipe')?.addEventListener('click', aplicarRecetaSugeridaGemini);
  document.getElementById('btnRevertGeminiRecipe')?.addEventListener('click', revertirRecetaSugeridaGemini);

  document.getElementById('btnCopyGeminiPromptOnly')?.addEventListener('click', async () => {
    const area = document.getElementById('geminiPromptPreviewText');
    const ok = await copiarTextoSeguro(area ? area.value : '');
    if (typeof mostrarToast === 'function') {
      mostrarToast(ok ? '📋 Prompt copiado ✔' : 'No se pudo copiar', ok ? '#10b981' : '#ef4444', 2500);
    }
  });

  const modelSel = document.getElementById('geminiModelSel');
  if (modelSel) {
    modelSel.innerHTML = GEMINI_MODELS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
    modelSel.value = getStoredGeminiModel();
    modelSel.addEventListener('change', (e) => {
      setStoredGeminiModel(e.target.value);
      syncGeminiConfigUi();
    });
  }

  const keyInp = document.getElementById('geminiApiKeyInp');
  const togglePassBtn = document.getElementById('btnToggleGeminiKeyVis');
  if (togglePassBtn && keyInp) {
    togglePassBtn.addEventListener('click', () => {
      const showing = (keyInp.type === 'text');
      keyInp.type = showing ? 'password' : 'text';
      togglePassBtn.setAttribute('aria-pressed', showing ? 'false' : 'true');
      togglePassBtn.textContent = showing ? '👁️ Mostrar' : '🙈 Ocultar';
    });
  }

  const configForm = document.getElementById('geminiConfigForm');
  if (configForm) {
    configForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
      const raw = keyInp ? keyInp.value.trim() : '';
      setStoredGeminiApiKey(raw);
      if (modelSel) setStoredGeminiModel(modelSel.value);
      syncGeminiConfigUi();
      const cfgDetails = document.getElementById('geminiApiConfigDetails');
      if (raw && cfgDetails) cfgDetails.open = false;
      if (typeof mostrarToast === 'function') {
        mostrarToast(raw ? '🔑 API Key guardada en este navegador ✔' : 'API Key eliminada', raw ? '#10b981' : '#94a3b8', 2600);
      }
    });
  }

  document.getElementById('btnClearGeminiKey')?.addEventListener('click', () => {
    setStoredGeminiApiKey('');
    if (keyInp) keyInp.value = '';
    syncGeminiConfigUi();
    if (typeof mostrarToast === 'function') {
      mostrarToast('API Key borrada del navegador', '#94a3b8', 2200);
    }
  });

  syncGeminiConfigUi();
})();

const GEMINI_POUROVER_SCHEMA = {
  type: 'object',
  properties: {
    verdict_title: { type: 'string' },
    score_overall: { type: 'integer' },
    diagnosis_summary: { type: 'string' },
    key_findings: { type: 'array', items: { type: 'string' } },
    recommendations: { type: 'array', items: { type: 'string' } },
    pouring_tip: { type: 'string' },
    grind_water_tip: { type: 'string' }
  },
  required: ['verdict_title', 'score_overall', 'diagnosis_summary', 'key_findings', 'recommendations', 'pouring_tip', 'grind_water_tip']
};

function construirPromptAnalisisPourOver(brew) {
  const wArr = Array.isArray(brew.weight) ? brew.weight : [];
  const fArr = Array.isArray(brew.flow) ? brew.flow : [];
  const pts = wArr.map((w, i) => `${i * 5}s:${Number(w).toFixed(1)}g(${Number(fArr[i] || 0).toFixed(1)}g/s)`).slice(0, 40).join(', ');
  const ratio = brew.dose > 0 ? (brew.finalWeight / brew.dose).toFixed(2) : '--';
  return [
    'Analiza esta sesión de café filtrado / Pour-Over en español como barista campeón de Brewers Cup:',
    `- Método/receta: ${brew.method || 'V60'}`,
    `- Grano: ${brew.bean || 'No especificado'}`,
    `- Dosis café: ${brew.dose}g · Agua objetivo: ${brew.targetWater}g · Vertido real: ${brew.finalWeight}g (Ratio real 1:${ratio})`,
    `- Tiempo total: ${brew.elapsed}s · Caudal pico: ${brew.peakFlow} g/s · Caudal promedio: ${brew.avgFlow} g/s`,
    pts ? `- Muestra curva peso/caudal: ${pts}` : '',
    'Evalúa bypass, velocidad de vertido/agitación, molienda (DF54/M40/R3/Whirly) y uniformidad de extracción.'
  ].filter(Boolean).join('\n');
}

async function analizarPourOverConGemini(histIdx) {
  if (typeof poHistoryItems === 'undefined' || !poHistoryItems[histIdx]) return;
  const brew = poHistoryItems[histIdx];
  const box = document.getElementById('poGeminiResultBox');
  const titleEl = document.getElementById('poGeminiTitle');
  const bodyEl = document.getElementById('poGeminiBody');
  if (!box || !bodyEl) return;
  box.hidden = false;
  if (titleEl) titleEl.textContent = `✨ Gemini · ${(brew.method || 'Pour-Over').toUpperCase()} (${brew.bean || 'Grano'})`;

  const renderPoRes = (res) => {
    const d = res && res.data;
    if (!d) {
      bodyEl.innerHTML = `<pre style="white-space:pre-wrap;font-family:inherit;margin:0;">${escapeHtmlSafe(res.rawText || '')}</pre>`;
      return;
    }
    const findings = Array.isArray(d.key_findings) ? d.key_findings.map((x) => `<li>${escapeHtmlSafe(x)}</li>`).join('') : '';
    const recs = Array.isArray(d.recommendations) ? d.recommendations.map((x) => `<li>${escapeHtmlSafe(x)}</li>`).join('') : '';
    bodyEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
        <b style="color:#fde68a;">${escapeHtmlSafe(d.verdict_title || 'Diagnóstico')}</b>
        <span class="gemini-score-badge">Score: ${Number(d.score_overall || 0)}/100</span>
      </div>
      <p style="margin:0 0 8px;">${escapeHtmlSafe(d.diagnosis_summary || '')}</p>
      ${findings ? `<b>🔎 Hallazgos:</b><ul style="margin:4px 0 8px 18px;">${findings}</ul>` : ''}
      ${recs ? `<b>🎯 Mejoras próximas:</b><ul style="margin:4px 0 8px 18px;">${recs}</ul>` : ''}
      <div><b>🫖 Vertido:</b> ${escapeHtmlSafe(d.pouring_tip || '')}</div>
      <div><b>⚙️ Molienda &amp; Agua:</b> ${escapeHtmlSafe(d.grind_water_tip || '')}</div>
    `;
  };

  if (brew.geminiAnalysis) {
    renderPoRes(brew.geminiAnalysis);
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  const key = getStoredGeminiApiKey();
  const promptText = construirPromptAnalisisPourOver(brew);
  if (!key) {
    const copied = await copiarTextoSeguro(promptText);
    bodyEl.innerHTML = `
      <div style="color:#fde68a;margin-bottom:6px;">⚠️ No hay Gemini API Key guardada. ${copied ? '✅ Prompt copiado al portapapeles.' : ''}</div>
      <button type="button" class="ikape-mini-btn" onclick="window.open('https://gemini.google.com/app','_blank','noopener,noreferrer')">🚀 Abrir Gemini Pro Web</button>
    `;
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  bodyEl.innerHTML = '<div style="color:#7dd3fc;">⏳ Analizando filtrado Pour-Over con Gemini...</div>';
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    const res = await solicitarAnalisisGeminiApi({
      apiKey: key,
      model: getStoredGeminiModel(),
      promptText,
      useStructured: true,
      systemInstruction: 'Eres un juez experto de Brewers Cup y extracción Pour-Over. Responde exclusivamente en español claro y técnico.',
      responseSchema: GEMINI_POUROVER_SCHEMA
    });
    brew.geminiAnalysis = res;
    if (typeof guardarHistorialPouroverLocal === 'function') guardarHistorialPouroverLocal();
    renderPoRes(res);
  } catch (err) {
    bodyEl.innerHTML = `<div style="color:#fca5a5;">⚠️ Error Gemini: ${escapeHtmlSafe((err && err.message) || 'Error')}</div>`;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    GEMINI_DEFAULT_MODEL,
    GEMINI_MODELS,
    GEMINI_INTERACTIONS_ENDPOINT,
    sanitizeGeminiModel,
    construirSerieCurvaCompacta,
    construirPromptAnalisisExtraccion,
    construirPromptAnalisisPourOver,
    extractInteractionOutputText,
    parseGeminiAnalysisPayload,
    calcularCambiosSugeridosGemini
  };
}
