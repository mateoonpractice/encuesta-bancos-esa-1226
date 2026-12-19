/* minixlsx: escribe un .xlsx mínimo en el navegador, sin dependencias.
   Hojas con encabezado en negrita, fila 1 inmovilizada, autofiltro y anchos de columna.
   hojas = [{ nombre, columnas: ["A", "B"], filas: [[1, "x"], ...], anchos?: [12, 30] }] */
(() => {
  "use strict";
  const enc = new TextEncoder();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  function colLetra(i) { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function celda(v, ref, estilo) {
    if (v === null || v === undefined || v === "") return "";
    const s = estilo ? ` s="${estilo}"` : "";
    if (typeof v === "number" && isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }
  function hojaXml(h) {
    const ncol = h.columnas.length, nfil = h.filas.length + 1;
    const ult = colLetra(Math.max(ncol, 1) - 1) + nfil;
    const partes = [`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${ult}"/>`,
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`];
    if (ncol) partes.push("<cols>" + h.columnas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${(h.anchos && h.anchos[i]) || Math.min(Math.max(String(c).length + 2, 8), 50)}" customWidth="1"/>`).join("") + "</cols>");
    partes.push("<sheetData>");
    partes.push(`<row r="1">` + h.columnas.map((c, i) => celda(c, colLetra(i) + 1, 1)).join("") + "</row>");
    h.filas.forEach((f, j) => { partes.push(`<row r="${j + 2}">` + f.map((v, i) => celda(v, colLetra(i) + (j + 2))).join("") + "</row>"); });
    partes.push("</sheetData>");
    if (ncol) partes.push(`<autoFilter ref="A1:${ult}"/>`);
    partes.push("</worksheet>");
    return partes.join("");
  }
  function archivos(hojas) {
    const f = {};
    f["[Content_Types].xml"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") + `</Types>`;
    f["_rels/.rels"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    f["xl/workbook.xml"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
      hojas.map((h, i) => `<sheet name="${esc(h.nombre.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") + `</sheets><definedNames>` +
      hojas.map((h, i) => h.columnas.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(h.nombre.slice(0, 31)).replace(/'/g, "''")}'!$A$1:$${colLetra(h.columnas.length - 1)}$${h.filas.length + 1}</definedName>` : "").join("") + `</definedNames></workbook>`;
    f["xl/_rels/workbook.xml.rels"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
      `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    f["xl/styles.xml"] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    hojas.forEach((h, i) => { f[`xl/worksheets/sheet${i + 1}.xml`] = hojaXml(h); });
    return f;
  }
  // ---- ZIP ----
  const TABLA = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function deflate(b) {
    if (typeof CompressionStream === "undefined") return null;
    try {
      const s = new Blob([b]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      return new Uint8Array(await new Response(s).arrayBuffer());
    } catch { return null; }
  }
  async function zip(f) {
    const locales = [], central = []; let off = 0;
    for (const [nombre, texto] of Object.entries(f)) {
      const datos = enc.encode(texto), n = enc.encode(nombre), crc = crc32(datos);
      const comp = await deflate(datos); const metodo = comp ? 8 : 0; const cuerpo = comp || datos;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, metodo, true);
      h.setUint32(14, crc, true); h.setUint32(18, cuerpo.length, true); h.setUint32(22, datos.length, true); h.setUint16(26, n.length, true);
      locales.push(new Uint8Array(h.buffer), n, cuerpo);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, metodo, true);
      c.setUint32(16, crc, true); c.setUint32(20, cuerpo.length, true); c.setUint32(24, datos.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), n);
      off += 30 + n.length + cuerpo.length;
    }
    const tam = central.reduce((s, x) => s + x.length, 0);
    const fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, Object.keys(f).length, true); fin.setUint16(10, Object.keys(f).length, true);
    fin.setUint32(12, tam, true); fin.setUint32(16, off, true);
    return new Blob([...locales, ...central, new Uint8Array(fin.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  async function libro(hojas) { return zip(archivos(hojas)); }
  const api = { libro, colLetra };
  if (typeof module !== "undefined") module.exports = api;
  if (typeof window !== "undefined") window.MiniXlsx = api;
})();
