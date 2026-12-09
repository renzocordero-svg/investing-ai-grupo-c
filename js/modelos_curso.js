/* Modelos del curso (modelos_curso.html, clustering_activos.html, series_tiempo.html, grafo_correlacion.html)
   [TG15 Grupo C] Misión 3, Parte B. Un mismo archivo para las cuatro páginas: cada una registra su módulo según
   document.body.dataset.page. Lee tg15/data/15_modelos_curso.json (tg15/py/m3_integrar_y_desplegar.py): cada modelo trae su
   método, su prueba y su referencia ingenua, y la página dice si la supera o no. */
(function (global) {
  "use strict";
  const comun = global.EIA ? global : require("./common.js");
  const EIA = comun.EIA;
  const T = (global.EIALib && global.EIALib.tg15) || require("./lib/tg15.js");

  /** Filas del resumen de modelos (T9 a T15): {tema, titulo, pagina, referencia, supera: true|false|null, detalle}. Pura. */
  function resumen(M, tr) {
    const m = M.modelos, f = [];
    f.push({ tema: 9, pagina: "clustering_activos.html", archivo: "15_modelos_curso.json · T9", ref: m.T9.referencia.nombre, supera: m.T9.supera_referencia.jerarquico && m.T9.supera_referencia.kmedias,
      detalle: tr("modelos_curso.d9", { sh: m.T9.silueta_jerarquico, sk: m.T9.silueta_kmedias, ss: m.T9.referencia.silueta_sector_correlacion, sks: m.T9.referencia.silueta_sector_kmedias }) });
    f.push({ tema: 10, pagina: "series_tiempo.html", archivo: "15_modelos_curso.json · T10", ref: m.T10.referencia.nombre, supera: m.T10.supera_persistencia > m.T10.de / 2,
      detalle: tr("modelos_curso.d10", { n: m.T10.supera_persistencia, de: m.T10.de }) });
    f.push({ tema: 11, pagina: "grafo_correlacion.html", archivo: "15_modelos_curso.json · T11", ref: m.T11.referencia.nombre, supera: m.T11.supera_referencia,
      detalle: tr("modelos_curso.d11", { cc: m.T11.clustering_medio, az: m.T11.referencia.clustering_medio, p95: m.T11.referencia.clustering_p95 }) });
    f.push({ tema: 12, pagina: "regresion.html", archivo: "data_real/06_regresores_precio_30d.json", ref: m.T12.referencia.nombre, supera: m.T12.supera_persistencia > m.T12.de / 2,
      detalle: tr("modelos_curso.d12", { n: m.T12.supera_persistencia, de: m.T12.de }) });
    f.push({ tema: 13, pagina: "clasificacion.html", archivo: "data_real/05_clasificadores_binarios.json", ref: m.T13.referencia.nombre, supera: m.T13.superan_tasa_base_exactitud > m.T13.de / 2,
      detalle: tr("modelos_curso.d13", { n: m.T13.superan_tasa_base_exactitud, de: m.T13.de, base: m.T13.tasa_base, auc: m.T13.auc_sobre_0_5 }) });
    f.push({ tema: 14, pagina: "explicabilidad.html", archivo: "transparencia/data/investing_ai_transparencia.json", ref: m.T14.referencia.nombre, supera: null,
      detalle: tr("modelos_curso.d14", { estado: m.T14.estado_peor, corte: m.T14.corte }) });
    f.push({ tema: 15, pagina: "senal_texto.html", archivo: "tg15/data/12_senal_texto.json", ref: m.T15.referencia.nombre, supera: m.T15.supera_referencia,
      detalle: tr("modelos_curso.d15", { auc: m.T15.auc_prueba, lo: m.T15.auc_ic95[0], hi: m.T15.auc_ic95[1] }) });
    return f;
  }

  const ModelosCurso = { resumen };
  if (typeof module !== "undefined" && module.exports) module.exports = ModelosCurso;
  if (typeof document === "undefined") return;

  const { $ } = comun, esc = EIA.esc, t = (k, p) => EIA.t(k, p);
  const n3 = x => (x == null || Number.isNaN(x) ? "—" : EIA.fmt.num(x, 3));
  const supera = s => (s == null ? `<span class="mut"><span aria-hidden="true">ⓘ</span> ${esc(t("modelos_curso.no_aplica"))}</span>`
    : s ? `<span class="up"><span aria-hidden="true">✓</span> ${esc(t("modelos_curso.supera"))}</span>` : `<span class="dn"><span aria-hidden="true">✗</span> ${esc(t("modelos_curso.no_supera"))}</span>`);
  const fuente = M => { const f = $("#fuente"); if (f) f.textContent = t("modelos_curso.fuente", { fecha: EIA.fmt.fecha(M.fecha_datos_sistema, "larga") }); };

  function pintarResumen(M) {
    fuente(M);
    $("#tabla-modelos").innerHTML = T.tabla(t("modelos_curso.caption"), [
      { t: t("modelos_curso.col_tema"), v: f => esc(t("modelos_curso.tema_" + f.tema)) }, { t: t("modelos_curso.col_pagina"), v: f => `<a href="${esc(f.pagina)}">${esc(f.pagina)}</a>` },
      { t: t("modelos_curso.col_json"), v: f => `<code>${esc(f.archivo)}</code>` }, { t: t("modelos_curso.col_ref"), v: f => esc(f.ref) },
      { t: t("modelos_curso.col_resultado"), v: f => supera(f.supera) }, { t: t("modelos_curso.col_detalle"), v: f => esc(f.detalle) }], resumen(M, (k, p) => t(k, Object.fromEntries(Object.entries(p).map(([a, b]) => [a, typeof b === "number" ? n3(b) : b])))));
  }

  function pintarT9(M) {
    fuente(M);
    const m = M.modelos.T9, n = m.tickers.length, et = T.renumerar(m.tickers.map(tk => m.grupos_jerarquico[tk]));
    const grupos = {}; m.tickers.forEach((tk, i) => { (grupos[et[i]] = grupos[et[i]] || []).push(tk); });
    const alt = t("clustering_activos.dendro_alt", { k: m.n_grupos_jerarquico, corte: EIA.fmt.num(m.corte, 1), grupos: Object.keys(grupos).map(g => "G" + (+g + 1) + ": " + grupos[g].join(", ")).join("; ") });
    $("#dendro").innerHTML = `<figure>${T.dendrograma(m.enlace, m.tickers, et, m.corte, { alt, ml: 110, rotulo: i => m.tickers[i], rotuloCorte: t("clustering_activos.corte", { c: EIA.fmt.num(m.corte, 1) }) })}<figcaption class="mut">${esc(alt)}</figcaption></figure>`;
    $("#metricas-t9").innerHTML = T.tabla(t("clustering_activos.metricas_caption"), [{ t: t("clustering_activos.col_particion"), v: x => esc(x[0]) }, { t: t("clustering_activos.col_silueta"), v: x => n3(x[1]), num: true }, { t: t("clustering_activos.col_ari"), v: x => n3(x[2]), num: true }, { t: t("clustering_activos.col_resultado"), v: x => supera(x[3]) }], [
      [t("clustering_activos.p_jerarquico", { k: m.n_grupos_jerarquico }), m.silueta_jerarquico, m.referencia.ARI_jerarquico_vs_sector, m.supera_referencia.jerarquico],
      [t("clustering_activos.p_sector_corr"), m.referencia.silueta_sector_correlacion, 1, null],
      [t("clustering_activos.p_kmedias"), m.silueta_kmedias, m.referencia.ARI_kmedias_vs_sector, m.supera_referencia.kmedias],
      [t("clustering_activos.p_sector_km"), m.referencia.silueta_sector_kmedias, 1, null]]) + `<p class="mut">${esc(t("clustering_activos.cofenetica", { c: n3(m.cofenetica) }))}</p>`;
    $("#tabla-t9").innerHTML = T.tabla(t("clustering_activos.tabla_caption"), [{ t: t("clustering_activos.col_activo"), v: tk => esc(tk) }, { t: t("clustering_activos.col_sector"), v: tk => esc(m.referencia.grupos[tk]) },
      { t: t("clustering_activos.col_jer"), v: tk => "G" + (et[m.tickers.indexOf(tk)] + 1), num: true }, { t: t("clustering_activos.col_km"), v: tk => "K" + (m.grupos_kmedias[tk] + 1), num: true },
      { t: t("clustering_activos.col_ret"), v: tk => EIA.fmt.pct(m.variables_kmedias[tk].retorno_anual * 100, 1), num: true }, { t: t("clustering_activos.col_vol"), v: tk => EIA.fmt.pct(m.variables_kmedias[tk].volatilidad_anual * 100, 1, { signo: false }), num: true },
      { t: t("clustering_activos.col_beta"), v: tk => EIA.fmt.num(m.variables_kmedias[tk].beta_spy, 2), num: true }], m.orden_hojas);
  }

  let activoT10 = null;
  function pintarT10(M) {
    fuente(M);
    const m = M.modelos.T10, tks = Object.keys(m.activos).filter(k => !m.activos[k].error);
    if (!activoT10 || !tks.includes(activoT10)) activoT10 = EIA.ruta.get("t") && tks.includes(EIA.ruta.get("t")) ? EIA.ruta.get("t") : "BVN";
    const sel = $("#activo-t10");
    sel.innerHTML = tks.map(tk => `<option value="${esc(tk)}"${tk === activoT10 ? " selected" : ""}>${esc(tk)}</option>`).join("");
    sel.onchange = () => { activoT10 = sel.value; dibujar(); };
    function dibujar() {
      const a = m.activos[activoT10], fin = a.pronostico[a.pronostico.length - 1];
      const alt = t("series_tiempo.alt", { tk: activoT10, ultimo: EIA.fmt.usd(a.ultimo), fin: EIA.fmt.usd(fin), p10: EIA.fmt.usd(a.p10[a.p10.length - 1]), p90: EIA.fmt.usd(a.p90[a.p90.length - 1]) });
      $("#grafico-t10").innerHTML = `<figure>${T.lineaBanda(a.historia, a.pronostico, a.p10, a.p90, { alt, fmt: v => EIA.fmt.usd(v), rotulos: [EIA.fmt.fecha(m.fechas_historia[0]), EIA.fmt.fecha(m.fechas_historia[m.fechas_historia.length - 1]), t("series_tiempo.mas_sesiones", { h: m.horizonte })] })}<figcaption class="mut">${esc(alt)} ${esc(t("series_tiempo.leyenda"))}</figcaption></figure>`
        + `<p>${esc(t("series_tiempo.prueba_activo", { tk: activoT10, a: EIA.fmt.usd(a.mae_arima_prueba), p: EIA.fmt.usd(a.mae_persistencia_prueba) }))} ${supera(a.supera_persistencia)}</p>`;
    }
    dibujar();
    $("#tabla-t10").innerHTML = `<p>${esc(t("series_tiempo.resumen", { n: m.supera_persistencia, de: m.de }))}</p>` + T.tabla(t("series_tiempo.caption"), [{ t: t("series_tiempo.col_activo"), v: tk => esc(tk) },
      { t: t("series_tiempo.col_mae_a"), v: tk => EIA.fmt.usd(m.activos[tk].mae_arima_prueba), num: true }, { t: t("series_tiempo.col_mae_p"), v: tk => EIA.fmt.usd(m.activos[tk].mae_persistencia_prueba), num: true },
      { t: t("series_tiempo.col_resultado"), v: tk => supera(m.activos[tk].supera_persistencia) }], tks);
  }

  function pintarT11(M) {
    fuente(M);
    const m = M.modelos.T11, W = 640, H = 460, pad = 40, nodos = m.nodos, tks = Object.keys(nodos);
    const xs = tks.map(k => nodos[k].x), ys = tks.map(k => nodos[k].y);
    const X = v => pad + (v - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs) || 1) * (W - 2 * pad), Y = v => pad + (v - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys) || 1) * (H - 2 * pad);
    const grupos = [...new Set(tks.map(k => nodos[k].grupo))];
    const top = tks.slice().sort((a, b) => nodos[b].vector_propio - nodos[a].vector_propio).slice(0, 5);
    const alt = t("grafo_correlacion.alt", { n: tks.length, e: m.aristas.length, u: EIA.fmt.num(m.umbral, 1), top: top.join(", ") });
    let s = `<svg class="tg15-svg" role="img" aria-label="${esc(alt)}" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
    m.aristas.forEach(([a, b, w]) => { s += `<line x1="${X(nodos[a].x)}" y1="${Y(nodos[a].y)}" x2="${X(nodos[b].x)}" y2="${Y(nodos[b].y)}" class="tg15-arista" stroke-width="${(0.5 + 3 * Math.max(0, Math.abs(w) - m.umbral) / (1 - m.umbral)).toFixed(2)}"/>`; });
    tks.forEach(k => { const g = grupos.indexOf(nodos[k].grupo), r = 5 + 8 * nodos[k].vector_propio; s += `<circle cx="${X(nodos[k].x)}" cy="${Y(nodos[k].y)}" r="${r.toFixed(1)}" class="tg15-nodo tg15-g${g}"/><text x="${X(nodos[k].x)}" y="${Y(nodos[k].y) - r - 3}" text-anchor="middle" class="tg15-eti">${esc(k)}</text>`; });
    s += "</svg>";
    $("#grafo").innerHTML = `<figure>${s}<figcaption class="mut">${esc(alt)} ${esc(t("grafo_correlacion.leyenda"))}</figcaption></figure>`;
    $("#comparacion-t11").innerHTML = T.tabla(t("grafo_correlacion.comp_caption"), [{ t: t("grafo_correlacion.col_red"), v: x => esc(x[0]) }, { t: t("grafo_correlacion.col_densidad"), v: x => n3(x[1]), num: true }, { t: t("grafo_correlacion.col_clustering"), v: x => n3(x[2]), num: true }], [
      [t("grafo_correlacion.real"), m.densidad, m.clustering_medio], [t("grafo_correlacion.azar"), m.densidad, m.referencia.clustering_medio], [t("grafo_correlacion.azar_p95"), m.densidad, m.referencia.clustering_p95]])
      + `<p>${supera(m.supera_referencia)} ${esc(t("grafo_correlacion.lectura", { c: m.componentes }))}</p>`;
    $("#tabla-t11").innerHTML = T.tabla(t("grafo_correlacion.caption"), [{ t: t("grafo_correlacion.col_activo"), v: k => esc(k) }, { t: t("grafo_correlacion.col_grupo"), v: k => esc(nodos[k].grupo) },
      { t: t("grafo_correlacion.col_grado"), v: k => n3(nodos[k].grado), num: true }, { t: t("grafo_correlacion.col_inter"), v: k => n3(nodos[k].intermediacion), num: true }, { t: t("grafo_correlacion.col_vp"), v: k => n3(nodos[k].vector_propio), num: true }],
      tks.slice().sort((a, b) => nodos[b].vector_propio - nodos[a].vector_propio));
  }

  const PAG = { modelos_curso: pintarResumen, clustering_activos: pintarT9, series_tiempo: pintarT10, grafo_correlacion: pintarT11 };
  const id = document.body.dataset.page;
  if (PAG[id]) EIA.modulo({ id, async cargar() { return T.json("15_modelos_curso.json"); }, pintar: PAG[id] });
})(typeof window !== "undefined" ? window : globalThis);
