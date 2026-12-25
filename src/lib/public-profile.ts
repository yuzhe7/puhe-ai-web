import catalog from '../../public/evidence/catalog.json';
import school from '../../public/evidence/school.json';
import jobs from '../../public/evidence/jobs.json';
import esco from '../../public/evidence/esco.json';
import onet from '../../public/evidence/onet.json';
import { alignScore, charCosine } from './graph';
import { deriveCourses } from './catalog-extension';
import { skills as coreSkills, majors as coreMajors, courses as coreCourses, knowledgePoints as coreKps } from './dataset';

export const ALIGN_THRESHOLD = 0.70;

// These editorial bridges are hypotheses, never employer requirements.
const rules: [RegExp,string,string,string][] = [
  [/软件测试/,'执行软件测试','execute software tests','15-1253.00'],
  [/数据库/,'数据库管理','database management systems','15-1242.00'],
  [/软件工程|项目开发|程序设计/,'软件原型开发','develop software prototype','15-1252.00'],
  [/机器学习|深度学习/,'机器学习应用','utilise machine learning','15-2051.00'],
  [/统计学|统计分析|数据分析/,'统计分析','apply statistical analysis techniques','15-2051.00'],
  [/电力系统|变电站|发电与并网/,'电力系统设计','design electric power systems','17-2071.00'],
  [/电路|电机|电气控制/,'电气工程','electrical engineering','17-2071.00'],
  [/水文|水资源/,'水文学','hydrology','19-2043.00'],
  [/测量|测绘/,'测量计算','perform surveying calculations','17-1022.00'],
  [/地理信息系统/,'地理信息系统应用','use geographic information systems','17-1021.00'],
  [/水工建筑物|土木工程|钢筋混凝土|工程施工/,'土木工程','civil engineering','17-2051.00'],
  [/机械.*CAD|机械制图/i,'计算机辅助设计','use CAD software','17-2141.00'],
  [/会计|审计/,'会计技术','accounting techniques','13-2011.00'],
  [/数字营销|网络营销/,'数字营销','digital marketing techniques','13-1161.00'],
  [/翻译|口译|笔译/,'翻译技巧','employ translation techniques','27-3091.00'],
];
const skills=new Map(esco.map(([id,label])=>[label,id]));
const occupations=new Map((onet as [string,string,string[]][]).map(r=>[r[0],r]));
const byCode=new Map<string,string[][]>();
const names=new Map(catalog.map(([c,n])=>[c,n]));
for(const row of jobs){
  for(const code of new Set(row[5].match(/(?<![0-9])[0-9]{6,7}[TK]*(?![0-9])/g) || [])){
    if(!names.has(code)) continue;
    if(!byCode.has(code)) byCode.set(code,[]);
    byCode.get(code)!.push(row);
  }
}
export type Alignment = {
  ability: string;
  hits: string[];
  score: number;
  category: string;
  demand: number;
  aliases: string[];
  evidence: '语义推断';
};

const courseKpIndex = new Map(coreCourses.map((c) => [c.name, c.knowledgePoints]));
const kpAliasIndex = new Map(coreKps.map((k) => [k.name, k.aliases]));

/** 主引擎技能对齐：复用 graph.ts 的确定性 alignScore，把公开课程接到 84 项产业技能上。
 *  并要求该技能同时能被主引擎同一专业的知识点命中，抑制「模型驱动 → 工业软件/CAE」这类跨领域虚高。
 *  与 ESCO/O*NET 规则轨分开存放，避免把推断结果伪装成欧洲技能库硬证据。 */
export function coreAlignments(courses: string[], majorName?: string): Alignment[] {
  const kpNames = [...new Set((coreMajors.find((m) => m.name === majorName)?.courses || [])
    .flatMap((cn) => courseKpIndex.get(cn) || []))];
  const bySkill = new Map<string, Alignment>();
  for (const course of courses) {
    for (const skill of coreSkills) {
      // 修正：不能把 skill.aliases 传给 alignScore 第二参数（那是知识点别名槽位，会造成技能别名自相似保底分）。
      // 改为：课名与技能名/别名的字二元余弦与子串命中，叠加本课程已登记知识点对技能的原生对齐（传 kp 自身别名）。
      const terms = [skill.name, ...skill.aliases].filter(Boolean);
      let score = 0;
      const cl = course.toLowerCase();
      for (const t of terms) {
        const tl = t.toLowerCase();
        if (tl.length >= 2 && cl.includes(tl)) score = Math.max(score, tl.length <= 2 ? 0.86 : 0.95);
        score = Math.max(score, charCosine(course, t));
      }
      for (const kp of courseKpIndex.get(course) || []) {
        score = Math.max(score, alignScore(kp, kpAliasIndex.get(kp) || [], skill.name));
      }
      if (score < ALIGN_THRESHOLD) continue;
      if (kpNames.length && !kpNames.some((k) => alignScore(k, kpAliasIndex.get(k) || [], skill.name) >= 0.55)) continue;
      const prev = bySkill.get(skill.name);
      if (prev) {
        prev.hits.push(course);
        prev.score = Math.max(prev.score, score);
      } else {
        bySkill.set(skill.name, {
          ability: skill.name,
          hits: [course],
          score,
          category: skill.category,
          demand: skill.demand,
          aliases: skill.aliases,
          evidence: '语义推断',
        });
      }
    }
  }
  return [...bySkill.values()]
    .sort((a, b) => b.score - a.score || b.demand - a.demand || a.ability.localeCompare(b.ability, 'zh-CN'))
    .map((a) => ({ ...a, hits: [...new Set(a.hits)] }));
}

const TAGS: [RegExp, string][] = [
  [/择业期内|应届|高校毕业生/, '应届/择业期'],
  [/中共党员|党员|共青团员/, '政治面貌'],
  [/证书|资格证|执业资格|职称/, '证书资格'],
  [/普通话|英语|外语|CET|四六级/, '语言要求'],
  [/计算机|软件|办公自动化/, '计算机能力'],
  [/户籍|生源|本地/, '户籍限制'],
  [/男性|女性|性别/, '性别要求'],
  [/基层|艰苦边远|服务期|最低服务/, '服务期'],
];

export type RecordMeta = {
  id: string;
  unit: string;
  post: string;
  degree: string;
  award: string;
  majorReq: string;
  other: string;
  count: string;
  codes: string[];
  tags: string[];
  text: string;
};

/** 招聘记录结构解析：原始 8 列中的专业要求与限制条件此前被工作台丢弃，
 *  这里抽成可筛选、可溯源的标签与命中代码。 */
export function recordMeta(row: string[]): RecordMeta {
  const [id = '', unit = '', post = '', degree = '', award = '', majorReq = '', other = '', count = ''] = row;
  const codes = (majorReq.match(/(?<![0-9])[0-9]{6,7}[TK]*(?![0-9])/g) || [])
    .filter((c) => names.has(c));
  const tags = TAGS.filter(([re]) => re.test(other)).map(([, tag]) => tag);
  return { id, unit, post, degree, award, majorReq, other, count, codes, tags, text: [unit, post, degree, award, majorReq, other].join(' ') };
}

export function profileFor(key:string){
  const match=catalog.find(([id,n])=>id===key || n===key);
  if(!match) return null;
  const [code,name]=match;
  const source=(school as Record<string,string[]>)[name];
  const schoolCourses=Array.from(new Set((source?.[1] || '').replace(/等(课程)?$/,'').split(/、|，(?:以及)?/).map(s=>s.trim()).filter(Boolean)));
  // 883 种目录专业均可查看画像：无本校课程摘录时按目录推算口径映射现有课程池
  const courseOrigin=schoolCourses.length ? '本校课程摘录' : '目录推算课程';
  const courses=schoolCourses.length ? schoolCourses : deriveCourses(code, name, new Set(coreCourses.map((c)=>c.name)));
  const paths=rules.flatMap(([pattern,ability,label,soc])=>{
    const hits=courses.filter(c=>pattern.test(c));
    const skill=skills.get(label);
    const occupation=occupations.get(soc);
    if(!hits.length || !skill || !occupation) return [];
    return [{hits,ability,label,skill,soc,occupation:occupation[1],tasks:occupation[2]}];
  });
  const alignments=coreAlignments(courses, name);
  const records=byCode.get(code) || [];
  const linked=new Set([...paths.flatMap(p=>p.hits),...alignments.flatMap(a=>a.hits)]);
  return {code,name,url:source?.[0] || '',courses,courseOrigin,paths,alignments,records,
    units:new Set(records.map(r=>r[1])).size,
    unlinked:courses.filter(c=>!linked.has(c))};
}
export type Profile=NonNullable<ReturnType<typeof profileFor>>;
