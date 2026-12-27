"""Run with Python 3.11 and openpyxl. Read only the verified local archive."""
import csv, hashlib, html, io, json, re, sys, zipfile
from pathlib import Path
import xml.etree.ElementTree as ET
import openpyxl

root = Path(__file__).resolve().parents[1]
base = Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'谱合产教数据源'
out = root/'public'/'evidence'
out.mkdir(parents=True, exist_ok=True)
def read(name):
    with (base/name).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.reader(f))[1:]
sources = {int(r[0]):r for r in read('下载核验.csv') if int(r[3])}
def raw(i):
    r=sources[i]
    b=(base/r[2]).read_bytes()
    if hashlib.sha256(b).hexdigest()!=r[5]: raise ValueError(r[1])
    return b
def save(name,data):
    (out/(name+'.json')).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    print(name,len(data),flush=True)
majors=read('2026本科专业目录_883.csv')
assert len(set(c for c,n in majors))==len(majors)==883
codes={n:c for c,n in majors}
school={}
for i in [11,14,*range(52,87)]:
    name=sources[i][1].split(' · ')[-1].removesuffix('专业')
    assert name in codes,name
    text=html.unescape(re.sub('<[^>]+>','',raw(i).decode('utf8')))
    text=re.sub(r'\s+','',text)
    match=re.search(r'(?:主要课程|主干课程|核心课程|主要专业课程)[：:]([^。]{4,400})。',text)
    school[name]=[sources[i][-1],re.split(r'就业方向[：:]',match[1])[0].removesuffix('等课程') if match else '']
save('school',school)
save('catalog',majors)
book=openpyxl.load_workbook(io.BytesIO(raw(46)),read_only=True,data_only=True)
jobs=[]
for num,r in enumerate(book.active.iter_rows(min_row=4,values_only=True),4):
    if r[1] and r[4] and r[7] and isinstance(r[10],int):
        jobs.append([str(num),*[str(r[k] or '').strip() for k in (1,4,5,6,7,8,10)]])
save('jobs',jobs)
with zipfile.ZipFile(io.BytesIO(raw(50))) as z:
    def rows(file):
        data=z.read('db_31_1_excel/'+file+'.xlsx')
        return openpyxl.load_workbook(io.BytesIO(data),read_only=True,data_only=True).active.iter_rows(min_row=2,values_only=True)
    occ={c:[c,n,[]] for c,n,*_ in rows('Occupation Data')}
    for c,title,tid,task,*_ in rows('Task Statements'):
        assert isinstance(task,str) and task.strip()
        occ[c][2].append(task)
    save('onet',list(occ.values()))
save('links',{i:sources[i][-1] for i in (2,32,40,41,42)})
skills={}
with zipfile.ZipFile(io.BytesIO(raw(87))) as z:
    with z.open('esco-v1.2.0.rdf') as data:
        for _,node in ET.iterparse(data):
            uri=node.get('{http://www.w3.org/1999/02/22-rdf-syntax-ns#}about','')
            if uri.startswith('http://data.europa.eu/esco/skill/') and len(uri.split('/')[-1])==36:
                for child in node:
                    if child.tag.endswith('}prefLabel') and child.get('{http://www.w3.org/XML/1998/namespace}lang')=='en' and child.text:
                        skills[uri.split('/')[-1]]=child.text
            if not node.tag.endswith('}prefLabel'): node.clear()
assert len(skills)>10000
save('esco',sorted(skills.items(),key=lambda x:x[1]))


