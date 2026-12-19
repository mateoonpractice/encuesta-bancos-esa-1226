// Completa un recorrido: respeta las respuestas dadas y llena cada pregunta visible restante con un valor válido.
const { ruta, opcionesVisibles, cumple } = require("../encuesta-bancos-esa-1226/motor.js");
function autollenar(cuest, dadas) {
  const idx = Object.fromEntries(cuest.preguntas.map((q) => [q.codigo, q]));
  const r = { ...dadas };
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    const { visibles } = ruta(cuest, r);
    const q = visibles.find((q) => r[q.codigo] === undefined);
    if (!q) break;
    const ops = opcionesVisibles(q, r, cuest.listas, idx);
    switch (q.tipo) {
      case "unica": r[q.codigo] = ops[0].codigo; break;
      case "multiple": r[q.codigo] = [ops.find((o) => !o.exclusiva)?.codigo ?? ops[0].codigo]; break;
      case "escala": r[q.codigo] = q.escala.min; break;
      case "abierta": r[q.codigo] = Array.from({ length: q.casillas }, (_, i) => (i < q.casillas_obligatorias ? "PRUEBA " + q.codigo : "")); break;
      case "telefono": r[q.codigo] = "70000000"; break;
      case "texto": r[q.codigo] = "PRUEBA QA"; break;
    }
  }
  // textos obligatorios de opciones marcadas
  const { visibles, fin } = ruta(cuest, r);
  for (const q of visibles) {
    const marc = [].concat(r[q.codigo] ?? []).map(String);
    for (const o of q.opciones || []) if (o.abre_texto && marc.includes(o.codigo)) {
      r[q.codigo + "__txt"] = { ...(r[q.codigo + "__txt"] || {}), [o.codigo]: "PRUEBA texto " + o.codigo };
    }
  }
  return { r, fin, visibles: visibles.map((q) => q.codigo) };
}
module.exports = { autollenar };
