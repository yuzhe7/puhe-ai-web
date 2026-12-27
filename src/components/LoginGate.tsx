'use client';

/** 双谱对位 · Constellation Gate —— 登录入口（轻量本地身份态，演示环境免真实鉴权） */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import AnimatedBeam from './AnimatedBeam';
import DualSpectrum, { type LoginPhase } from './DualSpectrum';
import ThemeToggle from './ThemeToggle';
import './login.css';

const ROLES = [
  {
    id: 'teacher', label: '高校教师', side: '供给侧',
    accountLabel: '工号 / 校园邮箱', placeholder: '20260001 或 name@school.edu.cn',
    dest: '/workspace', sample: '20260001',
    scope: '62 专业目录 · 334 知识点 · 三维培养诊断',
  },
  {
    id: 'mentor', label: '产业导师', side: '需求侧',
    accountLabel: '企业邮箱', placeholder: 'name@company.com',
    dest: '/graph?side=demand', sample: 'mentor@industry.cn',
    scope: '38 岗位画像 · 84 技能节点 · 岗位技能缺口',
  },
  {
    id: 'student', label: '学生', side: '成长侧',
    accountLabel: '学号', placeholder: '20260001',
    dest: '/path?major=水利水电工程', sample: '20260001',
    scope: '岗位能力路径 · 分学期知识补强计划',
  },
] as const;

type RoleId = (typeof ROLES)[number]['id'];

const STEPS = ['校验身份', '匹配培养侧节点', '对齐完成'] as const;

export default function LoginGate() {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const supplyRef = useRef<HTMLSpanElement>(null);
  const demandRef = useRef<HTMLSpanElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const [role, setRole] = useState<RoleId>('teacher');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phase, setPhase] = useState<LoginPhase>('idle');
  const [focus, setFocus] = useState<'supply' | 'demand' | null>(null);
  const [runId, setRunId] = useState(0);
  const [error, setError] = useState('');
  const [step, setStep] = useState(0);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = q.get('role');
    if (r && ROLES.some((x) => x.id === r)) setRole(r as RoleId);
    try {
      const saved = JSON.parse(localStorage.getItem('puhe-session') || 'null');
      if (saved && typeof saved.role === 'string' && ROLES.some((x) => x.id === saved.role)) {
        setRole(saved.role as RoleId);
      }
    } catch { /* ignore */ }
    return () => timers.current.forEach(clearTimeout);
  }, []);

  const current = ROLES.find((r) => r.id === role) ?? ROLES[0];
  const busy = phase === 'validating' || phase === 'matching' || phase === 'aligned' || phase === 'success';

  const fillDemo = () => {
    setAccount(current.sample);
    setPassword('puhe-demo');
    setError('');
    if (phase === 'error') setPhase('idle');
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    timers.current.forEach(clearTimeout);
    timers.current = [];

    if (!account.trim() || !password.trim()) {
      setError('请输入账号与密码，或先填入演示身份');
      setPhase('error');
      setRunId((n) => n + 1);
      return;
    }

    setError('');
    setStep(0);
    setRunId((n) => n + 1);
    setPhase('validating');
    timers.current.push(setTimeout(() => { setStep(1); setPhase('matching'); }, 240));
    timers.current.push(setTimeout(() => { setStep(2); setPhase('aligned'); }, 540));
    timers.current.push(setTimeout(() => {
      setPhase('success');
      try {
        localStorage.setItem('puhe-session', JSON.stringify({ role, account: account.trim(), at: Date.now() }));
      } catch { /* ignore */ }
      const next = new URLSearchParams(window.location.search).get('next');
      router.push(next && next.startsWith('/') ? next : current.dest);
    }, 940));
  };

  return (
    <div ref={stageRef} className="gate-root" data-phase={phase}>
      <header className="gate-head">
        <Link href="/" className="gate-brand" aria-label="返回谱合产教首页">
          <svg width="34" height="34" viewBox="0 0 40 40" fill="none" strokeWidth="5" aria-hidden>
            <path className="gate-logo-a" d="M5 35V16a12 12 0 1 1 12 12" />
            <path className="gate-logo-b" d="M14 35V19a10 10 0 1 1 10 10" />
          </svg>
          <strong>谱合产教</strong>
        </Link>
        <div className="gate-head-right">
          <ThemeToggle compact />
          <Link href="/" className="gate-back"><ArrowLeft size={14} /> 返回门户</Link>
        </div>
      </header>

      <main className="gate-stage">
        {/* 左 58%：双谱舞台 */}
        <section className="gate-visual" aria-label="高校供给侧与产业需求侧语义对齐">
          <DualSpectrum phase={phase} focus={focus} runId={runId} />

          <div className="gate-telemetry" aria-hidden="true">
            <span>SUPPLY / 62 MAJORS</span>
            <span>DEMAND / 28,640 SIGNALS</span>
          </div>
          <div className="gate-node gate-node--supply">
            <span ref={supplyRef} className="gate-anchor" />
            <span className="gate-node-index">01</span>
            <span className="gate-node-text">高校供给侧</span>
          </div>
          <div className="gate-node gate-node--demand">
            <span className="gate-anchor gate-anchor--demand" />
            <span className="gate-node-index">02</span>
            <span className="gate-node-text">产业需求侧</span>
          </div>
          <div className="gate-drag-hint" aria-hidden="true">拖动旋转 · 三维知识网络</div>

          <div className="gate-caption">
            <p>让人才培养，与产业需求同频。</p>
            <div className="gate-status" aria-live="polite">
              <span className="gate-status-num">{(busy ? step + 1 : phase === 'error' ? 0 : 0).toString().padStart(2, '0')} / 03</span>
              <span className="gate-status-sep" />
              <span className="gate-status-text">
                {phase === 'error' ? '未匹配到对应节点' : busy ? STEPS[step] : '双侧知识网络待对齐'}
              </span>
            </div>
          </div>
        </section>

        {/* 右 42%：身份凭证面板 —— 用通道、字段状态与对齐刻度建立仪器感 */}
        <section className="gate-panel">
          <div className="gate-panel-inner">
            <div className="gate-ledger-head" aria-hidden="true">
              <span>ACCESS LEDGER</span>
              <span>NO. 01 — 03</span>
            </div>

            <h1>对齐双侧，<br className="gate-title-break"/>进入工作台</h1>
            <p className="gate-sub">选择身份通道，载入对应视角的专业、课程与岗位需求数据。</p>

            <div className="gate-channels" role="tablist" aria-label="选择身份通道">
              {ROLES.map((r, i) => (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={role === r.id}
                  disabled={busy}
                  className={`gate-channel ${role === r.id ? 'is-active' : ''}`}
                  onClick={() => { setRole(r.id); setError(''); if (phase === 'error') setPhase('idle'); }}
                >
                  <span className="gate-channel-idx">0{i + 1}</span>
                  <span className="gate-channel-name">{r.label}</span>
                  <span className="gate-channel-side">{r.side}</span>
                  <span className="gate-channel-dot" aria-hidden="true" />
                </button>
              ))}
            </div>

            <form onSubmit={submit} noValidate>
              <div className="gate-field">
                <div className="gate-field-head">
                  <label htmlFor="gate-account">A / {current.accountLabel}</label>
                  <span className="gate-field-state">{account.trim() ? '已识别' : '待输入'}</span>
                </div>
                <input
                  id="gate-account"
                  name="account"
                  type="text"
                  autoComplete="username"
                  placeholder={current.placeholder}
                  value={account}
                  disabled={busy}
                  onFocus={() => setFocus('supply')}
                  onBlur={() => setFocus(null)}
                  onChange={(e) => setAccount(e.target.value)}
                />
              </div>

              <div className="gate-field">
                <div className="gate-field-head">
                  <label htmlFor="gate-password">B / 访问口令</label>
                  <span className="gate-field-state">{password ? '已就绪' : '待输入'}</span>
                </div>
                <div className="gate-password">
                  <input
                    id="gate-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="演示环境任意口令"
                    value={password}
                    disabled={busy}
                    onFocus={() => setFocus('demand')}
                    onBlur={() => setFocus(null)}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="gate-eye"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? '隐藏口令' : '显示口令'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="gate-assist">
                <button type="button" className="gate-demo" onClick={fillDemo} disabled={busy}>
                  使用演示凭证 →
                </button>
                <span className="gate-note">LOCAL SESSION · 演示模式</span>
              </div>

              <p className={`gate-error ${error ? 'is-show' : ''}`} role="alert">{error}</p>

              <button type="submit" className={`gate-submit is-${phase}`} disabled={busy}>
                <span ref={demandRef} className="gate-align-point" aria-hidden="true" />
                <span className="gate-submit-label">
                  {phase === 'validating' && <Loader2 size={15} className="gate-spin" />}
                  {phase === 'matching' && <Loader2 size={15} className="gate-spin" />}
                  {phase === 'aligned' && <Loader2 size={15} className="gate-spin" />}
                  {phase === 'success' && <Check size={15} />}
                  {phase === 'error' ? '重新对齐' : busy ? STEPS[step] : '对齐并进入'}
                </span>
                <span className="gate-submit-arrow" aria-hidden="true"><ArrowRight size={16} /></span>
              </button>
            </form>

            <div className="gate-foot">
              <span className="gate-foot-dot" aria-hidden="true" />
              <span>{current.scope}</span>
            </div>
          </div>
        </section>

        {/* 光束连接两个真实 DOM 锚点：供给节点 → 提交处的对齐点 */}
        <AnimatedBeam
          containerRef={stageRef}
          fromRef={supplyRef}
          toRef={demandRef}
          curvature={-12}
          pathColor="transparent"
          duration={3.6}
          active={busy}
          broken={phase === 'error'}
          runId={runId}
          gradientStartColor="#609aff"
          gradientStopColor="#22d3ee"
        />
      </main>
    </div>
  );
}
