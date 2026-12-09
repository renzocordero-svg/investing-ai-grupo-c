# -*- coding: utf-8 -*-
"""[TG15 Grupo C] Misión 3 · Señal de texto en la recomendación y modelos del curso (Temas 9 a 15) para el sitio.

Parte A (regla de cuatro señales, Guía 5 §15.2.4):
  señales 1 a 3 del sistema: consenso de los 18 clasificadores (05), regresión a 30 sesiones (06) y tendencia de 1 mes (10);
  señal 4: texto, SUBE si prob_texto >= mediana del universo (12_senal_texto.json).
  SUBE con 3 o más votos, BAJA con 1 o menos; con 2 votos desempatan los clasificadores. Fuerza = señales que apoyan.
  Prueba de permutación: 2 000 barajadas de la señal de texto entre activos (semilla 2026).
Parte B (modelos del curso con su referencia ingenua):
  T9  clustering jerárquico (enlace promedio, distancia sqrt(0,5(1-rho))) y K-medias de los 26 activos vs agrupación por sector;
  T10 serie de tiempo ARIMA(1,1,1) del log-precio con banda p10-p90 a 30 sesiones vs persistencia (último valor);
  T11 red de correlación (|rho| >= 0,6, retornos diarios de 252 sesiones) con centralidad vs red aleatoria de igual densidad;
  T12 y T13 resumen de los 18 regresores y 18 clasificadores del pipeline vs persistencia y tasa base;
  T14 semáforo de monitoreo del TG14; T15 resumen de la señal de texto vs la mediana (0,5).
Entradas: data_real/ (lo escribe el pipeline del sistema) y tg15/data/12_senal_texto.json.
Salidas: tg15/data/14_recomendacion_cuatro_senales.json, tg15/data/15_modelos_curso.json y un .txt con fecha.
Uso (desde la raíz del repositorio): python tg15/py/m3_integrar_y_desplegar.py [carpeta_datos]"""
import json, sys, warnings
from datetime import datetime, timezone
from pathlib import Path
import numpy as np, pandas as pd
import scipy, sklearn, networkx as nx, statsmodels
from scipy.cluster.hierarchy import linkage, fcluster, cophenet, dendrogram
from scipy.spatial.distance import squareform
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score, adjusted_rand_score
from sklearn.preprocessing import StandardScaler
from statsmodels.tsa.arima.model import ARIMA

warnings.filterwarnings("ignore")
SEMILLA = 2026
RAIZ = Path(__file__).resolve().parents[2]
DATOS = RAIZ / (sys.argv[1] if len(sys.argv) > 1 else "data_real")
SALIDA = RAIZ / "tg15" / "data"
GRUPO_C = ["BVN", "FSM", "SCCO", "BHP", "B", "AAPL"]
leer = lambda n: json.load(open(DATOS / n, encoding="utf-8"))
c04, c05, c06, c10 = leer("04_matriz_correlacion_covarianza.json"), leer("05_clasificadores_binarios.json"), leer("06_regresores_precio_30d.json"), leer("10_dashboard_mercado.json")
meta, cierres = leer("meta.json"), leer("cierres_historicos.json")
univ = leer("01_universo_tickers.json")
texto = json.load(open(SALIDA / "12_senal_texto.json", encoding="utf-8"))
ahora = datetime.now(timezone.utc)
log = [f"TG15 Grupo C · Misión 3 · ejecutado {ahora:%Y-%m-%d %H:%M} UTC · datos del sistema al {meta.get('fecha_corte')} · señal de texto del {texto['fecha']}"]

# ───────────── Parte A: cuatro señales ─────────────
d10 = {a["ticker"]: a for a in c10}
filas = []
for tk in c04["tickers"]:
    p, r = c05["predicciones"].get(tk), c06["predicciones"].get(tk)
    if not p or not r or tk not in d10 or tk not in texto["activos"]:
        continue
    s1 = p["votos_sube"] > p["votos_baja"] or (p["votos_sube"] == p["votos_baja"] and p["prob_media"] >= 0.5)
    med = r["ensamble_mediana"][-1]
    filas.append({"ticker": tk, "clasificadores": bool(s1), "regresion": bool(med > r["precio_ultimo"]), "tendencia": bool(d10[tk]["var_1m_pct"] > 0),
                  "votos_sube_clasif": p["votos_sube"], "prob_clasif": p["prob_media"], "mediana_30": med, "precio": r["precio_ultimo"],
                  "banda_p10": r["banda_p10"][-1], "banda_p90": r["banda_p90"][-1], "var_1m_pct": d10[tk]["var_1m_pct"],
                  "prob_texto": texto["activos"][tk]["prob_texto"], "n_docs": texto["activos"][tk]["n_docs"], "confianza_texto": texto["activos"][tk]["confianza"]})
d = pd.DataFrame(filas).set_index("ticker")
mediana_texto = float(d["prob_texto"].median())
d["texto"] = d["prob_texto"] >= mediana_texto
d["votos3"] = d[["clasificadores", "regresion", "tendencia"]].astype(int).sum(axis=1)
d["rec3"] = np.where(d["votos3"] >= 2, "SUBE", "BAJA")

def consolidar(df, col):
    v4 = df["votos3"] + df[col].astype(int)
    return np.where(v4 >= 3, "SUBE", np.where(v4 <= 1, "BAJA", np.where(df["clasificadores"], "SUBE", "BAJA"))), v4

d["rec4"], d["votos4"] = consolidar(d, "texto")
d["cambia"] = d["rec3"] != d["rec4"]
d["fuerza3"] = np.where(d["rec3"] == "SUBE", d["votos3"], 3 - d["votos3"])
d["fuerza4"] = np.where(d["rec4"] == "SUBE", d["votos4"], 4 - d["votos4"])
d["texto_discrepa"] = (d["rec4"] == "SUBE") != d["texto"]
rng = np.random.default_rng(SEMILLA)
barajas = []
for _ in range(2000):
    d["az"] = rng.permutation(d["texto"].values)
    r4, _ = consolidar(d, "az")
    barajas.append(int((r4 != d["rec3"]).sum()))
barajas = np.array(barajas)
real = int(d["cambia"].sum())
p_perm = float((barajas >= real).mean())
perm = {"barajadas": 2000, "semilla": SEMILLA, "cambios_reales": real, "media_azar": round(float(barajas.mean()), 3),
        "percentil_95_azar": float(np.percentile(barajas, 95)), "maximo_azar": int(barajas.max()),
        "probabilidad_azar_igual_o_mayor": round(p_perm, 4),
        "histograma": {str(k): int(v) for k, v in zip(*np.unique(barajas, return_counts=True))}}
reco = {
    "version": "1.0", "fecha_datos_sistema": meta.get("fecha_corte"), "fecha_senal_texto": texto["fecha"],
    "generado_utc": ahora.isoformat(timespec="seconds"),
    "regla": "Cuatro señales: clasificadores (05), regresión a 30 sesiones (06), tendencia de 1 mes (10) y texto (12, SUBE si prob_texto ≥ mediana del universo). SUBE con 3 o más votos, BAJA con 1 o menos; con 2 votos desempatan los clasificadores. La fuerza es el número de señales que apoyan la dirección final. Solo SUBE o BAJA.",
    "mediana_texto": round(mediana_texto, 4),
    "resumen": {"activos": int(len(d)), "sube_3": int((d.rec3 == "SUBE").sum()), "sube_4": int((d.rec4 == "SUBE").sum()),
                "cambian": real, "texto_discrepa": int(d["texto_discrepa"].sum()),
                "fuerza3": {str(k): int(v) for k, v in d["fuerza3"].value_counts().sort_index().items()},
                "fuerza4": {str(k): int(v) for k, v in d["fuerza4"].value_counts().sort_index().items()}},
    "permutacion": perm,
    "activos_grupo_c": GRUPO_C,
    "activos": {tk: {k: (bool(v) if isinstance(v, (bool, np.bool_)) else (int(v) if isinstance(v, (np.integer,)) else (round(float(v), 4) if isinstance(v, (float, np.floating)) else v)))
                     for k, v in r.items() if k not in ("az",)} for tk, r in d.iterrows()},
    "referencia_ingenua": "Mediana del universo para la señal de texto (la mitad de los activos queda arriba por construcción).",
    "advertencia": "Educativo. No es asesoría de inversión. La señal de texto no tiene aún validación prospectiva.",
}
json.dump(reco, open(SALIDA / "14_recomendacion_cuatro_senales.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
log += [f"Parte A · {len(d)} activos | SUBE con 3 señales: {reco['resumen']['sube_3']} | con 4: {reco['resumen']['sube_4']} | cambian: {real}",
        f"  mediana de la señal de texto {mediana_texto:.4f} | el texto discrepa de la dirección final en {reco['resumen']['texto_discrepa']} activos",
        f"  fuerza con 3 señales {reco['resumen']['fuerza3']} | con 4 señales {reco['resumen']['fuerza4']}",
        f"  permutación (2 000): azar media {perm['media_azar']}, p95 {perm['percentil_95_azar']}, máx {perm['maximo_azar']}; P(azar >= real) = {perm['probabilidad_azar_igual_o_mayor']}",
        d[["clasificadores", "regresion", "tendencia", "texto", "prob_texto", "rec3", "rec4", "fuerza4", "cambia"]].to_string()]

# ───────────── Parte B ─────────────
tick = c04["tickers"]; n = len(tick)
R = np.array(c04["correlacion"]); Dm = np.sqrt(np.clip(0.5 * (1 - R), 0, None)); np.fill_diagonal(Dm, 0)
sector = {a["ticker"]: a["grupo"] for a in univ}
sec_lab = np.array([sorted(set(sector.values())).index(sector[t]) for t in tick])
modelos = {}

# T9 · clustering jerárquico y K-medias
Z = linkage(squareform(Dm, checks=False), method="average")
corte = 0.5
lab_h = fcluster(Z, corte, criterion="distance")
coph = float(cophenet(Z, squareform(Dm, checks=False))[0])
sil_h = float(silhouette_score(Dm, lab_h, metric="precomputed")) if 1 < len(set(lab_h)) < n else None
sil_sec = float(silhouette_score(Dm, sec_lab, metric="precomputed"))
den = dendrogram(Z, no_plot=True, labels=tick)
pr = pd.DataFrame(cierres["cierres"], index=pd.to_datetime(cierres["fechas"]))[tick].ffill()
ret = np.log(pr).diff().dropna().iloc[-252:]
X = pd.DataFrame({"retorno_anual": ret.mean() * 252, "volatilidad_anual": ret.std() * np.sqrt(252),
                  "beta_spy": [np.cov(ret[t], ret["SPY"])[0, 1] / ret["SPY"].var() for t in tick]}, index=tick)
Xs = StandardScaler().fit_transform(X)
km = KMeans(n_clusters=4, n_init=20, random_state=SEMILLA).fit(Xs)
sil_km = float(silhouette_score(Xs, km.labels_)); sil_km_sec = float(silhouette_score(Xs, sec_lab))
modelos["T9"] = {
    "tema": 9, "titulo": "Clustering jerárquico y K-medias de los 26 activos",
    "metodo": "Jerárquico: distancia sqrt(0,5(1-rho)) de 04_matriz_correlacion_covarianza.json, enlace promedio, corte 0,5. K-medias: k = 4 sobre retorno anual, volatilidad anual y beta frente a SPY (252 sesiones, estandarizados), semilla 2026.",
    "corte": corte, "enlace": [[int(a), int(b), round(float(h), 5), int(c)] for a, b, h, c in Z], "tickers": tick,
    "orden_hojas": den["ivl"], "grupos_jerarquico": {t: int(g) for t, g in zip(tick, lab_h)}, "n_grupos_jerarquico": int(len(set(lab_h))),
    "cofenetica": round(coph, 4), "silueta_jerarquico": None if sil_h is None else round(sil_h, 4),
    "grupos_kmedias": {t: int(g) for t, g in zip(tick, km.labels_)}, "silueta_kmedias": round(sil_km, 4),
    "variables_kmedias": {t: {k: round(float(v), 4) for k, v in X.loc[t].items()} for t in tick},
    "referencia": {"nombre": "Agrupación por sector (grupo del universo)", "grupos": sector,
                   "silueta_sector_correlacion": round(sil_sec, 4), "silueta_sector_kmedias": round(sil_km_sec, 4),
                   "ARI_jerarquico_vs_sector": round(float(adjusted_rand_score(sec_lab, lab_h)), 4),
                   "ARI_kmedias_vs_sector": round(float(adjusted_rand_score(sec_lab, km.labels_)), 4)},
    "supera_referencia": {"jerarquico": bool(sil_h is not None and sil_h > sil_sec), "kmedias": bool(sil_km > sil_km_sec)},
    "prueba": "Silueta de cada partición contra la del sector sobre la misma distancia; ARI mide cuánto coincide con el sector.",
}
log.append(f"T9 · jerárquico {len(set(lab_h))} grupos, silueta {sil_h:.3f} vs sector {sil_sec:.3f}; K-medias silueta {sil_km:.3f} vs sector {sil_km_sec:.3f}; cofenética {coph:.3f}")

# T10 · serie de tiempo ARIMA(1,1,1) del log-precio
H = 30
serie = {}
gana = 0
for t in tick:
    y = np.log(pr[t].dropna().iloc[-504:]).reset_index(drop=True)
    try:
        ent, prueba = y.iloc[:-H], y.iloc[-H:]
        f_b = ARIMA(ent, order=(1, 1, 1)).fit().forecast(H)
        mae_arima = float(np.mean(np.abs(np.exp(f_b.values) - np.exp(prueba.values))))
        mae_pers = float(np.mean(np.abs(np.exp(ent.iloc[-1]) - np.exp(prueba.values))))
        fit = ARIMA(y, order=(1, 1, 1)).fit()
        fc = fit.get_forecast(H); m = fc.predicted_mean.values; ci = fc.conf_int(alpha=0.2).values
        gana += int(mae_arima < mae_pers)
        serie[t] = {"ultimo": round(float(np.exp(y.iloc[-1])), 4), "historia": [round(float(v), 4) for v in np.exp(y.iloc[-60:]).values],
                    "pronostico": [round(float(v), 4) for v in np.exp(m)], "p10": [round(float(v), 4) for v in np.exp(ci[:, 0])],
                    "p90": [round(float(v), 4) for v in np.exp(ci[:, 1])], "mae_arima_prueba": round(mae_arima, 4),
                    "mae_persistencia_prueba": round(mae_pers, 4), "supera_persistencia": bool(mae_arima < mae_pers),
                    "aic": round(float(fit.aic), 2)}
    except Exception as ex:
        serie[t] = {"error": str(ex)[:80]}
fechas_hist = [f.strftime("%Y-%m-%d") for f in pr.index[-60:]]
modelos["T10"] = {"tema": 10, "titulo": "Serie de tiempo: ARIMA(1,1,1) del log-precio",
                  "metodo": "statsmodels ARIMA(1,1,1) con las últimas 504 sesiones de cierres ajustados (cierres_historicos.json); banda p10-p90 (intervalo del 80 %) a 30 sesiones. Prueba: se reserva las últimas 30 sesiones, se pronostica desde antes y se compara el error absoluto medio con la persistencia.",
                  "horizonte": H, "fechas_historia": fechas_hist, "activos": serie, "supera_persistencia": gana, "de": n,
                  "referencia": {"nombre": "Persistencia (último valor)"},
                  "prueba": f"ARIMA supera a la persistencia en {gana} de {n} activos en las 30 sesiones reservadas."}
log.append(f"T10 · ARIMA(1,1,1) supera a la persistencia en {gana} de {n} activos (MAE, 30 sesiones reservadas)")

# T11 · red de correlación
UMBRAL = 0.6
Cr = ret.corr()
G = nx.Graph(); G.add_nodes_from(tick)
for i in range(n):
    for j in range(i + 1, n):
        if abs(Cr.iloc[i, j]) >= UMBRAL: G.add_edge(tick[i], tick[j], peso=round(float(Cr.iloc[i, j]), 3))
m_ar = G.number_of_edges(); dens = nx.density(G)
grado, inter = nx.degree_centrality(G), nx.betweenness_centrality(G)
# Vector propio en la componente conexa más grande (en una red desconectada no está definido para todo el grafo)
eig = {k: 0.0 for k in tick}
gc = G.subgraph(max(nx.connected_components(G), key=len)).copy()
if gc.number_of_edges():
    eig.update(nx.eigenvector_centrality_numpy(gc))
cc_real = nx.average_clustering(G)
comp_real = nx.number_connected_components(G)
rr = np.random.default_rng(SEMILLA); cc_az, maxg_az = [], []
for _ in range(1000):
    Ga = nx.gnm_random_graph(n, m_ar, seed=int(rr.integers(0, 2**31 - 1)))
    cc_az.append(nx.average_clustering(Ga)); maxg_az.append(max(dict(Ga.degree()).values()) / (n - 1) if m_ar else 0)
# Dibujo: la componente grande al centro (Kamada-Kawai) y los demás activos en un anillo alrededor, juntos por componente
pos = {k: v for k, v in nx.kamada_kawai_layout(gc).items()} if gc.number_of_nodes() > 1 else {}
resto = [t for comp in sorted(nx.connected_components(G), key=lambda c: (-len(c), sorted(c)[0])) if comp is not None for t in sorted(comp) if t not in pos]
for i, t in enumerate(resto):
    ang = 2 * np.pi * i / max(len(resto), 1)
    pos[t] = np.array([1.6 * np.cos(ang), 1.6 * np.sin(ang)])
modelos["T11"] = {"tema": 11, "titulo": "Red de correlación de los 26 activos",
                  "metodo": f"Retornos logarítmicos diarios de 252 sesiones; arista si |rho| ≥ {UMBRAL}. Centralidad de grado, de intermediación y de vector propio (networkx; el vector propio se calcula en la componente conexa más grande).",
                  "umbral": UMBRAL, "aristas": [[a, b, e["peso"]] for a, b, e in G.edges(data=True)], "densidad": round(dens, 4),
                  "componentes": comp_real, "clustering_medio": round(cc_real, 4),
                  "nodos": {t: {"x": round(float(pos[t][0]), 4), "y": round(float(pos[t][1]), 4), "grado": round(grado[t], 4),
                                "intermediacion": round(inter[t], 4), "vector_propio": round(float(eig[t]), 4), "grupo": sector[t]} for t in tick},
                  "referencia": {"nombre": "Red aleatoria G(n, m) con la misma densidad (1 000 réplicas)", "clustering_medio": round(float(np.mean(cc_az)), 4),
                                 "clustering_p95": round(float(np.percentile(cc_az, 95)), 4), "grado_max_medio": round(float(np.mean(maxg_az)), 4)},
                  "supera_referencia": bool(cc_real > np.percentile(cc_az, 95)),
                  "prueba": "La red real se compara con 1 000 redes aleatorias de igual número de aristas: si su clustering medio supera el percentil 95 del azar, la estructura no es casual."}
log.append(f"T11 · {m_ar} aristas, densidad {dens:.3f}, clustering {cc_real:.3f} vs azar {np.mean(cc_az):.3f} (p95 {np.percentile(cc_az, 95):.3f})")

# T12 · regresión (pipeline) frente a persistencia
reg = [{"modelo": m["modelo"], "familia": m["familia"], "mejora_vs_persistencia_pct": round(m["mejora_vs_persistencia_pct"], 3), "mape_30d_pct": round(m["mape_30d_pct"], 3)} for m in c06["modelos"]]
modelos["T12"] = {"tema": 12, "titulo": "Regresión a 30 sesiones (18 regresores del sistema)", "pagina": "regresion.html", "modelos": reg,
                  "supera_persistencia": sum(m["mejora_vs_persistencia_pct"] > 0 for m in reg), "de": len(reg),
                  "referencia": {"nombre": "Persistencia (último precio)"}, "prueba": "Prueba temporal externa del pipeline con embargo de 30 sesiones (data_real/06)."}
# T13 · clasificación frente a tasa base
tb = c05["tasa_base_sube"]
cla = [{"modelo": m["modelo"], "familia": m["familia"], "auc": round(m["auc"], 4), "exactitud": round(m["exactitud"], 4)} for m in c05["modelos"]]
modelos["T13"] = {"tema": 13, "titulo": "Clasificación SUBE/BAJA (18 clasificadores del sistema)", "pagina": "clasificacion.html", "modelos": cla,
                  "tasa_base": round(tb, 4), "superan_tasa_base_exactitud": sum(m["exactitud"] > tb for m in cla), "auc_sobre_0_5": sum(m["auc"] > 0.5 for m in cla), "de": len(cla),
                  "referencia": {"nombre": "Tasa base de la clase (siempre SUBE)", "exactitud": round(tb, 4)}, "prueba": "Prueba temporal externa del pipeline (data_real/05)."}
log.append(f"T12 · {modelos['T12']['supera_persistencia']} de 18 regresores mejoran a la persistencia | T13 · {modelos['T13']['superan_tasa_base_exactitud']} de 18 superan la tasa base {tb:.3f} en exactitud; {modelos['T13']['auc_sobre_0_5']} con AUC > 0,5")
# T14 · interpretabilidad (TG14)
sem = json.load(open(RAIZ / "transparencia" / "data" / "semaforo.json", encoding="utf-8"))
modelos["T14"] = {"tema": 14, "titulo": "Interpretabilidad y monitoreo (TG14)", "pagina": "explicabilidad.html",
                  "semaforo": sem["activos"], "estado_peor": sem["estado_peor"], "corte": sem["corte"],
                  "referencia": {"nombre": "Importancia por permutación (la explicación se contrasta con ella en explicabilidad.html)"},
                  "prueba": "Contrato transparencia/data/investing_ai_transparencia.json validado en el TG14."}
# T15 · minería de textos
modelos["T15"] = {"tema": 15, "titulo": "Minería de textos: noticias, sentimiento y señal de texto", "pagina": "senal_texto.html",
                  "auc_prueba": texto["modelo"]["auc_prueba"], "auc_ic95": texto["modelo"]["auc_ic95"], "mediana": mediana_texto,
                  "rango": [round(float(d.prob_texto.min()), 4), round(float(d.prob_texto.max()), 4)],
                  "referencia": {"nombre": "Mediana del universo (0,5)"}, "supera_referencia": bool(texto["modelo"]["auc_ic95"][0] > 0.5),
                  "prueba": "AUC con IC 95 % por bootstrap en división cronológica; el IC se compara con 0,5."}
json.dump({"version": "1.0", "fecha_datos_sistema": meta.get("fecha_corte"), "generado_utc": ahora.isoformat(timespec="seconds"),
           "modelos": modelos, "entorno": {"python": sys.version.split()[0], "numpy": np.__version__, "pandas": pd.__version__, "scipy": scipy.__version__,
                                          "scikit_learn": sklearn.__version__, "statsmodels": statsmodels.__version__, "networkx": nx.__version__, "semilla": SEMILLA},
           "advertencia": "Educativo. No es asesoría de inversión."},
          open(SALIDA / "15_modelos_curso.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
txt = "\n".join(log)
print(txt)
(RAIZ / "tg15" / "py" / "salidas").mkdir(exist_ok=True)
open(RAIZ / "tg15" / "py" / "salidas" / f"m3_salida_{ahora:%Y-%m-%d}.txt", "w", encoding="utf-8").write(txt)
