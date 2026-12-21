# Encuesta Customer Experience SISTEMA FEDECRÉDITO 2026

Formulario web para entrevistas presenciales (tablet/celular), con funcionamiento sin conexión y sincronización a Supabase.

- Formulario: https://cxbancos.gravitydatalabs.com/encuesta-bancos-esa-1226/ (`?prueba=1` = modo prueba)
- Descarga de la base en Excel: https://cxbancos.gravitydatalabs.com/encuesta-bancos-esa-1226/descargar.html (con clave)
- Seguimiento de campo (totales por entidad y por encuestador): https://cxbancos.gravitydatalabs.com/encuesta-bancos-esa-1226/seguimiento.html (sin clave; solo conteos, función `avance_campo` de `herramientas/003_avance_publico.sql`)

## Estructura
- `encuesta-bancos-esa-1226/cuestionario.json`: **fuente única** del cuestionario (textos, códigos, reglas). La misma versión debe estar cargada en `public.cuestionario` de Supabase.
- `motor.js`: reglas de visibilidad, filtros de opciones y limpieza de respuestas ocultas (misma semántica que `privado.cumple` en SQL).
- `app.js`: formulario. `exportar.js` + `minixlsx.js` + `descargar.js`: Excel en el navegador, sin dependencias.
- `avance.js` (conteos) + `seguimiento.js` (pantalla): seguimiento de campo. Prueba: `node herramientas/avance.test.js`.
- `herramientas/`: generación del cuestionario desde la guía, esquema SQL y pruebas.

## Pruebas
```
node herramientas/perfiles.test.js ../encuesta-bancos-esa-1226/cuestionario.json
```
Las pruebas del servidor (`gen_sql_pruebas.js`) se corren contra un Postgres local con `herramientas/001_esquema.sql`.

## Cambiar el cuestionario
No cambiar códigos después de lanzar. Editar `cuestionario.json` subiendo `version`, cargar la nueva versión en Supabase y marcarla `activo`, y subir `VERSION` en `sw.js`.
