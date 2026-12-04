// Inicialización principal de la aplicación web ESP-RESSO
cargarConfigAguaPourover();
renderHistoryCards();
queryLnaLocalSafe().finally(() => {
  pedirDatos();
  if (typeof pedirDatosBalanzaGranos === 'function') pedirDatosBalanzaGranos();
  if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
});

function reanudarSondeoAlVolver() {
  if (document.hidden) return;
  if (typeof lnaLocalState !== 'undefined' && location.protocol === 'https:' && !lnaUserGestured && (lnaLocalState === 'prompt' || lnaLocalState === 'denied')) {
    return;
  }
  if (typeof espPollTimer !== 'undefined' && espPollTimer) { clearTimeout(espPollTimer); espPollTimer = null; }
  if (typeof espAutoPaused !== 'undefined') espAutoPaused = false;
  if (typeof espPollInFlight !== 'undefined' && !espPollInFlight && typeof pedirDatos === 'function') {
    pedirDatos();
  }
  if (typeof ikapePollTimer !== 'undefined' && ikapePollTimer) { clearTimeout(ikapePollTimer); ikapePollTimer = null; }
  if (typeof ikapeAutoPaused !== 'undefined') ikapeAutoPaused = false;
  if (typeof ikapePollInFlight !== 'undefined' && !ikapePollInFlight && typeof pedirDatosBalanzaGranos === 'function') {
    pedirDatosBalanzaGranos();
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) reanudarSondeoAlVolver();
});
window.addEventListener('online', reanudarSondeoAlVolver);
