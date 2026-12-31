// =========================================================================
// LECTOR Y GESTOR DE PERFILES SPROFILER.IO (MODO extMode = 2)
// =========================================================================

const SPROFILER_STORAGE_KEY = 'oster_sprofiler_profiles_v1';
const SPROFILER_PREFS_KEY = 'oster_sprofiler_prefs_v1';

const DEFAULT_LEVA9_JSON = {
  name: 'Leva 9 v0.9',
  phases: [
    { name: '', type: 'PRESSURE', target: { start: 1.5, end: 1.5, curve: 'INSTANT', time: 0 }, restriction: 0, stopConditions: { time: 10000, pressureAbove: 1.5, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 3, waterPumpedInPhase: 0 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 0, end: 3, curve: 'EASE_OUT', time: 2000 }, restriction: 0, stopConditions: { time: 10000, pressureAbove: 3, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 3, waterPumpedInPhase: 0 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 3, end: 3, curve: 'INSTANT', time: 0 }, restriction: 0, stopConditions: { time: 7000, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 10, waterPumpedInPhase: 0 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 0, end: 9, curve: 'EASE_IN_OUT', time: 4000 }, restriction: 5, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 7 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 9, end: 8.7, curve: 'LINEAR', time: 2000 }, restriction: 4, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 8.7, end: 8.4, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 8.4, end: 8.1, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 8.1, end: 7.8, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 7.8, end: 7.5, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 7.5, end: 7.2, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 7.2, end: 6.9, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 6.9, end: 6.6, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 6.6, end: 6.3, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 6.3, end: 6.0, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 6.0, end: 5.7, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 5.7, end: 5.4, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 5.4, end: 5.1, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 5.1, end: 4.8, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 3 }, skip: false, waterTemperature: 0 },
    { name: '', type: 'PRESSURE', target: { start: 4.8, end: 4.5, curve: 'LINEAR', time: 2000 }, restriction: 3, stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 0 }, skip: false, waterTemperature: 0 }
  ],
  globalStopConditions: { time: 0, weight: 0, waterPumped: 0 },
  waterTemperature: 93,
  recipe: { coffeeIn: 0, coffeeOut: 0, ratio: 0 }
};

let sprofilerState = {
  profiles: [],
  activeId: 'leva_9_v09',
  applyTemp: true,
  useFallbackWeight: true,
  espLive: {
    spId: '',
    spName: '',
    spDesc: '',
    spPh: 0,
    spTot: 0,
    spTemp: 93,
    spApplyT: 1,
    spTargetW: 0,
    spWater: 0,
    spCnt: 0
  }
};

function spMakeId(name) {
  const base = String(name || 'perfil')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  return base || ('perfil_' + Date.now().toString(36).slice(-5));
}

function spCurveCode(curve) {
  const c = String(curve || 'INSTANT').toUpperCase();
  if (c === 'LINEAR') return 1;
  if (c === 'EASE_IN') return 2;
  if (c === 'EASE_OUT') return 3;
  if (c === 'EASE_IN_OUT') return 4;
  return 0;
}

function spCurveLabel(curve) {
  const c = String(curve || 'INSTANT').toUpperCase();
  if (c === 'LINEAR') return 'Lineal';
  if (c === 'EASE_IN') return 'Suave inicio';
  if (c === 'EASE_OUT') return 'Suave final';
  if (c === 'EASE_IN_OUT') return 'Curva S';
  return 'Instantánea';
}

function spAnalizarPerfil(raw) {
  const phases = Array.isArray(raw.phases) ? raw.phases.filter(p => !p.skip) : [];
  const temp = Number(raw.waterTemperature || 93);
  const gStop = raw.globalStopConditions || {};
  const recipe = raw.recipe || {};

  let peakP = 0;
  let endP = 0;
  let hasPre = false;
  let hasDecline = false;
  let hasFlowPhase = false;
  let minFlowCap = 99;
  let maxFlowCap = 0;
  let usesWaterStop = false;

  phases.forEach((p, idx) => {
    const isFlow = String(p.type || 'PRESSURE').toUpperCase() === 'FLOW';
    if (isFlow) hasFlowPhase = true;
    const st = Number(p.target?.start ?? 0);
    const en = Number(p.target?.end ?? st);
    if (!isFlow) {
      const hi = Math.max(st, en);
      if (hi > peakP) peakP = hi;
      if (idx <= 2 && hi <= 4.5 && hi > 0) hasPre = true;
      endP = en;
    }
    const rest = Number(p.restriction || 0);
    if (!isFlow && rest > 0.1) {
      if (rest < minFlowCap) minFlowCap = rest;
      if (rest > maxFlowCap) maxFlowCap = rest;
    }
    if (Number(p.stopConditions?.waterPumpedInPhase || 0) > 0) usesWaterStop = true;
  });

  if (peakP >= 6.0 && endP > 0 && endP <= peakP - 1.5) hasDecline = true;

  let style = 'Perfil personalizado';
  if (hasFlowPhase && phases.every(p => String(p.type || '').toUpperCase() === 'FLOW')) {
    style = 'Perfilado de caudal';
  } else if (hasFlowPhase) {
    style = 'Híbrido presión/caudal';
  } else if (hasDecline && phases.length >= 6) {
    style = 'Estilo palanca (declinante)';
  } else if (hasDecline) {
    style = 'Presión declinante';
  } else if (peakP <= 6.5 && peakP > 0) {
    style = 'Baja presión / Turbo';
  } else if (peakP >= 8.0) {
    style = 'Clásico alta presión';
  }

  const parts = [];
  if (raw.description && String(raw.description).trim()) {
    parts.push(`${String(raw.description).trim()}.`);
  }
  parts.push(`${style} de ${phases.length} fase${phases.length === 1 ? '' : 's'} a ${temp.toFixed(0)} °C.`);
  if (hasPre) parts.push('Incluye pre-infusión suave para saturar la pastilla.');
  if (peakP > 0) {
    if (hasDecline) {
      parts.push(`Alcanza pico de ${peakP.toFixed(1)} bar y declina suavemente hasta ${endP.toFixed(1)} bar.`);
    } else {
      parts.push(`Presión máxima de ${peakP.toFixed(1)} bar.`);
    }
  }
  if (maxFlowCap > 0) {
    const capTxt = (Math.abs(maxFlowCap - minFlowCap) > 0.2)
      ? `${minFlowCap.toFixed(1)}–${maxFlowCap.toFixed(1)} g/s`
      : `${maxFlowCap.toFixed(1)} g/s`;
    parts.push(`Limita el caudal a ${capTxt} para evitar canalización.`);
  }
  if (usesWaterStop) {
    parts.push('Avanza fases por volumen de agua bombeada (estimación híbrida balanza + bomba).');
  }
  const gW = Number(gStop.weight || recipe.coffeeOut || 0);
  if (gW > 0) {
    parts.push(`Corte automático en ${gW.toFixed(0)} g.`);
  } else {
    parts.push('Sin peso fijo en JSON (usa tu peso/ratio activo).');
  }

  const shortDesc = `${style.split(' ')[0]} ${phases.length}f: ${peakP > 0 ? peakP.toFixed(1) + 'b' : 'Flow'}${hasDecline ? '→' + endP.toFixed(1) + 'b' : ''}${maxFlowCap > 0 ? ' · ≤' + minFlowCap.toFixed(0) + 'g/s' : ''}`.slice(0, 68);

  return {
    style,
    story: parts.join(' '),
    shortDesc,
    peakP,
    endP,
    temp,
    phaseCount: phases.length,
    gWeight: gW,
    minFlowCap: maxFlowCap > 0 ? minFlowCap : 0
  };
}

function spRenderMiniSvg(raw, height = 74) {
  const phases = Array.isArray(raw.phases) ? raw.phases.filter(p => !p.skip) : [];
  if (!phases.length) return '';
  const W = 280;
  const H = height;
  const padX = 6;
  const padY = 8;
  const maxY = 10.5;

  const ptsP = [];
  const ptsF = [];
  let prevP = 0;
  const stepX = (W - padX * 2) / Math.max(1, phases.length);

  phases.forEach((p, i) => {
    const x0 = padX + i * stepX;
    const x1 = padX + (i + 1) * stepX;
    const isFlow = String(p.type || 'PRESSURE').toUpperCase() === 'FLOW';
    const rawStart = Number(p.target?.start ?? 0);
    const end = Number(p.target?.end ?? rawStart);
    const start = (!isFlow && rawStart <= 0.01 && end > 0.05 && i > 0) ? prevP : rawStart;

    if (!isFlow) {
      const y0 = H - padY - (Math.min(maxY, Math.max(0, start)) / maxY) * (H - padY * 2);
      const y1 = H - padY - (Math.min(maxY, Math.max(0, end)) / maxY) * (H - padY * 2);
      ptsP.push(`${x0.toFixed(1)},${y0.toFixed(1)}`);
      ptsP.push(`${x1.toFixed(1)},${y1.toFixed(1)}`);
      prevP = end;
      const rest = Number(p.restriction || 0);
      if (rest > 0) {
        const yf = H - padY - (Math.min(maxY, rest) / maxY) * (H - padY * 2);
        ptsF.push(`${x0.toFixed(1)},${yf.toFixed(1)} ${x1.toFixed(1)},${yf.toFixed(1)}`);
      }
    } else {
      const yf0 = H - padY - (Math.min(maxY, Math.max(0, start)) / maxY) * (H - padY * 2);
      const yf1 = H - padY - (Math.min(maxY, Math.max(0, end)) / maxY) * (H - padY * 2);
      ptsF.push(`${x0.toFixed(1)},${yf0.toFixed(1)} ${x1.toFixed(1)},${yf1.toFixed(1)}`);
    }
  });

  const pPoly = ptsP.length ? `<polyline fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linejoin="round" points="${ptsP.join(' ')}" />` : '';
  const pArea = ptsP.length ? `<polygon fill="rgba(245,158,11,0.14)" points="${padX},${H - padY} ${ptsP.join(' ')} ${(W - padX).toFixed(1)},${H - padY}" />` : '';
  const fLine = ptsF.length ? `<polyline fill="none" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="3 2" points="${ptsF.join(' ')}" />` : '';

  const y9 = H - padY - (9 / maxY) * (H - padY * 2);
  const y3 = H - padY - (3 / maxY) * (H - padY * 2);

  return `<svg class="${height > 60 ? 'sp-card-chart' : 'sp-mini-chart'}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <line x1="${padX}" y1="${y9.toFixed(1)}" x2="${W - padX}" y2="${y9.toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="2 3" />
    <line x1="${padX}" y1="${y3.toFixed(1)}" x2="${W - padX}" y2="${y3.toFixed(1)}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="2 3" />
    ${pArea}${pPoly}${fLine}
    <text x="${W - 8}" y="${(y9 - 2).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="8">9b</text>
    <text x="${W - 8}" y="${(y3 - 2).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="8">3b</text>
  </svg>`;
}

function spDescribePhase(p, idx) {
  const isFlow = String(p.type || 'PRESSURE').toUpperCase() === 'FLOW';
  const unit = isFlow ? 'g/s' : 'bar';
  const st = Number(p.target?.start ?? 0);
  const en = Number(p.target?.end ?? st);
  const rSec = Number(p.target?.time || 0) / 1000;
  const crv = spCurveLabel(p.target?.curve);
  const tgtTxt = (Math.abs(st - en) < 0.05 || rSec <= 0)
    ? `${en.toFixed(1)} ${unit}`
    : `${st.toFixed(1)} → ${en.toFixed(1)} ${unit} (${crv}, ${rSec.toFixed(1)}s)`;

  const stops = [];
  const sc = p.stopConditions || {};
  if (sc.time > 0) stops.push(`${(sc.time / 1000).toFixed(0)}s`);
  if (sc.pressureAbove > 0) stops.push(`P ≥ ${Number(sc.pressureAbove).toFixed(1)}b`);
  if (sc.pressureBelow > 0) stops.push(`P ≤ ${Number(sc.pressureBelow).toFixed(1)}b`);
  if (sc.flowAbove > 0) stops.push(`Q ≥ ${Number(sc.flowAbove).toFixed(1)}g/s`);
  if (sc.flowBelow > 0) stops.push(`Q ≤ ${Number(sc.flowBelow).toFixed(1)}g/s`);
  if (sc.weight > 0) stops.push(`Peso ≥ ${Number(sc.weight).toFixed(0)}g`);
  if (sc.waterPumpedInPhase > 0) stops.push(`Agua ≥ ${Number(sc.waterPumpedInPhase).toFixed(0)}mL`);

  const rest = Number(p.restriction || 0);
  const restTxt = rest > 0 ? (isFlow ? ` · máx ${rest.toFixed(1)}b` : ` · tope ${rest.toFixed(1)}g/s`) : '';
  const nameTag = p.name ? ` (${escapeHtmlSafe(p.name)})` : '';
  return `<b>F${idx + 1}${nameTag}:</b> ${isFlow ? 'Caudal' : 'Presión'} ${tgtTxt}${restTxt}${stops.length ? ' → avanza si ' + stops.join(' o ') : ' → hasta fin'}`;
}

function spSerializeForEsp(entry) {
  const raw = entry.raw;
  const meta = spAnalizarPerfil(raw);
  const phases = (raw.phases || []).slice(0, 24);
  const rows = phases.map(p => {
    const tp = String(p.type || 'PRESSURE').toUpperCase() === 'FLOW' ? 1 : 0;
    const st = Number(p.target?.start ?? 0).toFixed(2);
    const en = Number(p.target?.end ?? st).toFixed(2);
    const crv = spCurveCode(p.target?.curve);
    const rMs = Math.max(0, Math.round(Number(p.target?.time || 0)));
    const rest = Number(p.restriction || 0).toFixed(2);
    const sc = p.stopConditions || {};
    const stT = Math.max(0, Math.round(Number(sc.time || 0)));
    const stPA = Number(sc.pressureAbove || 0).toFixed(2);
    const stPB = Number(sc.pressureBelow || 0).toFixed(2);
    const stFA = Number(sc.flowAbove || 0).toFixed(2);
    const stFB = Number(sc.flowBelow || 0).toFixed(2);
    const stW = Number(sc.weight || 0).toFixed(2);
    const stMl = Number(sc.waterPumpedInPhase || 0).toFixed(2);
    const sk = p.skip ? 1 : 0;
    const wt = Number(p.waterTemperature || 0).toFixed(1);
    return `${tp},${st},${en},${crv},${rMs},${rest},${stT},${stPA},${stPB},${stFA},${stFB},${stW},${stMl},${sk},${wt}`;
  }).join(';');

  const gStop = raw.globalStopConditions || {};
  const rec = raw.recipe || {};
  const params = new URLSearchParams();
  params.set('id', entry.id);
  params.set('name', String(raw.name || entry.id).slice(0, 34));
  params.set('desc', meta.shortDesc);
  params.set('temp', Number(raw.waterTemperature || 93).toFixed(1));
  params.set('applyTemp', sprofilerState.applyTemp ? '1' : '0');
  params.set('gTime', String(Math.max(0, Math.round(Number(gStop.time || 0)))));
  params.set('gWeight', Number(gStop.weight || 0).toFixed(1));
  params.set('gWater', Number(gStop.waterPumped || 0).toFixed(1));
  params.set('useFallbackW', sprofilerState.useFallbackWeight ? '1' : '0');
  params.set('rIn', Number(rec.coffeeIn || 0).toFixed(1));
  params.set('rOut', Number(rec.coffeeOut || 0).toFixed(1));
  params.set('rRatio', Number(rec.ratio || 0).toFixed(2));
  params.set('phases', rows);
  return params;
}

function spSaveLocal(skipCloudSync = false) {
  try {
    localStorage.setItem(SPROFILER_STORAGE_KEY, JSON.stringify({
      activeId: sprofilerState.activeId,
      profiles: sprofilerState.profiles
    }));
    localStorage.setItem(SPROFILER_PREFS_KEY, JSON.stringify({
      applyTemp: sprofilerState.applyTemp,
      useFallbackWeight: sprofilerState.useFallbackWeight
    }));
    if (!skipCloudSync && typeof programarSyncEcosistema === 'function') {
      programarSyncEcosistema('sprofilerProfiles');
    }
  } catch (e) { }
}

function spLoadLocal() {
  try {
    const prefs = JSON.parse(localStorage.getItem(SPROFILER_PREFS_KEY) || 'null');
    if (prefs) {
      sprofilerState.applyTemp = prefs.applyTemp !== false;
      sprofilerState.useFallbackWeight = prefs.useFallbackWeight !== false;
    }
  } catch (e) { }

  try {
    const saved = JSON.parse(localStorage.getItem(SPROFILER_STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.profiles) && saved.profiles.length > 0) {
      sprofilerState.profiles = saved.profiles;
      sprofilerState.activeId = saved.activeId || saved.profiles[0].id;
      return;
    }
  } catch (e) { }

  // Precargar Leva 9 v0.9 por defecto
  sprofilerState.profiles = [{
    id: 'leva_9_v09',
    raw: DEFAULT_LEVA9_JSON,
    addedAt: Date.now()
  }];
  sprofilerState.activeId = 'leva_9_v09';
  spSaveLocal(true);
}

function spGetActiveEntry() {
  return sprofilerState.profiles.find(p => p.id === sprofilerState.activeId) || sprofilerState.profiles[0] || null;
}

function actualizarTarjetaQuickSprofiler() {
  const box = document.getElementById('quickSprofilerBox');
  if (!box) return;
  const entry = spGetActiveEntry();
  const live = sprofilerState.espLive;
  const nameEl = document.getElementById('spQuickName');
  const pillsEl = document.getElementById('spQuickPills');
  const descEl = document.getElementById('spQuickDesc');
  const chartHost = document.getElementById('spQuickChartHost');

  const displayName = (live.spName && live.spId === sprofilerState.activeId)
    ? live.spName
    : (entry?.raw?.name || live.spName || 'Sin perfil');
  const meta = entry ? spAnalizarPerfil(entry.raw) : null;
  const tempTxt = meta ? `${meta.temp.toFixed(0)}°C` : `${Number(live.spTemp || 93).toFixed(0)}°C`;
  const phaseTxt = (live.spPh > 0 && live.spTot > 0)
    ? `Fase ${live.spPh}/${live.spTot}`
    : `${meta ? meta.phaseCount : (live.spTot || 0)} fases`;
  const wVal = Number(live.spTargetW || (meta ? meta.gWeight : 0) || 0);
  const wTxt = wVal > 0.5 ? `Corte ${wVal.toFixed(0)}g` : (sprofilerState.useFallbackWeight ? 'Corte BBW' : 'Corte manual');

  if (nameEl) nameEl.textContent = displayName;
  if (pillsEl) {
    pillsEl.innerHTML = `<span class="sp-pill is-phase">${phaseTxt}</span>` +
      `<span class="sp-pill is-temp">🌡️ ${tempTxt}</span>` +
      `<span class="sp-pill is-weight">⚖️ ${wTxt}</span>`;
  }
  if (descEl) {
    descEl.textContent = meta ? meta.story : (live.spDesc || 'Selecciona un perfil .json desde la biblioteca.');
  }
  if (chartHost) {
    chartHost.innerHTML = entry ? spRenderMiniSvg(entry.raw, 54) : '';
  }
}

function spRenderBiblioteca() {
  const listEl = document.getElementById('spProfileList');
  if (!listEl) return;

  const chkTemp = document.getElementById('spOptApplyTemp');
  const chkW = document.getElementById('spOptFallbackWeight');
  if (chkTemp) chkTemp.checked = sprofilerState.applyTemp;
  if (chkW) chkW.checked = sprofilerState.useFallbackWeight;

  if (!sprofilerState.profiles.length) {
    listEl.innerHTML = `<div style="color:var(--muted); font-size:12px;">No hay perfiles cargados. Sube un archivo .json de sprofiler.io.</div>`;
    return;
  }

  listEl.innerHTML = sprofilerState.profiles.map(entry => {
    const raw = entry.raw;
    const meta = spAnalizarPerfil(raw);
    const isAct = (entry.id === sprofilerState.activeId);
    const phases = Array.isArray(raw.phases) ? raw.phases.filter(p => !p.skip) : [];
    const phasesHtml = phases.map((p, i) => `<li>${spDescribePhase(p, i)}</li>`).join('');
    const wPill = meta.gWeight > 0 ? `Corte ${meta.gWeight.toFixed(0)}g` : (sprofilerState.useFallbackWeight ? 'Corte BBW/Ratio' : 'Corte manual');

    return `<div class="sp-card ${isAct ? 'is-active' : ''}">
      <div class="sp-card-top">
        <div>
          <div class="sp-card-name">${escapeHtmlSafe(raw.name || entry.id)}</div>
          <div class="sp-quick-pills" style="margin-top:4px;">
            <span class="sp-pill is-phase">${meta.phaseCount} fases</span>
            <span class="sp-pill is-temp">🌡️ ${meta.temp.toFixed(0)}°C</span>
            <span class="sp-pill is-weight">⚖️ ${wPill}</span>
          </div>
        </div>
        ${isAct ? '<span class="sp-active-badge">● ACTIVO</span>' : ''}
      </div>
      ${spRenderMiniSvg(raw, 78)}
      <div class="sp-card-story">${escapeHtmlSafe(meta.story)}</div>
      <details class="sp-phases-details">
        <summary>Ver detalle de las ${phases.length} fases</summary>
        <ol class="sp-phase-ol">${phasesHtml}</ol>
      </details>
      <div class="sp-card-actions">
        <button type="button" class="btn" style="flex:1; background:${isAct ? 'rgba(167,139,250,0.22)' : '#1e293b'}; color:#ddd6fe; border-color:rgba(167,139,250,0.5);"
          onclick="activarPerfilSprofiler('${escapeHtmlSafe(entry.id)}')">
          ${isAct ? '🔄 Re-enviar a Cafetera' : '✅ Seleccionar y Activar'}
        </button>
        ${sprofilerState.profiles.length > 1 ? `<button type="button" class="btn" style="background:rgba(239,68,68,0.12); color:#fca5a5; border-color:rgba(239,68,68,0.35);"
          onclick="eliminarPerfilSprofiler('${escapeHtmlSafe(entry.id)}')" title="Eliminar perfil">🗑</button>` : ''}
      </div>
    </div>`;
  }).join('');
}

async function enviarPerfilSprofilerAlEsp(entry, activate = true) {
  const body = spSerializeForEsp(entry);
  body.set('activate', activate ? '1' : '0');
  const res = await fetch('http://192.168.1.189/sprofiler/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: body.toString()
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function activarPerfilSprofiler(id) {
  const entry = sprofilerState.profiles.find(p => p.id === id);
  if (!entry) return;
  sprofilerState.activeId = entry.id;
  spSaveLocal();
  spRenderBiblioteca();
  actualizarTarjetaQuickSprofiler();

  try {
    if (typeof lockExtModeUntil !== 'undefined') lockExtModeUntil = Date.now() + 3500;
    if (typeof pendingExtModeVal !== 'undefined') pendingExtModeVal = 2;
    if (entry.espOnly) {
      const selRes = await fetch(`http://192.168.1.189/sprofiler/select?id=${encodeURIComponent(entry.id)}&setMode=1&applyTemp=${sprofilerState.applyTemp ? 1 : 0}`);
      if (!selRes.ok) throw new Error('HTTP ' + selRes.status);
    } else {
      await enviarPerfilSprofilerAlEsp(entry, true);
      await fetch(`http://192.168.1.189/setSettings?extMode=2`).catch(() => { });
    }
    if (typeof aplicarEstadoModoVisual === 'function') aplicarEstadoModoVisual(2);
    if (typeof pedirDatos === 'function') pedirDatos();
    mostrarToast(`Perfil "${entry.raw.name}" activo en cafetera ✔`, '#a78bfa', 2800);
  } catch (e) {
    mostrarToast(`Guardado local, pero sin conexión con cafetera (.189)`, '#f59e0b', 3000);
  }
}

async function eliminarPerfilSprofiler(id) {
  if (sprofilerState.profiles.length <= 1) {
    mostrarToast('Debes mantener al menos 1 perfil en la biblioteca', '#f59e0b', 2400);
    return;
  }
  sprofilerState.profiles = sprofilerState.profiles.filter(p => p.id !== id);
  if (sprofilerState.activeId === id) {
    sprofilerState.activeId = sprofilerState.profiles[0].id;
  }
  spSaveLocal();
  spRenderBiblioteca();
  actualizarTarjetaQuickSprofiler();

  fetch(`http://192.168.1.189/sprofiler/delete?id=${encodeURIComponent(id)}`, { method: 'POST' })
    .then(() => { if (typeof pedirDatos === 'function') pedirDatos(); })
    .catch(() => { });
  mostrarToast('Perfil eliminado', '#94a3b8', 1800);
}

function spNormalizarCurvaStr(curve) {
  const c = String(curve || 'INSTANT').toUpperCase().replace(/-/g, '_');
  if (c === 'LINEAR') return 'LINEAR';
  if (c === 'EASE_IN') return 'EASE_IN';
  if (c === 'EASE_OUT') return 'EASE_OUT';
  if (c === 'EASE_IN_OUT') return 'EASE_IN_OUT';
  return 'INSTANT';
}

function spNormalizarJson(parsed, fileName = '') {
  if (!parsed || !Array.isArray(parsed.phases) || parsed.phases.length === 0) return null;

  // Detectar formato GaggiMate Pro (type: "pro" / phases[].pump / phases[].targets)
  const isGaggiMatePro = (String(parsed.type || '').toLowerCase() === 'pro') ||
    parsed.phases.some(p => p && typeof p.pump === 'object' && !p.target);

  if (!isGaggiMatePro) {
    const out = { ...parsed };
    delete out.image;
    if (!out.name) out.name = out.label || fileName.replace(/\.json$/i, '') || 'Perfil Sprofiler';
    return out;
  }

  let prevEndP = 0;
  let prevEndF = 0;
  let globalWeight = 0;

  const normPhases = parsed.phases.map((p, idx) => {
    const pump = p.pump || {};
    const isFlow = String(pump.target || 'pressure').toLowerCase() === 'flow';
    const endVal = isFlow ? Number(pump.flow || 0) : Number(pump.pressure || 0);
    const restriction = isFlow ? Number(pump.pressure || 0) : Number(pump.flow || 0);

    const tr = p.transition || {};
    const trCurve = spNormalizarCurvaStr(tr.type || 'instant');
    const trMs = Math.max(0, Math.round(Number(tr.duration || 0) * 1000));
    const startVal = (trCurve === 'INSTANT' || trMs <= 0)
      ? endVal
      : (isFlow ? prevEndF : prevEndP);

    if (!isFlow) prevEndP = endVal;
    else prevEndF = endVal;

    const sc = {
      time: Math.max(0, Math.round(Number(p.duration || 0) * 1000)),
      pressureAbove: 0,
      pressureBelow: 0,
      flowAbove: 0,
      flowBelow: 0,
      weight: 0,
      waterPumpedInPhase: 0
    };

    const targets = Array.isArray(p.targets) ? p.targets : [];
    targets.forEach(t => {
      if (!t || !t.type) return;
      const tType = String(t.type).toLowerCase();
      const op = String(t.operator || 'gte').toLowerCase();
      const val = Number(t.value || 0);
      if (val <= 0) return;

      if (tType === 'pressure') {
        if (op === 'lte' || op === 'lt') sc.pressureBelow = val;
        else sc.pressureAbove = val;
      } else if (tType === 'flow') {
        if (op === 'lte' || op === 'lt') sc.flowBelow = val;
        else sc.flowAbove = val;
      } else if (tType === 'volumetric' || tType === 'weight') {
        sc.weight = val;
        if (idx === parsed.phases.length - 1 && val > 0) globalWeight = val;
      } else if (tType === 'pumped') {
        sc.waterPumpedInPhase = val;
      }
    });

    return {
      name: String(p.name || ''),
      type: isFlow ? 'FLOW' : 'PRESSURE',
      target: {
        start: startVal,
        end: endVal,
        curve: trCurve,
        time: trMs
      },
      restriction,
      stopConditions: sc,
      skip: Boolean(p.skip),
      waterTemperature: Number(p.temperature || 0)
    };
  });

  return {
    name: String(parsed.label || parsed.name || fileName.replace(/\.json$/i, '') || 'Perfil Pro'),
    description: String(parsed.description || ''),
    phases: normPhases,
    globalStopConditions: {
      time: 0,
      weight: globalWeight,
      waterPumped: 0
    },
    waterTemperature: Number(parsed.temperature || parsed.waterTemperature || 93),
    recipe: {
      coffeeIn: 0,
      coffeeOut: globalWeight,
      ratio: 0
    }
  };
}

function spValidarYAgregarJson(jsonText, fileName = '') {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    mostrarToast('❌ El archivo no es un JSON válido', '#ef4444', 3200);
    return;
  }
  const normalized = spNormalizarJson(parsed, fileName);
  if (!normalized || !Array.isArray(normalized.phases) || normalized.phases.length === 0) {
    mostrarToast('❌ El JSON no contiene fases válidas (sprofiler.io / GaggiMate Pro)', '#ef4444', 3400);
    return;
  }
  const id = spMakeId(normalized.name);
  const existingIdx = sprofilerState.profiles.findIndex(p => p.id === id);
  const entry = { id, raw: normalized, addedAt: Date.now() };
  if (existingIdx >= 0) {
    sprofilerState.profiles[existingIdx] = entry;
  } else {
    sprofilerState.profiles.unshift(entry);
  }
  sprofilerState.activeId = id;
  spSaveLocal();
  spRenderBiblioteca();
  actualizarTarjetaQuickSprofiler();
  activarPerfilSprofiler(id);
}

function manejarArchivoSprofiler(fileList) {
  if (!fileList || !fileList.length) return;
  const file = fileList[0];
  const reader = new FileReader();
  reader.onload = (ev) => {
    spValidarYAgregarJson(String(ev.target?.result || ''), file.name);
  };
  reader.readAsText(file);
}

function actualizarOpcionesSprofiler() {
  const chkTemp = document.getElementById('spOptApplyTemp');
  const chkW = document.getElementById('spOptFallbackWeight');
  if (chkTemp) sprofilerState.applyTemp = chkTemp.checked;
  if (chkW) sprofilerState.useFallbackWeight = chkW.checked;
  spSaveLocal();
  spRenderBiblioteca();
  actualizarTarjetaQuickSprofiler();

  const active = spGetActiveEntry();
  if (active) {
    enviarPerfilSprofilerAlEsp(active, true)
      .then(() => { if (typeof pedirDatos === 'function') pedirDatos(); })
      .catch(() => { });
  }
}

function abrirBibliotecaSprofiler() {
  const dlg = document.getElementById('sprofilerDialog');
  if (!dlg) return;
  spRenderBiblioteca();
  if (!dlg.open) dlg.showModal();
  sincronizarCatalogoSprofilerDesdeEsp();
}

function cerrarBibliotecaSprofiler() {
  const dlg = document.getElementById('sprofilerDialog');
  if (dlg && dlg.open) dlg.close();
}

function spConstruirEntryDesdeEspMeta(meta) {
  const ptsRaw = String(meta.pts || '').split(';').filter(Boolean);
  const phases = ptsRaw.map((pair, idx) => {
    const [pStr, fStr] = pair.split(',');
    const pVal = Number(pStr || 0);
    const fVal = Number(fStr || 0);
    const prevP = idx > 0 ? Number((ptsRaw[idx - 1].split(',')[0]) || pVal) : pVal;
    return {
      name: `F${idx + 1}`,
      type: 'PRESSURE',
      target: { start: prevP, end: pVal, curve: 'LINEAR', time: 2000 },
      restriction: fVal > 0 ? fVal : 0,
      stopConditions: { time: 0, pressureAbove: 0, pressureBelow: 0, flowAbove: 0, flowBelow: 0, weight: 0, waterPumpedInPhase: 0 },
      skip: false,
      waterTemperature: 0
    };
  });
  return {
    id: String(meta.id),
    espOnly: true,
    addedAt: Date.now(),
    raw: {
      name: String(meta.name || meta.id),
      description: String(meta.desc || 'Perfil sincronizado desde ESP-RESSO (.189)'),
      phases,
      globalStopConditions: { time: 0, weight: Number(meta.gWeight || 0), waterPumped: 0 },
      waterTemperature: Number(meta.temp || 93),
      recipe: { coffeeIn: 0, coffeeOut: Number(meta.gWeight || 0), ratio: 0 }
    }
  };
}

function sincronizarCatalogoSprofilerDesdeEsp() {
  fetch('http://192.168.1.189/sprofiler/list')
    .then(r => r.json())
    .then(data => {
      if (!data || data.ok !== 1) return;
      let changed = false;
      if (Array.isArray(data.profiles)) {
        data.profiles.forEach((meta) => {
          if (!meta || !meta.id) return;
          if (!sprofilerState.profiles.some(p => p.id === meta.id)) {
            sprofilerState.profiles.push(spConstruirEntryDesdeEspMeta(meta));
            changed = true;
          }
        });
      }
      if (data.activeId && sprofilerState.profiles.some(p => p.id === data.activeId) && sprofilerState.activeId !== data.activeId) {
        sprofilerState.activeId = data.activeId;
        changed = true;
      }
      if (changed) spSaveLocal(true);
      actualizarTarjetaQuickSprofiler();
      const dlg = document.getElementById('sprofilerDialog');
      if (dlg && dlg.open) spRenderBiblioteca();
    })
    .catch(() => { });
}

function actualizarTelemetriaSprofiler(d) {
  if (!d) return;
  const live = sprofilerState.espLive;
  if (d.spId !== undefined) live.spId = String(d.spId || '');
  if (d.spName !== undefined) live.spName = String(d.spName || '');
  if (d.spDesc !== undefined) live.spDesc = String(d.spDesc || '');
  if (d.spPh !== undefined) live.spPh = Number(d.spPh || 0);
  if (d.spTot !== undefined) live.spTot = Number(d.spTot || 0);
  if (d.spTemp !== undefined) live.spTemp = Number(d.spTemp || 93);
  if (d.spApplyT !== undefined) live.spApplyT = Number(d.spApplyT || 0);
  if (d.spTargetW !== undefined) live.spTargetW = Number(d.spTargetW || 0);
  if (d.spWater !== undefined) live.spWater = Number(d.spWater || 0);
  if (d.spCnt !== undefined) live.spCnt = Number(d.spCnt || 0);

  if (live.spId && live.spId !== sprofilerState.activeId && sprofilerState.profiles.some(p => p.id === live.spId)) {
    sprofilerState.activeId = live.spId;
    spSaveLocal(true);
  }
  actualizarTarjetaQuickSprofiler();
}

document.addEventListener('DOMContentLoaded', () => {
  spLoadLocal();
  actualizarTarjetaQuickSprofiler();

  const dropZone = document.getElementById('spDropZone');
  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('is-drag');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-drag'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('is-drag');
      if (e.dataTransfer?.files?.length) manejarArchivoSprofiler(e.dataTransfer.files);
    });
  }
});
