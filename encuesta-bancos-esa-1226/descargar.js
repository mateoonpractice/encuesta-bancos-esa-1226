(() => {
  "use strict";
  const C = window.CONFIG;
  const $ = (id) => document.getElementById(id);
  const guardada = sessionStorage.getItem(C.PREFIJO + "clave");
  if (guardada) $("clave").value = guardada;
  $("f").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const clave = $("clave").value;
    $("btn").disabled = true; $("msg").textContent = ""; $("msg").style.color = "";
    try {
      const r = await fetch(C.SUPABASE_URL + "/rest/v1/rpc/exportar_entrevistas", {
        method: "POST", headers: { apikey: C.SUPABASE_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_clave: clave }) });
      const datos = await r.json();
      if (!r.ok) throw new Error(datos && datos.message === "clave_incorrecta" ? "Clave incorrecta." : "No se pudo descargar. Intente de nuevo.");
      sessionStorage.setItem(C.PREFIJO + "clave", clave);
      const cuest = await (await fetch("cuestionario.json", { cache: "no-cache" })).json();
      const incluir = $("pruebas").checked;
      const hojas = window.Exportar.hojas(cuest, datos, C.ZONA, incluir);
      const blob = await window.MiniXlsx.libro(hojas);
      const hoy = new Intl.DateTimeFormat("sv-SE", { timeZone: C.ZONA }).format(new Date());
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `base-cx-fedecredito-2026-${hoy}.xlsx`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      const ents = datos.entrevistas.filter((e) => incluir || !e.es_prueba);
      const n = (s) => ents.filter((e) => e.estado === s).length;
      $("resumen").replaceChildren(Object.assign(document.createElement("p"), {
        textContent: `Descargadas ${ents.length} entrevistas: ${n("completa")} completas, ${n("incompleta")} incompletas, ${n("rechazo")} rechazos.` }));
    } catch (e) {
      $("msg").textContent = e.message === "Failed to fetch" ? "Sin conexión." : e.message;
    } finally { $("btn").disabled = false; }
  });
})();
