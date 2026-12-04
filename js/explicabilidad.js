/* Módulo Explicabilidad (explicabilidad.html) — TG14 Grupo C, capa O del catálogo (obligatoria).
   Pinta el contrato investing-ai-transparencia/1.0 que generan las misiones M1 a M4 (transparencia/py) y que el flujo
   publicar-transparencia.yml valida antes de publicar. Regla que recorre la página: ninguna explicación sin su ficha
   (desempeño frente a una referencia ingenua). No calcula nada: solo lee el JSON (criterio O-01). */
(function (global) {
  "use strict";
  const comun = global.EIA ? global : require("./common.js");
  const EIA = comun.EIA;
  const ARCHIVO = "transparencia/data/investing_ai_transparencia.json";
  const PESTANAS = ["fichas", "clasificacion", "regresion", "optimizacion", "monitoreo", "auditoria"];

  /* ═════════════ Funciones puras (se prueban en Node) ═════════════ */

  /** ¿El veredicto de la ficha declara señal? */
  const conSenal = f => String(f && f.veredicto || "").toLowerCase().startsWith("con señal");

  /** Comprueba la aditividad de una explicación local: base + Σ contribuciones = salida. Devuelve el error absoluto. */
  function errorAditividad(loc) {
    return Math.abs(loc.base + loc.contribuciones.reduce((s, c) => s + c.valor, 0) - loc.salida);
  }

  /** Índice de fichas por id. */
  const indice = fichas => Object.fromEntries((fichas || []).map(f => [f.id, f]));

  /** Activos y modelos disponibles por familia, a partir de los ids («vol_BVN», «vollog_BVN», «volreg5_AAPL»…). */
  function catalogo(d) {
    const ids = (d.explicaciones || []).map(e => e.id);
    const activos = prefijo => Array.from(new Set(ids.filter(i => i.startsWith(prefijo + "_")).map(i => i.slice(prefijo.length + 1))));
    return { clasificacion: activos("vol"), regresion: activos("volreg") };
  }

  /** Estado más grave de una lista. */
  const GRAVEDAD = { "VERDE": 0, "ÁMBAR": 1, "ROJO": 2 };
  const peorEstado = lista => lista.reduce((a, x) => (GRAVEDAD[x] > GRAVEDAD[a] ? x : a), "VERDE");

  const Explicabilidad = { conSenal, errorAditividad, indice, catalogo, peorEstado, ARCHIVO };
  if (typeof module !== "undefined" && module.exports) module.exports = Explicabilidad;
  if (typeof document === "undefined") return;
  global.Explicabilidad = Explicabilidad;

  /* ═════════════ Pintado (DOM) ═════════════ */
  const { $, $$ } = comun, esc = EIA.esc, t = (k, p) => EIA.t(k, p);
  const num = (x, d) => (x == null || !Number.isFinite(Number(x)) ? "—" : EIA.fmt.num(x, d == null ? 3 : d));
  const vnombre = v => EIA.nombre("variable", v);
  const gnombre = g => EIA.nombre("grupo_variables", g);
  let D = null, F = {}, activa = "fichas";
  const vista = { clas: null, modeloClas: "vol", reg: null, horizonte: "22", modeloReg: "volreg", tope: null, mon: 0 };

  function chipVeredicto(f) {
    const si = conSenal(f);
    return `<span class="chip ${si ? "chip-up" : "chip-dn"}"><span aria-hidden="true">${si ? "✓" : "✗"}</span> ${esc(t(si ? "explicabilidad.con_senal" : "explicabilidad.sin_senal"))}</span>`;
  }
  function chipEstado(estado) {
    const ico = { "VERDE": "●", "ÁMBAR": "▲", "ROJO": "■" }[estado] || "?";
    const cls = { "VERDE": "estado-verde", "ÁMBAR": "estado-ambar", "ROJO": "estado-rojo" }[estado] || "";
    return `<span class="chip ${cls}"><span aria-hidden="true">${ico}</span> ${esc(EIA.nombre("estado", estado))}</span>`;
  }
  /** Detalle del veredicto: el texto del JSON está en español; en inglés basta el chip. */
  const detalleVeredicto = f => (EIA.idioma() === "es-PE" ? ` <span class="mut">${esc(f.veredicto)}</span>` : "");

  /** Tarjeta con la ficha de un modelo (criterio O-02): siempre al lado de su explicación. */
  function tarjetaFicha(f) {
    if (!f) return `<p class="err">${esc(t("explicabilidad.sin_ficha"))}</p>`;
    const m = f.metrica, ic = m.ic95 ? t("explicabilidad.ic", { inf: num(m.ic95[0]), sup: num(m.ic95[1]) }) : "";
    const filas = [
      [t("explicabilidad.f_metrica"), `${esc(EIA.nombre("metrica", m.nombre))}: <strong>${esc(num(m.valor))}</strong> ${esc(ic)}`],
      [t("explicabilidad.f_referencia"), `${esc(EIA.nombre("referencia", f.referencia.nombre))}: ${esc(num(f.referencia.valor))}`],
      f.tasa_base != null ? [t("explicabilidad.f_tasa_base"), esc(num(f.tasa_base))] : null,
      f.mae ? [t("explicabilidad.f_mae"), esc(t("explicabilidad.mae_valores", { pers: num(f.mae.persistencia), modelo: num(f.mae.modelo) }))] : null,
      [t("explicabilidad.f_veredicto"), chipVeredicto(f) + detalleVeredicto(f)],
      f.metodo_explicacion ? [t("explicabilidad.f_metodo"), esc(f.metodo_explicacion)] : null,
      [t("explicabilidad.f_version"), `<code>${esc(f.version)}</code>`]
    ].filter(Boolean);
    return `<div class="ficha-modelo"><h3>${esc(t("explicabilidad.ficha_de", { modelo: f.nombre }))}</h3><dl>${
      filas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl></div>`;
  }

  /** Gráfico de barras horizontales (contribuciones, importancias o pesos) con su tabla alternativa. */
  function barras(destino, cfg) {
    const filas = cfg.filas.slice().reverse(); // ECharts dibuja de abajo hacia arriba
    return EIA.ui.grafico(destino, {
      id: cfg.id, alto: Math.max(220, 34 * cfg.filas.length + 80), titulo: cfg.titulo,
      opciones: c => ({
        grid: { left: 10, right: 70, top: 20, bottom: 30, containLabel: true },
        tooltip: { trigger: "item", valueFormatter: v => num(v, cfg.decimales) },
        xAxis: { type: "value", axisLabel: { color: c.mut }, splitLine: { lineStyle: { color: c.bd } } },
        yAxis: { type: "category", data: filas.map(f => f.etiqueta), axisLabel: { color: c.fg } },
        series: [{ type: "bar", data: filas.map(f => ({ value: f.valor, itemStyle: { color: f.valor >= 0 ? (cfg.colorPos || c.dn) : (cfg.colorNeg || c.up) } })),
          label: { show: true, position: "right", color: c.fg, formatter: p => (p.value > 0 && cfg.signo !== false ? "+" : "") + num(p.value, cfg.decimales) } }]
      }),
      tabla: () => ({
        titulo: cfg.titulo,
        columnas: [{ clave: "etiqueta", titulo: cfg.colEtiqueta, tipo: "texto" },
          { clave: "valor", titulo: cfg.colValor, tipo: "num", ordenable: true, fmt: v => esc((v > 0 && cfg.signo !== false ? "+" : "") + num(v, cfg.decimales)) }]
          .concat(cfg.columnasExtra || []),
        filas: cfg.filas, claveFila: f => f.etiqueta
      }),
      resumen: () => cfg.resumen
    });
  }

  function selector(id, etiqueta, opciones, valor, alCambiar) {
    return { html: `<div><label for="${id}">${esc(etiqueta)}</label><select id="${id}">${
      opciones.map(([v, txt]) => `<option value="${esc(v)}"${String(v) === String(valor) ? " selected" : ""}>${esc(txt)}</option>`).join("")}</select></div>`,
    enlazar: raiz => $("#" + id, raiz).addEventListener("change", e => alCambiar(e.target.value)) };
  }

  /* ─────────── Resumen del contrato ─────────── */
  function pintarResumen() {
    const n = { fichas: D.fichas.length, explicaciones: D.explicaciones.length, opt: (D.optimizacion || []).length };
    const senal = D.fichas.filter(conSenal).length;
    const estados = (D.monitoreo && D.monitoreo.activos || []).map(x => x.estado);
    $("#resumen-contrato").innerHTML = `<h2>${esc(t("explicabilidad.resumen_titulo"))}</h2>
<p>${esc(t("explicabilidad.resumen_texto", { fichas: n.fichas, expl: n.explicaciones, opt: n.opt, senal, corte: EIA.fmt.fecha(D.corte, "larga") }))}</p>
<p class="mut">${esc(t("explicabilidad.regla_honestidad"))}</p>
${estados.length ? `<p>${esc(t("explicabilidad.semaforo_resumen"))} ${(D.monitoreo.activos).map(x => `${esc(x.activo)} ${chipEstado(x.estado)}`).join(" · ")}</p>` : ""}
<p class="mut"><small>${esc(t("explicabilidad.fuente", { contrato: D.contrato, origen: D.origen }))}</small></p>`;
  }

  /* ─────────── Pestañas (patrón ARIA tabs, flechas y Inicio/Fin) ─────────── */
  function pintarPestanas() {
    $("#pestanas").innerHTML = PESTANAS.map(p => `<button type="button" role="tab" id="tab-${p}" aria-controls="panel-${p}" aria-selected="${p === activa}" tabindex="${p === activa ? 0 : -1}">${esc(t("explicabilidad.tab_" + p))}</button>`).join("");
    $("#paneles").innerHTML = PESTANAS.map(p => `<section role="tabpanel" id="panel-${p}" aria-labelledby="tab-${p}" tabindex="0"${p === activa ? "" : " hidden"}></section>`).join("");
  }
  function elegirPestana(p, foco) {
    activa = p;
    PESTANAS.forEach(x => {
      const b = $("#tab-" + x), sel = x === p;
      b.setAttribute("aria-selected", String(sel)); b.tabIndex = sel ? 0 : -1;
      $("#panel-" + x).hidden = !sel;
      if (sel && foco) b.focus();
    });
    pintarPanel();
    try { global.history.replaceState(null, "", "#" + p); } catch (e) { /* sin historial */ }
  }
  function enlazarPestanas() {
    const caja = $("#pestanas");
    caja.onclick = e => { const b = e.target.closest("[role=tab]"); if (b) elegirPestana(b.id.slice(4), false); };
    caja.onkeydown = e => {
      const i = PESTANAS.indexOf(activa);
      const destino = { ArrowRight: (i + 1) % PESTANAS.length, ArrowLeft: (i - 1 + PESTANAS.length) % PESTANAS.length, Home: 0, End: PESTANAS.length - 1 }[e.key];
      if (destino === undefined) return;
      e.preventDefault(); elegirPestana(PESTANAS[destino], true);
    };
  }
  function pintarPanel() {
    ({ fichas: pFichas, clasificacion: pClasificacion, regresion: pRegresion, optimizacion: pOptimizacion, monitoreo: pMonitoreo, auditoria: pAuditoria })[activa]($("#panel-" + activa));
  }

  /* ─────────── Fichas de todos los modelos ─────────── */
  function pFichas(caja) {
    caja.innerHTML = `<div class="card"><h2>${esc(t("explicabilidad.fichas_titulo"))}</h2><p class="mut">${esc(t("explicabilidad.fichas_ayuda"))}</p><div id="t-fichas"></div></div>`;
    EIA.ui.tabla($("#t-fichas", caja), {
      id: "tabla-fichas", titulo: t("explicabilidad.fichas_caption", { n: D.fichas.length }),
      columnas: [
        { clave: "nombre", titulo: t("explicabilidad.col_modelo"), tipo: "texto", ordenable: true, fmt: v => esc(v) },
        { clave: "familia", titulo: t("explicabilidad.col_familia"), tipo: "texto", ordenable: true, fmt: v => esc(EIA.nombre("familia", v)) },
        { clave: "metrica", titulo: t("explicabilidad.col_metrica"), tipo: "texto", valor: f => EIA.nombre("metrica", f.metrica.nombre), fmt: v => esc(v) },
        { clave: "valor", titulo: t("explicabilidad.col_valor"), tipo: "num", ordenable: true, valor: f => f.metrica.valor, fmt: v => esc(num(v)) },
        { clave: "ic", titulo: t("explicabilidad.col_ic"), tipo: "texto", valor: f => (f.metrica.ic95 ? num(f.metrica.ic95[0]) + " – " + num(f.metrica.ic95[1]) : "—"), fmt: v => esc(v) },
        { clave: "ref", titulo: t("explicabilidad.col_referencia"), tipo: "texto", valor: f => EIA.nombre("referencia", f.referencia.nombre) + ": " + num(f.referencia.valor), fmt: v => esc(v) },
        { clave: "senal", titulo: t("explicabilidad.col_veredicto"), tipo: "texto", ordenable: true, valor: f => (conSenal(f) ? 1 : 0), fmt: (v, f) => chipVeredicto(f) },
        { clave: "version", titulo: t("explicabilidad.col_version"), tipo: "texto", fmt: v => `<code>${esc(v)}</code>` }
      ],
      filas: D.fichas, claveFila: f => f.id
    });
  }

  /* ─────────── Clasificación ─────────── */
  function pClasificacion(caja) {
    const cat = catalogo(D).clasificacion;
    if (!vista.clas) vista.clas = cat[0];
    const sA = selector("clas-activo", t("comun.activo"), cat.map(a => [a, a]), vista.clas, v => { vista.clas = v; pClasificacion(caja); });
    const sM = selector("clas-modelo", t("explicabilidad.modelo"), [["vol", t("explicabilidad.modelo_xgb")], ["vollog", t("explicabilidad.modelo_logistica")]],
      vista.modeloClas, v => { vista.modeloClas = v; pClasificacion(caja); });
    const id = vista.modeloClas + "_" + vista.clas, e = D.explicaciones.find(x => x.id === id), f = F[id];
    const loc = e.locales[0], err = errorAditividad(loc);
    caja.innerHTML = `<div class="card"><h2>${esc(t("explicabilidad.clas_titulo"))}</h2><p class="mut">${esc(t("explicabilidad.clas_ayuda"))}</p>
<div class="row">${sA.html}${sM.html}</div></div>
<div class="dos-col"><div class="card">${tarjetaFicha(f)}</div>
<div class="card"><h3>${esc(t("explicabilidad.por_que_hoy", { activo: vista.clas, fecha: EIA.fmt.fecha(loc.fecha) }))}</h3>
${conSenal(f) ? "" : `<p class="aviso" role="note"><span class="aviso-ico" aria-hidden="true">⚠</span><span>${esc(t("explicabilidad.aviso_sin_senal"))}</span></p>`}
<p>${esc(t("explicabilidad.prob_hoy", { p: num(loc.probabilidad, 3) }))}</p>
<p class="comprobacion"><span class="${err < 2e-3 ? "up" : "dn"}"><span aria-hidden="true">${err < 2e-3 ? "✓" : "✗"}</span> ${esc(t("explicabilidad.aditividad", { base: num(loc.base), suma: num(loc.salida - loc.base), salida: num(loc.salida), error: err.toExponential(1) }))}</span></p>
<p class="mut">${esc(t("explicabilidad.lectura_logodds"))}</p></div></div>
<div id="g-clas-local"></div>
<div class="dos-col"><div class="card"><h3>${esc(t("explicabilidad.grupos_titulo"))}</h3><div id="t-grupos"></div></div>
<div class="card"><h3>${esc(t("explicabilidad.lime_titulo"))}</h3><div id="lime"></div></div></div>
<div class="card"><h3>${esc(t("explicabilidad.global_titulo"))}</h3><p class="mut">${esc(t("explicabilidad.global_ayuda"))}</p><div id="t-global"></div></div>`;
    sA.enlazar(caja); sM.enlazar(caja);
    barras($("#g-clas-local", caja), {
      id: "g-clas", titulo: t("explicabilidad.contrib_titulo", { activo: vista.clas }), decimales: 3,
      colEtiqueta: t("explicabilidad.col_variable"), colValor: t("explicabilidad.col_contribucion"),
      filas: loc.contribuciones.map(c => ({ etiqueta: vnombre(c.variable), valor: c.valor })),
      resumen: t("explicabilidad.contrib_resumen", { activo: vista.clas, top: loc.contribuciones.slice(0, 3).map(c => vnombre(c.variable)).join(", ") })
    });
    EIA.ui.tabla($("#t-grupos", caja), {
      id: "tabla-grupos", titulo: t("explicabilidad.grupos_caption"),
      columnas: [{ clave: "grupo", titulo: t("explicabilidad.col_grupo"), tipo: "texto", fmt: v => esc(gnombre(v)) },
        { clave: "valor", titulo: t("explicabilidad.col_contribucion"), tipo: "num", ordenable: true, fmt: v => contribRiesgo(v) },
        { clave: "perm", titulo: t("explicabilidad.col_perm_grupo"), tipo: "num", ordenable: true, fmt: v => esc(num(v)) }],
      filas: e.grupos.map(g => ({ grupo: g.grupo, valor: g.valor, perm: ((e.permutacion_grupos || []).find(x => x.grupo === g.grupo) || {}).valor })),
      claveFila: g => g.grupo
    });
    const L = e.lime;
    $("#lime", caja).innerHTML = !L ? `<p class="mut">${esc(t("explicabilidad.lime_no_aplica"))}</p>`
      : `<p>${esc(t("explicabilidad.lime_r2", { r2: num(L.r2) }))}</p><p class="mut">${esc(t("explicabilidad.lime_puerta", { r2: num(0.7, 1), top: EIA.fmt.pct(90, 0, { signo: false }), semillas: 30 }))}</p>${
        L.se_muestra ? `<p class="up"><span aria-hidden="true">✓</span> ${esc(t("explicabilidad.lime_pasa", { razones: L.razones.map(vnombre).join(", ") }))}</p>`
          : `<p class="dn"><span aria-hidden="true">✗</span> ${esc(t("explicabilidad.lime_oculto"))}</p>${
            (L.razones_puerta_original || []).length ? `<p class="mut">${esc(t("explicabilidad.lime_original", { razones: L.razones_puerta_original.map(vnombre).join(", ") }))}</p>` : ""}`}`;
    const shap = Object.fromEntries(e.global.map(x => [x.variable, x.valor])), perm = Object.fromEntries((e.permutacion || []).map(x => [x.variable, x.valor]));
    const vars = Array.from(new Set(e.global.map(x => x.variable).concat((e.permutacion || []).map(x => x.variable))));
    EIA.ui.tabla($("#t-global", caja), {
      id: "tabla-global", titulo: t("explicabilidad.global_caption", { activo: vista.clas }),
      columnas: [{ clave: "variable", titulo: t("explicabilidad.col_variable"), tipo: "texto", fmt: v => esc(vnombre(v)) },
        { clave: "shap", titulo: t("explicabilidad.col_shap_medio"), tipo: "num", ordenable: true, valor: x => (x.shap == null ? -Infinity : x.shap), fmt: v => esc(num(v)) },
        { clave: "perm", titulo: t("explicabilidad.col_perm"), tipo: "num", ordenable: true, valor: x => (x.perm == null ? -Infinity : x.perm), fmt: v => esc(num(v)) }],
      filas: vars.map(v => ({ variable: v, shap: shap[v], perm: perm[v] })), claveFila: x => x.variable, orden: { clave: "shap", dir: "desc" }
    });
  }

  /* ─────────── Regresión ─────────── */
  function pRegresion(caja) {
    const cat = catalogo(D).regresion;
    if (!vista.reg) vista.reg = cat[0];
    const sA = selector("reg-activo", t("comun.activo"), cat.map(a => [a, a]), vista.reg, v => { vista.reg = v; pRegresion(caja); });
    const sH = selector("reg-h", t("explicabilidad.horizonte"), [["22", t("explicabilidad.sesiones", { n: 22 })], ["5", t("explicabilidad.sesiones", { n: 5 })]],
      vista.horizonte, v => { vista.horizonte = v; pRegresion(caja); });
    const sM = selector("reg-modelo", t("explicabilidad.modelo"), [["volreg", t("explicabilidad.modelo_xgb")], ["volreglin", t("explicabilidad.modelo_lineal")]],
      vista.modeloReg, v => { vista.modeloReg = v; pRegresion(caja); });
    const suf = vista.horizonte === "5" ? "5" : "", id = vista.modeloReg + suf + "_" + vista.reg;
    const e = D.explicaciones.find(x => x.id === id), f = F[id], loc = e.locales[0], err = errorAditividad(loc);
    const fr = F["ret22_" + vista.reg];
    const banda = loc.banda_anual_pct ? `<p>${esc(t("explicabilidad.vol_prevista", { vol: num(loc.anual_pct, 1), inf: num(loc.banda_anual_pct[0], 1), sup: num(loc.banda_anual_pct[1], 1) }))}</p>
<div class="banda" role="img" aria-label="${esc(t("explicabilidad.banda_aria", { inf: num(loc.banda_anual_pct[0], 1), vol: num(loc.anual_pct, 1), sup: num(loc.banda_anual_pct[1], 1) }))}">${bandaHTML(loc)}</div>
<p class="mut">${esc(t("explicabilidad.banda_ayuda"))}</p>` : `<p>${esc(t("explicabilidad.salida_diaria", { v: num(loc.salida) }))}</p>`;
    caja.innerHTML = `<div class="card"><h2>${esc(t("explicabilidad.reg_titulo"))}</h2><p class="mut">${esc(t("explicabilidad.reg_ayuda"))}</p>
<div class="row">${sA.html}${sH.html}${sM.html}</div></div>
<div class="dos-col"><div class="card">${tarjetaFicha(f)}</div>
<div class="card"><h3>${esc(t("explicabilidad.prevision", { activo: vista.reg, fecha: EIA.fmt.fecha(loc.fecha) }))}</h3>
${conSenal(f) ? "" : `<p class="aviso" role="note"><span class="aviso-ico" aria-hidden="true">⚠</span><span>${esc(t("explicabilidad.aviso_sin_senal_reg"))}</span></p>`}
${banda}
<p class="comprobacion"><span class="${err < 2e-3 ? "up" : "dn"}"><span aria-hidden="true">${err < 2e-3 ? "✓" : "✗"}</span> ${esc(t("explicabilidad.aditividad", { base: num(loc.base), suma: num(loc.salida - loc.base), salida: num(loc.salida), error: err.toExponential(1) }))}</span></p></div></div>
<div id="g-reg"></div>
<div class="card"><h3>${esc(t("explicabilidad.ret_titulo", { activo: vista.reg }))}</h3>${fr ? tarjetaFicha(fr) : ""}
<p class="dn"><span aria-hidden="true">✗</span> ${esc(t("explicabilidad.ret_oculto"))}</p></div>`;
    sA.enlazar(caja); sH.enlazar(caja); sM.enlazar(caja);
    barras($("#g-reg", caja), {
      id: "g-reg-c", titulo: t("explicabilidad.contrib_reg_titulo", { activo: vista.reg }), decimales: 4,
      colEtiqueta: t("explicabilidad.col_variable"), colValor: t("explicabilidad.col_contribucion_reg"),
      filas: loc.contribuciones.map(c => ({ etiqueta: vnombre(c.variable), valor: c.valor })),
      resumen: t("explicabilidad.contrib_resumen", { activo: vista.reg, top: loc.contribuciones.slice(0, 3).map(c => vnombre(c.variable)).join(", ") })
    });
  }
  function bandaHTML(loc) {
    const [a, b] = loc.banda_anual_pct, v = loc.anual_pct, lo = Math.min(a, v) * 0.8, hi = Math.max(b, v) * 1.1, x = z => ((z - lo) / (hi - lo)) * 100;
    return `<div class="banda-eje"><span class="banda-rango" style="left:${x(a)}%;width:${x(b) - x(a)}%"></span><span class="banda-punto" style="left:${x(v)}%" aria-hidden="true">◆</span></div>
<div class="banda-rotulos"><span>p10 ${esc(num(a, 1))} %</span><span>${esc(num(v, 1))} %</span><span>p90 ${esc(num(b, 1))} %</span></div>`;
  }

  /* ─────────── Optimización ─────────── */
  function pOptimizacion(caja) {
    const lista = D.optimizacion || [];
    if (!vista.tope) vista.tope = lista[0].id;
    const o = lista.find(x => x.id === vista.tope), f = F[o.id];
    const sT = selector("opt-tope", t("explicabilidad.tope"), lista.map(x => [x.id, t("explicabilidad.tope_valor", { tope: x.tope_pct })]), vista.tope, v => { vista.tope = v; pOptimizacion(caja); });
    const sumaE = o.activos.reduce((s, a) => s + a.contrib_riesgo_pp, 0), sumaS = o.activos.reduce((s, a) => s + a.shapley_sharpe, 0);
    const oos = o.fuera_de_muestra || [];
    const jv = o.juego_menor_volatilidad;
    caja.innerHTML = `<div class="card"><h2>${esc(t("explicabilidad.opt_titulo"))}</h2><p class="mut">${esc(t("explicabilidad.opt_ayuda"))}</p><div class="row">${sT.html}</div></div>
<div class="dos-col"><div class="card">${tarjetaFicha(f)}
<p>${esc(t("explicabilidad.oos", { ms: num(oos[0] && oos[0]["Sharpe fuera"], 2), un: num(oos[1] && oos[1]["Sharpe fuera"], 2), est: num(oos[0] && oos[0]["Sharpe en la estimación"], 2) }))}</p></div>
<div class="card"><h3>${esc(t("explicabilidad.comprobaciones"))}</h3>
<p class="comprobacion"><span class="${Math.abs(sumaE - o.volatilidad_pct) < 0.02 ? "up" : "dn"}"><span aria-hidden="true">${Math.abs(sumaE - o.volatilidad_pct) < 0.02 ? "✓" : "✗"}</span> ${esc(t("explicabilidad.euler_ok", { suma: num(sumaE, 3), vol: num(o.volatilidad_pct, 3) }))}</span></p>
<p class="comprobacion"><span class="${Math.abs(sumaS - o.valor_juego) < 0.01 ? "up" : "dn"}"><span aria-hidden="true">${Math.abs(sumaS - o.valor_juego) < 0.01 ? "✓" : "✗"}</span> ${esc(t("explicabilidad.shapley_ok", { suma: num(sumaS, 3), v: num(o.valor_juego, 3) }))}</span></p>
<p class="mut">${esc(t("explicabilidad.juego_sharpe"))}</p>${jv ? `<p class="mut">${esc(t("explicabilidad.juego_vol", { ref: num(jv.sigma_ref_pct, 2), rho: num(jv.spearman_con_sharpe, 2) }))}</p>` : ""}
<p class="aviso" role="note"><span class="aviso-ico" aria-hidden="true">⚠</span><span>${esc(t("explicabilidad.mu_aviso"))}</span></p></div></div>
<div id="g-pesos"></div>
<div class="card"><h3>${esc(t("explicabilidad.activos_titulo"))}</h3><div id="t-opt"></div></div>
${o.mu_alternativos_fuera_de_muestra ? `<div class="card"><h3>${esc(t("explicabilidad.mu_alt_titulo"))}</h3><div id="t-mu"></div><p class="mut">${esc(t("explicabilidad.mu_alt_ayuda"))}</p></div>` : ""}
<div class="card" id="contradicciones"></div>`;
    sT.enlazar(caja);
    const ord = o.activos.slice().sort((a, b) => b.peso_pct - a.peso_pct);
    barras($("#g-pesos", caja), {
      id: "g-opt", titulo: t("explicabilidad.pesos_titulo", { tope: o.tope_pct }), decimales: 2,
      colEtiqueta: t("comun.activo"), colValor: t("explicabilidad.col_peso"),
      filas: ord.map(a => ({ etiqueta: a.activo, valor: a.peso_pct })),
      colorPos: "#0072b2", colorNeg: "#0072b2", signo: false,
      resumen: t("explicabilidad.pesos_resumen", { lista: ord.filter(a => a.peso_pct > 0.5).map(a => a.activo + " " + num(a.peso_pct, 1) + " %").join(", ") })
    });
    EIA.ui.tabla($("#t-opt", caja), {
      id: "tabla-opt", titulo: t("explicabilidad.activos_caption", { tope: o.tope_pct }),
      columnas: [
        { clave: "activo", titulo: t("comun.activo"), tipo: "texto", ordenable: true },
        { clave: "peso_pct", titulo: t("explicabilidad.col_peso"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 2)) },
        { clave: "contrib_retorno_pp", titulo: t("explicabilidad.col_aporte_ret"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 2)) },
        { clave: "contrib_riesgo_pp", titulo: t("explicabilidad.col_aporte_riesgo"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 2)) },
        { clave: "shapley_sharpe", titulo: t("explicabilidad.col_shapley"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 3)) },
        { clave: "shapley_menor_vol_pp", titulo: t("explicabilidad.col_shapley_vol"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 2)) },
        { clave: "rango", titulo: t("explicabilidad.col_rango"), tipo: "texto", valor: a => num(a.p5_peso_pct, 1) + " – " + num(a.p95_peso_pct, 1), fmt: v => esc(v) }
      ],
      filas: o.activos, claveFila: a => a.activo, orden: { clave: "peso_pct", dir: "desc" }
    });
    if (o.mu_alternativos_fuera_de_muestra) EIA.ui.tabla($("#t-mu", caja), {
      id: "tabla-mu", titulo: t("explicabilidad.mu_alt_caption"),
      columnas: [{ clave: "cartera", titulo: t("explicabilidad.col_cartera"), tipo: "texto" },
        { clave: "Sharpe fuera", titulo: t("explicabilidad.col_sharpe_fuera"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 2)) }],
      filas: o.mu_alternativos_fuera_de_muestra, claveFila: x => x.cartera
    });
    pintarContradicciones($("#contradicciones", caja), o);
  }

  /** Criterio O-06: cuando Clasificación y Optimizador parecen contradecirse, se explican las dos preguntas. */
  function pintarContradicciones(caja, o) {
    const R = D.recomendaciones;
    if (!R) { caja.hidden = true; return; }
    const pesos = Object.fromEntries(o.activos.map(a => [a.activo, a.peso_pct]));
    const casos = R.items.map(r => ({ activo: r.activo, senal: r.senal, peso: pesos[r.activo] }))
      .filter(x => x.peso != null && ((x.senal === "EVITAR" && x.peso >= 10) || (x.senal === "COMPRAR" && x.peso < 1)));
    caja.innerHTML = `<h3>${esc(t("explicabilidad.contra_titulo"))}</h3>
<p class="aviso" role="note"><span class="aviso-ico" aria-hidden="true">⚠</span><span>${esc(t("explicabilidad.contra_auc", { auc: num(R.auc_ranking, 2) }))}</span></p>
${casos.length ? `<ul>${casos.map(x => `<li><strong>${esc(x.activo)}</strong>: ${esc(t("explicabilidad.contra_caso", { senal: EIA.nombre("recomendacion", x.senal.toLowerCase()), peso: num(x.peso, 1) }))}</li>`).join("")}</ul>` : `<p>${esc(t("explicabilidad.contra_ninguna"))}</p>`}
<p><strong>${esc(t("explicabilidad.contra_pregunta_clas"))}</strong> ${esc(t("explicabilidad.contra_resp_clas"))}</p>
<p><strong>${esc(t("explicabilidad.contra_pregunta_opt"))}</strong> ${esc(t("explicabilidad.contra_resp_opt"))}</p>
<p class="mut">${esc(t("explicabilidad.contra_cierre"))}</p>`;
  }

  /* ─────────── Monitoreo ─────────── */
  function pMonitoreo(caja) {
    const M = D.monitoreo, lista = M.activos || [Object.assign({ activo: M.activo }, M)];
    const x = lista[vista.mon] || lista[0];
    const sA = selector("mon-activo", t("comun.activo"), lista.map((a, i) => [i, a.activo]), vista.mon, v => { vista.mon = Number(v); pMonitoreo(caja); });
    const c = x.comparacion_umbral;
    caja.innerHTML = `<div class="card"><h2>${esc(t("explicabilidad.mon_titulo"))}</h2>
<p><strong>${esc(t("explicabilidad.regla"))}</strong> ${esc(EIA.idioma() === "es-PE" ? M.regla : t("explicabilidad.regla_en"))}</p>
<p class="mut">${esc(t("explicabilidad.retraso", { n: 22 }))}</p>
<div class="semaforos">${lista.map(a => `<div class="semaforo-item"><strong>${esc(a.activo)}</strong> ${chipEstado(a.estado)}</div>`).join("")}</div>
<div class="row">${sA.html}</div></div>
<div class="dos-col"><div class="card"><h3>${esc(t("explicabilidad.estado_de", { activo: x.activo }))} ${chipEstado(x.estado)}</h3>
<p>${esc(t("explicabilidad.estado_detalle", { n: x.variables.filter(v => v.alarma).length, q: x.ultimo_trimestre || "", hab: num((x.trimestres[x.trimestres.length - 1] || {}).habilidad_brier), vix: num(x.vix_corte, 2) }))}</p>
<p class="mut">${esc(t("explicabilidad.verde_no_calma"))}</p>
${c ? `<div id="t-umbral"></div>` : ""}</div>
<div class="card"><h3>${esc(t("explicabilidad.psi_titulo"))}</h3><div id="t-psi"></div></div></div>
<div id="g-hab"></div>`;
    sA.enlazar(caja);
    if (c) EIA.ui.tabla($("#t-umbral", caja), {
      id: "tabla-umbral", titulo: t("explicabilidad.umbral_caption"),
      columnas: [{ clave: "u", titulo: t("explicabilidad.col_umbral"), tipo: "texto" },
        { clave: "fa", titulo: t("explicabilidad.col_falsas"), tipo: "num", fmt: (v, f) => esc(String(v)) + (f.faL ? ` <span class="mut">(${esc(f.faL)})</span>` : "") },
        { clave: "sil", titulo: t("explicabilidad.col_silenciosas"), tipo: "num", fmt: (v, f) => esc(String(v)) + (f.silL ? ` <span class="mut">(${esc(f.silL)})</span>` : "") },
        { clave: "det", titulo: t("explicabilidad.col_detectadas"), tipo: "num" }],
      filas: ["p95", "p90"].map(u => ({ u: t("explicabilidad.percentil_" + u), fa: c[u].falsas_alarmas.length, faL: c[u].falsas_alarmas.join(", "), sil: c[u].sin_alarma.length, silL: c[u].sin_alarma.join(", "), det: c[u].detectadas.length })),
      claveFila: f => f.u
    });
    EIA.ui.tabla($("#t-psi", caja), {
      id: "tabla-psi", titulo: t("explicabilidad.psi_caption", { activo: x.activo }),
      columnas: [{ clave: "variable", titulo: t("explicabilidad.col_variable"), tipo: "texto", fmt: v => esc(vnombre(v)) },
        { clave: "psi_63", titulo: t("explicabilidad.col_psi"), tipo: "num", ordenable: true, fmt: v => esc(num(v, 3)) },
        { clave: "umbral", titulo: t("explicabilidad.col_u95"), tipo: "num", fmt: v => esc(num(v, 3)) },
        { clave: "umbral_p90", titulo: t("explicabilidad.col_u90"), tipo: "num", fmt: v => esc(num(v, 3)) },
        { clave: "alarma", titulo: t("explicabilidad.col_alarma"), tipo: "texto", fmt: (v, f) => (v ? `<span class="dn"><span aria-hidden="true">■</span> ${esc(t("explicabilidad.alarma_si"))}</span>`
          : (f.alarma_p90 ? `<span class="estado-ambar"><span aria-hidden="true">▲</span> ${esc(t("explicabilidad.alarma_p90"))}</span>` : `<span class="up"><span aria-hidden="true">●</span> ${esc(t("explicabilidad.alarma_no"))}</span>`)) }],
      filas: x.variables, claveFila: v => v.variable, orden: { clave: "psi_63", dir: "desc" }
    });
    const tr = x.trimestres;
    EIA.ui.grafico($("#g-hab", caja), {
      id: "g-habilidad", alto: 320, titulo: t("explicabilidad.hab_titulo", { activo: x.activo }),
      opciones: col => ({
        grid: { left: 60, right: 20, top: 20, bottom: 60 }, tooltip: { trigger: "axis" },
        xAxis: { type: "category", data: tr.map(q => q.trimestre), axisLabel: { color: col.mut, rotate: 45 } },
        yAxis: { type: "value", axisLabel: { color: col.mut }, splitLine: { lineStyle: { color: col.bd } } },
        series: [{ type: "bar", name: t("explicabilidad.col_habilidad"), data: tr.map(q => ({ value: q.habilidad_brier, itemStyle: { color: q.habilidad_brier > 0 ? col.up : col.dn, decal: q.variables_en_alarma > 0 ? { symbol: "rect", dashArrayX: [1, 0], dashArrayY: [2, 4], rotation: 0.8 } : null } })),
          label: { show: true, position: "top", color: col.fg, formatter: p => (tr[p.dataIndex].variables_en_alarma > 0 ? "■" : "") } }]
      }),
      tabla: () => ({
        titulo: t("explicabilidad.hab_caption", { activo: x.activo }),
        columnas: [{ clave: "trimestre", titulo: t("explicabilidad.col_trimestre"), tipo: "texto" },
          { clave: "habilidad_brier", titulo: t("explicabilidad.col_habilidad"), tipo: "num", ordenable: true, fmt: v => EIA.ui.variacionNum(v) },
          { clave: "auc", titulo: t("explicabilidad.col_auc"), tipo: "num", fmt: v => esc(num(v)) },
          { clave: "variables_en_alarma", titulo: t("explicabilidad.col_alarmas95"), tipo: "num" },
          { clave: "variables_en_alarma_p90", titulo: t("explicabilidad.col_alarmas90"), tipo: "num" }],
        filas: tr, claveFila: q => q.trimestre
      }),
      resumen: () => t("explicabilidad.hab_resumen", { activo: x.activo, neg: tr.filter(q => q.habilidad_brier <= 0).length, n: tr.length })
    });
  }

  /* ─────────── Auditoría ─────────── */
  function pAuditoria(caja) {
    const A = D.auditoria, r = A.reproduccion, al = A.alteracion || {};
    const marca = ok => `<span class="${ok ? "up" : "dn"}"><span aria-hidden="true">${ok ? "✓" : "✗"}</span> ${esc(t(ok ? "explicabilidad.si" : "explicabilidad.no"))}</span>`;
    caja.innerHTML = `<div class="dos-col"><div class="card"><h2>${esc(t("explicabilidad.aud_titulo"))}</h2>
<dl class="lista-def"><dt>${esc(t("explicabilidad.aud_reproduccion", { n: r.registros }))}</dt><dd>${marca(r.ok)}</dd>
<dt>${esc(t("explicabilidad.aud_alteracion", { n: al.registro_alterado }))}</dt><dd>${marca(al.detectada)} ${al.posicion_detectada ? esc(t("explicabilidad.aud_posicion", { n: al.posicion_detectada })) : ""}</dd>
<dt>${esc(t("explicabilidad.aud_cadena"))}</dt><dd>${esc(t("explicabilidad.cadena_desc", { alg: "SHA-256" }))}<br><code class="huella">${esc(A.cadena ? A.cadena.ultima_huella : "")}</code></dd></dl>
<p><a href="historial.html">${esc(t("explicabilidad.ir_historial"))}</a></p></div>
<div class="card"><h3>${esc(t("explicabilidad.aud_versiones"))}</h3><div id="t-ver"></div>
<p><strong>${esc(t("explicabilidad.aud_politica"))}</strong> ${esc(EIA.idioma() === "es-PE" ? A.politica_reentrenamiento : t("explicabilidad.politica_en"))}</p></div></div>
<div class="card"><h3>${esc(t("explicabilidad.aud_huellas"))}</h3><div id="t-huellas"></div></div>`;
    EIA.ui.tabla($("#t-ver", caja), { id: "tabla-ver", titulo: t("explicabilidad.aud_versiones"),
      columnas: [{ clave: "k", titulo: t("explicabilidad.col_componente"), tipo: "texto" }, { clave: "v", titulo: t("explicabilidad.col_version"), tipo: "texto", fmt: v => `<code>${esc(v)}</code>` }],
      filas: Object.entries(A.versiones || {}).map(([k, v]) => ({ k, v: String(v) })), claveFila: x => x.k });
    EIA.ui.tabla($("#t-huellas", caja), { id: "tabla-huellas", titulo: t("explicabilidad.aud_huellas"),
      columnas: [{ clave: "nombre", titulo: t("explicabilidad.col_archivo"), tipo: "texto" }, { clave: "sha256", titulo: t("explicabilidad.col_huella"), tipo: "texto", fmt: v => `<code class="huella">${esc(v)}</code>` }],
      filas: A.huellas || [], claveFila: x => x.nombre });
  }

  /** Contribución hacia «alta volatilidad»: ▲ y color de riesgo si sube la probabilidad, ▼ si la baja (igual que el gráfico). */
  function contribRiesgo(v) {
    if (v == null || !Number.isFinite(Number(v))) return "—";
    return `<span class="${v > 0 ? "dn" : (v < 0 ? "up" : "mut")}"><span aria-hidden="true">${v > 0 ? "▲" : (v < 0 ? "▼" : "•")}</span> ${esc((v > 0 ? "+" : "") + num(v))}</span>`;
  }
  /** Variación numérica con signo y símbolo (no solo color). */
  EIA.ui.variacionNum = EIA.ui.variacionNum || function (v) {
    if (v == null || !Number.isFinite(Number(v))) return "—";
    const c = v > 0 ? "up" : (v < 0 ? "dn" : "mut");
    return `<span class="${c}"><span aria-hidden="true">${v > 0 ? "▲" : (v < 0 ? "▼" : "•")}</span> ${esc((v > 0 ? "+" : "") + num(v))}</span>`;
  };

  function pintar(datos) {
    D = datos; F = indice(D.fichas);
    const pedida = (global.location.hash || "").slice(1);
    if (PESTANAS.includes(pedida)) activa = pedida;
    pintarResumen();
    pintarPestanas();
    enlazarPestanas();
    pintarPanel();
  }

  EIA.modulo({
    id: "explicabilidad",
    async cargar() {
      let r;
      try { r = await fetch(ARCHIVO + "?v=" + EIA.version); } catch (e) { throw new Error(t("explicabilidad.error_carga")); }
      if (!r.ok) throw new Error(t("explicabilidad.error_carga"));
      const d = await r.json();
      if (d.contrato !== "investing-ai-transparencia/1.0") throw new Error(t("explicabilidad.error_contrato"));
      return d;
    },
    pintar
  });
})(typeof window !== "undefined" ? window : globalThis);
