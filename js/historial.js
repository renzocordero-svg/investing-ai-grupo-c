/* Módulo Historial de predicciones (historial.html) — TG14 Grupo C, función M del catálogo («historial de predicciones»).
   Lee transparencia/data/historial_predicciones.json, que escribe la Misión 4 con cada predicción del módulo de
   Clasificación (variables, probabilidad, razones, versión y huella del modelo) encadenada con SHA-256. El navegador
   recalcula la cadena y dice si está íntegra o en qué registro se rompe (criterio M-03). Exporta a CSV (M-04). */
(function (global) {
  "use strict";
  const comun = global.EIA ? global : require("./common.js");
  const EIA = comun.EIA;
  const ARCHIVO = "transparencia/data/historial_predicciones.json";
  const CERO = "0".repeat(64);

  /* ═════════════ Funciones puras (se prueban en Node) ═════════════ */

  /** Número como lo escribe repr() de Python para un float: «0.0», «1e-05», «12.5», «1.5e+16». */
  function floatPython(x) {
    if (!Number.isFinite(x)) throw new Error("número no finito");
    if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
    const [mant, ex] = x.toExponential().split("e");
    const exp = Number(ex), signo = mant.startsWith("-") ? "-" : "", dig = mant.replace("-", "").replace(".", "");
    if (exp < -4 || exp >= 16) {
      const m = dig.length > 1 ? dig[0] + "." + dig.slice(1) : dig;
      return signo + m + "e" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
    }
    if (exp < 0) return signo + "0." + "0".repeat(-exp - 1) + dig;
    const ent = dig.slice(0, exp + 1).padEnd(exp + 1, "0"), frac = dig.slice(exp + 1);
    return signo + ent + "." + (frac || "0");
  }

  /** Igual que json.dumps(obj, sort_keys=True, ensure_ascii=False) de Python para estos registros (todos los números son float). */
  function jsonPython(v) {
    if (v === null) return "null";
    if (typeof v === "number") return floatPython(v);
    if (typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(jsonPython).join(", ") + "]";
    return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ": " + jsonPython(v[k])).join(", ") + "}";
  }

  /** Recorre la cadena. sha256(texto) → Promise<hex>. Devuelve {ok, rota: índice del primer registro roto o null}. */
  async function verificarCadena(registros, sha256) {
    let previo = CERO;
    for (let i = 0; i < registros.length; i++) {
      const r = registros[i], cuerpo = Object.assign({}, r); delete cuerpo.hash;
      if (r.hash_previo !== previo || (await sha256(jsonPython(cuerpo))) !== r.hash) return { ok: false, rota: i };
      previo = r.hash;
    }
    return { ok: true, rota: null };
  }

  /** Filas del CSV de exportación (las visibles). */
  function columnasCSV(t) {
    return [
      { titulo: t("historial.col_fecha"), valor: r => r.fecha }, { titulo: t("historial.col_activo"), valor: r => r.activo },
      { titulo: t("historial.col_modelo"), valor: r => r.modelo }, { titulo: t("historial.col_version"), valor: r => r.version },
      { titulo: t("historial.col_probabilidad"), valor: r => r.probabilidad },
      { titulo: t("historial.col_razones"), valor: r => r.razones.map(x => x.variable + " " + (x.shap > 0 ? "+" : "") + x.shap).join("; ") },
      { titulo: t("historial.col_huella"), valor: r => r.hash }
    ];
  }

  const Historial = { floatPython, jsonPython, verificarCadena, columnasCSV, ARCHIVO };
  if (typeof module !== "undefined" && module.exports) module.exports = Historial;
  if (typeof document === "undefined") return;
  global.Historial = Historial;

  /* ═════════════ Pintado (DOM) ═════════════ */
  const { $ } = comun, esc = EIA.esc, t = (k, p) => EIA.t(k, p);
  let D = null, filtro = "", tabla = null;

  async function sha256(texto) {
    const b = await global.crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
    return Array.from(new Uint8Array(b)).map(x => x.toString(16).padStart(2, "0")).join("");
  }
  const visibles = () => D.registros.filter(r => !filtro || r.activo === filtro);
  const razones = r => r.razones.map(x => `<span class="${x.shap > 0 ? "dn" : "up"}"><span aria-hidden="true">${x.shap > 0 ? "▲" : "▼"}</span> ${esc(EIA.nombre("variable", x.variable))}</span>`).join("<br>");

  async function pintarIntegridad() {
    const caja = $("#integridad");
    if (!global.crypto || !global.crypto.subtle) { caja.innerHTML = `<p class="mut">${esc(t("historial.sin_crypto"))}</p>`; return; }
    caja.innerHTML = `<p class="mut">${esc(t("historial.verificando"))}</p>`;
    const r = await verificarCadena(D.registros, sha256);
    const ult = D.registros.length ? D.registros[D.registros.length - 1].hash : "";
    caja.innerHTML = `<h2>${esc(t("historial.integridad_titulo"))}</h2>${r.ok
      ? `<p class="up"><span aria-hidden="true">✓</span> ${esc(t("historial.integra", { n: D.registros.length }))}</p>`
      : `<p class="dn" role="alert"><span aria-hidden="true">✗</span> ${esc(t("historial.rota", { n: r.rota + 1, activo: D.registros[r.rota].activo, fecha: D.registros[r.rota].fecha }))}</p>`}
<p class="mut">${esc(t("historial.como_se_verifica"))}</p><p><small>${esc(t("historial.ultima_huella"))} <code class="huella">${esc(ult)}</code></small></p>`;
  }

  function pintarTabla() {
    const filas = visibles();
    $("#contador-hist").textContent = t("historial.contador", { n: filas.length, total: D.registros.length });
    const cfg = {
      id: "tabla-predicciones", titulo: t("historial.caption", { corte: EIA.fmt.fecha(D.corte) }),
      columnas: [
        { clave: "fecha", titulo: t("historial.col_fecha"), tipo: "texto", ordenable: true, fmt: v => esc(EIA.fmt.fecha(v)) },
        { clave: "activo", titulo: t("historial.col_activo"), tipo: "texto", ordenable: true },
        { clave: "probabilidad", titulo: t("historial.col_probabilidad"), tipo: "num", ordenable: true, fmt: v => esc(EIA.fmt.prob(v, 3)) },
        { clave: "razones", titulo: t("historial.col_razones"), tipo: "texto", fmt: (v, r) => razones(r) },
        { clave: "version", titulo: t("historial.col_version"), tipo: "texto", fmt: (v, r) => `<code>${esc(v)}</code><br><span class="mut">${esc(r.modelo)}</span>` },
        { clave: "hash", titulo: t("historial.col_huella"), tipo: "texto", fmt: v => `<code class="huella" title="${esc(v)}">${esc(v.slice(0, 12))}…</code>` }
      ],
      filas, claveFila: r => r.activo + "|" + r.fecha, orden: { clave: "fecha", dir: "desc" }
    };
    if (tabla) tabla.actualizar(filas); else tabla = EIA.ui.tabla($("#tabla-historial"), cfg);
  }

  function pintar(datos) {
    D = datos; tabla = null;
    const activos = Array.from(new Set(D.registros.map(r => r.activo)));
    const sel = $("#filtro-activo");
    sel.innerHTML = `<option value="">${esc(t("comun.todos"))}</option>` + activos.map(a => `<option value="${esc(a)}"${a === filtro ? " selected" : ""}>${esc(a)}</option>`).join("");
    sel.onchange = () => { filtro = sel.value; pintarTabla(); };
    $("#exportar-historial").onclick = () => EIA.ui.descargar("historial_predicciones_" + (filtro || "todos") + ".csv", EIA.aCSV(columnasCSV(t), visibles()));
    pintarTabla();
    pintarIntegridad();
  }

  EIA.modulo({
    id: "historial",
    async cargar() {
      let r;
      try { r = await fetch(ARCHIVO + "?v=" + EIA.version); } catch (e) { throw new Error(t("historial.error_carga")); }
      if (!r.ok) throw new Error(t("historial.error_carga"));
      return r.json();
    },
    pintar
  });
})(typeof window !== "undefined" ? window : globalThis);
