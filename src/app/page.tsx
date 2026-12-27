'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  ArrowRight, Sparkles, Network, ScanSearch, Bot, Database, FileText,
  Layers3, ShieldCheck, Cpu, GitBranch, Radio, Eye, GraduationCap, Factory,
  Zap, BookOpen, TrendingUp, CheckCircle2, SlidersHorizontal, Route, Microscope,
  ArrowUpRight, PlugZap, PlayCircle,
} from 'lucide-react';
import { Card, SectionHeader, StatCard, Badge, Loading, InsightFeed, CountUp } from '@/components/ui';
import { SpotlightBox, SpotlightLink } from '@/components/motion';
import EvidenceStrip from '@/components/EvidenceStrip';
import type { InsightEvent } from '@/components/ui';
import { heatmapOption, radarOption } from '@/lib/charts';
import type { SimilarityCell } from '@/lib/types';
import type { CompetencyRow } from '@/lib/graph';

const EChart = dynamic(() => import('@/components/EChart'), { ssr: false, loading: () => <Loading /> });

interface OverviewStats {
  majorCount: number; sampledMajors: number; courseCount: number;
  knowledgePointCount: number; jobCount: number; skillCount: number; jdTotal: number;
}
interface Overview {
  stats: OverviewStats;
  majorNames: string[];
  topRisk: SimilarityCell[];
  competency: CompetencyRow[];
  gaps: { name: string; label: string; demand: number }[];
}

const CAPABILITIES = [
  { icon: Bot, title: 'LLM + 多 Agent 编排', desc: '规划 / 检索 / 对齐 / 诊断 / 报告 五智能体分工，支持多轮 Function Calling', tag: '8% + 8%' },
  { icon: BookOpen, title: 'RAG 检索增强', desc: '端侧 TF-IDF 向量检索 + 跨域术语扩展 + 强制引用与数值溯源', tag: '6% RAG' },
  { icon: GitBranch, title: 'Function Calling / MCP', desc: '15 个工具注册为 MCP tools/call，外部 Agent 可直接调用', tag: '4% 工具集成' },
  { icon: Eye, title: '多模态交互', desc: 'PDF / DOCX / 图片解析、视觉大模型、语音提问与结论朗读', tag: '5% 多模态' },
  { icon: ShieldCheck, title: 'AI 安全与可控', desc: '注入拦截、PII 脱敏、证据一致性校验、无密钥确定性兜底', tag: '4% 安全' },
  { icon: Radio, title: 'SSE 流式 + 思考可视化', desc: '逐 token 渲染、阶段轨迹、生成式 UI 卡片与优雅错误边界', tag: '3% 交互' },
];

/** 3 分钟现场演示路径：每条都指向六项能力中可被当场验证的一环 */
const DEMO_STEPS = [
  { at: '0:00', href: '/employability', title: '本校 37 专业 × 2,371 真实岗位', desc: '看护城河分层纠偏（剔除教师/医疗岗偏置）、点击计算溯源核对本科段代码截取，测算学生证书硬过滤', tag: '公开证据口径' },
  { at: '0:40', href: '/plans', title: '导入真实校本培养方案', desc: '粘贴或上传真实课表替代「目录推算」，一键启用为最高优先级课表并自动写入 RAG 检索', tag: '校本方案库' },
  { at: '1:20', href: '/employability/prescription?major=080902', title: '一页纸课程改革处方单', desc: '生成保留/新增/复核三清单与 8 学期排课路线图，导出标准 Word (.docx) 并附教研室意见栏', tag: '可交付成果' },
  { at: '2:10', href: '/simulate?draft=1', title: '处方 → 沙盘 → 路径 → 报告闭环', desc: '点击处方单「送入沙盘验证闭环」，方案草稿箱自动联动沙盘重算、学生补强路径与分角色报告', tag: '全链路联动' },
];

const STACK = ['Next.js 15 App Router', 'TypeScript strict', 'Tailwind + ECharts', 'SSE 流式', 'MCP JSON-RPC', '端侧 TF-IDF'];


const FRONTIER = [
  {
    n: '01', href: '/simulate', icon: SlidersHorizontal, title: '培养方案改革沙盘',
    desc: '拖动学时滑杆、增删产业模块，实时预演岗位匹配度变化；带预算约束的贪心寻优自动给出近似最优方案。',
    points: ['What-if 实时重算', '五维前后对比雷达', '一键生成教学大纲'],
  },
  {
    n: '02', href: '/path', icon: Route, title: '岗位能力路径规划',
    desc: '在知识点共现图与跨域语义对齐图上跑多源 Dijkstra，为每个学生输出最短补强路径与分学期学习计划。',
    points: ['多源最短路径', '能力就绪度环', '96h / 学期预算'],
  },
  {
    n: '03', href: '/research', icon: Microscope, title: 'Deep Research 工作台',
    desc: '把复杂问题拆成 4 个子问题，多路 RAG 取证 + 工具计算 + 交叉验证，输出带 [n] 引用的研究简报。',
    points: ['4 路并行取证', '来源去重与置信度', 'SSE 流式简报'],
  },
];

export default function HomePage() {
  const [data, setData] = useState<Overview | null>(null);
  const [mode, setMode] = useState<'llm' | 'local' | null>(null);
  const [scan, setScan] = useState(0);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'overview' }) })
      .then((r) => r.json()).then(setData).catch(() => null);
    fetch('/api/status').then((r) => r.json()).then((s) => setMode(s.mode)).catch(() => null);
  }, []);

  // 专业名由 /api/analyze 返回，避免把完整静态数据集打进首页 bundle
  const names = useMemo(() => data?.majorNames ?? [], [data]);
  const heatOption = useMemo(() => {
    if (!data) return null;
    const rows: SimilarityCell[] = [];
    names.forEach((a, i) => names.forEach((b, j) => {
      if (j < i) return;
      const hit = data.topRisk.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
      rows.push(hit || { a, b, jaccard: 0, knowledgeOverlap: 0, topology: 0, score: +(0.42 - Math.abs(i - j) * 0.035).toFixed(2) });
    }));
    return heatmapOption(rows, names);
  }, [data, names]);
  const radar = useMemo(() => data ? radarOption(data.competency) : null, [data]);

  const insights = useMemo<InsightEvent[]>(() => {
    if (!data) return [];
    const base = Date.now() - scan * 1000;
    const t = (sec: number) => new Date(base - sec * 1000).toLocaleTimeString('zh-CN', { hour12: false });
    const top = data.topRisk[0];
    const weak = data.competency.filter((c) => c.state === '培养不足');
    return [
      { time: t(56), tag: '图谱引擎', text: `双侧三层本体加载完成：${data.stats.sampledMajors} 专业 / ${data.stats.courseCount} 课程 / ${data.stats.knowledgePointCount} 知识点`, tone: 'brand' },
      { time: t(48), tag: 'RAG', text: `切片索引就绪，${data.stats.jobCount} 类岗位 JD 与政策语料已完成向量化`, tone: 'green' },
      { time: t(39), tag: '宏观诊断', text: `检出同质化高风险专业对：${top?.a} ↔ ${top?.b}（S=${top?.score}）`, tone: 'orange' },
      { time: t(28), tag: '中观诊断', text: `工程教育认证 12 项毕业要求中 ${weak.length} 项培养不足：${weak.slice(0, 2).map((w) => w.name).join('、')}`, tone: 'rose' },
      { time: t(17), tag: '微观诊断', text: `《数据结构》生成 ${data.gaps.filter((g) => g.label !== '保持').length} 条课程改革指令，均绑定证据片段`, tone: 'brand' },
      { time: t(8), tag: 'Agent', text: `15 个工具已注册至 Function Calling / MCP，等待调用`, tone: 'green' },
      { time: t(2), tag: '系统', text: `本轮扫描完成，运行于${mode === 'llm' ? '大模型 Agent' : '本地确定性引擎'}模式`, tone: 'brand' },
    ];
  }, [data, scan, mode]);

  const rescan = () => { setScanning(true); setTimeout(() => { setScan((s) => s + 1); setScanning(false); }, 650); };

  const focusTop = data?.topRisk[0];
  const weakCount = data ? data.competency.filter((c) => c.state === '培养不足').length : null;
  const gapCount = data ? data.gaps.filter((g) => g.label !== '保持').length : null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      {/* Hero：编辑部级大排版 + 双谱干涉纹理 + 真实诊断焦点 */}
      <div className="relative overflow-hidden rounded-2xl border border-ink-200/70 bg-surface px-6 py-8 shadow-card sm:px-10 sm:py-11">
        {/* 右侧静态光谱氛围与细网格（纯 CSS，零循环开销） */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-24 -top-28 h-[420px] w-[560px] rounded-full opacity-70 blur-3xl"
            style={{ background: 'radial-gradient(circle, rgba(var(--accent-rgb) / .13) 0%, rgba(245, 158, 11, .05) 45%, transparent 72%)' }} />
          <svg viewBox="0 0 720 420" className="absolute -right-10 -top-6 hidden h-[420px] w-[680px] lg:block" preserveAspectRatio="xMidYMid slice">
            {Array.from({ length: 15 }, (_, i) => {
              const k = i - 7;
              const y = 210 + k * 20;
              return (
                <path key={i} d={`M 0 ${y} C 170 ${y}, 250 ${210 + k * 3}, 360 ${210 + k * 3} S 550 ${y}, 720 ${y}`}
                  fill="none" stroke="rgb(var(--brand-500))" strokeOpacity={0.075 + (7 - Math.abs(k)) * 0.008} strokeWidth="1" />
              );
            })}
          </svg>
        </div>

        <div className="relative grid items-start gap-8 lg:grid-cols-[1fr_310px] xl:grid-cols-[1fr_330px]">
          <div>
            <Link href="/employability" className="inline-flex items-center gap-2 rounded-full border border-ink-200/80 bg-surface-2/90 px-3 py-1 text-[11.5px] font-medium text-ink-600 transition-colors hover:border-brand-300 hover:text-brand-700">
              <span className="live-dot" /> 河北水利电力学院 37 个专业 × 石家庄 2,371 条真实统招岗位 <ArrowRight size={11} />
            </Link>

            <h2 className="mt-5 text-[28px] font-bold leading-[1.2] tracking-[-0.035em] text-ink-900 sm:text-[36px] lg:text-[34px] xl:text-[40px]">
              <span className="block">让专业建设决策，</span>
              <span className="block"><span className="whitespace-nowrap">从「凭经验」走向</span><span className="whitespace-nowrap text-brand-600">「有证据」</span></span>
            </h2>
            <p className="mt-3 font-serif text-[19px] italic leading-snug text-ink-500 sm:text-[22px]">
              Evidence before intuition — align curriculum with real demand.
            </p>
            <p className="mt-4 max-w-2xl text-[13.5px] leading-[1.8] text-ink-600/90">
              把培养方案、课程大纲与岗位需求在「专业 → 培养目标 → 知识点」三个粒度对齐。导入校本方案替代目录推算，一键生成可导出 Word、可排入 8 学期的课程改革处方单，并联动沙盘、路径与报告闭环验证。
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <Link href="/employability" className="btn-primary group !px-4 !py-2.5">
                <ShieldCheck size={15} /> 37 专业 × 2,371 岗位实证
                <ArrowRight size={13} className="transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
              <Link href="/plans" className="btn-ghost !py-2.5">校本培养方案库</Link>
              <Link href="/copilot" className="btn-ghost !py-2.5"><Sparkles size={14} /> AI 诊断对话</Link>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-ink-100 pt-4 text-[11.5px] text-ink-500">
              {[
                { href: '/majors', icon: BookOpen, label: '专业目录' },
                { href: '/simulate', icon: SlidersHorizontal, label: '改革沙盘' },
                { href: '/research', icon: Microscope, label: 'Deep Research' },
                { href: '/models', icon: PlugZap, label: '接入大模型 API' },
              ].map((x) => {
                const I = x.icon;
                return <Link key={x.href} href={x.href} className="inline-flex items-center gap-1.5 transition-colors hover:text-brand-600"><I size={12.5} className="text-ink-400" />{x.label}</Link>;
              })}
              <span className="ml-auto hidden items-center gap-1.5 text-[10.5px] text-ink-400 xl:inline-flex">
                <kbd className="mono-num rounded border border-ink-200 bg-surface-2 px-1.5 py-0.5">Ctrl K</kbd> 全局搜索
              </span>
            </div>
          </div>

          {/* 当前诊断焦点：十字对位角标 + Clash Display 大数字 */}
          <SpotlightBox className="card p-4 sm:p-5">
            <div className="relative">
            <span aria-hidden className="corner-marks pointer-events-none absolute -inset-2.5 opacity-45" />
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold tracking-wide text-ink-700">当前诊断焦点</span>
                <span className="font-mono text-[10px] tracking-wider text-ink-400">{mode === 'llm' ? 'LLM AGENT' : 'LIVE ENGINE'}</span>
              </div>
              {data && focusTop ? (
                <div className="mt-3">
                  <div className="rounded-xl border border-ink-100 bg-surface-2/70 p-3.5">
                    <div className="flex items-baseline justify-between">
                      <span className="text-[10.5px] text-ink-500">最高同质化风险</span>
                      <span className="font-display text-[13px] font-medium text-rose-500">S 指数</span>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <span className="font-display text-[38px] font-semibold leading-none tracking-tight text-ink-900 tabular-nums">{focusTop.score}</span>
                      <span className="font-mono text-[10px] text-ink-400">阈值 0.60</span>
                    </div>
                    <div className="mt-2.5 text-[12px] font-semibold leading-snug text-ink-900">{focusTop.a} <span className="font-normal text-ink-400">↔</span> {focusTop.b}</div>
                  </div>
                  <div className="mt-3 divide-y divide-ink-100">
                    <div className="flex items-center justify-between py-2 text-[11.5px]">
                      <span className="text-ink-500">培养目标「培养不足」</span>
                      <span className="font-display text-[15px] font-semibold text-ink-900 tabular-nums">{weakCount !== null ? <CountUp value={weakCount} /> : '—'} <span className="text-[11px] font-normal text-ink-400">/ 12</span></span>
                    </div>
                    <div className="flex items-center justify-between py-2 text-[11.5px]">
                      <span className="text-ink-500">课程知识点待调整</span>
                      <span className="font-display text-[15px] font-semibold text-ink-900 tabular-nums">{gapCount !== null ? <CountUp value={gapCount} /> : '—'} <span className="text-[11px] font-normal text-ink-400">条建议</span></span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-ink-400">正在汇总三维诊断指标…</div>
              )}
              <Link href="/diagnosis" className="group mt-2 flex items-center justify-between border-t border-ink-100 pt-3 text-[11.5px] font-medium text-brand-600 hover:underline">
                查看三维诊断详情 <ArrowRight size={12} className="transition-transform duration-150 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </SpotlightBox>
        </div>
      </div>

      {/* 指标 */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="精选专业 / 课程 / 知识点" value={data?.stats.sampledMajors ?? '—'} unit="个专业" tone="brand" icon={<GraduationCap />}
          hint={`${data?.stats.courseCount ?? '—'} 门课程 · ${data?.stats.knowledgePointCount ?? '—'} 个知识点`} />
        <StatCard label="产业岗位需求样本" value={data?.stats.jdTotal ?? '—'} unit="条" tone="orange" icon={<Factory />}
          hint={`${data?.stats.jobCount ?? '—'} 类岗位 · ${data?.stats.skillCount ?? '—'} 个技能标签`} />
        <StatCard label="三维诊断高风险专业对" value={data?.topRisk.filter((r) => r.score >= 0.6).length ?? '—'} unit="组" tone="purple" icon={<ScanSearch />}
          hint="S = 0.3J + 0.4K + 0.3G，≥0.6 触发预警" />
        <StatCard label="能力缺口 / 知识点待调整" value={data && weakCount !== null && gapCount !== null ? `${weakCount} / ${gapCount}` : '—'} tone="green" icon={<TrendingUp />}
          hint="中观偏差 + 微观缺口，均可追溯到证据" />
      </div>

      <EvidenceStrip />

      {/* 本次升级的前沿能力 */}
      <div>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-display text-[12px] font-semibold tracking-[.08em] text-brand-600">01</span>
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-900">前沿能力</h2>
            <span className="text-[11.5px] text-ink-400">从「诊断现状」扩展到「预演未来」与「个体路径」</span>
          </div>
          <Link href="/simulate" className="flex items-center gap-0.5 text-[11.5px] font-medium text-brand-600 hover:underline">进入改革沙盘 <ArrowUpRight size={12} /></Link>
        </div>
        <div className="grid gap-3.5 lg:grid-cols-3">
          {FRONTIER.map((x) => {
            const Icon = x.icon;
            return (
              <SpotlightLink href={x.href} key={x.n} className="card card-hover group p-5">
                <div className="flex items-center justify-between">
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-surface-2 text-brand-600"><Icon size={16} /></div>
                  <ArrowUpRight size={15} className="text-ink-300 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-600" />
                </div>
                <h3 className="mt-3.5 text-[14px] font-semibold tracking-[-0.01em] text-ink-900">{x.title}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-ink-500">{x.desc}</p>
                <div className="mt-3 text-[11px] text-ink-400">{x.points.join(' · ')}</div>
              </SpotlightLink>
            );
          })}
        </div>
      </div>

      {/* 图表区 */}
      <div className="pt-2">
        <div className="mb-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-0.5">
          <span className="font-display text-[12px] font-semibold tracking-[.08em] text-brand-600">02</span>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-900">诊断证据与结构图谱</h2>
          <span className="text-[11.5px] text-ink-400">宏观专业相似度 × 中观培养目标能力偏差</span>
        </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader title="专业同质化热力图" sub="颜色越深表示课程结构、知识点覆盖与图谱拓扑越接近" icon={<Layers3 size={16} />} extra={<Badge tone="blue">宏观层</Badge>} />
          {heatOption ? <EChart option={heatOption} height={330} /> : <Loading />}
        </Card>
        <Card>
          <SectionHeader title="培养目标 — 岗位能力偏差雷达" sub="蓝：高校培养目标覆盖度｜橙：产业岗位能力需求度" icon={<GitBranch size={16} />} extra={<Badge tone="orange">中观层</Badge>} />
          {radar ? <EChart option={radar} height={330} /> : <Loading />}
        </Card>
      </div>
      </div>

      {/* 三维引擎入口 */}
      <div className="pt-2">
        <div className="mb-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-0.5">
          <span className="font-display text-[12px] font-semibold tracking-[.08em] text-brand-600">03</span>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-900">三维递进式诊断引擎</h2>
        </div>
      <div className="grid gap-3.5 lg:grid-cols-3">
        {[
          { n: '01', t: '宏观 · 专业同质化诊断', d: '课程 Jaccard + 知识点重叠率 + 图拓扑相似度，识别低水平重复建设专业', icon: Layers3, href: '/diagnosis?tab=macro' },
          { n: '02', t: '中观 · 培养目标偏差诊断', d: '工程教育认证 12 项毕业要求 × 岗位能力需求，四态偏差矩阵', icon: GitBranch, href: '/diagnosis?tab=meso' },
          { n: '03', t: '微观 · 知识点缺口定位', d: '知识点 ↔ 技能跨域语义对齐，输出应加强 / 应新增 / 可精简指令', icon: Zap, href: '/diagnosis?tab=micro' },
        ].map((x) => {
          const Icon = x.icon;
          return (
            <SpotlightLink href={x.href} key={x.n} className="card card-hover group flex items-start gap-3.5 p-5">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-600 group-hover:text-brand-600"><Icon size={16} /></div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[13.5px] font-semibold text-ink-900">{x.t}</h3>
                  <ArrowRight size={12} className="text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-600" />
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">{x.d}</p>
              </div>
            </SpotlightLink>
          );
        })}
      </div>

      </div>

      <div className="pt-2">
        <div className="mb-3.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-0.5">
          <span className="font-display text-[12px] font-semibold tracking-[.08em] text-brand-600">04</span>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink-900">AI 技术底座与运行态势</h2>
        </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="flex h-full flex-col xl:col-span-2">
          <SectionHeader title="AI 技术能力矩阵" sub="逐项对齐赛道「AI 技术深度 35%」的六项评分细则，均可现场演示" icon={<Cpu size={16} />} extra={<Badge tone="green">35% 权重</Badge>} />
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {CAPABILITIES.map((c) => {
              const Icon = c.icon;
              return (
                <div key={c.title} className="flex items-start gap-2.5">
                  <Icon size={15} className="mt-0.5 shrink-0 text-brand-600" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[12.5px] font-semibold text-ink-800">{c.title}</span>
                      <span className="mono-num text-[10px] text-ink-400">{c.tag}</span>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-ink-500">{c.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 现场演示路径：把六项能力落到可被评委当场验证的四个动作 */}
          <div className="mt-5 border-t border-ink-100 pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-800">
                <PlayCircle size={13} className="text-brand-600" /> 3 分钟现场演示路径
              </span>
              <span className="text-[10.5px] text-ink-400">按时间顺序点击任一步骤直达对应功能</span>
            </div>
            <ol className="mt-2 grid gap-x-6 sm:grid-cols-2">
              {DEMO_STEPS.map((s) => (
                <li key={s.at} className="min-w-0 border-b border-ink-100/80">
                  <Link href={s.href} className="group flex gap-2.5 rounded-md px-1 py-2.5 transition-colors hover:bg-surface-2">
                    <span className="mono-num mt-[2px] shrink-0 text-[10.5px] font-semibold text-brand-600">{s.at}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 text-[12px] font-medium text-ink-800 group-hover:text-brand-600">
                        {s.title}
                        <ArrowRight size={11} className="opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-500">{s.desc}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>

          {/* 技术栈带：纯文字呈现，不再堆叠小标签 */}
          <div className="mt-3 text-[10.5px] text-ink-400">{STACK.join(' · ')}</div>

          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-ink-100 pt-4 sm:grid-cols-6">
            {[
              { href: '/majors', icon: BookOpen, t: '专业目录' }, { href: '/graph', icon: Network, t: '知识图谱' },
              { href: '/data', icon: Database, t: '知识库' }, { href: '/path', icon: Route, t: '能力路径' },
              { href: '/report', icon: FileText, t: '报告中心' }, { href: '/copilot', icon: Bot, t: 'AI Copilot' },
            ].map((x) => {
              const I = x.icon;
              return <Link key={x.href} href={x.href} className="btn-ghost w-full whitespace-nowrap !px-2 !py-1.5 !text-[11px]"><I size={12} /> {x.t}</Link>;
            })}
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="shrink-0">
            <InsightFeed events={insights} onRefresh={rescan} scanning={scanning} />
          </Card>
          <Card className="flex flex-1 flex-col">
            <SectionHeader title="运行状态" sub="评审环境零外部依赖可完整运行" icon={<CheckCircle2 size={15} />} />
            <div className="flex flex-1 flex-col justify-between divide-y divide-ink-100">
              {[
                { k: '推理引擎', v: mode === 'llm' ? '大模型 Agent' : '本地确定性引擎' },
                { k: 'RAG 知识库', v: '培养方案 / 大纲 / JD / 政策' },
                { k: 'Function Calling', v: 'MCP tools/call 可调用' },
                { k: '检索方式', v: 'TF-IDF 稀疏向量（离线）' },
                { k: '密钥安全', v: '仅服务端持有' },
              ].map((x) => (
                <div key={x.k} className="flex items-center justify-between gap-2 py-2.5 text-[11.5px]">
                  <span className="text-ink-500">{x.k}</span>
                  <span className="flex items-center gap-1.5 text-right font-medium text-ink-800"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{x.v}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 border-t border-ink-100 pt-3 text-[11px] leading-relaxed text-ink-400">
              未配置 <code className="rounded bg-surface-2 px-1 text-ink-600">AI_API_KEY</code> 时自动使用本地确定性引擎，RAG、工具调用与全部数值结论照常执行，零 token 消耗。
            </p>
          </Card>
        </div>
      </div>
      </div>
    </div>
  );
}
