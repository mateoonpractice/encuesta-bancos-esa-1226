import re, json, sys
t=open(sys.argv[1]).read()
s6=t[t.index('## 6. Cuestionario completo'):t.index('## 7. Preguntas de control')]
blocks=re.split(r'\n(?=\*\*P\d+\.\*\*)', s6)
out={}
for b in blocks[1:]:
    m=re.match(r'\*\*(P\d+)\.\*\* (.*)', b)
    code=m.group(1); title=m.group(2)
    rows=[]
    hdr=None
    for line in b.splitlines():
        if line.startswith('| Cód'):
            hdr=[x.strip() for x in line.strip('|').split('|')]; continue
        if hdr and line.startswith('|') and not line.startswith('|---'):
            c=[x.strip() for x in line.strip('|').split('|')]
            k=c[0].rstrip('*')
            if k.isdigit(): rows.append(dict(zip(['cod']+hdr[1:],[k]+c[1:])))
    out[code]={'raw_title':title,'rows':rows}
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
for k,v in out.items(): print(k,len(v['rows']),v['raw_title'][:90])
