export type Evidence = {kind:string; value:string; at:string; quote:string; course?:string};
export function reviewPlan(raw:string, baseline:string[]){
  const items:Evidence[]=[];
  const seen=new Set<string>();
  const mentions=new Map<string,Evidence>();
  const pages=raw.split('\f');
  const patterns=baseline.map(course=>({
    course,re:new RegExp('(?:^|[\\s，、,；;《：:|])'+course.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')+'(?=$|等|[\\s，、,；;》。|（(])')
  }));
  let course:string|undefined;
  pages.forEach((page,pi)=>{
    const table=/课程代码\s+课程名称\s+学分\s+总\s*学时/.test(page);
    page.split(/\r\n?|\n/).forEach((line,li)=>{
      const at=(pages.length>1?'第 '+(pi+1)+' 页 · ':'')+'第 '+(li+1)+' 行';
      const t=line.trim().replace(/[ \t]+/g,' ');
      if(!t)return;
      const add=(kind:string,value:string,index:number)=>{
        value=value.trim();
        const key=kind+'|'+value+'|'+at;
        if(!value || seen.has(key) || items.length>=1500)return;
        seen.add(key);
        items.push({kind,value,at,course:kind==='课程'?value:course,quote:t.slice(Math.max(0,index-26),index+Math.max(75,value.length+20))});
      };
      for(const {course,re} of patterns){
        if(mentions.get(course)?.kind==='课程名出现')continue;
        const match=re.exec(t);
        if(match)mentions.set(course,{kind:/先修|前置课程|参考书|参考文献/.test(t.slice(0,match.index+1))?'先修或参考':'课程名出现',value:course,at,quote:t.slice(Math.max(0,match.index-22),match.index+65)});
      }
      const title=t.match(/^《([^《》]{2,40})》\s*(?:课程大纲|教学大纲|课程标准)/);
      if(title)course=title[1];
      else if(/^(?:参考文献|附录|教学计划|主要课程表)/.test(t))course=undefined;
      for(const m of t.matchAll(/《([^《》]{2,40})》\s*(?:课程大纲|教学大纲|课程标准)/g))add('课程',m[1],m.index!);
      const row=table && t.match(/^([A-Za-z0-9]{6,16}) (.{2,48}?) (\d{1,2}(?:\.\d+)?) (\d{1,3})(?![\d.]|\s*周)(?: |$)/);
      if(row){
        course=undefined;
        add('课程',row[2],0);
        add('学时与学分',row[2]+' · '+row[3]+' 学分 / '+row[4]+' 学时',0);
      }
      const list=t.replace(/^课程名称 中文名/,'中文名').match(/^(?:主要课程|专业核心课程|主干课程|课程名称|课程|核心课程|中文名)\s*[:：]\s*([^。；;]{2,500})/);
      if(list){
        const single=list[1].trim().split(/\s+(?:学时|学分|\d)/)[0];
        course=!/[、，,|]/.test(single)&&single.length<=36?single:undefined;
      }
      if(list)for(const c of list[1].split(/[、，,|]/)){
        const name=c.trim().split(/\s+(?:学时|学分|\d)/)[0].replace(/等$/,'');
        if(name.length>=2&&name.length<=36)add('课程',name,t.indexOf(c));
      }
      for(const m of t.matchAll(/第[一二三四五六七八九十百0-9]{1,4}章\s*([^（(，。：:；;]{2,32}?)(?=\s*(?:[（(]|毕业要求|第[一二三四五六七八九十0-9]+章|$))/g))
        add('章节',m[1],m.index!);
      for(const m of t.matchAll(/(?:知识点|教学重点|重点|难点|核心概念)\s*[:：]\s*([^。；;]{2,180})/g))
        for(const topic of m[1].split(/[、，,]/))add('知识点候选',topic,m.index!);
      for(const m of t.matchAll(/(?:总学时|学时|学分)\s*[:：]?\s*\d{1,4}(?:\.\d+)?(?![\d.])|\d{1,4}(?:\.\d+)?\s*(?:学时|学分)/g))
        add('学时与学分',m[0],m.index!);
    });
  });
  const evidence=[...mentions.values()];
  return {items,references:evidence.filter(e=>e.kind==='先修或参考'),mentions:evidence.filter(e=>e.kind==='课程名出现'),missing:baseline.filter(n=>!mentions.has(n)),limited:items.length>=1500};
}
