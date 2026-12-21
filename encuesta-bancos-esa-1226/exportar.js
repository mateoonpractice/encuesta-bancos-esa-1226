/* Arma las hojas del Excel a partir de las entrevistas (formato de la guía C §8). Sin dependencias del DOM. */
(() => {
  "use strict";
  const num = (s) => (s !== null && s !== undefined && s !== "" && /^-?\d+(\.\d+)?$/.test(String(s)) ? Number(s) : s);
  const grupoNps = (v) => (typeof v !== "number" ? "" : v <= 6 ? "Detractor" : v <= 8 ? "Pasivo" : "Promotor");

  function opcionesDe(q, cuest) {
    if (q.opciones) return q.opciones;
    if (q.opciones_de_lista) return cuest.listas[q.opciones_de_lista];
    const src = cuest.preguntas.find((x) => x.codigo === q.opciones_desde.pregunta);
    return opcionesDe(src, cuest);
  }

  // Columnas en orden del cuestionario: [{ col, etiquetaCol, valor(r) -> código, texto(r) -> etiqueta, dicc }]
  function columnas(cuest) {
    const cols = [];
    for (const q of cuest.preguntas) {
      const ops = q.tipo === "unica" || q.tipo === "multiple" ? opcionesDe(q, cuest) : [];
      const etq = (c) => (ops.find((o) => o.codigo === c) || {}).etiqueta ?? c;
      const filtro = q.mostrar_si ? JSON.stringify(q.mostrar_si) : "Todos";
      const base = { pregunta: q.codigo, texto: q.titulo, filtro };
      const txtCol = (o) => ({ col: `${q.codigo}_${o.codigo}_txt`, titulo: `${q.codigo}_${o.codigo}_txt. ${o.abre_texto}`,
        valor: (r) => (r[q.codigo + "__txt"] || {})[o.codigo] ?? "", texto: (r) => (r[q.codigo + "__txt"] || {})[o.codigo] ?? "",
        dicc: { ...base, tipo: "texto de opción", codigo: o.codigo, etiqueta: o.abre_texto } });
      if (q.tipo === "unica") {
        cols.push({ col: q.codigo, titulo: `${q.codigo}. ${q.titulo}`, valor: (r) => num(r[q.codigo] ?? ""), texto: (r) => (r[q.codigo] === undefined ? "" : etq(r[q.codigo])),
          dicc: ops.map((o) => ({ ...base, tipo: "única", codigo: o.codigo, etiqueta: o.etiqueta })) });
        for (const o of ops) if (o.abre_texto) cols.push(txtCol(o));
      } else if (q.tipo === "multiple") {
        for (const o of ops) {
          cols.push({ col: `${q.codigo}_${o.codigo}`, titulo: `${q.codigo}_${o.codigo}. ${o.etiqueta}`,
            valor: (r) => (r[q.codigo] === undefined ? "" : r[q.codigo].includes(o.codigo) ? 1 : 0),
            texto: (r) => (r[q.codigo] === undefined ? "" : r[q.codigo].includes(o.codigo) ? o.etiqueta : ""),
            dicc: { ...base, tipo: "múltiple (1 = marcó, 0 = no, vacío = no se preguntó)", codigo: o.codigo, etiqueta: o.etiqueta } });
          if (o.abre_texto) cols.push(txtCol(o));
        }
      } else if (q.tipo === "abierta") {
        for (let i = 1; i <= q.casillas; i++) cols.push({ col: `${q.codigo}_${i}`, titulo: `${q.codigo}_${i}. ${q.titulo}`,
          valor: (r) => (r[q.codigo] || [])[i - 1] || "", texto: (r) => (r[q.codigo] || [])[i - 1] || "",
          dicc: { ...base, tipo: `abierta, casilla ${i} de ${q.casillas}`, codigo: "", etiqueta: "" } });
      } else {
        const e = q.escala;
        cols.push({ col: q.codigo, titulo: `${q.codigo}. ${q.titulo}`, valor: (r) => (q.tipo === "escala" ? r[q.codigo] ?? "" : r[q.codigo] ?? ""),
          texto: (r) => (q.tipo === "escala" && e.etiquetas && r[q.codigo] !== undefined ? `${r[q.codigo]} ${e.etiquetas[r[q.codigo] - e.min]}` : r[q.codigo] ?? ""),
          dicc: { ...base, tipo: q.tipo === "escala" ? `escala ${e.min}–${e.max}` + (e.etiquetas ? ` (${e.etiquetas.map((x, i) => `${e.min + i} = ${x}`).join("; ")})` : ` (${e.min} = ${e.etiqueta_min}; ${e.max} = ${e.etiqueta_max})`) : q.tipo, codigo: "", etiqueta: "" } });
      }
    }
    // Variables derivadas
    for (const p of ["P27", "P53", "P57"]) cols.push({ col: `${p}_GRUPO`, titulo: `${p}_GRUPO. Grupo NPS`, valor: (r) => grupoNps(r[p]), texto: (r) => grupoNps(r[p]),
      dicc: { pregunta: p, texto: "Grupo NPS derivado: 0–6 Detractor, 7–8 Pasivo, 9–10 Promotor", filtro: "Igual que " + p, tipo: "derivada", codigo: "", etiqueta: "" } });
    for (const p of ["P58", "P60"]) cols.push({ col: `${p}_T2B`, titulo: `${p}_T2B. Top 2 Box (4 o 5)`, valor: (r) => (typeof r[p] === "number" ? (r[p] >= 4 ? 1 : 0) : ""), texto: (r) => (typeof r[p] === "number" ? (r[p] >= 4 ? "Sí" : "No") : ""),
      dicc: { pregunta: p, texto: "Top 2 Box derivado: 1 si respondió 4 o 5", filtro: "Todos", tipo: "derivada", codigo: "", etiqueta: "" } });
    return cols;
  }

  // Nombre del encuestador (pregunta ENC); en "Otros" incluye el nombre escrito.
  function nombreEncuestador(cuest, e) {
    const encQ = cuest.preguntas.find((q) => q.codigo === "ENC");
    const o = encQ && encQ.opciones.find((x) => x.codigo === e.respuestas.ENC);
    if (o && o.abre_texto) return "Otros: " + (((e.respuestas.ENC__txt || {})[o.codigo]) || "");
    return (o || {}).etiqueta || e.encuestador || "";
  }

  function hojas(cuest, datos, zona, incluirPruebas) {
    const fecha = (iso) => (iso ? new Intl.DateTimeFormat("sv-SE", { timeZone: zona, dateStyle: "short", timeStyle: "medium" }).format(new Date(iso)) : "");
    const ents = datos.entrevistas.filter((e) => incluirPruebas || !e.es_prueba).map((e) => ({ ...e, encuestador: nombreEncuestador(cuest, e) }));
    const cols = columnas(cuest);
    const meta = ["ID", "ENCUESTADOR", "ESTADO", "ES_PRUEBA", "FECHA_INICIO", "FECHA_FIN", "DURACION_SEG", "VERSION", "DISPOSITIVO"];
    const metaFila = (e) => [e.id, e.encuestador, e.estado, e.es_prueba ? 1 : 0, fecha(e.inicio), fecha(e.fin),
      e.inicio && e.fin ? Math.round((new Date(e.fin) - new Date(e.inicio)) / 1000) : "", e.version, e.dispositivo || ""];
    const base = { nombre: "Base (códigos)", columnas: [...meta, ...cols.map((c) => c.col)], filas: ents.map((e) => [...metaFila(e), ...cols.map((c) => c.valor(e.respuestas))]) };
    const etq = { nombre: "Base (etiquetas)", columnas: [...meta, ...cols.map((c) => c.titulo)], anchos: [...meta.map(() => 14), ...cols.map(() => 24)],
      filas: ents.map((e) => [...metaFila(e), ...cols.map((c) => c.texto(e.respuestas))]) };
    const dicc = { nombre: "Diccionario", columnas: ["Variable", "Pregunta", "Texto", "Tipo", "Código", "Etiqueta", "Se pregunta si"], anchos: [16, 10, 60, 30, 8, 45, 50], filas: [] };
    for (const c of cols) for (const d of [].concat(c.dicc)) dicc.filas.push([c.col, d.pregunta, d.texto, d.tipo, num(d.codigo), d.etiqueta, d.filtro]);
    // Avance (sin pruebas, salvo que se incluyan)
    const lugarEtq = Object.fromEntries(cuest.listas.ENTIDADES.map((x) => [x.codigo, x.etiqueta]));
    const tabla = (clave) => {
      const m = new Map();
      for (const e of ents) { const k = clave(e); const o = m.get(k) || { completa: 0, incompleta: 0, rechazo: 0 }; o[e.estado]++; m.set(k, o); }
      return [...m.entries()].sort((a, b) => b[1].completa - a[1].completa).map(([k, o]) => [k, o.completa, o.incompleta, o.rechazo, o.completa + o.incompleta + o.rechazo]);
    };
    const avLugar = { nombre: "Avance por lugar", columnas: ["Lugar", "Completas", "Incompletas", "Rechazos", "Total"], anchos: [45, 12, 12, 12, 10],
      filas: tabla((e) => lugarEtq[e.respuestas.LUGAR] || "(sin lugar)") };
    const avEnc = { nombre: "Avance por encuestador", columnas: ["Encuestador", "Completas", "Incompletas", "Rechazos", "Total"], anchos: [30, 12, 12, 12, 10],
      filas: tabla((e) => e.encuestador || "(sin encuestador)") };
    const avDia = { nombre: "Avance por día", columnas: ["Día", "Completas", "Incompletas", "Rechazos", "Total"], anchos: [14, 12, 12, 12, 10],
      filas: tabla((e) => fecha(e.inicio).slice(0, 10)).sort((a, b) => String(a[0]).localeCompare(String(b[0]))) };
    return [base, etq, dicc, avLugar, avEnc, avDia];
  }
  const api = { hojas, columnas, nombreEncuestador };
  if (typeof module !== "undefined") module.exports = api;
  if (typeof window !== "undefined") window.Exportar = api;
})();
