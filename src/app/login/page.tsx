'use client';

/** 谱合产教 · 登录门户 —— 双谱对位光学干涉场 + 三角色实证视角入口（本地演示会话，不拦截业务页） */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, ArrowRight, BookOpenCheck, Check, CheckCircle2, Eye, EyeOff, Factory,
  GraduationCap, Loader2, LockKeyhole, Sparkles, UserRound,
} from 'lucide-react';
import clsx from 'clsx';
import ThemeToggle from '@/components/ThemeToggle';
import styles from './login.module.css';

const ROLES = [
  {
    id: 'teacher', label: '高校教师', side: '供给侧', icon: GraduationCap,
    accountLabel: '工号 / 校园邮箱', placeholder: '20260001 或 name@school.edu.cn',
    dest: '/employability', sample: '20260001',
    scope: '37 校本专业 · 2,371 统招实证 · 改革处方单',
  },
  {
    id: 'mentor', label: '产业导师', side: '需求侧', icon: Factory,
    accountLabel: '企业邮箱', placeholder: 'mentor@industry.cn',
    dest: '/graph?side=demand', sample: 'mentor@industry.cn',
    scope: '岗位技能图谱 · 跨域对齐 · 能力缺口',
  },
  {
    id: 'student', label: '学生', side: '成长侧', icon: UserRound,
    accountLabel: '学号', placeholder: '20260001',
    dest: '/path?major=水利水电工程', sample: '20260001',
    scope: '岗位能力路径 · 分学期补强计划',
  },
] as const;

type RoleId = (typeof ROLES)[number]['id'];
type Phase = 'idle' | 'validating' | 'matching' | 'aligned' | 'error';

const PHASE_TEXT: Record<Phase, string> = {
  idle: '进入诊断工作台',
  validating: '校验演示身份…',
  matching: '对齐双侧数据节点…',
  aligned: '对位完成，正在进入',
  error: '进入诊断工作台',
};

/** 双谱对位 SVG：两组曲线自左右向中心焦平面收束干涉（纯静态矢量，零运行时开销） */
function SpectrumField() {
  const W = 1200, H = 760, cy = H * 0.53;
  const supply: string[] = [];
  const demand: string[] = [];
  for (let k = -12; k <= 12; k += 1) {
    const yl = cy + k * 25;
    const yc = cy + k * 1.8;
    const yl2 = cy + k * 30 + 10;
    supply.push(`M -80 ${yl} C ${W * 0.24} ${yl}, ${W * 0.37} ${yc}, ${W * 0.53} ${yc} C ${W * 0.67} ${yc}, ${W * 0.80} ${yl}, ${W + 80} ${yl}`);
    demand.push(`M -80 ${yl2} C ${W * 0.22} ${yl2}, ${W * 0.34} ${cy + k * 3.4}, ${W * 0.47} ${cy + k * 3.4} C ${W * 0.62} ${cy + k * 3.4}, ${W * 0.76} ${yl2}, ${W + 80} ${yl2}`);
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 h-full w-full">
      <defs>
        <radialGradient id="nodeGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#8aa8ff" stopOpacity=".28" />
          <stop offset="55%" stopColor="#4c6ef5" stopOpacity=".08" />
          <stop offset="100%" stopColor="#4c6ef5" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={W * 0.5} cy={cy} r={250} fill="url(#nodeGlow)" />
      {demand.map((d, i) => (
        <path key={`d-${i}`} d={d} fill="none" stroke="#f59e0b" strokeWidth=".8" strokeOpacity={0.13 + (12 - Math.abs(i - 12)) * 0.012} />
      ))}
      {supply.map((d, i) => (
        <path key={`s-${i}`} d={d} fill="none" stroke="#6d95ff" strokeWidth=".85" strokeOpacity={0.16 + (12 - Math.abs(i - 12)) * 0.014} />
      ))}
      {[0.44, 0.47, 0.5, 0.53, 0.56].map((r, i) => (
        <line key={r} x1={W * r} x2={W * r} y1={cy - 230} y2={cy + 230}
          stroke="#a9c0ff" strokeOpacity={i === 2 ? 0.22 : 0.09} strokeWidth="1" strokeDasharray="2 7" />
      ))}
      {[42, 88, 152, 228].map((r) => (
        <circle key={r} cx={W * 0.5} cy={cy} r={r} fill="none" stroke="#9db9ff" strokeOpacity={r === 42 ? 0.34 : 0.11} strokeWidth="1" />
      ))}
      <g stroke="#c7d6ff" strokeOpacity=".45" strokeWidth="1">
        <line x1={W * 0.5 - 18} x2={W * 0.5 + 18} y1={cy} y2={cy} />
        <line y1={cy - 18} y2={cy + 18} x1={W * 0.5} x2={W * 0.5} />
      </g>
      <circle cx={W * 0.5} cy={cy} r="3.5" fill="#e8eeff" />
      <g className="hidden xl:inline" fill="#9fb4e8" fillOpacity=".42" fontSize="10" fontFamily="monospace" letterSpacing="1.5">
        <text x={W * 0.06} y={cy - 300}>λ₁ · SUPPLY / CURRICULUM</text>
        <text x={W * 0.74} y={cy - 300}>λ₂ · DEMAND / POSITION</text>
      </g>
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [role, setRole] = useState<RoleId>('teacher');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('puhe-session') || 'null');
      if (saved?.role && ROLES.some((r) => r.id === saved.role)) setRole(saved.role);
      if (typeof saved?.account === 'string') setAccount(saved.account);
    } catch { /* ignore */ }
    const q = new URLSearchParams(window.location.search);
    const r = q.get('role');
    if (r && ROLES.some((x) => x.id === r)) setRole(r as RoleId);
    return () => timers.current.forEach(clearTimeout);
  }, []);

  const current = ROLES.find((r) => r.id === role) ?? ROLES[0];
  const busy = phase === 'validating' || phase === 'matching' || phase === 'aligned';

  const fillDemo = () => {
    setAccount(current.sample);
    setPassword('puhe-demo');
    setError('');
    if (phase === 'error') setPhase('idle');
  };

  const finish = () => {
    try { localStorage.setItem('puhe-session', JSON.stringify({ role, account: account.trim(), at: Date.now() })); } catch { /* ignore */ }
    const next = new URLSearchParams(window.location.search).get('next');
    router.push(next && next.startsWith('/') ? next : current.dest);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!account.trim() || !password.trim()) {
      setError('请输入账号与密码，或点击「填入演示账号」一键填充');
      setPhase('error');
      return;
    }
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setError('');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('aligned');
      timers.current.push(setTimeout(finish, 80));
      return;
    }
    setPhase('validating');
    timers.current.push(setTimeout(() => setPhase('matching'), 260));
    timers.current.push(setTimeout(() => setPhase('aligned'), 560));
    timers.current.push(setTimeout(finish, 900));
  };

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[1.12fr_1fr]">
      {/* 左侧：品牌光学舞台 */}
      <section className={clsx(styles.stage, 'flex min-h-[300px] flex-col justify-between p-7 sm:p-10 lg:min-h-screen lg:p-12 xl:p-14')}>
        <SpectrumField />
        <div className={clsx(styles.stageGrid, 'hidden lg:block')} />

        <header className={clsx('relative z-10 flex items-center justify-between', styles.enterA)}>
          <Link href="/" className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/[.06] backdrop-blur-md">
              <GraduationCap size={20} strokeWidth={1.8} className="text-[#b9cbff]" />
            </span>
            <span>
              <span className="block text-[16px] font-bold tracking-tight text-white">谱合产教</span>
              <span className="block text-[10.5px] tracking-[.18em] text-[#93a7d6]">PUHE EDUGRAPH</span>
            </span>
          </Link>
          <span className="hidden rounded-full border border-white/10 bg-white/[.05] px-3 py-1 text-[10.5px] tracking-wide text-[#c4d2f7] backdrop-blur-md sm:inline-block">
            AI NATIVE · 双侧三层实证引擎
          </span>
        </header>

        <div className="relative z-10 my-8 lg:my-0 lg:max-w-2xl">
          <p className={clsx('font-mono text-[11px] uppercase tracking-[.2em] text-[#8ea6e8]', styles.enterB)}>
            Supply × Demand · Spectral Alignment
          </p>
          <h1 className={clsx('mt-4 text-[30px] font-bold leading-[1.2] tracking-[-0.03em] text-white sm:text-[36px] lg:text-[32px] xl:text-[40px] 2xl:text-[44px]', styles.enterB)}>
            <span className="block">让专业建设决策，</span>
            <span className="block"><span className="whitespace-nowrap">从「凭经验」走向</span><span className="whitespace-nowrap text-[#8fb0ff]">「有证据」</span></span>
          </h1>
          <p className={clsx('mt-4 font-serif text-[21px] italic leading-snug text-[#c9d5f5]/90 sm:text-[24px]', styles.enterC)}>
            Evidence before intuition.
          </p>
          <p className={clsx('mt-3 hidden max-w-lg text-[13px] leading-relaxed text-[#9fb0d8] lg:block', styles.enterC)}>
            将培养方案、课程大纲与真实统招岗位在「专业 → 培养目标 → 知识点」三个粒度精确对位，把每一次课程改革落到可核查的证据上。
          </p>
        </div>

        <div className={clsx('relative z-10 hidden border-t border-white/10 pt-6 lg:block', styles.enterC)}>
          <div className="grid grid-cols-4 gap-4">
            {[
              { n: '883', l: '教育部专业目录' },
              { n: '2,371', l: '统招岗位原文' },
              { n: '12', l: '毕业要求维度' },
              { n: '15', l: 'MCP 工具链' },
            ].map((m) => (
              <div key={m.l}>
                <div className="font-display text-[32px] font-semibold leading-none tracking-tight text-white tabular-nums">{m.n}</div>
                <div className="mt-2 text-[11.5px] text-[#95a7d4]">{m.l}</div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[10.5px] text-[#6f83b4]">数据口径：教育部本科专业目录 · 石家庄公开统招岗位原文 · 工程教育认证标准</p>
        </div>
      </section>

      {/* 右侧：角色化登录表单 */}
      <section className="flex flex-col bg-surface px-5 py-6 sm:px-10 lg:px-12">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-500 transition-colors hover:text-brand-600">
            <ArrowLeft size={14} /> 返回总览
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-[11.5px] text-ink-400 sm:inline">演示环境 · 本地会话免鉴权</span>
            <ThemeToggle compact />
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-[392px] py-9">
          <div>
            <span className="font-mono text-[10.5px] uppercase tracking-[.18em] text-brand-600">Identity & Perspective</span>
            <h2 className="mt-2 text-[26px] font-bold tracking-[-0.025em] text-ink-900">进入诊断门户</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-500">选择你的角色视角，匹配对应的实证数据视图与工作台入口。</p>
          </div>

          <div role="group" aria-label="选择登录角色" className="mt-6 grid grid-cols-3 gap-2.5">
            {ROLES.map((r) => {
              const Icon = r.icon;
              const active = role === r.id;
              return (
                <button key={r.id} type="button" aria-pressed={active}
                  onClick={() => { setRole(r.id); setError(''); if (phase === 'error') setPhase('idle'); }}
                  className={clsx(
                    styles.roleBtn,
                    'flex flex-col items-start p-3 text-left hover:border-ink-300',
                    active ? '!border-brand-500 bg-brand-50/60 shadow-[0_0_0_3px_rgb(var(--brand-500)/.08)]' : '',
                  )}>
                  <div className="flex w-full items-center justify-between">
                    <Icon size={17} strokeWidth={1.8} className={active ? 'text-brand-600' : 'text-ink-400'} />
                    {active && <Check size={13} strokeWidth={2.4} className="text-brand-600" />}
                  </div>
                  <span className={clsx('mt-2.5 text-[12.5px] font-semibold', active ? 'text-ink-900' : 'text-ink-700')}>{r.label}</span>
                  <span className="mt-0.5 text-[10.5px] text-ink-400">{r.side}</span>
                </button>
              );
            })}
          </div>

          <p className="mt-3 rounded-lg border border-ink-100 bg-surface-2/80 px-3 py-2 text-[11.5px] text-ink-500">
            当前视角：{current.scope}
          </p>

          <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="login-account" className="mb-1.5 block text-[12px] font-medium text-ink-700">{current.accountLabel}</label>
              <div className="relative">
                <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                <input id="login-account" value={account} autoComplete="username"
                  onChange={(e) => { setAccount(e.target.value); if (phase === 'error') { setPhase('idle'); setError(''); } }}
                  placeholder={current.placeholder}
                  className="input !h-11 !pl-9 !pr-3 text-base sm:text-[13.5px]" />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="text-[12px] font-medium text-ink-700">访问密码</label>
                <button type="button" onClick={fillDemo} className="text-[11.5px] font-medium text-brand-600 hover:underline">
                  填入演示账号
                </button>
              </div>
              <div className="relative">
                <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                <input id="login-password" type={showPassword ? 'text' : 'password'} value={password} autoComplete="current-password"
                  onChange={(e) => { setPassword(e.target.value); if (phase === 'error') { setPhase('idle'); setError(''); } }}
                  placeholder="任意演示密码（如 puhe-demo）"
                  className="input !h-11 !pl-9 !pr-10 text-base sm:text-[13.5px]" />
                <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 transition-colors hover:text-ink-700">
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</p>
            )}

            <button type="submit" disabled={busy} className="btn-primary !h-11 w-full !text-[13.5px]">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={14} />}
              <span>{PHASE_TEXT[phase]}</span>
              {!busy && <ArrowRight size={14} className="ml-auto" />}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-[10.5px] text-ink-400">
            <span className="h-px flex-1 bg-ink-100" /><span>或</span><span className="h-px flex-1 bg-ink-100" />
          </div>

          <Link href="/" className="btn-ghost group flex w-full">
            <BookOpenCheck size={14} className="text-ink-500" />
            免登录直接体验总览驾驶舱
            <ArrowRight size={13} className="ml-auto text-ink-400 transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>

          <div className="mt-6 flex items-start gap-2 text-[11px] leading-relaxed text-ink-400">
            <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" />
            <span>本地确定性引擎完整可用：RAG 检索、三维诊断与处方单导出均真实计算，密钥仅保留在服务端。</span>
          </div>
        </div>

        <footer className="text-[10.5px] text-ink-400">
          © 谱合产教 · 高校人才培养与产业需求精准分析平台
        </footer>
      </section>
    </div>
  );
}
