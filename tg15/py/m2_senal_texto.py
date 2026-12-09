# -*- coding: utf-8 -*-
"""[TG15 Grupo C] Misión 2 · Señal de texto por activo y contrato 12_senal_texto.json (basado en la Guía 4).

Clasificador supervisado (regresión logística) entrenado con la etiqueta del autor de StockTwits, división cronológica 70/30,
AUC con IC 95 % por bootstrap (1 000 remuestreos) y calibración. Modificaciones obligatorias:
  (b) se quitan del texto las palabras que identifican al activo (ticker, cashtag, hashtag y nombres como copper, gold,
      Apple, Nvidia...) y se mide cuánto baja el AUC;
  (c) encogimiento K = 3, 10 y 30: qué activos cambian de lado respecto de la mediana del universo;
  (d) ficha del modelo con los días de historial disponibles para la validación prospectiva.
Uso: python m2_senal_texto.py <carpeta> <prefijo yy.mm.dd> [historial_senal_texto.csv]"""
import json, re, sys, os
from datetime import datetime, timezone
import numpy as np, pandas as pd
from scipy.sparse import hstack, csr_matrix
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score, balanced_accuracy_score, brier_score_loss
from sklearn.calibration import calibration_curve
import sklearn
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
import pysentiment2 as ps

CARPETA, PREFIJO = sys.argv[1], sys.argv[2]
HIST = sys.argv[3] if len(sys.argv) > 3 else f"{CARPETA}/historial_senal_texto.csv"
SEMILLA = 2026
rng = np.random.default_rng(SEMILLA)
GRUPO_C = ["BVN", "FSM", "SCCO", "BHP", "B", "AAPL"]
# Palabras que delatan al activo (además del ticker): nombres, productos y metales
IDENTIFICAN = {
    "AAPL": ["apple", "iphone", "aapl"], "MSFT": ["microsoft", "azure", "msft"], "GOOGL": ["alphabet", "google", "googl", "goog"],
    "AMZN": ["amazon", "aws", "amzn"], "NVDA": ["nvidia", "nvda"], "META": ["meta", "facebook", "instagram"],
    "TSLA": ["tesla", "elon", "musk", "tsla"], "BVN": ["buenaventura", "bvn", "silver", "gold"], "FSM": ["fortuna", "fsm", "silver", "gold"],
    "SCCO": ["southern", "copper", "scco"], "BHP": ["bhp", "copper", "iron", "ore"], "B": ["barrick", "gold"],
    "XLK": ["xlk", "technology", "tech"], "XLF": ["xlf", "financial", "financials", "banks"], "XLE": ["xle", "energy", "oil"],
    "XLV": ["xlv", "health", "healthcare"], "XLY": ["xly", "discretionary"], "XLP": ["xlp", "staples"], "XLI": ["xli", "industrial", "industrials"],
    "XLU": ["xlu", "utilities"], "XLB": ["xlb", "materials"], "XLRE": ["xlre", "estate", "reit"], "XLC": ["xlc", "communication"],
    "SPY": ["spy", "spx", "sp500"], "QQQ": ["qqq", "nasdaq"], "EPU": ["epu", "peru"],
}
PALABRAS_ACTIVO = sorted({w for v in IDENTIFICAN.values() for w in v})

st = pd.read_csv(f"{CARPETA}/{PREFIJO}.stocktwits_mensajes_26_activos.csv", encoding="utf-8-sig").fillna("")
docs = pd.read_csv(f"{CARPETA}/{PREFIJO}.noticias_dedup_coseno.csv", encoding="utf-8-sig").fillna("")
ev = st[st["etiqueta"].isin(["Bullish", "Bearish"])].copy()
ev = ev[ev["texto"].str.len() >= 25].drop_duplicates("texto")
ev["y"] = (ev["etiqueta"] == "Bullish").astype(int)
ev["fecha"] = pd.to_datetime(ev["fecha_utc"], errors="coerce", utc=True)
ev = ev.sort_values("fecha").reset_index(drop=True)
corte = int(len(ev) * 0.7)
tr, te = ev.iloc[:corte].copy(), ev.iloc[corte:].copy()

vader, lm = SentimentIntensityAnalyzer(), ps.LM()
def limpiar(t, quitar_activo=False):
    t = re.sub(r"https?://\S+", " ", t)
    t = re.sub(r"[\$#]([A-Za-z]{1,5})\b", " ", t)
    t = re.sub(r"\s+", " ", re.sub(r"[^A-Za-z0-9' ]+", " ", t)).strip().lower()
    if quitar_activo:
        t = " ".join(w for w in t.split() if w not in PALABRAS_ACTIVO)
    return t
def numericas(textos):
    return np.array([[vader.polarity_scores(t)["compound"], lm.get_score(lm.tokenize(t))["Polarity"]] for t in textos])

def auc_boot(y, p, B=1000):
    v = []
    for _ in range(B):
        i = rng.integers(0, len(y), len(y))
        if y[i].min() == y[i].max(): continue
        v.append(roc_auc_score(y[i], p[i]))
    return [round(float(x), 3) for x in np.percentile(v, [2.5, 97.5])]

def ajustar(quitar_activo):
    Ltr = tr["texto"].apply(lambda t: limpiar(t, quitar_activo)); Lte = te["texto"].apply(lambda t: limpiar(t, quitar_activo))
    tf = TfidfVectorizer(ngram_range=(1, 2), min_df=3, sublinear_tf=True).fit(Ltr)
    Ntr, Nte = numericas(tr["texto"]), numericas(te["texto"])
    res = {}
    for k, (Xa, Xb) in {"A": (tf.transform(Ltr), tf.transform(Lte)), "B": (Ntr, Nte),
                        "C": (hstack([tf.transform(Ltr), csr_matrix(Ntr)]).tocsr(), hstack([tf.transform(Lte), csr_matrix(Nte)]).tocsr())}.items():
        m = LogisticRegression(C=1.0, max_iter=2000, class_weight="balanced", random_state=SEMILLA).fit(Xa, tr.y)
        p = m.predict_proba(Xb)[:, 1]
        res[k] = {"modelo": m, "p": p, "AUC": round(float(roc_auc_score(te.y, p)), 3), "IC95": auc_boot(te.y.values, p),
                  "exactitud_balanceada": round(float(balanced_accuracy_score(te.y, p > 0.5)), 3), "Brier": round(float(brier_score_loss(te.y, p)), 3)}
    return tf, res

tf0, base = ajustar(False)
tf1, sin_activo = ajustar(True)
mejor = max(base, key=lambda k: base[k]["AUC"])
NOMBRES = {"A": "TF-IDF", "B": "VADER + Loughran-McDonald", "C": "TF-IDF + léxicos"}
prior = tr.groupby("ticker")["y"].mean()
p_solo = te["ticker"].map(prior).fillna(tr.y.mean()).values
auc_solo_activo = round(float(roc_auc_score(te.y, p_solo)), 3)
fr, mp = calibration_curve(te.y, base[mejor]["p"], n_bins=5, strategy="quantile")

# Modelo final con todos los etiquetados (mismo tipo que el mejor), aplicado a los textos de hoy
Lall = ev["texto"].apply(limpiar)
tf_final = TfidfVectorizer(ngram_range=(1, 2), min_df=3, sublinear_tf=True).fit(Lall)
def matriz(textos, L):
    if mejor == "A": return tf_final.transform(L)
    if mejor == "B": return numericas(textos)
    return hstack([tf_final.transform(L), csr_matrix(numericas(textos))]).tocsr()
final = LogisticRegression(C=1.0, max_iter=2000, class_weight="balanced", random_state=SEMILLA).fit(matriz(ev["texto"], Lall), ev.y)
hoy = docs[docs["titulo"].str.len() >= 20].drop_duplicates(["ticker", "titulo"]).copy()
hoy["p_alcista"] = final.predict_proba(matriz(hoy["titulo"], hoy["titulo"].apply(limpiar)))[:, 1]

def senal(K):
    g = hoy.groupby("ticker")
    return pd.DataFrame({"n_docs": g.size(), "n_fuentes": g["fuente"].nunique(),
                         "prob_cruda": g["p_alcista"].mean(), "prob_texto": (K * 0.5 + g["p_alcista"].sum()) / (K + g.size())})
S = {K: senal(K) for K in (3, 10, 30)}
lado = {K: np.where(S[K]["prob_texto"] >= S[K]["prob_texto"].median(), "sobre", "bajo") for K in S}
cambios = {}
for K in (3, 30):
    dif = S[10].index[lado[K] != lado[10]].tolist()
    cambios[f"K{K}_vs_K10"] = dif
mediana10 = float(S[10]["prob_texto"].median())

# (d) Historial para la validación prospectiva: una fila por día y activo
fecha_hoy = datetime.now(timezone.utc).strftime("%Y-%m-%d")
nuevo = S[10].reset_index().rename(columns={"index": "ticker"})[["ticker", "prob_texto", "n_docs"]].assign(fecha=fecha_hoy)
if os.path.exists(HIST):
    h = pd.read_csv(HIST); h = pd.concat([h[h.fecha != fecha_hoy], nuevo])
else:
    h = nuevo
h.to_csv(f"{CARPETA}/historial_senal_texto.csv", index=False)
dias_hist = int(h["fecha"].nunique())

contrato = {
    "version": "1.0",
    "fecha": fecha_hoy,
    "descripcion": "Señal de texto: P(alcista) por activo a partir de noticias, foros y mensajes (TG15 Grupo C).",
    "modelo": {
        "tipo": "regresion logistica", "caracteristicas": NOMBRES[mejor], "entrenamiento_mensajes": int(len(ev)),
        "division": "cronologica 70/30", "n_entrenamiento": int(len(tr)), "n_prueba": int(len(te)),
        "encogimiento_K": 10, "auc_prueba": base[mejor]["AUC"], "auc_ic95": base[mejor]["IC95"],
        "exactitud_balanceada": base[mejor]["exactitud_balanceada"], "brier": base[mejor]["Brier"],
        "tasa_base_entrenamiento": round(float(tr.y.mean()), 3), "tasa_base_prueba": round(float(te.y.mean()), 3),
        "auc_solo_activo": auc_solo_activo,
        "calibracion": [{"predicha": round(float(a), 3), "real": round(float(b), 3)} for a, b in zip(mp, fr)],
        "variantes": {f"{k} · {NOMBRES[k]}": {kk: vv for kk, vv in v.items() if kk not in ("modelo", "p")} for k, v in base.items()},
    },
    "sin_palabras_del_activo": {
        "palabras_quitadas": len(PALABRAS_ACTIVO),
        "variantes": {f"{k} · {NOMBRES[k]}": {kk: vv for kk, vv in v.items() if kk not in ("modelo", "p")} for k, v in sin_activo.items()},
        "caida_auc_mejor": round(base[mejor]["AUC"] - sin_activo[mejor]["AUC"], 3),
    },
    "sensibilidad_K": {
        "mediana_K10": round(mediana10, 4),
        "cambian_de_lado": cambios,
        "prob_texto": {tk: {f"K{K}": round(float(S[K].loc[tk, "prob_texto"]), 4) for K in S} for tk in S[10].index},
    },
    "ficha": {
        "dias_historial_validacion_prospectiva": dias_hist,
        "dias_necesarios": 20,
        "validacion_prospectiva": "No hay aún validación prospectiva: la señal se guarda cada día y se comparará con el rendimiento posterior.",
        "referencia_ingenua": "Mediana del universo (0,5 por construcción del encogimiento)",
    },
    "advertencia": "Señal débil si el IC del AUC incluye 0,5. No es asesoría de inversión. No hay aún validación prospectiva.",
    "activos_grupo_c": GRUPO_C,
    "activos": {tk: {"prob_texto": round(float(r.prob_texto), 4), "prob_cruda": round(float(r.prob_cruda), 4),
                     "n_docs": int(r.n_docs), "n_fuentes": int(r.n_fuentes),
                     "confianza": "baja" if r.n_docs < 20 else ("alta" if r.n_docs >= 80 and r.n_fuentes >= 4 else "media")}
                for tk, r in S[10].iterrows()},
    "entorno": {"python": sys.version.split()[0], "scikit_learn": sklearn.__version__, "pandas": pd.__version__, "semilla": SEMILLA},
}
# Resultados de los cinco motores (m2_sentimiento_motores.py), si ya se ejecutó
if os.path.exists(f"{CARPETA}/m2_motores_resumen.json"):
    contrato["motores"] = json.load(open(f"{CARPETA}/m2_motores_resumen.json", encoding="utf-8"))
if os.path.exists(f"{CARPETA}/m2_sentimiento_noticias_por_activo.csv"):
    sa = pd.read_csv(f"{CARPETA}/m2_sentimiento_noticias_por_activo.csv")
    contrato["sentimiento_noticias_finbert"] = {r.ticker: {"n": int(r.n), "media": round(float(r.media), 4), "error_estandar": None if pd.isna(r.error_estandar) else round(float(r.error_estandar), 4)} for r in sa.itertuples()}
json.dump(contrato, open(f"{CARPETA}/12_senal_texto.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
filas = lambda d: "\n".join(f"  {k}: AUC {v['AUC']} IC95 {v['IC95']} | exact. bal. {v['exactitud_balanceada']} | Brier {v['Brier']}" for k, v in d.items())
txt = "\n".join([
    f"TG15 Grupo C · Misión 2 · señal de texto · ejecutado {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC",
    f"Etiquetados {len(ev)} | entrenamiento {len(tr)} ({tr.fecha.min():%d-%b} a {tr.fecha.max():%d-%b}) | prueba {len(te)} ({te.fecha.min():%d-%b} a {te.fecha.max():%d-%b})",
    f"Tasa base alcista: entrenamiento {tr.y.mean():.3f} | prueba {te.y.mean():.3f} | solo-activo AUC {auc_solo_activo}",
    "Con palabras del activo:", filas(base), "Sin palabras del activo:", filas(sin_activo),
    f"Mejor modelo: {mejor} ({NOMBRES[mejor]}); caída de AUC al quitar palabras del activo: {contrato['sin_palabras_del_activo']['caida_auc_mejor']}",
    "Calibración (predicha -> real): " + ", ".join(f"{a:.2f}->{b:.2f}" for a, b in zip(mp, fr)),
    f"Mediana K=10: {mediana10:.4f} | cambian de lado: {cambios}",
    f"Días de historial para validación prospectiva: {dias_hist} (se necesitan 20)",
    "Señal por activo (K = 3, 10, 30):",
    pd.DataFrame({f"K{K}": S[K]["prob_texto"] for K in S}).assign(n_docs=S[10]["n_docs"]).round(3).to_string()])
print(txt)
open(f"{CARPETA}/m2_senal_salida_{datetime.now(timezone.utc):%Y-%m-%d}.txt", "w", encoding="utf-8").write(txt)
