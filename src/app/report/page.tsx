'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileText, Printer, Copy, Check, Sparkles, ShieldCheck, BookOpen, Download, AlertTriangle, Route } from 'lucide-react';
import { Card, SectionHeader, Badge, Loading, Empty } from '@/components/ui';
import DraftBanner from '@/components/DraftBanner';
import { majors, courses, demoStats } from '@/lib/dataset';
import type { SimilarityCell, GapItem } from '@/lib/types';
import type { CompetencyRow } from '@/lib/graph';
import type { MajorWarningRow, EligibilityResult } from '@/lib/job-market';
import type { PrescriptionData } from '@/lib/prescription';

type Role = '教育管理者' | '院系负责人' | '课程负责人' | '学生';

const ROLE_LABEL: Record<Role, string> = {
  教育管理者: '校领导版',
  院系负责人: '专业负责人版',
  课程负责人: '课程负责人版',
  学生: '学生版',
};

const ROLE_HINT: Record<Role, string> = {
  教育管理者: '全校专业预警红绿灯榜（岗位容量 × 同质化 × 竞争开放度）· 面向专业布局决策',
  院系负责人: '课程改革三清单 + 8 学期排课约束 + 先修风险 · 面向教研室教学例会',
  课程负责人: '单门课程知识点级缺口与教学大纲调整指令',
  学生: '个人可报岗位规模 + 证书解锁机会 + 补课路径建议',
};

interface StudentResp extends EligibilityResult {
  courseAdvice: { targetJob: { id: string; title: string }; currentMatchPct: number; recommended: { skill: string; course: string; credits: number }[]; note: string };
}

export default function ReportPage() {
  const [role, setRole] = useState<Role>('院系负责人');
  const [major, setMajor] = useState('计算机科学与技术');
  const [course, setCourse] = useState('数据结构');
  const [sim, setSim] = useState<SimilarityCell[]>([]);
  const [comp, setComp] = useState<CompetencyRow[]>([]);
  const [gaps, setGaps] = useState<GapItem[]>([]);
  const [warnings, setWarnings] = useState<MajorWarningRow[]>([]);
  const [rx, setRx] = useState<PrescriptionData | null>(null);
  const [stu, setStu] = useState<StudentResp | null>(null);
  const [lightFilter, setLightFilter] = useState<'' | '红' | '黄' | '绿'>('');
  const [roleLoading, setRoleLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [urlMajor, setUrlMajor] = useState('');

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const m = p.get('major');
    if (m) { setMajor(m); setUrlMajor(m); }
  }, []);

  // 与课程无关的宏观相似度、能力偏差只在挂载时拉取一次；切课程仅请求知识点缺口
  const [baseLoading, setBaseLoading] = useState(true);
  const [gapLoading, setGapLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setBaseLoading(true);
    Promise.all([
      fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'similarity' }) }).then((r) => r.json()),
      fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'competency' }) }).then((r) => r.json()),
    ]).then(([a, b]) => {
      if (!alive) return;
      setSim(a.rows || []); setComp(b.rows || []); setBaseLoading(false);
    }).catch(() => { if (alive) setBaseLoading(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    setGapLoading(true);
    fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'gap', course }) })
      .then((r) => r.json())
      .then((c) => { if (!alive) return; setGaps(c.rows || []); setGapLoading(false); })
      .catch(() => { if (alive) setGapLoading(false); });
    return () => { alive = false; };
  }, [course]);

  const loading = baseLoading || gapLoading;

  useEffect(() => {
    let alive = true;
    setRoleLoading(true);
    const post = (body: Record<string, unknown>) => fetch('/api/employability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const jobs: Promise<unknown>[] = [];
    if (role === '教育管理者') jobs.push(post({ kind: 'majorWarnings' }).then((d) => { if (alive) setWarnings((d as { rows: MajorWarningRow[] }).rows || []); }));
    if (role === '院系负责人') jobs.push(post({ kind: 'prescription', major }).then((d) => { if (alive) setRx(d as PrescriptionData); }));
    if (role === '学生') {
      const mCode = majors.find((m) => m.name === major || m.code === major)?.code || urlMajor || major;
      jobs.push(post({ kind: 'studentEligibility', majorKey: mCode, isFresh: true, certs: ['cet4'] }).then((d) => { if (alive) setStu(d as StudentResp); }));
    }
    Promise.all(jobs).finally(() => { if (alive) setRoleLoading(false); });
    return () => { alive = false; };
  }, [role, major, urlMajor]);

  const topSim = useMemo(() => sim.filter((r) => (r.a === major || r.b === major) && r.a !== r.b).sort((a, b) => b.score - a.score).slice(0, 3), [sim, major]);
  const weakComp = useMemo(() => comp.filter((c) => c.state === '培养不足'), [comp]);
  const needChange = useMemo(() => gaps.filter((g) => g.label !== '保持'), [gaps]);

  const filteredWarnings = useMemo(() => warnings.filter((w) => !lightFilter || w.light === lightFilter), [warnings, lightFilter]);
  const warnCounts = useMemo(() => ({
    红: warnings.filter((w) => w.light === '红').length,
    黄: warnings.filter((w) => w.light === '黄').length,
    绿: warnings.filter((w) => w.light === '绿').length,
  }), [warnings]);

  const majorParam = rx?.meta.code || urlMajor || major;
  const markdown = useMemo(() => {
    const lines = [
      `# ${major} · 产教融合诊断报告（${ROLE_LABEL[role]}）`,
      `> 生成时间：${new Date().toLocaleString('zh-CN')}｜受众：${role}（${ROLE_LABEL[role]}）｜数据范围：62 精选 + ${majors.length} 全目录专业 / ${demoStats.knowledgePointCount} 个知识点`,
      '',
    ];
    if (role === '教育管理者') {
      lines.push('## 一、本校专业预警红绿灯总览', `红灯 ${warnCounts.红} 个 / 黄灯 ${warnCounts.黄} 个 / 绿灯 ${warnCounts.绿} 个`,
        ...warnings.filter((w) => w.light !== '绿').map((w) => `- 【${w.light}灯】${w.name}：可报岗位 ${w.expandedJobs} 条，同质化最高 ${w.topSimScore}（${w.topSimPeer}）。原因：${w.reasons.join('；')}`));
    } else if (role === '院系负责人' && rx) {
      const r = rx.demoReform;
      lines.push(`## 一、专业改革处方摘要（面向 ${r.targetJob.title}）`, `改前 → 改后演示匹配率：${r.beforeMatch}% → ${r.afterMatch}%；课程来源：${rx.meta.courseOrigin}`,
        `- 保留强化：${r.keepCourses.map((c) => c.name).join('、')}`,
        `- 缺口补足：${r.addCourses.map((c) => `${c.name}${c.isNewModule ? '(拟新设)' : ''}`).join('、') || '无'}`,
        `- 学时复核：${r.reviewCourses.map((c) => c.name).join('、')}`,
        '', '## 二、先修与学期风险', ...(r.prereqIssues.length ? r.prereqIssues.map((p) => `- ${p.course}：${p.hint}`) : ['- 当前建议组合未检出显著先修冲突（仍需核对实际开课学期）']));
    } else if (role === '学生' && stu) {
      lines.push(`## 一、我的专业可报岗位（公开统招口径）`, `专业匹配岗位 ${stu.majorMatchedRows} 条 → 满足当前证书/身份硬条件后可报 ${stu.eligibleRows} 条（精确代码 ${stu.eligibleBreakdown.exact}、专业类扩展 ${stu.eligibleBreakdown.classOnly}、不限专业 ${stu.eligibleBreakdown.unlimited}）。`,
        '', '## 二、最能解锁岗位的投入', ...stu.unlockOpportunities.slice(0, 4).map((u) => `- ${u.label}：预计可再解锁 ${u.unlockRows} 个岗位（${u.actionHint}）`),
        '', '## 三、参考补强路径', '- 前往「岗位能力路径」生成目标岗位的学期补强计划；个人证书与成绩单精确测算请使用「就业证据实验室 → 学生可报岗位」。');
    } else {
      lines.push(`## 一、微观：${course} 知识点缺口`, `- 需调整 ${needChange.length} 项`,
        ...needChange.slice(0, 8).map((g) => `- **${g.label}｜${g.name}**：${g.reason}`));
    }
    void topSim;
    lines.push('', '## 证据与口径说明', '- 公开证据口径：石家庄 2026 统招 2,371 条岗位快照 + 本校 37 专业公开课程；改革模拟口径：本地演示岗位与课程库确定性算法；两种口径分栏呈现不混算。', '- 所有数值由本地确定性算法计算，可在对应工作台中复算。');
    return lines.join('\n');
  }, [major, course, role, warnings, warnCounts, rx, stu, needChange, topSim]);

  const copy = async () => {
    await navigator.clipboard.writeText(markdown).catch(() => null);
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <DraftBanner currentPage="report" />
      <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
        <div className="space-y-4">
          <Card>
            <SectionHeader title="报告视角" icon={<FileText size={15} />} />
            <div className="space-y-3">
              <div><div className="label mb-1.5">目标受众（内容结构完全不同）</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(ROLE_HINT) as Role[]).map((r) => (
                    <button key={r} onClick={() => setRole(r)} className={`rounded-lg border px-2 py-2 text-[11px] font-medium transition-all ${role === r ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 text-ink-500 hover:border-brand-300'}`}>{ROLE_LABEL[r]}</button>
                  ))}
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">{ROLE_HINT[role]}</p>
              </div>
              {role !== '教育管理者' && (
                <div><div className="label mb-1.5">目标专业</div>
                  <select className="input !text-xs" value={major} onChange={(e) => setMajor(e.target.value)}>
                    {major && !majors.some((m) => m.name === major) && <option value={major}>{major}</option>}
                    {majors.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
                  </select></div>
              )}
              {role === '课程负责人' && (
                <div><div className="label mb-1.5">目标课程</div>
                  <select className="input !text-xs" value={course} onChange={(e) => setCourse(e.target.value)}>{courses.map((c) => <option key={c.id}>{c.name}</option>)}</select></div>
              )}
            </div>
          </Card>
          <Card>
            <SectionHeader title="交付动作" icon={<Download size={15} />} />
            <div className="space-y-2">
              <button onClick={() => window.print()} className="btn-primary w-full !text-xs"><Printer size={14} /> 打印 / 导出 PDF</button>
              <button onClick={copy} className="btn-ghost w-full !text-xs">{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? '已复制 Markdown' : '复制当前角色 Markdown'}</button>
              <a href={`/copilot?q=${encodeURIComponent(`请生成${major}面向${ROLE_LABEL[role]}的报告`)}`} className="btn-soft w-full !text-xs"><Sparkles size={14} /> 交给 AI 扩写</a>
              {role === '院系负责人' && <Link href={`/employability/prescription?major=${encodeURIComponent(majorParam)}`} className="btn-soft w-full !text-xs">导出 A4 处方单（含标准 Word）→</Link>}
            </div>
          </Card>
          <Card className="border-emerald-100 bg-emerald-50/40">
            <div className="flex items-start gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-600" />
              <p className="text-[10.5px] leading-relaxed text-ink-600">不同角色使用不同口径板块：校领导看布局预警（统招+同质化），专业负责人看课改执行（含先修与学期约束），学生看个人可报与解锁机会。所有数字可追溯。</p></div>
          </Card>
        </div>

        <Card className="print:shadow-none" pad={false}>
          <div className="border-b border-ink-100 bg-gradient-to-r from-brand-50 to-white px-7 py-6">
            <div className="flex flex-wrap items-center gap-2"><Badge tone="blue">谱合产教 · {ROLE_LABEL[role]}</Badge><Badge tone="green">证据可追溯</Badge></div>
            <h2 className="mt-3 text-[22px] font-bold tracking-tight text-ink-900">
              {role === '教育管理者' ? '全校专业布局预警与资源调配报告' : `${major} · ${ROLE_LABEL[role]}报告`}
            </h2>
            <p className="mt-1.5 text-[11.5px] text-ink-500">面向 {role}（{ROLE_LABEL[role]}）｜ {new Date().toLocaleDateString('zh-CN')}</p>
          </div>

          {loading ? <div className="p-7"><Loading text="正在汇总诊断结果…" /></div> : (
            <div className="space-y-7 px-7 py-6 text-[12.5px] leading-relaxed text-ink-700">

              {role === '教育管理者' && (
                <>
                  <section>
                    <h3 className="mb-2 text-[14px] font-semibold text-ink-900">1. 全校专业预警总览（本校公开招生专业）</h3>
                    <p>基于石家庄 2026 统招真实岗位容量、岗位向其他专业开放的竞争程度，以及课程同质化评分交叉评估：共 <Badge tone="red">红灯 {warnCounts.红}</Badge> <Badge tone="amber">黄灯 {warnCounts.黄}</Badge> <Badge tone="green">绿灯 {warnCounts.绿}</Badge></p>
                    <p className="mt-2 text-[11px] text-ink-500">判定规则（透明可复算 · 仅事业编统招口径，不含国企校招与市场化就业）：红灯 = 可报岗位极度稀缺（&lt;3 条）或「同质化 ≥0.62 且护城河 &lt;40」双压叠加；黄灯 = 容量偏窄（&lt;8 条）/ 课程相似度 ≥0.55 / 宽口径打包岗竞争偏多；其余为绿灯。</p>
                  </section>
                  <section>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[14px] font-semibold text-ink-900">2. 专业预警明细与调整建议方向</h3>
                      <div className="flex gap-1.5">
                        {(['', '红', '黄', '绿'] as const).map((l) => (
                          <button key={l || 'all'} onClick={() => setLightFilter(l)} className={`rounded-lg border px-2 py-1 text-[11px] ${lightFilter === l ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 text-ink-500'}`}>{l ? `${l}灯` : '全部'}</button>
                        ))}
                      </div>
                    </div>
                    {roleLoading ? <Loading text="正在计算预警榜…" /> : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11.5px]">
                          <thead><tr className="border-b border-ink-200 text-[10.5px] text-ink-400"><th className="pb-2">预警</th><th className="pb-2">专业</th><th className="pb-2">可报岗位</th><th className="pb-2">护城河</th><th className="pb-2">最高同质化</th><th className="pb-2">触发原因与决策提示</th></tr></thead>
                          <tbody>
                            {filteredWarnings.map((w) => (
                              <tr key={w.code} className="border-b border-ink-50 align-top">
                                <td className="py-2.5"><span className={`inline-block h-2.5 w-2.5 rounded-full ${w.light === '红' ? 'bg-rose-500' : w.light === '黄' ? 'bg-amber-400' : 'bg-emerald-500'}`} /></td>
                                <td className="py-2.5 font-semibold text-ink-800">{w.name}<div className="font-mono text-[10px] font-normal text-ink-400">{w.code}</div></td>
                                <td className="py-2.5 font-mono">{w.expandedJobs}<span className="text-ink-400">（精确{w.exactJobs}）</span></td>
                                <td className="py-2.5 font-mono">{w.moatScore ?? '样本不足'}</td>
                                <td className="py-2.5">{w.topSimPeer !== '—' ? <span>{w.topSimPeer} <span className="font-mono text-brand-700">{w.topSimScore}</span></span> : '—'}</td>
                                <td className="py-2.5 text-[11px] text-ink-600">{w.reasons.join('；')}
                                  <div className="mt-1"><Link href={`/employability/prescription?major=${w.code}`} className="text-brand-700 hover:underline">生成该专业处方单 →</Link></div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}

              {role === '院系负责人' && (
                roleLoading || !rx ? <Loading text="正在为该专业生成改革处方与排课约束…" /> : (
                  <>
                    <section>
                      <h3 className="mb-2 text-[14px] font-semibold text-ink-900">1. 面向岗位「{rx.demoReform.targetJob.title}」的改革处方</h3>
                      <p>课程来源：<Badge tone="blue">{rx.meta.courseOrigin}</Badge>。按当前处方单（增 {rx.demoReform.addCourses.length} 门/模块），演示口径岗位匹配率由 <strong className="text-ink-900">{rx.demoReform.beforeMatch}%</strong> 提升至 <strong className="text-emerald-600">{rx.demoReform.afterMatch}%</strong>。另有公开统招可报岗位 {rx.publicEvidence.expandedJobs} 条（精确 {rx.publicEvidence.exactJobs} 条）。</p>
                    </section>
                    <section className="grid gap-3 md:grid-cols-3">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3">
                        <div className="mb-2 font-semibold text-emerald-700">保留强化（{rx.demoReform.keepCourses.length}）</div>
                        <ul className="space-y-1 text-[11px]">{rx.demoReform.keepCourses.map((c) => <li key={c.name}>· {c.name} <span className="text-ink-400">({c.credits}学分)</span></li>)}</ul>
                      </div>
                      <div className="rounded-xl border border-brand-200 bg-brand-50/30 p-3">
                        <div className="mb-2 font-semibold text-brand-700">缺口补足（{rx.demoReform.addCourses.length}）</div>
                        <ul className="space-y-1 text-[11px]">{rx.demoReform.addCourses.map((c) => <li key={c.name}>· {c.name} {c.isNewModule && <span className="text-orange-600">[拟新设]</span>}</li>)}</ul>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/30 p-3">
                        <div className="mb-2 font-semibold text-amber-700">学时复核（{rx.demoReform.reviewCourses.length}）</div>
                        <ul className="space-y-1 text-[11px]">{rx.demoReform.reviewCourses.map((c) => <li key={c.name}>· {c.name}</li>)}</ul>
                      </div>
                    </section>
                    <section>
                      <h3 className="mb-2 text-[14px] font-semibold text-ink-900">2. 8 学期落地排布与学分预算（单学期新增上限 {rx.demoReform.semesterCap} 学分）</h3>
                      <div className="overflow-x-auto rounded-xl border border-ink-200">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-surface-2 text-ink-500"><tr><th className="p-2">学期</th><th className="p-2">现有课程数 / 学分</th><th className="p-2">建议新增课程/模块（学分）</th><th className="p-2">新增学分</th><th className="p-2">约束状态</th></tr></thead>
                          <tbody>
                            {rx.demoReform.roadmap.map((s) => (
                              <tr key={s.semester} className="border-t border-ink-100">
                                <td className="p-2 font-medium">{s.label}</td>
                                <td className="p-2">{s.existingCourses.length} 门 / {s.existingCredits} 分</td>
                                <td className="p-2">{s.addedCourses.map((a) => `${a.name}(${a.credits})`).join('、') || '—'}</td>
                                <td className="p-2 font-mono">{s.addedCredits}</td>
                                <td className="p-2">{s.overCap ? <Badge tone="red">超上限</Badge> : s.addedCourses.length ? <Badge tone="green">符合</Badge> : <Badge tone="gray">无新增</Badge>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                    <section>
                      <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><AlertTriangle size={15} className="text-amber-500" />3. 先修关系校验（{rx.demoReform.prereqIssues.length} 项需关注）</h3>
                      {rx.demoReform.prereqIssues.length ? (
                        <div className="space-y-2">{rx.demoReform.prereqIssues.map((it) => (
                          <div key={it.course} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-[11.5px]"><strong>{it.course}</strong>（拟开第 {it.assignedSemester} 学期）：{it.hint}</div>
                        ))}</div>
                      ) : <p className="text-[11.5px] text-emerald-700">当前建议课程组合未检出缺失先修或先修倒置风险（导入方案未注明学期时按课程层级推断，仍需教研室确认实际开课学期）。</p>}
                    </section>
                  </>
                )
              )}

              {role === '学生' && (
                roleLoading || !stu ? <Loading text="正在测算个人可报岗位…" /> : (
                  <>
                    <section>
                      <h3 className="mb-2 text-[14px] font-semibold text-ink-900">1. 我的专业在公开统招中「能报多少岗」（真实证据口径）</h3>
                      <p>默认按「应届毕业生 + 已过英语四级 + 不限政治面貌」测算：本科专业代码/专业类/不限专业共匹配 <strong>{stu.majorMatchedRows}</strong> 条岗位，扣除其他证书与身份硬门槛后可报 <strong className="text-emerald-600">{stu.eligibleRows}</strong> 条（精确代码 {stu.eligibleBreakdown.exact}、专业类扩展 {stu.eligibleBreakdown.classOnly}、不限专业 {stu.eligibleBreakdown.unlimited}）。</p>
                      <p className="mt-1.5 text-[11px] text-ink-400">{stu.poolNote}</p>
                    </section>
                    <section>
                      <h3 className="mb-2 text-[14px] font-semibold text-ink-900">2. 投入产出最高的解锁机会</h3>
                      {stu.unlockOpportunities.length ? (
                        <div className="grid gap-2 sm:grid-cols-2">{stu.unlockOpportunities.slice(0, 4).map((u) => (
                          <div key={u.key} className="rounded-xl border border-brand-100 bg-brand-50/40 p-3">
                            <div className="flex items-center justify-between"><strong className="text-ink-900">{u.label}</strong><Badge tone="green">+{u.unlockRows} 岗</Badge></div>
                            <p className="mt-1 text-[11px] text-ink-600">{u.actionHint}</p>
                          </div>
                        ))}</div>
                      ) : <p className="text-[11.5px] text-ink-500">当前已覆盖主要常见门槛；具体限制条件（如服务期、定向经历）请核对岗位原文。</p>}
                    </section>
                    <section>
                      <h3 className="mb-2 text-[14px] font-semibold text-ink-900">3. 下一步行动</h3>
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/employability?tab=student&major=${stu.majorCode}`} className="btn-primary !text-xs"><ShieldCheck size={14} /> 输入我的证书精确测算</Link>
                        <Link href={`/path?major=${encodeURIComponent(major)}`} className="btn-ghost !text-xs"><Route size={14} /> 生成岗位补强学习路径</Link>
                      </div>
                    </section>
                  </>
                )
              )}

              {role === '课程负责人' && (
                <>
                  <section>
                    <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">1</span>执行摘要</h3>
                    <p>本报告以《{course}》为对象，对照 84 项产业技能进行细粒度语义对齐，共检出 <strong className="text-brand-700">{needChange.length}</strong> 项需调整知识点（原培养方案薄弱能力：{weakComp.map((c) => c.name).join('、') || '无'}）。</p>
                  </section>
                  <section>
                    <h3 className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">2</span>微观诊断 · {course} 课程改革指令</h3>
                    <div className="space-y-2">{needChange.slice(0, 10).map((g) => (
                      <div key={g.name} className="flex flex-wrap items-start gap-2 rounded-xl border border-ink-100 p-3">
                        <span className={`chip ${g.label === '应新增' ? 'border-rose-200 bg-rose-50 text-rose-700' : g.label === '应加强' ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{g.label}</span>
                        <div className="min-w-0 flex-1"><div className="text-[11.5px] font-semibold text-ink-800">{g.name} <span className="font-mono text-[10px] font-normal text-ink-400">需求 {g.demand} / {g.hours} 学时</span></div>
                          <p className="mt-1 text-[10.5px] leading-relaxed text-ink-600">{g.reason}</p>
                          <p className="mt-1 text-[10px] text-brand-700">证据：{g.evidence.join('、') || '领域词频统计'}</p></div>
                      </div>
                    ))}{!needChange.length && <Empty text="该课程知识点均在保持区间" />}</div>
                  </section>
                </>
              )}

              <section className="border-t border-ink-100 pt-5">
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink-800"><BookOpen size={14} className="text-brand-600" />证据溯源与口径边界</h3>
                <p className="text-[11px] leading-relaxed text-ink-500">公开证据：石家庄 2026 统招 2,371 条岗位本地快照 + 河北水利电力学院招生网 37 个公开专业课程摘录。改革模拟：主引擎课程与演示岗位确定性算法。所有数值均由本地算法计算，未经大模型编造。</p>
              </section>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
