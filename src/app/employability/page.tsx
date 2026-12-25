'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, Compass, Grid3X3, Calculator, FileSearch, Globe2, Sparkles,
  ArrowRight, ExternalLink, Printer, AlertTriangle, CheckCircle2, XCircle, RefreshCw, Layers,
  UserCheck, TrendingUp, ShieldAlert, Calculator as CalcIcon, BookOpenCheck, Microscope,
} from 'lucide-react';
import { Card, SectionHeader, Badge, StatCard, ProgressBar, Segmented, Loading, Empty } from '@/components/ui';
import EChart from '@/components/EChart';
import { graphOption } from '@/lib/charts';
import { moatQuadrantOption, skillGapOption, frontierOption, salaryUsdOption } from '@/lib/lab-charts';
import type { GraphPayload } from '@/lib/types';
import type { MoatDetail, MoatRow, BarrierStat, JobSector } from '@/lib/job-market';
import MoatTraceModal from '@/components/employability/MoatTraceModal';
import StudentTab from '@/components/employability/StudentTab';
import TrendTab from '@/components/employability/TrendTab';
import type { SkillGapResult, KnapsackResult, SyllabusAuditResult } from '@/lib/reform-lab';
import type { IntlCompareResult } from '@/lib/intl-compare';

interface BootData {
  schoolMajors: string[];
  curatedMajors: { name: string; code: string }[];
  catalogMajors: { code: string; name: string }[];
  jobs: { id: string; title: string; industry: string; salary: string; count: number }[];
  industries: string[];
  publicStats: { total: number; exactRowTotal: number; expandedRowTotal: number; unlimited: number };
  moatSchool: MoatRow[];
  moatAll: MoatRow[];
  activeSchoolPlanCodes: string[];
  sectorOptions: { key: JobSector; label: string; desc: string }[];
  sectorTotals: { key: JobSector; label: string; rows: number; headcount: number; sharePct: number }[];
  barriers: BarrierStat[];
  intlList: { job: string; label: string; usOccupation: string | null; soc: string | null; medianUsd: number | null; growthPct: number | null; blsVerified: boolean }[];
  syllabusSample: string;
}

type TabKey = 'moat' | 'student' | 'gap' | 'knap' | 'audit' | 'trend' | 'intl';
const TABS: { key: TabKey; label: string; sub: string; icon: React.ReactNode }[] = [
  { key: 'moat', label: '就业护城河', sub: '2,371 条真实统招代码', icon: <ShieldCheck size={14} /> },
  { key: 'student', label: '学生可报岗位', sub: '证书硬过滤与解锁测算', icon: <UserCheck size={14} /> },
  { key: 'gap', label: '技能缺口四象限', sub: '真空技能与三张课程清单', icon: <Grid3X3 size={14} /> },
  { key: 'knap', label: '学分背包优化', sub: '0/1 动态规划精确选组', icon: <Calculator size={14} /> },
  { key: 'audit', label: '培养方案体检', sub: '粘贴文本 · 逐行批注', icon: <FileSearch size={14} /> },
  { key: 'trend', label: '趋势与导入', sub: '导入职位表 · 真实跨年对比', icon: <TrendingUp size={14} /> },
  { key: 'intl', label: '国际能力对标', sub: 'BLS / O*NET 美国口径', icon: <Globe2 size={14} /> },
];

const LOCAL_SECTORS: { key: JobSector; label: string; desc: string }[] = [
  { key: 'all', label: '全部统招口径', desc: '2,371 条全量（含教师、医疗等编制岗，师范/医学类天然占优）' },
  { key: 'edu', label: '教育教学岗', desc: '剔除医护岗后仍偏师范：教师、辅导员、教研岗位' },
  { key: 'med', label: '医疗卫生岗', desc: '医师、护士、医技等岗位' },
  { key: 'mgmt', label: '综合管理岗', desc: '管理类及综合管理职能岗位' },
  { key: 'tech', label: '其他专技岗', desc: '除教育、医疗外的专业技术岗位（信息、工程、财务、农林等）' },
];

const usd = (v: number | null | undefined) => (v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US'));

export default function EmployabilityPage() {
  const [tab, setTab] = useState<TabKey>('moat');
  const [boot, setBoot] = useState<BootData | null>(null);
  const [bootErr, setBootErr] = useState('');

  // 共享的专业选择（全站联动：护城河 / 技能缺口 / 处方单）
  const [majorCode, setMajorCode] = useState('080902'); // 软件工程
  const [majorName, setMajorName] = useState('软件工程');

  // Moat
  const [moat, setMoat] = useState<MoatDetail | null>(null);
  const [moatLoading, setMoatLoading] = useState(false);
  const [moatScope, setMoatScope] = useState<'school' | 'all'>('school');
  const [onlyExact, setOnlyExact] = useState(false);
  const [pickedQuad, setPickedQuad] = useState<string>('');
  const [sector, setSector] = useState<JobSector>('all');
  const [sectorRank, setSectorRank] = useState<{ school: MoatRow[]; all: MoatRow[] } | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);

  // SkillGap
  const [jobId, setJobId] = useState('job-java');
  const [gap, setGap] = useState<SkillGapResult | null>(null);
  const [gapLoading, setGapLoading] = useState(false);
  const [pickedSkill, setPickedSkill] = useState<string>('');

  // Knapsack
  const [knapBudget, setKnapBudget] = useState(14);
  const [knapBase, setKnapBase] = useState('');
  const [knap, setKnap] = useState<KnapsackResult | null>(null);
  const [knapLoading, setKnapLoading] = useState(false);
  const [semesterCap, setSemesterCap] = useState(8);

  // Syllabus
  const [sylText, setSylText] = useState('');
  const [sylJobId, setSylJobId] = useState('');
  const [audit, setAudit] = useState<SyllabusAuditResult | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditTried, setAuditTried] = useState(false);

  // Intl
  const [intlKey, setIntlKey] = useState('job-java');
  const [intl, setIntl] = useState<IntlCompareResult | null>(null);
  const [intlLoading, setIntlLoading] = useState(false);

  useEffect(() => {
    fetch('/api/employability?kind=boot').then((r) => r.json()).then((d: BootData) => {
      setBoot(d);
      setSylText(d.syllabusSample);
    }).catch((e) => setBootErr(String(e?.message || e)));
    const p = new URLSearchParams(window.location.search);
    const t = p.get('tab') as TabKey | null;
    if (t && TABS.some((x) => x.key === t)) setTab(t);
    const m = p.get('major');
    if (m) {
      // 延迟到 boot 返回后解析代码/名称
      setPendingMajor(m);
    }
    const j = p.get('job');
    if (j) { setJobId(j); setIntlKey(j); }
    const sc = p.get('sector') as JobSector | null;
    if (sc && LOCAL_SECTORS.some((x) => x.key === sc)) setSector(sc);
  }, []);

  const [pendingMajor, setPendingMajor] = useState('');
  useEffect(() => {
    if (!boot || !pendingMajor) return;
    const hit = boot.catalogMajors.find((c) => c.code === pendingMajor || c.name === pendingMajor);
    if (hit) { setMajorCode(hit.code); setMajorName(hit.name); }
    setPendingMajor('');
  }, [boot, pendingMajor]);

  const selectMajorByName = useCallback((nameOrCode: string) => {
    if (!boot) return;
    const hit = boot.catalogMajors.find((c) => c.code === nameOrCode || c.name === nameOrCode);
    if (hit) { setMajorCode(hit.code); setMajorName(hit.name); }
  }, [boot]);

  // Moat fetch
  useEffect(() => {
    if (tab !== 'moat') return;
    let dead = false;
    setMoatLoading(true);
    fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'moat', major: majorCode, sector }) })
      .then((r) => r.json()).then((d: MoatDetail) => { if (!dead && d.summary) { setMoat(d); setPickedQuad(''); } })
      .catch(() => null).finally(() => { if (!dead) setMoatLoading(false); });
    if (sector !== 'all') {
      fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'moatRankingSector', sector }) })
        .then((r) => r.json()).then((d: { school: MoatRow[]; all: MoatRow[] }) => { if (!dead && d.school) setSectorRank(d); })
        .catch(() => null);
    } else {
      setSectorRank(null);
    }
    return () => { dead = true; };
  }, [tab, majorCode, sector]);

  // SkillGap fetch
  useEffect(() => {
    if (tab !== 'gap') return;
    let dead = false;
    setGapLoading(true);
    fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'skillGap', major: majorCode, jobId }) })
      .then((r) => r.json()).then((d: SkillGapResult) => { if (!dead && d.points) { setGap(d); setPickedSkill(''); } })
      .catch(() => null).finally(() => { if (!dead) setGapLoading(false); });
    return () => { dead = true; };
  }, [tab, majorCode, jobId]);

  // Knapsack fetch
  useEffect(() => {
    if (tab !== 'knap') return;
    let dead = false;
    setKnapLoading(true);
    const timer = setTimeout(() => {
      fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'knapsack', jobId, budget: knapBudget, baseMajor: knapBase, semesterCap }) })
        .then((r) => r.json()).then((d: KnapsackResult) => { if (!dead && d.selected) setKnap(d); })
        .catch(() => null).finally(() => { if (!dead) setKnapLoading(false); });
    }, 180);
    return () => { dead = true; clearTimeout(timer); };
  }, [tab, jobId, knapBudget, knapBase, semesterCap]);

  // Intl fetch
  useEffect(() => {
    if (tab !== 'intl') return;
    let dead = false;
    setIntlLoading(true);
    fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'intlCompare', job: intlKey }) })
      .then((r) => r.json()).then((d: IntlCompareResult) => { if (!dead && d.benchmark) setIntl(d); })
      .catch(() => null).finally(() => { if (!dead) setIntlLoading(false); });
    return () => { dead = true; };
  }, [tab, intlKey]);

  // Syllabus auto-run on first open (with sample text ready)
  const runAudit = useCallback((txt: string, jid: string) => {
    if (!txt.trim()) return;
    setAuditLoading(true);
    fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'syllabusAudit', text: txt, jobId: jid || undefined }) })
      .then((r) => r.json()).then((d: SyllabusAuditResult) => { if (d.skills) setAudit(d); })
      .catch(() => null).finally(() => setAuditLoading(false));
  }, []);

  useEffect(() => {
    if (tab !== 'audit' || auditTried || !sylText || !boot) return;
    setAuditTried(true);
    runAudit(sylText, sylJobId);
  }, [tab, auditTried, sylText, boot, sylJobId, runAudit]);

  const schoolSet = useMemo(() => new Set(boot?.schoolMajors || []), [boot]);
  const majorOptgroups = useMemo(() => {
    if (!boot) return null;
    const schoolCodes = new Set<string>();
    for (const n of boot.schoolMajors) {
      const c = boot.catalogMajors.find((m) => m.name === n);
      if (c) schoolCodes.add(c.code);
    }
    return {
      school: boot.schoolMajors.map((n) => ({ code: boot.catalogMajors.find((m) => m.name === n)?.code || '', name: n })).filter((x) => x.code),
      others: boot.catalogMajors.filter((c) => !schoolCodes.has(c.code)),
    };
  }, [boot]);

  const prescriptionHref = `/employability/prescription?major=${encodeURIComponent(majorCode)}&job=${encodeURIComponent(gap?.focusJob.id || jobId)}`;

  const MajorSelect = () => (
    <select value={majorCode} onChange={(e) => selectMajorByName(e.target.value)} className="input !w-auto !min-w-[190px] !py-2 !text-xs">
      {majorOptgroups ? (
        <>
          <optgroup label="河北水利电力学院公开专业（37）">
            {majorOptgroups.school.map((m) => <option key={m.code} value={m.code}>{m.name}{schoolSet.has(m.name) ? '' : ''}</option>)}
          </optgroup>
          <optgroup label="教育部全目录其他专业（含目录推算）">
            {majorOptgroups.others.map((m) => <option key={m.code} value={m.code}>{m.name}（{m.code}）</option>)}
          </optgroup>
        </>
      ) : <option value={majorCode}>{majorName}</option>}
    </select>
  );

  const JobSelect = ({ value, onChange, withAuto }: { value: string; onChange: (v: string) => void; withAuto?: boolean }) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="input !w-auto !max-w-[260px] !py-2 !text-xs">
      {withAuto && <option value="">自动匹配最相近岗位</option>}
      {boot?.jobs.map((j) => <option key={j.id} value={j.id}>{j.title}（{j.industry}）</option>)}
    </select>
  );

  return (
    <div className="space-y-4">
      {/* 顶部导航与口径说明 */}
      <Card className="relative overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="blue"><Sparkles size={11} /> 就业证据实验室</Badge>
              <Badge tone="green">公开证据 · 2,371 条统招</Badge>
              <Badge tone="amber">改革模拟 · 本地确定性算法</Badge>
            </div>
            <h2 className="mt-2 text-[20px] font-bold tracking-tight text-ink-900">从「抢同一批岗位」算护城河，到一张能下载的课程改革处方单</h2>
            <p className="mt-1.5 max-w-4xl text-[12px] leading-relaxed text-ink-500">
              公开证据与改革模拟严格分栏：护城河、资格门槛与岗位原文取自 2,371 条石家庄统招公告（本科段代码 + 专业类代码解析）；技能缺口、背包与体检使用演示岗位库与确定性算法，所有结论可追溯。
            </p>
          </div>
          <Link href={prescriptionHref} className="btn-primary !px-4 !py-2.5 !text-xs">
            <Printer size={14} /> 生成当前专业改革处方单
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition-all ${tab === t.key ? 'border-brand-300 bg-brand-600 text-white shadow-sm' : 'border-ink-200 bg-surface text-ink-600 hover:border-brand-200 hover:text-brand-700'}`}>
              {t.icon}<span className="font-medium">{t.label}</span>
              <span className={`hidden text-[10px] xl:inline ${tab === t.key ? 'text-white/75' : 'text-ink-400'}`}>· {t.sub}</span>
            </button>
          ))}
        </div>
      </Card>

      {bootErr && <Card><Empty text={`基础数据加载失败：${bootErr}（请刷新重试）`} /></Card>}

      {/* ================= Tab 1：就业护城河 ================= */}
      {tab === 'moat' && (
        <>
          <div className="space-y-2.5 rounded-xl border border-ink-100 bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
                <span className="font-medium">分析专业</span><MajorSelect />
                <span className="text-[11px] text-ink-400">代码 {moat?.summary.code || majorCode} · 本科段 6 位代码 + 4 位专业类</span>
                {boot?.activeSchoolPlanCodes?.includes(majorCode) && <Badge tone="green"><BookOpenCheck size={10} /> 已启用校本方案</Badge>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {moat && (
                  <button onClick={() => setTraceOpen(true)} className="btn-ghost !px-2.5 !py-1.5 !text-[11px]"><Microscope size={12} /> 计算溯源与本科段截取</button>
                )}
                {moat && (
                  <Link href={`/majors/profile?major=${encodeURIComponent(moat.summary.code)}`} className="btn-ghost !px-2.5 !py-1.5 !text-[11px]">专业画像 <ArrowRight size={12} /></Link>
                )}
              </div>
            </div>
            <div className="border-t border-ink-100 pt-2.5">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-500">
                <span className="font-medium text-ink-700">岗位编制分层（纠偏「教师/医疗岗霸榜」）</span>
                <span className="text-ink-400">切换后所有护城河分数、共现图与榜单均只在对应岗位池内重算</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {(boot?.sectorOptions || LOCAL_SECTORS).map((so) => {
                  const tot = moat?.sectorTotals?.find((t) => t.key === so.key) || boot?.sectorTotals?.find((t) => t.key === so.key);
                  return (
                    <button key={so.key} onClick={() => setSector(so.key)} title={so.desc}
                      className={`rounded-xl border px-3 py-2 text-left transition-all ${sector === so.key ? 'border-brand-400 bg-brand-50/70 ring-1 ring-brand-200' : 'border-ink-200 bg-surface hover:border-brand-200'}`}>
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className={`font-semibold ${sector === so.key ? 'text-brand-700' : 'text-ink-800'}`}>{so.label}</span>
                        {tot && <span className="font-mono text-[10.5px] text-ink-400">{tot.sharePct}%</span>}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-ink-500">{tot ? `${tot.rows} 条岗位 · 招 ${tot.headcount} 人` : ''}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {!moat || moat.sector !== sector ? <Card><Loading text="正在解析 2,371 条统招专业代码（当前分层口径）…" /></Card> : (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <StatCard label="精确代码岗位" value={moat.summary.exactJobs} unit="条" tone="brand" hint="本科段点名 6 位专业代码" />
                <StatCard label="含专业类扩展" value={moat.summary.expandedJobs} unit="条" tone="brand" hint={`另含 ${moat.summary.classOnlyJobs} 条仅靠专业类代码命中`} />
                <StatCard label="招聘覆盖单位" value={moat.summary.units} unit="家" tone="brand" hint={`合计计划招聘 ${moat.summary.headcount} 人`} />
                <StatCard label="护城河指数" value={moat.summary.moatScore ?? '样本不足'} unit={moat.summary.moatScore == null ? '' : '/100'} tone={moat.summary.moatScore == null ? 'brand' : 'green'} hint={`${moat.sectorLabel} · 机会广度50%+竞争排他50%`} />
                <StatCard label="平均同坑竞争专业" value={moat.summary.avgAccepted} unit="个" tone="orange" hint="每个岗位同时向多少专业开放" />
                <StatCard label="不限专业岗位池" value={moat.unlimitedCount} unit="条" tone="brand" hint="另算不分摊，全员可报" />
              </div>

              <div className="grid gap-4 xl:grid-cols-2">
                <Card pad={false}>
                  <div className="border-b border-ink-100 p-4">
                    <SectionHeader
                      title="岗位共现竞争网络"
                      sub="两个专业同时出现在同一岗位的本科可报清单 = 真实抢岗关系；越密的连线代表竞争越直接"
                      icon={<Layers size={15} />}
                      extra={<Badge tone="blue">{moat.graph.nodes.length} 专业 · {moat.graph.links.length} 关系</Badge>}
                    />
                  </div>
                  <EChart height={400} option={graphOption(moat.graph as unknown as GraphPayload, 'macro')} />
                </Card>

                <Card pad={false}>
                  <div className="border-b border-ink-100 p-4">
                    <SectionHeader
                      title="课程相似 × 就业竞争 双维四象限"
                      sub="右上「双高真内卷」才是课程与就业双重撞车；点击散点可查看该专业竞争明细"
                      icon={<Compass size={15} />}
                    />
                  </div>
                  <EChart
                    height={400}
                    option={moatQuadrantOption(moat.quadrant)}
                    onEvent={(p) => {
                      const d = (p as { data?: { name?: string } }).data;
                      if (d?.name) setPickedQuad(d.name);
                    }}
                  />
                </Card>
              </div>

              {/* 四象限点选详情 + 共现 Top 对手 */}
              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <SectionHeader title="最抢岗的竞争对手 Top 10" sub="按共同可报岗位条数降序，点击切换焦点" />
                  <div className="space-y-1.5">
                    {moat.coMajors.map((c) => (
                      <button key={c.code} onClick={() => selectMajorByName(c.code)} className="flex w-full items-center gap-2 rounded-lg border border-ink-100 px-2.5 py-1.5 text-left text-[11.5px] transition-colors hover:border-brand-200 hover:bg-brand-50/40">
                        <span className="font-medium text-ink-800">{c.name}</span>
                        <span className="ml-auto font-mono text-[10.5px] text-ink-400">{c.jobOverlapPct}% 重叠</span>
                        <Badge tone="orange">{c.coJobs} 岗</Badge>
                      </button>
                    ))}
                  </div>
                </Card>
                <Card className="lg:col-span-2">
                  <SectionHeader
                    title={pickedQuad ? `象限焦点：${pickedQuad}` : '如何读这张四象限？'}
                    sub="课程相似度取自图谱确定性 pairSimilarity，岗位重叠率取自真实招聘可报专业集合的 Jaccard"
                    extra={pickedQuad && <button onClick={() => selectMajorByName(pickedQuad)} className="btn-ghost !px-2.5 !py-1 !text-[11px]">以此专业为中心 <ArrowRight size={11} /></button>}
                  />
                  {pickedQuad && moat.quadrant.find((q) => q.name === pickedQuad) ? (
                    (() => {
                      const q = moat.quadrant.find((x) => x.name === pickedQuad)!;
                      return (
                        <div className="grid gap-3 sm:grid-cols-4">
                          <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-400">象限归属</div><div className="mt-1 text-sm font-bold text-brand-600">{q.tag}</div></div>
                          <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-400">课程相似度</div><div className="mt-1 font-mono text-lg font-bold text-ink-900">{q.courseSim}</div></div>
                          <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-400">就业重叠率</div><div className="mt-1 font-mono text-lg font-bold text-ink-900">{q.jobOverlap}%</div></div>
                          <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-400">共同可报岗位</div><div className="mt-1 font-mono text-lg font-bold text-ink-900">{q.coJobs} 条</div></div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="grid gap-2.5 text-[12px] leading-relaxed text-ink-600 sm:grid-cols-2">
                      <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3"><b className="text-rose-700">双高真内卷（右上）</b>：课程像、又频繁抢同一批岗位代码。同质化治理应优先看这一类，而不是只看课程表。</div>
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3"><b className="text-indigo-700">跨界抢岗（左上）</b>：课程差异大却大量同岗竞争，多来自「专业类打包招聘」或宽口径管理岗。</div>
                      <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3"><b className="text-blue-700">课程像 · 岗位错位（右下）</b>：课程重叠但出口岗位不同，适合做方向分流而非互相替代。</div>
                      <div className="rounded-xl border border-ink-200 bg-surface-2 p-3 text-ink-500">口径提示：本校门槛附加条件占比 <b className="text-ink-800">{moat.summary.restrictShare}%</b>（如教师资格、服务期、性别/户籍等），标签：{moat.summary.tagsTop.join('、') || '无明显集中标签'}。</div>
                    </div>
                  )}
                </Card>
              </div>

              {/* 本校排行榜 + 资格门槛 */}
              <div className="grid gap-4 xl:grid-cols-3">
                <Card className="xl:col-span-2" pad={false}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-4">
                    <SectionHeader title={`${moatScope === 'school' ? '本校 37 个公开专业统招覆盖榜' : '全目录专业机会面 Top 80'}（${moat.sectorLabel}）`} sub="精确代码岗位与专业类扩展分开显示；点击行切换上方所有分析" icon={<ShieldCheck size={15} />} />
                    <Segmented value={moatScope} onChange={(v) => setMoatScope(v)} size="sm" options={[{ value: 'school', label: '本校 37 专业' }, { value: 'all', label: '全目录 Top 80' }]} />
                  </div>
                  <div className="max-h-[430px] overflow-y-auto px-4 pb-4">
                    <table className="w-full text-left text-[11.5px]">
                      <thead className="sticky top-0 z-10 bg-surface text-[10.5px] text-ink-400">
                        <tr className="border-b border-ink-100">
                          <th className="py-2 pr-2">#</th><th className="py-2">专业</th><th className="py-2 text-right">精确岗位</th><th className="py-2 text-right">含类扩展</th><th className="py-2">覆盖规模</th><th className="py-2 text-right">护城河</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(moatScope === 'school' ? (sector !== 'all' && sectorRank ? sectorRank.school : boot?.moatSchool || []) : (sector !== 'all' && sectorRank ? sectorRank.all : boot?.moatAll || [])).map((r, i) => (
                          <tr key={r.code} onClick={() => selectMajorByName(r.code)} className={`cursor-pointer border-b border-ink-50 transition-colors hover:bg-brand-50/40 ${r.code === majorCode ? 'bg-brand-50/70' : ''}`}>
                            <td className="py-2 pr-2 font-mono text-ink-400">{i + 1}</td>
                            <td className="py-2 font-medium text-ink-800">{r.name}<span className="ml-1.5 font-mono text-[10px] text-ink-400">{r.code}</span></td>
                            <td className="py-2 text-right font-mono text-ink-800">{r.exactJobs}</td>
                            <td className="py-2 text-right font-mono font-semibold text-brand-600">{r.expandedJobs}</td>
                            <td className="py-2 pl-3 pr-2"><div className="h-1.5 w-full max-w-[110px] rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, r.expandedJobs * 3)}%` }} /></div></td>
                            <td className="py-2 text-right font-mono font-semibold text-ink-800">{r.moatScore ?? <span className="text-[10px] font-normal text-ink-400">样本少</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card>
                  <SectionHeader title="统招附加资格门槛分布" sub="2,371 条公告「其他条件」原文正则统计 · 非技能编造" icon={<AlertTriangle size={15} />} extra={<Badge tone="amber">真实原文</Badge>} />
                  <div className="space-y-2.5">
                    {(boot?.barriers || []).map((b) => (
                      <div key={b.key} className="rounded-xl border border-ink-100 p-2.5">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="font-medium text-ink-800">{b.label}</span>
                          <span className="font-mono text-[11px] text-ink-600">{b.jobs} 条 · {b.pct}%</span>
                        </div>
                        <div className="mt-1.5"><ProgressBar value={b.pct} tone={b.kind === '身份/政策' ? 'orange' : 'brand'} /></div>
                        <div className="mt-1.5 flex items-center gap-1.5 text-[10px]">
                          <Badge tone={b.kind === '身份/政策' ? 'gray' : 'blue'}>{b.kind}</Badge>
                          {b.kind === '资格/能力' && (
                            <span className="text-ink-400">公开摘录支撑课：{b.supportCourses.length ? b.supportCourses.slice(0, 2).join('、') : '未见明确课程'}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 rounded-lg bg-amber-50/70 p-2.5 text-[10.5px] leading-relaxed text-amber-800">
                    注：「未在公开摘录命中」不代表学校未开设（招生网仅列主要课程）。教师资格相关门槛高达 1,100+ 条而理工公开摘录中少见教育类课程，提示需关注「教师口语 / 教资面试」等第二课堂能力补充。
                  </p>
                </Card>
              </div>

              {/* 真实岗位样本 */}
              <Card pad={false}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 px-4 py-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-ink-900">真实招聘岗位台账（{moat.summary.name} · {moat.sectorLabel} · 前 30 条）</span>
                    <Badge tone="blue">{moat.summary.isSchool ? '本校开设专业' : '目录收录专业'}</Badge>
                  </div>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11.5px] text-ink-600">
                    <input type="checkbox" checked={onlyExact} onChange={(e) => setOnlyExact(e.target.checked)} /> 只看精确 6 位代码岗位
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11.5px]">
                    <thead className="bg-surface-2 text-[10.5px] text-ink-500">
                      <tr><th className="px-4 py-2.5">序号</th><th className="px-4 py-2.5">招聘单位</th><th className="px-4 py-2.5">类别/学历/人数</th><th className="px-4 py-2.5">专业要求原文（本科段相关）</th><th className="px-4 py-2.5">匹配口径</th><th className="px-4 py-2.5">原文</th></tr>
                    </thead>
                    <tbody>
                      {moat.sampleJobs.filter((r) => !onlyExact || r.exact).map((r) => (
                        <tr key={r.id} className="border-t border-ink-100 align-top hover:bg-surface-2">
                          <td className="px-4 py-2.5 font-mono text-ink-400">{r.id}</td>
                          <td className="px-4 py-2.5 font-medium text-ink-800">{r.unit}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-ink-500">{r.post} · {r.degree} · {r.count}人</td>
                          <td className="max-w-[420px] px-4 py-2.5 leading-relaxed text-ink-600"><div className="line-clamp-2" title={r.majorReq}>{r.majorReq}</div>{r.other && <div className="mt-0.5 line-clamp-1 text-[10px] text-ink-400" title={r.other}>附加：{r.other}</div>}</td>
                          <td className="px-4 py-2.5"><Badge tone={r.exact ? 'blue' : 'gray'}>{r.exact ? '精确代码' : '专业类扩展'}</Badge></td>
                          <td className="whitespace-nowrap px-4 py-2.5"><a href={r.url} target="_blank" rel="noreferrer" title={r.urlKind === 'row' ? '单岗位官方公告直链' : '跳转石家庄市人社局官方招聘公告页（岗位计划表随公告发布）'} className="inline-flex items-center gap-1 text-brand-600 hover:underline">{r.urlKind === 'row' ? '岗位页' : '公告原页'} <ExternalLink size={11} /></a></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-ink-100 px-4 py-2 text-[10.5px] text-ink-400">原文来自石家庄市人社局官方招聘公告所附岗位计划表；「公告原页」跳转人社局正式公告页核对岗位表全文，「岗位页」为已收录的单岗直链。</div>
              </Card>
            </>
          )}
          {moatLoading && <div className="text-center text-[11px] text-ink-400">正在更新 {majorName} 的计算…</div>}
        </>
      )}

      {/* ================= Tab 2：技能缺口四象限 ================= */}
      {tab === 'gap' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-100 bg-surface px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
              <span className="font-medium">诊断专业</span><MajorSelect />
              <span className="ml-2 font-medium">参照岗位</span><JobSelect value={jobId} onChange={setJobId} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={`/plans?major=${encodeURIComponent(majorCode)}`} className="btn-ghost !px-3 !py-1.5 !text-xs"><BookOpenCheck size={13} /> {boot?.activeSchoolPlanCodes?.includes(majorCode) ? '已用校本方案 · 管理/更换' : '导入真实校本培养方案'}</Link>
              <Link href={prescriptionHref} className="btn-primary !px-3 !py-1.5 !text-xs"><Printer size={13} /> 导出该组合处方单</Link>
            </div>
          </div>

          {!gap ? <Card><Loading text="正在计算课程—技能契合矩阵…" /></Card> : (
            <>
              <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 px-4 py-2.5 text-[11px] text-amber-900">
                口径提示：本页使用主引擎演示岗位库（{gap.industry} 行业 {gap.points[0]?.industryJobs || 0} 个参照岗位）与课程—技能确定性契合算法，课程来源为「{gap.courseOrigin}」。不与上方 2,371 条统招岗位混算。
              </div>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                <StatCard label="技能真空带（高需求低覆盖）" value={gap.summary.vacuum} unit="项" tone="orange" hint={`需求 ≥ ${gap.xMean} 且覆盖 < ${gap.yThreshold}`} />
                <StatCard label="优势匹配区" value={gap.summary.advantage} unit="项" tone="brand" hint="高需求且已有课程支撑" />
                <StatCard label="平均课程覆盖分" value={gap.summary.meanCover} unit="/100" tone="green" hint={`高覆盖低急需 ${gap.summary.overCover} 项`} />
                <StatCard label="参与评估技能" value={gap.points.length} unit="项" tone="brand" hint="84 项产业技能池全覆盖" />
              </div>

              <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
                <Card pad={false}>
                  <div className="border-b border-ink-100 p-4">
                    <SectionHeader title="岗位技能需求 × 课程覆盖四象限" sub="右下红点为「技能真空带」：岗位群高频要求、本专业课程覆盖偏弱；点击散点看明细" icon={<Grid3X3 size={15} />} extra={<Badge tone={gapLoading ? 'amber' : 'blue'}>{gapLoading ? '计算中' : `${gap.xMean} / ${gap.yThreshold}`}</Badge>} />
                  </div>
                  <EChart height={420} option={skillGapOption(gap.points, gap.xMean, gap.yThreshold)} onEvent={(p) => { const n = (p as { data?: { name?: string } }).data?.name; if (n) setPickedSkill(n); }} />
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-ink-100 px-4 py-3">
                    <span className="mr-1 text-[11px] font-medium text-ink-500">真空带速览（点击查看透视）</span>
                    {gap.points.filter((p) => p.quadrant === '真空带').sort((a, b) => b.x - a.x).slice(0, 10).map((s) => (
                      <button key={s.name} onClick={() => setPickedSkill(s.name)}
                        className={`chip !py-1 !text-[10.5px] transition-colors ${(pickedSkill || gap.points.filter((p) => p.quadrant === '真空带').sort((a, b) => b.x - a.x)[0]?.name) === s.name ? 'border-rose-300 bg-rose-50 font-semibold text-rose-700' : 'border-ink-200 bg-surface-2 text-ink-600 hover:border-rose-200'}`}
                        title={`需求指数 ${s.x} · 当前覆盖 ${s.y}`}>{s.name}</button>
                    ))}
                    <span className="ml-auto hidden text-[10px] text-ink-400 sm:inline">悬停图中散点可显示名称</span>
                  </div>
                </Card>

                <Card>
                  <SectionHeader title={pickedSkill ? `技能透视：${pickedSkill}` : '点击左侧散点查看技能透视'} sub="该技能的行业提及频次、本校覆盖课程与建议补法" />
                  {(() => {
                    const sp = gap.points.find((x) => x.name === pickedSkill) || gap.points.filter((p) => p.quadrant === '真空带').sort((a, b) => b.x - a.x)[0];
                    if (!sp) return <Empty text="暂无数据" />;
                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={sp.quadrant === '真空带' ? 'red' : 'blue'}>{sp.quadrant}</Badge>
                          <Badge tone="blue">{sp.category}</Badge>
                          <span className="text-xs text-ink-500">需求 {sp.x} / 覆盖 {sp.y}</span>
                        </div>
                        <div className="text-xs text-ink-600">在 {gap.industry} 行业 {sp.industryJobs} 个演示岗位中被 <b className="text-ink-900">{sp.mentions}</b> 个岗位直接列为技能要求。</div>
                        <div>
                          <div className="mb-1.5 text-[11px] font-medium text-ink-700">本专业已有支撑课程</div>
                          <div className="flex flex-wrap gap-1.5">{sp.hits.length ? sp.hits.map((h) => <span key={h} className="chip border-emerald-200 bg-emerald-50 text-[10.5px] text-emerald-700">{h}</span>) : <span className="text-[11px] text-rose-600">未识别到直接支撑课程</span>}</div>
                        </div>
                        <div>
                          <div className="mb-1.5 text-[11px] font-medium text-ink-700">建议补法</div>
                          {sp.recommended.length ? (
                            <div className="space-y-1.5">{sp.recommended.map((r) => (
                              <div key={r.name} className="flex items-center justify-between rounded-lg border border-ink-100 px-2.5 py-2 text-xs">
                                <span className="font-medium text-ink-800">{r.name}</span>
                                <span className="font-mono text-[10.5px] text-ink-400">{r.credits}学分/{r.hours}学时 · 契合 {r.fit}</span>
                              </div>
                            ))}</div>
                          ) : (
                            <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3 text-[11.5px] leading-relaxed text-orange-800">
                              现有 109 门课程池中无高契合课（fit≥0.5）能支撑该技能，建议新设 2 学分 / 32 学时的「{sp.name}产业实训」微模块或校企共建项目，而非硬凑相近课程。
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </Card>
              </div>

              {/* 三张清单 */}
              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <SectionHeader title="新增补足清单" sub={`共 ${gap.addCourses.length} 项 · 区分现有课与拟新设模块`} extra={<Badge tone="green">{gap.addCourses.length}</Badge>} />
                  <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {gap.addCourses.map((c) => (
                      <div key={c.name} className={`rounded-xl border p-3 ${c.isNewModule ? 'border-orange-200 bg-orange-50/40' : 'border-ink-100 bg-surface'}`}>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-ink-800">{c.name}</span>
                          {c.isNewModule ? <Badge tone="orange">拟新设模块</Badge> : <Badge tone="blue">现有课程</Badge>}
                        </div>
                        <div className="mt-1 font-mono text-[10.5px] text-ink-500">{c.credits} 学分 · {c.hours} 学时{c.fit != null ? ` · 契合 ${c.fit}` : ''}</div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-600">{c.reason}</p>
                      </div>
                    ))}
                  </div>
                </Card>
                <Card>
                  <SectionHeader title="保持强化清单" sub={`共 ${gap.keepCourses.length} 门 · 对目标岗位有明确支撑`} extra={<Badge tone="blue">{gap.keepCourses.length}</Badge>} />
                  <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {gap.keepCourses.map((c) => (
                      <div key={c.name} className="rounded-xl border border-ink-100 p-3">
                        <div className="flex items-center justify-between text-xs"><span className="font-semibold text-ink-800">{c.name}</span><span className="font-mono text-[10.5px] text-ink-400">{c.credits}学分 / {c.hours}学时</span></div>
                        {c.skills.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{c.skills.map((s) => <span key={s} className="chip border-brand-100 bg-brand-50/60 text-[10px] text-brand-700">{s}</span>)}</div>}
                      </div>
                    ))}
                  </div>
                </Card>
                <Card>
                  <SectionHeader title="学时复核清单" sub={`共 ${gap.reviewCourses.length} 门 · 相对关联最弱，不建议简单删课`} extra={<Badge tone="amber">{gap.reviewCourses.length}</Badge>} />
                  <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
                    {gap.reviewCourses.map((c) => (
                      <div key={c.name} className="rounded-xl border border-ink-100 p-3">
                        <div className="flex items-center justify-between gap-2 text-xs"><span className="font-semibold text-ink-800">{c.name}</span><span className="font-mono text-[10px] text-ink-400">{c.credits != null ? `${c.credits}学分 / ${c.hours}学时` : '学分学时按培养方案'}</span></div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-500">{c.reason}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          )}
        </>
      )}

      {/* ================= Tab 3：学分背包优化 ================= */}
      {tab === 'knap' && (
        <>
          <Card>
            <SectionHeader title="学分约束下的最优选课 / 组课优化器" sub="给定可用学分上限，用 0/1 背包动态规划求全局最优课程组合；同时对照单位学分贪心法" icon={<Calculator size={16} />} />
            <div className="mt-2 grid items-end gap-x-5 gap-y-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="flex flex-col gap-1 text-xs text-ink-600">
                <span>目标岗位</span>
                <JobSelect value={jobId} onChange={setJobId} />
              </div>
              <div className="flex flex-col gap-1 text-xs text-ink-600">
                <span>基础专业（增选基底）</span>
                <select value={knapBase} onChange={(e) => setKnapBase(e.target.value)} className="input !w-full !py-2 !text-xs">
                  <option value="">纯选课包模式（不叠加基础课）</option>
                  <option value={majorCode}>在当前分析专业「{majorName}」基础上增选{boot?.activeSchoolPlanCodes?.includes(majorCode) ? '（用校本课表）' : ''}</option>
                  {boot?.curatedMajors.map((m) => <option key={m.name} value={m.name}>在「{m.name}」基础上增选</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
                <span className="w-full">可用学分预算</span>
                <input type="range" min={4} max={30} step={1} value={knapBudget} onChange={(e) => setKnapBudget(Number(e.target.value))} className="min-w-[80px] flex-1 accent-brand-600" />
                <div className="flex items-center gap-1"><input type="number" min={2} max={40} value={knapBudget} onChange={(e) => setKnapBudget(Math.max(2, Math.min(40, Number(e.target.value) || 2)))} className="input !w-16 !py-1.5 text-center font-mono text-xs" /><span className="text-xs text-ink-500">分</span></div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
                <span className="w-full">单学期新增学分上限（排课约束）</span>
                <input type="range" min={2} max={20} step={1} value={semesterCap} onChange={(e) => setSemesterCap(Number(e.target.value))} className="min-w-[80px] flex-1 accent-brand-600" />
                <div className="flex items-center gap-1"><input type="number" min={2} max={24} value={semesterCap} onChange={(e) => setSemesterCap(Math.max(2, Math.min(24, Number(e.target.value) || 2)))} className="input !w-16 !py-1.5 text-center font-mono text-xs" /><span className="text-xs text-ink-500">/学期</span></div>
              </div>
            </div>
          </Card>

          {!knap ? <Card><Loading text="正在执行背包动态规划…" /></Card> : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="已用学分 / 预算" value={`${knap.usedCredits} / ${knap.budget}`} unit="学分" tone="brand" hint={`总计 ${knap.usedHours} 学时 · 选中 ${knap.selected.length} 门`} />
                <StatCard label="DP 线性化总价值" value={knap.dpScore} unit="分" tone="green" hint={`贪心价值 ${knap.greedyScore}（耗 ${knap.greedyCredits} 学分）`} />
                <StatCard label="课程包单独匹配率" value={knap.packMatch} unit="%" tone="brand" hint="所选课程对目标技能的加权覆盖" />
                {knap.mode === 'augment'
                  ? <StatCard label="增选后岗位匹配率" value={knap.afterMatch} unit="%" tone="green" hint={`改前 ${knap.beforeMatch}% → 提升 ${(knap.afterMatch - knap.beforeMatch).toFixed(1)} 个百分点`} />
                  : <StatCard label="背包 vs 贪心对照" value={knap.greedyBeaten ? 'DP 更优' : '两者持平'} tone={knap.greedyBeaten ? 'green' : 'brand'} hint={knap.greedyBeaten ? `价值高出 ${((knap.dpScore - knap.greedyScore) / Math.max(0.01, knap.greedyScore) * 100).toFixed(1)}%` : '本预算下性价比贪心也达到最优'} />}
              </div>

              <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
                <Card pad={false}>
                  <div className="border-b border-ink-100 p-4">
                    <SectionHeader title="预算—最优价值前沿曲线" sub="每一个整数预算点都由 0/1 背包 DP 独立求解；橙线为当前所选预算" icon={<Calculator size={15} />} />
                  </div>
                  <EChart height={280} option={frontierOption(knap.frontier, knap.budget)} />
                </Card>
                <Card>
                  <SectionHeader title="算法口径与可解释性" sub="为什么不是拍脑袋推荐？" />
                  <p className="text-[11.5px] leading-relaxed text-ink-600">{knap.formulaNote}</p>
                  <div className="mt-3 space-y-2.5 rounded-xl border border-ink-100 bg-surface-2 p-3">
                    <div className="text-[11px] font-medium text-ink-600">岗位技能加权匹配率（{knap.mode === 'augment' ? '增选前后对比' : '纯选课包参考'}）</div>
                    {knap.mode === 'augment' && (
                      <div><div className="flex justify-between text-[10.5px] text-ink-500"><span>基础专业原课程</span><span className="font-mono">{knap.beforeMatch}%</span></div><div className="mt-1 h-2 rounded-full bg-ink-100"><div className="h-full rounded-full bg-slate-400" style={{ width: `${knap.beforeMatch}%` }} /></div></div>
                    )}
                    <div><div className="flex justify-between text-[10.5px] text-brand-700"><span>{knap.mode === 'augment' ? '增选最优组合后' : '最优课程包'}</span><span className="font-mono font-bold">{knap.afterMatch}%</span></div><div className="mt-1 h-2 rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, knap.afterMatch)}%` }} /></div></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[10.5px] text-ink-500">
                    {knap.job.skills.map((s) => <span key={s} className="chip border-ink-200 bg-surface-2">{s}</span>)}
                  </div>
                  {knap.mode === 'augment' && knap.afterMatch - knap.beforeMatch < 0.5 && (
                    <p className="mt-2 rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-[10.5px] text-emerald-700">增选前后匹配率持平：说明该专业现有基础课程已覆盖本预算能提供的核心技能，无需为这一岗位重复增课。</p>
                  )}
                  <p className="mt-3 text-[10.5px] leading-relaxed text-ink-400">注意：DP 优化的是「学分预算内的边际技能价值」，而岗位匹配率按所有目标技能的最佳课程覆盖重新计算，两者相关但非同一函数；学分剩余 {knap.remainingCredits} 表示剩余学分下已无正收益课程可装。</p>
                </Card>
              </div>

              <Card pad={false}>
                <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3 text-xs">
                  <span className="font-semibold text-ink-900">最优选课组合（按边际贡献降序）</span>
                  <Badge tone="blue">{knap.selected.length} 门 · {knap.usedCredits} 学分</Badge>
                </div>
                {knap.selected.length ? (
                  <div className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3">
                    {knap.selected.map((c, i) => (
                      <div key={c.name} className="rounded-xl border border-ink-100 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink-800">{String(i + 1).padStart(2, '0')} · {c.name}</span>
                          <span className="font-mono text-[11px] font-bold text-brand-600">{c.credits} 学分</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[10.5px] text-ink-400"><span>{c.hours} 学时 · 边际价值 {c.value}</span>{c.suggestedSemester && <Badge tone="blue">建议第 {c.suggestedSemester} 学期</Badge>}</div>
                        <div className="mt-2 flex flex-wrap gap-1">{c.matchedSkills.slice(0, 4).map((s) => <span key={s} className="chip border-emerald-200 bg-emerald-50 text-[9.5px] text-emerald-700">{s}</span>)}</div>
                      </div>
                    ))}
                  </div>
                ) : <Empty text="当前学分预算不足以装载任何课程，请调大学分预算" />}
              </Card>

              {/* 8 学期路线图与先修校验 */}
              <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
                <Card pad={false}>
                  <div className="border-b border-ink-100 p-4">
                    <SectionHeader
                      title="8 学期排课路线图（拓扑先修排序 + 单学期上限约束）"
                      sub={`仅在第 2–7 学期排入新增课程，单学期新增 ≤ ${knap.semesterCap} 学分；标红学期表示上限内排不下已兜底顺延`}
                      icon={<CalcIcon size={15} />}
                    />
                  </div>
                  <div className="overflow-x-auto px-4 pb-4">
                    <table className="w-full text-left text-[11.5px]">
                      <thead className="text-[10.5px] text-ink-400">
                        <tr className="border-b border-ink-100"><th className="py-2 pr-2">学期</th><th className="py-2">既有课程（学分）</th><th className="py-2">本方案安排新增课</th><th className="py-2 text-right">新增学分</th><th className="py-2 text-right">估算总学分</th></tr>
                      </thead>
                      <tbody>
                        {knap.roadmap.map((r) => (
                          <tr key={r.semester} className={`border-b border-ink-50 ${r.overCap ? 'bg-rose-50/50' : ''}`}>
                            <td className="whitespace-nowrap py-2.5 pr-2 font-medium text-ink-700">{r.label}</td>
                            <td className="py-2.5 font-mono text-[11px] text-ink-500">{r.existingCourses.length} 门 / {r.existingCredits} 学分</td>
                            <td className="max-w-[320px] py-2.5">
                              {r.addedCourses.length ? (
                                <div className="flex flex-wrap gap-1">
                                  {r.addedCourses.map((a) => <span key={a.name} title={a.targetSkill ? `补技能：${a.targetSkill}` : undefined} className={`chip text-[10px] ${a.isNewModule ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-brand-200 bg-brand-50/60 text-brand-700'}`}>{a.name}（{a.credits}）</span>)}
                                </div>
                              ) : <span className="text-[10.5px] text-ink-300">—</span>}
                            </td>
                            <td className={`py-2.5 text-right font-mono font-semibold ${r.overCap ? 'text-rose-600' : 'text-ink-800'}`}>{r.addedCredits}{r.overCap ? ' ⚠' : ''}</td>
                            <td className="py-2.5 text-right font-mono text-ink-600">{r.totalCreditsEst}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>

                <Card>
                  <SectionHeader title="先修关系与开课顺序校验" sub="显式先修关系库 + 基础课开课学期比对" icon={<ShieldAlert size={15} />} extra={<Badge tone={knap.prereqIssues.length ? 'amber' : 'green'}>{knap.prereqIssues.length ? `${knap.prereqIssues.length} 项风险` : '通过'}</Badge>} />
                  {knap.prereqIssues.length ? (
                    <div className="max-h-[330px] space-y-2 overflow-y-auto pr-1">
                      {knap.prereqIssues.map((iss) => (
                        <div key={iss.course} className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-[11.5px] leading-relaxed text-amber-900">
                          <div className="font-semibold">「{iss.course}」建议第 {iss.assignedSemester} 学期</div>
                          <p className="mt-1">{iss.hint}</p>
                          {iss.missingPrereqs.length > 0 && <p className="mt-0.5 text-[11px]">缺前置课：{iss.missingPrereqs.join('、')}（若校本方案另有编号或线下修读，请教研室核对）</p>}
                          {iss.latePrereqs.length > 0 && <p className="mt-0.5 text-[11px]">先修课开课偏晚：{iss.latePrereqs.map((l) => `${l.prereq}(第${l.prereqSemester}学期)`).join('、')}</p>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs leading-relaxed text-emerald-800">
                      <div className="flex items-center gap-1.5 font-semibold"><CheckCircle2 size={14} /> 所选新增课程内部先修顺序全部满足</div>
                      <p className="mt-1 text-[11px] text-emerald-700">未出现先修课缺失或先修课学期晚于本课的情况；第 1 学期与第 8 学期（实习/毕业设计）默认不排新增课。</p>
                    </div>
                  )}
                  <p className="mt-3 rounded-lg bg-surface-2 p-2.5 text-[10.5px] leading-relaxed text-ink-500">排课顺序说明：使用 Kahn 拓扑算法对新增课程及其相互先修依赖排序，避免 A→B→C 链式依赖因排序比较器不传递而颠倒。</p>
                </Card>
              </div>
            </>
          )}
          {knapLoading && <div className="text-center text-[11px] text-ink-400">正在重算最优解…</div>}
        </>
      )}

      {/* ================= Tab 4：培养方案粘贴体检 ================= */}
      {tab === 'audit' && (
        <>
          <div className="grid gap-4 lg:grid-cols-[1fr_1.35fr]">
            <Card>
              <SectionHeader
                title="粘贴培养方案 / 课程大纲原文"
                sub="本地逐行解析，不上传外部服务器；识别课程、岗位技能覆盖与模糊表述"
                extra={<div className="flex gap-1.5">
                  <button onClick={() => boot && setSylText(boot.syllabusSample)} className="btn-ghost !px-2.5 !py-1 !text-[11px]">载入示例</button>
                  <button onClick={() => { setSylText(''); setAudit(null); }} className="btn-ghost !px-2.5 !py-1 !text-[11px]">清空</button>
                </div>}
              />
              <textarea value={sylText} onChange={(e) => setSylText(e.target.value)} rows={12} className="input resize-y font-mono !text-[11.5px] leading-relaxed" placeholder="在此粘贴培养方案文本（支持目标、课程清单、实践环节说明等）…" />
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-ink-600"><span>对照岗位</span><JobSelect value={sylJobId} onChange={setSylJobId} withAuto /></div>
                <span className="font-mono text-[10.5px] text-ink-400">{sylText.length} / 12,000 字</span>
              </div>
              <button onClick={() => runAudit(sylText, sylJobId)} disabled={auditLoading || !sylText.trim()} className="btn-primary mt-3 w-full !py-2.5 !text-xs disabled:opacity-50">
                {auditLoading ? <RefreshCw size={14} className="animate-spin" /> : <FileSearch size={14} />} {auditLoading ? '正在逐行体检…' : '开始体检'}
              </button>
              <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">未指定对照岗位时，系统按已识别课程与各演示岗位的技能匹配率自动选择最相近岗位，并标注「自动匹配」。</p>
            </Card>

            <Card>
              <SectionHeader title="体检总览" sub={audit ? `对照岗位：${audit.job.title}（${audit.job.industry}）${audit.autoMatchedJob ? ' · 自动匹配' : ''}` : '等待体检'} icon={<FileSearch size={15} />} extra={audit && <Badge tone={audit.coveragePct >= 60 ? 'green' : 'amber'}>{audit.coveragePct}%</Badge>} />
              {!audit ? <Empty text="粘贴文本后点击「开始体检」，或直接使用左侧示例方案" /> : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-surface-2 p-3"><div className="text-[11px] text-ink-400">目标技能覆盖率</div><div className="mt-1 text-xl font-bold text-ink-900">{audit.coveredCount} / {audit.skills.length} <span className="text-xs font-normal text-ink-400">({audit.coveragePct}%)</span></div><div className="mt-1.5"><ProgressBar value={audit.coveragePct} tone={audit.coveragePct >= 60 ? 'green' : 'orange'} /></div></div>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-2 p-3 text-center">
                      <div><div className="text-lg font-bold text-ink-900">{audit.matchedCourses.length}</div><div className="text-[10px] text-ink-400">识别入库课</div></div>
                      <div><div className="text-lg font-bold text-ink-900">{audit.extraModules.length}</div><div className="text-[10px] text-ink-400">其他课程片段</div></div>
                      <div><div className="text-lg font-bold text-amber-600">{audit.vagueSummary.reduce((s, v) => s + v.count, 0)}</div><div className="text-[10px] text-ink-400">模糊表述</div></div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 text-xs font-semibold text-ink-800">岗位技能逐项核对（证据带行号）</div>
                    <div className="max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
                      {audit.skills.map((s) => (
                        <div key={s.name} className="rounded-xl border border-ink-100 p-2.5">
                          <div className="flex items-center gap-2 text-xs">
                            {s.covered ? <CheckCircle2 size={14} className="shrink-0 text-emerald-600" /> : <XCircle size={14} className="shrink-0 text-rose-500" />}
                            <span className="font-medium text-ink-800">{s.name}</span>
                            <Badge tone={s.covered ? 'green' : 'red'}>{s.covered ? '已覆盖' : '缺口'}</Badge>
                          </div>
                          {s.covered ? (
                            <div className="mt-1.5 flex flex-wrap gap-1">{s.evidence.map((e, i) => <span key={i} title={`第 ${e.line} 行`} className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-500">第{e.line}行 · {e.label}</span>)}</div>
                          ) : (
                            <div className="mt-1 text-[10.5px] text-ink-500">建议补入：{s.recommend.length ? s.recommend.map((r) => `${r.name}（${r.credits}学分）`).join('、') : '开设专项实训模块'}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {audit && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <SectionHeader title="模糊 / 弱承诺表述批注" sub={`命中 ${audit.vagueSummary.map((v) => `「${v.phrase}」${v.count}次`).join('、') || '无明显模糊词'}`} extra={<Badge tone="amber">教学审核视角</Badge>} />
                {audit.vague.length ? (
                  <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                    {audit.vague.map((v, i) => (
                      <div key={i} className="rounded-xl border border-ink-100 p-3">
                        <div className="flex items-center gap-2"><Badge tone={v.level === 'high' ? 'red' : 'amber'}>第 {v.line} 行</Badge><span className="text-xs font-semibold text-ink-800">「{v.phrase}」</span></div>
                        <div className="mt-1.5 rounded bg-surface-2 px-2 py-1 font-mono text-[11px] text-ink-700">…{v.snippet}…</div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-ink-600">{v.suggestion}</p>
                      </div>
                    ))}
                  </div>
                ) : <Empty text="未发现常见模糊表述" />}
              </Card>

              <Card>
                <SectionHeader title="识别出的课程与候选模块" sub="带行号回溯 · 入库课程给出学分学时" />
                <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
                  {audit.matchedCourses.map((c) => (
                    <div key={c.name} className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-100 px-2.5 py-1.5 text-xs">
                      <Badge tone="blue">行 {c.line}</Badge><span className="font-medium text-ink-800">{c.name}</span>
                      <span className="ml-auto font-mono text-[10.5px] text-ink-400">{c.credits}学分 / {c.hours}学时</span>
                    </div>
                  ))}
                  {audit.extraModules.length > 0 && (
                    <div className="pt-2">
                      <div className="mb-1.5 text-[11px] text-ink-500">课程库外候选模块（按片段识别）：</div>
                      <div className="flex flex-wrap gap-1.5">{audit.extraModules.map((m, i) => <span key={i} className="chip border-ink-200 bg-surface-2 text-[10px] text-ink-600">{m.text} <span className="font-mono text-ink-400">L{m.line}</span></span>)}</div>
                    </div>
                  )}
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      {/* ================= Tab 5：国际对标 ================= */}
      {tab === 'intl' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-200/70 bg-brand-50/40 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-700">
              <Globe2 size={15} className="text-brand-600" />
              <span className="font-medium">对标职业</span>
              <select value={intlKey} onChange={(e) => setIntlKey(e.target.value)} className="input !w-auto !max-w-[340px] !py-2 !text-xs">
                {(boot?.intlList || []).map((b) => <option key={b.job} value={b.job}>{b.label} ↔ {b.usOccupation || '—'}（SOC {b.soc || '—'}）</option>)}
              </select>
            </div>
            <Badge tone="blue">美国 BLS / O*NET 国际参照口径</Badge>
          </div>

          {!intl ? <Card><Loading text="正在读取国际职业快照…" /></Card> : (
            <>
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-2.5 text-[11.5px] leading-relaxed text-amber-900">{intl.scopeNote}</div>

              <div className="grid gap-4 lg:grid-cols-3">
                <Card className="lg:col-span-2" pad={false}>
                  <div className="border-b border-ink-100 p-4">
                    <SectionHeader title="美国岗位年薪分位（USD / year）" sub={`来源：${intl.benchmark.sourceRelease} · ${intl.benchmark.blsVerified ? 'BLS 原文核实' : 'PayCrunch 汇总估算（非 BLS 直接引用口径）'}`} icon={<Globe2 size={15} />} extra={<Badge tone={intl.benchmark.blsVerified ? 'green' : 'amber'}>{intl.benchmark.blsVerified ? 'BLS 核实' : '估算参照'}</Badge>} />
                  </div>
                  <EChart height={240} option={salaryUsdOption(intl.benchmark.p10Usd, intl.benchmark.medianUsd, intl.benchmark.p90Usd)} />
                  <div className="grid grid-cols-2 gap-3 px-4 pb-4 sm:grid-cols-4">
                    <div className="rounded-xl bg-surface-2 p-2.5 text-center"><div className="text-[10px] text-ink-400">10 年就业增长预期</div><div className="mt-0.5 font-mono text-base font-bold text-emerald-600">{intl.benchmark.growthPct == null ? '—' : `${intl.benchmark.growthPct > 0 ? '+' : ''}${intl.benchmark.growthPct}%`}</div></div>
                    <div className="rounded-xl bg-surface-2 p-2.5 text-center"><div className="text-[10px] text-ink-400">年均空缺岗位</div><div className="mt-0.5 font-mono text-base font-bold text-ink-900">{intl.benchmark.annualOpenings ? intl.benchmark.annualOpenings.toLocaleString('en-US') : '—'}</div></div>
                    <div className="rounded-xl bg-surface-2 p-2.5 text-center"><div className="text-[10px] text-ink-400">远程办公能力占比</div><div className="mt-0.5 font-mono text-base font-bold text-ink-900">{intl.benchmark.teleworkAbility || '—'}</div></div>
                    <div className="rounded-xl bg-surface-2 p-2.5 text-center"><div className="text-[10px] text-ink-400">典型入门学历</div><div className="mt-0.5 text-xs font-semibold text-ink-800">{intl.benchmark.entryEducation || '—'}</div></div>
                  </div>
                </Card>

                <Card>
                  <SectionHeader title="国内岗位对照（人民币口径，单列不混算）" sub="主引擎演示岗位库 · 仅作能力结构参照" />
                  {intl.domesticJob ? (
                    <div className="space-y-3 text-xs">
                      <div><div className="text-[11px] text-ink-400">国内对应岗位</div><div className="mt-0.5 text-sm font-bold text-ink-900">{intl.domesticJob.title}</div></div>
                      <div className="rounded-xl bg-surface-2 p-3"><div className="text-[10px] text-ink-400">国内月薪区间（人民币，未换算）</div><div className="mt-1 font-mono text-lg font-bold text-brand-600">{intl.domesticJob.salary}/月</div></div>
                      <div><div className="mb-1 text-[11px] text-ink-400">主引擎最契合专业 Top 3</div><div className="space-y-1">{intl.domesticJob.topMajors.map((m) => <div key={m} className="rounded-lg border border-ink-100 px-2.5 py-1.5 text-[11.5px] text-ink-700">{m}</div>)}</div></div>
                    </div>
                  ) : <Empty text="该职业暂无国内一对一演示岗位映射（按 SOC 宏观口径对照）" />}
                  {intl.paycrunchExtra.length > 0 && (
                    <div className="mt-3 border-t border-ink-100 pt-3 text-[11px] text-ink-500">
                      <div className="font-medium text-ink-700">PayCrunch 同 SOC 细分补充（美元年薪中位）</div>
                      {intl.paycrunchExtra.map((p, i) => <div key={i} className="mt-1 flex justify-between"><span>{p.name}</span><span className="font-mono">{usd(p.median)}</span></div>)}
                    </div>
                  )}
                </Card>
              </div>

              <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
                <Card pad={false}>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-4">
                    <div>
                      <div className="text-sm font-semibold text-ink-900">O*NET 核心工作任务 ↔ 国内课程支撑映射</div>
                      <div className="mt-0.5 text-[11px] text-ink-400">职业：{intl.onet ? `${intl.onet.title}（${intl.onet.codes.slice(0, 3).join(', ')}）` : '未在 O*NET 快照找到同码职业'} · 概念桥确定性匹配</div>
                    </div>
                    <Badge tone={intl.taskCoverPct >= 60 ? 'green' : 'amber'}>任务概念覆盖 {intl.taskCoverPct}%</Badge>
                  </div>
                  <div className="max-h-[480px] space-y-2.5 overflow-y-auto p-4">
                    {intl.taskAnalysis.map((t, i) => (
                      <div key={i} className="rounded-xl border border-ink-100 p-3">
                        <div className="flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-800"><span className="font-mono text-ink-400">T{i + 1}</span><span>{t.en}</span></div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {t.concepts.length ? t.concepts.map((c) => <Badge key={c} tone="blue">{c}</Badge>) : <Badge tone="blue">无显式概念桥命中</Badge>}
                          <span className={`ml-auto text-[10.5px] font-medium ${t.covered ? 'text-emerald-600' : 'text-amber-600'}`}>{t.covered ? '国内课程池可支撑' : '国内现有课名弱对应'}</span>
                        </div>
                        {t.courses.length > 0 && <div className="mt-1.5 text-[10.5px] text-ink-500">支撑课程：{t.courses.join('、')}</div>}
                      </div>
                    ))}
                  </div>
                </Card>

                <Card>
                  <SectionHeader title="能力概念覆盖汇总" sub="按 O*NET 任务涉及频次排序的国内课程支撑面" />
                  <div className="space-y-2">
                    {intl.conceptSummary.map((c) => (
                      <div key={c.label} className="rounded-xl border border-ink-100 p-3">
                        <div className="flex items-center justify-between text-xs"><span className="font-semibold text-ink-800">{c.label}</span><Badge tone={c.courses.length ? 'green' : 'gray'}>{c.taskCount} 个任务涉及</Badge></div>
                        <div className="mt-1.5 text-[11px] text-ink-500">国内对应课程：{c.courses.length ? c.courses.join('、') : '未匹配到直接课程'}</div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          )}
          {intlLoading && <div className="text-center text-[11px] text-ink-400">正在切换国际职业…</div>}
        </>
      )}

      {/* ================= Tab：学生可报岗位 & 趋势导入 ================= */}
      {tab === 'student' && <StudentTab />}
      {tab === 'trend' && <TrendTab />}

      {traceOpen && moat && <MoatTraceModal detail={moat} onClose={() => setTraceOpen(false)} />}

      {/* 底部行动条 */}
      <Card className="flex flex-wrap items-center justify-between gap-3 border-brand-100 bg-brand-50/30 p-4">
        <div className="text-xs text-ink-600">
          <b className="text-ink-900">想把当前分析变成可交付的一页纸？</b>
          <span className="ml-2">处方单整合本校真实岗位证据（可跳官网核对）+ 课程保留/新增/复核清单 + 改前改后匹配率，支持导出 PDF 与 Word。</span>
        </div>
        <Link href={prescriptionHref} className="btn-primary !px-4 !py-2 !text-xs"><Printer size={14} /> 生成 {majorName} 处方单</Link>
      </Card>
    </div>
  );
}
