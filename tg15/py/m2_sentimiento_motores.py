# -*- coding: utf-8 -*-
"""[TG15 Grupo C] Misión 2 · Cinco motores de sentimiento contra la etiqueta del autor (StockTwits Bullish/Bearish).

Motores 1 a 4 (Guía 3): VADER, Loughran-McDonald, FinBERT (ProsusAI/finbert) y un LLM libre (Qwen2.5-0.5B-Instruct).
(a) Motor 5 agregado por el grupo: DistilRoBERTa ajustado a noticias financieras
    (mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis, Hugging Face, gratuito).
Métricas: cobertura (fracción en que el motor opina positivo o negativo), exactitud balanceada sobre lo que opina,
tiempo total y tasa base. También cuenta los mensajes en que los motores se contradicen.
Además puntúa con FinBERT los titulares de noticias deduplicados (sentimiento medio por activo para el sitio).
Uso: python m2_sentimiento_motores.py <carpeta> <prefijo yy.mm.dd>"""
import torch  # primero, por el error de DLL de Windows
import json, re, sys, time
from datetime import datetime, timezone
import numpy as np, pandas as pd
from sklearn.metrics import balanced_accuracy_score, accuracy_score, f1_score

CARPETA, PREFIJO = sys.argv[1], sys.argv[2]
torch.manual_seed(2026); np.random.seed(2026)
DISP = 0 if torch.cuda.is_available() else -1

st = pd.read_csv(f"{CARPETA}/{PREFIJO}.stocktwits_mensajes_26_activos.csv", encoding="utf-8-sig").fillna("")
ev = st[st["etiqueta"].isin(["Bullish", "Bearish"])].copy()
ev = ev[ev["texto"].str.len() >= 25].drop_duplicates("texto").reset_index(drop=True)
ev["real"] = ev["etiqueta"].map({"Bullish": "positive", "Bearish": "negative"})
tasa_base = float(ev["real"].value_counts(normalize=True).max())
print("Mensajes etiquetados:", len(ev), "| tasa base:", round(tasa_base, 3))
tiempos = {}

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer
t0 = time.time(); vader = SentimentIntensityAnalyzer()
ev["vader"] = [("positive" if c >= 0.05 else "negative" if c <= -0.05 else "neutral")
               for c in (vader.polarity_scores(t)["compound"] for t in ev["texto"])]
tiempos["vader"] = time.time() - t0

import pysentiment2 as ps
t0 = time.time(); lm = ps.LM()
ev["lm"] = [("positive" if p > 0.1 else "negative" if p < -0.1 else "neutral")
            for p in (lm.get_score(lm.tokenize(t))["Polarity"] for t in ev["texto"])]
tiempos["lm"] = time.time() - t0

from transformers import pipeline, AutoTokenizer, AutoModelForCausalLM
t0 = time.time()
finbert = pipeline("sentiment-analysis", model="ProsusAI/finbert", device=DISP, truncation=True, max_length=128)
ev["finbert"] = [r["label"] for r in finbert(ev["texto"].tolist(), batch_size=32)]
tiempos["finbert"] = time.time() - t0

t0 = time.time()
MODELO_LLM = "Qwen/Qwen2.5-0.5B-Instruct"
tok = AutoTokenizer.from_pretrained(MODELO_LLM)
llm = AutoModelForCausalLM.from_pretrained(MODELO_LLM, dtype=torch.float32).eval()
if DISP == 0: llm = llm.to("cuda")
SISTEMA = "You classify financial headlines and investor posts. Answer with exactly one word: positive, negative or neutral."
def clase_llm(texto):
    ids = tok.apply_chat_template([{"role": "system", "content": SISTEMA}, {"role": "user", "content": texto[:400]}],
                                  add_generation_prompt=True, return_tensors="pt", return_dict=True).to(llm.device)
    with torch.no_grad():
        out = llm.generate(**ids, max_new_tokens=3, do_sample=False, pad_token_id=tok.eos_token_id)
    r = tok.decode(out[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip().lower()
    return next((c for c in ["positive", "negative", "neutral"] if r.startswith(c[:3])), "neutral")
ev["llm"] = [clase_llm(t) for t in ev["texto"]]
tiempos["llm"] = time.time() - t0

# (a) Quinto motor
t0 = time.time()
MODELO_5 = "mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis"
quinto = pipeline("sentiment-analysis", model=MODELO_5, device=DISP, truncation=True, max_length=128)
ev["distilroberta"] = [r["label"].lower() for r in quinto(ev["texto"].tolist(), batch_size=32)]
tiempos["distilroberta"] = time.time() - t0

MOTORES = {"vader": "VADER", "lm": "Loughran-McDonald", "finbert": "FinBERT", "llm": "LLM libre (Qwen2.5-0.5B)",
           "distilroberta": "DistilRoBERTa financiero (motor 5)"}
filas = []
for m, nombre in MOTORES.items():
    op = ev[ev[m].isin(["positive", "negative"])]
    filas.append({"motor": m, "nombre": nombre, "cobertura": round(len(op) / len(ev), 3),
                  "exactitud_balanceada": round(balanced_accuracy_score(op["real"], op[m]), 3) if len(op) else None,
                  "exactitud": round(accuracy_score(op["real"], op[m]), 3) if len(op) else None,
                  "F1_macro": round(f1_score(op["real"], op[m], average="macro"), 3) if len(op) else None,
                  "segundos": round(tiempos[m], 1), "ms_por_mensaje": round(1000 * tiempos[m] / len(ev), 2)})
tabla = pd.DataFrame(filas)
cols = list(MOTORES)
ev["votos_pos"] = (ev[cols] == "positive").sum(axis=1)
ev["votos_neg"] = (ev[cols] == "negative").sum(axis=1)
contradicen = int(((ev["votos_pos"] >= 1) & (ev["votos_neg"] >= 1)).sum())

# Sentimiento FinBERT de las noticias deduplicadas, por activo
docs = pd.read_csv(f"{CARPETA}/{PREFIJO}.noticias_dedup_coseno.csv", encoding="utf-8-sig").fillna("")
noticias = docs[(docs["familia"] != "social") & (docs["titulo"].str.len() >= 20)].copy()
fb = pipeline("sentiment-analysis", model="ProsusAI/finbert", device=DISP, truncation=True, max_length=128, top_k=None)
sal = fb(noticias["titulo"].tolist(), batch_size=32)
noticias["puntaje"] = [next(x["score"] for x in r if x["label"] == "positive") - next(x["score"] for x in r if x["label"] == "negative") for r in sal]
por_activo = noticias.groupby("ticker")["puntaje"].agg(n="size", media="mean", de="std").reset_index()
por_activo["error_estandar"] = por_activo["de"] / np.sqrt(por_activo["n"])

tabla.to_csv(f"{CARPETA}/m2_comparacion_motores.csv", index=False, encoding="utf-8-sig")
ev.to_csv(f"{CARPETA}/m2_mensajes_con_motores.csv", index=False, encoding="utf-8-sig")
por_activo.round(4).to_csv(f"{CARPETA}/m2_sentimiento_noticias_por_activo.csv", index=False, encoding="utf-8-sig")
json.dump({"tasa_base": round(tasa_base, 3), "n_etiquetados": int(len(ev)), "n_alcistas": int((ev.real == "positive").sum()),
           "mensajes_contradiccion": contradicen, "motores": filas, "dispositivo": "GPU" if DISP == 0 else "CPU",
           "modelos": {"finbert": "ProsusAI/finbert", "llm": MODELO_LLM, "distilroberta": MODELO_5}},
          open(f"{CARPETA}/m2_motores_resumen.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
txt = "\n".join([f"TG15 Grupo C · Misión 2 · motores de sentimiento · ejecutado {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC",
                 f"Etiquetados: {len(ev)} | tasa base: {tasa_base:.3f} | dispositivo: {'GPU' if DISP == 0 else 'CPU'}",
                 tabla.to_string(index=False),
                 f"Mensajes en que al menos un motor dice positivo y otro negativo: {contradicen} de {len(ev)}",
                 "Sentimiento FinBERT de noticias por activo:", por_activo.round(3).to_string(index=False)])
print(txt)
open(f"{CARPETA}/m2_motores_salida_{datetime.now(timezone.utc):%Y-%m-%d}.txt", "w", encoding="utf-8").write(txt)
