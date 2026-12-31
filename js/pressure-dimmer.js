// ==========================================
// CONTROL DIGITAL DE PRESIÓN (DIMMERLINK)
// ==========================================
let pressureCfg = {
  dMin: 60,
  pLim: 9.5,
  pProf: true,
  pMan: 9.0,
  pStg1: 3.5,
  tStg1: 5.0,
  pStg2: 9.0,
  pStg3: 6.0,
  pTailG: 10.0,
  bPreM: 0,
  bPreP: 3.0,
  bMaxP: 9.0,
  b1Drop: 1,
  bTailP: 9.0,
  bTailG: 0.0,
  bFlowL: 0.0,
  bFlowCap: 0,
  pTarget: 9.0,
  pStage: 0,
  pOverride: false,
  dimmer: 0,
  pZeroV: 0.500,
  vSens: 0.500,
  calAct: false,
  calPct: 25
};
let lockPresSliderUntil = 0;
let presSendTimer = null;
let lockCalSliderUntil = 0;
let calSendTimer = null;
let calPingTimer = null;

function calcularVoltajeAcFase(pct) {
  const p = Math.max(0, Math.min(1, Number(pct || 0) / 100));
  if (p <= 0) return 0;
  if (p >= 1) return 220;
  return Math.round(220 * Math.sqrt(Math.max(0, p - Math.sin(2 * Math.PI * p) / (2 * Math.PI))));
}

function syncPresSlider(slider, unitSuffix = ' bar') {
  if (!slider) return;
  const minV = slider.min !== '' ? slider.min : '0';
  const maxV = slider.max !== '' ? slider.max : '10';
  slider.style.setProperty('--attr-min', minV);
  slider.style.setProperty('--attr-max', maxV);
  slider.style.setProperty('--control-value', slider.value);
  let disp = '';
  if (unitSuffix === '%') {
    const pct = Math.round(Number(slider.value));
    disp = slider.id === 'calDimmerSlider'
      ? `${pct}% (~${calcularVoltajeAcFase(pct)} V AC)`
      : `${pct}%`;
  } else {
    disp = `${Number(slider.value).toFixed(1)}${unitSuffix}`;
  }
  slider.setAttribute('aria-valuetext', disp);
}

function actualizarResumenPresionBbw() {
  const preSec = Math.max(0, parseInt(document.getElementById('wPre')?.value || '3', 10) || 0);
  const pauSec = Math.max(0, parseInt(document.getElementById('wPausa')?.value || '3', 10) || 0);
  const isFull = document.getElementById('wBbwPreModeFull')?.checked ?? (pressureCfg.bPreM === 1);
  const preP = parseFloat(String(document.getElementById('wBbwPreP')?.value || pressureCfg.bPreP || 3.0).replace(',', '.')) || 3.0;
  const maxP = parseFloat(String(document.getElementById('wBbwMaxP')?.value || pressureCfg.bMaxP || 9.0).replace(',', '.')) || 9.0;
  const firstDrop = document.getElementById('wBbwFirstDrop')?.checked ?? (pressureCfg.b1Drop !== 0);
  const tailP = parseFloat(String(document.getElementById('wBbwTailP')?.value || pressureCfg.bTailP || 9.0).replace(',', '.')) || 9.0;
  const tailG = Math.max(0, parseFloat(String(document.getElementById('wBbwTailG')?.value ?? pressureCfg.bTailG ?? 0).replace(',', '.')) || 0);
  const flowL = Math.max(0, parseFloat(String(document.getElementById('wBbwFlowL')?.value ?? pressureCfg.bFlowL ?? 0).replace(',', '.')) || 0);

  const preRow = document.getElementById('wBbwPrePRow');
  const preInp = document.getElementById('wBbwPreP');
  if (preRow) preRow.style.opacity = isFull ? '0.45' : '1';
  if (preInp) preInp.disabled = isFull;

  const el = document.getElementById('bbwPresSummary');
  if (!el) return;
  const preLabel = firstDrop
    ? `Pre 1ª gota / resp. ${preSec}s (${isFull ? '100%' : preP.toFixed(1) + 'b'})`
    : (preSec > 0 ? `Pre ${preSec}s (${isFull ? '100%' : preP.toFixed(1) + 'b'})` : 'Sin Pre-inf.');
  const pauLabel = pauSec > 0 ? ` → Pausa ${pauSec}s (0%)` : '';
  const tailLabel = tailG > 0.1 ? ` → Declina a ${Math.min(tailP, maxP).toFixed(1)}b (-${tailG.toFixed(0)}g)` : '';
  const flowLabel = flowL > 0.2 ? ` · Tope ${flowL.toFixed(1)}g/s` : '';
  const opvLabel = ` (OPV ${Number(pressureCfg.pLim || 9.5).toFixed(1)}b)`;
  const tasteOn = document.getElementById('wTasteAssist')?.checked ?? (typeof isAsistenteSaborBbwActivo === 'function' ? isAsistenteSaborBbwActivo() : true);
  const tasteLabel = tasteOn ? ' · 🎯 Sabor ON' : '';
  el.innerText = `Secuencia BBW: ${preLabel}${pauLabel} → Fija ${maxP.toFixed(1)}b${opvLabel}${tailLabel}${flowLabel}${tasteLabel}`;
}

function enviarPresionRapida(val, immediate = false) {
  const isBbw = isModoBbwActivo();
  const numVal = Math.round(Number(val) * 10) / 10;
  let minVal = 0.0;
  let maxVal = Number(pressureCfg.pLim || 9.5);
  if (state.pmp) {
    maxVal = isBbw ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pLim || 9.5);
  } else if (isBbw) {
    minVal = 4.0;
    maxVal = Math.min(12.0, Number(pressureCfg.pLim || 9.5));
  } else {
    minVal = 0.5;
  }
  const clamped = Math.max(minVal, Math.min(maxVal, numVal));
  lockPresSliderUntil = Date.now() + 1800;

  let reqUrl;
  if (!state.pmp) {
    if (isBbw) {
      pressureCfg.bMaxP = clamped;
      if (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]) {
        perfilesBbw[perfilActivo].bMaxP = clamped.toFixed(1);
        perfilesBbw[perfilActivo]._saved = true;
        localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
      }
      reqUrl = `http://192.168.1.189/setSettings?bMaxP=${clamped.toFixed(1)}`;
    } else {
      pressureCfg.pStg2 = clamped;
      pressureCfg.pMan = clamped;
      reqUrl = `http://192.168.1.189/setPressure?val=${clamped.toFixed(1)}&save=1`;
    }
  } else {
    pressureCfg.pOverride = true;
    reqUrl = `http://192.168.1.189/setPressure?val=${clamped.toFixed(1)}&save=0`;
  }
  pressureCfg.pTarget = clamped;

  const qs = document.getElementById('quickPresSlider');
  const ls = document.getElementById('liveChartPresSlider');
  if (qs) {
    qs.min = minVal === 4.0 ? '4.0' : '0';
    qs.max = maxVal.toFixed(1);
    qs.value = clamped.toFixed(1);
    syncPresSlider(qs);
  }
  if (ls) {
    ls.min = (isBbw && !state.pmp) ? '4.0' : '0';
    ls.max = maxVal.toFixed(1);
    ls.value = clamped.toFixed(1);
    syncPresSlider(ls);
  }
  const qv = document.getElementById('valQuickPresBar');
  const lv = document.getElementById('liveChartPresVal');
  if (qv) qv.innerText = `${clamped.toFixed(1)} bar`;
  if (lv) lv.innerText = `${clamped.toFixed(1)} bar`;
  const dimBadge = document.getElementById('valDimmerBadge');
  if (dimBadge) {
    const ceilDisp = isBbw ? Number(pressureCfg.bMaxP || 9.0) : Number(pressureCfg.pLim || 10.0);
    dimBadge.innerText = `${pressureCfg.dimmer}% · Tope ${ceilDisp.toFixed(1)}b`;
  }

  const send = () => {
    fetch(reqUrl).catch(() => mostrarToast('⚠️ Sin conexión (.189) al ajustar presión', '#e74c3c', 2200));
  };
  if (presSendTimer) clearTimeout(presSendTimer);
  if (immediate) send();
  else presSendTimer = setTimeout(send, 70);
}

function ajustarPresionDelta(delta) {
  const isBbw = isModoBbwActivo();
  const base = state.pmp ? Number(pressureCfg.pTarget || 9.0) : Number(isBbw ? pressureCfg.bMaxP : pressureCfg.pStg2);
  enviarPresionRapida(base + delta, true);
}

function detenerPingCalibracion() {
  if (calPingTimer) {
    clearInterval(calPingTimer);
    calPingTimer = null;
  }
}

function iniciarPingCalibracion() {
  detenerPingCalibracion();
  calPingTimer = setInterval(() => {
    const dlg = document.getElementById('calibDialog');
    if (!pressureCfg.calAct || !dlg || !dlg.open) {
      detenerPingCalibracion();
      return;
    }
    fetch('http://192.168.1.189/calibrateDimmer?action=ping').catch(() => { });
  }, 10000);
}

function actualizarUiCalibracionCeroBar() {
  const calSld = document.getElementById('calDimmerSlider');
  const targetPct = calSld ? Math.round(Number(calSld.value || pressureCfg.calPct || 25)) : Math.round(Number(pressureCfg.calPct || 25));
  const vSensEl = document.getElementById('calLiveVolts');
  const pZeroEl = document.getElementById('calSavedZeroV');
  const barEl = document.getElementById('calLiveBar');
  const flowEl = document.getElementById('calLiveFlow');
  const lblEl = document.getElementById('calDimmerTargetLabel');
  const btnToggle = document.getElementById('btnCalTogglePump');
  const bigPctEl = document.getElementById('calBigPct');
  const bigVoltsEl = document.getElementById('calBigVolts');
  const heroBadgeEl = document.getElementById('calHeroBadge');
  const btnSaveMin = document.getElementById('btnCalSaveZeroDimmer');

  const vac = calcularVoltajeAcFase(targetPct);
  if (bigPctEl) bigPctEl.innerText = `${targetPct}%`;
  if (bigVoltsEl) bigVoltsEl.innerText = `~${vac} V AC · Mínimo guardado actual: ${Math.round(Number(pressureCfg.dMin || 60))}%`;
  if (heroBadgeEl) {
    heroBadgeEl.className = 'cal-hero-badge' + (pressureCfg.calAct ? ' is-on' : '');
    heroBadgeEl.innerText = pressureCfg.calAct
      ? `● BOMBA ACTIVADA (${Number(pressureCfg.dimmer || targetPct)}%) — SUBE HASTA FLUJO PAREJO`
      : '⏹ BOMBA APAGADA';
  }
  if (vSensEl) vSensEl.innerText = `${Number(pressureCfg.vSens ?? 0.5).toFixed(3)} V`;
  if (pZeroEl) pZeroEl.innerText = `${Number(pressureCfg.pZeroV ?? 0.5).toFixed(3)} V`;
  if (barEl && lastStatusData) barEl.innerText = `${Number(lastStatusData.presion || 0).toFixed(1)} bar`;
  if (flowEl && lastStatusData) flowEl.innerText = `${Number(lastStatusData.flow || 0).toFixed(1)} g/s`;
  if (lblEl) lblEl.innerText = `${targetPct}% (~${vac} V AC)`;
  if (btnToggle) {
    const active = Boolean(pressureCfg.calAct);
    btnToggle.setAttribute('aria-pressed', active ? 'true' : 'false');
    btnToggle.innerText = active
      ? `⏹ DETENER BOMBA`
      : `▶ 1. ACTIVAR BOMBA (EMPEZAR PRUEBA)`;
  }
  if (btnSaveMin) {
    btnSaveMin.innerText = `✅ 3. INDICAR COMO MÍNIMO (${targetPct}%)`;
  }
}

function abrirPantallaCalibracion() {
  const dlg = document.getElementById('calibDialog');
  if (!dlg) return;
  const calSld = document.getElementById('calDimmerSlider');
  if (calSld) {
    const startPct = pressureCfg.calAct
      ? Math.round(Number(pressureCfg.calPct || 25))
      : Math.max(15, Math.min(50, Math.round(Number(pressureCfg.dMin || 60)) - 20));
    pressureCfg.calPct = startPct;
    calSld.value = startPct;
    syncPresSlider(calSld, '%');
  }
  actualizarUiCalibracionCeroBar();
  if (!dlg.open) dlg.showModal();
}

function cerrarPantallaCalibracion() {
  const dlg = document.getElementById('calibDialog');
  if (dlg && dlg.open) dlg.close();
}

function aplicarPorcentajeCalibracion(pct, immediate = false) {
  const clamped = Math.max(0, Math.min(90, Math.round(Number(pct || 0))));
  lockCalSliderUntil = Date.now() + 1800;
  pressureCfg.calPct = clamped;
  const calSld = document.getElementById('calDimmerSlider');
  if (calSld) {
    calSld.value = clamped;
    syncPresSlider(calSld, '%');
  }
  actualizarUiCalibracionCeroBar();

  if (pressureCfg.calAct) {
    const send = () => {
      fetch(`http://192.168.1.189/calibrateDimmer?action=set&pct=${clamped}`).catch(() => { });
    };
    if (calSendTimer) clearTimeout(calSendTimer);
    if (immediate) send();
    else calSendTimer = setTimeout(send, 60);
  }
}

function ajustarSliderCalibracion(delta) {
  const calSld = document.getElementById('calDimmerSlider');
  const cur = calSld ? Number(calSld.value) : Number(pressureCfg.calPct || 25);
  aplicarPorcentajeCalibracion(cur + delta, true);
}

function alternarPruebaCalibracionDimmer() {
  const calSld = document.getElementById('calDimmerSlider');
  const pct = calSld ? Math.max(0, Math.min(90, Math.round(Number(calSld.value)))) : Math.round(Number(pressureCfg.calPct || 25));
  lockCalSliderUntil = Date.now() + 2000;
  if (pressureCfg.calAct) {
    detenerPingCalibracion();
    pressureCfg.calAct = false;
    actualizarUiCalibracionCeroBar();
    fetch('http://192.168.1.189/calibrateDimmer?action=stop')
      .then(r => r.json())
      .then(res => {
        pressureCfg.calAct = (res.calAct == 1);
        actualizarUiCalibracionCeroBar();
        mostrarToast('Prueba de Dimmer detenida', '#38bdf8', 1800);
      })
      .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2400));
  } else {
    fetch(`http://192.168.1.189/calibrateDimmer?action=start&pct=${pct}`)
      .then(async r => {
        const res = await r.json().catch(() => ({ ok: 0 }));
        if (!r.ok || res.ok !== 1) {
          mostrarToast('No se puede probar: bomba ocupada, vapor activo o tanque bajo', '#e67e22', 3000);
          return;
        }
        pressureCfg.calAct = true;
        pressureCfg.calPct = Number(res.calPct ?? pct);
        iniciarPingCalibracion();
        actualizarUiCalibracionCeroBar();
        mostrarToast(`Prueba Dimmer activa al ${pressureCfg.calPct}% ✔`, '#10b981', 2200);
      })
      .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2400));
  }
}

function guardarPuntoCeroDimmer() {
  const calSld = document.getElementById('calDimmerSlider');
  const rawPct = calSld ? Math.round(Number(calSld.value)) : Math.round(Number(pressureCfg.calPct || 25));
  const pct = Math.max(5, Math.min(90, rawPct));
  lockPresSliderUntil = Date.now() + 2500;
  lockCalSliderUntil = Date.now() + 2500;
  detenerPingCalibracion();
  fetch(`http://192.168.1.189/calibrateDimmer?action=saveZeroDimmer&pct=${pct}`)
    .then(r => r.json())
    .then(res => {
      const saved = Number(res.dMin ?? pct);
      pressureCfg.dMin = saved;
      pressureCfg.calAct = false;
      const maqDim = document.getElementById('maqDimMin');
      if (maqDim) maqDim.value = saved;
      actualizarHintVacMaquina();
      if (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]) {
        perfilesBbw[perfilActivo].dMin = saved;
        localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
      }
      actualizarUiCalibracionCeroBar();
      cerrarPantallaCalibracion();
      mostrarToast(`Mínimo del Dimmer guardado en ${saved}% ✔`, '#10b981', 3000);
    })
    .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2400));
}

function tararCeroSensorPresion() {
  if (state.pmp) {
    mostrarToast('Apaga la bomba antes de tarar el sensor a 0.0 bar', '#e67e22', 2600);
    return;
  }
  detenerPingCalibracion();
  fetch('http://192.168.1.189/calibrateDimmer?action=zeroSensor')
    .then(async r => {
      const res = await r.json().catch(() => ({ ok: 0 }));
      if (!r.ok || res.ok !== 1) {
        mostrarToast('Apaga la bomba antes de tarar el sensor', '#e67e22', 2500);
        return;
      }
      pressureCfg.pZeroV = Number(res.pZeroV ?? 0.5);
      pressureCfg.vSens = Number(res.vSens ?? pressureCfg.pZeroV);
      pressureCfg.calAct = false;
      const zs = document.getElementById('maqZeroSensVal');
      if (zs) zs.innerText = `${pressureCfg.pZeroV.toFixed(3)} V = 0.0 bar`;
      actualizarUiCalibracionCeroBar();
      if (pressureCfg.vSens < 0.12) {
        mostrarToast(`Sensor tarado en ${pressureCfg.vSens.toFixed(3)} V ⚠️ Voltaje muy bajo, revisa cableado`, '#f59e0b', 4200);
      } else {
        mostrarToast(`Sensor tarado: 0.0 bar = ${pressureCfg.pZeroV.toFixed(3)} V ✔`, '#10b981', 3000);
      }
    })
    .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2400));
}

function restaurarCeroSensorFabrica() {
  fetch('http://192.168.1.189/calibrateDimmer?action=resetSensor')
    .then(r => r.json())
    .then(res => {
      pressureCfg.pZeroV = Number(res.pZeroV ?? 0.5);
      const zs = document.getElementById('maqZeroSensVal');
      if (zs) zs.innerText = `${pressureCfg.pZeroV.toFixed(3)} V = 0.0 bar`;
      actualizarUiCalibracionCeroBar();
      mostrarToast('Cero del sensor restaurado a 0.500 V de fábrica ✔', '#38bdf8', 2500);
    })
    .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2400));
}

function volverPerfilAutomatico() {
  lockPresSliderUntil = Date.now() + 1500;
  pressureCfg.pOverride = false;
  fetch('http://192.168.1.189/setPressure?auto=1')
    .then(() => mostrarToast('Control devuelto al perfil automático ✔', '#10b981', 2000))
    .catch(() => { });
}

function sincronizarLimitesPresionModal() {
  const lim = Math.max(3.0, Math.min(15.0, Number(pressureCfg.pLim || 10.0)));

  const pairs = [
    ['pfStg1', 'pfStg1Slider', 0.0],
    ['pfStg2', 'pfStg2Slider', 0.5],
    ['pfStg3', 'pfStg3Slider', 0.0]
  ];
  pairs.forEach(([numId, sldId, minAllowed]) => {
    const numEl = document.getElementById(numId);
    const sldEl = document.getElementById(sldId);
    if (numEl) {
      numEl.max = lim.toFixed(1);
      let v = parseFloat(String(numEl.value).replace(',', '.'));
      if (!Number.isNaN(v)) {
        v = Math.max(minAllowed, Math.min(lim, v));
        numEl.value = v.toFixed(1);
      }
    }
    if (sldEl) {
      sldEl.max = lim.toFixed(1);
      if (numEl && numEl.value !== '') sldEl.value = numEl.value;
      syncPresSlider(sldEl);
    }
  });

  const s1 = parseFloat(document.getElementById('pfStg1')?.value || '3.5') || 0;
  const t1 = parseFloat(document.getElementById('pfTime1')?.value || '5.0') || 0;
  const s2 = parseFloat(document.getElementById('pfStg2')?.value || '9.0') || 0.5;
  const s3 = parseFloat(document.getElementById('pfStg3')?.value || '6.0') || 0;
  const tg = parseFloat(document.getElementById('pfTailG')?.value || '10.0') || 0;

  const b1 = document.getElementById('pfStg1Badge');
  const b2 = document.getElementById('pfStg2Badge');
  const b3 = document.getElementById('pfStg3Badge');
  if (b1) b1.innerText = t1 > 0.05 ? `${s1.toFixed(1)}b · ${t1.toFixed(1)}s` : 'Desact. (0s)';
  if (b2) b2.innerText = `${s2.toFixed(1)} bar`;
  if (b3) b3.innerText = tg > 0.1 ? `${s3.toFixed(1)}b · -${tg.toFixed(1)}g` : 'Desact. (0g)';

  const effW = (lastStatusData && Number(lastStatusData.effWeight) > 0)
    ? Number(lastStatusData.effWeight)
    : (ultimaDosisPesada >= 5.0 ? ultimaDosisPesada * Number(lastStatusData?.tRatio || 2.0) : Number(lastStatusData?.tWeight || 36.0));
  const trigW = Math.max(2.0, effW - tg);
  const hintEl = document.getElementById('presTailTriggerHint');
  if (hintEl) {
    hintEl.innerText = tg > 0.1
      ? `Meta BBW actual: ${effW.toFixed(1)} g → Etapa 3 (${s3.toFixed(1)} bar) entrará al llegar a ${trigW.toFixed(1)} g (últimos ${tg.toFixed(1)} g).`
      : `Últimos gramos = 0g → La Etapa 2 (${s2.toFixed(1)} bar) se mantendrá hasta el corte final.`;
  }
  dibujarPreviewPerfilPresion(lim, s1, t1, s2, s3, tg);
}

function dibujarPreviewPerfilPresion(pLim, s1, t1, s2, s3, tailG) {
  const c = document.getElementById('presProfilePreviewCanvas');
  if (!c) return;
  const ctxP = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = c.clientWidth || 320;
  const h = c.clientHeight || 140;
  c.width = Math.floor(w * dpr);
  c.height = Math.floor(h * dpr);
  ctxP.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctxP.clearRect(0, 0, w, h);

  const pad = { top: 14, right: 10, bottom: 18, left: 32 };
  const plotW = Math.max(20, w - pad.left - pad.right);
  const plotH = Math.max(20, h - pad.top - pad.bottom);
  const maxBar = Math.max(12, Math.ceil(pLim + 1));
  const totalSec = Math.max(28, Number(lastStatusData?.expTime || 30), t1 + 16);
  const xForS = (sec) => pad.left + (Math.min(totalSec, Math.max(0, sec)) / totalSec) * plotW;
  const yForB = (bar) => pad.top + plotH - (Math.min(maxBar, Math.max(0, bar)) / maxBar) * plotH;

  // Grid horizontal
  ctxP.strokeStyle = '#222'; ctxP.lineWidth = 1;
  [0, 3, 6, 9, 12].forEach((b) => {
    if (b <= maxBar) {
      const y = yForB(b);
      ctxP.beginPath(); ctxP.moveTo(pad.left, y); ctxP.lineTo(pad.left + plotW, y); ctxP.stroke();
      ctxP.fillStyle = '#64748b'; ctxP.font = '10px monospace'; ctxP.textAlign = 'right';
      ctxP.fillText(`${b}b`, pad.left - 4, y + 3);
    }
  });

  // Línea límite OPV digital
  const yLim = yForB(pLim);
  ctxP.save();
  ctxP.strokeStyle = 'rgba(239, 68, 68, 0.75)';
  ctxP.setLineDash([4, 4]);
  ctxP.beginPath(); ctxP.moveTo(pad.left, yLim); ctxP.lineTo(pad.left + plotW, yLim); ctxP.stroke();
  ctxP.fillStyle = '#fca5a5'; ctxP.font = 'bold 10px monospace'; ctxP.textAlign = 'right';
  ctxP.fillText(`Tope OPV ${pLim.toFixed(1)}b`, pad.left + plotW - 2, Math.max(10, yLim - 3));
  ctxP.restore();

  // Curva Flow Profiling
  const hasS1 = t1 > 0.05;
  const hasS3 = tailG > 0.1;
  const tailStartSec = Math.max(t1 + 3, totalSec * 0.72);
  ctxP.beginPath();
  if (hasS1) {
    ctxP.moveTo(xForS(0), yForB(s1));
    ctxP.lineTo(xForS(t1), yForB(s1));
    ctxP.lineTo(xForS(Math.min(totalSec, t1 + 1.2)), yForB(s2));
  } else {
    ctxP.moveTo(xForS(0), yForB(s2));
  }
  if (hasS3) {
    ctxP.lineTo(xForS(tailStartSec), yForB(s2));
    ctxP.lineTo(xForS(Math.min(totalSec, tailStartSec + 1.0)), yForB(s3));
    ctxP.lineTo(xForS(totalSec), yForB(s3));
  } else {
    ctxP.lineTo(xForS(totalSec), yForB(s2));
  }
  ctxP.strokeStyle = '#38bdf8';
  ctxP.lineWidth = 2.5;
  ctxP.stroke();

  ctxP.fillStyle = '#94a3b8'; ctxP.font = '10px monospace'; ctxP.textAlign = 'left';
  ctxP.fillText('0s', pad.left, h - 4);
  ctxP.textAlign = 'center';
  if (hasS1) {
    ctxP.fillStyle = '#38bdf8';
    ctxP.fillText(`${t1.toFixed(1)}s`, xForS(t1), h - 4);
  }
  if (hasS3) {
    ctxP.fillStyle = '#f59e0b';
    ctxP.fillText(`-${tailG.toFixed(0)}g`, xForS(tailStartSec), h - 4);
  }
  ctxP.textAlign = 'right'; ctxP.fillStyle = '#94a3b8';
  ctxP.fillText(`${Math.round(totalSec)}s`, pad.left + plotW, h - 4);
}

function abrirModalPresion() {
  const dlg = document.getElementById('pressureDialog');
  if (!dlg) return;
  document.getElementById('pfStg1').value = pressureCfg.pStg1.toFixed(1);
  document.getElementById('pfTime1').value = pressureCfg.tStg1.toFixed(1);
  document.getElementById('pfStg2').value = pressureCfg.pStg2.toFixed(1);
  document.getElementById('pfStg3').value = pressureCfg.pStg3.toFixed(1);
  document.getElementById('pfTailG').value = pressureCfg.pTailG.toFixed(1);
  if (!dlg.open) dlg.showModal();
  sincronizarLimitesPresionModal();
}

function aplicarPresetPresion(s1, t1, s2, s3, tailG) {
  document.getElementById('pfStg1').value = s1.toFixed(1);
  document.getElementById('pfTime1').value = t1.toFixed(1);
  document.getElementById('pfStg2').value = s2.toFixed(1);
  document.getElementById('pfStg3').value = s3.toFixed(1);
  document.getElementById('pfTailG').value = tailG.toFixed(1);
  sincronizarLimitesPresionModal();
}

(function initPressureControls() {
  const bindPair = (numId, sldId) => {
    const numEl = document.getElementById(numId);
    const sldEl = document.getElementById(sldId);
    if (sldEl && numEl) {
      sldEl.addEventListener('input', () => {
        numEl.value = Number(sldEl.value).toFixed(1);
        sincronizarLimitesPresionModal();
      });
      numEl.addEventListener('input', () => {
        if (numEl.value !== '') sldEl.value = String(numEl.value).replace(',', '.');
        sincronizarLimitesPresionModal();
      });
    }
  };
  bindPair('pfStg1', 'pfStg1Slider');
  bindPair('pfStg2', 'pfStg2Slider');
  bindPair('pfStg3', 'pfStg3Slider');

  const calSld = document.getElementById('calDimmerSlider');
  if (calSld) {
    syncPresSlider(calSld, '%');
    calSld.addEventListener('input', () => aplicarPorcentajeCalibracion(calSld.value, false));
    calSld.addEventListener('change', () => aplicarPorcentajeCalibracion(calSld.value, true));
  }

  document.getElementById('calibDialog')?.addEventListener('close', () => {
    detenerPingCalibracion();
    if (pressureCfg.calAct) {
      pressureCfg.calAct = false;
      fetch('http://192.168.1.189/calibrateDimmer?action=stop', { keepalive: true }).catch(() => { });
    }
  });

  window.addEventListener('pagehide', () => {
    if (pressureCfg.calAct) {
      detenerPingCalibracion();
      pressureCfg.calAct = false;
      fetch('http://192.168.1.189/calibrateDimmer?action=stop', { keepalive: true }).catch(() => { });
    }
  });

  ['pfTime1', 'pfTailG'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', sincronizarLimitesPresionModal);
    document.getElementById(id)?.addEventListener('change', sincronizarLimitesPresionModal);
  });

  const quickSlider = document.getElementById('quickPresSlider');
  if (quickSlider) {
    syncPresSlider(quickSlider);
    quickSlider.addEventListener('input', () => enviarPresionRapida(quickSlider.value, false));
    quickSlider.addEventListener('change', () => enviarPresionRapida(quickSlider.value, true));
  }

  const liveSlider = document.getElementById('liveChartPresSlider');
  if (liveSlider) {
    syncPresSlider(liveSlider);
    liveSlider.addEventListener('input', () => enviarPresionRapida(liveSlider.value, false));
    liveSlider.addEventListener('change', () => enviarPresionRapida(liveSlider.value, true));
  }

  const pForm = document.getElementById('pressureProfileForm');
  if (pForm) {
    pForm.addEventListener('submit', (e) => {
      e.preventDefault();
      sincronizarLimitesPresionModal();
      if (!pForm.checkValidity()) {
        pForm.querySelector(':invalid')?.focus();
        return;
      }
      lockPresSliderUntil = Date.now() + 2500;
      lockInputsUntil = Date.now() + 2500;
      const pStg1 = parseFloat(valNum('pfStg1')) || 0.0;
      const tStg1 = parseFloat(valNum('pfTime1')) || 0.0;
      const pStg2 = parseFloat(valNum('pfStg2')) || 9.0;
      const pStg3 = parseFloat(valNum('pfStg3')) || 6.0;
      const pTailG = parseFloat(valNum('pfTailG')) || 0.0;

      Object.assign(pressureCfg, { pProf: true, pMan: pStg2, pStg1, tStg1, pStg2, pStg3, pTailG });
      if (typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]) {
        Object.assign(perfilesBbw[perfilActivo], { pProf: true, pMan: pStg2, pStg1, tStg1, pStg2, pStg3, pTailG });
        localStorage.setItem('bbw_profiles', JSON.stringify(perfilesBbw));
      }
      actualizarResumenPresionBbw();

      const q = `pProf=1&pMan=${pStg2.toFixed(1)}&pStg1=${pStg1.toFixed(1)}&tStg1=${tStg1.toFixed(1)}` +
        `&pStg2=${pStg2.toFixed(1)}&pStg3=${pStg3.toFixed(1)}&pTailG=${pTailG.toFixed(1)}`;
      fetch('http://192.168.1.189/setSettings?' + q)
        .then(() => {
          document.getElementById('pressureDialog')?.close();
          mostrarToast('Perfil Flow Profiling guardado ✔', '#10b981', 3000);
        })
        .catch(() => mostrarToast('Sin conexión con cafetera (.189)', '#e74c3c', 2600));
    });
  }
})();
