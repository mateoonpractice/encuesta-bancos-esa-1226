// Motor de reglas: misma semántica que privado.cumple() en SQL.
function lista(r, p) {
  const v = r[p];
  if (v === undefined || v === null || v === "") return [];
  return Array.isArray(v) ? v.map(String) : [String(v)];
}
function cumple(c, r) {
  if (!c) return true;
  if (c.todas) return c.todas.every((x) => cumple(x, r));
  if (c.alguna) return c.alguna.some((x) => cumple(x, r));
  const v = lista(r, c.p);
  const vals = (c.valores || []).map(String);
  switch (c.op) {
    case "en": return v.some((x) => vals.includes(x));
    case "no_en": return v.length > 0 && !v.some((x) => vals.includes(x));
    case "respondida": return v.length > 0;
    case "mayor_igual": return v.length > 0 && Number(v[0]) >= Number(c.valor);
    case "menor_igual": return v.length > 0 && Number(v[0]) <= Number(c.valor);
    default: throw new Error("condicion_invalida");
  }
}
// Opciones visibles de una pregunta según respuestas previas.
function opcionesVisibles(q, r, listas, idx) {
  let ops = q.opciones || (q.opciones_de_lista ? listas[q.opciones_de_lista] : []);
  if (q.opciones_desde) {
    const src = idx[q.opciones_desde.pregunta];
    const base = q.opciones || src.opciones || listas[src.opciones_de_lista];
    const marc = lista(r, q.opciones_desde.pregunta);
    const siempre = q.opciones_desde.siempre || [];
    ops = base.filter((o) => marc.includes(o.codigo) || siempre.includes(o.codigo));
    if (siempre.length && marc.some((m) => siempre.includes(m))) ops = base.filter((o) => siempre.includes(o.codigo));
  }
  if (q.ocultar_marcadas_en) {
    const marc = lista(r, q.ocultar_marcadas_en.pregunta);
    const exc = q.ocultar_marcadas_en.excepto || [];
    ops = ops.filter((o) => exc.includes(o.codigo) || !marc.includes(o.codigo));
  }
  return ops;
}
// Ruta actual; borra respuestas de preguntas que dejaron de aplicar.
function ruta(cuest, r) {
  const idx = Object.fromEntries(cuest.preguntas.map((q) => [q.codigo, q]));
  const visibles = [];
  let fin = null;
  for (const q of cuest.preguntas) {
    if (q.retirada && !fin) continue;   // ya no se pregunta; conserva lo que se haya respondido antes
    if ((fin && !q.mostrar_al_terminar) || !cumple(q.mostrar_si, r)) { limpiar(q, r); continue; }
    if (r[q.codigo] !== undefined && (q.tipo === "unica" || q.tipo === "multiple")) {
      const ok = opcionesVisibles(q, r, cuest.listas, idx).map((o) => o.codigo);
      const v = lista(r, q.codigo).filter((x) => ok.includes(x));
      if (!v.length) limpiar(q, r);
      else if (q.tipo === "multiple") r[q.codigo] = v;
      const t = r[q.codigo + "__txt"];
      if (t) for (const k of Object.keys(t)) if (!v.includes(k)) delete t[k];
    }
    visibles.push(q);
    if (!fin && q.terminar_si && cumple(q.terminar_si, r)) fin = q.estado_si_termina || "terminada";
  }
  return { visibles, fin };
}
// Respuestas: r[codigo] = valor (única: "3"; múltiple: ["1","8"]; escala: 7; abierta: ["a","b",""]; texto: "x")
// Textos de opciones ("Otro" y abiertas condicionales): r[codigo + "__txt"] = { "8": "texto" }
function limpiar(q, r) { delete r[q.codigo]; delete r[q.codigo + "__txt"]; }
if (typeof module !== "undefined") module.exports = { cumple, ruta, opcionesVisibles, lista };
if (typeof window !== "undefined") window.Motor = { cumple, ruta, opcionesVisibles, lista };
