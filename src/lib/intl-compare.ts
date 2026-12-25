/**
 * 国际参照口径（美国 BLS OEWS May 2025 / O*NET 31.0 / PayCrunch 离线快照）
 * 红线：美元年薪与人民币月薪不做汇率换算、不画进同一坐标轴、不参与本校诊断分数。
 */
import onet from '../../public/evidence/onet.json';
import paycrunch from '../../public/evidence/public-apis/paycrunch.json';
import { publicBenchmark, type BenchmarkRow } from './public-apis';
import { jobs as coreJobs, courses as coreCourses, majors as coreMajors } from './dataset';
import { crossSideMatch } from './graph';

type OnetRow = [string, string, string[]];
const onetRows = onet as OnetRow[];

interface PaycrunchFile { jobs?: { slug: string; name: string; soc: string | null; median: number | null; top_end: number | null }[] }
const pcJobs = ((paycrunch as unknown as PaycrunchFile).jobs || []);

/** 英中概念桥：把 O*NET 英文任务映射到概念标签，再查国内课程名/知识点中的中文对应词 */
const CONCEPT_BRIDGE: { label: string; zh: string[]; en: RegExp }[] = [
  { label: '软件/编程开发', zh: ['程序设计', '软件', '编程', 'Java', 'Python', 'C语言', '开发'], en: /\bsoftware\b|\bprogramming\b|\bcode\b|\bcoding\b|\bapplication development\b/i },
  { label: '数据/统计分析', zh: ['数据分析', '大数据', '统计学', '数据库', '数据结构'], en: /\bdata\b|\bstatistic|\banalytics\b|\bdatabase\b|\bsql\b/i },
  { label: '系统设计/架构', zh: ['系统设计', '架构', '体系结构'], en: /\bdesign\b.*\bsystem|\bsystem architecture|\bsystems design|\btechnical specification/i },
  { label: '测试/质量保障', zh: ['软件测试', '测试技术', '质量保证'], en: /\btest|\bquality assurance|\bvalidation\b|\bdebug/i },
  { label: '项目/协调管理', zh: ['项目管理', '工程项目管理', '项目组织'], en: /\bcoordinat|\bproject management|\bmanage\b.*\bproject|\bschedul|\bplan and direct/i },
  { label: '预算/财务成本', zh: ['预算', '财务会计', '成本会计', '工程造价', '工程概预算'], en: /\bbudget|\bfinancial\b|\bcost|\bexpenditure/i },
  { label: '安全/标准规范', zh: ['信息安全', '工程安全', '安全工程', '标准与规范'], en: /\bsecurity\b|\bsafety\b|\bstandard|\bregulation|\bcompliance/i },
  { label: '文档/报告撰写', zh: ['工程文档', '技术文档', '公文写作', '专业写作'], en: /\bdocumentation\b|\breports?\b|\bmanuals?\b|\bprepare written/i },
  { label: '需求/用户沟通', zh: ['需求分析', '需求工程', '用户研究', '市场调研'], en: /\busers?\b|\bcustomer|\bclient|\brequirements\b|\bstakeholder/i },
  { label: '机器学习/智能算法', zh: ['机器学习', '深度学习', '人工智能', '神经网络', '模型'], en: /\bmachine learning\b|\bartificial intelligence\b|\bneural\b|\bmodels?\b.*\banalys/i },
  { label: '云/运维与部署', zh: ['云', '运维', '部署', '容器', 'Linux', '服务器'], en: /\bcloud\b|\bdeploy|\bmaintenance|\bserver|\bnetwork administrat/i },
  { label: '网络/信息安全', zh: ['网络', '信息安全', '网络安全', '密码'], en: /\bnetwork security\b|\bcomputer network|\bcybersecurity\b|\bfirewall/i },
  { label: '电路/电气系统', zh: ['电路', '电气', '电力', '电子'], en: /\belectric|\bcircuit|\bvoltage|\bwiring/i },
  { label: '机械/CAD制图', zh: ['机械', '制图', 'CAD', '绘图'], en: /\bcad\b|\bcomputer-aided|\bmechanical drawing|\bdrafting/i },
  { label: '水力/水文资源', zh: ['水力', '水文', '水资源', '水工', '水利'], en: /\bhydrolog|\bhydraulic|\bwater resource|\bwater supply/i },
  { label: '测量/空间信息', zh: ['测量', '测绘', '地理信息', '遥感', '空间'], en: /\bsurveying\b|\bgeographic information|\bgis\b|\bcartograph|\bremote sensing/i },
  { label: '施工/现场工程', zh: ['施工', '工程管理', '监理', '建筑'], en: /\bconstruction\b|\bsite inspection|\bstructural\b|\bcivil engineering/i },
  { label: '材料/力学分析', zh: ['材料', '力学', '混凝土', '结构'], en: /\bmaterials?\b|\bmechanics\b|\bconcrete\b|\bstructural analysis/i },
  { label: '教学/培训辅导', zh: ['教学', '教育', '培训', '课程'], en: /\bteach\b|\binstruct|\btraining\b|\bcurriculum/i },
  { label: '研究/实验验证', zh: ['实验', '研究', '仿真', '试验'], en: /\bexperiment|\bresearch\b|\bsimulation\b|\blaboratory\b|\btest theories/i },
  { label: '故障诊断/维修', zh: ['故障', '维修', '维护', '检修', '诊断'], en: /\btroubleshoot|\brepair\b|\bdiagnos|\bmaintenance and repair/i },
  { label: '政策/公共事务', zh: ['政策', '公共管理', '行政', '社会治理'], en: /\bpublic policy\b|\bregulatory\b|\bpublic administration\b|\bprogram implementation/i },
  { label: '审计/核算', zh: ['审计', '会计', '核算', '财务'], en: /\baudit|\baccounting\b|\btax\b|\bfinancial statements/i },
];

export function intlBenchmarkList() {
  return publicBenchmark.map((r) => ({
    job: r.job, label: r.label, usOccupation: r.usOccupation, soc: r.soc,
    medianUsd: r.medianUsd, growthPct: r.growthPct, blsVerified: r.blsVerified,
  }));
}

export interface IntlCompareResult {
  benchmark: BenchmarkRow;
  paycrunchExtra: { name: string; median: number | null; top_end: number | null }[];
  onet: { codes: string[]; title: string; tasks: string[] } | null;
  domesticJob: { id: string; title: string; salary: string; skills: string[]; topMajors: string[] } | null;
  taskAnalysis: { en: string; concepts: string[]; covered: boolean; courses: string[] }[];
  conceptSummary: { label: string; courses: string[]; taskCount: number }[];
  taskCoverPct: number;
  scopeNote: string;
}

const taskBridgeCache = new Map<string, { concepts: string[]; covered: boolean; courses: string[] }>();

function analyzeTask(en: string) {
  const cached = taskBridgeCache.get(en);
  if (cached) return cached;
  const concepts = CONCEPT_BRIDGE.filter((c) => c.en.test(en));
  const courseSet = new Set<string>();
  for (const c of concepts) {
    for (const course of coreCourses) {
      if (c.zh.some((z) => course.name.includes(z))) courseSet.add(course.name);
    }
  }
  const courses = [...courseSet].slice(0, 4);
  const out = { concepts: concepts.map((c) => c.label), covered: courses.length > 0 && concepts.length > 0, courses };
  taskBridgeCache.set(en, out);
  return out;
}

export function intlCompare(jobKey?: string): IntlCompareResult {
  const bm = publicBenchmark.find((r) => r.job === jobKey || r.label.includes(jobKey || '\0'))
    || publicBenchmark.find((r) => r.soc && jobKey && r.soc.startsWith(jobKey))
    || publicBenchmark[0];

  // O*NET 职业匹配（SOC 如 15-1252 对应 15-1252.00 / .01 等细分）
  const matchedOnet = onetRows.filter(([code]) => bm.soc && (code === bm.soc || code.startsWith(`${bm.soc}.`)));
  const mainOnet = matchedOnet.find(([c]) => c.endsWith('.00')) || matchedOnet[0] || null;
  const tasks = mainOnet
    ? Array.from(new Set(matchedOnet.flatMap((r) => r[2]))).slice(0, 10)
    : [];

  const taskAnalysis = tasks.map((en) => ({ en, ...analyzeTask(en) }));
  const conceptMap = new Map<string, Set<string>>();
  for (const ta of taskAnalysis) {
    for (const cn of ta.concepts) {
      if (!conceptMap.has(cn)) conceptMap.set(cn, new Set());
    }
    // 概念下累加该任务命中的课程
    const concepts = CONCEPT_BRIDGE.filter((c) => ta.concepts.includes(c.label));
    for (const c of concepts) {
      for (const course of coreCourses) {
        if (c.zh.some((z) => course.name.includes(z))) conceptMap.get(c.label)!.add(course.name);
      }
    }
  }
  const conceptSummary = [...conceptMap.entries()].map(([label, set]) => ({
    label, courses: [...set].slice(0, 5), taskCount: taskAnalysis.filter((t) => t.concepts.includes(label)).length,
  })).sort((a, b) => b.taskCount - a.taskCount);

  const dJob = coreJobs.find((j) => j.id === bm.job);
  let domesticJob: IntlCompareResult['domesticJob'] = null;
  if (dJob) {
    const topMajors = [...coreMajors.slice(0, 62)]
      .map((m) => ({ name: m.name, sc: crossSideMatch(m, dJob) }))
      .sort((a, b) => b.sc - a.sc).slice(0, 3).map((x) => `${x.name}（${(x.sc * 100).toFixed(0)}%）`);
    domesticJob = { id: dJob.id, title: dJob.title, salary: dJob.salary, skills: dJob.skills, topMajors };
  }

  const pcExtra = pcJobs.filter((p) => bm.soc && p.soc && p.soc === bm.soc).slice(0, 3)
    .map((p) => ({ name: p.name, median: p.median, top_end: p.top_end }));

  const coveredCount = taskAnalysis.filter((t) => t.covered).length;
  return {
    benchmark: bm,
    paycrunchExtra: pcExtra,
    onet: mainOnet ? { codes: matchedOnet.map((m) => m[0]), title: mainOnet[1], tasks } : null,
    domesticJob,
    taskAnalysis,
    conceptSummary,
    taskCoverPct: Math.round((coveredCount / Math.max(1, taskAnalysis.length)) * 100),
    scopeNote: '国际参照口径：年薪均为美元（BLS OEWS May 2025 / PayCrunch 快照），与国内岗位「K/月」人民币月薪分列展示、不做汇率换算；O*NET 英文任务与国内课程的对应通过公开概念词桥确定性匹配，不代表课程内容完全等价。',
  };
}
