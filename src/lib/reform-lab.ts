/**
 * 改革实验室确定性算法层（演示课程/产业岗位口径，与 2,371 条统招公开证据严格分层）
 * 包含：
 *  1. 岗位技能缺口四象限（需求强度综合指数 × 课程连续覆盖分）
 *  2. 学分约束 0/1 背包动态规划（精确全局最优解 + 预算前沿曲线 + 贪心对照）
 *  3. 培养方案自由文本逐行体检（课程识别 + 岗位技能覆盖/缺口 + 模糊表述批注）
 */
import {
  majors as coreMajors, courses as coreCourses, skills as coreSkills, jobs as coreJobs, knowledgePoints as coreKps,
} from './dataset';
import type { Major, Job, Course } from './types';
import { alignScore, charCosine } from './graph';
import { excerptFor } from './public-profile';
import { catalogList } from './job-market';
import { getActiveSchoolPlan } from './school-plans';
import { inferSemester, prereqsFor, type ParsedCourse } from './course-meta';

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

const skillByName = new Map(coreSkills.map((s) => [s.name, s]));
const courseByName = new Map(coreCourses.map((c) => [c.name, c]));
const kpByName = new Map(coreKps.map((k) => [k.name, k]));

export function jobCatalog() {
  return {
    jobs: coreJobs.map((j) => ({ id: j.id, title: j.title, industry: j.industry, salary: j.salary, count: j.count })),
    industries: Array.from(new Set(coreJobs.map((j) => j.industry))),
  };
}

type SkillLike = { name: string; aliases: string[] };
type SkillFitMeta = {
  terms: string[];
  lowerTerms: string[];
  domainChecks: { wLower: string; score: number }[];
};
const skillMetaWeak = new WeakMap<object, SkillFitMeta>();
const fitResultWeak = new WeakMap<object, Map<string, number>>();
const courseLowerCache = new Map<string, { cl: string; kps: { kp: string; aliases: string[] }[] }>();

function getSkillMeta(s: SkillLike): SkillFitMeta {
  const hit = skillMetaWeak.get(s as object);
  if (hit) return hit;
  const terms = [s.name, ...s.aliases].filter(Boolean);
  const lowerTerms = terms.map((t) => t.toLowerCase());
  const domainChecks: SkillFitMeta['domainChecks'] = [];
  for (const t of terms) {
    for (const raw of t.split(/[与及和\/\-\s+、]+/)) {
      const tok = raw.replace(/(优化|建模|设计|技术|应用|开发|整定|仿真)$/, '');
      if (tok.length >= 2 && tok !== raw || raw.length >= 2 && !/(应用|技术|管理|工程|设计|规范)$/.test(raw)) {
        const w = tok.length >= 2 ? tok : raw;
        if (w.length >= 2) domainChecks.push({ wLower: w.toLowerCase(), score: w.length <= 3 ? 0.82 : 0.88 });
      }
    }
  }
  const meta = { terms, lowerTerms, domainChecks };
  skillMetaWeak.set(s as object, meta);
  return meta;
}

function getCourseLowerKps(courseName: string) {
  const hit = courseLowerCache.get(courseName);
  if (hit) return hit;
  const cd = courseByName.get(courseName);
  const kps = cd ? cd.knowledgePoints.map((kp) => ({ kp, aliases: kpByName.get(kp)?.aliases || [] })) : [];
  const out = { cl: courseName.toLowerCase(), kps };
  courseLowerCache.set(courseName, out);
  return out;
}

/** 课程名 → 技能的真实契合度（0..1）：课程名/别名直接做二元余弦与子串匹配，叠加已登记课程的知识点原生对齐；避免把技能别名自相似度带进底分 */
export function courseSkillFit(courseName: string, s: SkillLike): number {
  let bucket = fitResultWeak.get(s as object);
  const cached = bucket?.get(courseName);
  if (cached !== undefined) return cached;
  const { terms, lowerTerms, domainChecks } = getSkillMeta(s);
  const { cl, kps } = getCourseLowerKps(courseName);
  let best = 0;
  for (let i = 0; i < terms.length; i += 1) {
    const tl = lowerTerms[i];
    if (tl.length >= 2 && cl.includes(tl)) best = Math.max(best, tl.length <= 2 ? 0.86 : 0.95);
    else if (cl.length >= 3 && tl.includes(cl)) best = Math.max(best, 0.88);
    best = Math.max(best, charCosine(courseName, terms[i]));
  }
  // 领域词元匹配：把「SQL与数据库优化」拆成 SQL + 数据库（剥离「优化/设计/应用」等通用后缀）
  for (const d of domainChecks) {
    if (cl.includes(d.wLower)) best = Math.max(best, d.score);
  }
  for (const k of kps) {
    // 原生 alignScore 的第二个参数是知识点自身的别名（不能传技能别名，否则自相似度产生底分）
    best = Math.max(best, alignScore(k.kp, k.aliases, s.name));
  }
  // 字二元余弦天然存在 0.2–0.39 的字面噪声底分；低于 0.42 视为无实质契合。
  const v = Math.min(1, best);
  const result = v >= 0.42 ? v : 0;
  if (!bucket) { bucket = new Map(); fitResultWeak.set(s as object, bucket); }
  bucket.set(courseName, result);
  return result;
}

const jobSkillsWeak = new WeakMap<Job, (typeof coreSkills)[number][]>();

/** 任意课程名列表对目标岗位的技能覆盖加权匹配率（0-100） */
export function jobMatchPercent(courseNames: string[], job: Job): number {
  let sks = jobSkillsWeak.get(job);
  if (!sks) {
    sks = job.skills.map((sn) => skillByName.get(sn)).filter((s): s is NonNullable<typeof s> => Boolean(s));
    jobSkillsWeak.set(job, sks);
  }
  if (!sks.length || !courseNames.length) return 0;
  let wSum = 0, vSum = 0;
  for (const s of sks) {
    let best = 0;
    for (const cn of courseNames) best = Math.max(best, courseSkillFit(cn, s));
    wSum += s.demand;
    vSum += best * s.demand;
  }
  return +(wSum ? (vSum / wSum) * 100 : 0).toFixed(1);
}

function resolveJob(idOrTitle?: string): Job {
  if (idOrTitle) {
    const hit = coreJobs.find((j) => j.id === idOrTitle || j.title === idOrTitle)
      || coreJobs.find((j) => j.title.includes(idOrTitle));
    if (hit) return hit;
  }
  return coreJobs[0];
}

export interface ResolvedMajorCourses {
  major: Major;
  courses: string[];
  courseOrigin: string;
  code: string;
  creditMap: Map<string, number>;
  hoursMap: Map<string, number>;
  semMap: Map<string, number>;
  schoolPlanId: string | null;
  planStamp: string;
}

const resolvedPlanCache = new Map<string, ResolvedMajorCourses>();

export function resolveMajorCoursesWithPlan(majorKey: string): ResolvedMajorCourses {
  const major = coreMajors.find((m) => m.name === majorKey || m.code === majorKey)
    || coreMajors.find((m) => m.name.includes(majorKey));
  const code = major ? major.code : (catalogList.find(([c, n]) => c === majorKey || n === majorKey || n.includes(majorKey))?.[0] || '080901');
  const mObj = major || coreMajors[0];

  // 1. 最高优先级：用户已导入并启用的校本培养方案（mtime 缓存后内存判定）
  const sp = getActiveSchoolPlan(code);
  const planStamp = sp ? `${sp.id}:${sp.courses.length}:${sp.createdAt}` : 'builtin';
  const cacheKey = JSON.stringify([majorKey, code, planStamp]);
  const hit = resolvedPlanCache.get(cacheKey);
  if (hit) return hit;

  if (sp && sp.courses.length) {
    const creditMap = new Map(sp.courses.map((c) => [c.name, c.credits]));
    const hoursMap = new Map(sp.courses.map((c) => [c.name, c.hours]));
    const semMap = new Map(sp.courses.map((c) => [c.name, c.semester]));
    const out: ResolvedMajorCourses = {
      major: mObj, courses: sp.courses.map((c) => c.name),
      courseOrigin: `校本培养方案（${sp.source}）`, code,
      creditMap, hoursMap, semMap, schoolPlanId: sp.id,
      planStamp,
    };
    resolvedPlanCache.set(cacheKey, out);
    return out;
  }

  // 2. 公开摘录或主引擎课程（轻量课表解析，不触发全量课程对齐）
  const prof = excerptFor(code);
  let courses: string[];
  let courseOrigin: string;
  if (major) {
    if (prof && prof.courseOrigin === '本校课程摘录') {
      courses = prof.courses; courseOrigin = '本校公开课程摘录';
    } else {
      courses = major.courses; courseOrigin = '主引擎专业课程组合';
    }
  } else {
    courses = prof?.courses || []; courseOrigin = prof?.courseOrigin || '目录推算';
  }
  const creditMap = new Map<string, number>();
  const hoursMap = new Map<string, number>();
  const semMap = new Map<string, number>();
  for (const cn of courses) {
    const cd = coreCourses.find((c) => c.name === cn);
    creditMap.set(cn, cd?.credits ?? 2);
    hoursMap.set(cn, cd?.hours ?? 32);
    semMap.set(cn, inferSemester(cn));
  }
  const out: ResolvedMajorCourses = { major: mObj, courses, courseOrigin, code, creditMap, hoursMap, semMap, schoolPlanId: null, planStamp: 'builtin' };
  resolvedPlanCache.set(cacheKey, out);
  return out;
}

export interface SkillGapPoint {
  name: string;
  category: string;
  x: number; // 需求强度综合指数 0-100
  y: number; // 课程覆盖分 0-100
  mentions: number; // 目标行业岗位提及次数
  industryJobs: number; // 目标行业岗位总数
  baseDemand: number;
  hits: string[]; // 覆盖该技能的本专业课程
  quadrant: '真空带' | '优势区' | '高覆盖低急需' | '观察区';
  recommended: { name: string; credits: number; hours: number; fit: number }[];
}

export interface SkillGapResult {
  majorName: string;
  code: string;
  courseOrigin: string;
  industry: string;
  focusJob: { id: string; title: string };
  xMean: number;
  yThreshold: number;
  points: SkillGapPoint[];
  summary: { vacuum: number; advantage: number; overCover: number; watch: number; meanCover: number };
  keepCourses: { name: string; credits: number; hours: number; skills: string[] }[];
  addCourses: { name: string; credits: number; hours: number; reason: string; targetSkill: string; isNewModule?: boolean; fit?: number }[];
  reviewCourses: { name: string; credits: number | null; hours: number | null; reason: string }[];
  courses: string[];
}

const skillGapCache = new Map<string, SkillGapResult>();

export function computeSkillGap(majorKey: string, jobId?: string, industryArg?: string): SkillGapResult {
  const focusJob = resolveJob(jobId);
  const industry = industryArg && coreJobs.some((j) => j.industry === industryArg) ? industryArg : focusJob.industry;
  const cacheKey = `${majorKey}|${industry}|${focusJob.id}`;
  // 主要信息随 focusJob 变，缓存按精确 key 存
  const { major, courses, courseOrigin, code, creditMap, hoursMap, planStamp } = resolveMajorCoursesWithPlan(majorKey);
  const mName = majorKey === code ? major.name : (coreMajors.find((m) => m.code === code)?.name || (catalogList.find(([c]) => c === code)?.[1] ?? major.name));
  const fullKey = `${code}|${mName}|${industry}|${planStamp}`;
  void cacheKey;
  const hitCache = skillGapCache.get(fullKey);
  if (hitCache) return { ...hitCache, focusJob: { id: focusJob.id, title: focusJob.title } };

  const indJobs = coreJobs.filter((j) => j.industry === industry);
  const courseSet = new Set(courses);

  const points: SkillGapPoint[] = coreSkills.map((s) => {
    const mentions = indJobs.filter((j) => j.skills.includes(s.name)).length;
    const x = Math.round(clamp(0.6 * s.demand + 0.4 * ((mentions / Math.max(1, indJobs.length)) * 100), 0, 100));
    let best = 0;
    const hits: string[] = [];
    for (const cn of courses) {
      const a = courseSkillFit(cn, s);
      if (a >= 0.62) hits.push(cn);
      best = Math.max(best, a);
    }
    const y = Math.round(clamp(best * 100, 0, 100));
    const rankedCands = coreCourses
      .filter((c) => !courseSet.has(c.name))
      .map((c) => ({ name: c.name, credits: c.credits, hours: c.hours, fit: courseSkillFit(c.name, s) }))
      .sort((a, b) => b.fit - a.fit);
    const strongCands = rankedCands.filter((c) => c.fit >= 0.5).slice(0, 3);
    const recommended = strongCands.map((c) => ({ ...c, fit: +c.fit.toFixed(2) }));
    return {
      name: s.name, category: s.category, x, y, mentions, industryJobs: indJobs.length, baseDemand: s.demand,
      hits: [...new Set(hits)].slice(0, 5),
      quadrant: '观察区',
      recommended: hits.length ? [] : recommended,
    };
  });

  const xMean = Math.round(points.reduce((s, p) => s + p.x, 0) / Math.max(1, points.length));
  const yThreshold = 55;
  for (const p of points) {
    p.quadrant = p.x >= xMean
      ? (p.y < yThreshold ? '真空带' : '优势区')
      : (p.y >= yThreshold ? '高覆盖低急需' : '观察区');
  }

  // 处方单三清单：新增 / 保留强化 / 学时复核（谨慎措辞：是学时复核而非直接删课）
  const vacuumSkills = points.filter((p) => p.quadrant === '真空带').sort((a, b) => b.x - a.x || a.y - b.y).slice(0, 6);
  const addMap = new Map<string, { name: string; credits: number; hours: number; reason: string; targetSkill: string; isNewModule?: boolean; fit?: number }>();
  for (const vs of vacuumSkills) {
    if (vs.recommended.length) {
      for (const rec of vs.recommended.slice(0, 2)) {
        if (!addMap.has(rec.name)) addMap.set(rec.name, { name: rec.name, credits: rec.credits, hours: rec.hours, fit: rec.fit, reason: `现有课程可支撑真空技能「${vs.name}」（需求指数 ${vs.x}，当前覆盖 ${vs.y}）`, targetSkill: vs.name });
      }
    } else {
      const modName = `${vs.name}产业实训`;
      if (!addMap.has(modName)) addMap.set(modName, { name: modName, credits: 2, hours: 32, isNewModule: true, reason: `现有课程池无高契合课（fit≥0.5）支撑「${vs.name}」，建议新设 2 学分/32 学时产业实训微模块或校企共建专题`, targetSkill: vs.name });
    }
  }
  const addCourses = [...addMap.values()].slice(0, 8);

  const strongSkills = points.filter((p) => p.quadrant === '优势区' && p.hits.length).sort((a, b) => b.x - a.x).slice(0, 6);
  const keepMap = new Map<string, { name: string; credits: number; hours: number; skills: Set<string> }>();
  for (const st of strongSkills) {
    for (const hn of st.hits.slice(0, 2)) {
      const cd = coreCourses.find((c) => c.name === hn);
      const credits = creditMap.get(hn) ?? cd?.credits ?? 2, hours = hoursMap.get(hn) ?? cd?.hours ?? 32;
      if (!keepMap.has(hn)) keepMap.set(hn, { name: hn, credits, hours, skills: new Set() });
      keepMap.get(hn)!.skills.add(st.name);
    }
  }
  const keepCourses = [...keepMap.values()].map((k) => ({ name: k.name, credits: k.credits, hours: k.hours, skills: [...k.skills].slice(0, 4) })).slice(0, 10);
  if (keepCourses.length < 3) {
    // 用覆盖分最高的现有课程补足「核心保持」参照，避免清单空泛
    const rankedOwn = courses
      .map((cn) => ({ cn, score: points.reduce((mx, p) => mx + (p.y > 0 ? courseSkillFit(cn, skillByName.get(p.name)!) : 0), 0) / Math.max(1, points.length) }))
      .sort((a, b) => b.score - a.score);
    for (const r of rankedOwn) {
      if (keepCourses.length >= 5) break;
      if (keepCourses.some((k) => k.name === r.cn)) continue;
      const cd = coreCourses.find((c) => c.name === r.cn);
      keepCourses.push({ name: r.cn, credits: creditMap.get(r.cn) ?? cd?.credits ?? 2, hours: hoursMap.get(r.cn) ?? cd?.hours ?? 32, skills: [] });
    }
  }

  // 相对关联最弱的课程（不做绝对阈值硬切，保证给教师一份可讨论的复核清单）
  const topDemandNames = new Set(points.filter((p) => p.x >= xMean).map((p) => p.name));
  const reviewCourses = courses
    .map((cn) => {
      const cd = coreCourses.find((c) => c.name === cn);
      const bestFit = coreSkills.filter((s) => topDemandNames.has(s.name)).reduce((mx, s) => Math.max(mx, courseSkillFit(cn, s)), 0);
      return { name: cn, credits: creditMap.get(cn) ?? (cd ? cd.credits : null), hours: hoursMap.get(cn) ?? (cd ? cd.hours : null), fit: bestFit };
    })
    .sort((a, b) => a.fit - b.fit)
    .slice(0, 6)
    .map((r) => ({ name: r.name, credits: r.credits, hours: r.hours, reason: `在本专业课程中对目标行业高需求技能的相对直接关联最弱（最高匹配 ${r.fit.toFixed(2)}），建议核查学时占比或做项目化改造，不宜简单删减${r.credits === null ? '（未在导入课表或课程库中登记学分学时）' : ''}` }));

  const out: SkillGapResult = {
    majorName: mName, code, courseOrigin, industry,
    focusJob: { id: focusJob.id, title: focusJob.title },
    xMean, yThreshold, points,
    summary: {
      vacuum: points.filter((p) => p.quadrant === '真空带').length,
      advantage: points.filter((p) => p.quadrant === '优势区').length,
      overCover: points.filter((p) => p.quadrant === '高覆盖低急需').length,
      watch: points.filter((p) => p.quadrant === '观察区').length,
      meanCover: Math.round(points.reduce((s, p) => s + p.y, 0) / Math.max(1, points.length)),
    },
    keepCourses, addCourses, reviewCourses, courses,
  };
  skillGapCache.set(fullKey, out);
  return out;
}

/* ---------------- 学分约束 0/1 背包精确 DP + 8 学期路线图与先修校验 ---------------- */

export interface RoadmapAddItem { name: string; credits: number; hours?: number; targetSkill?: string; isNewModule?: boolean }
export interface SemesterRoadmapRow {
  semester: number;
  label: string;
  existingCourses: { name: string; credits: number }[];
  existingCredits: number;
  addedCourses: { name: string; credits: number; targetSkill?: string; isNewModule?: boolean }[];
  addedCredits: number;
  totalCreditsEst: number;
  overCap: boolean;
}
export interface PrereqIssue {
  course: string;
  assignedSemester: number;
  missingPrereqs: string[];
  latePrereqs: { prereq: string; prereqSemester: number }[];
  hint: string;
}

const SEM_LABEL = ['第 1 学期', '第 2 学期', '第 3 学期', '第 4 学期', '第 5 学期', '第 6 学期', '第 7 学期', '第 8 学期'];

export function buildCourseRoadmap(
  baseCourses: string[],
  baseSemMap: Map<string, number>,
  baseCreditMap: Map<string, number>,
  addItems: RoadmapAddItem[],
  semesterCapRaw = 8,
): { semesterCap: number; semesters: SemesterRoadmapRow[]; issues: PrereqIssue[] } {
  const semesterCap = Math.min(24, Math.max(2, Math.round(Number.isFinite(semesterCapRaw) ? semesterCapRaw : 8)));
  const ctx = Array.from(new Set([...baseCourses, ...addItems.map((a) => a.name)]));
  const prereqCache = new Map<string, string[]>();
  for (const a of addItems) if (!prereqCache.has(a.name)) prereqCache.set(a.name, prereqsFor(a.name, ctx));

  const placedSem = new Map<string, number>();
  const semUsed = new Array(9).fill(0); // index 1..8
  const existingBySem: { name: string; credits: number }[][] = Array.from({ length: 9 }, () => []);
  const existingCredits = new Array(9).fill(0);
  for (const bn of baseCourses) {
    const s = Math.min(8, Math.max(1, Math.round(baseSemMap.get(bn) || inferSemester(bn))));
    const cr = baseCreditMap.get(bn) ?? 2;
    existingBySem[s].push({ name: bn, credits: cr });
    existingCredits[s] += cr;
  }

  // 标准 Kahn 拓扑排序：新增课内部的先修课严格排在前面，同层按建议学期与学分排序
  const byName = new Map(addItems.map((a) => [a.name, a]));
  const indeg = new Map<string, number>(addItems.map((a) => [a.name, 0]));
  const children = new Map<string, string[]>();
  for (const a of addItems) {
    const ps = new Set(prereqCache.get(a.name) || []);
    for (const p of ps) {
      if (byName.has(p)) {
        indeg.set(a.name, (indeg.get(a.name) || 0) + 1);
        children.set(p, [...(children.get(p) || []), a.name]);
      }
    }
  }
  const ready = addItems.filter((a) => (indeg.get(a.name) || 0) === 0).map((a) => a.name);
  const ordered: RoadmapAddItem[] = [];
  const sortReady = () => ready.sort((x, y) => {
    const ax = byName.get(x)!, ay = byName.get(y)!;
    return inferSemester(ax.name) - inferSemester(ay.name) || ay.credits - ax.credits || x.localeCompare(y, 'zh-CN');
  });
  sortReady();
  while (ready.length) {
    const cur = ready.shift()!;
    ordered.push(byName.get(cur)!);
    for (const nxt of children.get(cur) || []) {
      indeg.set(nxt, (indeg.get(nxt) || 0) - 1);
      if (indeg.get(nxt) === 0) ready.push(nxt);
    }
    sortReady();
  }
  for (const a of addItems) if (!ordered.includes(a)) ordered.push(a);

  for (const a of ordered) {
    const prereqs = prereqCache.get(a.name) || [];
    let earliest = 2;
    for (const p of prereqs) {
      if (baseCourses.includes(p)) {
        const bs = Math.round(baseSemMap.get(p) || inferSemester(p));
        earliest = Math.max(earliest, Math.min(8, bs + 1));
      } else if (placedSem.has(p)) {
        earliest = Math.max(earliest, placedSem.get(p)! + 1);
      }
    }
    const pref = Math.min(7, Math.max(2, inferSemester(a.name)));
    earliest = Math.min(7, Math.max(earliest, Math.min(pref, 7)));
    let chosen = -1;
    for (let s = earliest; s <= 7; s += 1) {
      const lateInside = prereqs.some((p) => !baseCourses.includes(p) && (placedSem.get(p) ?? 1) >= s);
      if (!lateInside && semUsed[s] + a.credits <= semesterCap) { chosen = s; break; }
    }
    if (chosen < 0) {
      // 预算约束内无法完全排下：放到第 2–7 学期中当前新增学分最少且满足内部先修顺序的学期
      let bestSem = earliest, bestLoad = Infinity;
      for (let s = earliest; s <= 7; s += 1) {
        if (semUsed[s] < bestLoad) { bestLoad = semUsed[s]; bestSem = s; }
      }
      chosen = bestSem;
    }
    placedSem.set(a.name, chosen);
    semUsed[chosen] += a.credits;
  }

  const semesters: SemesterRoadmapRow[] = [];
  for (let s = 1; s <= 8; s += 1) {
    const adds = ordered.filter((a) => placedSem.get(a.name) === s);
    const addCreditsSum = +semUsed[s].toFixed(1);
    semesters.push({
      semester: s, label: SEM_LABEL[s - 1],
      existingCourses: existingBySem[s],
      existingCredits: +existingCredits[s].toFixed(1),
      addedCourses: adds.map((a) => ({ name: a.name, credits: a.credits, targetSkill: a.targetSkill, isNewModule: a.isNewModule })),
      addedCredits: addCreditsSum,
      totalCreditsEst: +(existingCredits[s] + addCreditsSum).toFixed(1),
      overCap: s >= 2 && s <= 7 && addCreditsSum > semesterCap,
    });
  }

  const issues: PrereqIssue[] = [];
  for (const a of ordered) {
    const assigned = placedSem.get(a.name) || 5;
    const prereqs = prereqCache.get(a.name) || [];
    const missing = prereqs.filter((p) => !baseCourses.includes(p) && !placedSem.has(p));
    const late = prereqs
      .map((p) => ({ prereq: p, ps: baseCourses.includes(p) ? Math.round(baseSemMap.get(p) || inferSemester(p)) : (placedSem.get(p) || 1) }))
      .filter((x) => x.ps >= assigned);
    if (missing.length || late.length) {
      issues.push({
        course: a.name, assignedSemester: assigned,
        missingPrereqs: missing, latePrereqs: late.map((x) => ({ prereq: x.prereq, prereqSemester: x.ps })),
        hint: missing.length
          ? `缺少先修课「${missing.join('、')}」，建议在第 1–${Math.max(1, assigned - 1)} 学期补修（或替换为通识选修/自学模块）后再修读`
          : `先修课学期未前置，建议微调开课学期`,
      });
    }
  }
  return { semesterCap, semesters, issues };
}

export interface KnapsackResult {
  job: { id: string; title: string; industry: string; salary: string; skills: string[] };
  budget: number;
  maxBudget: number;
  mode: 'standalone' | 'augment';
  baseMajor?: string;
  selected: { name: string; credits: number; hours: number; value: number; matchedSkills: string[]; suggestedSemester?: number }[];
  usedCredits: number;
  usedHours: number;
  remainingCredits: number;
  dpScore: number;
  greedyScore: number;
  greedyCredits: number;
  greedyBeaten: boolean;
  frontier: { budget: number; score: number }[];
  beforeMatch: number;
  afterMatch: number;
  packMatch: number;
  formulaNote: string;
  semesterCap: number;
  roadmap: SemesterRoadmapRow[];
  prereqIssues: PrereqIssue[];
}

export function optimizeKnapsack(jobId: string | undefined, budgetRaw: number, baseMajorName?: string, options?: { semesterCap?: number }): KnapsackResult {
  const job = resolveJob(jobId);
  const maxBudget = 40;
  const budget = Math.max(2, Math.min(maxBudget, Math.round(Number.isFinite(budgetRaw) ? budgetRaw : 12)));
  const mode: 'standalone' | 'augment' = baseMajorName ? 'augment' : 'standalone';
  const targetSkills = job.skills
    .map((sn) => coreSkills.find((s) => s.name === sn))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  // 增选模式下先解析基础课（支持已启用的校本培养方案）：候选池剔除已修课程，初始技能覆盖以基础课实测覆盖为起点，
  // 确保背包优化的是「对现有课表的边际增益」而不是重复给学生已学过的课计满价值。
  const baseResolved = baseMajorName ? resolveMajorCoursesWithPlan(baseMajorName) : null;
  const baseSet = new Set(baseResolved ? baseResolved.courses : []);
  const poolCourses = baseResolved ? coreCourses.filter((c) => !baseSet.has(c.name)) : coreCourses;

  // 每门课对每个目标技能的贡献度（0..1，词面+别名 alignScore）
  const contrib = new Map<string, number[]>();
  for (const c of coreCourses) {
    contrib.set(c.name, targetSkills.map((s) => clamp(courseSkillFit(c.name, s) * 1.05)));
  }

  // 边际去重线性化：按单课总分降序（分数预计算一次，避免 sort 比较器内重复 reduce）
  const totalWeight = new Map<string, number>();
  for (const c of poolCourses) {
    totalWeight.set(c.name, contrib.get(c.name)!.reduce((s, v, i) => s + v * targetSkills[i].demand, 0));
  }
  const ordered = [...poolCourses].sort((a, b) => totalWeight.get(b.name)! - totalWeight.get(a.name)!);
  const accCover = targetSkills.map((sk) => baseResolved
    ? clamp(baseResolved.courses.reduce((mx, cn) => Math.max(mx, courseSkillFit(cn, sk)), 0) * 1.05)
    : 0);
  const valueMap = new Map<string, number>();
  for (const c of ordered) {
    const cr = contrib.get(c.name)!;
    let val = 0;
    for (let i = 0; i < targetSkills.length; i += 1) {
      const before = Math.min(1, accCover[i]);
      const after = Math.min(1, accCover[i] + cr[i]);
      val += (after - before) * targetSkills[i].demand * 0.1;
      accCover[i] += cr[i] * 0.65; // 软边际衰减：部分交叉课程仍有独立训练价值
    }
    valueMap.set(c.name, Math.round(val * 100)); // 整数化，保证精确整数 DP
  }

  // 0/1 背包：dp[b] = 学分不超过 b 的最大价值；保留选择位便于回溯
  const N = ordered.length;
  const dp = new Int32Array(maxBudget + 1);
  const choice: Uint8Array[] = Array.from({ length: N }, () => new Uint8Array(maxBudget + 1));
  for (let i = 0; i < N; i += 1) {
    const w = Math.max(1, Math.round(ordered[i].credits));
    const v = valueMap.get(ordered[i].name)!;
    for (let b = maxBudget; b >= w; b -= 1) {
      if (dp[b - w] + v > dp[b]) {
        dp[b] = dp[b - w] + v;
        choice[i][b] = 1;
      }
    }
  }

  // 回溯指定预算的最优课程集
  const reconstruct = (cap: number) => {
    const picked: Course[] = [];
    let b = cap;
    for (let i = N - 1; i >= 0; i -= 1) {
      if (choice[i][b]) {
        picked.push(ordered[i]);
        b -= Math.max(1, Math.round(ordered[i].credits));
      }
    }
    return picked.reverse();
  };
  const picked = reconstruct(budget);
  const usedCredits = picked.reduce((s, c) => s + c.credits, 0);
  const usedHours = picked.reduce((s, c) => s + c.hours, 0);

  // 贪心对照（按单位学分价值从高到低装入）
  const byDensity = [...ordered].sort((a, b) => valueMap.get(b.name)! / b.credits - valueMap.get(a.name)! / a.credits);
  let greedyCredits = 0, greedyRaw = 0;
  for (const c of byDensity) {
    if (greedyCredits + c.credits <= budget) {
      greedyCredits += c.credits;
      greedyRaw += valueMap.get(c.name)!;
    }
  }

  const frontier = Array.from({ length: maxBudget - 1 }, (_, k) => ({ budget: k + 2, score: +(dp[k + 2] / 1000).toFixed(2) }));

  const packMatch = jobMatchPercent(picked.map((c) => c.name), job);
  const beforeMatch = baseResolved ? jobMatchPercent(baseResolved.courses, job) : 0;
  const afterNames = baseResolved ? Array.from(new Set([...baseResolved.courses, ...picked.map((c) => c.name)])) : picked.map((c) => c.name);
  const afterMatch = jobMatchPercent(afterNames, job);

  const rm = buildCourseRoadmap(
    baseResolved ? baseResolved.courses : [], baseResolved?.semMap || new Map(),
    baseResolved?.creditMap || new Map(),
    picked.map((c) => ({ name: c.name, credits: c.credits, hours: c.hours })),
    options?.semesterCap ?? 8,
  );
  const semByName = new Map(rm.semesters.flatMap((s) => s.addedCourses.map((a) => [a.name, s.semester] as const)));

  return {
    job: { id: job.id, title: job.title, industry: job.industry, salary: job.salary, skills: job.skills },
    budget, maxBudget, mode, baseMajor: baseResolved ? (baseResolved.major.code === baseResolved.code ? baseResolved.major.name : baseMajorName) : undefined,
    selected: picked.map((c) => ({
      name: c.name, credits: c.credits, hours: c.hours,
      value: +((valueMap.get(c.name) || 0) / 1000).toFixed(2),
      matchedSkills: targetSkills.filter((s, i) => contrib.get(c.name)![i] >= 0.65).map((s) => s.name),
      suggestedSemester: semByName.get(c.name),
    })).sort((a, b) => b.value - a.value),
    usedCredits, usedHours, remainingCredits: +(budget - usedCredits).toFixed(1),
    dpScore: +(dp[budget] / 1000).toFixed(2),
    greedyScore: +(greedyRaw / 1000).toFixed(2),
    greedyCredits,
    greedyBeaten: dp[budget] > greedyRaw,
    frontier, beforeMatch, afterMatch, packMatch,
    semesterCap: rm.semesterCap, roadmap: rm.semesters, prereqIssues: rm.issues,
    formulaNote: `线性化边际价值 0/1 背包 DP：dp[b] = max(dp[b], dp[b−学分ᵢ] + 价值ᵢ)，学分与价值整数化后枚举全部可行组合取全局最大值（非近似贪心）；岗位匹配率按各目标技能的最佳课程契合度（courseSkillFit）加权平均。排课层额外施加单学期新增学分上限（默认 ${rm.semesterCap} 学分/学期）与先修课学期前置约束，超限与缺先修情况单独列示而不隐瞒。`,
  };
}

/* ---------------- 培养方案自由文本粘贴体检 ---------------- */

const COURSE_SUFFIX = /(学|原理|技术|设计|实务|基础|概论|应用|工程|开发|管理|分析|制图|测量|施工|结构|力学|实践|实习|实验|导论)$/;

export interface SyllabusAuditResult {
  totalChars: number;
  totalLines: number;
  matchedCourses: { name: string; credits: number; hours: number; line: number; matchedSkills: string[] }[];
  extraModules: { text: string; line: number }[];
  job: { id: string; title: string; industry: string };
  autoMatchedJob: boolean;
  skills: { name: string; covered: boolean; evidence: { label: string; line: number }[]; recommend: { name: string; credits: number }[] }[];
  coveredCount: number;
  coveragePct: number;
  vague: { line: number; phrase: string; snippet: string; level: 'high' | 'mid'; suggestion: string }[];
  vagueSummary: { phrase: string; count: number }[];
  textPreviewLines: number[];
}

export function auditSyllabus(rawText: string, jobId?: string): SyllabusAuditResult {
  const text = String(rawText || '').slice(0, 12000);
  const rawLines = text.split(/\r?\n/);
  const lines = rawLines.map((t, i) => ({ no: i + 1, t: t.trim() })).filter((x) => x.t.length >= 2);
  const allText = lines.map((x) => x.t).join(' ');
  const lower = allText.toLowerCase();

  const matchedCourses: SyllabusAuditResult['matchedCourses'] = [];
  const matchedSet = new Set<string>();
  for (const c of coreCourses) {
    const lineHit = lines.find((l) => l.t.includes(c.name));
    if (lineHit && !matchedSet.has(c.name)) {
      matchedSet.add(c.name);
      matchedCourses.push({
        name: c.name, credits: c.credits, hours: c.hours, line: lineHit.no,
        matchedSkills: coreSkills.filter((s) => courseSkillFit(c.name, s) >= 0.68).map((s) => s.name).slice(0, 4),
      });
    }
  }

  // 未入库但像课程名的片段
  const extraMap = new Map<string, number>();
  for (const l of lines) {
    for (const seg of l.t.split(/[、，,；;。()（）\[\]\s:：→|]+/)) {
      const s = seg.trim();
      if (s.length >= 3 && s.length <= 20 && COURSE_SUFFIX.test(s) && !matchedSet.has(s) && !/培养|目标|专业|学生|掌握|能力|要求|毕业|学分|学时/.test(s)) {
        if (!extraMap.has(s)) extraMap.set(s, l.no);
      }
    }
  }
  const extraModules = [...extraMap.entries()].slice(0, 24).map(([t, line]) => ({ text: t, line }));

  // 自动匹配目标岗位：匹配到的课程与该岗位技能重合度最高者
  let autoMatchedJob = false;
  let job = resolveJob(jobId);
  if (!jobId) {
    autoMatchedJob = true;
    const names = matchedCourses.map((c) => c.name);
    let bestScore = -1;
    for (const j of coreJobs) {
      const sc = jobMatchPercent(names, j) / 100 + names.filter((n) => j.jd.includes(n)).length * 0.1;
      if (sc > bestScore) { bestScore = sc; job = j; }
    }
  }

  const skillsOut: SyllabusAuditResult['skills'] = job.skills.map((sn) => {
    const sk = coreSkills.find((s) => s.name === sn);
    const terms = [sn, ...(sk?.aliases || [])].map((t) => t.toLowerCase());
    const evidence: { label: string; line: number }[] = [];
    for (const l of lines) {
      const ll = l.t.toLowerCase();
      if (terms.some((t) => t && ll.includes(t))) {
        evidence.push({ label: `原文提及「${(terms.find((t) => t && ll.includes(t)) || sn)}」`, line: l.no });
        if (evidence.length >= 4) break;
      }
    }
    for (const mc of matchedCourses) {
      if (mc.matchedSkills.includes(sn)) evidence.push({ label: `课程「${mc.name}」知识点映射`, line: mc.line });
    }
    const dedup = new Map<string, { label: string; line: number }>();
    for (const e of evidence) if (!dedup.has(`${e.label}-${e.line}`)) dedup.set(`${e.label}-${e.line}`, e);
    const ev = [...dedup.values()].slice(0, 5);
    const recommend = coreCourses
      .map((c) => ({ name: c.name, credits: c.credits, fit: sk ? courseSkillFit(c.name, sk) : 0 }))
      .filter((r) => r.fit >= 0.62 && !matchedSet.has(r.name))
      .sort((a, b) => b.fit - a.fit)
      .slice(0, 3)
      .map(({ name, credits }) => ({ name, credits }));
    return { name: sn, covered: ev.length > 0, evidence: ev, recommend: ev.length ? [] : recommend };
  });

  const coveredCount = skillsOut.filter((s) => s.covered).length;

  // 模糊/弱承诺表述扫描
  const VAGUE_RULES: { re: RegExp; phrase: string; level: 'high' | 'mid'; suggestion: string }[] = [
    { re: /初步了解|基本了解|了解/g, phrase: '了解', level: 'high', suggestion: '「了解」难以量化考核，建议改为「能够运用…完成…」并绑定岗位技能动词（如设计、建模、调试、核算）' },
    { re: /一定的|一定程度的/g, phrase: '一定的', level: 'mid', suggestion: '程度副词模糊，建议给出可测标准（如独立完成一个小型模块/准确率达到…/覆盖某类业务场景）' },
    { re: /等相关(知识|内容)|等课程|等相关内容/g, phrase: '相关知识/等课程', level: 'mid', suggestion: '边界开放导致审核与督导无据可依，建议列举明确的知识单元或模块清单' },
    { re: /酌情|视情况|适当安排/g, phrase: '酌情/视情况', level: 'high', suggestion: '弹性表述缺少验收底线，建议明确最低学时、必做项目数与考核方式' },
  ];
  const vague: SyllabusAuditResult['vague'] = [];
  const vagueSeen = new Set<string>();
  const vagueCounts = new Map<string, number>();
  for (const l of lines) {
    for (const rule of VAGUE_RULES) {
      rule.re.lastIndex = 0;
      for (const m of l.t.matchAll(rule.re)) {
        const idx = m.index ?? 0;
        vagueCounts.set(rule.phrase, (vagueCounts.get(rule.phrase) || 0) + 1);
        const key = `${l.no}:${rule.phrase}`;
        if (vague.length < 14 && !vagueSeen.has(key)) {
          vagueSeen.add(key);
          vague.push({
            line: l.no, phrase: rule.phrase, level: rule.level,
            snippet: l.t.slice(Math.max(0, idx - 14), Math.min(l.t.length, idx + m[0].length + 20)),
            suggestion: rule.suggestion,
          });
        }
      }
    }
  }

  return {
    totalChars: text.length, totalLines: lines.length,
    matchedCourses: matchedCourses.slice(0, 30), extraModules,
    job: { id: job.id, title: job.title, industry: job.industry }, autoMatchedJob,
    skills: skillsOut, coveredCount,
    coveragePct: Math.round((coveredCount / Math.max(1, skillsOut.length)) * 100),
    vague,
    vagueSummary: [...vagueCounts.entries()].map(([phrase, count]) => ({ phrase, count })),
    textPreviewLines: lines.slice(0, 60).map((l) => l.no),
  };
}

export const SYLLABUS_SAMPLE = `本专业培养面向数字经济与智能产业，掌握计算机科学基本理论、了解软件开发相关知识，具备一定工程实践能力的高素质应用型人才。
核心课程：程序设计基础、数据结构、操作系统原理、计算机网络、数据库原理、软件工程、Java程序设计、Python程序设计、机器学习导论。
专业方向课程：Web前端开发技术、大数据技术基础、云计算架构、人工智能应用开发、信息安全基础、软件测试技术。
实践教学环节：认识实习、课程设计、专业综合实训、毕业实习、毕业设计（论文）。其中实践学时占比适当安排，可根据企业需求酌情调整。
培养目标要求学生具备良好的团队协作与跨团队沟通能力，了解行业前沿动态，掌握工程文档撰写规范。`;
