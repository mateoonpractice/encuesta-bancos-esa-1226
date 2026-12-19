/* Encuesta CX SISTEMA FEDECRÉDITO 2026: formulario para encuestadores (sin conexión + sincronización). */
(() => {
  "use strict";
  const C = window.CONFIG;
  const { ruta, opcionesVisibles, lista } = window.Motor;
  const $app = document.getElementById("app");
  const K = (k) => C.PREFIJO + k;
  const leer = (k, d = null) => { try { const v = localStorage.getItem(K(k)); return v === null ? d : JSON.parse(v); } catch { return d; } };
  const guardar = (k, v) => localStorage.setItem(K(k), JSON.stringify(v));
  const borrar = (k) => localStorage.removeItem(K(k));

  const params = new URLSearchParams(location.search);
  if (params.get("prueba") === "1") sessionStorage.setItem(K("prueba"), "1");
  if (params.get("prueba") === "0") sessionStorage.removeItem(K("prueba"));
  const esPrueba = () => sessionStorage.getItem(K("prueba")) === "1";
  document.getElementById("aviso-prueba").hidden = !esPrueba();

  let CUEST = null, IDX = {};
  let ent = null;            // entrevista en curso
  let actual = null;         // código de la pregunta en pantalla

  // ---------- utilidades de DOM (solo textContent) ----------
  function el(tag, attrs = {}, ...hijos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, "");
      else n.setAttribute(k, v);
    }
    for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) n.append(h instanceof Node ? h : document.createTextNode(String(h)));
    return n;
  }
  const pantalla = (...hijos) => { $app.replaceChildren(...hijos); window.scrollTo(0, 0); };
  const fechaLocal = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone: C.ZONA }).format(new Date(iso));
  const hoy = () => new Intl.DateTimeFormat("sv-SE", { timeZone: C.ZONA }).format(new Date());
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
  function dispositivo() { let d = leer("dispositivo"); if (!d) { d = uuid(); guardar("dispositivo", d); } return d; }

  // ---------- red y sincronización ----------
  async function rpc(nombre, cuerpo) {
    const r = await fetch(C.SUPABASE_URL + "/rest/v1/rpc/" + nombre, {
      method: "POST",
      headers: { apikey: C.SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
    const datos = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((datos && datos.message) || "error_http_" + r.status); e.servidor = true; throw e; }
    return datos;
  }
  const idsEntrevistas = () => leer("ids", []);
  const leerEnt = (id) => leer("ent_" + id);
  function guardarEnt(e) {
    guardar("ent_" + e.id, e);
    const ids = idsEntrevistas();
    if (!ids.includes(e.id)) { ids.push(e.id); guardar("ids", ids); }
  }
  let sincronizando = false;
  async function sincronizar() {
    const ses = leer("sesion");
    if (!ses || sincronizando || !navigator.onLine) { pintarRed(); return; }
    sincronizando = true;
    try {
      for (const id of idsEntrevistas()) {
        const e = leerEnt(id);
        if (!e || e.sync !== "pendiente") continue;
        try {
          const estado = await rpc("guardar_entrevista", { p_pin: ses.pin, p_e: {
            id: e.id, version: e.version, estado: e.estado, es_prueba: e.es_prueba, inicio: e.inicio, fin: e.fin,
            dispositivo: e.dispositivo, respuestas: e.respuestas } });
          e.sync = "ok"; e.estado_servidor = estado; delete e.error;
        } catch (err) {
          if (!err.servidor) break;                 // sin red: se reintenta después
          e.sync = "error"; e.error = err.message;  // rechazo del servidor: se muestra al encuestador
        }
        guardarEnt(e);
      }
    } finally { sincronizando = false; pintarRed(); if (!ent) inicio(); }
  }
  function pendientes() { return idsEntrevistas().map(leerEnt).filter((e) => e && e.sync === "pendiente").length; }
  function pintarRed() {
    const n = pendientes();
    document.getElementById("estado-red").textContent =
      (navigator.onLine ? "En línea" : "Sin conexión") + (n ? ` · ${n} por enviar` : " · todo enviado");
  }
  addEventListener("online", sincronizar);
  addEventListener("offline", pintarRed);
  setInterval(sincronizar, 60000);

  // ---------- pantallas ----------
  function login(msg) {
    const pin = el("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: "6", id: "pin", "aria-label": "PIN" });
    const err = el("p", { class: "error", role: "alert", text: msg || "" });
    const btn = el("button", { class: "btn", type: "submit", text: "Entrar" });
    const form = el("form", { onsubmit: async (ev) => {
      ev.preventDefault();
      if (!/^\d{6}$/.test(pin.value)) { err.textContent = "El PIN tiene 6 dígitos."; return; }
      btn.disabled = true; err.textContent = "";
      try {
        const r = await rpc("entrar", { p_pin: pin.value });
        guardar("sesion", { pin: pin.value, nombre: r.nombre });
        inicio(); sincronizar();
      } catch (e) {
        err.textContent = e.message === "pin_incorrecto" ? "PIN incorrecto." : "No hay conexión. Para entrar la primera vez necesita internet.";
      } finally { btn.disabled = false; }
    } }, el("label", { for: "pin", text: "PIN de encuestador" }), pin, err, el("div", { class: "fila" }, btn));
    pantalla(el("div", { class: "tarjeta" }, el("h1", { text: "Ingreso de encuestador" }), form));
    pin.focus();
  }

  function inicio() {
    ent = null; actual = null;
    const ses = leer("sesion");
    if (!ses) return login();
    const todas = idsEntrevistas().map(leerEnt).filter(Boolean).sort((a, b) => (b.inicio || "").localeCompare(a.inicio || ""));
    const abiertas = todas.filter((e) => e.abierta);
    const deHoy = todas.filter((e) => !e.abierta && e.inicio && fechaLocal(e.inicio) === hoy());
    const pill = (e) => e.sync === "ok" ? el("span", { class: "pill ok", text: "Enviada" })
      : e.sync === "error" ? el("span", { class: "pill mal", text: "Error: " + e.error })
      : el("span", { class: "pill pend", text: "Por enviar" });
    const etiquetaEstado = { completa: "Completa", incompleta: "Incompleta", rechazo: "Rechazo" };
    const hijos = [
      el("h1", { text: "Hola, " + ses.nombre }),
      el("div", { class: "fila" },
        el("button", { class: "btn", onclick: nueva, text: "Nueva entrevista" }),
        el("button", { class: "btn sec", onclick: sincronizar, text: "Enviar ahora" })),
    ];
    if (abiertas.length) {
      hijos.push(el("h2", { style: "margin-top:24px", text: "Entrevistas sin terminar" }));
      hijos.push(el("ul", { class: "lista" }, abiertas.map((e) => {
        const descartar = el("button", { class: "btn peligro", text: "Descartar" });
        descartar.addEventListener("click", () => {
          if (descartar.dataset.seguro) { e.abierta = false; e.estado = "incompleta"; e.sync = "pendiente"; delete e.pila; guardarEnt(e); inicio(); sincronizar(); }
          else { descartar.dataset.seguro = "1"; descartar.textContent = "Toca otra vez para descartar"; }
        });
        return el("li", {}, el("span", { text: hora(e.inicio) + " · " + (Object.keys(e.respuestas).length) + " respuestas" }),
          el("span", { class: "fila", style: "margin:0" }, el("button", { class: "btn sec", onclick: () => continuar(e.id), text: "Continuar" }), descartar));
      })));
    }
    hijos.push(el("h2", { style: "margin-top:24px", text: "Hoy" }));
    hijos.push(deHoy.length ? el("ul", { class: "lista" }, deHoy.map((e) =>
      el("li", {}, el("span", { text: hora(e.inicio) + " · " + etiquetaEstado[e.estado] + (e.es_prueba ? " (prueba)" : "") }), pill(e))))
      : el("p", { class: "cargando", text: "Todavía no hay entrevistas hoy." }));
    hijos.push(el("div", { class: "fila", style: "margin-top:28px" }, el("button", { class: "btn sec", onclick: () => {
      if (pendientes()) { alertaInline("Hay entrevistas por enviar. Conéctese a internet y toque «Enviar ahora» antes de salir."); return; }
      borrar("sesion"); login();
    }, text: "Cerrar sesión" })));
    hijos.push(el("p", { class: "error", id: "alerta", role: "alert" }));
    pantalla(el("div", { class: "tarjeta" }, hijos));
    pintarRed();
  }
  const alertaInline = (t) => { const a = document.getElementById("alerta"); if (a) a.textContent = t; };
  const hora = (iso) => iso ? new Intl.DateTimeFormat("es-SV", { timeZone: C.ZONA, hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "";

  function nueva() {
    const lugar = leer("lugar");
    ent = { id: uuid(), version: CUEST.version, estado: "incompleta", es_prueba: esPrueba(), inicio: new Date().toISOString(), fin: null,
            dispositivo: dispositivo(), respuestas: {}, pila: [], abierta: true, sync: "local" };
    if (lugar && lugar.fecha === hoy()) ent.respuestas.LUGAR = lugar.valor;
    guardarEnt(ent);
    mostrar(CUEST.preguntas[0].codigo);
  }
  function continuar(id) {
    ent = leerEnt(id);
    const { visibles } = ruta(CUEST, ent.respuestas);
    const sig = visibles.find((q) => ent.respuestas[q.codigo] === undefined) || visibles[visibles.length - 1];
    ent.pila = visibles.slice(0, visibles.indexOf(sig)).map((q) => q.codigo);
    mostrar(sig.codigo);
  }

  // ---------- render de una pregunta ----------
  function textoConPiping(q) {
    let t = q.titulo;
    for (const [marca, regla] of Object.entries(q.piping || {})) {
      const ref = marca.slice(1, -1); const v = ent.respuestas[ref];
      t = t.replace(marca, regla === "valor" ? String(v ?? "") : (regla[String(v)] ?? ""));
    }
    return t;
  }

  function mostrar(codigo) {
    actual = codigo;
    const q = IDX[codigo];
    const r = ent.respuestas;
    // autocompletados
    if (q.autocompletar_si_una && r[codigo] === undefined) {
      const ops = opcionesVisibles(q, r, CUEST.listas, IDX);
      if (ops.length === 1) r[codigo] = ops[0].codigo;
    }
    if (codigo === "P31B" && r.P31B === undefined && lista(r, "P31A").includes("10")) r.P31B = ["10"];

    const { visibles } = ruta(CUEST, r);
    const pos = visibles.findIndex((x) => x.codigo === codigo);
    const err = el("p", { class: "error", role: "alert" });
    const cuerpo = el("div", {});
    const tarjeta = el("div", { class: "tarjeta" },
      el("h2", { text: q.seccion }),
      q.texto_previo ? el("p", { class: "previo", text: q.texto_previo }) : null,
      el("p", { class: "pregunta" }, el("span", { class: "codigo", text: codigo.replace("_", ".") + "." }), textoConPiping(q)),
      q.instruccion ? el("div", { class: "instruccion", text: q.instruccion }) : null,
      cuerpo, err);
    pintarControl(q, cuerpo);

    const btnAtras = el("button", { class: "btn sec", text: "Anterior", disabled: !ent.pila.length, onclick: atras });
    const ultima = pos === visibles.length - 1;
    const btnSig = el("button", { class: "btn", text: ultima ? "Finalizar" : "Siguiente", onclick: () => siguiente(err) });
    const pausar = el("button", { class: "btn sec", text: "Pausar", onclick: pausarEnt });
    const pie = el("div", { class: "pie" }, el("div", { class: "dentro" }, btnAtras,
      el("div", { class: "progreso", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(visibles.length), "aria-valuenow": String(pos + 1) },
        el("div", { style: `width:${Math.round(((pos + 1) / visibles.length) * 100)}%` })),
      pausar, btnSig));
    pantalla(tarjeta, pie);
  }

  function pintarControl(q, cont) {
    const r = ent.respuestas;
    const c = q.codigo;
    const tipo = q.tipo;
    if (tipo === "unica" || tipo === "multiple") {
      const ops = opcionesVisibles(q, r, CUEST.listas, IDX);
      let filtro = "";
      const caja = el("div", { class: "opciones", role: tipo === "unica" ? "radiogroup" : "group" });
      const repintar = () => {
        const sel = lista(r, c);
        const txt = r[c + "__txt"] || {};
        caja.replaceChildren(...ops.filter((o) => !filtro || norm(o.etiqueta).includes(filtro) || o.codigo === filtro).flatMap((o) => {
          const marcada = sel.includes(o.codigo);
          const input = el("input", { type: tipo === "unica" ? "radio" : "checkbox", name: c, checked: marcada });
          input.addEventListener("change", () => { elegir(q, o, input.checked); repintar(); });
          const fila = el("label", { class: "op" + (marcada ? " marcada" : "") + (o.no_leer ? " noleer" : "") },
            input, el("span", { class: "cod", text: o.codigo }), el("span", {}, o.etiqueta, o.no_leer ? el("span", { class: "tag", text: "NO LEER" }) : null));
          const extra = [];
          if (marcada && o.abre_texto) {
            const ta = el("input", { type: "text", value: txt[o.codigo] || "", "aria-label": o.abre_texto });
            ta.addEventListener("input", () => { r[c + "__txt"] = { ...(r[c + "__txt"] || {}), [o.codigo]: ta.value }; });
            extra.push(el("div", { class: "subtexto" }, el("label", { text: o.abre_texto }), ta));
          }
          return [fila, ...extra];
        }));
      };
      if (q.buscador) {
        const b = el("input", { type: "search", class: "buscador", placeholder: "Buscar…", "aria-label": "Buscar opción" });
        b.addEventListener("input", () => { filtro = norm(b.value.trim()); repintar(); });
        cont.append(b);
      }
      cont.append(caja); repintar();
    } else if (tipo === "escala") {
      const e = q.escala; const cinco = !!e.etiquetas;
      const grid = el("div", { class: "escala" + (cinco ? " cinco" : ""), role: "radiogroup" });
      const repintar = () => grid.replaceChildren(...Array.from({ length: e.max - e.min + 1 }, (_, i) => {
        const v = e.min + i;
        const b = el("button", { type: "button", "aria-pressed": String(r[c] === v), onclick: () => { r[c] = v; repintar(); } },
          cinco ? [el("b", { text: v }), e.etiquetas[i]] : String(v));
        return b;
      }));
      repintar(); cont.append(grid);
      if (!cinco) cont.append(el("div", { class: "extremos" }, el("span", { text: `${e.min} = ${e.etiqueta_min}` }), el("span", { text: `${e.max} = ${e.etiqueta_max}` })));
    } else if (tipo === "abierta") {
      const vals = Array.isArray(r[c]) ? [...r[c]] : Array(q.casillas).fill("");
      while (vals.length < q.casillas) vals.push("");
      r[c] = vals;
      vals.forEach((v, i) => {
        const etiqueta = i === 0 ? "Respuesta" : (q.casillas_obligatorias > i ? `Respuesta ${i + 1}` : (q.instruccion && q.instruccion.includes("Algo más") ? "¿Algo más? (opcional)" : `Respuesta ${i + 1} (opcional)`));
        const ta = el("textarea", { "aria-label": etiqueta });
        ta.value = v;
        ta.addEventListener("input", () => { r[c][i] = ta.value; });
        cont.append(el("div", { class: "casilla" }, el("label", { text: (q.casillas > 1 ? `${i + 1}. ` : "") + etiqueta }), ta));
      });
    } else if (tipo === "telefono") {
      const i = el("input", { type: "tel", inputmode: "numeric", maxlength: "9", value: r[c] || "", placeholder: "0000-0000", "aria-label": q.titulo });
      i.addEventListener("input", () => { r[c] = i.value; });
      cont.append(i);
    } else if (tipo === "texto") {
      const i = el("input", { type: "text", value: r[c] || "", maxlength: "300", "aria-label": q.titulo });
      i.addEventListener("input", () => { r[c] = i.value; });
      cont.append(i);
    }
  }
  const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  function elegir(q, o, marcar) {
    const r = ent.respuestas, c = q.codigo;
    if (q.tipo === "unica") { r[c] = o.codigo; }
    else {
      let sel = lista(r, c);
      if (marcar) {
        if (o.exclusiva) sel = [o.codigo];
        else sel = sel.filter((x) => !(q.opciones || []).some((p) => p.exclusiva && p.codigo === x)).concat(o.codigo);
      } else sel = sel.filter((x) => x !== o.codigo);
      r[c] = sel;
    }
    // borrar textos de opciones que ya no están marcadas
    const t = r[c + "__txt"];
    if (t) { const sel = lista(r, c); for (const k of Object.keys(t)) if (!sel.includes(k)) delete t[k]; }
    if (r[c] === undefined || (Array.isArray(r[c]) && !r[c].length)) delete r[c];
  }

  function validar(q) {
    const r = ent.respuestas, c = q.codigo, v = r[c];
    switch (q.tipo) {
      case "unica": case "multiple": {
        const sel = lista(r, c);
        if (!sel.length) return "Seleccione una opción para continuar.";
        for (const o of q.opciones || []) if (o.abre_texto && sel.includes(o.codigo) && !((r[c + "__txt"] || {})[o.codigo] || "").trim())
          return `Complete: «${o.abre_texto}» (${o.etiqueta}).`;
        return null;
      }
      case "escala": return typeof v === "number" ? null : "Seleccione un valor de la escala.";
      case "abierta": {
        const vals = (v || []).map((x) => (x || "").trim());
        r[c] = vals;
        for (let i = 0; i < q.casillas_obligatorias; i++) if (!vals[i]) return q.casillas_obligatorias > 1 ? `Escriba las ${q.casillas_obligatorias} respuestas.` : "Escriba la respuesta.";
        return null;
      }
      case "telefono": {
        if (!/^\d{4}-?\d{4}$/.test((v || "").trim())) return "Ingrese un número de teléfono de 8 dígitos (solo números).";
        r[c] = v.trim().replace("-", ""); return null;
      }
      case "texto": if (!(v || "").trim()) return "Escriba la respuesta."; r[c] = v.trim(); return null;
    }
    return null;
  }

  function siguiente(err) {
    const q = IDX[actual];
    const m = validar(q);
    if (m) { err.textContent = m; return; }
    if (actual === "LUGAR") guardar("lugar", { fecha: hoy(), valor: ent.respuestas.LUGAR });
    const { visibles, fin } = ruta(CUEST, ent.respuestas);
    const pos = visibles.findIndex((x) => x.codigo === actual);
    guardarEnt(ent);
    if (fin === "rechazo") return terminar("rechazo");
    if (pos === visibles.length - 1) return terminar("completa");
    ent.pila.push(actual);
    guardarEnt(ent);
    mostrar(visibles[pos + 1].codigo);
  }
  function atras() {
    const prev = ent.pila.pop();
    if (!prev) return;
    ruta(CUEST, ent.respuestas);
    guardarEnt(ent);
    mostrar(IDX[prev] && ruta(CUEST, ent.respuestas).visibles.some((x) => x.codigo === prev) ? prev : CUEST.preguntas[0].codigo);
  }
  function pausarEnt() {
    ruta(CUEST, ent.respuestas);
    ent.estado = "incompleta"; ent.sync = "pendiente"; ent.abierta = true;
    guardarEnt(ent); ent = null; inicio(); sincronizar();
  }
  function terminar(estado) {
    ruta(CUEST, ent.respuestas);
    ent.estado = estado; ent.fin = new Date().toISOString(); ent.abierta = false; ent.sync = "pendiente"; delete ent.pila;
    guardarEnt(ent); ent = null;
    pantalla(el("div", { class: "tarjeta gracias" },
      el("p", { text: estado === "rechazo" ? "Entrevista registrada como rechazo." : CUEST.cierre }),
      el("div", { class: "fila", style: "justify-content:center" }, el("button", { class: "btn", onclick: nueva, text: "Nueva entrevista" }),
        el("button", { class: "btn sec", onclick: inicio, text: "Volver al inicio" }))));
    sincronizar();
  }

  // ---------- arranque ----------
  async function arrancar() {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
    try {
      const r = await fetch("cuestionario.json", { cache: "no-cache" });
      CUEST = await r.json();
    } catch { $app.textContent = "No se pudo cargar el cuestionario. Abra la página con internet al menos una vez."; return; }
    IDX = Object.fromEntries(CUEST.preguntas.map((q) => [q.codigo, q]));
    inicio(); sincronizar();
  }
  arrancar();
})();
