// [TG15 Grupo C] Pruebas de los módulos del Tema 15: clustering de carteras (JavaScript = Python), regla de cuatro señales
// (JavaScript = Python), lecturas por umbral, reporte descargable, fuentes con fallas y contratos 11 a 15.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const leer = r => JSON.parse(readFileSync(new URL("../../" + r, import.meta.url), "utf8"));
const C = require("../../js/lib/clustering_carteras_core.js");
const T = require("../../js/lib/tg15.js");
const CC = require("../../js/clustering_carteras.js");
const ST = require("../../js/senal_texto.js");
const N = require("../../js/noticias.js");
const MC = require("../../js/modelos_curso.js");
const c13 = leer("tg15/data/13_clustering_carteras.json"), c14 = leer("tg15/data/14_recomendacion_cuatro_senales.json");
const c12 = leer("tg15/data/12_senal_texto.json"), c11 = leer("tg15/data/11_noticias_calidad.json"), c15 = leer("tg15/data/15_modelos_curso.json");

test("clustering de carteras: JavaScript reproduce las métricas de Python en las 5 carteras y los 3 cortes", () => {
  const c04 = leer("data_real/04_matriz_correlacion_covarianza.json");
  let max = 0;
  for (const [n, c] of Object.entries(c13.carteras)) for (const corte of [0.3, 0.5, 0.7]) {
    const r = C.reporte(c04, c.pesos, corte, n), p = c13.metricas[n][String(corte)];
    assert.equal(r.m.grupos, p.grupos, n + " " + corte);
    max = Math.max(max, CC.diferenciaPython(r.m, p));
  }
  assert.ok(max < 1e-4, "diferencia máxima " + max);
});

test("las carteras del sistema se arman desde 07 y 08 y se agrega la quinta de pesos iguales", () => {
  const l = CC.carterasSistema(leer("data_real/04_matriz_correlacion_covarianza.json"), leer("data_real/07_optimizador_markowitz_nsga.json"), leer("data_real/08_portafolios_3_niveles_riesgo.json"));
  assert.deepEqual(l.map(c => c.id), ["Conservador", "Moderado", "Agresivo", "Markowitz (máx. Sharpe)", "Pesos iguales (26)"]);
  for (const c of l) assert.ok(Math.abs(Object.values(c.pesos).reduce((a, b) => a + b, 0) - 1) < 1e-9, c.id);
  assert.equal(Object.keys(l[4].pesos).length, 26);
});

test("lecturas por umbral: palabra para cada nivel y peso de los 2 mayores grupos", () => {
  const L = CC.lecturas({ activos: 4, grupos: 2, ENC: 1.5, peso_mayor_grupo: 0.7, peso_dos_mayores: 1, DR: 1.2, corr_media_pond: 0.7, cofenetica: 0.9, silueta: 0.05 });
  const n = Object.fromEntries(L.map(x => [x.clave, x.nivel]));
  assert.deepEqual(n, { grupos: "info", enc: "alerta", mayor: "alerta", dos_mayores: "alerta", dr: "medio", corr: "alerta", cofen: "bueno", silueta: "alerta" });
});

test("el reporte descargable lleva fecha, corte, métricas, grupos y el aviso", () => {
  const c04 = leer("data_real/04_matriz_correlacion_covarianza.json"), w = c13.carteras.Agresivo.pesos;
  const r = C.reporte(c04, w, 0.5, "Agresivo"), sens = [0.3, 0.5, 0.7].map(c => ({ corte: c, m: C.reporte(c04, w, c, "A").m }));
  const txt = CC.reporteTexto(r, sens, (k, p) => k + (p ? JSON.stringify(p) : ""), "2026-12-08", "2026-12-09");
  assert.match(txt, /2026-12-09/); assert.match(txt, /"corte":0.5/); assert.match(txt, /aviso_no_asesoria/); assert.match(txt, /G1:/);
});

test("regla de cuatro señales: JavaScript da la misma recomendación y fuerza que Python", () => {
  const r = ST.cuatroSenales(leer("data_real/05_clasificadores_binarios.json"), leer("data_real/06_regresores_precio_30d.json"), leer("data_real/10_dashboard_mercado.json"), c12, 0.5);
  assert.equal(r.filas.length, Object.keys(c14.activos).length);
  assert.ok(Math.abs(r.mediana - c14.mediana_texto) < 1e-4);
  for (const f of r.filas) { assert.equal(f.rec4, c14.activos[f.ticker].rec4, f.ticker); assert.equal(f.fuerza, c14.activos[f.ticker].fuerza4, f.ticker); }
  for (const f of r.filas) assert.ok(["SUBE", "BAJA"].includes(f.rec4));
});

test("regla de cuatro señales: empate 2-2 lo deciden los clasificadores; 3 votos SUBE; 1 voto BAJA", () => {
  const texto = { activos: { A: { prob_texto: 0.9 }, B: { prob_texto: 0.1 }, C: { prob_texto: 0.9 }, D: { prob_texto: 0.1 } } };
  const p = (s, b) => ({ votos_sube: s, votos_baja: b, prob_media: 0.5 }), r = (m, pr) => ({ ensamble_mediana: [m], precio_ultimo: pr });
  const c05 = { predicciones: { A: p(1, 17), B: p(17, 1), C: p(17, 1), D: p(1, 17) } };
  const c06 = { predicciones: { A: r(9, 10), B: r(11, 10), C: r(11, 10), D: r(9, 10) } };
  const c10 = [{ ticker: "A", var_1m_pct: 1 }, { ticker: "B", var_1m_pct: -1 }, { ticker: "C", var_1m_pct: 1 }, { ticker: "D", var_1m_pct: -1 }];
  const f = Object.fromEntries(ST.cuatroSenales(c05, c06, c10, texto).filas.map(x => [x.ticker, x]));
  assert.equal(f.A.v4, 2); assert.equal(f.A.rec4, "BAJA");   // empate: clasificadores dicen BAJA
  assert.equal(f.B.v4, 2); assert.equal(f.B.rec4, "SUBE");   // empate: clasificadores dicen SUBE
  assert.equal(f.C.rec4, "SUBE"); assert.equal(f.C.fuerza, 4);
  assert.equal(f.D.rec4, "BAJA"); assert.equal(f.D.fuerza, 4);
});

test("noticias: las fuentes con error, omitidas o con 0 documentos se agrupan por fuente", () => {
  const fp = N.fallasPorFuente([["GDELT", "NVDA", "HTTP 429"], ["GDELT", "AAPL", "HTTP 429"], ["Yahoo", "AAPL", "15"], ["SEC EDGAR", "(todas)", "OMITIDA: falta"], ["Google", "MSFT", "0"]]);
  assert.deepEqual(Object.keys(fp).sort(), ["GDELT", "Google", "SEC EDGAR"]);
  assert.equal(fp.GDELT.n, 2);
  assert.equal(N.ordenar([{ documentos: 50, baja_confianza: false }, { documentos: 10, baja_confianza: true }])[0].documentos, 10);
});

test("contratos 11, 12 y 15: baja confianza coherente, probabilidades en 0–1 y los 7 temas con referencia", () => {
  for (const a of c11.activos) assert.equal(a.baja_confianza, a.documentos < c11.umbral_baja_confianza, a.ticker);
  for (const [tk, a] of Object.entries(c12.activos)) assert.ok(a.prob_texto >= 0 && a.prob_texto <= 1, tk);
  assert.ok(c12.ficha.dias_historial_validacion_prospectiva >= 1);
  const f = MC.resumen(c15, k => k);
  assert.deepEqual(f.map(x => x.tema), [9, 10, 11, 12, 13, 14, 15]);
  for (const x of f) assert.ok(x.ref && x.pagina.endsWith(".html"));
});

test("utilidades: mediana y tabla accesible con caption y encabezados de fila", () => {
  assert.equal(T.mediana([3, 1, 2]), 2); assert.equal(T.mediana([1, 2, 3, 4]), 2.5);
  const h = T.tabla("Título", [{ t: "A", v: x => x }, { t: "B", v: x => x, num: true }], ["x"]);
  assert.match(h, /<caption>Título<\/caption>/); assert.match(h, /<th scope="row">x<\/th>/);
});
