# Equipamiento de Filtrados / Pour-Over del Usuario

Inventario extraído directamente del código de la estación Pour-Over en `ESP-RESSO` (`js/pourover.js` y `js/pourover-grinders.js`).

## 1. Métodos / Drippers y claves `baseMethod`

| Familia | Clave `baseMethod` | Receta integrada | Ratio default |
|---|---|---|---|
| **Hario V60** | `v60` | V60 Clásico 4 Etapas | 1:16.0 |
| **Hario V60** | `v60_hoff` | V60 Hoffmann 1 Taza (5 pulsos) | 1:16.7 |
| **Hario V60** | `v60_46` | V60 Tetsu Kasuya 4:6 | 1:15.0 |
| **Hario Suiren** *(real del usuario)* | `ori_clar` / `v60` | Costillas abiertas, flujo ultrarrápido (lavados/claros de altura y 2 tazas/30g; permite afinar 1–2 clics vs V60 clásico) | 1:16.0 |
| **Hario Drip Decanter** *(real del usuario)* | `v60` | Geometría V60 02; práctico para lotes de 25–40 g (500–600 ml) | 1:15.0–1:16.0 |
| **Origami Dripper** | `origami` | Origami Pulsos Dulces (5 pulsos) | 1:15.5 |
| **Origami Dripper** | `ori_wave` | Origami Filtro Wave 3 Vertidos | 1:16.0 |
| **Origami Dripper** | `ori_clar` | Origami Alta Claridad (cono rápido) | 1:16.5 |
| **Hario Switch** | `sw_god` | Switch Receta Dios / Kasuya (90°C→70°C) | 1:15.0 |
| **Hario Switch** | `sw_imm` | Switch Inmersión Total | 1:15.0 |
| **Hario Switch** | `sw_hyb` | Switch Híbrido 50/50 | 1:16.0 |
| **Hario Switch** | `sw_cc` | Switch Coffee Chronicler | 1:16.0 |
| **Timemore B75** | `b75_fast` | B75 Rápido Dulzor & Balance | 1:15.5 |
| **Timemore B75** | `b75_4p` | B75 4 Pulsos Claridad | 1:16.0 |
| **Timemore B75** | `b75_mel` | B75 2 Vertidos Alta Dulzura | 1:15.0 |
| **AeroPress Go** *(se retiró la Clásica)* | `aeropress` | AeroPress Inmersión Clásica | 1:13.0 |
| **AeroPress Go** | `ap_hoff` | AeroPress Hoffmann Estándar | 1:18.0 |
| **AeroPress Go** | `ap_inv` | AeroPress Invertido Concentrado | 1:10.0 |
| **AeroPress Go** | `ap_ice` | AeroPress Iced / Flash Brew | 1:14.0 |
| **Chemex** *(filtrado Cold Brew)* | `custom` | Cold Brew filtrado en frío con filtro grueso enjuagado | 1:8.0 |
| **Otro** | `custom` | Libre / Personalizado | libre |

### Notas comparativas reales (del cuaderno del usuario)
- **Hario Switch:** el método más consistente y versátil del arsenal (percolación inicial + inmersión).
- **Hario Suiren:** costillas abiertas → flujo ultrarrápido que evita compactación y sobreextracción en 30 g y lavados/claros de altura; permite afinar 1–2 clics respecto a V60 tradicional.
- **Origami Dripper:** paredes sólidas que retienen calor y moderan el flujo vs Suiren → acidez menos incisiva y cuerpo más redondo.
- **Timemore B75:** ideal para extracciones limpias y dulces en 1 taza, pero al límite de capacidad con `30 g`.
- **AeroPress Go:** capacidad compacta; para 2 tazas usar bypass (ej. `30 g` / `150 g` extracción + `300 g` bypass = `450 g`).

## 2. Molinillos disponibles y escalas nativas

**Importante:** En el JSON de receta (`grinders.<id>.value` y `range`), usar siempre la **escala numérica nativa entera** indicada abajo. La web formatea automáticamente vueltas, marcas y equivalencias.

### `df54` — Turin DF54
- **Muelas:** Planas 54 mm.
- **Resolución:** ~8–11 µm/pt (~4 µm en 30–50).
- **Cero:** `0` = roce suave de muelas (chirp).
- **Escala nativa en JSON:** `10–90` (dial físico `0–90`; `58` equivale a `5,8`).

### `m40` — Mischief M40 (RedClix)
- **Muelas:** Cónicas heptagonales · Eje RedClix.
- **Resolución:** 15 µm/click (24 clicks/vuelta; 2× eje estándar).
- **Cero:** `0` = cierre horario total sin forzar.
- **Escala nativa en JSON:** `12–90` clicks totales desde 0 (ej. `48` = `2v+0`).

### `r3` — MHW-3BOMBER Blade R3
- **Muelas:** Cónicas 48 mm 7-core.
- **Resolución:** ~16 µm/click (60 clicks/vuelta; dial 0–12).
- **Cero:** `0` = cierre total sin forzar.
- **Escala nativa en JSON:** `30–170` clicks totales desde 0 (ej. `95` = `1v + 35 · marca #7`).

### `whirly` — Timemore Whirly 01S
- **Muelas:** Cónicas S2C-042-EI.
- **Resolución:** 25 µm/click (30 clicks/vuelta; `3 clicks = 0.1` en dial).
- **Cero:** `0` = tope fino horario.
- **Escala nativa en JSON:** `18–84` clicks totales desde 0 (ej. `45` = `1.5`, `48` = `1.6`, `51` = `1.7`).

### Rangos base de referencia (tueste medio, caliente)
| Método | DF54 | M40 RedClix | Blade R3 | Whirly 01S |
|---|---|---|---|---|
| `v60` | 54–64 (58) | 44–52 (48) | 90–110 (100) | 45–54 (48) |
| `v60_hoff` | 50–60 (55) | 42–50 (46) | 85–105 (95) | 42–51 (45) |
| `v60_46` | 68–78 (73) | 56–66 (60) | 115–135 (125) | 54–63 (57) |
| `origami` | 58–68 (63) | 46–54 (50) | 95–115 (105) | 48–57 (51) |
| `ori_wave` | 60–71 (65) | 48–56 (52) | 98–118 (108) | 48–57 (51) |
| `ori_clar` | 50–61 (55) | 42–50 (46) | 85–105 (95) | 42–51 (45) |
| `sw_god` | 54–64 (58) | 44–52 (48) | 90–110 (100) | 45–54 (48) |
| `sw_imm` | 60–72 (66) | 48–58 (53) | 100–120 (110) | 48–60 (54) |
| `sw_hyb` | 54–65 (59) | 44–52 (48) | 90–110 (100) | 45–54 (48) |
| `sw_cc` | 58–69 (63) | 48–56 (52) | 98–118 (108) | 48–57 (51) |
| `b75_fast` | 50–61 (55) | 42–50 (46) | 85–105 (95) | 42–51 (45) |
| `b75_4p` | 48–58 (53) | 40–48 (44) | 80–100 (90) | 42–48 (45) |
| `b75_mel` | 49–59 (54) | 41–49 (45) | 82–102 (92) | 42–48 (45) |
| `aeropress` | 46–57 (51) | 40–48 (44) | 75–95 (85) | 36–45 (39) |
| `ap_hoff` | 42–53 (47) | 36–44 (40) | 70–86 (78) | 33–42 (36) |
| `ap_inv` | 36–47 (41) | 30–38 (34) | 55–70 (62) | 27–36 (30) |
| `ap_ice` | 38–49 (43) | 34–42 (38) | 65–80 (72) | 30–39 (33) |

**Reglas de ajuste en la web (solo se aplican cuando NO vienen valores en JSON):**
- Tueste claro: `−6%` más fino.
- Tueste oscuro: `+8%` más grueso.
- Hielo / Flash Brew: `−16%` más fino (salvo `ap_ice`).
- **Ojo:** cuando generes un JSON, ya debes calcular el valor final ajustado por tueste/proceso/modalidad hielo, porque la web NO vuelve a aplicar esos factores sobre los valores del JSON.

### Notas de calibración práctica y perfil en taza (del cuaderno)
- **Turin DF54:** aplicar **siempre RDT** (1–2 gotas/spray). Muelas planas → máxima claridad, separación de notas, acidez brillante y final limpio ("microscopio").
- **Mischief M40 Red Clix:** muelas cónicas → más textura, cuerpo, dulzor y acidez redonda.
- **Prioridad de referencias:** los rangos base de la tabla de arriba vienen del código de la web (`js/pourover-grinders.js`), pero en [cuaderno-filtrados.md](./cuaderno-filtrados.md) hay **diales empíricos reales** registrados por el usuario que difieren en algunos casos (por ejemplo, DF54 `68–82` en Suiren/Switch/Origami y Blade R3 `55–90` en distintas preparaciones). Cuando coincida el grano, proceso o método, **prioriza siempre los valores empíricos de `cuaderno-filtrados.md`** y explica brevemente si se elige una referencia sobre la otra.

## 3. Agua (Ósmosis Inversa + Gotarios)
- Base: Agua de **Ósmosis Inversa (RO)** (0 calcio / 0 sarro).
- **Gotario A (KH):** `2.5g NaHCO3 / 50g` (50 mg/g; factor CaCO3 eq `0.5956`).
- **Gotario B (GH):** `5.0g MgSO4·7H2O / 50g` (100 mg/g; factor CaCO3 eq `0.4061`).
- Gotero estándar: `0.05 g/gota` (ajustable en la web).
- Perfiles preconfigurados:
  - `clarity`: **39 KH / 69 GH** (~108 TDS) — Filtrados Alta Claridad RO.
  - `floral`: **30 KH / 55 GH** (~85 TDS) — Filtrados Ligera / Floral RO.
  - `balanced`: **40 KH / 80 GH** (~120 TDS) — Filtrados Balance / Dulzor RO.
  - `espresso`: **45 KH / 65 GH** (~110 TDS) — Espresso RO Cero Sarro.
  - `custom`: cualquier `khPpm` / `ghPpm` personalizado.

## 4. Accesorios, filtros y balanzas reales
- **Rain Pour (Ober Coffee Splitter) MHW-3BOMBER:** usar a `5–20 mm` de altura en vertidos finales para proteger la cama estructurada, reducir turbulencia y preservar claridad (retirar para el drawdown si corresponde).
- **WDT Ikape:** útil en seco hasta el fondo para homogeneizar la cama antes del bloom en recetas de alta precisión (ej. Gesha & Tabi, Pacamara en Switch).
- **Filtros de papel filtrados:** cónico blanco oxigenado (Hario V60 02 / Cafec Abaca, enjuagar abundantemente, prioriza claridad) vs Kalita Wave fondo plano (en Origami, mayor cuerpo y dulzor).
- **Balanza Ikape K2 Pro** (`192.168.1.190`): motor autónomo a 1 Hz con auto-inicio por vertido y guardado de historial.
- **Gramera de precisión / joyería:** usada para calibrar peso real por gota de los gotarios A y B.
- **Timemore BLE** (`192.168.1.189` / Web Bluetooth directo).
- **Web Bluetooth directo:** compatible con IKAPE y Timemore desde Chrome/Edge.
- **Entrenador de Vertidos:** usa `brew.flowRangeGs` (`[min, max]` en g/s) para fijar la zona objetivo.
