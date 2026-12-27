import type {Evidence} from '@/lib/plan-review';
import type {comparePlans} from '@/lib/plan-comparison';

function Quote({item}:{item:Evidence}){
  return <div className="my-2 border-l-2 border-teal-700 pl-3">
    <b>{item.course && item.kind!=='课程'?item.course+' / ':''}{item.value}</b>　{item.at}
    <p>{item.quote}</p>
  </div>;
}
export default function Comparison({analysis,oldName}:{analysis:ReturnType<typeof comparePlans>;oldName:string}){
  const {goals,now,before,changes,suggestions}=analysis;
  const grouped=new Map<string,Evidence[]>();
  for(const item of now.topics){
    const key=item.course||'待确认课程';
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key)!.push(item);
  }
  return <>
    {before&&<section>
      <h3>两版方案变化</h3>
      <p>旧版 · {oldName}　→　新版 · 当前原文。按名称和课程归属去重。改名也会显示为一增一减，学时标记不累加。</p>
      {changes.map(g=><details key={g.label}>
        <summary>{g.label}　新增 {g.added.length}　不再出现 {g.removed.length}</summary>
        {g.added.length>0&&<b>新版出现</b>}{g.added.map((e,i)=><Quote key={'a'+i} item={e}/>)}
        {g.removed.length>0&&<b>旧版出现</b>}{g.removed.map((e,i)=><Quote key={'b'+i} item={e}/>)}
        {!g.added.length&&!g.removed.length&&<p>未发现差异，亦可能两版都没有可识别的数据。</p>}
      </details>)}
    </section>}
    <section>
      <h3>课程与知识点</h3>
      <p>按最近的单门课程标题归组，跨章节与跨页内容需核对。多门课程并列时，后续知识点保留待确认状态。</p>
      {!grouped.size&&<p>未找到章节或重点标记，可在原文中按“课程：软件测试”“知识点：边界值分析”分行整理。</p>}
      {[...grouped].map(([k,items])=><details key={k}><summary>{k}　{items.length} 条</summary>
        {items.map((item,i)=><Quote key={i} item={item}/>)}</details>)}
    </section>
    {goals.length>0&&<section>
      <h3>岗位关键词核对</h3>
      <p>{before&&'旧版 '+before.count+' / '+goals.length+'　→　'}当前 {now.count} / {goals.length} 项在章节或知识点中命中</p>
      <p>按输入词去重，匹配技能名及词表别名。仅有课名或命中常见否定表达时不计入。需人工复核语境和教学深度。</p>
      {now.hits.map((h,i)=>{
        const old=before?.hits[i];
        return <details key={h.goal}><summary>{h.goal}　{old&&old.status+' → '}{h.status}</summary>
          {old&&<><b>旧版</b>{[...old.evidence,...old.flagged,...old.names].map((item,j)=><Quote key={j} item={item}/>)}</>}
          <b>当前</b>{h.matchedTerms.length>0&&<p>命中词 · {h.matchedTerms.join('、')}</p>}
          {[...h.evidence,...h.flagged,...h.names].map((item,j)=><Quote key={j} item={item}/>)}
          {!h.evidence.length&&!h.flagged.length&&!h.names.length&&<p>未命中，建议核查同义词或补充教学大纲。</p>}
        </details>;
      })}
    </section>}
    {suggestions.length>0&&<section><h3>修订建议</h3><ol>{suggestions.map((s,i)=><li key={i}>{s}</li>)}</ol></section>}
  </>;
}
