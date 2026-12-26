---
name: pourover-recetas
description: >-
  Genera recetas personalizadas de café filtrado / Pour-Over en formato JSON
  (`esp-resso-pourover-recipe/v1`) listas para subir a la web ESP-RESSO,
  adaptadas al equipamiento real del usuario y a su cuaderno histórico de
  filtrados (importado desde NotebookLM). Úsala cuando el usuario envíe un café
  con sus datos (origen, variedad, altura, proceso, tueste, notas, fecha de
  tueste) o pida diseñar una preparación Pour-Over, V60, Hario Suiren, Hario
  Drip Decanter, Origami, Hario Switch, Timemore B75 o AeroPress Go.
---

# Generador de Recetas Pour-Over para ESP-RESSO

## Archivos de referencia (leer antes de diseñar la receta)
1. Inventario de equipamiento y escalas de molinillos: [equipamiento.md](./references/equipamiento.md)
2. Cuaderno histórico de preparaciones de filtrados (NotebookLM): [cuaderno-filtrados.md](./references/cuaderno-filtrados.md)
3. Esquema JSON oficial: [schema-receta.json](./references/schema-receta.json)

## Procedimiento paso a paso

1. **Leer referencias:** lee [equipamiento.md](./references/equipamiento.md) y [cuaderno-filtrados.md](./references/cuaderno-filtrados.md) para respetar las preferencias, recetas favoritas y calibraciones exactas del usuario.
2. **Analizar el café recibido:** considera todos los datos entregados (nombre, tostador, origen, variedad, altura, proceso, nivel de tueste, fecha de tueste / días post-tueste, notas de cata, dosis preferida o modalidad caliente vs hielo/Flash Brew).
   - Si falta algún dato crítico (por ejemplo método deseado o si lo quiere caliente/hielo), elige la opción más sensata según el cuaderno y el perfil del grano (y explícitalo en `method.rationale`).
3. **Diseñar la receta completa:**
   - Elige `method.baseMethod` válido dentro de `POUROVER_RECIPES` (`v60`, `v60_hoff`, `v60_46`, `origami`, `ori_wave`, `ori_clar`, `sw_god`, `sw_imm`, `sw_hyb`, `sw_cc`, `b75_fast`, `b75_4p`, `b75_mel`, `aeropress`, `ap_hoff`, `ap_inv`, `ap_ice` o `custom`). En `method.dripper` puedes especificar el equipo real exacto (incluyendo **Hario Suiren**, **Hario Drip Decanter**, **AeroPress Go** o **Chemex** para Cold Brew).
   - Define `brew`: `doseG`, `totalWaterG`, `ratio`, `iced`, `icePct`, `iceWaterG`, `pourWaterG`, `tempC`, `targetTimeSec`, `flowRangeGs` (`[min, max]` en g/s).
   - Define `water`: perfil RO compatible (`clarity`, `floral`, `balanced`, `custom`) con `khPpm` y `ghPpm` exactos para la calculadora de gotarios.
   - Define `grinders`: incluye `recommended`, `texture` y los 4 molinillos (`df54`, `m40`, `r3`, `whirly`) en sus escalas nativas exactas según [equipamiento.md](./references/equipamiento.md) y priorizando diales empíricos de [cuaderno-filtrados.md](./references/cuaderno-filtrados.md) cuando coincida el grano/método. No olvides que `value` es un número entero en la escala nativa (DF54 `0–90`, M40 RedClix clicks totales, R3 clicks totales, Whirly clicks totales donde `3 cl = 0.1`).
   - Define `prepChecklist`: lista clara de pasos previos (enjuague de filtro, agua RO + gotas, temperatura, RDT si usa DF54, **WDT Ikape** en seco cuando aporte uniformidad, tara, hielo si aplica).
   - Define `stages`: etapas consecutivas con `startSec`, `pourEndSec`, `endSec`, `pourG`, `targetW` (acumulado monotónico no decreciente), `tempC` (si varía por etapa, p. ej. Switch Kasuya 90°C→70°C), `flowGs`, `valve` (`open`/`closed` si es Switch), `technique` y `tip`. Indica cuándo usar **Rain Pour (Ober Coffee Splitter MHW-3BOMBER, `5–20 mm`)** en vertidos finales si conviene proteger la cama y reducir turbulencia.
   - Define `dialIn`: `ifSour`, `ifBitter`, `ifSlowDrawdown`, `ifFastDrawdown`.
4. **Guardar el archivo JSON:**
   - Escribe el archivo en `recetas-pourover/<slug-cafe-metodo>.json` (en minúsculas, sin tildes ni espacios, p. ej. `recetas-pourover/etiopia-gedeb-v60.json`).
5. **Validar el archivo con el validador real de la web:**
   Ejecuta en PowerShell:
   ```powershell
   node -e "const fs=require('fs'); const m=require('./js/pourover-recipe-import.js'); const raw=fs.readFileSync('recetas-pourover/<archivo>.json','utf8'); const r=m.validarYNormalizarRecetaPourover(raw); console.log(JSON.stringify(r,null,2)); if(!r.ok) process.exit(1);"
   ```
   Si falla, corrige el JSON hasta que `ok: true`.
6. **Responder al usuario:**
   - Resume brevemente el método elegido, dosis/agua/ratio, temperatura, agua RO (KH/GH), ajuste recomendado en su molinillo principal (y los 4 en una línea) y tiempo objetivo.
   - Entrega el enlace clicable `file://` al `.json` generado para que pueda subirlo directo a la pestaña Pour-Over de ESP-RESSO.
