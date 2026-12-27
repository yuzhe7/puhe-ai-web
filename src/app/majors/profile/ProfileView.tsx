'use client';

import Link from 'next/link';
import {useEffect,useState} from 'react';
import type {Profile} from '@/lib/public-profile';
import links from '../../../../public/evidence/links.json';
import EvidenceGraph from './EvidenceGraph';
import styles from './profile.module.css';

function Source({href,children}:{href:string;children:React.ReactNode}){
  return <a href={href} target="_blank" rel="noreferrer">{children} ↗</a>;
}

export default function ProfileView({profile:p}:{profile:Profile}){
  useEffect(()=>{
    const jump=()=>{
      const el=document.getElementById(location.hash.slice(1));
      if(el instanceof HTMLDetailsElement){el.open=true;el.scrollIntoView({block:'center'});}
    };
    jump();window.addEventListener('hashchange',jump);
    return ()=>window.removeEventListener('hashchange',jump);
  },[]);
  const [active,choose]=useState(0);
  const [q,search]=useState('');
  const [count,show]=useState(8);
  const selected=p.paths[active];
  const records=p.records.filter(row=>row.join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  return <div className={styles.profile}>
    <header><Link href="/majors/library">← 全国专业目录</Link>
      <Source href={links[2]}>教育部 2026 · {p.code}</Source>
    </header>
    <h2>{p.name}</h2>
    <p>{p.courseOrigin==='本校课程摘录'
      ? '河北水利电力学院招生网列出 '+p.courses.length+' 门课程。'
      : '本校课程摘录未覆盖该专业；按教育部目录推算 '+p.courses.length+' 门演示课程（目录推算口径）。'}
      石家庄统招表中有 {p.units} 家单位的 {p.records.length} 条记录列出该代码。</p>
    <nav><a href="#courses">课程与技能</a><a href="#graph">公开数据图谱</a><a href="#jobs">招聘条件</a>
      <Link href={`/diagnosis/plan?major=${p.code}`}>审查培养方案</Link>
      <Link href="/majors/library">切换专业 →</Link></nav>
    <section id="courses">
      <header><h3>课程与技能关系</h3>{p.url && <Source href={p.url}>学校专业介绍</Source>}</header>
      {selected ? <>
        <p>选择能力查看课程依据。连线按课程名和人工规则推断，国际职业任务仅供对照，未计入诊断分数。</p>
        <div className={styles.map}>
          <div><small>{p.courseOrigin==='本校课程摘录'?'学校公开课程':'目录推算课程'}</small>{selected.hits.map(c=><strong key={c}>{c}</strong>)}</div>
          <span aria-hidden>→</span>
          <div><small>候选能力 · {p.paths.length} 项</small>{p.paths.map((path,i)=>
            <button key={path.skill} aria-pressed={i===active} onClick={()=>choose(i)}>{path.ability}</button>)}</div>
          <span aria-hidden>→</span>
          <div aria-live="polite"><small>ESCO 技能或知识</small>
            <Source href={'https://data.europa.eu/esco/skill/'+selected.skill}>{selected.label}</Source>
            <small>O*NET 职业 · {selected.soc}</small><strong>{selected.occupation}</strong></div>
        </div>
        <details key={selected.soc}><summary>查看职业任务原文（{selected.tasks.length}）</summary>
          <ol>{selected.tasks.map((t,i)=><li key={i}>{t}</li>)}</ol></details>
        <p><Source href={links[42]}>欧盟 ESCO 1.2.0</Source>　<Source href={links[41]}>O*NET® 31.1 · U.S. DOL / ETA 授权</Source>　按职业代码重组</p>
      </>:<p>{p.courses.length?'现有规则尚未建立技能关联，可展开核对课程。':'缺少本校课程依据，暂不推断课程与技能关系。'}</p>}
      {p.courses.length>0 && <details open={!selected}><summary>全部课程 · {p.courses.length} 门，其中 {p.unlinked.length} 门待核对技能</summary>
        <p>{p.courses.join('、')}</p>
        {p.unlinked.length>0 && <p>待核对：{p.unlinked.join('、')}。未建立关联不代表教学缺失。</p>}
      </details>}
    </section>
    <EvidenceGraph p={p}/>
    <section id="jobs">
      <header><h3>石家庄事业单位统招 · 2026</h3><Source href={links[32]}>招聘公告与原表</Source></header>
      <p>依据专业条件中独立出现的 {p.code} 检索，未纳入仅列大类或不限专业的记录。请结合学历、学位和其他要求判断报考资格。</p>
      {p.records.length>0 && <input className="input my-4" value={q} onChange={e=>{search(e.target.value);show(8)}} aria-label="筛选招聘条件" placeholder="筛选单位、岗位或条件"/>}
      {!records.length && <p>{q?'当前关键词没有匹配结果。':'未找到直接列出本专业代码的记录。'}</p>}
      {records.slice(0,count).map(([id,unit,post,degree,award,majors,other,num])=>
        <details key={id} id={'job-'+id}><summary>{unit} · {post}　{num} 人</summary>
          <small>原表第 {id} 行　{degree} / {award}</small>
          <p style={{whiteSpace:'pre-line'}}>{majors}</p><p>{other}</p>
        </details>)}
      {count<records.length && <button onClick={()=>show(count+8)}>展开更多（剩余 {records.length-count} 条）</button>}
    </section>
  </div>;
}
