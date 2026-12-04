# Capa de transparencia · TG14 · Grupo C

Trabajo Grupal del Tema 14 de Minería de Datos (FISI-UNMSM, 2026-II). Explica los modelos de **clasificación**, **regresión** y
**optimización** del portafolio del Grupo C, monitorea su deriva y su desempeño, y deja una auditoría reproducible.
Nada de esto es asesoría de inversión: explicar un modelo no demuestra que acierte.

| Carpeta o archivo | Qué es |
|---|---|
| `py/` | Misiones m1 a m4 modificadas por el grupo (cambios marcados con `[TG14 Grupo C]`), el validador, los 4 CSV del curso y el respaldo de BAP |
| `py/salidas/` | Una salida `.txt` con fecha por ejecución, más el control con los scripts originales del docente |
| `data/` | Lo que lee el sitio: `investing_ai_transparencia.json` (contrato 1.0), `historial_predicciones.json`, `semaforo.json`, registros JSONL |
| `CRITERIOS_ACEPTACION.md` | Criterios escritos antes de programar |
| `requirements.txt` | Versiones de la referencia (Python 3.10) |

Páginas del sitio: `explicabilidad.html` (capa O) e `historial.html` (función M). En `backtesting.html` se agregó la exportación CSV (función K).

## Cómo correrlo en local

```bash
python -m venv .venv && . .venv/bin/activate        # en Windows: .venv\Scripts\activate
pip install -r transparencia/requirements.txt
cd transparencia/py
python m1_explicar_clasificacion.py BVN,FSM,SCCO,BHP,B,AAPL,JPM,XOM,KO,PFE,BAP
python m2_explicar_regresion.py BVN,AAPL,KO
python m3_explicar_optimizacion.py BVN,FSM,SCCO,BHP,B,AAPL,JPM,XOM,KO,PFE,BAP
python m4_monitoreo_y_publicacion.py BVN,SCCO,AAPL
python validar_contrato_transparencia.py investing_ai_transparencia.json
```

En GitHub esto lo hace el flujo `.github/workflows/publicar-transparencia.yml` en cada push a `main`: regenera las cuatro misiones,
valida el contrato y publica en GitHub Pages solo si el validador aprueba. Si un activo del semáforo pasa a ROJO, lo marca como error
en el resumen de la ejecución.

Portafolio: BVN, FSM, SCCO, BHP, B, AAPL, JPM, XOM, KO, PFE y BAP. Datos: precios ajustados de Yahoo Finance hasta el cierre del
19-nov-2026 (fotos del curso), usados con fines educativos. Semilla 2026.
