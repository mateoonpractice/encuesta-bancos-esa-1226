// Prueba de los conteos del seguimiento de campo: node herramientas/avance.test.js
const assert = require("assert");
const A = require("../encuesta-bancos-esa-1226/avance.js");
const cuest = require("../encuesta-bancos-esa-1226/cuestionario.json");
const c = (estado, dia, lugar, p2, enc, n) => ({ estado, dia, lugar, p2, enc, n });
const filas = A.resumir(cuest, [
  c("completa", "2026-12-21", "10", "40", "2", 1),
  c("completa", "2026-12-21", "10", "10", "2", 4),
  c("completa", "2026-12-22", "18", "18", "11", 2),
  c("incompleta", "2026-12-21", null, null, null, 3),
  c("rechazo", "2026-12-21", "18", null, "2", 1),
]);
assert.deepStrictEqual(A.totales(filas), { completa: 7, incompleta: 3, rechazo: 1 });
const lugar = A.agrupar(filas, "lugar");
assert.deepStrictEqual(lugar[0], { nombre: "Caja de Crédito de Berlín", completa: 5, incompleta: 0, rechazo: 0 });
assert.ok(lugar.some((g) => g.nombre === "(sin entidad)" && g.incompleta === 3));
assert.strictEqual(A.agrupar(filas, "principal").find((g) => g.nombre === "Caja de Crédito de Berlín").completa, 4);
assert.ok(A.agrupar(filas, "persona").some((g) => g.nombre === "Otros" && g.completa === 2));
assert.strictEqual(A.agrupar([], "persona", ["X"])[0].completa, 0);
assert.strictEqual(A.cruce(filas, "lugar").reduce((s, x) => s + x.completa, 0), 7);
console.log("ok");
