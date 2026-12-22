# Guía para replicar esta encuesta en otro proyecto

> Para Claude (y para Mateo). Explica cómo construir otra encuesta con **los mismos features** que la encuesta CX SISTEMA FEDECRÉDITO 2026, pero con otro cuestionario. Todo lo de aquí está probado en producción (diciembre 2026).
> Repo de referencia: `mateoonpractice/encuesta-bancos-esa-1226` (público). Sitio: https://cxbancos.gravitydatalabs.com/encuesta-bancos-esa-1226/

---

## 1. Qué se obtiene (features)

| Feature | Detalle |
|---|---|
| Formulario para encuestador | Una pregunta por pantalla, móvil/tablet primero, Anterior / Siguiente / Pausar / Finalizar, barra de progreso, todo en español |
| Lógica completa | Visibilidad por condiciones (no "goto"), fin de encuesta (rechazo), filtros de opciones (extraer de otra pregunta, ocultar lo ya marcado), opciones excluyentes, "Otro" y abiertas condicionales con texto obligatorio, abiertas de N casillas con M obligatorias, escalas con etiquetas, piping de texto, opciones NO LEER, instrucciones al encuestador |
| Limpieza de "respuestas fantasma" | Al volver y cambiar una respuesta, lo que deja de aplicar se borra (cliente) y el servidor rechaza respuestas en preguntas ocultas |
| Sin conexión | Service worker + localStorage; las entrevistas quedan "Por enviar" y se sincronizan solas (requiere HTTPS) |
| Pausar / continuar / descartar | Entrevistas incompletas se guardan y se pueden retomar |
| Estados | `completa`, `incompleta`, `rechazo` |
| Modo prueba | `?prueba=1` marca `es_prueba = true` (franja amarilla); el Excel las excluye por defecto |
| Recordar por equipo | LUGAR (por día) y ENCUESTADOR (por equipo) se precargan |
| Validación en servidor | La misma semántica de reglas en SQL (`privado.cumple` / `privado.validar`) |
| Descarga a Excel con clave | Hojas: Base (códigos), Base (etiquetas), Diccionario, Avance por lugar / encuestador / día. Generado en el navegador, sin librerías externas (`minixlsx.js`) |
| Costo | $0: GitHub Pages + Supabase Free + Cloudflare DNS |

## 2. Arquitectura

```
Tablet (navegador)                     GitHub Pages (repo público)              Supabase Free
 index.html + app.js  ── carga ──────▶  cuestionario.json, motor.js, ...
 motor.js (reglas)                                                               public.cuestionario (JSON activo, lectura pública)
 localStorage (cola) ── RPC guardar_entrevista(p_e) ───────────────────────────▶ privado.validar → public.entrevistas (RLS sin políticas)
 descargar.html ────── RPC exportar_entrevistas(clave) ────────────────────────▶ jsonb único (evita el límite de 1000 filas)
                       exportar.js + minixlsx.js arman el .xlsx en el navegador
```

- **Fuente única**: `cuestionario.json`. El formulario lo lee del sitio; el servidor valida contra **la misma versión** guardada en `public.cuestionario`. Si no coinciden, `version_desconocida`.
- **Una fila por entrevista** con `respuestas jsonb` (formato ancho). Idempotente por `id` UUID generado en la tablet: reenviar no duplica; una entrevista `completa`/`rechazo` ya no se modifica.
- Sin login (decisión de Mateo). Cualquiera con el enlace puede enviar; se mitiga con `dispositivo`, horas y `es_prueba`. Si un cliente exige control, ver §9 (PIN).

## 3. Estructura del repo

```
/index.html                       redirige a la carpeta de la encuesta
/CNAME                            lo crea GitHub al poner el dominio (no lo crees a mano antes del DNS)
/<carpeta-encuesta>/
   index.html  app.js  motor.js  config.js  estilos.css  sw.js  manifest.webmanifest  icono.svg  logo-*.png
   cuestionario.json
   descargar.html  descargar.js  exportar.js  minixlsx.js
/herramientas/
   esquema_completo.sql           esquema + RPC + permisos (aplicar en proyecto nuevo)
   build.py, parse_c.py           generan cuestionario.json desde la guía de programación (específicos de este estudio)
   excel.py                       tabla maestra para revisión del cliente (preguntas, opciones, reglas en palabras)
   motor/perfiles: perfiles.test.js, autollenar.js, gen_sql_pruebas.js, prueba_excel.js
/docs/GUIA-REPLICAR.md            este archivo
```

Archivos **genéricos** (copiar tal cual): `app.js`, `motor.js`, `sw.js`, `exportar.js`, `minixlsx.js`, `descargar.*`, `estilos.css`, `esquema_completo.sql`, `autollenar.js`, `excel.py`.
Archivos **por proyecto**: `cuestionario.json`, `config.js`, `index.html` (título), `manifest.webmanifest`, logo, `perfiles.test.js` y `gen_sql_pruebas.js` (perfiles del nuevo cuestionario), `build.py` (o escribir el JSON a mano).

Cosas que hoy están fijas en el código y hay que revisar en otro cuestionario:
- `app.js`: el autocompletado de `P31B` cuando `P31A` = Ninguno (código `10`) está escrito a mano → generalizar o quitar. LUGAR/ENC se recuerdan por código de pregunta (`"LUGAR"`, `"ENC"`).
- `exportar.js`: grupos NPS (`P27`, `P53`, `P57`), Top 2 Box (`P58`, `P60`), lista `ENTIDADES` para el avance por lugar y la pregunta `ENC`. Cambiar esas listas.
- `config.js`: `PREFIJO` de localStorage distinto por encuesta (ej. `cx26_`), para que dos encuestas en el mismo dominio no se pisen.

## 4. Formato de `cuestionario.json`

```json
{ "estudio": "…", "version": "2026-12-19.2", "zona_horaria": "America/El_Salvador",
  "cierre": "¡Muchas gracias…!", "listas": { "ENTIDADES": [ { "codigo": "1", "etiqueta": "…" } ] },
  "preguntas": [ { … } ] }
```

Campos de una pregunta (orden del arreglo = orden de la encuesta; `orden` 1..N):

| Campo | Uso |
|---|---|
| `codigo` | `P1`, `P53_1`, `LUGAR`, `ENC`, `TEL`. Estable: nunca cambiar tras lanzar |
| `seccion`, `titulo`, `texto_previo`, `instruccion` | Encabezado, texto que se lee, texto antes (intro), recuadro amarillo para el encuestador |
| `tipo` | `unica`, `multiple`, `abierta`, `escala`, `texto`, `telefono` |
| `obligatoria` | Por defecto `true`. `false` = se puede dejar vacía (si se llena, se valida) |
| `retirada` | `true` = ya no se pregunta, pero sigue en el Excel y el servidor acepta los datos previos. Usar con `obligatoria: false` |
| `opciones` | `[{codigo, etiqueta, exclusiva?, no_leer?, abre_texto?}]`. `abre_texto` = texto del campo obligatorio que aparece al marcar ("Especifique" para Otro) |
| `opciones_de_lista` | Usa una lista compartida de `listas` (ej. 58 entidades en P1 y LUGAR) |
| `opciones_desde` | `{pregunta, modo:"marcadas", siempre:[…]}`: solo las opciones marcadas en otra pregunta (P2 desde P1; P31B desde P31A + Ninguno) |
| `ocultar_marcadas_en` | `{pregunta, excepto:[…]}`: oculta lo que ya se marcó en otra (P23 vs P22) |
| `autocompletar_si_una` | Si solo queda una opción, se preselecciona |
| `casillas`, `casillas_obligatorias` | Abiertas (3 casillas, 1 obligatoria) |
| `escala` | `{min, max, etiqueta_min, etiqueta_max}` o `{min, max, etiquetas:[…]}` (una por botón) |
| `mostrar_si` | Regla (ver abajo). Vacía = siempre |
| `terminar_si`, `estado_si_termina` | Tras responderla, si se cumple, termina con ese estado (ej. `rechazo`) |
| `mostrar_al_terminar` | Se muestra aunque la encuesta haya terminado (ENC también en rechazos) |
| `piping` | `{"{P58}": {"1":"fue difícil",…}}` o `{"{P55}":"valor"}` |
| `validacion` | Para `telefono`: regex, mensaje; se guarda sin guion |
| `buscador`, `ocultar_codigos`, `recordar` | Lista con buscador; no mostrar el código al lado de la opción; recordar en el equipo |

Reglas (`mostrar_si`, `terminar_si`), misma semántica en `motor.js` y SQL:

```json
{"p":"P3","op":"en","valores":["6"]}          // marcó alguna
{"p":"P3","op":"no_en","valores":["1"]}       // respondió y no marcó ninguna (lógica inversa de secciones)
{"p":"P5","op":"respondida"}
{"p":"P53","op":"mayor_igual","valor":9}      // también menor_igual
{"todas":[…]}  {"alguna":[…]}
```
Una regla solo mira preguntas **anteriores**.

Formato de respuestas (lo que se guarda): única `"3"`; múltiple `["1","8"]`; escala número; abierta `["a","b",""]`; texto/teléfono string; textos de opciones en `"P9__txt": {"8": "…"}`.

## 5. Pasos para un proyecto nuevo

1. **Leer insumos** (cuestionario Word, guía de lógica). Si existe una guía con lecciones de otra plataforma, aplicar sus [DECISIÓN].
2. **Escribir `cuestionario.json`** (a mano o con un script tipo `build.py`). Correr el chequeo de reglas: referencias a preguntas anteriores y valores que existan como código de opción (ver el bloque de verificación en `build.py`/`excel.py`).
3. **Tabla maestra para el cliente**: `python3 herramientas/excel.py cuestionario.json tabla-maestra.xlsx` + diagrama de flujo (graphviz). Subir a OneDrive y pedir revisión **antes** de construir.
4. **Perfiles de prueba**: escribir 4–6 perfiles (todo, nada, mixtos, rechazo) en `perfiles.test.js` con qué debe y no debe mostrarse. `node herramientas/perfiles.test.js ../<carpeta>/cuestionario.json`.
5. **Repo**: pedir a Mateo que cree el repo **público** (desde Claude solo se crean privados y Pages gratis exige público). Conectar con `add_repo` (push, guardar en proyecto). Copiar los archivos genéricos y adaptar los por-proyecto (§3).
6. **GitHub Pages**: Mateo lo activa (Settings → Pages → main / root). La API de Pages está bloqueada desde Claude.
7. **Supabase**: `list_organizations` (org "Gravity Labs"), confirmar con Mateo, `create_project` (Free, us-east-1). `apply_migration` con `herramientas/esquema_completo.sql`.
8. **Cargar el cuestionario** en `public.cuestionario` (ver §6: http_get desde raw.githubusercontent). Activar solo una versión.
9. **Pruebas de servidor**: Postgres local (`/usr/lib/postgresql/16/bin`, `initdb` + `pg_ctl` como usuario postgres, crear schema `extensions`) con `esquema_completo.sql` + `gen_sql_pruebas.js`. Luego las mismas en Supabase. `get_advisors` (solo deben salir los avisos esperados: RLS sin políticas en `entrevistas` y RPC `security definer` ejecutables por anon, que son a propósito).
10. **Pruebas en el sitio publicado** con Claude in Chrome: inyectar un "conductor" JS que recorra cada perfil (ver §7) con `?prueba=1`, y revisar que en inicio todo diga "Enviada".
11. **Dominio**: subdominio propio por encuesta (§8). Mateo agrega el CNAME en Cloudflare y el dominio en Pages; esperar certificado y marcar Enforce HTTPS.
12. **Clave de descarga**: Mateo la pone en el SQL Editor (nunca en el repo ni en el chat). Probar descarga.
13. **Entregables**: QR (PNG con `qrcode`), guía de una página para encuestadores (docx), enlaces. Todo a la carpeta OneDrive del proyecto.
14. **Lanzamiento**: `delete from public.entrevistas where es_prueba;` (confirmar con Mateo), quitar la extensión `http` si ya no se usará, `get_advisors`, piloto en tablet real.

## 6. Trucos del entorno (cómo se hizo desde Claude)

- **El contenedor de Claude no llega a `*.supabase.co`** (proxy). Para cargar archivos grandes a la base sin pegarlos: subirlos al repo y desde SQL usar la extensión `http`:
  ```sql
  create extension if not exists http with schema extensions;
  insert into public.cuestionario(version, definicion, activo)
  select (c::jsonb)->>'version', c::jsonb, false
  from (select content as c from extensions.http_get('https://raw.githubusercontent.com/<owner>/<repo>/<commit>/<carpeta>/cuestionario.json')) s;
  update public.cuestionario set activo = (version = '<nueva>');
  ```
  Igual para correr scripts: `do $$ begin execute (select content from extensions.http_get('…/pruebas_servidor.sql')); end $$;`. Usar el **hash del commit** en la URL (raw de `main` tiene caché).
- Verificar que la base y el archivo coinciden: `md5(definicion::text)` en Supabase vs Postgres local.
- **Credenciales en el navegador**: Claude no escribe PINs/claves en sitios publicados; si hace falta, que Mateo las escriba.
- **Caché de GitHub Pages**: tras un push tarda ~1 min en publicarse y el navegador puede tener la versión vieja ~10 min. Para probar: `fetch('archivo?x='+Date.now(), {cache:'no-store'})` para confirmar, luego Ctrl+Shift+R. Subir `VERSION` en `sw.js` en cada publicación.
- **Excel**: el paquete `xlsx` de npm está desactualizado y cdn.sheetjs.com no está en la lista blanca; ExcelJS trae dependencias con avisos. Por eso `minixlsx.js` (inlineStr, deflate con `CompressionStream`, autofiltro, fila congelada). Validar abriendo con openpyxl y leyendo el archivo en OneDrive con `read_resource`.
- Archivos a OneDrive: `sharepoint_upload_file` con referencia `sha256:<hash>:/home/user/...` (no acepta rutas de `/mnt/project-files`). Con `conflictBehavior: replace` para actualizar.

## 7. Conductor de pruebas en el navegador (resumen)

Función JS inyectada con `javascript_tool` que: pulsa "Nueva entrevista"; en cada pantalla lee el código (`.pregunta .codigo`), marca lo que diga el perfil o la primera opción válida, llena textos obligatorios ("PRUEBA …"), escala con el valor pedido o el mínimo, teléfono `7000-0000`; pulsa el último botón del pie; si aparece `.error` en la misma pregunta, devuelve el error. Devuelve la lista de preguntas visitadas para compararla con `perfiles.test.js`. También probar: Anterior hasta P3 y cambiar (deben borrarse las dependientes), Pausar → Continuar, Descartar, "Otros" sin texto (debe bloquear).

## 8. Dominio

- Un dominio/subdominio de GitHub Pages solo puede estar en **un repo**. `encuesta.gravitydatalabs.com` ya lo usa otra encuesta (no tocarla). Para cada encuesta nueva: **un subdominio propio** (ej. `cxbancos.`), decisión de Mateo.
- Cloudflare: CNAME `<sub>` → `mateoonpractice.github.io`, **DNS only (nube gris)**; con proxy naranja GitHub no emite el certificado.
- GitHub: Settings → Pages → Custom domain → Save → "DNS check successful" → esperar certificado (15–60 min) → **Enforce HTTPS**. Si no sale: quitar y volver a poner el dominio; revisar registros CAA.
- Mientras no hay HTTPS: el sitio abre por `http://` con aviso "No es seguro" y **no funciona el modo sin conexión** (service worker y `crypto.randomUUID` exigen contexto seguro; hay respaldo para el UUID).
- No crear el archivo `CNAME` antes de que el DNS exista: GitHub redirige el sitio github.io al dominio y se cae mientras tanto.

## 9. Variantes ya probadas

- **Con PIN por encuestador** (primera versión, `herramientas/001_esquema.sql`): tabla `privado.encuestadores(nombre, pin_hash bcrypt)`, RPC `entrar(pin)` y `guardar_entrevista(pin, e)`; la app guardaba el PIN en el equipo para sincronizar sin conexión. Mateo prefirió quitarlo (`002_sin_pin.sql`): el encuestador pasó a ser la pregunta `ENC` al final con lista de nombres + "Otros" con texto.
- **Teléfono opcional**: `obligatoria: false`; si se llena, se valida el formato.

## 10. Lecciones aprendidas (bugs encontrados y corregidos)

1. Al sincronizar, la app redibujaba el inicio y **borraba la pantalla de agradecimiento**. Solución: bandera `enInicio`; solo redibujar si se está en inicio.
2. **Descartar** una entrevista nunca pausada no la enviaba (quedaba `sync: "local"`). Solución: descartar = `incompleta` + `pendiente` + sincronizar.
3. Con un rechazo, la encuesta terminaba antes de ENC. Solución: `mostrar_al_terminar` (cliente y servidor) y exigir respuestas obligatorias también en estado `rechazo`.
4. IDs fijos en las pruebas de servidor chocan con corridas anteriores: generar UUID aleatorios.
5. Lógica inversa por secciones (`no_en` sobre P3) es el punto más propenso a error: siempre un perfil "con" y otro "sin" cada producto.
6. Las 19 lecciones de QuestionPro de la guía C (P2 desde la misma lista de P1, P36 en orden, excluyentes, "Otro" anclado al final, escalas correctas, español, etc.) quedan cubiertas por el diseño; repasarlas con cualquier cuestionario nuevo.
7. Avisar a Mateo antes de pasos irreversibles: crear proyecto Supabase, borrar datos, cambiar dominio de otro repo.

## 11. Comandos de referencia

```bash
# Perfiles (lógica del cliente)
node herramientas/perfiles.test.js ../<carpeta>/cuestionario.json
# Pruebas de servidor (Postgres local)
psql -h /tmp/pg -U postgres -d limpio -f herramientas/esquema_completo.sql
node herramientas/gen_sql_pruebas.js ../<carpeta>/cuestionario.json > herramientas/pruebas_servidor.sql
psql -h /tmp/pg -U postgres -d limpio -At -f herramientas/pruebas_servidor.sql | grep -v '|t$'   # vacío = OK
# Excel desde un export JSON
node herramientas/prueba_excel.js export.json salida.xlsx
# Tabla maestra para el cliente
python3 herramientas/excel.py <carpeta>/cuestionario.json tabla-maestra.xlsx
```
