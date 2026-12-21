(() => {
  "use strict";
  const C = window.CONFIG, A = window.Avance;
  const $ = (id) => document.getElementById(id);
  const LLAVE = C.PREFIJO + "clave";   // la misma que usa descargar.html
  let cuest = null, filas = [];

  const nodo = (tag, clase, texto) => {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  };
  const hoy = () => new Intl.DateTimeFormat("sv-SE", { timeZone: C.ZONA }).format(new Date());
  const diaTexto = (d) => (d ? d.split("-").reverse().join("/") : "(sin fecha)");

  async function cargar(clave) {
    $("btn").disabled = $("actualizar").disabled = true;
    $("msg").textContent = "";
    try {
      const r = await fetch(C.SUPABASE_URL + "/rest/v1/rpc/exportar_entrevistas", {
        method: "POST", headers: { apikey: C.SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_clave: clave }) });
      const datos = await r.json().catch(() => null);
      if (!r.ok || !datos) {
        const mala = datos && datos.message === "clave_incorrecta";
        if (mala) { sessionStorage.removeItem(LLAVE); $("panel").hidden = true; $("f").hidden = false; }
        throw new Error(mala ? "Clave incorrecta." : "No se pudo cargar el avance. Intente de nuevo.");
      }
      cuest = cuest || await (await fetch("cuestionario.json", { cache: "no-cache" })).json();
      filas = A.resumir(cuest, datos.entrevistas, C.ZONA);
      sessionStorage.setItem(LLAVE, clave);
      $("clave").value = "";
      $("f").hidden = true; $("panel").hidden = false;
      $("hora").textContent = "Actualizado " + new Intl.DateTimeFormat("es-SV", { timeZone: C.ZONA, hour: "numeric", minute: "2-digit" }).format(new Date());
      pintar();
    } catch (e) {
      $("msg").textContent = e instanceof TypeError ? "Sin conexión." : e.message;
    } finally { $("btn").disabled = $("actualizar").disabled = false; }
  }

  // columnas: [{ titulo, valor(fila), num?, fuerte?, barra? }]
  function tabla(id, columnas, datos, pie) {
    if (!datos.length) { $(id).replaceChildren(nodo("p", "nota", "Todavía no hay entrevistas.")); return; }
    const t = nodo("table"), cab = nodo("tr"), cuerpo = nodo("tbody");
    for (const c of columnas) { const th = nodo("th", c.num ? "n" : "", c.titulo); th.scope = "col"; cab.append(th); }
    const max = Math.max(1, ...datos.map((d) => d.completa));
    for (const d of datos) {
      const tr = nodo("tr", d.completa ? "" : "cero");
      for (const c of columnas) {
        const td = nodo("td", (c.num ? "n" : "") + (c.fuerte ? " fuerte" : ""), c.valor(d));
        if (c.barra && d.completa) { const b = nodo("div", "barrita"); b.style.width = (100 * d.completa) / max + "%"; td.append(b); }
        tr.append(td);
      }
      cuerpo.append(tr);
    }
    const thead = nodo("thead"); thead.append(cab);
    t.append(thead, cuerpo);
    if (pie) { const tr = nodo("tr"), tf = nodo("tfoot"); pie.forEach((v, i) => tr.append(nodo("td", columnas[i].num ? "n" : "", v))); tf.append(tr); t.append(tf); }
    $(id).replaceChildren(t);
  }

  function pintar() {
    const base = filas.filter((x) => $("pruebas").checked || !x.es_prueba);
    const elegido = $("dia").value;
    const dias = [...new Set([hoy(), ...base.map((x) => x.dia).filter(Boolean)])].sort().reverse();
    $("dia").replaceChildren(new Option("Todos los días", ""), ...dias.map((d) => new Option(diaTexto(d) + (d === hoy() ? " (hoy)" : ""), d)));
    $("dia").value = dias.includes(elegido) ? elegido : "";
    const dia = $("dia").value, campo = $("campo").value;
    const xs = base.filter((x) => !dia || x.dia === dia);
    const t = A.totales(xs);

    const cifras = [["Completas", t.completa],
      dia ? ["Entidades con completas", A.agrupar(xs, campo).filter((g) => g.completa).length] : ["Completas hoy", A.totales(base.filter((x) => x.dia === hoy())).completa],
      ["Incompletas", t.incompleta], ["Rechazos", t.rechazo]];
    $("cifras").replaceChildren(...cifras.map(([n, v]) => { const d = nodo("div", "cifra"); d.append(nodo("span", "", n), nodo("b", "", v)); return d; }));

    const conteo = (titulo, valor) => [{ titulo, valor, barra: true }, { titulo: "Completas", valor: (d) => d.completa, num: true, fuerte: true },
      { titulo: "Incompl.", valor: (d) => d.incompleta, num: true }, { titulo: "Rechazos", valor: (d) => d.rechazo, num: true }];
    const pie = ["Total", t.completa, t.incompleta, t.rechazo];

    const entidades = cuest.listas.ENTIDADES.map((x) => x.etiqueta);
    const porEntidad = A.agrupar(xs, campo, entidades);
    const con = porEntidad.filter((g) => g.completa && entidades.includes(g.nombre)).length;
    $("nota-entidad").textContent = `${con} de ${entidades.length} entidades tienen al menos una completa.`;
    tabla("entidad", conteo("Entidad", (d) => d.nombre), porEntidad.filter((g) => $("ceros").checked || g.completa + g.incompleta + g.rechazo), pie);

    const personas = cuest.preguntas.find((q) => q.codigo === "ENC").opciones.filter((o) => !o.abre_texto).map((o) => o.etiqueta);
    tabla("persona", conteo("Persona", (d) => d.nombre), A.agrupar(xs, "persona", personas), pie);

    tabla("cruce", [{ titulo: "Persona", valor: (d) => d.persona }, { titulo: "Entidad", valor: (d) => d.entidad },
      { titulo: "Completas", valor: (d) => d.completa, num: true, fuerte: true }], A.cruce(xs, campo));
    tabla("porDia", conteo("Día", (d) => diaTexto(d.nombre)), A.agrupar(xs, "dia").sort((a, b) => b.nombre.localeCompare(a.nombre)), pie);
  }

  $("f").addEventListener("submit", (ev) => { ev.preventDefault(); cargar($("clave").value); });
  $("actualizar").addEventListener("click", () => cargar(sessionStorage.getItem(LLAVE)));
  for (const id of ["dia", "campo", "pruebas", "ceros"]) $(id).addEventListener("change", pintar);
  const guardada = sessionStorage.getItem(LLAVE);
  if (guardada) cargar(guardada);
})();
