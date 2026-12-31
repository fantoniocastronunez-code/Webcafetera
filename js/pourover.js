// --- ESTACIÓN DE CAFÉS FILTRADOS / POUR-OVER (V60, ORIGAMI, AEROPRESS) ---
let poPollTimer = null;
let lastPoCurveData = null;

const POUROVER_RECIPES = {
  v60: {
    ratio: 16.0,
    metaTip: '🌡️ 92–94°C · 🫘 Molienda media-fina · V60 clásico equilibrado (~2:55)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 2.5));
      const firstW = Math.round(w * 0.60);
      return [
        { name: '1. Bloom', startSec: 0, endSec: 45, targetW: bloomW, tip: `Vierte hasta ${bloomW}g, swirl suave y deja desgasificar hasta 0:45` },
        { name: '2. Primer Vertido', startSec: 45, endSec: 75, targetW: firstW, tip: `Vierte en espiral constante (4–5 g/s) hasta ${firstW}g` },
        { name: '3. Segundo Vertido', startSec: 75, endSec: 105, targetW: w, tip: `Completa ${w}g antes de 1:45 y gira suavemente` },
        { name: '4. Drawdown', startSec: 105, endSec: 175, targetW: w, tip: `Espera el drenado final (~2:55) con cama plana` }
      ];
    }
  },
  v60_hoff: {
    ratio: 16.7,
    metaTip: '🌡️ 94–97°C · 🫘 Molienda media-fina · 5 pulsos uniformes de Hoffmann (1 taza ~3:00)',
    buildStages: (d, w) => {
      const p = (frac) => Math.round(w * frac);
      return [
        { name: '1. Bloom (20%)', startSec: 0, endSec: 45, targetW: p(0.20), tip: `Vierte ${p(0.20)}g rápido, swirl suave y espera a 0:45` },
        { name: '2. Pulso 40%', startSec: 45, endSec: 70, targetW: p(0.40), tip: `Vierte circular suave hasta ${p(0.40)}g entre 0:45 y 1:00` },
        { name: '3. Pulso 60%', startSec: 70, endSec: 95, targetW: p(0.60), tip: `Sube hasta ${p(0.60)}g manteniendo nivel constante` },
        { name: '4. Pulso 80%', startSec: 95, endSec: 120, targetW: p(0.80), tip: `Lleva el peso a ${p(0.80)}g sin agitar de más` },
        { name: '5. Final + Swirl', startSec: 120, endSec: 180, targetW: w, tip: `Completa ${w}g, haz swirl final suave y drena hasta ~3:00` }
      ];
    }
  },
  v60_46: {
    ratio: 15.0,
    metaTip: '🌡️ 88–92°C · 🫘 Molienda media-gruesa · Tetsu Kasuya 4:6 (40% sabor + 60% fuerza)',
    buildStages: (d, w) => {
      const stepW = Math.round(w / 5);
      return [
        { name: '1. Dulzor/Acidez (20%)', startSec: 0, endSec: 45, targetW: stepW, tip: `Vierte ${stepW}g; menos agua inicial enfatiza dulzor, espera drenar` },
        { name: '2. Balance 40%', startSec: 45, endSec: 90, targetW: stepW * 2, tip: `Sube a ${stepW * 2}g (completa el primer 40% de sabor)` },
        { name: '3. Fuerza I (60%)', startSec: 90, endSec: 135, targetW: stepW * 3, tip: `Primer pulso del 60% hasta ${stepW * 3}g` },
        { name: '4. Fuerza II (80%)', startSec: 135, endSec: 175, targetW: stepW * 4, tip: `Segundo pulso de fuerza hasta ${stepW * 4}g` },
        { name: '5. Final (100%)', startSec: 175, endSec: 215, targetW: w, tip: `Completa ${w}g y deja drenar completo antes de retirar V60` }
      ];
    }
  },
  origami: {
    ratio: 15.5,
    metaTip: '🌡️ 92–94°C · 🫘 Molienda media · Origami 5 pulsos iguales (cono V60 o Wave)',
    buildStages: (d, w) => {
      const stepW = Math.round(w / 5);
      return [
        { name: '1. Bloom Dulce', startSec: 0, endSec: 45, targetW: stepW, tip: `Vierte ${stepW}g suave en espiral y deja desgasificar` },
        { name: '2. Pulso Acidez', startSec: 45, endSec: 90, targetW: stepW * 2, tip: `Sube hasta ${stepW * 2}g con chorro central medio` },
        { name: '3. Pulso Cuerpo', startSec: 90, endSec: 130, targetW: stepW * 3, tip: `Lleva el peso a ${stepW * 3}g manteniendo nivel parejo` },
        { name: '4. Pulso Balance', startSec: 130, endSec: 165, targetW: stepW * 4, tip: `Lleva el peso a ${stepW * 4}g` },
        { name: '5. Pulso Final', startSec: 165, endSec: 210, targetW: w, tip: `Completa ${w}g y deja drenar hasta cama plana` }
      ];
    }
  },
  ori_wave: {
    ratio: 16.0,
    metaTip: '🌡️ 92–94°C · 🫘 Molienda media · Origami con filtro Kalita Wave (3 vertidos dulces)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 3.0));
      const midW = Math.round(w * 0.65);
      return [
        { name: '1. Bloom Wave', startSec: 0, endSec: 45, targetW: bloomW, tip: `Moja suavemente con ${bloomW}g (3x dosis) y espera hasta 0:45` },
        { name: '2. Espiral Dulce', startSec: 45, endSec: 85, targetW: midW, tip: `Vierte en espiral constante sin tocar paredes hasta ${midW}g` },
        { name: '3. Centro & Drenado', startSec: 85, endSec: 165, targetW: w, tip: `Completa ${w}g con chorro central suave y espera ~2:45` }
      ];
    }
  },
  ori_clar: {
    ratio: 16.5,
    metaTip: '🌡️ 93–95°C · 🫘 Molienda media-fina · Origami filtro cónico rápido (máxima claridad floral)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 2.5));
      return [
        { name: '1. Bloom Limpio', startSec: 0, endSec: 40, targetW: bloomW, tip: `Vierte ${bloomW}g suave con mínima agitación hasta 0:40` },
        { name: '2. Vertido Continuo', startSec: 40, endSec: 95, targetW: w, tip: `Chorro continuo central-espiral (4 g/s) hasta ${w}g` },
        { name: '3. Drawdown Rápido', startSec: 95, endSec: 145, targetW: w, tip: `Sin swirl extra: deja caer rápido (~2:25) para alta limpieza` }
      ];
    }
  },
  sw_god: {
    ratio: 15.0,
    metaTip: '🌡️ Paso 1: ~90°C · Paso 2: ~70°C · 🫘 Molienda media-fina · Switch Receta Dios (Kasuya)',
    buildStages: (d, w) => {
      const p1 = Math.round(w * 0.20);
      const p2 = Math.round(w * 0.47);
      return [
        { name: '1. Abierta: Bloom', startSec: 0, endSec: 30, targetW: p1, tip: `VÁLVULA ABIERTA: vierte ${p1}g (~90°C) y deja drenar hasta 0:30` },
        { name: '2. Abierta: Percolado', startSec: 30, endSec: 75, targetW: p2, tip: `VÁLVULA ABIERTA: sube a ${p2}g (~90°C) y deja escurrir a 1:15` },
        { name: '3. Cerrada: Inmersión 70°C', startSec: 75, endSec: 105, targetW: w, tip: `CIERRA VÁLVULA: vierte agua más fría (~70°C) hasta ${w}g` },
        { name: '4. Abre y Drena', startSec: 105, endSec: 180, targetW: w, tip: `ABRE VÁLVULA a 1:45 y deja drenar completo (~3:00)` }
      ];
    }
  },
  sw_imm: {
    ratio: 15.0,
    metaTip: '🌡️ 93–96°C · 🫘 Molienda media · Switch 100% inmersión (cuerpo sedoso y consistencia)',
    buildStages: (d, w) => [
      { name: '1. Cerrada: Llenado', startSec: 0, endSec: 25, targetW: w, tip: `VÁLVULA CERRADA: vierte rápido los ${w}g empapando todo el café` },
      { name: '2. Inmersión', startSec: 25, endSec: 120, targetW: w, tip: `Mantén válvula cerrada; rompe costra/swirl suave a 1:30` },
      { name: '3. Abre y Drena', startSec: 120, endSec: 195, targetW: w, tip: `ABRE VÁLVULA a 2:00 y deja filtrar limpio hasta ~3:15` }
    ]
  },
  sw_hyb: {
    ratio: 16.0,
    metaTip: '🌡️ 93°C · 🫘 Molienda media-fina · Switch Híbrido 50/50 (bloom inmersión + percolación + inmersión)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 3.0));
      const midW = Math.round(w * 0.60);
      return [
        { name: '1. Cerrada: Bloom', startSec: 0, endSec: 45, targetW: bloomW, tip: `VÁLVULA CERRADA: vierte ${bloomW}g, mezcla suave y espera a 0:45` },
        { name: '2. Abierta: Percola 60%', startSec: 45, endSec: 90, targetW: midW, tip: `ABRE VÁLVULA y vierte en espiral lento hasta ${midW}g` },
        { name: '3. Cerrada: Inmersión', startSec: 90, endSec: 135, targetW: w, tip: `CIERRA VÁLVULA al 1:30, completa ${w}g y reposa hasta 2:15` },
        { name: '4. Abre y Finaliza', startSec: 135, endSec: 175, targetW: w, tip: `ABRE VÁLVULA a 2:15 y espera drenado completo (~2:55)` }
      ];
    }
  },
  sw_cc: {
    ratio: 16.0,
    metaTip: '🌡️ 93°C · 🫘 Molienda media · Switch Coffee Chronicler (mitad abierta + mitad inmersión)',
    buildStages: (d, w) => {
      const halfW = Math.round(w * 0.50);
      return [
        { name: '1. Abierta: Mitad (50%)', startSec: 0, endSec: 45, targetW: halfW, tip: `VÁLVULA ABIERTA: vierte rápido hasta ${halfW}g y deja bajar a 0:45` },
        { name: '2. Cerrada: Completa 100%', startSec: 45, endSec: 120, targetW: w, tip: `CIERRA VÁLVULA a 0:45, llena hasta ${w}g y deja en inmersión a 2:00` },
        { name: '3. Abre y Drawdown', startSec: 120, endSec: 170, targetW: w, tip: `ABRE VÁLVULA a 2:00 y drena hasta ~2:50 con cama pareja` }
      ];
    }
  },
  b75_fast: {
    ratio: 15.5,
    metaTip: '🌡️ 92–94°C · 🫘 Molienda media-fina · Timemore B75 cama plana ultra-rápida (~2:15)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 3.0));
      const midW = Math.round(w * 0.65);
      return [
        { name: '1. Bloom Plano', startSec: 0, endSec: 35, targetW: bloomW, tip: `Vierte ${bloomW}g cubriendo toda la cama plana; espera a 0:35` },
        { name: '2. Vertido Circular', startSec: 35, endSec: 65, targetW: midW, tip: `Vierte concéntrico suave hasta ${midW}g (B75 drena muy rápido)` },
        { name: '3. Pulso Final', startSec: 65, endSec: 95, targetW: w, tip: `Completa ${w}g en espiral pareja antes de 1:35` },
        { name: '4. Drawdown B75', startSec: 95, endSec: 135, targetW: w, tip: `Drenado veloz (~2:15): dulzor limpio y sin astringencia` }
      ];
    }
  },
  b75_4p: {
    ratio: 16.0,
    metaTip: '🌡️ 93°C · 🫘 Molienda fina-media · B75 4 pulsos (claridad + dulzor en tuestes claros)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 2.5));
      const p2 = Math.round(w * 0.55);
      const p3 = Math.round(w * 0.80);
      return [
        { name: '1. Bloom', startSec: 0, endSec: 40, targetW: bloomW, tip: `Vierte ${bloomW}g + swirl ligero y espera hasta 0:40` },
        { name: '2. Pulso 55%', startSec: 40, endSec: 70, targetW: p2, tip: `Sube hasta ${p2}g en círculos del centro hacia afuera` },
        { name: '3. Pulso 80%', startSec: 70, endSec: 100, targetW: p3, tip: `Vierte suave al centro hasta ${p3}g` },
        { name: '4. Final 100%', startSec: 100, endSec: 155, targetW: w, tip: `Completa ${w}g y deja drenar parejo hasta ~2:35` }
      ];
    }
  },
  b75_mel: {
    ratio: 15.0,
    metaTip: '🌡️ 91–93°C · 🫘 Molienda fina-media · B75 2 vertidos concentrados (alta dulzura y cuerpo)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 3.0));
      return [
        { name: '1. Bloom Generoso', startSec: 0, endSec: 40, targetW: bloomW, tip: `Vierte ${bloomW}g (3x), swirl suave para nivelar cama` },
        { name: '2. Vertido Único Lento', startSec: 40, endSec: 100, targetW: w, tip: `Vertido continuo central/pequeños círculos (3–4 g/s) hasta ${w}g` },
        { name: '3. Drawdown', startSec: 100, endSec: 140, targetW: w, tip: `Swirl mínimo y deja drenar completo (~2:20)` }
      ];
    }
  },
  aeropress: {
    ratio: 13.0,
    metaTip: '🌡️ 90–93°C · 🫘 Molienda media-fina · AeroPress clásica estándar balanceada',
    buildStages: (d, w) => [
      { name: '1. Vertido Total', startSec: 0, endSec: 25, targetW: w, tip: `Vierte los ${w}g rápido mojando toda la molienda` },
      { name: '2. Inmersión', startSec: 25, endSec: 90, targetW: w, tip: `Pon el émbolo para crear vacío, swirl suave a 1:00` },
      { name: '3. Presión Suave', startSec: 90, endSec: 125, targetW: w, tip: `Presiona con peso constante durante 30–35s hasta el siseo` }
    ]
  },
  ap_hoff: {
    ratio: 18.0,
    metaTip: '🌡️ 95–99°C · 🫘 Molienda fina-media · AeroPress James Hoffmann (taza limpia estilo filtro)',
    buildStages: (d, w) => [
      { name: '1. Llenado Rápido', startSec: 0, endSec: 25, targetW: w, tip: `Vierte ${w}g sin revolver y sella inmediatamente con el émbolo` },
      { name: '2. Espera + Swirl 2:00', startSec: 25, endSec: 150, targetW: w, tip: `A los 2:00 gira suavemente la AeroPress y deja decantar hasta 2:30` },
      { name: '3. Presión Lenta', startSec: 150, endSec: 185, targetW: w, tip: `Presiona muy suave en 30s (para antes del siseo si buscas más limpieza)` }
    ]
  },
  ap_inv: {
    ratio: 10.0,
    metaTip: '🌡️ 92°C · 🫘 Molienda media-fina · AeroPress Invertida concentrada (cuerpo intenso / tipo espresso)',
    buildStages: (d, w) => {
      const bloomW = Math.min(w, Math.round(d * 3.0));
      return [
        { name: '1. Invertida: Bloom', startSec: 0, endSec: 30, targetW: bloomW, tip: `En invertida: vierte ${bloomW}g y revuelve enérgico 10–15s` },
        { name: '2. Llenar + Tapar', startSec: 30, endSec: 85, targetW: w, tip: `Completa ${w}g, coloca tapa con filtro enjuagado y espera a 1:25` },
        { name: '3. Voltear y Presionar', startSec: 85, endSec: 125, targetW: w, tip: `Voltea con cuidado sobre la taza y presiona constante 35s` }
      ];
    }
  },
  ap_ice: {
    ratio: 14.0,
    defaultIced: true,
    metaTip: '🌡️ ~94°C · 🫘 Molienda fina-media · AeroPress Iced / Flash Brew sobre hielo en el vaso',
    buildStages: (d, hotW) => [
      { name: '1. Vertido Caliente', startSec: 0, endSec: 25, targetW: hotW, tip: `Vierte ${hotW}g de agua caliente en AeroPress` },
      { name: '2. Agitar + Inmersión', startSec: 25, endSec: 90, targetW: hotW, tip: `Revuelve 10s, pon émbolo y deja infusionar hasta 1:30` },
      { name: '3. Press sobre Hielo', startSec: 90, endSec: 125, targetW: hotW, tip: `Presiona 30s directo sobre el hielo del vaso y agita` }
    ]
  },
  custom: {
    ratio: 0,
    metaTip: '⚙️ Modo libre: define manualmente tu dosis de café, agua objetivo y curva en vivo',
    buildStages: (d, w) => [
      { name: 'Vertido Libre', startSec: 0, endSec: 180, targetW: w, tip: `Objetivo libre hasta ${w}g (${(w / d).toFixed(1)}:1)` }
    ]
  }
};

function obtenerBalanceHieloPourover(method, dose, totalWater) {
  const total = Math.max(50, Number(totalWater || 240));
  const d = Math.max(5, Number(dose || 15));
  const icedSw = document.getElementById('poIcedSwitch');
  const iceSel = document.getElementById('poIcePctSel');
  const iced = icedSw ? Boolean(icedSw.checked) : (localStorage.getItem('po_iced_enabled') === '1');
  const rawPct = parseFloat(iceSel ? iceSel.value : (localStorage.getItem('po_ice_pct') || '40'));
  const icePct = (Number.isFinite(rawPct) && rawPct >= 20 && rawPct <= 60) ? rawPct : 40;
  const iceWater = iced ? Math.round(total * (icePct / 100)) : 0;
  const pourWater = iced ? Math.max(40, Math.round(total - iceWater)) : Math.round(total);
  return {
    iced,
    icePct,
    dose: d,
    totalWater: Math.round(total),
    iceWater,
    pourWater
  };
}

function actualizarResumenHieloPourover(split) {
  const s = split || obtenerBalanceHieloPourover();
  const iceSel = document.getElementById('poIcePctSel');
  const infoEl = document.getElementById('poIcedSplitInfo');
  if (iceSel) iceSel.hidden = !s.iced;
  if (infoEl) {
    infoEl.hidden = !s.iced;
    if (s.iced) {
      const imp = (typeof obtenerRecetaImportadaPourover === 'function')
        ? obtenerRecetaImportadaPourover()
        : null;
      const hintTxt = imp
        ? 'Variación JSON activa: molienda, temperatura, caudal y tiempos ya ajustados para hielo · tara con el hielo puesto'
        : 'Ajuste barista: muele ~15–20% más fino · sube +1–2°C el agua · tara con el hielo ya puesto';
      infoEl.innerHTML =
        `🧊 Hielo en jarra: <b style="color:#7dd3fc;">${s.iceWater}g</b> (${s.icePct}%) · 🔥 Agua caliente a verter: <b style="color:#fbbf24;">${s.pourWater}g</b> (${100 - s.icePct}%)<br>` +
        `<span style="color:#94a3b8;">${hintTxt}</span>`;
    }
  }
}

function alternarModoHieloPourover() {
  const icedSw = document.getElementById('poIcedSwitch');
  const isIced = Boolean(icedSw && icedSw.checked);
  localStorage.setItem('po_iced_enabled', isIced ? '1' : '0');
  if (!(typeof poImportingSyncLock !== 'undefined' && poImportingSyncLock) &&
      typeof sincronizarHieloDesdeSidebarRecetaImportada === 'function' &&
      typeof obtenerRecetaImportadaPourover === 'function' &&
      obtenerRecetaImportadaPourover()) {
    const iceSel = document.getElementById('poIcePctSel');
    const pct = parseFloat(iceSel ? iceSel.value : '40') || 40;
    sincronizarHieloDesdeSidebarRecetaImportada(isIced, pct);
    return;
  }
  enviarConfigPourover(false);
}

function cambiarModoHieloPourover() {
  const iceSel = document.getElementById('poIcePctSel');
  const pct = parseFloat(iceSel ? iceSel.value : '40') || 40;
  if (iceSel) localStorage.setItem('po_ice_pct', String(iceSel.value));
  if (!(typeof poImportingSyncLock !== 'undefined' && poImportingSyncLock) &&
      typeof sincronizarHieloDesdeSidebarRecetaImportada === 'function' &&
      typeof obtenerRecetaImportadaPourover === 'function' &&
      obtenerRecetaImportadaPourover()) {
    const icedSw = document.getElementById('poIcedSwitch');
    sincronizarHieloDesdeSidebarRecetaImportada(Boolean(icedSw && icedSw.checked), pct);
    return;
  }
  enviarConfigPourover(false);
}

function obtenerEtapasFiltrado(method, dose, totalWater, icedOverride = null) {
  const d = Math.max(5, Number(dose || 15));
  const split = icedOverride || obtenerBalanceHieloPourover(method, d, totalWater);
  const imp = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  if (imp && typeof escalarEtapasRecetaImportada === 'function') {
    return escalarEtapasRecetaImportada(imp, split.pourWater, split);
  }
  const rec = POUROVER_RECIPES[method] || POUROVER_RECIPES.v60;
  const stages = rec.buildStages(d, split.pourWater);
  if (split.iced && stages.length > 0) {
    stages[0] = {
      ...stages[0],
      tip: `🧊 Hielo ${split.iceWater}g en jarra (tara a 0.0g) · ${stages[0].tip}`
    };
  }
  return stages;
}

function actualizarTipRecetaFiltrado(method, split = null) {
  const tipEl = document.getElementById('poRecipeMetaTip');
  if (!tipEl) return;
  const rec = POUROVER_RECIPES[method] || POUROVER_RECIPES.v60;
  const s = split || obtenerBalanceHieloPourover(method);
  actualizarResumenHieloPourover(s);
  const grindSnippet = (typeof obtenerResumenMoliendaPouroverParaTip === 'function')
    ? ` · ⚙️ ${obtenerResumenMoliendaPouroverParaTip(method, s.iced)}`
    : '';
  const imp = (typeof obtenerRecetaImportadaPourover === 'function')
    ? obtenerRecetaImportadaPourover()
    : null;
  if (imp) {
    const parts = ['📄 JSON'];
    if (imp._variant && imp._variant.isModified && imp._variant.cups) {
      parts.push(`☕ ${imp._variant.cups}T`);
    }
    if (imp.brew.tempC !== null) parts.push(`🌡️ ${imp.brew.tempC}°C`);
    if (imp.method.dripper) parts.push(imp.method.dripper);
    if (imp.method.filter) parts.push(imp.method.filter);
    if (imp.brew.targetTimeSec > 0) parts.push(`~${formatearMinSeg(imp.brew.targetTimeSec).slice(0, -2)}`);
    tipEl.textContent = `${parts.join(' · ')}${grindSnippet}` +
      (s.iced ? ` · 🧊 Flash Brew (${s.pourWater}g cal. + ${s.iceWater}g hielo)` : '');
  } else {
    tipEl.textContent = s.iced
      ? `${rec.metaTip}${grindSnippet} · 🧊 Flash Brew (${s.pourWater}g cal. + ${s.iceWater}g hielo · muele -16% más fino)`
      : `${rec.metaTip}${grindSnippet}`;
  }
  if (typeof renderizarMoliendaPourover === 'function') {
    renderizarMoliendaPourover();
  }
}

function formatearMinSeg(sec) {
  const s = Math.max(0, Number(sec || 0));
  const m = Math.floor(s / 60);
  const rem = (s - m * 60).toFixed(1).padStart(4, '0');
  return `${m}:${rem}`;
}

function cambiarRecetaFiltrado(recalcularRatioDefault, onlyPreview = false) {
  if (recalcularRatioDefault && !(typeof poImportingSyncLock !== 'undefined' && poImportingSyncLock) &&
      typeof obtenerRecetaImportadaPourover === 'function' && obtenerRecetaImportadaPourover()) {
    limpiarRecetaImportadaPourover(true);
  }
  const methodEl = document.getElementById('poMethodSel');
  const method = methodEl ? methodEl.value : 'v60';
  const dose = parseFloat(String(document.getElementById('poDoseInp')?.value || '15').replace(',', '.')) || 15.0;
  const waterEl = document.getElementById('poWaterInp');
  const icedSw = document.getElementById('poIcedSwitch');
  const rec = POUROVER_RECIPES[method];
  if (recalcularRatioDefault && rec && rec.ratio > 0 && waterEl) {
    waterEl.value = Math.round(dose * rec.ratio);
  }
  if (recalcularRatioDefault && rec && rec.defaultIced && icedSw && !icedSw.checked) {
    icedSw.checked = true;
    localStorage.setItem('po_iced_enabled', '1');
  }
  localStorage.setItem('po_selected_method', method);
  localStorage.setItem('po_dose_val', String(dose));
  if (waterEl) localStorage.setItem('po_water_val', String(waterEl.value));
  enviarConfigPourover(onlyPreview);
}

function enviarConfigPourover(onlyPreview = false) {
  const method = document.getElementById('poMethodSel')?.value || 'v60';
  const dose = parseFloat(String(document.getElementById('poDoseInp')?.value || '15').replace(',', '.')) || 15.0;
  const totalWater = parseFloat(String(document.getElementById('poWaterInp')?.value || '240').replace(',', '.')) || 240;
  const split = obtenerBalanceHieloPourover(method, dose, totalWater);
  actualizarTipRecetaFiltrado(method, split);
  localStorage.setItem('po_selected_method', method);
  localStorage.setItem('po_dose_val', String(dose));
  localStorage.setItem('po_water_val', String(totalWater));
  if (!onlyPreview && typeof ikapeOnline !== 'undefined' && ikapeOnline) {
    fetch(`http://192.168.1.190/pouroverCmd?action=config&method=${encodeURIComponent(method)}&dose=${dose}&water=${split.pourWater}`).catch(() => { });
  }
  if (!onlyPreview && typeof enviarRecetaPouroverAHmi === 'function' &&
      !(typeof obtenerRecetaImportadaPourover === 'function' && obtenerRecetaImportadaPourover())) {
    const rec = POUROVER_RECIPES[method] || POUROVER_RECIPES.v60;
    const stages = obtenerEtapasFiltrado(method, dose, totalWater, split);
    const beanSel = document.getElementById('poBeanSel');
    const beanName = beanSel && beanSel.selectedIndex >= 0 ? String(beanSel.options[beanSel.selectedIndex].text || '').replace(/\s*\(.*$/, '') : '';
    const lastEnd = stages.length ? Number(stages[stages.length - 1].endSec || 165) : 165;
    enviarRecetaPouroverAHmi({
      isCustomJson: 0,
      id: method,
      title: String(rec.name || method).slice(0, 47),
      beanName: beanName.slice(0, 35),
      dripper: String(rec.name || method).slice(0, 27),
      methodId: String(method).slice(0, 15),
      doseG: Number(dose),
      totalWaterG: Number(totalWater),
      pourWaterG: Number(split.pourWater),
      iceWaterG: split.iced ? Number(split.iceWater) : 0,
      iced: split.iced ? 1 : 0,
      icePct: split.iced ? Math.round(Number(split.icePct || 40)) : 0,
      tempC: 93,
      targetTimeSec: Math.max(30, Math.round(lastEnd)),
      flowMinGs: 3.0,
      flowMaxGs: 4.5,
      grinderHint: (typeof obtenerResumenMoliendaPouroverParaTip === 'function' ? obtenerResumenMoliendaPouroverParaTip(method, split.iced) : '').slice(0, 39),
      waterHint: '39 KH / 69 GH',
      stages: stages.slice(0, 10).map((s) => ({
        name: String(s.name || 'Etapa').slice(0, 27),
        startSec: Math.max(0, Math.round(Number(s.startSec || 0))),
        pourEndSec: Math.max(0, Math.round(Number(s.pourEndSec || s.startSec || 0))),
        endSec: Math.max(0, Math.round(Number(s.endSec || (Number(s.startSec || 0) + 30)))),
        pourG: Number(Number(s.pourG || 0).toFixed(1)),
        targetW: Number(Number(s.targetW || 0).toFixed(1)),
        valve: s.valve === 'open' ? 1 : (s.valve === 'closed' ? 2 : 0),
        tempC: 93,
        flowGs: String(s.flowGs || '').slice(0, 15),
        technique: String(s.technique || '').slice(0, 35),
        tip: String(s.tip || '').slice(0, 87)
      }))
    }, false);
  }
  renderizarVistaPourover(lastPoCurveData || { state: 0, elapsed: 0, currentWeight: 0, currentFlow: 0, weight: [], flow: [] });
}

// --- CALCULADORA DE MINERALIZACIÓN DE AGUA RO PARA CAFÉ (GOTARIO A KH + GOTARIO B GH) ---
// Base Ósmosis Inversa (RO) sin calcio = 0 sarro en termobloque + control exacto de KH/GH.
// Stock A: 2.5g NaHCO3 / 50g (50 mg/g). Factor CaCO3 eq = 50.04 / 84.01 ≈ 0.5956
// Stock B: 5.0g MgSO4·7H2O / 50g (100 mg/g). Factor CaCO3 eq = 100.09 / 246.47 ≈ 0.4061
const PO_WATER_PROFILES = {
  clarity: { label: 'Filtrados Alta Claridad RO (39 KH / 69 GH)', kh: 39, gh: 69 },
  floral: { label: 'Filtrados Ligera / Floral RO (30 KH / 55 GH)', kh: 30, gh: 55 },
  balanced: { label: 'Filtrados Balance / Dulzor RO (40 KH / 80 GH)', kh: 40, gh: 80 },
  espresso: { label: 'Espresso RO Cero Sarro (45 KH / 65 GH)', kh: 45, gh: 65 },
  custom: { label: 'Personalizado RO', kh: null, gh: null }
};

function calcularGotasAguaHervidor(opts = {}) {
  const volMl = Math.max(50, parseFloat(String(opts.volMl ?? document.getElementById('poKettleVolInp')?.value ?? '800').replace(',', '.')) || 800);
  const dropG = Math.max(0.01, parseFloat(String(opts.dropG ?? document.getElementById('poDropWeightInp')?.value ?? '0.05').replace(',', '.')) || 0.05);
  const targetKh = Math.max(0, parseFloat(String(opts.targetKh ?? document.getElementById('poTargetKhInp')?.value ?? '39').replace(',', '.')) || 0);
  const targetGh = Math.max(0, parseFloat(String(opts.targetGh ?? document.getElementById('poTargetGhInp')?.value ?? '69').replace(',', '.')) || 0);
  const baseKh = Math.max(0, parseFloat(String(opts.baseKh ?? document.getElementById('poBaseKhInp')?.value ?? '0').replace(',', '.')) || 0);
  const baseGh = Math.max(0, parseFloat(String(opts.baseGh ?? document.getElementById('poBaseGhInp')?.value ?? '0').replace(',', '.')) || 0);
  const profileId = String(opts.profileId ?? document.getElementById('poWaterProfileSel')?.value ?? 'clarity');

  // ppm de CaCO3 por gota en volMl
  const mgPerDropA = dropG * 50.0;
  const mgPerDropB = dropG * 100.0;
  const khPerDrop = (mgPerDropA * 0.5956) * (1000.0 / volMl);
  const ghPerDrop = (mgPerDropB * 0.4061) * (1000.0 / volMl);

  const needKh = Math.max(0, targetKh - baseKh);
  const needGh = Math.max(0, targetGh - baseGh);
  const dropsA = khPerDrop > 0 ? Math.round(needKh / khPerDrop) : 0;
  const dropsB = ghPerDrop > 0 ? Math.round(needGh / ghPerDrop) : 0;

  const addedKh = Math.round(dropsA * khPerDrop);
  const addedGh = Math.round(dropsB * ghPerDrop);
  const actualKh = Math.round(baseKh + (dropsA * khPerDrop));
  const actualGh = Math.round(baseGh + (dropsB * ghPerDrop));
  const totalMgA = dropsA * mgPerDropA;
  const totalMgB = dropsB * mgPerDropB;
  const approxTds = actualKh + actualGh;

  return {
    profileId,
    profileLabel: (PO_WATER_PROFILES[profileId] && PO_WATER_PROFILES[profileId].label) || 'Personalizado RO',
    volMl: Math.round(volMl),
    dropG,
    baseKh,
    baseGh,
    targetKh,
    targetGh,
    dropsA,
    dropsB,
    mgPerDropA,
    mgPerDropB,
    totalMgA,
    totalMgB,
    khPerDrop,
    ghPerDrop,
    addedKh,
    addedGh,
    actualKh,
    actualGh,
    approxTds
  };
}

function seleccionarPerfilAguaPourover() {
  const sel = document.getElementById('poWaterProfileSel');
  const pid = sel ? sel.value : 'clarity';
  const prof = PO_WATER_PROFILES[pid];
  if (prof && prof.kh !== null && prof.gh !== null) {
    const khEl = document.getElementById('poTargetKhInp');
    const ghEl = document.getElementById('poTargetGhInp');
    if (khEl) khEl.value = String(prof.kh);
    if (ghEl) ghEl.value = String(prof.gh);
  }
  if (pid === 'custom') {
    const det = document.getElementById('poWaterAdvancedDetails');
    if (det) det.open = true;
  }
  actualizarCalculadoraAguaPourover();
}

function marcarAguaPersonalizadaPourover() {
  const sel = document.getElementById('poWaterProfileSel');
  if (sel) sel.value = 'custom';
  actualizarCalculadoraAguaPourover();
}

function fijarVolumenHervidor(ml) {
  const volEl = document.getElementById('poKettleVolInp');
  if (volEl) volEl.value = String(ml);
  actualizarCalculadoraAguaPourover();
}

function actualizarCalculadoraAguaPourover() {
  const res = calcularGotasAguaHervidor();
  const aVal = document.getElementById('poDropsAVal');
  const aSub = document.getElementById('poDropsASub');
  const bVal = document.getElementById('poDropsBVal');
  const bSub = document.getElementById('poDropsBSub');
  const tdsBadge = document.getElementById('poWaterTdsBadge');
  const hintEl = document.getElementById('poWaterFormulaHint');

  if (aVal) aVal.textContent = `${res.dropsA} ${res.dropsA === 1 ? 'gota' : 'gotas'}`;
  if (aSub) aSub.textContent = `~${res.totalMgA.toFixed(1)} mg · ~${res.actualKh} ppm KH (${res.khPerDrop.toFixed(1)}/gota)`;
  if (bVal) bVal.textContent = `${res.dropsB} ${res.dropsB === 1 ? 'gota' : 'gotas'}`;
  if (bSub) bSub.textContent = `~${res.totalMgB.toFixed(1)} mg · ~${res.actualGh} ppm GH (${res.ghPerDrop.toFixed(1)}/gota)`;
  if (tdsBadge) tdsBadge.textContent = `~${res.approxTds} ppm`;
  if (hintEl) {
    const baseTxt = (res.baseKh > 0 || res.baseGh > 0) ? `Base RO ${res.baseKh}/${res.baseGh} ppm` : 'Agua base RO (0 sarro CaCO3)';
    hintEl.textContent = `${baseTxt} · ${res.volMl} ml · Gotero ${res.dropG.toFixed(3).replace(/0$/, '')} g/gota (${res.mgPerDropA.toFixed(1)} mg A / ${res.mgPerDropB.toFixed(1)} mg B)`;
  }

  localStorage.setItem('po_water_chem', JSON.stringify({
    profileId: res.profileId,
    volMl: res.volMl,
    dropG: res.dropG,
    baseKh: res.baseKh,
    baseGh: res.baseGh,
    targetKh: res.targetKh,
    targetGh: res.targetGh
  }));
  if (typeof programarSyncEcosistema === 'function') programarSyncEcosistema('poWaterChem');
}

function cargarConfigAguaPourover() {
  try {
    const saved = JSON.parse(localStorage.getItem('po_water_chem') || 'null');
    if (saved && typeof saved === 'object') {
      if (saved.profileId && document.getElementById('poWaterProfileSel')) {
        document.getElementById('poWaterProfileSel').value = PO_WATER_PROFILES[saved.profileId] ? saved.profileId : 'clarity';
      }
      if (saved.volMl && document.getElementById('poKettleVolInp')) document.getElementById('poKettleVolInp').value = String(saved.volMl);
      if (saved.dropG && document.getElementById('poDropWeightInp')) document.getElementById('poDropWeightInp').value = String(saved.dropG);
      if (saved.baseKh !== undefined && document.getElementById('poBaseKhInp')) document.getElementById('poBaseKhInp').value = String(saved.baseKh);
      if (saved.baseGh !== undefined && document.getElementById('poBaseGhInp')) document.getElementById('poBaseGhInp').value = String(saved.baseGh);
      if (saved.targetKh !== undefined && document.getElementById('poTargetKhInp')) document.getElementById('poTargetKhInp').value = String(saved.targetKh);
      if (saved.targetGh !== undefined && document.getElementById('poTargetGhInp')) document.getElementById('poTargetGhInp').value = String(saved.targetGh);
    }
  } catch { }
  actualizarCalculadoraAguaPourover();
}

let currentMainView = 'espresso'; // 'espresso' | 'pourover'
let poSelectedBeanId = localStorage.getItem('po_selected_bean_id') !== null
  ? Number(localStorage.getItem('po_selected_bean_id'))
  : null;
let poDeductedForRun = false;
let poPrevState = 0;

function poblarSelectorGranosPourover() {
  const sel = document.getElementById('poBeanSel');
  if (!sel) return;
  const allBeans = Array.isArray(vaultBeansCache) ? vaultBeansCache : [];
  const sortedBeans = [...allBeans].sort((a, b) => {
    const af = parsearProcesoYTipoGrano(a).isFilter ? 0 : 1;
    const bf = parsearProcesoYTipoGrano(b).isFilter ? 0 : 1;
    return af - bf;
  });
  const availableBeans = sortedBeans.filter((b) => Number(b.remGrams || 0) > 0.05);

  sel.innerHTML = '';
  const noneOpt = document.createElement('option');
  noneOpt.value = '';
  noneOpt.textContent = allBeans.length === 0
    ? 'Sin bolsas en caché (conecta .190)'
    : '-- Sin descontar de la bóveda --';
  sel.appendChild(noneOpt);

  sortedBeans.forEach((b) => {
    const rem = Math.max(0, Number(b.remGrams || 0));
    const isFilter = parsearProcesoYTipoGrano(b).isFilter;
    const isAct = !isFilter && Number(b.id) === Number(vaultActiveBeanId);
    const opt = document.createElement('option');
    opt.value = String(b.id);
    const typePrefix = isFilter ? '🫖 ' : '☕ ';
    opt.textContent = `${typePrefix}${isAct ? '★ ' : ''}${b.name} (${rem.toFixed(1)}g disp.)${rem <= 0.05 ? ' · Agotado' : ''}`;
    if (rem <= 0.05 && Number(b.id) !== poSelectedBeanId) {
      opt.disabled = true;
    }
    sel.appendChild(opt);
  });

  const hasChosen = poSelectedBeanId !== null && allBeans.some((b) => Number(b.id) === Number(poSelectedBeanId));
  if (!hasChosen) {
    const firstFilterAvail = availableBeans.find((b) => parsearProcesoYTipoGrano(b).isFilter);
    const actOk = availableBeans.find((b) => Number(b.id) === Number(vaultActiveBeanId));
    if (firstFilterAvail) poSelectedBeanId = Number(firstFilterAvail.id);
    else if (actOk) poSelectedBeanId = Number(actOk.id);
    else if (availableBeans.length > 0) poSelectedBeanId = Number(availableBeans[0].id);
    else poSelectedBeanId = null;
  }

  sel.value = (poSelectedBeanId !== null) ? String(poSelectedBeanId) : '';
  actualizarPreviewDescuentoPourover();
  if (typeof renderizarMoliendaPourover === 'function') {
    renderizarMoliendaPourover();
  }
  const activeMethod = document.getElementById('poMethodSel')?.value || 'v60';
  actualizarTipRecetaFiltrado(activeMethod);
}

function seleccionarGranoPourover() {
  const sel = document.getElementById('poBeanSel');
  if (!sel) return;
  poSelectedBeanId = (sel.value === '') ? null : Number(sel.value);
  if (poSelectedBeanId !== null) {
    localStorage.setItem('po_selected_bean_id', String(poSelectedBeanId));
  } else {
    localStorage.removeItem('po_selected_bean_id');
  }
  actualizarPreviewDescuentoPourover();
  if (typeof renderizarMoliendaPourover === 'function') {
    renderizarMoliendaPourover();
  }
  const activeMethod = document.getElementById('poMethodSel')?.value || 'v60';
  actualizarTipRecetaFiltrado(activeMethod);
}

function actualizarPreviewDescuentoPourover() {
  const infoEl = document.getElementById('poBeanStockInfo');
  const fillEl = document.getElementById('poBeanStockFill');
  const badgeEl = document.getElementById('poBeanKpiBadge');
  const btnDeduct = document.getElementById('btnPoDeductNow');
  const dose = Math.max(1, parseFloat(document.getElementById('poDoseInp')?.value || '15') || 15);
  const allBeans = Array.isArray(vaultBeansCache) ? vaultBeansCache : [];
  const bean = (poSelectedBeanId !== null)
    ? allBeans.find((b) => Number(b.id) === Number(poSelectedBeanId))
    : null;

  if (!bean) {
    if (badgeEl) badgeEl.textContent = 'Sin bolsa';
    if (infoEl) infoEl.innerHTML = 'Selecciona una bolsa de tu bóveda para llevar el control real de gramos.';
    if (fillEl) fillEl.style.inlineSize = '0%';
    if (btnDeduct) {
      btnDeduct.disabled = true;
      btnDeduct.textContent = `➖ Descontar ${dose.toFixed(1)}g`;
    }
    return;
  }

  const initG = Math.max(1, Number(bean.initGrams || 250));
  const remG = Math.max(0, Number(bean.remGrams || 0));
  const afterG = Math.max(0, Number((remG - dose).toFixed(1)));
  const pct = Math.max(0, Math.min(100, (remG / initG) * 100));
  const prepsLeft = Math.floor(remG / dose);

  if (badgeEl) badgeEl.textContent = bean.name;
  if (fillEl) {
    fillEl.style.inlineSize = `${pct.toFixed(1)}%`;
    fillEl.style.background = pct < 20
      ? '#ef4444'
      : 'linear-gradient(90deg, var(--accent), var(--gold))';
  }
  if (infoEl) {
    const fresh = calcularFrescuraPostTueste(bean.roastDate);
    const freshTxt = fresh.days !== null ? ` · ${escapeHtmlSafe(fresh.label)}` : '';
    const ext = obtenerMetaExtendidaGrano(bean, dose, initG);
    const metaParts = [];
    if (ext.origin) metaParts.push(`📍 ${escapeHtmlSafe(ext.origin)}`);
    if (ext.altitude) metaParts.push(`⛰️ ${escapeHtmlSafe(/msnm/i.test(ext.altitude) ? ext.altitude : `${ext.altitude} msnm`)}`);
    if (ext.scaScore !== null) metaParts.push(`★ ${escapeHtmlSafe(ext.scaScore)} SCA`);
    if (ext.cupCost !== null) metaParts.push(`💰 ${formatearPrecioCoffee(ext.cupCost)}/taza`);
    const metaLine = metaParts.length ? `<div style="color:#cbd5e1; margin-top:2px;">${metaParts.join(' · ')}</div>` : '';
    const notesLine = ext.notes ? `<div style="color:#fde68a; margin-top:2px;">🫐 ${escapeHtmlSafe(ext.notes)}</div>` : '';
    const statusTxt = poDeductedForRun
      ? `<span style="color:var(--success); font-weight:700;">✔ Dosis de esta extracción descontada</span>`
      : `Tras descontar <b>${dose.toFixed(1)}g</b> → quedarán <b style="color:${afterG <= 0.05 ? '#f87171' : '#fbbf24'};">${afterG.toFixed(1)}g</b>`;
    infoEl.innerHTML = `Stock: <b>${remG.toFixed(1)}g</b> / ${initG.toFixed(0)}g (~${prepsLeft} prep.)${freshTxt}${metaLine}${notesLine}<br>${statusTxt}`;
  }
  if (btnDeduct) {
    btnDeduct.disabled = (remG <= 0.01);
    btnDeduct.textContent = poDeductedForRun
      ? `✔ ${dose.toFixed(1)}g descontados`
      : `➖ Descontar ${dose.toFixed(1)}g ahora`;
  }
}

function descontarGramosBovedaPourover(manual = false) {
  if (!manual && poDeductedForRun) return Promise.resolve(false);
  const allBeans = Array.isArray(vaultBeansCache) ? vaultBeansCache : [];
  const bean = (poSelectedBeanId !== null)
    ? allBeans.find((b) => Number(b.id) === Number(poSelectedBeanId))
    : null;
  if (!bean) {
    if (manual) mostrarToastIkape('Elige primero una bolsa de la Bóveda de Cafés', '#f59e0b');
    return Promise.resolve(false);
  }

  const dose = Math.max(0.5, parseFloat(document.getElementById('poDoseInp')?.value || '15') || 15);
  const curRem = Math.max(0, Number(bean.remGrams || 0));
  if (curRem <= 0.01) {
    if (manual) mostrarToastIkape(`La bolsa «${bean.name}» ya está agotada (0.0g)`, '#ef4444');
    return Promise.resolve(false);
  }

  const usedG = Math.min(curRem, dose);
  const newRem = Math.max(0, Number((curRem - usedG).toFixed(1)));
  const newCups = Math.max(0, Number(bean.cups || 0)) + 1;

  bean.remGrams = newRem;
  bean.cups = newCups;
  const cupKey = claveGranoTazas(bean);
  if (cupKey) {
    beanRealCupsMap[cupKey] = Math.max(Number(beanRealCupsMap[cupKey] || 0) + 1, newCups);
    localStorage.setItem('ikape_bean_real_cups', JSON.stringify(beanRealCupsMap));
  }
  poDeductedForRun = true;
  localStorage.setItem('ikape_beans_vault_cache', JSON.stringify(vaultBeansCache));
  poblarSelectorGranosPourover();
  renderizarTarjetasBoveda();
  actualizarResumenGranoActivoDashboard();

  const params = new URLSearchParams({
    id: String(bean.id),
    remGrams: newRem.toFixed(1),
    cups: String(newCups)
  });
  return fetch(`http://192.168.1.190/saveBean?${params.toString()}`)
    .then((r) => {
      if (!r.ok) throw new Error('HTTP_' + r.status);
      return r.json();
    })
    .then(() => {
      mostrarToastIkape(`Descontados ${usedG.toFixed(1)}g de «${bean.name}» (quedan ${newRem.toFixed(1)}g) ✔`, '#10b981');
      cargarBovedaDesdeIkape(true);
      return true;
    })
    .catch(() => {
      if (typeof encolarSyncBolsaIkape === 'function') {
        const tipoInfo = (typeof parsearProcesoYTipoGrano === 'function')
          ? parsearProcesoYTipoGrano(bean)
          : { isFilter: true, process: String(bean.process || 'Lavado').replace(/^F\|/, '') };
        const extInfo = (typeof obtenerMetaExtendidaGrano === 'function')
          ? obtenerMetaExtendidaGrano(bean, dose, bean.initGrams || 250)
          : {};
        const syncKey = claveGranoTazas(bean) || `name_${String(bean.name || '').trim().toLowerCase()}`;
        encolarSyncBolsaIkape(syncKey, params.toString(), Boolean(tipoInfo.isFilter), extInfo, bean.name, Number(bean.initGrams || 250));
      }
      mostrarToastIkape(`Descontados ${usedG.toFixed(1)}g en caché local (pendiente sync .190)`, '#f59e0b');
      return true;
    });
}

const PO_TOOL_TABS = ['recipes', 'history', 'water', 'grinders'];

function seleccionarTabHerramientasPourover(tabId, opts = {}) {
  const target = PO_TOOL_TABS.includes(tabId) ? tabId : 'recipes';
  try { localStorage.setItem('po_tools_tab', target); } catch { }
  if (typeof document !== 'undefined') {
    document.querySelectorAll('[data-po-tool-tab]').forEach((btn) => {
      const isAct = btn.getAttribute('data-po-tool-tab') === target;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      btn.tabIndex = isAct ? 0 : -1;
    });
    document.querySelectorAll('[data-po-tool-panel]').forEach((panel) => {
      panel.hidden = (panel.getAttribute('data-po-tool-panel') !== target);
    });
    if (opts.scroll) {
      document.getElementById('poToolsDock')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (opts.focus) {
      document.querySelector(`[data-po-tool-tab="${target}"]`)?.focus();
    }
  }
  return target;
}

(function initPoToolsTabsKeyboard() {
  if (typeof document === 'undefined') return;
  const bar = document.querySelector('#poToolsDock .po-tools-tabs');
  if (!bar) return;
  bar.addEventListener('keydown', (e) => {
    const idx = PO_TOOL_TABS.findIndex((t) =>
      document.querySelector(`[data-po-tool-tab="${t}"]`) === document.activeElement
    );
    if (idx < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      const next = PO_TOOL_TABS[(idx + step + PO_TOOL_TABS.length) % PO_TOOL_TABS.length];
      seleccionarTabHerramientasPourover(next, { focus: true });
    } else if (e.key === 'Home') {
      e.preventDefault();
      seleccionarTabHerramientasPourover(PO_TOOL_TABS[0], { focus: true });
    } else if (e.key === 'End') {
      e.preventDefault();
      seleccionarTabHerramientasPourover(PO_TOOL_TABS[PO_TOOL_TABS.length - 1], { focus: true });
    }
  });
})();

function setMainView(view) {
  const target = (view === 'pourover') ? 'pourover' : 'espresso';
  currentMainView = target;

  const espSec = document.getElementById('espressoMainView');
  const poSec = document.getElementById('pouroverMainView');
  const navEsp = document.getElementById('navBtnEspresso');
  const navPo = document.getElementById('navBtnPourover');

  if (espSec) espSec.hidden = (target !== 'espresso');
  if (poSec) poSec.hidden = (target !== 'pourover');
  if (navEsp) navEsp.classList.toggle('is-active', target === 'espresso');
  if (navPo) navPo.classList.toggle('is-active', target === 'pourover');

  if (target === 'pourover') {
    const hasActiveImported = (typeof obtenerRecetaImportadaPourover === 'function') && Boolean(obtenerRecetaImportadaPourover());
    const methEl = document.getElementById('poMethodSel');
    const doseEl = document.getElementById('poDoseInp');
    const waterEl = document.getElementById('poWaterInp');
    const icedSw = document.getElementById('poIcedSwitch');
    const iceSel = document.getElementById('poIcePctSel');
    if (!hasActiveImported) {
      const savedMeth = localStorage.getItem('po_selected_method');
      if (savedMeth && methEl && POUROVER_RECIPES[savedMeth]) methEl.value = savedMeth;
      const savedDose = localStorage.getItem('po_dose_val');
      if (savedDose && doseEl && parseFloat(savedDose) >= 5) doseEl.value = savedDose;
      const savedWater = localStorage.getItem('po_water_val');
      if (savedWater && waterEl && parseFloat(savedWater) >= 50) waterEl.value = savedWater;
      if (icedSw) icedSw.checked = (localStorage.getItem('po_iced_enabled') === '1');
      const savedIcePct = localStorage.getItem('po_ice_pct');
      if (iceSel && savedIcePct) iceSel.value = savedIcePct;
    }
    const scaleSel = document.getElementById('poScaleSourceSel');
    const savedScale = localStorage.getItem('po_scale_source');
    if (scaleSel && savedScale) scaleSel.value = savedScale;
    actualizarTipRecetaFiltrado(methEl ? methEl.value : 'v60');
    if (!hasActiveImported) cargarConfigAguaPourover();
    seleccionarTabHerramientasPourover(localStorage.getItem('po_tools_tab') || 'recipes');
    poblarSelectorGranosPourover();
    if (typeof reconectarHardwareEsp === 'function') reconectarHardwareEsp(true);
    if (typeof ikapeOnline !== 'undefined' && ikapeOnline) cargarBovedaDesdeIkape(true);
    if (typeof ikapeOnline !== 'undefined' && ikapeOnline) {
      const enterMethod = methEl ? methEl.value : 'v60';
      const enterDose = parseFloat(String(doseEl?.value || '15').replace(',', '.')) || 15.0;
      const enterWater = parseFloat(String(waterEl?.value || '240').replace(',', '.')) || 240;
      const enterSplit = obtenerBalanceHieloPourover(enterMethod, enterDose, enterWater);
      fetch(`http://192.168.1.190/pouroverCmd?action=enter&method=${encodeURIComponent(enterMethod)}&dose=${enterDose}&water=${enterSplit.pourWater}`).catch(() => { });
    }
    actualizarBtnWebBlePourover();
    renderizarVistaPourover(lastPoCurveData || construirPayloadPouroverLocal());
    renderizarHistorialPourover();
    if (typeof ikapeOnline !== 'undefined' && ikapeOnline) {
      sincronizarHistorialPourover(false);
    }
    if (typeof sincronizarRecetasGuardadasWeb === 'function') {
      sincronizarRecetasGuardadasWeb(false);
    }
    consultarDatosPourover();
  } else {
    if (poPollTimer) { clearTimeout(poPollTimer); poPollTimer = null; }
    if (typeof ikapeOnline !== 'undefined' && ikapeOnline) {
      fetch('http://192.168.1.190/pouroverCmd?action=exit').catch(() => { });
    }
  }
  if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: 'smooth' });
}

function abrirEstacionFiltrados() {
  setMainView('pourover');
}

const poLocal = {
  source: 'auto',
  state: 0, // 0=listo, 1=armado, 2=en curso, 3=terminado
  tareOffset: 0,
  tareSettlingUntil: 0,
  startMs: 0,
  accumMs: 0,
  lastSampleSec: -1,
  prevW: 0,
  prevAtMs: 0,
  smoothFlow: 0,
  currentWeight: 0,
  maxWeight: 0,
  peakFlow: 0,
  weight: [],
  flow: [],
  hwSyncSentStart: false
};

const PO_BLE_SERVICE_UUID = '0000fff0-0000-1000-8000-00805f9b34fb';
const PO_BLE_NOTIFY_UUID = '0000fff1-0000-1000-8000-00805f9b34fb';
const PO_BLE_WRITE_UUID = '0000fff2-0000-1000-8000-00805f9b34fb';

const poWebBle = {
  device: null,
  server: null,
  notifyChar: null,
  writeChar: null,
  connected: false,
  connecting: false,
  model: 'auto',
  label: 'BLE Directo',
  rawGrams: 0,
  bat: null
};

function actualizarBtnWebBlePourover() {
  const btn = document.getElementById('btnPoDirectBle');
  if (!btn) return;
  if (poWebBle.connecting) {
    btn.textContent = '⏳ BLE...';
    btn.disabled = true;
  } else if (poWebBle.connected) {
    btn.textContent = '🔌 Desconectar BLE';
    btn.style.borderColor = 'rgba(16,185,129,0.55)';
    btn.style.color = '#6ee7b7';
    btn.disabled = false;
  } else {
    btn.textContent = '📡 BLE Directo';
    btn.style.borderColor = 'rgba(56,189,248,0.45)';
    btn.style.color = '#7dd3fc';
    btn.disabled = false;
  }
}

function esChecksumIkapeValido(bytes) {
  if (!bytes || bytes.length < 6 || bytes[0] !== 0xA7 || bytes[bytes.length - 1] !== 0x7A) return false;
  let sum = 0;
  for (let i = 1; i < bytes.length - 2; i++) {
    sum = (sum + bytes[i]) & 0xFF;
  }
  return sum === bytes[bytes.length - 2];
}

function manejarTramaWebBlePourover(event) {
  const dv = event && event.target ? event.target.value : null;
  if (!dv || dv.byteLength === 0) return;
  const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);

  // Protocolo Timemore Dot (A5 5A [op] [cmd] [lenH] [lenL] [payload...] [crc2])
  if (bytes.length >= 8 && bytes[0] === 0xA5 && bytes[1] === 0x5A) {
    poWebBle.model = 'timemore';
    if (!/timemore/i.test(poWebBle.label)) poWebBle.label = 'Timemore BLE';
    let pos = 0;
    while (pos + 6 <= bytes.length) {
      if (bytes[pos] !== 0xA5 || bytes[pos + 1] !== 0x5A) {
        pos++;
        continue;
      }
      const opcode = bytes[pos + 2];
      const cmdId = bytes[pos + 3];
      const payLen = (bytes[pos + 4] << 8) | bytes[pos + 5];
      if (payLen > 64) {
        pos++;
        continue;
      }
      let frameLen = 0;
      if (pos + 8 + payLen <= bytes.length) frameLen = 8 + payLen;
      else if (pos + 6 + payLen <= bytes.length) frameLen = 6 + payLen;
      else break;

      if (opcode !== 0x03) {
        const payOff = pos + 6;
        if (cmdId === 0x01 && payLen >= 4) {
          const rawDeci = (bytes[payOff] << 24) | (bytes[payOff + 1] << 16) | (bytes[payOff + 2] << 8) | bytes[payOff + 3];
          poWebBle.rawGrams = rawDeci / 10.0;
        } else if (cmdId === 0x05 && payLen >= 1) {
          const pct = (payLen >= 2) ? bytes[payOff + 1] : bytes[payOff];
          if (pct >= 0 && pct <= 100) poWebBle.bat = pct;
          else if (payLen >= 2 && bytes[payOff] <= 100) poWebBle.bat = bytes[payOff];
        }
      }
      pos += frameLen;
    }
    return;
  }

  // Protocolo IKAPE (A7 ... 7A)
  if (esChecksumIkapeValido(bytes)) {
    poWebBle.model = 'ikape';
    if (!/ikape/i.test(poWebBle.label)) poWebBle.label = 'IKAPE BLE';
    if (bytes.length === 20 && bytes[4] === 0x13) {
      const rawVal = (bytes[8] << 16) | (bytes[9] << 8) | bytes[10];
      let grams = rawVal / 10.0;
      if (bytes[7] & 0x10) grams = -grams;
      poWebBle.rawGrams = grams;
    } else if (bytes.length === 9 && bytes[4] === 0x10) {
      poWebBle.bat = bytes[6];
    }
  }
}

async function escribirComandoWebBle(cmdBytes) {
  const ch = poWebBle.writeChar;
  if (!ch || !poWebBle.connected) return false;
  try {
    if (ch.properties && ch.properties.writeWithoutResponse && typeof ch.writeValueWithoutResponse === 'function') {
      await ch.writeValueWithoutResponse(cmdBytes);
      return true;
    }
    if (ch.properties && ch.properties.write && typeof ch.writeValueWithResponse === 'function') {
      await ch.writeValueWithResponse(cmdBytes);
      return true;
    }
    if (typeof ch.writeValue === 'function') {
      await ch.writeValue(cmdBytes);
      return true;
    }
  } catch { }
  return false;
}

function desconectarBalanzaDirectaPourover(silent = false) {
  if (poWebBle.notifyChar) {
    try { poWebBle.notifyChar.removeEventListener('characteristicvaluechanged', manejarTramaWebBlePourover); } catch { }
  }
  if (poWebBle.device && poWebBle.device.gatt && poWebBle.device.gatt.connected) {
    try { poWebBle.device.gatt.disconnect(); } catch { }
  }
  poWebBle.connected = false;
  poWebBle.connecting = false;
  poWebBle.notifyChar = null;
  poWebBle.writeChar = null;
  poWebBle.server = null;
  poWebBle.rawGrams = 0;
  poWebBle.bat = null;
  actualizarBtnWebBlePourover();
  actualizarBadgeBalanzaPourover();
  if (!silent) mostrarToastIkape('Balanza BLE directa desconectada', '#94a3b8');
}

async function conectarBalanzaDirectaPourover() {
  if (poWebBle.connected) {
    desconectarBalanzaDirectaPourover(false);
    return;
  }
  if (!navigator.bluetooth || typeof navigator.bluetooth.requestDevice !== 'function') {
    mostrarToastIkape('Web Bluetooth no disponible aquí (usa Chrome/Edge en HTTPS o localhost)', '#ef4444');
    return;
  }

  poWebBle.connecting = true;
  actualizarBtnWebBlePourover();
  try {
    const device = await navigator.bluetooth.requestDevice({
      filters: [
        { namePrefix: 'IK-CAFE' },
        { namePrefix: 'IKAPE' },
        { namePrefix: 'Ikape' },
        { namePrefix: 'TIM' },
        { namePrefix: 'Tim' },
        { namePrefix: 'TES' },
        { services: [PO_BLE_SERVICE_UUID] }
      ],
      optionalServices: [PO_BLE_SERVICE_UUID, 0x180F]
    });

    if (poWebBle.device && poWebBle.device !== device) {
      desconectarBalanzaDirectaPourover(true);
    }

    poWebBle.device = device;
    const devName = String(device.name || '');
    const upper = devName.toUpperCase();
    const isIkapeName = upper.includes('IK-CAFE') || upper.includes('IKAPE');
    const isTimemoreName = upper.includes('TIM') || upper.includes('TES');
    poWebBle.model = isIkapeName ? 'ikape' : (isTimemoreName ? 'timemore' : 'auto');
    poWebBle.label = isIkapeName ? 'IKAPE BLE' : (isTimemoreName ? 'Timemore BLE' : (devName || 'BLE Directo'));
    poWebBle.rawGrams = 0;
    poWebBle.bat = null;

    if (!device._poDiscBound) {
      device._poDiscBound = true;
      device.addEventListener('gattserverdisconnected', () => {
        poWebBle.connected = false;
        poWebBle.connecting = false;
        poWebBle.notifyChar = null;
        poWebBle.writeChar = null;
        poWebBle.rawGrams = 0;
        actualizarBtnWebBlePourover();
        actualizarBadgeBalanzaPourover();
      });
    }

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(PO_BLE_SERVICE_UUID);
    const notifyChar = await service.getCharacteristic(PO_BLE_NOTIFY_UUID);
    let writeChar = null;
    try {
      writeChar = await service.getCharacteristic(PO_BLE_WRITE_UUID);
    } catch { }

    poWebBle.server = server;
    poWebBle.notifyChar = notifyChar;
    poWebBle.writeChar = writeChar;
    poWebBle.connected = true;
    poWebBle.connecting = false;

    notifyChar.addEventListener('characteristicvaluechanged', manejarTramaWebBlePourover);
    await notifyChar.startNotifications();

    if (writeChar && poWebBle.model !== 'timemore') {
      await escribirComandoWebBle(new Uint8Array([0xA7, 0x00, 0x01, 0x02, 0x18, 0x00, 0x1B, 0x7A]));
      await new Promise((r) => setTimeout(r, 100));
      await escribirComandoWebBle(new Uint8Array([0xA7, 0x00, 0x01, 0x02, 0xA5, 0x01, 0xA9, 0x7A]));
    } else if (writeChar && poWebBle.model === 'timemore') {
      await new Promise((r) => setTimeout(r, 250));
      await escribirComandoWebBle(new Uint8Array([0xA5, 0x5A, 0x02, 0x05, 0x00, 0x00, 0x5A, 0x51]));
    }
    if (poWebBle.bat === null) {
      try {
        const battSvc = await server.getPrimaryService(0x180F);
        const battChr = await battSvc.getCharacteristic(0x2A19);
        const dv = await battChr.readValue();
        if (dv && dv.byteLength >= 1 && dv.getUint8(0) <= 100) {
          poWebBle.bat = dv.getUint8(0);
        }
      } catch { }
    }

    actualizarBtnWebBlePourover();
    actualizarBadgeBalanzaPourover();
    mostrarToastIkape(`🟢 ${poWebBle.label} conectada directo al navegador`, '#10b981');
  } catch (err) {
    poWebBle.connecting = false;
    poWebBle.connected = false;
    actualizarBtnWebBlePourover();
    actualizarBadgeBalanzaPourover();
    if (!err || err.name !== 'NotFoundError') {
      mostrarToastIkape('No se pudo enlazar balanza por BLE directo', '#f59e0b');
    }
  }
}

function obtenerEstadoBalanzaPourover() {
  const pref = document.getElementById('poScaleSourceSel')?.value || localStorage.getItem('po_scale_source') || 'auto';
  const webBleOk = Boolean(poWebBle.connected);
  const ikapeHasBle = Boolean(ikapeOnline && ikapeBleOnline);
  const timemoreHasBle = Boolean(typeof lastStatusData !== 'undefined' && lastStatusData && Number(lastStatusData.ble) === 1 && !espAutoPaused);
  const ikapeUp = Boolean(ikapeOnline);
  const osterUp = Boolean(typeof lastStatusData !== 'undefined' && lastStatusData !== null && !espAutoPaused);

  let chosen = 'none';
  if (pref === 'webble') chosen = 'webble';
  else if (pref === 'ikape') chosen = 'ikape';
  else if (pref === 'timemore') chosen = 'timemore';
  else if (webBleOk) chosen = 'webble';
  else if (ikapeHasBle) chosen = 'ikape';
  else if (timemoreHasBle) chosen = 'timemore';
  else if (ikapeUp) chosen = 'ikape';
  else if (osterUp) chosen = 'timemore';

  if (chosen === 'webble') {
    return {
      pref,
      source: 'webble',
      label: poWebBle.label,
      online: webBleOk,
      connected: webBleOk,
      rawWeight: Number(poWebBle.rawGrams || 0),
      flow: null,
      bat: poWebBle.bat
    };
  }
  if (chosen === 'ikape') {
    return {
      pref,
      source: 'ikape',
      label: 'IKAPE (.190)',
      online: ikapeUp,
      connected: ikapeHasBle,
      rawWeight: Number(pesoGranosActual || 0),
      flow: Number(ikapeFlowActual || 0),
      bat: null
    };
  }
  if (chosen === 'timemore') {
    return {
      pref,
      source: 'timemore',
      label: 'Timemore (.189)',
      online: osterUp,
      connected: timemoreHasBle,
      rawWeight: Number(lastStatusData?.peso || 0),
      flow: null,
      bat: (typeof lastStatusData !== 'undefined' && lastStatusData && lastStatusData.bat !== undefined && Number(lastStatusData.bat) >= 0) ? lastStatusData.bat : null
    };
  }
  return { pref, source: 'none', label: 'Sin balanza', online: false, connected: false, rawWeight: 0, flow: 0, bat: null };
}

function actualizarBadgeBalanzaPourover(src, netWeight) {
  const el = document.getElementById('poScaleLiveBadge');
  if (!el) return;
  const s = src || obtenerEstadoBalanzaPourover();
  if (s.connected) {
    const w = (netWeight !== undefined && netWeight !== null) ? netWeight : s.rawWeight;
    const batTxt = (s.bat !== null && s.bat !== undefined && Number(s.bat) >= 0) ? ` · 🔋${s.bat}%` : '';
    el.textContent = `🟢 ${s.label}: ${Number(w).toFixed(1)}g${batTxt}`;
    el.style.color = '#6ee7b7';
  } else if (s.online) {
    el.textContent = `🟡 ${s.label} sin BLE`;
    el.style.color = '#fbbf24';
  } else if ((typeof ikapeMixedBlocked !== 'undefined' && ikapeMixedBlocked) || (typeof espMixedBlocked !== 'undefined' && espMixedBlocked) || (typeof lnaLocalState !== 'undefined' && lnaLocalState === 'denied')) {
    el.textContent = '🔒 Red local bloqueada';
    el.style.color = '#fbbf24';
  } else {
    el.textContent = '🔴 Sin balanza BLE';
    el.style.color = '#f87171';
  }
}

function cambiarBalanzaPourover() {
  const val = document.getElementById('poScaleSourceSel')?.value || 'auto';
  localStorage.setItem('po_scale_source', val);
  if (val !== 'webble' && typeof reconectarHardwareEsp === 'function') {
    reconectarHardwareEsp(true);
  }
  const src = obtenerEstadoBalanzaPourover();
  actualizarBadgeBalanzaPourover(src);
  const label = src.source === 'webble'
    ? src.label
    : (src.source === 'timemore' ? 'Timemore (.189)' : (src.source === 'ikape' ? 'IKAPE (.190)' : 'Auto'));
  mostrarToastIkape(`Balanza Pour-Over: ${label}`, '#38bdf8');
}

function tararBalanzaPourover() {
  const src = obtenerEstadoBalanzaPourover();
  poLocal.tareSettlingUntil = Date.now() + 900;
  poLocal.tareOffset = src.rawWeight;
  poLocal.prevW = 0;
  poLocal.smoothFlow = 0;
  if (src.source === 'webble') {
    if (poWebBle.model === 'ikape' && poWebBle.writeChar) {
      escribirComandoWebBle(new Uint8Array([0xA7, 0x00, 0x01, 0x02, 0x02, 0x01, 0x06, 0x7A]));
    }
    mostrarToastIkape(`Balanza ${src.label} tarada (0.0g) ✔`, '#10b981');
  } else if (src.source === 'timemore') {
    fetch('http://192.168.1.189/tare')
      .then(() => mostrarToastIkape('Balanza Timemore Tarada (0.0g) ✔', '#10b981'))
      .catch(() => mostrarToastIkape('Tara local aplicada (Timemore sin red)', '#f59e0b'));
  } else {
    tararBalanzaGranos();
  }
}

function construirPayloadPouroverLocal() {
  const method = document.getElementById('poMethodSel')?.value || 'v60';
  const dose = parseFloat(String(document.getElementById('poDoseInp')?.value || '15').replace(',', '.')) || 15.0;
  const totalWater = parseFloat(String(document.getElementById('poWaterInp')?.value || '240').replace(',', '.')) || 240;
  const split = obtenerBalanceHieloPourover(method, dose, totalWater);
  let elapsedMs = poLocal.accumMs;
  if (poLocal.state === 2 && poLocal.startMs > 0) {
    elapsedMs += (Date.now() - poLocal.startMs);
  }
  const elapsed = Math.max(0, Number((elapsedMs / 1000).toFixed(1)));
  const avgFlow = (elapsed > 0.5 && poLocal.maxWeight > 0.5) ? Number((poLocal.maxWeight / elapsed).toFixed(2)) : 0;
  return {
    source: poLocal.source,
    state: poLocal.state,
    method,
    dose,
    targetWater: split.pourWater,
    elapsed,
    currentWeight: Number(poLocal.currentWeight.toFixed(1)),
    currentFlow: Number(poLocal.smoothFlow.toFixed(1)),
    maxWeight: Number(poLocal.maxWeight.toFixed(1)),
    peakFlow: Number(poLocal.peakFlow.toFixed(1)),
    avgFlow,
    weight: [...poLocal.weight],
    flow: [...poLocal.flow]
  };
}

function avanzarMotorPouroverLocal(method, dose, targetPourW) {
  const now = Date.now();
  const src = obtenerEstadoBalanzaPourover();
  poLocal.source = src.source;

  let netW = 0;
  if (src.online) {
    if (poLocal.tareSettlingUntil > now) {
      if (Math.abs(src.rawWeight) <= 0.25) {
        poLocal.tareOffset = 0;
        poLocal.tareSettlingUntil = 0;
      }
      netW = 0;
    } else {
      if (poLocal.tareSettlingUntil > 0 && poLocal.tareSettlingUntil <= now) {
        poLocal.tareSettlingUntil = 0;
        poLocal.tareOffset = Math.abs(src.rawWeight) <= 0.25 ? 0 : src.rawWeight;
      }
      netW = Math.max(0, Number((src.rawWeight - poLocal.tareOffset).toFixed(1)));
    }
  }

  const dtSec = poLocal.prevAtMs > 0 ? Math.max(0.1, (now - poLocal.prevAtMs) / 1000) : 0.25;
  let rawFlow = (netW - poLocal.prevW) / dtSec;
  if (Math.abs(rawFlow) < 0.08 || Math.abs(rawFlow) > 45) rawFlow = 0;
  if (src.source === 'ikape' && Math.abs(src.flow) > 0.05 && poLocal.tareOffset === 0) {
    poLocal.smoothFlow = Math.max(0, src.flow);
  } else {
    poLocal.smoothFlow = Math.max(0, Number(((poLocal.smoothFlow * 0.55) + (rawFlow * 0.45)).toFixed(1)));
  }
  poLocal.prevW = netW;
  poLocal.prevAtMs = now;
  poLocal.currentWeight = netW;

  actualizarBadgeBalanzaPourover(src, poLocal.state >= 1 ? netW : src.rawWeight);

  // Auto-inicio sensible (>= 1.0g vertidos tras armar y estabilizar tara)
  if (poLocal.state === 1 && src.connected && poLocal.tareSettlingUntil === 0 && netW >= 1.0) {
    poLocal.state = 2;
    poLocal.startMs = now;
    poLocal.accumMs = 0;
    poLocal.lastSampleSec = -1;
    poLocal.maxWeight = netW;
    poLocal.peakFlow = Math.max(0, poLocal.smoothFlow);
    poLocal.weight = [];
    poLocal.flow = [];
    if (src.source === 'ikape' && ikapeOnline && !poLocal.hwSyncSentStart) {
      poLocal.hwSyncSentStart = true;
      fetch(`http://192.168.1.190/pouroverCmd?action=start&method=${encodeURIComponent(method)}&dose=${dose}&water=${targetPourW}`).catch(() => { });
    }
  }

  if (poLocal.state === 2) {
    if (netW > poLocal.maxWeight) poLocal.maxWeight = netW;
    if (poLocal.smoothFlow > poLocal.peakFlow) poLocal.peakFlow = poLocal.smoothFlow;
    const secIdx = Math.floor((poLocal.accumMs + (now - poLocal.startMs)) / 1000);
    if (secIdx > poLocal.lastSampleSec && poLocal.weight.length < 360) {
      poLocal.lastSampleSec = secIdx;
      poLocal.weight.push(Number(netW.toFixed(1)));
      poLocal.flow.push(Number(Math.max(0, poLocal.smoothFlow).toFixed(1)));
    }
  }

  return construirPayloadPouroverLocal();
}

function comandoPourover(action, withTare) {
  const method = document.getElementById('poMethodSel').value;
  const dose = parseFloat(String(document.getElementById('poDoseInp').value || '15').replace(',', '.')) || 15.0;
  const totalWater = parseFloat(String(document.getElementById('poWaterInp').value || '240').replace(',', '.')) || 240;
  const split = obtenerBalanceHieloPourover(method, dose, totalWater);

  // Reactiva sondeo si estaba en pausa para asegurar lectura en vivo
  if (typeof reconectarHardwareEsp === 'function') {
    reconectarHardwareEsp(true);
  }

  const src = obtenerEstadoBalanzaPourover();
  const now = Date.now();

  if (action === 'reset') {
    poHistorySavedForRun = false;
    poDeductedForRun = false;
    if (typeof cancelarBrewAssistPourover === 'function' &&
        !(typeof poBrewAssistInternalReset !== 'undefined' && poBrewAssistInternalReset)) {
      cancelarBrewAssistPourover(true);
    }
    actualizarPreviewDescuentoPourover();
    Object.assign(poLocal, {
      state: 0, tareOffset: 0, tareSettlingUntil: 0, startMs: 0, accumMs: 0,
      lastSampleSec: -1, prevW: 0, prevAtMs: now, smoothFlow: 0,
      currentWeight: 0, maxWeight: 0, peakFlow: 0, weight: [], flow: [], hwSyncSentStart: false
    });
  } else if (action === 'arm') {
    poHistorySavedForRun = false;
    Object.assign(poLocal, {
      source: src.source, state: 1, tareOffset: withTare ? src.rawWeight : 0,
      tareSettlingUntil: withTare ? (now + 900) : 0,
      startMs: 0, accumMs: 0, lastSampleSec: -1, prevW: 0, prevAtMs: now,
      smoothFlow: 0, currentWeight: 0, maxWeight: 0, peakFlow: 0, weight: [], flow: [], hwSyncSentStart: false
    });
  } else if (action === 'start') {
    poHistorySavedForRun = false;
    if (poLocal.state === 0 || poLocal.state === 1) {
      poLocal.weight = [];
      poLocal.flow = [];
      poLocal.lastSampleSec = -1;
      poLocal.accumMs = 0;
      poLocal.maxWeight = poLocal.currentWeight;
      poLocal.peakFlow = 0;
    }
    poLocal.state = 2;
    poLocal.startMs = now;
    poLocal.tareSettlingUntil = 0;
    poLocal.hwSyncSentStart = true;
  } else if (action === 'stop' || action === 'pause') {
    if (poLocal.state === 2 && poLocal.startMs > 0) {
      poLocal.accumMs += (now - poLocal.startMs);
    }
    poLocal.state = 3;
    poLocal.startMs = 0;
    if (action === 'stop' && !poHistorySavedForRun) {
      const doneSnap = construirPayloadPouroverLocal();
      if (Math.max(doneSnap.maxWeight || 0, doneSnap.currentWeight || 0) >= 30 && (doneSnap.elapsed || 0) >= 20) {
        poHistorySavedForRun = true;
        guardarSesionPouroverEnHistorial(doneSnap, { skipRemote: src.source === 'ikape' && ikapeOnline });
      }
    }
  }

  if (src.source === 'webble') {
    if (withTare && poWebBle.model === 'ikape' && poWebBle.writeChar) {
      escribirComandoWebBle(new Uint8Array([0xA7, 0x00, 0x01, 0x02, 0x02, 0x01, 0x06, 0x7A]));
    }
    if (action === 'arm') {
      mostrarToastIkape(src.connected
        ? (split.iced
          ? `🧊 Auto-inicio ${src.label} sobre ${split.iceWater}g hielo: vierte ${split.pourWater}g calientes`
          : `🎯 Auto-inicio armado en ${src.label}: empieza a verter`)
        : '⚠️ Selecciona primero «📡 Conectar BLE Directo»', src.connected ? '#10b981' : '#f59e0b');
    }
  } else if (src.source === 'timemore') {
    if (withTare) {
      fetch('http://192.168.1.189/tare').catch(() => { });
    }
    if (action === 'arm') {
      mostrarToastIkape(src.connected
        ? (split.iced
          ? `🧊 Auto-inicio Timemore (.189) sobre ${split.iceWater}g hielo: vierte ${split.pourWater}g calientes`
          : '🎯 Auto-inicio armado en Timemore (.189): empieza a verter')
        : '⚠️ Sin balanza Timemore BLE conectada en .189', src.connected ? '#10b981' : '#f59e0b');
    }
  } else if (src.source === 'ikape') {
    fetch(`http://192.168.1.190/pouroverCmd?action=${action}&tare=${withTare ? 1 : 0}&method=${encodeURIComponent(method)}&dose=${dose}&water=${split.pourWater}`)
      .then(() => {
        if (action === 'arm') {
          mostrarToastIkape(src.connected
            ? (split.iced
              ? `🧊 Auto-inicio IKAPE (.190) sobre ${split.iceWater}g hielo: vierte ${split.pourWater}g calientes`
              : '🎯 Auto-inicio armado en IKAPE (.190): empieza a verter')
            : '⚠️ ESP32 .190 en línea pero balanza IKAPE BLE apagada', src.connected ? '#10b981' : '#f59e0b');
        }
      })
      .catch(() => {
        if (action === 'arm') mostrarToastIkape('⚠️ Sin conexión con .190 — esperando balanza disponible', '#f59e0b');
      });
  } else if (action === 'arm') {
    mostrarToastIkape('🔴 No hay balanza BLE conectada (.190 ni .189)', '#ef4444');
  }

  const payload = construirPayloadPouroverLocal();
  lastPoCurveData = payload;
  renderizarVistaPourover(payload);
  consultarDatosPourover();
}

function alternarStartStopPourover() {
  const st = lastPoCurveData ? Number(lastPoCurveData.state || 0) : poLocal.state;
  comandoPourover(st === 2 ? 'stop' : 'start', false);
}

function consultarDatosPourover() {
  if (currentMainView !== 'pourover') return;
  if (poPollTimer) clearTimeout(poPollTimer);

  const method = document.getElementById('poMethodSel')?.value || 'v60';
  const dose = parseFloat(String(document.getElementById('poDoseInp')?.value || '15').replace(',', '.')) || 15.0;
  const totalWater = parseFloat(String(document.getElementById('poWaterInp')?.value || '240').replace(',', '.')) || 240;
  const split = obtenerBalanceHieloPourover(method, dose, totalWater);
  const src = obtenerEstadoBalanzaPourover();

  if (src.source === 'ikape' && ikapeOnline && !(typeof ikapeAutoPaused !== 'undefined' && ikapeAutoPaused)) {
    const localSnap = avanzarMotorPouroverLocal(method, dose, split.pourWater);
    fetch('http://192.168.1.190/pouroverData')
      .then(r => r.json())
      .then(d => {
        const hwActiveWithCurve = (Number(d.state || 0) >= 2 && Array.isArray(d.weight) && d.weight.length > 0);
        if (hwActiveWithCurve) {
          const prevPoSt = poLocal.state;
          if (Number(d.state) === 2) poHistorySavedForRun = false;
          poLocal.state = Number(d.state);
          poLocal.currentWeight = Number(d.currentWeight || 0);
          poLocal.maxWeight = Math.max(poLocal.maxWeight, Number(d.maxWeight || 0));
          poLocal.peakFlow = Math.max(poLocal.peakFlow, Number(d.peakFlow || 0));
          poLocal.weight = [...d.weight];
          poLocal.flow = Array.isArray(d.flow) ? [...d.flow] : [];
          lastPoCurveData = d;
          renderizarVistaPourover(d);
          if (Number(d.state) === 3 && prevPoSt === 2 && !poHistorySavedForRun && Number(d.maxWeight || 0) >= 30 && Number(d.elapsed || 0) >= 20) {
            poHistorySavedForRun = true;
            guardarSesionPouroverEnHistorial(d, { skipRemote: true });
            setTimeout(() => sincronizarHistorialPourover(false), 700);
          }
        } else {
          // Si el firmware no disparó el auto-inicio o está en modo local, usa poLocal
          lastPoCurveData = localSnap;
          renderizarVistaPourover(localSnap);
        }
        if (currentMainView === 'pourover') {
          poPollTimer = setTimeout(consultarDatosPourover, 250);
        }
      })
      .catch(() => {
        lastPoCurveData = localSnap;
        renderizarVistaPourover(localSnap);
        if (currentMainView === 'pourover') {
          poPollTimer = setTimeout(consultarDatosPourover, 400);
        }
      });
    return;
  }

  // Modo Timemore (.189) o espera activa sin bloquear aunque .190 esté offline
  const localPayload = avanzarMotorPouroverLocal(method, dose, split.pourWater);
  lastPoCurveData = localPayload;
  renderizarVistaPourover(localPayload);
  if (currentMainView === 'pourover') {
    poPollTimer = setTimeout(consultarDatosPourover, 250);
  }
}

function renderizarVistaPourover(d) {
  const method = document.getElementById('poMethodSel').value || d.method || 'v60';
  const dose = parseFloat(String(document.getElementById('poDoseInp').value || '').replace(',', '.')) || Number(d.dose || 15);
  const totalWater = parseFloat(String(document.getElementById('poWaterInp').value || '').replace(',', '.')) || Number(d.targetWater || 240);
  const split = obtenerBalanceHieloPourover(method, dose, totalWater);
  const targetW = split.pourWater;
  actualizarTipRecetaFiltrado(method, split);
  const curW = Math.max(0, Number(d.currentWeight || 0));
  const curF = Math.max(0, Number(d.currentFlow || 0));
  const elapsed = Number(d.elapsed || 0);
  const st = Number(d.state || 0);

  // Auto-descuento seguro (una sola vez por sesión al iniciar el vertido)
  if (st === 0 && poPrevState !== 0 && elapsed < 0.5) {
    poDeductedForRun = false;
    actualizarPreviewDescuentoPourover();
  }
  if (st === 2 && !poDeductedForRun) {
    const autoSw = document.getElementById('poAutoDeductSwitch');
    if (autoSw && autoSw.checked && poSelectedBeanId !== null) {
      descontarGramosBovedaPourover(false);
    }
  }
  poPrevState = st;

  const pctW = Math.min(100, Math.round((curW / Math.max(1, targetW)) * 100));
  document.getElementById('poValWeight').innerText = `${curW.toFixed(1)} g`;
  document.getElementById('poValWeightSub').innerText = split.iced
    ? `Caliente: ${targetW}g (+${split.iceWater}g hielo = ${split.totalWater}g)`
    : `Meta: ${targetW.toFixed(0)} g`;
  const pctBadge = document.getElementById('poValPctBadge');
  if (pctBadge) pctBadge.innerText = `${pctW}%`;
  const wProg = document.getElementById('poWaterProgressFill');
  if (wProg) wProg.style.inlineSize = `${pctW}%`;

  document.getElementById('poValTime').innerText = formatearMinSeg(elapsed);
  document.getElementById('poValTimeSub').innerText = st === 1 ? '🎯 Esperando 1er chorro...' : (st === 2 ? '● En extracción' : (st === 3 ? '✔ Finalizado' : 'En espera'));
  const impRec = (typeof obtenerRecetaImportadaPourover === 'function') ? obtenerRecetaImportadaPourover() : null;
  document.getElementById('poValFlow').innerText = `${curF.toFixed(1)} g/s`;
  document.getElementById('poValFlowSub').innerText = (st === 0 && impRec && Array.isArray(impRec.brew.flowRangeGs) && impRec.brew.flowRangeGs.length >= 2)
    ? `Ideal receta: ${impRec.brew.flowRangeGs[0].toFixed(1)}–${impRec.brew.flowRangeGs[1].toFixed(1)} g/s`
    : `Pico: ${Number(d.peakFlow || 0).toFixed(1)} g/s · Prom: ${Number(d.avgFlow || 0).toFixed(1)} g/s`;
  const liveScale = obtenerEstadoBalanzaPourover();
  if (document.getElementById('poTrainerDialog')?.open) {
    actualizarEntrenadorVertidos(curF, curW, Boolean(liveScale && liveScale.connected));
  }
  document.getElementById('poValRatio').innerText = split.iced
    ? `1:${((curW + split.iceWater) / Math.max(1, dose)).toFixed(1)}`
    : `1:${(curW / Math.max(1, dose)).toFixed(1)}`;
  document.getElementById('poValRatioSub').innerText = split.iced
    ? `Vertido 1:${(targetW / Math.max(1, dose)).toFixed(1)} · Final c/hielo 1:${(split.totalWater / Math.max(1, dose)).toFixed(1)}`
    : `Dosis ${dose.toFixed(1)}g → 1:${(targetW / Math.max(1, dose)).toFixed(1)}`;

  const badge = document.getElementById('poPhaseBadge');
  const btnSS = document.getElementById('btnPoStartStop');
  if (st === 1) {
    badge.className = 'phase-badge is-adjust';
    badge.innerText = '🎯 ARMADO (AUTO)';
    btnSS.innerText = '▶ Iniciar ya';
  } else if (st === 2) {
    badge.className = 'phase-badge is-live';
    badge.innerText = '● FILTRANDO';
    btnSS.innerText = '⏹ Finalizar';
  } else if (st === 3) {
    badge.className = 'phase-badge is-good';
    badge.innerText = '✔ TERMINADO';
    btnSS.innerText = '▶ Reanudar';
  } else {
    badge.className = 'phase-badge';
    badge.innerText = 'LISTO';
    btnSS.innerText = '▶ Iniciar';
  }

  const stages = obtenerEtapasFiltrado(method, dose, split.totalWater, split);
  const stagesEl = document.getElementById('poStagesGrid');
  stagesEl.innerHTML = '';
  let activeStage = stages[stages.length - 1];
  stages.forEach((s) => {
    const isCurrent = st === 2 && elapsed >= s.startSec && elapsed < s.endSec;
    const isDone = (st === 2 && elapsed >= s.endSec) || st === 3;
    if (isCurrent) activeStage = s;
    const chip = document.createElement('div');
    chip.className = 'po-stage-chip' + (isCurrent ? ' is-current' : (isDone ? ' is-done' : ''));
    chip.innerHTML = `<div style="font-weight:bold;">${escapeHtmlSafe(s.name)}</div><div style="color:var(--muted); margin-top:2px;">${formatearMinSeg(s.startSec).slice(0, -2)}–${formatearMinSeg(s.endSec).slice(0, -2)} · <b style="color:var(--text);">${s.targetW}g</b></div>`;
    stagesEl.appendChild(chip);
  });

  const guideEl = document.getElementById('poActiveGuide');
  if (st === 1) {
    guideEl.innerText = liveScale.connected
      ? `🎯 Auto-inicio armado en ${liveScale.label} (0.0g): vierte el agua del ${stages[0].name} hasta ${stages[0].targetW}g — el cronómetro arrancará solo.`
      : `⚠️ Armado en espera, pero NO hay balanza BLE conectada (${liveScale.label}). Enciende tu IKAPE o Timemore, o pulsa «📡 Conectar BLE Directo».`;
  } else if (st === 2) {
    const remG = Math.max(0, activeStage.targetW - curW);
    guideEl.innerText = `${activeStage.name}: ${activeStage.tip}${remG > 1 ? ` (faltan ${remG.toFixed(0)}g para meta de etapa)` : ' ✔ Meta de peso alcanzada'}`;
  } else if (st === 3) {
    const iceEndTxt = split.iced ? ` + ${split.iceWater}g hielo = ${(Number(d.maxWeight || curW) + split.iceWater).toFixed(1)}g bebida` : '';
    guideEl.innerText = `✔ Extracción finalizada en ${formatearMinSeg(elapsed)} · Vertido ${Number(d.maxWeight || curW).toFixed(1)}g${iceEndTxt} (Pico ${Number(d.peakFlow || 0).toFixed(1)} g/s).`;
  } else {
    guideEl.innerText = split.iced
      ? `🧊 Pon ${split.iceWater}g de hielo en la jarra, agrega ${dose.toFixed(1)}g de café (~15–20% más fino), pulsa «ARMAR AUTO-INICIO + TARE» y vierte ${split.pourWater}g calientes.`
      : `Enjuaga el filtro, agrega ${dose.toFixed(1)}g de café molido, pulsa «ARMAR AUTO-INICIO + TARE» y comienza el ${stages[0].name}.`;
  }

  if (typeof actualizarEstadoVivoFichaRecetaImportada === 'function') {
    actualizarEstadoVivoFichaRecetaImportada(elapsed, st, stages, curW, curF);
  }
  if (typeof actualizarBrewAssistPourover === 'function') {
    actualizarBrewAssistPourover(d, split);
  }

  dibujarCanvasPourover(d, stages, targetW);
}

function dibujarCanvasPourover(d, stages, targetW) {
  const c = document.getElementById('pouroverCanvas');
  if (!c) return;
  const pCtx = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth || 600;
  const h = c.clientHeight || 290;
  c.width = Math.floor(w * dpr);
  c.height = Math.floor(h * dpr);
  pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  pCtx.clearRect(0, 0, w, h);

  const pad = { top: 18, right: 44, bottom: 24, left: 42 };
  const plotW = Math.max(20, w - pad.left - pad.right);
  const plotH = Math.max(20, h - pad.top - pad.bottom);
  const lastStageSec = stages.length ? stages[stages.length - 1].endSec : 180;
  const maxSec = Math.max(lastStageSec, (d.weight ? d.weight.length : 0) + 10);
  const maxYWeight = Math.max(targetW * 1.1, Number(d.maxWeight || 0) * 1.05, 100);
  const maxYFlow = 12.0;

  const xSec = (s) => pad.left + (Math.min(maxSec, s) / maxSec) * plotW;
  const yW = (val) => pad.top + plotH - (Math.min(maxYWeight, Math.max(0, val)) / maxYWeight) * plotH;
  const yF = (val) => pad.top + plotH - (Math.min(maxYFlow, Math.max(0, val)) / maxYFlow) * plotH;

  // Cuadrícula cálida
  pCtx.save();
  pCtx.strokeStyle = 'rgba(243, 237, 230, 0.06)';
  pCtx.setLineDash([3, 4]);
  pCtx.beginPath();
  for (let g = 0; g <= 4; g++) {
    const gy = pad.top + (plotH * g) / 4;
    pCtx.moveTo(pad.left, gy);
    pCtx.lineTo(pad.left + plotW, gy);
  }
  for (let k = 1; k < 4; k++) {
    const gx = pad.left + (plotW * k) / 4;
    pCtx.moveTo(gx, pad.top);
    pCtx.lineTo(gx, pad.top + plotH);
  }
  pCtx.stroke();
  pCtx.restore();

  // Guías verticales sutiles por inicio de etapa
  pCtx.save();
  pCtx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
  pCtx.lineWidth = 1;
  pCtx.setLineDash([2, 4]);
  stages.forEach((s) => {
    if (s.startSec > 0) {
      const gx = xSec(s.startSec);
      pCtx.beginPath();
      pCtx.moveTo(gx, pad.top);
      pCtx.lineTo(gx, pad.top + plotH);
      pCtx.stroke();
    }
  });
  pCtx.restore();

  // Escalones ideales de la receta (línea punteada ámbar) con rampa exacta (pourEndSec)
  const metaMarkers = [];
  let prevTarget = 0;
  pCtx.save();
  pCtx.strokeStyle = 'rgba(251, 191, 36, 0.60)';
  pCtx.setLineDash([4, 4]);
  pCtx.lineWidth = 1.7;
  pCtx.beginPath();
  pCtx.moveTo(xSec(0), yW(0));
  stages.forEach((s) => {
    const pEnd = (s.pourEndSec !== undefined && s.pourEndSec !== null && s.pourEndSec >= s.startSec && s.pourEndSec <= s.endSec)
      ? s.pourEndSec
      : (s.startSec + Math.min(18, (s.endSec - s.startSec) * 0.6));
    if (s.targetW > prevTarget) {
      pCtx.lineTo(xSec(pEnd), yW(s.targetW));
      metaMarkers.push({ x: xSec(pEnd), y: yW(s.targetW), label: `${Math.round(s.targetW)}g` });
    } else {
      pCtx.lineTo(xSec(s.startSec), yW(s.targetW));
    }
    pCtx.lineTo(xSec(s.endSec), yW(s.targetW));
    prevTarget = s.targetW;
  });
  pCtx.stroke();
  pCtx.restore();

  // Marcadores de meta de peso sobre cada vertido (evitando solapes)
  if (metaMarkers.length > 0) {
    pCtx.save();
    pCtx.font = '700 9.5px ui-monospace, monospace';
    pCtx.textAlign = 'center';
    let lastLabelX = -999;
    metaMarkers.forEach((m) => {
      pCtx.fillStyle = '#fbbf24';
      pCtx.beginPath();
      pCtx.arc(m.x, m.y, 2.8, 0, Math.PI * 2);
      pCtx.fill();
      if (Math.abs(m.x - lastLabelX) >= 34) {
        const ly = m.y - 7 < pad.top + 8 ? m.y + 13 : m.y - 7;
        pCtx.fillStyle = '#fde68a';
        pCtx.fillText(m.label, Math.min(pad.left + plotW - 14, Math.max(pad.left + 14, m.x)), ly);
        lastLabelX = m.x;
      }
    });
    pCtx.restore();
  }

  // Curva real de agua vertida (g) + relleno suave + caudal (g/s)
  const wArr = Array.isArray(d.weight) ? d.weight : [];
  const fArr = Array.isArray(d.flow) ? d.flow : [];
  if (wArr.length > 0) {
    pCtx.save();
    pCtx.lineJoin = 'round';
    pCtx.lineCap = 'round';
    pCtx.beginPath();
    wArr.forEach((v, idx) => {
      const x = xSec(idx);
      const y = yW(v);
      if (idx === 0) pCtx.moveTo(x, y); else pCtx.lineTo(x, y);
    });
    pCtx.strokeStyle = '#10b981';
    pCtx.lineWidth = 2.6;
    pCtx.stroke();

    if (wArr.length > 1) {
      pCtx.lineTo(xSec(wArr.length - 1), pad.top + plotH);
      pCtx.lineTo(xSec(0), pad.top + plotH);
      pCtx.closePath();
      pCtx.fillStyle = 'rgba(16, 185, 129, 0.12)';
      pCtx.fill();
    }

    pCtx.beginPath();
    fArr.forEach((v, idx) => {
      const x = xSec(idx);
      const y = yF(v);
      if (idx === 0) pCtx.moveTo(x, y); else pCtx.lineTo(x, y);
    });
    pCtx.strokeStyle = '#38bdf8';
    pCtx.lineWidth = 2.0;
    pCtx.stroke();
    pCtx.restore();
  }

  // Ejes exteriores limpios (Peso izq, Caudal der, Tiempo abajo)
  pCtx.font = '600 10px ui-monospace, monospace';
  pCtx.textAlign = 'right';
  pCtx.fillStyle = '#34d399';
  for (let g = 0; g <= 4; g++) {
    const wLbl = Math.round(maxYWeight * (1 - g / 4));
    const gy = pad.top + (plotH * g) / 4 + (g === 0 ? 7 : (g === 4 ? 0 : 3));
    pCtx.fillText(`${wLbl}g`, pad.left - 6, gy);
  }
  pCtx.textAlign = 'left';
  pCtx.fillStyle = '#38bdf8';
  for (let g = 0; g <= 2; g++) {
    const fLbl = (maxYFlow * (1 - g / 2)).toFixed(0);
    const gy = pad.top + (plotH * g) / 2 + (g === 0 ? 7 : (g === 2 ? 0 : 3));
    pCtx.fillText(`${fLbl}g/s`, pad.left + plotW + 6, gy);
  }

  pCtx.fillStyle = '#a6998d';
  for (let k = 0; k <= 4; k++) {
    const sLbl = Math.round((maxSec * k) / 4);
    const xl = pad.left + (plotW * k) / 4;
    pCtx.textAlign = k === 0 ? 'left' : (k === 4 ? 'right' : 'center');
    pCtx.fillText(formatearMinSeg(sLbl).slice(0, -2), xl, h - 6);
  }
}

function descargarCsvPourover() {
  if (!lastPoCurveData || !Array.isArray(lastPoCurveData.weight) || lastPoCurveData.weight.length === 0) {
    mostrarToastIkape('Aún no hay curva de filtrado registrada', '#e67e22');
    return;
  }
  const method = lastPoCurveData.method || document.getElementById('poMethodSel')?.value || 'v60';
  const dose = Number(lastPoCurveData.dose || document.getElementById('poDoseInp')?.value || 15);
  const uiTotalW = parseFloat(String(document.getElementById('poWaterInp')?.value || '').replace(',', '.')) || Number(lastPoCurveData.targetWater || 240);
  const split = obtenerBalanceHieloPourover(method, dose, uiTotalW);
  const targetW = split.pourWater;
  const finalW = Number(lastPoCurveData.maxWeight || lastPoCurveData.weight[lastPoCurveData.weight.length - 1] || 0);
  const finalTotalWithIce = finalW + split.iceWater;
  const peakFlow = Number(lastPoCurveData.peakFlow || 0);
  const avgFlow = Number(lastPoCurveData.avgFlow || 0);
  const durationSec = Number(lastPoCurveData.elapsed || (lastPoCurveData.weight.length - 1) || 0);
  const dtTxt = formatearFechaHoraShot(new Date().toISOString(), false);

  const poBean = (typeof poSelectedBeanId !== 'undefined' && poSelectedBeanId !== null && Array.isArray(vaultBeansCache))
    ? vaultBeansCache.find((b) => Number(b.id) === Number(poSelectedBeanId))
    : null;
  const beanCtx = resolverContextoGranoCsv({ beanObj: poBean, dose });
  if (beanCtx.name && !beanCtx.brewTypeLabel) beanCtx.brewTypeLabel = 'Filtrados';
  const beanVals = construirValoresGranoCsv(beanCtx);
  const waterChem = calcularGotasAguaHervidor();
  const activeGrindTxt = (typeof obtenerResumenMoliendaPouroverParaTip === 'function')
    ? obtenerResumenMoliendaPouroverParaTip(method, split.iced)
    : '';
  const activeGrinderObj = (typeof obtenerMolinilloActivoPo === 'function' && typeof PO_GRINDERS !== 'undefined')
    ? PO_GRINDERS[obtenerMolinilloActivoPo()]
    : null;

  const headerCols = [
    'Tiempo(s)', 'Agua_Vertida(g)', 'Caudal_Tetera(g/s)', 'Ratio(1:X)', 'Metodo', 'Cafe(g)',
    'Fecha_Hora', 'Molino_PourOver', 'Molienda_PourOver', 'Modo_Hielo', 'Agua_Caliente_Meta_g', 'Hielo_g', 'Agua_Final_Vertida_g', 'Agua_Total_Con_Hielo_g',
    'Ratio_Final_Vertido', 'Ratio_Final_Con_Hielo', 'Duracion_s', 'Caudal_Pico_g_s', 'Caudal_Prom_g_s',
    'Agua_Perfil', 'Hervidor_ml', 'Gotas_Bicarbonato_A', 'Gotas_Epsom_B', 'KH_Aprox_ppm', 'GH_Aprox_ppm', 'TDS_Anadido_ppm',
    ...CSV_BEAN_HEADERS
  ];
  const staticTail = [
    dtTxt,
    activeGrinderObj ? activeGrinderObj.name : '',
    activeGrindTxt,
    split.iced ? `Si (${split.icePct}% hielo)` : 'No',
    targetW.toFixed(0),
    split.iceWater.toFixed(0),
    finalW.toFixed(1),
    finalTotalWithIce.toFixed(1),
    (finalW / Math.max(1, dose)).toFixed(2),
    (finalTotalWithIce / Math.max(1, dose)).toFixed(2),
    durationSec.toFixed(1),
    peakFlow.toFixed(1),
    avgFlow.toFixed(1),
    waterChem.profileLabel,
    String(waterChem.volMl),
    String(waterChem.dropsA),
    String(waterChem.dropsB),
    String(waterChem.actualKh),
    String(waterChem.actualGh),
    String(waterChem.approxTds),
    ...beanVals
  ];

  const rows = [headerCols.map(csvCell).join(',')];
  lastPoCurveData.weight.forEach((w, idx) => {
    const f = Number((lastPoCurveData.flow && lastPoCurveData.flow[idx]) || 0).toFixed(1);
    const r = (Number(w) / Math.max(1, dose)).toFixed(2);
    rows.push([idx, Number(w).toFixed(1), f, r, method, dose.toFixed(1), ...staticTail].map(csvCell).join(','));
  });
  const beanTag = beanCtx.name ? `_${beanCtx.name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 20)}` : '';
  const iceTag = split.iced ? '_ICE' : '';
  descargarArchivoCsv(rows.join('\n') + '\n', `Filtrado_${method}${iceTag}${beanTag}_${dose.toFixed(0)}g.csv`);
}

// ==========================================
// ENTRENADOR DE VERTIDOS (MODAL + AGUJA IKAPE)
// ==========================================
let poTrainerPollTimer = null;
const poTrainer = {
  min: 2.0,
  max: 3.5,
  sound: false,
  totalActiveSamples: 0,
  inZoneSamples: 0,
  sessionPeak: 0,
  highStreak: 0,
  lastBeepMs: 0,
  audioCtx: null
};

(function initEntrenadorVertidos() {
  try {
    const saved = JSON.parse(localStorage.getItem('po_flow_trainer_cfg') || 'null');
    if (saved) {
      if (saved.min >= 0.5 && saved.min <= 6.0) poTrainer.min = Number(saved.min);
      if (saved.max >= 1.0 && saved.max <= 8.0) poTrainer.max = Math.max(poTrainer.min + 0.3, Number(saved.max));
      poTrainer.sound = !!saved.sound;
    }
  } catch {}
  const minEl = document.getElementById('poTrainerMin');
  const maxEl = document.getElementById('poTrainerMax');
  const sndEl = document.getElementById('poTrainerSound');
  if (minEl) minEl.value = poTrainer.min.toFixed(1);
  if (maxEl) maxEl.value = poTrainer.max.toFixed(1);
  if (sndEl) sndEl.checked = poTrainer.sound;
  sincronizarZonaEntrenadorUi();
})();

function abrirEntrenadorVertidos() {
  const dlg = document.getElementById('poTrainerDialog');
  if (!dlg) return;
  sincronizarZonaEntrenadorUi();
  if (!dlg.open) dlg.showModal();
  if (poTrainerPollTimer) { clearTimeout(poTrainerPollTimer); poTrainerPollTimer = null; }
  pollIkapeTrainerLoop();
}

function cerrarEntrenadorVertidos() {
  if (poTrainerPollTimer) { clearTimeout(poTrainerPollTimer); poTrainerPollTimer = null; }
  const dlg = document.getElementById('poTrainerDialog');
  if (dlg && dlg.open) dlg.close();
}

function tararIkapeDesdeEntrenador() {
  if (typeof poWebBle !== 'undefined' && poWebBle.connected && typeof tararBalanzaPourover === 'function') {
    tararBalanzaPourover();
    return;
  }
  fetch('http://192.168.1.190/tare')
    .then(() => { if (typeof mostrarToast === 'function') mostrarToast('IKAPE Tarada (0.0 g)', '#10b981', 1800); })
    .catch(() => {});
}

async function pollIkapeTrainerLoop() {
  const dlg = document.getElementById('poTrainerDialog');
  if (!dlg || !dlg.open) return;

  if (typeof poWebBle !== 'undefined' && poWebBle.connected) {
    const flow = Math.max(0, Number(poLocal.smoothFlow || 0));
    const weight = Number(poLocal.currentWeight || poWebBle.rawGrams || 0);
    actualizarEntrenadorVertidos(flow, weight, true, poWebBle.label || 'BLE Directo');
    poTrainerPollTimer = setTimeout(pollIkapeTrainerLoop, 180);
    return;
  }

  // Reutilizar el polling compartido de ikape-oled.js si está fresco (< 900 ms) para evitar tormenta HTTP sobre .190
  if (typeof window !== 'undefined' && window.lastIkapeStatusAt && (Date.now() - window.lastIkapeStatusAt) < 900 &&
      typeof ikapeOnline !== 'undefined' && ikapeOnline) {
    const flow = Math.max(0, Number(typeof ikapeFlowActual !== 'undefined' ? ikapeFlowActual : 0));
    const weight = Number(typeof pesoGranosActual !== 'undefined' ? pesoGranosActual : 0);
    const bleOk = Boolean(typeof ikapeBleOnline !== 'undefined' && ikapeBleOnline);
    actualizarEntrenadorVertidos(flow, weight, bleOk, bleOk ? 'IKAPE BLE (.190)' : 'IKAPE sin balanza');
    poTrainerPollTimer = setTimeout(pollIkapeTrainerLoop, 220);
    return;
  }

  try {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 1400);
    const r = await fetch('http://192.168.1.190/status', { signal: ctrl.signal });
    clearTimeout(tid);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    window.lastIkapeStatusAt = Date.now();
    const flow = Math.max(0, Number(d.flow || 0));
    const weight = Number(d.pesoGranos !== undefined ? d.pesoGranos : (d.weight || 0));
    const bleOk = (d.ble == 1);
    actualizarEntrenadorVertidos(flow, weight, bleOk, bleOk ? 'IKAPE BLE (.190)' : 'IKAPE sin balanza');
  } catch {
    actualizarEntrenadorVertidos(0, 0, false, 'Sin conexión (.190)');
  }
  if (dlg.open) {
    poTrainerPollTimer = setTimeout(pollIkapeTrainerLoop, 350);
  }
}

function sincronizarZonaEntrenadorUi() {
  const maxScale = 6.0;
  const arcLen = Math.PI * 96; // ~301.59 px para radio 96
  const fMin = Math.max(0, Math.min(1, poTrainer.min / maxScale));
  const fMax = Math.max(fMin + 0.03, Math.min(1, poTrainer.max / maxScale));
  const startLen = fMin * arcLen;
  const zoneLen = (fMax - fMin) * arcLen;
  const svgZone = document.getElementById('poTrainerSvgZone');
  if (svgZone) {
    svgZone.setAttribute('stroke-dasharray', `${zoneLen.toFixed(1)} ${(arcLen + 20).toFixed(1)}`);
    svgZone.setAttribute('stroke-dashoffset', `${(-startLen).toFixed(1)}`);
  }
  const echoEl = document.getElementById('poTrainerTargetEcho');
  if (echoEl) {
    echoEl.textContent = `Zona objetivo: ${poTrainer.min.toFixed(1)} – ${poTrainer.max.toFixed(1)} g/s`;
  }
}

function guardarConfigEntrenador() {
  const minEl = document.getElementById('poTrainerMin');
  const maxEl = document.getElementById('poTrainerMax');
  const sndEl = document.getElementById('poTrainerSound');
  const rawMin = Math.max(0.5, Math.min(6.0, parseFloat(minEl?.value || '2.0') || 2.0));
  const rawMax = Math.max(rawMin + 0.3, Math.min(8.0, parseFloat(maxEl?.value || '3.5') || 3.5));
  poTrainer.min = Number(rawMin.toFixed(1));
  poTrainer.max = Number(rawMax.toFixed(1));
  poTrainer.sound = !!sndEl?.checked;
  if (minEl) minEl.value = poTrainer.min.toFixed(1);
  if (maxEl) maxEl.value = poTrainer.max.toFixed(1);
  localStorage.setItem('po_flow_trainer_cfg', JSON.stringify({
    min: poTrainer.min,
    max: poTrainer.max,
    sound: poTrainer.sound
  }));
  sincronizarZonaEntrenadorUi();
}

function aplicarPresetEntrenador(minVal, maxVal) {
  const minEl = document.getElementById('poTrainerMin');
  const maxEl = document.getElementById('poTrainerMax');
  if (minEl) minEl.value = Number(minVal).toFixed(1);
  if (maxEl) maxEl.value = Number(maxVal).toFixed(1);
  guardarConfigEntrenador();
}

function resetearEntrenadorVertidos() {
  poTrainer.totalActiveSamples = 0;
  poTrainer.inZoneSamples = 0;
  poTrainer.sessionPeak = 0;
  poTrainer.highStreak = 0;
  const stabEl = document.getElementById('poTrainerStability');
  const peakEl = document.getElementById('poTrainerPeak');
  if (stabEl) stabEl.textContent = '--%';
  if (peakEl) peakEl.textContent = '0.0 g/s';
}

function beepExcesoCaudal() {
  const now = Date.now();
  if (!poTrainer.sound || (now - poTrainer.lastBeepMs < 1500)) return;
  poTrainer.lastBeepMs = now;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!poTrainer.audioCtx) poTrainer.audioCtx = new AudioCtx();
    const ctx = poTrainer.audioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.setValueAtTime(580, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {}
}

function actualizarEntrenadorVertidos(curF, curW = 0, bleOk = true, connLabel = '') {
  const valEl = document.getElementById('poTrainerFlowVal');
  const wEl = document.getElementById('poTrainerWeightVal');
  const pillEl = document.getElementById('poTrainerConnPill');
  const coachEl = document.getElementById('poTrainerCoach');
  const needleEl = document.getElementById('poTrainerSvgNeedle');
  const stabEl = document.getElementById('poTrainerStability');
  const peakEl = document.getElementById('poTrainerPeak');
  if (!valEl || !coachEl || !needleEl) return;

  if (pillEl && connLabel) {
    pillEl.textContent = connLabel;
    pillEl.className = bleOk ? 'phase-badge is-good' : 'phase-badge is-adjust';
  }
  if (wEl) wEl.textContent = `${Number(curW || 0).toFixed(1)} g`;
  valEl.innerHTML = `${curF.toFixed(1)} <span style="font-size:12px; color:var(--muted);">g/s</span>`;

  const deg = -90 + (Math.max(0, Math.min(6.0, curF)) / 6.0) * 180;
  needleEl.style.transform = `rotate(${deg.toFixed(1)}deg)`;

  if (curF > poTrainer.sessionPeak) poTrainer.sessionPeak = curF;
  if (peakEl) {
    peakEl.textContent = `${poTrainer.sessionPeak.toFixed(1)} g/s`;
    peakEl.style.color = poTrainer.sessionPeak > poTrainer.max ? '#f87171' : '#fbbf24';
  }

  if (!bleOk) {
    poTrainer.highStreak = 0;
    coachEl.className = 'po-trainer-coach is-idle';
    coachEl.textContent = '🔌 Enciende la balanza IKAPE para medir el caudal en vivo';
    return;
  }

  if (curF < 0.25) {
    poTrainer.highStreak = 0;
    coachEl.className = 'po-trainer-coach is-idle';
    coachEl.textContent = '⏸️ Listo: empieza a verter agua sobre la taza';
    return;
  }

  poTrainer.totalActiveSamples++;
  if (curF >= poTrainer.min && curF <= poTrainer.max) {
    poTrainer.inZoneSamples++;
    poTrainer.highStreak = 0;
    coachEl.className = 'po-trainer-coach is-ok';
    coachEl.textContent = '✅ ¡Ritmo perfecto! Mantén la altura de la tetera';
  } else if (curF < poTrainer.min) {
    poTrainer.highStreak = 0;
    coachEl.className = 'po-trainer-coach is-low';
    coachEl.textContent = `⬆️ Muy suave (${curF.toFixed(1)} g/s) — abre un poco más el chorro`;
  } else {
    poTrainer.highStreak++;
    coachEl.className = 'po-trainer-coach is-high';
    coachEl.textContent = `⬇️ ¡Muy rápido (${curF.toFixed(1)} g/s)! Baja o inclina menos la tetera`;
    if (poTrainer.highStreak >= 2) beepExcesoCaudal();
  }

  if (stabEl && poTrainer.totalActiveSamples > 0) {
    const pctZone = Math.round((poTrainer.inZoneSamples / poTrainer.totalActiveSamples) * 100);
    stabEl.textContent = `${pctZone}%`;
    stabEl.style.color = pctZone >= 70 ? '#34d399' : (pctZone >= 45 ? '#fbbf24' : '#f87171');
  }
}

// ==========================================
// HISTORIAL PERSISTENTE POUR-OVER (.190 + LOCALSTORAGE)
// ==========================================
const PO_HISTORY_STORAGE = 'ikape_pourover_history_v1';
const MAX_PO_HISTORY = 12;
let poHistorySavedForRun = false;
let poHistoryItems = (() => {
  try {
    const arr = JSON.parse(localStorage.getItem(PO_HISTORY_STORAGE) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
})();

function normalizarRegistroPourover(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const wArr = Array.isArray(raw.weight) ? raw.weight.map((v) => Number(Number(v || 0).toFixed(1))) : [];
  const fArr = Array.isArray(raw.flow) ? raw.flow.map((v) => Number(Number(v || 0).toFixed(1))) : [];
  const finalW = Number(raw.finalWeight ?? raw.maxWeight ?? (wArr.length ? wArr[wArr.length - 1] : 0)) || 0;
  const elapsed = Number(raw.elapsed ?? raw.elapsedSec ?? 0) || 0;
  const dose = Number(raw.dose || 15) || 15;
  const targetWater = Number(raw.targetWater || 240) || 240;
  let tsSec = Number(raw.ts || 0);
  if (!tsSec || tsSec < 1700000000) tsSec = Math.floor(Date.now() / 1000);
  return {
    id: Number(raw.id || 0),
    ts: tsSec,
    method: String(raw.method || 'v60'),
    bean: String(raw.bean || 'Sin grano').trim(),
    dose: Number(dose.toFixed(1)),
    targetWater: Number(targetWater.toFixed(0)),
    finalWeight: Number(finalW.toFixed(1)),
    elapsed: Number(elapsed.toFixed(1)),
    peakFlow: Number(Number(raw.peakFlow || (fArr.length ? Math.max(...fArr) : 0)).toFixed(1)),
    avgFlow: Number(Number(raw.avgFlow || (elapsed > 1 ? finalW / elapsed : 0)).toFixed(2)),
    weight: wArr,
    flow: fArr,
    geminiAnalysis: raw.geminiAnalysis || null
  };
}

function guardarHistorialPouroverLocal() {
  try {
    localStorage.setItem(PO_HISTORY_STORAGE, JSON.stringify(poHistoryItems.slice(0, MAX_PO_HISTORY)));
  } catch { }
}

function muestrearCurvaPo(arr, maxLen = 40) {
  if (!Array.isArray(arr) || arr.length <= maxLen) return Array.isArray(arr) ? arr : [];
  const out = [];
  const step = (arr.length - 1) / (maxLen - 1);
  for (let i = 0; i < maxLen; i++) {
    out.push(Number(Number(arr[Math.round(i * step)] || 0).toFixed(1)));
  }
  return out;
}

function guardarSesionPouroverEnHistorial(d, opts = {}) {
  const poBean = (typeof poSelectedBeanId !== 'undefined' && poSelectedBeanId !== null && Array.isArray(vaultBeansCache))
    ? vaultBeansCache.find((b) => Number(b.id) === Number(poSelectedBeanId))
    : null;
  const impRec = (typeof obtenerRecetaImportadaPourover === 'function') ? obtenerRecetaImportadaPourover() : null;
  const norm = normalizarRegistroPourover({
    ...d,
    ts: Math.floor(Date.now() / 1000),
    bean: (d && d.bean) || (poBean ? poBean.name : (impRec ? (impRec.coffee.name || impRec.title) : 'Filtrado'))
  });
  if (!norm || norm.finalWeight < 10) return;

  const isDup = poHistoryItems.some((x) =>
    x && Math.abs(x.ts - norm.ts) < 25 && Math.abs(x.finalWeight - norm.finalWeight) < 3.0 && Math.abs(x.elapsed - norm.elapsed) < 3.0
  );
  if (!isDup) {
    poHistoryItems.unshift(norm);
    poHistoryItems = poHistoryItems.slice(0, MAX_PO_HISTORY);
    guardarHistorialPouroverLocal();
    renderizarHistorialPourover();
  }

  if (!opts.skipRemote && typeof ikapeOnline !== 'undefined' && ikapeOnline) {
    fetch('http://192.168.1.190/pouroverHistory', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        ts: norm.ts,
        method: norm.method,
        bean: norm.bean,
        dose: norm.dose,
        targetWater: norm.targetWater,
        finalWeight: norm.finalWeight,
        elapsed: norm.elapsed,
        peakFlow: norm.peakFlow,
        avgFlow: norm.avgFlow,
        weight: muestrearCurvaPo(norm.weight, 40),
        flow: muestrearCurvaPo(norm.flow, 40)
      })
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res && res.id && poHistoryItems[0] && poHistoryItems[0].ts === norm.ts) {
          poHistoryItems[0].id = Number(res.id);
          guardarHistorialPouroverLocal();
        }
      })
      .catch(() => {});
  }
}

async function sincronizarHistorialPourover(manual = false) {
  try {
    const r = await fetch('http://192.168.1.190/pouroverHistory');
    if (!r.ok) throw new Error('HTTP_' + r.status);
    const list = await r.json();
    if (Array.isArray(list)) {
      list.forEach((raw) => {
        const norm = normalizarRegistroPourover(raw);
        if (!norm) return;
        const dup = poHistoryItems.find((ex) =>
          (norm.id > 0 && ex.id === norm.id) ||
          (Math.abs(ex.ts - norm.ts) <= 25 && Math.abs(ex.finalWeight - norm.finalWeight) <= 3.0)
        );
        if (dup) {
          if (norm.id > 0 && !dup.id) dup.id = norm.id;
          if (norm.weight.length > dup.weight.length) {
            dup.weight = norm.weight;
            dup.flow = norm.flow;
          }
        } else {
          poHistoryItems.push(norm);
        }
      });
      poHistoryItems.sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0));
      poHistoryItems = poHistoryItems.slice(0, MAX_PO_HISTORY);
      guardarHistorialPouroverLocal();
      renderizarHistorialPourover();
      if (manual) mostrarToastIkape(`✔ Historial Pour-Over sincronizado (${poHistoryItems.length})`, '#10b981');
    }
  } catch {
    if (manual) mostrarToastIkape('Sin conexión con IKAPE (.190) — mostrando caché local', '#f59e0b');
  }
}

function verGraficoPouroverHistorial(idx) {
  const item = poHistoryItems[idx];
  if (!item) return;
  lastPoCurveData = {
    source: 'history',
    state: 3,
    method: item.method,
    dose: item.dose,
    targetWater: item.targetWater,
    elapsed: item.elapsed,
    currentWeight: item.finalWeight,
    currentFlow: 0,
    maxWeight: item.finalWeight,
    peakFlow: item.peakFlow,
    avgFlow: item.avgFlow,
    weight: [...(item.weight || [])],
    flow: [...(item.flow || [])]
  };
  renderizarVistaPourover(lastPoCurveData);
  mostrarToastIkape(`📈 Cargado ${item.method.toUpperCase()} · ${item.finalWeight.toFixed(1)}g en gráfico`, '#38bdf8');
  document.getElementById('pouroverCanvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function eliminarPouroverHistorial(idx) {
  const item = poHistoryItems[idx];
  if (!item) return;
  poHistoryItems.splice(idx, 1);
  guardarHistorialPouroverLocal();
  renderizarHistorialPourover();
  if (item.id > 0 && typeof ikapeOnline !== 'undefined' && ikapeOnline) {
    fetch(`http://192.168.1.190/pouroverHistory?action=delete&id=${encodeURIComponent(item.id)}`).catch(() => {});
  }
}

function limpiarHistorialPourover() {
  if (!confirm('¿Vaciar el historial de filtrados Pour-Over (local e IKAPE .190)?')) return;
  poHistoryItems = [];
  guardarHistorialPouroverLocal();
  renderizarHistorialPourover();
  fetch('http://192.168.1.190/pouroverHistory?action=clear').catch(() => {});
}

function renderizarHistorialPourover() {
  const grid = document.getElementById('poHistoryList');
  const badge = document.getElementById('poHistoryCountBadge');
  if (badge) badge.textContent = badge.classList.contains('po-tab-badge')
    ? String(poHistoryItems.length)
    : `${poHistoryItems.length} guardado${poHistoryItems.length === 1 ? '' : 's'}`;
  if (!grid) return;
  if (poHistoryItems.length === 0) {
    grid.innerHTML = '<div style="color:var(--muted); font-size:12px;">Sin filtrados guardados aún. Al terminar un Pour-Over se guardará aquí y en IKAPE (.190).</div>';
    return;
  }
  grid.innerHTML = '';
  poHistoryItems.forEach((it, idx) => {
    const dtTxt = typeof formatearFechaHoraShot === 'function' ? formatearFechaHoraShot(it.ts, true) : '';
    const ratioReal = it.dose > 0 ? (it.finalWeight / it.dose).toFixed(1) : '--';
    const card = document.createElement('div');
    card.className = 'po-hist-card';
    const methSelHist = document.getElementById('poMethodSel');
    const methOptLabel = methSelHist ? Array.from(methSelHist.options).find((o) => o.value === it.method)?.textContent : '';
    const safeMethod = escapeHtmlSafe((methOptLabel || it.method || 'Pour-Over').toUpperCase());
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <b style="color:var(--gold); font-size:12px;">#${poHistoryItems.length - idx} · ${safeMethod}</b>
        <span style="color:var(--muted); font-size:10.5px;">${escapeHtmlSafe(dtTxt || 'Sin fecha')}</span>
      </div>
      <div style="font-size:11.5px; color:#f8fafc; font-weight:600;">🫘 ${escapeHtmlSafe(it.bean || 'Sin grano')}</div>
      <div style="font-size:11px; color:#cbd5e1; font-variant-numeric:tabular-nums;">
        ${it.dose.toFixed(1)}g → <b style="color:#34d399;">${it.finalWeight.toFixed(1)}g</b> (1:${ratioReal}) · ${formatearMinSeg(it.elapsed).slice(0, -2)} · Pico ${it.peakFlow.toFixed(1)}g/s
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">
        <button type="button" class="ikape-mini-btn" style="font-size:10.5px; padding:4px 8px;" onclick="verGraficoPouroverHistorial(${idx})">📈 Ver</button>
        <button type="button" class="ikape-mini-btn" style="font-size:10.5px; padding:4px 8px; border-color:rgba(167,139,250,0.55); color:#ddd6fe;" onclick="analizarPourOverConGemini(${idx})">✨ Gemini</button>
        <button type="button" class="ikape-mini-btn" style="font-size:10.5px; padding:4px 8px; margin-left:auto; color:#fca5a5;" onclick="eliminarPouroverHistorial(${idx})" title="Borrar">✖</button>
      </div>
    `;
    grid.appendChild(card);
  });
}
renderizarHistorialPourover();
