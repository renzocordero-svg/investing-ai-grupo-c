# -*- coding: utf-8 -*-
"""Misión 2 (TG14): explicar la REGRESIÓN de volatilidad futura (y mostrar el caso sin señal: retorno a 22 sesiones).
Uso: python m2_explicar_regresion.py BVN,AAPL,KO     Salida: m2_regresion.json

Cambios del Grupo C (marcados con [TG14 Grupo C]):
 (a) activos del grupo: BVN (minería) y AAPL (tecnología), más KO (consumo básico) como activo de otro sector;
 (b) además del objetivo original (volatilidad de las próximas 22 sesiones) se entrena el de 5 sesiones, con su
     persistencia propia (vol_5) como referencia, y se comparan;
 (c) SHAP lineal exacto del modelo lineal y comparación de su top-3 con el de XGBoost;
 + banda p10–p90 de la predicción de hoy (cuantiles de los residuos de la prueba) y ficha del regresor de retorno a
   22 sesiones con su veredicto, para que la interfaz oculte sus razones."""
from comun_t14 import *

tickers = argumentos("BVN,AAPL,KO")  # [TG14 Grupo C] (a)
tablas = cargar(tickers)
LIN = ["vol_5", "vol_22", "vol_66"]
params = dict(n_estimators=300, max_depth=3, learning_rate=0.03, subsample=0.8, min_child_weight=20, random_state=SEMILLA, n_jobs=1)
fichas, explicaciones, filas, comparacion = [], [], [], []


def mejora_ic(y, p, ref):
    mej = 100 * (1 - mean_absolute_error(y, p) / mean_absolute_error(y, ref))
    lo, hi = ic_bloques(lambda i: 100 * (1 - np.abs(y[i] - p[i]).mean() / np.abs(y[i] - ref[i]).mean()), len(y))
    return mej, lo, hi


for t in tickers:
    X, cierre, r = variables_activo(*tablas, t)
    datos, ent0, pru0, _ = particion(X, cierre, r)
    VARS = list(X.columns)
    hoy = X.dropna().iloc[[-1]]
    for H in (22, 5):                                                    # [TG14 Grupo C] (b)
        objetivo = r.shift(-H).rolling(H).std().rename("obj")
        ent, pru = ent0.join(objetivo).dropna(subset=["obj"]), pru0.join(objetivo).dropna(subset=["obj"])
        pers_col = "vol_22" if H == 22 else "vol_5"
        m = XGBRegressor(**params).fit(ent[VARS], ent["obj"])
        lin = make_pipeline(StandardScaler(), LinearRegression()).fit(ent[LIN], ent["obj"])
        y, p, pers, pl = pru["obj"].values, m.predict(pru[VARS]), pru[pers_col].values, lin.predict(pru[LIN])
        mae_m, mae_p, mae_l = mean_absolute_error(y, p), mean_absolute_error(y, pers), mean_absolute_error(y, pl)
        mejora, lo, hi = mejora_ic(y, p, pers)
        mejora_l, lo_l, hi_l = mejora_ic(y, pl, pers)
        verdict = "con señal frente a la persistencia (IC sobre 0)" if lo > 0 else "sin señal demostrada (el IC incluye 0)"
        verdict_l = "con señal frente a la persistencia (IC sobre 0)" if lo_l > 0 else "sin señal demostrada (el IC incluye 0)"
        phi_pru, base = shap_arboles(m, pru[VARS])
        err = np.abs(base + phi_pru.sum(axis=1).values - p).max()
        phi_hoy, base = shap_arboles(m, hoy)
        pred = float(m.predict(hoy)[0])
        res = y - p
        banda = (pred + np.percentile(res, 10), pred + np.percentile(res, 90))  # [TG14 Grupo C] banda p10–p90
        # [TG14 Grupo C] (c) SHAP lineal exacto del modelo lineal
        phi_lp, _ = shap_lineal(lin, ent[LIN], pru[LIN])
        phi_lh, base_l = shap_lineal(lin, ent[LIN], hoy[LIN])
        pred_l = float(lin.predict(hoy[LIN])[0])
        err_l = abs(base_l + phi_lh.iloc[0].sum() - pred_l)
        top_x = list(phi_pru.abs().mean().nlargest(3).index)
        top_l = list(phi_lp.abs().mean().nlargest(3).index)
        sufijo = "" if H == 22 else "5"
        id_ = f"volreg{sufijo}_{t}"; id_l = f"volreglin{sufijo}_{t}"
        ver = huella(id_ + str(params) + huella(pd.util.hash_pandas_object(X).values.tobytes()))[:12]
        fichas.append(ficha(id_, f"{t} · volatilidad de las próximas {H} sesiones (XGBoost)", "regresion", "mejora del MAE % sobre persistencia",
                            mejora, f"persistencia ({pers_col})", 0.0, verdict, ic=(lo, hi), version=ver))
        fichas.append(ficha(id_l, f"{t} · volatilidad de las próximas {H} sesiones (lineal)", "regresion", "mejora del MAE % sobre persistencia",
                            mejora_l, f"persistencia ({pers_col})", 0.0, verdict_l, ic=(lo_l, hi_l), version=huella(id_l + ver)[:12]))
        for f_ in fichas[-2:]:
            f_["mae"] = {"persistencia": round(mae_p, 4), "modelo": round(mae_m if f_["id"] == id_ else mae_l, 4)}
            f_["metodo_explicacion"] = "TreeSHAP exacto (% diario)" if f_["id"] == id_ else "SHAP lineal exacto (% diario)"
        explicaciones.append({"id": id_, "familia": "regresion", "nombre": f"{t} · volatilidad de las próximas {H} sesiones (XGBoost)", "unidades": "% diario",
                              "horizonte": H, "global": lista(phi_pru.abs().mean(), 8),
                              "locales": [{"activo": t, "fecha": str(hoy.index[0].date()), "base": round(base, 6), "salida": round(pred, 6),
                                           "banda_p10_p90": [round(float(banda[0]), 4), round(float(banda[1]), 4)],
                                           "anual_pct": round(pred * np.sqrt(252), 2),
                                           "banda_anual_pct": [round(float(banda[0] * np.sqrt(252)), 2), round(float(banda[1] * np.sqrt(252)), 2)],
                                           "contribuciones": lista(phi_hoy.iloc[0])}],
                              "nota": f"Referencia: persistencia ({pers_col}). Banda: cuantiles 10 y 90 de los residuos de la prueba. Aditividad: {err:.1e}."})
        explicaciones.append({"id": id_l, "familia": "regresion", "nombre": f"{t} · volatilidad de las próximas {H} sesiones (lineal)", "unidades": "% diario",
                              "horizonte": H, "global": lista(phi_lp.abs().mean()),
                              "locales": [{"activo": t, "fecha": str(hoy.index[0].date()), "base": round(base_l, 6), "salida": round(pred_l, 6),
                                           "contribuciones": lista(phi_lh.iloc[0])}],
                              "nota": f"Modelo lineal con vol_5, vol_22 y vol_66 escaladas. Aditividad: {err_l:.1e}."})
        comparacion.append([t, H, ", ".join(top_x), ", ".join(top_l), len(set(top_x) & set(top_l))])
        filas.append([t, H, mae_p, mae_l, mae_m, mejora_l, lo_l, hi_l, mejora, lo, hi, r2_score(y, p), pred * np.sqrt(252),
                      f"{banda[0]*np.sqrt(252):.1f}–{banda[1]*np.sqrt(252):.1f}", ", ".join(phi_hoy.iloc[0].abs().nlargest(3).index)])
    # caso sin señal: retorno a 22 sesiones (horizonte original)
    y_ret = ((cierre.shift(-22) / cierre - 1) * 100).reindex(datos.index)
    m_ret = XGBRegressor(**params).fit(ent0[VARS], y_ret.reindex(ent0.index))
    yr, pr = y_ret.reindex(pru0.index).values, m_ret.predict(pru0[VARS])
    r2_ret = r2_score(yr, pr); r2_media = r2_score(yr, np.full(len(yr), y_ret.reindex(ent0.index).mean()))
    phi_r, base_r = shap_arboles(m_ret, hoy)
    id_r = f"ret22_{t}"
    fichas.append(ficha(id_r, f"{t} · retorno de las próximas 22 sesiones (XGBoost)", "regresion", "R² prueba", r2_ret, "media del entrenamiento", r2_media,
                        "con señal frente a la media" if r2_ret > r2_media and r2_ret > 0 else "sin señal: peor que predecir la media; no se muestran sus razones",
                        version=huella(id_r + str(params))[:12]))
    fichas[-1]["metodo_explicacion"] = "TreeSHAP exacto (puntos porcentuales); oculto por falta de señal"
    explicaciones.append({"id": id_r, "familia": "regresion", "nombre": f"{t} · retorno de las próximas 22 sesiones", "unidades": "% en 22 sesiones",
                          "se_muestra": False, "global": [],
                          "locales": [{"activo": t, "fecha": str(hoy.index[0].date()), "base": round(base_r, 6), "salida": round(float(m_ret.predict(hoy)[0]), 6),
                                       "contribuciones": lista(phi_r.iloc[0])}],
                          "nota": f"R² {r2_ret:.2f} frente a {r2_media:.3f} de la media: SHAP reparte una predicción sin valor; la interfaz no muestra estas razones."})
    filas.append([t, "ret22", np.nan, np.nan, np.nan, np.nan, np.nan, np.nan, np.nan, np.nan, np.nan, r2_ret, np.nan, f"R² media {r2_media:.3f}", ""])
    print(f"  {t} listo")

pd.set_option("display.width", 250)
tabla = pd.DataFrame(filas, columns=["activo", "H", "MAE persist.", "MAE lineal", "MAE XGB", "mejora lin %", "IC inf", "IC sup", "mejora XGB %", "IC inf ", "IC sup ",
                                     "R2 XGB", "vol. hoy % anual", "banda p10–p90 anual", "top-3 SHAP hoy"])
print(tabla.round(3).to_string(index=False))
print("\nComparación del top-3 global (|SHAP| medio en la prueba): XGBoost frente al lineal con SHAP lineal")
print(pd.DataFrame(comparacion, columns=["activo", "H", "top-3 XGBoost", "top-3 lineal", "coinciden"]).to_string(index=False))
guardar("m2_regresion.json", {"contrato": CONTRATO, "origen": "TG14 Grupo C · Misión 2", "corte": str(hoy.index[0].date()), "aviso": AVISO,
                              "fichas": fichas, "explicaciones": explicaciones})
