# -*- coding: utf-8 -*-
"""[TG15 Grupo C] Misión 4 · Clustering de carteras: referencia en Python y contrato 13_clustering_carteras.json.

Carteras que el sistema ya genera: Conservador, Moderado y Agresivo (08) y Markowitz de máximo Sharpe (07).
(a) Quinta cartera: pesos iguales sobre los 26 activos.
Método (Guía 5): distancia sqrt(0,5(1-rho)) de 04, enlace promedio (SciPy), corte por distancia 0,3 / 0,5 / 0,7.
Métricas: grupos, ENC, peso del mayor grupo, (b) peso de los 2 mayores grupos, razón de diversificación, correlación
media ponderada, cofenética y silueta. La página clustering_carteras.html calcula lo mismo en JavaScript y se compara con
estas cifras (prueba en tests/unit/tg15.clustering.test.mjs).
Uso (desde la raíz del repositorio): python tg15/py/m4_clustering_carteras.py [carpeta_datos]"""
import json, sys
from datetime import datetime, timezone
from pathlib import Path
import numpy as np, pandas as pd, scipy, sklearn
from scipy.cluster.hierarchy import linkage, fcluster, cophenet
from scipy.spatial.distance import squareform
from sklearn.metrics import silhouette_score

RAIZ = Path(__file__).resolve().parents[2]
DATOS = RAIZ / (sys.argv[1] if len(sys.argv) > 1 else "data_real")
leer = lambda n: json.load(open(DATOS / n, encoding="utf-8"))
c04, c07, c08, meta = leer("04_matriz_correlacion_covarianza.json"), leer("07_optimizador_markowitz_nsga.json"), leer("08_portafolios_3_niveles_riesgo.json"), leer("meta.json")
tick = c04["tickers"]
R = pd.DataFrame(c04["correlacion"], index=tick, columns=tick)
COV = pd.DataFrame(c04["covarianza_anual"], index=tick, columns=tick)
CORTES = [0.3, 0.5, 0.7]

carteras = {}
for nv in c08["niveles"]:
    carteras[nv["nivel"]] = {a["ticker"]: a["peso_pct"] / 100 for a in nv["detalle_activos"]}
mk = max(c07["markowitz_elegibles"], key=lambda x: x["sharpe"])
carteras["Markowitz (máx. Sharpe)"] = {k: v for k, v in mk["pesos"].items() if v > 1e-6}
carteras["Pesos iguales (26)"] = {t: 1 / len(tick) for t in tick}  # (a) quinta cartera
for k in carteras:
    s = sum(carteras[k].values()); carteras[k] = {t: w / s for t, w in carteras[k].items() if w > 1e-9}


def reporte(w, corte):
    t = list(w); wv = np.array([w[x] for x in t])
    rho = R.loc[t, t].values; D = np.sqrt(np.clip(0.5 * (1 - rho), 0, None)); np.fill_diagonal(D, 0)
    Z = linkage(squareform(D, checks=False), method="average")
    et = fcluster(Z, corte, criterion="distance"); k = len(set(et))
    pg = pd.Series(wv).groupby(et).sum().sort_values(ascending=False)
    S = COV.loc[t, t].values; sig = np.sqrt(np.diag(S)); sp = float(np.sqrt(wv @ S @ wv))
    W2 = np.outer(wv, wv); np.fill_diagonal(W2, 0)
    grupos = {}
    for x, g in zip(t, et): grupos.setdefault(int(g), []).append(x)
    return {"activos": len(t), "grupos": k, "ENC": float(1 / (pg ** 2).sum()), "peso_mayor_grupo": float(pg.iloc[0]),
            "peso_dos_mayores": float(pg.iloc[:2].sum()), "DR": float(wv @ sig / sp),
            "corr_media_pond": float((W2 * rho).sum() / W2.sum()), "cofenetica": float(cophenet(Z, squareform(D, checks=False))[0]) if len(t) > 2 else None,
            "silueta": float(silhouette_score(D, et, metric="precomputed")) if 1 < k < len(t) else None,
            "volatilidad_anual_pct": sp * 100, "grupos_detalle": sorted(grupos.values(), key=len, reverse=True)}


def redondear(m):
    return {k: (round(v, 6) if isinstance(v, float) else v) for k, v in m.items()}


resultado = {n: {str(c): redondear(reporte(w, c)) for c in CORTES} for n, w in carteras.items()}
nombres = list(carteras)
solapes = []
for i in range(len(nombres)):
    for j in range(i + 1, len(nombres)):
        a, b = carteras[nombres[i]], carteras[nombres[j]]
        comun = set(a) & set(b)
        solapes.append({"a": nombres[i], "b": nombres[j], "activos_comunes": len(comun), "activos_a": len(a), "activos_b": len(b),
                        "peso_comun": round(sum(min(a[t], b[t]) for t in comun), 4)})
casi_iguales = max(solapes, key=lambda x: x["peso_comun"])
sistema = nombres[:4]
mas_conc = min(sistema, key=lambda n: resultado[n]["0.5"]["ENC"])
ahora = datetime.now(timezone.utc)
contrato = {
    "version": "1.0", "fecha_datos_sistema": meta.get("fecha_corte"), "fecha_carteras": c08.get("fecha"), "generado_utc": ahora.isoformat(timespec="seconds"),
    "metodo": "Distancia sqrt(0,5(1-rho)) de 04_matriz_correlacion_covarianza.json, enlace promedio (UPGMA), corte por distancia.",
    "cortes": CORTES, "corte_por_defecto": 0.5,
    "umbrales": {"ENC": "≥ 3 buena; 2 a 3 moderada; < 2 concentrada", "peso_mayor_grupo": "> 0,5 un bloque domina",
                 "peso_dos_mayores": "> 0,8 dos bloques concentran casi todo", "DR": "≥ 1,5 la mezcla reduce bien el riesgo",
                 "corr_media_pond": "< 0,3 baja; 0,3 a 0,6 media; ≥ 0,6 alta", "cofenetica": "> 0,7 el árbol es fiel a las distancias",
                 "silueta": "> 0,25 grupos con estructura; 0,1 a 0,25 poco separados; ≤ 0,1 forzados"},
    "carteras": {n: {"pesos": {t: round(w, 6) for t, w in carteras[n].items()}, "origen": "08" if n in ("Conservador", "Moderado", "Agresivo") else ("07" if n.startswith("Markowitz") else "grupo")}
                 for n in carteras},
    "metricas": resultado,
    "comparacion": {"mas_concentrada_corte_0_5": mas_conc, "casi_iguales": casi_iguales, "solapes": solapes},
    "advertencia": "Describe la diversificación según la correlación histórica; no certifica una cartera. No es asesoría de inversión.",
    "entorno": {"python": sys.version.split()[0], "scipy": scipy.__version__, "scikit_learn": sklearn.__version__, "semilla": 2026},
}
salida = RAIZ / "tg15" / "data" / "13_clustering_carteras.json"
json.dump(contrato, open(salida, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
filas = []
for n in carteras:
    for c in CORTES:
        m = resultado[n][str(c)]
        filas.append({"cartera": n, "corte": c, "activos": m["activos"], "grupos": m["grupos"], "ENC": m["ENC"], "mayor": m["peso_mayor_grupo"],
                      "dos_mayores": m["peso_dos_mayores"], "DR": m["DR"], "corr": m["corr_media_pond"], "cofen": m["cofenetica"], "silueta": m["silueta"]})
txt = "\n".join([f"TG15 Grupo C · Misión 4 · clustering de carteras · ejecutado {ahora:%Y-%m-%d %H:%M} UTC · datos al {meta.get('fecha_corte')}",
                 pd.DataFrame(filas).round(3).to_string(index=False),
                 f"Más concentrada (ENC, corte 0,5, carteras del sistema): {mas_conc}",
                 f"Más parecidas: {casi_iguales}"])
print(txt)
(RAIZ / "tg15" / "py" / "salidas").mkdir(exist_ok=True)
open(RAIZ / "tg15" / "py" / "salidas" / f"m4_salida_{ahora:%Y-%m-%d}.txt", "w", encoding="utf-8").write(txt)
