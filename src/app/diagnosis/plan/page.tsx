'use client';

import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import school from '../../../../public/evidence/school.json';
import catalog from '../../../../public/evidence/catalog.json';
import {reviewPlan} from '@/lib/plan-review';
import Decision from './Decision';
import {jobs} from '@/lib/dataset';
import Comparison from './Comparison';
import {comparePlans} from '@/lib/plan-comparison';
import styles from '../../majors/profile/profile.module.css';

const sources:Record<string,string[]>=school;
const demo='《水工建筑物》课程大纲\n学分 2　学时 32\n第二章 岩基上的重力坝（6 学时）\n重点：水利枢纽、水工建筑物的概念及特点';
const kinds=['全部','课程','课程名出现','先修或参考','章节','知识点候选','学时与学分'];
export default function Plan(){
  const [major,setMajor]=useState('');
  const [text,edit]=useState('');
  const [source,setSource]=useState('');
  const [previous,pin]=useState<{text:string;name:string}|null>(null);
  const [target,setTarget]=useState('');
  const [scenario,selectScenario]=useState('');
  const [job,setJob]=useState('');
  const [kind,filter]=useState('全部');
  const [limit,show]=useState(12);
  const [error,warn]=useState('');
  const [busy,loading]=useState(false);
  useEffect(()=>{
    const sp=new URLSearchParams(location.search);
    const key=sp.get('major');
    setMajor(catalog.find(r=>r.includes(key || ''))?.[1] || '');
    const incomingTarget=sp.get('target');
    if(incomingTarget) setTarget(incomingTarget.slice(0,500));
    const incomingJob=sp.get('job');
    if(incomingJob) setJob(incomingJob.slice(0,120));
  },[]);
  const schoolRow=sources[major];
  const baseline=useMemo(()=>Array.from(new Set((schoolRow?.[1]||'').replace(/等(课程)?$/,'').split(/、|，(?:以及)?/).map(c=>c.trim()).filter(Boolean))),[schoolRow]);
  const result=useMemo(()=>reviewPlan(text,baseline),[text,baseline]);
  const old=useMemo(()=>previous?reviewPlan(previous.text,baseline):null,[previous,baseline]);
  const analysis=useMemo(()=>comparePlans(result,old,target),[result,old,target]);
  const entries=[...result.mentions,...result.references,...result.items];
  const rows=entries.filter(r=>kind==='全部'||r.kind===kind);
  function update(value:string,name:string){
    edit(value);setSource(name);filter('全部');show(12);warn('');
  }
  async function read(file:File){
    if(file.size>5242880){warn('超过 5 MB，请拆分后再上传。');return;}
    loading(true);warn('');
    try{
      const form=new FormData();
      form.set('file',file);form.set('mode','plan-preview');
      const response=await fetch('/api/ingest',{method:'POST',body:form});
      const data=await response.json();
      if(!response.ok||!data.text)throw Error(data.error||'未提取到文字');
      update(data.text,file.name);
    }catch(e){warn('未替换当前内容。'+(e instanceof Error?e.message:'读取失败'));}
    finally{loading(false);}
  }
  function download(){
    const report={major,source,reference:schoolRow?.[0],baseline,scope:'课程名、章节及知识点文字线索，仅供人工复核。',...result,
      job,target,scenario,previous:previous?{name:previous.name,review:old}:null,analysis};
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=(major||'课程')+'-审查.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className={styles.profile}>
    <header><Link href="/diagnosis">← 培养诊断</Link>
      {major&&<Link href={'/majors/profile?major='+encodeURIComponent(major)}>查看{major}画像 →</Link>}
    </header>
    <h2>培养方案审查</h2>
    <p>上传文字版 PDF、DOCX、TXT、MD 或 CSV，单份不超过 5 MB、20 万字符。文件由应用服务提取文字，不写入知识库。也可以直接粘贴文本。</p>
    <div className="my-5 flex flex-wrap items-center gap-4">
      <input className="max-w-full" type="file" aria-label="上传培养方案" disabled={busy} accept=".pdf,.docx,.txt,.md,.csv" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value='';}}/>
      <button disabled={busy} onClick={()=>update(demo,'上海交大大纲摘录')}>试读水工建筑物大纲</button>
      {text&&<button disabled={busy} onClick={()=>update('','')}>清空当前原文</button>}
    </div>
    <div className="my-4 border-y border-slate-200 py-3">
      {previous?<header><span>旧版已保留 · {previous.name}（{previous.text.length} 字符）</span>
        <button disabled={busy} onClick={()=>pin(null)}>取消对比</button></header>:
        <button disabled={busy||!text.trim()} className="disabled:opacity-50" onClick={()=>pin({text,name:source})}>将当前原文设为旧版</button>}
      <small>{previous?'上传新版或直接修改下方原文即可比较。旧版只在本页保留。':'先加载旧版并设为对照，再上传新版。两版使用相同的专业和岗位要求。'}</small>
    </div>
    {source==='上海交大大纲摘录'&&<a href="https://naoce.sjtu.edu.cn/upload/file/20171109/1510190542188393.pdf" target="_blank" rel="noreferrer">上海交通大学 · 节选，排版已整理 ↗</a>}
    {busy&&<p>正在提取文字…</p>}
    {error&&<div role="alert" className="text-red-700">{error}</div>}
    <textarea aria-label="方案原文" value={text} disabled={busy} placeholder="粘贴课程列表或教学大纲。可在此校正提取的文字。" className="input w-full !h-40" onChange={e=>{
      if(e.target.value.length>200000){warn('超过 20 万字符，请分段粘贴。');return;}
      update(e.target.value,source&&source!=='粘贴文本' ? source.replace(/（已编辑）$/,'')+'（已编辑）':'粘贴文本');
    }}/>
    <header><small>{source}　{text.length} 字符</small>
      <select className="input !w-auto max-w-full" aria-label="对照专业" value={major} onChange={e=>{setMajor(e.target.value);filter('全部');show(12)}}>
        <option value="">仅解析，不作对照</option>
        {major&&!schoolRow&&<option value={major}>{major} · 暂无课程</option>}
        {Object.keys(sources).map(n=><option key={n}>{n}</option>)}
      </select>
    </header>
    <section>
      <header><h3>目标岗位要求</h3><small>可选 · 两版共用</small></header>
      <div className="my-3 flex flex-wrap items-center gap-3">
        <select className="input !w-auto max-w-full" aria-label="沙盘参照岗位" value={scenario} onChange={e=>selectScenario(e.target.value)}>
          <option value="">仅审查，或选择沙盘参照岗位</option>
          {jobs.map(j=><option key={j.title}>{j.title}</option>)}
        </select>
        {scenario&&<button onClick={()=>{
          const terms=jobs.find(j=>j.title===scenario)?.skills||[];
          setTarget(Array.from(new Set([...target.split(/[、，,；;\n]/).map(t=>t.trim()).filter(Boolean),...terms])).join('、'));
          if(!job)setJob('教学样本 · '+scenario);
        }}>追加样本技能</button>}
      </div>
      <input className="input my-2" aria-label="岗位和来源" placeholder="岗位名称和来源，例如企业招聘公告标题" value={job} onChange={e=>setJob(e.target.value)}/>
      <textarea className="input !h-20" aria-label="岗位关键词" value={target} maxLength={500} onChange={e=>setTarget(e.target.value)} placeholder="从岗位原文摘录能力关键词，用换行或顿号分隔，例如边界值分析、回归测试"/>
      <small>参照岗位用于模拟。追加的样本技能可编辑，请与实际招聘要求分开核实。</small>
    </section>
    {text.trim()&&<>
      <section><header><h3>课程名称核对</h3><button onClick={download}>导出审查记录 ↓</button></header>
        {schoolRow?<><p>在文档中找到 {result.mentions.length} / {baseline.length} 个同名课程。对照来源为 <a href={schoolRow[0]} target="_blank" rel="noreferrer">河北水利电力学院 · {major} ↗</a></p>
          {result.missing.length>0&&<details><summary>尚未找到同名文字 · {result.missing.length} 门</summary><p>{result.missing.join('、')}</p></details>}
          <p>按完整名称及分隔符匹配。另有 {result.references.length} 门仅在标有先修或参考的文字中出现，未计入上方数量。跨行引用仍需复核。请复核简称、换行与课程版本，不能据此判断缺课或能力达成。</p></>:<p>未选择有公开课程的专业，仅展示文本提取结果。</p>}
      </section>
      <Comparison analysis={analysis} oldName={previous?.name||''}/>
      <Decision key={JSON.stringify([major,scenario,target])} major={major} job={scenario} analysis={analysis}/>
      <header><h3>原文依据</h3><select aria-label="证据类型" className="input !w-auto" value={kind} onChange={e=>{filter(e.target.value);show(12)}}>{kinds.map(k=><option key={k}>{k}</option>)}</select></header>
      <p>按标题、重点和数值标记提取。位置对应提取文本，表格列顺序可能变化，学时不自动合计。</p>
      {result.limited&&<p>仅展示前 1,500 条提取结果，请分段核查。</p>}
      {!rows.length&&<p>未识别到相应标记，请检查原文排版或切换类型。</p>}
      {rows.slice(0,limit).map((r,i)=><details key={kind+r.at+r.value+i}><summary>{r.kind}　{r.value}　·　{r.at}</summary><p>{r.quote}</p></details>)}
      {limit<rows.length&&<button onClick={()=>show(limit+20)}>显示更多依据（剩余 {rows.length-limit} 条）</button>}
    </>}
  </div>;
}
