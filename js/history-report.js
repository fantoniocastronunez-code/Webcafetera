const fmtComma = (n) => Number(n).toFixed(1).replace('.', ',');

function mostrarToast(msg, color = '#10b981', durationMs = 3000) {
  const chartModalEl = document.getElementById('chartModal');
  if (chartModalEl && chartModalEl.open) return;
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.innerText = msg;
  toast.style.backgroundColor = color;
  toast.className = 'show';
  setTimeout(() => { toast.className = toast.className.replace('show', ''); }, durationMs);
}

let ultimaDosisPesada = parseFloat(localStorage.getItem('ikape_ultima_dosis')) || 0;
let dosisPorShot = JSON.parse(localStorage.getItem('ikape_dosis_historial')) || {};
let dosisRegistrada = (ultimaDosisPesada > 0 && localStorage.getItem('ikape_dosis_registrada') === '1');
let lastStatusData = null;
let cachedPidSettings = null;
try {
  cachedPidSettings = JSON.parse(localStorage.getItem('esp32_last_pid_settings') || 'null');
} catch { cachedPidSettings = null; }
let lastPidCacheSig = '';
let lastTopHistorySig = globalHistory.length > 0 ? calcHistorySig(globalHistory[0]) : null;
let initialHistoryLoaded = false;
let pendingLinkDose = false;
let pendingShotMeta = null;
let historyRetryTimer = null;
let metaPorShot = JSON.parse(localStorage.getItem('shot_meta_historial')) || {};

function getShotEpochSec(log) {
  if (!log) return 0;
  const rawTs = Number(log.ts || 0);
  if (Number.isFinite(rawTs) && rawTs > 1700000000) return Math.floor(rawTs);
  const iso = log.recordedAt || (log.savedMeta && log.savedMeta.recordedAt) || '';
  if (iso) {
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > 1700000000000) return Math.floor(ms / 1000);
  }
  return 0;
}

function syncShotTimestampFields(entry) {
  if (!entry) return entry;
  const ep = getShotEpochSec(entry);
  if (ep > 1700000000) {
    entry.ts = ep;
    const iso = new Date(ep * 1000).toISOString();
    entry.recordedAt = iso;
    if (entry.savedMeta && typeof entry.savedMeta === 'object') {
      entry.savedMeta.recordedAt = iso;
    }
  } else {
    entry.ts = 0;
    entry.recordedAt = '';
    if (entry.savedMeta && typeof entry.savedMeta === 'object' && entry.savedMeta.recordedAt) {
      delete entry.savedMeta.recordedAt;
    }
  }
  return entry;
}

function compareShotsNewestFirst(a, b) {
  const ta = getShotEpochSec(a);
  const tb = getShotEpochSec(b);
  const aHasTs = ta > 1700000000;
  const bHasTs = tb > 1700000000;
  if (aHasTs !== bHasTs) return bHasTs ? 1 : -1;
  if (aHasTs && ta !== tb) return tb - ta;
  const ia = Number((a && a.id) || 0);
  const ib = Number((b && b.id) || 0);
  if (ib !== ia) return ib - ia;
  return Number((b && b.duration) || 0) - Number((a && a.duration) || 0);
}

function sanitizeCollidingMidnightTimestamps(list) {
  if (!Array.isArray(list) || list.length <= 1) return false;
  const counts = new Map();
  list.forEach((item) => {
    const ep = getShotEpochSec(item);
    if (ep > 1700000000) counts.set(ep, (counts.get(ep) || 0) + 1);
  });
  let changed = false;
  counts.forEach((cnt, ep) => {
    if (cnt < 2) return;
    const d = new Date(ep * 1000);
    if (d.getHours() === 0 && d.getMinutes() === 0) {
      list.forEach((item) => {
        if (getShotEpochSec(item) === ep) {
          item.ts = 0;
          item.recordedAt = '';
          if (item.savedMeta && typeof item.savedMeta === 'object') delete item.savedMeta.recordedAt;
          changed = true;
        }
      });
    }
  });
  return changed;
}

function isSameShotRecord(a, b) {
  if (!a || !b) return false;
  if (Boolean(a.isSteam) !== Boolean(b.isSteam)) return false;
  const ta = getShotEpochSec(a);
  const tb = getShotEpochSec(b);
  if (ta > 1700000000 && tb > 1700000000 && Math.abs(ta - tb) > 180) return false;
  if (Number(a.id || 0) > 0 && Number(b.id || 0) > 0) {
    if (Number(a.id) !== Number(b.id)) return false;
    return Math.abs(Number(a.duration || 0) - Number(b.duration || 0)) <= 1.5
      && Math.abs(Number(a.maxP || 0) - Number(b.maxP || 0)) <= 1.5;
  }
  const sa = calcHistorySig(a);
  const sb = calcHistorySig(b);
  if (sa && sb && sa === sb) return true;
  if (Math.abs(Number(a.duration || 0) - Number(b.duration || 0)) > 1.0) return false;
  if (Math.abs(Number(a.maxP || 0) - Number(b.maxP || 0)) > 0.8) return false;
  if (Math.abs(Number(a.maxT || 0) - Number(b.maxT || 0)) > 1.5) return false;
  return true;
}

function calcHistorySig(log) {
  if (!log) return '';
  if (log.sig) return String(log.sig);
  const tArr = Array.isArray(log.temp) ? log.temp : [];
  const wArr = Array.isArray(log.weight) ? log.weight : [];
  const maxW = wArr.length ? Math.max(...wArr).toFixed(1) : '0.0';
  const firstT = tArr.length ? Number(tArr[0] || 0).toFixed(1) : '';
  const lastT = tArr.length ? Number(tArr[tArr.length - 1] || 0).toFixed(1) : '';
  return `${log.isSteam ? 1 : 0}-${Number(log.duration || 0).toFixed(1)}-${log.count}-${Number(log.maxT || 0).toFixed(1)}-${Number(log.maxP || 0).toFixed(1)}-${maxW}-${firstT}-${lastT}`;
}

function formatearFechaHoraShot(isoStr, corto = false) {
  if (!isoStr) return '';
  let parsed = isoStr;
  if (typeof isoStr === 'number' || /^\d+$/.test(String(isoStr).trim())) {
    const num = Number(isoStr);
    if (Number.isFinite(num) && num >= 1700000000 && num < 10000000000) {
      parsed = num * 1000;
    } else {
      parsed = num;
    }
  }
  const d = new Date(parsed);
  if (Number.isNaN(d.getTime()) || d.getTime() < 1700000000000) return '';
  const pad2 = (n) => String(n).padStart(2, '0');
  const fecha = corto
    ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`
    : `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const hora = corto
    ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    : `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  return `${fecha} ${hora}`;
}

function persistirHistorialLocal() {
  globalHistory.forEach((item) => syncShotTimestampFields(item));
  sanitizeCollidingMidnightTimestamps(globalHistory);
  globalHistory = (Array.isArray(globalHistory) ? globalHistory : [])
    .slice()
    .sort(compareShotsNewestFirst)
    .slice(0, MAX_CACHED_HISTORY);
  const nextDosis = {};
  const nextMeta = {};
  globalHistory.forEach((item, idx) => {
    if (!item) return;
    if (!item.sig) item.sig = calcHistorySig(item);
    const dVal = parseFloat(item.savedDose !== undefined ? item.savedDose : dosisPorShot[idx]);
    if (!item.isSteam && dVal > 0) {
      item.savedDose = dVal.toFixed(1);
      nextDosis[idx] = item.savedDose;
    }
    let mVal = item.savedMeta || metaPorShot[idx] || null;
    const isGold = Boolean(item.isGolden || (mVal && mVal.isGolden));
    if (isGold && !item.isSteam) {
      item.isGolden = true;
      if (!mVal) mVal = {};
      mVal.isGolden = true;
    } else {
      item.isGolden = false;
      if (mVal && mVal.isGolden) mVal.isGolden = false;
    }
    if (!item.isSteam && mVal) {
      if (item.recordedAt) mVal.recordedAt = item.recordedAt;
      else if (mVal.recordedAt) delete mVal.recordedAt;
      item.savedMeta = mVal;
      nextMeta[idx] = mVal;
    }
  });
  dosisPorShot = nextDosis;
  metaPorShot = nextMeta;
  try {
    localStorage.setItem('esp32_history_cache', JSON.stringify(globalHistory));
    localStorage.setItem('ikape_dosis_historial', JSON.stringify(dosisPorShot));
    localStorage.setItem('shot_meta_historial', JSON.stringify(metaPorShot));
  } catch (err) {
    console.warn('No se pudo persistir historial completo en caché:', err);
  }
}

const SHOT_OVERRIDES_STORAGE_KEY = 'esp_shot_overrides_v1';

function _leerShotOverridesLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(SHOT_OVERRIDES_STORAGE_KEY) || '{}');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch {
    return {};
  }
}

function registrarOverrideShotNube(item, patch = {}) {
  if (!item || item.isSteam) return;
  const sig = item.sig || calcHistorySig(item);
  if (!sig) return;
  const map = _leerShotOverridesLocal();
  const prev = (map[sig] && typeof map[sig] === 'object') ? map[sig] : {};
  map[sig] = { ...prev, ...patch, updatedAt: Date.now() };
  const trimmed = Object.fromEntries(
    Object.entries(map)
      .sort((a, b) => Number((b[1] && b[1].updatedAt) || 0) - Number((a[1] && a[1].updatedAt) || 0))
      .slice(0, 40)
  );
  try {
    localStorage.setItem(SHOT_OVERRIDES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch { }
  if (typeof programarSyncEcosistema === 'function') {
    programarSyncEcosistema('shotOverrides');
  }
}

function aplicarOverridesShotsDesdeNube() {
  if (!Array.isArray(globalHistory) || globalHistory.length === 0) return false;
  const map = _leerShotOverridesLocal();
  if (Object.keys(map).length === 0) return false;
  let changed = false;
  globalHistory.forEach((item, idx) => {
    if (!item || item.isSteam) return;
    const sig = item.sig || calcHistorySig(item);
    const ov = map[sig];
    if (!ov || typeof ov !== 'object') return;
    if (ov.isGolden !== undefined && Boolean(item.isGolden) !== Boolean(ov.isGolden)) {
      item.isGolden = Boolean(ov.isGolden);
      if (!item.savedMeta) item.savedMeta = {};
      item.savedMeta.isGolden = Boolean(ov.isGolden);
      metaPorShot[idx] = item.savedMeta;
      changed = true;
    }
    if (ov.savedDose !== undefined) {
      const dStr = (ov.savedDose && Number(ov.savedDose) > 0) ? Number(ov.savedDose).toFixed(1) : '';
      if (dStr && item.savedDose !== dStr) {
        item.savedDose = dStr;
        dosisPorShot[idx] = dStr;
        changed = true;
      } else if (ov.savedDose === null && item.savedDose) {
        delete item.savedDose;
        delete dosisPorShot[idx];
        changed = true;
      }
    }
    if (ov.geminiAnalysis && (!item.savedMeta || !item.savedMeta.geminiAnalysis)) {
      if (!item.savedMeta) item.savedMeta = {};
      item.savedMeta.geminiAnalysis = ov.geminiAnalysis;
      metaPorShot[idx] = item.savedMeta;
      changed = true;
    }
  });
  if (changed) {
    persistirHistorialLocal();
    if (typeof renderHistoryCards === 'function') renderHistoryCards();
  }
  return changed;
}

function mergeAndSortGlobalHistory(incomingShots, opts = {}) {
  const {
    liveShotMode = false,
    nowIso = new Date().toISOString(),
    allowApproxMatch = false,
    preferIncomingFinalW = false
  } = opts;

  const pool = [];
  const mergeOne = (raw, isIncoming, idxInBatch) => {
    if (!raw || Number(raw.count || (Array.isArray(raw.temp) ? raw.temp.length : 0)) <= 0) return { added: false, tasteChangedIdx: -1 };
    const isSteam = Boolean(raw.isSteam);
    const dur = Number(raw.duration || 0);
    const maxP = Number(raw.maxP || 0);
    if (!isSteam && (dur < 14 || maxP < 4.0)) return { added: false, tasteChangedIdx: -1 };

    const cand = { ...raw };
    cand.id = Number(cand.id || 0);
    cand.isSteam = isSteam;
    cand.isGolden = Boolean(cand.isGolden || (cand.savedMeta && cand.savedMeta.isGolden));
    cand.duration = Number(dur.toFixed(1));
    cand.maxT = Number(Number(cand.maxT || 0).toFixed(1));
    cand.maxP = Number(maxP.toFixed(1));
    cand.temp = Array.isArray(cand.temp) ? cand.temp : [];
    cand.pres = Array.isArray(cand.pres) ? cand.pres : [];
    cand.weight = Array.isArray(cand.weight) ? cand.weight : [];
    const candCurveMaxW = cand.weight.length ? Math.max(...cand.weight.map((v) => Number(v || 0))) : 0;
    const candRawFinalW = Number(cand.finalW || 0);
    cand.finalW = isSteam ? 0 : Number(Math.max(candRawFinalW, candCurveMaxW, 0).toFixed(1));
    cand.count = Number(cand.count || Math.max(cand.temp.length, cand.pres.length, cand.weight.length));
    cand.dose = Number(Number(cand.dose || cand.savedDose || 0).toFixed(1));
    if (!isSteam && cand.dose > 0 && !cand.savedDose) cand.savedDose = cand.dose.toFixed(1);
    cand.bean = String(cand.bean || (cand.savedMeta && cand.savedMeta.bean) || '').trim();
    syncShotTimestampFields(cand);

    if (isIncoming && liveShotMode && idxInBatch === 0 && getShotEpochSec(cand) === 0) {
      const liveIso = (pendingShotMeta && pendingShotMeta.recordedAt) ? pendingShotMeta.recordedAt : nowIso;
      cand.recordedAt = liveIso;
      syncShotTimestampFields(cand);
    }

    if (isIncoming && cand.taste) {
      aplicarTasteRemotoEnEntry(cand, cand.taste);
    }

    cand.sig = calcHistorySig(cand);

    let matchIdx = pool.findIndex((ex) => isSameShotRecord(ex, cand) || (allowApproxMatch && esMismoShotApprox(ex, cand)));
    if (matchIdx < 0) {
      if (isIncoming && liveShotMode && idxInBatch === 0) {
        if (pendingLinkDose && !cand.isSteam && ultimaDosisPesada > 0) {
          cand.savedDose = ultimaDosisPesada.toFixed(1);
          cand.dose = Number(cand.savedDose);
        }
        if (!cand.isSteam && pendingShotMeta) {
          cand.savedMeta = { ...pendingShotMeta, recordedAt: cand.recordedAt || pendingShotMeta.recordedAt || nowIso };
          if (cand.savedMeta.bean && !cand.bean) cand.bean = cand.savedMeta.bean;
          syncShotTimestampFields(cand);
        }
      }
      pool.push(cand);
      return { added: true, tasteChangedIdx: -1 };
    }

    const ex = pool[matchIdx];
    const exEp = getShotEpochSec(ex);
    const cEp = getShotEpochSec(cand);
    if (cEp > 1700000000 && exEp <= 1700000000) {
      ex.ts = cEp;
      syncShotTimestampFields(ex);
    } else if (cEp > 1700000000 && exEp > 1700000000 && cand.id > 0 && ex.id === 0 && Math.abs(cEp - exEp) <= 180) {
      ex.ts = cEp;
      syncShotTimestampFields(ex);
    }
    if (cand.id > 0 && (ex.id === 0 || !exEp || !cEp || Math.abs(cEp - exEp) <= 180)) {
      ex.id = cand.id;
    }
    if (!ex.isSteam && cand.dose > 0 && !(Number(ex.savedDose || ex.dose || 0) > 0)) {
      ex.dose = cand.dose;
      ex.savedDose = cand.dose.toFixed(1);
    }
    if (cand.bean && (!ex.bean || cand.bean.length > ex.bean.length)) {
      ex.bean = cand.bean;
    }
    if (cand.isGolden) {
      ex.isGolden = true;
      if (!ex.savedMeta) ex.savedMeta = {};
      ex.savedMeta.isGolden = true;
    }
    if (cand.savedMeta && !ex.savedMeta) {
      ex.savedMeta = { ...cand.savedMeta };
    } else if (cand.savedMeta && ex.savedMeta) {
      if (cand.savedMeta.geminiAnalysis && !ex.savedMeta.geminiAnalysis) ex.savedMeta.geminiAnalysis = cand.savedMeta.geminiAnalysis;
      if (cand.savedMeta.tasteFeedback && !ex.savedMeta.tasteFeedback) ex.savedMeta.tasteFeedback = cand.savedMeta.tasteFeedback;
      if (cand.savedMeta.bean && !ex.savedMeta.bean) ex.savedMeta.bean = cand.savedMeta.bean;
    }
    let tasteChanged = false;
    if (cand.taste && aplicarTasteRemotoEnEntry(ex, cand.taste)) tasteChanged = true;
    if (!ex.isSteam) {
      const exCurveMaxW = Array.isArray(ex.weight) && ex.weight.length ? Math.max(...ex.weight.map((v) => Number(v || 0))) : 0;
      const exFinalW = Number(Math.max(Number(ex.finalW || 0), exCurveMaxW, 0).toFixed(1));
      const cFinalW = Number(cand.finalW || 0);
      if (cFinalW > 0 && ((preferIncomingFinalW && Math.abs(cFinalW - exFinalW) > 0.05) || cFinalW > exFinalW + 0.05)) {
        ex.finalW = cFinalW;
      } else {
        ex.finalW = exFinalW;
      }
    }
    if (cand.count > ex.count && cand.temp.length > 0) {
      ex.temp = cand.temp;
      ex.pres = cand.pres;
      ex.weight = cand.weight;
      ex.count = cand.count;
      ex.duration = cand.duration;
      ex.maxT = cand.maxT;
      ex.maxP = cand.maxP;
      ex.sig = calcHistorySig(ex);
    } else if (preferIncomingFinalW && cand.duration > 0.5 && Math.abs(cand.duration - Number(ex.duration || 0)) > 0.05 && cand.count >= ex.count) {
      ex.duration = cand.duration;
      ex.sig = calcHistorySig(ex);
    }
    return { added: false, tasteChangedIdx: tasteChanged ? matchIdx : -1 };
  };

  if (Array.isArray(globalHistory)) {
    globalHistory.forEach((item, idx) => {
      if (!item) return;
      if (!item.savedDose && dosisPorShot[idx]) item.savedDose = dosisPorShot[idx];
      if (!item.savedMeta && metaPorShot[idx]) item.savedMeta = metaPorShot[idx];
      mergeOne(item, false, idx);
    });
  }

  let addedCount = 0;
  let tasteUpdated = false;
  if (Array.isArray(incomingShots)) {
    incomingShots.forEach((item, idx) => {
      const res = mergeOne(item, true, idx);
      if (res.added) addedCount++;
      if (res.tasteChangedIdx >= 0) tasteUpdated = true;
    });
  }

  sanitizeCollidingMidnightTimestamps(pool);
  pool.sort(compareShotsNewestFirst);

  const prevSigs = Array.isArray(globalHistory) ? globalHistory.map((g) => `${calcHistorySig(g)}@${getShotEpochSec(g)}@${Number(g.finalW || 0).toFixed(1)}`).join('|') : '';
  globalHistory = pool.slice(0, MAX_CACHED_HISTORY);
  const nextSigs = globalHistory.map((g) => `${calcHistorySig(g)}@${getShotEpochSec(g)}@${Number(g.finalW || 0).toFixed(1)}`).join('|');
  const changed = addedCount > 0 || tasteUpdated || prevSigs !== nextSigs;
  if (changed) {
    persistirHistorialLocal();
  }
  aplicarOverridesShotsDesdeNube();
  return { addedCount, tasteUpdated, changed };
}

async function limpiarCacheHistorial() {
  if (!confirm('¿Vaciar las extracciones guardadas en el caché de este navegador?')) return;
  const clearDevices = confirm('¿Vaciar también el historial guardado en la cafetera (.189) y en la pantalla HMI 7"?\n(Aceptar = limpia Web + HMI + Oster · Cancelar = limpia solo este navegador)');
  globalHistory = [];
  dosisPorShot = {};
  metaPorShot = {};
  lastTopHistorySig = '__EMPTY__';
  localStorage.removeItem('esp32_history_cache');
  localStorage.removeItem('ikape_dosis_historial');
  localStorage.removeItem('shot_meta_historial');
  renderHistoryCards();
  if (clearDevices) {
    try { await fetch('http://192.168.1.189/clearHistory'); } catch { }
    try {
      const baseUrl = await resolverUrlHmi7B(false);
      if (baseUrl) await fetch(`${baseUrl}/syncHistory?clear=1`, { method: 'POST' });
    } catch { }
    mostrarToast('Historial limpiado en Web, cafetera (.189) y HMI 7"', '#10b981', 3000);
  } else {
    mostrarToast('Caché de extracciones limpiado (navegador)', '#94a3b8', 2200);
  }
}

// Reconstruir y ordenar historial local al arranque para evitar desorden o fechas 00:00 heredadas
if (globalHistory.length > 0) {
  mergeAndSortGlobalHistory([], { liveShotMode: false });
}

let wasSteamOn = false;
let liveExtraction = null;
let liveDismissedByUser = false;
let chartModalMode = 'history'; // 'history' | 'live' | 'post_shot'
let liveAutoClosePinned = false;
let autoCloseTimeoutId = null;
let autoCloseCountdownId = null;
let autoCloseRemainingSec = 0;
let activeReportLog = null;
let activeReportMeta = null;
let activeReportDosis = 0;

function calcularAnalisisShot(log, dosis) {
  const n = (log && log.temp) ? log.temp.length : 0;
  const weights = (log && log.weight && log.weight.length === n) ? log.weight : Array(n).fill(0);
  const temps = (log && log.temp) ? log.temp : [];
  const press = (log && log.pres && log.pres.length === n) ? log.pres : Array(n).fill(0);

  // Caudal instantáneo suavizado (g/s) desde las muestras de 0.5s
  const flowArr = [];
  let prevSmoothFlow = 0;
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      flowArr.push(0);
      continue;
    }
    const backIdx = Math.max(0, i - 2);
    const dt = (i - backIdx) * 0.5;
    let rawF = dt > 0 ? (weights[i] - weights[backIdx]) / dt : 0;
    if (rawF < 0 || rawF > 15) rawF = 0;
    const sm = i === 1 ? rawF : (prevSmoothFlow * 0.5 + rawF * 0.5);
    prevSmoothFlow = sm;
    flowArr.push(sm);
  }

  // Ratio punto a punto (1 : peso / dosis)
  const ratioArr = (dosis > 0) ? weights.map((w) => Math.max(0, w) / dosis) : Array(n).fill(0);

  // Métricas térmicas
  const validTemps = temps.filter((t) => t > 0);
  const minTVal = validTemps.length ? Math.min(...validTemps) : 0;
  const maxTVal = validTemps.length ? Math.max(...validTemps) : 0;
  const avgTVal = validTemps.length ? (validTemps.reduce((a, b) => a + b, 0) / validTemps.length) : 0;
  const deltaTVal = validTemps.length ? (maxTVal - minTVal) : 0;

  // Métricas de presión
  const activePress = press.filter((p) => p > 1.5);
  const mainPress = press.filter((p) => p >= 4.0);
  const avgPVal = activePress.length ? (activePress.reduce((a, b) => a + b, 0) / activePress.length) : 0;
  const avgPMain = mainPress.length ? (mainPress.reduce((a, b) => a + b, 0) / mainPress.length) : 0;
  const mainPresSec = mainPress.length * 0.5;
  let peakPVal = 0, peakPIdx = -1;
  for (let i = 0; i < n; i++) {
    if (press[i] > peakPVal) {
      peakPVal = press[i];
      peakPIdx = i;
    }
  }

  // Métricas de peso, 1ª gota (1ª lectura de peso desde bomba ON), caudal y ratio
  const curveMaxW = weights.length ? Math.max(...weights) : 0;
  const endW = weights.length ? weights[weights.length - 1] : 0;
  const rawFinalW = Number((log && log.finalW) || 0);
  const finalW = (rawFinalW > curveMaxW) ? rawFinalW : curveMaxW;
  const maxW = finalW;
  // Usa >= 0.2g o >= 0.1g sostenido en 2 muestras seguidas (evita falsos disparos por vibración de 0.1g aislado)
  let firstDropIdx = -1;
  for (let i = 0; i < weights.length; i++) {
    const w = Number(weights[i] || 0);
    if (w >= 0.2) { firstDropIdx = i; break; }
    if (w >= 0.1 && i + 1 < weights.length && Number(weights[i + 1] || 0) >= 0.1) {
      firstDropIdx = i;
      break;
    }
  }
  const firstDropSec = firstDropIdx >= 0 ? firstDropIdx * 0.5 : null;
  // Detecta si la Timemore retuvo 0.0g por filtro/auto-zero interno y luego saltó de golpe (ventana hasta +1.0s)
  const prevDropW = firstDropIdx > 0 ? Number(weights[firstDropIdx - 1] || 0) : 0;
  const atDropW = firstDropIdx >= 0 ? Number(weights[firstDropIdx] || 0) : 0;
  const nextDropW = (firstDropIdx >= 0 && firstDropIdx + 1 < weights.length) ? Number(weights[firstDropIdx + 1] || 0) : atDropW;
  const next2DropW = (firstDropIdx >= 0 && firstDropIdx + 2 < weights.length) ? Number(weights[firstDropIdx + 2] || 0) : nextDropW;
  const step0G = atDropW - prevDropW;
  const step1G = nextDropW - atDropW;
  const step2G = next2DropW - nextDropW;
  const firstDropJumpG = firstDropIdx >= 0 ? Math.max(step0G, step1G, step2G) : 0;
  const firstDropMayLag = firstDropIdx >= 0 && (step0G >= 0.5 || step1G >= 1.2 || step2G >= 1.2);
  const flowTimeSec = (firstDropIdx >= 0 && n > firstDropIdx) ? Math.max(0.5, (n - 1 - firstDropIdx) * 0.5) : 0;
  const avgFlow = (firstDropIdx >= 0 && flowTimeSec > 0) ? Math.max(0, (curveMaxW - Math.max(0, weights[firstDropIdx])) / flowTimeSec) : 0;
  const peakFlow = flowArr.length ? Math.max(...flowArr) : 0;
  const finalRatio = (dosis > 0 && maxW > 0) ? (maxW / dosis) : 0;
  const ebfPct = (dosis > 0 && maxW > 0) ? ((dosis / maxW) * 100) : 0;

  // Hitos de ratio (1:1, 1:1.5, 1:2, 1:2.5, 1:3)
  const ratioMilestones = [];
  if (dosis > 0 && maxW > 0) {
    [1.0, 1.5, 2.0, 2.5, 3.0].forEach((targetR) => {
      const idx = ratioArr.findIndex((r) => r >= targetR);
      if (idx >= 0) {
        ratioMilestones.push({ targetR, idx, sec: idx * 0.5 });
      }
    });
  }

  return {
    n, weights, temps, press, flowArr, ratioArr,
    minTVal, maxTVal, avgTVal, deltaTVal,
    avgPVal, avgPMain, mainPresSec, peakPVal, peakPIdx,
    maxW, finalW, curveMaxW, endW, firstDropIdx, firstDropSec, firstDropMayLag, firstDropJumpG, flowTimeSec,
    avgFlow, peakFlow, finalRatio, ebfPct, ratioMilestones
  };
}

function construirDiagnosticoDesdeStatus(d, shot, dosis) {
  const tiempo = Number(d.tiempo || (shot ? shot.duration : 0) || 0);
  const maxP = Number(d.peakP || (shot ? shot.maxP : 0) || 0);
  const peso = Number(d.peso !== undefined ? d.peso : (shot ? shot.maxW : 0) || 0);
  const expT = Number(d.expTime || (shot ? shot.expTime : 30) || 30);
  const tWeight = Number(d.tWeight || (shot ? shot.tWeight : 0) || 0);
  const sTemp = Number(d.sTemp || 0);
  const sPres = Number(d.sPres || 0);
  const sawPressure = shot ? (shot.sawSmartTimer || maxP > 1.5) : (maxP > 1.5 || tiempo > 0.1);

  if (!sawPressure && tiempo <= 5.0) {
    return {
      status: 'purge',
      badge: '💧 PURGA FINALIZADA',
      shortBadge: '💧 Purga',
      summary: `Purga breve de agua sin resistencia de café (${tiempo.toFixed(1)}s | Máx ${maxP.toFixed(1)} bar).`,
      adjustment: 'No requiere ajuste ni se registra como extracción en el historial.',
      detail: 'Enjuague o purga rápida',
      toastText: `Purga finalizada (${tiempo.toFixed(1)}s)`,
      source: 'web'
    };
  }

  const detailParts = [`Real: ${tiempo.toFixed(1)}s${peso > 0 ? ' / ' + peso.toFixed(1) + 'g' : ''}`];
  if (d.extMode == 1) {
    detailParts.unshift(`Meta: ${expT}s${tWeight > 0 ? ' / ' + tWeight.toFixed(1) + 'g' : ''}`);
  }
  if (sTemp > 0 || sPres > 0) detailParts.push(`Nota T:${sTemp}% P:${sPres}%`);
  const detail = detailParts.join(' · ');

  if (d.extMode == 1 && d.hasAdvice == 1) {
    const recNum = fmtComma(d.recGrind !== undefined ? d.recGrind : d.grind);
    const prevNum = fmtComma(d.prevGrind !== undefined ? d.prevGrind : d.grind);
    const delta = Number(d.grindDelta || 0);
    const um = Number(d.grindUm || 0);
    const reason = d.grindReason || 'OK';

    if (reason === 'REVISAR PREP') {
      return {
        status: 'bad',
        badge: '⚠ SHOT MAL · REVISAR PREPARACIÓN',
        shortBadge: `⚠ Revisar prep · ${prevNum}`,
        summary: `Shot demasiado rápido con baja presión (${tiempo.toFixed(1)}s | P.Pico ${maxP.toFixed(1)} bar) — posible canalización.`,
        adjustment: `No cambies la molienda (mantén DF54 en ${prevNum}): revisa distribución, nivelado y compactación.`,
        detail,
        toastText: `${reason} (${tiempo.toFixed(1)}s | P.Pico ${maxP.toFixed(1)}bar): Mantén DF54 en ${prevNum}`,
        source: 'esp32'
      };
    }
    if (reason === 'FLUJO BAJO') {
      return {
        status: 'bad',
        badge: '⚠ SHOT MAL · FLUJO BAJO',
        shortBadge: `⚠ Flujo bajo · ${prevNum}`,
        summary: `Extracción lenta sin alcanzar presión óptima (${tiempo.toFixed(1)}s | P.Pico ${maxP.toFixed(1)} bar).`,
        adjustment: `Mantén DF54 en ${prevNum} y revisa preparación de la pastilla o entrada de agua.`,
        detail,
        toastText: `${reason} (${tiempo.toFixed(1)}s | P.Pico ${maxP.toFixed(1)}bar): Mantén DF54 en ${prevNum}`,
        source: 'esp32'
      };
    }
    if (Math.abs(delta) < 0.01) {
      return {
        status: 'good',
        badge: '✔ SHOT BIEN · ÓPTIMO',
        shortBadge: `✔ Óptimo · Mantén ${prevNum}`,
        summary: `¡Shot óptimo! (${tiempo.toFixed(1)}s | P.Pico ${maxP.toFixed(1)} bar${peso > 0 ? ` | ${peso.toFixed(1)}g` : ''}${dosis > 0 && peso > 0 ? ` | 1:${(peso / dosis).toFixed(2)}` : ''}).`,
        adjustment: `Sin ajuste necesario: mantén la molienda DF54 en ${prevNum}.`,
        detail,
        toastText: `¡Shot Óptimo (${tiempo.toFixed(1)}s | ${maxP.toFixed(1)}bar)! Mantén DF54 en ${prevNum}`,
        source: 'esp32'
      };
    }
    if (delta > 0) {
      return {
        status: 'adjust',
        badge: reason === 'MUY FINO' ? '▲ SHOT LENTO (MUY FINO) · SUBIR MOLIENDA' : '▲ SHOT LENTO · SUBIR MOLIENDA',
        shortBadge: `▲ Subir a ${recNum} (+${fmtComma(delta)})`,
        summary: `El shot salió lento (${tiempo.toFixed(1)}s vs meta ${expT}s | P.Pico ${maxP.toFixed(1)} bar).`,
        adjustment: `Ajuste aplicado: sube DF54 de ${prevNum} a ${recNum} (+${fmtComma(delta)} / +${um}µm) [Guardado].`,
        detail,
        toastText: `${reason} (${tiempo.toFixed(1)}s | ${maxP.toFixed(1)}bar): Sube a ${recNum} (+${fmtComma(delta)} / +${um}µm) [Guardado]`,
        source: 'esp32'
      };
    }
    return {
      status: 'adjust',
      badge: reason === 'P.BAJA' ? '▼ SHOT RÁPIDO (P. BAJA) · BAJAR MOLIENDA' : '▼ SHOT RÁPIDO · BAJAR MOLIENDA',
      shortBadge: `▼ Bajar a ${recNum} (${fmtComma(delta)})`,
      summary: `El shot salió rápido (${tiempo.toFixed(1)}s vs meta ${expT}s | P.Pico ${maxP.toFixed(1)} bar).`,
      adjustment: `Ajuste aplicado: baja DF54 de ${prevNum} a ${recNum} (${fmtComma(delta)} / ${um}µm) [Guardado].`,
      detail,
      toastText: `${reason} (${tiempo.toFixed(1)}s | ${maxP.toFixed(1)}bar): Baja a ${recNum} (${fmtComma(delta)} / ${um}µm) [Guardado]`,
      source: 'esp32'
    };
  }

  const fallbackLog = {
    isSteam: false,
    duration: tiempo,
    maxT: shot ? Math.max(...shot.temp, Number(d.actual || 0)) : Number(d.actual || 0),
    maxP: maxP,
    temp: shot ? shot.temp : [Number(d.actual || 0)],
    pres: shot ? shot.pres : [maxP],
    weight: shot ? shot.weight : [peso]
  };
  const fallbackStats = calcularAnalisisShot(fallbackLog, dosis);
  const fallbackMeta = {
    extMode: d.extMode,
    expTime: expT,
    tWeight,
    grind: d.grind,
    sTemp,
    sPres
  };
  return construirDiagnosticoShot(fallbackLog, fallbackStats, fallbackMeta, dosis);
}

function construirDiagnosticoShot(log, stats, meta, dosis) {
  if (log && log.isSteam) {
    return {
      status: 'steam',
      badge: '💨 SESIÓN DE VAPOR',
      shortBadge: '💨 Vapor',
      summary: `Vaporización registrada (${Number(log.duration || 0).toFixed(1)}s | Máx ${log.maxT}°C).`,
      adjustment: 'No aplica ajuste de molienda.',
      detail: `Duración ${Number(log.duration || 0).toFixed(1)}s`,
      toastText: '',
      source: 'web'
    };
  }

  if (meta && meta.diag && meta.diag.source === 'esp32') {
    return meta.diag;
  }

  const dur = Number((log && log.duration) || 0);
  const peakP = Number((stats && stats.peakPVal) || (log && log.maxP) || 0);
  const expT = Number((meta && meta.expTime) || 30);
  const sTemp = Number((meta && meta.sTemp) || 0);
  const sPres = Number((meta && meta.sPres) || 0);
  const curGrind = (meta && meta.grind !== undefined) ? fmtComma(meta.grind) : null;
  const ratioTxt = (dosis > 0 && stats && stats.finalRatio > 0) ? ` | 1:${stats.finalRatio.toFixed(2)}` : '';
  const yieldTxt = (stats && stats.maxW > 0) ? ` | ${stats.maxW.toFixed(1)}g` : '';
  const detailParts = [`Real: ${dur.toFixed(1)}s${yieldTxt}`, `P.Pico: ${peakP.toFixed(1)} bar`];
  if (sTemp > 0 || sPres > 0) detailParts.push(`Nota T:${sTemp}% P:${sPres}%`);
  const detail = detailParts.join(' · ');

  if (dur <= 5 || peakP < 1.5) {
    return {
      status: 'bad',
      badge: '⚠ SHOT INCOMPLETO',
      shortBadge: '⚠ Incompleto',
      summary: `Extracción muy corta o sin resistencia suficiente (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)} bar).`,
      adjustment: 'Verifica dosis, preparación del portafiltro y tiempo de bomba.',
      detail,
      toastText: `Shot incompleto (${dur.toFixed(1)}s | ${peakP.toFixed(1)}bar)`,
      source: 'web'
    };
  }

  // Evaluación dedicada para Perfiles Sprofiler.io (extMode == 2):
  // Los perfiles de palanca/blooming duran naturalmente 32-55s; se evalúan por caudal real y estabilidad, no por expTime de BBW.
  if (Number(meta?.extMode) === 2) {
    const spName = (meta?.spName || lastStatusData?.spName || 'Perfil JSON');
    const avgFlow = Number(stats?.avgFlow || (dur > 0 && stats?.maxW > 0 ? stats.maxW / dur : 0));
    const firstDrop = Number(stats?.firstDropSec || 0);
    const postDropSec = Math.max(1, dur - firstDrop);
    const effFlow = (stats?.maxW > 0) ? (stats.maxW / postDropSec) : avgFlow;
    const spDetail = `${spName} · ${dur.toFixed(1)}s${yieldTxt}${ratioTxt} · Q ${effFlow.toFixed(2)} g/s · Pico ${peakP.toFixed(1)}b`;

    if (effFlow > 0 && effFlow < 0.75 && dur > 48) {
      const nextG = (meta?.grind !== undefined) ? fmtComma(Math.min(9.0, Number(meta.grind) + 0.1)) : null;
      return {
        status: 'adjust',
        badge: `📂 ${spName.toUpperCase()} · FLUJO ALGO RESTRINGIDO`,
        shortBadge: '📂 Perfil · Un toque más grueso',
        summary: `Perfil ejecutado (${dur.toFixed(1)}s${yieldTxt}${ratioTxt} | Flujo post-gota ${effFlow.toFixed(2)} g/s | Pico ${peakP.toFixed(1)} bar).`,
        adjustment: `En perfiles declinantes un tiempo largo es normal, pero el flujo final cayó lento. Si notaste astringencia, sube solo 0,5–1 punto${nextG ? ` (ej. DF54 ${nextG})` : ''}.`,
        detail: spDetail,
        toastText: `${spName}: ${dur.toFixed(1)}s (${effFlow.toFixed(2)} g/s)`,
        source: 'web'
      };
    }
    if (effFlow > 2.3 || dur < 22) {
      const nextG = (meta?.grind !== undefined) ? fmtComma(Math.max(0.0, Number(meta.grind) - 0.1)) : null;
      return {
        status: 'adjust',
        badge: `📂 ${spName.toUpperCase()} · FLUJO RÁPIDO`,
        shortBadge: '📂 Perfil · Un toque más fino',
        summary: `Perfil ejecutado rápido (${dur.toFixed(1)}s${yieldTxt}${ratioTxt} | Flujo ${effFlow.toFixed(2)} g/s | Pico ${peakP.toFixed(1)} bar).`,
        adjustment: `Si salió ácido o ligero, afina suavemente 0,5–1 punto${nextG ? ` (ej. DF54 ${nextG})` : ''} para mayor cuerpo.`,
        detail: spDetail,
        toastText: `${spName}: rápido (${dur.toFixed(1)}s)`,
        source: 'web'
      };
    }
    return {
      status: 'good',
      badge: `📂 ${spName.toUpperCase()} · PERFIL COMPLETADO`,
      shortBadge: `📂 ${spName} ✔`,
      summary: `Perfil completado (${dur.toFixed(1)}s${yieldTxt}${ratioTxt} | Flujo post-gota ${effFlow.toFixed(2)} g/s | Pico ${peakP.toFixed(1)} bar).`,
      adjustment: `Curva ejecutada dentro de rango para perfiles avanzados. Ajusta molienda (±0,5 pt) solo según sabor en taza.`,
      detail: spDetail,
      toastText: `${spName} completado (${dur.toFixed(1)}s)`,
      source: 'web'
    };
  }

  if (dur < expT - 4 && peakP < 4.5) {
    return {
      status: 'bad',
      badge: '⚠ SHOT MAL · PRESIÓN MUY BAJA',
      shortBadge: '⚠ P. baja · Revisar prep',
      summary: `El shot salió muy rápido sin presión (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)} bar) — posible canalización o molienda gruesa.`,
      adjustment: `Revisa distribución/tamp o prueba bajar molienda (más fino)${curGrind ? ` desde DF54 ${curGrind}` : ''}.`,
      detail,
      toastText: `Shot mal: presión baja (${dur.toFixed(1)}s | ${peakP.toFixed(1)}bar). Revisa prep o muele más fino.`,
      source: 'web'
    };
  }

  if (dur > expT + 5 && peakP < 6.0) {
    return {
      status: 'bad',
      badge: '⚠ SHOT MAL · FLUJO BAJO',
      shortBadge: '⚠ Flujo bajo',
      summary: `Extracción lenta con presión insuficiente (${dur.toFixed(1)}s | Pico ${peakP.toFixed(1)} bar).`,
      adjustment: `Revisa preparación de la pastilla y flujo de agua${curGrind ? ` (DF54 actual: ${curGrind})` : ''}.`,
      detail,
      toastText: `Shot mal: flujo bajo (${dur.toFixed(1)}s | ${peakP.toFixed(1)}bar).`,
      source: 'web'
    };
  }

  if (dur < expT - 4) {
    return {
      status: 'adjust',
      badge: '▼ SHOT RÁPIDO · MOLER MÁS FINO',
      shortBadge: '▼ Rápido · Más fino',
      summary: `El shot salió rápido (${dur.toFixed(1)}s vs ~${expT}s${yieldTxt}${ratioTxt} | Pico ${peakP.toFixed(1)} bar).`,
      adjustment: `Ajuste sugerido: baja la molienda (más fino)${curGrind ? ` desde DF54 ${curGrind}` : ''} para lograr mejor resistencia.`,
      detail,
      toastText: `Shot rápido (${dur.toFixed(1)}s): sugerido moler más fino.`,
      source: 'web'
    };
  }

  if (dur > expT + 5 || peakP >= 10.5) {
    return {
      status: 'adjust',
      badge: '▲ SHOT LENTO · MOLER MÁS GRUESO',
      shortBadge: '▲ Lento · Más grueso',
      summary: `Extracción lenta o sobre-presionada (${dur.toFixed(1)}s vs ~${expT}s${yieldTxt}${ratioTxt} | Pico ${peakP.toFixed(1)} bar).`,
      adjustment: `Ajuste sugerido: sube la molienda (más grueso)${curGrind ? ` desde DF54 ${curGrind}` : ''} para mejorar el flujo.`,
      detail,
      toastText: `Shot lento (${dur.toFixed(1)}s): sugerido moler más grueso.`,
      source: 'web'
    };
  }

  if ((sTemp > 0 && sTemp < 60) || (sPres > 0 && sPres < 50)) {
    return {
      status: 'adjust',
      badge: '⚠ SHOT REGULAR · ESTABILIDAD MEJORABLE',
      shortBadge: `⚠ Regular (T:${sTemp}% P:${sPres}%)`,
      summary: `Tiempo en rango (${dur.toFixed(1)}s${yieldTxt}${ratioTxt} | Pico ${peakP.toFixed(1)} bar), pero estabilidad baja (T:${sTemp}% / P:${sPres}%).`,
      adjustment: `Mantén la molienda${curGrind ? ` (DF54 ${curGrind})` : ''}. Si el sabor estuvo bien, no subas la °C; para mejorar la curva usa pre-flush/precalentamiento del grupo.`,
      detail,
      toastText: `Shot regular (${dur.toFixed(1)}s | T:${sTemp}% P:${sPres}%).`,
      source: 'web'
    };
  }

  return {
    status: 'good',
    badge: '✔ SHOT BIEN · EQUILIBRADO',
    shortBadge: `✔ Bien (${dur.toFixed(1)}s)`,
    summary: `¡Buena extracción! (${dur.toFixed(1)}s${yieldTxt}${ratioTxt} | Pico ${peakP.toFixed(1)} bar).`,
    adjustment: `Sin ajuste necesario: mantén la receta y molienda actual${curGrind ? ` (DF54 ${curGrind})` : ''}.`,
    detail,
    toastText: `¡Shot bien! (${dur.toFixed(1)}s | ${peakP.toFixed(1)}bar). Mantén la molienda.`,
    source: 'web'
  };
}

function obtenerDiagnosticoParaLog(log, index, stats, dosis) {
  const meta = (!log.isSteam && metaPorShot[index]) ? metaPorShot[index] : null;
  return construirDiagnosticoShot(log, stats, meta, dosis);
}

function obtenerDatosFreno(log, meta) {
  if (meta && meta.brake) return meta.brake;
  if (log && log.brake) return log.brake;
  return null;
}

function formatearFrenoInfo(brake) {
  if (!brake) return null;
  const displaySec = (brake.contactSec !== null && brake.contactSec !== undefined && Number(brake.contactSec) > 0)
    ? Number(brake.contactSec)
    : Number(brake.graphSec || 0);
  const graphSec = Number(brake.graphSec !== undefined ? brake.graphSec : displaySec);
  const tempTxt = brake.temp !== undefined ? `${Number(brake.temp).toFixed(1)}°C` : '';
  const presTxt = brake.pres !== undefined ? `${Number(brake.pres).toFixed(1)}b` : '';
  const weightTxt = (brake.weight !== undefined && Number(brake.weight) > 0) ? `${Number(brake.weight).toFixed(1)}g` : '';
  const metrics = [tempTxt, presTxt, weightTxt].filter(Boolean).join(' · ');
  return {
    displaySec,
    graphSec,
    secText: `${displaySec.toFixed(1)}s`,
    chipText: `🛑 Freno: ${displaySec.toFixed(1)}s${metrics ? ` (${metrics})` : ''}`,
    cardText: `🛑 Freno: ${displaySec.toFixed(1)}s${tempTxt ? ` (${tempTxt})` : ''}`,
    metaText: `Freno: ${displaySec.toFixed(1)}s${tempTxt ? ` (${tempTxt}${presTxt ? ` · ${presTxt}` : ''})` : ''}`
  };
}

function buildShotSparklineSvg(log, diagStatus) {
  const tempArr = (log && Array.isArray(log.temp) && log.temp.length > 1) ? log.temp : [];
  if (tempArr.length < 2) return '';
  const w = 110, h = 28, pad = 2;
  const minRaw = Math.min(...tempArr);
  const maxRaw = Math.max(...tempArr);
  const mid = (minRaw + maxRaw) / 2;
  const halfSpan = Math.max(2.5, (maxRaw - minRaw) / 2 + 0.5);
  const minT = mid - halfSpan;
  const maxT = mid + halfSpan;
  const pts = tempArr.map((v, i) => {
    const x = (i / (tempArr.length - 1)) * w;
    const norm = Math.max(0, Math.min(1, (v - minT) / (maxT - minT)));
    const y = h - pad - (norm * (h - pad * 2));
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const stroke = diagStatus === 'good' ? '#10b981' : (diagStatus === 'bad' ? '#ef4444' : (diagStatus === 'steam' ? '#38bdf8' : '#fbbf24'));
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" style="display:block; overflow:visible;">
    <polyline fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" />
  </svg>`;
}

function renderHistoryCards() {
  const container = document.getElementById('historyList');
  if (!globalHistory || globalHistory.length === 0) {
    container.innerHTML = '<div style="color: var(--muted); font-size: 12px;">Sin datos aún...</div>';
    return;
  }
  container.innerHTML = '';
  globalHistory.forEach((log, originalIndex) => {
    const row = document.createElement('div');
    row.className = 'history-row';

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'history-card';
    card.addEventListener('click', () => verGraficoHistorial(originalIndex));

    const tipo = log.isSteam ? 'VAPOR' : 'SHOT';
    const rawLocalDose = (typeof dosisPorShot !== 'undefined') ? parseFloat(dosisPorShot[originalIndex]) : NaN;
    const espDose = parseFloat(log.dose || 0);
    const dosisGuardada = (!log.isSteam && (rawLocalDose > 0 ? rawLocalDose : espDose) > 0)
      ? (rawLocalDose > 0 ? rawLocalDose : espDose)
      : 0;
    const stats = calcularAnalisisShot(log, dosisGuardada);
    const meta = (!log.isSteam && metaPorShot[originalIndex])
      ? metaPorShot[originalIndex]
      : (!log.isSteam && log.bean ? { bean: log.bean } : null);
    const diag = obtenerDiagnosticoParaLog(log, originalIndex, stats, dosisGuardada);
    const brakeInfo = !log.isSteam ? formatearFrenoInfo(obtenerDatosFreno(log, meta)) : null;
    const fechaCorta = formatearFechaHoraShot(log.recordedAt || (meta && meta.recordedAt), true);
    const beanLabel = (!log.isSteam && ((meta && meta.bean) || log.bean)) ? String((meta && meta.bean) || log.bean) : '';

    const ratioTxt = (!log.isSteam && dosisGuardada > 0 && stats.maxW > 0)
      ? `1:${(stats.maxW / dosisGuardada).toFixed(2)}`
      : '';
    const yieldTxt = (!log.isSteam && stats.maxW > 0) ? `${stats.maxW.toFixed(1)}g` : '';
    const verdictClass = diag.status === 'good' ? 'diag-good' : (diag.status === 'bad' ? 'diag-bad' : (diag.status === 'steam' ? 'diag-steam' : 'diag-adjust'));

    const infoDiv = document.createElement('div');
    infoDiv.className = 'history-card-info';
    const parts = [
      `${log.duration}s`,
      yieldTxt || null,
      ratioTxt || null,
      `${log.maxP}b`,
      `${log.maxT}°C`,
      brakeInfo ? brakeInfo.cardText : null
    ].filter(Boolean);

    const tasteMeta = (!log.isSteam && meta && meta.tasteFeedback && !meta.tasteFeedback.reverted) ? meta.tasteFeedback : null;
    const tasteChipMap = {
      sour: '<span class="history-taste-chip is-sour">🍋 Ácido</span>',
      sour_high: '<span class="history-taste-chip is-sour">🍋 Muy Ácido</span>',
      sour_low: '<span class="history-taste-chip is-sour">🍊 Algo Ácido</span>',
      chan_mixed: '<span class="history-taste-chip is-chan">⚡ Canalización</span>',
      balanced: '<span class="history-taste-chip is-balanced">⚖️ Balanceado</span>',
      bitter: '<span class="history-taste-chip is-bitter">🪵 Amargo</span>',
      bitter_low: '<span class="history-taste-chip is-bitter">🍫 Algo Amargo</span>',
      bitter_high: '<span class="history-taste-chip is-bitter">🪵 Muy Amargo</span>'
    };
    const tasteChipHtml = (tasteMeta && tasteChipMap[tasteMeta.taste]) ? tasteChipMap[tasteMeta.taste] : '';
    const hasGemini = Boolean(!log.isSteam && meta && meta.geminiAnalysis);

    const isLatest = (originalIndex === 0 && globalHistory.length > 1);
    const isGold = Boolean(!log.isSteam && (log.isGolden || (meta && meta.isGolden)));
    const fechaTxt = fechaCorta ? `🕒 ${fechaCorta}` : '🕒 Sin fecha';
    infoDiv.innerHTML = `
      <div class="history-card-top">
        <b style="color:var(--accent);">#${globalHistory.length - originalIndex} · ${tipo}</b>
        ${isGold ? '<span class="history-gold-badge">⭐ Dorado</span>' : ''}
        ${isLatest ? '<span style="background:rgba(16,185,129,0.18); color:#34d399; border:1px solid rgba(16,185,129,0.45); border-radius:999px; padding:1px 7px; font-size:10px; font-weight:700;">Último</span>' : ''}
        <span style="color:${fechaCorta ? 'var(--muted)' : '#64748b'}; font-size:11px;">${escapeHtmlSafe(fechaTxt)}</span>
        ${beanLabel ? `<span style="color:var(--gold); font-size:11px; font-weight:600;">🫘 ${escapeHtmlSafe(beanLabel)}</span>` : ''}
        ${tasteChipHtml}
      </div>
      <div class="history-card-sub">${parts.map(p => escapeHtmlSafe(p)).join(' · ')}</div>
    `;

    const sparkDiv = document.createElement('div');
    sparkDiv.className = 'history-spark-wrap';
    sparkDiv.innerHTML = buildShotSparklineSvg(log, diag.status);

    const verdictEl = document.createElement('div');
    verdictEl.className = `history-card-verdict ${verdictClass}`;
    verdictEl.textContent = diag.shortBadge;

    card.appendChild(infoDiv);
    card.appendChild(sparkDiv);
    card.appendChild(verdictEl);
    row.appendChild(card);

    if (!log.isSteam) {
      const gemBtn = document.createElement('button');
      gemBtn.type = 'button';
      gemBtn.className = 'history-gemini-btn' + (hasGemini ? ' is-cached' : '');
      gemBtn.setAttribute('aria-label', `Analizar extracción #${globalHistory.length - originalIndex} con Gemini`);
      gemBtn.title = hasGemini ? 'Ver análisis de Gemini guardado' : 'Analizar esta extracción con Gemini';
      gemBtn.textContent = hasGemini ? '✨ IA ✔' : '✨ Gemini';
      gemBtn.addEventListener('click', () => {
        if (typeof analizarShotDesdeHistorial === 'function') {
          analizarShotDesdeHistorial(originalIndex);
        } else {
          verGraficoHistorial(originalIndex);
        }
      });
      row.appendChild(gemBtn);
    }

    container.appendChild(row);
  });
}

function scheduleHistorySyncAfterShot(expectSavedGraph) {
  if (historyRetryTimer) {
    clearTimeout(historyRetryTimer);
    historyRetryTimer = null;
  }
  let retriesLeft = expectSavedGraph ? 8 : 0;
  const attempt = () => {
    const stillSettling = Boolean(typeof lastStatusData !== 'undefined' && lastStatusData && Number(lastStatusData.shotSettle || 0) === 1);
    fetchAndRenderHistory().then((updated) => {
      if ((stillSettling || (!updated && pendingShotMeta)) && retriesLeft > 0) {
        retriesLeft--;
        historyRetryTimer = setTimeout(attempt, 900);
      } else if (pendingShotMeta && retriesLeft === 0) {
        pendingShotMeta = null;
        pendingLinkDose = false;
      }
    });
  };
  historyRetryTimer = setTimeout(attempt, 700);
}

function aplicarTasteRemotoEnEntry(entry, rawTaste) {
  if (!entry || entry.isSteam) return false;
  const cleanRaw = String(rawTaste || '').trim();
  if (!cleanRaw || cleanRaw === 'none' || cleanRaw === 'reverted') return false;
  const tasteKey = (typeof normalizarClaveSabor === 'function') ? normalizarClaveSabor(cleanRaw) : cleanRaw;
  const curMeta = entry.savedMeta ? { ...entry.savedMeta } : {};
  if (curMeta.tasteFeedback && !curMeta.tasteFeedback.reverted) {
    const existingKey = (typeof normalizarClaveSabor === 'function')
      ? normalizarClaveSabor(curMeta.tasteFeedback.taste)
      : curMeta.tasteFeedback.taste;
    if (existingKey === tasteKey) return false;
  }
  const labelMap = {
    sour_high: '🍋 Muy Ácido — Registrado en HMI',
    sour_low: '🍊 Algo Ácido — Registrado en HMI',
    chan_mixed: '⚡ Ácido + Amargo (Canalización) — Registrado en HMI',
    balanced: '⚖️ Equilibrado — Receta Confirmada en HMI',
    bitter_low: '🍫 Algo Amargo — Registrado en HMI',
    bitter_high: '🪵 Muy Amargo — Registrado en HMI'
  };
  curMeta.tasteFeedback = {
    taste: tasteKey,
    headline: labelMap[tasteKey] || `🎯 Sabor (${tasteKey}) — Registrado en HMI`,
    reason: 'Calificado directamente desde la pantalla táctil HMI 7" / cafetera (.189).',
    changes: [],
    after: (typeof obtenerRecetaActualParaSabor === 'function') ? obtenerRecetaActualParaSabor(curMeta) : undefined,
    reverted: false,
    syncedFromEsp: true,
    syncStatusText: '📱 Sincronizado desde HMI 7" / ESP32 (.189).',
    ratedAt: new Date().toISOString()
  };
  entry.savedMeta = curMeta;
  return true;
}

async function asegurarHoraDispositivo(baseUrl) {
  if (!baseUrl) return;
  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 1800);
    const r = await fetch(`${baseUrl}/sysInfo`, { signal: ctrl.signal });
    clearTimeout(tid);
    if (!r.ok) return;
    const j = await r.json().catch(() => null);
    if (j && (!j.ntpOk || Number(j.epoch || 0) < 1700000000)) {
      const ep = Math.floor(Date.now() / 1000);
      if (ep > 1700000000) {
        await fetch(`${baseUrl}/setTime?epoch=${ep}`).catch(() => {});
      }
    }
  } catch { }
}

let historyFetchInFlight = null;
function fetchAndRenderHistory() {
  if (historyFetchInFlight) return historyFetchInFlight;
  historyFetchInFlight = fetch('http://192.168.1.189/getHistory').then(r => r.json()).then(logs => {
    let shifted = false;
    if (!Array.isArray(logs) || logs.length === 0) {
      // Si la cafetera se apagó/reinició (/getHistory devuelve []), NO borrar el caché local
      lastTopHistorySig = '__EMPTY__';
      initialHistoryLoaded = true;
    } else {
      const topSig = calcHistorySig(logs[0]);
      const isLiveNew = Boolean(initialHistoryLoaded && lastTopHistorySig !== null && topSig !== lastTopHistorySig);
      const mergeRes = mergeAndSortGlobalHistory(logs, {
        liveShotMode: isLiveNew,
        nowIso: new Date().toISOString(),
        allowApproxMatch: false,
        preferIncomingFinalW: true
      });
      shifted = mergeRes.addedCount > 0 || (isLiveNew && mergeRes.changed);
      if (isLiveNew) {
        pendingLinkDose = false;
        pendingShotMeta = null;
      }
      if (logs.some((x) => !Number((x && x.ts) || 0) || Number(x.ts) <= 1700000000)) {
        asegurarHoraDispositivo('http://192.168.1.189');
      }
      lastTopHistorySig = topSig;
      initialHistoryLoaded = true;
    }
    renderHistoryCards();

    const modal = document.getElementById('chartModal');
    if ((shifted || !window._hmiInitialSyncDone) && typeof sincronizarHistorialConHmi7B === 'function') {
      window._hmiInitialSyncDone = true;
      setTimeout(() => sincronizarHistorialConHmi7B(false), 900);
    }
    if (shifted && modal && modal.open && chartModalMode === 'post_shot' && globalHistory[0] && !globalHistory[0].isSteam) {
      currentChartId = 0;
      activeReportLog = globalHistory[0];
      activeReportMeta = metaPorShot[0] || activeReportMeta;
      if (activeReportMeta && activeReportMeta.tasteFeedback && typeof renderizarPanelSaborModal === 'function') {
        renderizarPanelSaborModal({
          mode: 'post_shot',
          log: activeReportLog,
          meta: activeReportMeta,
          diag: activeReportMeta.diag || null
        });
      }
      const savedD = parseFloat(dosisPorShot[0]);
      if (savedD > 0) activeReportDosis = savedD;
      const btnEdit = document.getElementById('btnEditDose');
      if (btnEdit) btnEdit.style.display = 'inline-block';
    } else if (modal && modal.open && chartModalMode === 'post_shot' && globalHistory[0] && !globalHistory[0].isSteam && activeReportLog && Number(activeReportLog.finalW || 0) !== Number(globalHistory[0].finalW || 0)) {
      currentChartId = 0;
      activeReportLog = globalHistory[0];
      const refDosis = parseFloat(dosisPorShot[0]) || activeReportDosis || 0;
      const refStats = calcularAnalisisShot(activeReportLog, refDosis);
      const refMeta = metaPorShot[0] || activeReportMeta;
      renderReportModalView({
        mode: 'post_shot',
        title: 'RESUMEN DE EXTRACCIÓN',
        log: activeReportLog,
        stats: refStats,
        dosis: refDosis,
        meta: refMeta,
        diag: refMeta ? (refMeta.diag || null) : null
      });
    }
    return shifted;
  }).catch(e => {
    console.log("Error cargando historial (usando caché local)", e);
    renderHistoryCards();
    return false;
  }).finally(() => {
    historyFetchInFlight = null;
  });
  return historyFetchInFlight;
}

let currentChartId = null; // Índice en globalHistory cuando proviene del historial
let compareShotIndex = null; // Índice en globalHistory para curva fantasma comparativa
let reportLayers = { temp: true, pres: true, weight: true, flow: true, ratio: false };
let lastCursorIndex = -1;
let chartResizeHandler = null;

function cancelarAutoCierreChart() {
  if (autoCloseTimeoutId) {
    clearTimeout(autoCloseTimeoutId);
    autoCloseTimeoutId = null;
  }
  if (autoCloseCountdownId) {
    clearInterval(autoCloseCountdownId);
    autoCloseCountdownId = null;
  }
  autoCloseRemainingSec = 0;
}

function pausarAutoCierreChart() {
  if (chartModalMode !== 'post_shot' || liveAutoClosePinned) return;
  liveAutoClosePinned = true;
  cancelarAutoCierreChart();
  const keepBtn = document.getElementById('btnKeepChartOpen');
  if (keepBtn) keepBtn.hidden = true;
  const badge = document.getElementById('chartPhaseBadge');
  if (badge) {
    badge.textContent = '📊 INFORME ABIERTO';
    badge.hidden = false;
  }
}

function iniciarAutoCierreChart(segundos, diagStatus) {
  cancelarAutoCierreChart();
  if (liveAutoClosePinned) return;
  autoCloseRemainingSec = segundos;
  const keepBtn = document.getElementById('btnKeepChartOpen');
  const badge = document.getElementById('chartPhaseBadge');
  if (keepBtn) keepBtn.hidden = (diagStatus === 'purge');

  const updateCountdownUi = () => {
    if (!badge) return;
    badge.hidden = false;
    badge.className = 'phase-badge ' + (diagStatus === 'good' ? 'is-good' : (diagStatus === 'bad' ? 'is-bad' : (diagStatus === 'purge' ? '' : 'is-adjust')));
    badge.textContent = `${diagStatus === 'purge' ? '💧 PURGA' : '✔ FINALIZADO'} · Cierra en ${autoCloseRemainingSec}s`;
  };
  updateCountdownUi();

  autoCloseCountdownId = setInterval(() => {
    autoCloseRemainingSec -= 1;
    if (autoCloseRemainingSec <= 0) {
      cancelarAutoCierreChart();
      cerrarChartModal();
    } else {
      updateCountdownUi();
    }
  }, 1000);
}

function toggleReportLayer(layer) {
  pausarAutoCierreChart();
  reportLayers[layer] = !reportLayers[layer];
  const map = {
    temp: { id: 'toggleTemp', label: 'Temp' },
    pres: { id: 'togglePres', label: 'Presión' },
    weight: { id: 'toggleWeight', label: 'Peso' },
    flow: { id: 'toggleFlow', label: 'Caudal' },
    ratio: { id: 'toggleRatio', label: 'Ratio' }
  };
  const cfg = map[layer];
  const btn = cfg ? document.getElementById(cfg.id) : null;
  if (btn) {
    btn.classList.toggle('active', reportLayers[layer]);
    btn.setAttribute('aria-pressed', String(reportLayers[layer]));
    btn.textContent = `${reportLayers[layer] ? '●' : '○'} ${cfg.label}`;
  }
  if (typeof window.updateGraphCursor === 'function') {
    window.updateGraphCursor(lastCursorIndex);
  }
}

function toggleEditarDosisInforme() {
  pausarAutoCierreChart();
  const wrap = document.getElementById('statDoseEditWrap');
  const valEl = document.getElementById('statDoseVal');
  const inp = document.getElementById('statDoseInput');
  if (!wrap || !valEl || !inp) return;
  const opening = (wrap.style.display === 'none' || wrap.style.display === '');
  if (opening) {
    const cur = (currentChartId !== null) ? parseFloat(dosisPorShot[currentChartId]) : activeReportDosis;
    inp.value = cur > 0 ? cur.toFixed(1) : (ultimaDosisPesada > 0 ? ultimaDosisPesada.toFixed(1) : '18.5');
    wrap.style.display = 'flex';
    valEl.style.display = 'none';
    inp.focus();
    inp.select();
  } else {
    wrap.style.display = 'none';
    valEl.style.display = 'inline-block';
  }
}

function guardarDosisInforme() {
  pausarAutoCierreChart();
  const inp = document.getElementById('statDoseInput');
  const val = parseFloat(String(inp.value).replace(',', '.'));
  document.getElementById('statDoseEditWrap').style.display = 'none';
  document.getElementById('statDoseVal').style.display = 'inline-block';

  if (currentChartId !== null && globalHistory[currentChartId]) {
    if (Number.isNaN(val) || val <= 0 || val > 50) {
      delete dosisPorShot[currentChartId];
      delete globalHistory[currentChartId].savedDose;
      registrarOverrideShotNube(globalHistory[currentChartId], { savedDose: null });
    } else {
      dosisPorShot[currentChartId] = val.toFixed(1);
      globalHistory[currentChartId].savedDose = val.toFixed(1);
      registrarOverrideShotNube(globalHistory[currentChartId], { savedDose: val.toFixed(1) });
    }
    persistirHistorialLocal();
    renderHistoryCards();
    verGraficoHistorial(currentChartId);
  } else if (activeReportLog) {
    activeReportDosis = (!Number.isNaN(val) && val > 0 && val <= 50) ? val : 0;
    const stats = calcularAnalisisShot(activeReportLog, activeReportDosis);
    const diag = construirDiagnosticoShot(activeReportLog, stats, activeReportMeta, activeReportDosis);
    if (pendingShotMeta) {
      pendingShotMeta.diag = diag;
      pendingLinkDose = activeReportDosis > 0;
    }
    renderReportModalView({
      mode: chartModalMode,
      title: document.getElementById('chartTitle').innerText,
      log: activeReportLog,
      stats,
      dosis: activeReportDosis,
      meta: activeReportMeta,
      diag
    });
  }
}

function limpiarEstadoChartModal() {
  cancelarAutoCierreChart();
  const hCanvas = document.getElementById('historyCanvas');
  if (hCanvas) {
    hCanvas.onmousemove = null;
    hCanvas.ontouchmove = null;
    hCanvas.onmouseleave = null;
    hCanvas.ontouchend = null;
  }
  if (chartResizeHandler) {
    window.removeEventListener('resize', chartResizeHandler);
    chartResizeHandler = null;
  }
  if (chartModalMode === 'live' && state.pmp && !state.stm) {
    liveDismissedByUser = true;
  }
  chartModalMode = 'history';
  liveAutoClosePinned = false;
  lastCursorIndex = -1;
}

function cerrarChartModal() {
  const modal = document.getElementById('chartModal');
  if (modal && modal.open) {
    modal.close();
  } else {
    limpiarEstadoChartModal();
  }
}

function descargarArchivoCsv(csvText, filename) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function descargarCSV() {
  pausarAutoCierreChart();
  const log = (currentChartId !== null && globalHistory[currentChartId]) ? globalHistory[currentChartId] : activeReportLog;
  if (!log || !log.temp || log.temp.length === 0) {
    if (currentChartId !== null) {
      window.location.href = 'http://192.168.1.189/csv?id=' + currentChartId;
    }
    return;
  }
  const histMeta = (currentChartId !== null && metaPorShot && metaPorShot[currentChartId]) ? metaPorShot[currentChartId] : null;
  const meta = activeReportMeta || histMeta || (log && log.savedMeta) || null;
  const dosis = (currentChartId !== null && parseFloat(dosisPorShot[currentChartId]) > 0)
    ? parseFloat(dosisPorShot[currentChartId])
    : (activeReportDosis || 0);
  const brake = obtenerDatosFreno(log, meta);
  const stats = calcularAnalisisShot(log, dosis);
  const diag = (meta && meta.diag) ? meta.diag : construirDiagnosticoShot(log, stats, meta, dosis);
  const tPressArr = Array.isArray(log.targetPres) ? log.targetPres : null;

  const dtIso = (log && log.recordedAt) || (meta && meta.recordedAt) || '';
  const dtTxt = dtIso ? formatearFechaHoraShot(dtIso, false) : '';
  const extModeVal = (meta && meta.extMode !== undefined) ? Number(meta.extMode) : Number(lastStatusData?.extMode ?? -1);
  const modoStr = extModeVal === 2
    ? `Perfil JSON (${meta?.spName || lastStatusData?.spName || 'Sprofiler'})`
    : (extModeVal === 1 ? 'Brew By Weight' : (extModeVal === 0 ? 'Flow Profiling' : ''));
  const grindVal = (meta && meta.grind !== undefined) ? Number(meta.grind).toFixed(1) : (lastStatusData?.grind !== undefined ? Number(lastStatusData.grind).toFixed(1) : '');
  const tempMetaVal = (meta && meta.target > 0) ? String(Math.round(meta.target)) : (lastStatusData?.objetivo !== undefined ? String(Math.round(lastStatusData.objetivo)) : '');
  const firstDropStr = (stats && stats.firstDropSec !== null && stats.firstDropSec !== undefined) ? Number(stats.firstDropSec).toFixed(1) : '';
  const brakeInfoStr = brake ? `${Number(brake.contactSec || brake.graphSec || 0).toFixed(1)}s (${Number(brake.temp || 0).toFixed(1)}C)` : 'No';
  const noteTempStr = (meta && meta.sTemp !== undefined) ? String(meta.sTemp) : '';
  const notePresStr = (meta && meta.sPres !== undefined) ? String(meta.sPres) : '';

  const beanNameHint = (meta && meta.bean) || (log && log.bean) || '';
  const beanCtx = resolverContextoGranoCsv({ beanName: beanNameHint, meta, dose: dosis });
  const beanVals = construirValoresGranoCsv(beanCtx);
  const waterChem = typeof calcularGotasAguaHervidor === 'function' ? calcularGotasAguaHervidor() : null;

  const tasteFb = (meta && meta.tasteFeedback && !meta.tasteFeedback.reverted) ? meta.tasteFeedback : null;
  const tasteLabelMap = {
    sour: 'Acido',
    sour_high: 'Muy Acido',
    sour_low: 'Algo Acido',
    chan_mixed: 'Acido + Amargo (Canalizacion)',
    balanced: 'Balanceado',
    bitter: 'Amargo',
    bitter_low: 'Algo Amargo',
    bitter_high: 'Muy Amargo'
  };
  const tasteCsvVal = tasteFb ? (tasteLabelMap[tasteFb.taste] || tasteFb.taste) : '';
  const tasteAdjCsvVal = (tasteFb && Array.isArray(tasteFb.changes) && tasteFb.changes.length > 0)
    ? tasteFb.changes.map((c) => `${c.label}: ${c.from}->${c.to}`).join(' | ')
    : (tasteFb && tasteFb.taste === 'balanced' ? 'Receta confirmada' : '');

  const headerCols = [
    'Tiempo(s)', 'Temperatura(C)', 'Presion(Bar)', 'Presion_Meta(Bar)', 'Peso(g)', 'Caudal(g/s)', 'Ratio(1:X)', 'Dosis(g)', 'Freno',
    'Fecha_Hora', 'Modo', 'Molienda_DF54', 'Temp_Meta_C', 'Temp_Prom_C', 'Temp_Min_C', 'Temp_Max_C',
    'Presion_Pico_Bar', 'Caudal_Prom_g_s', 'Peso_Final_g', 'Ratio_Final', 'Duracion_s', 'Primera_Gota_s',
    'Freno_Detalle', 'Nota_Temp_Pct', 'Nota_Pres_Pct', 'Diagnostico',
    'Agua_Base', 'Agua_Perfil', 'Agua_KH_ppm', 'Agua_GH_ppm', 'Gotas_Bicarbonato_A', 'Gotas_Epsom_B',
    ...CSV_BEAN_HEADERS,
    'Sabor_Taza', 'Ajuste_Sabor'
  ];
  const staticTailCols = [
    dtTxt || dtIso,
    modoStr,
    grindVal,
    tempMetaVal,
    Number(stats.avgTVal || 0).toFixed(1),
    Number(stats.minTVal || 0).toFixed(1),
    Number(stats.maxTVal || 0).toFixed(1),
    Number(stats.peakPVal ?? stats.maxPVal ?? log.maxP ?? 0).toFixed(1),
    Number(stats.avgFlow ?? stats.avgFlowVal ?? 0).toFixed(2),
    Number(stats.finalW ?? stats.maxW ?? 0).toFixed(1),
    stats.finalRatio > 0 ? stats.finalRatio.toFixed(2) : '',
    Number(stats.durSec ?? stats.totalSec ?? log.duration ?? 0).toFixed(1),
    firstDropStr,
    brakeInfoStr,
    noteTempStr,
    notePresStr,
    (diag && diag.shortBadge) ? diag.shortBadge : '',
    waterChem ? `Osmosis Inversa (${waterChem.baseKh}/${waterChem.baseGh} ppm)` : 'Osmosis Inversa',
    waterChem ? waterChem.profileLabel : '',
    waterChem ? String(waterChem.actualKh) : '',
    waterChem ? String(waterChem.actualGh) : '',
    waterChem ? String(waterChem.dropsA) : '',
    waterChem ? String(waterChem.dropsB) : '',
    ...beanVals,
    tasteCsvVal,
    tasteAdjCsvVal
  ];

  const lines = [headerCols.map(csvCell).join(',')];
  for (let i = 0; i < stats.n; i++) {
    const tNum = i * 0.5;
    const t = tNum.toFixed(1);
    const temp = Number(stats.temps[i] || 0).toFixed(1);
    const pres = Number(stats.press[i] || 0).toFixed(1);
    const pMeta = tPressArr && tPressArr[i] !== undefined ? Number(tPressArr[i]).toFixed(1) : '';
    const w = Number(stats.weights[i] || 0).toFixed(1);
    const flow = Number(stats.flowArr[i] || 0).toFixed(2);
    const ratio = dosis > 0 ? Number(stats.ratioArr[i] || 0).toFixed(2) : '';
    const dStr = dosis > 0 ? dosis.toFixed(1) : '';
    const frenoVal = (brake && tNum >= (Number(brake.graphSec || 0) - 0.25)) ? '1' : '0';
    lines.push([t, temp, pres, pMeta, w, flow, ratio, dStr, frenoVal, ...staticTailCols].map(csvCell).join(','));
  }
  const ratioTag = stats.finalRatio > 0 ? `_1x${stats.finalRatio.toFixed(2)}` : '';
  const doseTag = dosis > 0 ? `_${dosis.toFixed(1)}g` : '';
  const beanTag = beanCtx.name ? `_${beanCtx.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 20)}` : '';
  const idTag = currentChartId !== null ? currentChartId : 'EnVivo';
  descargarArchivoCsv(lines.join('\n') + '\n', `Extraccion_${idTag}${beanTag}${doseTag}${ratioTag}.csv`);
}

function csvCell(val) {
  const s = String(val === undefined || val === null ? '' : val);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function getPidSettingVal(key, inputId) {
  if (inputId) {
    const el = document.getElementById(inputId);
    if (el) {
      const raw = String(el.value).replace(',', '.').trim();
      if (raw !== '') return raw;
    }
  }
  if (lastStatusData && lastStatusData[key] !== undefined) return String(lastStatusData[key]);
  if (cachedPidSettings && cachedPidSettings[key] !== undefined) return String(cachedPidSettings[key]);
  return '';
}

function generarCsvAjustesPid() {
  const kpr = getPidSettingVal('kpr', 'kpr');
  const kpe = getPidSettingVal('kpe', 'kpe');
  const kpt = getPidSettingVal('kpt', 'kpt');
  const kpv = getPidSettingVal('kpv', 'kpv');
  const hasData = Boolean(lastStatusData || cachedPidSettings || kpr !== '' || kpe !== '' || kpt !== '' || kpv !== '');

  if (!hasData) {
    return { csv: '', filename: '', hasData: false };
  }

  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(now.getHours())}-${pad2(now.getMinutes())}`;
  const extModeVal = getPidSettingVal('extMode');
  const extModeDesc = extModeVal === '1' ? '1 (Brew By Weight)' : (extModeVal === '2' ? '2 (Sprofiler JSON)' : (extModeVal === '0' ? '0 (Flow Profiling)' : extModeVal));

  const rows = [
    ['Seccion', 'Parametro', 'Clave_ESP32', 'Valor', 'Unidad', 'Referencia_Hardware', 'Descripcion_Para_Analisis'],
    ['Contexto', 'Fecha exportacion', 'timestamp', now.toISOString(), 'ISO-8601', '-', 'Momento de exportacion desde la web'],
    ['Contexto', 'Maquina', 'hardware', 'Oster 7200 PRO / ESP32-S3 (Termopar MAX6675)', '-', '1000ms PWM / 4Hz PID', 'Termobloque con control SSR y sensor de presion'],
    ['Contexto', 'Temperatura Meta', 'objetivo', getPidSettingVal('objetivo') || String(state.target), 'C', '80-105', 'Setpoint objetivo de extraccion'],
    ['Contexto', 'Temperatura Actual Bloque', 'actual', getPidSettingVal('actual'), 'C', '-', 'Lectura termopar actual con offset aplicado'],
    ['Contexto', 'Modo Extraccion', 'extMode', extModeDesc, '-', '0=Manual / 1=BBW', 'Modo activo al exportar'],
    ['Contexto', 'Ventana PWM SSR', 'WindowSize', '1000', 'ms', '1000', 'Periodo fijo del actuador PWM del rele'],
    ['Contexto', 'Frecuencia Calculo PID', 'pidRate', '4', 'Hz', '250 ms', 'Frecuencia sincronizada con lectura termopar'],
    ['Contexto', 'Feed-Forward Inicio Bomba', 'feedForward', '1500', 'ms', '100% PWM', 'Rele clavado al 100% los primeros 1.5s de bomba para compensar agua fria'],
    ['Contexto', 'Nota Estabilidad Termica Ultimo Shot', 'sTemp', getPidSettingVal('sTemp'), '%', '0-100 (+/-1.5 C)', 'Porcentaje de muestras dentro de +/-1.5 C respecto a la meta'],
    ['Contexto', 'Nota Estabilidad Presion Ultimo Shot', 'sPres', getPidSettingVal('sPres'), '%', '0-100 (8-10 bar)', 'Porcentaje de muestras entre 8 y 10 bar tras superar 4 bar'],
    ['Contexto', 'Duracion Ultimo Shot', 'tiempo', getPidSettingVal('tiempo'), 's', '-', 'Tiempo de contacto del ultimo shot'],
    ['Contexto', 'Presion Pico Ultimo Shot', 'peakP', getPidSettingVal('peakP'), 'bar', '-', 'Presion maxima registrada en el ultimo shot'],
    ['Contexto', 'Agua Base & Mineralizacion', 'waterChem', typeof calcularGotasAguaHervidor === 'function' ? (() => { const wc = calcularGotasAguaHervidor(); return `Osmosis Inversa (Base ${wc.baseKh}/${wc.baseGh}) -> ${wc.actualKh} KH / ${wc.actualGh} GH (${wc.dropsA} gotas A + ${wc.dropsB} gotas B en ${wc.volMl}ml)`; })() : 'Osmosis Inversa', 'ppm', 'Sin Ca / 0 sarro', 'Agua base RO remineralizada con NaHCO3 (A) + MgSO4 (B)'],

    ['PID_Reposo', 'PID Kp Reposo (Fuerza)', 'kpr', kpr, '-', '>= 0', 'Ganancia proporcional en reposo'],
    ['PID_Reposo', 'PID Ki Reposo (Inercia)', 'kir', getPidSettingVal('kir', 'kir'), '-', '>= 0', 'Ganancia integral en reposo'],
    ['PID_Reposo', 'PID Kd Reposo (Freno)', 'kdr', getPidSettingVal('kdr', 'kdr'), '-', '>= 0', 'Ganancia derivativa en reposo'],
    ['PID_Reposo', 'Potencia Max Reposo', 'pwrr', getPidSettingVal('pwrr', 'pwrr'), '%', '10-100 (en firmware: 0-150ms cerca meta / 0-350ms lejos)', 'Limite de potencia configurado para reposo'],
    ['PID_Reposo', 'Offset Termico', 'offset', getPidSettingVal('offset', 'offset'), 'C', '-20 a +20', 'Compensacion aplicada a la lectura MAX6675'],

    ['PID_Extraccion', 'PID Kp Extraccion (Fuerza)', 'kpe', kpe, '-', '>= 0', 'Ganancia proporcional activa cuando presion >= pmax'],
    ['PID_Extraccion', 'PID Ki Extraccion (Inercia)', 'kie', getPidSettingVal('kie', 'kie'), '-', '>= 0', 'Ganancia integral activa en extraccion principal'],
    ['PID_Extraccion', 'PID Kd Extraccion (Freno)', 'kde', getPidSettingVal('kde', 'kde'), '-', '>= 0', 'Ganancia derivativa activa en extraccion principal'],
    ['PID_Extraccion', 'Soplado Final', 'blow', getPidSettingVal('blow', 'blow'), 's', '0-10', 'Tiempo de soplado configurado tras extraer'],
    ['PID_Extraccion', 'Potencia Freno Manual', 'pwrf', getPidSettingVal('pwrf', 'pwrf'), '%', '0-100', 'Tope PWM aplicado cuando el usuario activa el freno manual'],

    ['PID_Transicion', 'PID Kp Transicion (Fuerza)', 'kpt', kpt, '-', '>= 0', 'Ganancia proporcional entre pmin y pmax bar'],
    ['PID_Transicion', 'PID Ki Transicion (Inercia)', 'kit', getPidSettingVal('kit', 'kit'), '-', '>= 0', 'Ganancia integral entre pmin y pmax bar'],
    ['PID_Transicion', 'PID Kd Transicion (Freno)', 'kdt', getPidSettingVal('kdt', 'kdt'), '-', '>= 0', 'Ganancia derivativa entre pmin y pmax bar'],
    ['PID_Transicion', 'Presion Inicio Transicion', 'pmin', getPidSettingVal('pmin', 'pmin'), 'bar', '0-12', 'Umbral inferior donde termina potencia de baja presion'],
    ['PID_Transicion', 'Presion Fin Transicion', 'pmax', getPidSettingVal('pmax', 'pmax'), 'bar', '0-15', 'Umbral donde entra el PID principal de extraccion'],
    ['PID_Transicion', 'Potencia Baja Presion', 'pwrb', getPidSettingVal('pwrb', 'pwrb'), '%', '0-100', 'Tope PWM mientras presion < pmin (pre-infusion / llenado)'],

    ['PID_Vapor', 'PID Kp Vapor (Fuerza)', 'kpv', kpv, '-', '>= 0', 'Ganancia proporcional en modo vapor'],
    ['PID_Vapor', 'PID Ki Vapor (Inercia)', 'kiv', getPidSettingVal('kiv', 'kiv'), '-', '>= 0', 'Ganancia integral en modo vapor'],
    ['PID_Vapor', 'PID Kd Vapor (Freno)', 'kdv', getPidSettingVal('kdv', 'kdv'), '-', '>= 0', 'Ganancia derivativa en modo vapor'],
    ['PID_Vapor', 'Inyeccion Agua Vapor', 'von', getPidSettingVal('von', 'von'), 'ms', '>= 0', 'Duracion pulso de bomba en modo vapor'],
    ['PID_Vapor', 'Pausa Calor Vapor', 'voff', getPidSettingVal('voff', 'voff'), 'ms', '>= 0', 'Pausa entre pulsos de bomba en modo vapor'],

    ['Extraccion_BBW', 'Pre-infusion', 'pre', getPidSettingVal('pre', 'wPre'), 's', '>= 0', 'Tiempo inicial de pre-infusion en BBW'],
    ['Extraccion_BBW', 'Pausa Bloom', 'pausa', getPidSettingVal('pausa', 'wPausa'), 's', '>= 0', 'Pausa con bomba apagada tras pre-infusion en BBW'],
    ['Extraccion_BBW', 'Tiempo Meta Extraccion', 'expTime', getPidSettingVal('expTime', 'wExp'), 's', '> 0', 'Objetivo de duracion de extraccion'],
    ['Extraccion_BBW', 'Peso Limite BBW', 'tWeight', getPidSettingVal('tWeight', 'wWeight'), 'g', '> 0', 'Peso objetivo de corte en taza'],
    ['Extraccion_BBW', 'Offset Goteo BBW', 'bbwOff', getPidSettingVal('bbwOff'), 'g', '>= 0', 'Compensacion base por goteo residual al cortar bomba'],
    ['Extraccion_BBW', 'Molienda DF54 Actual', 'grind', getPidSettingVal('grind', 'wGrind'), 'puntos', '0.0-9.0', 'Ajuste actual del molino DF54'],

    ['Control_Presion', 'Minimo Dimmer (Arranque Bomba)', 'dMin', getPidSettingVal('dMin'), '%', '15-85', 'Potencia minima para vencer valvula y extraer agua'],
    ['Control_Presion', 'Limite Maximo Presion (OPV)', 'pLim', getPidSettingVal('pLim'), 'bar', '3.0-15.0', 'Tope maximo permitido al DimmerLink'],
    ['Control_Presion', 'Perfil 3 Etapas Activo', 'pProf', getPidSettingVal('pProf'), '-', '0=Fija / 1=3 Etapas', 'Modo de control digital de presion'],
    ['Control_Presion', 'Presion Fija / Manual', 'pMan', getPidSettingVal('pMan'), 'bar', '0-pLim', 'Objetivo en modo manual'],
    ['Control_Presion', 'Etapa 1 Presion Inicial', 'pStg1', getPidSettingVal('pStg1'), 'bar', '0-pLim', 'Presion inicial por tiempo'],
    ['Control_Presion', 'Etapa 1 Duracion', 'tStg1', getPidSettingVal('tStg1'), 's', '0-30', 'Segundo de cambio hacia Etapa 2'],
    ['Control_Presion', 'Etapa 2 Presion Principal', 'pStg2', getPidSettingVal('pStg2'), 'bar', '0.5-pLim', 'Presion de extraccion principal'],
    ['Control_Presion', 'Etapa 3 Presion Final', 'pStg3', getPidSettingVal('pStg3'), 'bar', '0-pLim', 'Presion en los ultimos gramos'],
    ['Control_Presion', 'Etapa 3 Ultimos Gramos', 'pTailG', getPidSettingVal('pTailG'), 'g', '0-40', 'Ventana final en gramos antes de la meta']
  ];

  const actBeanObj = (typeof vaultBeansCache !== 'undefined' && Array.isArray(vaultBeansCache))
    ? vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId))
    : null;
  const actDose = Number((actBeanObj && actBeanObj.doseGrams) || getPidSettingVal('dose') || (typeof ultimaDosisPesada !== 'undefined' ? ultimaDosisPesada : 0) || 18.5);
  const actBeanName = (actBeanObj && actBeanObj.name) || getPidSettingVal('bean') || (typeof perfilesBbw !== 'undefined' && typeof perfilActivo !== 'undefined' && perfilesBbw[perfilActivo]?.bean) || '';
  if (actBeanName) {
    const bCtx = resolverContextoGranoCsv({ beanName: actBeanName, beanObj: actBeanObj, dose: actDose });
    rows.push(
      ['Grano_Activo', 'Nombre Grano', 'bean', bCtx.name, '-', '-', 'Bolsa seleccionada actualmente'],
      ['Grano_Activo', 'Tostador / Proceso / Tueste', 'roaster', [bCtx.roaster, bCtx.process, bCtx.roastLevel].filter(Boolean).join(' · ') || '-', '-', '-', 'Tostador, proceso y nivel de tueste'],
      ['Grano_Activo', 'Origen / Varietal / Altura', 'origin', [bCtx.origin, bCtx.variety, bCtx.altitude ? `${bCtx.altitude} msnm` : ''].filter(Boolean).join(' · ') || '-', 'msnm', '-', 'Terroir y altura de cultivo'],
      ['Grano_Activo', 'Fecha Tueste / Frescura', 'roastDate', bCtx.roastDate ? `${bCtx.roastDate} (${bCtx.freshDays || '?'} dias)` : '-', 'dias', '-', 'Fecha de tueste y dias transcurridos'],
      ['Grano_Activo', 'Puntaje SCA', 'scaScore', bCtx.scaScore || '-', 'pts', '70-100', 'Puntuacion de calidad SCA'],
      ['Grano_Activo', 'Notas de Cata', 'notes', bCtx.notes || '-', '-', '-', 'Perfil sensorial registrado'],
      ['Grano_Activo', 'Stock / Economia Bolsa', 'bagPrice', bCtx.bagPrice ? `Bolsa ${bCtx.initGrams}g $${bCtx.bagPrice} ($${bCtx.pricePerGram}/g · ~$${bCtx.cupCost}/shot)` : `${bCtx.remGrams || '-'}g / ${bCtx.initGrams || '-'}g`, 'moneda', '-', `Stock restante ${bCtx.remGrams || '-'}g para dosis ${actDose.toFixed(1)}g`]
    );
  }

  if (Array.isArray(globalHistory) && globalHistory.length > 0) {
    globalHistory.slice(0, MAX_CACHED_HISTORY).forEach((log, idx) => {
      if (log.isSteam) return;
      const rawDose = (typeof dosisPorShot !== 'undefined') ? parseFloat(dosisPorShot[idx]) : NaN;
      const dosis = rawDose > 0 ? rawDose : 0;
      const stats = calcularAnalisisShot(log, dosis);
      const meta = metaPorShot[idx] || log.savedMeta || null;
      const diag = construirDiagnosticoShot(log, stats, meta, dosis);
      const brake = obtenerDatosFreno(log, meta);
      const brakeStr = brake ? `Freno ${Number(brake.contactSec || brake.graphSec || 0).toFixed(1)}s (${Number(brake.temp || 0).toFixed(1)}C)` : 'Sin freno';
      const scoreStr = meta ? `NotaT ${meta.sTemp || 0}% / NotaP ${meta.sPres || 0}%` : '';
      const dtTxt = formatearFechaHoraShot(log.recordedAt || (meta && meta.recordedAt), false);
      const bCtx = resolverContextoGranoCsv({ beanName: (meta && meta.bean) || log.bean || '', meta, dose: dosis });
      const beanDesc = bCtx.name
        ? [
            bCtx.name,
            bCtx.origin,
            bCtx.altitude ? `${bCtx.altitude}msnm` : '',
            bCtx.scaScore ? `SCA ${bCtx.scaScore}` : '',
            bCtx.notes ? `Notas: ${bCtx.notes}` : '',
            bCtx.cupCost ? `Costo $${bCtx.cupCost}` : ''
          ].filter(Boolean).join(' · ')
        : 'Sin grano';
      const doseRatioStr = dosis > 0
        ? `Dosis:${dosis.toFixed(1)}g Ratio:1x${stats.finalRatio.toFixed(2)} Taza:${stats.finalW.toFixed(1)}g`
        : `Taza:${stats.finalW.toFixed(1)}g`;
      const grindStr = (meta && meta.grind !== undefined) ? ` | DF54:${Number(meta.grind).toFixed(1)}` : '';
      rows.push([
        'Historial_Reciente',
        `Extraccion #${globalHistory.length - idx}${dtTxt ? ` (${dtTxt})` : ''}`,
        `shot_${idx + 1}`,
        `${Number(log.duration || 0).toFixed(1)}s | ${doseRatioStr}${grindStr} | T:${stats.minTVal.toFixed(1)}-${stats.maxTVal.toFixed(1)}C (Prom ${stats.avgTVal.toFixed(1)}C) | P.Max:${Number(log.maxP || 0).toFixed(1)}b`,
        'resumen',
        scoreStr || '-',
        `${beanDesc} | ${diag.shortBadge} | ${brakeStr}`
      ]);
    });
  }

  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
  return { csv, filename: `Oster7200_PID_Ajustes_${stamp}.csv`, hasData: true };
}

function syncPidCsvSource() {
  const { csv, hasData } = generarCsvAjustesPid();
  const src = document.getElementById('pidCsvSource');
  if (src) src.value = hasData ? csv : '';
  return hasData;
}

async function compartirCsvPid(modo = 'share') {
  const { csv, filename, hasData } = generarCsvAjustesPid();
  if (!hasData) {
    mostrarToast('Sin datos PID aún: conéctate a la ESP32 primero', '#e67e22', 3500);
    return;
  }

  const file = (typeof File !== 'undefined')
    ? new File([csv], filename, { type: 'text/csv;charset=utf-8;' })
    : null;

  if (modo === 'share' && file && navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share({
        title: 'Ajustes PID - Oster 7200 PRO',
        text: 'CSV con todos los ajustes PID (Reposo, Extracción, Transición, Vapor) y métricas térmicas para analizar con Gemini.',
        files: [file]
      });
      mostrarToast('CSV de ajustes PID compartido ✔', '#10b981', 3000);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  descargarArchivoCsv(csv, filename);
  mostrarToast('CSV de ajustes PID descargado ✔ (listo para Gemini)', '#10b981', 3500);
}

function aplicarBannerDiagnostico(diag, liveHint) {
  const banner = document.getElementById('chartDiagBanner');
  const badge = document.getElementById('chartDiagBadge');
  const detail = document.getElementById('chartDiagDetail');
  const summary = document.getElementById('chartDiagSummary');
  const adjustment = document.getElementById('chartDiagAdjustment');
  if (!banner) return;

  if (liveHint) {
    banner.hidden = false;
    banner.className = 'report-diag-banner diag-live';
    badge.innerText = liveHint.badge;
    detail.innerText = liveHint.detail || '';
    summary.innerText = liveHint.summary || '';
    adjustment.innerText = liveHint.adjustment || '';
    return;
  }

  if (!diag) {
    banner.hidden = true;
    return;
  }

  const clsMap = {
    good: 'diag-good',
    adjust: 'diag-adjust',
    bad: 'diag-bad',
    purge: 'diag-live',
    steam: 'diag-steam'
  };
  banner.hidden = false;
  banner.className = 'report-diag-banner ' + (clsMap[diag.status] || 'diag-adjust');
  badge.innerText = diag.badge || '';
  detail.innerText = diag.detail || '';
  summary.innerText = diag.summary || '';
  adjustment.innerText = diag.adjustment || '';
}

function drawRoundedBox(ctx, x, y, w, h, r = 8) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderReportCanvas(log, stats, dosis, options = {}) {
  const hCanvas = document.getElementById('historyCanvas');
  if (!hCanvas) return;
  const hCtx = hCanvas.getContext('2d');
  const isLiveRunning = Boolean(options.isLiveRunning);
  const targetTempRef = Number(options.targetTemp || 0);
  const targetWeightRef = Number(options.targetWeight || 0);
  const brakeInfo = formatearFrenoInfo(options.brake);

  let cmpLog = null;
  let cmpStats = null;
  let cmpLabel = '';
  if (!isLiveRunning && compareShotIndex !== null && compareShotIndex !== currentChartId && globalHistory[compareShotIndex] && !globalHistory[compareShotIndex].isSteam) {
    cmpLog = globalHistory[compareShotIndex];
    const cmpDose = parseFloat(dosisPorShot[compareShotIndex] || cmpLog.dose || 0) || 0;
    cmpStats = calcularAnalisisShot(cmpLog, cmpDose);
    cmpLabel = `#${globalHistory.length - compareShotIndex}`;
  }

  let w = 0, h = 0;
  const resizeCanvas = () => {
    const dpr = window.devicePixelRatio || 1;
    w = hCanvas.clientWidth || 640;
    h = hCanvas.clientHeight || 360;
    hCanvas.width = Math.max(1, Math.floor(w * dpr));
    hCanvas.height = Math.max(1, Math.floor(h * dpr));
    hCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resizeCanvas();

  const validTemps = [
    ...(log.temp || []).filter((t) => t > 0),
    ...(cmpLog && cmpLog.temp ? cmpLog.temp.filter((t) => t > 0) : [])
  ];
  const minTRef = validTemps.length ? Math.min(...validTemps, targetTempRef || Infinity) : (targetTempRef || 90);
  const maxTRef = validTemps.length ? Math.max(...validTemps, targetTempRef || -Infinity) : (targetTempRef || 95);
  const minT = Math.floor(minTRef - 2);
  const maxT = Math.ceil(maxTRef + 2);
  const rangeT = Math.max(5, maxT - minT);

  const peakPCombined = Math.max(stats.peakPVal || 0, cmpStats ? (cmpStats.peakPVal || 0) : 0);
  const maxScaleP = peakPCombined > 12 ? 15 : 12;
  const maxScaleF = Math.max(3.0, Math.ceil(Math.max(stats.peakFlow || 0, cmpStats ? (cmpStats.peakFlow || 0) : 0)) + 0.5);
  const maxScaleW = Math.max(40, Math.ceil(Math.max(stats.maxW || 0, cmpStats ? (cmpStats.maxW || 0) : 0, targetWeightRef) / 10) * 10 + 10);
  const maxRatioPeak = stats.ratioArr.length ? Math.max(...stats.ratioArr) : 0;
  const maxScaleR = Math.max(2.5, Math.ceil(maxRatioPeak * 2) / 2 + 0.5);

  const pad = { top: 18, right: 54, bottom: 26, left: 52 };
  const curAxisSec = isLiveRunning
    ? Math.max(15, Math.ceil((Math.max(1, stats.n - 1) * 0.5 + 2) / 5) * 5)
    : Number(log.duration || ((stats.n - 1) * 0.5));
  const cmpAxisSec = cmpLog ? Number(cmpLog.duration || (((cmpStats ? cmpStats.n : 1) - 1) * 0.5)) : 0;
  const totalAxisSec = Math.max(0.5, curAxisSec, cmpAxisSec);
  const totalSteps = isLiveRunning
    ? Math.max(1, totalAxisSec * 2)
    : Math.max(1, stats.n - 1, cmpStats ? cmpStats.n - 1 : 0);

  window.updateGraphCursor = (cursorIndex = -1) => {
    lastCursorIndex = cursorIndex;
    hCtx.clearRect(0, 0, w, h);

    const plotW = Math.max(40, w - pad.left - pad.right);
    const plotH = Math.max(80, h - pad.top - pad.bottom);
    const panelGap = 16;
    const topH = Math.max(50, Math.round((plotH - panelGap) * 0.62));
    const topTop = pad.top;
    const botTop = pad.top + topH + panelGap;
    const botH = Math.max(40, plotH - topH - panelGap);

    const xFor = (i) => (stats.n <= 1 && !isLiveRunning && !cmpStats)
      ? pad.left + plotW / 2
      : pad.left + (Math.min(i, totalSteps) / totalSteps) * plotW;
    const xForSec = (sec) => {
      const spanSec = Math.max(0.5, totalSteps * 0.5);
      const clamped = Math.max(0, Math.min(Number(sec || 0), spanSec));
      return pad.left + (clamped / spanSec) * plotW;
    };

    // 1. Marcos de ambos paneles sincronizados
    hCtx.save();
    hCtx.fillStyle = '#0d1117';
    hCtx.strokeStyle = '#1e293b';
    hCtx.lineWidth = 1;
    drawRoundedBox(hCtx, pad.left, topTop, plotW, topH, 6);
    hCtx.fill();
    hCtx.stroke();
    drawRoundedBox(hCtx, pad.left, botTop, plotW, botH, 6);
    hCtx.fill();
    hCtx.stroke();
    hCtx.restore();

    // Sombreado sutil de fase Pre-1ª gota en panel hidráulico
    if (stats.firstDropIdx > 0) {
      const xDrop = xFor(stats.firstDropIdx);
      hCtx.fillStyle = 'rgba(59, 130, 246, 0.045)';
      hCtx.fillRect(pad.left + 1, topTop + 1, Math.max(0, xDrop - pad.left - 1), topH - 2);
    }

    // Cuadrícula horizontal + vertical compartida
    hCtx.save();
    hCtx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    hCtx.lineWidth = 1;
    hCtx.setLineDash([3, 4]);
    hCtx.beginPath();
    for (let j = 1; j <= 3; j++) {
      const yT = topTop + topH * (j / 4);
      hCtx.moveTo(pad.left, yT);
      hCtx.lineTo(pad.left + plotW, yT);
    }
    const botDivs = 3;
    for (let j = 1; j < botDivs; j++) {
      const yB = botTop + botH * (j / botDivs);
      hCtx.moveTo(pad.left, yB);
      hCtx.lineTo(pad.left + plotW, yB);
    }
    const timeDivs = 4;
    for (let j = 1; j < timeDivs; j++) {
      const xW = pad.left + plotW * (j / timeDivs);
      hCtx.moveTo(xW, topTop);
      hCtx.lineTo(xW, topTop + topH);
      hCtx.moveTo(xW, botTop);
      hCtx.lineTo(xW, botTop + botH);
    }
    hCtx.stroke();
    hCtx.restore();

    // Etiquetas de título de panel discretas
    hCtx.save();
    hCtx.font = '700 10px system-ui, sans-serif';
    hCtx.textAlign = 'left';
    hCtx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    const topPanelTitle = cmpLabel
      ? `HIDRÁULICA · PRESIÓN & CAUDAL  (👻 vs ${cmpLabel})`
      : 'HIDRÁULICA · PRESIÓN & CAUDAL';
    hCtx.fillText(topPanelTitle, pad.left + 8, topTop + 13);
    hCtx.fillText('EXTRACCIÓN · PESO & TEMPERATURA', pad.left + 8, botTop + 13);
    hCtx.restore();

    // Eje X compartido en la base
    hCtx.font = '11px ui-monospace, monospace';
    hCtx.fillStyle = '#94a3b8';
    for (let j = 0; j <= timeDivs; j++) {
      const tVal = (totalAxisSec * (j / timeDivs)).toFixed(1) + 's';
      const xLbl = pad.left + plotW * (j / timeDivs);
      hCtx.textAlign = (j === 0) ? 'left' : (j === timeDivs ? 'right' : 'center');
      hCtx.fillText(tVal, xLbl, h - 7);
    }

    // Líneas de referencia en Panel Superior (9 bar)
    const yForP = (v) => topTop + topH - (Math.max(0, Math.min(maxScaleP, v)) / maxScaleP) * topH;
    const yForF = (v) => topTop + topH - (Math.max(0, Math.min(maxScaleF, v)) / maxScaleF) * topH;
    const yForW = (v) => botTop + botH - (Math.max(0, Math.min(maxScaleW, v)) / maxScaleW) * botH;
    const yForT = (v) => botTop + botH - (Math.max(0, Math.min(rangeT, v - minT)) / rangeT) * botH;
    const yForR = (v) => botTop + botH - (Math.max(0, Math.min(maxScaleR, v)) / maxScaleR) * botH;

    if (reportLayers.pres && maxScaleP >= 9) {
      const y9 = yForP(9.0);
      hCtx.save();
      hCtx.strokeStyle = 'rgba(59, 130, 246, 0.28)';
      hCtx.setLineDash([4, 4]);
      hCtx.beginPath();
      hCtx.moveTo(pad.left, y9);
      hCtx.lineTo(pad.left + plotW, y9);
      hCtx.stroke();
      hCtx.fillStyle = 'rgba(96, 165, 250, 0.72)';
      hCtx.font = 'bold 10px system-ui, sans-serif';
      hCtx.textAlign = 'right';
      hCtx.fillText('9 bar', pad.left + plotW - 6, y9 - 3);
      hCtx.restore();
    }

    // Líneas de referencia en Panel Inferior (Temp meta & Peso meta)
    if (reportLayers.temp && targetTempRef > 0 && targetTempRef >= minT && targetTempRef <= maxT) {
      const yTm = yForT(targetTempRef);
      hCtx.save();
      hCtx.strokeStyle = 'rgba(244, 63, 94, 0.26)';
      hCtx.setLineDash([4, 4]);
      hCtx.beginPath();
      hCtx.moveTo(pad.left, yTm);
      hCtx.lineTo(pad.left + plotW, yTm);
      hCtx.stroke();
      hCtx.restore();
    }
    if (reportLayers.weight && targetWeightRef > 0 && targetWeightRef <= maxScaleW) {
      const yWm = yForW(targetWeightRef);
      hCtx.save();
      hCtx.strokeStyle = 'rgba(16, 185, 129, 0.28)';
      hCtx.setLineDash([4, 4]);
      hCtx.beginPath();
      hCtx.moveTo(pad.left, yWm);
      hCtx.lineTo(pad.left + plotW, yWm);
      hCtx.stroke();
      hCtx.fillStyle = 'rgba(52, 211, 153, 0.75)';
      hCtx.font = 'bold 10px system-ui, sans-serif';
      hCtx.textAlign = 'right';
      hCtx.fillText(`Meta ${targetWeightRef.toFixed(0)}g`, pad.left + plotW - 6, yWm - 3);
      hCtx.restore();
    }

    const drawSeriesArr = (arr, len, color, width, yMap, opts = {}) => {
      if (len <= 0) return;
      hCtx.save();
      hCtx.lineJoin = 'round';
      hCtx.lineCap = 'round';
      if (opts.dash) hCtx.setLineDash(opts.dash);
      hCtx.beginPath();
      for (let i = 0; i < len; i++) {
        const x = xFor(i);
        const y = yMap(arr[i], i);
        if (i === 0) hCtx.moveTo(x, y); else hCtx.lineTo(x, y);
      }
      hCtx.strokeStyle = color;
      hCtx.lineWidth = width;
      hCtx.stroke();

      if (opts.fillColor && opts.baseY !== undefined && len > 1) {
        hCtx.lineTo(xFor(len - 1), opts.baseY);
        hCtx.lineTo(xFor(0), opts.baseY);
        hCtx.closePath();
        hCtx.fillStyle = opts.fillColor;
        hCtx.fill();
      }

      if (!opts.dash && (len === 1 || isLiveRunning)) {
        const lastIdx = len - 1;
        hCtx.fillStyle = color;
        hCtx.beginPath();
        hCtx.arc(xFor(lastIdx), yMap(arr[lastIdx], lastIdx), 4, 0, Math.PI * 2);
        hCtx.fill();
      }
      hCtx.restore();
    };

    // --- PANEL SUPERIOR: GHOST + ACTUAL (Presión & Caudal) ---
    if (cmpStats) {
      if (reportLayers.pres) {
        drawSeriesArr(cmpStats.press, cmpStats.n, 'rgba(96, 165, 250, 0.40)', 1.7, yForP, { dash: [5, 4] });
      }
      if (reportLayers.flow && cmpStats.peakFlow > 0) {
        drawSeriesArr(cmpStats.flowArr, cmpStats.n, 'rgba(196, 181, 253, 0.36)', 1.5, yForF, { dash: [3, 3] });
      }
    }
    if (reportLayers.pres) {
      if (Array.isArray(log.targetPres) && log.targetPres.length >= stats.n && log.targetPres.some((v) => v > 0)) {
        drawSeriesArr(log.targetPres, stats.n, 'rgba(147, 197, 253, 0.65)', 1.5, yForP, { dash: [5, 4] });
      }
      drawSeriesArr(stats.press, stats.n, '#3b82f6', 2.4, yForP, {
        fillColor: 'rgba(59, 130, 246, 0.11)',
        baseY: topTop + topH
      });
    }
    if (reportLayers.flow && stats.peakFlow > 0) {
      drawSeriesArr(stats.flowArr, stats.n, '#a78bfa', 2.0, yForF);
    }

    // --- PANEL INFERIOR: GHOST + ACTUAL (Peso, Temperatura & Ratio opcional) ---
    if (cmpStats) {
      if (reportLayers.weight && cmpStats.maxW > 0) {
        drawSeriesArr(cmpStats.weights, cmpStats.n, 'rgba(52, 211, 153, 0.36)', 1.6, yForW, { dash: [5, 4] });
      }
      if (reportLayers.temp) {
        drawSeriesArr(cmpStats.temps, cmpStats.n, 'rgba(251, 113, 133, 0.36)', 1.5, yForT, { dash: [5, 4] });
      }
    }
    if (reportLayers.weight && stats.maxW > 0) {
      drawSeriesArr(stats.weights, stats.n, '#10b981', 2.4, yForW, {
        fillColor: 'rgba(16, 185, 129, 0.10)',
        baseY: botTop + botH
      });
      if (!isLiveRunning && stats.finalW > stats.curveMaxW + 0.3) {
        const fy = yForW(stats.finalW);
        hCtx.save();
        hCtx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
        hCtx.lineWidth = 1.5;
        hCtx.setLineDash([5, 4]);
        hCtx.beginPath();
        hCtx.moveTo(pad.left, fy);
        hCtx.lineTo(pad.left + plotW, fy);
        hCtx.stroke();
        hCtx.setLineDash([]);
        hCtx.fillStyle = '#34d399';
        hCtx.font = 'bold 10px ui-monospace, monospace';
        hCtx.textAlign = 'right';
        hCtx.fillText(`Taza ${stats.finalW.toFixed(1)} g`, pad.left + plotW - 6, Math.max(botTop + 12, fy - 4));
        hCtx.restore();
      }
    }
    if (reportLayers.temp) {
      drawSeriesArr(stats.temps, stats.n, '#f43f5e', 2.2, yForT);
    }
    if (reportLayers.ratio && dosis > 0 && stats.maxW > 0) {
      drawSeriesArr(stats.ratioArr, stats.n, '#f59e0b', 2.0, yForR, { dash: [5, 3] });
    }

    // Hitos de Ratio (1:1, 1:1.5, 1:2) dibujados limpio sobre Peso (o Ratio) sin duplicar curva
    if ((reportLayers.weight || reportLayers.ratio) && dosis > 0 && stats.maxW > 0) {
      stats.ratioMilestones.forEach((m) => {
        const mx = xFor(m.idx);
        const my = reportLayers.weight
          ? yForW(Math.max(0, stats.weights[m.idx]))
          : yForR(stats.ratioArr[m.idx]);
        hCtx.save();
        hCtx.fillStyle = '#f59e0b';
        hCtx.strokeStyle = '#090d13';
        hCtx.lineWidth = 1.5;
        hCtx.beginPath();
        hCtx.arc(mx, my, 4, 0, Math.PI * 2);
        hCtx.fill();
        hCtx.stroke();
        hCtx.fillStyle = '#fde68a';
        hCtx.font = 'bold 10px ui-monospace, monospace';
        hCtx.textAlign = mx > pad.left + plotW - 42 ? 'right' : 'left';
        hCtx.fillText(`1:${m.targetR}`, mx + (mx > pad.left + plotW - 42 ? -6 : 6), Math.max(botTop + 14, my - 5));
        hCtx.restore();
      });
    }

    // Marcadores verticales compartidos en AMBOS paneles (1ª gota y Freno)
    if (stats.firstDropIdx >= 0) {
      const xDrop = xFor(stats.firstDropIdx);
      hCtx.save();
      hCtx.strokeStyle = 'rgba(52, 211, 153, 0.50)';
      hCtx.setLineDash([2, 3]);
      hCtx.beginPath();
      hCtx.moveTo(xDrop, topTop);
      hCtx.lineTo(xDrop, topTop + topH);
      hCtx.moveTo(xDrop, botTop);
      hCtx.lineTo(xDrop, botTop + botH);
      hCtx.stroke();
      hCtx.fillStyle = '#34d399';
      hCtx.font = 'bold 10px system-ui, sans-serif';
      hCtx.textAlign = xDrop > pad.left + plotW * 0.8 ? 'right' : 'left';
      hCtx.fillText(`💧 ${stats.firstDropSec.toFixed(1)}s`, xDrop + (xDrop > pad.left + plotW * 0.8 ? -4 : 4), topTop + 26);
      hCtx.restore();
    }
    if (brakeInfo) {
      const xBrake = xForSec(brakeInfo.graphSec);
      hCtx.save();
      hCtx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
      hCtx.lineWidth = 1.5;
      hCtx.setLineDash([4, 3]);
      hCtx.beginPath();
      hCtx.moveTo(xBrake, topTop);
      hCtx.lineTo(xBrake, topTop + topH);
      hCtx.moveTo(xBrake, botTop);
      hCtx.lineTo(xBrake, botTop + botH);
      hCtx.stroke();
      hCtx.fillStyle = '#f87171';
      hCtx.font = 'bold 10px system-ui, sans-serif';
      hCtx.textAlign = xBrake > pad.left + plotW * 0.78 ? 'right' : 'left';
      hCtx.fillText(`🛑 ${brakeInfo.secText}`, xBrake + (xBrake > pad.left + plotW * 0.78 ? -4 : 4), topTop + 39);
      hCtx.restore();
    }

    // 2. Ejes Y limpios FUERA del área de curvas (en los márgenes izq/der)
    hCtx.font = '600 10px ui-monospace, monospace';
    // Panel superior Izq: Presión (bar)
    if (reportLayers.pres) {
      hCtx.textAlign = 'right';
      hCtx.fillStyle = '#60a5fa';
      for (let j = 0; j <= 4; j++) {
        const pVal = maxScaleP - (maxScaleP * (j / 4));
        const yPos = topTop + topH * (j / 4) + (j === 0 ? 8 : (j === 4 ? 0 : 3));
        hCtx.fillText(`${pVal.toFixed(0)}b`, pad.left - 6, yPos);
      }
    }
    // Panel superior Der: Caudal (g/s)
    if (reportLayers.flow && stats.peakFlow > 0) {
      hCtx.textAlign = 'left';
      hCtx.fillStyle = '#c4b5fd';
      for (let j = 0; j <= 4; j++) {
        const fVal = maxScaleF - (maxScaleF * (j / 4));
        const yPos = topTop + topH * (j / 4) + (j === 0 ? 8 : (j === 4 ? 0 : 3));
        hCtx.fillText(`${fVal.toFixed(1)}g/s`, pad.left + plotW + 6, yPos);
      }
    }
    // Panel inferior Izq: Peso (g)
    if (reportLayers.weight && stats.maxW > 0) {
      hCtx.textAlign = 'right';
      hCtx.fillStyle = '#34d399';
      for (let j = 0; j <= 2; j++) {
        const wVal = maxScaleW - (maxScaleW * (j / 2));
        const yPos = botTop + botH * (j / 2) + (j === 0 ? 8 : (j === 2 ? 0 : 3));
        hCtx.fillText(`${wVal.toFixed(0)}g`, pad.left - 6, yPos);
      }
    }
    // Panel inferior Der: Temperatura (°C)
    if (reportLayers.temp) {
      hCtx.textAlign = 'left';
      hCtx.fillStyle = '#fb7185';
      for (let j = 0; j <= 2; j++) {
        const tVal = maxT - (rangeT * (j / 2));
        const yPos = botTop + botH * (j / 2) + (j === 0 ? 8 : (j === 2 ? 0 : 3));
        hCtx.fillText(`${tVal.toFixed(0)}°C`, pad.left + plotW + 6, yPos);
      }
    }

    // 3. Crosshair sincronizado + HUD flotante
    if (!isLiveRunning && cursorIndex >= 0 && cursorIndex <= totalSteps) {
      const curIdx = Math.min(stats.n - 1, cursorIndex);
      const curX = xFor(cursorIndex);
      const drawDot = (cx, cy, color) => {
        hCtx.save();
        hCtx.fillStyle = color;
        hCtx.strokeStyle = '#090d13';
        hCtx.lineWidth = 1.8;
        hCtx.beginPath();
        hCtx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        hCtx.fill();
        hCtx.stroke();
        hCtx.restore();
      };

      hCtx.save();
      hCtx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      hCtx.lineWidth = 1;
      hCtx.beginPath();
      hCtx.moveTo(curX, topTop);
      hCtx.lineTo(curX, topTop + topH);
      hCtx.moveTo(curX, botTop);
      hCtx.lineTo(curX, botTop + botH);
      hCtx.stroke();
      hCtx.restore();

      if (curIdx >= 0) {
        if (reportLayers.pres) drawDot(curX, yForP(stats.press[curIdx]), '#3b82f6');
        if (reportLayers.flow && stats.peakFlow > 0) drawDot(curX, yForF(stats.flowArr[curIdx]), '#a78bfa');
        if (reportLayers.weight && stats.maxW > 0) drawDot(curX, yForW(stats.weights[curIdx]), '#10b981');
        if (reportLayers.temp) drawDot(curX, yForT(stats.temps[curIdx]), '#f43f5e');
        if (reportLayers.ratio && dosis > 0 && stats.maxW > 0) drawDot(curX, yForR(stats.ratioArr[curIdx]), '#f59e0b');
      }

      const hudRows = [{ txt: `⏱ ${(cursorIndex * 0.5).toFixed(1)} s`, col: '#f8fafc' }];
      if (curIdx >= 0) {
        hudRows.push({ txt: `● Presión: ${stats.press[curIdx].toFixed(1)} bar`, col: '#60a5fa' });
        if (stats.peakFlow > 0) hudRows.push({ txt: `● Caudal: ${stats.flowArr[curIdx].toFixed(2)} g/s`, col: '#c4b5fd' });
        if (stats.maxW > 0) hudRows.push({ txt: `● Peso: ${stats.weights[curIdx].toFixed(1)} g`, col: '#34d399' });
        hudRows.push({ txt: `● Temp: ${stats.temps[curIdx].toFixed(1)} °C`, col: '#fb7185' });
        if (dosis > 0 && stats.maxW > 0) {
          hudRows.push({ txt: `● Ratio: 1:${stats.ratioArr[curIdx].toFixed(2)}`, col: '#fbbf24' });
        }
      }
      if (cmpStats) {
        const cmpIdx = Math.min(cmpStats.n - 1, cursorIndex);
        hudRows.push({
          txt: `👻 ${cmpLabel}: ${cmpStats.press[cmpIdx].toFixed(1)}b · ${cmpStats.flowArr[cmpIdx].toFixed(1)}g/s · ${cmpStats.weights[cmpIdx].toFixed(1)}g`,
          col: '#94a3b8'
        });
      }
      if (brakeInfo && (cursorIndex * 0.5) >= (brakeInfo.graphSec - 0.25)) {
        hudRows.push({ txt: `🛑 Freno activo (${brakeInfo.secText})`, col: '#f87171' });
      }

      const boxW = cmpStats ? 210 : (brakeInfo ? 172 : 152);
      const boxH = 14 + hudRows.length * 16;
      let boxX = curX > pad.left + plotW * 0.55 ? curX - boxW - 12 : curX + 12;
      if (boxX < pad.left + 6) boxX = pad.left + 6;
      if (boxX + boxW > pad.left + plotW - 6) boxX = pad.left + plotW - boxW - 6;
      const boxY = topTop + 8;

      hCtx.save();
      hCtx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      hCtx.strokeStyle = '#334155';
      hCtx.lineWidth = 1;
      drawRoundedBox(hCtx, boxX, boxY, boxW, boxH, 8);
      hCtx.fill();
      hCtx.stroke();
      hCtx.textAlign = 'left';
      hCtx.font = '600 11px ui-monospace, monospace';
      hudRows.forEach((row, rIdx) => {
        hCtx.fillStyle = row.col;
        hCtx.fillText(row.txt, boxX + 9, boxY + 18 + rIdx * 16);
      });
      hCtx.restore();
    }
  };

  window.updateGraphCursor(isLiveRunning ? -1 : lastCursorIndex);

  if (isLiveRunning) {
    hCanvas.onmousemove = null;
    hCanvas.ontouchmove = null;
    hCanvas.onmouseleave = null;
    hCanvas.ontouchend = null;
  } else {
    const moveCursor = (e) => {
      pausarAutoCierreChart();
      const rect = hCanvas.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const mouseX = clientX - rect.left;
      const plotW = Math.max(10, rect.width - pad.left - pad.right);
      const rel = Math.max(0, Math.min(1, (mouseX - pad.left) / plotW));
      const maxStep = Math.max(0, Math.round(totalSteps));
      const idx = Math.max(0, Math.min(maxStep, Math.round(rel * maxStep)));
      window.updateGraphCursor(idx);
    };

    hCanvas.onmousemove = moveCursor;
    hCanvas.ontouchmove = (e) => { e.preventDefault(); moveCursor(e); };
    hCanvas.onmouseleave = () => window.updateGraphCursor(-1);
    hCanvas.ontouchend = () => window.updateGraphCursor(-1);
  }

  if (chartResizeHandler) window.removeEventListener('resize', chartResizeHandler);
  chartResizeHandler = () => {
    const modal = document.getElementById('chartModal');
    if (modal && modal.open) {
      resizeCanvas();
      window.updateGraphCursor(isLiveRunning ? -1 : lastCursorIndex);
    }
  };
  window.addEventListener('resize', chartResizeHandler);
}

function syncChartNavAndCompareControls(mode, currentLog) {
  const navGroup = document.getElementById('chartShotNavGroup');
  const shotSelect = document.getElementById('chartShotSelect');
  const btnPrev = document.getElementById('btnPrevShot');
  const btnNext = document.getElementById('btnNextShot');
  const cmpWrap = document.getElementById('chartCompareWrap');
  const cmpSelect = document.getElementById('chartCompareSelect');
  const hasHistory = Array.isArray(globalHistory) && globalHistory.length > 0;
  const isLive = (mode === 'live');

  if (navGroup && shotSelect) {
    if (isLive || !hasHistory) {
      navGroup.hidden = true;
    } else {
      navGroup.hidden = false;
      const activeIdx = (currentChartId !== null && currentChartId >= 0 && currentChartId < globalHistory.length) ? currentChartId : 0;
      shotSelect.innerHTML = '';
      globalHistory.forEach((item, idx) => {
        if (!item) return;
        const opt = document.createElement('option');
        opt.value = String(idx);
        const dtShort = formatearFechaHoraShot(item.recordedAt || (item.savedMeta && item.savedMeta.recordedAt), true);
        const bean = (!item.isSteam && ((metaPorShot[idx] && metaPorShot[idx].bean) || item.bean)) || '';
        const kind = item.isSteam ? 'Vapor' : `${Number(item.duration || 0).toFixed(0)}s`;
        opt.textContent = `#${globalHistory.length - idx}${dtShort ? ` · ${dtShort}` : ''}${bean ? ` · ${bean}` : ` · ${kind}`}`;
        if (idx === activeIdx) opt.selected = true;
        shotSelect.appendChild(opt);
      });
      if (btnPrev) btnPrev.disabled = (activeIdx <= 0);
      if (btnNext) btnNext.disabled = (activeIdx >= globalHistory.length - 1);
    }
  }

  if (cmpWrap && cmpSelect) {
    const canCompare = !isLive && !(currentLog && currentLog.isSteam) && globalHistory.some((it, i) => it && !it.isSteam && i !== currentChartId);
    if (!canCompare) {
      cmpWrap.hidden = true;
      compareShotIndex = null;
    } else {
      cmpWrap.hidden = false;
      if (compareShotIndex === currentChartId || !globalHistory[compareShotIndex] || globalHistory[compareShotIndex].isSteam) {
        compareShotIndex = null;
      }
      cmpSelect.innerHTML = '';
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Ninguna';
      cmpSelect.appendChild(noneOpt);
      globalHistory.forEach((item, idx) => {
        if (!item || item.isSteam || idx === currentChartId) return;
        const opt = document.createElement('option');
        opt.value = String(idx);
        const dtShort = formatearFechaHoraShot(item.recordedAt || (item.savedMeta && item.savedMeta.recordedAt), true);
        const bean = ((metaPorShot[idx] && metaPorShot[idx].bean) || item.bean) || '';
        const goldPrefix = (item.isGolden || (metaPorShot[idx] && metaPorShot[idx].isGolden)) ? '⭐ ' : '';
        opt.textContent = `${goldPrefix}#${globalHistory.length - idx}${dtShort ? ` · ${dtShort}` : ''}${bean ? ` · ${bean}` : ` (${Number(item.duration || 0).toFixed(0)}s)`}`;
        if (compareShotIndex === idx) opt.selected = true;
        cmpSelect.appendChild(opt);
      });
    }
  }
}

function actualizarBotonShotDorado(mode, log) {
  const goldBtn = document.getElementById('btnToggleGoldShot');
  if (!goldBtn) return;
  const show = (mode !== 'live' && log && !log.isSteam && currentChartId !== null && globalHistory[currentChartId]);
  goldBtn.hidden = !show;
  if (!show) return;
  const item = globalHistory[currentChartId];
  const isGold = Boolean(item.isGolden || (item.savedMeta && item.savedMeta.isGolden));
  goldBtn.textContent = isGold ? '⭐ Shot Dorado ✔' : '☆ Shot Dorado';
  goldBtn.style.borderColor = isGold ? 'rgba(245, 158, 11, 0.8)' : '';
  goldBtn.style.background = isGold ? 'rgba(245, 158, 11, 0.2)' : '';
  goldBtn.style.color = isGold ? '#fde68a' : '';
}

function alternarShotDorado(idxOverride = null) {
  const idx = (idxOverride !== null && idxOverride !== undefined) ? idxOverride : currentChartId;
  if (idx === null || !globalHistory[idx] || globalHistory[idx].isSteam) return;
  const item = globalHistory[idx];
  const nextGold = !Boolean(item.isGolden || (item.savedMeta && item.savedMeta.isGolden));
  item.isGolden = nextGold;
  if (!item.savedMeta) item.savedMeta = {};
  item.savedMeta.isGolden = nextGold;
  metaPorShot[idx] = item.savedMeta;
  registrarOverrideShotNube(item, { isGolden: nextGold });
  persistirHistorialLocal();
  renderHistoryCards();
  actualizarBotonShotDorado(chartModalMode, item);
  if (typeof syncChartNavAndCompareControls === 'function') syncChartNavAndCompareControls(chartModalMode, item);
  if (typeof mostrarToast === 'function') {
    mostrarToast(nextGold ? '⭐ Marcado como Shot Dorado (referencia en vivo)' : 'Shot Dorado quitado', nextGold ? '#f59e0b' : '#94a3b8', 2400);
  }
  resolverUrlHmi7B(false).then((baseUrl) => {
    if (baseUrl) {
      fetch(`${baseUrl}/goldenShot?id=${encodeURIComponent(item.id || 0)}&gold=${nextGold ? 1 : 0}`).catch(() => {});
    }
  }).catch(() => {});
}

function navegarShotHistorial(delta) {
  if (!Array.isArray(globalHistory) || globalHistory.length === 0) return;
  const base = (currentChartId !== null) ? currentChartId : 0;
  const target = base + delta;
  if (target < 0 || target >= globalHistory.length) return;
  verGraficoHistorial(target);
}

function renderReportModalView(cfg) {
  const {
    mode,
    title,
    log,
    stats,
    dosis,
    meta,
    diag,
    liveStatus,
    liveHint
  } = cfg;

  chartModalMode = mode;
  activeReportLog = log;
  activeReportMeta = meta || null;
  activeReportDosis = dosis || 0;

  const modal = document.getElementById('chartModal');
  if (modal && !modal.open) {
    modal.showModal();
  }

  document.getElementById('chartTitle').innerText = title;
  document.getElementById('statDoseEditWrap').style.display = 'none';
  document.getElementById('statDoseVal').style.display = 'inline-block';
  syncChartNavAndCompareControls(mode, log);
  actualizarBotonShotDorado(mode, log);

  const phaseBadge = document.getElementById('chartPhaseBadge');
  const keepBtn = document.getElementById('btnKeepChartOpen');
  const csvBtn = document.getElementById('btnDownloadCsv');
  const livePresBar = document.getElementById('chartLivePresBar');

  if (livePresBar) livePresBar.hidden = (mode !== 'live');

  if (mode === 'live') {
    if (phaseBadge) {
      phaseBadge.hidden = false;
      phaseBadge.className = 'phase-badge is-live';
      phaseBadge.innerHTML = `<span class="live-dot" aria-hidden="true"></span>${liveHint ? liveHint.phase : 'EN VIVO'}`;
    }
    if (keepBtn) keepBtn.hidden = true;
    if (csvBtn) csvBtn.hidden = true;
  } else if (mode === 'history') {
    cancelarAutoCierreChart();
    if (phaseBadge) {
      phaseBadge.hidden = false;
      phaseBadge.className = 'phase-badge';
      phaseBadge.innerText = '📊 HISTORIAL';
    }
    if (keepBtn) keepBtn.hidden = true;
    if (csvBtn) csvBtn.hidden = false;
  } else {
    if (csvBtn) csvBtn.hidden = false;
  }

  const brake = obtenerDatosFreno(log, meta);
  const brakeInfo = formatearFrenoInfo(brake);
  const metaParts = [];
  const dtFull = formatearFechaHoraShot((log && log.recordedAt) || (meta && meta.recordedAt), false);
  if (dtFull) metaParts.push(`🕒 ${dtFull}`);
  if (meta) {
    if (meta.bean) metaParts.push(`Grano: ${meta.bean}`);
    if (meta.grind !== undefined) metaParts.push(`Molienda DF54: ${String(meta.grind).replace('.', ',')}`);
    if (meta.extMode !== undefined) {
      const mLbl = meta.extMode == 2 ? `Perfil JSON (${meta.spName || lastStatusData?.spName || 'Sprofiler'})` : (meta.extMode == 1 ? 'Modo: BBW' : 'Modo: Flow Profiling');
      metaParts.push(mLbl);
    }
    if (meta.target) metaParts.push(`Meta: ${meta.target}°C`);
    if (meta.sTemp > 0 || meta.sPres > 0) metaParts.push(`Nota T:${meta.sTemp}% P:${meta.sPres}%`);
  }
  if (brakeInfo) metaParts.push(brakeInfo.metaText);
  document.getElementById('chartMetaRow').innerText = metaParts.join(' · ') || 'Curva muestreada cada 0.5s en memoria ESP32';

  const isLive = (mode === 'live');
  const editDoseBtn = document.getElementById('btnEditDose');
  if (editDoseBtn) editDoseBtn.style.display = (log.isSteam || isLive) ? 'none' : 'inline-block';

  if (log.isSteam) {
    document.getElementById('statRatio').innerText = '--';
    document.getElementById('statRatioSub').innerText = 'Modo vapor';
    document.getElementById('statDoseVal').innerText = '--';
    document.getElementById('statDoseSub').innerText = 'No aplica';
  } else {
    const currentW = isLive && liveStatus && liveStatus.peso !== undefined ? Number(liveStatus.peso) : stats.maxW;
    const liveRatio = (dosis > 0 && currentW > 0) ? (currentW / dosis) : stats.finalRatio;
    const liveEbf = (dosis > 0 && currentW > 0) ? ((dosis / currentW) * 100) : stats.ebfPct;

    document.getElementById('statDoseVal').innerText = dosis > 0 ? `${dosis.toFixed(1)} g` : '-- g';
    document.getElementById('statDoseSub').innerText = isLive
      ? (dosis > 0 ? 'Dosis registrada (IKAPE)' : 'Sin dosis registrada')
      : (dosis > 0 ? 'Pulsa ✏️ para ajustar' : 'Pulsa ✏️ para asignar');

    if (dosis > 0 && currentW > 0) {
      document.getElementById('statRatio').innerText = `1:${liveRatio.toFixed(2)}`;
      document.getElementById('statRatioSub').innerText = `EBF: ${liveEbf.toFixed(1)}% · ${dosis.toFixed(1)}g → ${currentW.toFixed(1)}g`;
    } else if (dosis > 0 && isLive) {
      document.getElementById('statRatio').innerText = '1:0.00';
      document.getElementById('statRatioSub').innerText = `Dosis ${dosis.toFixed(1)}g lista`;
    } else if (currentW > 0) {
      document.getElementById('statRatio').innerText = 'Sin dosis';
      document.getElementById('statRatioSub').innerText = isLive ? 'Esperando dosis IKAPE' : 'Asigna dosis con ✏️';
    } else {
      document.getElementById('statRatio').innerText = '--';
      document.getElementById('statRatioSub').innerText = isLive ? 'Esperando flujo en taza' : 'Sin datos de peso';
    }
  }

  if (isLive && liveStatus) {
    const curWeight = Number(liveStatus.peso || 0);
    const curTemp = Number(liveStatus.actual || 0);
    const curPres = Number(liveStatus.presion || 0);
    const curFlow = Number(liveStatus.flow || 0);
    const targetW = Number(liveStatus.tWeight || (meta && meta.tWeight) || 0);
    const targetT = Number(liveStatus.objetivo || (meta && meta.target) || 0);
    const pumpSec = liveExtraction ? ((performance.now() - liveExtraction.startedAt) / 1000) : 0;

    document.getElementById('statMaxW').innerText = (liveStatus.ble == 1 || curWeight > 0) ? `${curWeight.toFixed(1)} g` : '-- g';
    document.getElementById('statEndW').innerText = (liveStatus.extMode == 1 && targetW > 0)
      ? `Meta BBW: ${targetW.toFixed(1)} g`
      : (liveStatus.ble == 1 ? `Pico: ${stats.maxW.toFixed(1)} g` : 'Sin balanza BLE');

    const contactSec = Number(liveStatus.tiempo || 0);
    document.getElementById('statDur').innerText = contactSec > 0 ? `${contactSec.toFixed(1)} s` : `${pumpSec.toFixed(1)} s`;
    document.getElementById('statDurSub').innerText = contactSec > 0
      ? (stats.firstDropSec !== null ? `1ª gota: ${stats.firstDropSec.toFixed(1)}s · Bomba: ${pumpSec.toFixed(1)}s` : `Bomba: ${pumpSec.toFixed(1)}s`)
      : 'Esperando >1.5 bar (preinfusión)';

    document.getElementById('statFlowAvg').innerText = `${curFlow.toFixed(2)} g/s`;
    document.getElementById('statFlowPeak').innerText = stats.peakFlow > 0 ? `Pico: ${stats.peakFlow.toFixed(1)} g/s` : 'Midendo caudal';

    document.getElementById('statMaxT').innerText = `${curTemp.toFixed(1)}°C`;
    document.getElementById('statTempSub').innerText = targetT > 0
      ? `Meta: ${Math.round(targetT)}°C (Δ${(curTemp - targetT >= 0 ? '+' : '')}${(curTemp - targetT).toFixed(1)}°)`
      : `${stats.minTVal.toFixed(1)}–${stats.maxTVal.toFixed(1)}°C`;

    document.getElementById('statMaxP').innerText = `${curPres.toFixed(1)} bar`;
    const tgtP = Number(liveStatus.pTarget !== undefined ? liveStatus.pTarget : pressureCfg.pTarget || 9.0);
    const dimPct = Number(liveStatus.dimmer !== undefined ? liveStatus.dimmer : 0);
    let presHint = `Meta: ${tgtP.toFixed(1)}b · Dimmer ${dimPct}% · Pico ${stats.peakPVal.toFixed(1)}b`;
    if (liveStatus.freno == 1) presHint = `Freno (${tgtP.toFixed(1)}b) · Dimmer ${dimPct}%`;
    else if (liveStatus.pOverride == 1) presHint = `Manual Vivo (${tgtP.toFixed(1)}b) · Dimmer ${dimPct}%`;
    document.getElementById('statPresSub').innerText = presHint;
  } else {
    document.getElementById('statMaxW').innerText = stats.finalW > 0 ? `${stats.finalW.toFixed(1)} g` : '-- g';
    document.getElementById('statEndW').innerText = stats.finalW > 0
      ? (stats.finalW > stats.curveMaxW + 0.3
          ? `Corte: ${stats.curveMaxW.toFixed(1)} g (+${(stats.finalW - stats.curveMaxW).toFixed(1)} g goteo)`
          : `Final: ${stats.endW.toFixed(1)} g`)
      : 'Sin balanza';

    const shownDur = (log.contactTime > 0) ? log.contactTime : Number(log.duration || 0);
    document.getElementById('statDur').innerText = `${shownDur.toFixed(1)} s`;
    if (stats.firstDropSec !== null) {
      const pumpTotalTxt = (log.contactTime > 0 && Math.abs(Number(log.duration || 0) - log.contactTime) >= 0.4)
        ? ` · Bomba: ${Number(log.duration).toFixed(1)}s`
        : ` · Flujo: ${stats.flowTimeSec.toFixed(1)}s`;
      const dropTxt = stats.firstDropMayLag ? `≤${stats.firstDropSec.toFixed(1)}s*` : `${stats.firstDropSec.toFixed(1)}s`;
      const durSubEl = document.getElementById('statDurSub');
      durSubEl.innerText = `1ª lectura peso: ${dropTxt}${pumpTotalTxt}`;
      durSubEl.title = stats.firstDropMayLag
        ? `Primera lectura >=0,2g en la Timemore desde bomba ON (t=0). La balanza saltó +${Number(stats.firstDropJumpG || 0).toFixed(1)}g de golpe; la gota real probablemente cayó antes.`
        : 'Primera lectura >=0,2g (o >=0,1g sostenida) en la Timemore contando desde bomba ON (t=0).';
    } else {
      const durSubEl = document.getElementById('statDurSub');
      durSubEl.innerText = '1ª gota: --';
      durSubEl.title = '';
    }

    document.getElementById('statFlowAvg').innerText = stats.avgFlow > 0 ? `${stats.avgFlow.toFixed(2)} g/s` : '-- g/s';
    document.getElementById('statFlowPeak').innerText = stats.peakFlow > 0 ? `Pico: ${stats.peakFlow.toFixed(1)} g/s` : 'Sin flujo';

    document.getElementById('statMaxT').innerText = stats.avgTVal > 0 ? `${stats.avgTVal.toFixed(1)}°C` : `${log.maxT}°C`;
    document.getElementById('statTempSub').innerText = stats.avgTVal > 0 ? `${stats.minTVal.toFixed(1)}–${stats.maxTVal.toFixed(1)}°C (Δ${stats.deltaTVal.toFixed(1)}°)` : `Máx: ${log.maxT}°C`;

    document.getElementById('statMaxP').innerText = `${Number(log.maxP || stats.peakPVal || 0).toFixed(1)} bar`;
    const presAvgTxt = stats.avgPMain > 0 ? `Prom ≥4b: ${stats.avgPMain.toFixed(1)}b (${stats.mainPresSec.toFixed(1)}s)` : (stats.avgPVal > 0 ? `Prom: ${stats.avgPVal.toFixed(1)} bar` : 'Sin presión');
    document.getElementById('statPresSub').innerText = presAvgTxt;
  }

  aplicarBannerDiagnostico(diag, liveHint);
  if (typeof renderizarPanelSaborModal === 'function') {
    renderizarPanelSaborModal({ mode, log, meta, diag });
  }
  if (typeof renderizarPanelGeminiModal === 'function') {
    renderizarPanelGeminiModal({ mode, log, meta, diag });
  }

  // Renderizar hitos clave del shot
  const msContainer = document.getElementById('chartMilestones');
  msContainer.innerHTML = '';
  if (stats.firstDropSec !== null) {
    const chip = document.createElement('span');
    chip.className = 'milestone-chip';
    chip.style.borderColor = stats.firstDropMayLag ? 'rgba(245, 158, 11, 0.5)' : 'rgba(16, 185, 129, 0.5)';
    chip.style.background = stats.firstDropMayLag ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.12)';
    chip.style.color = stats.firstDropMayLag ? '#fbbf24' : '#34d399';
    chip.innerText = stats.firstDropMayLag
      ? `💧 1ª gota (peso): ≤${stats.firstDropSec.toFixed(1)}s*`
      : `💧 1ª gota (peso): ${stats.firstDropSec.toFixed(1)}s`;
    chip.title = stats.firstDropMayLag
      ? `Lectura >=0,2g desde bomba ON (t=0). La balanza saltó +${Number(stats.firstDropJumpG || 0).toFixed(1)}g de golpe, así que la gota real pudo caer ~2–4s antes.`
      : 'Primera lectura >=0,2g (o >=0,1g sostenida) en la Timemore contando desde bomba ON (t=0).';
    msContainer.appendChild(chip);
  }
  if (brakeInfo) {
    const chip = document.createElement('span');
    chip.className = 'milestone-chip';
    chip.style.borderColor = 'rgba(248, 113, 113, 0.55)';
    chip.style.background = 'rgba(239, 68, 68, 0.14)';
    chip.style.color = '#fca5a5';
    chip.innerText = brakeInfo.chipText;
    msContainer.appendChild(chip);
  }
  if (stats.peakPIdx >= 0 && stats.peakPVal > 1.5) {
    const chip = document.createElement('span');
    chip.className = 'milestone-chip';
    chip.style.borderColor = 'rgba(52, 152, 219, 0.5)';
    chip.style.background = 'rgba(52, 152, 219, 0.12)';
    chip.style.color = '#60a5fa';
    chip.innerText = `⚡ Pico ${stats.peakPVal.toFixed(1)}b @ ${(stats.peakPIdx * 0.5).toFixed(1)}s`;
    msContainer.appendChild(chip);
  }
  stats.ratioMilestones.forEach((m) => {
    const chip = document.createElement('span');
    chip.className = 'milestone-chip';
    chip.innerText = `⚖️ 1:${m.targetR} @ ${m.sec.toFixed(1)}s`;
    msContainer.appendChild(chip);
  });

  renderReportCanvas(log, stats, dosis, {
    isLiveRunning: isLive,
    targetTemp: meta ? meta.target : (liveStatus ? liveStatus.objetivo : 0),
    targetWeight: meta ? meta.tWeight : (liveStatus ? liveStatus.tWeight : 0),
    brake
  });
}

function obtenerLiveHint(d, shot) {
  const pStage = Number(d.pStage || 0);
  const pTarget = Number(d.pTarget !== undefined ? d.pTarget : 9.0);
  const dimPct = Number(d.dimmer || 0);
  const tailG = Number(d.pTailG || 10.0);
  let phase = (d.extMode == 2) ? `📂 ${(d.spName || 'PERFIL JSON').toUpperCase()}` : ((d.extMode == 1) ? 'BREW BY WEIGHT' : 'FLOW PROFILING');
  if (d.freno == 1 || pStage === 5) phase = 'FRENO ACTIVO';
  else if (d.pOverride == 1 || pStage === 4) phase = (d.pProf == 1) ? 'MANUAL EN VIVO' : 'PRESIÓN FIJA';
  else if (d.extMode == 1 && d.bFlowCap == 1) phase = '🛡️ TOPE CAUDAL ANTI-CANAL';
  else if (pStage === 1) phase = (d.extMode == 1 && d.b1Drop == 1) ? 'PRE-INFUSIÓN (1ª GOTA)' : 'ETAPA 1 · PRE-INFUSIÓN';
  else if (pStage === 6) phase = 'PAUSA BLOOM (0%)';
  else if (pStage === 2) phase = 'ETAPA 2 · PRINCIPAL';
  else if (pStage === 3) phase = (d.extMode == 1)
    ? `DECLINACIÓN -${Number(d.bTailG || 8).toFixed(0)}g → ${Number(d.bTailP || 6).toFixed(1)}b`
    : `ETAPA 3 · ÚLTIMOS ${tailG.toFixed(0)}g`;

  const pres = Number(d.presion || 0);
  const peso = Number(d.peso || 0);
  const tWeight = Number(d.effWeight !== undefined ? d.effWeight : d.tWeight || 0);
  const expTime = Number(d.expTime || 30);

  let presMsg = `DimmerLink: ${pres.toFixed(1)} / Meta ${pTarget.toFixed(1)} bar (Bomba ${dimPct}% · Tope ${Number(d.pLim || 10.0).toFixed(1)}b)`;
  if (d.freno == 1) presMsg = `Freno activo: ${pres.toFixed(1)} / Meta ${pTarget.toFixed(1)} bar (Dimmer ${dimPct}%)`;

  const goalMsg = (d.extMode == 1)
    ? `Objetivo BBW: ${peso.toFixed(1)} / ${tWeight.toFixed(1)}g en ~${expTime}s`
    : `Modo Flow Profiling digital · Cronómetro: ${Number(d.tiempo || 0).toFixed(1)}s`;

  return {
    phase,
    badge: `● EXTRAYENDO EN VIVO · ${phase}`,
    detail: `${Number(d.actual || 0).toFixed(1)}°C / Meta ${Math.round(d.objetivo || 0)}°C`,
    summary: presMsg,
    adjustment: `${goalMsg} · Ajusta la presión con el deslizador superior o espera el diagnóstico al terminar.`
  };
}

function verGraficoHistorial(index) {
  cancelarAutoCierreChart();
  liveAutoClosePinned = false;
  currentChartId = index;
  lastCursorIndex = -1;
  if (compareShotIndex === index) compareShotIndex = null;
  const log = globalHistory[index];
  if (!log || !log.temp || log.temp.length === 0) { alert("Aún no hay datos de curva."); return; }

  const rawLocalDose = parseFloat(dosisPorShot[index]);
  const espDose = parseFloat(log.dose || 0);
  const dosis = (!log.isSteam && (rawLocalDose > 0 ? rawLocalDose : espDose) > 0)
    ? (rawLocalDose > 0 ? rawLocalDose : espDose)
    : 0;
  const meta = (!log.isSteam && metaPorShot[index])
    ? metaPorShot[index]
    : (!log.isSteam && log.bean ? { bean: log.bean } : null);
  const stats = calcularAnalisisShot(log, dosis);
  const diag = obtenerDiagnosticoParaLog(log, index, stats, dosis);
  const tipo = log.isSteam ? "VAPOR" : "EXTRACCIÓN";

  renderReportModalView({
    mode: 'history',
    title: `INFORME: ${tipo} #${globalHistory.length - index}`,
    log,
    stats,
    dosis,
    meta,
    diag
  });
}

(function initChartModalControls() {
  const chartModalEl = document.getElementById('chartModal');
  if (!chartModalEl) return;

  chartModalEl.addEventListener('close', limpiarEstadoChartModal);

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach((dlg) => {
      let pressedOutside = false;
      dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dlg); });
      dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dlg)) dlg.close(); });
    });
  }

  const btnKeep = document.getElementById('btnKeepChartOpen');
  if (btnKeep) btnKeep.addEventListener('click', pausarAutoCierreChart);

  const btnCloseHeader = document.getElementById('btnCloseChartHeader');
  if (btnCloseHeader) btnCloseHeader.addEventListener('click', cerrarChartModal);

  const btnPrevShot = document.getElementById('btnPrevShot');
  if (btnPrevShot) btnPrevShot.addEventListener('click', () => navegarShotHistorial(-1));

  const btnNextShot = document.getElementById('btnNextShot');
  if (btnNextShot) btnNextShot.addEventListener('click', () => navegarShotHistorial(1));

  const btnGoldShot = document.getElementById('btnToggleGoldShot');
  if (btnGoldShot) btnGoldShot.addEventListener('click', () => alternarShotDorado());

  const shotSelect = document.getElementById('chartShotSelect');
  if (shotSelect) {
    shotSelect.addEventListener('change', (e) => {
      const idx = parseInt(e.target.value, 10);
      if (!Number.isNaN(idx) && idx >= 0 && idx < globalHistory.length) {
        verGraficoHistorial(idx);
      }
    });
  }

  const cmpSelect = document.getElementById('chartCompareSelect');
  if (cmpSelect) {
    cmpSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      compareShotIndex = (val === '' ? null : parseInt(val, 10));
      if (activeReportLog && chartModalMode !== 'live') {
        const stats = calcularAnalisisShot(activeReportLog, activeReportDosis);
        const meta = activeReportMeta;
        const brake = obtenerDatosFreno(activeReportLog, meta);
        renderReportCanvas(activeReportLog, stats, activeReportDosis, {
          isLiveRunning: false,
          targetTemp: meta ? meta.target : 0,
          targetWeight: meta ? meta.tWeight : 0,
          brake
        });
      }
    });
  }

  chartModalEl.addEventListener('keydown', (e) => {
    if (chartModalMode === 'live') return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); navegarShotHistorial(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); navegarShotHistorial(1); }
  });

  const btnDownloadCsv = document.getElementById('btnDownloadCsv');
  if (btnDownloadCsv) btnDownloadCsv.addEventListener('click', descargarCSV);

  const btnEditDose = document.getElementById('btnEditDose');
  if (btnEditDose) btnEditDose.addEventListener('click', toggleEditarDosisInforme);

  const btnSaveDoseInline = document.getElementById('btnSaveDoseInline');
  if (btnSaveDoseInline) btnSaveDoseInline.addEventListener('click', guardarDosisInforme);

  const statDoseInput = document.getElementById('statDoseInput');
  if (statDoseInput) {
    statDoseInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        guardarDosisInforme();
      }
    });
  }

  const layerBtns = [
    ['toggleTemp', 'temp'],
    ['togglePres', 'pres'],
    ['toggleWeight', 'weight'],
    ['toggleFlow', 'flow'],
    ['toggleRatio', 'ratio']
  ];
  layerBtns.forEach(([id, layer]) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', () => toggleReportLayer(layer));
  });
})();

(function initPidExportControls() {
  const btnShareModal = document.getElementById('btnSharePidModal');
  if (btnShareModal) btnShareModal.addEventListener('click', () => compartirCsvPid('share'));

  const btnDlModal = document.getElementById('btnDownloadPidModal');
  if (btnDlModal) btnDlModal.addEventListener('click', () => compartirCsvPid('download'));

  const copyTimers = new WeakMap();
  let lastCopyMessage = '';

  function legacyCopyText(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  function reportCopyStatus(button, ok, customMsg) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = customMsg || (ok ? 'CSV copiado' : 'Error al copiar');
    if (message === lastCopyMessage) message += '\u00A0';
    lastCopyMessage = message;
    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => { if (tip) tip.textContent = message; });
    copyTimers.set(button, setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 2200));
  }

  async function copyPidCsv(button, target) {
    if (target && target.id === 'pidCsvSource') {
      if (!syncPidCsvSource()) {
        reportCopyStatus(button, false, 'Sin datos PID');
        return;
      }
    }
    const text = target
      ? (target.matches('input, textarea') ? target.value : target.innerText.trim())
      : '';
    if (!text) {
      reportCopyStatus(button, false, 'Sin datos PID');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      reportCopyStatus(button, true);
    } catch {
      try {
        if (!legacyCopyText(text)) throw new Error('Copy failed');
        reportCopyStatus(button, true);
      } catch {
        reportCopyStatus(button, false);
      }
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener('command', (event) => {
      if (event.command === '--copy') copyPidCsv(event.source, event.target);
    }, true);
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor'));
      if (target) copyPidCsv(button, target);
    });
  }
})();

// ==========================================
// SINCRONIZACIÓN HISTORIAL & GRANOS CON HMI WAVESHARE 7"
// ==========================================
let hmi7bSyncInFlight = null;

function normalizarBaseUrlHmi7B(raw) {
  let s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s;
}

async function resolverUrlHmi7B(allowPrompt = false) {
  const saved = normalizarBaseUrlHmi7B(localStorage.getItem('oster_hmi7b_host'));
  const candidates = [...new Set(['http://OSTER-HMI-7B.local', saved, 'http://192.168.1.239', 'http://192.168.1.155'].filter(Boolean))];
  for (const base of candidates) {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 1600);
      const r = await fetch(`${base}/status`, { signal: ctrl.signal });
      clearTimeout(tid);
      if (r.ok) {
        const j = await r.json().catch(() => null);
        if (j && j.ok) {
          const direct = (j.ip && /^\d+\.\d+\.\d+\.\d+$/.test(String(j.ip))) ? `http://${j.ip}` : base;
          localStorage.setItem('oster_hmi7b_host', direct);
          return direct;
        }
      }
    } catch { }
  }
  if (allowPrompt) {
    const entered = prompt(
      'No se detectó la pantalla HMI 7" automáticamente.\nIngresa la IP de la Waveshare 7" (ej. 192.168.1.155):',
      saved ? saved.replace(/^https?:\/\//i, '') : '192.168.1.155'
    );
    const manualUrl = normalizarBaseUrlHmi7B(entered);
    if (manualUrl) {
      try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 2200);
        const r = await fetch(`${manualUrl}/status`, { signal: ctrl.signal });
        clearTimeout(tid);
        if (r.ok) {
          localStorage.setItem('oster_hmi7b_host', manualUrl);
          return manualUrl;
        }
      } catch { }
    }
  }
  return '';
}

function esMismoShotApprox(a, b) {
  if (!a || !b) return false;
  if (Boolean(a.isSteam) !== Boolean(b.isSteam)) return false;
  const ta = getShotEpochSec(a);
  const tb = getShotEpochSec(b);
  if (ta > 1700000000 && tb > 1700000000 && Math.abs(ta - tb) > 180) return false;
  if (calcHistorySig(a) === calcHistorySig(b)) return true;
  const durDiff = Math.abs(Number(a.duration || 0) - Number(b.duration || 0));
  const tDiff = Math.abs(Number(a.maxT || 0) - Number(b.maxT || 0));
  const pDiff = Math.abs(Number(a.maxP || 0) - Number(b.maxP || 0));
  return durDiff <= 0.8 && tDiff <= 1.2 && pDiff <= 0.7;
}

function muestrearArrayShot(arr, maxLen = 160) {
  if (!Array.isArray(arr) || arr.length === 0) return [];
  if (arr.length <= maxLen) return arr.map((v) => Number(Number(v || 0).toFixed(1)));
  const out = [];
  const step = (arr.length - 1) / (maxLen - 1);
  for (let i = 0; i < maxLen; i++) {
    const idx = Math.min(arr.length - 1, Math.round(i * step));
    out.push(Number(Number(arr[idx] || 0).toFixed(1)));
  }
  return out;
}

function serializarShotParaHmi(log, idx) {
  const temp = muestrearArrayShot(log.temp, 160);
  const pres = muestrearArrayShot(log.pres, 160);
  const weight = muestrearArrayShot(log.weight, 160);
  const count = Math.max(temp.length, pres.length, weight.length);
  const meta = (log.savedMeta || metaPorShot[idx] || {});
  const doseVal = Number(log.savedDose || log.dose || dosisPorShot[idx] || 0) || 0;
  const beanName = String(log.bean || meta.bean || '').trim().slice(0, 27);
  const tsSec = getShotEpochSec(log);
  const tasteCode = (meta && meta.tasteFeedback && !meta.tasteFeedback.reverted && meta.tasteFeedback.taste)
    ? String(meta.tasteFeedback.taste)
    : String(log.taste || '');
  const curveMaxW = weight.length ? Math.max(...weight) : 0;
  const finalW = Boolean(log.isSteam) ? 0 : Number(Math.max(Number(log.finalW || 0), curveMaxW, 0).toFixed(1));
  return {
    id: Number(log.id || 0),
    ts: tsSec > 1700000000 ? tsSec : 0,
    isSteam: Boolean(log.isSteam),
    isGolden: Boolean(log.isGolden || (meta && meta.isGolden)),
    duration: Number(Number(log.duration || 0).toFixed(1)),
    dose: Number(doseVal.toFixed(1)),
    finalW,
    bean: beanName,
    taste: tasteCode.slice(0, 15),
    maxT: Number(Number(log.maxT || (temp.length ? Math.max(...temp) : 0)).toFixed(1)),
    maxP: Number(Number(log.maxP || (pres.length ? Math.max(...pres) : 0)).toFixed(1)),
    count,
    temp,
    pres,
    weight
  };
}

function sincronizarHistorialConHmi7B(manual = false) {
  if (hmi7bSyncInFlight) return hmi7bSyncInFlight;
  hmi7bSyncInFlight = (async () => {
    const baseUrl = await resolverUrlHmi7B(manual);
    if (!baseUrl) {
      if (manual) {
        mostrarToast('HMI 7" no encontrada en red (revisa WiFi o IP)', '#ef4444', 3200);
      }
      return { ok: false, pushed: 0, pulled: 0 };
    }

    asegurarHoraDispositivo('http://192.168.1.189');
    asegurarHoraDispositivo(baseUrl);

    let pulled = 0;
    const allIncoming = [];
    let hmiHadMidnightDup = false;
    let hmiList = [];
    try {
      const [espRes, hmiRes] = await Promise.all([
        fetch('http://192.168.1.189/getHistory').then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(`${baseUrl}/syncHistory`).then((r) => (r.ok ? r.json() : [])).catch(() => [])
      ]);
      if (Array.isArray(espRes)) espRes.forEach((x) => { if (x) allIncoming.push(x); });
      if (Array.isArray(hmiRes)) {
        hmiList = hmiRes;
        const seenMidnight = new Set();
        hmiList.forEach((x) => {
          if (!x) return;
          const t = Number(x.ts || 0);
          if (t > 1700000000) {
            const d = new Date(t * 1000);
            if (d.getHours() === 0 && d.getMinutes() === 0) {
              if (seenMidnight.has(t)) hmiHadMidnightDup = true;
              seenMidnight.add(t);
            }
          }
          allIncoming.push(x);
        });
      }
      const mRes = mergeAndSortGlobalHistory(allIncoming, { liveShotMode: false, allowApproxMatch: true, preferIncomingFinalW: true });
      pulled = mRes.addedCount;
      renderHistoryCards();
    } catch { }

    let addedOnHmi = 0;
    let totalOnHmi = hmiList.length;
    let postError = '';
    if (Array.isArray(globalHistory) && globalHistory.length > 0) {
      if (hmiHadMidnightDup) {
        await fetch(`${baseUrl}/syncHistory?clear=1`, { method: 'POST' }).catch(() => {});
      }
      const payload = globalHistory.slice(0, MAX_CACHED_HISTORY).map((item, idx) => serializarShotParaHmi(item, idx));
      const chunkSize = 2;
      const chunks = [];
      for (let end = payload.length; end > 0; end -= chunkSize) {
        const start = Math.max(0, end - chunkSize);
        chunks.push(payload.slice(start, end));
      }
      for (const batch of chunks) {
        try {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 8000);
          const rPost = await fetch(`${baseUrl}/syncHistory`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify(batch),
            signal: ctrl.signal
          });
          clearTimeout(tid);
          if (!rPost.ok) {
            postError = `HTTP ${rPost.status}`;
            break;
          }
          const j = await rPost.json().catch(() => ({}));
          addedOnHmi += Number(j.added || 0);
          totalOnHmi = Number(j.total || totalOnHmi);
        } catch (err) {
          postError = (err && err.name === 'AbortError') ? 'Timeout' : 'Error de red';
          break;
        }
      }
    } else {
      try {
        const rSt = await fetch(`${baseUrl}/status`);
        if (rSt.ok) {
          const jSt = await rSt.json().catch(() => ({}));
          totalOnHmi = Number(jSt.historyCount || 0);
        }
      } catch { }
    }

    if (postError) {
      if (manual) {
        mostrarToast(`Error enviando historial a HMI 7": ${postError}`, '#ef4444', 3400);
      }
      return { ok: false, baseUrl, addedOnHmi, totalOnHmi, pulled, error: postError };
    }

    return { ok: true, baseUrl, addedOnHmi, totalOnHmi, pulled };
  })().finally(() => {
    hmi7bSyncInFlight = null;
  });
  return hmi7bSyncInFlight;
}

async function sincronizarHmiYGranosManual() {
  const btn = document.getElementById('btnSyncHmi7B');
  if (btn) btn.disabled = true;
  try {
    const [hmiRes] = await Promise.all([
      sincronizarHistorialConHmi7B(true),
      (typeof cargarBovedaDesdeIkape === 'function') ? cargarBovedaDesdeIkape(true) : Promise.resolve()
    ]);
    if (hmiRes && hmiRes.ok) {
      mostrarToast(
        `Sync HMI 7" OK: ${hmiRes.totalOnHmi} shots en pantalla (+${hmiRes.addedOnHmi} enviados, +${hmiRes.pulled} traídos)`,
        '#10b981',
        3400
      );
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

setTimeout(() => {
  if (!window._hmiInitialSyncDone && Array.isArray(globalHistory) && globalHistory.length > 0) {
    window._hmiInitialSyncDone = true;
    sincronizarHistorialConHmi7B(false);
  }
}, 3200);
