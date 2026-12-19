// Genera el Excel desde un export JSON (prueba en Node).
const fs = require("fs");
const { libro } = require("../encuesta-bancos-esa-1226/minixlsx.js");
const { hojas } = require("../encuesta-bancos-esa-1226/exportar.js");
const cuest = require("../encuesta-bancos-esa-1226/cuestionario.json");
const datos = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
(async () => {
  const b = await libro(hojas(cuest, datos, "America/El_Salvador", true));
  fs.writeFileSync(process.argv[3], Buffer.from(await b.arrayBuffer()));
  console.log("ok", b.size);
})();
