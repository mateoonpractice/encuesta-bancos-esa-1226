// Genera SQL que envía los perfiles A–E a guardar_entrevista y casos que deben fallar.
const { autollenar } = require("./autollenar.js");
const cuest = require(process.argv[2]);
const base = { LUGAR: "38", ACEPTA: "1", P1: ["38", "55"], P2: "38" };
const perfiles = {
  A: { ...base, P3: ["1","2","3","4","5","6","7"], P20: ["1","2"], P25: "2", P26: "1", P31A: ["1","2","3","4","5","6","7","8","9"], P31B: ["1","2","3","4","5","6","7","8","9"], P53: 7, P57: 3, P32: ["5","7","11"] },
  B: { ...base, P3: ["5"], P8: ["6"], P10: "3", P11: "2", P13: "2", P16: "1", P26: "2", P31A: ["10"], P31B: ["10"], P57: 9 },
  C: { ...base, P3: ["2","6"], P8: ["1"], P13: "1", P16: "2", P20: ["2"], P26: "1", P31A: ["1","2","9"], P31B: ["1","2","9"], P53: 9, P57: 8 },
  D: { ...base, P3: ["1","3","4","6"], P10: "1", P11: "1", P20: ["1"], P26: "2", P31A: ["2"], P31B: ["2"], P57: 6 },
  E: { LUGAR: "38", ACEPTA: "2" },
};
const q = (s) => "'" + JSON.stringify(s).replace(/'/g, "''") + "'::jsonb";
const id = () => require("crypto").randomUUID();
const env = (r, estado, extra = {}) => ({ id: id(), version: cuest.version, estado, es_prueba: true, inicio: "2026-12-18T10:00:00Z", fin: "2026-12-18T10:15:00Z", respuestas: r, ...extra });
const out = [];
const ok = (nombre, e, esperado) => out.push(`select '${nombre}' caso, public.guardar_entrevista(${q(e)}) = '${esperado}' as ok;`);
const malo = (nombre, e, error) => out.push(`do $$ begin perform public.guardar_entrevista(${q(e)}); raise exception 'NO FALLÓ: ${nombre}'; exception when others then if sqlerrm not like '${error}%' then raise exception '${nombre}: esperaba ${error}, dio %', sqlerrm; end if; end $$; select '${nombre}' caso, true as ok;`);
const R = {};
for (const [k, p] of Object.entries(perfiles)) { R[k] = autollenar(cuest, p).r; ok("perfil " + k, env(R[k], k === "E" ? "rechazo" : "completa"), k === "E" ? "rechazo" : "completa"); }
// Parcial y luego completa con el mismo id (idempotencia)
const parcial = env({ LUGAR: "38", ACEPTA: "1", P1: ["38"] }, "incompleta");
ok("parcial", parcial, "incompleta");
ok("misma entrevista completada", { ...parcial, estado: "completa", respuestas: R.B }, "completa");
ok("reenvío de completa", { ...parcial, estado: "completa", respuestas: R.B }, "completa");
ok("sin teléfono (opcional)", env((({ TEL, ...x }) => x)(R.B), "completa"), "completa");
ok("con teléfono y nombre de antes (retiradas)", env({ ...R.B, TEL: "70000000", P62: "PRUEBA" }, "completa"), "completa");
ok("encuestador Otros con nombre", env({ ...R.B, ENC: "11", ENC__txt: { 11: "María Pérez" } }, "completa"), "completa");
// Casos que deben fallar
malo("respuesta fantasma P8 con Ahorro", env({ ...R.A, P8: ["1"] }, "completa"), "respuesta_en_pregunta_oculta: P8");
malo("excluyente combinada P8", env({ ...R.B, P8: ["1", "6"] }, "completa"), "opcion_invalida: P8");
malo("falta obligatoria P6", env((({ P6, ...x }) => x)(R.B), "completa"), "falta_respuesta: P6");
malo("P5 con 2 de 3", env({ ...R.B, P5: ["a", "b", ""] }, "completa"), "falta_respuesta: P5");
malo("Otro sin texto P9", env({ ...R.B, P9: ["8"], P9__txt: {} }, "completa"), "falta_texto: P9_8");
malo("P55 fuera de rango 0", env({ ...R.C, P55: 0 }, "completa"), "numero_invalido: P55");
malo("teléfono con letras", env({ ...R.B, TEL: "7000abcd" }, "completa"), "telefono_invalido: TEL");
malo("P2 no marcada en P1", env({ ...R.B, P2: "5" }, "completa"), "opcion_invalida: P2");
malo("pregunta inventada", env({ ...R.B, PX: "1" }, "completa"), "pregunta_desconocida");
malo("rechazo con respuestas", env({ ...R.E, P1: ["1"] }, "rechazo"), "respuesta_en_pregunta_oculta: P1");
malo("rechazo sin encuestador", env({ LUGAR: "38", ACEPTA: "2" }, "rechazo"), "falta_respuesta: ENC");
malo("encuestador inexistente", env({ ...R.B, ENC: "12" }, "completa"), "opcion_invalida: ENC");
malo("encuestador Otros sin nombre", env({ ...R.B, ENC: "11" }, "completa"), "falta_texto: ENC_11");
malo("estado inválido", env(R.B, "terminada"), "estado_invalido");
console.log(out.join("\n"));
