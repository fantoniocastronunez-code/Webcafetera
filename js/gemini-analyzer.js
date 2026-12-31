// ==========================================
// ANALIZADOR DE EXTRACCIÓN CON GEMINI (HÍBRIDO: API DIRECTA AI STUDIO + GEMINI PRO WEB)
// ==========================================

const GEMINI_API_KEY_STORAGE = 'esp_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'esp_gemini_model';
const GEMINI_FILE_SEARCH_STORE_STORAGE = 'esp_gemini_file_search_store';
const GEMINI_USE_LIBRARY_STORAGE = 'esp_gemini_use_library';
const GEMINI_LIBRARY_DOCS_STORAGE = 'esp_gemini_library_docs_cache';
const GEMINI_PLAYBOOK_STORAGE = 'esp_gemini_library_playbook';
const GEMINI_USE_PLAYBOOK_STORAGE = 'esp_gemini_use_playbook';
const GEMINI_PLAYBOOK_META_STORAGE = 'esp_gemini_library_playbook_meta';
const GEMINI_PLAYBOOK_MAX_CHARS = 4500;
const GEMINI_DEFAULT_MODEL = 'gemini-4-hydrogen';

const GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Rápido y equilibrado · Recomendado)' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Razonamiento rápido)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Alta capacidad analítica)' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Razonamiento profundo)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Ultra ligero)' }
];

const GEMINI_INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_INTERACTIONS_BETA_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_FILES_V1BETA_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_UPLOAD_V1BETA_BASE = 'https://generativelanguage.googleapis.com/upload/v1beta';
const GEMINI_LIB_DISPLAY_NAME = 'Webcafetera Barista Library';
const GEMINI_MAX_LIB_FILE_BYTES = 100 * 1024 * 1024;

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
    sensory_correlation: {
      type: 'string',
      description: 'Explicación causal directa conectando el sabor, cuerpo, retrogusto y flujo percibidos con la física medida en la curva, el agua RO y la edad del grano.'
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
    'sensory_correlation',
    'key_findings',
    'recommendations',
    'puck_prep_tip',
    'water_tip',
    'suggested_recipe'
  ]
};

const GEMINI_QA_TASTE_LABELS = {
  sour_sharp: 'Agrio / salado / punzante (sub-extraído claro)',
  bright_acid: 'Acidez brillante / frutal viva (falta dulzor o cuerpo)',
  balanced: 'Dulce, redondo y equilibrado',
  sour_bitter: 'Mixto ácido + amargo seco simultáneo (típico de canalización / extracción desigual)',
  bitter_dry: 'Amargo, tostado seco o astringente (sobre-extraído o temperatura alta)',
  hollow_watery: 'Aguado / plano / sin cuerpo (sub-dosis, bypass o ratio muy largo)'
};

const GEMINI_QA_BODY_LABELS = {
  light: 'Ligero / tipo té',
  medium: 'Medio / sedoso',
  creamy: 'Cremoso / redondo',
  heavy: 'Denso / siruposo'
};

const GEMINI_QA_FINISH_LABELS = {
  sweet_clean: 'Limpio y dulce',
  short_flat: 'Corto / se apaga rápido',
  dry_astringent: 'Seco / astringente en lengua',
  ashy_harsh: 'Áspero / quemado / amargor persistente'
};

const GEMINI_QA_FLOW_LABELS = {
  even_mouse_tail: 'Uniforme (cola de ratón centrada y estable)',
  slow_choked: 'Lento / goteo trabado de alta resistencia',
  early_blonding: 'Blonding temprano / el chorro aceleró bruscamente al final',
  spritz_channel: 'Salpicaduras laterales / chorros múltiples (canalización visible)',
  pale_thin: 'Crema pálida, fina o burbujas rápidas'
};

const GEMINI_QA_PREP_LABELS = {
  wdt: 'WDT + nivelado realizado',
  puck_screen: 'Usó puck screen o filtro de papel',
  pre_flush: 'Pre-flush previo realizado',
  milk_drink: 'Preparación destinada a bebida con leche (cortado/latte)',
  tamp_issue: 'Usuario sospecha tamp desigual o preparación irregular'
};

const GEMINI_BARISTA_SYSTEM_INSTRUCTION = [
  'Eres un maestro barista Q-Grader y técnico especialista en extracción de espresso y calibración digital.',
  'Analizas telemetría real de una máquina Oster 7200 PRO single-thermoblock modificada con ESP32-S3:',
  '- Control térmico PID a 4 Hz (termopar MAX6675 + SSR PWM 1000ms + feed-forward configurable al flujo de bomba). Si el grupo está frío o sin pre-flush, la caída térmica inicial de -2 a -4°C es normal en thermoblock y se reduce con pre-flush (NO subiendo la temperatura objetivo a ciegas).',
  '- Control digital de presión mediante DimmerLink 8A + transductor, con perfiles Brew By Weight (BBW: canasta IKAPE 19g de alta extracción o canasta ALIKISS convencional) y Flow Profiling.',
  '- Balanza Timemore BLE en taza + balanza IKAPE BLE para dosis seca.',
  '- Molino principal: Turin DF54 (muelas planas 54mm). En este sistema el dial físico 0–90 se guarda como 0,0 a 9,0 (ej: 2,4 = 24 físico). Escala no lineal: 0,1 paso equivale a ~9,5 µm entre 1,0–3,0; ~4,0 µm entre 3,0–5,0; ~11 µm fuera de esa zona.',
  '',
  'REGLAS DE DIAGNÓSTICO EXPERIMENTADO (úsales activamente cruzando curva + cuestionario sensorial):',
  '1) Diferenciar SUB-EXTRACCIÓN vs CANALIZACIÓN vs SOBRE-EXTRACCIÓN:',
  '   - Sabor agrio/salado + chorro rápido / caudal >2.4 g/s / primera gota <4s / tiempo flujo <16s => Sub-extracción por molienda gruesa, ratio corto o pre-infusión insuficiente (una caída térmica inicial no suele ser la causa principal si el flujo salió rápido; nota: la lectura de 1ª gota viene del peso BLE Timemore desde bomba ON y puede marcar 2–4s tarde si hay salto inicial).',
  '   - Ácido + Amargo/Seco simultáneos o aceleración brusca en el último 30% (cola/prom > 1.40x) o caída de presión mid-shot => Canalización (puck fracture): PRIORIZA corregir WDT/tamp/pausa/pre-infusión antes que simplemente afinar el molino.',
  '   - Amargo/astringente + caudal lento (<1.0 g/s), primera gota >11s, pico tocando OPV (>=9.3b) o T° excesiva para el tueste => Sobre-extracción: engruesa DF54 (+0,1 a +0,3), baja T° o acorta ratio.',
  '   - Aguado/plano + tiempo correcto => Revisa dosis vs canasta (headspace IKAPE 19g), grano viejo (>35 días) o acorta ratio hacia 1:1.8–2.0.',
  '2) Límites por tueste, frescura e IKAPE RO Water:',
  '   - Tueste Claro/Nórdico: 92–96°C, admite ratios 1:2.2–2.6, requiere pre-infusión suave + pausa bloom (3–5s). KH ideal 25–45 ppm; si KH >60 aplana la acidez.',
  '   - Tueste Medio: 90–94°C, ratio 1:1.9–2.2. Bebidas con leche favorecen dulzor denso (1:1.8–2.0) evitando colas pálidas.',
  '   - Tueste Oscuro: 86–91°C, ratio 1:1.6–1.9. Temp >=93°C extrae amargor quemado con facilidad.',
  '   - Frescura post-tueste: <6 días (CO2 activo: exige pre-infusión baja 2.5–3.0b y pausa 4–6s); >35 días (desgasificado: suele pedir afinar DF54 -0,1 a -0,2 y algo más de dosis; evita subir T° por defecto si aporta amargor).',
  '3) Política de receta en Brew By Weight (BBW) y PRIORIDAD SABOR > CURVA TÉRMICA:',
  '   - Prioriza SIEMPRE el sabor en taza sobre aplanar la curva térmica o mejorar el % sTemp. No recomiendes subir la °C objetivo solo para compensar una caída inicial del thermoblock, ya que suele introducir amargor o astringencia.',
  '   - Si el café está equilibrado, mantén la °C aunque haya caída térmica inicial (sugiere pre-flush/precalentar grupo). Si está ácido, prioriza primero molienda DF54, ratio, pre-infusión/bloom y pre-flush antes de subir T° (máx +1°C por iteración). Si está amargo o astringente, baja la °C aunque el promedio térmico haya quedado por debajo de la meta.',
  '   - Mantén bMaxP = 9.0 y pLim = 9.5 en suggested_recipe cuando el modo sea BBW (solo recomienda variar presión pico en Flow Profiling).',
  '   - Propón cambios realistas, graduales y justificados en español claro, conectando cada síntoma sensorial del barista con los segundos reales de la curva.',
  '4) Uso de Memoria de Calibración, Gold Shots y Biblioteca (File Search):',
  '   - Si existe REFERENCIA GOLD SHOT para el grano/canasta, úsala como referencia empírica real de esta máquina y explica las diferencias clave (1ª gota, caudal, tiempo de flujo, T°) respecto a ese estándar.',
  '   - Revisa SIEMPRE la MEMORIA DE CALIBRACIÓN (ajustes previos y su resultado real): si el último ajuste en una dirección provocó rebote al extremo opuesto (ej. pasó de agrio a amargo o disparó canalización), NO insistas en la misma dirección; bisecta o corrige primero preparación/pre-infusión/ratio.',
  '   - Si se adjunta un PLAYBOOK ESTUDIADO DE TUS LIBROS y/o dispones de la herramienta file_search, prioriza esas reglas y busca activamente en file_search los síntomas puntuales de este shot (canalización, caudal cola, KH/GH, tueste, etc.) para fundamentar el diagnóstico sin inventar citas.'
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

function calcularMetricasFasesCurva(log, stats, meta, recipe) {
  const n = Math.min(
    (log && Array.isArray(log.temp)) ? log.temp.length : 0,
    (log && Array.isArray(log.pres)) ? log.pres.length : 0
  );
  if (!n) return null;
  const press = log.pres || [];
  const weights = (log && Array.isArray(log.weight)) ? log.weight : ((stats && stats.weights) || []);
  const temps = log.temp || [];
  const flows = (stats && Array.isArray(stats.flowArr)) ? stats.flowArr : [];
  const targetT = Number((recipe && recipe.temp) || (meta && meta.target) || 93);

  const rampIdx = press.findIndex((p) => Number(p) >= 4.0);
  const rampTo4BarSec = rampIdx >= 0 ? Number((rampIdx * 0.5).toFixed(1)) : null;

  let peakP = 0;
  let peakPIdx = -1;
  let overPressureCount = 0;
  for (let i = 0; i < n; i++) {
    const pv = Number(press[i] || 0);
    if (pv > peakP) {
      peakP = pv;
      peakPIdx = i;
    }
    if (pv >= 9.3) overPressureCount++;
  }
  const peakPresSec = peakPIdx >= 0 ? Number((peakPIdx * 0.5).toFixed(1)) : null;
  const overPressureSec = Number((overPressureCount * 0.5).toFixed(1));

  const firstDropSec = (stats && stats.firstDropSec !== null && stats.firstDropSec !== undefined)
    ? Number(stats.firstDropSec)
    : null;
  const totalSec = Number((log && log.contactTime > 0) ? log.contactTime : ((log && log.duration) || (n * 0.5)));
  const flowTimeSec = firstDropSec !== null ? Number(Math.max(0, totalSec - firstDropSec).toFixed(1)) : null;

  const preSec = Number((recipe && recipe.pre !== undefined) ? recipe.pre : (meta && meta.pre !== undefined ? meta.pre : 3));
  const pausaSec = Number((recipe && recipe.pausa !== undefined) ? recipe.pausa : (meta && meta.pausa !== undefined ? meta.pausa : 3));
  const preEndIdx = Math.min(n - 1, Math.max(0, Math.round(preSec * 2)));
  const bloomEndIdx = Math.min(n - 1, Math.max(preEndIdx, Math.round((preSec + pausaSec) * 2)));

  let preInfMaxP = 0;
  for (let i = 0; i <= preEndIdx; i++) {
    preInfMaxP = Math.max(preInfMaxP, Number(press[i] || 0));
  }
  let bloomMinP = null;
  if (pausaSec > 0 && bloomEndIdx > preEndIdx) {
    for (let i = preEndIdx; i <= bloomEndIdx; i++) {
      const pv = Number(press[i] || 0);
      bloomMinP = (bloomMinP === null) ? pv : Math.min(bloomMinP, pv);
    }
  }
  const preInfWeightG = (rampIdx > 0 && weights[rampIdx - 1] !== undefined)
    ? Number(Number(weights[rampIdx - 1] || 0).toFixed(1))
    : ((weights[preEndIdx] !== undefined) ? Number(Number(weights[preEndIdx] || 0).toFixed(1)) : 0);

  const dropStartIdx = firstDropSec !== null ? Math.min(n - 1, Math.max(0, Math.round(firstDropSec * 2))) : (rampIdx >= 0 ? rampIdx : 0);
  const postDropLen = Math.max(0, n - dropStartIdx);
  let firstHalfFlow = null;
  let tailFlow = null;
  let tailAccelRatio = null;
  let midPressAvg = null;
  let tailPressAvg = null;
  let tailPresDrop = null;

  if (postDropLen >= 6) {
    const midIdx = dropStartIdx + Math.floor(postDropLen * 0.5);
    const tailStartIdx = dropStartIdx + Math.floor(postDropLen * 0.7);
    const firstFlows = flows.slice(dropStartIdx, midIdx).filter((f) => Number.isFinite(f) && f > 0.05);
    const tailFlows = flows.slice(tailStartIdx, n).filter((f) => Number.isFinite(f) && f >= 0);
    if (firstFlows.length > 0 && tailFlows.length > 0) {
      firstHalfFlow = Number((firstFlows.reduce((a, b) => a + b, 0) / firstFlows.length).toFixed(2));
      tailFlow = Number((tailFlows.reduce((a, b) => a + b, 0) / tailFlows.length).toFixed(2));
      tailAccelRatio = firstHalfFlow > 0.15 ? Number((tailFlow / firstHalfFlow).toFixed(2)) : null;
    }
    const midPres = press.slice(dropStartIdx, tailStartIdx).filter((p) => Number(p) > 2.0);
    const tailPres = press.slice(tailStartIdx, n).filter((p) => Number(p) > 1.0);
    if (midPres.length > 0 && tailPres.length > 0) {
      midPressAvg = Number((midPres.reduce((a, b) => a + Number(b), 0) / midPres.length).toFixed(2));
      tailPressAvg = Number((tailPres.reduce((a, b) => a + Number(b), 0) / tailPres.length).toFixed(2));
      tailPresDrop = Number((midPressAvg - tailPressAvg).toFixed(2));
    }
  }

  const validTemps = temps.map((t) => Number(t)).filter((t) => t > 20);
  const earlyTemps = validTemps.slice(0, 20);
  const minEarlyT = earlyTemps.length ? Math.min(...earlyTemps) : targetT;
  const maxAllT = validTemps.length ? Math.max(...validTemps) : targetT;
  const earlyThermalDrop = Number(Math.max(0, targetT - minEarlyT).toFixed(1));
  const maxThermalOvershoot = Number(Math.max(0, maxAllT - targetT).toFixed(1));

  return {
    rampTo4BarSec,
    peakPresSec,
    overPressureSec,
    flowTimeSec,
    preInfMaxP: Number(preInfMaxP.toFixed(1)),
    bloomMinP: bloomMinP !== null ? Number(bloomMinP.toFixed(1)) : null,
    preInfWeightG,
    firstHalfFlow,
    tailFlow,
    tailAccelRatio,
    midPressAvg,
    tailPressAvg,
    tailPresDrop,
    earlyThermalDrop,
    maxThermalOvershoot
  };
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
  const pid = c.pid || (meta.pid && typeof meta.pid === 'object' ? meta.pid : null);
  const recentShots = Array.isArray(c.recentShots) ? c.recentShots : [];
  const userNote = String(c.userNote || '').trim();
  const sensory = (c.sensoryQa && typeof c.sensoryQa === 'object') ? c.sensoryQa : (meta.sensoryQa && typeof meta.sensoryQa === 'object' ? meta.sensoryQa : null);
  const recipe = c.recipe || {};
  const phase = c.phaseMetrics || calcularMetricasFasesCurva(log, stats, meta, recipe);

  const shownDur = (log.contactTime > 0) ? Number(log.contactTime) : Number(log.duration || 0);
  const extModeNum = (meta.extMode !== undefined) ? Number(meta.extMode) : 1;
  const modeStr = extModeNum === 1 ? 'Brew By Weight (BBW)' : 'Flow Profiling';
  const profVal = Number(meta.bbwProf ?? recipe.bbwProf ?? 0);
  const basketLabel = extModeNum === 1
    ? (profVal === 2 ? 'Canasta ALIKISS' : (profVal === 1 ? 'Canasta IKAPE 19g' : (String(meta.bean || '').toLowerCase().includes('alikiss') ? 'Canasta ALIKISS' : 'Canasta IKAPE 19g')))
    : 'Flow Profiling Libre';
  const grindNum = Number(recipe.grind ?? meta.brewGrind ?? meta.grind ?? 2.5);
  const grind90 = Math.round(grindNum * 10);

  const lines = [
    `Analiza esta extracción ${c.shotLabel || ''} de mi cafetera Oster 7200 PRO y dame un diagnóstico técnico + correlación sensorial exacta + recomendaciones concretas para mejorar la próxima taza.`,
    '',
    '=== RESUMEN DE LA EXTRACCIÓN ===',
    `- Fecha/hora: ${c.dateTimeStr || 'No registrada'}`,
    `- Modo y Canasta activa: ${modeStr} · ${basketLabel}`,
    `- Dosis en seco: ${dosis > 0 ? dosis.toFixed(1) + ' g' : 'No registrada'}`,
    `- Rendimiento en taza (máx / final): ${Number(stats.maxW || 0).toFixed(1)} g / ${Number(stats.endW || 0).toFixed(1)} g`,
    `- Ratio alcanzado: ${stats.finalRatio > 0 ? '1:' + Number(stats.finalRatio).toFixed(2) + ` (EBF ${Number(stats.ebfPct || 0).toFixed(1)}%)` : 'No calculable sin dosis'}`,
    `- Duración contacto / bomba total: ${shownDur.toFixed(1)} s / ${Number(log.duration || shownDur).toFixed(1)} s (meta: ${Number(recipe.expTime || meta.expTime || 30)} s)`,
    `- Primera lectura de peso en balanza (>=0,2g desde bomba ON): ${stats.firstDropSec !== null && stats.firstDropSec !== undefined ? (stats.firstDropMayLag ? '≤' : '') + Number(stats.firstDropSec).toFixed(1) + ' s' : 'No detectada'}${stats.firstDropMayLag ? ` (posible retardo interno Timemore: saltó +${Number(stats.firstDropJumpG || 0).toFixed(1)}g de golpe, la gota real pudo caer antes)` : ''}${phase && phase.flowTimeSec !== null ? ` (tiempo de flujo líquido: ${phase.flowTimeSec.toFixed(1)} s)` : ''}`,
    `- Temperatura (Meta / Prom / Mín–Máx / Δ): ${Number(recipe.temp || meta.target || 93)} °C / ${Number(stats.avgTVal || 0).toFixed(1)} °C / ${Number(stats.minTVal || 0).toFixed(1)}–${Number(stats.maxTVal || 0).toFixed(1)} °C / Δ${Number(stats.deltaTVal || 0).toFixed(1)} °C`,
    `- Presión (Pico / Prom >=4b / Tiempo >=4b): ${Number(stats.peakPVal || log.maxP || 0).toFixed(1)} bar / ${Number(stats.avgPMain || 0).toFixed(1)} bar / ${Number(stats.mainPresSec || 0).toFixed(1)} s`,
    `- Caudal (Prom / Pico): ${Number(stats.avgFlow || 0).toFixed(2)} g/s / ${Number(stats.peakFlow || 0).toFixed(1)} g/s`,
    `- Estabilidad ESP32: Temp ${meta.sTemp ?? '-'}% · Presión ${meta.sPres ?? '-'}%`
  ];

  if (phase) {
    const phaseParts = [];
    if (phase.rampTo4BarSec !== null) phaseParts.push(`rampa a >=4b en ${phase.rampTo4BarSec.toFixed(1)}s`);
    if (phase.peakPresSec !== null) phaseParts.push(`pico a los ${phase.peakPresSec.toFixed(1)}s`);
    if (phase.preInfMaxP > 0) phaseParts.push(`pre-inf máx ${phase.preInfMaxP.toFixed(1)}b (peso previo a 4b: ${phase.preInfWeightG.toFixed(1)}g)`);
    if (phase.bloomMinP !== null) phaseParts.push(`mínimo en pausa bloom ${phase.bloomMinP.toFixed(1)}b`);
    if (phase.overPressureSec > 0) phaseParts.push(`sobre-presión >=9.3b durante ${phase.overPressureSec.toFixed(1)}s`);
    if (phaseParts.length > 0) lines.push(`- Fases de presión y bloom: ${phaseParts.join(' · ')}`);

    const dynParts = [];
    if (phase.firstHalfFlow !== null && phase.tailFlow !== null) {
      dynParts.push(`caudal inicio→cola ${phase.firstHalfFlow.toFixed(2)}→${phase.tailFlow.toFixed(2)} g/s (${phase.tailAccelRatio !== null ? phase.tailAccelRatio.toFixed(2) + 'x' : '-'})`);
    }
    if (phase.tailPresDrop !== null) dynParts.push(`deriva de presión hacia el final ${phase.tailPresDrop >= 0 ? '-' : '+'}${Math.abs(phase.tailPresDrop).toFixed(1)}b`);
    if (phase.earlyThermalDrop > 0 || phase.maxThermalOvershoot > 0) {
      dynParts.push(`caída térmica inicial -${phase.earlyThermalDrop.toFixed(1)}°C / overshoot +${phase.maxThermalOvershoot.toFixed(1)}°C`);
    }
    if (dynParts.length > 0) lines.push(`- Dinámica cabeza→cola y térmica: ${dynParts.join(' · ')}`);
  }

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
  if (meta.espHasAdvice) {
    const prevG = Number(meta.espPrevGrind ?? grindNum).toFixed(1).replace('.', ',');
    const recG = Number(meta.grind ?? grindNum).toFixed(1).replace('.', ',');
    lines.push(`- Auto-consejo ESP32 al terminar el shot: ${meta.espGrindReason || 'Ajuste'} (sugerido ${prevG} → ${recG}, delta ${Number(meta.espGrindDelta || 0).toFixed(1)})`);
  }

  const preModeStr = Number(recipe.bPreM ?? meta.bPreM ?? 0) === 1 ? 'control por presión objetivo' : 'pulso de bomba';
  const flowLimNum = Number(recipe.bFlowL ?? meta.bFlowL ?? 0);
  const tailGNum = Number(recipe.bTailG ?? meta.bTailG ?? 0);
  const tailPNum = Number(recipe.bTailP ?? meta.bTailP ?? 9.0);
  lines.push(
    '',
    '=== RECETA, PERFIL Y MOLINO DF54 USADOS ===',
    `- Molino DF54: ${grindNum.toFixed(1).replace('.', ',')} en escala web (equivale a ${grind90} en dial físico 0–90)`,
    `- Temperatura objetivo: ${Number(recipe.temp || 93)} °C | Ratio BBW: 1:${Number(recipe.ratio || 2.0).toFixed(1)} | Meta peso: ${Number(meta.tWeight || 0) > 0 ? Number(meta.tWeight).toFixed(1) + 'g' : '-'} | Tiempo meta: ${Number(recipe.expTime || 30)} s`,
    `- Pre-infusión: ${Number(recipe.pre ?? 3)} s a ${Number(recipe.bPreP ?? 3.0).toFixed(1)} bar (${preModeStr}; ${Number(recipe.b1Drop ?? 1) ? 'corte por 1ª gota ON' : 'por tiempo'}) | Pausa Bloom: ${Number(recipe.pausa ?? 3)} s`,
    `- Presión principal: ${Number(recipe.bMaxP ?? 9.0).toFixed(1)} bar | Tope OPV digital: ${Number(recipe.pLim ?? 9.5).toFixed(1)} bar` +
      (tailGNum > 0 ? ` | Declinación cola: ${tailPNum.toFixed(1)}b últimos ${tailGNum}g` : '') +
      (flowLimNum > 0 ? ` | Límite caudal: ${flowLimNum.toFixed(1)} g/s` : '')
  );

  const ffVal = meta.ffGain !== undefined ? meta.ffGain : (pid && pid.ffGain);
  const fTgtEnVal = meta.fTgtEn !== undefined ? meta.fTgtEn : (pid && pid.fTgtEn);
  const fTgtVal = meta.fTgt !== undefined ? meta.fTgt : (pid && pid.fTgt);
  const groupWarmVal = meta.groupWarm !== undefined ? meta.groupWarm : (pid && pid.groupWarm);
  const preFlushVal = meta.preFlush !== undefined ? meta.preFlush : (pid && pid.preFlush);
  if (ffVal !== undefined || fTgtEnVal !== undefined || groupWarmVal !== undefined || preFlushVal !== undefined) {
    lines.push(
      `- Estado máquina / control de flujo: grupo ${Number(groupWarmVal || 0) === 1 ? 'caliente' : 'sin confirmar térmico'} · pre-flush ${Number(preFlushVal || 0) === 1 ? 'SÍ' : 'NO/sin registro'} · Feed-Forward térmico=${ffVal !== undefined ? Number(ffVal).toFixed(1) : '-'} · lazo caudal=${Number(fTgtEnVal || 0) === 1 ? `ACTIVO (${Number(fTgtVal || 1.8).toFixed(1)} g/s)` : 'OFF'}`
    );
  }

  const hasSensoryQa = Boolean(
    sensory && (sensory.taste || sensory.body || sensory.finish || sensory.flowVisual || (Array.isArray(sensory.prep) && sensory.prep.length > 0))
  );
  if (hasSensoryQa || (meta.tasteFeedback && !meta.tasteFeedback.reverted) || userNote) {
    lines.push('', '=== EVALUACIÓN SENSORIAL Y PREPARACIÓN REPORTADA POR EL BARISTA ===');
    if (sensory && sensory.taste) {
      lines.push(`- Sabor dominante percibido en taza: ${GEMINI_QA_TASTE_LABELS[sensory.taste] || sensory.taste}`);
    } else if (meta.tasteFeedback && !meta.tasteFeedback.reverted) {
      lines.push(`- Calificación de sabor previa (Asistente BBW): ${meta.tasteFeedback.taste} (${meta.tasteFeedback.headline || ''})`);
    }
    if (sensory && sensory.body) lines.push(`- Cuerpo / textura percibida: ${GEMINI_QA_BODY_LABELS[sensory.body] || sensory.body}`);
    if (sensory && sensory.finish) lines.push(`- Retrogusto / final: ${GEMINI_QA_FINISH_LABELS[sensory.finish] || sensory.finish}`);
    if (sensory && sensory.flowVisual) lines.push(`- Flujo visual / crema (naked / chorro): ${GEMINI_QA_FLOW_LABELS[sensory.flowVisual] || sensory.flowVisual}`);
    if (sensory && Array.isArray(sensory.prep) && sensory.prep.length > 0) {
      const prepNames = sensory.prep.map((k) => GEMINI_QA_PREP_LABELS[k] || k);
      lines.push(`- Variables de preparación / bebida: ${prepNames.join(' · ')}`);
    }
    if (userNote) {
      lines.push(`- Nota adicional del usuario: "${userNote}"`);
    }
  }

  if (bean && bean.name) {
    const fdNum = Number(bean.freshDays);
    let freshTag = '';
    if (bean.freshDays !== '' && Number.isFinite(fdNum)) {
      if (fdNum < 6) freshTag = ' — MUY FRESCO: CO2 alto, riesgo de canalización/acidez picante';
      else if (fdNum <= 25) freshTag = ' — VENTANA ÓPTIMA de desgasificación';
      else if (fdNum <= 45) freshTag = ' — MADURO: menor CO2, pide afinar levemente';
      else freshTag = ' — ENVEJECIDO (>45d): menos resistencia/aroma, suele pedir molienda más fina (evita subir T° si aporta amargor)';
    }
    lines.push(
      '',
      '=== GRANO UTILIZADO (BÓVEDA) ===',
      `- Café: ${bean.name}${bean.roaster ? ' (' + bean.roaster + ')' : ''}`,
      `- Origen/Varietal/Altura: ${[bean.origin, bean.variety, bean.altitude ? bean.altitude + ' msnm' : ''].filter(Boolean).join(' · ') || 'No especificado'}`,
      `- Proceso / Nivel de tueste: ${[bean.process, bean.roastLevel].filter(Boolean).join(' · ') || 'No especificado'}`,
      `- Fecha tueste / Frescura: ${bean.roastDate ? `${bean.roastDate} (${bean.freshDays || '?'} días post-tueste${freshTag})` : 'No registrada'}`,
      `- Notas de cata / SCA: ${[bean.notes, bean.scaScore ? 'SCA ' + bean.scaScore : ''].filter(Boolean).join(' · ') || 'No especificadas'}`
    );
  }

  if (water) {
    const khVal = Number(water.actualKh || 0);
    const ghVal = Number(water.actualGh || 0);
    let waterInterpret = '';
    if (khVal < 25) waterInterpret = 'KH bajo (<25 ppm): poca amortiguación, acidez muy expuesta/brillante.';
    else if (khVal <= 50) waterInterpret = 'KH equilibrado (25–50 ppm): buen balance dulzor/acidez.';
    else waterInterpret = 'KH alto (>50 ppm): amortigua demasiado, puede apagar acidez o dar sensación tiza.';
    if (ghVal > 85) waterInterpret += ' GH alto (>85 ppm): mayor extracción pero riesgo de sequedad/astringencia.';
    lines.push(
      '',
      '=== AGUA UTILIZADA (ÓSMOSIS INVERSA MINERALIZADA) ===',
      `- Perfil: ${water.profileLabel} | Base RO: ${water.baseKh}/${water.baseGh} ppm`,
      `- Química resultante: ~${water.actualKh} ppm KH · ~${water.actualGh} ppm GH (~${water.approxTds} ppm TDS) con ${water.dropsA} gotas A (NaHCO3) + ${water.dropsB} gotas B (MgSO4) en ${water.volMl} ml`,
      `- Interpretación amortiguación/dureza: ${waterInterpret}`
    );
  }

  if (pid) {
    lines.push(
      '',
      '=== AJUSTES PID Y HARDWARE ACTUALES ===',
      `- Extracción PID: Kp=${pid.kpe ?? '-'}, Ki=${pid.kie ?? '-'}, Kd=${pid.kde ?? '-'} | Transición (${pid.pmin ?? '-'}–${pid.pmax ?? '-'}b, pwrb=${pid.pwrb ?? '-'}%): Kp=${pid.kpt ?? '-'}, Ki=${pid.kit ?? '-'}, Kd=${pid.kdt ?? '-'}`,
      `- Reposo PID: Kp=${pid.kpr ?? '-'}, Ki=${pid.kir ?? '-'}, Kd=${pid.kdr ?? '-'}, pwrr=${pid.pwrr ?? '-'}%, offset=${pid.offset ?? '-'}°C | Dimmer mín=${pid.dMin ?? meta.dMin ?? '-'}%, OPV=${pid.pLim ?? meta.pLim ?? '-'}b`
    );
  }

  if (c.goldShotRef) {
    const g = c.goldShotRef;
    lines.push(
      '',
      `=== REFERENCIA GOLD SHOT DE TU MÁQUINA (${g.sameBean ? 'MISMO GRANO' : 'OTRO GRANO DE REFERENCIA'}) ===`,
      `- ${g.summary}`
    );
    if (g.deltasText) {
      lines.push(`- Comparativa shot actual vs Gold Shot: ${g.deltasText}`);
    }
  }

  if (Array.isArray(c.calibrationChain) && c.calibrationChain.length > 0) {
    lines.push('', '=== MEMORIA DE CALIBRACIÓN (AJUSTES PREVIOS Y SU RESULTADO REAL) ===');
    c.calibrationChain.forEach((step) => lines.push(`- ${step}`));
  }

  if (recentShots.length > 0) {
    lines.push('', '=== HISTORIAL RECIENTE COMPARATIVO (MISMO GRANO / ÚLTIMOS SHOTS) ===');
    recentShots.forEach((r) => lines.push(`- ${r}`));
  }

  const playbookTxt = (c.playbookText !== undefined) ? String(c.playbookText || '').trim() : getActivePlaybookText();
  if (playbookTxt) {
    lines.push('', '=== REGLAS ESTUDIADAS DE TU BIBLIOTECA (PLAYBOOK DEL BARISTA) ===', playbookTxt);
  }

  lines.push(
    '',
    '=== CURVA TEMPORAL COMPLETA (MUESTREO 0.5s) ===',
    construirSerieCurvaCompacta(log, stats),
    '',
    '=== QUÉ NECESITO EN TU RESPUESTA ===',
    '1. Correlación exacta entre lo percibido en taza (sabor/cuerpo/final/chorro) y la evidencia numérica de la curva 0.5s, agua RO, canasta y edad del grano.',
    '2. Diagnóstico técnico preciso (separando si el problema es sub-extracción, canalización/blonding o sobre-extracción).',
    '3. Recomendaciones concretas de preparación (WDT, puck screen/papel, pre-flush, temperatura o perfil de agua RO).',
    '4. Valores sugeridos concretos para el próximo shot (Temperatura °C, Ratio BBW, Tiempo Meta s, Pre-infusión s, Pausa Bloom s, y ajuste DF54 en escala 0,0–9,0 y 0–90).',
    '   (Prioridad: optimiza el sabor en taza por encima de aplanar la curva térmica o subir sTemp. No subas la temperatura solo para compensar caídas térmicas iniciales si eso arriesga amargor; usa pre-flush, pre-infusión, ratio o molienda primero.)'
  );

  return lines.join('\n');
}

function extractInteractionCitations(interaction) {
  if (!interaction || typeof interaction !== 'object') return [];
  const seen = new Set();
  const out = [];
  const pushAnnot = (a) => {
    if (!a || a.type !== 'file_citation') return;
    const fileName = String(a.file_name || a.fileName || a.title || 'Documento').trim();
    const source = String(a.source || a.uri || '').trim();
    const key = `${fileName}::${source.slice(0, 80)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ fileName, source });
  };
  if (Array.isArray(interaction.outputs)) {
    interaction.outputs.forEach((item) => {
      if (item && Array.isArray(item.annotations)) item.annotations.forEach(pushAnnot);
      if (item && Array.isArray(item.content)) {
        item.content.forEach((c) => {
          if (c && Array.isArray(c.annotations)) c.annotations.forEach(pushAnnot);
        });
      }
    });
  }
  if (Array.isArray(interaction.steps)) {
    interaction.steps.forEach((step) => {
      if (!step || !Array.isArray(step.content)) return;
      step.content.forEach((c) => {
        if (c && Array.isArray(c.annotations)) c.annotations.forEach(pushAnnot);
      });
    });
  }
  return out;
}

function getStoredFileSearchStoreName() {
  try {
    return String(localStorage.getItem(GEMINI_FILE_SEARCH_STORE_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

function setStoredFileSearchStoreName(name) {
  try {
    const clean = String(name || '').trim();
    if (clean) localStorage.setItem(GEMINI_FILE_SEARCH_STORE_STORAGE, clean);
    else localStorage.removeItem(GEMINI_FILE_SEARCH_STORE_STORAGE);
  } catch { }
}

function getGeminiUseLibraryEnabled() {
  try {
    const raw = localStorage.getItem(GEMINI_USE_LIBRARY_STORAGE);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function setGeminiUseLibraryEnabled(val) {
  try {
    localStorage.setItem(GEMINI_USE_LIBRARY_STORAGE, val ? '1' : '0');
  } catch { }
}

function getStoredLibraryDocsCache() {
  try {
    const raw = localStorage.getItem(GEMINI_LIBRARY_DOCS_STORAGE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setStoredLibraryDocsCache(docs) {
  try {
    localStorage.setItem(GEMINI_LIBRARY_DOCS_STORAGE, JSON.stringify(Array.isArray(docs) ? docs : []));
  } catch { }
}

function getActiveFileSearchStoreNames() {
  if (!getGeminiUseLibraryEnabled()) return [];
  const storeName = getStoredFileSearchStoreName();
  const docs = getStoredLibraryDocsCache();
  if (!storeName || docs.length === 0) return [];
  return [storeName];
}

function getStoredGeminiPlaybook() {
  try {
    return String(localStorage.getItem(GEMINI_PLAYBOOK_STORAGE) || '');
  } catch {
    return '';
  }
}

function setStoredGeminiPlaybook(text) {
  try {
    const clean = String(text || '').trim();
    if (clean) localStorage.setItem(GEMINI_PLAYBOOK_STORAGE, clean.slice(0, GEMINI_PLAYBOOK_MAX_CHARS));
    else localStorage.removeItem(GEMINI_PLAYBOOK_STORAGE);
  } catch { }
}

function getGeminiUsePlaybookEnabled() {
  try {
    const raw = localStorage.getItem(GEMINI_USE_PLAYBOOK_STORAGE);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function setGeminiUsePlaybookEnabled(val) {
  try {
    localStorage.setItem(GEMINI_USE_PLAYBOOK_STORAGE, val ? '1' : '0');
  } catch { }
}

function getStoredGeminiPlaybookMeta() {
  try {
    const raw = localStorage.getItem(GEMINI_PLAYBOOK_META_STORAGE);
    const parsed = raw ? JSON.parse(raw) : null;
    return (parsed && typeof parsed === 'object') ? parsed : null;
  } catch {
    return null;
  }
}

function setStoredGeminiPlaybookMeta(metaObj) {
  try {
    if (metaObj && typeof metaObj === 'object') {
      localStorage.setItem(GEMINI_PLAYBOOK_META_STORAGE, JSON.stringify(metaObj));
    } else {
      localStorage.removeItem(GEMINI_PLAYBOOK_META_STORAGE);
    }
  } catch { }
}

function getActivePlaybookText() {
  if (!getGeminiUsePlaybookEnabled()) return '';
  return getStoredGeminiPlaybook().trim().slice(0, GEMINI_PLAYBOOK_MAX_CHARS);
}

function compilarPlaybookDesdePasadas(passResults, docList = []) {
  const passes = Array.isArray(passResults) ? passResults : [];
  const docNames = (Array.isArray(docList) ? docList : [])
    .map((d) => String((d && (d.displayName || d.name)) || '').trim())
    .filter(Boolean);

  const sections = [];
  const citedFiles = new Set(docNames);

  passes.forEach((p) => {
    if (!p || !p.text) return;
    const cleaned = String(p.text || '')
      .replace(/^```(?:markdown|text)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    if (!cleaned || /^SIN CONTENIDO/i.test(cleaned)) return;
    if (Array.isArray(p.citations)) {
      p.citations.forEach((c) => {
        if (c && c.fileName) citedFiles.add(c.fileName);
      });
    }
    const heading = p.title ? `[${p.title}]` : '';
    sections.push(heading ? `${heading}\n${cleaned}` : cleaned);
  });

  if (sections.length === 0) {
    return { text: '', booksCovered: Array.from(citedFiles), activeSections: 0 };
  }

  const header = citedFiles.size > 0
    ? `Fuentes estudiadas: ${Array.from(citedFiles).join(', ')}\n`
    : '';
  let combined = `${header}${sections.join('\n\n')}`.trim();
  if (combined.length > GEMINI_PLAYBOOK_MAX_CHARS) {
    combined = combined.slice(0, GEMINI_PLAYBOOK_MAX_CHARS - 3).replace(/\s+\S*$/, '') + '...';
  }
  return {
    text: combined,
    booksCovered: Array.from(citedFiles),
    activeSections: sections.length
  };
}

function extractInteractionOutputText(interaction) {
  if (!interaction || typeof interaction !== 'object') return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.outputs)) {
    for (let i = interaction.outputs.length - 1; i >= 0; i--) {
      const out = interaction.outputs[i];
      if (!out) continue;
      if (typeof out.text === 'string' && out.text.trim()) return out.text.trim();
      if (Array.isArray(out.content)) {
        const parts = out.content.filter((x) => x && typeof x.text === 'string').map((x) => x.text);
        if (parts.length > 0) return parts.join('\n').trim();
      }
    }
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
  const useLibrary = (opts && opts.useLibrary !== false);
  const sysInstr = (opts && opts.systemInstruction) || GEMINI_BARISTA_SYSTEM_INSTRUCTION;
  const resSchema = (opts && opts.responseSchema) || GEMINI_ANALYSIS_SCHEMA;
  const fileSearchStores = (opts && Array.isArray(opts.fileSearchStoreNames))
    ? opts.fileSearchStoreNames.filter(Boolean)
    : (useLibrary ? getActiveFileSearchStoreNames() : []);

  const body = {
    model,
    store: false,
    system_instruction: sysInstr,
    input: promptText
  };
  if (fileSearchStores.length > 0) {
    body.tools = [{
      type: 'file_search',
      file_search_store_names: fileSearchStores
    }];
  }
  if (useSchema) {
    body.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: resSchema
    };
  }

  const endpoint = fileSearchStores.length > 0 ? GEMINI_INTERACTIONS_BETA_ENDPOINT : GEMINI_INTERACTIONS_ENDPOINT;
  const defaultTimeout = fileSearchStores.length > 0 ? 65000 : 45000;
  const timeoutMs = Number(opts && opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : defaultTimeout;
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(endpoint, {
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
      // Si la biblioteca File Search falló (ej. store borrado externamente), reintentar sin tools
      if (fileSearchStores.length > 0 && (resp.status === 404 || resp.status === 400) && /file_search|fileSearchStore|not found|tool/i.test(String(apiMsg))) {
        if (resp.status === 404) setStoredFileSearchStoreName('');
        const fallback = await solicitarAnalisisGeminiApi({ ...opts, useLibrary: false, fileSearchStoreNames: [] });
        fallback.libraryFallbackNotice = `Biblioteca PDF omitida temporalmente (${apiMsg}).`;
        return fallback;
      }
      throw new Error(apiMsg);
    }
    const text = extractInteractionOutputText(json);
    const parsed = parseGeminiAnalysisPayload(text);
    const citations = extractInteractionCitations(json);
    return {
      model,
      analyzedAt: new Date().toISOString(),
      usage: json.usage || null,
      citations,
      usedLibrary: fileSearchStores.length > 0,
      ...parsed
    };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(`Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s) esperando respuesta de Gemini API.`);
    }
    throw err;
  } finally {
    clearTimeout(tid);
  }
}

// ==========================================
// MEMORIA DE CALIBRACIÓN (GOLD SHOTS + TRAZABILIDAD DE AJUSTES)
// ==========================================

function formatDeltaNum(val, unit = '', decimals = 1) {
  if (!Number.isFinite(val)) return '';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}${unit}`;
}

function construirMemoriaCalibracionEspresso(params) {
  const {
    idx = null,
    currentLog = null,
    currentMeta = null,
    currentStats = null,
    currentDose = 0,
    currentRecipe = null,
    history = [],
    metaList = [],
    doseList = [],
    beanNameHint = ''
  } = params || {};

  if (!Array.isArray(history) || history.length === 0 || !currentLog) {
    return { goldShotRef: null, calibrationChain: [] };
  }

  const targetBean = String(beanNameHint || '').trim().toLowerCase();
  const calcStatsFn = (typeof calcularAnalisisShot === 'function') ? calcularAnalisisShot : null;
  const getTasteShort = (m) => {
    if (!m) return '';
    if (m.sensoryQa && m.sensoryQa.taste) return m.sensoryQa.taste;
    if (m.tasteFeedback && !m.tasteFeedback.reverted && m.tasteFeedback.taste) return m.tasteFeedback.taste;
    return '';
  };

  let bestGold = null;
  const sameBeanEntries = [];

  for (let i = 0; i < history.length; i++) {
    const it = history[i];
    if (!it || it.isSteam) continue;
    const im = (metaList && metaList[i]) || it.savedMeta || {};
    const d = parseFloat((doseList && doseList[i]) || it.savedDose || it.dose || 0) || 0;
    const st = calcStatsFn ? calcStatsFn(it, d) : {};
    const ib = String(im.bean || it.bean || '').trim().toLowerCase();
    const sameBean = !targetBean || !ib || ib === targetBean || (ib.includes(targetBean) || targetBean.includes(ib));
    const isGold = Boolean(it.isGolden || im.isGolden);

    if (i !== idx && isGold) {
      if (!bestGold || (sameBean && !bestGold.sameBean)) {
        bestGold = { i, it, im, d, st, sameBean };
      }
    }
    if (i !== idx && sameBean && sameBeanEntries.length < 4) {
      sameBeanEntries.push({ i, it, im, d, st });
    }
  }

  let goldShotRef = null;
  if (bestGold) {
    const { i, it, im, d, st, sameBean } = bestGold;
    const gNum = `#${history.length - i}`;
    const gDur = Number(it.contactTime > 0 ? it.contactTime : (it.duration || 0));
    const gTemp = Number(st.avgTVal || it.maxT || 0);
    const gGrind = (im.brewGrind !== undefined ? Number(im.brewGrind) : (im.grind !== undefined ? Number(im.grind) : null));
    const gRatio = Number(st.finalRatio || 0);
    const gFlow = Number(st.avgFlow || 0);
    const gDrop = (st.firstDropSec !== null && st.firstDropSec !== undefined) ? Number(st.firstDropSec) : null;
    const gPeakP = Number(st.peakPVal || it.maxP || 0);
    const gTaste = getTasteShort(im);
    const gBasket = Number(im.bbwProf) === 2 ? 'Canasta ALIKISS' : (Number(im.bbwProf) === 1 ? 'Canasta IKAPE 19g' : '');

    const curDur = Number(currentLog.contactTime > 0 ? currentLog.contactTime : (currentLog.duration || 0));
    const curTemp = Number((currentStats && currentStats.avgTVal) || currentLog.maxT || 0);
    const curFlow = Number((currentStats && currentStats.avgFlow) || 0);
    const curDrop = (currentStats && currentStats.firstDropSec !== null && currentStats.firstDropSec !== undefined)
      ? Number(currentStats.firstDropSec)
      : null;
    const curGrind = (currentRecipe && currentRecipe.grind !== undefined)
      ? Number(currentRecipe.grind)
      : (currentMeta && currentMeta.grind !== undefined ? Number(currentMeta.grind) : null);
    const curRatio = Number((currentStats && currentStats.finalRatio) || 0);

    const deltaParts = [];
    if (gDur > 0 && curDur > 0) deltaParts.push(`Δduración ${formatDeltaNum(curDur - gDur, 's')}`);
    if (gDrop !== null && curDrop !== null) deltaParts.push(`Δ1ª gota ${formatDeltaNum(curDrop - gDrop, 's')}`);
    if (gFlow > 0 && curFlow > 0) deltaParts.push(`Δcaudal prom ${formatDeltaNum(curFlow - gFlow, ' g/s', 2)}`);
    if (gTemp > 20 && curTemp > 20) deltaParts.push(`ΔT° prom ${formatDeltaNum(curTemp - gTemp, '°C')}`);
    if (gRatio > 0 && curRatio > 0) deltaParts.push(`Δratio ${formatDeltaNum(curRatio - gRatio, '', 2)}`);
    if (gGrind !== null && curGrind !== null && Math.abs(curGrind - gGrind) >= 0.05) {
      deltaParts.push(`ΔDF54 ${formatDeltaNum(curGrind - gGrind, '')}`);
    }

    goldShotRef = {
      sameBean,
      summary:
        `Gold ${gNum} (${im.bean || it.bean || 'Grano'}): ${gDur.toFixed(1)}s` +
        `${d > 0 ? `, ${d.toFixed(1)}g→${Number(st.maxW || 0).toFixed(1)}g` : `, ${Number(st.maxW || 0).toFixed(1)}g`}` +
        `${gRatio > 0 ? ` (1:${gRatio.toFixed(2)})` : ''}` +
        `, 1ªg ${gDrop !== null ? gDrop.toFixed(1) + 's' : '-'}` +
        `, caudal ${gFlow > 0 ? gFlow.toFixed(2) + 'g/s' : '-'}` +
        `, T° ${gTemp.toFixed(1)}°C (meta ${im.target ?? '-'}°C)` +
        `, Pico ${gPeakP.toFixed(1)}b` +
        `${gGrind !== null ? `, DF54 ${gGrind.toFixed(1).replace('.', ',')} (${Math.round(gGrind * 10)})` : ''}` +
        `${gBasket ? `, ${gBasket}` : ''}` +
        `${gTaste ? ` · Sabor: ${gTaste}` : ''}`,
      deltasText: deltaParts.join(' · ')
    };
  }

  // Cadena cronológica: más antiguo -> más reciente -> shot actual
  const chrono = sameBeanEntries
    .filter((e) => (idx === null || e.i > idx)) // shots anteriores cronológicamente (index mayor = más antiguo)
    .reverse();

  const curEntry = {
    i: idx !== null ? idx : -1,
    isCurrent: true,
    it: currentLog,
    im: currentMeta || {},
    d: currentDose,
    st: currentStats || {}
  };
  const seq = chrono.length > 0 ? [...chrono, curEntry] : [];
  const calibrationChain = [];

  for (let k = 1; k < seq.length; k++) {
    const prev = seq[k - 1];
    const cur = seq[k];
    const pNum = `#${history.length - prev.i}`;
    const cNum = cur.isCurrent ? 'ACTUAL' : `#${history.length - cur.i}`;

    const pGrind = prev.im.brewGrind !== undefined ? Number(prev.im.brewGrind) : (prev.im.grind !== undefined ? Number(prev.im.grind) : null);
    const cGrind = (cur.isCurrent && currentRecipe && currentRecipe.grind !== undefined)
      ? Number(currentRecipe.grind)
      : (cur.im.brewGrind !== undefined ? Number(cur.im.brewGrind) : (cur.im.grind !== undefined ? Number(cur.im.grind) : null));
    const pTemp = prev.im.target !== undefined ? Number(prev.im.target) : null;
    const cTemp = (cur.isCurrent && currentRecipe && currentRecipe.temp !== undefined)
      ? Number(currentRecipe.temp)
      : (cur.im.target !== undefined ? Number(cur.im.target) : null);
    const pRatio = prev.im.tRatio !== undefined ? Number(prev.im.tRatio) : null;
    const cRatio = (cur.isCurrent && currentRecipe && currentRecipe.ratio !== undefined)
      ? Number(currentRecipe.ratio)
      : (cur.im.tRatio !== undefined ? Number(cur.im.tRatio) : null);
    const pPre = prev.im.pre !== undefined ? Number(prev.im.pre) : null;
    const cPre = cur.im.pre !== undefined ? Number(cur.im.pre) : null;
    const pPausa = prev.im.pausa !== undefined ? Number(prev.im.pausa) : null;
    const cPausa = cur.im.pausa !== undefined ? Number(cur.im.pausa) : null;

    const moves = [];
    if (pGrind !== null && cGrind !== null && Math.abs(cGrind - pGrind) >= 0.05) {
      const um = (typeof calcularMicrasDf54Js === 'function') ? calcularMicrasDf54Js(pGrind, cGrind) : 0;
      moves.push(`DF54 ${pGrind.toFixed(1).replace('.', ',')}→${cGrind.toFixed(1).replace('.', ',')}${um ? ` (${um > 0 ? '+' : ''}${um}µm)` : ''}`);
    }
    if (pTemp && cTemp && pTemp !== cTemp) moves.push(`Temp ${pTemp}→${cTemp}°C`);
    if (pRatio && cRatio && Math.abs(cRatio - pRatio) >= 0.05) moves.push(`Ratio 1:${pRatio.toFixed(1)}→1:${cRatio.toFixed(1)}`);
    if (pPre !== null && cPre !== null && pPre !== cPre) moves.push(`Pre ${pPre}→${cPre}s`);
    if (pPausa !== null && cPausa !== null && pPausa !== cPausa) moves.push(`Pausa ${pPausa}→${cPausa}s`);
    if (prev.im.bbwProf && cur.im.bbwProf && Number(prev.im.bbwProf) !== Number(cur.im.bbwProf)) {
      moves.push(`Canasta ${Number(prev.im.bbwProf) === 2 ? 'ALIKISS' : 'IKAPE'}→${Number(cur.im.bbwProf) === 2 ? 'ALIKISS' : 'IKAPE'}`);
    }

    let originTag = '';
    if (prev.im.geminiAnalysis && prev.im.geminiAnalysis.appliedToHardware) originTag = 'vía Gemini';
    else if (prev.im.tasteFeedback && !prev.im.tasteFeedback.reverted && prev.im.tasteFeedback.applied) originTag = 'vía Asistente Sabor';
    else if (prev.im.espHasAdvice) originTag = `vía ESP32 (${prev.im.espGrindReason || 'auto'})`;
    else if (moves.length > 0) originTag = 'ajuste manual';

    const pDur = Number(prev.it.duration || 0);
    const cDur = Number(cur.it.duration || 0);
    const pFlow = Number(prev.st.avgFlow || 0);
    const cFlow = Number(cur.st.avgFlow || 0);
    const pTaste = getTasteShort(prev.im);
    const cTaste = cur.isCurrent
      ? ((cur.im.sensoryQa && cur.im.sensoryQa.taste) || getTasteShort(cur.im))
      : getTasteShort(cur.im);

    if (moves.length > 0 || pTaste || cTaste) {
      const outcomeParts = [`duración ${pDur.toFixed(1)}→${cDur.toFixed(1)}s`];
      if (pFlow > 0 && cFlow > 0) outcomeParts.push(`caudal ${pFlow.toFixed(2)}→${cFlow.toFixed(2)} g/s`);
      if (pTaste || cTaste) outcomeParts.push(`sabor: ${pTaste || '?'} → ${cTaste || 'pendiente'}`);
      calibrationChain.push(
        `${pNum} → ${cNum}: ${moves.length > 0 ? moves.join(', ') : 'sin cambio de parámetros'}${originTag ? ` [${originTag}]` : ''} ⇒ resultado: ${outcomeParts.join(' · ')}`
      );
    }
  }

  return { goldShotRef, calibrationChain };
}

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
    for (let i = 0; i < globalHistory.length && recentShots.length < 4; i++) {
      if (i === idx || !globalHistory[i] || globalHistory[i].isSteam) continue;
      const it = globalHistory[i];
      const im = (typeof metaPorShot !== 'undefined' && metaPorShot[i]) || it.savedMeta || {};
      const ib = String(im.bean || it.bean || '').trim().toLowerCase();
      if (targetBean && ib && ib !== targetBean) continue;
      const d = parseFloat((typeof dosisPorShot !== 'undefined' && dosisPorShot[i]) || it.savedDose || it.dose || 0) || 0;
      const st = (typeof calcularAnalisisShot === 'function') ? calcularAnalisisShot(it, d) : {};
      const tasteKey = (im.sensoryQa && im.sensoryQa.taste) || (im.tasteFeedback && !im.tasteFeedback.reverted ? im.tasteFeedback.taste : '');
      const tf = tasteKey ? ` · Sabor: ${tasteKey}` : '';
      const ratioStr = (d > 0 && st.finalRatio > 0) ? ` (1:${st.finalRatio.toFixed(2)})` : '';
      const flowStr = st.avgFlow > 0 ? ` · ${st.avgFlow.toFixed(2)}g/s` : '';
      const dropStr = (st.firstDropSec !== null && st.firstDropSec !== undefined) ? ` · 1ªg ${st.firstDropSec.toFixed(1)}s` : '';
      recentShots.push(
        `Shot #${globalHistory.length - i}: ${Number(it.duration || 0).toFixed(1)}s, ` +
        `${d > 0 ? d.toFixed(1) + 'g→' : ''}${Number(st.maxW || 0).toFixed(1)}g${ratioStr}, ` +
        `Pico ${Number(it.maxP || 0).toFixed(1)}b, Temp ${Number(st.avgTVal || it.maxT || 0).toFixed(1)}°C` +
        `${flowStr}${dropStr}${im.grind !== undefined ? `, DF54 ${String(im.grind).replace('.', ',')}` : ''}${tf}`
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
  const noteEl = typeof document !== 'undefined' ? document.getElementById('geminiUserNoteInp') : null;
  const userNote = noteEl ? noteEl.value.trim() : '';
  const domQa = (typeof document !== 'undefined') ? leerSensoryQaDesdeDom(meta) : null;
  const sensoryQa = (domQa && (domQa.taste || domQa.body || domQa.finish || domQa.flowVisual || (domQa.prep && domQa.prep.length > 0)))
    ? domQa
    : ((meta && meta.sensoryQa) || (meta && meta.geminiAnalysis && meta.geminiAnalysis.sensoryQa) || null);
  const phaseMetrics = calcularMetricasFasesCurva(log, stats, meta, recipe);

  const calibration = construirMemoriaCalibracionEspresso({
    idx,
    currentLog: log,
    currentMeta: { ...(meta || {}), ...(sensoryQa ? { sensoryQa } : {}) },
    currentStats: stats,
    currentDose: dosis,
    currentRecipe: recipe,
    history: (typeof globalHistory !== 'undefined' && Array.isArray(globalHistory)) ? globalHistory : [],
    metaList: (typeof metaPorShot !== 'undefined') ? metaPorShot : [],
    doseList: (typeof dosisPorShot !== 'undefined') ? dosisPorShot : [],
    beanNameHint
  });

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
    phaseMetrics,
    beanCtx,
    waterChem,
    pid,
    recentShots,
    goldShotRef: calibration.goldShotRef,
    calibrationChain: calibration.calibrationChain,
    sensoryQa,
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
    if (typeof registrarOverrideShotNube === 'function') {
      registrarOverrideShotNube(globalHistory[idx], { geminiAnalysis });
    }
    if (typeof persistirHistorialLocal === 'function') persistirHistorialLocal();
    if (typeof renderHistoryCards === 'function') renderHistoryCards();
  } else if (typeof pendingShotMeta !== 'undefined' && pendingShotMeta) {
    pendingShotMeta = { ...pendingShotMeta, geminiAnalysis };
  }
  return nextMeta;
}

// ==========================================
// BIBLIOTECA DE LIBROS / PDFs CON GEMINI FILE SEARCH (RAG)
// ==========================================

function resolverMimeTypeBiblioteca(file) {
  if (!file) return 'application/pdf';
  const rawType = String(file.type || '').trim();
  const name = String(file.name || '').toLowerCase();
  if (rawType && rawType !== 'application/octet-stream') return rawType;
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.md') || name.endsWith('.markdown')) return 'text/markdown';
  if (name.endsWith('.csv')) return 'text/csv';
  if (name.endsWith('.html') || name.endsWith('.htm')) return 'text/html';
  if (name.endsWith('.json')) return 'application/json';
  return 'text/plain';
}

function formatBytesCorto(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function setGeminiLibStatusUi(msg, isError = false) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('geminiLibStatus');
  if (!el) return;
  const clean = String(msg || '').trim();
  el.hidden = !clean;
  el.textContent = clean;
  el.className = isError ? 'gemini-error-banner' : 'gemini-info-banner';
}

function setGeminiLibProgressUi(visible, pct = null, label = '') {
  if (typeof document === 'undefined') return;
  const wrap = document.getElementById('geminiLibProgressWrap');
  const bar = document.getElementById('geminiLibProgress');
  const lbl = document.getElementById('geminiLibProgressLabel');
  if (!wrap || !bar) return;
  wrap.hidden = !visible;
  if (lbl) lbl.textContent = label || 'Procesando archivo...';
  if (pct === null || pct === undefined) {
    bar.removeAttribute('value');
  } else {
    bar.value = Math.max(0, Math.min(100, Number(pct) || 0));
  }
}

function actualizarBadgeBibliotecaYPlaybook(docsOverride = null) {
  if (typeof document === 'undefined') return;
  const docs = Array.isArray(docsOverride) ? docsOverride : getStoredLibraryDocsCache();
  const badgeEl = document.getElementById('geminiLibBadge');
  if (!badgeEl) return;
  const useLib = getGeminiUseLibraryEnabled();
  const pbActive = Boolean(getActivePlaybookText());
  const parts = [];
  if (docs.length > 0) {
    parts.push(useLib ? `📚 ${docs.length} ${docs.length === 1 ? 'libro' : 'libros'}` : `📚 ${docs.length} (OFF)`);
  }
  if (pbActive) {
    parts.push('📖 Playbook');
  }
  if (parts.length > 0) {
    badgeEl.hidden = false;
    badgeEl.textContent = parts.join(' · ');
    badgeEl.className = (useLib && docs.length > 0) || pbActive ? 'gemini-status-pill is-lib' : 'gemini-status-pill';
  } else {
    badgeEl.hidden = true;
  }
}

function renderizarPlaybookBibliotecaUi() {
  if (typeof document === 'undefined') return;
  const text = getStoredGeminiPlaybook();
  const usePb = getGeminiUsePlaybookEnabled();
  const meta = getStoredGeminiPlaybookMeta();
  const chkEl = document.getElementById('geminiUsePlaybookChk');
  const inpEl = document.getElementById('geminiLibPlaybookInp');
  const metaEl = document.getElementById('geminiPlaybookMeta');
  const clrBtn = document.getElementById('btnClearGeminiPlaybook');

  if (chkEl) chkEl.checked = usePb;
  if (inpEl && document.activeElement !== inpEl) {
    inpEl.value = text;
  }
  if (clrBtn) {
    clrBtn.hidden = !text.trim();
  }
  if (metaEl) {
    if (!text.trim()) {
      metaEl.textContent = 'Sin generar';
      metaEl.className = 'gemini-qa-chip';
    } else if (meta && meta.updatedAt) {
      const dt = (typeof formatearFechaHoraShot === 'function') ? formatearFechaHoraShot(meta.updatedAt, true) : '';
      metaEl.textContent = `✓ ${text.trim().length} car.${dt ? ' · ' + dt : ''}${usePb ? '' : ' (OFF)'}`;
      metaEl.className = usePb ? 'gemini-qa-chip is-filled' : 'gemini-qa-chip';
    } else {
      metaEl.textContent = `✓ ${text.trim().length} caracteres${usePb ? '' : ' (OFF)'}`;
      metaEl.className = usePb ? 'gemini-qa-chip is-filled' : 'gemini-qa-chip';
    }
  }
  actualizarBadgeBibliotecaYPlaybook();
}

function renderizarListaBibliotecaGemini(docsOverride = null) {
  if (typeof document === 'undefined') return;
  const docs = Array.isArray(docsOverride) ? docsOverride : getStoredLibraryDocsCache();
  const listEl = document.getElementById('geminiLibDocList');
  const chkEl = document.getElementById('geminiUseLibraryChk');
  const useLib = getGeminiUseLibraryEnabled();

  if (chkEl) chkEl.checked = useLib;
  actualizarBadgeBibliotecaYPlaybook(docs);
  if (!listEl) return;
  listEl.innerHTML = '';

  docs.forEach((doc) => {
    if (!doc || !doc.name) return;
    const li = document.createElement('li');
    li.className = 'gemini-lib-item';

    const info = document.createElement('div');
    info.className = 'gemini-lib-item-info';

    const title = document.createElement('span');
    title.className = 'gemini-lib-item-name';
    title.textContent = `📖 ${doc.displayName || doc.name.split('/').pop() || 'Documento'}`;

    const metaParts = [];
    if (doc.mimeType) metaParts.push(doc.mimeType);
    const szTxt = formatBytesCorto(doc.sizeBytes);
    if (szTxt) metaParts.push(szTxt);
    if (doc.state) {
      const stClean = String(doc.state).replace(/^STATE_/, '');
      metaParts.push(stClean === 'ACTIVE' ? '✔ Listo' : (stClean === 'PENDING' ? '⏳ Indexando...' : stClean));
    }
    const metaSpan = document.createElement('span');
    metaSpan.className = 'gemini-lib-item-meta';
    metaSpan.textContent = metaParts.join(' · ') || 'Indexado en File Search';

    info.appendChild(title);
    info.appendChild(metaSpan);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'ikape-mini-btn';
    delBtn.style.cssText = 'color:#fca5a5; border-color:rgba(248,113,113,0.4);';
    delBtn.textContent = '🗑️ Quitar';
    delBtn.addEventListener('click', () => eliminarDocumentoBibliotecaGemini(doc.name, doc.displayName || 'documento'));

    li.appendChild(info);
    li.appendChild(delBtn);
    listEl.appendChild(li);
  });
}

async function ensureGeminiFileSearchStore(apiKey) {
  const existingName = getStoredFileSearchStoreName();
  if (existingName) {
    const chk = await fetch(`${GEMINI_FILES_V1BETA_BASE}/${existingName}`, {
      headers: { 'x-goog-api-key': apiKey }
    });
    if (chk.ok) return existingName;
    if (chk.status === 404) setStoredFileSearchStoreName('');
  }

  const listResp = await fetch(`${GEMINI_FILES_V1BETA_BASE}/fileSearchStores?pageSize=20`, {
    headers: { 'x-goog-api-key': apiKey }
  });
  if (listResp.ok) {
    const listJson = await listResp.json().catch(() => ({}));
    const stores = Array.isArray(listJson.fileSearchStores) ? listJson.fileSearchStores : [];
    const matched = stores.find((s) => s && s.displayName === GEMINI_LIB_DISPLAY_NAME);
    if (matched && matched.name) {
      setStoredFileSearchStoreName(matched.name);
      return matched.name;
    }
  }

  const createResp = await fetch(`${GEMINI_FILES_V1BETA_BASE}/fileSearchStores`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({ displayName: GEMINI_LIB_DISPLAY_NAME })
  });
  const createJson = await createResp.json().catch(() => ({}));
  if (!createResp.ok || !createJson.name) {
    throw new Error((createJson.error && createJson.error.message) || `No se pudo crear la biblioteca (HTTP ${createResp.status}).`);
  }
  setStoredFileSearchStoreName(createJson.name);
  return createJson.name;
}

async function refrescarBibliotecaGemini(silent = false) {
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey) {
    if (!silent) setGeminiLibStatusUi('Guarda primero tu API Key de Google AI Studio para sincronizar tu biblioteca.', true);
    renderizarListaBibliotecaGemini([]);
    return [];
  }
  let storeName = getStoredFileSearchStoreName();
  try {
    if (!storeName) {
      const listResp = await fetch(`${GEMINI_FILES_V1BETA_BASE}/fileSearchStores?pageSize=20`, {
        headers: { 'x-goog-api-key': apiKey }
      });
      if (listResp.ok) {
        const listJson = await listResp.json().catch(() => ({}));
        const matched = (listJson.fileSearchStores || []).find((s) => s && s.displayName === GEMINI_LIB_DISPLAY_NAME);
        if (matched && matched.name) {
          storeName = matched.name;
          setStoredFileSearchStoreName(storeName);
        }
      }
    }
    if (!storeName) {
      setStoredLibraryDocsCache([]);
      renderizarListaBibliotecaGemini([]);
      if (!silent) setGeminiLibStatusUi('Aún no has subido libros. Selecciona un PDF/TXT/MD para crear tu biblioteca.');
      return [];
    }

    const resp = await fetch(`${GEMINI_FILES_V1BETA_BASE}/${storeName}/documents?pageSize=20`, {
      headers: { 'x-goog-api-key': apiKey }
    });
    const json = await resp.json().catch(() => ({}));
    if (resp.status === 404) {
      setStoredFileSearchStoreName('');
      setStoredLibraryDocsCache([]);
      renderizarListaBibliotecaGemini([]);
      if (!silent) setGeminiLibStatusUi('La biblioteca previa ya no existe; se creará una nueva al subir tu próximo libro.');
      return [];
    }
    if (!resp.ok) {
      throw new Error((json.error && json.error.message) || `HTTP ${resp.status}`);
    }
    const docs = Array.isArray(json.documents) ? json.documents.map((d) => ({
      name: d.name,
      displayName: d.displayName || d.name.split('/').pop(),
      mimeType: d.mimeType || '',
      sizeBytes: d.sizeBytes || 0,
      state: d.state || 'STATE_ACTIVE',
      updateTime: d.updateTime || ''
    })) : [];
    setStoredLibraryDocsCache(docs);
    renderizarListaBibliotecaGemini(docs);
    if (!silent) {
      setGeminiLibStatusUi(`✔ Biblioteca sincronizada (${docs.length} ${docs.length === 1 ? 'documento' : 'documentos'}).`);
    }
    return docs;
  } catch (err) {
    if (!silent) {
      setGeminiLibStatusUi(`⚠️ No se pudo leer tu biblioteca: ${(err && err.message) || 'Error de red'}`, true);
    }
    return getStoredLibraryDocsCache();
  }
}

async function subirArchivoBibliotecaGemini(file) {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey) {
    const cfgDetails = document.getElementById('geminiApiConfigDetails');
    if (cfgDetails) cfgDetails.open = true;
    setGeminiLibStatusUi('Necesitas guardar tu API Key de Google AI Studio antes de subir libros.', true);
    return;
  }
  if (!file) {
    setGeminiLibStatusUi('Selecciona un archivo PDF, TXT o Markdown primero.', true);
    document.getElementById('geminiLibFileInp')?.focus();
    return;
  }
  if (file.size > GEMINI_MAX_LIB_FILE_BYTES) {
    setGeminiLibStatusUi('El archivo supera el límite de 100 MB de Gemini File Search.', true);
    return;
  }

  const upBtn = document.getElementById('btnUploadGeminiLib');
  const fileInp = document.getElementById('geminiLibFileInp');
  if (upBtn) upBtn.disabled = true;
  setGeminiLibStatusUi('');
  setGeminiLibProgressUi(true, 5, `Conectando biblioteca para «${file.name}»...`);

  try {
    const storeName = await ensureGeminiFileSearchStore(apiKey);
    const mimeType = resolverMimeTypeBiblioteca(file);

    const startResp = await fetch(`${GEMINI_UPLOAD_V1BETA_BASE}/${storeName}:uploadToFileSearchStore`, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(file.size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        displayName: file.name,
        mimeType
      })
    });
    if (!startResp.ok) {
      const errJ = await startResp.json().catch(() => ({}));
      throw new Error((errJ.error && errJ.error.message) || `Error iniciando subida (HTTP ${startResp.status})`);
    }
    const uploadUrl = startResp.headers.get('x-goog-upload-url') || startResp.headers.get('X-Goog-Upload-URL');
    if (!uploadUrl) {
      throw new Error('Google Upload API no devolvió la URL de subida reanudable (CORS/headers).');
    }

    const CHUNK_SIZE = 8 * 1024 * 1024;
    let offset = 0;
    let finalOp = null;
    while (offset < file.size || (file.size === 0 && offset === 0)) {
      const end = Math.min(offset + CHUNK_SIZE, file.size);
      const chunk = file.slice(offset, end);
      const isFinal = end >= file.size;
      const pct = file.size > 0 ? Math.round((end / file.size) * 100) : 100;
      setGeminiLibProgressUi(true, Math.max(10, pct), `Subiendo «${file.name}» (${pct}%)...`);

      const chunkResp = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          'X-Goog-Upload-Command': isFinal ? 'upload, finalize' : 'upload',
          'X-Goog-Upload-Offset': String(offset)
        },
        body: chunk
      });
      if (!chunkResp.ok) {
        const errT = await chunkResp.text().catch(() => '');
        throw new Error(`Fallo subiendo fragmento (HTTP ${chunkResp.status}) ${errT.slice(0, 120)}`);
      }
      if (isFinal) {
        finalOp = await chunkResp.json().catch(() => ({}));
        break;
      }
      offset = end;
    }

    if (finalOp && !finalOp.done && finalOp.name) {
      setGeminiLibProgressUi(true, null, `Indexando «${file.name}» y creando embeddings en Gemini...`);
      const startedAt = Date.now();
      let opState = finalOp;
      while (!opState.done && Date.now() - startedAt < 120000) {
        await new Promise((r) => setTimeout(r, 2500));
        const opResp = await fetch(`${GEMINI_FILES_V1BETA_BASE}/${opState.name}`, {
          headers: { 'x-goog-api-key': apiKey }
        });
        if (!opResp.ok) break;
        opState = await opResp.json().catch(() => opState);
      }
      if (opState && opState.error) {
        throw new Error(opState.error.message || 'Error indexando el documento en File Search.');
      }
    }

    setGeminiUseLibraryEnabled(true);
    await refrescarBibliotecaGemini(true);
    if (fileInp) fileInp.value = '';
    setGeminiLibStatusUi(`✅ «${file.name}» indexado y activo en tu biblioteca para Espresso y Pour-Over.`);
    if (typeof mostrarToast === 'function') {
      mostrarToast(`📚 Libro «${file.name}» añadido a Gemini ✔`, '#10b981', 3200);
    }
  } catch (err) {
    setGeminiLibStatusUi(`⚠️ Error subiendo archivo: ${(err && err.message) || 'Error desconocido'}`, true);
  } finally {
    setGeminiLibProgressUi(false);
    if (upBtn) upBtn.disabled = false;
  }
}

async function eliminarDocumentoBibliotecaGemini(docName, label) {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey || !docName) return;
  try {
    setGeminiLibStatusUi(`Eliminando «${label}»...`);
    const resp = await fetch(`${GEMINI_FILES_V1BETA_BASE}/${docName}?force=true`, {
      method: 'DELETE',
      headers: { 'x-goog-api-key': apiKey }
    });
    if (!resp.ok && resp.status !== 404) {
      const errJ = await resp.json().catch(() => ({}));
      throw new Error((errJ.error && errJ.error.message) || `HTTP ${resp.status}`);
    }
    const filtered = getStoredLibraryDocsCache().filter((d) => d && d.name !== docName);
    setStoredLibraryDocsCache(filtered);
    renderizarListaBibliotecaGemini(filtered);
    setGeminiLibStatusUi(`🗑️ «${label}» eliminado de la biblioteca.`);
  } catch (err) {
    setGeminiLibStatusUi(`⚠️ No se pudo eliminar: ${(err && err.message) || 'Error'}`, true);
  }
}

async function estudiarBibliotecaGeminiConPlaybook() {
  if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
  const apiKey = getStoredGeminiApiKey();
  if (!apiKey) {
    const cfgDetails = document.getElementById('geminiApiConfigDetails');
    if (cfgDetails) cfgDetails.open = true;
    setGeminiLibStatusUi('Guarda primero tu API Key de Google AI Studio para estudiar tus libros.', true);
    return;
  }

  const studyBtn = document.getElementById('btnStudyGeminiLibrary');
  if (studyBtn) studyBtn.disabled = true;
  setGeminiLibStatusUi('');
  setGeminiLibProgressUi(true, 10, 'Verificando libros indexados en tu biblioteca...');

  try {
    let docs = await refrescarBibliotecaGemini(true);
    let storeName = getStoredFileSearchStoreName();
    if (!storeName || !Array.isArray(docs) || docs.length === 0) {
      setGeminiLibStatusUi('No hay PDFs o documentos en tu biblioteca todavía. Sube al menos uno primero.', true);
      return;
    }

    const model = getStoredGeminiModel();
    const studySysInstr = [
      'Eres un investigador experto en extracción de café (Q-Grader + físico de extracción).',
      'Debes consultar EXCLUSIVAMENTE los documentos disponibles en tu herramienta file_search y destilar reglas prácticas, numéricas y accionables en español.',
      'Contexto fijo del equipo del usuario: cafetera Oster 7200 PRO single-thermoblock con PID/SSR + Feed-Forward, perfiles BBW 9.0 bar / OPV 9.5 bar, canastas IKAPE 19g (alta extracción) y ALIKISS, molino Turin DF54 (muelas planas 54mm), agua de Ósmosis Inversa remineralizada (KH NaHCO3 / GH MgSO4) y filtrados Pour-Over.',
      'NO inventes reglas si un tema no aparece en los documentos subidos.'
    ].join('\n');

    const passesPlan = [
      {
        title: 'ESPRESSO, PRESIÓN, CAUDAL Y CANALIZACIÓN',
        pct: 33,
        label: 'Pasada 1/3: estudiando física de espresso, pre-infusión y canalización...',
        prompt: 'Usa file_search sobre los libros cargados y extrae entre 6 y 10 reglas densas y concretas (viñetas cortas con `- `) sobre: dinámica de extracción espresso, pre-infusión/bloom, tiempo de 1ª gota, caudal cabeza→cola, cómo distinguir sub-extracción vs canalización vs sobre-extracción, y estabilidad térmica en thermoblock/extracción a 9 bar. Si los documentos no contienen información sobre espresso, responde exactamente: SIN CONTENIDO'
      },
      {
        title: 'MOLIENDA DF54, PREP DE PASTILLA, TUESTE Y AGUA RO',
        pct: 66,
        label: 'Pasada 2/3: estudiando granulometría, tueste, CO2 y química de agua...',
        prompt: 'Usa file_search sobre los libros cargados y extrae entre 6 y 10 reglas densas y concretas (viñetas cortas con `- `) sobre: molienda con muelas planas / distribución de partículas y finos, preparación de pastilla (WDT, headspace, dosis, papel/puck screen), temperaturas según nivel de tueste, efecto de días de desgasificación (CO2), y química del agua (KH/alcalinidad vs GH/magnesio/calcio/TDS). Si los documentos no tratan estos temas, responde exactamente: SIN CONTENIDO'
      },
      {
        title: 'POUR-OVER, PERCOLACIÓN Y CORRELACIÓN SENSORIAL',
        pct: 100,
        label: 'Pasada 3/3: estudiando Pour-Over, drawdown, bypass y cata sensorial...',
        prompt: 'Usa file_search sobre los libros cargados y extrae entre 5 y 8 reglas densas y concretas (viñetas cortas con `- `) sobre: métodos Pour-Over/percolación (V60/Origami/inmersión), bloom, velocidad/pulsos de vertido, bypass, drawdown y correlación sensorial en taza (agrio vs amargo vs astringente vs aguado y ajuste correspondiente). Si los documentos no tratan estos temas, responde exactamente: SIN CONTENIDO'
      }
    ];

    const passResults = [];
    for (const step of passesPlan) {
      setGeminiLibProgressUi(true, step.pct, step.label);
      const res = await solicitarAnalisisGeminiApi({
        apiKey,
        model,
        promptText: step.prompt,
        useStructured: false,
        systemInstruction: studySysInstr,
        fileSearchStoreNames: [storeName],
        timeoutMs: 75000
      });
      passResults.push({
        title: step.title,
        text: res && res.rawText ? res.rawText : '',
        citations: res && Array.isArray(res.citations) ? res.citations : []
      });
    }

    const compiled = compilarPlaybookDesdePasadas(passResults, docs);
    if (!compiled.text) {
      setGeminiLibStatusUi('⚠️ No se pudieron extraer reglas aplicables desde los documentos subidos.', true);
      return;
    }

    setStoredGeminiPlaybook(compiled.text);
    setGeminiUsePlaybookEnabled(true);
    setStoredGeminiPlaybookMeta({
      updatedAt: new Date().toISOString(),
      model,
      docCount: docs.length,
      books: compiled.booksCovered
    });
    renderizarPlaybookBibliotecaUi();
    refrescarPreviewPromptSiAbierto();

    setGeminiLibStatusUi(`✅ Estudio completado (${compiled.activeSections}/3 bloques · ${compiled.text.length} caracteres). Ya se aplica en API y en «Copiar y Abrir Gemini Pro».`);
    if (typeof mostrarToast === 'function') {
      mostrarToast('🧠 Playbook de tus libros estudiado y activado ✔', '#10b981', 3500);
    }
  } catch (err) {
    setGeminiLibStatusUi(`⚠️ Error estudiando libros: ${(err && err.message) || 'Error desconocido'}`, true);
  } finally {
    setGeminiLibProgressUi(false);
    if (studyBtn) studyBtn.disabled = false;
  }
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
  renderizarListaBibliotecaGemini();
  renderizarPlaybookBibliotecaUi();
}

function mapTasteFeedbackToQaTaste(tf) {
  if (!tf || tf.reverted) return '';
  const k = String(tf.taste || '');
  if (k === 'sour_high' || k === 'sour') return 'sour_sharp';
  if (k === 'sour_low') return 'bright_acid';
  if (k === 'chan_mixed') return 'sour_bitter';
  if (k === 'balanced') return 'balanced';
  if (k === 'bitter_low' || k === 'bitter_high' || k === 'bitter') return 'bitter_dry';
  return '';
}

function leerSensoryQaDesdeDom() {
  if (typeof document === 'undefined') return null;
  let taste = '';
  document.querySelectorAll('#geminiQaTasteGroup .gemini-qa-pill').forEach((btn) => {
    if (btn.getAttribute('aria-pressed') === 'true') {
      taste = btn.getAttribute('data-qa-taste') || '';
    }
  });
  const prep = [];
  document.querySelectorAll('#geminiQaPrepGroup .gemini-qa-pill').forEach((btn) => {
    if (btn.getAttribute('aria-pressed') === 'true') {
      const k = btn.getAttribute('data-qa-prep');
      if (k) prep.push(k);
    }
  });
  const body = document.getElementById('geminiQaBodySel')?.value || '';
  const finish = document.getElementById('geminiQaFinishSel')?.value || '';
  const flowVisual = document.getElementById('geminiQaFlowSel')?.value || '';
  return { taste, body, finish, flowVisual, prep };
}

function actualizarChipSensoryQa() {
  const chip = document.getElementById('geminiQaSummaryChip');
  const clrBtn = document.getElementById('btnClearGeminiQa');
  const qa = leerSensoryQaDesdeDom();
  if (!qa) return;
  let count = 0;
  if (qa.taste) count++;
  if (qa.body) count++;
  if (qa.finish) count++;
  if (qa.flowVisual) count++;
  if (qa.prep && qa.prep.length > 0) count++;
  if (chip) {
    chip.textContent = count > 0 ? `✓ ${count}/5 completado${count === 1 ? '' : 's'}` : 'Opcional · 0/5';
    chip.classList.toggle('is-filled', count > 0);
  }
  if (clrBtn) {
    clrBtn.hidden = count === 0;
  }
}

function escribirSensoryQaEnDom(qa, meta) {
  if (typeof document === 'undefined') return;
  const effective = (qa && typeof qa === 'object') ? qa : {
    taste: mapTasteFeedbackToQaTaste(meta && meta.tasteFeedback),
    body: '',
    finish: '',
    flowVisual: '',
    prep: (meta && Number(meta.preFlush) === 1) ? ['pre_flush'] : []
  };
  document.querySelectorAll('#geminiQaTasteGroup .gemini-qa-pill').forEach((btn) => {
    const match = Boolean(effective.taste && btn.getAttribute('data-qa-taste') === effective.taste);
    btn.setAttribute('aria-pressed', match ? 'true' : 'false');
  });
  const prepSet = new Set(Array.isArray(effective.prep) ? effective.prep : []);
  document.querySelectorAll('#geminiQaPrepGroup .gemini-qa-pill').forEach((btn) => {
    const match = prepSet.has(btn.getAttribute('data-qa-prep'));
    btn.setAttribute('aria-pressed', match ? 'true' : 'false');
  });
  const bodyEl = document.getElementById('geminiQaBodySel');
  if (bodyEl) bodyEl.value = effective.body || '';
  const finEl = document.getElementById('geminiQaFinishSel');
  if (finEl) finEl.value = effective.finish || '';
  const flEl = document.getElementById('geminiQaFlowSel');
  if (flEl) flEl.value = effective.flowVisual || '';
  actualizarChipSensoryQa();
}

function refrescarPreviewPromptSiAbierto() {
  const wrap = document.getElementById('geminiPromptPreviewWrap');
  const area = document.getElementById('geminiPromptPreviewText');
  if (!wrap || wrap.hidden || !area) return;
  const ctx = recolectarContextoShotParaGemini();
  area.value = ctx ? construirPromptAnalisisExtraccion(ctx) : '';
}

function persistirSensoryQaEnShotActivo() {
  const qa = leerSensoryQaDesdeDom();
  if (!qa) return;
  const ctx = (typeof obtenerContextoShotActivoParaSabor === 'function')
    ? obtenerContextoShotActivoParaSabor()
    : null;
  if (!ctx || !ctx.log) return;
  const nextMeta = { ...(ctx.meta || {}), sensoryQa: qa };
  if (typeof activeReportMeta !== 'undefined') activeReportMeta = nextMeta;
  if (ctx.idx !== null && ctx.idx !== undefined && typeof globalHistory !== 'undefined' && globalHistory[ctx.idx]) {
    if (typeof metaPorShot !== 'undefined') metaPorShot[ctx.idx] = nextMeta;
    globalHistory[ctx.idx].savedMeta = nextMeta;
    if (typeof persistirHistorialLocal === 'function') persistirHistorialLocal();
  } else if (typeof pendingShotMeta !== 'undefined' && pendingShotMeta) {
    pendingShotMeta = { ...pendingShotMeta, sensoryQa: qa };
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
  const savedQa = (meta && meta.sensoryQa) || (cached && cached.sensoryQa) || null;
  escribirSensoryQaEnDom(savedQa, meta);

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
  const sensoryBox = document.getElementById('geminiResSensoryBox');
  const sensoryText = document.getElementById('geminiResSensoryText');
  const findingsList = document.getElementById('geminiResFindings');
  const recsList = document.getElementById('geminiResRecs');
  const tipsRow = document.getElementById('geminiResTips');
  const sourcesBox = document.getElementById('geminiResSourcesBox');
  const sourcesList = document.getElementById('geminiResSourcesList');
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
  const libTag = analysis.usedLibrary ? ' · 📚 Biblioteca RAG' : '';
  if (metaEl) metaEl.textContent = `${analysis.model || GEMINI_DEFAULT_MODEL}${dtTxt ? ' · ' + dtTxt : ''}${tokTxt}${libTag}`;

  if (!analysis.structured || !analysis.data) {
    if (titleEl) titleEl.textContent = '✨ Análisis de Gemini';
    if (scoreEl) scoreEl.hidden = true;
    if (summaryEl) summaryEl.hidden = true;
    if (sensoryBox) sensoryBox.hidden = true;
    if (findingsList) findingsList.parentElement.hidden = true;
    if (recsList) recsList.parentElement.hidden = true;
    if (tipsRow) tipsRow.hidden = true;
    if (sourcesBox) sourcesBox.hidden = true;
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
  if (sensoryBox && sensoryText) {
    const corr = String(d.sensory_correlation || '').trim();
    sensoryBox.hidden = !corr;
    sensoryText.textContent = corr;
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

  if (sourcesBox && sourcesList) {
    const cites = Array.isArray(analysis.citations) ? analysis.citations : [];
    sourcesList.innerHTML = '';
    sourcesBox.hidden = cites.length === 0;
    cites.forEach((c) => {
      const li = document.createElement('li');
      li.textContent = c.source ? `${c.fileName} (${c.source})` : c.fileName;
      sourcesList.appendChild(li);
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
  if (ctx && ctx.meta) {
    const domQa = leerSensoryQaDesdeDom();
    const domEmpty = !domQa || (!domQa.taste && !domQa.body && !domQa.finish && !domQa.flowVisual && (!domQa.prep || domQa.prep.length === 0));
    if (domEmpty) {
      escribirSensoryQaEnDom(ctx.meta.sensoryQa || (existing && existing.sensoryQa) || null, ctx.meta);
    }
  }
  if (existing) renderizarResultadoGemini(existing, ctx.meta);

  requestAnimationFrame(() => {
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  const apiKey = getStoredGeminiApiKey();
  if (apiKey && getStoredFileSearchStoreName() && getStoredLibraryDocsCache().length === 0) {
    refrescarBibliotecaGemini(true);
  }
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
    result.sensoryQa = ctx.sensoryQa || null;
    const baseMeta = ctx.sensoryQa ? { ...(ctx.meta || {}), sensoryQa: ctx.sensoryQa } : ctx.meta;
    const updatedMeta = guardarAnalisisGeminiEnShot(ctx.idx, baseMeta, result);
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
  persistirSensoryQaEnShotActivo();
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
  persistirSensoryQaEnShotActivo();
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

  document.querySelectorAll('#geminiQaTasteGroup .gemini-qa-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
      const wasPressed = btn.getAttribute('aria-pressed') === 'true';
      document.querySelectorAll('#geminiQaTasteGroup .gemini-qa-pill').forEach((other) => {
        other.setAttribute('aria-pressed', 'false');
      });
      btn.setAttribute('aria-pressed', wasPressed ? 'false' : 'true');
      actualizarChipSensoryQa();
      persistirSensoryQaEnShotActivo();
      refrescarPreviewPromptSiAbierto();
    });
  });

  document.querySelectorAll('#geminiQaPrepGroup .gemini-qa-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
      const wasPressed = btn.getAttribute('aria-pressed') === 'true';
      btn.setAttribute('aria-pressed', wasPressed ? 'false' : 'true');
      actualizarChipSensoryQa();
      persistirSensoryQaEnShotActivo();
      refrescarPreviewPromptSiAbierto();
    });
  });

  ['geminiQaBodySel', 'geminiQaFinishSel', 'geminiQaFlowSel'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', () => {
      if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
      actualizarChipSensoryQa();
      persistirSensoryQaEnShotActivo();
      refrescarPreviewPromptSiAbierto();
    });
  });

  document.getElementById('geminiUserNoteInp')?.addEventListener('input', () => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    refrescarPreviewPromptSiAbierto();
  });

  document.getElementById('btnClearGeminiQa')?.addEventListener('click', () => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    escribirSensoryQaEnDom({ taste: '', body: '', finish: '', flowVisual: '', prep: [] }, null);
    persistirSensoryQaEnShotActivo();
    refrescarPreviewPromptSiAbierto();
  });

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
      if (raw) refrescarBibliotecaGemini(true);
      if (typeof mostrarToast === 'function') {
        mostrarToast(raw ? '🔑 API Key guardada en este navegador ✔' : 'API Key eliminada', raw ? '#10b981' : '#94a3b8', 2600);
      }
    });
  }

  document.getElementById('geminiUseLibraryChk')?.addEventListener('change', (e) => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    setGeminiUseLibraryEnabled(Boolean(e.target.checked));
    renderizarListaBibliotecaGemini();
  });

  document.getElementById('btnUploadGeminiLib')?.addEventListener('click', () => {
    const inp = document.getElementById('geminiLibFileInp');
    const file = inp && inp.files ? inp.files[0] : null;
    subirArchivoBibliotecaGemini(file);
  });

  document.getElementById('btnRefreshGeminiLib')?.addEventListener('click', () => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    refrescarBibliotecaGemini(false);
  });

  document.getElementById('btnStudyGeminiLibrary')?.addEventListener('click', estudiarBibliotecaGeminiConPlaybook);

  document.getElementById('btnClearGeminiPlaybook')?.addEventListener('click', () => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    setStoredGeminiPlaybook('');
    setStoredGeminiPlaybookMeta(null);
    renderizarPlaybookBibliotecaUi();
    refrescarPreviewPromptSiAbierto();
    setGeminiLibStatusUi('🗑️ Playbook borrado.');
  });

  document.getElementById('geminiUsePlaybookChk')?.addEventListener('change', (e) => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    setGeminiUsePlaybookEnabled(Boolean(e.target.checked));
    renderizarPlaybookBibliotecaUi();
    refrescarPreviewPromptSiAbierto();
  });

  document.getElementById('geminiLibPlaybookInp')?.addEventListener('input', (e) => {
    if (typeof pausarAutoCierreChart === 'function') pausarAutoCierreChart();
    setStoredGeminiPlaybook(e.target.value || '');
    setStoredGeminiPlaybookMeta({ updatedAt: new Date().toISOString(), manualEdit: true });
    renderizarPlaybookBibliotecaUi();
    refrescarPreviewPromptSiAbierto();
  });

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
    sensory_correlation: { type: 'string' },
    key_findings: { type: 'array', items: { type: 'string' } },
    recommendations: { type: 'array', items: { type: 'string' } },
    pouring_tip: { type: 'string' },
    grind_water_tip: { type: 'string' }
  },
  required: ['verdict_title', 'score_overall', 'diagnosis_summary', 'sensory_correlation', 'key_findings', 'recommendations', 'pouring_tip', 'grind_water_tip']
};

const GEMINI_POUROVER_TASTE_LABELS = {
  sour: 'Agrio / salado / punzante (sub-extraído)',
  balanced: 'Dulce, limpio y equilibrado',
  bitter_dry: 'Amargo, seco o astringente (sobre-extraído / agitación excesiva)',
  watery_channel: 'Aguado, cuerpo bajo o canalizado (bypass / drawdown muy rápido)'
};

function calcularMetricasFasesPourOver(brew) {
  const wArr = Array.isArray(brew.weight) ? brew.weight : [];
  const fArr = Array.isArray(brew.flow) ? brew.flow : [];
  if (!wArr.length) return null;
  const idx45 = Math.min(wArr.length - 1, 9);
  const bloomWeight45s = Number(wArr[idx45] || 0);
  const bloomPctDose = (brew.dose > 0 && bloomWeight45s > 0) ? Number((bloomWeight45s / brew.dose).toFixed(1)) : null;

  let pourPulses = 0;
  let inPour = false;
  let lastActivePourSec = 0;
  for (let i = 0; i < fArr.length; i++) {
    const f = Number(fArr[i] || 0);
    if (f >= 1.2) {
      if (!inPour) {
        pourPulses++;
        inPour = true;
      }
      lastActivePourSec = i * 5;
    } else if (f < 0.4) {
      inPour = false;
    }
  }
  const drawdownSec = Number(brew.elapsed || 0) > lastActivePourSec
    ? Number((Number(brew.elapsed || 0) - lastActivePourSec).toFixed(0))
    : null;
  return { bloomWeight45s, bloomPctDose, pourPulses, lastActivePourSec, drawdownSec };
}

function construirMemoriaCalibracionPourOver(brew, historyList, currentIdx = -1) {
  if (!brew || !Array.isArray(historyList) || historyList.length === 0) return [];
  const targetBean = String(brew.bean || '').trim().toLowerCase();
  const targetMethod = String(brew.method || '').trim().toLowerCase();
  const notes = [];
  let goldCandidate = null;
  const recentSameBean = [];

  for (let i = 0; i < historyList.length; i++) {
    if (i === currentIdx) continue;
    const it = historyList[i];
    if (!it) continue;
    const ib = String(it.bean || '').trim().toLowerCase();
    const sameBean = !targetBean || !ib || ib === targetBean || ib.includes(targetBean) || targetBean.includes(ib);
    if (!sameBean) continue;
    const ratio = it.dose > 0 ? (it.finalWeight / it.dose).toFixed(2) : '--';
    const sc = (it.geminiAnalysis && it.geminiAnalysis.data && Number(it.geminiAnalysis.data.score_overall)) || 0;
    const taste = (it.sensory && it.sensory.taste) || '';
    const line = `${(it.method || 'V60').toUpperCase()}: ${it.dose}g→${it.finalWeight}g (1:${ratio}) en ${it.elapsed}s, pico ${it.peakFlow}g/s` +
      `${taste ? `, sabor: ${taste}` : ''}${sc > 0 ? `, Score ${sc}/100` : ''}`;
    if ((taste === 'balanced' || sc >= 84) && !goldCandidate) {
      goldCandidate = `Referencia dulce previa (${line})`;
    } else if (recentSameBean.length < 2) {
      const sameM = String(it.method || '').trim().toLowerCase() === targetMethod;
      recentSameBean.push(`${sameM ? 'Previo mismo método' : 'Otro método'} (${line})`);
    }
  }
  if (goldCandidate) notes.push(goldCandidate);
  recentSameBean.forEach((n) => notes.push(n));
  return notes;
}

function construirPromptAnalisisPourOver(brew, opts = {}) {
  const wArr = Array.isArray(brew.weight) ? brew.weight : [];
  const fArr = Array.isArray(brew.flow) ? brew.flow : [];
  const pts = wArr.map((w, i) => `${i * 5}s:${Number(w).toFixed(1)}g(${Number(fArr[i] || 0).toFixed(1)}g/s)`).slice(0, 40).join(', ');
  const ratio = brew.dose > 0 ? (brew.finalWeight / brew.dose).toFixed(2) : '--';
  const metrics = calcularMetricasFasesPourOver(brew);

  const sensory = opts.sensory || brew.sensory || null;
  const beanCtx = opts.beanCtx || (typeof resolverContextoGranoCsv === 'function'
    ? resolverContextoGranoCsv({ beanName: brew.bean || '', dose: brew.dose || 0 })
    : null);
  const water = opts.waterChem || (typeof calcularGotasAguaHervidor === 'function' ? calcularGotasAguaHervidor() : null);
  const poMem = Array.isArray(opts.calibrationMemory)
    ? opts.calibrationMemory
    : construirMemoriaCalibracionPourOver(brew, typeof poHistoryItems !== 'undefined' ? poHistoryItems : [], opts.histIdx ?? -1);

  const lines = [
    'Analiza esta sesión de café filtrado / Pour-Over en español como barista campeón de Brewers Cup:',
    `- Método/receta: ${brew.method || 'V60'}`,
    `- Grano: ${brew.bean || 'No especificado'}`,
    `- Dosis café: ${brew.dose}g · Agua objetivo: ${brew.targetWater}g · Vertido real: ${brew.finalWeight}g (Ratio real 1:${ratio})`,
    `- Tiempo total: ${brew.elapsed}s · Caudal pico: ${brew.peakFlow} g/s · Caudal promedio: ${brew.avgFlow} g/s`
  ];

  if (metrics) {
    lines.push(
      `- Cinética de vertido: peso a los ~45s=${metrics.bloomWeight45s.toFixed(1)}g${metrics.bloomPctDose ? ` (${metrics.bloomPctDose}x dosis)` : ''} · pulsos de vertido detectados=${metrics.pourPulses} · drawdown final desde último vertido ~${metrics.drawdownSec ?? '-'}s`
    );
  }
  if (sensory && (sensory.taste || sensory.note)) {
    lines.push(
      `- Evaluación sensorial del usuario: ${sensory.taste ? (GEMINI_POUROVER_TASTE_LABELS[sensory.taste] || sensory.taste) : 'Sin calificar'}${sensory.note ? ` · Nota: "${sensory.note}"` : ''}`
    );
  }
  if (beanCtx && beanCtx.name) {
    lines.push(
      `- Contexto del grano: ${[beanCtx.roaster, beanCtx.origin, beanCtx.variety, beanCtx.process, beanCtx.roastLevel, beanCtx.freshDays ? `${beanCtx.freshDays}d post-tueste` : ''].filter(Boolean).join(' · ') || beanCtx.name}`
    );
  }
  if (water) {
    lines.push(
      `- Agua RO preparada: ${water.profileLabel} (~${water.actualKh} ppm KH · ~${water.actualGh} ppm GH · ~${water.approxTds} ppm TDS)`
    );
  }
  if (poMem.length > 0) {
    lines.push('- Memoria de filtrados previos del mismo grano:');
    poMem.forEach((m) => lines.push(`  · ${m}`));
  }
  const playbookTxt = (opts.playbookText !== undefined) ? String(opts.playbookText || '').trim() : getActivePlaybookText();
  if (playbookTxt) {
    lines.push('', '=== REGLAS ESTUDIADAS DE TU BIBLIOTECA (PLAYBOOK) ===', playbookTxt);
  }
  if (pts) lines.push(`- Muestra curva peso/caudal (cada 5s): ${pts}`);
  lines.push('Evalúa bypass, velocidad de vertido/agitación, molienda (DF54 / M40 / Mavo R3 / Timemore Whirly), temperatura de hervidor y química de agua RO.');
  return lines.join('\n');
}

async function analizarPourOverConGemini(histIdx, forceRefresh = false) {
  if (typeof poHistoryItems === 'undefined' || !poHistoryItems[histIdx]) return;
  const brew = poHistoryItems[histIdx];
  const box = document.getElementById('poGeminiResultBox');
  const titleEl = document.getElementById('poGeminiTitle');
  const bodyEl = document.getElementById('poGeminiBody');
  if (!box || !bodyEl) return;
  box.hidden = false;
  if (titleEl) titleEl.textContent = `✨ Gemini · ${(brew.method || 'Pour-Over').toUpperCase()} (${brew.bean || 'Grano'})`;

  const domTaste = document.getElementById('poGeminiTasteSel')?.value || '';
  const domNote = document.getElementById('poGeminiNoteInp')?.value.trim() || '';
  const curSensory = (domTaste || domNote) ? { taste: domTaste, note: domNote } : (brew.sensory || null);

  const renderPoRes = (res) => {
    const d = res && res.data;
    if (!d) {
      bodyEl.innerHTML = `<pre style="white-space:pre-wrap;font-family:inherit;margin:0;">${escapeHtmlSafe(res.rawText || '')}</pre>`;
      return;
    }
    const findings = Array.isArray(d.key_findings) ? d.key_findings.map((x) => `<li>${escapeHtmlSafe(x)}</li>`).join('') : '';
    const recs = Array.isArray(d.recommendations) ? d.recommendations.map((x) => `<li>${escapeHtmlSafe(x)}</li>`).join('') : '';
    const corr = d.sensory_correlation ? `<div style="margin:6px 0 8px;padding:7px 9px;border-radius:7px;background:rgba(139,92,246,0.10);border:1px solid rgba(167,139,250,0.35);"><b>👅 Correlación sabor ↔ curva:</b> ${escapeHtmlSafe(d.sensory_correlation)}</div>` : '';
    const citesHtml = Array.isArray(res.citations) && res.citations.length > 0
      ? `<div style="margin-top:6px;font-size:11px;color:#7dd3fc;"><b>📚 Fuentes biblioteca:</b> ${res.citations.map((c) => escapeHtmlSafe(c.fileName)).join(' · ')}</div>`
      : '';
    bodyEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;align-items:center;">
        <b style="color:#fde68a;">${escapeHtmlSafe(d.verdict_title || 'Diagnóstico')}</b>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <span class="gemini-score-badge">Score: ${Number(d.score_overall || 0)}/100</span>
          <button type="button" class="ikape-mini-btn" style="font-size:10.5px;" onclick="analizarPourOverConGemini(${histIdx}, true)">🔄 Re-analizar</button>
        </div>
      </div>
      <p style="margin:0 0 8px;">${escapeHtmlSafe(d.diagnosis_summary || '')}</p>
      ${corr}
      ${findings ? `<b>🔎 Hallazgos:</b><ul style="margin:4px 0 8px 18px;">${findings}</ul>` : ''}
      ${recs ? `<b>🎯 Mejoras próximas:</b><ul style="margin:4px 0 8px 18px;">${recs}</ul>` : ''}
      <div><b>🫖 Vertido:</b> ${escapeHtmlSafe(d.pouring_tip || '')}</div>
      <div><b>⚙️ Molienda &amp; Agua:</b> ${escapeHtmlSafe(d.grind_water_tip || '')}</div>
      ${citesHtml}
    `;
  };

  const hasNewFeedback = Boolean(
    curSensory && JSON.stringify(curSensory) !== JSON.stringify((brew.geminiAnalysis && brew.geminiAnalysis.sensory) || null)
  );
  if (brew.geminiAnalysis && !forceRefresh && !hasNewFeedback) {
    renderPoRes(brew.geminiAnalysis);
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  brew.sensory = curSensory;
  const key = getStoredGeminiApiKey();
  const promptText = construirPromptAnalisisPourOver(brew, { sensory: curSensory, histIdx });
  if (!key) {
    const copied = await copiarTextoSeguro(promptText);
    bodyEl.innerHTML = `
      <div style="color:#fde68a;margin-bottom:6px;">⚠️ No hay Gemini API Key guardada. ${copied ? '✅ Prompt completo copiado al portapapeles.' : ''}</div>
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
      systemInstruction: 'Eres un juez experto de Brewers Cup y extracción Pour-Over. Correlaciona cinética de vertido (bloom, pulsos, drawdown), granulometría, temperatura, frescura del tueste, agua RO y sabor en taza. Responde exclusivamente en español claro y técnico.',
      responseSchema: GEMINI_POUROVER_SCHEMA
    });
    res.sensory = curSensory;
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
    GEMINI_INTERACTIONS_BETA_ENDPOINT,
    sanitizeGeminiModel,
    resolverMimeTypeBiblioteca,
    getActivePlaybookText,
    compilarPlaybookDesdePasadas,
    calcularMetricasFasesCurva,
    calcularMetricasFasesPourOver,
    construirMemoriaCalibracionEspresso,
    construirMemoriaCalibracionPourOver,
    construirSerieCurvaCompacta,
    construirPromptAnalisisExtraccion,
    construirPromptAnalisisPourOver,
    extractInteractionOutputText,
    extractInteractionCitations,
    parseGeminiAnalysisPayload,
    calcularCambiosSugeridosGemini
  };
}
