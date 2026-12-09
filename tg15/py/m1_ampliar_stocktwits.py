# -*- coding: utf-8 -*-
"""Amplía las etiquetas reales de StockTwits (Bullish/Bearish puestas por el autor) paginando hacia atrás: 4 páginas por activo.
Salida: CSV con id, ticker, texto, etiqueta, fecha. Uso: python m1_ampliar_stocktwits.py <carpeta_salida> <prefijo yy.mm.dd>
[TG15 Grupo C] Script del docente sin cambios de lógica; solo se renombró para la carpeta py/."""
import csv, html, json, sys, time, urllib.request
import requests

SALIDA, PREFIJO = sys.argv[1], sys.argv[2]
UA = {"User-Agent": "Mozilla/5.0 (laboratorio educativo DM UNMSM; solo lectura)"}
UNIV = [a["ticker"] for a in json.load(urllib.request.urlopen(
    "https://raw.githubusercontent.com/mbaernestocr-tech/w14-investing-ai-linea-base/main/data/01_universo_tickers.json"))]
filas, vistos, errores = [], set(), []
for tk in UNIV:
    maximo = None
    for pagina in range(4):
        try:
            r = requests.get(f"https://api.stocktwits.com/api/2/streams/symbol/{tk}.json", params={"max": maximo} if maximo else {}, headers=UA, timeout=25)
            if r.status_code != 200:
                errores.append((tk, pagina, r.status_code)); break
            j = r.json(); msgs = j.get("messages", [])
            if not msgs: break
            for m in msgs:
                if m["id"] in vistos: continue
                vistos.add(m["id"])
                et = ((m.get("entities") or {}).get("sentiment") or {}).get("basic", "") or ""
                filas.append({"id": m["id"], "ticker": tk, "texto": " ".join(html.unescape(m.get("body", "")).split()), "etiqueta": et, "fecha_utc": m.get("created_at", "")})
            maximo = min(m["id"] for m in msgs) - 1
        except Exception as ex:
            errores.append((tk, pagina, str(ex)[:50])); break
        time.sleep(0.6)
ruta = f"{SALIDA}/{PREFIJO}.stocktwits_mensajes_26_activos.csv"
with open(ruta, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=["id", "ticker", "texto", "etiqueta", "fecha_utc"]); w.writeheader(); w.writerows(filas)
etq = sum(1 for x in filas if x["etiqueta"])
print("OK", ruta, len(filas), "mensajes |", etq, "con etiqueta Bullish/Bearish | errores:", errores[:6])
