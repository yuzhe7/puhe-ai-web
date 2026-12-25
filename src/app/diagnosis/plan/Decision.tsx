import {useState} from 'react';
import {moduleCandidates,MODULE_HOURS} from '@/lib/simulator';
import {majors} from '@/lib/dataset';
import type {comparePlans} from '@/lib/plan-comparison';
import {transferKey,type Transfer} from '@/lib/review-transfer';

type Props={major:string;job:string;analysis:ReturnType<typeof comparePlans>};
export default function Decision({major,job,analysis}:Props){
  const [selected,set]=useState<string[]>([]);
  const [budget,adjust]=useState(48);
  const [error,warn]=useState('');
  if(!major||!job)return null;
  if(!majors.some(m=>m.name===major))return <p>当前专业没有沙盘样本，可继续核对和导出审查记录。</p>;
  const available=moduleCandidates(major,job).filter(m=>m.inJob);
  const choices=available.map(m=>{
    const i=analysis.now.hits.findIndex(h=>h.skill===m.name);
    const hit=analysis.now.hits[i];
    const old=analysis.before?.hits[i]?.evidence[0];
    const current=hit?.evidence[0]||hit?.flagged[0]||hit?.names[0];
    const lost=!!old&&!hit?.evidence.length;
    return {name:m.name,status:lost?'旧版有线索，当前待核对':hit?.status||'未列入核对清单',
      location:current?'当前 '+current.at:old?'旧版 '+old.at:'',
      rank:lost?0:!hit?3:hit.evidence.length?2:1};
  }).sort((a,b)=>a.rank-b.rank);
  const modules=choices.filter(m=>selected.includes(m.name)).map(({name,status,location})=>({name,status,location}));
  const hours=modules.length*MODULE_HOURS;
  function launch(){
    const tab=window.open('about:blank','_blank');
    if(!tab){warn('浏览器拦截了新标签页，请允许此站点打开新标签页。');return;}
    try{
      const transfer:Transfer={major,job,budget,modules};
      tab.sessionStorage.setItem(transferKey,JSON.stringify(transfer));
      tab.opener=null;
      tab.location.replace('/simulate?'+new URLSearchParams({major,job,review:'1'}));
      warn('');
    }catch{tab.close();warn('浏览器无法保存临时推演参数，请检查站点存储权限。');}
  }
  return <section>
    <header><h3>选择改革模块</h3><label>新增预算　
      <select className="input !w-auto" value={budget} onChange={e=>adjust(Number(e.target.value))}>
        {[16,32,48,64,80,96].map(n=><option key={n} value={n}>{n} 学时</option>)}
      </select></label></header>
    <p>{major} · {job}。仅列出该样本岗位在沙盘中可选的模块，优先显示旧版有线索而当前未命中的项目。</p>
    {choices.map(m=><label key={m.name} className="flex cursor-pointer flex-wrap items-center gap-3 border-b border-slate-200 py-3">
      <input type="checkbox" checked={selected.includes(m.name)} onChange={e=>set(e.target.checked?[...selected,m.name]:selected.filter(n=>n!==m.name))}/>
      <b>{m.name}</b><span>{m.status}　{m.location}</span>
    </label>)}
    {!choices.length&&<p>暂无可用模块。</p>}
    <p>已选 {modules.length} 项 · {hours} / {budget} 学时。每项 {MODULE_HOURS} 学时，按沙盘样本课程推演。仅传递选择、核对状态与位置，原文保留在本页。</p>
    {hours>budget&&<p role="alert">超出预算 {hours-budget} 学时，请减少模块或调整预算。</p>}
    <button className="disabled:opacity-40" disabled={!hours||hours>budget} onClick={launch}>在新标签页推演所选模块 →</button>
    {error&&<p role="alert">{error}</p>}
  </section>;
}
