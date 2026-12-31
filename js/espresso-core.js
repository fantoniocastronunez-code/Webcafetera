let lnaLocalState = 'unknown'; // 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown'
let lnaUserGestured = false;

async function queryLnaLocalSafe() {
  if (location.protocol !== 'https:') {
    lnaLocalState = 'granted';
    return lnaLocalState;
  }
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    lnaLocalState = 'unsupported';
    return lnaLocalState;
  }
  try {
    const st = await navigator.permissions.query({ name: 'local-network' });
    lnaLocalState = st.state || 'prompt';
    st.addEventListener('change', () => {
      lnaLocalState = st.state || 'prompt';
      if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
      if (lnaLocalState === 'granted' && typeof reconectarHardwareEsp === 'function') {
        reconectarHardwareEsp(true);
      }
    });
    return lnaLocalState;
  } catch {
    lnaLocalState = 'unsupported';
    return lnaLocalState;
  }
}

(() => {
  if (typeof window.fetch !== 'function') return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function espLocalFetch(input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    const isLanHttp = /^http:\/\/(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.|[^/]+\.local\b)/i.test(urlStr);
    if (!isLanHttp || location.protocol !== 'https:' || (init && init.targetAddressSpace)) {
      return nativeFetch(input, init);
    }
    const nextInit = { ...(init || {}), mode: 'cors', targetAddressSpace: 'local' };
    try {
      return nativeFetch(input, nextInit).catch((err) => {
        if (err && err.name === 'TypeError' && /targetAddressSpace/i.test(String(err.message || ''))) {
          return nativeFetch(input, init);
        }
        throw err;
      });
    } catch {
      return nativeFetch(input, init);
    }
  };
})();

let state = { pwr: false, stm: false, pmp: false, target: 93 };
let tempHistory = Array(60).fill(93);
let presHistory = Array(60).fill(0);
let weightHistory = Array(60).fill(0);

let wasPumpOn = false;
const MAX_CACHED_HISTORY = 12;
let globalHistory = []; // <-- Memoria web persistente (últimas 12 extracciones ordenadas y sincronizadas)
try {
  const cachedHist = JSON.parse(localStorage.getItem('esp32_history_cache') || '[]');
  if (Array.isArray(cachedHist)) globalHistory = cachedHist.slice(0, MAX_CACHED_HISTORY);
} catch { globalHistory = []; }

// Variables para animación web súper fluida
let lastDataTime = performance.now();
let currentMinT = 93, currentMaxT = 93;

// Gráfico Canvas Dual Animado (Movimiento Fluido 60fps)
const canvas = document.getElementById('graphCanvas');
const ctx = canvas.getContext('2d');

function obtenerShotDoradoLiveRef() {
  if (typeof globalHistory === 'undefined' || !Array.isArray(globalHistory) || globalHistory.length === 0) return null;
  const beanName = String((typeof lastStatusData !== 'undefined' && lastStatusData && lastStatusData.bean) || '').trim().toLowerCase();
  let fallback = null;
  for (let i = 0; i < globalHistory.length; i++) {
    const it = globalHistory[i];
    if (!it || it.isSteam) continue;
    const isG = Boolean(it.isGolden || (it.savedMeta && it.savedMeta.isGolden));
    if (!isG) continue;
    const itBean = String(it.bean || (it.savedMeta && it.savedMeta.bean) || '').trim().toLowerCase();
    if (beanName && itBean && itBean === beanName) return it;
    if (!fallback) fallback = it;
  }
  return fallback;
}

function animarGrafico() {
  let now = performance.now();
  let progress = Math.min((now - lastDataTime) / 500.0, 1.0);

  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  const w = canvas.clientWidth || 500;
  const h = canvas.clientHeight || 240;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, w, h);

  // Cuadrícula cálida sutil
  if (typeof ctx.save === 'function') ctx.save();
  ctx.strokeStyle = 'rgba(243, 237, 230, 0.05)';
  ctx.lineWidth = 1;
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([3, 4]);
  if (typeof ctx.beginPath === 'function') ctx.beginPath();
  for (let g = 1; g <= 3; g++) {
    const gy = (h * g) / 4;
    if (typeof ctx.moveTo === 'function') ctx.moveTo(0, gy);
    if (typeof ctx.lineTo === 'function') ctx.lineTo(w, gy);
    const gx = (w * g) / 4;
    if (typeof ctx.moveTo === 'function') ctx.moveTo(gx, 0);
    if (typeof ctx.lineTo === 'function') ctx.lineTo(gx, h);
  }
  if (typeof ctx.stroke === 'function') ctx.stroke();
  if (typeof ctx.restore === 'function') ctx.restore();

  // Curva fantasma "Shot Dorado" cuando exista
  const goldRef = obtenerShotDoradoLiveRef();
  if (goldRef && Array.isArray(goldRef.pres) && goldRef.pres.length > 1 && typeof ctx.save === 'function') {
    const gLen = goldRef.pres.length;
    ctx.save();
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    for (let i = 0; i < gLen; i++) {
      const gx = (i / Math.max(1, gLen - 1)) * w;
      const gy = h - (Number(goldRef.pres[i] || 0) / 12) * h;
      if (i === 0) ctx.moveTo(gx, gy); else ctx.lineTo(gx, gy);
    }
    ctx.stroke();
    if (Array.isArray(goldRef.weight) && goldRef.weight.length === gLen) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.28)';
      ctx.beginPath();
      for (let i = 0; i < gLen; i++) {
        const gx = (i / Math.max(1, gLen - 1)) * w;
        const gy = h - (Number(goldRef.weight[i] || 0) / 80) * h;
        if (i === 0) ctx.moveTo(gx, gy); else ctx.lineTo(gx, gy);
      }
      ctx.stroke();
    }
    ctx.restore();
    if (typeof ctx.fillText === 'function') {
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.fillText(`⭐ Dorado (${Number(goldRef.duration || 0).toFixed(0)}s)`, w / 2, 13);
    }
  }

  // 1. Suavizado Y (Lerp): Escala vertical sin saltos bruscos
  let targetMinT = Math.min(...tempHistory) - 5;
  let targetMaxT = Math.max(...tempHistory) + 5;
  currentMinT += (targetMinT - currentMinT) * 0.1;
  currentMaxT += (targetMaxT - currentMaxT) * 0.1;
  let rangeT = currentMaxT - currentMinT; if (rangeT < 10) rangeT = 10;

  // 2. Suavizado X (Slide): Empujamos el gráfico hacia la derecha en transición
  let stepX = w / (tempHistory.length - 1);
  let offsetX = (1.0 - progress) * stepX;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Trazar Presión (azul cielo con relleno suave)
  ctx.beginPath();
  for (let i = 0; i < presHistory.length; i++) {
    let x = (i * stepX) + offsetX;
    let y = h - (presHistory[i] / 12) * h;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.4; ctx.stroke();
  if (presHistory.length > 1) {
    const lastX = ((presHistory.length - 1) * stepX) + offsetX;
    ctx.lineTo(lastX, h);
    ctx.lineTo(offsetX, h);
    ctx.closePath();
    const pGrad = ctx.createLinearGradient(0, 0, 0, h);
    pGrad.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
    pGrad.addColorStop(1, 'rgba(56, 189, 248, 0.01)');
    ctx.fillStyle = pGrad;
    ctx.fill();
  }

  // Trazar Temperatura (cobre cálido)
  ctx.beginPath();
  for (let i = 0; i < tempHistory.length; i++) {
    let x = (i * stepX) + offsetX;
    let y = h - ((tempHistory[i] - currentMinT) / rangeT) * h;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#e67e22'; ctx.lineWidth = 2.1; ctx.stroke();

  // Trazar Peso (verde salvia)
  ctx.beginPath();
  for (let i = 0; i < weightHistory.length; i++) {
    let x = (i * stepX) + offsetX;
    let y = h - (weightHistory[i] / 80) * h;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#10b981'; ctx.lineWidth = 2.1; ctx.stroke();
  ctx.restore();

  // Unidades en vivo suavizadas
  ctx.font = "600 10px ui-monospace, monospace";
  ctx.textAlign = "left";
  ctx.fillStyle = "#e67e22";
  ctx.fillText(currentMaxT.toFixed(1) + "°C", 8, 14);
  ctx.fillText(currentMinT.toFixed(1) + "°C", 8, h - 6);
  ctx.textAlign = "right";
  ctx.fillStyle = "#38bdf8";
  ctx.fillText("12 bar", w - 8, 14);
  ctx.fillStyle = "#10b981";
  ctx.fillText("80 g", w - 8, h - 6);

  requestAnimationFrame(animarGrafico);
}
// Inicia el motor de animación apenas carga la web
requestAnimationFrame(animarGrafico);

function switchTab(id) {
  document.querySelectorAll('#modalEng [role="tab"]').forEach(t => {
    const selected = t.getAttribute('aria-controls') === id;
    t.setAttribute('aria-selected', selected ? 'true' : 'false');
    if (selected && typeof t.scrollIntoView === 'function') {
      t.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    }
  });
  document.querySelectorAll('#modalEng [role="tabpanel"]').forEach(p => {
    p.hidden = (p.id !== id);
  });
}

function actualizarHintVacMaquina() {
  const inp = document.getElementById('maqDimMin');
  const hint = document.getElementById('maqDimVacHint');
  if (!inp || !hint) return;
  const pct = Math.max(5, Math.min(90, Math.round(Number(inp.value || pressureCfg.dMin || 60))));
  hint.innerText = `Calibrado: ${pct}% (~${calcularVoltajeAcFase(pct)} V AC)`;
}

function abrirAjustesMaquina(tabId = 't-maq') {
  const m = document.getElementById('modalEng');
  if (m) m.style.display = 'flex';
  const dm = document.getElementById('maqDimMin');
  if (dm) dm.value = Math.max(5, Math.min(90, Math.round(Number(pressureCfg.dMin || 60))));
  const pl = document.getElementById('maqPresLim');
  if (pl) pl.value = Number(pressureCfg.pLim || 9.5).toFixed(1);
  const zs = document.getElementById('maqZeroSensVal');
  if (zs) zs.innerText = `${Number(pressureCfg.pZeroV ?? 0.5).toFixed(3)} V = 0.0 bar`;
  actualizarHintVacMaquina();
  switchTab(tabId);
}

function abrirConfigModoActivo() {
  const mode = getModoExtracActivo();
  if (mode === 2) {
    if (typeof abrirBibliotecaSprofiler === 'function') abrirBibliotecaSprofiler();
  } else if (mode === 1) {
    if (lastStatusData && typeof sincronizarPerfilBbwDesdeEsp === 'function' && !perfilesBbw[perfilActivo]?._saved &&
        resolverTargetPerfilPolling(lastStatusData, perfilActivo) === perfilActivo) {
      sincronizarPerfilBbwDesdeEsp(lastStatusData, perfilActivo, false);
    }
    document.getElementById('modalBbw').style.display = 'flex';
    if (typeof cargarPerfil === 'function') cargarPerfil(perfilActivo, false);
    sincronizarPerfilesBbwDesdeEsp();
  } else {
    abrirModalPresion();
  }
}

(function initEngTabKeyboard() {
  const list = document.querySelector('#modalEng .eng-tablist');
  if (!list) return;
  list.addEventListener('keydown', (e) => {
    const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
    const cur = tabs.indexOf(document.activeElement);
    if (cur < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (cur + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (cur - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      const targetId = tabs[next].getAttribute('aria-controls');
      switchTab(targetId);
      tabs[next].focus();
    }
  });
})();

(function initBbwBasketToolbarKeyboard() {
  if (typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype) return;
  const bar = typeof document !== 'undefined' ? document.getElementById('bbwBasketToolbar') : null;
  if (!bar) return;
  bar.addEventListener('keydown', (e) => {
    const btns = Array.from(bar.querySelectorAll('button'));
    const cur = btns.indexOf(document.activeElement);
    if (cur < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (cur + 1) % btns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (cur - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = btns.length - 1;
    if (next >= 0) {
      e.preventDefault();
      btns.forEach((b, idx) => { b.tabIndex = (idx === next) ? 0 : -1; });
      btns[next].focus();
    }
  });
})();

// Funciones reactivadas: La interfaz web vuelve a controlar la máquina
function changeTemp(delta) {
  if (state.stm) return; // Bloqueado en modo vapor
  let nuevaMeta = state.target + delta;
  if (nuevaMeta < 80) nuevaMeta = 80;
  if (nuevaMeta > 105) nuevaMeta = 105;
  state.target = nuevaMeta;
  document.getElementById('valMeta').innerText = nuevaMeta;
  fetch('http://192.168.1.189/setTemp?val=' + nuevaMeta);
}
function togglePower() { fetch('http://192.168.1.189/setPower?state=' + (state.pwr ? '0' : '1')); }
function toggleSteam() { fetch('http://192.168.1.189/setSteam?state=' + (state.stm ? '0' : '1')); }
function togglePump() {
  fetch('http://192.168.1.189/setPump?state=' + (state.pmp ? '0' : '1'))
    .then(r => r.text())
    .then(txt => {
      if (txt && txt.trim() === 'TANK_EMPTY') {
        mostrarToast('⚠ Tanque bajo (<100 ml): pulsa «💧 Llenar 1L» tras recargar agua', '#e74c3c', 4500);
      }
    })
    .catch(() => { });
}
function recargarTanqueWeb() {
  fetch('http://192.168.1.189/setTank?val=1000')
    .then(r => r.json())
    .then(() => mostrarToast('💧 Tanque actualizado a 1000 ml ✔', '#10b981', 2600))
    .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2600));
}
let lockInputsUntil = 0;
const valNum = (id) => String(document.getElementById(id).value).replace(',', '.').trim();
const buildQuery = (pairs) => {
  let parts = [];
  pairs.forEach(([key, id]) => {
    let v = valNum(id);
    if (v !== '') parts.push(`${key}=${encodeURIComponent(v)}`);
  });
  return parts.join('&');
};

let lockExtModeUntil = 0;
let pendingExtModeVal = null;
let fallbackExtModeVal = 0;

function getModoExtracActivo() {
  if (Date.now() < lockExtModeUntil && pendingExtModeVal !== null) {
    return Number(pendingExtModeVal);
  }
  if (lastStatusData && lastStatusData.extMode !== undefined) {
    return Number(lastStatusData.extMode);
  }
  return Number(fallbackExtModeVal || 0);
}

function isModoBbwActivo() {
  return getModoExtracActivo() === 1;
}

function aplicarEstadoModoVisual(modeOrBool) {
  const modeVal = (typeof modeOrBool === 'boolean') ? (modeOrBool ? 1 : 0) : Number(modeOrBool);
  const isBbwMode = (modeVal === 1);
  const isSpMode = (modeVal === 2);
  const btn0 = document.getElementById('btnModo0');
  const btn1 = document.getElementById('btnModo1');
  const btn2 = document.getElementById('btnModo2');
  const paintBtn = (btn, active, activeBg, activeFg) => {
    if (!btn) return;
    btn.style.background = active ? activeBg : '#241d18';
    btn.style.color = active ? activeFg : 'var(--muted)';
    btn.style.borderColor = active ? activeBg : '#3b3028';
  };
  paintBtn(btn0, modeVal === 0, 'var(--accent)', '#13100e');
  paintBtn(btn1, modeVal === 1, 'var(--accent)', '#13100e');
  paintBtn(btn2, modeVal === 2, '#a78bfa', '#13100e');

  const pCardTitle = document.getElementById('presCardTitle');
  if (pCardTitle) pCardTitle.innerText = isSpMode ? '📂 PERFILES SPROFILER' : (isBbwMode ? '⚖️ BREW BY WEIGHT' : '🎚️ FLOW PROFILING');
  const basketBar = document.getElementById('quickBbwBasketBar');
  if (basketBar) basketBar.hidden = !isBbwMode;
  const spBox = document.getElementById('quickSprofilerBox');
  if (spBox) spBox.hidden = !isSpMode;
  const sliderWrap = document.getElementById('quickPresSliderWrap');
  if (sliderWrap) sliderWrap.hidden = (isSpMode && !state.pmp);
  if (isSpMode && typeof actualizarTarjetaQuickSprofiler === 'function') actualizarTarjetaQuickSprofiler();

  if (typeof actualizarUiQuickCanastaBbw === 'function') actualizarUiQuickCanastaBbw();
  const cfgBtn = document.getElementById('btnOpenModeConfig');
  if (cfgBtn) {
    cfgBtn.innerText = isSpMode ? '📂 Abrir Biblioteca de Perfiles JSON' : (isBbwMode ? '⚖️ Configurar Brew By Weight' : '🎚️ Configurar Flow Profiling');
  }
  const qLbl = document.getElementById('quickPresLabel');
  if (qLbl && !state.pmp) {
    qLbl.innerText = isBbwMode ? 'Límite Extracción BBW' : 'Presión Principal (E2)';
  }
  if (!state.pmp && !isSpMode) {
    const activeBar = isBbwMode ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pStg2 || 9.0);
    const qs = document.getElementById('quickPresSlider');
    if (qs) {
      qs.min = isBbwMode ? '4.0' : '0';
      qs.max = isBbwMode ? Number(pressureCfg.pLim || 9.5).toFixed(1) : Number(pressureCfg.pLim || 9.5).toFixed(1);
      qs.value = activeBar.toFixed(1);
      syncPresSlider(qs);
    }
    const qv = document.getElementById('valQuickPresBar');
    if (qv) qv.innerText = `${activeBar.toFixed(1)} bar`;
    const dimBadge = document.getElementById('valDimmerBadge');
    const activeCeil = isBbwMode ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pLim || 9.5);
    if (dimBadge) dimBadge.innerText = `${pressureCfg.dimmer}% · Tope ${activeCeil.toFixed(1)}b`;
  }
}

function setModoExtrac(m) {
  const mVal = Math.max(0, Math.min(2, Math.round(Number(m) || 0)));
  pendingExtModeVal = mVal;
  fallbackExtModeVal = mVal;
  lockExtModeUntil = Date.now() + 4500;
  if (lastStatusData) lastStatusData.extMode = mVal;
  aplicarEstadoModoVisual(mVal);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  fetch('http://192.168.1.189/setSettings?extMode=' + mVal, { signal: ctrl.signal })
    .then(r => {
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
    .then(() => {
      pedirDatos();
      if (mVal === 2 && typeof sincronizarCatalogoSprofilerDesdeEsp === 'function') {
        sincronizarCatalogoSprofilerDesdeEsp();
      }
    })
    .catch(() => {
      clearTimeout(timer);
      lockExtModeUntil = 0;
      pendingExtModeVal = null;
      mostrarToast('⚠️ Sin respuesta de la cafetera (.189) al cambiar modo', '#e74c3c', 3200);
      pedirDatos();
    });
}

let bbwTasteAssistEnabled = localStorage.getItem('bbw_taste_assist') !== '0';

function isAsistenteSaborBbwActivo() {
  const chk = document.getElementById('wTasteAssist');
  if (chk && document.getElementById('modalBbw')?.style.display === 'flex') {
    return Boolean(chk.checked);
  }
  return bbwTasteAssistEnabled;
}

function setAsistenteSaborBbw(enabled) {
  bbwTasteAssistEnabled = Boolean(enabled);
  localStorage.setItem('bbw_taste_assist', bbwTasteAssistEnabled ? '1' : '0');
  const chk = document.getElementById('wTasteAssist');
  if (chk) chk.checked = bbwTasteAssistEnabled;
}

// --- GESTIÓN DE PERFILES BBW (Memoria Local del Navegador + ESP32) ---
let perfilActivo = Number(localStorage.getItem('bbw_active_profile')) === 2 ? 2 : 1;
let perfilesBbw = JSON.parse(localStorage.getItem('bbw_profiles')) || {
  1: { bean: "", pre: 3, pausa: 3, expTime: 30, tWeight: 38.0, grind: 1.5 }, // Canasta Ikape 19g
  2: { bean: "", pre: 3, pausa: 3, expTime: 30, tWeight: 36.0, grind: 2.5 }   // Canasta Alikiss
};

// Corregir valores antiguos fuera de escala DF54 (0.0 a 9.0), ej. typo 15.0 -> 1.5
let bbwDirty = false;
[1, 2].forEach((k) => {
  if (!perfilesBbw[k]) return;
  let g = parseFloat(perfilesBbw[k].grind);
  if (Number.isNaN(g) || g === 15) {
    perfilesBbw[k].grind = (k === 1) ? 1.5 : 2.5;
    bbwDirty = true;
  } else if (g > 9.0) {
    perfilesBbw[k].grind = 9.0;
    bbwDirty = true;
  } else if (g < 0) {
    perfilesBbw[k].grind = 0.0;
    bbwDirty = true;
  }
});
if (bbwDirty) localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));

function inferirPerfilBbwPorTexto(beanName) {
  const txt = String(beanName || '').toLowerCase();
  if (!txt) return null;
  if (txt.includes('alikiss')) return 2;
  if (txt.includes('ikape')) return 1;
  return null;
}

function buscarGranoVaultParaPerfil(num, explicitName = '') {
  if (typeof vaultBeansCache === 'undefined' || !Array.isArray(vaultBeansCache) || vaultBeansCache.length === 0) {
    return null;
  }
  const targetTxt = String(explicitName || '').trim().toLowerCase();
  if (targetTxt) {
    const exact = vaultBeansCache.find(b => String(b?.name || '').trim().toLowerCase() === targetTxt);
    if (exact) return exact;
  }
  const kw = (num === 2) ? 'alikiss' : 'ikape';
  return vaultBeansCache.find(b => String(b?.name || '').toLowerCase().includes(kw)) || null;
}

function construirPerfilBbwBase(num) {
  const prof = (num === 2) ? 2 : 1;
  const vb = buscarGranoVaultParaPerfil(prof);
  if (vb) {
    const dose = Number(vb.doseGrams || (prof === 2 ? 18.0 : 19.0));
    const ratio = Number(vb.targetRatio || 2.0);
    return {
      bean: String(vb.name || (prof === 2 ? 'Canasta ALIKISS' : 'Canasta IKAPE 19g')),
      pre: String(Math.round(Number(vb.preSec ?? 3))),
      pausa: String(Math.round(Number(vb.pauseSec ?? 3))),
      expTime: String(Math.round(Number(vb.expSec ?? 30))),
      tWeight: (dose * ratio).toFixed(1),
      tRatio: ratio.toFixed(1),
      useRatio: true,
      grind: Number(vb.grindDf54 ?? (prof === 2 ? 2.5 : 1.5)).toFixed(1),
      _saved: true
    };
  }
  return prof === 2
    ? { bean: 'Canasta ALIKISS', pre: '3', pausa: '3', expTime: '30', tWeight: '36.0', tRatio: '2.0', useRatio: true, grind: '2.5' }
    : { bean: 'Canasta IKAPE 19g', pre: '3', pausa: '3', expTime: '30', tWeight: '38.0', tRatio: '2.0', useRatio: true, grind: '1.5' };
}

function resolverTargetPerfilPolling(d, fallbackProf = perfilActivo) {
  const inferred = inferirPerfilBbwPorTexto(d?.bean);
  if (inferred === 1 || inferred === 2) return inferred;
  const fromEsp = Number(d?.bbwProf);
  if (fromEsp === 1 || fromEsp === 2) return fromEsp;
  return (fallbackProf === 2) ? 2 : 1;
}

function sincronizarPerfilBbwDesdeEsp(d, num = perfilActivo, persistir = true) {
  if (!d || typeof perfilesBbw === 'undefined' || !perfilesBbw[num]) return false;
  const inferred = inferirPerfilBbwPorTexto(d.bean);
  if (inferred !== null && inferred !== num) return false;
  const p = perfilesBbw[num];
  let changed = false;
  const setIfChanged = (key, nextVal) => {
    if (nextVal === undefined || nextVal === null) return;
    if (String(p[key]) !== String(nextVal)) {
      p[key] = nextVal;
      changed = true;
    }
  };
  if (d.bean !== undefined) setIfChanged('bean', String(d.bean || ''));
  if (d.pre !== undefined) setIfChanged('pre', String(Math.round(Number(d.pre))));
  if (d.pausa !== undefined) setIfChanged('pausa', String(Math.round(Number(d.pausa))));
  if (d.expTime !== undefined) setIfChanged('expTime', String(Math.round(Number(d.expTime))));
  if (d.tWeight !== undefined) setIfChanged('tWeight', Number(d.tWeight).toFixed(1));
  if (d.tRatio !== undefined) setIfChanged('tRatio', Number(d.tRatio).toFixed(1));
  if (d.useRatio !== undefined) {
    const nextUr = (d.useRatio == 1);
    if (p.useRatio !== nextUr) {
      p.useRatio = nextUr;
      changed = true;
    }
  }
  if (d.grind !== undefined) setIfChanged('grind', Number(d.grind).toFixed(1));
  if (d.bPreM !== undefined) {
    const nextM = Number(d.bPreM) ? 1 : 0;
    if (Number(p.bPreM) !== nextM) {
      p.bPreM = nextM;
      changed = true;
    }
  }
  if (d.bPreP !== undefined) setIfChanged('bPreP', Number(d.bPreP).toFixed(1));
  if (d.bMaxP !== undefined) setIfChanged('bMaxP', Number(d.bMaxP).toFixed(1));
  if (d.b1Drop !== undefined) {
    const nextD = Number(d.b1Drop) ? 1 : 0;
    if (Number(p.b1Drop) !== nextD) { p.b1Drop = nextD; changed = true; }
  }
  if (d.bTailP !== undefined) setIfChanged('bTailP', Number(d.bTailP).toFixed(1));
  if (d.bTailG !== undefined) setIfChanged('bTailG', Number(d.bTailG).toFixed(1));
  if (d.bFlowL !== undefined) setIfChanged('bFlowL', Number(d.bFlowL).toFixed(1));
  if (changed && persistir) {
    p._saved = true;
    localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
  }
  return changed;
}

function sincronizarPerfilesBbwDesdeEsp() {
  if (typeof fetch !== 'function') return Promise.resolve(false);
  return fetch('http://192.168.1.189/bbwProfiles')
    .then(r => r.json())
    .then(data => {
      if (!data || data.ok !== 1 || !data.profiles) return false;
      let changed = false;
      [1, 2].forEach((slot) => {
        const srv = data.profiles[String(slot)] || data.profiles[slot];
        if (!srv || typeof srv !== 'object') return;
        if (sincronizarPerfilBbwDesdeEsp(srv, slot, false)) changed = true;
        if (perfilesBbw[slot]) perfilesBbw[slot]._saved = true;
      });
      if (changed) {
        localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
        if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('bbwProfiles');
      }
      if (data.active == 1 || data.active == 2) {
        actualizarUiQuickCanastaBbw(Number(data.active));
      }
      return true;
    })
    .catch(() => false);
}

function actualizarUiQuickCanastaBbw(activeProf = (typeof perfilActivo !== 'undefined' ? perfilActivo : 1)) {
  const act = (Number(activeProf) === 2) ? 2 : 1;
  document.getElementById('tabProf1')?.classList.toggle('active', act === 1);
  document.getElementById('tabProf2')?.classList.toggle('active', act === 2);
  const b1 = document.getElementById('btnQuickBasket1');
  const b2 = document.getElementById('btnQuickBasket2');
  if (b1) {
    b1.setAttribute('aria-pressed', act === 1 ? 'true' : 'false');
    b1.tabIndex = (act === 1) ? 0 : -1;
  }
  if (b2) {
    b2.setAttribute('aria-pressed', act === 2 ? 'true' : 'false');
    b2.tabIndex = (act === 2) ? 0 : -1;
  }
}

function seleccionarCanastaBbw(num) {
  const target = (Number(num) === 2) ? 2 : 1;
  lockInputsUntil = Date.now() + 4500;
  lockPresSliderUntil = Date.now() + 3000;
  if (typeof lastStatusData !== 'undefined' && lastStatusData) {
    lastStatusData.extMode = 1;
    lastStatusData.bbwProf = target;
  }
  cargarPerfil(target, false);
  const req = saveBbw(true, false);
  if (req && typeof req.then === 'function') {
    req.then((ok) => {
      if (ok && typeof mostrarToast === 'function') {
        mostrarToast(`Canasta ${target === 1 ? 'IKAPE' : 'ALIKISS'} activa ✔`, '#10b981', 2200);
      }
    });
  }
}

function cargarPerfil(num, aplicarEnEsp32 = true) {
  perfilActivo = (num === 2) ? 2 : 1;
  localStorage.setItem('bbw_active_profile', String(perfilActivo));
  actualizarUiQuickCanastaBbw(perfilActivo);

  let p = perfilesBbw[perfilActivo];
  const pInf = inferirPerfilBbwPorTexto(p?.bean);
  const crossContaminated = p && pInf !== null && pInf !== perfilActivo;
  if (!p || crossContaminated) {
    perfilesBbw[perfilActivo] = construirPerfilBbwBase(perfilActivo);
    p = perfilesBbw[perfilActivo];
    localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
  } else if (!p._saved) {
    const canSyncLastStatus = lastStatusData &&
      resolverTargetPerfilPolling(lastStatusData, perfilActivo) === perfilActivo &&
      inferirPerfilBbwPorTexto(lastStatusData.bean) === perfilActivo;
    if (canSyncLastStatus) {
      sincronizarPerfilBbwDesdeEsp(lastStatusData, perfilActivo, false);
    } else {
      const base = construirPerfilBbwBase(perfilActivo);
      const keepBean = p.bean && inferirPerfilBbwPorTexto(p.bean) !== (perfilActivo === 2 ? 1 : 2);
      p = Object.assign({}, base, p, {
        bean: keepBean ? p.bean : base.bean,
        _saved: Boolean(base._saved)
      });
      perfilesBbw[perfilActivo] = p;
    }
  }

  document.getElementById('wBean').value = p.bean || "";
  document.getElementById('wPre').value = p.pre ?? 3;
  document.getElementById('wPausa').value = p.pausa ?? 3;
  document.getElementById('wExp').value = p.expTime ?? 30;
  document.getElementById('wWeight').value = p.tWeight ?? 36.0;
  document.getElementById('wGrind').value = p.grind ?? 2.5;
  const ratioInp = document.getElementById('wRatio');
  const useRatioChk = document.getElementById('wUseRatio');
  if (ratioInp) ratioInp.value = p.tRatio !== undefined ? p.tRatio : (lastStatusData?.tRatio !== undefined ? Number(lastStatusData.tRatio).toFixed(1) : '2.0');
  if (useRatioChk) useRatioChk.checked = (p.useRatio !== undefined ? p.useRatio !== false : (lastStatusData?.useRatio !== undefined ? lastStatusData.useRatio == 1 : true));

  const bPreM = Number(p.bPreM !== undefined ? p.bPreM : pressureCfg.bPreM ?? 0);
  const bPreP = Number(p.bPreP !== undefined ? p.bPreP : pressureCfg.bPreP ?? 3.0);
  const bMaxP = Number(p.bMaxP !== undefined ? p.bMaxP : pressureCfg.bMaxP ?? 9.0);
  const radBar = document.getElementById('wBbwPreModeBar');
  const radFull = document.getElementById('wBbwPreModeFull');
  if (radBar) radBar.checked = (bPreM === 0);
  if (radFull) radFull.checked = (bPreM === 1);
  const prePEl = document.getElementById('wBbwPreP');
  const maxPEl = document.getElementById('wBbwMaxP');
  if (prePEl) prePEl.value = bPreP.toFixed(1);
  if (maxPEl) maxPEl.value = bMaxP.toFixed(1);
  const b1Drop = Number(p.b1Drop !== undefined ? p.b1Drop : pressureCfg.b1Drop ?? 1) !== 0;
  const bTailP = Number(p.bTailP !== undefined ? p.bTailP : pressureCfg.bTailP ?? 9.0);
  const bTailG = Number(p.bTailG !== undefined ? p.bTailG : pressureCfg.bTailG ?? 0.0);
  const bFlowL = Number(p.bFlowL !== undefined ? p.bFlowL : pressureCfg.bFlowL ?? 0.0);
  const b1DropEl = document.getElementById('wBbwFirstDrop');
  const bTailPEl = document.getElementById('wBbwTailP');
  const bTailGEl = document.getElementById('wBbwTailG');
  const bFlowLEl = document.getElementById('wBbwFlowL');
  if (b1DropEl) b1DropEl.checked = b1Drop;
  if (bTailPEl) bTailPEl.value = bTailP.toFixed(1);
  if (bTailGEl) bTailGEl.value = Math.round(bTailG);
  if (bFlowLEl) bFlowLEl.value = bFlowL.toFixed(1);
  const tasteChk = document.getElementById('wTasteAssist');
  if (tasteChk) tasteChk.checked = (p.tasteAssist !== undefined ? Boolean(p.tasteAssist) : bbwTasteAssistEnabled);
  actualizarResumenPresionBbw();
  actualizarPreviewRatioBbw();

  // Enviar a las ESP32 cuando el perfil ya está guardado o existe su canasta en Bóveda IKAPE
  if (aplicarEnEsp32 && (p._saved || buscarGranoVaultParaPerfil(perfilActivo))) {
    saveBbw(true, false);
  }
}

function actualizarPreviewRatioBbw() {
  const prevEl = document.getElementById('wEffectivePreview');
  if (!prevEl) return;
  const useR = document.getElementById('wUseRatio') ? document.getElementById('wUseRatio').checked : true;
  const rVal = parseFloat(valNum('wRatio')) || 2.0;
  const wVal = parseFloat(valNum('wWeight')) || 36.0;
  if (useR && ultimaDosisPesada >= 5.0) {
    const eff = (ultimaDosisPesada * rVal).toFixed(1);
    prevEl.innerText = `Meta dinámica activa: ${eff} g (${ultimaDosisPesada.toFixed(1)}g × 1:${rVal.toFixed(1)})`;
    prevEl.style.color = '#10b981';
  } else if (useR) {
    prevEl.innerText = `Modo Ratio 1:${rVal.toFixed(1)} activo · Sin dosis pesada aún (respaldo: ${wVal.toFixed(1)}g)`;
    prevEl.style.color = '#fbbf24';
  } else {
    prevEl.innerText = `Modo Peso Fijo activo: cortará siempre en ${wVal.toFixed(1)} g`;
    prevEl.style.color = '#94a3b8';
  }
}

function saveBbw(silencioso = false, cerrarAlGuardar = false) {
  lockInputsUntil = Date.now() + 4000;
  lockPresSliderUntil = Date.now() + 4000;
  const useRatioChecked = document.getElementById('wUseRatio') ? document.getElementById('wUseRatio').checked : true;
  const bPreM = document.getElementById('wBbwPreModeFull')?.checked ? 1 : 0;
  const preSec = Math.max(0, Math.min(15, Math.round(parseFloat(valNum('wPre')) || 0)));
  const pausaSec = Math.max(0, Math.min(15, Math.round(parseFloat(valNum('wPausa')) || 0)));
  const expSec = Math.max(10, Math.min(90, Math.round(parseFloat(valNum('wExp')) || 30)));
  const tWeightNum = Math.max(5, Math.min(250, parseFloat(valNum('wWeight')) || 36.0));
  const tRatioNum = Math.max(1.0, Math.min(4.0, parseFloat(valNum('wRatio')) || 2.0));
  const grindNum = Math.max(0.0, Math.min(9.0, Math.round((parseFloat(valNum('wGrind')) || 0) * 10) / 10));
  const bPreP = Math.max(1.0, Math.min(9.5, parseFloat(valNum('wBbwPreP')) || 3.0));
  const bMaxP = Math.max(4.0, Math.min(12.0, parseFloat(valNum('wBbwMaxP')) || 9.0));
  const b1Drop = document.getElementById('wBbwFirstDrop')?.checked ? 1 : 0;
  const bTailP = Math.max(2.0, Math.min(bMaxP, parseFloat(valNum('wBbwTailP')) || 9.0));
  const bTailG = Math.max(0, Math.min(30, Math.round((parseFloat(valNum('wBbwTailG')) || 0) * 2) / 2));
  const bFlowL = Math.max(0, Math.min(5.0, Math.round((parseFloat(valNum('wBbwFlowL')) || 0) * 10) / 10));
  const tasteAssistChk = document.getElementById('wTasteAssist');
  const tasteAssistOn = tasteAssistChk ? Boolean(tasteAssistChk.checked) : bbwTasteAssistEnabled;
  setAsistenteSaborBbw(tasteAssistOn);
  const rawBeanVal = String(document.getElementById('wBean')?.value || '').trim();
  const targetVaultBean = buscarGranoVaultParaPerfil(perfilActivo, rawBeanVal);
  const beanVal = rawBeanVal || String(targetVaultBean?.name || (perfilActivo === 2 ? 'Canasta ALIKISS' : 'Canasta IKAPE 19g'));
  if (document.getElementById('wBean') && rawBeanVal !== beanVal) {
    document.getElementById('wBean').value = beanVal;
  }

  document.getElementById('wPre').value = preSec;
  document.getElementById('wPausa').value = pausaSec;
  document.getElementById('wExp').value = expSec;
  document.getElementById('wWeight').value = tWeightNum.toFixed(1);
  document.getElementById('wRatio').value = tRatioNum.toFixed(1);
  document.getElementById('wGrind').value = grindNum.toFixed(1);
  document.getElementById('wBbwPreP').value = bPreP.toFixed(1);
  document.getElementById('wBbwMaxP').value = bMaxP.toFixed(1);
  if (document.getElementById('wBbwTailP')) document.getElementById('wBbwTailP').value = bTailP.toFixed(1);
  if (document.getElementById('wBbwTailG')) document.getElementById('wBbwTailG').value = Math.round(bTailG);
  if (document.getElementById('wBbwFlowL')) document.getElementById('wBbwFlowL').value = bFlowL.toFixed(1);

  pressureCfg.bPreM = bPreM;
  pressureCfg.bPreP = bPreP;
  pressureCfg.bMaxP = bMaxP;
  pressureCfg.b1Drop = b1Drop;
  pressureCfg.bTailP = bTailP;
  pressureCfg.bTailG = bTailG;
  pressureCfg.bFlowL = bFlowL;

  // Guardar el perfil modificado en el navegador (sin mezclar parámetros de Flow Profiling)
  perfilesBbw[perfilActivo] = {
    bean: beanVal,
    pre: String(preSec),
    pausa: String(pausaSec),
    expTime: String(expSec),
    tWeight: tWeightNum.toFixed(1),
    tRatio: tRatioNum.toFixed(1),
    useRatio: useRatioChecked,
    grind: grindNum.toFixed(1),
    bPreM,
    bPreP: bPreP.toFixed(1),
    bMaxP: bMaxP.toFixed(1),
    b1Drop,
    bTailP: bTailP.toFixed(1),
    bTailG: bTailG.toFixed(1),
    bFlowL: bFlowL.toFixed(1),
    tasteAssist: tasteAssistOn,
    _saved: true
  };
  localStorage.setItem('bbw_active_profile', String(perfilActivo));
  localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
  if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('bbwProfiles');

  lockExtModeUntil = Date.now() + 4500;
  pendingExtModeVal = 1;
  fallbackExtModeVal = 1;
  if (typeof aplicarEstadoModoVisual === 'function') aplicarEstadoModoVisual(true);

  if (lastStatusData) {
    Object.assign(lastStatusData, {
      extMode: 1,
      bbwProf: perfilActivo,
      bean: beanVal,
      pre: preSec,
      pausa: pausaSec,
      expTime: expSec,
      tWeight: tWeightNum,
      tRatio: tRatioNum,
      useRatio: useRatioChecked ? 1 : 0,
      grind: grindNum,
      prevGrind: grindNum,
      recGrind: grindNum,
      grindDelta: 0,
      grindUm: 0,
      grindReason: 'OK',
      hasAdvice: 0,
      bPreM,
      bPreP,
      bMaxP,
      b1Drop,
      bTailP,
      bTailG,
      bFlowL
    });
  }
  sincronizarGranoActivoLocalMolienda(grindNum);
  actualizarUiMoliendaGlobal();

  const q = `extMode=1&bbwProf=${perfilActivo}&pre=${preSec}&pausa=${pausaSec}&expTime=${expSec}&tWeight=${tWeightNum.toFixed(1)}&tRatio=${tRatioNum.toFixed(1)}&grind=${grindNum.toFixed(1)}&useRatio=${useRatioChecked ? '1' : '0'}&bPreM=${bPreM}&bPreP=${bPreP.toFixed(1)}&bMaxP=${bMaxP.toFixed(1)}&b1Drop=${b1Drop}&bTailP=${bTailP.toFixed(1)}&bTailG=${bTailG.toFixed(1)}&bFlowL=${bFlowL.toFixed(1)}&tasteAssist=${tasteAssistOn ? 1 : 0}&bean=${encodeURIComponent(beanVal)}`;

  const btnSave = document.getElementById('btnSaveBbw');
  const prevBtnTxt = btnSave ? btnSave.textContent : '';
  if (btnSave && !silencioso) {
    btnSave.disabled = true;
    btnSave.textContent = 'GUARDANDO...';
  }

  const fetchCtrl = (url) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);
    return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timeoutId));
  };

  let ikapeSyncPromise;
  if (targetVaultBean && targetVaultBean.id !== undefined && targetVaultBean.id !== null) {
    const prevActiveId = (typeof vaultActiveBeanId !== 'undefined') ? Number(vaultActiveBeanId) : -1;
    const targetBeanId = Number(targetVaultBean.id);
    Object.assign(targetVaultBean, {
      grindDf54: grindNum,
      targetRatio: tRatioNum,
      preSec,
      pauseSec: pausaSec,
      expSec
    });
    if (typeof vaultActiveBeanId !== 'undefined') {
      vaultActiveBeanId = targetBeanId;
      try { localStorage.setItem('ikape_active_bean_id', String(vaultActiveBeanId)); } catch { }
    }
    if (typeof vaultBeansCache !== 'undefined') {
      try { localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache)); } catch { }
    }
    if (typeof renderizarTarjetasBoveda === 'function') renderizarTarjetasBoveda();
    if (typeof actualizarResumenGranoActivoDashboard === 'function') actualizarResumenGranoActivoDashboard();

    const saveBeanUrl = `http://192.168.1.190/saveBean?id=${targetBeanId}&skipOster=1&targetRatio=${tRatioNum.toFixed(1)}&grindDf54=${grindNum.toFixed(1)}&preSec=${preSec}&pauseSec=${pausaSec}&expSec=${expSec}`;
    ikapeSyncPromise = (prevActiveId !== targetBeanId)
      ? fetchCtrl(`http://192.168.1.190/selectBean?id=${targetBeanId}&apply=0`).then(() => fetchCtrl(saveBeanUrl))
      : fetchCtrl(saveBeanUrl);
  } else {
    ikapeSyncPromise = fetchCtrl('http://192.168.1.190/updateBeanGrind?grind=' + encodeURIComponent(grindNum.toFixed(1)));
  }

  return Promise.allSettled([
    fetchCtrl('http://192.168.1.189/setSettings?' + q),
    ikapeSyncPromise
  ]).then((results) => {
    const osterRes = results[0].status === 'fulfilled' ? results[0].value : null;
    if (!osterRes || !osterRes.ok) throw new Error('OSTER_OFF');
    if (cerrarAlGuardar) {
      document.getElementById('modalBbw').style.display = 'none';
    }
    if (!silencioso) {
      mostrarToast("Perfil " + (perfilActivo === 1 ? "IKAPE" : "ALIKISS") + " Guardado ✔", "#10b981", 3000);
      const grindTitleEl = document.getElementById('valGrindCard')?.previousElementSibling;
      if (grindTitleEl) {
        grindTitleEl.innerText = beanVal !== "" ? "MOLIENDA (" + beanVal.substring(0, 8).toUpperCase() + ")" : "MOLIENDA DF54";
      }
    }
    return true;
  }).catch(() => {
    mostrarToast("⚠️ Guardado en navegador, pero sin respuesta de la cafetera (.189)", "#e74c3c", 3500);
    return false;
  }).finally(() => {
    if (btnSave && !silencioso) {
      btnSave.disabled = false;
      btnSave.textContent = prevBtnTxt || 'GUARDAR Y APLICAR PERFIL';
    }
  });
}
function saveSettings() {
  lockInputsUntil = Date.now() + 2500;
  lockPresSliderUntil = Date.now() + 2500;
  const dMin = Math.max(5, Math.min(90, Math.round(parseFloat(valNum('maqDimMin')) || 60)));
  const pLim = Math.max(3.0, Math.min(15.0, parseFloat(valNum('maqPresLim')) || 9.5));
  const ffGain = Math.max(0, Math.min(25, parseFloat(valNum('maqFfGain')) || 6.0));
  const fTgtEn = document.getElementById('maqFlowTgtEn')?.checked ? 1 : 0;
  const fTgt = Math.max(0.5, Math.min(4.5, parseFloat(valNum('maqFlowTgt')) || 2.0));
  pressureCfg.dMin = dMin;
  pressureCfg.pLim = pLim;

  let q = buildQuery([
    ['von', 'von'], ['voff', 'voff'],
    ['kpr', 'kpr'], ['kir', 'kir'], ['kdr', 'kdr'],
    ['kpe', 'kpe'], ['kie', 'kie'], ['kde', 'kde'],
    ['kpt', 'kpt'], ['kit', 'kit'], ['kdt', 'kdt'],
    ['pmin', 'pmin'], ['pmax', 'pmax'],
    ['kpv', 'kpv'], ['kiv', 'kiv'], ['kdv', 'kdv'],
    ['pwrr', 'pwrr'], ['pwrb', 'pwrb'], ['pwrf', 'pwrf'], ['blow', 'blow'],
    ['offset', 'offset']
  ]);
  q += `&dMin=${dMin}&pLim=${pLim.toFixed(1)}&ffGain=${ffGain.toFixed(1)}&fTgtEn=${fTgtEn}&fTgt=${fTgt.toFixed(1)}`;
  fetch('http://192.168.1.189/setSettings?' + q).then(() => {
    mostrarToast("Ajustes Guardados!", "#10b981", 3000);
  });
}

function lanzarPreFlushWeb(sec = 4) {
  const flushSec = Math.max(2, Math.min(8, Math.round(Number(sec) || 4)));
  const btn = document.getElementById('btnPreFlushWeb');
  const badge = document.getElementById('groupWarmBadge');
  if (btn) {
    btn.disabled = true;
    btn.textContent = `💧 PURGANDO ${flushSec}s...`;
  }
  if (badge) {
    badge.textContent = '💧 PURGANDO...';
    badge.style.color = '#38bdf8';
    badge.style.borderColor = 'rgba(56,189,248,0.55)';
    badge.style.background = 'rgba(56,189,248,0.12)';
  }
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), 3500);
  fetch(`http://192.168.1.189/preFlush?sec=${flushSec}`, { signal: ctrl.signal })
    .then((r) => {
      clearTimeout(tid);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json().catch(() => ({}));
    })
    .then(() => {
      if (typeof mostrarToast === 'function') {
        mostrarToast(`💧 Pre-flush guiado (${flushSec}s) iniciado para templar grupo y ducha`, '#38bdf8', 3200);
      }
      if (typeof pedirDatos === 'function') setTimeout(pedirDatos, 200);
    })
    .catch(() => {
      clearTimeout(tid);
      if (btn) {
        btn.disabled = false;
        btn.textContent = '💧 PRE-FLUSH 4s';
      }
      if (typeof mostrarToast === 'function') {
        mostrarToast('⚠️ No se pudo iniciar Pre-flush en .189', '#ef4444', 3200);
      }
    });
}

// ==========================================
// CONTROL MANUAL Y SINCRONIZACIÓN DF54
// ==========================================
function normalizarMoliendaDf54(val) {
  const num = parseFloat(String(val ?? '').replace(',', '.').trim());
  if (!Number.isFinite(num)) return null;
  return Math.max(0.0, Math.min(9.0, Math.round(num * 10) / 10));
}

function obtenerGranoEspressoActivoMolienda() {
  if (typeof vaultBeansCache === 'undefined' || !Array.isArray(vaultBeansCache) || vaultBeansCache.length === 0) {
    return null;
  }
  const active = (typeof vaultActiveBeanId !== 'undefined')
    ? vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId))
    : null;
  if (!active) return null;
  const info = (typeof parsearProcesoYTipoGrano === 'function') ? parsearProcesoYTipoGrano(active) : { isFilter: false };
  return info.isFilter ? null : active;
}

function sincronizarGranoActivoLocalMolienda(grindNum) {
  const activeBean = obtenerGranoEspressoActivoMolienda();
  if (!activeBean) return null;
  activeBean.grindDf54 = grindNum;
  try {
    localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache));
  } catch { }
  return activeBean;
}

function obtenerMoliendaReferenciaWeb() {
  const lsG = (typeof lastStatusData !== 'undefined' && lastStatusData && lastStatusData.grind !== undefined)
    ? normalizarMoliendaDf54(lastStatusData.grind)
    : null;
  const activeBean = obtenerGranoEspressoActivoMolienda();
  const beanG = activeBean && activeBean.grindDf54 !== undefined
    ? normalizarMoliendaDf54(activeBean.grindDf54)
    : null;
  const profG = (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo] && perfilesBbw[perfilActivo].grind !== undefined)
    ? normalizarMoliendaDf54(perfilesBbw[perfilActivo].grind)
    : null;
  const cur = lsG ?? beanG ?? profG ?? 2.5;
  return { cur, osterGrind: lsG, beanGrind: beanG, activeBean, profGrind: profG };
}

function actualizarUiMoliendaGlobal() {
  if (typeof document === 'undefined') return;
  const ref = obtenerMoliendaReferenciaWeb();
  const cur = ref.cur;
  const fmtC = (n) => Number(n).toFixed(1).replace('.', ',');
  const dial90 = Math.round(cur * 10);

  const badgeEl = document.getElementById('quickGrindDialBadge');
  if (badgeEl) badgeEl.textContent = `Dial ${dial90}`;

  const modalAbierto = document.getElementById('modalEng')?.style.display === 'flex' ||
    document.getElementById('modalBbw')?.style.display === 'flex';
  const locked = Date.now() < lockInputsUntil;

  const quickInp = document.getElementById('quickGrindInp');
  if (quickInp && !locked && document.activeElement !== quickInp) {
    quickInp.value = cur.toFixed(1);
  }
  const wGrindInp = document.getElementById('wGrind');
  if (wGrindInp && !modalAbierto && !locked && document.activeElement !== wGrindInp) {
    wGrindInp.value = cur.toFixed(1);
  }

  const cardEl = document.getElementById('valGrindCard');
  if (cardEl && (ref.osterGrind === null || locked)) {
    cardEl.textContent = fmtC(cur);
    cardEl.style.color = '#10b981';
  }

  const hintEl = document.getElementById('quickGrindSyncHint');
  if (!hintEl) return;

  const hasMismatch = (ref.beanGrind !== null && Math.abs(ref.beanGrind - cur) >= 0.05);
  const d = (typeof lastStatusData !== 'undefined' && lastStatusData) ? lastStatusData : null;
  const dDelta = d ? Number(d.grindDelta || 0) : 0;
  const hasShotAdvice = Boolean(d && d.extMode == 1 && d.hasAdvice == 1 && Math.abs(dDelta) >= 0.05 && d.recGrind !== undefined);

  if (hasMismatch) {
    hintEl.hidden = false;
    hintEl.innerHTML = '';
    const txt = document.createElement('span');
    txt.textContent = `⚠️ Bolsa (${ref.activeBean?.name || 'Activa'}): ${fmtC(ref.beanGrind)} ≠ Oster: ${fmtC(cur)}`;
    const acts = document.createElement('span');
    acts.className = 'quick-grind-hint-actions';

    const btnUseBean = document.createElement('button');
    btnUseBean.type = 'button';
    btnUseBean.className = 'ikape-mini-btn';
    btnUseBean.style.cssText = 'border-color:#fbbf24;color:#fde68a;';
    btnUseBean.textContent = `Usar ${fmtC(ref.beanGrind)}`;
    btnUseBean.addEventListener('click', () => establecerMoliendaManual(ref.beanGrind, 'bean_sync'));

    const btnSaveOsterToBean = document.createElement('button');
    btnSaveOsterToBean.type = 'button';
    btnSaveOsterToBean.className = 'ikape-mini-btn';
    btnSaveOsterToBean.style.cssText = 'border-color:#10b981;color:#6ee7b7;';
    btnSaveOsterToBean.textContent = `Guardar ${fmtC(cur)} en bolsa`;
    btnSaveOsterToBean.addEventListener('click', () => establecerMoliendaManual(cur, 'save_to_bean'));

    acts.appendChild(btnUseBean);
    acts.appendChild(btnSaveOsterToBean);
    hintEl.appendChild(txt);
    hintEl.appendChild(acts);
    return;
  }

  if (hasShotAdvice) {
    const recVal = normalizarMoliendaDf54(d.recGrind);
    if (recVal !== null && Math.abs(recVal - cur) >= 0.05) {
      hintEl.hidden = false;
      hintEl.innerHTML = '';
      const txt = document.createElement('span');
      const um = Number(d.grindUm || 0);
      txt.textContent = `💡 Sugerencia último shot: DF54 ${fmtC(recVal)} (${um > 0 ? '+' : ''}${um} µm)`;
      const acts = document.createElement('span');
      acts.className = 'quick-grind-hint-actions';
      const btnUseRec = document.createElement('button');
      btnUseRec.type = 'button';
      btnUseRec.className = 'ikape-mini-btn';
      btnUseRec.style.cssText = 'border-color:#38bdf8;color:#7dd3fc;';
      btnUseRec.textContent = `Aplicar ${fmtC(recVal)}`;
      btnUseRec.addEventListener('click', () => establecerMoliendaManual(recVal, 'shot_advice'));
      acts.appendChild(btnUseRec);
      hintEl.appendChild(txt);
      hintEl.appendChild(acts);
      return;
    }
  }

  hintEl.hidden = true;
  hintEl.innerHTML = '';
}

async function establecerMoliendaManual(nextVal, source = 'web') {
  const g = normalizarMoliendaDf54(nextVal);
  if (g === null) {
    if (typeof mostrarToast === 'function') mostrarToast('⚠️ Ingresa una molienda válida entre 0,0 y 9,0', '#f59e0b', 2600);
    return null;
  }

  lockInputsUntil = Date.now() + 4500;

  if (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]) {
    perfilesBbw[perfilActivo].grind = g.toFixed(1);
    perfilesBbw[perfilActivo]._saved = true;
    try { localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw)); } catch { }
  }

  if (typeof lastStatusData !== 'undefined' && lastStatusData) {
    Object.assign(lastStatusData, {
      grind: g,
      prevGrind: g,
      recGrind: g,
      grindDelta: 0,
      grindUm: 0,
      grindReason: 'OK',
      hasAdvice: 0
    });
  } else {
    lastStatusData = {
      grind: g,
      prevGrind: g,
      recGrind: g,
      grindDelta: 0,
      grindUm: 0,
      grindReason: 'OK',
      hasAdvice: 0
    };
  }

  const quickInp = document.getElementById('quickGrindInp');
  if (quickInp) quickInp.value = g.toFixed(1);
  const wGrindInp = document.getElementById('wGrind');
  if (wGrindInp) wGrindInp.value = g.toFixed(1);

  const activeBean = sincronizarGranoActivoLocalMolienda(g);
  const cardEl = document.getElementById('valGrindCard');
  if (cardEl) {
    cardEl.textContent = g.toFixed(1).replace('.', ',');
    cardEl.style.color = '#10b981';
  }
  actualizarUiMoliendaGlobal();

  if (typeof renderizarTarjetasBoveda === 'function') {
    const dlg = document.getElementById('beansVaultDialog');
    if (dlg && dlg.open) renderizarTarjetasBoveda();
  }

  const fetchCtrl = (url) => {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 3000);
    return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(tid));
  };

  const gStr = g.toFixed(1);
  const reqs = [fetchCtrl('http://192.168.1.189/setSettings?grind=' + encodeURIComponent(gStr))];
  if (activeBean || source === 'save_to_bean') {
    reqs.push(fetchCtrl('http://192.168.1.190/updateBeanGrind?grind=' + encodeURIComponent(gStr)));
  }

  const results = await Promise.allSettled(reqs);
  const osterOk = results[0].status === 'fulfilled' && Boolean(results[0].value && results[0].value.ok);
  const ikapeOk = results.length > 1 && results[1].status === 'fulfilled' && Boolean(results[1].value && results[1].value.ok);

  if (typeof mostrarToast === 'function') {
    const gTxt = `${gStr.replace('.', ',')} (dial ${Math.round(g * 10)})`;
    if (osterOk && (results.length === 1 || ikapeOk)) {
      mostrarToast(`⚙️ DF54 fijado en ${gTxt} (Oster + Bóveda) ✔`, '#10b981', 2600);
    } else if (osterOk || ikapeOk) {
      const okTargets = [osterOk ? 'Oster .189' : null, ikapeOk ? 'IKAPE .190' : null].filter(Boolean).join(' + ');
      mostrarToast(`⚙️ DF54 ${gTxt} aplicado en ${okTargets} (guardado local)`, '#f59e0b', 3000);
    } else {
      mostrarToast(`⚙️ DF54 ${gTxt} guardado local (ESP32 sin red)`, '#f59e0b', 2800);
    }
  }
  return { grind: g, osterOk, ikapeOk };
}

function ajustarMoliendaManualDelta(delta) {
  const inp = document.getElementById('quickGrindInp');
  const cur = normalizarMoliendaDf54(inp ? inp.value : null) ?? obtenerMoliendaReferenciaWeb().cur;
  const next = normalizarMoliendaDf54(cur + Number(delta || 0));
  if (next === null) return;
  establecerMoliendaManual(next, 'quick_step');
}

function aplicarMoliendaManualDesdeInput(inpId = 'quickGrindInp') {
  const inp = document.getElementById(inpId);
  if (!inp) return;
  const next = normalizarMoliendaDf54(inp.value);
  if (next === null) {
    mostrarToast('⚠️ Molienda DF54 debe estar entre 0,0 y 9,0', '#ef4444', 2500);
    return;
  }
  establecerMoliendaManual(next, 'manual_input');
}

function ajustarInputBbwGrind(delta) {
  const inp = document.getElementById('wGrind');
  if (!inp) return;
  const cur = normalizarMoliendaDf54(inp.value) ?? obtenerMoliendaReferenciaWeb().cur;
  const next = normalizarMoliendaDf54(cur + Number(delta || 0));
  if (next !== null) inp.value = next.toFixed(1);
}

// --- CALIBRACIÓN DE OFFSET TÉRMICO DEL AGUA (PUNTO DE EBULLICIÓN, 90–125 °C) ---
const waterOffsetCalibState = {
  active: false,
  target: 100.0,
  savedOffset: -5.0,
  closingAfterSave: false,
  lockSliderUntil: 0,
  sendTimer: null,
  pingTimer: null
};

function detenerPingCalibOffsetAgua() {
  if (waterOffsetCalibState.pingTimer) {
    clearInterval(waterOffsetCalibState.pingTimer);
    waterOffsetCalibState.pingTimer = null;
  }
}

function iniciarPingCalibOffsetAgua() {
  detenerPingCalibOffsetAgua();
  waterOffsetCalibState.pingTimer = setInterval(() => {
    const dlg = document.getElementById('waterOffsetDialog');
    if (!waterOffsetCalibState.active || !dlg || !dlg.open) {
      detenerPingCalibOffsetAgua();
      return;
    }
    fetch('http://192.168.1.189/calibrateWaterOffset?action=ping').catch(() => { });
  }, 30000);
}

function calcularNuevoOffsetAgua() {
  const refInp = document.getElementById('wCalBoilRef');
  const boilRef = Math.max(90, Math.min(101, parseFloat(String(refInp?.value ?? '100').replace(',', '.')) || 100));
  const rawOffset = boilRef - waterOffsetCalibState.target;
  const rounded = Math.round(rawOffset * 2) / 2;
  return Math.max(-25, Math.min(15, rounded));
}

function actualizarUiCalibracionOffsetAgua(d) {
  const data = d || (typeof lastStatusData !== 'undefined' ? lastStatusData : null);
  const sld = document.getElementById('wCalTempSlider');
  if (data) {
    if (data.wCal !== undefined) waterOffsetCalibState.active = Number(data.wCal) === 1;
    if (waterOffsetCalibState.active && Date.now() >= waterOffsetCalibState.lockSliderUntil && data.objetivo !== undefined) {
      const srvT = Math.max(95, Math.min(125, Math.round(Number(data.objetivo) * 2) / 2));
      waterOffsetCalibState.target = srvT;
      if (sld && document.activeElement !== sld) sld.value = String(srvT);
    }
  }
  const rawT = data
    ? (data.rawTemp !== undefined ? Number(data.rawTemp) : Number(data.actual || 0) - Number(data.offset || 0))
    : NaN;
  const target = waterOffsetCalibState.target;
  const newOff = calcularNuevoOffsetAgua();
  const offSign = newOff > 0 ? `+${newOff.toFixed(1)}` : newOff.toFixed(1);
  const savedOffSign = waterOffsetCalibState.savedOffset > 0
    ? `+${waterOffsetCalibState.savedOffset.toFixed(1)}`
    : waterOffsetCalibState.savedOffset.toFixed(1);

  const badge = document.getElementById('wCalHeroBadge');
  if (badge) {
    const isStable = Number.isFinite(rawT) && Math.abs(rawT - target) <= 0.8;
    badge.className = 'cal-hero-badge' + (waterOffsetCalibState.active ? ' is-on' : '');
    if (!waterOffsetCalibState.active) {
      badge.innerText = '⏳ ACTIVANDO MODO CALIBRACIÓN...';
    } else if (isStable) {
      badge.innerText = '● ESTABILIZADA — PULSA PROBAR AGUA (3s)';
    } else if (Number.isFinite(rawT) && rawT < target) {
      badge.innerText = '🔥 CALENTANDO HACIA LA META CRUDA...';
    } else {
      badge.innerText = '❄️ BAJANDO HACIA LA META CRUDA...';
    }
  }

  const bigTemp = document.getElementById('wCalBigTemp');
  if (bigTemp) bigTemp.innerText = Number.isFinite(rawT) ? `${rawT.toFixed(1)} °C` : '--.- °C';

  const subInfo = document.getElementById('wCalSubInfo');
  if (subInfo) subInfo.innerText = `Meta cruda: ${target.toFixed(1)} °C · Offset guardado actual: ${savedOffSign} °C`;

  const liveRaw = document.getElementById('wCalLiveRaw');
  if (liveRaw) liveRaw.innerText = Number.isFinite(rawT) ? `${rawT.toFixed(1)} °C` : '--.- °C';

  const liveTarget = document.getElementById('wCalLiveTarget');
  if (liveTarget) liveTarget.innerText = `${target.toFixed(1)} °C`;

  const liveOff = document.getElementById('wCalLiveCalcOffset');
  if (liveOff) liveOff.innerText = `${offSign} °C`;

  const sldLbl = document.getElementById('wCalSliderLabel');
  if (sldLbl) sldLbl.innerText = `${target.toFixed(1)} °C`;

  const btnSave = document.getElementById('btnWCalSave');
  if (btnSave) btnSave.innerText = `✅ AQUÍ CHISPORROTEA — GUARDAR OFFSET (${offSign} °C)`;

  const btnFlush = document.getElementById('btnWCalFlush');
  if (btnFlush && data) {
    const flushing = Number(data.preFlush || 0) === 1;
    btnFlush.disabled = flushing;
    btnFlush.innerText = flushing ? '💧 PROBANDO AGUA EN DUCHA...' : '💧 PROBAR AGUA EN DUCHA (3s)';
  }
}

function enviarTempCalibAgua(val, immediate = false) {
  const clamped = Math.max(95, Math.min(125, Math.round(Number(val) * 2) / 2));
  waterOffsetCalibState.target = clamped;
  waterOffsetCalibState.lockSliderUntil = Date.now() + 1800;
  const sld = document.getElementById('wCalTempSlider');
  if (sld) sld.value = String(clamped);
  actualizarUiCalibracionOffsetAgua();

  const send = () => {
    fetch(`http://192.168.1.189/calibrateWaterOffset?action=set&val=${clamped.toFixed(1)}`)
      .then(r => r.json())
      .then(res => {
        if (res && res.ok) {
          waterOffsetCalibState.active = Number(res.wCal) === 1;
          actualizarUiCalibracionOffsetAgua();
        }
      })
      .catch(() => mostrarToast('⚠️ Sin conexión (.189) al ajustar temperatura', '#e74c3c', 2200));
  };
  if (waterOffsetCalibState.sendTimer) clearTimeout(waterOffsetCalibState.sendTimer);
  if (immediate) send();
  else waterOffsetCalibState.sendTimer = setTimeout(send, 120);
}

function ajustarTempCalibAgua(delta) {
  enviarTempCalibAgua(waterOffsetCalibState.target + Number(delta || 0), true);
}

function abrirPantallaCalibracionOffsetAgua() {
  const dlg = document.getElementById('waterOffsetDialog');
  if (!dlg) return;
  waterOffsetCalibState.closingAfterSave = false;
  const curOff = (typeof lastStatusData !== 'undefined' && lastStatusData && lastStatusData.offset !== undefined)
    ? Number(lastStatusData.offset)
    : (parseFloat(valNum('offset')) || -5.0);
  waterOffsetCalibState.savedOffset = curOff;

  const rawNow = (typeof lastStatusData !== 'undefined' && lastStatusData)
    ? (lastStatusData.rawTemp !== undefined ? Number(lastStatusData.rawTemp) : Number(lastStatusData.actual || 100) - curOff)
    : 100;
  const startTemp = Math.max(100, Math.min(120, Math.round((Number.isFinite(rawNow) ? rawNow : 100) * 2) / 2));
  waterOffsetCalibState.target = startTemp;
  waterOffsetCalibState.lockSliderUntil = Date.now() + 2000;
  const sld = document.getElementById('wCalTempSlider');
  if (sld) sld.value = String(startTemp);

  actualizarUiCalibracionOffsetAgua();
  if (!dlg.open) dlg.showModal();

  fetch(`http://192.168.1.189/calibrateWaterOffset?action=start&val=${startTemp.toFixed(1)}`)
    .then(r => r.json())
    .then(res => {
      if (!res || !res.ok) {
        mostrarToast('⚠️ Detén vapor o extracción antes de calibrar el offset de agua', '#f59e0b', 3200);
        waterOffsetCalibState.closingAfterSave = true;
        if (dlg.open) dlg.close();
        return;
      }
      waterOffsetCalibState.active = true;
      if (res.savedOffset !== undefined) waterOffsetCalibState.savedOffset = Number(res.savedOffset);
      if (res.target !== undefined) {
        waterOffsetCalibState.target = Number(res.target);
        if (sld) sld.value = String(waterOffsetCalibState.target);
      }
      iniciarPingCalibOffsetAgua();
      actualizarUiCalibracionOffsetAgua();
    })
    .catch(() => {
      mostrarToast('⚠️ Sin conexión con cafetera (.189)', '#e74c3c', 2600);
    });
}

function cerrarPantallaCalibracionOffsetAgua() {
  const dlg = document.getElementById('waterOffsetDialog');
  if (dlg && dlg.open) dlg.close();
}

function probarAguaCalibOffset() {
  const btn = document.getElementById('btnWCalFlush');
  if (btn) {
    btn.disabled = true;
    btn.innerText = '💧 PROBANDO AGUA EN DUCHA...';
  }
  fetch('http://192.168.1.189/preFlush?sec=3')
    .then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json().catch(() => ({}));
    })
    .catch(() => {
      mostrarToast('⚠️ No se pudo purgar (revisa tanque o estado)', '#f59e0b', 2500);
      if (btn) {
        btn.disabled = false;
        btn.innerText = '💧 PROBAR AGUA EN DUCHA (3s)';
      }
    });
}

function guardarOffsetAguaCalibrado() {
  const newOff = calcularNuevoOffsetAgua();
  const offSign = newOff > 0 ? `+${newOff.toFixed(1)}` : newOff.toFixed(1);
  waterOffsetCalibState.closingAfterSave = true;
  waterOffsetCalibState.active = false;
  detenerPingCalibOffsetAgua();

  fetch(`http://192.168.1.189/calibrateWaterOffset?action=save&offset=${newOff.toFixed(1)}`)
    .then(r => r.json())
    .then(() => {
      const offInp = document.getElementById('offset');
      if (offInp) offInp.value = newOff.toFixed(1);
      mostrarToast(`✅ Offset Térmico guardado en ${offSign} °C`, '#10b981', 3500);
      cerrarPantallaCalibracionOffsetAgua();
    })
    .catch(() => {
      waterOffsetCalibState.closingAfterSave = false;
      mostrarToast('⚠️ Error guardando offset en cafetera (.189)', '#e74c3c', 3000);
    });
}

if (typeof document !== 'undefined') {
  actualizarUiMoliendaGlobal();
  if (typeof setTimeout === 'function') {
    setTimeout(() => { sincronizarPerfilesBbwDesdeEsp(); }, 1100);
  }
  const wCalSld = document.getElementById('wCalTempSlider');
  if (wCalSld) {
    wCalSld.addEventListener('input', () => enviarTempCalibAgua(wCalSld.value, false));
  }
  const wCalDlg = document.getElementById('waterOffsetDialog');
  if (wCalDlg) {
    wCalDlg.addEventListener('close', () => {
      detenerPingCalibOffsetAgua();
      if (waterOffsetCalibState.sendTimer) {
        clearTimeout(waterOffsetCalibState.sendTimer);
        waterOffsetCalibState.sendTimer = null;
      }
      if (!waterOffsetCalibState.closingAfterSave && waterOffsetCalibState.active) {
        waterOffsetCalibState.active = false;
        fetch('http://192.168.1.189/calibrateWaterOffset?action=stop').catch(() => { });
      }
      waterOffsetCalibState.closingAfterSave = false;
    });
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizarMoliendaDf54,
    inferirPerfilBbwPorTexto,
    resolverTargetPerfilPolling
  };
}
