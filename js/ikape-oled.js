let ikapeFailCount = 0;
let ikapeFastFailCount = 0;
let ikapeAutoPaused = false;
let ikapeMixedBlocked = false;
let ikapePollTimer = null;
let ikapePollInFlight = false;

function pedirDatosBalanzaGranos() {
  if (ikapeAutoPaused || ikapePollInFlight) return;
  if (typeof lnaLocalState !== 'undefined' && location.protocol === 'https:' && !lnaUserGestured && (lnaLocalState === 'prompt' || lnaLocalState === 'denied')) {
    ikapeAutoPaused = true;
    if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
    return;
  }
  if (ikapePollTimer) { clearTimeout(ikapePollTimer); ikapePollTimer = null; }
  ikapePollInFlight = true;
  const startedAt = Date.now();
  const seq = ikapePollSeq;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);

  fetch('http://192.168.1.190/status', { signal: controller.signal })
    .then(r => {
      clearTimeout(timeoutId);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(b => {
      ikapePollInFlight = false;
      if (seq !== ikapePollSeq) {
        ikapePollTimer = setTimeout(pedirDatosBalanzaGranos, 250);
        return;
      }
      ikapeFailCount = 0;
      ikapeFastFailCount = 0;
      ikapeAutoPaused = false;
      ikapeMixedBlocked = false;
      const wasOffline = !ikapeOnline;
      ikapeOnline = true;
      window.lastIkapeStatusAt = Date.now();
      if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
      if (wasOffline) {
        if (typeof sincronizarPendientesIkape === 'function') {
          sincronizarPendientesIkape().then((didSync) => {
            if (!didSync) cargarBovedaDesdeIkape(true);
          });
        } else {
          cargarBovedaDesdeIkape(true);
        }
      }

      const dot = document.getElementById('ikapeStatusDot');
      const valEl = document.getElementById('valGranos');
      const batEl = document.getElementById('valIkapeBat');
      const m2mEl = document.getElementById('ikapeM2mBadge');
      const stbEl = document.getElementById('valIkapeStable');
      const flowEl = document.getElementById('valIkapeFlow');
      const hintEl = document.getElementById('ikapeAutoDoseHint');
      const barEl = document.getElementById('ikapeDoseBarFill');

      ikapeBleOnline = (b.ble == 1);
      if (dot) dot.style.color = ikapeBleOnline ? '#2ecc71' : '#e74c3c';
      if (batEl) {
        if (b.ble == 1 && Number(b.bat) > 0) {
          batEl.style.display = 'inline';
          batEl.innerText = `(🔋 ${b.bat}%)`;
          batEl.style.color = Number(b.bat) < 20 ? '#e74c3c' : '#2ecc71';
        } else {
          batEl.style.display = 'none';
        }
      }
      if (m2mEl) m2mEl.style.display = (b.osterLinked == 1) ? 'inline-block' : 'none';
      if (stbEl) stbEl.style.display = (b.ble == 1 && b.stable == 1 && Number(b.pesoGranos) > 0.2) ? 'inline' : 'none';
      if (b.flow !== undefined) {
        ikapeFlowActual = Number(b.flow || 0);
        if (flowEl) flowEl.innerHTML = `${ikapeFlowActual.toFixed(1)} <span style="color:#888; font-weight:normal;">g/s</span>`;
      }

      const pesoVal = Number(b.pesoGranos);
      if (!Number.isNaN(pesoVal)) {
        pesoGranosActual = pesoVal;
        if (valEl) valEl.innerHTML = pesoVal.toFixed(1) + '<span class="unit">g</span>';
      }

      if (b.targetDose !== undefined && Number(b.targetDose) > 0) {
        targetDoseIkape = Number(b.targetDose);
      }
      if (barEl) {
        const pct = Math.min(100, Math.max(0, (pesoGranosActual / Math.max(1, targetDoseIkape)) * 100));
        barEl.style.inlineSize = `${pct}%`;
        const diff = Math.abs(pesoGranosActual - targetDoseIkape);
        barEl.style.backgroundColor = diff <= 0.2 ? '#10b981' : (pesoGranosActual > targetDoseIkape + 0.3 ? '#ef4444' : '#f59e0b');
      }

      if (Date.now() >= lockIkapeSwitchesUntil) {
        const swAw = document.getElementById('swAutoWake');
        const swAd = document.getElementById('swAutoDose');
        if (swAw && b.autoWake !== undefined) swAw.checked = (b.autoWake == 1);
        if (swAd && b.autoDose !== undefined) swAd.checked = (b.autoDose == 1);
      }

      // Sincronización automática de Auto-Dosis bloqueada en la ESP32 IKAPE
      if (b.doseSeq !== undefined) {
        const curSeq = Number(b.doseSeq);
        const lDose = Number(b.lockedDose || 0);
        const doseUnlocked = (typeof lockManualDoseUntil === 'undefined' || Date.now() > lockManualDoseUntil);
        if (lastIkapeDoseSeq !== null && curSeq !== lastIkapeDoseSeq) {
          if (lDose > 0.1) {
            ultimaDosisPesada = lDose;
            dosisRegistrada = true;
            localStorage.setItem('ikape_ultima_dosis', ultimaDosisPesada.toFixed(1));
            localStorage.setItem('ikape_dosis_registrada', '1');
            cargarBovedaDesdeIkape(true);
            mostrarToastIkape(`🤖 Auto-Dosis fijada: ${lDose.toFixed(1)}g ✔ (enviada a Oster)`, '#10b981');
          } else if (doseUnlocked && ultimaDosisPesada > 0) {
            ultimaDosisPesada = 0;
            dosisRegistrada = false;
            localStorage.removeItem('ikape_ultima_dosis');
            localStorage.removeItem('ikape_dosis_registrada');
            if (typeof actualizarVistaDosis === 'function') actualizarVistaDosis();
          }
        } else if (lastIkapeDoseSeq === null && doseUnlocked) {
          if (lDose > 0.1 && ultimaDosisPesada <= 0) {
            ultimaDosisPesada = lDose;
            dosisRegistrada = true;
            localStorage.setItem('ikape_ultima_dosis', ultimaDosisPesada.toFixed(1));
            localStorage.setItem('ikape_dosis_registrada', '1');
          } else if (Number(b.doseState || 0) === 0 && lDose <= 0.05 && ultimaDosisPesada > 0) {
            ultimaDosisPesada = 0;
            dosisRegistrada = false;
            localStorage.removeItem('ikape_ultima_dosis');
            localStorage.removeItem('ikape_dosis_registrada');
            if (typeof actualizarVistaDosis === 'function') actualizarVistaDosis();
          }
        }
        lastIkapeDoseSeq = curSeq;
      }

      if (b.activeBeanId !== undefined) {
        vaultActiveBeanId = Number(b.activeBeanId);
        actualizarResumenGranoActivoDashboard(b.activeBeanName, b.activeBeanRem);
      }

      if (hintEl) {
        if (b.pourover == 1) {
          hintEl.innerText = '🫖 Modo Filtrados activo (Auto-Dosis de espresso pausada)';
          hintEl.style.color = '#38bdf8';
        } else if (b.ble != 1) {
          hintEl.innerText = 'ESP32 IKAPE en línea · Enciende la balanza física para conectar BLE';
          hintEl.style.color = '#f59e0b';
        } else if (b.doseState == 2) {
          hintEl.innerText = `🎯 ¡Estable en ${Number(b.primedDose).toFixed(1)}g! Levanta el vaso hacia el DF54 para fijarla sola`;
          hintEl.style.color = '#10b981';
        } else if (b.doseState == 1) {
          const remD = targetDoseIkape - pesoGranosActual;
          hintEl.innerText = Math.abs(remD) <= 0.15
            ? `✨ ¡Dosis objetivo clavada (${targetDoseIkape.toFixed(1)}g)! Mantén 2s estable`
            : (remD > 0 ? `⚖️ Dosificando hacia ${targetDoseIkape.toFixed(1)}g (faltan ${remD.toFixed(1)}g)` : `⚖️ Pasado por ${Math.abs(remD).toFixed(1)}g sobre ${targetDoseIkape.toFixed(1)}g`);
          hintEl.style.color = '#fbbf24';
        } else if (b.doseState == 3 && Number(b.lockedDose) > 0) {
          hintEl.innerText = `✔ Dosis lista en cafetera: ${Number(b.lockedDose).toFixed(1)}g`;
          hintEl.style.color = '#6ee7b7';
        } else {
          hintEl.innerText = b.autoDose == 1
            ? `🤖 Auto-Dosis lista (meta ${targetDoseIkape.toFixed(1)}g · coloca el vaso y tara)`
            : 'Modo dosis manual activo';
          hintEl.style.color = '#94a3b8';
        }
      }

      actualizarVistaDosis();
      if (typeof currentMainView !== 'undefined' && currentMainView === 'pourover' && typeof actualizarBadgeBalanzaPourover === 'function') {
        actualizarBadgeBalanzaPourover();
      }
      const trainerOpen = Boolean(document.getElementById('poTrainerDialog')?.open);
      const nextIkapeMs = document.hidden
        ? 1800
        : (trainerOpen
          ? 250
          : ((b.pourover == 1 || b.doseState == 1 || b.doseState == 2 || Number(b.pesoGranos) > 0.2) ? 350 : 750));
      ikapePollTimer = setTimeout(pedirDatosBalanzaGranos, nextIkapeMs);
    })
    .catch(() => {
      clearTimeout(timeoutId);
      ikapePollInFlight = false;
      const elapsedMs = Date.now() - startedAt;
      ikapeFailCount = ikapeFailCount + 1;
      if (location.protocol === 'https:' && elapsedMs < 120 && (typeof lnaLocalState === 'undefined' || lnaLocalState !== 'granted')) {
        ikapeFastFailCount = ikapeFastFailCount + 1;
      } else {
        ikapeFastFailCount = 0;
      }
      if ((typeof lnaLocalState !== 'undefined' && lnaLocalState === 'denied') || ikapeFastFailCount >= 3) {
        ikapeMixedBlocked = true;
      }
      if (ikapeFailCount >= 4 || ikapeMixedBlocked) {
        ikapeOnline = false;
        ikapeBleOnline = false;
        const dot = document.getElementById('ikapeStatusDot');
        const hintEl = document.getElementById('ikapeAutoDoseHint');
        if (dot) dot.style.color = '#555';
        if (hintEl) {
          hintEl.innerText = ikapeMixedBlocked
            ? 'Chrome bloqueó HTTP .190 desde HTTPS · Permite acceso a red local / contenido no seguro'
            : 'ESP32 IKAPE (.190) desconectada · Usando caché local';
          hintEl.style.color = ikapeMixedBlocked ? '#f59e0b' : '#64748b';
        }
        actualizarResumenGranoActivoDashboard();
        actualizarVistaDosis();
        if (typeof currentMainView !== 'undefined' && currentMainView === 'pourover' && typeof actualizarBadgeBalanzaPourover === 'function') {
          actualizarBadgeBalanzaPourover();
        }
      }
      if (ikapeMixedBlocked && typeof lnaLocalState !== 'undefined' && lnaLocalState === 'denied') {
        ikapeAutoPaused = true;
        if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
        return;
      }
      if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
      const retryIkapeMs = ikapeMixedBlocked
        ? 10000
        : (ikapeFailCount < 3 ? 2000 : (ikapeFailCount < 6 ? 3500 : 5000));
      ikapePollTimer = setTimeout(pedirDatosBalanzaGranos, retryIkapeMs);
    });
}
actualizarResumenGranoActivoDashboard();

let oledMirrorActive = false;
let oledPollTimer = null;

function despertarOled() {
  fetch('http://192.168.1.189/wakeOled').then(() => {
    mostrarToast('Pantalla OLED Despierta', '#10b981', 2000);
  });
}

function abrirOledModal() {
  if (oledMirrorActive) {
    cerrarOledModal();
    return;
  }
  document.getElementById('oledInlineBox').style.display = 'flex';
  const btn = document.getElementById('btnVerOled');
  if (btn) {
    btn.innerText = '🖥️ Ocultar OLED';
    btn.classList.add('is-active');
  }
  oledMirrorActive = true;
  actualizarEspejoOled();
}

function cerrarOledModal() {
  oledMirrorActive = false;
  if (oledPollTimer) clearTimeout(oledPollTimer);
  document.getElementById('oledInlineBox').style.display = 'none';
  const btn = document.getElementById('btnVerOled');
  if (btn) {
    btn.innerText = '🖥️ OLED';
    btn.classList.remove('is-active');
  }
}

function descargarCapturaOled() {
  const c = document.getElementById('oledMirrorCanvas');
  const link = document.createElement('a');
  link.download = 'OLED_Oster7200_' + Date.now() + '.png';
  link.href = c.toDataURL('image/png');
  link.click();
}

function actualizarEspejoOled() {
  if (!oledMirrorActive) return;
  fetch('http://192.168.1.189/oled').then(r => r.text()).then(hex => {
    if (!oledMirrorActive) return;
    if (hex.length >= 2048) {
      const oCanvas = document.getElementById('oledMirrorCanvas');
      const oCtx = oCanvas.getContext('2d');
      const scale = 4; // 128x64 -> 512x256
      oCtx.fillStyle = '#000000';
      oCtx.fillRect(0, 0, 512, 256);
      oCtx.fillStyle = '#e0f7fa';

      for (let page = 0; page < 8; page++) {
        for (let x = 0; x < 128; x++) {
          const byteIdx = page * 128 + x;
          const byteVal = parseInt(hex.substr(byteIdx * 2, 2), 16);
          if (byteVal === 0) continue;
          for (let bit = 0; bit < 8; bit++) {
            if ((byteVal & (1 << bit)) !== 0) {
              oCtx.fillRect(x * scale, (page * 8 + bit) * scale, scale, scale);
            }
          }
        }
      }
    }
    oledPollTimer = setTimeout(actualizarEspejoOled, 150);
  }).catch(() => {
    if (oledMirrorActive) oledPollTimer = setTimeout(actualizarEspejoOled, 400);
  });
}
