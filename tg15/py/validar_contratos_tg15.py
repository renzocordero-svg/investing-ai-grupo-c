# -*- coding: utf-8 -*-
"""[TG15 Grupo C] Validador de los contratos nuevos del Tema 15 (tg15/data/): 11, 12, 13, 14 y 15.

Revisa estructura, tipos, rangos (probabilidades entre 0 y 1, porcentajes entre 0 y 100), que no haya cifras imposibles,
que los activos sean los 26 del universo, que la recomendación sea solo SUBE o BAJA y que el texto no prometa predicción.
Devuelve código 0 si todo pasa y 1 si algo falla (el workflow no publica si falla).
Uso: python tg15/py/validar_contratos_tg15.py [carpeta_contratos] [archivo_universo]"""
import json, math, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
CARP = Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ / "tg15" / "data"
UNIV = Path(sys.argv[2]) if len(sys.argv) > 2 else RAIZ / "data_real" / "01_universo_tickers.json"
universo = {a["ticker"] for a in json.load(open(UNIV, encoding="utf-8"))}
errores = []


def falla(archivo, msg):
    errores.append(f"{archivo}: {msg}")


def num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def prob(x):
    return num(x) and 0 <= x <= 1


def leer(n):
    p = CARP / n
    if not p.exists():
        falla(n, "no existe"); return None
    try:
        return json.load(open(p, encoding="utf-8"))
    except Exception as e:
        falla(n, f"JSON inválido: {e}"); return None


PROHIBIDO = ["garantiza", "asegura ganancias", "compre ya", "predice el precio"]


def texto_honesto(n, d):
    s = json.dumps(d, ensure_ascii=False).lower()
    for w in PROHIBIDO:
        if w in s: falla(n, f"texto prohibido: «{w}»")
    if "no es asesoría de inversión" not in s: falla(n, "falta el aviso «No es asesoría de inversión»")


# 11 · calidad de noticias
d = leer("11_noticias_calidad.json")
if d:
    for k in ["fecha_generacion", "fuentes", "deduplicacion", "activos", "umbral_baja_confianza", "registro_fuentes"]:
        if k not in d: falla("11", f"falta «{k}»")
    dd = d.get("deduplicacion", {})
    if not (dd.get("documentos_crudos", 0) >= dd.get("regla_titulo_exacto", 0) >= 0 and dd.get("regla_titulo_exacto", 0) >= dd.get("regla_coseno_0_9", 0) > 0):
        falla("11", "deduplicación incoherente: crudos ≥ título exacto ≥ coseno > 0")
    tk = {a["ticker"] for a in d.get("activos", [])}
    if tk != universo: falla("11", f"activos distintos del universo: faltan {sorted(universo - tk)}, sobran {sorted(tk - universo)}")
    for a in d.get("activos", []):
        if not (isinstance(a.get("documentos"), int) and a["documentos"] >= 0): falla("11", f"{a.get('ticker')}: documentos inválido")
        for c in ["pct_repeticion", "pct_ultimos_7_dias"]:
            if not (num(a.get(c)) and 0 <= a[c] <= 100): falla("11", f"{a.get('ticker')}: {c} fuera de 0–100")
        if a.get("baja_confianza") != (a.get("documentos", 0) < d.get("umbral_baja_confianza", 20)): falla("11", f"{a.get('ticker')}: marca de baja confianza incoherente")
    texto_honesto("11", d)

# 12 · señal de texto
d = leer("12_senal_texto.json")
if d:
    m = d.get("modelo", {})
    if not prob(m.get("auc_prueba")): falla("12", "auc_prueba fuera de 0–1")
    ic = m.get("auc_ic95", [])
    if not (len(ic) == 2 and prob(ic[0]) and prob(ic[1]) and ic[0] <= m.get("auc_prueba", -1) <= ic[1]): falla("12", "IC 95 % del AUC incoherente")
    if set(d.get("activos", {})) != universo: falla("12", "activos distintos del universo")
    for t, a in d.get("activos", {}).items():
        if not prob(a.get("prob_texto")): falla("12", f"{t}: prob_texto fuera de 0–1")
        if a.get("confianza") not in ("alta", "media", "baja"): falla("12", f"{t}: confianza inválida")
    f = d.get("ficha", {})
    if not (isinstance(f.get("dias_historial_validacion_prospectiva"), int) and f["dias_historial_validacion_prospectiva"] >= 1): falla("12", "falta el número de días de historial (d)")
    if "validación prospectiva" not in d.get("advertencia", "").lower(): falla("12", "la advertencia debe decir que no hay aún validación prospectiva")
    texto_honesto("12", d)

# 13 · clustering de carteras
d = leer("13_clustering_carteras.json")
if d:
    if d.get("cortes") != [0.3, 0.5, 0.7]: falla("13", "los cortes deben ser 0,3; 0,5; 0,7")
    car = d.get("carteras", {})
    if len(car) < 5: falla("13", "deben ser 5 carteras (4 del sistema + pesos iguales)")
    for n, c in car.items():
        s = sum(c["pesos"].values())
        if abs(s - 1) > 1e-4: falla("13", f"{n}: los pesos suman {s:.6f}")
        if not set(c["pesos"]) <= universo: falla("13", f"{n}: activos fuera del universo")
        for corte, mt in d.get("metricas", {}).get(n, {}).items():
            if not (1 <= mt["ENC"] <= mt["grupos"] + 1e-9): falla("13", f"{n} corte {corte}: ENC fuera de 1..grupos")
            if not (prob(mt["peso_mayor_grupo"]) and mt["peso_mayor_grupo"] <= mt["peso_dos_mayores"] + 1e-12 <= 1 + 1e-9): falla("13", f"{n} corte {corte}: pesos de grupos incoherentes")
            if not (num(mt["DR"]) and mt["DR"] >= 1 - 1e-9): falla("13", f"{n} corte {corte}: DR < 1")
    texto_honesto("13", d)

# 14 · cuatro señales
d = leer("14_recomendacion_cuatro_senales.json")
if d:
    for t, a in d.get("activos", {}).items():
        if a.get("rec3") not in ("SUBE", "BAJA") or a.get("rec4") not in ("SUBE", "BAJA"): falla("14", f"{t}: recomendación distinta de SUBE/BAJA")
        if a.get("fuerza4") not in (2, 3, 4): falla("14", f"{t}: fuerza con 4 señales fuera de 2–4")
    p = d.get("permutacion", {})
    if p.get("barajadas") != 2000 or not prob(p.get("probabilidad_azar_igual_o_mayor")): falla("14", "la permutación debe tener 2 000 barajadas y una probabilidad 0–1")
    texto_honesto("14", d)

# 15 · modelos del curso
d = leer("15_modelos_curso.json")
if d:
    for k in ["T9", "T10", "T11", "T12", "T13", "T14", "T15"]:
        if k not in d.get("modelos", {}): falla("15", f"falta el modelo {k}")
        elif "referencia" not in d["modelos"][k]: falla("15", f"{k}: falta la referencia ingenua")
    texto_honesto("15", d)

if errores:
    print("RECHAZADO"); [print(" -", e) for e in errores]; sys.exit(1)
print(f"APROBADO: contratos 11, 12, 13, 14 y 15 de {CARP} ({len(universo)} activos del universo)")
