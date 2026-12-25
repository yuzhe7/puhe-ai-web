/**
 * 公共 API 快照同步脚本（离线化，不破坏本地确定性架构）
 *
 * 用法：node scripts/sync-public-apis.mjs
 * 只做一次拉取 → 清洗 → 写入 public/evidence/public-apis/；运行时零外部请求。
 * 任何源失败时保留该源旧快照，不覆盖、不中断其余源。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'evidence', 'public-apis');
const UA = 'Puhe-Industry-Education-Platform/1.0 (offline evidence snapshot)';

async function getJSON(url, { retries = 3, timeout = 45000 } = {}) {
  let last;
  for (let i = 0; i < retries; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': UA, Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const json = JSON.parse(text);
      return json;
    } catch (e) {
      last = e;
      process.stderr.write(`  retry ${i + 1}/${retries} ${url}: ${e.message}\n`);
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
}

async function save(name, data) {
  await fs.mkdir(OUT, { recursive: true });
  const file = path.join(OUT, name);
  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
  const kb = (Buffer.byteLength(await fs.readFile(file)) / 1024).toFixed(1);
  console.log(`  ✓ ${name} (${kb} KB)`);
}

/** 项目 38 岗位 → 美国 BLS/O*NET 职业对标映射（仅显式、语义可核对的对应关系） */
const BENCHMARK_MAP = [
  { job: 'job-java', label: 'Java后端开发工程师', paycrunch: 'software-engineer-salary', tryhired: 'software-engineer', note: 'SOC 15-1252，美国软件开发者整体口径' },
  { job: 'job-fe', label: '前端开发工程师', paycrunch: 'frontend-developer-salary', tryhired: 'web-developer', note: 'SOC 15-1254，美国 Web 开发者口径' },
  { job: 'job-ai', label: 'AI应用开发工程师', paycrunch: 'machine-learning-engineer-salary', tryhired: 'data-scientist', note: 'SOC 15-2051，美国机器学习/数据科学口径' },
  { job: 'job-algo', label: '算法工程师', paycrunch: 'data-scientist-salary', tryhired: 'data-scientist', note: 'SOC 15-2051；项目薪资为京津冀月薪估算，不可直接换算' },
  { job: 'job-data', label: '数据分析师', paycrunch: 'data-analyst-salary', tryhired: null, note: 'PayCrunch 该条为估算（tier B），不作为 BLS 数据引用' },
  { job: 'job-bigdata', label: '大数据开发工程师', paycrunch: 'etl-developer-salary', tryhired: null, note: 'SOC 15-1242，数据库与 ETL 口径' },
  { job: 'job-devops', label: 'DevOps / 测试开发工程师', paycrunch: 'devops-engineer-salary', tryhired: null, note: 'SOC 15-1252，DevOps 口径' },
  { job: 'job-ee', label: '电气设计工程师', paycrunch: 'electrical-engineer-salary', tryhired: 'electrical-engineer', note: 'SOC 17-2071，美国电气工程师口径' },
  { job: 'job-water', label: '水利工程设计岗', paycrunch: 'hydrologist-salary', tryhired: null, note: 'SOC 19-2043，水文学家口径，与设计岗不完全等价' },
  { job: 'job-gis', label: 'GIS/BIM工程师', paycrunch: 'cartographer-salary', tryhired: null, note: 'SOC 45-4011，制图与空间数据口径' },
  { job: 'job-security', label: '网络安全工程师', paycrunch: 'cybersecurity-analyst-salary', tryhired: 'cyber-security-analyst', note: 'SOC 15-1212，信息安全分析口径' },
  { job: 'job-robot', label: '工业机器人调试工程师', paycrunch: 'robotics-engineer-salary', tryhired: 'mechanical-engineer', note: 'SOC 17-2199，机器人工程口径' },
  { job: 'job-smart-factory', label: '智能制造系统集成工程师', paycrunch: 'industrial-engineer-salary', tryhired: 'industrial-engineer', note: 'SOC 17-2112，工业工程口径' },
  { job: 'job-spatiotemporal', label: '时空数据工程师', paycrunch: 'cartographer-salary', tryhired: null, note: 'SOC 45-4011，空间数据口径的部分参照' },
  { job: 'job-medical-ai', label: '医学影像AI工程师', paycrunch: 'machine-learning-engineer-salary', tryhired: 'data-scientist', note: 'SOC 15-2051，仅算法侧参照，不含医疗资质要求' },
  { job: 'job-fintech', label: '金融科技风控工程师', paycrunch: 'data-scientist-salary', tryhired: 'data-scientist', note: 'SOC 15-2051，建模侧参照' },
];

const LEXICON_WORDS = ['software', 'programming', 'database', 'algorithm', 'network', 'engineering', 'data', 'analysis', 'system', 'development', 'testing', 'security'];

function pick(o, keys) {
  const r = {};
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) r[k] = o[k];
  return r;
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const fetchedAt = new Date().toISOString();
  const results = {};

  // 1. PayCrunch：BLS OEWS May 2025 静态薪资表
  console.log('[1/4] PayCrunch jobs.json');
  try {
    const raw = await getJSON('https://paycrunch.co/api/v1/jobs.json');
    if (!Array.isArray(raw.jobs) || raw.jobs.length < 500) throw new Error('unexpected payload');
    const jobs = raw.jobs.map(j => pick(j, [
      'slug', 'name', 'soc', 'tier', 'estimated', 'median', 'top_end', 'top_end_state',
      'source', 'source_release', 'last_updated', 'url',
    ]));
    await save('paycrunch.json', {
      endpoint: 'https://paycrunch.co/api/v1/jobs.json',
      fetchedAt,
      last_updated: raw.last_updated,
      license: raw.license,
      attribution: raw.attribution,
      count: jobs.length,
      jobs,
    });
    results.paycrunch = { count: jobs.length, ok: true };
  } catch (e) { results.paycrunch = { ok: false, error: e.message }; console.error('  ✗', e.message); }

  // 2. TryHired Career Core：BLS 就业预测 + O*NET 31.0
  console.log('[2/4] TryHired career-core.json');
  try {
    const raw = await getJSON('https://tryhired.co/data/career-core/career-core.json');
    if (!Array.isArray(raw) || raw.length < 100) throw new Error('unexpected payload');
    const careers = raw.map(r => pick(r, [
      'slug', 'career', 'soc_code', 'onet_code', 'bls_occupation', 'parent_level_figures', 'tryhired_url',
      'oews_employment', 'oews_median_annual_wage', 'oews_p10_annual_wage', 'oews_p90_annual_wage',
      'ep_typical_entry_education', 'ep_work_experience', 'ep_employment_2025', 'ep_employment_2035',
      'ep_change_pct_2025_35', 'ep_annual_openings', 'ors_telework_ability', 'onet_pressure_level',
    ]));
    await save('tryhired.json', {
      endpoint: 'https://tryhired.co/data/career-core/career-core.json',
      fetchedAt,
      version: '2026.10',
      license: 'CC BY 4.0 (O*NET-derived) / U.S. public domain (BLS)',
      attribution: 'TryHired, from BLS and O*NET data — https://tryhired.co/data/career-core/',
      count: careers.length,
      careers,
    });
    results.tryhired = { count: careers.length, ok: true };
  } catch (e) { results.tryhired = { ok: false, error: e.message }; console.error('  ✗', e.message); }

  // 3. Hipo Universities List：中国高校名录
  console.log('[3/4] Universities List (China)');
  try {
    const raw = await getJSON('https://universities.hipolabs.com/search?country=China');
    if (!Array.isArray(raw) || raw.length < 100) throw new Error('unexpected payload');
    const schools = raw.map(r => pick(r, ['name', 'domains', 'web_pages', 'state-province']));
    await save('universities.json', {
      endpoint: 'https://universities.hipolabs.com/search?country=China',
      fetchedAt,
      license: 'Open data (Hipo university-domains-list)',
      attribution: 'Universities List (Hipo) — https://github.com/Hipo/university-domains-list',
      scope: '中国高校名称与域名对照，仅作目录校验，不代表教育部最新备案名单',
      count: schools.length,
      schools,
    });
    results.universities = { count: schools.length, ok: true };
  } catch (e) { results.universities = { ok: false, error: e.message }; console.error('  ✗', e.message); }

  // 4. Open Dictionary：英文释义与同义词（仅作英文别名扩展，不作中英翻译）
  console.log('[4/4] Open Dictionary lexicon');
  try {
    const entries = [];
    for (const word of LEXICON_WORDS) {
      try {
        const arr = await getJSON(`https://api.opendictionary.dev/api/v2/entries/en/${word}`, { retries: 2, timeout: 20000 });
        const first = Array.isArray(arr) ? arr[0] : null;
        if (!first) continue;
        const synonyms = [...new Set((first.meanings || []).flatMap(m => m.synonyms || []))].slice(0, 12);
        const definition = (first.meanings || []).flatMap(m => (m.definitions || []).map(d => d.definition))[0] || '';
        entries.push({ word, definition, synonyms, sourceUrl: (first.sourceUrls || [])[0] || '' });
      } catch (e) { process.stderr.write(`  skip ${word}: ${e.message}\n`); }
      await new Promise(r => setTimeout(r, 220));
    }
    if (!entries.length) throw new Error('no entries fetched');
    await save('lexicon.json', {
      endpoint: 'https://api.opendictionary.dev/api/v2/entries/en/{word}',
      fetchedAt,
      license: 'CC BY-SA 4.0 (Wiktionary via kaikki.org)',
      attribution: 'Open Dictionary API — https://opendictionary.dev/docs/',
      note: '英文同义词与释义，仅用于英文技能别名扩展；实测中文译名覆盖率极低，不作中英翻译来源',
      count: entries.length,
      entries,
    });
    results.lexicon = { count: entries.length, ok: true };
  } catch (e) { results.lexicon = { ok: false, error: e.message }; console.error('  ✗', e.message); }

  // 5. 派生：项目岗位 ↔ 美国职业对标表
  console.log('[5/5] Derived benchmark');
  try {
    const pc = JSON.parse(await fs.readFile(path.join(OUT, 'paycrunch.json'), 'utf8'));
    const th = JSON.parse(await fs.readFile(path.join(OUT, 'tryhired.json'), 'utf8'));
    const pcBySlug = new Map(pc.jobs.map(j => [j.slug, j]));
    const thBySlug = new Map(th.careers.map(c => [c.slug, c]));
    const rows = BENCHMARK_MAP.map(m => {
      const p = pcBySlug.get(m.paycrunch) || null;
      const t = thBySlug.get(m.tryhired) || null;
      return {
        job: m.job, label: m.label, note: m.note,
        usOccupation: p?.name || t?.career || null,
        soc: p?.soc || t?.soc_code || null,
        medianUsd: p?.median ?? t?.oews_median_annual_wage ?? null,
        p10Usd: t?.oews_p10_annual_wage ?? null,
        p90Usd: p?.estimated ? null : (p?.top_end ?? t?.oews_p90_annual_wage ?? null),
        growthPct: t?.ep_change_pct_2025_35 ?? null,
        annualOpenings: t?.ep_annual_openings ?? null,
        entryEducation: t?.ep_typical_entry_education ?? null,
        teleworkAbility: t?.ors_telework_ability ?? null,
        blsVerified: p ? !p.estimated : !!t,
        sourceRelease: p?.source_release || 'BLS OEWS May 2025 / BLS Employment Projections 2025–35',
        paycrunchUrl: p?.url || null,
        tryhiredUrl: t?.tryhired_url || null,
      };
    });
    await save('benchmark.json', {
      fetchedAt,
      scope: '美国 BLS/O*NET 公开口径，仅作国际职业参照；不参与本校培养诊断与 28,640 条需求样本计算',
      currency: 'USD / year',
      rows,
    });
    results.benchmark = { count: rows.length, ok: true };
  } catch (e) { results.benchmark = { ok: false, error: e.message }; console.error('  ✗', e.message); }

  // 6. 来源总清单
  await save('sources.json', {
    fetchedAt,
    architecture: '离线快照 → 本地确定性读取；运行时不请求任何外部 API，无需密钥',
    caliberNotice: '美国 BLS/O*NET 数据为国际职业参照，与平台内「28,640 条演示需求样本」「2,371 条石家庄统招公开记录」严格分层，不混算、不互推',
    unavailable: [
      { name: 'Open Skills (api.dataatwork.org)', reason: '当前网络不可达，文档最后更新于 2019 年，未纳入' },
      { name: 'CollegeScoreCard.ed.gov', reason: '当前网络不可达（CONNECT 502），未纳入' },
    ],
    sources: [
      { id: 'paycrunch', name: 'PayCrunch Salary API', url: 'https://paycrunch.co/api.html', file: 'paycrunch.json', license: 'CC BY 4.0', data: 'BLS OEWS May 2025，1,008 个美国职业年薪；estimated=true 为估算，不得当 BLS 数据引用', status: results.paycrunch },
      { id: 'tryhired', name: 'TryHired Career Core', url: 'https://tryhired.co/data/career-core/', file: 'tryhired.json', license: 'CC BY 4.0 (O*NET) / U.S. public domain (BLS)', data: '160 个职业：薪资、2025–35 就业增长、学历门槛、远程能力与压力水平', status: results.tryhired },
      { id: 'universities', name: 'Universities List (Hipo)', url: 'https://github.com/Hipo/university-domains-list', file: 'universities.json', license: 'Open data', data: '中国高校名称与域名对照，仅作目录校验', status: results.universities },
      { id: 'opendictionary', name: 'Open Dictionary API', url: 'https://opendictionary.dev/docs/', file: 'lexicon.json', license: 'CC BY-SA 4.0', data: 'Wiktionary 英文释义与同义词，仅作英文别名扩展', status: results.lexicon },
      { id: 'benchmark', name: 'Derived Benchmark', url: 'local derivation', file: 'benchmark.json', license: 'derived from the above', data: '项目岗位 ↔ 美国职业显式映射对照表', status: results.benchmark },
    ],
  });
  console.log('\n完成。来源清单：public/evidence/public-apis/sources.json');
}

main().catch(e => { console.error(e); process.exit(1); });
