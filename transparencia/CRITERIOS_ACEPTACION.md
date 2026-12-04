# TG14 · Grupo C · Criterios de aceptación

Escritos antes de programar, como pide la especificación del Trabajo Grupal del Tema 14 (sección 3, «Completamiento»).
Cada criterio dice cómo se comprueba. Fecha: 4-dic-2026.

## Capa O: Explicabilidad, transparencia y monitoreo (obligatoria)

| Id | Criterio | Cómo se comprueba |
|---|---|---|
| O-01 | La página `explicabilidad.html` lee `transparencia/data/investing_ai_transparencia.json` (contrato `investing-ai-transparencia/1.0`) y no tiene ninguna cifra escrita a mano. | Cambiar un valor del JSON y ver que la página cambia. |
| O-02 | Muestra la ficha de cada modelo (métrica, intervalo del 95 % cuando existe, referencia ingenua, veredicto «con señal / sin señal», versión). Ninguna explicación aparece sin su ficha al lado. | El validador rechaza explicaciones sin ficha; revisión visual. |
| O-03 | Clasificación: contribuciones SHAP del último día, SHAP agrupado, permutación individual y por grupos, y LIME solo si pasa la puerta (R² ≥ 0,7 y top-3 en ≥ 90 % de 30 semillas). | La página muestra «LIME oculto» cuando la puerta no se cumple. |
| O-04 | Regresión: SHAP en las unidades del objetivo (% diario), banda p10–p90 visible y el regresor de retorno a 22 sesiones marcado como «sin señal», sin sus razones. | Revisión visual de la pestaña Regresión. |
| O-05 | Optimización: pesos, Euler de riesgo y de retorno, Shapley del Sharpe y de menor volatilidad, rango p5–p95 de los pesos y prueba fuera de muestra frente a 1/N, para los topes de 20, 30 y 40 %. | Σ Euler = volatilidad y Σ Shapley = v(todos), comprobados por el validador. |
| O-06 | Cuando Clasificación y Optimizador parecen contradecirse (EVITAR con peso ≥ 10 %, o COMPRAR con peso < 1 %), la página explica las dos preguntas. | Sección «¿Se contradicen?» con al menos los casos del JSON. |
| O-07 | Monitoreo: semáforo por activo con su regla escrita y visible, PSI por variable con umbral calibrado (p95 y p90) y habilidad Brier por trimestre. | Pestaña Monitoreo. |
| O-08 | Auditoría: huellas SHA-256 de datos y modelos, prueba de reproducción y prueba de detección de una alteración, con su resultado. | Pestaña Auditoría. |
| O-09 | Cada gráfico tiene su tabla alternativa, todo se opera con teclado y ninguna información depende solo del color (palabra o símbolo junto al color). | Navegar con Tab y flechas; revisar las tablas. |
| O-10 | Todos los textos nuevos existen en español (es-PE) e inglés (en-US). | Prueba unitaria `nucleo.i18n` (mismas claves en los dos idiomas). |
| O-11 | El flujo `publicar-transparencia.yml` regenera las misiones, valida el contrato y publica en GitHub Pages solo si el validador aprueba; permisos mínimos, acciones fijadas por SHA, sin secretos. Si un activo pasa a ROJO, emite una alerta en el resumen del flujo. | Ejecución en la pestaña Actions. |

## Función M del catálogo: Historial de predicciones

| Id | Criterio | Cómo se comprueba |
|---|---|---|
| M-01 | Nueva página `historial.html` con las predicciones registradas por la Misión 4 (fecha, activo, probabilidad, razones, versión del modelo y huella). | Revisión visual. |
| M-02 | Filtro por activo y tabla ordenable con teclado. | Navegar con Tab y Enter. |
| M-03 | El navegador recalcula la cadena de huellas SHA-256 y dice si está íntegra o en qué registro se rompe. | Alterar un registro del JSON en local y recargar: debe señalar ese registro. |
| M-04 | Botón para exportar a CSV las filas visibles. | Abrir el CSV descargado. |
| M-05 | Bilingüe y con aviso de que no es asesoría de inversión. | Cambiar el idioma. |

## Función K del catálogo: Exportación CSV en Backtesting

| Id | Criterio | Cómo se comprueba |
|---|---|---|
| K-01 | En `backtesting.html`, dos botones: «Exportar métricas (CSV)» y «Exportar curvas (CSV)». | Revisión visual. |
| K-02 | El CSV de métricas trae una fila por serie (3 carteras y 4 referencias) con las mismas columnas de la tabla; el de curvas, una fila por fecha y una columna por serie. | Abrir los CSV y compararlos con la tabla de la página. |
| K-03 | Los números van con punto decimal y sin separador de miles, para que Excel y pandas los lean igual en cualquier idioma; los textos con comas van entre comillas. | Prueba unitaria de la función que arma el CSV. |
| K-04 | Exporta lo que se está viendo: si se recalculó otro periodo en el navegador (Modo real), el CSV sale con ese periodo. | Recalcular y exportar. |
