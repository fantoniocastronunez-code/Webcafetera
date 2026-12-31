// ==========================================
// AJUSTES DE MOLIENDA POUR-OVER (4 MOLINILLOS)
// DF54 · Mischief M40 RedClix · MHW-3BOMBER R3 · Timemore Whirly 01S
// ==========================================

const PO_GRINDER_SELECTED_KEY = 'po_selected_grinder';
const PO_GRINDER_OFFSETS_KEY = 'po_grinder_offsets_v1';
const PO_ROAST_OVERRIDE_KEY = 'po_roast_override';

const PO_GRINDERS = {
  df54: {
    id: 'df54',
    name: 'Turin DF54',
    shortName: 'DF54',
    burrs: 'Planas 54 mm',
    stepLabel: '~8,3 µm/pt (rosca 1 mm · 120 marcas)',
    zeroNote: '0 = roce suave de muelas (chirp)',
    scaleHint: 'Dial estándar 0–90 (equiv. 0,0–9,0)',
    stepDelta: 1,
    minVal: 10,
    maxVal: 90
  },
  m40: {
    id: 'm40',
    name: 'Mischief M40 (RedClix)',
    shortName: 'M40 RedClix',
    burrs: 'Cónicas heptagonales · Eje RedClix',
    stepLabel: '15 µm/click (12 clicks/vuelta · 2× eje std)',
    zeroNote: '0 = cierre horario total sin forzar',
    scaleHint: 'Clicks totales desde 0 (2× eje estándar)',
    stepDelta: 1,
    minVal: 12,
    maxVal: 90
  },
  r3: {
    id: 'r3',
    name: 'MHW-3BOMBER R3',
    shortName: 'Blade R3',
    burrs: 'Cónicas 48 mm 7-core',
    stepLabel: '~16 µm/click (60 clicks/vuelta)',
    zeroNote: '0 = cierre total sin forzar (dial 0–12)',
    scaleHint: 'Clicks totales y notación Vueltas+clicks (#0–12)',
    stepDelta: 2,
    minVal: 30,
    maxVal: 170
  },
  whirly: {
    id: 'whirly',
    name: 'Timemore Whirly 01S',
    shortName: 'Whirly 01S',
    burrs: 'Cónicas S2C-042-EI',
    stepLabel: '25 µm/click (30 cl/vuelta · 3 cl = 0,1)',
    zeroNote: '0 = tope fino horario',
    scaleHint: 'Dial decimal 0.0–3.0 y clicks desde 0',
    stepDelta: 1,
    minVal: 18,
    maxVal: 84
  }
};

const PO_GRINDER_ORDER = ['df54', 'm40', 'r3', 'whirly'];

// Rangos [mín, base, máx] por método en escala nativa:
// - df54: puntos 0–90 (equiv 0,0–9,0)
// - m40: clicks RedClix desde 0 (15 µm/click)
// - r3: clicks totales desde 0 (60 clicks/vuelta)
// - whirly: clicks desde 0 (30 clicks/vuelta; 45 cl = 1.5, 48 cl = 1.6, 51 cl = 1.7)
const PO_RECIPE_GRIND_BASE = {
  v60: {
    texture: 'Media-fina (sal fina / arena)',
    drawdown: '~2:45–3:05',
    df54: [64, 68, 74],
    m40: [44, 48, 52],
    r3: [76, 82, 88],
    whirly: [45, 48, 54]
  },
  v60_hoff: {
    texture: 'Media-fina (alta extracción 5 pulsos)',
    drawdown: '~2:55–3:10',
    df54: [60, 65, 70],
    m40: [42, 46, 50],
    r3: [72, 78, 84],
    whirly: [42, 45, 51]
  },
  v60_46: {
    texture: 'Media-gruesa (drenado rápido Kasuya)',
    drawdown: '~3:20–3:45',
    df54: [74, 79, 84],
    m40: [56, 60, 66],
    r3: [92, 100, 108],
    whirly: [54, 57, 63]
  },
  origami: {
    texture: 'Media (5 pulsos dulces)',
    drawdown: '~3:10–3:35',
    df54: [66, 71, 76],
    m40: [46, 50, 54],
    r3: [74, 80, 86],
    whirly: [48, 51, 57]
  },
  ori_wave: {
    texture: 'Media (filtro fondo plano Wave)',
    drawdown: '~2:35–2:55',
    df54: [68, 73, 78],
    m40: [48, 52, 56],
    r3: [76, 82, 88],
    whirly: [48, 51, 57]
  },
  ori_clar: {
    texture: 'Media-fina (cono rápido / alta claridad)',
    drawdown: '~2:20–2:35',
    df54: [62, 67, 72],
    m40: [42, 46, 50],
    r3: [72, 78, 84],
    whirly: [42, 45, 51]
  },
  sw_god: {
    texture: 'Media-fina (híbrido Switch Kasuya)',
    drawdown: '~2:55–3:10',
    df54: [64, 68, 74],
    m40: [44, 48, 52],
    r3: [74, 80, 86],
    whirly: [45, 48, 54]
  },
  sw_imm: {
    texture: 'Media (inmersión total 2:00)',
    drawdown: '~3:05–3:25',
    df54: [68, 74, 80],
    m40: [48, 53, 58],
    r3: [80, 88, 96],
    whirly: [48, 54, 60]
  },
  sw_hyb: {
    texture: 'Media-fina (híbrido 50/50)',
    drawdown: '~2:50–3:05',
    df54: [64, 69, 75],
    m40: [44, 48, 52],
    r3: [72, 78, 84],
    whirly: [45, 48, 54]
  },
  sw_cc: {
    texture: 'Media (Coffee Chronicler mitad abierta)',
    drawdown: '~2:45–3:00',
    df54: [66, 72, 78],
    m40: [48, 52, 56],
    r3: [76, 82, 88],
    whirly: [48, 51, 57]
  },
  b75_fast: {
    texture: 'Media-fina (B75 cama rápida)',
    drawdown: '~2:10–2:25',
    df54: [60, 65, 71],
    m40: [42, 46, 50],
    r3: [68, 74, 80],
    whirly: [42, 45, 51]
  },
  b75_4p: {
    texture: 'Fina-media (tuestes claros B75)',
    drawdown: '~2:25–2:40',
    df54: [58, 63, 68],
    m40: [40, 44, 48],
    r3: [66, 72, 78],
    whirly: [42, 45, 48]
  },
  b75_mel: {
    texture: 'Fina-media (2 vertidos alta dulzura)',
    drawdown: '~2:15–2:30',
    df54: [59, 64, 69],
    m40: [41, 45, 49],
    r3: [68, 74, 80],
    whirly: [42, 45, 48]
  },
  aeropress: {
    texture: 'Media-fina (sal de mesa)',
    drawdown: '~2:00–2:15',
    df54: [52, 57, 63],
    m40: [40, 44, 48],
    r3: [60, 68, 76],
    whirly: [36, 39, 45]
  },
  ap_hoff: {
    texture: 'Fina-media (taza limpia estilo filtro)',
    drawdown: '~3:00–3:10',
    df54: [48, 53, 59],
    m40: [36, 40, 44],
    r3: [56, 62, 70],
    whirly: [33, 36, 42]
  },
  ap_inv: {
    texture: 'Fina-media concentrada (invertida)',
    drawdown: '~2:00–2:10',
    df54: [42, 47, 53],
    m40: [30, 34, 38],
    r3: [46, 52, 60],
    whirly: [27, 30, 36]
  },
  ap_ice: {
    texture: 'Fina-media Flash Brew (ya compensado hielo)',
    drawdown: '~2:00–2:10',
    df54: [44, 49, 55],
    m40: [34, 38, 42],
    r3: [52, 58, 66],
    whirly: [30, 33, 39],
    alreadyIcedCalibrated: true
  },
  custom: {
    texture: 'Media equilibrada (punto de partida)',
    drawdown: '~2:45–3:05',
    df54: [64, 70, 76],
    m40: [46, 50, 54],
    r3: [74, 80, 88],
    whirly: [45, 48, 54]
  }
};

function normalizarTuestePourover(rawRoast) {
  const s = String(rawRoast || '').trim().toLowerCase();
  if (!s) return 'medio';
  if (/claro|light|n[oó]rdic/.test(s)) return 'claro';
  if (/oscuro|dark|french|italian/.test(s)) return 'oscuro';
  return 'medio';
}

function leerOffsetsMolinillosPo() {
  try {
    const raw = JSON.parse(localStorage.getItem(PO_GRINDER_OFFSETS_KEY) || '{}');
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch {
    return {};
  }
}

function guardarOffsetMolinilloPo(method, grinderId, offsetVal) {
  const map = leerOffsetsMolinillosPo();
  const key = `${method}::${grinderId}`;
  const clean = Math.round(Number(offsetVal || 0));
  if (clean === 0) delete map[key];
  else map[key] = clean;
  try {
    localStorage.setItem(PO_GRINDER_OFFSETS_KEY, JSON.stringify(map));
    if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('poGrinderOffsets');
  } catch { }
  return clean;
}

function obtenerOffsetMolinilloPo(method, grinderId, customMap = null) {
  const map = customMap || leerOffsetsMolinillosPo();
  return Math.round(Number(map[`${method}::${grinderId}`] || 0));
}

function formatearValorMolinilloPo(grinderId, rawVal) {
  const g = PO_GRINDERS[grinderId];
  const val = Math.round(Number(rawVal || 0));
  if (!g) return { primary: String(val), secondary: '', compact: String(val) };

  if (grinderId === 'df54') {
    const clamped = Math.max(g.minVal, Math.min(g.maxVal, val));
    const espEq = (clamped / 10).toFixed(1).replace('.', ',');
    return {
      val: clamped,
      primary: String(clamped),
      secondary: `${espEq} en escala 0,0–9,0`,
      compact: `${clamped} (${espEq})`
    };
  }

  if (grinderId === 'm40') {
    const clamped = Math.max(g.minVal, Math.min(g.maxVal, val));
    const turns = Math.floor(clamped / 12);
    const rem = clamped % 12;
    const stdEq = (clamped / 2).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return {
      val: clamped,
      primary: `${clamped} clicks`,
      secondary: `${turns}v+${rem} · ~${stdEq} eje std`,
      compact: `${clamped} cl (${turns}v+${rem})`
    };
  }

  if (grinderId === 'r3') {
    const clamped = Math.max(g.minVal, Math.min(g.maxVal, val));
    const turns = Math.floor(clamped / 60);
    const rem = clamped % 60;
    const mark = (rem / 5).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return {
      val: clamped,
      primary: `${clamped} clicks`,
      secondary: `${turns}v + ${rem} · marca #${mark}`,
      compact: `${clamped} cl (${turns}v+${rem} · #${mark})`
    };
  }

  // whirly (30 clicks por vuelta -> 3 clicks = 0.1 en el dial)
  const clamped = Math.max(g.minVal, Math.min(g.maxVal, val));
  const turns = Math.floor(clamped / 30);
  const rem = clamped % 30;
  const tenth = Math.floor(rem / 3);
  const extra = rem % 3;
  const dialTxt = extra === 0 ? `${turns}.${tenth}` : `${turns}.${tenth}+${extra}cl`;
  return {
    val: clamped,
    primary: dialTxt,
    secondary: `${clamped} clicks desde 0`,
    compact: `${dialTxt} (${clamped} cl)`
  };
}

function calcularAjustesMolinillosPourover(opts = {}) {
  const method = String(opts.method || 'v60');
  const recipe = PO_RECIPE_GRIND_BASE[method] || PO_RECIPE_GRIND_BASE.v60;
  const imported = (opts.importedRecipe && typeof opts.importedRecipe === 'object') ? opts.importedRecipe : null;
  const importedGrinders = (imported && imported.grinders && typeof imported.grinders === 'object') ? imported.grinders : null;
  const iced = Boolean(opts.iced);
  const roastKey = normalizarTuestePourover(opts.roastLevel);
  const offsetsMap = opts.offsetsMap || null;

  // Factores de ajuste:
  // - Hielo (Flash Brew): -16% (salvo recetas que ya vienen calibradas para hielo como ap_ice)
  // - Tueste Claro: -6% (más fino para compensar densidad), Oscuro: +8% (más grueso para evitar amargor)
  const applyIcedFactor = iced && !recipe.alreadyIcedCalibrated;
  const icedFactor = applyIcedFactor ? 0.84 : 1.0;
  const roastFactor = roastKey === 'claro' ? 0.94 : (roastKey === 'oscuro' ? 1.08 : 1.0);
  const combinedFactor = icedFactor * roastFactor;

  const activeTags = [];
  let usedImportedGrind = false;
  if (importedGrinders && PO_GRINDER_ORDER.some((gId) => importedGrinders[gId] && Number(importedGrinders[gId].value) > 0)) {
    usedImportedGrind = true;
    activeTags.push('📄 Receta JSON');
    const v = imported && imported._variant;
    if (v && v.isModified) {
      if (v.cups !== v.baseCups) {
        activeTags.push(`☕ ${v.cups} ${v.cups === 1 ? 'taza' : 'tazas'}`);
      }
      if (v.iced !== v.baseIced) {
        activeTags.push(v.iced ? '🧊 Hielo (−15%)' : '🔥 Caliente (+18%)');
      } else if (v.iced && v.icePct !== v.baseIcePct) {
        activeTags.push(`🧊 Hielo ${v.icePct}%`);
      }
    }
  }
  if (!usedImportedGrind) {
    if (applyIcedFactor) activeTags.push('🧊 Hielo (-16%)');
    if (roastKey === 'claro') activeTags.push('🔥 Tueste Claro (-6%)');
    else if (roastKey === 'oscuro') activeTags.push('🌑 Tueste Oscuro (+8%)');
  }

  const grinders = {};
  PO_GRINDER_ORDER.forEach((gId) => {
    const meta = PO_GRINDERS[gId];
    const [rawMin, rawBase, rawMax] = recipe[gId];
    const clamp = (n) => Math.max(meta.minVal, Math.min(meta.maxVal, Math.round(n)));
    const offset = obtenerOffsetMolinilloPo(method, gId, offsetsMap);

    const customG = importedGrinders && importedGrinders[gId];
    let adjMin;
    let adjBase;
    let adjMax;
    let baseForReturn = rawBase;
    if (customG && Number(customG.value) > 0) {
      // El JSON ya viene calculado para el café/tueste/modalidad: solo aplicamos el offset manual propio
      const cBase = Number(customG.value);
      const hasRange = Array.isArray(customG.range) && customG.range.length >= 2;
      const cMin = hasRange ? Number(customG.range[0]) : cBase;
      const cMax = hasRange ? Number(customG.range[1]) : cBase;
      baseForReturn = cBase;
      adjMin = clamp(cMin + offset);
      adjBase = clamp(cBase + offset);
      adjMax = clamp(cMax + offset);
    } else {
      adjMin = clamp(rawMin * combinedFactor + offset);
      adjMax = clamp(rawMax * combinedFactor + offset);
      adjBase = clamp(rawBase * combinedFactor + offset);
    }

    const fmtVal = formatearValorMolinilloPo(gId, adjBase);
    const fmtMin = formatearValorMolinilloPo(gId, adjMin);
    const fmtMax = formatearValorMolinilloPo(gId, adjMax);

    let rangeText = `${fmtMin.primary} – ${fmtMax.primary}`;
    if (gId === 'df54') {
      rangeText = `${fmtMin.val}–${fmtMax.val} (${(fmtMin.val / 10).toFixed(1).replace('.', ',')}–${(fmtMax.val / 10).toFixed(1).replace('.', ',')})`;
    } else if (gId === 'm40' || gId === 'r3') {
      rangeText = `${fmtMin.val}–${fmtMax.val} clicks`;
    } else if (gId === 'whirly') {
      rangeText = `${fmtMin.primary}–${fmtMax.primary} (${fmtMin.val}–${fmtMax.val} cl)`;
    }

    grinders[gId] = {
      ...meta,
      rawBase: baseForReturn,
      adjMin,
      adjBase,
      adjMax,
      offset,
      formatted: fmtVal,
      rangeText
    };
  });

  let drawdown = recipe.drawdown;
  if (imported && imported.brew && Number(imported.brew.targetTimeSec) > 0) {
    const tSec = Math.round(Number(imported.brew.targetTimeSec));
    const m = Math.floor(tSec / 60);
    const s = String(tSec % 60).padStart(2, '0');
    drawdown = `~${m}:${s}`;
  }

  return {
    method,
    texture: (importedGrinders && importedGrinders.texture) || recipe.texture,
    drawdown,
    roastKey,
    icedApplied: !usedImportedGrind && applyIcedFactor,
    fromImportedRecipe: usedImportedGrind,
    activeTags,
    grinders
  };
}

function obtenerTuestePouroverActual() {
  const overrideEl = document.getElementById('poRoastOverrideSel');
  const overrideVal = overrideEl ? overrideEl.value : (localStorage.getItem(PO_ROAST_OVERRIDE_KEY) || 'auto');
  if (overrideVal && overrideVal !== 'auto') {
    return { roastLevel: overrideVal, source: 'manual' };
  }
  const allBeans = (typeof vaultBeansCache !== 'undefined' && Array.isArray(vaultBeansCache)) ? vaultBeansCache : [];
  const selBean = (typeof poSelectedBeanId !== 'undefined' && poSelectedBeanId !== null)
    ? allBeans.find((b) => Number(b.id) === Number(poSelectedBeanId))
    : null;
  if (selBean && typeof obtenerMetaExtendidaGrano === 'function') {
    const ext = obtenerMetaExtendidaGrano(selBean);
    if (ext && ext.roastLevel) {
      return { roastLevel: ext.roastLevel, source: `bolsa (${selBean.name})` };
    }
  }
  return { roastLevel: 'Medio', source: 'base' };
}

function obtenerMolinilloActivoPo() {
  const sel = document.getElementById('poGrinderSel');
  const raw = sel ? sel.value : (localStorage.getItem(PO_GRINDER_SELECTED_KEY) || 'df54');
  return PO_GRINDERS[raw] ? raw : 'df54';
}

function renderizarMoliendaPourover() {
  if (typeof document === 'undefined') return null;
  const method = document.getElementById('poMethodSel')?.value || 'v60';
  const swIcedEl = document.getElementById('poIcedSwitch');
  const iced = swIcedEl ? Boolean(swIcedEl.checked) : (localStorage.getItem('po_iced_enabled') === '1');
  const roastInfo = obtenerTuestePouroverActual();
  const activeGrinderId = obtenerMolinilloActivoPo();

  const importedRecipe = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  const calc = calcularAjustesMolinillosPourover({
    method,
    iced,
    roastLevel: roastInfo.roastLevel,
    importedRecipe
  });
  const activeG = calc.grinders[activeGrinderId];

  const grinderSel = document.getElementById('poGrinderSel');
  if (grinderSel && grinderSel.value !== activeGrinderId) {
    grinderSel.value = activeGrinderId;
  }
  const roastSel = document.getElementById('poRoastOverrideSel');
  const savedRoastPref = localStorage.getItem(PO_ROAST_OVERRIDE_KEY) || 'auto';
  if (roastSel && roastSel.value !== savedRoastPref) {
    roastSel.value = savedRoastPref;
  }

  // Tarjeta resumen en columna derecha
  const valEl = document.getElementById('poActiveGrindVal');
  const eqEl = document.getElementById('poActiveGrindEq');
  const rangeEl = document.getElementById('poActiveGrindRange');
  const metaEl = document.getElementById('poActiveGrindMeta');
  const tagsEl = document.getElementById('poGrindAdjustTags');
  const offsetPillEl = document.getElementById('poGrindOffsetBadge');
  const resetBtn = document.getElementById('btnPoResetGrindOffset');

  if (valEl) valEl.textContent = activeG.formatted.primary;
  if (eqEl) eqEl.textContent = activeG.formatted.secondary;
  if (rangeEl) rangeEl.textContent = `Rango: ${activeG.rangeText}`;
  if (metaEl) metaEl.textContent = `${activeG.burrs} · ${activeG.stepLabel} · ${calc.drawdown}`;

  if (tagsEl) {
    const tags = [...calc.activeTags];
    if (roastInfo.source !== 'base' && roastInfo.source !== 'manual') {
      tags.unshift(`🫘 ${roastInfo.source}`);
    }
    tagsEl.innerHTML = '';
    if (tags.length === 0) {
      const span = document.createElement('span');
      span.className = 'po-grind-tag';
      span.textContent = `${calc.texture}`;
      tagsEl.appendChild(span);
    } else {
      tags.forEach((t) => {
        const span = document.createElement('span');
        span.className = 'po-grind-tag is-active';
        span.textContent = t;
        tagsEl.appendChild(span);
      });
    }
  }

  if (offsetPillEl) {
    if (activeG.offset !== 0) {
      offsetPillEl.hidden = false;
      offsetPillEl.textContent = `Calibración propia: ${activeG.offset > 0 ? '+' : ''}${activeG.offset} ${activeGrinderId === 'df54' ? 'pt' : 'cl'}`;
    } else {
      offsetPillEl.hidden = true;
    }
  }
  if (resetBtn) {
    resetBtn.hidden = (activeG.offset === 0);
  }

  // Tabla comparativa responsiva de los 4 molinillos en columna principal
  const tbody = document.getElementById('poGrindersTableBody');
  const subTitleEl = document.getElementById('poGrindersTableSub');
  if (subTitleEl) {
    const methodLabel = document.getElementById('poMethodSel')?.selectedOptions?.[0]?.textContent || method;
    subTitleEl.textContent = `${methodLabel} · ${calc.texture} · Drenado ${calc.drawdown}`;
  }
  if (tbody) {
    tbody.innerHTML = '';
    PO_GRINDER_ORDER.forEach((gId) => {
      const g = calc.grinders[gId];
      const isSelected = (gId === activeGrinderId);
      const tr = document.createElement('tr');
      if (isSelected) tr.className = 'is-selected-grinder';

      const th = document.createElement('th');
      th.scope = 'row';
      const nameBtn = document.createElement('button');
      nameBtn.type = 'button';
      nameBtn.className = 'po-grinder-row-btn';
      nameBtn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      nameBtn.innerHTML = `<span>${isSelected ? '★ ' : ''}${typeof escapeHtmlSafe === 'function' ? escapeHtmlSafe(g.name) : g.name}</span><small>${typeof escapeHtmlSafe === 'function' ? escapeHtmlSafe(g.burrs) : g.burrs}</small>`;
      nameBtn.addEventListener('click', () => seleccionarMolinilloPourover(gId));
      th.appendChild(nameBtn);

      const tdSetting = document.createElement('td');
      tdSetting.className = 'po-td-setting';
      tdSetting.innerHTML = `<strong>${typeof escapeHtmlSafe === 'function' ? escapeHtmlSafe(g.formatted.primary) : g.formatted.primary}</strong>` +
        (g.offset !== 0 ? ` <span class="po-offset-chip">${g.offset > 0 ? '+' : ''}${g.offset}</span>` : '');

      const tdRange = document.createElement('td');
      tdRange.textContent = g.rangeText;

      const tdEquiv = document.createElement('td');
      tdEquiv.textContent = g.formatted.secondary;

      const tdStep = document.createElement('td');
      tdStep.innerHTML = `<span>${typeof escapeHtmlSafe === 'function' ? escapeHtmlSafe(g.stepLabel) : g.stepLabel}</span><small class="po-zero-note">${typeof escapeHtmlSafe === 'function' ? escapeHtmlSafe(g.zeroNote) : g.zeroNote}</small>`;

      const tdTuner = document.createElement('td');
      tdTuner.className = 'po-td-tuner';
      const ctrlWrap = document.createElement('div');
      ctrlWrap.className = 'po-tuner-inline';
      const btnMinus = document.createElement('button');
      btnMinus.type = 'button';
      btnMinus.className = 'ikape-mini-btn';
      btnMinus.textContent = `−${g.stepDelta}`;
      btnMinus.setAttribute('aria-label', `Moler más fino en ${g.name}`);
      btnMinus.addEventListener('click', () => ajustarOffsetMolinilloPo(gId, -g.stepDelta));

      const btnPlus = document.createElement('button');
      btnPlus.type = 'button';
      btnPlus.className = 'ikape-mini-btn';
      btnPlus.textContent = `+${g.stepDelta}`;
      btnPlus.setAttribute('aria-label', `Moler más grueso en ${g.name}`);
      btnPlus.addEventListener('click', () => ajustarOffsetMolinilloPo(gId, g.stepDelta));

      ctrlWrap.appendChild(btnMinus);
      ctrlWrap.appendChild(btnPlus);
      tdTuner.appendChild(ctrlWrap);

      tr.appendChild(th);
      tr.appendChild(tdSetting);
      tr.appendChild(tdRange);
      tr.appendChild(tdEquiv);
      tr.appendChild(tdStep);
      tr.appendChild(tdTuner);
      tbody.appendChild(tr);
    });
  }

  return calc;
}

function seleccionarMolinilloPourover(grinderId) {
  const id = PO_GRINDERS[grinderId] ? grinderId : 'df54';
  try {
    localStorage.setItem(PO_GRINDER_SELECTED_KEY, id);
    if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('poGrinderPrefs');
  } catch { }
  const sel = document.getElementById('poGrinderSel');
  if (sel) sel.value = id;
  renderizarMoliendaPourover();
  if (typeof actualizarTipRecetaFiltrado === 'function') {
    actualizarTipRecetaFiltrado(document.getElementById('poMethodSel')?.value || 'v60');
  }
}

function cambiarTuestePourover() {
  const sel = document.getElementById('poRoastOverrideSel');
  const val = sel ? sel.value : 'auto';
  try {
    localStorage.setItem(PO_ROAST_OVERRIDE_KEY, val);
    if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('poGrinderPrefs');
  } catch { }
  renderizarMoliendaPourover();
  if (typeof actualizarTipRecetaFiltrado === 'function') {
    actualizarTipRecetaFiltrado(document.getElementById('poMethodSel')?.value || 'v60');
  }
}

function ajustarOffsetMolinilloPo(grinderId, delta) {
  const gId = PO_GRINDERS[grinderId] ? grinderId : obtenerMolinilloActivoPo();
  const method = document.getElementById('poMethodSel')?.value || 'v60';
  const cur = obtenerOffsetMolinilloPo(method, gId);
  const next = Math.max(-25, Math.min(25, cur + Number(delta || 0)));
  guardarOffsetMolinilloPo(method, gId, next);
  renderizarMoliendaPourover();
  if (typeof actualizarTipRecetaFiltrado === 'function') {
    actualizarTipRecetaFiltrado(method);
  }
}

function resetearOffsetMolinilloPo() {
  const gId = obtenerMolinilloActivoPo();
  const method = document.getElementById('poMethodSel')?.value || 'v60';
  guardarOffsetMolinilloPo(method, gId, 0);
  renderizarMoliendaPourover();
  if (typeof actualizarTipRecetaFiltrado === 'function') {
    actualizarTipRecetaFiltrado(method);
  }
}

function obtenerResumenMoliendaPouroverParaTip(method, iced) {
  const activeId = obtenerMolinilloActivoPo();
  const roastInfo = obtenerTuestePouroverActual();
  const importedRecipe = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  const calc = calcularAjustesMolinillosPourover({
    method,
    iced,
    roastLevel: roastInfo.roastLevel,
    importedRecipe
  });
  const active = calc.grinders[activeId];
  return `${active.shortName}: ${active.formatted.compact}`;
}

(function initPouroverGrindersUi() {
  if (typeof document === 'undefined') return;
  const savedGrinder = localStorage.getItem(PO_GRINDER_SELECTED_KEY) || 'df54';
  const sel = document.getElementById('poGrinderSel');
  if (sel) {
    sel.value = PO_GRINDERS[savedGrinder] ? savedGrinder : 'df54';
    sel.addEventListener('change', (e) => seleccionarMolinilloPourover(e.target.value));
  }
  const roastSel = document.getElementById('poRoastOverrideSel');
  if (roastSel) {
    roastSel.value = localStorage.getItem(PO_ROAST_OVERRIDE_KEY) || 'auto';
    roastSel.addEventListener('change', cambiarTuestePourover);
  }
  document.getElementById('btnPoGrindMinus')?.addEventListener('click', () => {
    const id = obtenerMolinilloActivoPo();
    ajustarOffsetMolinilloPo(id, -(PO_GRINDERS[id]?.stepDelta || 1));
  });
  document.getElementById('btnPoGrindPlus')?.addEventListener('click', () => {
    const id = obtenerMolinilloActivoPo();
    ajustarOffsetMolinilloPo(id, PO_GRINDERS[id]?.stepDelta || 1);
  });
  document.getElementById('btnPoResetGrindOffset')?.addEventListener('click', resetearOffsetMolinilloPo);
  renderizarMoliendaPourover();
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PO_GRINDERS,
    PO_GRINDER_ORDER,
    PO_RECIPE_GRIND_BASE,
    normalizarTuestePourover,
    formatearValorMolinilloPo,
    calcularAjustesMolinillosPourover
  };
}
