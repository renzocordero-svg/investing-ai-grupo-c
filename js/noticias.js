/* Noticias y calidad (noticias.html) — [TG15 Grupo C] Misión 1.
   Lee tg15/data/11_noticias_calidad.json (lo escribe tg15/py/m1_calidad_noticias.py) y muestra: documentos por fuente,
   fuentes que fallaron (con su registro), la comparación de deduplicación (título exacto frente a coseno > 0,9) con
   ejemplos, y la tabla por activo con documentos, fuentes, % de repetición, % de los últimos 7 días y «baja confianza». */
(function (global) {
  "use strict";
  const comun = global.EIA ? global : require("./common.js");
  const EIA = comun.EIA;
  const T = (global.EIALib && global.EIALib.tg15) || require("./lib/tg15.js");

  /** Filas del registro que indican una fuente con problemas (error, HTTP, omitida o 0 documentos). Pura. */
  function fallas(registro) {
    return (registro || []).filter(r => /ERROR|HTTP|OMITIDA|sin CIK/.test(String(r[2])) || String(r[2]) === "0");
  }
  /** Agrupa las fallas por fuente: {fuente: {n, detalle[]}}. Pura. */
  function fallasPorFuente(registro) {
    const o = {};
    fallas(registro).forEach(r => { const f = o[r[0]] = o[r[0]] || { n: 0, detalle: [] }; f.n++; if (f.detalle.length < 4) f.detalle.push(r[1] + ": " + r[2]); });
    return o;
  }
  /** Ordena activos: primero los de baja confianza, luego por documentos ascendente. Pura. */
  const ordenar = activos => activos.slice().sort((a, b) => (b.baja_confianza - a.baja_confianza) || (a.documentos - b.documentos));

  const Noticias = { fallas, fallasPorFuente, ordenar };
  if (typeof module !== "undefined" && module.exports) module.exports = Noticias;
  if (typeof document === "undefined") return;

  const { $ } = comun, esc = EIA.esc, t = (k, p) => EIA.t(k, p);
  let soloGrupo = false;

  function pintar(D) {
    const dd = D.deduplicacion, fuentes = Object.entries(D.fuentes).sort((a, b) => b[1] - a[1]);
    $("#resumen").innerHTML = `<p>${esc(t("noticias.resumen", { crudos: EIA.fmt.ent(dd.documentos_crudos), exacto: EIA.fmt.ent(dd.regla_titulo_exacto), coseno: EIA.fmt.ent(dd.regla_coseno_0_9), solo: dd.eliminados_solo_por_coseno, fuentes: fuentes.length, activos: D.activos.length, fecha: EIA.fmt.fecha(D.fecha_generacion, "larga") }))}</p>
<p class="mut">${esc(t("noticias.siete_dias", { n: EIA.fmt.ent(D.ultimos_7_dias.documentos), fuente: D.ultimos_7_dias.fuente_principal, pct: EIA.fmt.num(D.ultimos_7_dias.pct_fuente_principal, 1) }))}</p>`;
    $("#fuentes").innerHTML = T.barras(fuentes.map(([f, n]) => ({ etiqueta: f.replace(" RSS", ""), valor: n, texto: EIA.fmt.ent(n) })),
      { min: 0, max: fuentes[0][1] * 1.1, alt: t("noticias.fuentes_alt", { lista: fuentes.map(([f, n]) => f + " " + n).join("; ") }) });
    const fp = fallasPorFuente(D.registro_fuentes);
    $("#fallas").innerHTML = Object.keys(fp).length ? T.tabla(t("noticias.fallas_caption"), [{ t: t("noticias.col_fuente"), v: x => esc(x[0]) }, { t: t("noticias.col_consultas"), v: x => x[1].n, num: true }, { t: t("noticias.col_detalle"), v: x => esc(x[1].detalle.join(" · ")) }], Object.entries(fp))
      + `<p class="mut">${esc(t("noticias.fallas_nota"))}</p>` : `<p>${esc(t("noticias.sin_fallas"))}</p>`;
    const rob = Object.entries(D.robots_txt || {});
    $("#robots").innerHTML = rob.length ? T.tabla(t("noticias.robots_caption"), [{ t: t("noticias.col_dominio"), v: x => esc(x[0].replace("https://", "")) }, { t: t("noticias.col_http"), v: x => esc(x[1].http), num: true }, { t: t("noticias.col_disallow"), v: x => esc(x[1].tiene_disallow == null ? "—" : t(x[1].tiene_disallow ? "noticias.si" : "noticias.no")) }], rob) : "";
    $("#dedup").innerHTML = `<p>${esc(t("noticias.dedup_texto", { exacto: EIA.fmt.ent(dd.regla_titulo_exacto), coseno: EIA.fmt.ent(dd.regla_coseno_0_9), solo: dd.eliminados_solo_por_coseno, umbral: EIA.fmt.num(dd.umbral_coseno, 1) }))}</p>`
      + T.tabla(t("noticias.ejemplos_caption"), [{ t: t("noticias.col_activo"), v: e => esc(e.ticker) }, { t: t("noticias.col_conserva"), v: e => esc(e.conservado) + ` <span class="mut">(${esc(e.fuente_conservado)})</span>` },
        { t: t("noticias.col_elimina"), v: e => esc(e.eliminado) + ` <span class="mut">(${esc(e.fuente_eliminado)})</span>` }, { t: t("noticias.col_coseno"), v: e => EIA.fmt.num(e.coseno, 3), num: true }], (dd.ejemplos || []).slice(0, 4));
    pintarTabla(D);
    const c = $("#solo-grupo"); c.checked = soloGrupo; c.onchange = () => { soloGrupo = c.checked; pintarTabla(D); };
  }
  function pintarTabla(D) {
    const filas = ordenar(D.activos).filter(a => !soloGrupo || a.grupo_c);
    const baja = D.activos.filter(a => a.baja_confianza).length;
    $("#tabla-activos").innerHTML = `<p role="status" class="mut">${esc(t("noticias.baja_resumen", { n: baja, umbral: D.umbral_baja_confianza }))}</p>` + T.tabla(t("noticias.tabla_caption"), [
      { t: t("noticias.col_activo"), v: a => esc(a.ticker) + (a.grupo_c ? ` <span class="chip">${esc(t("noticias.grupo_c"))}</span>` : "") },
      { t: t("noticias.col_documentos"), v: a => EIA.fmt.ent(a.documentos), num: true }, { t: t("noticias.col_fuentes"), v: a => a.fuentes, num: true },
      { t: t("noticias.col_repeticion"), v: a => EIA.fmt.num(a.pct_repeticion, 1) + " %", num: true }, { t: t("noticias.col_7dias"), v: a => EIA.fmt.num(a.pct_ultimos_7_dias, 1) + " %", num: true },
      { t: t("noticias.col_fuente_7d"), v: a => esc(a.fuente_principal_7d || "—") + (a.fuente_principal_7d ? ` (${EIA.fmt.num(a.pct_fuente_principal_7d, 0)} %)` : "") },
      { t: t("noticias.col_confianza"), v: a => (a.baja_confianza ? `<span class="dn"><span aria-hidden="true">⚠</span> ${esc(t("noticias.baja"))}</span>` : `<span class="up"><span aria-hidden="true">✓</span> ${esc(t("noticias.suficiente"))}</span>`) }], filas);
  }

  EIA.modulo({ id: "noticias", async cargar() { return T.json("11_noticias_calidad.json"); }, pintar });
})(typeof window !== "undefined" ? window : globalThis);
