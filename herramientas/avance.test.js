// Prueba de los conteos del seguimiento de campo: node herramientas/avance.test.js
const assert = require("assert");
const A = require("../encuesta-bancos-esa-1226/avance.js");
const cuest = require("../encuesta-bancos-esa-1226/cuestionario.json");
const e = (estado, inicio, respuestas, es_prueba = false) => ({ estado, inicio, respuestas, es_prueba });
const filas = A.resumir(cuest, [
  e("completa", "2026-12-21T15:00:00Z", { LUGAR: "10", P2: "40", ENC: "2", TEL: "70000000" }),
  e("completa", "2026-12-22T03:00:00Z", { LUGAR: "10", P2: "10", ENC: "2" }),            // 9 p. m. del 21 en El Salvador
  e("completa", "2026-12-22T15:00:00Z", { LUGAR: "18", P2: "18", ENC: "11", ENC__txt: { 11: "Ana" } }),
  e("incompleta", "2026-12-21T15:00:00Z", {}),
  e("rechazo", "2026-12-21T15:00:00Z", { LUGAR: "18", ENC: "2" }),
], "America/El_Salvador");

assert.deepStrictEqual(A.totales(filas), { completa: 3, incompleta: 1, rechazo: 1 });
assert.deepStrictEqual(filas.map((x) => x.dia), ["2026-12-21", "2026-12-21", "2026-12-22", "2026-12-21", "2026-12-21"]);
assert.ok(!JSON.stringify(filas).includes("70000000"), "no debe conservar teléfonos");
const lugar = A.agrupar(filas, "lugar");
assert.deepStrictEqual(lugar[0], { nombre: "Caja de Crédito de Berlín", completa: 2, incompleta: 0, rechazo: 0 });
assert.ok(lugar.some((g) => g.nombre === "(sin entidad)" && g.incompleta === 1));
assert.strictEqual(A.agrupar(filas, "principal").find((g) => g.nombre === "Caja de Crédito de Berlín").completa, 1);
assert.ok(A.agrupar(filas, "persona").some((g) => g.nombre === "Otros: Ana" && g.completa === 1));
assert.strictEqual(A.agrupar([], "persona", ["X"])[0].completa, 0);
assert.strictEqual(A.cruce(filas, "lugar").reduce((s, c) => s + c.completa, 0), 3);
console.log("ok");
