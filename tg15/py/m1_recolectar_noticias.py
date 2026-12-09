# -*- coding: utf-8 -*-
"""Recolector multi-fuente de noticias y mensajes para los 26 activos de Investing AI (foto real del día).
Fuentes: Yahoo Finance RSS, Google News RSS, Bing News RSS, StockTwits (cashtag, con etiqueta Bullish/Bearish de usuarios),
Hacker News (Algolia), GDELT DOC 2.0 (subconjunto, 1 consulta cada 6 s), MarketWatch, CNBC y Seeking Alpha. (SEC EDGAR se omitió: exige un User-Agent con correo de contacto verificable.)
Salida: CSV de documentos asignados a un activo + JSON de metadatos. Uso: python m1_recolectar_noticias.py <carpeta_salida>

[TG15 Grupo C] Cambios respecto del script del docente:
  (a) Fuente nueva: SEC EDGAR (API oficial data.sec.gov, presentaciones recientes por empresa). Es información pública del gobierno de EE. UU.
      (dominio público). Su política de acceso justo pide un User-Agent con correo de contacto y como máximo 10 consultas por
      segundo; aquí se hace 1 consulta cada 0,5 s. El correo se lee de la variable de entorno SEC_CONTACTO y no se guarda en
      ninguna salida. Si falta, la fuente se registra como omitida y el proceso sigue (rama «fuente falla»).
  (b) Además del CSV deduplicado por título exacto se guarda el CSV CRUDO (sin deduplicar) para que m1_calidad_noticias.py
      compare la regla de título exacto con la de casi duplicados (coseno > 0,9).
  (c) Se guarda robots.txt de cada dominio consultado (código HTTP y si tiene reglas Disallow) en el JSON de metadatos."""
import csv, hashlib, html, json, re, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone
import feedparser, requests

SALIDA = sys.argv[1] if len(sys.argv) > 1 else "."
HOY = datetime.now(timezone.utc).strftime("%y.%m.%d")
UA = {"User-Agent": "Mozilla/5.0 (laboratorio educativo DM UNMSM; solo lectura)"}
UNIVERSO = json.load(urllib.request.urlopen(
    "https://raw.githubusercontent.com/mbaernestocr-tech/w14-investing-ai-linea-base/main/data/01_universo_tickers.json"))
# Variantes del nombre por activo: lo que un titular puede decir en lugar del ticker
VARIANTES = {
    "AAPL": ["Apple", "iPhone"], "MSFT": ["Microsoft", "Azure"], "GOOGL": ["Alphabet", "Google"], "AMZN": ["Amazon", "AWS"],
    "NVDA": ["Nvidia", "NVIDIA"], "META": ["Meta Platforms", "Facebook", "Instagram"], "TSLA": ["Tesla", "Elon Musk"],
    "BVN": ["Buenaventura"], "FSM": ["Fortuna Mining", "Fortuna Silver"], "SCCO": ["Southern Copper"], "BHP": ["BHP"],
    "B": ["Barrick"], "XLK": ["Technology Select Sector"], "XLF": ["Financial Select Sector"], "XLE": ["Energy Select Sector"],
    "XLV": ["Health Care Select Sector"], "XLY": ["Consumer Discretionary Select"], "XLP": ["Consumer Staples Select"],
    "XLI": ["Industrial Select Sector"], "XLU": ["Utilities Select Sector"], "XLB": ["Materials Select Sector"],
    "XLRE": ["Real Estate Select Sector"], "XLC": ["Communication Services Select"], "SPY": ["S&P 500", "SPDR S&P"],
    "QQQ": ["Nasdaq-100", "Nasdaq 100", "Invesco QQQ"], "EPU": ["iShares MSCI Peru", "Peru ETF"],
}
GDELT_TICKERS = ["NVDA", "AAPL", "TSLA", "BVN", "FSM", "SCCO"]
HN_TICKERS = ["NVDA", "AAPL", "MSFT", "TSLA", "AMZN", "META", "GOOGL"]


def detectar(ticker, texto):
    """Devuelve la variante con la que el texto menciona al activo: cashtag, hashtag, ticker o nombre."""
    t = texto or ""
    if re.search(r"\$" + re.escape(ticker) + r"\b", t): return "cashtag"
    if re.search(r"#" + re.escape(ticker) + r"\b", t, re.I): return "hashtag"
    if len(ticker) > 1 and re.search(r"(?<![A-Za-z0-9])" + re.escape(ticker) + r"(?![A-Za-z0-9])", t): return "ticker"
    for v in VARIANTES.get(ticker, []):
        if re.search(r"(?<![A-Za-z])" + re.escape(v) + r"(?![A-Za-z])", t, re.I): return "nombre"
    return ""


def limpiar(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()


docs, log = [], []


def agregar(fuente, familia, ticker_consulta, titulo, resumen, enlace, fecha, etiqueta="", asignar_por_texto=False):
    texto = f"{titulo} {resumen}"
    objetivos = [t for t in VARIANTES if detectar(t, texto)] if asignar_por_texto else [ticker_consulta]
    for tk in objetivos:
        v = detectar(tk, texto) or ("consulta" if tk == ticker_consulta else "")
        docs.append({"fuente": fuente, "familia": familia, "ticker": tk, "variante": v, "titulo": limpiar(titulo)[:300],
                     "resumen": limpiar(resumen)[:500], "enlace": enlace, "fecha_utc": fecha, "etiqueta_usuario": etiqueta})


def rss(url):
    r = requests.get(url, headers=UA, timeout=25)
    return feedparser.parse(r.content)


for a in UNIVERSO:
    tk, nombre = a["ticker"], a["nombre"]
    q = urllib.parse.quote(f'"{VARIANTES[tk][0]}" OR ${tk} stock')
    for fuente, url in [("Yahoo Finance RSS", f"https://feeds.finance.yahoo.com/rss/2.0/headline?s={tk}&region=US&lang=en-US"),
                        ("Google News RSS", f"https://news.google.com/rss/search?q={q}&hl=en&gl=US&ceid=US:en"),
                        ("Bing News RSS", f"https://www.bing.com/news/search?q={urllib.parse.quote(VARIANTES[tk][0] + ' stock')}&format=rss")]:
        try:
            f = rss(url); n = 0
            for e in f.entries[:25]:
                agregar(fuente, "noticia", tk, e.get("title", ""), e.get("summary", ""), e.get("link", ""), e.get("published", ""))
                n += 1
            log.append((fuente, tk, n))
        except Exception as ex:
            log.append((fuente, tk, f"ERROR {str(ex)[:60]}"))
        time.sleep(0.4)
    try:  # StockTwits: mensajes con el cashtag; algunos traen etiqueta Bullish/Bearish puesta por el autor
        j = requests.get(f"https://api.stocktwits.com/api/2/streams/symbol/{tk}.json", headers=UA, timeout=25).json()
        n = 0
        for m in j.get("messages", [])[:30]:
            et = ((m.get("entities") or {}).get("sentiment") or {}).get("basic", "") or ""
            agregar("StockTwits", "social", tk, m.get("body", ""), "", f"https://stocktwits.com/message/{m.get('id')}",
                    m.get("created_at", ""), et); n += 1
        log.append(("StockTwits", tk, n))
    except Exception as ex:
        log.append(("StockTwits", tk, f"ERROR {str(ex)[:60]}"))
    time.sleep(0.4)

for tk in HN_TICKERS:  # Hacker News: foro técnico (cobertura de empresas tecnológicas)
    try:
        j = requests.get("https://hn.algolia.com/api/v1/search_by_date", params={"query": VARIANTES[tk][0], "tags": "story", "hitsPerPage": 20},
                         headers=UA, timeout=25).json()
        for h in j.get("hits", []):
            agregar("Hacker News", "foro", tk, h.get("title") or "", h.get("story_text") or "", h.get("url") or f"https://news.ycombinator.com/item?id={h.get('objectID')}",
                    h.get("created_at", ""))
        log.append(("Hacker News", tk, len(j.get("hits", []))))
    except Exception as ex:
        log.append(("Hacker News", tk, f"ERROR {str(ex)[:60]}"))
    time.sleep(0.5)

for tk in GDELT_TICKERS:  # GDELT: periódicos de todo el mundo (1 consulta cada 5 s según su política)
    try:
        qq = urllib.parse.quote(f'"{VARIANTES[tk][0]}" sourcelang:eng')
        r = requests.get(f"https://api.gdeltproject.org/api/v2/doc/doc?query={qq}&mode=artlist&maxrecords=25&format=json&timespan=14d", headers=UA, timeout=40)
        if r.status_code != 200: log.append(("GDELT DOC 2.0", tk, f"HTTP {r.status_code}")); time.sleep(8); continue
        arts = r.json().get("articles", []) if r.status_code == 200 and r.text.startswith("{") else []
        for a in arts:
            agregar("GDELT DOC 2.0", "noticia", tk, a.get("title", ""), a.get("domain", ""), a.get("url", ""), a.get("seendate", ""))
        log.append(("GDELT DOC 2.0", tk, len(arts)))
    except Exception as ex:
        log.append(("GDELT DOC 2.0", tk, f"ERROR {str(ex)[:60]}"))
    time.sleep(6)

# Portadas generales: una noticia puede mencionar a varios activos; se asigna por coincidencia de texto
for fuente, url in [("MarketWatch RSS", "https://feeds.marketwatch.com/marketwatch/topstories/"),
                    ("CNBC RSS", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10001147"),
                    ("CNBC Investing RSS", "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069"),
                    ("Seeking Alpha RSS", "https://seekingalpha.com/api/sa/combined/NVDA.xml")]:
    try:
        f = rss(url); n0 = len(docs)
        for e in f.entries:
            agregar(fuente, "noticia", "", e.get("title", ""), e.get("summary", ""), e.get("link", ""), e.get("published", e.get("updated", "")), asignar_por_texto=True)
        log.append((fuente, "(general)", f"{len(f.entries)} entradas, {len(docs) - n0} asignadas"))
    except Exception as ex:
        log.append((fuente, "(general)", f"ERROR {str(ex)[:60]}"))
    time.sleep(0.5)

# [TG15 Grupo C] (a) Fuente nueva: SEC EDGAR (8-K, 6-K, 10-Q, etc.). Solo empresas: los ETF no presentan estos formularios.
import os
CONTACTO = os.environ.get("SEC_CONTACTO", "").strip()
EDGAR_TICKERS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "BVN", "FSM", "SCCO", "BHP", "B"]
if not CONTACTO or "@" not in CONTACTO:
    log.append(("SEC EDGAR", "(todas)", "OMITIDA: falta SEC_CONTACTO (correo) que exige su política de acceso"))
else:
    UA_SEC = {"User-Agent": f"Laboratorio educativo DM UNMSM {CONTACTO}", "Accept-Encoding": "gzip, deflate"}
    # API oficial de EDGAR (data.sec.gov): primero la tabla ticker -> CIK, luego las presentaciones recientes de cada empresa
    try:
        tabla_cik = requests.get("https://www.sec.gov/files/company_tickers.json", headers=UA_SEC, timeout=25).json()
        CIK = {v["ticker"].upper(): int(v["cik_str"]) for v in tabla_cik.values()}
    except Exception as ex:
        CIK = {}; log.append(("SEC EDGAR", "(tabla CIK)", f"ERROR {str(ex)[:60]}"))
    for tk in EDGAR_TICKERS:
        if tk not in CIK:
            log.append(("SEC EDGAR", tk, "sin CIK")); continue
        try:
            r = requests.get(f"https://data.sec.gov/submissions/CIK{CIK[tk]:010d}.json", headers=UA_SEC, timeout=25)
            if r.status_code != 200:
                log.append(("SEC EDGAR", tk, f"HTTP {r.status_code}")); time.sleep(0.5); continue
            j = r.json(); rec = j.get("filings", {}).get("recent", {}); n = 0
            for i in range(min(20, len(rec.get("form", [])))):
                forma, fecha = rec["form"][i], rec["filingDate"][i]
                desc = (rec.get("primaryDocDescription") or [""] * 20)[i] or ""
                acc = rec["accessionNumber"][i].replace("-", "")
                enlace = f"https://www.sec.gov/Archives/edgar/data/{CIK[tk]}/{acc}/{rec['primaryDocument'][i]}"
                agregar("SEC EDGAR", "comunicado", tk, f"{j.get('name', VARIANTES[tk][0])} files {forma} {desc}".strip(), "", enlace, fecha)
                n += 1
            log.append(("SEC EDGAR", tk, n))
        except Exception as ex:
            log.append(("SEC EDGAR", tk, f"ERROR {str(ex)[:60]}"))
        time.sleep(0.5)

# [TG15 Grupo C] (c) robots.txt de los dominios usados
ROBOTS = {}
for dom in ["https://feeds.finance.yahoo.com", "https://news.google.com", "https://www.bing.com", "https://api.stocktwits.com",
            "https://hn.algolia.com", "https://api.gdeltproject.org", "https://feeds.marketwatch.com", "https://search.cnbc.com",
            "https://seekingalpha.com", "https://www.sec.gov", "https://data.sec.gov"]:
    try:
        rr = requests.get(dom + "/robots.txt", headers=UA if "sec.gov" not in dom else {"User-Agent": f"Laboratorio educativo DM UNMSM {CONTACTO or 'sin-contacto'}"}, timeout=15)
        ROBOTS[dom] = {"http": rr.status_code, "tiene_disallow": "Disallow:" in rr.text,
                       "bloquea_cgi_bin": "/cgi-bin" in rr.text and "Disallow: /cgi-bin" in rr.text}
    except Exception as ex:
        ROBOTS[dom] = {"http": "error", "detalle": str(ex)[:60]}

# [TG15 Grupo C] (b) Respaldo crudo (antes de deduplicar)
campos_crudo = ["fuente", "familia", "ticker", "variante", "titulo", "resumen", "enlace", "fecha_utc", "etiqueta_usuario"]
with open(f"{SALIDA}/{HOY}.noticias_crudas_26_activos.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=campos_crudo, extrasaction="ignore"); w.writeheader(); w.writerows(docs)

# Deduplicación por (ticker, título normalizado)
vistos, finales = set(), []
for d in docs:
    clave = (d["ticker"], re.sub(r"[^a-z0-9]+", " ", d["titulo"].lower()).strip()[:120])
    if not clave[1] or clave in vistos: continue
    vistos.add(clave); d["id"] = hashlib.sha1("|".join(clave).encode()).hexdigest()[:10]; finales.append(d)
campos = ["id", "fuente", "familia", "ticker", "variante", "titulo", "resumen", "enlace", "fecha_utc", "etiqueta_usuario"]
ruta = f"{SALIDA}/{HOY}.noticias_26_activos.csv"
with open(ruta, "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=campos); w.writeheader(); w.writerows(finales)
meta = {"generado_utc": datetime.now(timezone.utc).isoformat(), "documentos_crudos": len(docs), "documentos_unicos": len(finales),
        "por_fuente": {}, "por_ticker": {}, "registro": [list(map(str, x)) for x in log], "robots_txt": ROBOTS}
for d in finales:
    meta["por_fuente"][d["fuente"]] = meta["por_fuente"].get(d["fuente"], 0) + 1
    meta["por_ticker"][d["ticker"]] = meta["por_ticker"].get(d["ticker"], 0) + 1
json.dump(meta, open(f"{SALIDA}/{HOY}.noticias_meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("OK", ruta, len(finales), "documentos únicos de", len(docs), "crudos"); print(meta["por_fuente"])
