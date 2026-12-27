/**
 * 公开证据口径：石家庄 2026 统招岗位（2,371 条）与本校 37 专业公开课程（school.json）
 * 红线：
 *  1. 本科专业匹配只看「本科」段（兼容本科/研究生前后任意顺序），支持 6 位专业代码 + 4 位专业类代码（（0809））；
 *  2. 「精确命中（6 位代码）」与「扩展命中（含 4 位专业类）」分列展示，绝不混为一个数字；
 *  3. 「不限专业」岗位单独统计，不分摊进任一专业的护城河分；
 *  4. 全部指标本地确定性计算，可回溯到具体岗位 ID、单位、本科段截取文本与原文链接；
 *  5. 外部导入的国考/省考/往年职位表单独存库，仅在显式勾选纳入时参与，绝不混入 2,371 基线口径。
 */
import catalog from '../../public/evidence/catalog.json';
import school from '../../public/evidence/school.json';
import jobs from '../../public/evidence/jobs.json';
import links from '../../public/evidence/links.json';
import { pairSimilarity, similarityMatrix } from './graph';
import { listImportedJobRecords, type ImportedJobRecord } from './job-import-store';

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

export type JobSector = 'all' | 'edu' | 'med' | 'mgmt' | 'tech';

export const SECTOR_OPTIONS: { key: JobSector; label: string; desc: string }[] = [
  { key: 'all', label: '全部统招口径', desc: '2,371 条全量（含教师、医疗等编制岗，师范/医学类天然占优）' },
  { key: 'edu', label: '教育教学岗', desc: '教师、辅导员、教研及教育单位岗位（通常要求教师资格证）' },
  { key: 'med', label: '医疗卫生岗', desc: '医师、护士、医技、公共卫生等岗位（通常要求执业/卫生资格）' },
  { key: 'mgmt', label: '综合管理岗', desc: '岗位类别为管理类及综合管理职能岗位' },
  { key: 'tech', label: '其他专技岗', desc: '除教育、医疗外的专业技术岗位（信息、工程、财务、农林等）' },
];

/** 石家庄市人社局 2026 统招官方招聘公告页 */
export const OFFICIAL_NOTICE_URL = 'https://rsj.sjz.gov.cn/columns/cb3d71c6-1f88-4881-99e5-3ca252d801b0/202602/05/7a0b5bc0-3c38-4c0a-b742-69b9644acdf1.html';

export const PARSER_META = {
  version: 'ug-parser-v3.2-20261225',
  snapshotName: '石家庄市2026年事业单位公开招聘岗位信息表（本地公开证据快照）',
  snapshotDate: '2026-02-05',
  snapshotUrl: OFFICIAL_NOTICE_URL,
  ruleSummary: '仅截取「本科」至「研究生」（若有）之间的文本段；6~7位代码（含TK后缀）与括号内4位专业类代码（按教育部目录展开）分别建索引；「不限专业」单独统计；教师岗/医疗岗/管理岗/其他专技岗按岗位名称与单位关键词分层。',
};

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

export function buildUGJob(row: string[]): UGJob {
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

const MED_RE = /医师|护士|药师|校医|医疗|医院|卫生|疾控|预防|保健|病理|麻醉|影像|检验|康复|中医|临床|超声|口腔|护理|法医|输血|急救/;
const EDU_RE = /教师|讲师|辅导员|助教|教授|研究员|学校|幼儿园|中学|小学|教育|教学|党校|教研室|体育局?学校/;
export function classifySector(post: string, unit: string, other = '', catHint = ''): Exclude<JobSector, 'all'> {
  if (catHint) {
    if (/教育/.test(catHint)) return 'edu';
    if (/卫生|医疗|健康/.test(catHint)) return 'med';
    if (/综合|管理/.test(catHint) && !/^专技|^管理[A-Z]?$/.test(catHint)) return 'mgmt';
  }
  if (catHint.startsWith('管理') || catHint === '管理') return 'mgmt';
  const t = `${post} ${unit}`;
  if (/校医|医师|护士|药师|卫生专技/.test(post)) return 'med';
  if (EDU_RE.test(post) || /教育局|教体局/.test(unit) && !/教师进修/.test(unit)) return 'edu';
  if (MED_RE.test(t)) return 'med';
  if (/^管理[A-Z]?$|^管理$/.test(post) || /综合管理|办公室|行政管理|会计|财务|审计|出纳|档案管理/.test(post)) return 'mgmt';
  if (/专技/.test(post)) return 'tech';
  return 'tech';
}

export function sectorOf(u: UGJob): Exclude<JobSector, 'all'> {
  return classifySector(u.post, u.unit, u.other);
}

export const SECTOR_LABEL: Record<Exclude<JobSector, 'all'>, string> = {
  edu: '教育教学岗', med: '医疗卫生岗', mgmt: '综合管理岗', tech: '其他专技岗',
};

interface SectorPool {
  list: UGJob[];
  exactIndex: Map<string, UGJob[]>;
  expandedIndex: Map<string, UGJob[]>;
  unlimitedCount: number;
  exactRowTotal: number;
  expandedRowTotal: number;
}

const poolCache = new Map<JobSector, SectorPool>();
function poolFor(sector: JobSector): SectorPool {
  const hit = poolCache.get(sector);
  if (hit) return hit;
  const list = sector === 'all' ? ugJobs : ugJobs.filter((u) => sectorOf(u) === sector);
  const exactIndex = new Map<string, UGJob[]>();
  const expandedIndex = new Map<string, UGJob[]>();
  for (const u of list) {
    for (const c of u.exactCodes) {
      if (!exactIndex.has(c)) exactIndex.set(c, []);
      exactIndex.get(c)!.push(u);
    }
    for (const c of u.expandedCodes) {
      if (!expandedIndex.has(c)) expandedIndex.set(c, []);
      expandedIndex.get(c)!.push(u);
    }
  }
  const p: SectorPool = {
    list, exactIndex, expandedIndex,
    unlimitedCount: list.filter((u) => u.unlimited).length,
    exactRowTotal: list.filter((u) => u.exactCodes.length > 0).length,
    expandedRowTotal: list.filter((u) => u.expandedCodes.length > 0).length,
  };
  poolCache.set(sector, p);
  return p;
}

export const SCHOOL_MAJOR_NAMES = new Set(Object.keys(school as Record<string, string[]>));
export const unlimitedJobCount = poolFor('all').unlimitedCount;
export const exactMatchedRowCount = poolFor('all').exactRowTotal;
export const expandedMatchedRowCount = poolFor('all').expandedRowTotal;

export function sectorSummary(): { key: JobSector; label: string; rows: number; headcount: number; sharePct: number }[] {
  const allPool = poolFor('all');
  return [
    { key: 'all' as JobSector, label: '全部统招口径', rows: allPool.list.length, headcount: allPool.list.reduce((s, u) => s + u.count, 0), sharePct: 100 },
    ...(['edu', 'med', 'mgmt', 'tech'] as const).map((k) => {
      const p = poolFor(k);
      return { key: k as JobSector, label: SECTOR_LABEL[k], rows: p.list.length, headcount: p.list.reduce((s, u) => s + u.count, 0), sharePct: +((p.list.length / ugJobs.length) * 100).toFixed(1) };
    }),
  ];
}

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
  avgAccepted: number;
  moatScore: number | null;
  restrictShare: number;
  tagsTop: string[];
  sector?: JobSector;
  breadth?: number;      // 机会广度 0-100（公式拆解用）
  exclusivity?: number;  // 竞争排他度 0-100
}

const moatCache = new Map<string, MoatRow>();
const moatDetailCache = new Map<string, MoatDetail>();

export function moatForCode(code: string, sector: JobSector = 'all'): MoatRow {
  const key = `${sector}|${code}`;
  const cached = moatCache.get(key);
  if (cached) return cached;
  const pool = poolFor(sector);
  const name = nameByCode.get(code) || code;
  const ex = pool.exactIndex.get(code) || [];
  const xp = pool.expandedIndex.get(code) || [];
  const exIds = new Set(ex.map((u) => u.id));
  const units = new Set(xp.map((u) => u.unit)).size;
  const headcount = xp.reduce((s, u) => s + u.count, 0);
  const avgAccepted = xp.length ? xp.reduce((s, u) => s + u.expandedCodes.length, 0) / xp.length : 0;
  const restricted = xp.filter((u) => u.tags.length > 0).length;
  const restrictShare = xp.length ? Math.round((restricted / xp.length) * 100) : 0;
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
    sector, breadth: Math.round(breadth * 1000) / 10, exclusivity: Math.round(exclusivity * 1000) / 10,
  };
  moatCache.set(key, out);
  return out;
}

export function moatRanking(scope: 'school' | 'all' = 'school', sector: JobSector = 'all'): MoatRow[] {
  const list = scope === 'school'
    ? Array.from(SCHOOL_MAJOR_NAMES).map((n) => moatForCode(codeByName.get(n) || '', sector)).filter((m) => m.code)
    : catalogList.map(([c]) => moatForCode(c, sector)).filter((m) => m.expandedJobs > 0);
  return list.sort((a, b) => b.expandedJobs - a.expandedJobs || (b.moatScore ?? 0) - (a.moatScore ?? 0) || a.code.localeCompare(b.code));
}

export interface CoMajor { code: string; name: string; coJobs: number; jaccard: number; jobOverlapPct: number }

export function coOccurrence(code: string, topN = 12, sector: JobSector = 'all'): CoMajor[] {
  const pool = poolFor(sector);
  const mine = pool.expandedIndex.get(code) || [];
  if (!mine.length) return [];
  const counts = new Map<string, number>();
  for (const u of mine) {
    for (const c of u.expandedCodes) {
      if (c === code) continue;
      counts.set(c, (counts.get(c) || 0) + 1);
    }
  }
  return [...counts.entries()].map(([c, co]) => {
    const totalOther = (pool.expandedIndex.get(c) || []).length;
    return {
      code: c, name: nameByCode.get(c) || c, coJobs: co,
      jaccard: +(co / Math.max(1, mine.length + totalOther - co)).toFixed(3),
      jobOverlapPct: Math.round((co / Math.max(1, mine.length)) * 100),
    };
  }).sort((a, b) => b.coJobs - a.coJobs || b.jaccard - a.jaccard).slice(0, topN);
}

export function competitionGraph(code: string, sector: JobSector = 'all') {
  const pool = poolFor(sector);
  const name = nameByCode.get(code) || code;
  const rawCo = coOccurrence(code, 22, sector);
  const co = rawCo.filter((c) => c.coJobs >= 2);
  const showCo = co.length >= 4 ? co : rawCo.slice(0, Math.max(4, co.length));
  const nodes: { id: string; name: string; category: number; side: 'supply' | 'demand'; layer: 'macro'; value: number; symbolSize: number; meta: Record<string, string | number> }[] = [];
  const linksOut: { source: string; target: string; relation: string; weight: number; layer: 'macro' }[] = [];
  const focus = moatForCode(code, sector);
  nodes.push({
    id: `m:${code}`, name, category: 0, side: 'supply', layer: 'macro', value: focus.expandedJobs,
    symbolSize: 36, meta: { 类型: '本专业', 岗位命中: focus.expandedJobs, 精确代码命中: focus.exactJobs, 护城河指数: focus.moatScore ?? '样本不足' },
  });
  for (const c of showCo) {
    const m = moatForCode(c.code, sector);
    nodes.push({
      id: `m:${c.code}`, name: c.name, category: 1, side: 'supply', layer: 'macro', value: c.coJobs,
      symbolSize: Math.min(30, 14 + Math.sqrt(c.coJobs) * 2.2),
      meta: { 类型: '共现竞争专业', 共同可报岗位: c.coJobs, 占本专业岗位: `${c.jobOverlapPct}%`, 岗位集合Jaccard: c.jaccard, 对方总岗位数: m.expandedJobs },
    });
    linksOut.push({ source: `m:${code}`, target: `m:${c.code}`, relation: '同岗竞争', weight: Math.min(3, 0.5 + c.jaccard * 12), layer: 'macro' });
  }
  for (let i = 0; i < showCo.length; i += 1) {
    for (let j = i + 1; j < showCo.length; j += 1) {
      const a = showCo[i], b = showCo[j];
      const rowsA = pool.expandedIndex.get(a.code) || [];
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

export function moatQuadrant(code: string, sector: JobSector = 'all') {
  const pool = poolFor(sector);
  const name = nameByCode.get(code) || code;
  const co = coOccurrence(code, 16, sector);
  const candidates = new Map<string, string>();
  for (const c of co) candidates.set(c.name, c.code);
  for (const [c, n] of catalogList) {
    if (candidates.size >= 38) break;
    if (n !== name && !candidates.has(n) && c.slice(0, 2) === code.slice(0, 2)) candidates.set(n, c);
  }
  const points: { name: string; code: string; courseSim: number; jobOverlap: number; coJobs: number; expandedJobs: number; tag: string }[] = [];
  const selfJobs = (pool.expandedIndex.get(code) || []).length;
  for (const [otherName, otherCode] of candidates) {
    if (otherName === name || points.length >= 36) continue;
    const coJobs = otherCode ? co.find((x) => x.code === otherCode)?.coJobs ?? 0 : 0;
    const otherJobs = otherCode ? (pool.expandedIndex.get(otherCode) || []).length : 0;
    const jobOverlap = coJobs / Math.max(1, selfJobs + otherJobs - coJobs);
    const courseSim = pairSimilarity(name, otherName).score;
    const jobPct = Math.round(jobOverlap * 1000) / 10;
    const tag = courseSim >= 0.45 && jobOverlap >= 0.25 ? '双高真内卷'
      : courseSim >= 0.45 ? '课程像·岗位错位'
        : jobOverlap >= 0.25 ? '跨界抢岗' : '低重叠参照';
    points.push({ name: otherName, code: otherCode, courseSim: +courseSim.toFixed(3), jobOverlap: jobPct, coJobs, expandedJobs: otherJobs, tag });
  }
  const highlight = new Set([...co.slice(0, 5).map((c) => c.name), ...points.filter((p) => p.tag === '双高真内卷').slice(0, 3).map((p) => p.name)]);
  return points.map((p) => ({ ...p, highlight: highlight.has(p.name) }));
}

export interface MoatDetail {
  summary: MoatRow;
  coMajors: CoMajor[];
  graph: ReturnType<typeof competitionGraph>;
  quadrant: ReturnType<typeof moatQuadrant>;
  sampleJobs: { id: string; unit: string; post: string; degree: string; count: number; majorReq: string; other: string; exact: boolean; tags: string[]; url: string; urlKind: 'row' | 'notice'; ugText: string; classCodes: string[]; exactCodes: string[]; sector: string }[];
  unlimitedCount: number;
  totalPublicJobs: number;
  exactRowTotal: number;
  expandedRowTotal: number;
  sector: JobSector;
  sectorLabel: string;
  sectorStats: { sector: JobSector; label: string; count: number; moatScore: number | null }[];
  sectorTotals: ReturnType<typeof sectorSummary>;
  formula: { breadth: number; exclusivity: number; weightBreadth: number; weightExclusivity: number; minSamples: number; avgAcceptedRaw: number; weightedMeanRaw: number; note: string };
  parserMeta: typeof PARSER_META;
}

export function moatDetail(key: string, sector: JobSector = 'all'): MoatDetail {
  const validSector = SECTOR_OPTIONS.some((s) => s.key === sector) ? sector : 'all';
  const code = nameByCode.has(key) ? key : (codeByName.get(key) || catalogList.find(([, n]) => n.includes(key))?.[0] || '080901');
  const cacheKey = `${code}|${validSector}`;
  const cached = moatDetailCache.get(cacheKey);
  if (cached) return cached;
  const pool = poolFor(validSector);
  const xp = pool.expandedIndex.get(code) || [];
  const exactSet = new Set((pool.exactIndex.get(code) || []).map((u) => u.id));
  const s = moatForCode(code, validSector);
  const breadthRaw = clamp01(Math.log2(xp.length + 1) / Math.log2(61));
  const exclRaw = xp.length ? clamp01(1 - (s.avgAccepted - 1) / 10) : 0;
  const out: MoatDetail = {
    summary: s,
    coMajors: coOccurrence(code, 10, validSector),
    graph: competitionGraph(code, validSector),
    quadrant: moatQuadrant(code, validSector),
    sampleJobs: xp.slice(0, 30).map((u) => ({
      id: u.id, unit: u.unit, post: u.post, degree: u.degree, count: u.count,
      majorReq: u.majorReq, other: u.other, exact: exactSet.has(u.id), tags: u.tags, url: u.url, urlKind: u.urlKind,
      ugText: u.ugText, classCodes: u.classCodes, exactCodes: u.exactCodes,
      sector: SECTOR_LABEL[sectorOf(u)],
    })),
    unlimitedCount: pool.unlimitedCount,
    totalPublicJobs: pool.list.length,
    exactRowTotal: pool.exactRowTotal,
    expandedRowTotal: pool.expandedRowTotal,
    sector: validSector,
    sectorLabel: SECTOR_OPTIONS.find((x) => x.key === validSector)?.label || '全部统招口径',
    sectorStats: SECTOR_OPTIONS.map((so) => ({
      sector: so.key, label: so.label,
      count: (poolFor(so.key).expandedIndex.get(code) || []).length,
      moatScore: moatForCode(code, so.key).moatScore,
    })),
    sectorTotals: sectorSummary(),
    formula: {
      breadth: Math.round(breadthRaw * 1000) / 10,
      exclusivity: Math.round(exclRaw * 1000) / 10,
      weightBreadth: 0.5, weightExclusivity: 0.5, minSamples: 2,
      avgAcceptedRaw: xp.length ? +(xp.reduce((s, u) => s + u.expandedCodes.length, 0) / xp.length).toFixed(3) : 0,
      weightedMeanRaw: +((breadthRaw + exclRaw) / 2).toFixed(4),
      note: '护城河指数 = 100 × (0.5 × 机会广度 + 0.5 × 竞争排他度)；机会广度 = log2(命中岗位数+1)/log2(61)，竞争排他度 = 1 - (平均每岗同时开放的专业数 - 1)/10（截断在 0–1）。命中岗位不足 2 条时不打分。',
    },
    parserMeta: PARSER_META,
  };
  moatDetailCache.set(cacheKey, out);
  return out;
}

/** 统招资格门槛 × 本校公开课程摘录支撑 */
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

/* ================= 学生个人可报岗位与硬条件过滤（公开证据口径） ================= */

export interface StudentProfileInput {
  majorKey: string;
  certs: string[]; // teacherCert, cet4, cet6, puter2, putonghua, putonghua2a, law, medical, accounting
  isFresh: boolean;
  isParty: boolean;
  gender?: 'male' | 'female' | '';
  hasLocalHukou?: boolean;
  sector?: JobSector;
  includeImported?: boolean;
  courses?: string[];
}

export interface EligibilityResult {
  majorCode: string;
  majorName: string;
  poolTotal: number;
  poolNote: string;
  majorMatchedRows: number;
  majorMatchedHeadcount: number;
  eligibleRows: number;
  eligibleHeadcount: number;
  eligibleBreakdown: { exact: number; classOnly: number; unlimited: number };
  excludedByReason: { key: string; label: string; count: number; kind: 'hard' | 'policy' }[];
  unlockOpportunities: { key: string; label: string; actionHint: string; currentEligible: number; afterEligible: number; unlockRows: number }[];
  softWarnings: { label: string; count: number }[];
  matchedJobs: { id: string; unit: string; post: string; count: number; matchKind: string; sectorLabel: string; ugText: string; other: string; url: string; urlKind: 'row' | 'notice'; sourceLabel: string; softNotes: string[] }[];
  topSectors: { label: string; count: number }[];
  generatedAt: string;
}

export interface PoolItem extends UGJob {
  sourceLabel: string;
  catHint: string;
}

const GRAD_ONLY_DEGREE = /^\s*(研究生|硕士|博士)|硕士研究生|博士研究生/;

function degreeForUG(degree: string): boolean {
  if (GRAD_ONLY_DEGREE.test(degree) && !/本科/.test(degree)) return false;
  return true;
}

/** 判断某岗位对该学生硬条件是否可报；返回 null 表示可报，否则返回阻断原因 key */
const CONDITION_CHECKS: {
  key: string; label: string; kind: 'hard' | 'policy';
  has: (s: StudentProfileInput) => boolean;
  re: RegExp; labelFn: () => string; hint?: string;
}[] = [
  { key: 'teacherCert', label: '教师资格证', kind: 'hard', has: (s) => s.certs.includes('teacherCert'), re: /教师资格证/, labelFn: () => '需教师资格证（且非入职后取得）', hint: '取得教师资格证' },
  { key: 'cet6', label: '英语六级', kind: 'hard', has: (s) => s.certs.includes('cet6'), re: /六级|CET-?6/i, labelFn: () => '需英语六级/CET-6', hint: '考取英语六级证书' },
  { key: 'cet4', label: '英语四级', kind: 'hard', has: (s) => s.certs.includes('cet4') || s.certs.includes('cet6'), re: /四级|CET-?4/i, labelFn: () => '需英语四级/CET-4', hint: '考取英语四级证书' },
  { key: 'puter2', label: '计算机二级', kind: 'hard', has: (s) => s.certs.includes('puter2'), re: /计算机.{0,4}二级|二级.{0,4}(计算机|office|考试)/i, labelFn: () => '需计算机二级证书', hint: '考取计算机二级证书' },
  { key: 'putonghua', label: '普通话证书', kind: 'hard', has: (s) => s.certs.includes('putonghua') || s.certs.includes('putonghua2a'), re: /普通话/, labelFn: () => '需普通话等级证书', hint: '取得普通话等级证书（二甲同时满足二乙）' },
  { key: 'medical', label: '医师/护士执业资格', kind: 'hard', has: (s) => s.certs.includes('medical'), re: /执业医师|护士执业|护士资格|医师资格/, labelFn: () => '需医师/护士执业资格', hint: '取得医师或护士执业资格' },
  { key: 'law', label: '法律职业资格', kind: 'hard', has: (s) => s.certs.includes('law'), re: /法律职业资格/, labelFn: () => '需法律职业资格证', hint: '通过国家统一法律职业资格考试' },
  { key: 'party', label: '中共党员身份', kind: 'policy', has: (s) => s.isParty, re: /中共党员|党员/, labelFn: () => '政治面貌限中共党员', hint: '发展为中共党员（政治面貌条件）' },
  { key: 'fresh', label: '应届毕业生身份', kind: 'policy', has: (s) => s.isFresh, re: /高校毕业生|应届/, labelFn: () => '限应届/择业期内高校毕业生', hint: '确认应届/择业期身份（公告对高校毕业生含择业期的界定以原文为准）' },
];

/* ---- 位掩码资格判定：把 9 项资格/身份条件 + 性别(2) + 户籍编码为 12 位整数 ----
 * 岗位的 testMask 表示「该岗位考核哪些条件」（教师资格证入职后豁免已在预计算中剔除）；
 * 学生的 lackMask 表示「该学生缺失哪些条件」。`(testMask & lackMask) !== 0` 与逐项正则判断严格等价，
 * 最低置位 bit 即原顺序下的首个阻断原因。正则只在预计算每个岗位时跑一次，学生查询零正则。 */
const TEACHER_EXEMPT_RE = /入职后|聘用后|试用期内|上岗后|一年内取得|两年内取得|报名时不作要求/;
const TEACHER_PAID_RE = /报名时已取得/;
const MALE_ONLY_RE = /限男性/;
const FEMALE_ONLY_RE = /限女性/;
const HUKOU_RE = /户籍|生源/;
const SOFT_SERVICE_RE = /最低服务期限|服务期限/;
const SOFT_GRASS_RE = /定向招聘|服务基层|退役|志愿者|随军家属|工作经历|教学经历/;
const SOFT_QUAL_RE = /执业资格|职称|职业资格/;
const SOFT_QUAL_EXCLUDE_RE = /执业医师|护士/;

type FailInfo = { key: string; label: string; kind: 'hard' | 'policy' };
const BIT_FAIL: FailInfo[] = [
  ...CONDITION_CHECKS.map((c) => ({ key: c.key, label: c.label, kind: c.kind })),
  { key: 'gender', label: '性别限定（该岗限男性）', kind: 'policy' },
  { key: 'gender', label: '性别限定（该岗限女性）', kind: 'policy' },
  { key: 'hukou', label: '户籍/生源地限制（非本地生源）', kind: 'policy' },
];

function computeLackMask(s: StudentProfileInput): number {
  let mask = 0;
  for (let i = 0; i < CONDITION_CHECKS.length; i += 1) {
    if (!CONDITION_CHECKS[i].has(s)) mask |= (1 << i);
  }
  if (s.gender === 'female') mask |= (1 << 9);
  if (s.gender === 'male') mask |= (1 << 10);
  if (s.hasLocalHukou === false) mask |= (1 << 11);
  return mask;
}

type EligMeta = {
  testMask: number;
  degreeOk: boolean;
  sectorKey: Exclude<JobSector, 'all'>;
  sectorLabel: string;
  notes: string[];
};
const eligMetaWeak = new WeakMap<PoolItem, EligMeta>();

function eligMeta(u: PoolItem): EligMeta {
  const hit = eligMetaWeak.get(u);
  if (hit) return hit;
  let testMask = 0;
  for (let i = 0; i < CONDITION_CHECKS.length; i += 1) {
    const c = CONDITION_CHECKS[i];
    if (c.re.test(u.other)) {
      if (c.key === 'teacherCert' && TEACHER_EXEMPT_RE.test(u.other) && !TEACHER_PAID_RE.test(u.other)) continue;
      testMask |= (1 << i);
    }
  }
  if (MALE_ONLY_RE.test(u.other)) testMask |= (1 << 9);
  if (FEMALE_ONLY_RE.test(u.other)) testMask |= (1 << 10);
  if (HUKOU_RE.test(u.other)) testMask |= (1 << 11);
  const notes: string[] = [];
  if (SOFT_SERVICE_RE.test(u.other)) notes.push('有最低服务期约束');
  if (SOFT_GRASS_RE.test(u.other)) notes.push('含定向/基层/经历类条件，需核对原文');
  if (SOFT_QUAL_RE.test(u.other) && !SOFT_QUAL_EXCLUDE_RE.test(u.other)) notes.push('需核对职业资格/职称要求');
  const sectorKey = classifySector(u.post, u.unit, u.other, u.catHint);
  const out: EligMeta = {
    testMask,
    degreeOk: degreeForUG(u.degree),
    sectorKey,
    sectorLabel: SECTOR_LABEL[sectorKey],
    notes,
  };
  eligMetaWeak.set(u, out);
  return out;
}

function majorMatchKind(u: PoolItem, code: string): '精确代码命中' | '专业类扩展命中' | '不限专业' | null {
  if (u.exactCodes.includes(code)) return '精确代码命中';
  if (u.expandedCodes.includes(code)) return '专业类扩展命中';
  if (u.unlimited) return '不限专业';
  return null;
}

let basePoolCache: PoolItem[] | null = null;
function getBasePool(): PoolItem[] {
  if (!basePoolCache) basePoolCache = ugJobs.map((u) => ({ ...u, sourceLabel: '石家庄2026统招', catHint: '' }));
  return basePoolCache;
}

let importedPoolCache: PoolItem[] | null = null;
let importedPoolStamp = '';

function importedPool(): PoolItem[] {
  const recs = listImportedJobRecords();
  const stamp = `${recs.length}|${recs[0]?.batchId || ''}|${recs[recs.length - 1]?.batchId || ''}`;
  if (importedPoolCache && importedPoolStamp === stamp) return importedPoolCache;
  const out: PoolItem[] = recs.map((r: ImportedJobRecord) => {
    const base = buildUGJob(r.row);
    const url = /^https?:\/\//.test(r.noticeUrl) ? r.noticeUrl : base.url;
    return {
      ...base,
      url,
      urlKind: /^https?:\/\//.test(r.noticeUrl) ? 'notice' as const : base.urlKind,
      sourceLabel: `${r.sourceName}（${r.year}·${r.region}）`,
      catHint: r.catHint,
    };
  });
  importedPoolCache = out;
  importedPoolStamp = stamp;
  return out;
}

export function studentEligibility(input: StudentProfileInput): EligibilityResult {
  const sector: JobSector = SECTOR_OPTIONS.some((s) => s.key === input.sector) ? (input.sector as JobSector) : 'all';
  const code = nameByCode.has(input.majorKey) ? input.majorKey : (codeByName.get(input.majorKey) || '080901');
  const majorName = nameByCode.get(code) || code;
  const baseItems = getBasePool();
  const impItems = input.includeImported ? importedPool() : [];
  const combined = impItems.length ? [...impItems, ...baseItems] : baseItems; // 勾选并入外部导入时，导入岗位排池首
  const filtered = sector === 'all' ? combined : combined.filter((u) => eligMeta(u).sectorKey === sector);

  const lackMask = computeLackMask(input);
  let majorMatchedRows = 0, majorMatchedHeadcount = 0, gradExcluded = 0;
  let exact = 0, classOnly = 0, unlimited = 0;
  const failMap = new Map<string, { label: string; kind: 'hard' | 'policy'; count: number; ruleKey?: string }>();
  const softMap = new Map<string, number>();
  const passed: { u: PoolItem; matchKind: string; sectorLabel: string; notes: string[] }[] = [];
  const matched: { m: EligMeta }[] = [];
  const sectorCount = new Map<string, number>();

  for (const u of filtered) {
    const m = eligMeta(u);
    if (!m.degreeOk) { gradExcluded += 1; continue; }
    const mk = majorMatchKind(u, code);
    if (!mk) continue;
    majorMatchedRows += 1;
    majorMatchedHeadcount += u.count;
    if (mk === '精确代码命中') exact += 1;
    else if (mk === '专业类扩展命中') classOnly += 1;
    else unlimited += 1;
    matched.push({ m });

    const failedBits = m.testMask & lackMask;
    if (failedBits) {
      // 最低置位 bit = 原硬条件循环顺序下的首个阻断原因
      const b = 31 - Math.clz32(failedBits & -failedBits);
      const info = BIT_FAIL[b];
      const prev = failMap.get(info.key);
      if (prev) prev.count += 1;
      else failMap.set(info.key, { label: info.label, kind: info.kind, count: 1, ruleKey: info.key });
    } else {
      passed.push({ u, matchKind: mk, sectorLabel: m.sectorLabel, notes: m.notes });
      sectorCount.set(m.sectorLabel, (sectorCount.get(m.sectorLabel) || 0) + 1);
      for (const n of m.notes) softMap.set(n, (softMap.get(n) || 0) + 1);
    }
  }

  // 「补哪一项最能解锁岗位」：在预匹配的候选集上用掩码重算，无正则扫描
  const eligibleNow = passed.length;
  const unlockDefs: { key: string; label: string; actionHint: string; apply: (s: StudentProfileInput) => StudentProfileInput }[] = [
    { key: 'teacherCert', label: '教师资格证', actionHint: '考取教师资格证（笔试+面试+认定，通常需 8–12 个月）', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'teacherCert'])] }) },
    { key: 'cet4', label: '英语四级', actionHint: '通过大学英语四级（CET-4）', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'cet4'])] }) },
    { key: 'cet6', label: '英语六级', actionHint: '通过大学英语六级（CET-6）', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'cet6'])] }) },
    { key: 'puter2', label: '计算机二级', actionHint: '考取全国计算机等级考试二级证书', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'puter2'])] }) },
    { key: 'putonghua', label: '普通话证书', actionHint: '参加普通话水平测试取得等级证书', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'putonghua', 'putonghua2a'])] }) },
    { key: 'medical', label: '医师/护士执业资格', actionHint: '取得相应执业资格（需符合医学类报考专业条件）', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'medical'])] }) },
    { key: 'law', label: '法律职业资格', actionHint: '通过国家统一法律职业资格考试', apply: (s) => ({ ...s, certs: [...new Set([...s.certs, 'law'])] }) },
    { key: 'party', label: '中共党员身份', actionHint: '按党章程序申请入党并转正（周期较长）', apply: (s) => ({ ...s, isParty: true }) },
  ];
  const unlockOpportunities = unlockDefs
    .map((d) => {
      const nextLack = computeLackMask(d.apply(input));
      let after = 0;
      for (const it of matched) if (!(it.m.testMask & nextLack)) after += 1;
      return { key: d.key, label: d.label, actionHint: d.actionHint, currentEligible: eligibleNow, afterEligible: after, unlockRows: Math.max(0, after - eligibleNow) };
    })
    .filter((x) => x.unlockRows > 0)
    .sort((a, b) => b.unlockRows - a.unlockRows);

  const headcount = passed.reduce((s, x) => s + x.u.count, 0);
  const matchedJobs = passed.slice(0, 80).map(({ u, matchKind, sectorLabel, notes }) => ({
    id: u.id, unit: u.unit, post: u.post, count: u.count, matchKind,
    sectorLabel,
    ugText: u.ugText || '（原文未单列本科段）', other: u.other,
    url: u.url, urlKind: u.urlKind, sourceLabel: u.sourceLabel,
    softNotes: notes,
  }));

  return {
    majorCode: code, majorName,
    poolTotal: filtered.length,
    poolNote: `当前检索池 ${filtered.length} 条（石家庄2026统招 2,371 条基线${input.includeImported ? ` + 外部导入 ${impItems.length} 条` : '，未勾选外部导入数据'}）${sector !== 'all' ? ` · 已限定「${SECTOR_OPTIONS.find((s) => s.key === sector)?.label}」` : ''} · 已剔除仅限研究生学历岗位 ${gradExcluded} 条`,
    majorMatchedRows, majorMatchedHeadcount,
    eligibleRows: passed.length, eligibleHeadcount: headcount,
    eligibleBreakdown: { exact, classOnly, unlimited },
    excludedByReason: [...failMap.entries()].map(([key, v]) => ({ key, label: v.label, kind: v.kind, count: v.count })).sort((a, b) => b.count - a.count),
    unlockOpportunities,
    softWarnings: [...softMap.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    matchedJobs,
    topSectors: [...sectorCount.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    generatedAt: new Date().toISOString(),
  };
}

/* ================= 多年趋势与专业预警（只基于真实快照与用户导入年份） ================= */

export interface YearDatasetStats {
  key: string;
  year: number;
  label: string;
  sourceName: string;
  region: string;
  noticeUrl: string;
  isBaseline: boolean;
  totalRows: number;
  headcount: number;
  exactRows: number;
  expandedRows: number;
  unlimitedRows: number;
  sectorBreakdown: { label: string; rows: number }[];
  topMajors: { code: string; name: string; count: number }[];
  fieldMentions: { field: string; jobs: number }[];
}

const FIELD_KEYWORDS: { field: string; re: RegExp }[] = [
  { field: '计算机/软件/人工智能', re: /计算机|软件|人工智能|大数据|网络工程|信息安全/ },
  { field: '电气/电力/新能源', re: /电气|电力|能源|新能源/ },
  { field: '水利/水文/水电', re: /水利|水文|水利水电/ },
  { field: '土木/建筑/工程管理', re: /土木|建筑|工程造价|工程管理/ },
  { field: '机械/自动化', re: /机械|自动化|机电/ },
  { field: '法学/法律', re: /法学|法律/ },
  { field: '财会/经济/金融', re: /会计|财务|财政|经济|金融/ },
  { field: '中文/汉语言/新闻', re: /中文|汉语言|新闻|传播/ },
  { field: '教育/学前教育/心理', re: /教育学|学前教育|小学教育|心理学/ },
  { field: '临床医学/护理/医学', re: /临床医学|护理|医学|药学/ },
];

function statsFromPool(label: string, sourceName: string, region: string, noticeUrl: string, year: number, isBaseline: boolean, poolList: PoolItem[], majorCounter: Map<string, number>): YearDatasetStats {
  const exactRows = poolList.filter((u) => u.exactCodes.length > 0).length;
  const expandedRows = poolList.filter((u) => u.expandedCodes.length > 0).length;
  const secMap = new Map<string, number>();
  for (const u of poolList) {
    const lb = SECTOR_LABEL[classifySector(u.post, u.unit, u.other, u.catHint)];
    secMap.set(lb, (secMap.get(lb) || 0) + 1);
  }
  const localCounter = new Map<string, number>();
  for (const u of poolList) for (const c of u.exactCodes) localCounter.set(c, (localCounter.get(c) || 0) + 1);
  for (const [c, n] of localCounter) majorCounter.set(c, (majorCounter.get(c) || 0) + n);
  const fieldMentions = FIELD_KEYWORDS.map((f) => ({ field: f.field, jobs: poolList.filter((u) => f.re.test(u.majorReq) || f.re.test(u.post)).length }))
    .sort((a, b) => b.jobs - a.jobs);
  return {
    key: `${year}|${sourceName}`, year, label, sourceName, region, noticeUrl, isBaseline,
    totalRows: poolList.length, headcount: poolList.reduce((s, u) => s + u.count, 0),
    exactRows, expandedRows, unlimitedRows: poolList.filter((u) => u.unlimited).length,
    sectorBreakdown: [...secMap.entries()].map(([l, rows]) => ({ label: l, rows })).sort((a, b) => b.rows - a.rows),
    topMajors: [...localCounter.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c, count]) => ({ code: c, name: nameByCode.get(c) || c, count })),
    fieldMentions,
  };
}

export function trendOverview(targetCodeRaw?: string) {
  const targetCode = targetCodeRaw && nameByCode.has(targetCodeRaw) ? targetCodeRaw : undefined;
  const base = ugJobs.map((u) => ({ ...u, sourceLabel: '石家庄2026统招', catHint: '' }));
  const datasets: YearDatasetStats[] = [
    statsFromPool('2026 · 石家庄统招基线', '石家庄市2026年度事业单位公开招聘', '石家庄', OFFICIAL_NOTICE_URL, 2026, true, base, new Map()),
  ];
  const imp = importedPool();
  // 按年份分组导入数据（同年多个来源合并统计但标明来源名）
  const recs = listImportedJobRecords();
  void imp;
  const byYear = new Map<number, ImportedJobRecord[]>();
  for (const r of recs) {
    if (!byYear.has(r.year)) byYear.set(r.year, []);
    byYear.get(r.year)!.push(r);
  }
  const toPoolItem = (r: ImportedJobRecord): PoolItem => ({
    ...buildUGJob(r.row),
    url: /^https?:\/\//.test(r.noticeUrl) ? r.noticeUrl : (buildUGJob(r.row).url),
    urlKind: /^https?:\/\//.test(r.noticeUrl) ? 'notice' : buildUGJob(r.row).urlKind,
    sourceLabel: `${r.sourceName}（${r.year}·${r.region}）`,
    catHint: r.catHint,
  });
  for (const [yr, list] of byYear) {
    const labels = [...new Set(list.map((r) => r.sourceName))];
    const regions = [...new Set(list.map((r) => r.region))];
    const urls = list.find((r) => /^https?:\/\//.test(r.noticeUrl))?.noticeUrl || '';
    datasets.push(statsFromPool(`${yr} · ${labels[0]}${labels.length > 1 ? ` 等${labels.length}源` : ''}`, labels.join('、'), regions.join('/'), urls, yr, false, list.map(toPoolItem), new Map()));
  }
  datasets.sort((a, b) => a.year - b.year);

  // 计算相邻年份「同地区来源」可对比对（例如同地区两年导入，或均为石家庄统招）
  const pairs: { fromYear: number; toYear: number; label: string; comparable: boolean; rowChangePct: number | null; headcountChangePct: number | null; note: string }[] = [];
  for (let i = 1; i < datasets.length; i += 1) {
    const a = datasets[i - 1], b = datasets[i];
    const sameRegion = a.region === b.region || (a.region.includes('石家庄') && b.region.includes('石家庄')) || (a.sourceName.includes('石家庄') && b.sourceName.includes('石家庄'));
    const pct = (x: number, y: number) => (x > 0 ? +(((y - x) / x) * 100).toFixed(1) : null);
    pairs.push({
      fromYear: a.year, toYear: b.year,
      label: `${a.year} → ${b.year}`,
      comparable: sameRegion,
      rowChangePct: sameRegion ? pct(a.totalRows, b.totalRows) : null,
      headcountChangePct: sameRegion ? pct(a.headcount, b.headcount) : null,
      note: sameRegion ? `同地区（${b.region}）年度对比` : `来源地区不同（${a.region} vs ${b.region}），仅并列展示不作同比涨跌解读`,
    });
  }

  let targetSeries: { year: number; label: string; exactJobs: number; expandedJobs: number; moatScore: number | null; region: string }[] = [];
  if (targetCode) {
    targetSeries = datasets.map((d) => {
      let exactJobs = 0, expandedJobs = 0;
      const acceptLens: number[] = [];
      if (d.isBaseline) {
        for (const u of ugJobs) {
          if (u.exactCodes.includes(targetCode)) exactJobs += 1;
          if (u.expandedCodes.includes(targetCode)) { expandedJobs += 1; acceptLens.push(u.expandedCodes.length); }
        }
      } else {
        const sub = (byYear.get(d.year) || []).map(toPoolItem);
        for (const u of sub) {
          if (u.exactCodes.includes(targetCode)) exactJobs += 1;
          if (u.expandedCodes.includes(targetCode)) { expandedJobs += 1; acceptLens.push(u.expandedCodes.length); }
        }
      }
      const avg = acceptLens.length ? acceptLens.reduce((s, x) => s + x, 0) / acceptLens.length : 0;
      const breadth = clamp01(Math.log2(expandedJobs + 1) / Math.log2(61));
      const excl = acceptLens.length ? clamp01(1 - (avg - 1) / 10) : 0;
      return {
        year: d.year, label: d.label, exactJobs, expandedJobs,
        moatScore: expandedJobs >= 2 ? Math.round(100 * (0.5 * breadth + 0.5 * excl)) : null,
        region: d.region,
      };
    });
  }

  const yearsCovered = datasets.map((d) => d.year);
  return {
    datasets, pairs, targetCode: targetCode || null, targetSeries,
    yearsCovered,
    coverageNote: `当前真实覆盖年份：${yearsCovered.join('、')}。系统绝不插值或推算未导入的年份；若需对比 2024 / 2025 年，请从各地人社局官网下载对应年份 xlsx 岗位表后在上方导入，同年份同比涨跌仅在同一地区来源间计算。`,
    parserMeta: PARSER_META,
  };
}

/** 校领导视角 · 本校 37 专业预警红绿灯榜（岗位容量 + 竞争开放度 + 课程同质化综合规则，全部真实可复算） */
export interface MajorWarningRow {
  code: string; name: string; exactJobs: number; expandedJobs: number;
  moatScore: number | null; avgAccepted: number; restrictShare: number;
  topSimScore: number; topSimPeer: string;
  light: '红' | '黄' | '绿';
  reasons: string[];
}

let warnCache: MajorWarningRow[] | null = null;
export function majorWarningBoard(): MajorWarningRow[] {
  if (warnCache) return warnCache;
  const sim = similarityMatrix();
  const out: MajorWarningRow[] = [];
  for (const name of SCHOOL_MAJOR_NAMES) {
    const code = codeByName.get(name);
    if (!code) continue;
    const m = moatForCode(code);
    const simRows = sim.filter((s) => (s.a === name || s.b === name) && s.a !== s.b).sort((a, b) => b.score - a.score);
    const ts = simRows[0];
    const topSimScore = ts ? ts.score : 0;
    const topSimPeer = ts ? (ts.a === name ? ts.b : ts.a) : '—';
    const reasons: string[] = [];
    let isRed = false, isYellow = false;
    // 红灯：事业编岗位极度稀缺（<3 条）或「高同质化 + 低护城河」双压叠加
    if (m.expandedJobs < 3) { reasons.push(`事业编可报样本极度稀缺（仅 ${m.expandedJobs} 条）`); isRed = true; }
    if (topSimScore >= 0.62 && m.moatScore !== null && m.moatScore < 40) { reasons.push(`与「${topSimPeer}」同质化 ${topSimScore} 且护城河仅 ${m.moatScore}，竞争保护不足`); isRed = true; }
    // 黄灯：容量偏窄 / 相似度偏高 / 岗位多来自宽口径专业类打包
    if (!isRed && m.expandedJobs < 8) { reasons.push(`事业编容量偏窄（${m.expandedJobs} 条）`); isYellow = true; }
    if (!isRed && topSimScore >= 0.55) { reasons.push(`与「${topSimPeer}」课程相似度偏高（${topSimScore}）`); isYellow = true; }
    if (!isRed && !isYellow && m.moatScore !== null && m.moatScore < 35 && m.avgAccepted > 40) { reasons.push(`岗位多来自宽口径打包招聘（平均 ${m.avgAccepted} 个专业可报）`); isYellow = true; }
    const light = isRed ? '红' : isYellow ? '黄' : '绿';
    if (light === '绿') reasons.push(`护城河 ${m.moatScore ?? '—'}、平均 ${m.avgAccepted} 个专业竞争，在本口径下相对稳健`);
    out.push({
      code, name, exactJobs: m.exactJobs, expandedJobs: m.expandedJobs, moatScore: m.moatScore,
      avgAccepted: m.avgAccepted, restrictShare: m.restrictShare, topSimScore, topSimPeer, light, reasons,
    });
  }
  const rank = { 红: 0, 黄: 1, 绿: 2 };
  out.sort((a, b) => rank[a.light] - rank[b.light] || b.topSimScore - a.topSimScore || a.expandedJobs - b.expandedJobs);
  warnCache = out;
  return out;
}
