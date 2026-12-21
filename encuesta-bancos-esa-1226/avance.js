/* Conteos para el seguimiento de campo. Sin dependencias del DOM. */
(() => {
  "use strict";
  const SIN_ENTIDAD = "(sin entidad)", SIN_PERSONA = "(sin encuestador)";

  // Pone nombres a los conteos de avance_campo(): [{ estado, dia, lugar, p2, enc, n }].
  function resumir(cuest, conteos) {
    const mapa = (ops) => Object.fromEntries(ops.map((x) => [x.codigo, x.etiqueta]));
    const ent = mapa(cuest.listas.ENTIDADES), enc = mapa(cuest.preguntas.find((q) => q.codigo === "ENC").opciones);
    return conteos.map((c) => ({ estado: c.estado, dia: c.dia, n: c.n, lugar: ent[c.lugar] || SIN_ENTIDAD,
      principal: ent[c.p2] || SIN_ENTIDAD, persona: enc[c.enc] || SIN_PERSONA }));
  }

  function totales(filas) {
    const t = { completa: 0, incompleta: 0, rechazo: 0 };
    for (const x of filas) t[x.estado] += x.n;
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
