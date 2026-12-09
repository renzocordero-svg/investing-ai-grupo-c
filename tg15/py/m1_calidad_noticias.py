# -*- coding: utf-8 -*-
"""[TG15 Grupo C] Misión 1 · Calidad de las noticias y contrato 11_noticias_calidad.json.

Entrada: <prefijo>.noticias_crudas_26_activos.csv (salida de m1_recolectar_noticias.py, sin deduplicar)
         <prefijo>.noticias_meta.json (registro de fuentes y robots.txt)
Hace:
  (b) compara dos reglas de deduplicación dentro de cada activo:
      - regla del docente: título normalizado idéntico;
      - regla del grupo: casi duplicados, coseno > 0,9 sobre TF-IDF del título (sin min_df, es decir min_df = 1).
  (c) tabla por activo: documentos, fuentes, % de repetición, % de los últimos 7 días y marca «baja confianza» (< 20 documentos).
Salida: 11_noticias_calidad.json, <prefijo>.noticias_dedup_coseno.csv y un .txt con fecha.
Uso: python m1_calidad_noticias.py <carpeta> <prefijo yy.mm.dd>
Semilla 2026 (no hay azar en este script; se fija por regla del curso)."""
import json, re, sys, hashlib
from datetime import datetime, timezone
import numpy as np, pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import sklearn

CARPETA, PREFIJO = sys.argv[1], sys.argv[2]
UMBRAL_COSENO, MIN_DOCS = 0.9, 20
GRUPO_C = ["BVN", "FSM", "SCCO", "BHP", "B", "AAPL"]  # activos del portafolio del grupo (TG13/TG14) que están en el universo
np.random.seed(2026)

crudo = pd.read_csv(f"{CARPETA}/{PREFIJO}.noticias_crudas_26_activos.csv", encoding="utf-8-sig").fillna("")
meta = json.load(open(f"{CARPETA}/{PREFIJO}.noticias_meta.json", encoding="utf-8"))
ahora = pd.Timestamp(meta.get("generado_utc", datetime.now(timezone.utc).isoformat()))
crudo["fecha"] = pd.to_datetime(crudo["fecha_utc"], errors="coerce", utc=True, format="mixed")
crudo["norm"] = crudo["titulo"].str.lower().str.replace(r"[^a-z0-9]+", " ", regex=True).str.strip().str[:120]
crudo = crudo[crudo["norm"] != ""].reset_index(drop=True)

# Regla A (docente): primer documento de cada (ticker, título normalizado)
regla_a = crudo.drop_duplicates(["ticker", "norm"]).copy()

# Regla B (grupo): dentro de cada activo, se conserva un documento y se descartan los posteriores con coseno > 0,9
def casi_duplicados(g):
    if len(g) == 1:
        return pd.Series([False], index=g.index), []
    X = TfidfVectorizer(min_df=1, ngram_range=(1, 1)).fit_transform(g["norm"])
    S = cosine_similarity(X)
    quitar, pares, conservados = np.zeros(len(g), bool), [], []
    for i in range(len(g)):
        dup = [k for k in conservados if S[i, k] > UMBRAL_COSENO]
        if dup:
            quitar[i] = True
            pares.append((g.index[dup[0]], g.index[i], float(S[i, dup[0]])))
        else:
            conservados.append(i)
    return pd.Series(quitar, index=g.index), pares

marca, todos_pares = pd.Series(False, index=crudo.index), []
for tk, g in crudo.groupby("ticker"):
    q, p = casi_duplicados(g)
    marca.loc[q.index] = q.values
    todos_pares += p
regla_b = crudo[~marca].copy()

# Documentos que elimina B pero no A (casi duplicados que el título exacto deja pasar)
ids_a = set(regla_a.index)
solo_b = [(i, j, s) for i, j, s in todos_pares if j in ids_a and crudo.loc[i, "norm"] != crudo.loc[j, "norm"]]
ejemplos = [{"ticker": crudo.loc[j, "ticker"], "conservado": crudo.loc[i, "titulo"], "eliminado": crudo.loc[j, "titulo"],
             "fuente_conservado": crudo.loc[i, "fuente"], "fuente_eliminado": crudo.loc[j, "fuente"], "coseno": round(s, 3)}
            for i, j, s in solo_b]

# Tabla por activo (sobre la regla B, la que adopta el sistema)
regla_b["edad_dias"] = (ahora - regla_b["fecha"]).dt.total_seconds() / 86400
universo = sorted(crudo["ticker"].unique())
filas = []
for tk in universo:
    g, c = regla_b[regla_b.ticker == tk], crudo[crudo.ticker == tk]
    ult7 = g[g["edad_dias"] <= 7]
    top = ult7["fuente"].value_counts()
    filas.append({
        "ticker": tk,
        "documentos": int(len(g)),
        "fuentes": int(g["fuente"].nunique()),
        "pct_repeticion": round(100 * (1 - len(g) / max(len(c), 1)), 1),
        "pct_ultimos_7_dias": round(100 * len(ult7) / max(len(g), 1), 1),
        "fuente_principal_7d": top.index[0] if len(top) else "",
        "pct_fuente_principal_7d": round(100 * top.iloc[0] / len(ult7), 1) if len(top) else 0.0,
        "baja_confianza": bool(len(g) < MIN_DOCS),
        "grupo_c": tk in GRUPO_C,
    })
tabla = pd.DataFrame(filas)

ult7_todo = regla_b[regla_b["edad_dias"] <= 7]
fuente_dom = ult7_todo["fuente"].value_counts()
contrato = {
    "version": "1.0",
    "fecha_generacion": ahora.strftime("%Y-%m-%d"),
    "generado_utc": meta.get("generado_utc"),
    "descripcion": "Calidad de las noticias por activo (TG15 Grupo C, Misión 1). Foto del día; no es un tablero en vivo.",
    "fuentes": {k: int(v) for k, v in regla_b["fuente"].value_counts().items()},
    "registro_fuentes": meta.get("registro", []),
    "robots_txt": meta.get("robots_txt", {}),
    "deduplicacion": {
        "documentos_crudos": int(len(crudo)),
        "regla_titulo_exacto": int(len(regla_a)),
        "regla_coseno_0_9": int(len(regla_b)),
        "eliminados_solo_por_coseno": int(len(ejemplos)),
        "umbral_coseno": UMBRAL_COSENO,
        "vectorizador": "TF-IDF de unigramas sobre el título normalizado, min_df = 1, dentro de cada activo",
        "ejemplos": ejemplos[:6],
    },
    "ultimos_7_dias": {
        "documentos": int(len(ult7_todo)),
        "fuente_principal": fuente_dom.index[0] if len(fuente_dom) else "",
        "pct_fuente_principal": round(100 * fuente_dom.iloc[0] / len(ult7_todo), 1) if len(fuente_dom) else 0.0,
    },
    "umbral_baja_confianza": MIN_DOCS,
    "activos_grupo_c": GRUPO_C,
    "activos": tabla.to_dict("records"),
    "advertencia": "Textos de terceros usados con fines educativos. No es asesoría de inversión.",
    "entorno": {"python": sys.version.split()[0], "pandas": pd.__version__, "scikit_learn": sklearn.__version__, "semilla": 2026},
}
json.dump(contrato, open(f"{CARPETA}/11_noticias_calidad.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
regla_b["id"] = [hashlib.sha1(f"{t}|{n}".encode()).hexdigest()[:10] for t, n in zip(regla_b.ticker, regla_b.norm)]
regla_b.drop(columns=["norm", "fecha", "edad_dias"]).to_csv(f"{CARPETA}/{PREFIJO}.noticias_dedup_coseno.csv", index=False, encoding="utf-8-sig")

lineas = [f"TG15 Grupo C · Misión 1 · calidad de noticias · ejecutado {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC",
          f"Crudos: {len(crudo)} | título exacto: {len(regla_a)} | coseno > 0,9: {len(regla_b)} | eliminados solo por coseno: {len(ejemplos)}",
          "Documentos por fuente (regla coseno): " + json.dumps(contrato["fuentes"], ensure_ascii=False),
          "Fuentes con error, omitidas o con 0 documentos:"]
for r in meta.get("registro", []):
    if any(x in str(r[2]) for x in ["ERROR", "HTTP", "OMITIDA", "sin CIK"]) or str(r[2]) == "0":
        lineas.append("  " + " | ".join(map(str, r)))
lineas += ["Ejemplos de casi duplicados que la regla de título exacto no elimina:"]
for e in ejemplos[:4]:
    lineas.append(f"  [{e['ticker']}] {e['coseno']}  CONSERVA: {e['conservado'][:100]}  ||  ELIMINA: {e['eliminado'][:100]}")
lineas += [f"Últimos 7 días: {contrato['ultimos_7_dias']}", "Tabla por activo:", tabla.to_string(index=False)]
txt = "\n".join(lineas)
print(txt)
open(f"{CARPETA}/m1_calidad_salida_{datetime.now(timezone.utc):%Y-%m-%d}.txt", "w", encoding="utf-8").write(txt)
