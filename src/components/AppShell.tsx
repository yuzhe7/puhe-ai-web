'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Network, ScanSearch, Bot, Database, FileText,
  GraduationCap, Sparkles, Menu, X, Cpu, CircleHelp, ExternalLink,
  SlidersHorizontal, Route, Microscope, Search, Command, Activity, BookOpen, PlugZap, ShieldCheck, BookOpenCheck, User,
  PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import clsx from 'clsx';
import TechBackdrop from './TechBackdrop';
import ThemeToggle from './ThemeToggle';
import CommandPalette from './CommandPalette';

interface NavItem {
  href: string; label: string; icon: typeof LayoutDashboard; desc: string;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: '总览与实证',
    items: [
      { href: '/', label: '总览驾驶舱', icon: LayoutDashboard, desc: '平台全景与核心指标' },
      { href: '/majors', label: '专业目录', icon: BookOpen, desc: '883 个专业 · 来源可追溯' },
      { href: '/workspace', label: '公开证据工作台', icon: Database, desc: '2,371 条统招原文 · 可核查' },
    ],
  },
  {
    label: '诊断与决策',
    items: [
      { href: '/diagnosis', label: '三维诊断工作台', icon: ScanSearch, desc: '宏观 / 中观 / 微观' },
      { href: '/graph', label: '双侧三层图谱', icon: Network, desc: '交互式知识图谱浏览器' },
      { href: '/employability', label: '就业证据实验室', icon: ShieldCheck, desc: '护城河 · 技能缺口 · 背包 · 处方单' },
      { href: '/simulate', label: '改革沙盘', icon: SlidersHorizontal, desc: '培养方案 What-if 决策模拟' },
      { href: '/path', label: '岗位能力路径', icon: Route, desc: '个性化补强学习路线' },
      { href: '/plans', label: '校本方案库', icon: BookOpenCheck, desc: '导入真实培养方案 · 替代目录推算' },
    ],
  },
  {
    label: 'AI 与交付',
    items: [
      { href: '/copilot', label: 'AI 诊断 Copilot', icon: Bot, desc: '多 Agent 流式对话' },
      { href: '/research', label: 'Deep Research', icon: Microscope, desc: '多智能体深度研究' },
      { href: '/report', label: '报告中心', icon: FileText, desc: '可追溯诊断报告' },
    ],
  },
  {
    label: '数据与配置',
    items: [
      { href: '/data', label: '数据与知识库', icon: Database, desc: '多模态接入与 RAG' },
      { href: '/ocr', label: 'OCR 文档解析', icon: ScanSearch, desc: 'Xiaomi-OCR-0 · 图片转 RAG 语料' },
      { href: '/models', label: '模型接入配置', icon: PlugZap, desc: '网页直连大模型 API · 免重启' },
    ],
  },
];

const TITLES: Record<string, { title: string; sub: string }> = {
  '/': { title: '总览驾驶舱', sub: '高校人才培养 × 产业需求 · AI 驱动的精准匹配' },
  '/majors': { title: '专业目录', sub: '教育部全目录 883 种 · 62 精选样本 + 821 目录推算，口径分层可追溯' },
  '/employability': { title: '就业证据实验室', sub: '2,371 条统招护城河 · 技能缺口 · 0/1 背包优化 · 方案体检 · 个人可报岗位' },
  '/plans': { title: '校本培养方案库', sub: '粘贴 / OCR / 公开摘录导入真实课表 · 全链路优先采用' },
  '/employability/prescription': { title: '课程改革处方单', sub: '一页纸交付 · 真实岗位原文溯源 · 支持导出 PDF 与 Word' },
  '/models': { title: '大模型接入配置', sub: '选择服务商 → 填写密钥 → 测试连通性 → 一键启用，配置即时生效' },
  '/ocr': { title: 'Xiaomi-OCR-0 文档解析', sub: '本地 0.8B 文档理解模型 · 图片 → 结构化文本 → 复核入库 RAG' },
  '/graph': { title: '双侧三层知识图谱', sub: '高校供给侧 ↔ 产业需求侧，宏观 / 中观 / 微观纵向贯通' },
  '/diagnosis': { title: '三维递进式诊断', sub: '专业同质化 → 培养目标偏差 → 知识点缺口' },
  '/copilot': { title: 'AI 诊断 Copilot', sub: '多 Agent 编排 · RAG 证据 · Function Calling · 流式生成' },
  '/simulate': { title: '培养方案改革沙盘', sub: '调整课程学时与产业模块，实时预演改革成效（What-if Simulation）' },
  '/path': { title: '岗位能力路径规划', sub: '从目标岗位 JD 反推知识点补强路径与分学期学习计划' },
  '/research': { title: 'Deep Research 工作台', sub: '问题拆解 → 多路检索 → 交叉验证 → 带引用的研究简报' },
  '/data': { title: '数据与知识库', sub: '多模态文档接入 · 端侧向量检索 · 质量看板' },
  '/workspace': { title: '公开证据工作台', sub: '石家庄统招原文 · 课程能力双轨映射 · 培养方案送审' },
  '/report': { title: '诊断报告中心', sub: '结构化结论 + 证据溯源 + 可导出交付' },
};

interface Status {
  mode: 'llm' | 'local';
  configSource?: 'demo' | 'runtime' | 'env' | 'none';
  model: string;
  vision: boolean;
  tools: { total: number };
  corpus: { total: number };
  provider?: { id: string; name: string; configured: boolean };
}

function shortModel(model: string): string {
  const name = model.includes('/') ? model.split('/').slice(1).join('/') : model;
  return name.length > 20 ? `${name.slice(0, 19)}…` : name;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [help, setHelp] = useState(false);
  const [palette, setPalette] = useState(false);
  const meta = TITLES[pathname] || TITLES['/'];

  useEffect(() => {
    try { if (localStorage.getItem('puhe-sidebar-collapsed') === '1') setCollapsed(true); } catch { /* ignore */ }
  }, []);

  const toggleCollapse = () => {
    setCollapsed((v) => {
      try { localStorage.setItem('puhe-sidebar-collapsed', v ? '0' : '1'); } catch { /* ignore */ }
      return !v;
    });
  };

  useEffect(() => {
    const refresh = () => fetch('/api/status', { cache: 'no-store' }).then((r) => r.json()).then(setStatus).catch(() => null);
    void refresh();
    window.addEventListener('puhe:status-refresh', refresh);
    setOpen(false);
    return () => window.removeEventListener('puhe:status-refresh', refresh);
  }, [pathname]);

  // 登录门户使用全屏沉浸式布局，不渲染侧栏与顶栏
  if (pathname === '/login') return <>{children}</>;

  return (
    <div className="relative flex min-h-screen">
      <TechBackdrop />

      {/* 侧边栏：分组单行 + 桌面可折叠为图标栏 */}
      <aside className={clsx(
        'no-print fixed inset-y-0 left-0 z-40 flex flex-col border-r border-ink-200/80 bg-surface/95 backdrop-blur-xl transition-[width,transform] duration-200 lg:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full',
        collapsed ? 'w-[232px] lg:w-[64px]' : 'w-[232px]',
      )}>
        <div className={clsx('flex h-14 shrink-0 items-center border-b border-ink-100', collapsed ? 'px-3 justify-center lg:justify-center' : 'gap-2.5 px-4')}>
          <Link href="/" title="谱合产教 · 返回总览" className={clsx('flex min-w-0 items-center gap-2.5', collapsed && 'lg:justify-center')}>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-white shadow-sm">
              <GraduationCap size={17} strokeWidth={2} />
            </span>
            <span className={clsx('min-w-0', collapsed && 'lg:hidden')}>
              <span className="block truncate text-[13.5px] font-semibold tracking-tight text-ink-900">谱合产教</span>
              <span className="block text-[10px] leading-tight tracking-wide text-ink-400">Puhe EduGraph</span>
            </span>
          </Link>
          <button onClick={toggleCollapse} title={collapsed ? '展开侧边栏' : '收起侧边栏'} aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'}
            className={clsx('ml-auto hidden rounded-md p-1 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700 lg:inline-flex', collapsed && 'lg:hidden')}>
            <PanelLeftClose size={15} />
          </button>
          <button className="ml-auto text-ink-400 lg:hidden" onClick={() => setOpen(false)} aria-label="关闭菜单"><X size={18} /></button>
        </div>

        {collapsed && (
          <div className="hidden justify-center pt-2.5 lg:flex">
            <button onClick={toggleCollapse} title="展开侧边栏" aria-label="展开侧边栏" className="rounded-md p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700">
              <PanelLeftOpen size={15} />
            </button>
          </div>
        )}

        <nav className={clsx('flex-1 overflow-y-auto pb-3', collapsed ? 'px-2.5 lg:px-2.5' : 'px-3')}>
          {NAV_GROUPS.map((g, gi) => (
            <div key={g.label} className={gi === 0 ? 'pt-3' : 'pt-3.5'}>
              <div className={clsx('px-2.5 pb-1 text-[10px] font-medium tracking-wider text-ink-400', collapsed && 'lg:hidden')}>{g.label}</div>
              {collapsed && gi > 0 && <div className="mx-auto mb-1.5 hidden h-px w-6 bg-ink-200 lg:block" />}
              <div className="space-y-0.5">
                {g.items.map((item) => {
                  const active = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <Link key={item.href} href={item.href} title={collapsed ? `${item.label} · ${item.desc}` : item.desc}
                      aria-current={active ? 'page' : undefined}
                      className={clsx('nav-item', active && 'nav-item-active', collapsed && 'lg:justify-center lg:px-0')}>
                      <Icon size={15.5} strokeWidth={1.85} className="nav-icon" />
                      <span className={clsx('min-w-0 flex-1 truncate', collapsed && 'lg:hidden')}>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={clsx('shrink-0 border-t border-ink-100', collapsed ? 'p-3' : 'px-4 py-3')}>
          <div className="flex items-center justify-between gap-2">
            <Link href="/models" title="模型接入与引擎配置" className={clsx('flex min-w-0 items-center gap-1.5 text-[11px] text-ink-500 hover:text-brand-600', collapsed && 'lg:justify-center')}>
              <Cpu size={13} className="shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>AI 引擎</span>
            </Link>
            <div className={clsx('flex items-center gap-2', collapsed && 'lg:hidden')}>
              <button onClick={() => setHelp(true)} className="text-ink-400 hover:text-brand-600" aria-label="帮助" title="运行模式与快捷键"><CircleHelp size={13} /></button>
            </div>
          </div>
          <div className={clsx('mt-1.5 flex items-center gap-1.5 text-[11px]', collapsed && 'lg:justify-center lg:mt-1')}>
            <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', status?.mode === 'llm' ? 'bg-emerald-500' : 'bg-amber-500')} title={status ? (status.mode === 'llm' ? '大模型 Agent 已启用' : '本地确定性引擎运行中') : '检测中'} />
            <span title={status?.provider?.name ? `${status.provider.name} · ${status.model}` : undefined}
              className={clsx('truncate font-medium text-ink-700', collapsed && 'lg:hidden')}>
              {status ? (status.mode === 'llm'
                ? `${status.provider?.id === 'modelscope' ? '魔搭' : 'LLM'} · ${shortModel(status.model)}`
                : '本地确定性引擎') : '检测中…'}
            </span>
          </div>
          {collapsed && (
            <button onClick={() => setHelp(true)} className="mt-1.5 hidden w-full justify-center text-ink-400 hover:text-brand-600 lg:flex" aria-label="帮助"><CircleHelp size={13} /></button>
          )}
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      {/* 主区 */}
      <div className={clsx('relative z-10 flex min-w-0 flex-1 flex-col transition-[padding] duration-200', collapsed ? 'lg:pl-[64px]' : 'lg:pl-[232px]')}>
        <header className="no-print sticky top-0 z-20 border-b border-ink-200/80 bg-canvas/85 backdrop-blur-md">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-7">
            <button className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100 lg:hidden" onClick={() => setOpen(true)} aria-label="打开菜单"><Menu size={18} /></button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-[13.5px] font-semibold text-ink-900">{meta.title}</h1>
                <span className="hidden h-3 w-px bg-ink-200 md:inline-block" />
                <p className="hidden truncate text-[11.5px] text-ink-400 md:block">{meta.sub}</p>
              </div>
            </div>

            <button onClick={() => setPalette(true)}
              className="hidden h-8 w-52 items-center gap-2 rounded-lg border border-ink-200/80 bg-surface px-2.5 text-[11.5px] text-ink-400 transition-colors hover:border-ink-300 hover:text-ink-600 md:flex">
              <Search size={13} /> <span className="truncate">搜索页面 / 实体 / 提问</span>
              <kbd className="mono-num ml-auto rounded border border-ink-200 bg-surface-2 px-1 py-px text-[9.5px] text-ink-400">⌘K</kbd>
            </button>
            <button onClick={() => setPalette(true)} className="rounded-md p-1.5 text-ink-500 hover:bg-ink-100 md:hidden" aria-label="搜索"><Command size={17} /></button>

            <span className="hidden items-center gap-1.5 text-[11px] text-ink-500 xl:flex" title="后端服务运行正常">
              <span className="live-dot" /> 在线
            </span>
            {status?.vision && <span className="hidden text-[11px] text-brand-600 2xl:inline">多模态已启用</span>}
            <Link href="/login" title="登录门户" aria-label="登录门户"
              className="grid h-8 w-8 place-items-center rounded-lg border border-ink-200/80 bg-surface text-ink-500 transition-colors hover:border-brand-300 hover:text-brand-700">
              <User size={14} strokeWidth={1.8} />
            </Link>
            <ThemeToggle compact />
            <Link href="/copilot" className="btn-primary !h-8 !px-3 !py-0 !text-xs">
              <Sparkles size={13} /> 问问 AI
            </Link>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-7 sm:py-6">{children}</main>

        <footer className="no-print border-t border-ink-200/70 px-7 py-3 text-[10.5px] text-ink-400">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5"><Activity size={11.5} className="text-brand-600" /> 谱合产教 · 高校人才培养与产业需求精准分析平台</span>
            <span className="flex items-center gap-3">
              <span className="mono-num">Next.js 15 · RAG · Multi-Agent · MCP</span>
              <a href="/api/mcp" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-brand-600">MCP <ExternalLink size={10} /></a>
            </span>
          </div>
        </footer>
      </div>

      <CommandPalette open={palette} onOpenChange={setPalette} />

      {help && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/55 p-4 backdrop-blur-sm" onClick={() => setHelp(false)}>
          <div className="card w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-ink-900">运行模式与快捷键</h3>
            <div className="mt-4 space-y-3 text-[13px] leading-relaxed text-ink-600">
              <p><strong className="text-ink-800">本地确定性引擎</strong>：未配置密钥时自动启用。RAG 检索、多 Agent 编排、Function Calling、三维算法、What-if 模拟、证据溯源全部真实执行，仅「语言组织」用模板完成，零 token 消耗，适合评审离线演示。</p>
              <p><strong className="text-ink-800">大模型 Agent</strong>：在「模型接入配置」网页填写或 <code className="rounded bg-ink-100 px-1">.env.local</code> 配置 <code className="rounded bg-ink-100 px-1">AI_API_KEY</code> 后启用，走服务端 OpenAI 兼容协议，支持 SSE 逐 token 流式输出与多轮工具调用。</p>
              <p><strong className="text-ink-800">多模态</strong>：<code className="rounded bg-ink-100 px-1">VISION_API_KEY</code> 启用图片视觉理解；Web Speech API 提供语音提问与结论朗读。</p>
              <p><strong className="text-ink-800">快捷键</strong>：<kbd className="rounded bg-ink-100 px-1 font-mono">⌘K / Ctrl+K</kbd> 唤起全局命令面板；右上角切换深空 / 明亮主题。</p>
            </div>
            <button className="btn-primary mt-5 w-full" onClick={() => setHelp(false)}>知道了</button>
          </div>
        </div>
      )}
    </div>
  );
}
