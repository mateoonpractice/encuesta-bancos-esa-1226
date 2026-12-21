/* Conteos para el seguimiento de campo. Sin dependencias del DOM. */
(() => {
  "use strict";
  const { nombreEncuestador } = typeof module !== "undefined" ? require("./exportar.js") : window.Exportar;
  const SIN_ENTIDAD = "(sin entidad)", SIN_PERSONA = "(sin encuestador)";

  // Deja solo lo necesario para contar: ni teléfonos ni respuestas quedan en la página.
  function resumir(cuest, entrevistas, zona) {
    const f = new Intl.DateTimeFormat("sv-SE", { timeZone: zona });
    const etq = Object.fromEntries(cuest.listas.ENTIDADES.map((x) => [x.codigo, x.etiqueta]));
    return entrevistas.map((e) => ({
      estado: e.estado, es_prueba: e.es_prueba, dia: e.inicio ? f.format(new Date(e.inicio)) : "",
      lugar: etq[e.respuestas.LUGAR] || SIN_ENTIDAD, principal: etq[e.respuestas.P2] || SIN_ENTIDAD,
      persona: nombreEncuestador(cuest, e).trim() || SIN_PERSONA,
    }));
  }

  function totales(filas) {
    const t = { completa: 0, incompleta: 0, rechazo: 0 };
    for (const x of filas) t[x.estado]++;
    return t;
  }

  // [{ nombre, completa, incompleta, rechazo }], de más a menos completas. `base` = nombres que salen aunque estén en cero.
  function agrupar(filas, campo, base = []) {
    const m = new Map(base.map((n) => [n, []]));
    for (const x of filas) { if (!m.has(x[campo])) m.set(x[campo], []); m.get(x[campo]).push(x); }
    return [...m].map(([nombre, xs]) => ({ nombre, ...totales(xs) }))
      .sort((a, b) => b.completa - a.completa || a.nombre.localeCompare(b.nombre, "es"));
  }

  // Solo completas: [{ persona, entidad, completa }], agrupado por persona.
  function cruce(filas, campo) {
    const comp = filas.filter((x) => x.estado === "completa");
    return agrupar(comp, "persona").flatMap((p) =>
      agrupar(comp.filter((x) => x.persona === p.nombre), campo).map((g) => ({ persona: p.nombre, entidad: g.nombre, completa: g.completa })));
  }

  const api = { resumir, totales, agrupar, cruce };
  if (typeof module !== "undefined") module.exports = api;
  if (typeof window !== "undefined") window.Avance = api;
})();
