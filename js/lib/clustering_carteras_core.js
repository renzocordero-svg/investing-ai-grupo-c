/* js/lib/clustering_carteras_core.js — [TG15 Grupo C] tomado del laboratorio 14 del Prof. Ernesto D. Cancho-Rodríguez
   (repositorio mineria-textos-bursatil-dm-lab14, docs/js/clustering_core.js, CC BY 4.0). Cambios del grupo: se registra
   también como EIALib.clusteringCarteras para el sitio y se conserva «peso_dos_mayores» (modificación b de la Misión 4).
   Núcleo de clustering de carteras (JavaScript puro, sin dependencias).
   Mismo método que la Guía 5 (Python/SciPy): distancia sqrt(0,5(1-rho)), enlace promedio, corte por distancia,
   ENC, peso del mayor grupo, razón de diversificación, correlación media ponderada, cofenética y silueta.
   Se usa en el navegador (window.Clustering) y en Node para la prueba contra Python (module.exports). */
(function (root) {
  "use strict";

  function distanciaCorrelacion(R, idx) {
    var n = idx.length, D = [];
    for (var i = 0; i < n; i++) {
      D.push(new Array(n).fill(0));
      for (var j = 0; j < n; j++) {
        if (i !== j) D[i][j] = Math.sqrt(Math.max(0, 0.5 * (1 - R[idx[i]][idx[j]])));
      }
    }
    return D;
  }

  // Enlace promedio (UPGMA). Devuelve la lista de fusiones [a, b, altura, tamaño] con ids de scipy (n, n+1, ...)
  function enlacePromedio(D) {
    var n = D.length, activos = {}, dist = {}, fusiones = [], i, j;
    for (i = 0; i < n; i++) activos[i] = { tam: 1, miembros: [i] };
    function clave(a, b) { return a < b ? a + "|" + b : b + "|" + a; }
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) dist[clave(i, j)] = D[i][j];
    var siguiente = n;
    while (Object.keys(activos).length > 1) {
      var ids = Object.keys(activos).map(Number), mejor = null, ba = -1, bb = -1;
      for (i = 0; i < ids.length; i++) for (j = i + 1; j < ids.length; j++) {
        var d = dist[clave(ids[i], ids[j])];
        if (mejor === null || d < mejor) { mejor = d; ba = ids[i]; bb = ids[j]; }
      }
      var A = activos[ba], B = activos[bb], nuevo = siguiente++;
      ids.forEach(function (k) {
        if (k === ba || k === bb) return;
        var dk = (A.tam * dist[clave(ba, k)] + B.tam * dist[clave(bb, k)]) / (A.tam + B.tam);
        dist[clave(nuevo, k)] = dk;
      });
      activos[nuevo] = { tam: A.tam + B.tam, miembros: A.miembros.concat(B.miembros) };
      delete activos[ba]; delete activos[bb];
      fusiones.push([ba, bb, mejor, A.tam + B.tam]);
    }
    return fusiones;
  }

  // Corte por distancia (como fcluster con criterion="distance"): se aplican las fusiones con altura <= t
  function cortar(fusiones, n, t) {
    var padre = []; for (var i = 0; i < 2 * n - 1; i++) padre.push(i);
    function raiz(x) { while (padre[x] !== x) { padre[x] = padre[padre[x]]; x = padre[x]; } return x; }
    fusiones.forEach(function (f, k) {
      if (f[2] <= t + 1e-12) { var id = n + k; padre[raiz(f[0])] = id; padre[raiz(f[1])] = id; }
    });
    var mapa = {}, etiquetas = [], c = 0;
    for (i = 0; i < n; i++) { var r = raiz(i); if (!(r in mapa)) mapa[r] = c++; etiquetas.push(mapa[r]); }
    return { etiquetas: etiquetas, k: c };
  }

  function cofenetica(fusiones, D) {
    var n = D.length, miembros = {}, i, j, coph = [];
    for (i = 0; i < n; i++) { miembros[i] = [i]; coph.push(new Array(n).fill(0)); }
    fusiones.forEach(function (f, k) {
      var a = miembros[f[0]], b = miembros[f[1]];
      a.forEach(function (x) { b.forEach(function (y) { coph[x][y] = f[2]; coph[y][x] = f[2]; }); });
      miembros[n + k] = a.concat(b);
    });
    var xs = [], ys = [];
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) { xs.push(D[i][j]); ys.push(coph[i][j]); }
    return pearson(xs, ys);
  }
  function pearson(x, y) {
    var n = x.length, mx = 0, my = 0, i;
    for (i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
    mx /= n; my /= n;
    var sxy = 0, sxx = 0, syy = 0;
    for (i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) * (x[i] - mx); syy += (y[i] - my) * (y[i] - my); }
    return sxy / Math.sqrt(sxx * syy);
  }

  function silueta(D, etiquetas, k) {
    var n = D.length;
    if (!(k > 1 && k < n)) return NaN;
    var total = 0;
    for (var i = 0; i < n; i++) {
      var sumas = {}, cuentas = {};
      for (var j = 0; j < n; j++) {
        if (j === i) continue;
        var c = etiquetas[j]; sumas[c] = (sumas[c] || 0) + D[i][j]; cuentas[c] = (cuentas[c] || 0) + 1;
      }
      var propio = etiquetas[i], a = cuentas[propio] ? sumas[propio] / cuentas[propio] : 0, b = Infinity;
      Object.keys(sumas).forEach(function (c) { if (+c !== propio) b = Math.min(b, sumas[c] / cuentas[c]); });
      total += cuentas[propio] ? (b - a) / Math.max(a, b) : 0;
    }
    return total / n;
  }

  // pesos: {ticker: peso}; datos: {tickers, correlacion, covarianza_anual}
  function reporte(datos, pesos, corte, nombre) {
    var pos = {}; datos.tickers.forEach(function (t, i) { pos[t] = i; });
    var tick = Object.keys(pesos).filter(function (t) { return t in pos && pesos[t] > 1e-9; });
    var suma = tick.reduce(function (s, t) { return s + pesos[t]; }, 0);
    var w = tick.map(function (t) { return pesos[t] / suma; });
    var idx = tick.map(function (t) { return pos[t]; }), n = tick.length;
    var D = distanciaCorrelacion(datos.correlacion, idx), Z = n > 1 ? enlacePromedio(D) : [];
    var corteR = n > 1 ? cortar(Z, n, corte) : { etiquetas: [0], k: 1 };
    var pesoG = {}; corteR.etiquetas.forEach(function (g, i) { pesoG[g] = (pesoG[g] || 0) + w[i]; });
    var pg = Object.keys(pesoG).map(function (g) { return pesoG[g]; });
    var S = idx.map(function (i) { return idx.map(function (j) { return datos.covarianza_anual[i][j]; }); });
    var sig = S.map(function (f, i) { return Math.sqrt(f[i]); }), varp = 0, i, j;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) varp += w[i] * S[i][j] * w[j];
    var sigmaP = Math.sqrt(varp), num = 0, den = 0, dr = 0;
    for (i = 0; i < n; i++) { dr += w[i] * sig[i]; for (j = 0; j < n; j++) if (i !== j) { var w2 = w[i] * w[j]; num += w2 * datos.correlacion[idx[i]][idx[j]]; den += w2; } }
    var grupos = {}; corteR.etiquetas.forEach(function (g, i) { (grupos[g] = grupos[g] || []).push(tick[i]); });
    return {
      cartera: nombre || "Cartera", tickers: tick, pesos: w, D: D, Z: Z, corte: corte,
      etiquetas: corteR.etiquetas, grupos: Object.keys(grupos).map(function (g) { return grupos[g]; }),
      m: {
        activos: n, grupos: corteR.k,
        ENC: 1 / pg.reduce(function (s, x) { return s + x * x; }, 0),
        peso_mayor_grupo: Math.max.apply(null, pg),
        peso_dos_mayores: pg.slice().sort(function (a, b) { return b - a; }).slice(0, 2).reduce(function (s, x) { return s + x; }, 0),
        DR: dr / sigmaP,
        corr_media_pond: den > 0 ? num / den : NaN,
        cofenetica: n > 2 ? cofenetica(Z, D) : NaN,
        silueta: silueta(D, corteR.etiquetas, corteR.k),
        volatilidad_anual_pct: sigmaP * 100
      }
    };
  }

  // Lectura de cada métrica (mismos umbrales que la Guía 5). nivel: bueno | medio | alerta | info
  function interpretar(m) {
    var f = [];
    if (m.grupos === m.activos) f.push(["Grupos", m.grupos + "/" + m.activos, "info", "Al corte elegido cada activo es su propio grupo: no hay redundancia visible."]);
    f.push(["ENC (n.º efectivo de grupos)", m.ENC.toFixed(2), m.ENC >= 3 ? "bueno" : m.ENC >= 2 ? "medio" : "alerta",
      m.ENC >= 3 ? "Buena diversificación por grupos." : m.ENC >= 2 ? "Diversificación moderada." : "Cartera concentrada en pocos bloques."]);
    f.push(["Peso del mayor grupo", (m.peso_mayor_grupo * 100).toFixed(0) + " %", m.peso_mayor_grupo > 0.5 ? "alerta" : "bueno",
      m.peso_mayor_grupo > 0.5 ? "Riesgo de concentración: un solo bloque domina." : "Ningún bloque domina."]);
    f.push(["Razón de diversificación (DR)", m.DR.toFixed(2), m.DR >= 1.5 ? "bueno" : "medio",
      m.DR >= 1.5 ? "La combinación reduce bien el riesgo." : "La combinación reduce poco el riesgo."]);
    var c = m.corr_media_pond;
    f.push(["Correlación media ponderada", isNaN(c) ? "n/d" : c.toFixed(2), isNaN(c) ? "info" : c < 0.3 ? "bueno" : c < 0.6 ? "medio" : "alerta",
      isNaN(c) ? "Sin dato." : c < 0.3 ? "Baja." : c < 0.6 ? "Media." : "Alta: los activos se mueven juntos."]);
    var cf = m.cofenetica;
    f.push(["Correlación cofenética", isNaN(cf) ? "n/d" : cf.toFixed(2), isNaN(cf) ? "info" : cf > 0.7 ? "bueno" : "medio",
      isNaN(cf) ? "Sin dato." : cf > 0.7 ? "Árbol confiable." : "Árbol poco fiel a las distancias."]);
    var s = m.silueta;
    f.push(["Silueta", isNaN(s) ? "n/d" : s.toFixed(2), isNaN(s) ? "info" : s > 0.25 ? "bueno" : s > 0.1 ? "medio" : "alerta",
      isNaN(s) ? "Sin dato (cada activo es su propio grupo o hay un solo grupo)." : s > 0.25 ? "Grupos con estructura." : s > 0.1 ? "Grupos poco separados." : "Grupos forzados."]);
    return f;
  }

  // Orden de hojas y coordenadas del dendrograma
  function arbol(Z, n) {
    var hijos = {}; Z.forEach(function (f, k) { hijos[n + k] = [f[0], f[1]]; });
    var orden = [];
    (function rec(id) { if (id < n) { orden.push(id); return; } rec(hijos[id][0]); rec(hijos[id][1]); })(n + Z.length - 1);
    return { hijos: hijos, orden: orden };
  }

  var API = { distanciaCorrelacion: distanciaCorrelacion, enlacePromedio: enlacePromedio, cortar: cortar, cofenetica: cofenetica,
              silueta: silueta, reporte: reporte, interpretar: interpretar, arbol: arbol };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else { root.Clustering = API; root.EIALib = root.EIALib || {}; root.EIALib.clusteringCarteras = API; }
})(typeof window !== "undefined" ? window : this);
