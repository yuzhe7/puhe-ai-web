/**
 * 公开证据口径：石家庄 2026 统招岗位（2,371 条）与本校 37 专业公开课程（school.json）
 * 红线：
 *  1. 本科专业匹配只看「本科」段（兼容本科/研究生前后任意顺序），支持 6 位专业代码 + 4 位专业类代码（（0809））；
 *  2. 「精确命中（6 位代码）」与「扩展命中（含 4 位专业类）」分列展示，绝不混为一个数字；
 *  3. 「不限专业」岗位单独统计，不分摊进任一专业的护城河分；
 *  4. 全部指标本地确定性计算，可回溯到具体岗位 ID、单位与原文链接。
 */
import catalog from '../../public/evidence/catalog.json';
import school from '../../public/evidence/school.json';
import jobs from '../../public/evidence/jobs.json';
import links from '../../public/evidence/links.json';
import { pairSimilarity } from './graph';

export interface UGJob {
  row: string[];
  id: string;
  unit: string;
  post: string;
  degree: string;
  award: string;
  majorReq: string;
  other: string;
  count: number;
  ugText: string;
  exactCodes: string[];
  classCodes: string[];
  expandedCodes: string[];
  unlimited: boolean;
  tags: string[];
  url: string;
  urlKind: 'row' | 'notice';
}

/** 石家庄市人社局 2026 统招官方招聘公告页（岗位计划表随此公告发布，供无单岗直链的记录核对） */
export const OFFICIAL_NOTICE_URL = 'https://rsj.sjz.gov.cn/columns/cb3d71c6-1f88-4881-99e5-3ca252d801b0/202602/05/7a0b5bc0-3c38-4c0a-b742-69b9644acdf1.html';

const linkMap = new Map<string, string>(Array.isArray(links)
  ? (links as [string, string][]).map(([id, url]) => [String(id), String(url)])
  : Object.entries(links as Record<string, string>));
export const catalogList = catalog as [string, string][];
const nameByCode = new Map(catalogList);
const codeByName = new Map(catalogList.map(([c, n]) => [n, c]));
const byClass = new Map<string, string[]>();
for (const [code] of catalogList) {
  const cls = code.slice(0, 4);
  if (!byClass.has(cls)) byClass.set(cls, []);
  byClass.get(cls)!.push(code);
}

/** 提取「本科」段文本：兼容「本科在前」或「研究生在前」两种排版 */
export function ugSection(req: string): string {
  const bi = req.indexOf('本科');
  if (bi >= 0) {
    const yi = req.indexOf('研究生', bi);
    return yi > bi ? req.slice(bi, yi) : req.slice(bi);
  }
  // 未标注「本科」且通篇以研究生开头：视为仅招研究生，本科段为空
  if (/^\s*研究生/.test(req)) return '';
  return req;
}

const TAG_RULES: [RegExp, string][] = [
  [/中共党员|党员/, '政治面貌'],
  [/男性|女性/, '性别限定'],
  [/教师资格证/, '教师资格'],
  [/最低服务期限|服务期限/, '最低服务期'],
  [/普通话/, '普通话等级'],
  [/证书|资格证|执业资格|职称/, '职业资格'],
  [/四级|六级|CET/i, '外语等级'],
  [/户籍|生源/, '户籍限制'],
];

function buildUGJob(row: string[]): UGJob {
  const [id = '', unit = '', post = '', degree = '', award = '', majorReq = '', other = '', count = '0'] = row;
  const ug = ugSection(majorReq);
  const exactCodes = Array.from(new Set(
    (ug.match(/(?<![0-9])[0-9]{6,7}[TK]*(?![0-9])/g) || []).filter((c) => nameByCode.has(c)),
  ));
  const classCodes = Array.from(new Set(
    [...ug.matchAll(/[（(]([0-9]{4})[）)]/g)].map((m) => m[1]).filter((c) => byClass.has(c)),
  ));
  const expanded = new Set(exactCodes);
  for (const cls of classCodes) for (const c of byClass.get(cls) || []) expanded.add(c);
  const unlimited = /不限/.test(majorReq) && expanded.size === 0;
  const tags = TAG_RULES.filter(([re]) => re.test(other)).map(([, t]) => t);
  return {
    row, id, unit, post, degree, award, majorReq, other,
    count: Math.max(0, parseInt(count, 10) || 0),
    ugText: ug, exactCodes, classCodes, expandedCodes: [...expanded], unlimited, tags,
    url: linkMap.get(id) || OFFICIAL_NOTICE_URL,
    urlKind: linkMap.has(id) ? 'row' : 'notice',
  };
}

export const ugJobs: UGJob[] = (jobs as string[][]).map(buildUGJob);

const exactIndex = new Map<string, UGJob[]>();
const expandedIndex = new Map<string, UGJob[]>();
for (const u of ugJobs) {
  for (const c of u.exactCodes) {
    if (!exactIndex.has(c)) exactIndex.set(c, []);
    exactIndex.get(c)!.push(u);
  }
  for (const c of u.expandedCodes) {
    if (!expandedIndex.has(c)) expandedIndex.set(c, []);
    expandedIndex.get(c)!.push(u);
  }
}

export const SCHOOL_MAJOR_NAMES = new Set(Object.keys(school as Record<string, string[]>));
export const unlimitedJobCount = ugJobs.filter((u) => u.unlimited).length;
export const exactMatchedRowCount = ugJobs.filter((u) => u.exactCodes.length > 0).length;
export const expandedMatchedRowCount = ugJobs.filter((u) => u.expandedCodes.length > 0).length;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export interface MoatRow {
  code: string;
  name: string;
  isSchool: boolean;
  exactJobs: number;
  expandedJobs: number;
  classOnlyJobs: number;
  units: number;
  headcount: number;
  avgAccepted: number; // 平均每个岗位同时向多少个本科专业开放（含本专业）
  moatScore: number | null; // 样本为 0 时返回 null，不造 0 分
  restrictShare: number; // 附带额外门槛条件的岗位占比 0-100
  tagsTop: string[];
}

const moatCache = new Map<string, MoatRow>();

export function moatForCode(code: string): MoatRow {
  const cached = moatCache.get(code);
  if (cached) return cached;
  const name = nameByCode.get(code) || code;
  const ex = exactIndex.get(code) || [];
  const xp = expandedIndex.get(code) || [];
  const exIds = new Set(ex.map((u) => u.id));
  const units = new Set(xp.map((u) => u.unit)).size;
  const headcount = xp.reduce((s, u) => s + u.count, 0);
  const avgAccepted = xp.length ? xp.reduce((s, u) => s + u.expandedCodes.length, 0) / xp.length : 0;
  // 只有明确出现限制类标签才算附加门槛（教师资格/服务期/性别/党员/户籍/证书/语言）
  const restricted = xp.filter((u) => u.tags.length > 0).length;
  const restrictShare = xp.length ? Math.round((restricted / xp.length) * 100) : 0;
  // 护城河指数（0-100）= 机会广度（log 尺度，避免极端长尾）50% + 竞争排他度（每个坑的竞争专业越少越高）50%
  const breadth = clamp01(Math.log2(xp.length + 1) / Math.log2(61));
  const exclusivity = xp.length ? clamp01(1 - (avgAccepted - 1) / 10) : 0;
  const moatScore = xp.length >= 2 ? Math.round(100 * (0.5 * breadth + 0.5 * exclusivity)) : null;
  const tagCount = new Map<string, number>();
  for (const u of xp) for (const t of u.tags) tagCount.set(t, (tagCount.get(t) || 0) + 1);
  const tagsTop = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t);

  const out: MoatRow = {
    code, name, isSchool: SCHOOL_MAJOR_NAMES.has(name),
    exactJobs: ex.length, expandedJobs: xp.length, classOnlyJobs: xp.length - exIds.size,
    units, headcount, avgAccepted: +avgAccepted.toFixed(1),
    moatScore, restrictShare, tagsTop,
  };
  moatCache.set(code, out);
  return out;
}

export function moatRanking(scope: 'school' | 'all' = 'school'): MoatRow[] {
  const list = scope === 'school'
    ? Array.from(SCHOOL_MAJOR_NAMES).map((n) => moatForCode(codeByName.get(n) || '')).filter((m) => m.code)
    : catalogList.map(([c]) => moatForCode(c)).filter((m) => m.expandedJobs > 0);
  return list.sort((a, b) => b.expandedJobs - a.expandedJobs || (b.moatScore ?? 0) - (a.moatScore ?? 0) || a.code.localeCompare(b.code));
}

export interface CoMajor { code: string; name: string; coJobs: number; jaccard: number; jobOverlapPct: number }

export function coOccurrence(code: string, topN = 12): CoMajor[] {
  const mine = expandedIndex.get(code) || [];
  if (!mine.length) return [];
  const myIds = new Set(mine.map((u) => u.id));
  const counts = new Map<string, number>();
  for (const u of mine) {
    for (const c of u.expandedCodes) {
      if (c === code) continue;
      counts.set(c, (counts.get(c) || 0) + 1);
    }
  }
  return [...counts.entries()].map(([c, co]) => {
    const totalOther = (expandedIndex.get(c) || []).length;
    return {
      code: c, name: nameByCode.get(c) || c, coJobs: co,
      jaccard: +(co / Math.max(1, mine.length + totalOther - co)).toFixed(3),
      jobOverlapPct: Math.round((co / Math.max(1, mine.length)) * 100),
    };
  }).sort((a, b) => b.coJobs - a.coJobs || b.jaccard - a.jaccard).slice(0, topN);
}

/** 共现竞争网络（力导向 GraphPayload 兼容结构） */
export function competitionGraph(code: string) {
  const name = nameByCode.get(code) || code;
  const rawCo = coOccurrence(code, 22);
  const co = rawCo.filter((c) => c.coJobs >= 2);
  const showCo = co.length >= 4 ? co : rawCo.slice(0, Math.max(4, co.length));
  const nodes: { id: string; name: string; category: number; side: 'supply' | 'demand'; layer: 'macro'; value: number; symbolSize: number; meta: Record<string, string | number> }[] = [];
  const linksOut: { source: string; target: string; relation: string; weight: number; layer: 'macro' }[] = [];
  const focus = moatForCode(code);
  nodes.push({
    id: `m:${code}`, name, category: 0, side: 'supply', layer: 'macro', value: focus.expandedJobs,
    symbolSize: 36, meta: { 类型: '本专业', 岗位命中: focus.expandedJobs, 精确代码命中: focus.exactJobs, 护城河指数: focus.moatScore ?? '样本不足' },
  });
  for (const c of showCo) {
    const m = moatForCode(c.code);
    nodes.push({
      id: `m:${c.code}`, name: c.name, category: 1, side: 'supply', layer: 'macro', value: c.coJobs,
      symbolSize: Math.min(30, 14 + Math.sqrt(c.coJobs) * 2.2),
      meta: { 类型: '共现竞争专业', 共同可报岗位: c.coJobs, 占本专业岗位: `${c.jobOverlapPct}%`, 岗位集合Jaccard: c.jaccard, 对方总岗位数: m.expandedJobs },
    });
    linksOut.push({ source: `m:${code}`, target: `m:${c.code}`, relation: '同岗竞争', weight: Math.min(3, 0.5 + c.jaccard * 12), layer: 'macro' });
  }
  // 竞争专业之间的次级共现边，让网络有「簇」结构而不是纯星形
  for (let i = 0; i < showCo.length; i += 1) {
    for (let j = i + 1; j < showCo.length; j += 1) {
      const a = showCo[i], b = showCo[j];
      // 用两专业岗位集合交集（受限于 Top 列表，抽样重算太贵的跳过，直接按名称共现条件抽检共同行）
      const rowsA = expandedIndex.get(a.code) || [];
      let joint = 0;
      for (const r of rowsA) if (r.expandedCodes.includes(b.code)) joint += 1;
      if (joint >= 6) {
        linksOut.push({ source: `m:${a.code}`, target: `m:${b.code}`, relation: '共同可报', weight: +Math.min(1.6, joint / 30).toFixed(2), layer: 'macro' });
      }
    }
  }
  return {
    nodes, links: linksOut,
    categories: [
      { name: '焦点专业', color: '#3461f4' },
      { name: '共现竞争专业', color: '#e8843c' },
    ],
  };
}

/** 课程相似度（现有图谱口径） × 就业竞争重叠度（真实岗位共现 Jaccard）四象限 */
export function moatQuadrant(code: string) {
  const name = nameByCode.get(code) || code;
  const co = coOccurrence(code, 16);
  const coNames = new Set(co.map((c) => c.name));
  // 补充课程相似度高但未必同岗竞争的专业，让象限点分布有对角张力
  const candidates = new Map<string, string>();
  for (const c of co) candidates.set(c.name, c.code);
  // 同门类精选专业补充课程相似样本
  for (const [c, n] of catalogList) {
    if (candidates.size >= 38) break;
    if (n !== name && !candidates.has(n) && c.slice(0, 2) === code.slice(0, 2)) candidates.set(n, c);
  }
  const points: { name: string; code: string; courseSim: number; jobOverlap: number; coJobs: number; expandedJobs: number; tag: string }[] = [];
  const selfJobs = (expandedIndex.get(code) || []).length;
  for (const [otherName, otherCode] of candidates) {
    if (otherName === name || points.length >= 36) continue;
    const coJobs = otherCode ? co.find((x) => x.code === otherCode)?.coJobs ?? 0 : 0;
    const otherJobs = otherCode ? (expandedIndex.get(otherCode) || []).length : 0;
    const jobOverlap = coJobs / Math.max(1, selfJobs + otherJobs - coJobs);
    // 对非精选专业 pairSimilarity 按需确定性计算（已缓存）
    const courseSim = pairSimilarity(name, otherName).score;
    const jobPct = Math.round(jobOverlap * 1000) / 10;
    const tag = courseSim >= 0.45 && jobOverlap >= 0.25 ? '双高真内卷'
      : courseSim >= 0.45 ? '课程像·岗位错位'
        : jobOverlap >= 0.25 ? '跨界抢岗' : '低重叠参照';
    points.push({ name: otherName, code: otherCode, courseSim: +courseSim.toFixed(3), jobOverlap: jobPct, coJobs, expandedJobs: otherJobs, tag });
  }
  // 标记重点（共现最高的几个）供常显标签
  const highlight = new Set([...co.slice(0, 5).map((c) => c.name), ...points.filter((p) => p.tag === '双高真内卷').slice(0, 3).map((p) => p.name)]);
  return points.map((p) => ({ ...p, highlight: highlight.has(p.name) }));
}

export interface MoatDetail {
  summary: MoatRow;
  coMajors: CoMajor[];
  graph: ReturnType<typeof competitionGraph>;
  quadrant: ReturnType<typeof moatQuadrant>;
  sampleJobs: { id: string; unit: string; post: string; degree: string; count: number; majorReq: string; other: string; exact: boolean; tags: string[]; url: string; urlKind: 'row' | 'notice' }[];
  unlimitedCount: number;
  totalPublicJobs: number;
  exactRowTotal: number;
  expandedRowTotal: number;
}

export function moatDetail(key: string): MoatDetail {
  const code = nameByCode.has(key) ? key : (codeByName.get(key) || catalogList.find(([, n]) => n.includes(key))?.[0] || '080901');
  const xp = expandedIndex.get(code) || [];
  const exactSet = new Set((exactIndex.get(code) || []).map((u) => u.id));
  return {
    summary: moatForCode(code),
    coMajors: coOccurrence(code, 10),
    graph: competitionGraph(code),
    quadrant: moatQuadrant(code),
    sampleJobs: xp.slice(0, 30).map((u) => ({
      id: u.id, unit: u.unit, post: u.post, degree: u.degree, count: u.count,
      majorReq: u.majorReq, other: u.other, exact: exactSet.has(u.id), tags: u.tags, url: u.url, urlKind: u.urlKind,
    })),
    unlimitedCount: unlimitedJobCount,
    totalPublicJobs: ugJobs.length,
    exactRowTotal: exactMatchedRowCount,
    expandedRowTotal: expandedMatchedRowCount,
  };
}

/** 统招资格门槛 × 本校公开课程摘录支撑（公开证据口径） */
export interface BarrierStat {
  key: string;
  label: string;
  jobs: number;
  pct: number;
  kind: '资格/能力' | '身份/政策';
  hint: string;
  supportCourses: string[];
  supportMajors: string[];
}

const BARRIER_DEFS: { key: string; label: string; re: RegExp; kind: '资格/能力' | '身份/政策'; courseRe?: RegExp; hint: string }[] = [
  { key: 'teacher-cert', label: '教师资格证', re: /教师资格证/, kind: '资格/能力', courseRe: /教育学|心理学|教学法|教师口语|课程与教学|学科教学|教育心理学|教师职业道德/, hint: '岗位第一大资格门槛；需在课外补充教育学/心理学与试讲训练（公开摘录仅列主要专业课，不代表学校未开设）' },
  { key: 'fresh', label: '应届/择业期身份', re: /高校毕业生|应届/, kind: '身份/政策', hint: '政策性窗口条件，课程无法改变；大三下即需启动备考节奏' },
  { key: 'service', label: '最低服务期限', re: /最低服务期限|服务期限/, kind: '身份/政策', hint: '履约约束（常见 5 年），职业选择前须向学生充分告知' },
  { key: 'gender', label: '性别限定', re: /限男性|限女性/, kind: '身份/政策', hint: '公告附加限制条件，客观统计呈现，不作评价' },
  { key: 'grassroots', label: '定向/基层/退役经历', re: /定向招聘|服务基层|退役|志愿者|随军家属|工作经历|教学经历/, kind: '身份/政策', hint: '需通过基层项目、退役士兵通道或实习实践经历提前布局' },
  { key: 'party', label: '中共党员', re: /党员/, kind: '资格/能力', courseRe: /马克思主义|思想政治|思想道德|党史|中国近现代史|毛概|毛泽东|新时代|思政/, hint: '发展党员有严格组织程序与周期，宜早做规划；思政课程提供理论基础但不等同于入党资格' },
  { key: 'accounting', label: '会计/职业资格职称', re: /会计.*(资格|初级|中级|职称)|初级会计|注册会计师|资格证|执业资格|职称/, kind: '资格/能力', courseRe: /会计|财务|审计|税法|经济法/, hint: '课程可覆盖专业知识，考证辅导与实务训练需课外叠加' },
  { key: 'english', label: '外语/CET 等级', re: /四级|六级|CET|英语.{0,4}级/i, kind: '资格/能力', courseRe: /英语|外语|视听说|口语|翻译|阅读/, hint: '通识英语与专业英语可支撑基础，四六级需专门题型训练' },
  { key: 'putonghua', label: '普通话等级', re: /普通话/, kind: '资格/能力', courseRe: /普通话|语音|教师口语|朗读|演讲|口才|播音/, hint: '频次不高但门槛明确，可通过语言艺术/口语训练模块解决' },
  { key: 'law', label: '法律职业资格', re: /法律职业资格/, kind: '资格/能力', courseRe: /法律|法学|民法|刑法|宪法|行政法|商法/, hint: '通过率门槛高，需系统性法学主干课与长周期备考' },
];

let barrierCache: BarrierStat[] | null = null;
export function qualificationBarriers(): BarrierStat[] {
  if (barrierCache) return barrierCache;
  const schoolCourses: { major: string; course: string }[] = [];
  for (const [major, v] of Object.entries(school as Record<string, string[]>)) {
    const parts = (v[1] || '').replace(/等(课程)?$/, '').split(/[、，,；;]\s*(?:以及)?/).map((s) => s.trim()).filter(Boolean);
    for (const course of parts) schoolCourses.push({ major, course });
  }
  barrierCache = BARRIER_DEFS.map((d) => {
    const hit = ugJobs.filter((u) => d.re.test(u.other));
    const matched = d.courseRe ? schoolCourses.filter((c) => d.courseRe!.test(c.course)) : [];
    const courseSet = [...new Set(matched.map((c) => c.course))];
    const majorSet = [...new Set(matched.map((c) => c.major))];
    return {
      key: d.key, label: d.label, jobs: hit.length, pct: +((hit.length / ugJobs.length) * 100).toFixed(1),
      kind: d.kind, hint: d.hint, supportCourses: courseSet.slice(0, 12), supportMajors: majorSet.slice(0, 8),
    };
  });
  return barrierCache;
}

export function schoolMajorNames(): string[] {
  return Array.from(SCHOOL_MAJOR_NAMES);
}
