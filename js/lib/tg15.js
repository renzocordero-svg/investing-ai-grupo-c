/* js/lib/tg15.js — [TG15 Grupo C] utilidades comunes de los módulos del Tema 15 y de los modelos del curso.
   Lee los contratos de tg15/data/ (los escribe Python: tg15/py/), arma tablas y gráficos SVG accesibles (siempre con
   texto alternativo y con palabra además del color) y descarga reportes. Funciones puras + formato dual (Node y navegador). */
(function (global) {
  "use strict";
  const L = global.EIALib = global.EIALib || {};
  const CARPETA = "tg15/data/";
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ESC[c]);

  /** Mediana de una lista numérica (pura). */
  function mediana(v) {
    const a = v.filter(Number.isFinite).slice().sort((x, y) => x - y), n = a.length;
    if (!n) return NaN;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }

  /** Tabla HTML accesible. cols = [{t: título, v: fila => html ya escapado, num: bool}]; filas = []. */
  function tabla(caption, cols, filas, op) {
    const o = op || {};
    return `<div class="tabla-scroll"><table${o.id ? ` id="${esc(o.id)}"` : ""}><caption>${esc(caption)}</caption><thead><tr>${cols.map(c => `<th scope="col"${c.num ? ' class="num"' : ""}>${esc(c.t)}</th>`).join("")}</tr></thead><tbody>${
      filas.map(f => `<tr${o.clase ? ` class="${esc(o.clase(f))}"` : ""}>${cols.map((c, i) => (i === 0 ? `<th scope="row">${c.v(f)}</th>` : `<td${c.num ? ' class="num"' : ""}>${c.v(f)}</td>`)).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  /** Barras horizontales en SVG. items = [{etiqueta, valor, texto, marca?}]; op = {min, max, ref, refTexto, alt}.
      marca (texto corto) se escribe junto a la barra: así el significado no depende del color. */
  function barras(items, op) {
    const o = Object.assign({ min: 0, max: 1, alt: "" }, op), W = 640, fila = 22, ml = 120, mr = 150, H = 26 + items.length * fila;
    const X = v => ml + (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min || 1) * (W - ml - mr);
    let s = `<svg class="tg15-svg" role="img" aria-label="${esc(o.alt)}" viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMinYMin meet">`;
    const x0 = o.ref != null ? X(o.ref) : X(o.min);
    items.forEach((it, i) => {
      const y = 8 + i * fila, xv = X(it.valor), a = Math.min(x0, xv), w = Math.max(1, Math.abs(xv - x0));
      s += `<text x="${ml - 6}" y="${y + 13}" text-anchor="end" class="tg15-eti">${esc(it.etiqueta)}</text>`;
      s += `<rect x="${a}" y="${y + 2}" width="${w}" height="${fila - 8}" class="tg15-barra${it.clase ? " " + esc(it.clase) : ""}"/>`;
      s += `<text x="${Math.max(xv, x0) + 6}" y="${y + 13}" class="tg15-val">${esc(it.texto)}${it.marca ? " · " + esc(it.marca) : ""}</text>`;
    });
    if (o.ref != null) s += `<line x1="${x0}" x2="${x0}" y1="2" y2="${H - 16}" class="tg15-ref"/><text x="${x0}" y="${H - 3}" text-anchor="middle" class="tg15-eti">${esc(o.refTexto || "")}</text>`;
    return s + "</svg>";
  }

  /** Histograma de conteos {valor: veces} con una línea en el valor observado. */
  function histograma(conteos, real, alt, rotuloReal) {
    const claves = Object.keys(conteos).map(Number).concat([real]);
    const minK = Math.min.apply(null, claves), maxK = Math.max.apply(null, claves), W = 520, H = 180, ml = 40, mb = 30;
    const n = maxK - minK + 1, ancho = Math.min(60, (W - ml - 10) / n), maxV = Math.max.apply(null, Object.values(conteos).concat([1]));
    let s = `<svg class="tg15-svg" role="img" aria-label="${esc(alt)}" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
    for (let k = minK; k <= maxK; k++) {
      const v = conteos[k] || 0, h = (H - mb - 10) * v / maxV, x = ml + (k - minK) * ancho;
      s += `<rect x="${x + 2}" y="${H - mb - h}" width="${Math.max(2, ancho - 4)}" height="${h}" class="tg15-barra"/><text x="${x + ancho / 2}" y="${H - mb + 14}" text-anchor="middle" class="tg15-eti">${k}</text>`;
      if (v) s += `<text x="${x + ancho / 2}" y="${H - mb - h - 3}" text-anchor="middle" class="tg15-val">${v}</text>`;
    }
    const xr = ml + (real - minK) * ancho + ancho / 2;
    return s + `<line x1="${xr}" x2="${xr}" y1="4" y2="${H - mb}" class="tg15-ref"/><text x="${xr + 4}" y="14" class="tg15-eti">${esc(rotuloReal)}</text></svg>`;
  }

  /** Línea con banda: hist y pron son listas; p10/p90 la banda del pronóstico; pers el valor de persistencia. */
  function lineaBanda(hist, pron, p10, p90, op) {
    const o = op || {}, W = 680, H = 260, ml = 56, mr = 12, mt = 12, mb = 28, n = hist.length + pron.length;
    const todo = hist.concat(pron, p10, p90).filter(Number.isFinite), lo = Math.min.apply(null, todo), hi = Math.max.apply(null, todo), pad = (hi - lo) * 0.06 || 1;
    const X = i => ml + i / (n - 1) * (W - ml - mr), Y = v => mt + (hi + pad - v) / (hi - lo + 2 * pad) * (H - mt - mb);
    const path = (arr, off) => arr.map((v, i) => `${i ? "L" : "M"}${X(i + off).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
    const k = hist.length - 1;
    let s = `<svg class="tg15-svg" role="img" aria-label="${esc(o.alt || "")}" viewBox="0 0 ${W} ${H}" width="100%">`;
    [lo, (lo + hi) / 2, hi].forEach(v => { s += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" class="tg15-rejilla"/><text x="${ml - 4}" y="${Y(v) + 4}" text-anchor="end" class="tg15-eti">${esc(o.fmt ? o.fmt(v) : v.toFixed(2))}</text>`; });
    const banda = p90.map((v, i) => `${i ? "L" : "M"}${X(k + 1 + i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ") + " " + p10.slice().reverse().map((v, i) => `L${X(k + p10.length - i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ") + " Z";
    s += `<path d="${banda}" class="tg15-banda"/>`;
    s += `<path d="${path(hist, 0)}" class="tg15-linea"/>`;
    s += `<path d="M${X(k)} ${Y(hist[k])} ${pron.map((v, i) => `L${X(k + 1 + i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ")}" class="tg15-linea tg15-pron"/>`;
    s += `<line x1="${X(k)}" x2="${X(n - 1)}" y1="${Y(hist[k])}" y2="${Y(hist[k])}" class="tg15-ref"/>`;
    s += `<line x1="${X(k)}" x2="${X(k)}" y1="${mt}" y2="${H - mb}" class="tg15-rejilla"/>`;
    if (o.rotulos) s += `<text x="${ml}" y="${H - 8}" class="tg15-eti">${esc(o.rotulos[0])}</text><text x="${X(k)}" y="${H - 8}" text-anchor="middle" class="tg15-eti">${esc(o.rotulos[1])}</text><text x="${W - mr}" y="${H - 8}" text-anchor="end" class="tg15-eti">${esc(o.rotulos[2])}</text>`;
    return s + "</svg>";
  }

  /** Dendrograma horizontal en SVG a partir de un enlace tipo SciPy [[a, b, altura, tamaño]].
      hojas = nombres; color por grupo y, además del color, el número de grupo junto al nombre. */
  function dendrograma(Z, hojas, grupos, corte, op) {
    const o = op || {}, n = hojas.length;
    if (n < 2) return "";
    const hijos = {}; Z.forEach((f, k) => { hijos[n + k] = [f[0], f[1]]; });
    const orden = []; (function rec(id) { if (id < n) { orden.push(id); return; } rec(hijos[id][0]); rec(hijos[id][1]); })(n + Z.length - 1);
    const pos = {}; orden.forEach((h, i) => { pos[h] = i; });
    const W = 760, fila = 22, H = 46 + n * fila, ml = o.ml || 150, mr = 24;
    const dmax = Math.max(Z[Z.length - 1][2], corte || 0) * 1.05, X = d => ml + d / dmax * (W - ml - mr);
    const y = {}, h = {}, PAL = 10;
    let s = `<svg class="tg15-svg" role="img" aria-label="${esc(o.alt || "")}" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
    orden.forEach(i => {
      y[i] = 18 + pos[i] * fila; h[i] = 0;
      s += `<text x="${ml - 6}" y="${y[i] + 4}" text-anchor="end" class="tg15-eti tg15-g${grupos[i] % PAL}">${esc(o.rotulo ? o.rotulo(i) : hojas[i])} · G${grupos[i] + 1}</text>`;
    });
    Z.forEach((f, k) => {
      const id = n + k, a = f[0], b = f[1];
      y[id] = (y[a] + y[b]) / 2; h[id] = f[2];
      s += `<path d="M${X(h[a]).toFixed(1)} ${y[a]} H${X(f[2]).toFixed(1)} V${y[b]} H${X(h[b]).toFixed(1)}" class="tg15-arbol"/>`;
    });
    if (corte != null) s += `<line x1="${X(corte)}" x2="${X(corte)}" y1="6" y2="${H - 22}" class="tg15-ref"/><text x="${X(corte)}" y="${H - 6}" text-anchor="middle" class="tg15-eti">${esc(o.rotuloCorte || String(corte))}</text>`;
    s += `<text x="${X(0)}" y="${H - 6}" class="tg15-eti">0</text>`;
    return s + "</svg>";
  }

  /** Grupos (0..k-1) en el orden de aparición de una lista de etiquetas cualquiera. */
  function renumerar(etiquetas) { const m = {}; let c = 0; return etiquetas.map(e => (e in m ? m[e] : (m[e] = c++))); }

  const TG15 = { CARPETA, esc, mediana, tabla, barras, histograma, lineaBanda, dendrograma, renumerar };
  L.tg15 = TG15;
  if (typeof module !== "undefined" && module.exports) module.exports = TG15;
  if (typeof document === "undefined") return;
  /** Lee un contrato de tg15/data/ (no depende del modo de datos: son fotos del grupo). */
  TG15.json = async function (nombre) {
    const r = await fetch(CARPETA + nombre + "?v=" + ((global.EIA && global.EIA.version) || "1"));
    if (!r.ok) throw new Error(nombre + ": HTTP " + r.status);
    return r.json();
  };
  /** Descarga un texto plano (reporte .txt). */
  TG15.descargarTexto = function (nombre, texto) {
    if (global.EIA && global.EIA.ui && global.EIA.ui.descargar) return global.EIA.ui.descargar(nombre, texto, "text/plain");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([texto], { type: "text/plain;charset=utf-8" })); a.download = nombre; a.click();
  };
})(typeof window !== "undefined" ? window : globalThis);
