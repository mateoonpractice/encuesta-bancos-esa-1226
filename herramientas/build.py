import re, json, sys
P=json.load(open(sys.argv[1]))
docC=open(sys.argv[2]).read()

def clean_title(s):
    s=s.split(' — ')[0]
    s=re.sub(r'\*\[.*?\]\*','',s)
    return re.sub(r'\*\*','',s).strip()

def clean_opt(s):
    flags={}
    if re.search(r'excluyente',s): flags['exclusiva']=True
    if 'NO LEER' in s: flags['no_leer']=True
    s=re.sub(r'\*\(.*?\)\*','',s); s=re.sub(r'\[DECISIÓN.*?\]','',s)
    return s.strip(), flags

# P1 list (two-column table)
seg=docC[docC.index('| Cód | Opción | Cód | Opción |'):docC.index('\\* Sin código en el Word')]
P1={}
for line in seg.splitlines()[2:]:
    c=[x.strip() for x in line.strip('|').split('|')]
    if len(c)<4: continue
    for i in (0,2):
        k=c[i].rstrip('*')
        if k.isdigit(): P1[int(k)]=c[i+1]
ENTIDADES=[{'codigo':str(k),'etiqueta':P1[k]} for k in sorted(P1)]

def has(p,*v): return {'p':p,'op':'en','valores':[str(x) for x in v]}
def nothas(p,*v): return {'p':p,'op':'no_en','valores':[str(x) for x in v]}
def ge(p,v): return {'p':p,'op':'mayor_igual','valor':v}
def le(p,v): return {'p':p,'op':'menor_igual','valor':v}
def AND(*r): return {'todas':list(r)}

TEXTO_ABRE={}  # (q,cod)->prompt
cond={'P32':{5:'¿Qué gestiones no ha podido realizar?',7:'¿Qué inconvenientes se le han presentado? ¿Y en qué canal?'},
 'P40':{10:'¿Qué operaciones quisiera realizar?'},
 'P42':{7:'¿Qué fallas se le han presentado?',8:'¿Qué funciones quisiera tener disponibles?',9:'¿Qué operaciones quisiera poder realizar?'},
 'P44':{7:'¿Qué fallas se le han presentado?',8:'¿Qué funciones quisiera tener disponibles?',9:'¿Qué operaciones quisiera poder realizar?'},
 'P46':{6:'¿Qué gestión no resolvieron?'},'P48':{6:'¿Qué gestión no resolvieron?'},
 'P50':{9:'¿Qué funciones quisiera tener disponibles?'}}

def opts(q, src=None):
    rows=P[src or q]['rows']; out=[]
    for i,r in enumerate(rows):
        lab=r.get('Opción') or r.get('Emoción') or r.get('Canal')
        lab,fl=clean_opt(lab)
        o={'codigo':r['cod'],'etiqueta':lab,**fl}
        if lab.startswith('Otro (especificar)'): o['abre_texto']='Especifique'; o['etiqueta']='Otro (especificar)'
        if q in cond and int(r['cod']) in cond[q]: o['abre_texto']=cond[q][int(r['cod'])]
        out.append(o)
    return out

Q=[]
def add(codigo, seccion, tipo, titulo=None, **kw):
    q={'codigo':codigo,'seccion':seccion,'tipo':tipo,'titulo':titulo or clean_title(P[codigo]['raw_title']),'obligatoria':True}
    q.update(kw); Q.append(q)

CSAT={'min':1,'max':10,'etiqueta_min':'Nada satisfecho','etiqueta_max':'Muy satisfecho'}
NPS={'min':0,'max':10,'etiqueta_min':'No lo recomendaría','etiqueta_max':'Lo recomendaría totalmente'}
def ab(n,req): return {'casillas':n,'casillas_obligatorias':req}

INTRO=('Muy buenos días/tardes. En SISTEMA FEDECRÉDITO nos interesa conocer la opinión de nuestros socios y clientes, ya que sus comentarios nos ayudan a mejorar continuamente nuestros productos y servicios, así como la experiencia que les brindamos.\n\n'
 'Por ello, agradeceríamos que nos brindara aproximadamente 15 minutos de su tiempo para participar en una breve entrevista, en la que le realizaremos algunas preguntas sobre su experiencia con nosotros.')

add('LUGAR','Control de campo','unica','Lugar en el que se está encuestando',instruccion='Seleccione el lugar (no se pregunta). Se recuerda durante el día.',opciones_de_lista='ENTIDADES',buscador=True)
add('ACEPTA','Introducción','unica','¿La persona acepta la entrevista?',texto_previo=INTRO,
    instruccion='Encuestador: si la persona acepta ser entrevistada, continúe. Si rechaza la entrevista, agradezca amablemente y termine.',
    opciones=[{'codigo':'1','etiqueta':'Sí, acepta'},{'codigo':'2','etiqueta':'No acepta'}],terminar_si=has('ACEPTA',2),estado_si_termina='rechazo')
add('P1','Situación actual','multiple',opciones_de_lista='ENTIDADES',buscador=True,instruccion='Mostrar todas las opciones.')
add('P2','Situación actual','unica',opciones_desde={'pregunta':'P1','modo':'marcadas'},autocompletar_si_una=True)
add('P3','Situación actual','multiple',opciones=opts('P3'))
add('P4','Salud de marca','abierta',**ab(3,1))
add('P5','Salud de marca','abierta',**ab(3,3))
add('P6','Salud de marca','unica',opciones=opts('P6'))
s=nothas('P3',1)
add('P7','Productos de Ahorro','abierta',mostrar_si=s,**ab(3,1))
add('P8','Productos de Ahorro','multiple',mostrar_si=s,opciones=opts('P8'))
add('P9','Productos de Ahorro','multiple',mostrar_si=AND(s,has('P8',6)),opciones=opts('P9'))
s=nothas('P3',2)
add('P10','Productos de Crédito','unica',mostrar_si=s,opciones=opts('P10'))
add('P11','Productos de Crédito','unica',mostrar_si=s,opciones=opts('P11'))
add('P12','Productos de Crédito','multiple',mostrar_si=AND(s,has('P11',1)),opciones=opts('P12'))
s=nothas('P3',3)
add('P13','Tarjeta de Débito','unica',mostrar_si=s,opciones=opts('P13'))
add('P14','Tarjeta de Débito','multiple',mostrar_si=AND(s,has('P13',1)),opciones=opts('P14'))
add('P15','Tarjeta de Débito','multiple',mostrar_si=AND(s,has('P13',2)),opciones=opts('P15'))
s=nothas('P3',4)
add('P16','Tarjeta de Crédito','unica',mostrar_si=s,opciones=opts('P16'))
add('P17','Tarjeta de Crédito','multiple',mostrar_si=AND(s,has('P16',1)),opciones=opts('P17'))
add('P18','Tarjeta de Crédito','multiple',mostrar_si=AND(s,has('P16',2)),opciones=opts('P18'))
s=has('P3',6)
add('P19','Remesas Familiares','unica',mostrar_si=s,opciones=opts('P19'))
add('P20','Remesas Familiares','multiple',mostrar_si=s,opciones=opts('P20'))
add('P21','Remesas Familiares','multiple',mostrar_si=AND(s,has('P20',2)),opciones=opts('P21'))
for c in ('P22','P23','P24'):
    kw={'opciones':opts(c),'mostrar_si':AND(s,has('P20',1))}
    if c=='P23': kw['ocultar_marcadas_en']={'pregunta':'P22','excepto':['8','9']}
    add(c,'Remesas Familiares','multiple',**kw)
add('P25','Póliza de Seguros','unica',opciones=opts('P25'),instruccion='Aunque responda «No», continúe a P26. Es posible que tenga un seguro asociado a un crédito sin identificar a la aseguradora.')
add('P26','Póliza de Seguros','unica',opciones=opts('P26'))
add('P27','Póliza de Seguros','escala',mostrar_si=has('P26',1),escala=NPS)
add('P28','Póliza de Seguros','multiple',mostrar_si=has('P26',1),opciones=opts('P28'))
add('P29','Póliza de Seguros','multiple',mostrar_si=has('P26',2),opciones=opts('P29'))
add('P30','Póliza de Seguros','multiple',mostrar_si=has('P26',2),opciones=opts('P30'))
can=opts('P31'); can[-1]['exclusiva']=True
add('P31A','Uso de canales','multiple','De los siguientes canales de atención, ¿cuáles conoce?',opciones=can)
add('P31B','Uso de canales','multiple','De los siguientes canales de atención, ¿cuáles ha utilizado en los últimos 45 días?',
    opciones=can,opciones_desde={'pregunta':'P31A','modo':'marcadas','siempre':['10']})
add('P32','Uso de canales','multiple',opciones=opts('P32'))
add('P33','Uso de canales','multiple',opciones=opts('P33'))
bloques=[(1,'Experiencia en agencias',['P34','P35','P36']),(2,'Experiencia con el Call Center',['P37','P38']),
 (3,'Experiencia en cajeros automáticos FEDE RED 365',['P39','P40']),(4,'Experiencia en FEDE MÓVIL',['P41','P42']),
 (5,'Experiencia en FEDE BANKING',['P43','P44']),(6,'Experiencia en los FEDE PUNTO VECINO',['P45','P46']),
 (7,'Experiencia en FEDESERVI',['P47','P48']),(8,'Experiencia en los Kioscos Financieros',['P49','P50'])]
for k,sec,qs in bloques:
    s=has('P31B',k)
    add(qs[0],sec,'escala',mostrar_si=s,escala=CSAT)
    for c in qs[1:]: add(c,sec,'multiple',mostrar_si=s,opciones=opts(c,'P46' if c=='P48' else None))
s=has('P31B',9); sec='Experiencia con Fede'
add('P51',sec,'escala',mostrar_si=s,escala=CSAT)
add('P52',sec,'multiple',mostrar_si=s,opciones=opts('P52'))
add('P53',sec,'escala',mostrar_si=s,escala=NPS)
ins1='Encuestador, insistir 1 vez más: «¿Algo más?»'
add('P53_1',sec,'abierta','¿Por qué no lo recomendaría?',mostrar_si=AND(s,le('P53',6)),instruccion=ins1,**ab(2,1))
add('P53_2',sec,'abierta','¿Qué tendría que mejorar para que usted le brinde una nota de 9 o 10 y esté totalmente dispuesto a recomendarlo?',mostrar_si=AND(s,ge('P53',7),le('P53',8)),instruccion=ins1,**ab(2,1))
add('P53_3',sec,'abierta','¿Por qué está totalmente dispuesto a recomendarlo?',mostrar_si=AND(s,ge('P53',9)),instruccion=ins1,**ab(2,1))
add('P54',sec,'abierta',mostrar_si=s,**ab(3,1))
sec='Experiencia con SEGUROS FEDECRÉDITO'
add('P55',sec,'escala',mostrar_si=has('P26',1),escala=CSAT)
add('P56',sec,'abierta','¿Cuál es la principal razón por la que otorgó esa calificación ({P55}) a la atención recibida en SEGUROS FEDECRÉDITO?',mostrar_si=has('P26',1),piping={'{P55}':'valor'},**ab(3,1))
sec='NPS Institucional'
add('P57',sec,'escala',escala=NPS)
ins2='Encuestador, insistir 2 veces más: «¿Algo más? ¿Algo más?»'
add('P57_1',sec,'abierta','¿Por qué no recomendaría al SISTEMA FEDECRÉDITO?',mostrar_si=le('P57',6),instruccion=ins2,**ab(3,1))
add('P57_2',sec,'abierta','¿Qué tendría que hacer el SISTEMA FEDECRÉDITO para que usted le brinde una nota de 9 o 10 y esté totalmente dispuesto a recomendarlos?',mostrar_si=AND(ge('P57',7),le('P57',8)),instruccion=ins2,**ab(3,1))
add('P57_3',sec,'abierta','¿Por qué está totalmente dispuesto a recomendar al SISTEMA FEDECRÉDITO?',mostrar_si=ge('P57',9),instruccion=ins2,**ab(3,1))
add('P58','Customer Experience: CES institucional','escala',escala={'min':1,'max':5,'etiquetas':['Muy difícil','Difícil','Ni fácil ni difícil','Fácil','Muy fácil']})
add('P59','Customer Experience: CES institucional','abierta','¿Cuál es la principal razón por la que considera que realizar sus gestiones {P58}?',
    piping={'{P58}':{'1':'fue difícil','2':'fue difícil','3':'no fue ni fácil ni difícil','4':'fue fácil','5':'fue fácil'}},**ab(3,1))
add('P60','Customer Experience: Lealtad institucional','escala',escala={'min':1,'max':5,'etiquetas':['Nada probable','Poco probable','Indeciso','Probable','Muy probable']})
add('P61','Recomendaciones','abierta',**ab(3,1))
add('TEL','Demográficos','telefono','Número de teléfono del encuestado',
    validacion={'regex':'^\\d{4}-?\\d{4}$','mensaje':'Ingrese un número de teléfono de 8 dígitos (solo números)','normalizar':'quitar_guion'},obligatoria=False,retirada=True)
add('P62','Demográficos','texto','Nombre completo',obligatoria=False,retirada=True)
add('P63','Demográficos','unica',texto_previo='Para finalizar, nos gustaría conocer algunos datos generales.',opciones=opts('P63'))
add('P64','Demográficos','unica',opciones=opts('P64'))
add('P65','Demográficos','unica',opciones=opts('P65'))
add('P66','Demográficos','unica','Género del encuestado',instruccion='Registre género por vista. No preguntar.',opciones=opts('P66'))
ENCUESTADORES=['Saul Alexander Rios','Johana Vanessa Montalvo Sarmiento','Jessica Yamileth Osorio Pérez','Elba Noemy González Cruz',
 'Susana Perez Campos','Ana Blanca Guadalupe Ortiz Rivera','Lorena Guadalupe Salamanca Martinez','Diego Alejandro Perez Cea',
 'Dayra Marisol Calderón Ibáñez','Abel Alfonso Miranda Flores']
add('ENC','Control de campo','unica','Encuestador',instruccion='Seleccione su nombre (no se pregunta). Se recuerda en este equipo.',
    opciones=[{'codigo':str(i),'etiqueta':n} for i,n in enumerate(ENCUESTADORES,1)]+[{'codigo':'11','etiqueta':'Otros','abre_texto':'Escriba el nombre del encuestador'}],ocultar_codigos=True,recordar=True,mostrar_al_terminar=True)

for i,q in enumerate(Q,1): q['orden']=i
doc={'estudio':'Customer Experience SISTEMA FEDECRÉDITO 2026','version':'2026-12-22.1','zona_horaria':'America/El_Salvador',
     'cierre':'¡Muchas gracias por su colaboración, que tenga un feliz día!','listas':{'ENTIDADES':ENTIDADES},'preguntas':Q}
json.dump(doc,open(sys.argv[3],'w'),ensure_ascii=False,indent=1)
print(len(Q),'preguntas')
