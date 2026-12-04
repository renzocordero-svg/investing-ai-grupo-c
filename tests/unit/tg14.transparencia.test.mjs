// [TG14 Grupo C] Capa de transparencia (O), Historial de predicciones (M) y exportación CSV de Backtesting (K).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import comun from "../../js/common.js";
import Explicabilidad from "../../js/explicabilidad.js";
import Historial from "../../js/historial.js";
import Backtesting from "../../js/backtesting.js";
import { leerJSON, dato } from "./_util.mjs";

const { EIA } = comun;
const CONTRATO = leerJSON("transparencia", "data", "investing_ai_transparencia.json");
const HIST = leerJSON("transparencia", "data", "historial_predicciones.json");
const sha256 = async s => createHash("sha256").update(s, "utf8").digest("hex");

test("O-01/O-02: el contrato publicado es el 1.0 y toda explicación tiene ficha", () => {
  assert.equal(CONTRATO.contrato, "investing-ai-transparencia/1.0");
  const F = Explicabilidad.indice(CONTRATO.fichas);
  for (const e of CONTRATO.explicaciones) assert.ok(F[e.id], "explicación sin ficha: " + e.id);
  for (const o of CONTRATO.optimizacion) assert.ok(F[o.id], "optimización sin ficha: " + o.id);
});

test("O-03/O-04: cada explicación local cumple la aditividad (base + Σ contribuciones = salida)", () => {
  for (const e of CONTRATO.explicaciones) for (const loc of e.locales) {
    assert.ok(Explicabilidad.errorAditividad(loc) < 2e-3, e.id);
  }
});

test("O-03: LIME no muestra razones si no pasa la puerta", () => {
  for (const e of CONTRATO.explicaciones.filter(x => x.lime)) assert.ok(e.lime.se_muestra || e.lime.razones.length === 0, e.id);
});

test("O-05: Σ Euler = volatilidad y Σ Shapley = v(todos) en cada tope", () => {
  for (const o of CONTRATO.optimizacion) {
    assert.ok(Math.abs(o.activos.reduce((s, a) => s + a.contrib_riesgo_pp, 0) - o.volatilidad_pct) < 0.02, o.id);
    assert.ok(Math.abs(o.activos.reduce((s, a) => s + a.shapley_sharpe, 0) - o.valor_juego) < 0.01, o.id);
  }
});

test("O-07: el semáforo declara su regla y usa solo VERDE, ÁMBAR o ROJO", () => {
  assert.ok(CONTRATO.monitoreo.regla.length > 20);
  for (const a of CONTRATO.monitoreo.activos) assert.ok(["VERDE", "ÁMBAR", "ROJO"].includes(a.estado));
  assert.equal(Explicabilidad.peorEstado(["VERDE", "ROJO", "ÁMBAR"]), "ROJO");
});

test("conSenal lee el veredicto de la ficha", () => {
  assert.equal(Explicabilidad.conSenal({ veredicto: "con señal en la prueba" }), true);
  assert.equal(Explicabilidad.conSenal({ veredicto: "sin señal demostrada" }), false);
});

test("M-03: floatPython imita repr() de Python", () => {
  const casos = [[0, "0.0"], [1e-5, "1e-05"], [0.0001, "0.0001"], [12, "12.0"], [12.5, "12.5"], [-3.2e-7, "-3.2e-07"], [1.5e16, "1.5e+16"], [0.1, "0.1"]];
  for (const [x, s] of casos) assert.equal(Historial.floatPython(x), s);
});

test("M-03: la cadena de huellas publicada está íntegra y una alteración se detecta en su registro", async () => {
  assert.deepEqual(await Historial.verificarCadena(HIST.registros, sha256), { ok: true, rota: null });
  const alterados = structuredClone(HIST.registros);
  alterados[7].probabilidad += 0.01;
  assert.deepEqual(await Historial.verificarCadena(alterados, sha256), { ok: false, rota: 7 });
});

test("K-03: aCSV usa punto decimal, sin miles, y entrecomilla textos con comas", () => {
  const csv = EIA.aCSV([{ titulo: "Serie", valor: f => f.s }, { titulo: "Valor", valor: f => f.v }], [{ s: "Igual ponderado (1/N), ref", v: 1234.5678912 }, { s: 'dice "x"', v: NaN }]);
  assert.equal(csv, 'Serie,Valor\r\n"Igual ponderado (1/N), ref",1234.567891\r\n"dice ""x""",\r\n');
});

test("K-02: el CSV de métricas trae una fila por serie y el de curvas una fila por fecha", () => {
  const c09 = dato("09_backtesting_portafolios.json"), S = Backtesting.series(c09), t = k => k, nombre = k => k;
  const met = EIA.aCSV(Backtesting.columnasMetricasCSV(nombre, t), S).trim().split("\r\n");
  assert.equal(met.length, 1 + S.length);
  assert.equal(met[0].split(",").length, 9);
  const cur = Backtesting.tablaCurvasCSV(c09.fechas, S, nombre, t, "curva");
  const lineas = EIA.aCSV(cur.columnas, cur.filas).trim().split("\r\n");
  assert.equal(lineas.length, 1 + c09.fechas.length);
  assert.equal(lineas[1].split(",")[0], c09.fechas[0]);
});
