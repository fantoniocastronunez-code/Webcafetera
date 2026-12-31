// ==========================================
// HUB INTELIGENTE BALANZA IKAPE (192.168.1.190): AUTO-DOSIS, BÓVEDA NVS Y ESTACIÓN POUR-OVER
// ==========================================
if (!('switch' in HTMLInputElement.prototype)) {
  import('https://esm.sh/input-switch-polyfill').catch(() => { });
}
if (typeof Temporal === 'undefined') {
  import('https://esm.sh/temporal-polyfill')
    .then((m) => { globalThis.Temporal = m.Temporal; if (vaultBeansCache.length) renderizarTarjetasBoveda(); })
    .catch(() => { });
}

let pesoGranosActual = 0;
let ikapeFlowActual = 0;
let ikapeBleOnline = false;
let ikapeOnline = false;
let ikapePollSeq = 0;
let lastIkapeDoseSeq = null;
let targetDoseIkape = 19.0;
let dosisManualIkape = 16;
let lockIkapeSwitchesUntil = 0;
let lockManualDoseUntil = 0;

let vaultBeansCache = JSON.parse(localStorage.getItem('ikape_beans_vault_cache') || '[]');
let vaultActiveBeanId = parseInt(localStorage.getItem('ikape_active_bean_id') || '0', 10) || 0;
let vaultMaxBeans = parseInt(localStorage.getItem('ikape_vault_max_beans') || '48', 10) || 48;
let pastBeansArchive = JSON.parse(localStorage.getItem('ikape_past_beans_archive') || '[]');
if (!Array.isArray(pastBeansArchive)) pastBeansArchive = [];
let beanRealCupsMap = JSON.parse(localStorage.getItem('ikape_bean_real_cups') || '{}');
if (!beanRealCupsMap || typeof beanRealCupsMap !== 'object' || Array.isArray(beanRealCupsMap)) beanRealCupsMap = {};
let beanBrewTypesMap = JSON.parse(localStorage.getItem('ikape_bean_brew_types') || '{}');
if (!beanBrewTypesMap || typeof beanBrewTypesMap !== 'object' || Array.isArray(beanBrewTypesMap)) beanBrewTypesMap = {};
let beanExtMetaMap = JSON.parse(localStorage.getItem('ikape_bean_ext_meta') || '{}');
if (!beanExtMetaMap || typeof beanExtMetaMap !== 'object' || Array.isArray(beanExtMetaMap)) beanExtMetaMap = {};

function normalizarMetaExtendidaGrano(raw) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const scaRaw = String(r.scaScore ?? '').replace(',', '.').trim();
  const scaNum = scaRaw === '' ? null : Number(scaRaw);
  const priceRaw = String(r.bagPrice ?? '').replace(',', '.').trim();
  const priceNum = priceRaw === '' ? null : Number(priceRaw);
  return {
    origin: String(r.origin || '').trim(),
    variety: String(r.variety || '').trim(),
    altitude: String(r.altitude || '').trim(),
    roastLevel: String(r.roastLevel || '').trim(),
    scaScore: (scaNum !== null && Number.isFinite(scaNum) && scaNum > 0 && scaNum <= 100) ? Number(scaNum.toFixed(2)) : null,
    bagPrice: (priceNum !== null && Number.isFinite(priceNum) && priceNum > 0) ? Number(priceNum.toFixed(2)) : null,
    notes: String(r.notes || '').trim()
  };
}

function formatearPrecioCoffee(val, allowDecimalsSmall = true) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 100) {
    return '$' + Math.round(n).toLocaleString('es-CL');
  }
  if (!allowDecimalsSmall) {
    return '$' + Math.round(n).toLocaleString('es-CL');
  }
  return '$' + n.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function obtenerMetaExtendidaGrano(beanOrName, doseHint = 0, initGramsHint = 0) {
  const isObj = beanOrName && typeof beanOrName === 'object';
  const beanObj = isObj ? beanOrName : null;
  const beanName = String(isObj ? (beanObj.name || '') : (beanOrName || '')).trim();
  const nameKey = beanName ? `name_${beanName.toLowerCase()}` : '';
  const idKey = beanObj ? claveGranoTazas(beanObj) : '';
  const storedById = (idKey && beanExtMetaMap[idKey]) ? beanExtMetaMap[idKey] : {};
  const storedByName = (nameKey && beanExtMetaMap[nameKey]) ? beanExtMetaMap[nameKey] : {};
  const merged = {
    ...storedByName,
    ...storedById,
    ...(beanObj && beanObj.extMeta && typeof beanObj.extMeta === 'object' ? beanObj.extMeta : {})
  };
  ['origin', 'variety', 'altitude', 'roastLevel', 'scaScore', 'bagPrice', 'notes'].forEach((k) => {
    if (beanObj && beanObj[k] !== undefined && beanObj[k] !== null && String(beanObj[k]).trim() !== '') {
      merged[k] = beanObj[k];
    }
  });
  const norm = normalizarMetaExtendidaGrano(merged);
  const initG = Math.max(0, Number(initGramsHint || (beanObj && beanObj.initGrams) || merged.initGrams || 0));
  const dose = Math.max(0, Number(doseHint || (beanObj && beanObj.doseGrams) || 0));
  const pricePerGram = (norm.bagPrice && initG > 0) ? (norm.bagPrice / initG) : null;
  const cupCost = (pricePerGram !== null && dose > 0) ? (pricePerGram * dose) : null;
  return {
    ...norm,
    initGrams: initG > 0 ? initG : null,
    pricePerGram,
    cupCost
  };
}

function guardarMetaExtendidaGrano(b, extRaw) {
  const norm = normalizarMetaExtendidaGrano(extRaw);
  const payload = {
    ...norm,
    initGrams: Number((b && b.initGrams) || 0) || undefined
  };
  const idKey = claveGranoTazas(b);
  if (idKey) beanExtMetaMap[idKey] = payload;
  const nm = String((b && b.name) || '').trim().toLowerCase();
  if (nm) beanExtMetaMap[`name_${nm}`] = payload;
  localStorage.setItem('ikape_bean_ext_meta', JSON.stringify(beanExtMetaMap));
  if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('beanExtMeta');
  return norm;
}

function actualizarHintValorBolsa() {
  const hintEl = document.getElementById('bfPricePerGramHint');
  if (!hintEl) return;
  const price = parseFloat(String(document.getElementById('bfBagPrice')?.value || '').replace(',', '.')) || 0;
  const initG = parseFloat(String(document.getElementById('bfInitG')?.value || '250').replace(',', '.')) || 250;
  const isFilter = (document.getElementById('bfBrewType')?.value === 'filter');
  const dose = isFilter
    ? (parseFloat(String(document.getElementById('poDoseInp')?.value || '15').replace(',', '.')) || 15)
    : (parseFloat(String(document.getElementById('bfDose')?.value || '18.5').replace(',', '.')) || 18.5);
  if (price <= 0 || initG <= 0) {
    hintEl.textContent = 'Valor/g: -- · Costo taza: --';
    return;
  }
  const ppg = price / initG;
  const cup = ppg * dose;
  hintEl.innerHTML = `Valor/g: <b style="color:#fbbf24;">${formatearPrecioCoffee(ppg)}/g</b> · Taza (${dose.toFixed(1)}g): <b style="color:#6ee7b7;">${formatearPrecioCoffee(cup)}</b>`;
}

function buscarGranoPorNombreOId(beanName, idHint = null) {
  const all = [
    ...(Array.isArray(vaultBeansCache) ? vaultBeansCache : []),
    ...(Array.isArray(pastBeansArchive) ? pastBeansArchive : [])
  ];
  if (idHint !== null && idHint !== undefined && Number(idHint) >= 0) {
    const byId = all.find((b) => Number(b.id) === Number(idHint));
    if (byId) return byId;
  }
  const clean = String(beanName || '').trim().toLowerCase();
  if (clean) {
    const byName = all.find((b) => String(b.name || '').trim().toLowerCase() === clean);
    if (byName) return byName;
  }
  return null;
}

const CSV_BEAN_HEADERS = [
  'Grano', 'Tostador', 'Uso', 'Origen', 'Varietal', 'Altura_msnm', 'Proceso',
  'Nivel_Tueste', 'Fecha_Tueste', 'Dias_Post_Tueste', 'Puntaje_SCA', 'Notas_Cata',
  'Bolsa_g', 'Stock_Restante_g', 'Valor_Bolsa', 'Valor_Por_Gramo', 'Costo_Extraccion'
];

function resolverContextoGranoCsv({ beanName = '', beanObj = null, meta = null, dose = 0 } = {}) {
  const snap = (meta && meta.beanExt && typeof meta.beanExt === 'object') ? meta.beanExt : null;
  const resolvedName = String(beanName || (meta && meta.bean) || (beanObj && beanObj.name) || (snap && snap.name) || '').trim();
  const matched = beanObj || buscarGranoPorNombreOId(resolvedName, meta && meta.beanId);
  const base = matched || (snap ? { name: resolvedName, ...snap } : (resolvedName ? { name: resolvedName } : null));
  const tipoInfo = base ? parsearProcesoYTipoGrano(base) : { isFilter: false, brewType: 'espresso', process: '' };
  const initG = Number((matched && matched.initGrams) || (snap && snap.initGrams) || 0);
  const ext = obtenerMetaExtendidaGrano(base ? { ...base, ...(snap || {}) } : resolvedName, dose, initG);
  const roastDate = String((matched && matched.roastDate) || (snap && snap.roastDate) || '').trim();
  const fresh = calcularFrescuraPostTueste(roastDate);
  const remG = (matched && matched.remGrams !== undefined && matched.remGrams !== null)
    ? Number(matched.remGrams)
    : ((snap && snap.remGrams !== undefined && snap.remGrams !== null) ? Number(snap.remGrams) : null);

  return {
    name: resolvedName,
    roaster: String((matched && matched.roaster) || (snap && snap.roaster) || '').trim(),
    brewTypeLabel: base ? (tipoInfo.isFilter ? 'Filtrados' : 'Espresso') : '',
    origin: ext.origin || '',
    variety: ext.variety || '',
    altitude: ext.altitude || '',
    process: base ? (tipoInfo.process || '') : '',
    roastLevel: ext.roastLevel || '',
    roastDate,
    freshDays: fresh.days !== null ? String(fresh.days) : '',
    scaScore: ext.scaScore !== null ? String(ext.scaScore) : '',
    notes: ext.notes || '',
    initGrams: ext.initGrams !== null ? String(Math.round(ext.initGrams)) : '',
    remGrams: remG !== null && Number.isFinite(remG) ? remG.toFixed(1) : '',
    bagPrice: ext.bagPrice !== null ? String(ext.bagPrice) : '',
    pricePerGram: ext.pricePerGram !== null ? ext.pricePerGram.toFixed(2) : '',
    cupCost: ext.cupCost !== null ? ext.cupCost.toFixed(2) : ''
  };
}

function construirValoresGranoCsv(ctx) {
  const c = ctx || {};
  return [
    c.name || '',
    c.roaster || '',
    c.brewTypeLabel || '',
    c.origin || '',
    c.variety || '',
    c.altitude || '',
    c.process || '',
    c.roastLevel || '',
    c.roastDate || '',
    c.freshDays || '',
    c.scaScore || '',
    c.notes || '',
    c.initGrams || '',
    c.remGrams || '',
    c.bagPrice || '',
    c.pricePerGram || '',
    c.cupCost || ''
  ];
}

function parsearProcesoYTipoGrano(b) {
  const rawProc = String((b && b.process) || 'Lavado').trim();
  const hasPrefix = rawProc.startsWith('F|');
  const cleanProc = hasPrefix ? (rawProc.slice(2).trim() || 'Lavado') : (rawProc || 'Lavado');
  const key = claveGranoTazas(b);
  const localType = key ? beanBrewTypesMap[key] : null;
  const isFilter = hasPrefix || (b && b.brewType === 'filter') || localType === 'filter';
  return {
    isFilter,
    brewType: isFilter ? 'filter' : 'espresso',
    process: cleanProc
  };
}

function guardarTipoGranoLocal(b, isFilter) {
  const key = claveGranoTazas(b);
  if (!key) return;
  beanBrewTypesMap[key] = isFilter ? 'filter' : 'espresso';
  localStorage.setItem('ikape_bean_brew_types', JSON.stringify(beanBrewTypesMap));
}

function actualizarTipoGranoFormulario() {
  const typeSel = document.getElementById('bfBrewType');
  const espSec = document.getElementById('bfEspressoSection');
  const fltHint = document.getElementById('bfFilterHint');
  if (!typeSel || !espSec) return;
  const isFilter = (typeSel.value === 'filter');
  espSec.hidden = isFilter;
  if (fltHint) fltHint.hidden = !isFilter;
  espSec.querySelectorAll('input').forEach((inp) => {
    inp.required = !isFilter;
    inp.disabled = isFilter;
  });
  actualizarHintValorBolsa();
}

function claveGranoTazas(b) {
  if (!b) return '';
  if (b.id !== undefined && b.id !== null && Number(b.id) >= 0) return `id_${b.id}_${String(b.name || '').trim().toLowerCase()}`;
  return `name_${String(b.name || '').trim().toLowerCase()}`;
}

function registrarExtraccionRealGrano(beanNameHint, targetTotalOverride = null) {
  const activeBean = vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId));
  const targetBean = activeBean || (beanNameHint ? { name: beanNameHint } : null);
  if (!targetBean || !targetBean.name) return;
  const key = claveGranoTazas(targetBean);
  if (!key) return;
  const prevLocal = Number(beanRealCupsMap[key]) || 0;
  const baseCups = Math.max(prevLocal, Number(activeBean && activeBean.cups !== undefined ? activeBean.cups : 0) || 0);
  beanRealCupsMap[key] = (targetTotalOverride !== null && Number.isFinite(Number(targetTotalOverride)))
    ? Math.max(baseCups, Math.round(Number(targetTotalOverride)))
    : (baseCups + 1);
  localStorage.setItem('ikape_bean_real_cups', JSON.stringify(beanRealCupsMap));
  if (activeBean && activeBean.cups !== undefined) {
    activeBean.cups = Math.max(Number(activeBean.cups || 0), beanRealCupsMap[key]);
  }
  renderizarTarjetasBoveda();
  if (typeof actualizarResumenGranoActivoDashboard === 'function') actualizarResumenGranoActivoDashboard();
}

function obtenerInfoTazasCafe(b) {
  const fwCups = (b && b.cups !== undefined && b.cups !== null && !Number.isNaN(Number(b.cups)))
    ? Math.max(0, Math.round(Number(b.cups)))
    : null;
  const key = claveGranoTazas(b);
  const localCups = key ? Math.max(0, Math.round(Number(beanRealCupsMap[key] || 0))) : 0;
  const c = (fwCups !== null && (fwCups > 0 || (typeof ikapeOnline !== 'undefined' && ikapeOnline)))
    ? fwCups
    : localCups;
  return {
    cups: c,
    label: `${c} ${c === 1 ? 'extracción' : 'extracciones'}`
  };
}

function escapeHtmlSafe(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function calcularFrescuraPostTueste(roastIso) {
  if (!roastIso || !/^\d{4}-\d{2}-\d{2}$/.test(roastIso)) {
    return { label: 'Sin fecha tueste', cls: '', days: null };
  }
  let days = null;
  if (typeof Temporal !== 'undefined' && Temporal.PlainDate) {
    try {
      const roastPlain = Temporal.PlainDate.from(roastIso);
      const todayPlain = Temporal.Now.plainDateISO();
      days = todayPlain.since(roastPlain, { largestUnit: 'days' }).days;
    } catch {
      days = null;
    }
  }
  if (days === null) {
    const [y, m, d] = roastIso.split('-').map(Number);
    const now = new Date();
    const utcRoast = Date.UTC(y, m - 1, d);
    const utcToday = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    days = Math.round((utcToday - utcRoast) / 86400000);
  }
  if (days < 0) return { label: `Tueste futuro`, cls: 'fresh-degas', days };
  if (days < 5) return { label: `🫧 Desgasificando · Día ${days}`, cls: 'fresh-degas', days };
  if (days <= 35) return { label: `✨ Óptimo · Día ${days}`, cls: 'fresh-opt', days };
  if (days <= 60) return { label: `⏳ Madurando · Día ${days}`, cls: 'fresh-aging', days };
  return { label: `📉 Día ${days}`, cls: 'fresh-old', days };
}

function mostrarToastIkape(msg, color) {
  mostrarToast(msg, color, 2600);
}

function calcularConsejoDegassing(ageDays, activeBean) {
  if (ageDays === null || ageDays === undefined || Number.isNaN(Number(ageDays)) || ageDays < 0) return null;
  const d = Number(ageDays);
  const basePre = Number((activeBean && activeBean.preSec) ?? (typeof lastStatusData !== 'undefined' && lastStatusData?.pre) ?? 3);
  const basePausa = Number((activeBean && activeBean.pauseSec) ?? (typeof lastStatusData !== 'undefined' && lastStatusData?.pausa) ?? 3);
  const baseGrind = Number((activeBean && activeBean.grindDf54) ?? (typeof lastStatusData !== 'undefined' && lastStatusData?.grind) ?? 2.5);
  const baseRatio = Number((activeBean && activeBean.targetRatio) ?? (typeof lastStatusData !== 'undefined' && lastStatusData?.tRatio) ?? 2.0);
  if (d < 6) {
    return {
      cls: 'is-degas',
      title: `🫧 Café muy fresco (Día ${d}) — Alto CO₂`,
      text: `Sugerencia: Pre-inf ${Math.min(12, basePre + 2)}s y Bloom ${Math.min(12, basePausa + 2)}s para purgar gas y evitar canalización.`,
      patch: { pre: Math.min(12, basePre + 2), pausa: Math.min(12, basePausa + 2) }
    };
  }
  if (d <= 21) {
    return {
      cls: 'is-opt',
      title: `✨ Ventana óptima de extracción (Día ${d})`,
      text: 'Desgasificación ideal para tu receta actual. Mantén los parámetros base.',
      patch: null
    };
  }
  if (d <= 45) {
    const nextG = Math.max(0.0, Number((baseGrind - 0.1).toFixed(1)));
    return {
      cls: 'is-mature',
      title: `⏳ Café maduro (Día ${d}) — Pierde resistencia`,
      text: `Sugerencia: Afinar molienda DF54 a ${nextG.toFixed(1).replace('.', ',')} (-0,1) para sostener cuerpo.`,
      patch: { grind: nextG }
    };
  }
  const nextG = Math.max(0.0, Number((baseGrind - 0.2).toFixed(1)));
  const nextR = Math.max(1.5, Number((baseRatio - 0.1).toFixed(1)));
  return {
    cls: 'is-old',
    title: `📉 Tueste envejecido (Día ${d})`,
    text: `Sugerencia: Afinar DF54 a ${nextG.toFixed(1).replace('.', ',')} y acortar ratio a 1:${nextR.toFixed(1)} para concentrar dulzor.`,
    patch: { grind: nextG, tRatio: nextR }
  };
}

function aplicarAjusteDegassingActivo(patchJsonStr) {
  try {
    const patch = JSON.parse(decodeURIComponent(patchJsonStr));
    const q = [];
    if (patch.pre !== undefined) q.push('pre=' + encodeURIComponent(patch.pre));
    if (patch.pausa !== undefined) q.push('pausa=' + encodeURIComponent(patch.pausa));
    if (patch.tRatio !== undefined) q.push('tRatio=' + encodeURIComponent(patch.tRatio));
    if (patch.grind !== undefined) q.push('grind=' + encodeURIComponent(Number(patch.grind).toFixed(1)));
    if (q.length === 0) return;
    fetch('http://192.168.1.189/setSettings?' + q.join('&'))
      .then((r) => {
        if (!r.ok) throw new Error('HTTP_' + r.status);
        if (patch.grind !== undefined && typeof establecerMoliendaManual === 'function') {
          establecerMoliendaManual(patch.grind);
        }
        mostrarToastIkape('✨ Ajuste post-tueste aplicado en Oster (.189) ✔', '#10b981');
      })
      .catch(() => mostrarToastIkape('No se pudo aplicar en .189 (¿bomba activa u offline?)', '#f59e0b'));
  } catch { }
}

function actualizarResumenGranoActivoDashboard(beanNameFromStatus, beanRemFromStatus) {
  const sumEl = document.getElementById('ikapeBeanSummary');
  const degasEl = document.getElementById('ikapeDegassingBox');
  const grindTitleEl = document.getElementById('valGrindCard')?.previousElementSibling;
  const beanTitleEl = document.getElementById('atelierBeanName');
  const beanMetaEl = document.getElementById('atelierBeanMeta');
  const beanFreshEl = document.getElementById('atelierBeanFresh');
  const beanStockBar = document.getElementById('atelierBeanStockBar');

  const activeBean = vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId));
  const fallbackBeanName = String(
    beanNameFromStatus ||
    (typeof lastStatusData !== 'undefined' && lastStatusData?.bean) ||
    (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]?.bean) ||
    ''
  ).trim();

  let displayName = '';
  let displayRem = null;
  let freshTxt = '';
  let freshLabelPlain = '--';
  let roasterTxt = '';
  let initGrams = 0;
  let estShots = null;
  let freshDays = null;

  if (activeBean) {
    displayName = String(activeBean.name || '').trim();
    roasterTxt = String(activeBean.roaster || '').trim();
    initGrams = Number(activeBean.initGrams || 0);
    displayRem = (beanRemFromStatus !== undefined && !Number.isNaN(Number(beanRemFromStatus)))
      ? Number(beanRemFromStatus)
      : Number(activeBean.remGrams || 0);
    const recDose = Number(activeBean.doseGrams || 18);
    if (displayRem >= 0 && recDose > 0) estShots = Math.max(0, Math.floor(displayRem / recDose));
    const fresh = calcularFrescuraPostTueste(activeBean.roastDate);
    if (fresh.days !== null) {
      freshTxt = ` · <span class="fresh-badge ${fresh.cls}">${fresh.label}</span>`;
      freshLabelPlain = fresh.label;
      freshDays = fresh.days;
    }
  } else if (fallbackBeanName) {
    displayName = fallbackBeanName;
    if (beanRemFromStatus !== undefined && !Number.isNaN(Number(beanRemFromStatus))) {
      displayRem = Number(beanRemFromStatus);
    }
  }

  if (beanTitleEl) beanTitleEl.textContent = displayName || 'Sin grano activo';
  if (beanMetaEl) {
    const metaParts = [];
    if (roasterTxt) metaParts.push(roasterTxt);
    if (displayRem !== null) metaParts.push(`${displayRem.toFixed(0)}g disp.`);
    if (estShots !== null) metaParts.push(`~${estShots} shots`);
    beanMetaEl.textContent = metaParts.join(' · ') || 'Pulsa para elegir en Bóveda';
  }
  if (beanFreshEl) beanFreshEl.textContent = freshLabelPlain;
  if (beanStockBar) {
    const pct = (initGrams > 0 && displayRem !== null)
      ? Math.max(0, Math.min(100, (displayRem / initGrams) * 100))
      : (displayName ? 45 : 0);
    beanStockBar.style.inlineSize = `${pct.toFixed(1)}%`;
  }

  if (degasEl) {
    const advice = activeBean ? calcularConsejoDegassing(freshDays, activeBean) : null;
    if (!advice) {
      degasEl.hidden = true;
      degasEl.innerHTML = '';
    } else {
      degasEl.hidden = false;
      degasEl.className = `degas-advice-box ${advice.cls}`;
      const applyBtn = advice.patch
        ? `<button type="button" class="ikape-mini-btn" style="font-size:10px; padding:3px 8px;" onclick="aplicarAjusteDegassingActivo('${encodeURIComponent(JSON.stringify(advice.patch))}')">✨ Aplicar</button>`
        : '';
      degasEl.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;"><b>${escapeHtmlSafe(advice.title)}</b>${applyBtn}</div><div style="margin-top:2px;color:#cbd5e1;">${escapeHtmlSafe(advice.text)}</div>`;
    }
  }

  if (grindTitleEl) {
    grindTitleEl.innerText = displayName ? `MOLIENDA (${displayName.substring(0, 10).toUpperCase()})` : 'MOLIENDA DF54';
  }

  if (!sumEl) return;
  if (displayName) {
    const remHtml = displayRem !== null ? ` · <span style="color:#94a3b8;">${displayRem.toFixed(1)}g disp.</span>` : '';
    const bObj = vaultBeansCache.find(b => Number(b.id) === Number(vaultActiveBeanId)) || displayName;
    const doseDash = Math.max(0, Number((typeof ultimaDosisPesada !== 'undefined' && ultimaDosisPesada > 0) ? ultimaDosisPesada : ((bObj && bObj.doseGrams) || 18.5)));
    const extDash = obtenerMetaExtendidaGrano(bObj, doseDash);
    const scaDash = extDash.scaScore !== null ? ` · <span style="color:#fde047;">★ ${escapeHtmlSafe(extDash.scaScore)}</span>` : '';
    const costDash = extDash.cupCost !== null ? ` · <span style="color:#6ee7b7;">${formatearPrecioCoffee(extDash.cupCost)}/shot</span>` : '';
    sumEl.innerHTML = `🫘 Grano en uso: <b style="color:#fbbf24;">${escapeHtmlSafe(displayName)}</b>${remHtml}${freshTxt}${scaDash}${costDash}`;
  } else {
    sumEl.innerHTML = `🫘 Grano activo: <span style="color:#94a3b8;">Abre «Bóveda Cafés» para elegir</span>`;
  }
  if (typeof actualizarUiMoliendaGlobal === 'function') {
    actualizarUiMoliendaGlobal();
  }
}
actualizarResumenGranoActivoDashboard();

function actualizarVistaDosis() {
  const dosisEl = document.getElementById('valDosisShot');
  const clearBtn = document.getElementById('btnLimpiarDosis');
  const regBtn = document.getElementById('btnRegistrarDosis');
  const manualCtrl = document.getElementById('ikapeManualDoseCtrl');
  const manualBtn = document.getElementById('btnFijarDosisManual');
  const scaleDisconnected = !(ikapeOnline && ikapeBleOnline);

  if (dosisEl) {
    if (ultimaDosisPesada > 0) {
      dosisEl.innerText = ultimaDosisPesada.toFixed(1) + (dosisRegistrada ? ' g ✔' : ' g');
      dosisEl.style.color = dosisRegistrada ? '#2ecc71' : '#e0e0e0';
    } else {
      dosisEl.innerText = ikapeOnline ? '-- g' : 'Sin red .190';
      dosisEl.style.color = '#e0e0e0';
    }
  }
  if (clearBtn) {
    clearBtn.style.display = (ultimaDosisPesada > 0) ? 'inline-block' : 'none';
  }
  if (manualCtrl) {
    manualCtrl.style.display = scaleDisconnected ? 'inline-flex' : 'none';
  }
  if (manualBtn) {
    const manualSynced = dosisRegistrada && Math.abs(ultimaDosisPesada - dosisManualIkape) < 0.05;
    manualBtn.innerText = `${manualSynced ? '✔' : '⚖️'} Fijar ${dosisManualIkape}g`;
    manualBtn.style.background = manualSynced ? 'rgba(46, 204, 113, 0.15)' : '#242424';
    manualBtn.style.borderColor = manualSynced ? '#2ecc71' : '#f59e0b';
    manualBtn.style.color = manualSynced ? '#2ecc71' : '#f59e0b';
  }
  if (regBtn) {
    if (pesoGranosActual > 0.1) {
      regBtn.style.display = 'inline-block';
      if (dosisRegistrada && Math.abs(pesoGranosActual - ultimaDosisPesada) < 0.05) {
        regBtn.innerText = '✔ DOSIS FIJADA';
        regBtn.style.background = '#2ecc71';
        regBtn.style.borderColor = '#2ecc71';
        regBtn.style.color = '#000';
      } else {
        regBtn.innerText = '✔ FIJAR (' + pesoGranosActual.toFixed(1) + 'g)';
        regBtn.style.background = '#f59e0b';
        regBtn.style.borderColor = '#f59e0b';
        regBtn.style.color = '#000';
      }
    } else if (dosisRegistrada && ultimaDosisPesada > 0) {
      regBtn.style.display = scaleDisconnected ? 'none' : 'inline-block';
      regBtn.innerText = '✔ FIJADA (' + ultimaDosisPesada.toFixed(1) + 'g)';
      regBtn.style.background = 'rgba(46, 204, 113, 0.15)';
      regBtn.style.borderColor = '#2ecc71';
      regBtn.style.color = '#2ecc71';
    } else {
      regBtn.style.display = scaleDisconnected ? 'none' : 'inline-block';
      regBtn.innerText = '✔ REGISTRAR DOSIS';
      regBtn.style.background = '#242424';
      regBtn.style.borderColor = '#f59e0b';
      regBtn.style.color = '#f59e0b';
    }
  }
  actualizarPreviewRatioBbw();
}

function ajustarDosisManual(delta) {
  dosisManualIkape = Math.min(45, Math.max(5, Math.round((dosisManualIkape + Number(delta || 0)) * 2) / 2));
  actualizarVistaDosis();
}

function enviarDosisFijada(dFix, label) {
  lockManualDoseUntil = Date.now() + 3000;
  ultimaDosisPesada = dFix;
  dosisRegistrada = true;
  localStorage.setItem('ikape_ultima_dosis', ultimaDosisPesada.toFixed(1));
  localStorage.setItem('ikape_dosis_registrada', '1');
  actualizarVistaDosis();
  actualizarResumenGranoActivoDashboard();

  const enviarDirectoOster = () => {
    fetch(`http://192.168.1.189/setDose?dose=${dFix}`).catch(() => { });
    mostrarToastIkape(`${label}: ${dFix.toFixed(1)} g ✔ (enviada a Oster)`, '#10b981');
  };

  if (!ikapeOnline) {
    enviarDirectoOster();
    return;
  }

  fetch(`http://192.168.1.190/lockDose?dose=${dFix}`, { signal: AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined })
    .then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(res => {
      ultimaDosisPesada = Number(res.lockedDose || dFix);
      localStorage.setItem('ikape_ultima_dosis', ultimaDosisPesada.toFixed(1));
      actualizarVistaDosis();
      cargarBovedaDesdeIkape(true);
      mostrarToastIkape(`${label} y enviada a Oster: ${ultimaDosisPesada.toFixed(1)} g ✔`, '#10b981');
    })
    .catch(() => enviarDirectoOster());
}

function fijarDosisManual() {
  const dFix = Number(Math.min(45, Math.max(5, dosisManualIkape)).toFixed(1));
  enviarDosisFijada(dFix, 'Dosis manual fijada');
}

function cambiarConfigIkape() {
  lockIkapeSwitchesUntil = Date.now() + 2500;
  const aw = document.getElementById('swAutoWake')?.checked ? 1 : 0;
  const ad = document.getElementById('swAutoDose')?.checked ? 1 : 0;
  fetch(`http://192.168.1.190/setConfig?autoWake=${aw}&autoDose=${ad}`)
    .then(() => mostrarToastIkape(`IKAPE: Auto-Wake ${aw ? 'ON' : 'OFF'} · Auto-Dosis ${ad ? 'ON' : 'OFF'}`, '#10b981'))
    .catch(() => mostrarToastIkape('Sin conexión con ESP32 IKAPE (.190)', '#e74c3c'));
}

function registrarDosisGranos() {
  if (!ikapeOnline) {
    mostrarToastIkape('Balanza IKAPE (.190) sin conexión', '#e74c3c');
    return;
  }
  if (pesoGranosActual <= 0.1) {
    mostrarToastIkape('Coloca los granos en la balanza (> 0.1g)', '#e67e22');
    return;
  }
  enviarDosisFijada(Number(pesoGranosActual.toFixed(1)), 'Dosis fijada');
}

function limpiarDosisRegistrada() {
  ultimaDosisPesada = 0;
  dosisRegistrada = false;
  localStorage.removeItem('ikape_ultima_dosis');
  localStorage.removeItem('ikape_dosis_registrada');
  const ratioEl = document.getElementById('valRatio');
  if (ratioEl) ratioEl.innerText = '1:--';
  fetch('http://192.168.1.190/clearDose').then(() => cargarBovedaDesdeIkape(true)).catch(() => {
    fetch('http://192.168.1.189/setDose?dose=0').catch(() => { });
  });
  actualizarVistaDosis();
  mostrarToastIkape('Dosis borrada (stock restaurado si no hubo extracción)', '#94a3b8');
}

actualizarVistaDosis();

function tararBalanzaGranos() {
  ikapePollSeq++;
  fetch('http://192.168.1.190/tare')
    .then(r => r.text())
    .then(res => {
      pesoGranosActual = 0;
      const valEl = document.getElementById('valGranos');
      if (valEl) valEl.innerHTML = '0.0<span class="unit">g</span>';
      actualizarVistaDosis();
      if (res.trim() === 'OK_BLE') {
        mostrarToastIkape('Balanza IKAPE Tarada (0.0g)', '#10b981');
      } else {
        mostrarToastIkape('Tara local (0.0g) — revisa conexión BLE', '#f59e0b');
      }
    })
    .catch(() => {
      mostrarToastIkape('Sin conexión con .190 para tarar', '#e74c3c');
    });
}

const ikapeCupsSyncInFlight = {};
async function sincronizarCupsConIkape(beansList) {
  if (!Array.isArray(beansList) || beansList.length === 0) return { synced: 0, updatedLocal: 0 };
  let synced = 0;
  let updatedLocal = 0;
  const histArr = (typeof globalHistory !== 'undefined' && Array.isArray(globalHistory)) ? globalHistory : [];

  for (const b of beansList) {
    if (!b || b.id === undefined) continue;
    const key = claveGranoTazas(b);
    const nameKey = b.name ? `name_${String(b.name).trim().toLowerCase()}` : '';
    const beanNorm = String(b.name || '').trim().toLowerCase();
    const fwCups = Math.max(0, Math.round(Number(b.cups || 0)));
    const localCups = Math.max(
      key ? (Number(beanRealCupsMap[key] || 0) || 0) : 0,
      nameKey ? (Number(beanRealCupsMap[nameKey] || 0) || 0) : 0
    );
    let histMatches = 0;
    if (fwCups === 0 && localCups === 0 && beanNorm) {
      histMatches = histArr.filter((h) => {
        if (!h || h.isSteam) return false;
        const hb = String(h.bean || (h.savedMeta && h.savedMeta.bean) || '').trim().toLowerCase();
        return hb === beanNorm;
      }).length;
    }
    const targetCups = fwCups > 0 ? fwCups : Math.max(fwCups, localCups, histMatches);
    if (key && targetCups !== (Number(beanRealCupsMap[key] || 0) || 0)) {
      beanRealCupsMap[key] = targetCups;
      updatedLocal++;
    }
    if (targetCups > fwCups && (!ikapeCupsSyncInFlight[b.id] || ikapeCupsSyncInFlight[b.id] < targetCups)) {
      ikapeCupsSyncInFlight[b.id] = targetCups;
      try {
        const res = await fetch(`http://192.168.1.190/saveBean?id=${encodeURIComponent(b.id)}&cups=${encodeURIComponent(targetCups)}`);
        if (res.ok) {
          b.cups = targetCups;
          synced++;
        } else {
          delete ikapeCupsSyncInFlight[b.id];
        }
      } catch {
        delete ikapeCupsSyncInFlight[b.id];
      }
    }
  }
  if (updatedLocal > 0) {
    localStorage.setItem('ikape_bean_real_cups', JSON.stringify(beanRealCupsMap));
  }
  if (synced > 0 || updatedLocal > 0) {
    localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache));
    renderizarTarjetasBoveda();
    actualizarResumenGranoActivoDashboard();
  }
  return { synced, updatedLocal };
}

// --- BÓVEDA PERSISTENTE DE CAFÉS EN ESP32 IKAPE (.190) ---
function cargarBovedaDesdeIkape(silencioso = false) {
  return fetch('http://192.168.1.190/beans')
    .then(r => r.json())
    .then(async data => {
      if (Array.isArray(data.beans)) {
        vaultBeansCache = data.beans;
        vaultActiveBeanId = Number(data.activeId || 0);
        if (Number(data.maxBeans) > 0) {
          vaultMaxBeans = Number(data.maxBeans);
          localStorage.setItem('ikape_vault_max_beans', String(vaultMaxBeans));
        }
        localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache));
        localStorage.setItem('ikape_active_bean_id', String(vaultActiveBeanId));
        renderizarTarjetasBoveda();
        actualizarResumenGranoActivoDashboard();
        if (typeof poblarSelectorGranosPourover === 'function') poblarSelectorGranosPourover();
        await sincronizarCupsConIkape(vaultBeansCache);
      }
    })
    .catch(() => {
      if (!silencioso) renderizarTarjetasBoveda();
      if (typeof poblarSelectorGranosPourover === 'function') poblarSelectorGranosPourover();
    });
}

let vaultFilterMode = 'all';
let vaultSearchQuery = '';
let vaultSortMode = 'default';

function filtrarBovedaTipo(mode) {
  vaultFilterMode = ['all', 'espresso', 'filter'].includes(mode) ? mode : 'all';
  document.querySelectorAll('[data-vault-filter]').forEach((btn) => {
    const act = btn.getAttribute('data-vault-filter') === vaultFilterMode;
    btn.classList.toggle('is-active', act);
    btn.setAttribute('aria-selected', act ? 'true' : 'false');
  });
  renderizarTarjetasBoveda();
}

function actualizarBusquedaBoveda(val) {
  vaultSearchQuery = String(val || '').trim().toLowerCase();
  const clearBtn = document.getElementById('btnVaultSearchClear');
  if (clearBtn) clearBtn.hidden = !vaultSearchQuery;
  renderizarTarjetasBoveda();
}

function limpiarBusquedaBoveda() {
  vaultSearchQuery = '';
  const inp = document.getElementById('vaultSearchInp');
  if (inp) { inp.value = ''; inp.focus(); }
  const clearBtn = document.getElementById('btnVaultSearchClear');
  if (clearBtn) clearBtn.hidden = true;
  renderizarTarjetasBoveda();
}

function cambiarOrdenBoveda(mode) {
  vaultSortMode = mode || 'default';
  renderizarTarjetasBoveda();
}

function restablecerFiltrosBoveda() {
  vaultFilterMode = 'all';
  vaultSearchQuery = '';
  vaultSortMode = 'default';
  const inp = document.getElementById('vaultSearchInp');
  if (inp) inp.value = '';
  const clearBtn = document.getElementById('btnVaultSearchClear');
  if (clearBtn) clearBtn.hidden = true;
  const sortEl = document.getElementById('vaultSortSel');
  if (sortEl) sortEl.value = 'default';
  document.querySelectorAll('[data-vault-filter]').forEach((btn) => {
    const act = btn.getAttribute('data-vault-filter') === 'all';
    btn.classList.toggle('is-active', act);
    btn.setAttribute('aria-selected', act ? 'true' : 'false');
  });
  renderizarTarjetasBoveda();
}

function mostrarFormularioBoveda(visible, scrollIntoView = false) {
  const form = document.getElementById('beanVaultForm');
  const btn = document.getElementById('btnToggleAddBean');
  if (!form) return;
  form.hidden = !visible;
  if (btn) {
    btn.textContent = visible ? '✕ Ocultar' : '+ Agregar café';
    btn.setAttribute('aria-expanded', visible ? 'true' : 'false');
  }
  if (visible && scrollIntoView) {
    const scroller = document.querySelector('#beansVaultDialog .vault-scroll-body');
    if (scroller && typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      requestAnimationFrame(() => form.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    }
  }
}

function alternarFormularioBoveda() {
  const form = document.getElementById('beanVaultForm');
  if (!form) return;
  if (form.hidden) {
    limpiarFormularioBolsa(false);
    mostrarFormularioBoveda(true, true);
    document.getElementById('bfName')?.focus();
  } else {
    mostrarFormularioBoveda(false);
  }
}

function abrirBovedaCafes() {
  const dlg = document.getElementById('beansVaultDialog');
  if (!dlg) return;
  mostrarFormularioBoveda(false);
  renderizarTarjetasBoveda();
  if (!dlg.open) dlg.showModal();
  cargarBovedaDesdeIkape(true);
}

function construirMetaHtmlTarjetaGrano(b, extInfo) {
  if (!extInfo) return '';
  const specs = [];
  if (extInfo.origin) specs.push(escapeHtmlSafe(extInfo.origin));
  if (extInfo.variety) specs.push(escapeHtmlSafe(extInfo.variety));
  if (extInfo.altitude) {
    const altStr = /msnm/i.test(extInfo.altitude) ? extInfo.altitude : `${extInfo.altitude} msnm`;
    specs.push(escapeHtmlSafe(altStr));
  }
  if (!specs.length && !extInfo.notes) return '';

  return `
    <div class="bean-profile">
      ${specs.length ? `<div class="bean-origin-line">${specs.join(' · ')}</div>` : ''}
      ${extInfo.notes ? `<div class="bean-notes-line">“${escapeHtmlSafe(extInfo.notes)}”</div>` : ''}
    </div>
  `;
}

function renderizarTarjetasBoveda() {
  const listEl = document.getElementById('beansVaultList');
  const pastSecEl = document.getElementById('pastBeansSection');
  const pastListEl = document.getElementById('pastBeansList');
  const pastCountEl = document.getElementById('pastBeansCount');
  if (!listEl) return;

  const allBeans = Array.isArray(vaultBeansCache) ? vaultBeansCache : [];
  const activeBeans = allBeans.filter((b) => Number(b.remGrams || 0) > 0.05);
  const depletedBeans = allBeans.filter((b) => Number(b.remGrams || 0) <= 0.05);

  const espCount = activeBeans.filter((b) => !parsearProcesoYTipoGrano(b).isFilter).length;
  const fltCount = activeBeans.filter((b) => parsearProcesoYTipoGrano(b).isFilter).length;
  const totalStockG = activeBeans.reduce((acc, b) => acc + Math.max(0, Number(b.remGrams || 0)), 0);

  const capEl = document.getElementById('vaultCapPill');
  if (capEl) capEl.textContent = `${allBeans.length} / ${vaultMaxBeans}`;

  const subEl = document.getElementById('beansVaultSub');
  if (subEl) {
    const stockTxt = totalStockG >= 1000 ? `${(totalStockG / 1000).toFixed(2)} kg` : `${Math.round(totalStockG)} g`;
    subEl.textContent = `Stock activo: ${stockTxt} · ${espCount} Espresso · ${fltCount} Filtrados · ESP32 IKAPE`;
  }

  const cntAll = document.getElementById('vaultCountAll');
  const cntEsp = document.getElementById('vaultCountEsp');
  const cntFlt = document.getElementById('vaultCountFlt');
  if (cntAll) cntAll.textContent = String(activeBeans.length);
  if (cntEsp) cntEsp.textContent = String(espCount);
  if (cntFlt) cntFlt.textContent = String(fltCount);

  const statsEl = document.getElementById('vaultStatsStrip');
  if (statsEl) {
    let cellarValue = 0;
    let pricedBags = 0;
    let cupCostSum = 0;
    let totalExtractions = 0;
    activeBeans.forEach((b) => {
      const tInfo = parsearProcesoYTipoGrano(b);
      const initG = Math.max(1, Number(b.initGrams || 250));
      const remG = Math.max(0, Number(b.remGrams || 0));
      const doseC = tInfo.isFilter
        ? Math.max(5, parseFloat(document.getElementById('poDoseInp')?.value || '15') || 15)
        : Math.max(7, Number(b.doseGrams || 18.5));
      const ext = obtenerMetaExtendidaGrano(b, doseC, initG);
      if (ext.pricePerGram !== null) {
        cellarValue += ext.pricePerGram * remG;
        cupCostSum += ext.pricePerGram * doseC;
        pricedBags++;
      }
      const cInfo = obtenerInfoTazasCafe(b);
      totalExtractions += Math.max(0, Number(cInfo.count || 0));
    });
    depletedBeans.concat(pastBeansArchive).forEach((b) => {
      const cInfo = obtenerInfoTazasCafe(b);
      totalExtractions += Math.max(0, Number(cInfo.count || 0));
    });
    const stockTxt = totalStockG >= 1000 ? `${(totalStockG / 1000).toFixed(2)} kg` : `${Math.round(totalStockG)} g`;
    const avgCup = pricedBags > 0 ? formatearPrecioCoffee(cupCostSum / pricedBags, false) : '--';
    const valTxt = pricedBags > 0 ? formatearPrecioCoffee(cellarValue, false) : '--';
    statsEl.innerHTML = `
      <div class="vault-stat-chip">
        <span class="vault-stat-label">Stock activo</span>
        <span class="vault-stat-val">${stockTxt}</span>
        <span class="vault-stat-sub">${activeBeans.length} bolsas (${espCount} esp · ${fltCount} flt)</span>
      </div>
      <div class="vault-stat-chip">
        <span class="vault-stat-label">Valor en bodega</span>
        <span class="vault-stat-val">${valTxt}</span>
        <span class="vault-stat-sub">${pricedBags > 0 ? `${pricedBags} con precio` : 'Agrega precio en editar'}</span>
      </div>
      <div class="vault-stat-chip">
        <span class="vault-stat-label">Costo prom. / taza</span>
        <span class="vault-stat-val">${avgCup}</span>
        <span class="vault-stat-sub">Según dosis activa</span>
      </div>
      <div class="vault-stat-chip">
        <span class="vault-stat-label">Extracciones reg.</span>
        <span class="vault-stat-val">${totalExtractions}</span>
        <span class="vault-stat-sub">Activas + archivadas</span>
      </div>
    `;
  }

  // Filtrar y ordenar
  const filteredBeans = activeBeans.filter((b) => {
    const tipo = parsearProcesoYTipoGrano(b);
    if (vaultFilterMode === 'espresso' && tipo.isFilter) return false;
    if (vaultFilterMode === 'filter' && !tipo.isFilter) return false;
    if (vaultSearchQuery) {
      const ext = obtenerMetaExtendidaGrano(b, b.doseGrams || 15, b.initGrams || 250);
      const hay = [b.name, b.roaster, tipo.process, ext.origin, ext.variety, ext.altitude, ext.notes, ext.roastLevel]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(vaultSearchQuery)) return false;
    }
    return true;
  });

  const sortedBeans = [...filteredBeans].sort((a, b) => {
    const ta = parsearProcesoYTipoGrano(a);
    const tb = parsearProcesoYTipoGrano(b);
    const aAct = !ta.isFilter && Number(a.id) === Number(vaultActiveBeanId);
    const bAct = !tb.isFilter && Number(b.id) === Number(vaultActiveBeanId);

    if (vaultSortMode === 'fresh') {
      const da = calcularFrescuraPostTueste(a.roastDate).days;
      const db = calcularFrescuraPostTueste(b.roastDate).days;
      return (da === null ? 9999 : da) - (db === null ? 9999 : db);
    }
    if (vaultSortMode === 'stock_desc') {
      return Number(b.remGrams || 0) - Number(a.remGrams || 0);
    }
    if (vaultSortMode === 'stock_asc') {
      return Number(a.remGrams || 0) - Number(b.remGrams || 0);
    }
    if (vaultSortMode === 'sca_desc') {
      const sa = obtenerMetaExtendidaGrano(a).scaScore ?? -1;
      const sb = obtenerMetaExtendidaGrano(b).scaScore ?? -1;
      return sb - sa;
    }
    if (vaultSortMode === 'name') {
      return String(a.name || '').localeCompare(String(b.name || ''), 'es');
    }
    // Orden por defecto: activo primero, luego espresso/filtrados conservando orden original
    if (aAct !== bAct) return aAct ? -1 : 1;
    return 0;
  });

  listEl.innerHTML = '';
  if (allBeans.length === 0) {
    listEl.innerHTML = '<div class="vault-empty-state"><span>Conéctate a la ESP32 IKAPE (.190) o agrega tu primera bolsa.</span><button type="button" class="vault-add-btn" onclick="alternarFormularioBoveda()">+ Agregar café</button></div>';
  } else if (activeBeans.length === 0) {
    listEl.innerHTML = '<div class="vault-empty-state"><span>No hay bolsas con stock disponible. Agrega una nueva o repón una de Cafés pasados.</span><button type="button" class="vault-add-btn" onclick="alternarFormularioBoveda()">+ Agregar café</button></div>';
  } else if (sortedBeans.length === 0) {
    listEl.innerHTML = '<div class="vault-empty-state"><span>Ninguna bolsa coincide con los filtros actuales.</span><button type="button" class="vault-ghost-btn" onclick="restablecerFiltrosBoveda()">Mostrar todas las bolsas</button></div>';
  } else {
    sortedBeans.forEach((b) => {
      const tipoInfo = parsearProcesoYTipoGrano(b);
      const isFilter = tipoInfo.isFilter;
      const isAct = !isFilter && Number(b.id) === Number(vaultActiveBeanId);
      const initG = Math.max(1, Number(b.initGrams || 250));
      const remG = Math.max(0, Number(b.remGrams || 0));
      const doseG = Math.max(7, Number(b.doseGrams || 18.5));
      const doseCost = isFilter
        ? Math.max(5, parseFloat(document.getElementById('poDoseInp')?.value || '15') || 15)
        : doseG;
      const extInfo = obtenerMetaExtendidaGrano(b, doseCost, initG);
      const pct = Math.min(100, Math.round((remG / initG) * 100));
      const stockCls = pct < 20 ? 'is-low' : (pct < 45 ? 'is-mid' : 'is-high');
      const shotsLeft = Math.floor(remG / doseG);
      const fresh = calcularFrescuraPostTueste(b.roastDate);
      const outW = (doseG * Number(b.targetRatio || 2.0)).toFixed(1);
      const cupsInfo = obtenerInfoTazasCafe(b);
      const metaCardHtml = construirMetaHtmlTarjetaGrano(b, extInfo);

      const subParts = [b.roaster || 'Tostador local', tipoInfo.process];
      if (extInfo.roastLevel) subParts.push(extInfo.roastLevel);

      const scaHtml = extInfo.scaScore !== null
        ? `<span class="bean-sca-pill">★ ${escapeHtmlSafe(extInfo.scaScore)}</span>`
        : '';

      const recipeHtml = isFilter
        ? ''
        : `<div class="bean-recipe-strip">
            <div class="bean-recipe-chip"><span>Dosis → Salida</span><b>${doseG.toFixed(1)}g → ${outW}g (1:${Number(b.targetRatio || 2).toFixed(1)})</b></div>
            <div class="bean-recipe-chip"><span>Temperatura</span><b>${Math.round(b.targetTemp || 93)}°C</b></div>
            <div class="bean-recipe-chip"><span>Molienda DF54</span><b>${fmtComma(b.grindDf54 || 2.0)}</b></div>
            <div class="bean-recipe-chip"><span>Pre / Pausa</span><b>${b.preSec || 3}s / ${b.pauseSec || 3}s</b></div>
          </div>`;

      const costParts = [];
      if (extInfo.bagPrice !== null) costParts.push(`Bolsa ${formatearPrecioCoffee(extInfo.bagPrice)}`);
      if (extInfo.pricePerGram !== null) costParts.push(`${formatearPrecioCoffee(extInfo.pricePerGram)}/g`);
      if (extInfo.pricePerGram !== null && doseCost > 0) {
        costParts.push(`<b>${formatearPrecioCoffee(extInfo.pricePerGram * doseCost)}/taza</b>`);
      }
      const costLineHtml = costParts.length
        ? `<div class="bean-cost-line">${costParts.join(' · ')}</div>`
        : '';

      const stockMetaTxt = isFilter
        ? `${escapeHtmlSafe(cupsInfo.label)}`
        : `~${shotsLeft} shots · ${escapeHtmlSafe(cupsInfo.label)}`;

      const card = document.createElement('article');
      card.className = 'bean-card' + (isFilter ? ' is-filter' : '') + (isAct ? ' is-active' : '');
      card.innerHTML = `
        <div class="bean-badges-row">
          <span class="bean-type-pill ${isFilter ? 'is-filter' : 'is-espresso'}">${isFilter ? 'Filtrados' : 'Espresso'}</span>
          ${isAct ? '<span class="bean-active-pill">★ Activo</span>' : ''}
          ${fresh.days !== null ? `<span class="fresh-badge ${fresh.cls}">${escapeHtmlSafe(fresh.label)}</span>` : ''}
          ${scaHtml}
        </div>

        <div class="bean-head">
          <div class="bean-title">${escapeHtmlSafe(b.name)}</div>
          <div class="bean-sub">${escapeHtmlSafe(subParts.join(' · '))}</div>
        </div>

        ${metaCardHtml}
        ${recipeHtml}

        <div class="bean-stock-block">
          <div class="bean-stock-row">
            <span><strong>${remG.toFixed(1)} g</strong> / ${initG.toFixed(0)} g</span>
            <span class="bean-stock-meta${(!isFilter && shotsLeft <= 2) ? ' is-low' : ''}">${stockMetaTxt}</span>
          </div>
          <div class="bean-stock-track">
            <div class="bean-stock-fill ${stockCls}" style="inline-size:${pct}%;"></div>
          </div>
          ${costLineHtml}
        </div>

        <div class="bean-actions-row">
          ${isFilter
            ? `<button type="button" class="bean-act-primary is-filter" data-act="use-po">🫖 Usar en Pour-Over</button>`
            : `<button type="button" class="bean-act-primary ${isAct ? 'is-active' : 'is-espresso'}" data-act="select">${isAct ? '⚡ Re-aplicar a Oster' : '⚡ Activar en Oster'}</button>`
          }
          <button type="button" class="bean-icon-btn" data-act="edit" title="Editar bolsa" aria-label="Editar ${escapeHtmlSafe(b.name)}">✏️</button>
          <button type="button" class="bean-icon-btn is-danger" data-act="del" title="Eliminar bolsa" aria-label="Eliminar ${escapeHtmlSafe(b.name)}">🗑️</button>
        </div>
      `;

      if (isFilter) {
        card.querySelector('[data-act="use-po"]').addEventListener('click', () => {
          poSelectedBeanId = Number(b.id);
          localStorage.setItem('po_selected_bean_id', String(poSelectedBeanId));
          document.getElementById('beansVaultDialog')?.close();
          setMainView('pourover');
        });
      } else {
        card.querySelector('[data-act="select"]').addEventListener('click', () => activarBolsaEnSistema(b.id, b.name));
      }
      card.querySelector('[data-act="edit"]').addEventListener('click', () => cargarBolsaEnFormulario(b));
      card.querySelector('[data-act="del"]').addEventListener('click', () => eliminarBolsaDeIkape(b.id, b.name));
      listEl.appendChild(card);
    });
  }

  if (pastSecEl && pastListEl) {
    const combinedPast = [
      ...depletedBeans.map((b) => ({ ...b, _archived: false })),
      ...pastBeansArchive.map((b, idx) => ({ ...b, _archived: true, _archIdx: idx }))
    ];
    pastSecEl.hidden = combinedPast.length === 0;
    if (pastCountEl) pastCountEl.textContent = String(combinedPast.length);
    pastListEl.innerHTML = '';

    combinedPast.forEach((b) => {
      const tipoInfo = parsearProcesoYTipoGrano(b);
      const isFilter = tipoInfo.isFilter;
      const initG = Math.max(1, Number(b.initGrams || 250));
      const doseG = Math.max(7, Number(b.doseGrams || 18.5));
      const doseCost = isFilter ? 15 : doseG;
      const extInfo = obtenerMetaExtendidaGrano(b, doseCost, initG);
      const pastMetaHtml = construirMetaHtmlTarjetaGrano(b, extInfo);
      const outW = (doseG * Number(b.targetRatio || 2.0)).toFixed(1);
      const cupsInfo = obtenerInfoTazasCafe(b);
      const subParts = [b.roaster || 'Tostador local', tipoInfo.process];
      if (b.roastDate) subParts.push(`Tueste ${b.roastDate}`);
      const finishedTxt = b.finishedAt ? ` · Fin ${escapeHtmlSafe(b.finishedAt)}` : '';

      const pastRecipeHtml = isFilter
        ? ''
        : `<div class="bean-recipe-strip">
            <div class="bean-recipe-chip"><span>Última dosis</span><b>${doseG.toFixed(1)}g → ${outW}g (1:${Number(b.targetRatio || 2).toFixed(1)})</b></div>
            <div class="bean-recipe-chip"><span>DF54 / Temp</span><b>${fmtComma(b.grindDf54 || 2.0)} · ${Math.round(b.targetTemp || 93)}°C</b></div>
          </div>`;

      const card = document.createElement('article');
      card.className = 'bean-card is-depleted' + (isFilter ? ' is-filter' : '');
      card.innerHTML = `
        <div class="bean-badges-row">
          <span class="bean-type-pill ${isFilter ? 'is-filter' : 'is-espresso'}">${isFilter ? '🫖 Filtrados' : '☕ Espresso'}</span>
          <span class="bean-status-pill is-out">${b._archived ? 'Archivado' : 'Agotado'}</span>
        </div>

        <div class="bean-head">
          <div class="bean-title">${escapeHtmlSafe(b.name)}</div>
          <div class="bean-sub">${escapeHtmlSafe(subParts.join(' · '))}</div>
        </div>

        ${pastMetaHtml}
        ${pastRecipeHtml}

        <div class="bean-stock-block">
          <div class="bean-stock-row">
            <span class="cups-pill">☕ ${escapeHtmlSafe(cupsInfo.label)}</span>
            <span class="bean-stock-meta">Bolsa ${initG.toFixed(0)} g${finishedTxt}</span>
          </div>
        </div>

        <div class="bean-actions-row">
          ${b._archived
            ? `<button type="button" class="bean-act-primary is-filter" data-act="repeat">🔄 Repetir bolsa</button>
               <button type="button" class="bean-icon-btn is-danger" data-act="del-arch" aria-label="Eliminar del historial ${escapeHtmlSafe(b.name)}">🗑️</button>`
            : `<button type="button" class="bean-act-primary is-filter" data-act="edit">🔄 Reponer</button>
               <button type="button" class="bean-icon-btn" data-act="archive" title="Guardar en historial y liberar slot en ESP32">📦</button>
               <button type="button" class="bean-icon-btn is-danger" data-act="del" aria-label="Eliminar ${escapeHtmlSafe(b.name)}">🗑️</button>`
          }
        </div>
      `;

      if (b._archived) {
        card.querySelector('[data-act="repeat"]').addEventListener('click', () => {
          cargarBolsaEnFormulario({ ...b, id: -1, remGrams: b.initGrams || 250 });
          document.getElementById('beanFormLegend').innerText = `🔄 Repetir bolsa: ${b.name}`;
        });
        card.querySelector('[data-act="del-arch"]').addEventListener('click', () => {
          if (!confirm(`¿Eliminar «${b.name}» del historial de cafés pasados?`)) return;
          pastBeansArchive.splice(b._archIdx, 1);
          localStorage.setItem('ikape_past_beans_archive', JSON.stringify(pastBeansArchive));
      if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('pastBeansArchive');
          renderizarTarjetasBoveda();
          mostrarToastIkape('Registro eliminado de cafés pasados', '#94a3b8');
        });
      } else {
        card.querySelector('[data-act="edit"]').addEventListener('click', () => cargarBolsaEnFormulario(b));
        card.querySelector('[data-act="archive"]').addEventListener('click', () => archivarCafeAgotado(b));
        card.querySelector('[data-act="del"]').addEventListener('click', () => eliminarBolsaDeIkape(b.id, b.name));
      }
      pastListEl.appendChild(card);
    });
  }
}

function archivarCafeAgotado(b) {
  const cupsInfo = obtenerInfoTazasCafe(b);
  const tipoInfo = parsearProcesoYTipoGrano(b);
  const extInfo = obtenerMetaExtendidaGrano(b, b.doseGrams || 18.5, b.initGrams || 250);
  if (!confirm(`¿Archivar «${b.name}» (${cupsInfo.label}) en Cafés Pasados y liberar su espacio en la ESP32 IKAPE?`)) return;
  fetch(`http://192.168.1.190/deleteBean?id=${b.id}`)
    .then(r => {
      if (!r.ok) throw new Error('keep_one');
      const d = new Date();
      const finishedAt = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      pastBeansArchive.unshift({
        name: b.name,
        roaster: b.roaster || '',
        roastDate: b.roastDate || '',
        process: tipoInfo.process,
        brewType: tipoInfo.brewType,
        origin: extInfo.origin,
        variety: extInfo.variety,
        altitude: extInfo.altitude,
        roastLevel: extInfo.roastLevel,
        scaScore: extInfo.scaScore,
        bagPrice: extInfo.bagPrice,
        notes: extInfo.notes,
        initGrams: Number(b.initGrams || 250),
        remGrams: 0,
        doseGrams: Number(b.doseGrams || 18.5),
        targetRatio: Number(b.targetRatio || 2.0),
        targetTemp: Number(b.targetTemp || 93),
        grindDf54: Number(b.grindDf54 || 2.0),
        preSec: Number(b.preSec || 3),
        pauseSec: Number(b.pauseSec || 3),
        expSec: Number(b.expSec || 30),
        cups: cupsInfo.cups,
        finishedAt
      });
      localStorage.setItem('ikape_past_beans_archive', JSON.stringify(pastBeansArchive));
      if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('pastBeansArchive');
      return cargarBovedaDesdeIkape(false);
    })
    .then(() => mostrarToastIkape(`«${b.name}» archivado en Cafés Pasados ✔`, '#10b981'))
    .catch(() => mostrarToastIkape('Debe quedar al menos 1 bolsa en la ESP32 (crea una nueva antes de archivar)', '#e67e22'));
}

function activarBolsaEnSistema(id, nombre) {
  fetch(`http://192.168.1.190/selectBean?id=${id}&apply=1`)
    .then(r => r.json())
    .then(res => {
      vaultActiveBeanId = Number(res.activeId);
      localStorage.setItem('ikape_active_bean_id', String(vaultActiveBeanId));
      const nextGrind = Number(res.newGrind ?? 2.5);
      if (typeof lockInputsUntil !== 'undefined') lockInputsUntil = Date.now() + 3500;
      const detectedProf = typeof inferirPerfilBbwPorTexto === 'function' ? inferirPerfilBbwPorTexto(nombre) : null;
      if (detectedProf !== null && typeof perfilActivo !== 'undefined') {
        perfilActivo = detectedProf;
        try { localStorage.setItem('bbw_active_profile', String(perfilActivo)); } catch { }
        document.getElementById('tabProf1')?.classList.toggle('active', perfilActivo === 1);
        document.getElementById('tabProf2')?.classList.toggle('active', perfilActivo === 2);
      }
      const chosenBean = Array.isArray(vaultBeansCache)
        ? vaultBeansCache.find(b => Number(b.id) === Number(vaultActiveBeanId))
        : null;
      if (typeof perfilesBbw !== 'undefined' && typeof perfilActivo !== 'undefined' && perfilesBbw[perfilActivo]) {
        perfilesBbw[perfilActivo].grind = nextGrind.toFixed(1);
        perfilesBbw[perfilActivo].bean = nombre;
        if (chosenBean) {
          perfilesBbw[perfilActivo].pre = String(Math.round(Number(chosenBean.preSec ?? 3)));
          perfilesBbw[perfilActivo].pausa = String(Math.round(Number(chosenBean.pauseSec ?? 3)));
          perfilesBbw[perfilActivo].expTime = String(Math.round(Number(chosenBean.expSec ?? 30)));
          perfilesBbw[perfilActivo].tRatio = Number(chosenBean.targetRatio ?? 2.0).toFixed(1);
          perfilesBbw[perfilActivo].useRatio = true;
          if (chosenBean.doseGrams) {
            perfilesBbw[perfilActivo].tWeight = (Number(chosenBean.doseGrams) * Number(chosenBean.targetRatio ?? 2.0)).toFixed(1);
          }
        }
        perfilesBbw[perfilActivo]._saved = true;
        localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
      }
      if (typeof lastStatusData !== 'undefined' && lastStatusData) {
        Object.assign(lastStatusData, {
          extMode: 1,
          bbwProf: typeof perfilActivo !== 'undefined' ? perfilActivo : (detectedProf || 1),
          bean: nombre,
          grind: nextGrind,
          prevGrind: nextGrind,
          recGrind: nextGrind,
          grindDelta: 0,
          grindUm: 0,
          grindReason: 'OK',
          hasAdvice: 0
        });
      }
      renderizarTarjetasBoveda();
      actualizarResumenGranoActivoDashboard();
      if (typeof actualizarUiMoliendaGlobal === 'function') actualizarUiMoliendaGlobal();

      const banner = document.getElementById('beanSwitchBanner');
      const delta = Number(res.grindDelta || 0);
      const um = Number(res.grindUm || 0);
      if (banner) {
        banner.style.display = 'block';
        if (Math.abs(delta) >= 0.05) {
          const dir = delta > 0 ? 'SUBE (más grueso)' : 'BAJA (más fino)';
          banner.innerHTML = `✔ <b>${escapeHtmlSafe(nombre)}</b> enviada a la Oster (.189).<br>🔧 <b>Ajuste DF54:</b> ${dir} de <b>${fmtComma(res.prevGrind)}</b> a <b>${fmtComma(res.newGrind)}</b> (${delta > 0 ? '+' : ''}${fmtComma(delta)} / ${um > 0 ? '+' : ''}${um} µm) · Meta BBW base: ${res.targetWeight}g.`;
        } else {
          banner.innerHTML = `✔ <b>${escapeHtmlSafe(nombre)}</b> activa y sincronizada con la Oster (.189) · Mantén DF54 en <b>${fmtComma(res.newGrind)}</b>.`;
        }
      }
      mostrarToastIkape(`Receta «${nombre}» enviada a la Oster ✔`, '#10b981');
    })
    .catch(() => mostrarToastIkape('Conéctate a la ESP32 IKAPE (.190) para cambiar de bolsa', '#e74c3c'));
}

function cargarBolsaEnFormulario(b) {
  const tipoInfo = parsearProcesoYTipoGrano(b);
  const extInfo = obtenerMetaExtendidaGrano(b, b.doseGrams || 19.0, b.initGrams || 250);
  document.getElementById('bfId').value = (b.id !== undefined && b.id !== null) ? b.id : -1;
  document.getElementById('bfName').value = b.name || '';
  document.getElementById('bfRoaster').value = b.roaster || '';
  const btEl = document.getElementById('bfBrewType');
  if (btEl) btEl.value = tipoInfo.brewType;
  const procSel = document.getElementById('bfProcess');
  if (procSel) {
    const procVal = tipoInfo.process || 'Lavado';
    if ([...procSel.options].some((o) => o.value === procVal)) {
      procSel.value = procVal;
    } else {
      procSel.value = 'Lavado';
    }
  }
  document.getElementById('bfRoastDate').value = b.roastDate || '';
  document.getElementById('bfInitG').value = Math.max(10, Number(b.initGrams || 250));
  document.getElementById('bfRemG').value = Math.max(0, Number(b.remGrams ?? 250));
  if (document.getElementById('bfOrigin')) document.getElementById('bfOrigin').value = extInfo.origin || '';
  if (document.getElementById('bfVariety')) document.getElementById('bfVariety').value = extInfo.variety || '';
  if (document.getElementById('bfAltitude')) document.getElementById('bfAltitude').value = extInfo.altitude || '';
  if (document.getElementById('bfRoastLevel')) document.getElementById('bfRoastLevel').value = extInfo.roastLevel || '';
  if (document.getElementById('bfScaScore')) document.getElementById('bfScaScore').value = extInfo.scaScore !== null ? extInfo.scaScore : '';
  if (document.getElementById('bfBagPrice')) document.getElementById('bfBagPrice').value = extInfo.bagPrice !== null ? extInfo.bagPrice : '';
  if (document.getElementById('bfNotes')) document.getElementById('bfNotes').value = extInfo.notes || '';
  document.getElementById('bfDose').value = Math.max(7, Math.min(30, Number(b.doseGrams || 19.0)));
  document.getElementById('bfRatio').value = Math.max(1.0, Math.min(4.0, Number(b.targetRatio || 2.0)));
  document.getElementById('bfTemp').value = Math.max(80, Math.min(105, Math.round(b.targetTemp || 93)));
  document.getElementById('bfGrind').value = Math.max(0, Math.min(9.0, Number(b.grindDf54 ?? 2.0)));
  document.getElementById('bfPre').value = Math.max(0, Math.min(15, Math.round(b.preSec ?? 3)));
  document.getElementById('bfPausa').value = Math.max(0, Math.min(15, Math.round(b.pauseSec ?? 3)));
  document.getElementById('bfExp').value = Math.max(15, Math.min(60, Math.round(b.expSec ?? 30)));
  actualizarTipoGranoFormulario();
  actualizarHintValorBolsa();
  const statusEl = document.getElementById('beanFormStatusBanner');
  if (statusEl) statusEl.style.display = 'none';
  document.getElementById('beanFormLegend').innerText = `✏️ Editando: ${b.name}`;
  mostrarFormularioBoveda(true, true);
  document.getElementById('bfName').focus();
}

function limpiarFormularioBolsa(keepStatusBanner = true) {
  document.getElementById('bfId').value = '-1';
  document.getElementById('beanVaultForm').reset();
  const btEl = document.getElementById('bfBrewType');
  if (btEl) btEl.value = 'espresso';
  actualizarTipoGranoFormulario();
  actualizarHintValorBolsa();
  if (!keepStatusBanner) {
    const statusEl = document.getElementById('beanFormStatusBanner');
    if (statusEl) statusEl.style.display = 'none';
  }
  document.getElementById('beanFormLegend').innerText = '➕ Agregar bolsa de café';
}

function eliminarBolsaDeIkape(id, nombre) {
  if (!confirm(`¿Eliminar la bolsa «${nombre}» de la memoria de la ESP32 IKAPE?`)) return;
  fetch(`http://192.168.1.190/deleteBean?id=${id}`)
    .then(r => {
      if (!r.ok) throw new Error('keep_one');
      return cargarBovedaDesdeIkape(false);
    })
    .then(() => mostrarToastIkape('Bolsa eliminada', '#94a3b8'))
    .catch(() => mostrarToastIkape('Debe quedar al menos 1 bolsa activa (o revisa red .190)', '#e67e22'));
}

function mostrarEstadoFormBoveda(msg, tone = 'ok') {
  const styles = {
    ok: { bg: 'rgba(16,185,129,0.14)', bd: 'rgba(16,185,129,0.50)', fg: '#a7f3d0' },
    warn: { bg: 'rgba(245,158,11,0.14)', bd: 'rgba(245,158,11,0.50)', fg: '#fde68a' },
    err: { bg: 'rgba(239,68,68,0.16)', bd: 'rgba(239,68,68,0.55)', fg: '#fecaca' }
  }[tone] || { bg: 'rgba(16,185,129,0.14)', bd: 'rgba(16,185,129,0.50)', fg: '#a7f3d0' };
  const form = document.getElementById('beanVaultForm');
  const targetBanner = (form && form.hidden)
    ? (document.getElementById('beanSwitchBanner') || document.getElementById('beanFormStatusBanner'))
    : document.getElementById('beanFormStatusBanner');
  if (!targetBanner) return;
  targetBanner.style.display = 'block';
  targetBanner.style.background = styles.bg;
  targetBanner.style.border = `1px solid ${styles.bd}`;
  targetBanner.style.color = styles.fg;
  targetBanner.textContent = msg;
}

function guardarBolsaEnCacheLocal(beanData, rawId, isFilter, extPayload) {
  if (!Array.isArray(vaultBeansCache)) vaultBeansCache = [];
  let slot = Number(rawId);
  if (!Number.isFinite(slot) || slot < 0) {
    const idxByName = vaultBeansCache.findIndex((b) => String(b.name || '').trim().toLowerCase() === String(beanData.name || '').trim().toLowerCase());
    if (idxByName >= 0) {
      slot = Number(vaultBeansCache[idxByName].id);
    } else {
      const usedIds = new Set(vaultBeansCache.map((b) => Number(b.id)));
      slot = 0;
      while (usedIds.has(slot)) slot++;
    }
  }
  const existingIdx = vaultBeansCache.findIndex((b) => Number(b.id) === slot);
  const entry = { ...(existingIdx >= 0 ? vaultBeansCache[existingIdx] : {}), ...beanData, id: slot };
  if (existingIdx >= 0) vaultBeansCache[existingIdx] = entry;
  else vaultBeansCache.push(entry);

  guardarTipoGranoLocal(entry, isFilter);
  guardarMetaExtendidaGrano(entry, extPayload);
  localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache));
  renderizarTarjetasBoveda();
  actualizarResumenGranoActivoDashboard();
  if (typeof poblarSelectorGranosPourover === 'function') poblarSelectorGranosPourover();
  return entry;
}

const IKAPE_PENDING_SYNC_KEY = 'ikape_pending_beans_sync';

function leerColaSyncIkape() {
  try {
    const arr = JSON.parse(localStorage.getItem(IKAPE_PENDING_SYNC_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function guardarColaSyncIkape(queue) {
  localStorage.setItem(IKAPE_PENDING_SYNC_KEY, JSON.stringify(queue));
}

function encolarSyncBolsaIkape(syncKey, queryStr, isFilter, extPayload, rawName, initGramsVal) {
  const queue = leerColaSyncIkape().filter((q) => q.syncKey !== syncKey);
  queue.push({ syncKey, queryStr, isFilter, extPayload, rawName, initGramsVal, ts: Date.now() });
  guardarColaSyncIkape(queue);
}

function quitarDeColaSyncIkape(syncKey) {
  const queue = leerColaSyncIkape().filter((q) => q.syncKey !== syncKey);
  guardarColaSyncIkape(queue);
}

let ikapeSyncInFlight = false;
function sincronizarPendientesIkape() {
  const queue = leerColaSyncIkape();
  if (ikapeSyncInFlight || queue.length === 0) return Promise.resolve(false);
  ikapeSyncInFlight = true;
  const runNext = () => {
    const cur = leerColaSyncIkape();
    if (cur.length === 0) {
      ikapeSyncInFlight = false;
      return cargarBovedaDesdeIkape(true).then(() => true);
    }
    const item = cur[0];
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 3000);
    return fetch('http://192.168.1.190/saveBean?' + item.queryStr, { signal: ctrl.signal })
      .then((r) => {
        clearTimeout(tid);
        if (r.status === 409) {
          quitarDeColaSyncIkape(item.syncKey);
          mostrarToastIkape(`Bóveda llena (máx. ${vaultMaxBeans} bolsas)`, '#e74c3c');
          return null;
        }
        if (!r.ok) throw new Error('HTTP_' + r.status);
        return r.json();
      })
      .then((res) => {
        quitarDeColaSyncIkape(item.syncKey);
        if (res && res.id !== undefined) {
          const beanRef = { id: Number(res.id), name: item.rawName, initGrams: item.initGramsVal || 250 };
          guardarTipoGranoLocal(beanRef, Boolean(item.isFilter));
          guardarMetaExtendidaGrano(beanRef, item.extPayload || {});
        }
        return runNext();
      })
      .catch(() => {
        clearTimeout(tid);
        ikapeSyncInFlight = false;
        return false;
      });
  };
  return runNext();
}

document.getElementById('bfDose')?.addEventListener('input', actualizarHintValorBolsa);

document.getElementById('beanVaultForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!form.checkValidity()) {
    const inv = form.querySelector(':invalid');
    const lbl = inv && inv.id ? form.querySelector(`label[for="${inv.id}"]`)?.textContent : '';
    form.reportValidity();
    mostrarEstadoFormBoveda(`⚠️ Revisa el campo ${lbl || 'marcado'} antes de guardar.`, 'err');
    inv?.focus();
    return;
  }

  const brewType = document.getElementById('bfBrewType')?.value || 'espresso';
  const isFilter = (brewType === 'filter');
  const rawName = String(document.getElementById('bfName')?.value || '').trim();
  const rawRoaster = String(document.getElementById('bfRoaster')?.value || '').trim();
  const rawRoastDate = String(document.getElementById('bfRoastDate')?.value || '').trim();
  const rawId = String(document.getElementById('bfId')?.value || '-1').trim();
  const parsedId = Number(rawId);
  const rawProcess = String(document.getElementById('bfProcess')?.value || 'Lavado').trim().replace(/^F\|/, '');
  const initGramsVal = parseFloat(String(document.getElementById('bfInitG')?.value || '250').replace(',', '.')) || 250;
  const remGramsVal = parseFloat(String(document.getElementById('bfRemG')?.value ?? initGramsVal).replace(',', '.'));
  const doseVal = parseFloat(String(document.getElementById('bfDose')?.value || '19.0').replace(',', '.')) || 19.0;
  const ratioVal = parseFloat(String(document.getElementById('bfRatio')?.value || '2.0').replace(',', '.')) || 2.0;
  const tempVal = parseFloat(String(document.getElementById('bfTemp')?.value || '93').replace(',', '.')) || 93;
  const grindVal = parseFloat(String(document.getElementById('bfGrind')?.value || '2.0').replace(',', '.')) || 2.0;
  const preVal = Math.round(parseFloat(document.getElementById('bfPre')?.value || '3') || 3);
  const pauseVal = Math.round(parseFloat(document.getElementById('bfPausa')?.value || '3') || 3);
  const expVal = Math.round(parseFloat(document.getElementById('bfExp')?.value || '30') || 30);

  const extPayload = {
    origin: document.getElementById('bfOrigin')?.value || '',
    variety: document.getElementById('bfVariety')?.value || '',
    altitude: document.getElementById('bfAltitude')?.value || '',
    roastLevel: document.getElementById('bfRoastLevel')?.value || '',
    scaScore: document.getElementById('bfScaScore')?.value || '',
    bagPrice: document.getElementById('bfBagPrice')?.value || '',
    notes: document.getElementById('bfNotes')?.value || ''
  };

  const encodedProc = isFilter ? ('F|' + rawProcess).slice(0, 15) : rawProcess.slice(0, 15);
  const localBeanSnapshot = {
    id: Number.isFinite(parsedId) && parsedId >= 0 ? parsedId : undefined,
    name: rawName,
    roaster: rawRoaster,
    roastDate: rawRoastDate,
    process: encodedProc,
    brewType,
    initGrams: initGramsVal,
    remGrams: Number.isFinite(remGramsVal) ? remGramsVal : initGramsVal,
    doseGrams: doseVal,
    targetRatio: ratioVal,
    targetTemp: tempVal,
    grindDf54: grindVal,
    preSec: preVal,
    pauseSec: pauseVal,
    expSec: expVal,
    ...normalizarMetaExtendidaGrano(extPayload)
  };

  const extFormOnlyKeys = new Set(['brewType', 'process', 'origin', 'variety', 'altitude', 'roastLevel', 'scaScore', 'bagPrice', 'notes']);
  const params = new URLSearchParams();
  new FormData(form).forEach((val, key) => {
    if (extFormOnlyKeys.has(key)) return;
    const cleanVal = String(val).trim();
    if (key === 'id' && cleanVal === '-1') return;
    params.append(key, ['initGrams', 'remGrams', 'doseGrams', 'targetRatio', 'targetTemp', 'grindDf54'].includes(key)
      ? cleanVal.replace(',', '.')
      : cleanVal);
  });
  params.set('process', encodedProc);

  // Guardado instantáneo en Bóveda local (<1ms) para que la UI refleje los cambios sin esperar red
  const savedLocalEntry = guardarBolsaEnCacheLocal(localBeanSnapshot, rawId, isFilter, extPayload);
  const isEditingActiveEspressoBean = !isFilter && (Number(savedLocalEntry.id) === Number(vaultActiveBeanId) || parsedId === Number(vaultActiveBeanId));
  if (isEditingActiveEspressoBean) {
    if (typeof lockInputsUntil !== 'undefined') lockInputsUntil = Date.now() + 4500;
    if (typeof perfilesBbw !== 'undefined' && typeof perfilActivo !== 'undefined' && perfilesBbw[perfilActivo]) {
      Object.assign(perfilesBbw[perfilActivo], {
        bean: rawName,
        grind: grindVal.toFixed(1),
        tRatio: ratioVal.toFixed(1),
        pre: String(preVal),
        pausa: String(pauseVal),
        expTime: String(expVal),
        _saved: true
      });
      localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
    }
    if (typeof lastStatusData !== 'undefined' && lastStatusData) {
      Object.assign(lastStatusData, {
        bean: rawName,
        objetivo: tempVal,
        grind: grindVal,
        prevGrind: grindVal,
        recGrind: grindVal,
        grindDelta: 0,
        grindUm: 0,
        grindReason: 'OK',
        hasAdvice: 0,
        tRatio: ratioVal,
        pre: preVal,
        pausa: pauseVal,
        expTime: expVal
      });
    }
    fetch(`http://192.168.1.189/setSettings?grind=${encodeURIComponent(grindVal.toFixed(1))}&tRatio=${encodeURIComponent(ratioVal.toFixed(1))}&pre=${preVal}&pausa=${pauseVal}&expTime=${expVal}&bean=${encodeURIComponent(rawName)}`).catch(() => { });
    if (typeof state === 'undefined' || !state.stm) {
      fetch(`http://192.168.1.189/setTemp?val=${Math.round(tempVal)}`).catch(() => { });
    }
    if (typeof actualizarUiMoliendaGlobal === 'function') actualizarUiMoliendaGlobal();
  }
  const syncKey = claveGranoTazas(savedLocalEntry) || `name_${rawName.toLowerCase()}`;
  const queryStr = params.toString();
  encolarSyncBolsaIkape(syncKey, queryStr, isFilter, extPayload, rawName, initGramsVal);
  limpiarFormularioBolsa();
  mostrarFormularioBoveda(false);

  if (!ikapeOnline) {
    const localMsg = `✔ «${rawName}» y todos sus datos guardados en Bóveda local (ESP32 .190 desconectada; se sincronizará al reconectar)`;
    mostrarEstadoFormBoveda(localMsg, 'warn');
    mostrarToastIkape(localMsg, '#f59e0b');
    return;
  }

  mostrarEstadoFormBoveda(`✔ Guardado en Bóveda local · Sincronizando «${rawName}» con ESP32 (.190)...`, 'ok');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);

  fetch('http://192.168.1.190/saveBean?' + queryStr, { signal: controller.signal })
    .then(r => {
      clearTimeout(timeoutId);
      if (r.status === 409) throw new Error('FULL');
      if (!r.ok) throw new Error('HTTP_' + r.status);
      return r.json();
    })
    .then((res) => {
      quitarDeColaSyncIkape(syncKey);
      const savedId = (res && res.id !== undefined) ? Number(res.id) : (Number.isFinite(parsedId) && parsedId >= 0 ? parsedId : null);
      const beanRef = { id: savedId, name: rawName, initGrams: initGramsVal };
      guardarTipoGranoLocal(beanRef, isFilter);
      guardarMetaExtendidaGrano(beanRef, extPayload);
      return cargarBovedaDesdeIkape(false).then(() => {
        const espBean = Array.isArray(vaultBeansCache) && savedId !== null
          ? vaultBeansCache.find((b) => Number(b.id) === savedId)
          : null;
        if (espBean) {
          guardarTipoGranoLocal(espBean, isFilter);
          guardarMetaExtendidaGrano(espBean, extPayload);
          renderizarTarjetasBoveda();
        }
        const okMsg = `✔ Bolsa «${rawName}» (${isFilter ? 'Filtrados' : 'Espresso'}) guardada en ESP32 IKAPE + datos locales`;
        mostrarEstadoFormBoveda(okMsg, 'ok');
        mostrarToastIkape(okMsg, '#10b981');
      });
    })
    .catch((err) => {
      clearTimeout(timeoutId);
      if (err && err.message === 'FULL') {
        quitarDeColaSyncIkape(syncKey);
        mostrarEstadoFormBoveda(`⚠️ Bóveda llena en ESP32 (máx. ${vaultMaxBeans} bolsas), guardado solo en caché local.`, 'err');
        mostrarToastIkape(`Bóveda llena (máx. ${vaultMaxBeans} bolsas)`, '#e74c3c');
        return;
      }
      const warnMsg = `✔ «${rawName}» y sus datos guardados en caché local (ESP32 .190 sin respuesta; pendiente de sincronizar)`;
      mostrarEstadoFormBoveda(warnMsg, 'warn');
      mostrarToastIkape(warnMsg, '#f59e0b');
    });
});
