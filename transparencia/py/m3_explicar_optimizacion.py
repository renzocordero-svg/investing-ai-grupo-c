# -*- coding: utf-8 -*-
"""Misión 3 (TG14): explicar la OPTIMIZACIÓN del portafolio (Euler, Shapley exacto, fragilidad) con su prueba fuera de muestra.
Uso: python m3_explicar_optimizacion.py BVN,FSM,SCCO,BHP,B,AAPL,JPM,XOM,KO,PFE,BAP     (de 4 a 12 activos)  Salida: m3_optimizacion.json

Cambios del Grupo C (marcados con [TG14 Grupo C]):
 (a) portafolio del grupo: los 10 activos del TG13 más BAP (Credicorp), el activo que el grupo agregó en el TG13;
 (b) se repite con topes de 20 %, 30 % y 40 % y se comparan Euler y Shapley;
 (c) segundo juego v(S) de «menor volatilidad» y comparación de rankings con el del Sharpe;
 + prueba fuera de muestra de μ alternativos (histórico, tipo CAPM, mínima varianza) para la pregunta M3.4;
 + comprobación de que Σ Shapley = v(todos) antes de exportar (si no coincide, no se exporta)."""
from comun_t14 import *
from sklearn.covariance import LedoitWolf
from scipy.optimize import minimize
from scipy.stats import spearmanr

port = argumentos("BVN,FSM,SCCO,BHP,B,AAPL,JPM,XOM,KO,PFE,BAP")   # [TG14 Grupo C] (a)
if not 4 <= len(port) <= 12:
    raise SystemExit("Use de 4 a 12 activos (Shapley exacto crece como 2^n).")
cierres = cargar(port + ["SPY"])[0]
RET = cierres[port].pct_change().dropna()
R_SPY = cierres["SPY"].pct_change().reindex(RET.index)
X, c_spy, r_spy = variables_activo(*cargar(["SPY"]), "SPY")
corte = particion(X, c_spy, r_spy)[2].index.min()          # inicio de la prueba del Tema 13
TOPES = (0.20, 0.30, 0.40)                                  # [TG14 Grupo C] (b)


def estimar(v):
    return v.mean().values * 252, LedoitWolf().fit(v.values).covariance_ * 252


def min_var(cov, tope):
    """[TG14 Grupo C] Cartera de mínima varianza con tope por activo."""
    k = len(cov); tope = max(tope, 1 / k)
    sol = minimize(lambda w: w @ cov @ w, np.full(k, 1 / k), method="SLSQP", bounds=[(0, tope)] * k,
                   constraints=[{"type": "eq", "fun": lambda w: w.sum() - 1}], options={"maxiter": 300, "ftol": 1e-12})
    w = np.clip(sol.x, 0, None)
    return w / w.sum()


def shapley_menor_vol(cov, tope):
    """[TG14 Grupo C] Juego (c): v(S) = σ_ref − σ_minvar(S), con σ_ref = volatilidad del activo más volátil del portafolio
    y v(∅) = 0. Un activo vale más cuanto más baja la volatilidad mínima alcanzable al sumarse a la coalición."""
    n = len(cov); s_ref = float(np.sqrt(np.diag(cov)).max())
    v = {(): 0.0}
    for k in range(1, n + 1):
        for S in itertools.combinations(range(n), k):
            i = list(S); c = cov[np.ix_(i, i)]; w = min_var(c, tope)
            v[S] = s_ref - float(np.sqrt(w @ c @ w))
    phi = np.zeros(n)
    for i in range(n):
        for S, vs in v.items():
            if i not in S:
                phi[i] += factorial(len(S)) * factorial(n - len(S) - 1) / factorial(n) * (v[tuple(sorted(S + (i,)))] - vs)
    return phi, v[tuple(range(n))], s_ref


def sharpe_fuera(w, datos):
    rr = datos.values @ w
    return float(rr.mean() / rr.std() * np.sqrt(252))


mu_p, cov_p = estimar(RET.loc[:corte].iloc[-756:])
fuera = RET.loc[corte:]
mu, cov = estimar(RET.iloc[-756:])
rs = np.random.default_rng(SEMILLA)
ee = np.sqrt(np.diag(cov) / 3)            # error estándar del retorno anual medio con 3 años de datos
choques = rs.normal(0, 1, (300, len(port)))
resultados, salida_opt, fichas, rankings = {}, [], [], {}
for tope in TOPES:
    w_ms = optimizar(mu_p, cov_p, tope)
    oos = []
    for nombre, w_ in [("Máximo Sharpe", w_ms), ("1/N", np.full(len(port), 1 / len(port)))]:
        oos.append({"cartera": nombre, "Sharpe en la estimación": round(float((w_ @ mu_p) / np.sqrt(w_ @ cov_p @ w_)), 4),
                    "Sharpe fuera": round(sharpe_fuera(w_, fuera), 4)})
    w = optimizar(mu, cov, tope)
    vol = float(np.sqrt(w @ cov @ w)); ret = float(w @ mu)
    rc = w * (cov @ w) / vol
    phi, v_total = shapley_sharpe(mu, cov, tope)
    if abs(phi.sum() - v_total) > 1e-6:                    # [TG14 Grupo C] T4: alt de la secuencia
        raise SystemExit(f"Tope {tope}: Σ Shapley {phi.sum():.6f} ≠ v(todos) {v_total:.6f}; no se exporta.")
    phi_v, v_total_v, s_ref = shapley_menor_vol(cov, tope)
    if abs(phi_v.sum() - v_total_v) > 1e-6:
        raise SystemExit(f"Tope {tope}: Σ Shapley (menor volatilidad) no coincide con v(todos); no se exporta.")
    sim = np.array([optimizar(mu + ch * ee, cov, tope) for ch in choques])
    tabla = pd.DataFrame({"peso %": w * 100, "retorno pp": w * mu * 100, "riesgo pp": rc * 100, "Shapley Sharpe": phi,
                          "Shapley menor vol": phi_v * 100, "p5 %": np.percentile(sim, 5, axis=0) * 100,
                          "p95 %": np.percentile(sim, 95, axis=0) * 100}, index=port)
    resultados[tope] = tabla
    rho = spearmanr(phi, phi_v).correlation
    rankings[tope] = (tabla["Shapley Sharpe"].rank(ascending=False).astype(int), tabla["Shapley menor vol"].rank(ascending=False).astype(int), rho)
    print(f"\n=== Tope {tope:.0%} por activo ===")
    print(tabla.sort_values("peso %", ascending=False).round(3).to_string())
    print(f"Sharpe {ret/vol:.4f} | Σ Shapley {phi.sum():.4f} = v(todos) {v_total:.4f} | Σ riesgo {rc.sum()*100:.4f} = volatilidad {vol*100:.4f}")
    print(f"Juego de menor volatilidad: σ_ref {s_ref*100:.2f} % | v(todos) = {v_total_v*100:.3f} pp | σ mínima alcanzable {(s_ref - v_total_v)*100:.2f} %"
          f" | Spearman entre rankings de Shapley: {rho:.3f}")
    print(pd.DataFrame(oos).to_string(index=False))
    mejor = oos[0]["Sharpe fuera"] > oos[1]["Sharpe fuera"]
    id_ = f"maxsharpe_grupo_t{int(tope*100)}"
    activos = [{"activo": a, "peso_pct": round(float(w[i] * 100), 4), "contrib_riesgo_pp": round(float(rc[i] * 100), 5),
                "contrib_retorno_pp": round(float(w[i] * mu[i] * 100), 5), "shapley_sharpe": round(float(phi[i]), 6),
                "shapley_menor_vol_pp": round(float(phi_v[i] * 100), 5), "mu_anual_pct": round(float(mu[i] * 100), 3),
                "p5_peso_pct": round(float(tabla["p5 %"].iloc[i]), 2), "p95_peso_pct": round(float(tabla["p95 %"].iloc[i]), 2)} for i, a in enumerate(port)]
    fichas.append(ficha(id_, f"Portafolio del Grupo C ({len(port)} activos) · máximo Sharpe, tope {tope:.0%}", "optimizacion", "Sharpe fuera de muestra",
                        oos[0]["Sharpe fuera"], "1/N", oos[1]["Sharpe fuera"],
                        "con señal: supera a 1/N fuera de muestra" if mejor else "sin señal demostrada: no supera a 1/N fuera de muestra",
                        version=huella(id_ + str(w.round(6).tolist()))[:12]))
    fichas[-1]["metodo_explicacion"] = "Euler exacto del riesgo y del retorno; Shapley exacto (2^n coaliciones)"
    salida_opt.append({"id": id_, "nombre": f"Portafolio del Grupo C · máximo Sharpe (tope {tope:.0%})", "tope_pct": int(tope * 100), "ventana": "756 sesiones",
                       "sharpe": round(ret / vol, 4), "valor_juego": round(v_total, 4), "retorno_pct": round(ret * 100, 4), "volatilidad_pct": round(vol * 100, 4),
                       "activos": activos, "definicion_shapley": "v(S) = Sharpe máximo al optimizar solo los activos de S (mismo tope).",
                       "juego_menor_volatilidad": {"definicion": "v(S) = σ_ref − σ mínima alcanzable con los activos de S; σ_ref = volatilidad del activo más volátil.",
                                                   "sigma_ref_pct": round(s_ref * 100, 3), "valor_juego_pp": round(v_total_v * 100, 4), "spearman_con_sharpe": round(float(rho), 3)},
                       "origen_mu": "media histórica de 756 sesiones (no pronósticos); error estándar ≈ σ/√3 por activo",
                       "fuera_de_muestra": oos})

# [TG14 Grupo C] Comparación de Euler y Shapley entre topes
print("\n=== Comparación entre topes (peso %, riesgo pp, Shapley Sharpe) ===")
comp = pd.concat({f"{int(t*100)} %": resultados[t][["peso %", "riesgo pp", "Shapley Sharpe"]] for t in TOPES}, axis=1)
print(comp.round(3).to_string())
print("\n=== Rankings de Shapley: Sharpe frente a menor volatilidad (1 = mayor aporte) ===")
print(pd.concat({f"Sharpe {int(t*100)}": rankings[t][0] for t in TOPES} | {f"MenorVol {int(t*100)}": rankings[t][1] for t in TOPES}, axis=1).to_string())

# [TG14 Grupo C] M3.4: μ alternativos, todos con tope 30 % y estimados antes de la prueba
beta = np.array([np.cov(RET.loc[:corte].iloc[-756:][a], R_SPY.loc[:corte].iloc[-756:])[0, 1] / R_SPY.loc[:corte].iloc[-756:].var() for a in port])
prima = float(R_SPY.loc[:corte].iloc[-756:].mean() * 252)
mu_capm = beta * prima
alternativas = [("μ histórico (máximo Sharpe)", optimizar(mu_p, cov_p, 0.30)), ("μ tipo CAPM (β × retorno de SPY)", optimizar(mu_capm, cov_p, 0.30)),
                ("μ 50 % histórico + 50 % CAPM", optimizar(0.5 * mu_p + 0.5 * mu_capm, cov_p, 0.30)), ("Mínima varianza (sin μ)", min_var(cov_p, 0.30)),
                ("1/N", np.full(len(port), 1 / len(port)))]
mu_alt = [{"cartera": n, "Sharpe fuera": round(sharpe_fuera(w_, fuera), 4)} for n, w_ in alternativas]
print("\n=== Prueba fuera de muestra de μ alternativos (tope 30 %, prueba desde", str(corte.date()), ") ===")
print(pd.DataFrame(mu_alt).to_string(index=False))
principal = salida_opt[1]
principal["mu_alternativos_fuera_de_muestra"] = mu_alt
guardar("m3_optimizacion.json", {"contrato": CONTRATO, "origen": "TG14 Grupo C · Misión 3", "corte": str(RET.index[-1].date()), "aviso": AVISO,
                                 "fichas": [fichas[1], fichas[0], fichas[2]], "optimizacion": [principal, salida_opt[0], salida_opt[2]]})
