# TG15 · Grupo C · Minería de textos, clustering de carteras y modelos del curso

Proyecto final de Minería de Datos (FISI-UNMSM, 2026-II, Tema 15). Continúa este mismo sistema Investing AI (TG13 y TG14),
actualizado a la línea base v2 del docente. No es asesoría de inversión.

| Carpeta | Contenido |
|---|---|
| `py/` | Scripts de Python de las cuatro misiones (los cambios del grupo están marcados con `[TG15 Grupo C]`) y `salidas/` con un `.txt` fechado por ejecución |
| `data/` | Contratos que lee el sitio: `11_noticias_calidad.json`, `12_senal_texto.json`, `13_clustering_carteras.json`, `14_recomendacion_cuatro_senales.json`, `15_modelos_curso.json` y el historial diario de la señal |
| `requirements.txt` | Versiones fijas para el flujo diario |

## Qué hace cada script

| Script | Misión | Salida |
|---|---|---|
| `m1_recolectar_noticias.py` | M1: 8 fuentes del docente + **SEC EDGAR** (fuente nueva, dominio público, API oficial `data.sec.gov`) | CSV crudo, CSV deduplicado por título y metadatos con robots.txt |
| `m1_ampliar_stocktwits.py` | M1: mensajes con etiqueta Bullish/Bearish del autor | CSV de mensajes |
| `m1_calidad_noticias.py` | M1: título exacto frente a casi duplicados (coseno > 0,9, TF-IDF sin `min_df`), tabla por activo, «baja confianza» con menos de 20 documentos | `11_noticias_calidad.json` |
| `m2_sentimiento_motores.py` | M2: VADER, Loughran-McDonald, FinBERT, Qwen2.5-0.5B y **DistilRoBERTa financiero** (motor 5) | resumen de motores |
| `m2_senal_texto.py` | M2: señal de texto con división cronológica, AUC con IC 95 %, sin palabras del activo, K = 3/10/30, días de historial | `12_senal_texto.json` e historial |
| `m3_integrar_y_desplegar.py` | M3: regla de cuatro señales, permutación con 2 000 barajadas, modelos de los Temas 9 a 15 con su referencia ingenua | `14_…json`, `15_…json` |
| `m4_clustering_carteras.py` | M4: referencia de Python para el módulo de clustering (5 carteras, cortes 0,3/0,5/0,7) | `13_clustering_carteras.json` |
| `validar_contratos_tg15.py` | Valida 11 a 15; si falla, el flujo no publica | APROBADO o RECHAZADO |

## Cómo ejecutarlo

Las Misiones 1 y 2 necesitan internet (noticias) y, para los motores, Hugging Face: se corren en Colab con
`TG15_GrupoC_M1_M2_Colab.ipynb` (GPU T4). Las Misiones 3 y 4 corren en cualquier equipo, desde la raíz del repositorio:

```bash
pip install -r tg15/requirements.txt
python tg15/py/m3_integrar_y_desplegar.py
python tg15/py/m4_clustering_carteras.py
python tg15/py/validar_contratos_tg15.py
node --test tests/unit/tg15.test.mjs
```

El flujo `.github/workflows/actualizar-texto.yml` repite todo cada día hábil (23:40 UTC), valida y solo entonces hace commit de
`tg15/data/`; cada ejecución agrega un día al historial para la validación prospectiva. La correlación y las carteras se leen de
`data_real/`, que escribe el pipeline del sistema (no se edita a mano). Semilla 2026.

Código del módulo de clustering en JavaScript tomado del laboratorio 14 del Prof. Ernesto D. Cancho-Rodríguez
(`mineria-textos-bursatil-dm-lab14`, CC BY 4.0). Los textos de noticias y mensajes son de terceros y se usan con fines educativos.
