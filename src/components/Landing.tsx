import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Play } from 'lucide-react';
import Sculpture from './Sculpture';
import ThemeToggle from './ThemeToggle';
import './entrance.css';

const metrics = [
  ['62', '专业目录'],
  ['334', '知识点'],
  ['28,640', '岗位需求样本'],
] as const;

const entries = [
  { role: '我是教务处', question: '哪些专业同质化风险最高？', href: '/diagnosis?major=水利水电工程' },
  { role: '我是企业 HR', question: '岗位技能缺口落在哪门课？', href: '/path?major=水利水电工程' },
] as const;

export default function Landing(){
  return <div className="ph-site entrance">
    <header><div className="ph-bound ph-nav">
      <Link href="/" className="ph-brand" aria-label="谱合产教首页">
        <svg width="38" height="38" viewBox="0 0 40 40" fill="none" strokeWidth="5" aria-hidden>
          <path className="ph-logo-a" d="M5 35V16a12 12 0 1 1 12 12" stroke="#24377f"/>
          <path className="ph-logo-b" d="M14 35V19a10 10 0 1 1 10 10" stroke="#5960ee"/>
        </svg><strong>谱合产教</strong>
      </Link>
      <nav aria-label="平台导航">
        <Link href="/majors">专业目录</Link><Link href="/graph?side=demand">产业洞察</Link>
        <Link href="/graph">知识图谱</Link><Link href="/diagnosis">培养诊断</Link>
      </nav>
      <div className="ph-head-actions">
        <ThemeToggle compact/>
        <Link className="ph-login" href="/data">数据中心 <ArrowUpRight size={16}/></Link>
        <Link className="ph-gate" href="/login">登录 <ArrowUpRight size={15}/></Link>
      </div>
    </div></header>
    <main className="ph-bound">
      <section className="portal-view">
        <div className="portal-intro">
          <h1>让人才培养，<br/>与产业需求同频。</h1>
          <p>从岗位技能追溯到课程与知识点，<br/>找出培养缺口，预演课程调整的影响。</p>
          <div className="portal-channels" aria-label="进入平台">
            <Link href="/workspace" className="portal-channel is-primary">
              <span className="portal-channel-idx">01</span>
              <span className="portal-channel-text"><strong>进入工作台</strong><span>双侧知识网络 · 三维诊断</span></span>
              <span className="portal-channel-arrow"><ArrowRight size={16}/></span>
            </Link>
            {entries.map((e, i) => (
              <Link key={e.role} href={e.href} className="portal-channel">
                <span className="portal-channel-idx">0{i + 2}</span>
                <span className="portal-channel-text"><strong>{e.role}</strong><span>{e.question}</span></span>
                <span className="portal-channel-arrow"><ArrowRight size={15}/></span>
              </Link>
            ))}
          </div>
          <div className="portal-demo-row">
            <Link href="/workspace/overview#demo"><Play size={12} fill="currentColor"/>观看演示</Link>
          </div>
          <div className="portal-metrics" aria-label="平台数据规模">
            {metrics.map(([num, label]) => (
              <span key={label} className="portal-metric"><strong>{num}</strong> {label}</span>
            ))}
          </div>
        </div>
        <div className="portal-orbit"><Sculpture/></div>
      </section>
    </main>
  </div>;
}
