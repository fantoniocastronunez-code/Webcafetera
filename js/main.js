// Inicialización principal de la aplicación web ESP-RESSO
cargarConfigAguaPourover();
renderHistoryCards();
queryLnaLocalSafe().finally(() => {
  fetchAndRenderHistory(); // Sincroniza con la ESP32 manteniendo las últimas 10 en caché local
  pedirDatos();
  if (typeof pedirDatosBalanzaGranos === 'function') pedirDatosBalanzaGranos();
  if (typeof actualizarPillRedHeader === 'function') actualizarPillRedHeader();
});
