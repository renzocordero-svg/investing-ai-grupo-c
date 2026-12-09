# TG15 Grupo C · Fuente nueva SEC EDGAR (Misión 1, modificación a). Pegue esta celda en Colab y ejecútela.
# Descarga las presentaciones recientes de las 12 empresas del universo con la API oficial data.sec.gov.
# El correo solo va en la cabecera User-Agent (lo exige la política de acceso de la SEC) y NO se guarda en el CSV.
import requests, time, csv, json
from datetime import datetime, timezone
CORREO = input("Correo de contacto para la SEC: ").strip()
UA = {"User-Agent": f"Laboratorio educativo DM UNMSM {CORREO}", "Accept-Encoding": "gzip, deflate"}
NOMBRE = {"AAPL": "Apple", "MSFT": "Microsoft", "GOOGL": "Alphabet", "AMZN": "Amazon", "NVDA": "Nvidia", "META": "Meta Platforms",
          "TSLA": "Tesla", "BVN": "Buenaventura", "FSM": "Fortuna Mining", "SCCO": "Southern Copper", "BHP": "BHP", "B": "Barrick"}
cik = {v["ticker"].upper(): int(v["cik_str"]) for v in requests.get("https://www.sec.gov/files/company_tickers.json", headers=UA, timeout=25).json().values()}
robots = requests.get("https://www.sec.gov/robots.txt", headers=UA, timeout=15)
filas, registro = [], []
for tk in NOMBRE:
    if tk not in cik:
        registro.append(["SEC EDGAR", tk, "sin CIK"]); continue
    r = requests.get(f"https://data.sec.gov/submissions/CIK{cik[tk]:010d}.json", headers=UA, timeout=25)
    if r.status_code != 200:
        registro.append(["SEC EDGAR", tk, f"HTTP {r.status_code}"]); time.sleep(0.5); continue
    j = r.json(); rec = j["filings"]["recent"]; n = min(20, len(rec["form"]))
    for i in range(n):
        acc = rec["accessionNumber"][i].replace("-", "")
        desc = (rec.get("primaryDocDescription") or [""] * n)[i] or ""
        filas.append({"fuente": "SEC EDGAR", "familia": "comunicado", "ticker": tk, "variante": "consulta",
                      "titulo": f"{j.get('name', NOMBRE[tk])} files {rec['form'][i]} {desc}".strip(), "resumen": "",
                      "enlace": f"https://www.sec.gov/Archives/edgar/data/{cik[tk]}/{acc}/{rec['primaryDocument'][i]}",
                      "fecha_utc": rec["filingDate"][i], "etiqueta_usuario": ""})
    registro.append(["SEC EDGAR", tk, str(n)]); time.sleep(0.5)
with open("sec_edgar_documentos.csv", "w", newline="", encoding="utf-8-sig") as f:
    w = csv.DictWriter(f, fieldnames=list(filas[0])); w.writeheader(); w.writerows(filas)
json.dump({"generado_utc": datetime.now(timezone.utc).isoformat(), "registro": registro,
           "robots_txt": {"http": robots.status_code, "tiene_disallow": "Disallow:" in robots.text}},
          open("sec_edgar_meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(len(filas), "documentos |", registro)
from google.colab import files; files.download("sec_edgar_documentos.csv"); files.download("sec_edgar_meta.json")
