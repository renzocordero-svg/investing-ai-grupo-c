# -*- coding: utf-8 -*-
"""Misión 1 (TG14): explicar la CLASIFICACIÓN de alta volatilidad de cada activo del grupo.
Uso: python m1_explicar_clasificacion.py BVN,FSM,SCCO,BHP,B,AAPL,JPM,XOM,KO,PFE,BAP
Salida: m1_clasificacion.json (contrato investing-ai-transparencia/1.0)

Cambios del Grupo C (marcados con [TG14 Grupo C]):
 (a) activos del portafolio del grupo (los 10 del TG13 más BAP, que el TG13 agregó con CSV de respaldo);
 (b) puerta de LIME endurecida (R² >= 0,7 y top-3 >= 90 %) además de la original, con el conteo de activos que pasan cada una;
 (c) SHAP agrupado del último día en la tabla impresa;
 + comprobación del SHAP agrupado antes de exportar (T4: si los grupos no suman, no se exporta);
 + permutación por grupos, tasa base en la ficha y un segundo modelo (logística) con SHAP lineal exacto."""
from comun_t14 import *
from sklearn.inspection import permutation_importance
from lime.lime_tabular import LimeTabularExplainer

tickers = argumentos("BVN,FSM,SCCO,BHP,B,AAPL,JPM,XOM,KO,PFE,BAP")  # [TG14 Grupo C] (a)
tablas = cargar(tickers)
GRUPOS = {"VIX": ["vix", "d_vix"], "volatilidad": ["vol_5", "vol_22", "vol_66", "parkinson"], "retornos": ["ret_1", "ret_5", "ret_22"],
          "tendencia": ["dist_sma50", "rango_22"], "volumen": ["d_volumen"]}
PUERTA_ORIGINAL = {"r2": 0.5, "top3": 0.8, "signo": 0.95}
PUERTA_DURA = {"r2": 0.7, "top3": 0.9, "signo": 0.95}               # [TG14 Grupo C] (b)
fichas, explicaciones, filas = [], [], []


def permutacion_grupos(modelo, X, y, reps=20):
    """[TG14 Grupo C] Caída del AUC al barajar juntas las variables de cada grupo (misma permutación de filas)."""
    rng = np.random.default_rng(SEMILLA)
    auc0 = roc_auc_score(y, modelo.predict_proba(X)[:, 1])
    out = {}
    for g, cols in GRUPOS.items():
        caidas = []
        for _ in range(reps):
            Xp = X.copy()
            Xp[cols] = X[cols].values[rng.permutation(len(X))]
            caidas.append(auc0 - roc_auc_score(y, modelo.predict_proba(Xp)[:, 1]))
        out[g] = float(np.mean(caidas))
    return pd.Series(out).sort_values(ascending=False)


def razones_lime(top3, signo, r2m, p):
    if r2m < p["r2"]:
        return []
    return [v for v in top3.sort_values(ascending=False).index if top3[v] >= p["top3"] and signo[v] >= p["signo"]]


for t in tickers:
    X, cierre, r = variables_activo(*tablas, t)
    datos, ent, pru, _ = particion(X, cierre, r)
    VARS = list(X.columns)
    tasa_base = float(pru["alta_vol"].mean())
    m = modelo_vol().fit(ent[VARS], ent["alta_vol"])
    p = m.predict_proba(pru[VARS])[:, 1]
    auc = roc_auc_score(pru["alta_vol"], p); lo, hi = ic_auc(pru["alta_vol"], p)
    verdict = "con señal en la prueba (IC sobre 0,50)" if lo > 0.5 else "sin señal demostrada (el IC incluye 0,50)"
    phi_pru, base = shap_arboles(m, pru[VARS])
    err = np.abs(base + phi_pru.sum(axis=1).values - m.predict(pru[VARS], output_margin=True)).max()
    perm = permutation_importance(m, pru[VARS], pru["alta_vol"], n_repeats=20, random_state=SEMILLA, scoring="roc_auc")
    imp = pd.Series(perm.importances_mean, index=VARS).sort_values(ascending=False)
    imp_g = permutacion_grupos(m, pru[VARS], pru["alta_vol"])          # [TG14 Grupo C]
    hoy = X.dropna().iloc[[-1]]
    phi_hoy, base = shap_arboles(m, hoy)
    salida = float(m.predict(hoy, output_margin=True)[0])
    # LIME con puerta de estabilidad (30 semillas) y fidelidad
    pesos, r2 = [], []
    for s in range(30):
        ex = LimeTabularExplainer(ent[VARS].values, mode="classification", feature_names=VARS, random_state=s).explain_instance(
            hoy.values[0], lambda Z: m.predict_proba(pd.DataFrame(Z, columns=VARS)), num_features=len(VARS), num_samples=3000)
        pesos.append(pd.Series({VARS[i]: w for i, w in ex.local_exp[1]}).reindex(VARS)); r2.append(ex.score)
    W = pd.DataFrame(pesos)
    top3 = (W.abs().rank(axis=1, ascending=False) <= 3).mean()
    signo = np.sign(W).apply(lambda c: (c == c.mode().iloc[0]).mean())
    r2m = float(np.mean(r2))
    razones = razones_lime(top3, signo, r2m, PUERTA_ORIGINAL)
    razones_dura = razones_lime(top3, signo, r2m, PUERTA_DURA)          # [TG14 Grupo C] (b)
    # [TG14 Grupo C] (c) SHAP agrupado del último día y su comprobación antes de exportar (T4)
    grupos_hoy = {g_: float(phi_hoy.iloc[0][c].sum()) for g_, c in GRUPOS.items()}
    assert sorted(sum(GRUPOS.values(), [])) == sorted(VARS), "los grupos no cubren exactamente las 12 variables"
    err_grupos = abs(sum(grupos_hoy.values()) - (salida - base))
    if err_grupos > 1e-6:
        raise SystemExit(f"{t}: el SHAP agrupado no suma salida − base (error {err_grupos:.2e}); no se exporta.")
    id_ = f"vol_{t}"
    ver = huella(id_ + str(m.get_params()) + huella(pd.util.hash_pandas_object(X, index=True).values.tobytes()))[:12]
    f_ = ficha(id_, f"{t} · alta volatilidad (XGBoost)", "clasificacion", "AUC prueba", auc, "azar", 0.5, verdict, ic=(lo, hi), version=ver)
    f_["tasa_base"] = round(tasa_base, 4)
    f_["metodo_explicacion"] = "TreeSHAP exacto (log-odds)"
    fichas.append(f_)
    explicaciones.append({"id": id_, "familia": "clasificacion", "nombre": f"{t} · alta volatilidad (XGBoost)", "unidades": "log-odds",
                          "global": lista(phi_pru.abs().mean(), 8), "permutacion": lista(imp, 8),
                          "permutacion_grupos": [{"grupo": g_, "valor": round(float(v), 6)} for g_, v in imp_g.items()],
                          "grupos": [{"grupo": g_, "valor": round(v, 6)} for g_, v in grupos_hoy.items()],
                          "locales": [{"activo": t, "fecha": str(hoy.index[0].date()), "base": round(base, 6), "salida": round(salida, 6),
                                       "probabilidad": round(float(sigmoide(salida)), 4), "contribuciones": lista(phi_hoy.iloc[0])}],
                          "lime": {"r2": round(r2m, 4), "se_muestra": bool(razones_dura), "razones": razones_dura,
                                   "puerta": "R² >= 0,7, top-3 en >= 90 % de 30 semillas y signo estable en >= 95 %",
                                   "razones_puerta_original": razones},
                          "nota": f"Aditividad TreeSHAP: error máximo en la prueba {err:.1e}. SHAP agrupado comprobado (error {err_grupos:.1e})."})
    # [TG14 Grupo C] segundo modelo: logística con SHAP lineal exacto
    lg = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000, C=1.0)).fit(ent[VARS], ent["alta_vol"])
    pl = lg.predict_proba(pru[VARS])[:, 1]
    auc_l = roc_auc_score(pru["alta_vol"], pl); lo_l, hi_l = ic_auc(pru["alta_vol"], pl)
    phi_l, base_l = shap_lineal(lg, ent[VARS], hoy)
    phi_lp, _ = shap_lineal(lg, ent[VARS], pru[VARS])
    sal_l = float(lg.decision_function(hoy)[0])
    id_l = f"vollog_{t}"
    f_l = ficha(id_l, f"{t} · alta volatilidad (logística)", "clasificacion", "AUC prueba", auc_l, "azar", 0.5,
                "con señal en la prueba (IC sobre 0,50)" if lo_l > 0.5 else "sin señal demostrada (el IC incluye 0,50)", ic=(lo_l, hi_l),
                version=huella(id_l + str(lg.get_params()) + ver)[:12])
    f_l["tasa_base"] = round(tasa_base, 4)
    f_l["metodo_explicacion"] = "SHAP lineal exacto (log-odds, variables independientes)"
    fichas.append(f_l)
    explicaciones.append({"id": id_l, "familia": "clasificacion", "nombre": f"{t} · alta volatilidad (logística)", "unidades": "log-odds",
                          "global": lista(phi_lp.abs().mean(), 8),
                          "grupos": [{"grupo": g_, "valor": round(float(phi_l.iloc[0][c].sum()), 6)} for g_, c in GRUPOS.items()],
                          "locales": [{"activo": t, "fecha": str(hoy.index[0].date()), "base": round(base_l, 6), "salida": round(sal_l, 6),
                                       "probabilidad": round(float(sigmoide(sal_l)), 4), "contribuciones": lista(phi_l.iloc[0])}],
                          "nota": "Base = log-odds en la media del entrenamiento."})
    g_txt = " ".join(f"{k[:4]}{v:+.2f}" for k, v in grupos_hoy.items())
    filas.append([t, tasa_base, auc, lo, hi, auc_l, float(sigmoide(salida)), ", ".join(phi_hoy.iloc[0].abs().nlargest(3).index),
                  ", ".join(imp.head(3).index), ", ".join(imp_g.head(3).index), g_txt, r2m, ", ".join(razones) or "—", ", ".join(razones_dura) or "—"])
    print(f"  {t} listo")

tabla = pd.DataFrame(filas, columns=["activo", "tasa base", "AUC", "IC inf", "IC sup", "AUC logist", "P hoy", "top-3 SHAP hoy", "top-3 perm",
                                     "top-3 perm grupos", "SHAP agrupado hoy (log-odds)", "R2 LIME", "razones (puerta 0,5/80 %)", "razones (puerta 0,7/90 %)"])
pd.set_option("display.width", 250)
print(tabla.round(3).to_string(index=False))
n_orig = sum(1 for f in filas if f[12] != "—"); n_dura = sum(1 for f in filas if f[13] != "—")
print(f"Puerta original (R² >= 0,5, top-3 >= 80 %): pasan {n_orig} de {len(filas)} | Puerta endurecida (R² >= 0,7, top-3 >= 90 %): pasan {n_dura} de {len(filas)}")
print("Con señal (IC del AUC sobre 0,50), XGBoost:", sum(1 for f in filas if f[3] > 0.5), "de", len(filas))
guardar("m1_clasificacion.json", {"contrato": CONTRATO, "origen": "TG14 Grupo C · Misión 1", "corte": str(hoy.index[0].date()), "aviso": AVISO,
                                  "fichas": fichas, "explicaciones": explicaciones})
