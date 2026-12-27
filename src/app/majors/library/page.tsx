'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

type Entry = { id:string; title:string; body:string; url?:string; tasks?:string[]; code?:string };
const tabs = ['全国专业','本校课程','统招岗位','美国职业','欧盟技能'];
const notes = [
  '教育部本科专业目录全量 883 种，全部可查看专业画像、检索关联统招岗位并进入诊断/沙盘/路径；62 个精选样本为人工校验课程，其余按目录推算口径呈现。',
  '河北水利电力学院招生网公开的课程摘录。各届学时与必修要求以培养方案为准。',
  '石家庄市 2026 年事业单位统招。专业关联仅检索明确列出的代码，不涵盖大类及不限专业岗位。资格以公告原表为准。',
  'O*NET® 31.1 · U.S. Department of Labor, ETA。职业和任务按职业代码重组，使用英文检索，仅作国际参照。',
  'European Commission · ESCO v1.2.0。提取英文技能名称，仅作国际参照。'
];
const files=['catalog','catalog','jobs','onet','esco'];
const size=15;
export default function Library(){
  const [tab,setTab]=useState(0);
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState<Entry[]|null>(null);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [links,setLinks]=useState<Record<string,string>>({});
  const [samples,setSamples]=useState<string[]>([]);
  const [selected,setSelected]=useState('');
  useEffect(()=>{
    setQuery(new URLSearchParams(location.search).get('q') || '');
    fetch('/api/majors').then(r=>r.json()).then(d=>setSamples(d.rows.map((m:{name:string})=>m.name))).catch(()=>setSamples([]));
  },[retry]);
  useEffect(()=>{
    const ctrl=new AbortController();
    async function load(name:string){
      const r=await fetch('/evidence/'+name+'.json',{signal:ctrl.signal});
      if(!r.ok) throw Error();
      return r.json();
    }
    setRows(null);
    setError(false);
    Promise.all([load(files[tab]),load('links'),tab<2?load('school'):{} as Record<string,string[]>]).then(([data,urls,school])=>{
      if(ctrl.signal.aborted) return;
      setLinks(urls);
      if(tab<2){
        setRows(data.filter(([,n]:string[])=>!tab || school[n]).map(([id,title]:string[])=>({
          id,title,code:id,url:school[title]?.[0],body:school[title]?.[1] || ''
        })));
      }else if(tab===2){
        setRows(data.map(([id,unit,post,degree,award,majors,other,num]:string[])=>({
          id:'原表第 '+id+' 行',title:unit+' · '+post+'（'+num+' 人）',code:majors,
          body:[degree+' / '+award,majors,other].filter(Boolean).join('\n')
        })));
      }else{
        setRows(data.map(([id,title,tasks]:[string,string,string[]?])=>({
          id,title,tasks,body:tasks?.join('\n') || '',url:tab===4?'https://data.europa.eu/esco/skill/'+id:undefined
        })));
      }
    }).catch(()=>{if(!ctrl.signal.aborted)setError(true);});
    return ()=>ctrl.abort();
  },[tab,retry]);
  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return rows?.filter(r=>selected
      ? r.code?.match(/\d{6,7}[TK]*/g)?.includes(selected)
      : !q || [r.id,r.title,r.body].some(v=>v.toLowerCase().includes(q))) || [];
  },[query,rows,selected]);
  function change(i:number,code=''){
    if(i!==tab)setRows(null);
    setTab(i);setQuery(code);setSelected(code);setPage(0);
  }
  function turn(n:number){
    setPage(n);
    document.getElementById('library-search')?.scrollIntoView({block:'center'});
  }
  return <main className="mx-auto max-w-6xl px-1 pb-12 text-ink-900 sm:px-5">
    <Link href="/majors" className="text-sm text-ink-500">← 专业分析样本</Link>
    <h2 className="my-5 text-2xl font-bold">公开数据检索</h2>
    <nav className="flex flex-wrap gap-x-6 border-b border-ink-200">
      {tabs.map((name,i)=><button key={name} aria-pressed={tab===i} onClick={()=>change(i)}
        className={'border-b-2 py-3 text-sm '+(tab===i?'border-blue-700 font-bold text-blue-800':'border-transparent text-ink-500')}>{name}</button>)}
    </nav>
    <p className="my-4 text-sm leading-7 text-ink-500">{notes[tab]}{' '}
      <a className="text-blue-800 underline" target="_blank" rel="noreferrer" href={links[[2,2,32,40,42][tab]]}>数据来源 ↗</a>
      {tab===3 && <a href={links[41]} className="ml-3 underline">授权与署名</a>}
    </p>
    <div className="flex items-center gap-3">
      <input className="input min-w-0 flex-1" id="library-search" aria-label="检索公开数据" value={query}
        placeholder={['专业名称、代码或本校课程','专业名称或课程','单位、岗位、专业或代码','English occupation or task','English skill'][tab]}
        onChange={e=>{setQuery(e.target.value);setSelected('');setPage(0);}}/>
      {query && <button onClick={()=>change(tab)}>清除</button>}
      {rows && <span className="text-sm text-ink-500">{filtered.length} / {rows.length}</span>}
    </div>
    {selected && <p className="mt-3 text-sm">仅显示明确列出 {selected} 的岗位</p>}
    <div aria-live="polite" className="mt-5 divide-y divide-ink-200 border-y border-ink-200">
      {error?<button className="py-6" onClick={()=>setRetry(retry+1)}>加载失败，点击重试</button>:!rows?<p className="py-6">正在读取资料…</p>:!filtered.length?<p className="py-6">未找到符合条件的记录，请调整关键词。</p>:null}
      {filtered.slice(page*size,page*size+size).map(r=><article key={tab+'-'+r.id} className="py-5 text-sm leading-7">
        <div className="flex flex-wrap items-baseline gap-x-5">
          <span className="break-all font-mono text-xs text-ink-500">{r.id}</span>
          <h3 className="text-base font-semibold">{r.title}</h3>
          {r.url && <a className="text-blue-800" target="_blank" rel="noreferrer" href={r.url}>{tab===4?'ESCO':'学校介绍'} ↗</a>}
          {tab<2 && <Link className="font-semibold text-teal-800" href={`/majors/profile?major=${r.id}`}>专业画像 →</Link>}
          {tab<2 && <button className="text-blue-800" onClick={()=>change(2,r.id)}>查统招岗位 →</button>}
          {tab<2 && samples.includes(r.title) && <Link className="text-blue-800" href={'/majors?q='+encodeURIComponent(r.title)}>分析样本 →</Link>}
        </div>
        {r.tasks ? r.tasks.length>0 && <details><summary className="cursor-pointer">职业任务（{r.tasks.length}）</summary><ul className="ml-6 list-disc">{r.tasks.map((t,i)=><li key={i}>{t}</li>)}</ul></details>
          : r.body && <p className="mt-2 whitespace-pre-line break-words text-ink-600">{tab<2?'本校课程摘录　':''}{r.body}</p>}
      </article>)}
    </div>
    {filtered.length>size && <div className="mt-6 flex justify-center gap-6 text-sm">
      <button disabled={!page} className="disabled:opacity-40" onClick={()=>turn(page-1)}>上一页</button>
      {page+1} / {Math.ceil(filtered.length/size)}
      <button disabled={(page+1)*size>=filtered.length} className="disabled:opacity-40" onClick={()=>turn(page+1)}>下一页</button>
    </div>}
  </main>;
}

