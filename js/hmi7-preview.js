// =========================================================
// PREVIEW PANTALLA WAVESHARE 7" (1024x600) + WEBSOCKET :81
// =========================================================
let hmiWs = null;
let hmiWsConnected = false;
let hmiWsReconnectTimer = null;
let hmiNativeScale = false;
let hmiDemoActive = false;
let hmiDemoTimer = null;
let hmiDemoStep = 0;
let hmiActiveTab = 'home';
let hmiSeries = { t: [], p: [], pt: [], w: [] };
let hmiState = {
  actual: 93.0, objetivo: 93, estado: 0, rele: 0, vapor: 0, steamStep: 0, bomba: 0,
  presion: 0.0, pTarget: 9.0, pStage: 0, pOverride: 0, dimmer: 0, freno: 0,
  tiempo: 0.0, peso: 0.0, flow: 0.0, ble: 0, bat: 0, cooldown: 0,
  extMode: 0, tWeight: 36.0, effWeight: 36.0, tRatio: 2.0, dose: 18.0, bean: '',
  tank: 1000, tEmpty: 0, dMin: 60, offset: -5.0,
  pStg1: 3.5, tStg1: 5.0, pStg2: 9.0, pStg3: 6.0, pTailG: 10.0, pLim: 9.5,
  pre: 3, pausa: 3, bPreP: 3.0, bMaxP: 9.0, grind: 2.5, recGrind: 2.5,
  prevGrind: 2.5, grindDelta: 0.0, grindUm: 0, grindReason: 'OK',
  sTemp: 0, sPres: 0, peakP: 0.0, hasAdvice: 0
};

function isHmiPreviewOpen() {
  const dlg = document.getElementById('hmiPreviewDialog');
  return Boolean(dlg && dlg.open);
}

function updateHmiStageScale() {
  const vp = document.getElementById('hmiViewport');
  const st = document.getElementById('hmiStage');
  if (!vp || !st) return;
  if (hmiNativeScale) {
    st.style.transform = 'scale(1)';
    return;
  }
  const scale = Math.min(vp.clientWidth / 1024, vp.clientHeight / 600);
  st.style.transform = `scale(${Math.max(0.2, scale).toFixed(4)})`;
}

(function initHmiScaleObserver() {
  const vp = document.getElementById('hmiViewport');
  if (vp && 'ResizeObserver' in window) {
    new ResizeObserver(() => updateHmiStageScale()).observe(vp);
  }
  window.addEventListener('resize', () => {
    if (isHmiPreviewOpen()) updateHmiStageScale();
  });
  const dlg = document.getElementById('hmiPreviewDialog');
  if (dlg) {
    dlg.addEventListener('close', () => {
      stopHmiDemoSim();
      disconnectHmiWs();
    });
  }
})();

function connectHmiWs() {
  if (hmiWs && (hmiWs.readyState === WebSocket.OPEN || hmiWs.readyState === WebSocket.CONNECTING)) return;
  try {
    hmiWs = new WebSocket('ws://192.168.1.68:81/');
  } catch {
    updateHmiSourceBadge();
    return;
  }
  hmiWs.onopen = () => {
    hmiWsConnected = true;
    updateHmiSourceBadge();
  };
  hmiWs.onmessage = (ev) => {
    try {
      const d = JSON.parse(ev.data);
      if (d && d.actual !== undefined) {
        hmiOnLiveStatus(d, 'ws');
      } else if (d && d.err === 'TANK_EMPTY') {
        mostrarToast('Tanque bajo (<100 ml)', '#e74c3c', 2200);
      }
    } catch { }
  };
  hmiWs.onclose = () => {
    hmiWsConnected = false;
    hmiWs = null;
    updateHmiSourceBadge();
    if (isHmiPreviewOpen() && !hmiDemoActive) {
      clearTimeout(hmiWsReconnectTimer);
      hmiWsReconnectTimer = setTimeout(connectHmiWs, 2500);
    }
  };
  hmiWs.onerror = () => {
    hmiWsConnected = false;
    updateHmiSourceBadge();
  };
}

function disconnectHmiWs() {
  clearTimeout(hmiWsReconnectTimer);
  if (hmiWs) {
    try { hmiWs.close(); } catch { }
    hmiWs = null;
  }
  hmiWsConnected = false;
}

function updateHmiSourceBadge() {
  const badge = document.getElementById('hmiSourceBadge');
  const wsChip = document.getElementById('hmiChipWs');
  if (badge) {
    badge.className = 'hmi-pill';
    if (hmiDemoActive) {
      badge.classList.add('is-sim');
      badge.textContent = '🧪 SIMULADOR DEMO';
    } else if (hmiWsConnected) {
      badge.classList.add('is-on');
      badge.textContent = '⚡ WS EN VIVO :81 (10 Hz)';
    } else if (lastStatusData) {
      badge.classList.add('is-on');
      badge.textContent = '🌐 HTTP EN VIVO :80';
    } else {
      badge.textContent = '🔌 Sin conexión (.68) · Usa Simulador';
    }
  }
  if (wsChip) {
    wsChip.className = 'hmi-chip ' + (hmiDemoActive ? 'warn' : (hmiWsConnected ? 'ok' : (lastStatusData ? 'info' : '')));
    wsChip.textContent = hmiDemoActive ? 'DEMO' : (hmiWsConnected ? 'WS :81' : (lastStatusData ? 'HTTP' : 'OFFLINE'));
  }
}

function abrirHmi7Preview() {
  const dlg = document.getElementById('hmiPreviewDialog');
  if (!dlg) return;
  if (lastStatusData && !hmiDemoActive) {
    Object.assign(hmiState, lastStatusData);
  }
  if (!dlg.open) dlg.showModal();
  requestAnimationFrame(() => updateHmiStageScale());
  connectHmiWs();
  updateHmiSourceBadge();
  renderHmiUi();
  renderHmiHistoryList();
}

function cerrarHmi7Preview() {
  const dlg = document.getElementById('hmiPreviewDialog');
  if (dlg && dlg.open) dlg.close();
}

function toggleHmiNativeScale() {
  const dlg = document.getElementById('hmiPreviewDialog');
  const btn = document.getElementById('btnHmiScaleToggle');
  hmiNativeScale = !hmiNativeScale;
  if (dlg) dlg.classList.toggle('is-native-scale', hmiNativeScale);
  if (btn) btn.classList.toggle('is-on', hmiNativeScale);
  requestAnimationFrame(() => updateHmiStageScale());
}

function hmiSwitchTab(tab) {
  hmiActiveTab = tab;
  const map = { home: 'hmiViewHome', profiles: 'hmiViewProfiles', history: 'hmiViewHistory', machine: 'hmiViewMachine' };
  Object.entries(map).forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('active', k === tab);
  });
  document.querySelectorAll('[data-hmi-tab]').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-hmi-tab') === tab);
  });
  if (tab === 'home') renderHmiChart();
  if (tab === 'history') renderHmiHistoryList();
}

function hmiSendCmd(cmd, httpUrl) {
  if (hmiDemoActive) {
    handleHmiDemoCmd(cmd);
    return;
  }
  if (hmiWs && hmiWs.readyState === WebSocket.OPEN) {
    hmiWs.send(cmd);
    return;
  }
  if (httpUrl) {
    fetch(httpUrl).catch(() => { });
    return;
  }
  // Traducción automática de comando WS a HTTP si aún no hay WS
  if (cmd.startsWith('PUMP:')) fetch(`http://192.168.1.68/setPump?state=${cmd.endsWith('1') ? 1 : 0}`).catch(() => { });
  else if (cmd.startsWith('POWER:')) fetch(`http://192.168.1.68/setPower?state=${cmd.endsWith('1') ? 1 : 0}`).catch(() => { });
  else if (cmd.startsWith('TEMP:')) fetch(`http://192.168.1.68/setTemp?val=${cmd.slice(5)}`).catch(() => { });
  else if (cmd === 'PRES:AUTO') fetch('http://192.168.1.68/setPressure?auto=1').catch(() => { });
  else if (cmd.startsWith('PRES:')) fetch(`http://192.168.1.68/setPressure?val=${cmd.slice(5)}&save=${hmiState.bomba ? 0 : 1}`).catch(() => { });
  else if (cmd.startsWith('MODE:')) fetch(`http://192.168.1.68/setSettings?extMode=${cmd.slice(5)}`).catch(() => { });
  else if (cmd === 'TARE') fetch('http://192.168.1.68/tare').catch(() => { });
  else if (cmd.startsWith('TANK:')) fetch(`http://192.168.1.68/setTank?val=${cmd.slice(5)}`).catch(() => { });
  else if (cmd.startsWith('STEAM:')) fetch(`http://192.168.1.68/setSteam?state=${cmd.endsWith('1') ? 1 : 0}`).catch(() => { });
}

function hmiToggleBoiler() {
  hmiSendCmd(`POWER:${hmiState.estado ? 0 : 1}`);
}

function hmiAdjustTemp(delta) {
  if (hmiState.vapor) return;
  const next = Math.max(80, Math.min(105, Math.round(Number(hmiState.objetivo || 93) + delta)));
  hmiState.objetivo = next;
  hmiSendCmd(`TEMP:${next}`);
  renderHmiUi();
}

function hmiTogglePump() {
  hmiSendCmd(`PUMP:${hmiState.bomba ? 0 : 1}`);
}

function hmiAdvanceSteam() {
  hmiSendCmd('STEAM_NEXT');
}

function hmiToggleFreno() {
  if (!hmiState.bomba || hmiState.vapor) return;
  hmiSendCmd('FRENO');
}

function hmiAdjustPres(delta) {
  const ceil = hmiState.extMode == 1 ? Number(hmiState.bMaxP || 9.0) : Number(hmiState.pLim || 10.0);
  const cur = Number(hmiState.pTarget ?? 9.0);
  const next = Math.max(0, Math.min(ceil, Math.round((cur + delta) * 10) / 10));
  hmiState.pTarget = next;
  if (hmiState.bomba) hmiState.pOverride = 1;
  hmiSendCmd(`PRES:${next.toFixed(1)}`);
  renderHmiUi();
}

function hmiResetPresAuto() {
  hmiState.pOverride = 0;
  hmiSendCmd('PRES:AUTO');
  renderHmiUi();
}

function hmiToggleExtMode() {
  const next = hmiState.extMode == 1 ? 0 : 1;
  hmiState.extMode = next;
  hmiSendCmd(`MODE:${next}`);
  renderHmiUi();
}

function hmiSetModeDirect(m) {
  hmiState.extMode = m;
  hmiSendCmd(`MODE:${m}`);
  renderHmiUi();
}

function hmiSetTank(val, isAdd) {
  const next = isAdd
    ? Math.min(2000, Math.max(0, Number(hmiState.tank || 0) + val))
    : Math.min(2000, Math.max(0, val));
  hmiState.tank = next;
  hmiState.tEmpty = next <= 100 ? 1 : 0;
  hmiSendCmd(`TANK:${Math.round(next)}`);
  renderHmiUi();
}

function hmiEditCfg(key, delta) {
  const bounds = {
    pStg1: [0, 15, 1], tStg1: [0, 30, 1], pStg2: [0.5, 15, 1],
    pStg3: [0, 15, 1], pTailG: [0, 40, 0], pLim: [3, 15, 1],
    pre: [0, 15, 0], pausa: [0, 15, 0], bPreP: [1, 9.5, 1],
    bMaxP: [4, 12, 1], tRatio: [1, 4, 1], grind: [0, 9, 1],
    dMin: [5, 90, 0], offset: [-25, 15, 1]
  };
  const [minV, maxV, dec] = bounds[key] || [0, 100, 1];
  const cur = Number(hmiState[key] ?? 0);
  const next = Math.max(minV, Math.min(maxV, Number((cur + delta).toFixed(dec))));
  if (key === 'grind' && !hmiDemoActive && typeof establecerMoliendaManual === 'function') {
    establecerMoliendaManual(next, 'hmi_preview');
    renderHmiUi();
    return;
  }
  hmiState[key] = next;
  if (!hmiDemoActive) {
    fetch(`http://192.168.1.68/setSettings?${key}=${next.toFixed(dec)}`).catch(() => { });
  }
  renderHmiUi();
}

function hmiOnLiveStatus(d, src) {
  if (hmiDemoActive) return;
  if (src === 'ws' && !hmiWsConnected) {
    hmiWsConnected = true;
  }
  const wasPump = Boolean(hmiState.bomba);
  Object.assign(hmiState, d);
  if (d.bomba == 1 && !wasPump) {
    hmiSeries = { t: [], p: [], pt: [], w: [] };
  }
  if (d.bomba == 1 || hmiSeries.t.length === 0) {
    hmiSeries.t.push(Number(d.actual || 0));
    hmiSeries.p.push(Number(d.presion || 0));
    hmiSeries.pt.push(Number(d.pTarget || 0));
    hmiSeries.w.push(Number(d.peso || 0));
    if (hmiSeries.t.length > 180) {
      hmiSeries.t.shift(); hmiSeries.p.shift(); hmiSeries.pt.shift(); hmiSeries.w.shift();
    }
  }
  if (isHmiPreviewOpen()) {
    updateHmiSourceBadge();
    renderHmiUi();
  }
}

function toggleHmiDemoSim() {
  if (hmiDemoActive) {
    stopHmiDemoSim();
  } else {
    startHmiDemoSim();
  }
}

function startHmiDemoSim() {
  hmiDemoActive = true;
  hmiDemoStep = 0;
  hmiSeries = { t: [], p: [], pt: [], w: [] };
  const btn = document.getElementById('btnHmiSimToggle');
  if (btn) {
    btn.classList.add('is-sim');
    btn.textContent = '⏹ Detener Simulador';
  }
  Object.assign(hmiState, {
    actual: 93.1, objetivo: 93, estado: 1, rele: 1, vapor: 0, steamStep: 0, bomba: 1,
    presion: 0.2, pTarget: 3.5, pStage: 1, pOverride: 0, dimmer: 72, freno: 0,
    tiempo: 0.0, peso: 0.0, flow: 0.0, ble: 1, bat: 88, cooldown: 0,
    extMode: 1, effWeight: 36.0, dose: 18.0, bean: 'Colombia Tabi', tank: 920
  });
  hmiSwitchTab('home');
  updateHmiSourceBadge();
  clearInterval(hmiDemoTimer);
  hmiDemoTimer = setInterval(() => {
    hmiDemoStep++;
    const sec = hmiDemoStep * 0.2; // 5 Hz demo
    hmiState.tiempo = sec;
    if (sec < 3.0) {
      hmiState.pStage = 1;
      hmiState.pTarget = 3.5;
      hmiState.presion = Math.min(3.5, sec * 1.3);
      hmiState.dimmer = 68;
      hmiState.actual = 93.1 - sec * 0.15;
      hmiState.peso = 0.0;
      hmiState.flow = 0.0;
    } else if (sec < 5.0) {
      hmiState.pStage = 6;
      hmiState.pTarget = 0.0;
      hmiState.presion = Math.max(1.2, hmiState.presion - 0.18);
      hmiState.dimmer = 0;
    } else if (sec < 26.0) {
      hmiState.pStage = 2;
      hmiState.pTarget = 9.0;
      const climb = Math.min(9.05, 1.5 + (sec - 5.0) * 3.2);
      hmiState.presion = climb >= 8.95 ? (9.0 + Math.sin(sec * 2.4) * 0.08) : climb;
      // Muestra visualmente cómo el DimmerLink baja la intensidad en vez de apagar la bomba
      hmiState.dimmer = climb >= 8.9 ? Math.round(74 - Math.sin(sec * 2.4) * 3) : 95;
      hmiState.actual = 92.6 + Math.sin(sec * 0.6) * 0.35;
      hmiState.flow = Math.min(2.1, Math.max(0.4, (sec - 6.0) * 0.16));
      hmiState.peso = Math.min(36.0, Math.max(0, (sec - 6.0) * 1.8));
    } else {
      hmiState.bomba = 0;
      hmiState.dimmer = 0;
      hmiState.pStage = 0;
      hmiState.presion = 0.0;
      hmiState.sTemp = 96;
      hmiState.sPres = 94;
      hmiState.peakP = 9.1;
      hmiState.hasAdvice = 1;
      hmiState.prevGrind = 2.5;
      hmiState.recGrind = 2.4;
      hmiState.grindDelta = -0.1;
      hmiState.grindUm = -9;
      hmiState.grindReason = 'RAPIDO';
      clearInterval(hmiDemoTimer);
      hmiDemoTimer = null;
      renderHmiUi();
      renderHmiHistoryList();
      hmiSwitchTab('history');
      return;
    }
    hmiSeries.t.push(hmiState.actual);
    hmiSeries.p.push(hmiState.presion);
    hmiSeries.pt.push(hmiState.pTarget);
    hmiSeries.w.push(hmiState.peso);
    renderHmiUi();
  }, 200);
}

function stopHmiDemoSim() {
  hmiDemoActive = false;
  clearInterval(hmiDemoTimer);
  hmiDemoTimer = null;
  const btn = document.getElementById('btnHmiSimToggle');
  if (btn) {
    btn.classList.remove('is-sim');
    btn.textContent = '🧪 Simular Shot 9 bar';
  }
  if (lastStatusData) Object.assign(hmiState, lastStatusData);
  updateHmiSourceBadge();
  renderHmiUi();
}

function handleHmiDemoCmd(cmd) {
  if (cmd === 'POWER:1' || cmd === 'POWER:0') hmiState.estado = cmd.endsWith('1') ? 1 : 0;
  else if (cmd.startsWith('TEMP:')) hmiState.objetivo = Number(cmd.slice(5));
  else if (cmd === 'PUMP:0') { clearInterval(hmiDemoTimer); hmiState.bomba = 0; hmiState.dimmer = 0; hmiState.presion = 0; }
  else if (cmd === 'PUMP:1') startHmiDemoSim();
  else if (cmd === 'FRENO') hmiState.freno = hmiState.freno ? 0 : 1;
  else if (cmd === 'TARE') { hmiState.peso = 0; hmiState.flow = 0; }
  else if (cmd === 'STEAM_NEXT') {
    hmiState.steamStep = (Number(hmiState.steamStep || 0) % 4) + 1;
    hmiState.vapor = hmiState.steamStep < 4 ? 1 : 0;
    if (hmiState.steamStep === 4) { hmiState.steamStep = 0; hmiState.cooldown = 1; }
  } else if (cmd === 'COOLDOWN_SKIP') hmiState.cooldown = 0;
  renderHmiUi();
}

function renderHmiUi() {
  const d = hmiState;
  const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const tempVal = document.getElementById('hmiValTemp');
  if (tempVal) tempVal.innerHTML = `${Number(d.actual || 0).toFixed(1)}<span style="font-size:18px; color:#94a3b8;"> °C</span>`;
  setTxt('hmiTempTargetBadge', `Meta ${Math.round(d.objetivo || 93)}°C`);

  const chipHeat = document.getElementById('hmiChipHeat');
  const btnBoiler = document.getElementById('hmiBtnBoiler');
  const readyTxt = document.getElementById('hmiHeatReadyText');
  if (chipHeat) {
    const ready = d.estado == 1 && Number(d.actual) >= Number(d.objetivo) - 0.5;
    chipHeat.className = 'hmi-chip ' + (d.estado ? (ready ? 'ok' : 'warn') : '');
    chipHeat.textContent = d.estado ? (ready ? '✓ LISTA' : '🔥 CALENTANDO') : '● CALDERA OFF';
  }
  if (btnBoiler) {
    btnBoiler.className = 'hmi-tbtn ' + (d.estado ? 'primary' : 'amber');
    btnBoiler.textContent = d.estado ? '🔥 CALDERA ON' : 'CALDERA OFF';
  }
  if (readyTxt) {
    readyTxt.textContent = d.estado ? (Number(d.actual) >= Number(d.objetivo) - 0.5 ? 'LISTA' : 'SUBIENDO') : 'EN ESPERA';
    readyTxt.style.color = d.estado ? '#6ee7b7' : '#94a3b8';
  }

  const topModeBtn = document.getElementById('hmiTopModeBtn');
  if (topModeBtn) {
    topModeBtn.textContent = d.extMode == 1 ? '⚖️ BREW BY WEIGHT' : '🎚️ FLOW PROFILING';
    topModeBtn.className = 'hmi-chip ' + (d.extMode == 1 ? 'ok' : 'info');
  }

  const chipBean = document.getElementById('hmiChipBean');
  const chipBeanTxt = document.getElementById('hmiChipBeanTxt');
  if (chipBean && chipBeanTxt) {
    const activeVaultBean = (!hmiDemoActive && typeof vaultBeansCache !== 'undefined')
      ? vaultBeansCache.find((b) => Number(b.id) === Number(vaultActiveBeanId))
      : null;
    const beanName = String(
      (activeVaultBean && activeVaultBean.name) ||
      d.bean ||
      (!hmiDemoActive && typeof perfilesBbw !== 'undefined' && perfilesBbw[perfilActivo]?.bean) ||
      ''
    ).trim();
    chipBean.className = 'hmi-chip ' + (beanName ? 'warn' : '');
    chipBeanTxt.textContent = beanName ? `🫘 ${beanName}` : '🫘 Sin grano';
  }

  const chipBle = document.getElementById('hmiChipBle');
  if (chipBle) {
    chipBle.className = 'hmi-chip ' + (d.ble ? 'ok' : '');
    chipBle.textContent = d.ble ? `BLE ${d.bat || 0}%` : 'BLE OFF';
  }

  const chipIkape = document.getElementById('hmiChipIkape');
  if (chipIkape) {
    const hasD = Number(d.dose || 0) >= 5.0;
    chipIkape.className = 'hmi-chip ' + (hasD ? 'warn' : '');
    chipIkape.textContent = hasD ? `☕ ${Number(d.dose).toFixed(1)}g` : 'IKAPE --';
  }

  const chipTank = document.getElementById('hmiChipTank');
  if (chipTank) {
    chipTank.className = 'hmi-chip ' + (d.tEmpty ? 'danger' : 'info');
    chipTank.textContent = `💧 ${Math.round(d.tank || 0)} ml`;
  }

  const presEl = document.getElementById('hmiValPres');
  if (presEl) presEl.innerHTML = `${Number(d.presion || 0).toFixed(1)}<span style="font-size:18px; color:#94a3b8;"> bar</span>`;
  setTxt('hmiDimmerPctTxt', `Bomba ${Math.round(d.dimmer || 0)}%`);
  const dimBar = document.getElementById('hmiDimmerBar');
  if (dimBar) dimBar.style.inlineSize = `${Math.max(0, Math.min(100, Number(d.dimmer || 0)))}%`;

  const stages = { 0: 'REPOSO', 1: 'E1 PRE-INF', 2: d.extMode == 1 ? 'BBW 9 BAR' : 'E2 PRINCIPAL', 3: 'E3 FINAL', 4: 'MANUAL/FIJA', 5: 'FRENO', 6: 'PAUSA BLOOM' };
  setTxt('hmiStageBadge', d.vapor ? 'VAPOR' : (stages[d.pStage || 0] || 'REPOSO'));

  const wEl = document.getElementById('hmiValWeight');
  if (wEl) wEl.innerHTML = `${Number(d.peso || 0).toFixed(1)}<span style="font-size:18px; color:#94a3b8;"> g</span>`;
  setTxt('hmiValFlow', `${Number(d.flow || 0).toFixed(1)} g/s`);
  setTxt('hmiWeightGoalSub', `Meta: ${Number(d.effWeight || d.tWeight || 36).toFixed(1)} g`);
  const dose = Number(d.dose || 0);
  setTxt('hmiValRatio', dose >= 5 ? `1:${(Math.max(0, Number(d.peso || 0)) / dose).toFixed(1)}` : '1:--');

  setTxt('hmiPresTargetTxt', `${Number(d.pTarget ?? 9.0).toFixed(1)} bar`);
  const btnAuto = document.getElementById('hmiBtnPresAuto');
  if (btnAuto) btnAuto.style.display = (d.bomba && !d.vapor && d.pOverride) ? 'inline-flex' : 'none';

  const coolEl = document.getElementById('hmiCooldownAlert');
  if (coolEl) coolEl.style.display = (d.cooldown && !d.vapor) ? 'flex' : 'none';

  setTxt('hmiValTimer', `${Number(d.tiempo || 0).toFixed(1)} s`);

  const pumpBtn = document.getElementById('hmiBtnPumpHero');
  if (pumpBtn) {
    pumpBtn.className = 'hmi-tbtn hmi-action-hero ' + (d.bomba ? 'stop' : 'primary');
    pumpBtn.innerHTML = d.bomba
      ? '<span style="font-size:28px;">⏹</span><span>DETENER</span>'
      : '<span style="font-size:28px;">▶</span><span>EXTRAER</span>';
  }

  const steamNames = ['Reposo', 'Paso 1/4 Precal.', 'Paso 2/4 Vapor!', 'Paso 3/4 Pausa', 'Paso 4/4 Salir'];
  const sStep = Number(d.steamStep || 0);
  setTxt('hmiSteamSubTxt', steamNames[sStep] || 'Reposo');

  const frenoBtn = document.getElementById('hmiBtnFrenoHero');
  if (frenoBtn) {
    frenoBtn.className = 'hmi-tbtn ' + (d.freno ? 'stop' : 'purple');
    frenoBtn.style.opacity = (d.bomba && !d.vapor) ? '1' : '0.55';
  }

  // Perfiles y calibración
  setTxt('hmiCfgPStg1', `${Number(d.pStg1 ?? 3.5).toFixed(1)}b`);
  setTxt('hmiCfgTStg1', `${Number(d.tStg1 ?? 5.0).toFixed(1)}s`);
  setTxt('hmiCfgPStg2', `${Number(d.pStg2 ?? 9.0).toFixed(1)}b`);
  setTxt('hmiCfgPStg3', `${Number(d.pStg3 ?? 6.0).toFixed(1)}b`);
  setTxt('hmiCfgPTailG', `${Math.round(d.pTailG ?? 10)}g`);
  setTxt('hmiCfgPLim', `${Number(d.pLim ?? 9.5).toFixed(1)}b`);
  setTxt('hmiCfgPre', `${Math.round(d.pre ?? 3)}s`);
  setTxt('hmiCfgPausa', `${Math.round(d.pausa ?? 3)}s`);
  setTxt('hmiCfgBPreP', `${Number(d.bPreP ?? 3.0).toFixed(1)}b`);
  setTxt('hmiCfgBMaxP', `${Number(d.bMaxP ?? 9.0).toFixed(1)}b`);
  setTxt('hmiCfgTRatio', `1:${Number(d.tRatio ?? 2.0).toFixed(1)}`);
  setTxt('hmiCfgGrind', String(Number(d.grind ?? 2.5).toFixed(1)).replace('.', ','));
  setTxt('hmiCfgDMin', `${Math.round(d.dMin ?? 60)}%`);
  setTxt('hmiCfgOffset', `${Number(d.offset ?? -5.0).toFixed(1)}C`);
  setTxt('hmiTankBigTxt', `${Math.round(d.tank || 0)} ml`);
  const tBar = document.getElementById('hmiTankFillBar');
  if (tBar) tBar.style.inlineSize = `${Math.min(100, (Number(d.tank || 0) / 1500) * 100).toFixed(1)}%`;

  // Post-shot resumen
  setTxt('hmiPostScoreT', `${Math.round(d.sTemp || 0)}%`);
  setTxt('hmiPostScoreP', `${Math.round(d.sPres || 0)}%`);
  setTxt('hmiPostPeakP', `${Number(d.peakP || 0).toFixed(1)} b`);
  if (d.hasAdvice) {
    const delta = Number(d.grindDelta || 0);
    const recTxt = String(Number(d.recGrind || d.grind || 2.5).toFixed(1)).replace('.', ',');
    let act = `MANTEN ${recTxt}`;
    if (delta > 0.01) act = `SUBE A ${recTxt}`;
    else if (delta < -0.01) act = `BAJA A ${recTxt}`;
    else if (d.grindReason === 'REVISAR PREP' || d.grindReason === 'FLUJO BAJO') act = d.grindReason;
    setTxt('hmiPostDf54Action', act);
    setTxt('hmiPostDf54Sub', `Anterior ${String(Number(d.prevGrind || 2.5).toFixed(1)).replace('.', ',')} · ${d.grindUm > 0 ? '+' : ''}${d.grindUm || 0} um (${d.grindReason || 'OK'})`);
  }

  if (hmiActiveTab === 'home') renderHmiChart();
}

function renderHmiChart() {
  const c = document.getElementById('hmiLiveCanvas');
  if (!c) return;
  const w = Math.max(200, c.clientWidth || 430);
  const h = Math.max(120, c.clientHeight || 260);
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  // Rejilla suave de presión (0 - 12 bar)
  g.strokeStyle = 'rgba(148,163,184,0.12)';
  g.lineWidth = 1;
  g.font = '10px system-ui, sans-serif';
  g.fillStyle = '#64748b';
  for (let b = 3; b <= 12; b += 3) {
    const y = h - (b / 12) * (h - 16) - 8;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
    g.fillText(`${b}b`, 6, y - 3);
  }

  const len = hmiSeries.p.length;
  if (len < 2) {
    g.fillStyle = '#64748b';
    g.font = 'bold 13px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('Listo para extraer · Pulsa ▶ EXTRAER o 🧪 Simular Shot', w / 2, h / 2);
    g.textAlign = 'left';
    return;
  }

  const drawLine = (arr, color, mapY, dashed) => {
    g.save();
    g.strokeStyle = color;
    g.lineWidth = dashed ? 1.5 : 2.5;
    if (dashed) g.setLineDash([5, 4]);
    g.beginPath();
    for (let i = 0; i < len; i++) {
      const x = (i / Math.max(1, len - 1)) * (w - 12) + 6;
      const y = mapY(arr[i]);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.restore();
  };

  drawLine(hmiSeries.pt, 'rgba(125,211,252,0.55)', (v) => h - (Math.max(0, Math.min(12, v)) / 12) * (h - 16) - 8, true);
  drawLine(hmiSeries.p, '#38bdf8', (v) => h - (Math.max(0, Math.min(12, v)) / 12) * (h - 16) - 8, false);
  drawLine(hmiSeries.t, '#f59e0b', (v) => h - (Math.max(0, Math.min(15, v - 85)) / 15) * (h - 16) - 8, false);
  drawLine(hmiSeries.w, '#10b981', (v) => h - (Math.max(0, Math.min(50, v)) / 50) * (h - 16) - 8, false);
}

function renderHmiHistoryList() {
  const box = document.getElementById('hmiHistoryList');
  const cnt = document.getElementById('hmiHistCount');
  if (!box) return;
  box.innerHTML = '';
  const list = Array.isArray(globalHistory) ? globalHistory : [];
  if (cnt) cnt.textContent = `${list.length} registros`;
  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:#64748b; font-size:13px; padding:18px; text-align:center;';
    empty.textContent = 'Aún no hay extracciones guardadas en la memoria de la ESP32.';
    box.appendChild(empty);
    return;
  }
  list.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hmi-tbtn';
    btn.style.cssText = 'justify-content:space-between; padding:10px 12px; min-block-size:52px; inline-size:100%;';
    const left = document.createElement('span');
    const dtShort = typeof formatearFechaHoraShot === 'function' ? formatearFechaHoraShot(item.recordedAt || (item.savedMeta && item.savedMeta.recordedAt), true) : '';
    left.textContent = `#${list.length - idx} · ${item.isSteam ? '💨 Vapor' : '☕ Espresso'} ${Number(item.duration || 0).toFixed(1)}s · ${dtShort || 'Sin fecha'}`;
    const right = document.createElement('span');
    right.style.color = '#38bdf8';
    right.textContent = `Pico ${Number(item.maxP || 0).toFixed(1)}b · ${Number(item.maxT || 0).toFixed(1)}°C`;
    btn.append(left, right);
    btn.addEventListener('click', () => {
      cerrarHmi7Preview();
      verGraficoHistorial(idx);
    });
    box.appendChild(btn);
  });
}
