# -*- coding: utf-8 -*-
"""Misión 4 (TG14): monitoreo calibrado, auditoría y publicación. Une m1, m2 y m3 en un solo contrato, lo valida y lo publica.
Uso: python m4_monitoreo_y_publicacion.py BVN,SCCO,AAPL     (el primero es el activo principal del semáforo)
Salidas: investing_ai_transparencia.json, predicciones_log.jsonl, registro_modelos.jsonl, semaforo.json, historial_predicciones.json

Cambios del Grupo C (marcados con [TG14 Grupo C]):
 (a) monitorea 3 activos del grupo: BVN (principal), SCCO y AAPL;
 (b) umbral calibrado con el percentil 90 además del 95, y comparación de falsas alarmas y degradaciones sin alarma;
 (c) registra las predicciones del módulo de Clasificación con la versión del modelo (la misma de su ficha), sus variables,
     sus razones (top-3 |SHAP|) y una cadena de huellas SHA-256; prueba de reproducción y prueba de detección de una alteración;
 (d) la publicación la hace el flujo .github/workflows/publicar-transparencia.yml, que corre este script y publica solo si el
     validador aprueba;
 + artefacto semaforo.json (lo lee el flujo para emitir la alerta cuando el estado pasa a ROJO), registro de modelos en JSONL,
   huellas de los datos, recomendaciones del TG13 y contradicciones explicadas entre Clasificación y Optimizador."""
import copy
import joblib
from datetime import datetime, timezone
from comun_t14 import *
from validar_contrato_transparencia import validar

activos = argumentos("BVN,SCCO,AAPL")                                   # [TG14 Grupo C] (a)
tablas = cargar(activos)
REGLA = ("ROJO: 3 o más variables sobre su umbral calibrado o habilidad Brier <= 0 en el último trimestre etiquetado; "
         "ÁMBAR: 1 o 2 variables sobre su umbral; VERDE: ninguna. Umbral de cada variable: percentil 95 del PSI de los "
         "trimestres del entrenamiento frente a todo el entrenamiento. Las etiquetas llegan con 22 sesiones de retraso.")


def eventos(trims, clave):
    """Falsas alarmas: trimestre con alarma y habilidad > 0. Degradaciones sin alarma: sin alarma y habilidad <= 0."""
    fa = [x["trimestre"] for x in trims if x[clave] > 0 and x["habilidad_brier"] > 0]
    sil = [x["trimestre"] for x in trims if x[clave] == 0 and x["habilidad_brier"] <= 0]
    det = [x["trimestre"] for x in trims if x[clave] > 0 and x["habilidad_brier"] <= 0]
    return fa, sil, det


def monitorear(t):
    X, cierre, r = variables_activo(*tablas, t)
    datos, ent, pru, _ = particion(X, cierre, r)
    VARS = list(X.columns)
    m = modelo_vol().fit(ent[VARS], ent["alta_vol"])
    version = huella(f"vol_{t}" + str(m.get_params()) + huella(pd.util.hash_pandas_object(X, index=True).values.tobytes()))[:12]
    q_ent = ent.index.to_period("Q")
    psi_ent = pd.DataFrame({v: {str(q): psi(ent[v], ent[v][q_ent == q]) for q in sorted(set(q_ent)) if (q_ent == q).sum() >= 40} for v in VARS})
    u95, u90 = psi_ent.quantile(0.95), psi_ent.quantile(0.90)                # [TG14 Grupo C] (b)
    ult = X.dropna().iloc[-63:]
    estado_v = []
    for v in VARS:
        valor = psi(ent[v], ult[v])
        estado_v.append({"variable": v, "psi_63": round(valor, 4), "umbral": round(float(u95[v]), 4), "umbral_p90": round(float(u90[v]), 4),
                         "alarma": bool(valor > u95[v]), "alarma_p90": bool(valor > u90[v])})
    p = pd.Series(m.predict_proba(pru[VARS])[:, 1], index=pru.index)
    tasa = float(ent["alta_vol"].mean()); trims = []
    for q in sorted(set(pru.index.to_period("Q"))):
        s = pru.index.to_period("Q") == q
        if s.sum() < 20:
            continue
        y_, p_ = pru.loc[s, "alta_vol"], p[s]
        hab = 1 - brier_score_loss(y_, p_) / brier_score_loss(y_, np.full(len(y_), tasa))
        xq = X.loc[X.index.to_period("Q") == q]
        psis = {v: psi(ent[v], xq[v].dropna()) for v in VARS}
        trims.append({"trimestre": str(q), "sesiones": int(s.sum()), "variables_en_alarma": int(sum(psis[v] > u95[v] for v in VARS)),
                      "variables_en_alarma_p90": int(sum(psis[v] > u90[v] for v in VARS)), "habilidad_brier": round(float(hab), 4),
                      "auc": round(float(roc_auc_score(y_, p_)), 4) if y_.nunique() == 2 else None})
    n_al = sum(e["alarma"] for e in estado_v)
    ultimo = [x for x in trims if x["sesiones"] >= 40][-1]
    estado = "ROJO" if (n_al >= 3 or ultimo["habilidad_brier"] <= 0) else ("ÁMBAR" if n_al else "VERDE")
    fa95, sil95, det95 = eventos(trims, "variables_en_alarma")
    fa90, sil90, det90 = eventos(trims, "variables_en_alarma_p90")
    print(f"\n=== Monitoreo {t} (modelo vol_{t}, versión {version}) ===")
    print(f"{n_al} variables sobre p95 ({sum(e['alarma_p90'] for e in estado_v)} sobre p90) | último trimestre etiquetado {ultimo['trimestre']} "
          f"(habilidad {ultimo['habilidad_brier']:.3f}) | ESTADO {estado} | VIX del corte {X['vix'].iloc[-1]:.2f}")
    print(pd.DataFrame(trims).to_string(index=False))
    comp = pd.DataFrame([["p95", len(fa95), len(sil95), len(det95), ", ".join(sil95) or "—"], ["p90", len(fa90), len(sil90), len(det90), ", ".join(sil90) or "—"]],
                        columns=["umbral", "falsas alarmas", "degradaciones sin alarma", "degradaciones detectadas", "trimestres sin alarma y habilidad <= 0"])
    print(comp.to_string(index=False))
    mon = {"activo": t, "modelo": f"vol_{t}", "version_modelo": version, "estado": estado, "vix_corte": round(float(X["vix"].iloc[-1]), 2),
           "ultimo_trimestre": ultimo["trimestre"], "variables": estado_v, "trimestres": trims,
           "comparacion_umbral": {"p95": {"falsas_alarmas": fa95, "sin_alarma": sil95, "detectadas": det95},
                                  "p90": {"falsas_alarmas": fa90, "sin_alarma": sil90, "detectadas": det90}},
           "lectura": ("VERDE no significa mercado en calma: el semáforo vigila el modelo, no el mercado. " if estado == "VERDE" else "")
           + (f"Hubo trimestres peores que la tasa base sin ninguna alarma: {', '.join(sil95)}." if sil95 else "")}
    return mon, m, X, VARS, version


monitoreos, modelos = [], {}
for t in activos:
    mon, m, X, VARS, version = monitorear(t)
    monitoreos.append(mon); modelos[t] = (m, X, VARS, version)

# [TG14 Grupo C] (c) registro de predicciones del módulo de Clasificación, con cadena de huellas
os.makedirs("modelos", exist_ok=True)
huellas_modelos, registros, previo = [], [], "0" * 64


def sellar(reg, previo):
    reg = dict(reg, hash_previo=previo)
    reg["hash"] = huella(json.dumps(reg, sort_keys=True, ensure_ascii=False))
    return reg


for t in activos:
    m, X, VARS, version = modelos[t]
    ruta = f"modelos/vol_{t}.joblib"; joblib.dump(m, ruta); h = huella(open(ruta, "rb").read())
    huellas_modelos.append({"nombre": ruta, "sha256": h})
    ult = X.dropna().iloc[-10:]
    phi, base = shap_arboles(m, ult)
    for fecha, fila in ult.iterrows():
        reg = sellar({"fecha": str(fecha.date()), "activo": t, "modulo": "Clasificación · alta volatilidad (XGBoost)", "modelo": f"vol_{t}",
                      "version": version, "sha256_modelo": h, "variables": {k: float(v) for k, v in fila.items()},
                      "probabilidad": float(m.predict_proba(fila.to_frame().T)[0, 1]),
                      "razones": [{"variable": v, "shap": round(float(phi.loc[fecha, v]), 4)} for v in phi.loc[fecha].abs().nlargest(3).index]}, previo)
        registros.append(reg); previo = reg["hash"]
with open("predicciones_log.jsonl", "w", encoding="utf-8") as f:
    for reg in registros:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")


def verificar_cadena(regs):
    """Devuelve la primera posición donde la cadena se rompe, o None si está íntegra."""
    previo = "0" * 64
    for i, reg in enumerate(regs):
        cuerpo = {k: v for k, v in reg.items() if k != "hash"}
        if reg.get("hash_previo") != previo or huella(json.dumps(cuerpo, sort_keys=True, ensure_ascii=False)) != reg.get("hash"):
            return i
        previo = reg["hash"]
    return None


regs = [json.loads(l) for l in open("predicciones_log.jsonl", encoding="utf-8")]
fallos = []
for g in regs:                                                            # prueba de reproducción
    ruta = f"modelos/{g['modelo']}.joblib"
    if huella(open(ruta, "rb").read()) != g["sha256_modelo"]:
        fallos.append((g["fecha"], g["activo"], "huella del modelo")); continue
    mm = joblib.load(ruta)
    if abs(mm.predict_proba(pd.DataFrame([g["variables"]])[modelos[g["activo"]][2]])[0, 1] - g["probabilidad"]) > 1e-12:
        fallos.append((g["fecha"], g["activo"], "probabilidad"))
reprod = not fallos and verificar_cadena(regs) is None
print(f"\nAuditoría: {len(regs)} predicciones reproducidas y cadena íntegra: {'SÍ' if reprod else 'NO ' + str(fallos)}")
alterados = copy.deepcopy(regs)                                           # prueba de detección de una alteración
alterados[12]["probabilidad"] = round(alterados[12]["probabilidad"] + 0.05, 6)
pos = verificar_cadena(alterados)
detecta = pos == 12
print(f"Prueba de alteración: se cambió la probabilidad del registro 13 ({alterados[12]['activo']} {alterados[12]['fecha']}) en +0,05 → "
      f"{'DETECTADA en el registro ' + str(pos + 1) if pos is not None else 'NO detectada'}")
with open("predicciones_log_alterado_prueba.jsonl", "w", encoding="utf-8") as f:
    for reg in alterados:
        f.write(json.dumps(reg, ensure_ascii=False) + "\n")

# unir las misiones
union = {"contrato": CONTRATO, "origen": f"TG14 Grupo C (monitoreo: {', '.join(activos)})", "corte": str(modelos[activos[0]][1].dropna().index[-1].date()),
         "aviso": AVISO, "fichas": [], "explicaciones": [], "optimizacion": []}
for archivo in ("m1_clasificacion.json", "m2_regresion.json", "m3_optimizacion.json"):
    if os.path.exists(archivo):
        d = json.load(open(archivo, encoding="utf-8"))
        for k in ("fichas", "explicaciones", "optimizacion"):
            union[k] += d.get(k, [])
    else:
        print("AVISO: falta", archivo, "(ejecute la misión correspondiente)")
principal = monitoreos[0]
union["monitoreo"] = {"estado": principal["estado"], "activo": principal["activo"], "regla": REGLA, "variables": principal["variables"],
                      "trimestres": principal["trimestres"], "lectura": principal["lectura"], "retraso_etiquetas": "22 sesiones",
                      "activos": monitoreos}
# [TG14 Grupo C] recomendaciones del TG13 y contradicciones con el Optimizador
recs = pd.read_csv("tg13_recomendaciones_5_sesiones.csv")
opt = union["optimizacion"][0] if union["optimizacion"] else None
pesos = {a["activo"]: a["peso_pct"] for a in opt["activos"]} if opt else {}
contradicciones = []
for _, rr in recs.iterrows():
    w = pesos.get(rr["activo"])
    if w is None:
        continue
    if (rr["señal"] == "EVITAR" and w >= 10) or (rr["señal"] == "COMPRAR" and w < 1):
        contradicciones.append({"activo": rr["activo"], "clasificacion": rr["señal"], "peso_optimizador_pct": round(float(w), 2),
                                "explicacion": ("Responden preguntas distintas. Clasificación: ¿estará este activo entre los que más suben en las próximas "
                                                "5 sesiones? (ranking entre 10 activos, AUC 0,50: indistinguible del azar). Optimizador: ¿qué mezcla tuvo el "
                                                "mejor retorno por unidad de riesgo en los últimos 3 años? (pesa la baja volatilidad y la baja correlación). "
                                                "Ninguna de las dos es una orden de compra o venta.")})
union["recomendaciones"] = {"fuente": "TG13 Grupo C · Misión 4 (corte 19-nov-2026, horizonte 5 sesiones)", "auc_ranking": 0.500,
                            "aviso": "La selección no se distingue del azar (AUC de ranking 0,50 en walk-forward). No es asesoría de inversión.",
                            "items": [{"activo": rr["activo"], "nombre": rr["nombre"], "senal": rr["señal"], "p_conjunto": float(rr["Conjunto"])} for _, rr in recs.iterrows()],
                            "contradicciones": contradicciones}
union["auditoria"] = {"reproduccion": {"ok": reprod, "registros": len(regs), "fallos": [list(x) for x in fallos]},
                      "alteracion": {"registro_alterado": 13, "detectada": detecta, "posicion_detectada": None if pos is None else pos + 1},
                      "cadena": {"algoritmo": "SHA-256 de cada registro con la huella del anterior", "ultima_huella": registros[-1]["hash"]},
                      "huellas": [{"nombre": h["nombre"], "sha256": h["sha256"][:16]} for h in huellas_modelos + huellas_datos()],
                      "versiones": {"python": sys.version.split()[0], "numpy": np.__version__, "pandas": pd.__version__,
                                    "scikit-learn": __import__("sklearn").__version__, "xgboost": xgb.__version__, "semilla": SEMILLA},
                      "politica_reentrenamiento": "Reentrenar cuando el semáforo pase a ROJO o cada trimestre, lo que ocurra primero; "
                                                  "la nueva versión se publica solo si el validador aprueba y su ficha supera a la referencia."}
errores = validar(union)
if errores or not reprod or not detecta:
    print("El contrato NO pasa la validación:", errores[:10], "| reproducción:", reprod, "| alteración detectada:", detecta); sys.exit(1)
guardar("investing_ai_transparencia.json", union)
# [TG14 Grupo C] artefactos para el sitio y el flujo
ahora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
guardar("semaforo.json", {"generado": ahora, "corte": union["corte"], "regla": REGLA,
                          "activos": [{"activo": x["activo"], "estado": x["estado"], "ultimo_trimestre": x["ultimo_trimestre"]} for x in monitoreos],
                          "estado_peor": "ROJO" if any(x["estado"] == "ROJO" for x in monitoreos) else ("ÁMBAR" if any(x["estado"] == "ÁMBAR" for x in monitoreos) else "VERDE")})
guardar("historial_predicciones.json", {"aviso": AVISO, "corte": union["corte"], "registros": registros})
with open("registro_modelos.jsonl", "w", encoding="utf-8") as f:
    for fi in union["fichas"]:
        f.write(json.dumps({"fecha_registro": ahora, "id": fi["id"], "version": fi["version"], "familia": fi["familia"], "metrica": fi["metrica"],
                            "referencia": fi["referencia"], "veredicto": fi["veredicto"], "semilla": SEMILLA}, ensure_ascii=False) + "\n")
print("Escrito: registro_modelos.jsonl |", len(union["fichas"]), "modelos registrados")
