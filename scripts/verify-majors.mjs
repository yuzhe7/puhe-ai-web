/**
 * v8 专业目录扩样验证（需先启动网页服务）
 * --------------------------------------------------------------------------
 * 校验 62 个专业 / 法学类 9 个专业的代码、归类、课程密度、岗位匹配、
 * 口径分层与数据完整性，并确认筛选、状态、OCR 与全站页面未受影响。
 *   node scripts/verify-majors.mjs
 *   BASE_URL=http://127.0.0.1:3001 node scripts/verify-majors.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const results = [];
const check = (name, pass, detail = '') => results.push({ name, pass: Boolean(pass), detail: String(detail) });

async function get(path, init) {
  const r = await fetch(BASE + path, { headers: { accept: 'application/json' }, ...init });
  if (!r.ok) throw new Error(`${path} -> HTTP ${r.status}`);
  return r.json();
}
const post = (path, body) => get(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

/** 8 个新增法学类专业：名称与代码逐条核对教育部本科专业目录法学类 0301 */
const NEW_LAW = [
  ['知识产权', '030102T'],
  ['信用风险管理与法律防控', '030104T'],
  ['国际经贸规则', '030105T'],
  ['纪检监察', '030108TK'],
  ['国际法', '030109TK'],
  ['司法鉴定学', '030110TK'],
  ['国家安全学', '030111TK'],
  ['海外利益安全', '030112TK'],
];

let catalog;
try {
  catalog = await get('/api/majors');
} catch (e) {
  console.error('SERVICE_UNAVAILABLE', e.message);
  process.exit(2);
}

const t = catalog.taxonomy;
const law = t.categories.find((c) => c.id === 'law');
const lawRows = catalog.rows.filter((r) => r.discipline === 'law');
const scopes = catalog.rows.reduce((acc, r) => ({ ...acc, [r.scope]: (acc[r.scope] || 0) + 1 }), {});
const s = catalog.stats;

check('total majors = 62', catalog.total === 62, catalog.total);
check('taxonomy coverage = 100%, unclassified = 0', t.coverage === 100 && t.unclassified === 0, `${t.coverage}/${t.unclassified}`);
check('specified 42 / auto 20', t.specifiedCount === 42 && t.autoCount === 20, `${t.specifiedCount}/${t.autoCount}`);
check('law category has 9 majors', law?.count === 9, law?.count);
check('8 new law majors have correct codes', NEW_LAW.every(([n, c]) => law?.majors.some((m) => m.name === n && m.code === c)), NEW_LAW.length);
check('8 new law majors use exact mapping', NEW_LAW.every(([n]) => law?.majors.some((m) => m.name === n && m.matchedBy === 'exact')), NEW_LAW.length);
check('every law major has >= 8 courses', lawRows.every((r) => r.courseCount >= 8), `min=${Math.min(...lawRows.map((r) => r.courseCount))}`);
check('every law major has matched jobs', lawRows.every((r) => r.matchedJobs.length > 0), `zero=${lawRows.filter((r) => !r.matchedJobs.length).length}`);
check('data integrity ok', catalog.integrity.ok, `errors=${catalog.integrity.issues.filter((i) => i.level === 'error').length}`);
check('scale 62/109/334/38/84', s.majors === 62 && s.courses === 109 && s.knowledgePoints === 334 && s.jobs === 38 && s.skills === 84, `${s.majors}/${s.courses}/${s.knowledgePoints}/${s.jobs}/${s.skills}`);
check('new source group has 9 majors', catalog.groupStats.find((g) => g.name === '数字法治与合规')?.count === 9, catalog.groupStats.find((g) => g.name === '数字法治与合规')?.count);
check('moeLaw source registered', catalog.sources.some((x) => x.id === 'moeLaw'), catalog.sources.length);
check('catalog tag registered', catalog.tagStats.some((x) => x.name === '目录补录'), catalog.tagStats.length);
check('scope split 12 pilot / 50 observe', scopes['试点校'] === 12 && scopes['观察池'] === 50, JSON.stringify(scopes));
check('all 9 law majors are observe scope', lawRows.every((r) => r.scope === '观察池'), lawRows.length);
check('catalog defaults to all scope', catalog.scope === 'all' && catalog.total === 62, catalog.scope);
check('school stats expose school / observation pool', s.schoolStats?.school === 12 && s.schoolStats?.observationPool === 50 && s.schoolStats?.total === 62, JSON.stringify(s.schoolStats));

const brief = await get('/api/majors?brief=1');
check('brief keeps all 62 majors and school stats', brief.majors.length === 62 && brief.schoolStats?.school === 12 && brief.schoolStats?.observationPool === 50, `${brief.majors?.length}/${JSON.stringify(brief.schoolStats)}`);

const schoolAnalysis = await post('/api/analyze', { kind: 'similarity' });
const allAnalysis = await post('/api/analyze', { kind: 'similarity', scope: 'all' });
const sourceByName = new Map(catalog.rows.map((r) => [r.name, r.sourceId]));
check('analyze defaults to school scope', schoolAnalysis.scope === 'school' && schoolAnalysis.rows.length === 78 && schoolAnalysis.majors.length === 12, `${schoolAnalysis.scope}/${schoolAnalysis.rows?.length}/${schoolAnalysis.majors?.length}`);
check('school similarity excludes observation pool', schoolAnalysis.rows.every((r) => sourceByName.get(r.a) === 'pilot' && sourceByName.get(r.b) === 'pilot'), schoolAnalysis.rows?.length);
check('analyze all keeps full matrix', allAnalysis.scope === 'all' && allAnalysis.rows.length === 1953 && allAnalysis.majors.length === 62, `${allAnalysis.scope}/${allAnalysis.rows?.length}/${allAnalysis.majors?.length}`);
const invalidScope = await post('/api/analyze', { kind: 'similarity', scope: 'NOPE' });
check('invalid scope falls back to school', invalidScope.scope === 'school' && invalidScope.rows.length === 78, invalidScope.scope);

const schoolGraph = await post('/api/analyze', { kind: 'graph', layer: 'macro', sides: ['supply'] });
const allGraph = await post('/api/analyze', { kind: 'graph', layer: 'macro', sides: ['supply'], scope: 'all' });
const schoolCourseNames = new Set(catalog.rows.filter((r) => r.sourceId === 'pilot').flatMap((r) => r.courses));
const graphMajorNodes = (g) => g.graph.nodes.filter((n) => n.id.startsWith('m:'));
const graphCourseNodes = (g) => g.graph.nodes.filter((n) => n.id.startsWith('c:'));
check('graph defaults to 12 school majors', schoolGraph.scope === 'school' && graphMajorNodes(schoolGraph).length === 12, graphMajorNodes(schoolGraph).length);
check('school graph contains only school courses', graphCourseNodes(schoolGraph).every((n) => schoolCourseNames.has(n.name)), graphCourseNodes(schoolGraph).length);
check('graph all contains 62 majors', allGraph.scope === 'all' && graphMajorNodes(allGraph).length === 62, graphMajorNodes(allGraph).length);

const schoolGap = await post('/api/analyze', { kind: 'gap', course: '知识产权法实务' });
const allGap = await post('/api/analyze', { kind: 'gap', course: '知识产权法实务', scope: 'all' });
check('school gap rejects observation-only course by safe fallback', schoolGap.scope === 'school' && schoolGap.course === '数据结构' && schoolGap.rows.length > 0, schoolGap.course);
check('all gap analyzes observation course', allGap.scope === 'all' && allGap.course === '知识产权法实务' && allGap.rows.length > 0, allGap.course);

const schoolTrace = await get('/api/trace?kind=similarity&a=' + encodeURIComponent('计算机科学与技术') + '&b=' + encodeURIComponent('软件工程') + '&scope=school');
const blockedTrace = await fetch(BASE + '/api/trace?kind=similarity&a=' + encodeURIComponent('知识产权') + '&b=' + encodeURIComponent('法学') + '&scope=school');
const invalidTrace = await fetch(BASE + '/api/trace?kind=similarity&a=' + encodeURIComponent('知识产权') + '&b=' + encodeURIComponent('法学') + '&scope=NOPE');
const allTrace = await get('/api/trace?kind=similarity&a=' + encodeURIComponent('知识产权') + '&b=' + encodeURIComponent('法学') + '&scope=all');
check('school trace works for pilot pair', schoolTrace.scope === 'school' && schoolTrace.recompute?.ok, schoolTrace.scope);
check('school trace blocks observation pair', blockedTrace.status === 404, blockedTrace.status);
check('invalid trace scope falls back to school', invalidTrace.status === 404, invalidTrace.status);
check('all trace works for observation pair', allTrace.scope === 'all' && allTrace.recompute?.ok, allTrace.scope);

const filtered = await get('/api/majors?discipline=law');
check('discipline=law returns 9 correct rows', filtered.rows.length === 9 && filtered.rows.every((r) => r.discipline === 'law'), filtered.rows.length);
check('taxonomy stays full 62 when filtered', filtered.taxonomy.total === 62, filtered.taxonomy.total);

const status = await get('/api/status');
check('v8 capabilities registered', status.capabilities.includes('law-discipline-expansion') && status.capabilities.includes('major-scope-layer'), status.capabilities.length);
check('optimization capabilities registered', ['hybrid-rag', 'strict-numeric-grounding', 'multi-constraint-reform', 'data-scope-isolation', 'guided-demo'].every((c) => status.capabilities.includes(c)), status.capabilities.length);
check('status integrity ok', status.integrity.ok, status.integrity.checked?.majors);
check('OCR config unaffected', status.ocr.configured, status.ocr.source);

const pages = ['/', '/graph', '/diagnosis', '/copilot', '/simulate', '/path', '/research', '/data', '/report', '/majors', '/models', '/ocr', '/demo', '/eval'];
let bad = 0;
for (const p of pages) {
  try { if ((await fetch(BASE + p)).status !== 200) bad++; } catch { bad++; }
}
check('14 pages return 200', bad === 0, `non200=${bad}`);

const ocr = await get('/api/ocr');
check('OCR catalog still available', Array.isArray(ocr.presets) && ocr.presets.length > 0, ocr.presets?.length);

/* v10 筛选健壮性：动态标签、枚举白名单、警告反馈与前端防护 */
check('tags list served by API', Array.isArray(catalog.tags) && catalog.tags.length === catalog.tagStats.length, `${catalog.tags?.length} vs ${catalog.tagStats.length}`);
check('clean request has no warnings', Array.isArray(catalog.filterWarnings) && catalog.filterWarnings.length === 0, JSON.stringify(catalog.filterWarnings));
check('normalized filters returned', Boolean(catalog.normalizedFilters) && Object.values(catalog.normalizedFilters).every((v) => v === ''), JSON.stringify(catalog.normalizedFilters));

const invalid = await get('/api/majors?group=NOPE&tag=NOPE&discipline=NOPE');
check('invalid enums normalized to full catalog', invalid.matched === 62 && invalid.rows.length === 62, invalid.matched);
check('invalid enums produce warnings', invalid.filterWarnings.length === 3, invalid.filterWarnings.length);
check('invalid enums cleared in normalizedFilters', Object.values(invalid.normalizedFilters).every((v) => v === ''), JSON.stringify(invalid.normalizedFilters));

const longQ = await get('/api/majors?q=' + encodeURIComponent('X'.repeat(200)));
check('oversized query warns', longQ.filterWarnings.some((w) => w.includes('超过 60 字')), JSON.stringify(longQ.filterWarnings));

const legalTag = await get('/api/majors?tag=' + encodeURIComponent('就业预警'));
check('legal tag keeps filter without warning', legalTag.filterWarnings.length === 0 && legalTag.matched === 2, `${legalTag.matched}/${legalTag.filterWarnings.length}`);

const pageSrc = readSrc('src/app/majors/page.tsx');
const apiSrc = readSrc('src/app/api/majors/route.ts');
check('frontend checks r.ok', pageSrc.includes('if (!r.ok)'), '');
check('frontend guards response shape', pageSrc.includes('shapeOk'), '');
check('frontend aborts stale requests', pageSrc.includes('AbortController') && pageSrc.includes('controller.abort()'), '');
check('frontend syncs filters to URL', pageSrc.includes('replaceState') && pageSrc.includes('buildFilterParams'), '');
check('frontend has explicit retry', pageSrc.includes('setRetryKey') && pageSrc.includes('专业目录加载失败'), '');
check('frontend uses API-driven tags', pageSrc.includes('data?.tags') && !pageSrc.includes('const TAGS ='), '');
check('frontend surfaces filter warnings', pageSrc.includes('filterWarnings'), '');
check('API derives tag whitelist from data', apiSrc.includes('Object.values(majorMeta)'), '');

/* 全量快照缓存 / 索引化 / 边界保护 */
const again = await get('/api/majors');
check('snapshot stable across requests', JSON.stringify(again.rows) === JSON.stringify(catalog.rows)
  && JSON.stringify(again.groupStats) === JSON.stringify(catalog.groupStats)
  && JSON.stringify(again.taxonomy) === JSON.stringify(catalog.taxonomy), '');
check('API caches static snapshot', apiSrc.includes('createSnapshot') && apiSrc.includes('getSnapshot'), '');
check('API indexes courses and risks', apiSrc.includes('courseByName') && apiSrc.includes('riskByMajor'), '');
check('unused groups field removed', !apiSrc.includes('groups: MAJOR_GROUPS') && !pageSrc.includes('groups: string[]'), '');
check('chart guards empty dataset', pageSrc.includes('maxCount') && !pageSrc.includes('Math.max(...items.map'), '');
check('external links use noopener', pageSrc.includes('noopener noreferrer'), '');

const passed = results.filter((r) => r.pass).length;
results.forEach((r) => console.log(`  ${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : ` (${r.detail})`}`));
console.log(`VERIFY_MAJORS ${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
