/* Señal de texto (senal_texto.html) — [TG15 Grupo C] Misiones 2 y 3A.
   Muestra la ficha del clasificador de texto (AUC con IC 95 %, tasa base, calibración, días de historial para la
   validación prospectiva), los cinco motores de sentimiento, la señal por activo con su referencia ingenua (mediana del
   universo) y la sensibilidad a K. Parte A de la Misión 3: aplica en el navegador la regla de cuatro señales sobre los
   archivos 05, 06 y 10 del sistema más la señal de texto, muestra la fuerza y el resultado de la prueba de permutación
   (2 000 barajadas, calculada en Python: tg15/data/14_recomendacion_cuatro_senales.json) y compara JS con Python. */
(function (global) {
  "use strict";
  const comun = global.EIA ? global : require("./common.js");
  const EIA = comun.EIA;
  const T = (global.EIALib && global.EIALib.tg15) || require("./lib/tg15.js");
  const SENALES4 = ["clasificadores", "regresion", "tendencia", "texto"];

  /* ═════════════ Modelo de vista (puro) ═════════════ */
  /** Las cuatro señales (true = SUBE) de cada activo y la recomendación con 3 y con 4 señales.
      Regla: SUBE con 3 o más votos, BAJA con 1 o menos; con 2 votos desempatan los clasificadores. */
  function cuatroSenales(c05, c06, c10, texto, umbralEmpate) {
    const u = umbralEmpate == null ? 0.5 : umbralEmpate;
    const d10 = {}; (c10 || []).forEach(a => { d10[a.ticker] = a; });
    const probs = Object.values(texto.activos).map(a => a.prob_texto), med = T.mediana(probs);
    const filas = [];
    Object.keys(texto.activos).forEach(tk => {
      const p = c05 && c05.predicciones[tk], r = c06 && c06.predicciones[tk], a = d10[tk];
      if (!p || !r || !a) return;
      const s = {
        clasificadores: p.votos_sube > p.votos_baja || (p.votos_sube === p.votos_baja && p.prob_media >= u),
        regresion: r.ensamble_mediana[r.ensamble_mediana.length - 1] > r.precio_ultimo,
        tendencia: a.var_1m_pct > 0,
        texto: texto.activos[tk].prob_texto >= med
      };
      const v3 = +s.clasificadores + +s.regresion + +s.tendencia, v4 = v3 + +s.texto;
      const rec3 = v3 >= 2 ? "SUBE" : "BAJA";
      const rec4 = v4 >= 3 ? "SUBE" : v4 <= 1 ? "BAJA" : (s.clasificadores ? "SUBE" : "BAJA");
      filas.push({ ticker: tk, nombre: a.nombre, s, v3, v4, rec3, rec4, fuerza: rec4 === "SUBE" ? v4 : 4 - v4, cambia: rec3 !== rec4,
        prob: texto.activos[tk].prob_texto, confianza: texto.activos[tk].confianza, n_docs: texto.activos[tk].n_docs });
    });
    return { filas, mediana: med };
  }
  /** Activos en que JS y Python dan la misma recomendación de 4 señales (solo si se usaron los mismos datos). */
  function coincidencias(filas, py) {
    return filas.filter(f => py.activos[f.ticker] && py.activos[f.ticker].rec4 === f.rec4).length;
  }

  const SenalTexto = { cuatroSenales, coincidencias, SENALES4 };
  if (typeof module !== "undefined" && module.exports) module.exports = SenalTexto;
  if (typeof document === "undefined") return;

  /* ═════════════ Pintado ═════════════ */
  const { $ } = comun, esc = EIA.esc, t = (k, p) => EIA.t(k, p);
  const n3 = x => (x == null ? "—" : EIA.fmt.num(x, 3));
  let soloGrupo = false;

  function pintarFicha(X) {
    const m = X.modelo, f = X.ficha, sa = X.sin_palabras_del_activo;
    const incluye = m.auc_ic95[0] <= 0.5;
    $("#ficha-texto").innerHTML = `<dl class="ficha-modelo">
<dt>${esc(t("senal_texto.f_modelo"))}</dt><dd>${esc(t("senal_texto.f_modelo_v", { tipo: m.tipo, car: m.caracteristicas, n: m.entrenamiento_mensajes, ntr: m.n_entrenamiento, nte: m.n_prueba }))}</dd>
<dt>${esc(t("senal_texto.f_auc"))}</dt><dd>${esc(t("senal_texto.f_auc_v", { auc: n3(m.auc_prueba), lo: n3(m.auc_ic95[0]), hi: n3(m.auc_ic95[1]) }))} <span class="${incluye ? "dn" : "up"}"><span aria-hidden="true">${incluye ? "⚠" : "✓"}</span> ${esc(t(incluye ? "senal_texto.f_ic_incluye" : "senal_texto.f_ic_excluye"))}</span></dd>
<dt>${esc(t("senal_texto.f_base"))}</dt><dd>${esc(t("senal_texto.f_base_v", { tr: n3(m.tasa_base_entrenamiento), te: n3(m.tasa_base_prueba), solo: n3(m.auc_solo_activo) }))}</dd>
<dt>${esc(t("senal_texto.f_calib"))}</dt><dd>${esc(m.calibracion.map(c => n3(c.predicha) + " → " + n3(c.real)).join(" · "))}</dd>
<dt>${esc(t("senal_texto.f_sin_activo"))}</dt><dd>${esc(t("senal_texto.f_sin_activo_v", { n: sa.palabras_quitadas, caida: n3(sa.caida_auc_mejor) }))}</dd>
<dt>${esc(t("senal_texto.f_historial"))}</dt><dd>${esc(t("senal_texto.f_historial_v", { n: f.dias_historial_validacion_prospectiva, req: f.dias_necesarios }))}</dd>
<dt>${esc(t("senal_texto.f_referencia"))}</dt><dd>${esc(t("senal_texto.f_referencia_v"))}</dd></dl>
<p class="aviso" role="note">${esc(t("senal_texto.advertencia"))}</p>`;
    const vs = Object.entries(m.variantes).map(([k, v]) => ({ k, v, sin: (sa.variantes[k] || {}) }));
    $("#variantes").innerHTML = T.tabla(t("senal_texto.variantes_caption"), [{ t: t("senal_texto.col_variante"), v: x => esc(x.k) }, { t: t("senal_texto.col_auc"), v: x => n3(x.v.AUC), num: true },
      { t: t("senal_texto.col_ic"), v: x => n3(x.v.IC95[0]) + " – " + n3(x.v.IC95[1]), num: true }, { t: t("senal_texto.col_auc_sin"), v: x => n3(x.sin.AUC), num: true },
      { t: t("senal_texto.col_brier"), v: x => n3(x.v.Brier), num: true }], vs);
  }
  function pintarMotores(X) {
    const mo = X.motores;
    if (!mo) { $("#motores").innerHTML = `<p class="mut">${esc(t("senal_texto.sin_motores"))}</p>`; return; }
    $("#motores").innerHTML = `<p>${esc(t("senal_texto.motores_resumen", { n: mo.n_etiquetados, base: n3(mo.tasa_base), contra: mo.mensajes_contradiccion, disp: mo.dispositivo }))}</p>`
      + T.tabla(t("senal_texto.motores_caption"), [{ t: t("senal_texto.col_motor"), v: m => esc(m.nombre) }, { t: t("senal_texto.col_cobertura"), v: m => EIA.fmt.pct(m.cobertura * 100, 1, { signo: false }), num: true },
        { t: t("senal_texto.col_exb"), v: m => n3(m.exactitud_balanceada), num: true }, { t: t("senal_texto.col_f1"), v: m => n3(m.F1_macro), num: true }, { t: t("senal_texto.col_tiempo"), v: m => EIA.fmt.num(m.segundos, 1) + " s", num: true }], mo.motores);
  }
  function pintarSenal(X, cuatro) {
    const filas = Object.entries(X.activos).filter(([tk]) => !soloGrupo || (X.activos_grupo_c || []).includes(tk)).sort((a, b) => b[1].prob_texto - a[1].prob_texto);
    $("#barras-senal").innerHTML = T.barras(filas.map(([tk, a]) => ({ etiqueta: tk, valor: a.prob_texto, texto: n3(a.prob_texto), marca: (a.prob_texto >= cuatro.mediana ? "▲ " : "▼ ") + t("senal_texto.conf_" + a.confianza) })),
      { min: Math.min(0.4, ...filas.map(f => f[1].prob_texto)) - 0.02, max: Math.max(0.7, ...filas.map(f => f[1].prob_texto)) + 0.02, ref: cuatro.mediana, refTexto: t("senal_texto.mediana", { m: n3(cuatro.mediana) }),
        alt: t("senal_texto.barras_alt", { m: n3(cuatro.mediana), lista: filas.map(([tk, a]) => tk + " " + n3(a.prob_texto)).join("; ") }) });
    const sk = X.sensibilidad_K, cambios = Object.entries(sk.cambian_de_lado).map(([k, v]) => t("senal_texto.k_cambios", { k: k.replace("_vs_K10", "").replace("K", ""), n: v.length, lista: v.join(", ") || "—" }));
    $("#sens-k").innerHTML = `<p>${esc(cambios.join(" "))}</p>` + T.tabla(t("senal_texto.k_caption"), [{ t: t("senal_texto.col_activo"), v: x => esc(x[0]) }, { t: "K = 3", v: x => n3(x[1].K3), num: true }, { t: "K = 10", v: x => n3(x[1].K10), num: true }, { t: "K = 30", v: x => n3(x[1].K30), num: true }, { t: t("senal_texto.col_docs"), v: x => X.activos[x[0]].n_docs, num: true }],
      Object.entries(sk.prob_texto).filter(([tk]) => !soloGrupo || (X.activos_grupo_c || []).includes(tk)));
  }
  const chip = (s, nombre) => `<span class="chip ${s ? "chip-up" : "chip-dn"}" title="${esc(nombre)}"><span aria-hidden="true">${s ? "▲" : "▼"}</span> ${esc(EIA.nombre("senal", s ? "SUBE" : "BAJA"))}</span>`;
  function pintarRecomendacion(D, cuatro) {
    const py = D.c14, filas = cuatro.filas.filter(f => !soloGrupo || (D.c12.activos_grupo_c || []).includes(f.ticker));
    const cambian = cuatro.filas.filter(f => f.cambia).length, fuerza = {};
    cuatro.filas.forEach(f => { fuerza[f.fuerza] = (fuerza[f.fuerza] || 0) + 1; });
    const mismos = py && py.fecha_datos_sistema === D.fecha && py.fecha_senal_texto === D.c12.fecha;
    const coinc = py ? coincidencias(cuatro.filas, py) : 0;
    $("#reco-resumen").innerHTML = `<p>${esc(t("senal_texto.reco_resumen", { n: cuatro.filas.length, cambian, sube: cuatro.filas.filter(f => f.rec4 === "SUBE").length, f4: fuerza[4] || 0, f3: fuerza[3] || 0, f2: fuerza[2] || 0 }))}</p>`
      + (py ? `<p class="${mismos && coinc === cuatro.filas.length ? "up" : "mut"}">${esc(t(mismos ? "senal_texto.verif_py" : "senal_texto.verif_py_otra", { c: coinc, n: cuatro.filas.length, fecha: py.fecha_datos_sistema || "—" }))}</p>` : "");
    $("#reco-tabla").innerHTML = T.tabla(t("senal_texto.reco_caption"), [
      { t: t("senal_texto.col_activo"), v: f => esc(f.ticker) }, ...SENALES4.map(s => ({ t: t("senal_texto.senal_" + s), v: f => chip(f.s[s], t("senal_texto.senal_" + s)) })),
      { t: t("senal_texto.col_rec3"), v: f => EIA.ui.chipSenal(f.rec3) }, { t: t("senal_texto.col_rec4"), v: f => EIA.ui.chipSenal(f.rec4) },
      { t: t("senal_texto.col_fuerza"), v: f => `<span aria-hidden="true">${"●".repeat(f.fuerza)}${"○".repeat(4 - f.fuerza)}</span> ${esc(t("senal_texto.fuerza_v", { n: f.fuerza }))}`, num: true },
      { t: t("senal_texto.col_cambia"), v: f => esc(t(f.cambia ? "senal_texto.si" : "senal_texto.no")) }], filas);
    if (py) {
      const p = py.permutacion;
      $("#permutacion").innerHTML = `<p>${esc(t("senal_texto.perm_texto", { n: p.barajadas, real: p.cambios_reales, media: EIA.fmt.num(p.media_azar, 2), p95: p.percentil_95_azar, max: p.maximo_azar, prob: EIA.fmt.num(p.probabilidad_azar_igual_o_mayor, 3) }))}</p>`
        + T.histograma(p.histograma, p.cambios_reales, t("senal_texto.perm_alt", { real: p.cambios_reales, media: EIA.fmt.num(p.media_azar, 2) }), t("senal_texto.perm_real", { n: p.cambios_reales }))
        + `<p class="nota-lectura">${esc(t("senal_texto.perm_lectura"))}</p>`;
    }
  }
  function pintar(D) {
    D.cuatro = cuatroSenales(D.c05, D.c06, D.c10, D.c12, EIA.K && EIA.K.UMBRAL_SENAL);
    $("#fuente").textContent = t("senal_texto.fuente", { fecha: EIA.fmt.fecha(D.c12.fecha, "larga"), datos: D.fecha ? EIA.fmt.fecha(D.fecha, "larga") : "—" });
    pintarFicha(D.c12); pintarMotores(D.c12);
    const todo = () => { pintarSenal(D.c12, D.cuatro); pintarRecomendacion(D, D.cuatro); };
    todo();
    const c = $("#solo-grupo"); c.checked = soloGrupo; c.onchange = () => { soloGrupo = c.checked; todo(); };
  }

  EIA.modulo({
    id: "senal_texto",
    async cargar() {
      const opcional = n => EIA.datos(n).catch(() => null);
      const [c12, c14, c05, c06, c10, meta] = await EIA.todos([T.json("12_senal_texto.json"), T.json("14_recomendacion_cuatro_senales.json").catch(() => null),
        opcional("05_clasificadores_binarios.json"), opcional("06_regresores_precio_30d.json"), EIA.universo(), EIA.meta()]);
      return { c12, c14, c05, c06, c10, fecha: (EIA.modo() === "real" && EIA.corte()) || meta.fecha_corte || null };
    },
    pintar
  });
})(typeof window !== "undefined" ? window : globalThis);
