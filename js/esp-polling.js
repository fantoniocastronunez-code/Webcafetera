let espPollFailCount = 0;
let espFastFailCount = 0;
let espAutoPaused = false;
let espMixedBlocked = false;
let espPollTimer = null;
let espPollInFlight = false;
let espHistorySyncScheduled = false;
let osterWs = null;
let osterWsConnected = false;
let osterWsRetryTimer = null;

function connectOsterWS() {
  if (osterWs && (osterWs.readyState === WebSocket.OPEN || osterWs.readyState === WebSocket.CONNECTING)) return;
  if (espMixedBlocked || espAutoPaused) return;
  try {
    const ws = new WebSocket('ws://192.168.1.189:81/');
    osterWs = ws;
    ws.onopen = () => {
      osterWsConnected = true;
      espPollFailCount = 0;
      actualizarPillRedHeader();
    };
    ws.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data);
        if (d && d.actual !== undefined) {
          procesarStatusOster(d, 'ws');
        }
      } catch {}
    };
    ws.onclose = () => {
      osterWsConnected = false;
      osterWs = null;
      if (!espAutoPaused && !espMixedBlocked && !document.hidden) {
        if (osterWsRetryTimer) clearTimeout(osterWsRetryTimer);
        osterWsRetryTimer = setTimeout(connectOsterWS, 4000);
      }
    };
    ws.onerror = () => {
      osterWsConnected = false;
    };
  } catch {
    osterWsConnected = false;
  }
}

function actualizarPillRedHeader() {
  const pill = document.getElementById('headerNetPill');
  if (!pill) return;
  const osterOk = (espPollFailCount < 3 && !espAutoPaused && !espMixedBlocked && lastStatusData !== null);
  const ikapeOk = (typeof ikapeOnline !== 'undefined' && ikapeOnline && (typeof ikapeFailCount === 'undefined' || ikapeFailCount < 3));
  const lnaBlocked = (typeof lnaLocalState !== 'undefined' && (lnaLocalState === 'denied' || (lnaLocalState === 'prompt' && !lnaUserGestured)));
  if ((osterOk || ikapeOk) && !lnaBlocked) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  if (typeof lnaLocalState !== 'undefined' && lnaLocalState === 'prompt' && !lnaUserGestured) {
    pill.textContent = '🔓 Permitir red local · Conectar';
    pill.title = 'Pulsa para conceder acceso a tu red local (.189 Oster / .190 IKAPE) desde HTTPS.';
    pill.style.borderColor = 'rgba(56,189,248,0.55)';
    pill.style.color = '#7dd3fc';
  } else if (espMixedBlocked || (typeof ikapeMixedBlocked !== 'undefined' && ikapeMixedBlocked) || (typeof lnaLocalState !== 'undefined' && lnaLocalState === 'denied')) {
    pill.textContent = '🔒 Permitir HTTP local · Reintentar';
    pill.title = 'Chrome bloqueó HTTP local (192.168.1.x) desde HTTPS. Permite "Acceso a red local / Contenido no seguro" en el candado de la URL y pulsa para reintentar.';
    pill.style.borderColor = 'rgba(245,158,11,0.55)';
    pill.style.color = '#fde68a';
  } else if ((espAutoPaused || espPollFailCount >= 3) && (typeof ikapeAutoPaused === 'undefined' || ikapeAutoPaused || (typeof ikapeFailCount !== 'undefined' && ikapeFailCount >= 3))) {
    pill.textContent = '🔌 Sin red ESP32 · Reintentar';
    pill.title = 'Buscando reconexión automática con ESP32 (.189 / .190). Pulsa para reintentar ahora.';
    pill.style.borderColor = 'rgba(148,163,184,0.35)';
    pill.style.color = '#cbd5e1';
  } else {
    pill.textContent = '⏳ Conectando ESP32...';
    pill.title = 'Buscando Oster (.189) e IKAPE (.190)...';
  }
}

function reconectarHardwareEsp(silent = false) {
  if (typeof lnaUserGestured !== 'undefined') lnaUserGestured = true;
  if (espPollTimer) { clearTimeout(espPollTimer); espPollTimer = null; }
  espPollFailCount = 0;
  espFastFailCount = 0;
  espAutoPaused = false;
  espMixedBlocked = false;
  if (typeof ikapePollTimer !== 'undefined' && ikapePollTimer) { clearTimeout(ikapePollTimer); ikapePollTimer = null; }
  if (typeof ikapeFailCount !== 'undefined') ikapeFailCount = 0;
  if (typeof ikapeFastFailCount !== 'undefined') ikapeFastFailCount = 0;
  if (typeof ikapeAutoPaused !== 'undefined') ikapeAutoPaused = false;
  if (typeof ikapeMixedBlocked !== 'undefined') ikapeMixedBlocked = false;
  actualizarPillRedHeader();
  pedirDatos();
  if (typeof pedirDatosBalanzaGranos === 'function') pedirDatosBalanzaGranos();
  if (typeof sincronizarPendientesIkape === 'function') sincronizarPendientesIkape();
  if (!silent) {
    mostrarToast('Reintentando conexión con ESP32 (.189 / .190)...', '#38bdf8', 2200);
  }
}

function pedirDatos() {
  if (espAutoPaused || espPollInFlight) return;
  if (typeof lnaLocalState !== 'undefined' && location.protocol === 'https:' && !lnaUserGestured && (lnaLocalState === 'prompt' || lnaLocalState === 'denied')) {
    espAutoPaused = true;
    actualizarPillRedHeader();
    return;
  }
  if (espPollTimer) { clearTimeout(espPollTimer); espPollTimer = null; }
  espPollInFlight = true;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);
  fetch('http://192.168.1.189/status', { signal: controller.signal }).then(r => {
    clearTimeout(timeoutId);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(d => {
    espPollInFlight = false;
    procesarStatusOster(d, 'http');
    if (!osterWsConnected && !osterWs) connectOsterWS();
    const nextPollMs = document.hidden
      ? 2500
      : (osterWsConnected ? 2500 : ((d.bomba == 1 || d.calAct == 1 || d.vapor == 1) ? 150 : 400));
    espPollTimer = setTimeout(pedirDatos, nextPollMs);
  }).catch(() => {
    clearTimeout(timeoutId);
    espPollInFlight = false;
    const elapsedMs = Date.now() - startedAt;
    espPollFailCount = espPollFailCount + 1;
    if (location.protocol === 'https:' && elapsedMs < 120 && (typeof lnaLocalState === 'undefined' || lnaLocalState !== 'granted')) {
      espFastFailCount = espFastFailCount + 1;
    } else {
      espFastFailCount = 0;
    }
    if ((typeof lnaLocalState !== 'undefined' && lnaLocalState === 'denied') || espFastFailCount >= 3) {
      espMixedBlocked = true;
    }
    if (espMixedBlocked && typeof lnaLocalState !== 'undefined' && lnaLocalState === 'denied') {
      espAutoPaused = true;
      actualizarPillRedHeader();
      return;
    }
    actualizarPillRedHeader();
    const retryMs = espMixedBlocked
      ? 10000
      : (espPollFailCount < 3 ? 1500 : (espPollFailCount < 6 ? 3000 : 5000));
    espPollTimer = setTimeout(pedirDatos, retryMs);
  });
}

let lastHwFaultShown = 'OK';
function actualizarSaludHardwareUi(d) {
  const pill = document.getElementById('headerHwPill');
  if (!pill || !d) return;
  const fault = String(d.hwFault || 'OK').trim() || 'OK';
  const dimmerBad = (d.dimmerOk === 0);
  const effectiveFault = fault !== 'OK' ? fault : (dimmerBad ? 'DIMMER_I2C' : 'OK');
  if (effectiveFault !== 'OK') {
    const labelMap = {
      THERMO_FAIL: '⚠ Fallo Termopar MAX6675',
      DIMMER_I2C: '⚠ Error Bus I2C DimmerLink',
      HEATER_STALL: '⚠ Caldera sin subida térmica',
      NO_PRESSURE: '⚠ Bomba sin presión'
    };
    const msg = labelMap[effectiveFault] || ('⚠ Alerta HW: ' + effectiveFault);
    pill.hidden = false;
    pill.textContent = msg;
    pill.className = 'header-pill-btn is-hw-fault';
    if (lastHwFaultShown !== effectiveFault) {
      lastHwFaultShown = effectiveFault;
      if (typeof mostrarToast === 'function') mostrarToast(msg, '#ef4444', 4200);
    }
  } else {
    lastHwFaultShown = 'OK';
    pill.hidden = true;
    pill.className = 'header-pill-btn';
  }
}

function procesarStatusOster(d, source = 'http') {
    espPollFailCount = 0;
    espFastFailCount = 0;
    espAutoPaused = false;
    espMixedBlocked = false;
    lastStatusData = d;
    actualizarPillRedHeader();
    actualizarSaludHardwareUi(d);
    if (!espHistorySyncScheduled && typeof initialHistoryLoaded !== 'undefined' && !initialHistoryLoaded && typeof fetchAndRenderHistory === 'function') {
      espHistorySyncScheduled = true;
      setTimeout(() => { fetchAndRenderHistory().finally(() => { espHistorySyncScheduled = false; }); }, 150);
    }
    const pidSnapshot = {
      objetivo: d.objetivo, offset: d.offset, extMode: d.extMode,
      sTemp: d.sTemp, sPres: d.sPres, tiempo: d.tiempo, peakP: d.peakP,
      kpr: d.kpr, kir: d.kir, kdr: d.kdr, pwrr: d.pwrr,
      kpe: d.kpe, kie: d.kie, kde: d.kde, blow: d.blow, pwrf: d.pwrf,
      kpt: d.kpt, kit: d.kit, kdt: d.kdt, pmin: d.pmin, pmax: d.pmax, pwrb: d.pwrb,
      kpv: d.kpv, kiv: d.kiv, kdv: d.kdv, von: d.von, voff: d.voff,
      pre: d.pre, pausa: d.pausa, expTime: d.expTime, tWeight: d.tWeight, bbwOff: d.bbwOff, grind: d.grind,
      dMin: d.dMin, pLim: d.pLim, pProf: d.pProf, pMan: d.pMan, pStg1: d.pStg1, tStg1: d.tStg1,
      pStg2: d.pStg2, pStg3: d.pStg3, pTailG: d.pTailG
    };
    const pidSig = JSON.stringify(pidSnapshot);
    if (pidSig !== lastPidCacheSig) {
      lastPidCacheSig = pidSig;
      cachedPidSettings = pidSnapshot;
      localStorage.setItem('esp32_last_pid_settings', pidSig);
    }
    document.getElementById('valTemp').innerHTML = d.actual.toFixed(1) + '<span class="unit">°C</span>';
    let currentPres = d.presion || 0;

    if (d.pLim !== undefined) {
      const sliderUnlocked = (Date.now() >= lockPresSliderUntil);
      if (d.dMin !== undefined && sliderUnlocked) pressureCfg.dMin = Number(d.dMin);
      pressureCfg.pLim = Number(d.pLim);
      pressureCfg.pProf = (d.pProf == 1);
      if (sliderUnlocked) pressureCfg.pMan = Number(d.pMan ?? pressureCfg.pMan);
      pressureCfg.pStg1 = Number(d.pStg1 ?? pressureCfg.pStg1);
      pressureCfg.tStg1 = Number(d.tStg1 ?? pressureCfg.tStg1);
      if (sliderUnlocked) pressureCfg.pStg2 = Number(d.pStg2 ?? pressureCfg.pStg2);
      pressureCfg.pStg3 = Number(d.pStg3 ?? pressureCfg.pStg3);
      pressureCfg.pTailG = Number(d.pTailG ?? pressureCfg.pTailG);
      if (sliderUnlocked) {
        pressureCfg.pTarget = Number(d.pTarget ?? pressureCfg.pTarget);
        pressureCfg.pOverride = (d.pOverride == 1);
      }
      pressureCfg.pStage = Number(d.pStage || 0);
      pressureCfg.dimmer = Number(d.dimmer || 0);
      if (d.bPreM !== undefined) pressureCfg.bPreM = Number(d.bPreM);
      if (d.bPreP !== undefined) pressureCfg.bPreP = Number(d.bPreP);
      if (d.bMaxP !== undefined && sliderUnlocked) pressureCfg.bMaxP = Number(d.bMaxP);
      if (d.b1Drop !== undefined) pressureCfg.b1Drop = Number(d.b1Drop);
      if (d.bTailP !== undefined) pressureCfg.bTailP = Number(d.bTailP);
      if (d.bTailG !== undefined) pressureCfg.bTailG = Number(d.bTailG);
      if (d.bFlowL !== undefined) pressureCfg.bFlowL = Number(d.bFlowL);
      if (d.bFlowCap !== undefined) pressureCfg.bFlowCap = Number(d.bFlowCap);
      if (d.pZeroV !== undefined) pressureCfg.pZeroV = Number(d.pZeroV);
      if (d.vSens !== undefined) pressureCfg.vSens = Number(d.vSens);
      if (d.calAct !== undefined) pressureCfg.calAct = (d.calAct == 1);
      if (d.calPct !== undefined && Date.now() >= lockCalSliderUntil) pressureCfg.calPct = Number(d.calPct);
    }

    if (d.tasteAssist !== undefined && Date.now() >= lockInputsUntil &&
        document.getElementById('modalBbw')?.style.display !== 'flex' &&
        typeof setAsistenteSaborBbw === 'function' &&
        typeof bbwTasteAssistEnabled !== 'undefined' &&
        Number(d.tasteAssist) !== (bbwTasteAssistEnabled ? 1 : 0)) {
      setAsistenteSaborBbw(Number(d.tasteAssist) === 1);
    }

    if (d.tasteSeq !== undefined && Number(d.tasteSeq) > 0 && Number(d.tasteSeq) !== window._lastEspTasteSeq) {
      window._lastEspTasteSeq = Number(d.tasteSeq);
      if (typeof initialHistoryLoaded !== 'undefined' && initialHistoryLoaded && typeof fetchAndRenderHistory === 'function') {
        fetchAndRenderHistory();
      }
    }

    const cDlgOpen = document.getElementById('calibDialog')?.open;
    if (cDlgOpen) {
      const calSld = document.getElementById('calDimmerSlider');
      if (calSld && pressureCfg.calAct && Date.now() >= lockCalSliderUntil && document.activeElement !== calSld) {
        calSld.value = Math.max(5, Math.min(90, Math.round(Number(pressureCfg.calPct || 25))));
        syncPresSlider(calSld, '%');
      }
      actualizarUiCalibracionCeroBar();
    }

    if (typeof actualizarUiCalibracionOffsetAgua === 'function' && document.getElementById('waterOffsetDialog')?.open) {
      actualizarUiCalibracionOffsetAgua(d);
    }

    if (Date.now() < lockExtModeUntil && pendingExtModeVal !== null) {
      if (d.extMode == pendingExtModeVal) {
        lockExtModeUntil = 0;
        pendingExtModeVal = null;
      }
    }
    const effExtMode = Number((Date.now() < lockExtModeUntil && pendingExtModeVal !== null) ? pendingExtModeVal : d.extMode);
    if (typeof fallbackExtModeVal !== 'undefined' && Date.now() >= lockExtModeUntil && d.extMode !== undefined) {
      fallbackExtModeVal = Number(d.extMode) || 0;
    }
    const isBbwMode = (effExtMode === 1);
    const isSpMode = (effExtMode === 2);
    if (typeof actualizarTelemetriaSprofiler === 'function') {
      actualizarTelemetriaSprofiler(d);
    }
    const spStageLabel = (d.spPh > 0 && d.spTot > 0) ? `SP F${d.spPh}/${d.spTot}` : 'SPROFILER';
    const stageLabels = {
      1: pressureCfg.b1Drop ? 'E1 PRE (1ª GOTA)' : 'E1 PRE-INF',
      2: isBbwMode ? (pressureCfg.bFlowCap ? '🛡️ TOPE CAUDAL' : 'EXTRACCIÓN BBW') : 'E2 PRINCIPAL',
      3: isBbwMode ? `DECLINACIÓN -${Number(pressureCfg.bTailG || 8).toFixed(0)}g` : `E3 -${Number(pressureCfg.pTailG).toFixed(0)}g`,
      4: (!isBbwMode && pressureCfg.pProf) ? 'MANUAL VIVO' : 'FIJA',
      5: 'FRENO',
      6: 'PAUSA BLOOM',
      7: spStageLabel
    };
    const stageTag = stageLabels[pressureCfg.pStage] || '';

    // Telemetría digital de presión y medidores de arco (Warm Specialty Atelier)
    const arcLen = 163.4;
    const arcTempEl = document.getElementById('arcTempFill');
    if (arcTempEl && d.actual !== undefined) {
      const maxTSpan = d.vapor == 1 ? 155 : 110;
      const pctT = Math.max(0.03, Math.min(1, (Number(d.actual) - 20) / (maxTSpan - 20)));
      arcTempEl.setAttribute('stroke-dashoffset', (arcLen * (1 - pctT)).toFixed(1));
    }
    const arcPresEl = document.getElementById('arcPresFill');
    if (arcPresEl) {
      const pctP = Math.max(0, Math.min(1, currentPres / 12.0));
      arcPresEl.setAttribute('stroke-dashoffset', (arcLen * (1 - pctP)).toFixed(1));
    }

    document.getElementById('valPres').innerHTML = currentPres.toFixed(1) + '<span class="unit">bar</span>';
    const presDimSub = document.getElementById('atelierPresDimmerSub');
    if (presDimSub) {
      if (d.bomba == 1 && d.vapor != 1) {
        const subColor = d.freno == 1 ? '#ef4444' : ((pressureCfg.pStage === 3 || pressureCfg.pStage === 6) ? '#fbbf24' : '#38bdf8');
        presDimSub.innerHTML = `<span style="color:${subColor}; font-weight:700;">${escapeHtmlSafe(stageTag || 'EN VIVO')} → ${pressureCfg.pTarget.toFixed(1)}b (${pressureCfg.dimmer}%)</span>`;
      } else {
        const ceilShow = isBbwMode ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pLim || 10.0);
        presDimSub.textContent = `Bomba ${pressureCfg.dimmer}% · Tope ${ceilShow.toFixed(1)}b`;
      }
    }

    state.target = Math.round(d.objetivo);
    document.getElementById('valMeta').innerText = state.target;
    const valTimeEl = document.getElementById('valTime');
    if (d.freno == 1) {
      valTimeEl.innerHTML = `🛑 ` + d.tiempo.toFixed(1) + '<span class="unit">s</span>';
      valTimeEl.classList.add('freno-activo');
    } else {
      valTimeEl.innerHTML = d.tiempo.toFixed(1) + '<span class="unit">s</span>';
      valTimeEl.classList.remove('freno-activo');
    }

    // Actualizar tarjeta contextual de modo y barra de control en vivo
    const pCardTitle = document.getElementById('presCardTitle');
    if (pCardTitle) pCardTitle.innerText = isSpMode ? '📂 PERFILES SPROFILER' : (isBbwMode ? '⚖️ BREW BY WEIGHT' : '🎚️ FLOW PROFILING');
    const basketBar = document.getElementById('quickBbwBasketBar');
    if (basketBar) basketBar.hidden = !isBbwMode;
    const spBox = document.getElementById('quickSprofilerBox');
    if (spBox) spBox.hidden = !isSpMode;
    const sliderWrap = document.getElementById('quickPresSliderWrap');
    if (sliderWrap) sliderWrap.hidden = (isSpMode && d.bomba != 1);

    const activeCeil = isBbwMode ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pLim || 10.0);
    const dimBadge = document.getElementById('valDimmerBadge');
    if (dimBadge) dimBadge.innerText = `${pressureCfg.dimmer}% · Tope ${activeCeil.toFixed(1)}b`;

    const qSum = document.getElementById('quickPresSummary');
    if (qSum) {
      if (isSpMode) {
        qSum.innerText = (d.bomba == 1 && d.spPh > 0)
          ? `Ejecutando ${d.spName || 'Perfil'} · Fase ${d.spPh}/${d.spTot} · Agua est. ${Number(d.spWater || 0).toFixed(1)} mL`
          : `OPV ${Number(pressureCfg.pLim || 9.5).toFixed(1)}b · Presión y flujo controlados por perfil .json`;
      } else if (isBbwMode) {
        const preSec = Number(d.pre ?? 3);
        const pauSec = Number(d.pausa ?? 3);
        const preStr = pressureCfg.b1Drop
          ? `Pre 1ªg/${preSec}s (${pressureCfg.bPreM ? '100%' : Number(pressureCfg.bPreP).toFixed(1) + 'b'})`
          : (preSec > 0 ? `Pre ${preSec}s (${pressureCfg.bPreM ? '100%' : Number(pressureCfg.bPreP).toFixed(1) + 'b'})` : 'Sin Pre-inf');
        const pauStr = pauSec > 0 ? ` → Pausa ${pauSec}s` : '';
        const decStr = Number(pressureCfg.bTailG || 0) > 0.1 ? ` → ${Number(pressureCfg.bTailP).toFixed(1)}b (-${Number(pressureCfg.bTailG).toFixed(0)}g)` : '';
        const flwStr = Number(pressureCfg.bFlowL || 0) > 0.2 ? ` · ≤${Number(pressureCfg.bFlowL).toFixed(1)}g/s` : '';
        const tasteTag = (typeof isAsistenteSaborBbwActivo === 'function' && isAsistenteSaborBbwActivo()) ? ' · 🎯 Sabor' : '';
        const opvStr = `OPV ${Number(pressureCfg.pLim || 9.5).toFixed(1)}b`;
        qSum.innerText = `${preStr}${pauStr} → ${Number(pressureCfg.bMaxP).toFixed(1)}b (${opvStr})${decStr}${flwStr}${tasteTag}`;
      } else if (pressureCfg.tStg1 <= 0.05 && pressureCfg.pTailG <= 0.1) {
        qSum.innerText = `Perfil Plano: ${pressureCfg.pStg2.toFixed(1)} bar (Tope OPV ${pressureCfg.pLim.toFixed(1)}b)`;
      } else {
        qSum.innerText = `E1: ${pressureCfg.pStg1.toFixed(1)}b (${pressureCfg.tStg1.toFixed(1)}s) → E2: ${pressureCfg.pStg2.toFixed(1)}b → E3: ${pressureCfg.pStg3.toFixed(1)}b (-${pressureCfg.pTailG.toFixed(0)}g)`;
      }
    }
    const cfgBtn = document.getElementById('btnOpenModeConfig');
    if (cfgBtn) {
      cfgBtn.innerText = isSpMode ? '📂 Abrir Biblioteca de Perfiles JSON' : (isBbwMode ? '⚖️ Configurar Brew By Weight' : '🎚️ Configurar Flow Profiling');
    }
    const btnQAuto = document.getElementById('btnQuickPresAuto');
    const btnLAuto = document.getElementById('btnLiveChartAuto');
    const showAutoBtn = (d.bomba == 1 && d.vapor != 1 && pressureCfg.pOverride);
    if (btnQAuto) btnQAuto.hidden = !showAutoBtn;
    if (btnLAuto) btnLAuto.hidden = !showAutoBtn;

    const qLbl = document.getElementById('quickPresLabel');
    if (qLbl) qLbl.innerText = (d.bomba == 1 && d.vapor != 1)
      ? (stageTag || 'Meta en Vivo')
      : (isBbwMode ? 'Límite Extracción BBW' : 'Presión Principal (E2)');

    const lInfo = document.getElementById('liveChartDimmerInfo');
    if (lInfo) lInfo.innerText = `${stageTag || 'PERFIL'} · Dimmer: ${pressureCfg.dimmer}% · Tope: ${activeCeil.toFixed(1)}b`;

    if (Date.now() >= lockPresSliderUntil) {
      const activeBar = (d.bomba == 1 && d.vapor != 1)
        ? pressureCfg.pTarget
        : (isBbwMode ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pStg2 || 9.0));
      const idleOrLiveMin = (isBbwMode && d.bomba != 1) ? '4.0' : '0';
      const idleOrLiveMax = (isBbwMode ? (d.bomba == 1 ? activeCeil : Math.min(12.0, Number(pressureCfg.pLim || 9.5))) : pressureCfg.pLim).toFixed(1);
      const qs = document.getElementById('quickPresSlider');
      if (qs && document.activeElement !== qs) {
        qs.min = idleOrLiveMin;
        qs.max = idleOrLiveMax;
        qs.value = activeBar.toFixed(1);
        syncPresSlider(qs);
      }
      const qv = document.getElementById('valQuickPresBar');
      if (qv) qv.innerText = `${activeBar.toFixed(1)} bar`;

      const ls = document.getElementById('liveChartPresSlider');
      if (ls && document.activeElement !== ls) {
        ls.min = idleOrLiveMin;
        ls.max = (d.bomba == 1 ? activeCeil : Number(idleOrLiveMax)).toFixed(1);
        ls.value = pressureCfg.pTarget.toFixed(1);
        syncPresSlider(ls);
      }
      const lv = document.getElementById('liveChartPresVal');
      if (lv) lv.innerText = `${pressureCfg.pTarget.toFixed(1)} bar`;
    }
    if (document.getElementById('modalBbw')?.style.display !== 'flex' && Date.now() >= lockInputsUntil) {
      const radBar = document.getElementById('wBbwPreModeBar');
      const radFull = document.getElementById('wBbwPreModeFull');
      if (radBar) radBar.checked = (pressureCfg.bPreM === 0);
      if (radFull) radFull.checked = (pressureCfg.bPreM === 1);
      actualizarResumenPresionBbw();
    }

    // Sincronizar dosis enviada directamente por M2M desde la IKAPE hacia la Oster (.189) si el navegador estaba cerrado
    const canSyncDoseFromEsp = (typeof lockManualDoseUntil !== 'number' || Date.now() >= lockManualDoseUntil);
    if (canSyncDoseFromEsp && d.dose !== undefined && Number(d.dose) >= 5.0 && Math.abs(Number(d.dose) - ultimaDosisPesada) >= 0.09 && !ikapeOnline) {
      ultimaDosisPesada = Number(d.dose);
      dosisRegistrada = true;
      localStorage.setItem('ikape_ultima_dosis', ultimaDosisPesada.toFixed(1));
      localStorage.setItem('ikape_dosis_registrada', '1');
      actualizarVistaDosis();
    }

    // Actualizar meta dinámica Brew-by-Ratio en vivo
    const ratioHintEl = document.getElementById('ikapeTargetRatioHint');
    const effW = Number(d.effWeight !== undefined ? d.effWeight : d.tWeight || 0);
    const curDosePill = (ultimaDosisPesada >= 5.0) ? ultimaDosisPesada : Number(d.dose || 0);
    const doseTargetPill = document.getElementById('atelierDoseTargetPill');
    if (doseTargetPill) {
      const dTxt = curDosePill >= 5.0 ? `${curDosePill.toFixed(1)}g` : '-- g';
      const spW = Number(d.spTargetW || 0);
      const mTxt = isSpMode
        ? (spW > 0.5 ? `${spW.toFixed(0)}g` : 'JSON')
        : ((d.extMode == 1 && effW > 0) ? `${effW.toFixed(1)}g` : (d.extMode == 1 ? '-- g' : 'Flow'));
      doseTargetPill.textContent = `${dTxt} → ${mTxt}`;
    }
    if (ratioHintEl) {
      if (isSpMode) {
        const spW = Number(d.spTargetW || 0);
        ratioHintEl.innerText = `Perfil JSON: ${d.spName || 'Sprofiler'}${spW > 0.5 ? ' · ' + spW.toFixed(0) + 'g' : ''}`;
        ratioHintEl.style.color = '#c4b5fd';
      } else if (d.extMode == 1 && d.useRatio == 1 && Number(d.dose || ultimaDosisPesada) >= 5.0) {
        ratioHintEl.innerText = `Meta BBW: ${effW.toFixed(1)}g (1:${Number(d.tRatio || 2.0).toFixed(1)})`;
        ratioHintEl.style.color = '#10b981';
      } else if (d.extMode == 1) {
        ratioHintEl.innerText = `Meta BBW: ${effW.toFixed(1)}g`;
        ratioHintEl.style.color = '#94a3b8';
      } else {
        ratioHintEl.innerText = 'Modo: Flow Profiling';
        ratioHintEl.style.color = '#94a3b8';
      }
    }

    // Actualizar Peso, Ratio en vivo y Caudal (g/s)
    if (d.peso !== undefined) {
      document.getElementById('valWeight').innerHTML = d.peso.toFixed(1) + '<span class="unit">g</span>';
      let ratioEl = document.getElementById('valRatio');
      if (ratioEl) {
        if (ultimaDosisPesada > 0) {
          let ratioVal = Math.max(0, d.peso) / ultimaDosisPesada;
          ratioEl.innerText = '1:' + ratioVal.toFixed(1);
        } else {
          ratioEl.innerText = '1:--';
        }
      }
    }
    if (d.flow !== undefined) {
      document.getElementById('valFlow').innerHTML = d.flow.toFixed(1) + ' <span style="font-size:11px; color:#888;">g/s</span>';
    }

    let batEl = document.getElementById('valBat');
    if (d.ble == 1 && d.bat !== undefined && Number(d.bat) >= 0) {
      batEl.style.display = 'inline';
      batEl.innerText = '(🔋 ' + d.bat + '%)';
      batEl.style.color = Number(d.bat) < 20 ? '#e74c3c' : '#2ecc71';
    } else if (d.ble == 1) {
      batEl.style.display = 'inline';
      batEl.innerText = '(BLE)';
      batEl.style.color = '#94a3b8';
    } else {
      batEl.style.display = 'none';
    }

    // Aviso visual de Enfriamiento Post-Vapor
    let coolBanner = document.getElementById('cooldownBanner');
    if (coolBanner) {
      coolBanner.style.display = (d.cooldown == 1) ? 'block' : 'none';
    }

    state.pwr = d.estado == 1; state.stm = d.vapor == 1; state.pmp = d.bomba == 1;
    document.getElementById('btnPower').className = 'btn ' + (state.pwr ? 'active-power' : '');
    document.getElementById('btnSteam').className = 'btn ' + (state.stm ? 'active-steam' : '');
    const btnPumpEl = document.getElementById('btnPump');
    btnPumpEl.className = 'btn btn-hero-pump' + (state.pmp ? ' active-pump' : '');
    btnPumpEl.innerText = state.pmp ? '⏹ DETENER EXTRACCIÓN' : '▶ EXTRAER';
    const btnPf = document.getElementById('btnPreFlushWeb');
    const warmBadge = document.getElementById('groupWarmBadge');
    const pfActive = (d.preFlush == 1);
    const grpWarm = (d.groupWarm == 1);
    if (btnPf) {
      btnPf.disabled = pfActive || (state.pmp && !pfActive);
      btnPf.textContent = pfActive ? '💧 PURGANDO...' : '💧 PRE-FLUSH 4s';
    }
    if (warmBadge) {
      if (pfActive) {
        warmBadge.textContent = '💧 PURGANDO...';
        warmBadge.style.color = '#38bdf8';
        warmBadge.style.borderColor = 'rgba(56,189,248,0.55)';
        warmBadge.style.background = 'rgba(56,189,248,0.12)';
      } else if (grpWarm) {
        warmBadge.textContent = '✔ Grupo Templado';
        warmBadge.style.color = '#34d399';
        warmBadge.style.borderColor = 'rgba(16,185,129,0.45)';
        warmBadge.style.background = 'rgba(16,185,129,0.10)';
      } else {
        warmBadge.textContent = '🌡️ Grupo Frío';
        warmBadge.style.color = '#fcd34d';
        warmBadge.style.borderColor = 'rgba(245,158,11,0.35)';
        warmBadge.style.background = 'rgba(245,158,11,0.08)';
      }
    }
    document.getElementById('relayLed').style.background = (d.rele == 1) ? '#ef4444' : '#3a2f28';
    document.getElementById('relayLed').style.boxShadow = (d.rele == 1) ? '0 0 10px #ef4444' : 'none';

    const nowMs = performance.now();
    const chartModalEl = document.getElementById('chartModal');
    const activeProf = (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]) ? perfilesBbw[perfilActivo] : null;
    const currentPeso = Number(d.peso || 0);

    // Inicio de extracción: abrir gráfico en vivo en pantalla completa (si no es vapor ni enfriamiento)
    if (state.pmp && !state.stm) {
      if (!wasPumpOn && d.cooldown != 1) {
        cancelarAutoCierreChart();
        liveAutoClosePinned = false;
        liveDismissedByUser = false;
        currentChartId = null;
        if (typeof vaultBeansCache !== 'undefined' && Array.isArray(vaultBeansCache)) {
          const actB = vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId));
          window._shotStartIkapeBean = actB
            ? { id: Number(actB.id), cups: Math.max(0, Number(actB.cups || 0)), name: String(actB.name || '') }
            : null;
        } else {
          window._shotStartIkapeBean = null;
        }
        liveExtraction = {
          startedAt: nowMs,
          lastSampleAt: nowMs,
          sawSmartTimer: (d.tiempo > 0.05 || currentPres > 1.5),
          maxP: currentPres,
          maxW: currentPeso,
          isSteam: false,
          duration: 0,
          expTime: Number(d.expTime || 30),
          tWeight: Number(d.tWeight || 0),
          brake: (d.freno == 1) ? {
            graphSec: 0,
            contactSec: d.tiempo > 0 ? Number(d.tiempo.toFixed(1)) : null,
            temp: Number(d.actual.toFixed(1)),
            pres: Number(currentPres.toFixed(1)),
            weight: Number(currentPeso.toFixed(1))
          } : null,
          temp: [Number(d.actual)],
          pres: [currentPres],
          targetPres: [Number(d.pTarget !== undefined ? d.pTarget : pressureCfg.pTarget || 0)],
          weight: [currentPeso]
        };

        const liveMeta = {
          target: Math.round(d.objetivo || state.target || 0),
          grind: d.grind,
          extMode: d.extMode,
          expTime: Number(d.expTime || 30),
          tWeight: Number(d.tWeight || 0),
          bean: activeProf ? (activeProf.bean || '') : '',
          brake: liveExtraction.brake
        };
        const liveStats = calcularAnalisisShot(liveExtraction, ultimaDosisPesada > 0 ? ultimaDosisPesada : 0);
        renderReportModalView({
          mode: 'live',
          title: 'EXTRACCIÓN EN VIVO',
          log: liveExtraction,
          stats: liveStats,
          dosis: ultimaDosisPesada > 0 ? ultimaDosisPesada : 0,
          meta: liveMeta,
          diag: null,
          liveStatus: d,
          liveHint: obtenerLiveHint(d, liveExtraction)
        });
        const announcer = document.getElementById('chartLiveAnnouncer');
        if (announcer) announcer.innerText = 'Extracción iniciada en pantalla completa.';
      } else if (liveExtraction) {
        if (d.tiempo > 0.05 || currentPres > 1.5) liveExtraction.sawSmartTimer = true;
        if (currentPres > liveExtraction.maxP) liveExtraction.maxP = currentPres;
        if (currentPeso > liveExtraction.maxW) liveExtraction.maxW = currentPeso;
        liveExtraction.duration = Number((Math.max(0, liveExtraction.temp.length - 1) * 0.5).toFixed(1));
        if (d.tiempo > 0) liveExtraction.contactTime = Number(d.tiempo.toFixed(1));
        if (d.freno == 1 && !liveExtraction.brake) {
          liveExtraction.brake = {
            graphSec: Number(((nowMs - liveExtraction.startedAt) / 1000).toFixed(1)),
            contactSec: d.tiempo > 0 ? Number(d.tiempo.toFixed(1)) : null,
            temp: Number(d.actual.toFixed(1)),
            pres: Number(currentPres.toFixed(1)),
            weight: Number(currentPeso.toFixed(1))
          };
        }

        if (nowMs - liveExtraction.lastSampleAt >= 500) {
          liveExtraction.temp.push(Number(d.actual));
          liveExtraction.pres.push(currentPres);
          if (!Array.isArray(liveExtraction.targetPres)) liveExtraction.targetPres = [];
          liveExtraction.targetPres.push(Number(d.pTarget !== undefined ? d.pTarget : pressureCfg.pTarget || 0));
          liveExtraction.weight.push(currentPeso);
          if (liveExtraction.temp.length > 128) {
            liveExtraction.temp.shift();
            liveExtraction.pres.shift();
            liveExtraction.targetPres.shift();
            liveExtraction.weight.shift();
          }
          liveExtraction.lastSampleAt = nowMs;
        }

        if (!liveDismissedByUser && chartModalEl && chartModalEl.open && chartModalMode === 'live') {
          const liveMeta = {
            target: Math.round(d.objetivo || state.target || 0),
            grind: d.grind,
            extMode: d.extMode,
            expTime: Number(d.expTime || 30),
            tWeight: Number(d.tWeight || 0),
            bean: activeProf ? (activeProf.bean || '') : '',
            brake: liveExtraction.brake
          };
          const liveStats = calcularAnalisisShot(liveExtraction, ultimaDosisPesada > 0 ? ultimaDosisPesada : 0);
          renderReportModalView({
            mode: 'live',
            title: 'EXTRACCIÓN EN VIVO',
            log: liveExtraction,
            stats: liveStats,
            dosis: ultimaDosisPesada > 0 ? ultimaDosisPesada : 0,
            meta: liveMeta,
            diag: null,
            liveStatus: d,
            liveHint: obtenerLiveHint(d, liveExtraction)
          });
        }
      }
    }

    if (!state.pmp && wasPumpOn) {
      if (wasSteamOn || state.stm) {
        if (chartModalEl && chartModalEl.open && chartModalMode === 'live') {
          cerrarChartModal();
        }
        liveExtraction = null;
      } else {
        if (liveExtraction) {
          if (d.tiempo > 0.05 || currentPres > 1.5) liveExtraction.sawSmartTimer = true;
          if (currentPres > liveExtraction.maxP) liveExtraction.maxP = currentPres;
          if (currentPeso > liveExtraction.maxW) liveExtraction.maxW = currentPeso;
          if (nowMs - liveExtraction.lastSampleAt >= 150) {
            liveExtraction.temp.push(Number(d.actual));
            liveExtraction.pres.push(currentPres);
            if (!Array.isArray(liveExtraction.targetPres)) liveExtraction.targetPres = [];
            liveExtraction.targetPres.push(Number(d.pTarget !== undefined ? d.pTarget : pressureCfg.pTarget || 0));
            liveExtraction.weight.push(currentPeso);
            if (liveExtraction.temp.length > 128) {
              liveExtraction.temp.shift();
              liveExtraction.pres.shift();
              liveExtraction.targetPres.shift();
              liveExtraction.weight.shift();
            }
          }
          liveExtraction.duration = Number((Math.max(0, liveExtraction.temp.length - 1) * 0.5).toFixed(1));
          liveExtraction.contactTime = d.tiempo > 0
            ? Number(d.tiempo.toFixed(1))
            : Number(((nowMs - liveExtraction.startedAt) / 1000).toFixed(1));
          liveExtraction.maxT = Math.max(...liveExtraction.temp, Number(d.actual || 0));
        }

        const dosisActual = ultimaDosisPesada > 0 ? ultimaDosisPesada : 0;
        const diag = construirDiagnosticoDesdeStatus(d, liveExtraction, dosisActual);

        if (diag.status !== 'purge') {
          if (dosisActual > 0) pendingLinkDose = true;
          const beanHint = d.bean || (activeProf ? activeProf.bean : '');
          if (ikapeOnline) {
            const snapStart = window._shotStartIkapeBean || null;
            window._shotStartIkapeBean = null;
            setTimeout(() => {
              fetch('http://192.168.1.190/beans')
                .then((r) => r.json())
                .then((bData) => {
                  const arr = Array.isArray(bData && bData.beans) ? bData.beans : [];
                  const targetId = snapStart ? snapStart.id : Number(bData && bData.activeId);
                  const curBean = arr.find((b) => Number(b.id) === Number(targetId)) || arr.find((b) => Number(b.id) === Number(bData && bData.activeId));
                  const fwNow = curBean ? Math.max(0, Math.round(Number(curBean.cups || 0))) : 0;
                  const alreadyCommittedByHmi = Boolean(snapStart && curBean && fwNow > snapStart.cups);
                  if (alreadyCommittedByHmi) {
                    if (typeof registrarExtraccionRealGrano === 'function') {
                      registrarExtraccionRealGrano(curBean.name || beanHint, fwNow);
                    }
                    return cargarBovedaDesdeIkape(true);
                  }
                  const latestEps = Number((typeof lastStatusData !== 'undefined' && lastStatusData && (lastStatusData.lastShotId || lastStatusData.latestShotId)) || 0);
                  return fetch(`http://192.168.1.190/commitDose${latestEps > 0 ? ('?shotId=' + latestEps) : ''}`)
                    .then((rc) => rc.json().catch(() => ({})))
                    .then((cRes) => {
                      if (typeof registrarExtraccionRealGrano === 'function') {
                        const cVal = (cRes && cRes.cups !== undefined) ? Number(cRes.cups) : null;
                        registrarExtraccionRealGrano((curBean && curBean.name) || beanHint, cVal);
                      }
                      return cargarBovedaDesdeIkape(true);
                    });
                })
                .catch(() => {
                  if (typeof registrarExtraccionRealGrano === 'function') registrarExtraccionRealGrano(beanHint);
                });
            }, 1600);
          } else if (typeof registrarExtraccionRealGrano === 'function') {
            registrarExtraccionRealGrano(beanHint);
          }
          const activeBeanObj = (typeof vaultBeansCache !== 'undefined')
            ? vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId))
            : null;
          const resolvedShotBeanName = d.bean || (activeBeanObj ? activeBeanObj.name : '') || (activeProf ? (activeProf.bean || '') : '');
          const shotBeanCtx = (typeof resolverContextoGranoCsv === 'function')
            ? resolverContextoGranoCsv({ beanName: resolvedShotBeanName, beanObj: activeBeanObj, dose: dosisActual })
            : null;
          pendingShotMeta = {
            recordedAt: new Date().toISOString(),
            target: Math.round(d.objetivo || state.target || 0),
            grind: d.grind,
            brewGrind: (Number(d.hasAdvice || 0) === 1 && d.prevGrind !== undefined) ? Number(d.prevGrind) : Number(d.grind ?? 2.5),
            extMode: d.extMode,
            bbwProf: Number(d.bbwProf ?? (typeof perfilActivo !== 'undefined' ? perfilActivo : 1)),
            expTime: Number(d.expTime || 30),
            tWeight: Number(d.tWeight || 0),
            tRatio: Number(d.tRatio || 2.0),
            pre: Number(d.pre ?? 3),
            pausa: Number(d.pausa ?? 3),
            bPreM: Number(d.bPreM ?? 0),
            bPreP: Number(d.bPreP ?? 3.0),
            bMaxP: Number(d.bMaxP ?? 9.0),
            pLim: Number(d.pLim ?? 9.5),
            b1Drop: Number(d.b1Drop ?? 1),
            bTailP: Number(d.bTailP ?? 9.0),
            bTailG: Number(d.bTailG ?? 0.0),
            bFlowL: Number(d.bFlowL ?? 0.0),
            ffGain: d.ffGain !== undefined ? Number(d.ffGain) : undefined,
            fTgtEn: d.fTgtEn !== undefined ? Number(d.fTgtEn) : undefined,
            fTgt: d.fTgt !== undefined ? Number(d.fTgt) : undefined,
            dMin: d.dMin !== undefined ? Number(d.dMin) : undefined,
            groupWarm: d.groupWarm !== undefined ? Number(d.groupWarm) : undefined,
            preFlush: d.preFlush !== undefined ? Number(d.preFlush) : undefined,
            pid: {
              offset: Number(d.offset ?? 0),
              kpe: Number(d.kpe ?? 0), kie: Number(d.kie ?? 0), kde: Number(d.kde ?? 0),
              kpt: Number(d.kpt ?? 0), kit: Number(d.kit ?? 0), kdt: Number(d.kdt ?? 0),
              kpr: Number(d.kpr ?? 0), kir: Number(d.kir ?? 0), kdr: Number(d.kdr ?? 0)
            },
            sMinT: Number(d.sMinT ?? 0),
            sAvgT: Number(d.sAvgT ?? 0),
            sDropS: Number(d.sDropS ?? 0),
            espHasAdvice: Number(d.hasAdvice || 0) === 1,
            espGrindDelta: Number(d.grindDelta || 0),
            espPrevGrind: d.prevGrind !== undefined ? Number(d.prevGrind) : Number(d.grind || 2.5),
            espGrindReason: d.grindReason || '',
            sTemp: d.sTemp || 0,
            sPres: d.sPres || 0,
            bean: resolvedShotBeanName,
            beanId: activeBeanObj ? Number(activeBeanObj.id) : null,
            beanExt: shotBeanCtx,
            brake: (liveExtraction && liveExtraction.brake) ? liveExtraction.brake : null,
            diag
          };
          scheduleHistorySyncAfterShot(Boolean(liveExtraction && liveExtraction.sawSmartTimer));
        } else {
          pendingLinkDose = false;
          pendingShotMeta = null;
        }

        if (liveExtraction && !liveDismissedByUser && chartModalEl && (chartModalEl.open || chartModalMode === 'live')) {
          const postMeta = pendingShotMeta || {
            target: Math.round(d.objetivo || state.target || 0),
            grind: d.grind,
            extMode: d.extMode,
            bbwProf: Number(d.bbwProf ?? (typeof perfilActivo !== 'undefined' ? perfilActivo : 1)),
            expTime: Number(d.expTime || 30),
            tWeight: Number(d.tWeight || 0),
            ffGain: d.ffGain !== undefined ? Number(d.ffGain) : undefined,
            fTgtEn: d.fTgtEn !== undefined ? Number(d.fTgtEn) : undefined,
            fTgt: d.fTgt !== undefined ? Number(d.fTgt) : undefined,
            groupWarm: d.groupWarm !== undefined ? Number(d.groupWarm) : undefined,
            preFlush: d.preFlush !== undefined ? Number(d.preFlush) : undefined,
            sTemp: d.sTemp || 0,
            sPres: d.sPres || 0,
            bean: activeProf ? (activeProf.bean || '') : ''
          };
          const postStats = calcularAnalisisShot(liveExtraction, dosisActual);
          renderReportModalView({
            mode: 'post_shot',
            title: diag.status === 'purge' ? 'PURGA FINALIZADA' : 'RESUMEN DE EXTRACCIÓN',
            log: liveExtraction,
            stats: postStats,
            dosis: dosisActual,
            meta: postMeta,
            diag
          });
          const waitTasteInput = (diag.status !== 'purge' && Number(d.extMode) === 1 && typeof isAsistenteSaborBbwActivo === 'function' && isAsistenteSaborBbwActivo());
          if (waitTasteInput) {
            cancelarAutoCierreChart();
            const keepBtn = document.getElementById('btnKeepChartOpen');
            if (keepBtn) keepBtn.hidden = true;
            const badge = document.getElementById('chartPhaseBadge');
            if (badge) {
              badge.hidden = false;
              badge.className = 'phase-badge is-adjust';
              badge.textContent = '☕ ¿CÓMO ESTUVO EL SABOR?';
            }
          } else {
            iniciarAutoCierreChart(diag.status === 'purge' ? 2 : 10, diag.status);
          }
          const announcer = document.getElementById('chartLiveAnnouncer');
          if (announcer) announcer.innerText = `${diag.badge}. ${diag.summary} ${diag.adjustment}`;
        } else if (diag.toastText) {
          mostrarToast(
            diag.toastText,
            diag.status === 'good' ? '#10b981' : (diag.status === 'bad' ? '#e74c3c' : '#e67e22'),
            8000
          );
        }
        liveExtraction = null;
      }
    }
    const prevShotSettle = Number(window._prevShotSettle || 0);
    window._prevShotSettle = Number(d.shotSettle || 0);
    if (prevShotSettle === 1 && Number(d.shotSettle || 0) === 0 && typeof fetchAndRenderHistory === 'function') {
      setTimeout(() => fetchAndRenderHistory(), 250);
    }
    wasPumpOn = state.pmp;
    wasSteamOn = state.stm;

    tempHistory.push(d.actual); tempHistory.shift();
    presHistory.push(currentPres); presHistory.shift();
    let currentWeightVal = d.peso !== undefined ? d.peso : 0;
    weightHistory.push(currentWeightVal); weightHistory.shift();
    // Reinicia el cronómetro de animación para disparar el deslizamiento del nuevo punto
    lastDataTime = performance.now();

    // Actualización segura en vivo: No sobrescribe mientras editas en un modal o acabas de guardar
    const modalAbierto = document.getElementById('modalEng').style.display === 'flex' ||
      document.getElementById('modalBbw').style.display === 'flex';
    const safeUpdate = (id, val) => {
      if (modalAbierto || Date.now() < lockInputsUntil) return;
      let el = document.getElementById(id);
      if (document.activeElement !== el) el.value = val;
    };
    safeUpdate('von', d.von); safeUpdate('voff', d.voff);
    safeUpdate('kpr', d.kpr); safeUpdate('kir', d.kir); safeUpdate('kdr', d.kdr);
    safeUpdate('kpe', d.kpe); safeUpdate('kie', d.kie); safeUpdate('kde', d.kde);
    safeUpdate('kpt', d.kpt); safeUpdate('kit', d.kit); safeUpdate('kdt', d.kdt);
    safeUpdate('pmin', d.pmin); safeUpdate('pmax', d.pmax);
    safeUpdate('kpv', d.kpv); safeUpdate('kiv', d.kiv); safeUpdate('kdv', d.kdv);
    safeUpdate('pwrr', d.pwrr); safeUpdate('pwrb', d.pwrb); safeUpdate('pwrf', d.pwrf); safeUpdate('blow', d.blow);
    safeUpdate('offset', d.offset);
    if (d.dMin !== undefined) safeUpdate('maqDimMin', d.dMin);
    if (d.pLim !== undefined) safeUpdate('maqPresLim', Number(d.pLim).toFixed(1));
    if (d.ffGain !== undefined) safeUpdate('maqFfGain', Number(d.ffGain).toFixed(1));
    if (d.fTgt !== undefined) safeUpdate('maqFlowTgt', Number(d.fTgt).toFixed(1));
    if (!modalAbierto && Date.now() >= lockInputsUntil && d.fTgtEn !== undefined) {
      const fEnEl = document.getElementById('maqFlowTgtEn');
      if (fEnEl && document.activeElement !== fEnEl) fEnEl.checked = (d.fTgtEn == 1);
    }
    const calStEl = document.getElementById('maqAutoCalibStatus');
    if (calStEl && d.calMsg !== undefined) {
      calStEl.textContent = d.calAuto > 0 ? `⏳ ${d.calMsg}` : d.calMsg;
      calStEl.style.color = d.calAuto > 0 ? '#fbbf24' : (String(d.calMsg).startsWith('OK') ? '#10b981' : '#94a3b8');
    }
    if (!modalAbierto && Date.now() >= lockInputsUntil) {
      actualizarHintVacMaquina();
      const zsEl = document.getElementById('maqZeroSensVal');
      if (zsEl) zsEl.innerText = `${Number(pressureCfg.pZeroV ?? 0.5).toFixed(3)} V = 0.0 bar`;
    }

    if (d.bean !== undefined) safeUpdate('wBean', d.bean || '');
    safeUpdate('wPre', d.pre); safeUpdate('wPausa', d.pausa);
    safeUpdate('wExp', d.expTime); safeUpdate('wWeight', d.tWeight);
    if (d.bPreP !== undefined) safeUpdate('wBbwPreP', Number(d.bPreP).toFixed(1));
    if (d.bMaxP !== undefined) safeUpdate('wBbwMaxP', Number(d.bMaxP).toFixed(1));
    if (d.bTailP !== undefined) safeUpdate('wBbwTailP', Number(d.bTailP).toFixed(1));
    if (d.bTailG !== undefined) safeUpdate('wBbwTailG', Math.round(Number(d.bTailG)));
    if (d.bFlowL !== undefined) safeUpdate('wBbwFlowL', Number(d.bFlowL).toFixed(1));
    if (!modalAbierto && Date.now() >= lockInputsUntil && d.b1Drop !== undefined) {
      const fdEl = document.getElementById('wBbwFirstDrop');
      if (fdEl && document.activeElement !== fdEl) fdEl.checked = (d.b1Drop == 1);
    }
    if (d.tRatio !== undefined) safeUpdate('wRatio', Number(d.tRatio).toFixed(1));
    if (!modalAbierto && Date.now() >= lockInputsUntil && d.useRatio !== undefined) {
      const urEl = document.getElementById('wUseRatio');
      if (urEl && document.activeElement !== urEl) urEl.checked = (d.useRatio == 1);
    }
    safeUpdate('wGrind', d.grind);
    if (d.grind !== undefined) {
      safeUpdate('quickGrindInp', Number(d.grind).toFixed(1));
    }

    // Sincronizar cambios externos (HMI, OLED, slider o M2M) hacia el perfil correspondiente (IKAPE vs ALIKISS)
    if (!modalAbierto && Date.now() >= lockInputsUntil && typeof sincronizarPerfilBbwDesdeEsp === 'function') {
      const targetProf = typeof resolverTargetPerfilPolling === 'function'
        ? resolverTargetPerfilPolling(d, perfilActivo)
        : perfilActivo;
      const explicitFromEsp = Number(d.bbwProf) === 1 || Number(d.bbwProf) === 2 ||
        (typeof inferirPerfilBbwPorTexto === 'function' && inferirPerfilBbwPorTexto(d.bean) !== null);
      if (explicitFromEsp && targetProf !== perfilActivo) {
        perfilActivo = targetProf;
        try { localStorage.setItem('bbw_active_profile', String(perfilActivo)); } catch { }
        document.getElementById('tabProf1')?.classList.toggle('active', perfilActivo === 1);
        document.getElementById('tabProf2')?.classList.toggle('active', perfilActivo === 2);
      }
      sincronizarPerfilBbwDesdeEsp(d, targetProf, true);
    }
    if (typeof actualizarUiQuickCanastaBbw === 'function') {
      actualizarUiQuickCanastaBbw();
    }
    if (typeof actualizarResumenGranoActivoDashboard === 'function') {
      actualizarResumenGranoActivoDashboard();
    }

    // Botones de Modo Visuales (Atelier)
    if (typeof aplicarEstadoModoVisual === 'function') {
      aplicarEstadoModoVisual(effExtMode);
    }

    // --- ACTUALIZAR PANEL DE TANQUE, NOTA Y MOLIENDA DF54 ---
    if (d.tank !== undefined) {
      let tankEl = document.getElementById('valTank');
      tankEl.innerText = d.tank + " ml";
      tankEl.style.color = d.tEmpty ? "#e74c3c" : "#3498db"; // Rojo si pide agua

      let scoreAvg = Math.round((d.sTemp + d.sPres) / 2);
      document.getElementById('valScore').innerText = scoreAvg > 0 ? (scoreAvg + " pts") : "-- pts";
    }
    if (d.grind !== undefined) {
      let grindEl = document.getElementById('valGrindCard');
      let actualNum = Number(d.grind).toFixed(1).replace('.', ',');
      let delta = Number(d.grindDelta || 0);
      let um = Number(d.grindUm || 0);
      let reason = d.grindReason || "OK";

      if (d.extMode == 1 && d.hasAdvice == 1 && Math.abs(delta) >= 0.01) {
        grindEl.innerText = `${actualNum} (${delta > 0 ? "+" : ""}${fmtComma(delta)} / ${um > 0 ? "+" : ""}${um}µm)`;
        grindEl.style.color = "#e67e22";
      } else if (d.extMode == 1 && d.hasAdvice == 1 && (reason === "REVISAR PREP" || reason === "FLUJO BAJO")) {
        grindEl.innerText = `${actualNum} (${reason})`;
        grindEl.style.color = "#f1c40f";
      } else {
        grindEl.innerText = actualNum;
        grindEl.style.color = "#10b981";
      }
      if (typeof actualizarUiMoliendaGlobal === 'function') {
        actualizarUiMoliendaGlobal();
      }
    }

    if (d.oledSleep !== undefined) {
      let wakeBtn = document.getElementById('btnWakeOled');
      if (wakeBtn) {
        if (d.oledSleep == 1) {
          wakeBtn.innerText = '💤 Despertar OLED';
          wakeBtn.style.background = 'rgba(245, 158, 11, 0.2)';
        } else {
          wakeBtn.innerText = '💡 Despertar OLED';
          wakeBtn.style.background = '#222';
        }
      }
    }

    // --- MODO ESPEJO SEGURO (Solo Historial OLED -> WEB) ---
    if (d.sysState === 3 && chartModalMode !== 'live') { // GRAPH_ANALYSIS: Al entrar a un gráfico en la cafetera
      let targetLogIndex = d.gView;
      if (chartModalEl && !chartModalEl.open && targetLogIndex >= 0 && targetLogIndex < globalHistory.length) {
        verGraficoHistorial(targetLogIndex); // Se abre solo en la web
      }
      if (chartModalEl && chartModalEl.open && chartModalMode === 'history' && typeof window.updateGraphCursor === 'function') {
        window.updateGraphCursor(d.gCursor); // Mueve el cursor táctil si existe
      }
    }
}

function iniciarAutoCalibOster() {
  fetch('http://192.168.1.189/autoCalib?action=start')
    .then(r => r.json())
    .then(res => {
      if (res.ok) {
        mostrarToast('Autocalibración iniciada (~8s)...', '#fbbf24', 3500);
      } else {
        mostrarToast('No se puede autocalibrar ahora: ' + (res.err || 'ocupado'), '#ef4444', 3000);
      }
    })
    .catch(() => mostrarToast('Error al conectar con Oster (.189)', '#ef4444', 2500));
}

async function refrescarDiagnosticoNodos() {
  const box = document.getElementById('sysNodesDiag');
  if (!box) return;
  box.innerHTML = 'Consultando nodos...';
  const nodes = [
    { name: 'Oster (.189)', url: 'http://192.168.1.189/sysInfo' },
    { name: 'IKAPE (.190)', url: 'http://192.168.1.190/sysInfo' },
    { name: 'HMI 7" (mDNS)', url: 'http://OSTER-HMI-7B.local/sysInfo' }
  ];
  const rows = await Promise.all(nodes.map(async n => {
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 1800);
      const r = await fetch(n.url, { signal: ctrl.signal });
      clearTimeout(tid);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      const heapKb = Math.round((d.heap || 0) / 1024);
      const minHeapInfo = d.minHeap ? ` (min ${Math.round(d.minHeap / 1024)}KB)` : '';
      const upMin = Math.round((d.uptime || 0) / 60);
      const rstNames = { 1: 'POWERON', 3: 'SW_RESET', 4: 'PANIC', 5: 'INT_WDT', 6: 'TASK_WDT', 7: 'WDT', 9: 'BROWNOUT', 14: 'PWR_GLITCH', 15: 'CPU_LOCKUP' };
      const rstText = d.resetStr || (d.resetReason !== undefined ? (rstNames[Number(d.resetReason)] || ('#' + d.resetReason)) : '');
      const rstBad = /^(PANIC|INT_WDT|TASK_WDT|WDT|BROWNOUT|PWR_GLITCH|CPU_LOCKUP)$/.test(rstText);
      const rstHtml = rstText ? ` · <span style="color:${rstBad ? '#f87171' : '#94a3b8'};font-weight:${rstBad ? '700' : '400'};">Rst ${rstText}</span>` : '';
      return `<div><b style="color:#10b981;">● ${n.name}</b> · v${d.fw || '?'} · ${d.ip || ''} (${d.host || ''}) · RSSI ${d.rssi ?? '--'} dBm · Heap ${heapKb}KB${minHeapInfo} · Up ${upMin}m · NTP ${d.ntpOk ? '✅' : '⏳'}${rstHtml}</div>`;
    } catch {
      return `<div><b style="color:#64748b;">○ ${n.name}</b> · Sin respuesta</div>`;
    }
  }));
  box.innerHTML = rows.join('');
}
