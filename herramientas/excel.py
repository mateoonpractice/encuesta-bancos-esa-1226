import json, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter
d=json.load(open(sys.argv[1])); Q=d['preguntas']; idx={q['codigo']:q for q in Q}
TIPO={'unica':'RU (única)','multiple':'RM (múltiple)','abierta':'Abierta','escala':'Escala','texto':'Texto','telefono':'Teléfono'}
def lab(p,c):
    q=idx[p]; ops=q.get('opciones') or d['listas'].get(q.get('opciones_de_lista'),[]) or []
    return next((o['etiqueta'] for o in ops if o['codigo']==c),c)
def words(r):
    if not r: return 'Siempre'
    if 'todas' in r: return ' Y '.join(words(x) for x in r['todas'])
    if 'alguna' in r: return ' O '.join(words(x) for x in r['alguna'])
    v=', '.join(f"{c} {lab(r['p'],c)}" for c in r.get('valores',[]))
    return {'en':f"{r['p']} incluye ({v})",'no_en':f"{r['p']} NO incluye ({v})",'respondida':f"{r['p']} respondida",
            'mayor_igual':f"{r['p']} ≥ {r.get('valor')}",'menor_igual':f"{r['p']} ≤ {r.get('valor')}"}[r['op']]
def notas(q):
    n=[]
    if q['tipo']=='abierta': n.append(f"{q['casillas']} casillas, {q['casillas_obligatorias']} obligatoria(s)")
    if q['tipo']=='escala':
        e=q['escala']; n.append(f"{e['min']}–{e['max']}"+(': '+' / '.join(e['etiquetas']) if 'etiquetas' in e else f" ({e['min']} = {e['etiqueta_min']}, {e['max']} = {e['etiqueta_max']})"))
    if q.get('opciones_de_lista'): n.append('Lista de 58 entidades (misma de P1 y LUGAR)')
    if q.get('opciones_desde'):
        o=q['opciones_desde']; n.append(f"Opciones = solo las marcadas en {o['pregunta']}"+(f" + siempre {', '.join(o['siempre'])}" if o.get('siempre') else ''))
    if q.get('autocompletar_si_una'): n.append('Si P1 tiene una sola, se autocompleta')
    if q.get('ocultar_marcadas_en'): n.append(f"Oculta opciones marcadas en {q['ocultar_marcadas_en']['pregunta']} (excepto {', '.join(q['ocultar_marcadas_en']['excepto'])})")
    if q.get('terminar_si'): n.append(f"Termina la encuesta si {words(q['terminar_si'])} → estado {q.get('estado_si_termina')}")
    if q.get('piping'): n.append('Texto dinámico: '+json.dumps(q['piping'],ensure_ascii=False))
    if q.get('validacion'): n.append(f"Validación {q['validacion']['regex']}; se guarda sin guion")
    if q.get('buscador'): n.append('Con buscador')
    return '\n'.join(n)
wb=Workbook(); H=Font(bold=True,color='FFFFFF'); F=PatternFill('solid',fgColor='1F4E78'); W=Alignment(wrap_text=True,vertical='top')
def sheet(ws,hdr,rows,widths):
    ws.append(hdr)
    for c in ws[1]: c.font=H; c.fill=F; c.alignment=W
    for r in rows: ws.append(r)
    for row in ws.iter_rows(min_row=2):
        for c in row: c.alignment=W
    for i,w in enumerate(widths,1): ws.column_dimensions[get_column_letter(i)].width=w
    ws.freeze_panes='B2'; ws.auto_filter.ref=ws.dimensions
ws=wb.active; ws.title='Preguntas'
sheet(ws,['Orden','Código','Sección','Tipo','Obligatoria','Texto que se lee','Instrucción al encuestador','Se muestra si (en palabras)','Notas de programación','Regla (JSON)'],
 [[q['orden'],q['codigo'],q['seccion'],TIPO[q['tipo']],'Sí' if q['obligatoria'] else 'No',
   ((q.get('texto_previo')+'\n\n') if q.get('texto_previo') else '')+q['titulo'],q.get('instruccion',''),words(q.get('mostrar_si')),notas(q),
   json.dumps(q.get('mostrar_si'),ensure_ascii=False) if q.get('mostrar_si') else ''] for q in Q],[7,9,22,13,10,60,35,40,40,40])
ws=wb.create_sheet('Opciones'); rows=[]
for q in Q:
    for o in q.get('opciones',[]):
        rows.append([q['codigo'],o['codigo'],o['etiqueta'],'Sí' if o.get('exclusiva') else '','Sí' if o.get('no_leer') else '',o.get('abre_texto','')])
sheet(ws,['Pregunta','Código','Etiqueta','Excluyente','NO LEER','Abre texto obligatorio'],rows,[10,8,60,11,10,50])
ws=wb.create_sheet('Entidades')
sheet(ws,['Código','Entidad (P1, P2 y LUGAR)'],[[int(e['codigo']),e['etiqueta']] for e in d['listas']['ENTIDADES']],[9,55])
ws=wb.create_sheet('Diferencias con el Word')
dif=[['Remesas (P19–P24)','Solo si P3 incluye 6 Remesas','Decisión del equipo (guía C)'],
 ['P23','Oculta lo marcado en P22 y agrega 9 Ninguno (excluyente)','Decisión del equipo (guía C)'],
 ['Abiertas de 3 casillas','Solo la 1ª obligatoria (P5: las 3)','Decisión del equipo (guía C)'],
 ['P53.x','1 casilla obligatoria + 1 "¿Algo más?"','Word: insistir 1 vez'],['P57.x','1 casilla obligatoria + 2 "¿Algo más?"','Word: insistir 2 veces'],
 ['P55–P56','Dependen solo de P26 = Sí, aunque P31B = Ninguno','Aprobado por Mateo 2026-12-18'],
 ['P31B','Solo muestra canales marcados en P31A (+ Ninguno)','Aprobado por Mateo 2026-12-18'],
 ['P2','Se autocompleta si P1 tiene una sola entidad','Aprobado por Mateo 2026-12-18'],
 ['P1','Sin "Otro"; códigos 55–58 propuestos (el Word no los trae)','Aprobado / guía C'],
 ['P36','Códigos 1–7 propuestos (el Word no los trae)','Guía C'],
 ['ACEPTA','Pregunta de control al inicio; No → estado rechazo','Aprobado por Mateo 2026-12-18'],
 ['LUGAR','Al inicio, misma lista de P1','Aprobado por Mateo 2026-12-18'],
 ['ENC','No es pregunta: sale del PIN del encuestador','Aprobado por Mateo 2026-12-18'],
 ['TEL','Antes de P62, 8 dígitos','Decisión del equipo (guía C)'],
 ['P54','El Word dice RU pero es abierta de 3 casillas','Errata del Word'],
 ['Erratas de texto','Tildes y puntos corregidos (lista en guía C §11.2)','Guía C'],
 ['Variables','P31 se divide en P31A y P31B; seguimientos como P53_1…P57_3','Programación']]
sheet(ws,['Dónde','Cómo queda en la web','Origen'],dif,[24,60,32])
wb.save(sys.argv[2])
