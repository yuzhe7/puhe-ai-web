import {skills} from './dataset';
import type {Evidence,reviewPlan} from './plan-review';

type Review=ReturnType<typeof reviewPlan>;
const unique=(values:string[])=>Array.from(new Set(values));
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().trim();
const terms=skills.map(s=>({name:s.name,words:unique([s.name,...s.aliases].map(normalize).filter(Boolean))}));
export function skillFor(goal:string){
  return terms.find(t=>normalize(t.name)===goal) || terms.find(t=>t.words.includes(goal));
}
function matches(value:string,term:string){
  const v=normalize(value);
  let at=v.indexOf(term);
  while(at>=0){
    const left=/[a-z0-9]/.test(term[0]) && /[a-z0-9]/.test(v.charAt(at-1));
    const right=/[a-z0-9]/.test(term.slice(-1)) && /[a-z0-9+#]/.test(v.charAt(at+term.length));
    if(!left&&!right)return true;
    at=v.indexOf(term,at+1);
  }
  return false;
}
export function comparePlans(current:Review,previous:Review|null,input:string){
  const goals=unique(input.split(/[\n，,、；;]/).map(normalize).filter(Boolean));
  function collect(r:Review){
    const topics=r.items.filter(i=>i.kind==='章节'||i.kind==='知识点候选');
    const courses=r.items.filter(i=>i.kind==='课程');
    const hits=goals.map(goal=>{
      const skill=skillFor(goal);
      const words=skill?.words || [goal];
      const match=(i:Evidence)=>words.some(word=>matches(i.value,word));
      const related=topics.filter(match);
      const flagged=related.filter(i=>/不涉及|不包括|未覆盖|未开设|不要求|不讲授|无需|暂不|不含|不考核|取消|删除|不再/.test(i.value));
      const evidence=related.filter(i=>!flagged.includes(i));
      const names=courses.filter(match);
      const matchedTerms=words.filter(w=>related.some(e=>matches(e.value,w)));
      return {goal,skill:skill?.name,matchedTerms,flagged,evidence,names,status:evidence.length?'有教学内容线索':flagged.length?'否定表述待复核':names.length?'仅课程名命中':'待核对'};
    });
    return {topics,courses,hits,count:hits.filter(h=>h.evidence.length).length};
  }
  const now=collect(current);
  const before=previous&&collect(previous);
  const describe=(item:Evidence)=>item.course&&item.kind!=='课程'?item.course+' / '+item.value:item.value;
  function diff(label:string,kind:string){
    const group=(r:Review)=>new Map(r.items.filter(e=>e.kind===kind).map(e=>[describe(e),e]));
    const a=group(previous!);
    const b=group(current);
    return {label,added:[...b].filter(([n])=>!a.has(n)).map(([,e])=>e),removed:[...a].filter(([n])=>!b.has(n)).map(([,e])=>e)};
  }
  const changes=previous?[diff('课程','课程'),diff('章节','章节'),diff('知识点候选','知识点候选'),diff('学时与学分标记','学时与学分')]:[];
  const suggestions:string[]=[];
  if(current.limited||previous?.limited)suggestions.push('提取已达上限，请拆分文档后再判断变化。');
  if(changes[0]?.removed.length)suggestions.push('核实旧版课程是否改名或并入其他课程，优先检查'+changes[0].removed.slice(0,3).map(i=>i.value).join('、')+'。');
  const loose=now.topics.filter(i=>!i.course).length;
  if(loose)suggestions.push('有 '+loose+' 条章节或知识点未定位到课程。请在对应内容前单独标注“课程：课程名”，再核对归属。');
  for(const [index,h] of now.hits.entries()){
    const old=before?.hits[index].evidence[0];
    if(h.evidence.length)continue;
    if(h.flagged.length)suggestions.push('“'+h.goal+'”在 '+h.flagged[0].at+' 附近有否定表述，请核实是否取消该教学要求。');
    else if(old)suggestions.push('旧版 '+old.at+' 提到“'+h.goal+'”。请检查新版是否改用其他术语，或将对应教学任务移入实践课。');
    else if(h.names.length)suggestions.push('“'+h.names[0].value+'”仅在课名命中“'+h.goal+'”。请补查课程大纲和考核任务，确认学生需要完成的操作。');
    else suggestions.push('请在实验、实习和考核大纲中核查“'+h.goal+'”及其同义词。若确认未覆盖，可增设对应实训并明确验收标准。');
  }
  if(goals.length&&now.count===goals.length)suggestions.push('所有目标均有文字线索，请逐项核对考核要求、作品或实验记录，确认教学深度。');
  return {goals,now,before,changes,suggestions};
}
