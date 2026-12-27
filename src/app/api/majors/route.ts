import { NextRequest } from 'next/server';
import { majors, curatedMajors, derivedMajors, courses, jobs, skills, knowledgePoints, demoStats } from '@/lib/dataset';
import { derivationNote, GATE_NAME } from '@/lib/catalog-extension';
import { crossSideMatch, topRiskOf } from '@/lib/graph';
import { groupOf, majorMeta, MAJOR_GROUPS, MAJOR_SOURCES } from '@/lib/hot-majors';
import { buildTaxonomy, classifyMajor, DISCIPLINE_CATEGORIES } from '@/lib/major-taxonomy';
import { dataIntegrityReport, safeString, checkRateLimit, clientIp, rateLimitResponse } from '@/lib/validation';
import schoolEvidence from '../../../../public/evidence/school.json';

const SCHOOL_MAJOR_SET = new Set<string>(Object.keys(schoolEvidence));

export const runtime = 'nodejs';

/* ------------------------------------------------------------------ 静态口径 */
/** 与请求参数无关的白名单、元信息与文案，只构建一次 */
const VALID_GROUPS = new Set<string>(MAJOR_GROUPS);
const VALID_TAGS = new Set<string>([...Object.values(majorMeta).map((m) => m.tag), '试点基础', '目录推算']);
const VALID_DISCIPLINES = new Set(DISCIPLINE_CATEGORIES.map((c) => c.id));
const TAG_LIST = Array.from(VALID_TAGS);
const DISCIPLINE_META = DISCIPLINE_CATEGORIES.map(({ id, name, kind, description }) => ({ id, name, kind, description }));
const SOURCES = MAJOR_SOURCES;
const CURATED_CODES = new Set(curatedMajors.map((m) => m.code));
/** 人文社科类缺少可对齐的工程技能语料，不做演示岗位语义推断，避免跨领域虚高 */
const HUMANITIES_GATES = new Set(['01', '03', '04', '05', '06', '13']);
const STATS = {
  majors: majors.length, courses: courses.length, knowledgePoints: knowledgePoints.length,
  jobs: jobs.length, skills: skills.length, jdTotal: demoStats.jdTotal,
  curatedMajors: curatedMajors.length, derivedMajors: derivedMajors.length,
  catalogMajorCount: majors.length,
};
const DISCLAIMER = '专业名称与代码取自教育部《普通高等学校本科专业目录》全量 883 种；其中 62 个「精选样本」配套人工校验课程与知识点，其余 821 个「目录推算」仅按门类代码与名称关键词从现有课程池确定性映射。全目录专业均可进入诊断、沙盘、路径与图谱演示，但推算专业的课程组合与对齐结果属演示口径，不产出虚构学时/在招数/薪资，不表示试点校实际开设。';

/** 一次遍历计数，替代「对每个分组各 filter 一次」的 O(n²) */
function countBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = keyOf(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/** 非法枚举值不再静默产生 0 结果：忽略该条件并回传警告 */
function normalize(raw: string, valid: ReadonlySet<string>, label: string, warnings: string[]): string {
  if (!raw) return '';
  if (valid.has(raw)) return raw;
  warnings.push(`${label}「${raw}」不存在，已忽略`);
  return '';
}

interface SearchableRow {
  name: string; code: string; college: string; category: string; courses: string[];
}
function matchesQuery(r: SearchableRow, q: string): boolean {
  return !q || `${r.name} ${r.code} ${r.college} ${r.category} ${r.courses.join(' ')}`.toLowerCase().includes(q);
}

/* ------------------------------------------------------------------ 全量快照 */
/**
 * 演示数据集是静态 TS 常量：专业行、归类统计、完整性自检都与筛选参数无关，
 * 因此按进程缓存一次，每次请求只做参数规范化、过滤与分面计数。
 * 索引化说明：
 *  - courseByName：按课程名直接取课程，替代每个专业遍历全部 109 门课；
 *  - riskByMajor：一次遍历相似度矩阵得出每个专业的最高同质化对象，替代 62 次全矩阵扫描。
 * 若将来接入动态教务数据源，需在此处增加失效机制。
 */
function createSnapshot() {
  const courseByName = new Map(courses.map((c) => [c.name, c]));

  const rows = majors.map((m) => {
    const isCurated = CURATED_CODES.has(m.code);
    const meta = isCurated
      ? groupOf(m.name)
      : { group: '全国目录补录', sourceId: 'moeCatalog', tag: '目录推算' as const, heat: 0 };
    const owned = m.courses
      .map((n) => courseByName.get(n))
      .filter((c): c is (typeof courses)[number] => c !== undefined);
    const kpSet = new Set(owned.flatMap((c) => c.knowledgePoints));
    // 全目录专业走确定性岗位对齐；目录推算提高阈值并跳过人文社科，避免跨领域虚高
    const gate = m.code.slice(0, 2);
    const matched = !isCurated && HUMANITIES_GATES.has(gate)
      ? []
      : jobs
          .map((j) => ({ title: j.title, industry: j.industry, score: +crossSideMatch(m, j).toFixed(2) }))
          .filter((x) => x.score >= (isCurated ? 0.3 : 0.55))
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);
    // 学科大类归类：精确映射 → 关键词规则 → 兜底，依据一并回传便于审计
    const cls = classifyMajor({
      name: m.name, code: m.code, college: m.college, category: m.category,
      students: m.students, heat: meta.heat, courses: m.courses,
    });
    return {
      name: m.name, code: m.code, college: m.college, category: m.category, students: m.students,
      // 主分类按教育部学科门类代码（前 2 位）统一重算，精选与推算同口径
      group: GATE_NAME[gate] || '交叉学科', sourceId: meta.sourceId, tag: meta.tag, heat: meta.heat,
      tier: isCurated ? '精选样本' : '目录推算',
      isSchool: SCHOOL_MAJOR_SET.has(m.name),
      derivation: isCurated ? '' : derivationNote(m.code, m.name),
      // 口径分层：试点校抽样专业 vs 观察池 vs 全国目录推算
      scope: !isCurated ? '目录推算' : meta.sourceId === 'pilot' ? '试点校' : '观察池',
      courseCount: owned.length, kpCount: kpSet.size, objectives: m.objectives,
      courses: m.courses, matchedJobs: matched,
      discipline: cls.id, disciplineName: cls.name, disciplineKind: cls.kind,
      disciplineBy: cls.matchedBy, disciplineEvidence: cls.evidence,
      topRisk: topRiskOf(m.name, isCurated ? undefined : gate),
    };
  });

  const byGroup = countBy(rows, (r) => r.group);
  const byTag = countBy(rows, (r) => r.tag);
  return {
    rows,
    // 归类统计基于全量 rows，不受筛选影响（供总览卡片与分类分布图使用）
    taxonomy: buildTaxonomy(rows),
    groupStats: MAJOR_GROUPS.map((g) => ({ name: g, count: byGroup.get(g) || 0 })),
    tagStats: Array.from(byTag, ([name, count]) => ({ name, count })),
    integrity: dataIntegrityReport(),
  };
}

let snapshot: ReturnType<typeof createSnapshot> | null = null;
function getSnapshot() {
  if (!snapshot) snapshot = createSnapshot();
  return snapshot;
}

/** 专业目录：来源可追溯 + 学科大类自动归类 + 课程/知识点覆盖 + 岗位匹配 + 数据完整性自检 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`majors:${clientIp(req.headers)}`, 120);
  if (!rl.ok) return rateLimitResponse(rl.retryAfter);

  // 命令面板专用精简清单：只在用户首次唤起 ⌘K 时拉取一次，避免数据集进入首屏 bundle
  if (req.nextUrl.searchParams.get('brief') === '1') {
    return Response.json({
      majors: majors.map((m) => ({ name: m.name, code: m.code, college: m.college, category: m.category })),
      courses: courses.map((c) => ({ name: c.name, credits: c.credits, hours: c.hours, category: c.category, keywords: `${c.name} ${c.knowledgePoints.join(' ')}` })),
      jobs: jobs.map((j) => ({ title: j.title, industry: j.industry, count: j.count, keywords: `${j.title} ${j.skills.join(' ')}` })),
    });
  }

  const rawQ = req.nextUrl.searchParams.get('q') ?? '';
  const q = safeString(rawQ, 60).toLowerCase();
  const filterWarnings: string[] = [];
  if (rawQ.length > 60) filterWarnings.push('搜索词超过 60 字，已截断');
  const group = normalize(safeString(req.nextUrl.searchParams.get('group'), 40), VALID_GROUPS, '来源分类', filterWarnings);
  const tag = normalize(safeString(req.nextUrl.searchParams.get('tag'), 20), VALID_TAGS, '标签', filterWarnings);
  const discipline = normalize(safeString(req.nextUrl.searchParams.get('discipline'), 40), VALID_DISCIPLINES, '学科大类', filterWarnings);
  // 服务端分页模式：只有显式携带 page / pageSize 时启用（前端目录页使用），
  // 不带分页参数的外部脚本与深链请求保持原有全量响应契约不变。
  const sp = req.nextUrl.searchParams;
  const paged = sp.has('page') || sp.has('pageSize');
  const tier = paged ? normalize(safeString(sp.get('tier'), 10), new Set(['精选样本', '目录推算']), '口径', filterWarnings) : '';
  const onlySchool = paged && (sp.get('onlySchool') === '1' || sp.get('onlySchool') === 'true');

  const { rows, taxonomy, groupStats, tagStats, integrity } = getSnapshot();

  const filtered = rows.filter((r) =>
    (!group || r.group === group) &&
    (!tag || r.tag === tag) &&
    (!discipline || r.discipline === discipline) &&
    matchesQuery(r, q) &&
    (!tier || r.tier === tier) &&
    (!onlySchool || r.isSchool));

  // 分面计数：排除该控件自身的筛选维度，统计「当前其他条件下各可选项还剩多少」
  const groupBase = rows.filter((r) => (!tag || r.tag === tag) && (!discipline || r.discipline === discipline) && matchesQuery(r, q));
  const groupCounts = countBy(groupBase, (r) => r.group);
  const groupFacets = MAJOR_GROUPS.map((g) => ({ name: g, count: groupCounts.get(g) || 0 }));

  const disciplineBase = rows.filter((r) => (!group || r.group === group) && (!tag || r.tag === tag) && matchesQuery(r, q));
  const disciplineCounts = countBy(disciplineBase, (r) => r.discipline);
  const disciplineOptions = DISCIPLINE_META
    .filter((c) => c.id !== 'other' || taxonomy.unclassified > 0)
    .map((c) => ({ ...c, count: disciplineCounts.get(c.id) || 0 }));

  if (paged) {
    const sortRaw = sp.get('sort') || 'heat';
    const sort = sortRaw === 'name' || sortRaw === 'risk' ? sortRaw : 'heat';
    const pageSizeRaw = Math.floor(Number(sp.get('pageSize') || 24));
    const pageSize = Number.isFinite(pageSizeRaw) ? Math.min(100, Math.max(1, pageSizeRaw)) : 24;
    const pageRaw = Math.floor(Number(sp.get('page') || 0));
    const tierFirst = (a: (typeof filtered)[number], b: (typeof filtered)[number]) =>
      Number(b.isSchool) - Number(a.isSchool) || (a.tier === '精选样本' ? 0 : 1) - (b.tier === '精选样本' ? 0 : 1);
    const sorted = filtered.slice().sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (sort === 'risk') return tierFirst(a, b) || (b.topRisk?.score ?? 0) - (a.topRisk?.score ?? 0);
      return tierFirst(a, b) || b.heat - a.heat || a.name.localeCompare(b.name, 'zh-CN');
    });
    const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
    const page = Math.min(pageCount - 1, Math.max(0, Number.isFinite(pageRaw) ? pageRaw : 0));
    const compactTaxonomy = {
      ...taxonomy,
      categories: taxonomy.categories.map((c) => ({ ...c, majors: c.majors.slice(0, 5) })),
    };
    return Response.json({
      rows: sorted.slice(page * pageSize, (page + 1) * pageSize),
      total: rows.length,
      matched: sorted.length,
      page, pageSize, pageCount,
      groupStats, groupFacets, tagStats,
      tags: TAG_LIST,
      filterWarnings,
      normalizedFilters: { group, tag, discipline },
      taxonomy: compactTaxonomy,
      disciplineOptions,
      sources: SOURCES,
      integrity,
      stats: STATS,
      disclaimer: DISCLAIMER,
    });
  }

  return Response.json({
    rows: filtered,
    total: rows.length,
    matched: filtered.length,
    groupStats, groupFacets, tagStats,
    tags: TAG_LIST,
    filterWarnings,
    normalizedFilters: { group, tag, discipline },
    taxonomy,
    disciplineOptions,
    sources: SOURCES,
    integrity,
    stats: STATS,
    disclaimer: DISCLAIMER,
  });
}
