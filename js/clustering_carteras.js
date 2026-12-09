/* Clustering de carteras (clustering_carteras.html) — [TG15 Grupo C] Misión 4.
   Lista las carteras que el sistema ya genera (Conservador, Moderado y Agresivo del archivo 08; Markowitz de máximo Sharpe
   del 07) más (a) una quinta cartera de pesos iguales sobre los 26 activos, y deja armar otra. «Enviar al módulo de
   clustering» calcula en el navegador, con 04_matriz_correlacion_covarianza.json, la distancia de correlación, el
   dendrograma, los grupos y las métricas (ENC, peso del mayor grupo, (b) peso de los 2 mayores, DR, correlación media
   ponderada, cofenética y silueta) con su lectura. «Comparar» las pone lado a lado. (c) El reporte se descarga en .txt con
   fecha y corte. (d) Teclado, texto alternativo del dendrograma y palabra además del color.
   Las cifras de Python (tg15/data/13_clustering_carteras.json) sirven de verificación cuando la fecha coincide. */
(function (global) {
  "use strict";
  const comun = global.EIA ? global : require("./common.js");
  const EIA = comun.EIA;
  const C = (global.EIALib && global.EIALib.clusteringCarteras) || require("./lib/clustering_carteras_core.js");
  const T = (global.EIALib && global.EIALib.tg15) || require("./lib/tg15.js");
  const CORTES = [0.3, 0.5, 0.7];
  const PROPIA = "propia";

  /* ═════════════ Modelo de vista (puro) ═════════════ */

  /** Carteras del sistema + quinta de pesos iguales. Devuelve [{id, pesos{ticker: peso}, origen}] con pesos que suman 1. */
  function carterasSistema(c04, c07, c08) {
    const lista = [];
    const norm = p => { const s = Object.values(p).reduce((a, b) => a + b, 0); const o = {}; Object.keys(p).forEach(k => { if (p[k] > 1e-9) o[k] = p[k] / s; }); return o; };
    (c08 && c08.niveles || []).forEach(nv => { const p = {}; nv.detalle_activos.forEach(a => { p[a.ticker] = a.peso_pct / 100; }); lista.push({ id: nv.nivel, pesos: norm(p), origen: "08" }); });
    const mk = c07 && (c07.markowitz_elegibles || []).slice().sort((a, b) => b.sharpe - a.sharpe)[0];
    if (mk) lista.push({ id: "Markowitz (máx. Sharpe)", pesos: norm(mk.pesos), origen: "07" });
    const iguales = {}; c04.tickers.forEach(t => { iguales[t] = 1 / c04.tickers.length; });
    lista.push({ id: "Pesos iguales (26)", pesos: iguales, origen: "grupo" });
    return lista;
  }
  /** Nivel de lectura de cada métrica (umbrales de la Guía 5). Devuelve [{clave, valor, nivel}] con nivel bueno|medio|alerta|info. */
  function lecturas(m) {
    const f = [], nan = x => x == null || Number.isNaN(x);
    f.push({ clave: "grupos", valor: m.grupos + "/" + m.activos, nivel: "info", caso: m.grupos === m.activos ? "todos" : "normal" });
    f.push({ clave: "enc", valor: m.ENC, nivel: m.ENC >= 3 ? "bueno" : m.ENC >= 2 ? "medio" : "alerta" });
    f.push({ clave: "mayor", valor: m.peso_mayor_grupo, nivel: m.peso_mayor_grupo > 0.5 ? "alerta" : "bueno" });
    f.push({ clave: "dos_mayores", valor: m.peso_dos_mayores, nivel: m.peso_dos_mayores > 0.8 ? "alerta" : m.peso_dos_mayores > 0.6 ? "medio" : "bueno" });
    f.push({ clave: "dr", valor: m.DR, nivel: m.DR >= 1.5 ? "bueno" : "medio" });
    f.push({ clave: "corr", valor: m.corr_media_pond, nivel: nan(m.corr_media_pond) ? "info" : m.corr_media_pond < 0.3 ? "bueno" : m.corr_media_pond < 0.6 ? "medio" : "alerta" });
    f.push({ clave: "cofen", valor: m.cofenetica, nivel: nan(m.cofenetica) ? "info" : m.cofenetica > 0.7 ? "bueno" : "medio" });
    f.push({ clave: "silueta", valor: m.silueta, nivel: nan(m.silueta) ? "info" : m.silueta > 0.25 ? "bueno" : m.silueta > 0.1 ? "medio" : "alerta" });
    return f;
  }
  /** Compara carteras: la más concentrada por ENC y el par con más peso en común. rs = [{id, pesos, m}]. */
  function comparar(rs) {
    const orden = rs.slice().sort((a, b) => a.m.ENC - b.m.ENC);
    let par = null;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i].pesos, b = rs[j].pesos, comunes = Object.keys(a).filter(t => t in b);
      const peso = comunes.reduce((s, t) => s + Math.min(a[t], b[t]), 0);
      if (!par || peso > par.peso) par = { a: rs[i].id, b: rs[j].id, comunes: comunes.length, na: Object.keys(a).length, nb: Object.keys(b).length, peso };
    }
    return { masConcentrada: orden[0], masRepartida: orden[orden.length - 1], par };
  }
  /** Diferencia máxima entre las métricas de JavaScript y las de Python (misma cartera y corte). */
  function diferenciaPython(m, p) {
    let max = 0;
    ["ENC", "peso_mayor_grupo", "peso_dos_mayores", "DR", "corr_media_pond", "cofenetica", "silueta"].forEach(k => {
      if (p[k] == null || Number.isNaN(m[k])) return; max = Math.max(max, Math.abs(m[k] - p[k]));
    });
    return max;
  }
  /** Reporte en texto plano para descargar (c): fecha, corte, métricas, grupos y aviso. tr = función de traducción. */
  function reporteTexto(r, sens, tr, fechaDatos, ahora) {
    const L = [tr("clustering_carteras.txt_titulo", { cartera: r.cartera }), tr("clustering_carteras.txt_fecha", { fecha: ahora, datos: fechaDatos || "—", corte: r.corte }), ""];
    lecturas(r.m).forEach(x => L.push(`${tr("clustering_carteras.m_" + x.clave)}: ${typeof x.valor === "number" ? x.valor.toFixed(3) : x.valor} · ${tr("clustering_carteras.nivel_" + x.nivel)} · ${tr("clustering_carteras.l_" + x.clave + "_" + x.nivel)}`));
    L.push("", tr("clustering_carteras.grupos_titulo", { corte: r.corte }));
    r.grupos.forEach((g, i) => L.push(`  G${i + 1}: ${g.join(", ")}`));
    L.push("", tr("clustering_carteras.sens_titulo"));
    sens.forEach(s => L.push(`  ${s.corte.toFixed(1)} → ${s.m.grupos}/${s.m.activos} · ENC ${s.m.ENC.toFixed(2)} · ${(s.m.peso_mayor_grupo * 100).toFixed(0)} %`));
    L.push("", tr("clustering_carteras.limites"), tr("clustering_carteras.aviso_no_asesoria"));
    return L.join("\r\n") + "\r\n";
  }

  const ClusteringCarteras = { carterasSistema, lecturas, comparar, diferenciaPython, reporteTexto, CORTES };
  if (typeof module !== "undefined" && module.exports) module.exports = ClusteringCarteras;
  if (typeof document === "undefined") return;
  global.ClusteringCarteras = ClusteringCarteras;

  /* ═════════════ Pintado (DOM) ═════════════ */
  const { $, $$ } = comun, esc = EIA.esc, t = (k, p) => EIA.t(k, p);
  const n2 = (x, d) => (x == null || Number.isNaN(x) ? t("clustering_carteras.nd") : EIA.fmt.num(x, d == null ? 2 : d));
  const pc = x => EIA.fmt.pct(x * 100, 0, { signo: false });
  let D = null, sel = null, corte = 0.5, propia = null, ultimo = null;
  const nombre = id => (id === PROPIA ? t("clustering_carteras.mi_cartera") : t("clustering_carteras.cartera_" + id.replace(/[^A-Za-z0-9]/g, "_")));
  const pesosDe = id => (id === PROPIA ? propia : D.carteras.find(c => c.id === id).pesos);
  const valor = x => (typeof x.valor === "number" ? (["mayor", "dos_mayores"].includes(x.clave) ? pc(x.valor) : n2(x.valor)) : esc(x.valor));
  const nivelChip = n => `<span class="etq-nivel nivel-${esc(n)}"><span aria-hidden="true">${{ bueno: "✓", medio: "≈", alerta: "⚠", info: "ⓘ" }[n]}</span> ${esc(t("clustering_carteras.nivel_" + n))}</span>`;

  function pintarOpciones() {
    const ids = D.carteras.map(c => c.id).concat(propia ? [PROPIA] : []);
    $("#opciones").innerHTML = ids.map((id, i) => {
      const k = Object.keys(pesosDe(id)).length;
      return `<label class="opcion-cartera"><input type="radio" name="cartera" value="${esc(id)}"${id === sel ? " checked" : ""}> <span>${esc(nombre(id))}</span> <span class="mut">${esc(t("clustering_carteras.n_activos", { n: k }))}</span></label>`;
    }).join("");
    $$("#opciones input").forEach(i => i.addEventListener("change", () => { sel = i.value; }));
  }
  function pintarPropia() {
    $("#propia").innerHTML = D.c04.tickers.map(tk => `<span class="casilla-peso"><label><input type="checkbox" value="${esc(tk)}"> ${esc(tk)}</label> <input type="number" min="1" max="100" value="10" aria-label="${esc(t("clustering_carteras.peso_de", { ticker: tk }))}"></span>`).join("");
  }
  function usarPropia() {
    const p = {}; let n = 0;
    $$("#propia .casilla-peso").forEach(c => { const k = $("input[type=checkbox]", c); if (k.checked) { p[k.value] = Math.max(1, +$("input[type=number]", c).value || 1); n++; } });
    const msg = $("#msg-propia");
    if (n < 3) { msg.textContent = t("clustering_carteras.propia_minimo"); return; }
    const s = Object.values(p).reduce((a, b) => a + b, 0); Object.keys(p).forEach(k => { p[k] /= s; });
    propia = p; sel = PROPIA; msg.textContent = t("clustering_carteras.propia_lista", { n }); pintarOpciones();
  }

  function enviar() {
    const r = C.reporte(D.c04, pesosDe(sel), corte, nombre(sel)), sens = CORTES.map(c => ({ corte: c, m: C.reporte(D.c04, pesosDe(sel), c, sel).m }));
    ultimo = { r, sens };
    const ref = D.ref && D.ref.fecha_datos_sistema === D.fecha && EIA.modo() === "real" && D.ref.metricas[sel] && D.ref.metricas[sel][String(corte)];
    const verif = ref ? (() => { const dif = diferenciaPython(r.m, ref), ok = dif < 1e-4; return `<p class="${ok ? "up" : "dn"}"><span aria-hidden="true">${ok ? "✓" : "✗"}</span> ${esc(t(ok ? "clustering_carteras.verif_ok" : "clustering_carteras.verif_no", { dif: dif.toExponential(1) }))}</p>`; })() : `<p class="mut">${esc(t("clustering_carteras.verif_sin"))}</p>`;
    const L = lecturas(r.m);
    const tablaM = T.tabla(t("clustering_carteras.metricas_caption", { cartera: r.cartera, corte: n2(corte) }),
      [{ t: t("clustering_carteras.col_metrica"), v: x => esc(t("clustering_carteras.m_" + x.clave)) }, { t: t("clustering_carteras.col_valor"), v: valor, num: true },
        { t: t("clustering_carteras.col_lectura"), v: x => nivelChip(x.nivel) + " " + esc(t("clustering_carteras.l_" + x.clave + "_" + (x.caso === "todos" ? "todos" : x.nivel))) }], L);
    // Grupos numerados por peso (G1 = el más pesado), igual que en la tabla de grupos
    const pesoE = {}; r.etiquetas.forEach((g, i) => { pesoE[g] = (pesoE[g] || 0) + r.pesos[i]; });
    const rango = {}; Object.keys(pesoE).sort((a, b) => pesoE[b] - pesoE[a]).forEach((g, k) => { rango[g] = k; });
    const etiquetas = r.etiquetas.map(g => rango[g]);
    const alt = t("clustering_carteras.dendro_alt", { cartera: r.cartera, n: r.m.activos, k: r.m.grupos, corte: n2(corte), grupos: Object.keys(rango).sort((a, b) => rango[a] - rango[b]).map(g => "G" + (rango[g] + 1) + ": " + r.tickers.filter((_, i) => String(r.etiquetas[i]) === g).join(", ")).join("; ") });
    const dendro = r.tickers.length > 1 ? T.dendrograma(r.Z, r.tickers, etiquetas, corte, { alt, rotulo: i => r.tickers[i] + " (" + EIA.fmt.num(r.pesos[i] * 100, 0) + " %)", rotuloCorte: t("clustering_carteras.corte_rotulo", { corte: n2(corte) }) }) : "";
    const pesoG = {}; r.etiquetas.forEach((g, i) => { pesoG[g] = (pesoG[g] || 0) + r.pesos[i]; });
    const gr = Object.keys(pesoG).sort((a, b) => pesoG[b] - pesoG[a]).map((g, k) => ({ g: "G" + (k + 1), peso: pesoG[g], activos: r.tickers.filter((_, i) => String(r.etiquetas[i]) === g) }));
    const tablaG = T.tabla(t("clustering_carteras.grupos_titulo", { corte: n2(corte) }), [{ t: t("clustering_carteras.col_grupo"), v: x => esc(x.g) }, { t: t("clustering_carteras.col_peso"), v: x => pc(x.peso), num: true }, { t: t("clustering_carteras.col_activos"), v: x => esc(x.activos.join(", ")) }], gr);
    const tablaS = T.tabla(t("clustering_carteras.sens_titulo"), [{ t: t("clustering_carteras.col_corte"), v: s => n2(s.corte, 1), num: true }, { t: t("clustering_carteras.m_grupos"), v: s => s.m.grupos + "/" + s.m.activos, num: true },
      { t: t("clustering_carteras.m_enc"), v: s => n2(s.m.ENC), num: true }, { t: t("clustering_carteras.m_mayor"), v: s => pc(s.m.peso_mayor_grupo), num: true }, { t: t("clustering_carteras.m_dos_mayores"), v: s => pc(s.m.peso_dos_mayores), num: true }], sens);
    const m = r.m;
    $("#reporte").innerHTML = `<h2 id="h-reporte" tabindex="-1">${esc(t("clustering_carteras.reporte_titulo", { cartera: r.cartera }))}</h2>
<p>${esc(t("clustering_carteras.resumen", { cartera: r.cartera, n: m.activos, k: m.grupos, corte: n2(corte), mayor: pc(m.peso_mayor_grupo), enc: n2(m.ENC), dr: n2(m.DR), vol: EIA.fmt.num(m.volatilidad_anual_pct, 1) }))}</p>
${verif}${tablaM}<h3>${esc(t("clustering_carteras.dendro_titulo"))}</h3><figure>${dendro}<figcaption class="mut">${esc(alt)}</figcaption></figure>
<h3>${esc(t("clustering_carteras.grupos_h"))}</h3>${tablaG}<h3>${esc(t("clustering_carteras.sens_h"))}</h3>${tablaS}<p class="mut">${esc(t("clustering_carteras.sens_nota"))}</p>
<p class="nota-lectura">${esc(t("clustering_carteras.limites"))}</p><p class="aviso" role="note">${esc(t("clustering_carteras.aviso_no_asesoria"))}</p>
<p class="acciones"><button type="button" id="b-descargar">${EIA.ui.icono("descargar")} <span>${esc(t("clustering_carteras.descargar"))}</span></button></p>`;
    $("#b-descargar").addEventListener("click", descargar);
    $("#h-reporte").focus();
    EIA.ui.anunciar(t("clustering_carteras.anuncio_reporte", { cartera: r.cartera }));
  }
  function descargar() {
    if (!ultimo) return;
    const hoy = new Date().toISOString().slice(0, 10);
    const txt = reporteTexto(ultimo.r, ultimo.sens, t, D.fecha, hoy);
    T.descargarTexto(`reporte_clustering_${ultimo.r.cartera.replace(/[^A-Za-z0-9]+/g, "_")}_${hoy}_corte_${String(ultimo.r.corte).replace(".", "_")}.txt`, txt);
  }
  function compararTodas() {
    const rs = D.carteras.map(c => ({ id: nombre(c.id), pesos: c.pesos, m: C.reporte(D.c04, c.pesos, corte, c.id).m }));
    const cmp = comparar(rs.slice(0, 4)); // las cuatro del sistema
    const filas = rs;
    const tabla = T.tabla(t("clustering_carteras.comp_caption", { corte: n2(corte) }), [
      { t: t("clustering_carteras.col_cartera"), v: r => esc(r.id) }, { t: t("clustering_carteras.m_grupos"), v: r => r.m.grupos + "/" + r.m.activos, num: true },
      { t: t("clustering_carteras.m_enc"), v: r => n2(r.m.ENC), num: true }, { t: t("clustering_carteras.m_mayor"), v: r => pc(r.m.peso_mayor_grupo), num: true },
      { t: t("clustering_carteras.m_dos_mayores"), v: r => pc(r.m.peso_dos_mayores), num: true }, { t: t("clustering_carteras.m_dr"), v: r => n2(r.m.DR), num: true },
      { t: t("clustering_carteras.m_corr"), v: r => n2(r.m.corr_media_pond), num: true }, { t: t("clustering_carteras.m_cofen"), v: r => n2(r.m.cofenetica), num: true },
      { t: t("clustering_carteras.m_silueta"), v: r => n2(r.m.silueta), num: true }, { t: t("clustering_carteras.col_vol"), v: r => EIA.fmt.num(r.m.volatilidad_anual_pct, 1) + " %", num: true }], filas);
    const barras = T.barras(rs.map(r => ({ etiqueta: r.id.split(" (")[0], valor: r.m.ENC, texto: n2(r.m.ENC), marca: r.id === cmp.masConcentrada.id ? t("clustering_carteras.marca_concentrada") : "" })),
      { min: 0, max: Math.max.apply(null, rs.map(r => r.m.ENC)) * 1.1, alt: t("clustering_carteras.enc_alt", { lista: rs.map(r => r.id + " " + n2(r.m.ENC)).join("; ") }) });
    const mc = cmp.masConcentrada;
    $("#comparacion").innerHTML = `<h2 id="h-comp" tabindex="-1">${esc(t("clustering_carteras.comp_titulo", { corte: n2(corte) }))}</h2>${tabla}
<h3>${esc(t("clustering_carteras.enc_h"))}</h3>${barras}
<p class="nota-lectura">${esc(t("clustering_carteras.comp_lectura", { cartera: mc.id, enc: n2(mc.m.ENC), mayor: pc(mc.m.peso_mayor_grupo), dos: pc(mc.m.peso_dos_mayores), dr: n2(mc.m.DR), corr: n2(mc.m.corr_media_pond) }))}</p>
<p class="nota-lectura">${esc(t("clustering_carteras.comp_par", { a: cmp.par.a, b: cmp.par.b, comunes: cmp.par.comunes, na: cmp.par.na, nb: cmp.par.nb, peso: pc(cmp.par.peso) }))}</p>
<p class="mut">${esc(t("clustering_carteras.comp_quinta"))}</p>`;
    $("#h-comp").focus();
  }

  function pintar(datos) {
    D = datos;
    if (!sel || (sel !== PROPIA && !D.carteras.some(c => c.id === sel))) sel = D.carteras[0].id;
    $("#fuente").textContent = t("clustering_carteras.fuente", { fecha: D.fecha ? EIA.fmt.fecha(D.fecha, "larga") : "—" });
    pintarOpciones(); pintarPropia();
    const s = $("#corte"); s.value = String(corte); $("#corte-v").textContent = n2(corte);
    s.oninput = () => { corte = +s.value; $("#corte-v").textContent = n2(corte); };
    $("#b-propia").onclick = usarPropia; $("#b-enviar").onclick = enviar; $("#b-comparar").onclick = compararTodas;
    $("#reporte").innerHTML = ""; $("#comparacion").innerHTML = "";
  }

  EIA.modulo({
    id: "clustering_carteras",
    async cargar() {
      const [c04, c07, c08, meta, ref] = await EIA.todos([EIA.datos("04_matriz_correlacion_covarianza.json"), EIA.datos("07_optimizador_markowitz_nsga.json"),
        EIA.datos("08_portafolios_3_niveles_riesgo.json"), EIA.meta(), T.json("13_clustering_carteras.json").catch(() => null)]);
      return { c04, c07, c08, ref, fecha: (EIA.modo() === "real" && EIA.corte()) || meta.fecha_corte || null, carteras: carterasSistema(c04, c07, c08) };
    },
    pintar
  });
})(typeof window !== "undefined" ? window : globalThis);
