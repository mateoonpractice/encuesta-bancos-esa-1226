// Perfiles de prueba de la guía C §10.2: verifica qué preguntas se muestran.
const { ruta } = require("../encuesta-bancos-esa-1226/motor.js");
const cuest = require(process.argv[2]);
const todos = cuest.preguntas.map((q) => q.codigo);
const rango = (a, b) => todos.slice(todos.indexOf(a), todos.indexOf(b) + 1);
const base = { LUGAR: "38", ACEPTA: "1", P1: ["38", "55"], P2: "38" };
const perfiles = {
  A: { r: { ...base, P3: ["1","2","3","4","5","6","7"], P20: ["1","2"], P25: "2", P26: "1", P31A: ["1","2","3","4","5","6","7","8","9"], P31B: ["1","2","3","4","5","6","7","8","9"], P53: 7, P57: 3 },
       si: [...rango("P19","P28"), ...rango("P31A","P53"), "P53_2", "P54", "P55", "P56", "P57_1"], no: [...rango("P7","P18"), "P29","P30","P53_1","P53_3","P57_2","P57_3"] },
  B: { r: { ...base, P3: ["5"], P8: ["6"], P10: "3", P11: "2", P13: "2", P16: "1", P26: "2", P31A: ["10"], P31B: ["10"], P57: 9 },
       si: ["P7","P8","P9","P10","P11","P13","P15","P16","P17","P25","P26","P29","P30","P31A","P31B","P32","P33","P57","P57_3","P58","P66"],
       no: ["P12","P14","P18",...rango("P19","P24"),"P27","P28",...rango("P34","P56")] },
  C: { r: { ...base, P3: ["2","6"], P8: ["1"], P13: "1", P16: "2", P20: ["2"], P26: "1", P31A: ["1","2","9"], P31B: ["1","2","9"], P53: 9, P57: 8 },
       si: ["P7","P8","P13","P14","P16","P18","P19","P20","P21","P27","P28",...rango("P34","P38"),...rango("P51","P53"),"P53_3","P54","P55","P56","P57_2"],
       no: ["P9","P10","P11","P12","P15","P17","P22","P23","P24","P29","P30",...rango("P39","P50"),"P53_1","P53_2"] },
  D: { r: { ...base, P3: ["1","3","4","6"], P10: "1", P11: "1", P20: ["1"], P26: "2", P31A: ["2"], P31B: ["2"], P57: 6 },
       si: ["ENC","P10","P11","P12","P19","P20","P22","P23","P24","P29","P30","P37","P38","P57_1"],
       no: ["P7","P8","P9",...rango("P13","P18"),"P21","P27","P28","P34","P35","P36",...rango("P39","P56")] },
  E: { r: { LUGAR: "38", ACEPTA: "2" }, si: ["LUGAR","ACEPTA","ENC"], no: todos.filter((c) => !["LUGAR","ACEPTA","ENC"].includes(c)), fin: "rechazo" },
};
let fallas = 0;
for (const [n, p] of Object.entries(perfiles)) {
  const { visibles, fin } = ruta(cuest, { ...p.r });
  const vis = visibles.map((q) => q.codigo);
  for (const c of p.si) if (!vis.includes(c)) { console.log(n, "debería mostrar", c); fallas++; }
  for (const c of p.no) if (vis.includes(c)) { console.log(n, "NO debería mostrar", c); fallas++; }
  if (p.fin && fin !== p.fin) { console.log(n, "estado", fin); fallas++; }
  // orden: P36 justo después de P35
  if (vis.includes("P35") && vis[vis.indexOf("P35") + 1] !== "P36") { console.log(n, "P36 fuera de orden"); fallas++; }
  console.log(`Perfil ${n}: ${vis.length} preguntas visibles`);
}
// Limpieza: cambiar P3 para incluir Ahorro debe borrar P7-P9
const r = { ...perfiles.B.r, P7: ["x"], P9: ["8"], P9__txt: { 8: "algo" } };
r.P3 = ["1", "5"]; ruta(cuest, r);
if (r.P7 || r.P8 || r.P9 || r.P9__txt) { console.log("Limpieza falló"); fallas++; }
// Preguntas retiradas (TEL, P62): no se muestran, pero no se borra lo ya respondido
const ret = { ...perfiles.B.r, TEL: "70000000", P62: "PRUEBA" };
const visRet = ruta(cuest, ret).visibles.map((q) => q.codigo);
if (visRet.includes("TEL") || visRet.includes("P62") || ret.TEL !== "70000000" || ret.P62 !== "PRUEBA") { console.log("Retiradas falló"); fallas++; }
// P23 oculta lo marcado en P22; P2 = marcadas en P1; P31B desde P31A
const { opcionesVisibles } = require("../encuesta-bancos-esa-1226/motor.js");
const idx = Object.fromEntries(cuest.preguntas.map((q) => [q.codigo, q]));
const o23 = opcionesVisibles(idx.P23, { P22: ["1", "3"] }, cuest.listas, idx).map((o) => o.codigo).join();
if (o23 !== "2,4,5,6,7,8,9") { console.log("P23", o23); fallas++; }
const o2 = opcionesVisibles(idx.P2, { P1: ["50", "55"] }, cuest.listas, idx).map((o) => o.etiqueta).join(" / ");
console.log("P2 con P1=50,55 →", o2);
const o31 = opcionesVisibles(idx.P31B, { P31A: ["10"] }, cuest.listas, idx).map((o) => o.codigo).join();
if (o31 !== "10") { console.log("P31B", o31); fallas++; }
console.log(fallas ? `${fallas} FALLAS` : "Todas las pruebas pasaron");
process.exit(fallas ? 1 : 0);
