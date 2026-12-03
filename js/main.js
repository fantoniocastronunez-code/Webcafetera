// Inicialización principal de la aplicación web ESP-RESSO
cargarConfigAguaPourover();
renderHistoryCards();
fetchAndRenderHistory(); // Sincroniza con la ESP32 manteniendo las últimas 10 en caché local
pedirDatos();
