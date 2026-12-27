'use client';

import { useEffect, useMemo, useState } from 'react';
import type { SimResult } from '@/lib/simulator';
import { FileText, Printer, Copy, Check, Sparkles, BookOpen, Download } from 'lucide-react';
import { Card, SectionHeader, Badge, Loading, Empty } from '@/components/ui';
import { majors, courses, demoStats } from '@/lib/dataset';
import type { SimilarityCell, GapItem } from '@/lib/types';
import type { CompetencyRow } from '@/lib/graph';

type Role = '教育管理者' | '院系负责人' | '课程负责人' | '学生';

const ROLE_HINT: Record<Role, string> = {
  教育管理者: '优先核对专业布局与课程重复情况。',
  院系负责人: '结合培养目标与能力偏差安排课程复核。',
  课程负责人: '结合教学大纲核查知识点调整建议。',
  学生: '结合课程内容与实践要求制定学习计划。',
};

export default function ReportPage() {
  const [role, setRole] = useState<Role>('院系负责人');
  const [major, setMajor] = useState('计算机科学与技术');
  const [course, setCourse] = useState('数据结构');
  const [sim, setSim] = useState<SimilarityCell[]>([]);
  const [comp, setComp] = useState<CompetencyRow[]>([]);
  const [gaps, setGaps] = useState<GapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const [fault,setFault]=useState('');
  const [copyError,setCopyError]=useState(false);
  const [retry,refresh]=useState(0);
  const [open,toggle]=useState(false);
  const [scenario,setScenario]=useState<{result:SimResult;budget:number}|null>(null);
  const [importing,setImporting]=useState(true);
  const [invalid,setInvalid]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    async function restore(){
      if(!location.hash.startsWith('#plan=')) return;
      const {plan,budget}=JSON.parse(decodeURIComponent(location.hash.slice(6)));
      const subject=majors.find(m=>m.name===plan.major);
      if(!subject || !Number.isInteger(budget) || budget<0 || budget>96) throw Error();
      const response=await fetch('/api/simulate',{method:'POST',signal:controller.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({
          major:plan.major,targetJob:plan.targetJob,hours:plan.hours,modules:plan.modules,removed:plan.removed,budget
        })});
      if(!response.ok) throw Error();
      const {result}:{result:SimResult}=await response.json();
      if(result.plan.major!==subject.name || result.jobTitle!==plan.targetJob) throw Error();
      const options=courses.filter(c=>subject.courses.includes(c.name));
      const changed=result.courseRows.find(r=>r.action!=='保持' && options.some(c=>c.name===r.name));
      if(!options.length) throw Error();
      if(controller.signal.aborted) return;
      setMajor(subject.name); setCourse(changed?.name??options[0].name);
      setScenario({result,budget});
    }
    restore().catch(()=>{if(!controller.signal.aborted)setInvalid(true)})
      .finally(()=>{if(!controller.signal.aborted)setImporting(false)});
    return ()=>controller.abort();
  },[]);
  const summary=useMemo(()=>{
    if(!scenario || scenario.result.plan.major!==major) return null;
    const {result:{before,after,jobTitle,courseRows,plan},budget}=scenario;
    const remaining=before.totalHours+budget-after.totalHours;
    const changes=courseRows.filter(r=>r.action!=='保持').map(r=>
      r.name+' '+(r.action==='移除'?'移除':r.baseHours+' → '+r.hours+' 学时'));
    if(plan.modules.length) changes.push('新增实践模块 · '+plan.modules.join('、'));
    return [
      jobTitle+' · 样本推演',
      '岗位匹配度 '+before.match+' → '+after.match+' 分',
      '总学时 '+before.totalHours+' → '+after.totalHours+' · '+(remaining<0?'超出预算 '+(-remaining):'预算剩余 '+remaining)+' 学时',
      changes.join('；')||'课程与实践模块未调整',
      '根据教学样本和模拟需求估算，尚未验证实际培养效果。'
    ];
  },[scenario,major]);
  const available=courses.filter(c=>majors.find(m=>m.name===major)?.courses.includes(c.name));
  useEffect(()=>{
    if(importing || invalid) return;
    const controller=new AbortController();
    setLoading(true); setFault(''); setCopied(false); setCopyError(false);
    async function query(kind:string){
      const res=await fetch('/api/analyze',{method:'POST',signal:controller.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify({scope:'all',kind,course,focusMajor:major})});
      const data=await res.json();
      if(!res.ok||!Array.isArray(data.rows)||(kind==='competency'&&data.major!==major)||(kind==='gap'&&data.course!==course))throw Error();
      return data.rows;
    }
    Promise.all(['similarity','competency','gap'].map(query)).then(([a,b,c])=>{
      if(controller.signal.aborted)return;
      setSim(a);setComp(b);setGaps(c);
    }).catch(()=>{if(!controller.signal.aborted)setFault('报告数据未就绪，请重新加载。');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[major,course,retry,importing,invalid]);

  const topSim = useMemo(() => sim.filter((r) => (r.a === major || r.b === major) && r.a !== r.b).sort((a, b) => b.score - a.score).slice(0, 3), [sim, major]);
  const weakComp = useMemo(() => comp.filter((c) => c.state === '培养不足'), [comp]);
  const overComp = useMemo(() => comp.filter((c) => c.state === '过度培养'), [comp]);
  const needChange = useMemo(() => gaps.filter((g) => g.label !== '保持'), [gaps]);

  const actions=useMemo(()=>[
    ['培养目标',weakComp.length?'核查'+weakComp.slice(0,3).map(c=>c.name).join('、')+'的考核任务及评分标准。':'未发现低于阈值的能力项，建议抽查考核样本。'],
    ['课程内容',needChange.length?'核对《'+course+'》大纲中的'+needChange.slice(0,3).map(g=>g.name).join('、')+'，再确定学时安排。':'当前课程未检出需调整的知识点。'],
    ['专业布局',topSim[0]?.score>=0.6?'对照'+(topSim[0].a===major?topSim[0].b:topSim[0].a)+'的实践项目，核查内容是否重复。':'相似度未达到样本预警阈值。'],
  ],[weakComp,needChange,course,major,topSim]);

  const markdown = useMemo(() => [
    `# ${major} · 产教融合诊断报告（${role}）`,
    `> 生成时间：${new Date().toLocaleString('zh-CN')}｜数据范围：${demoStats.sampledMajors} 个抽样专业 / ${demoStats.courseCount} 门课程 / ${demoStats.knowledgePointCount} 个知识点 / ${demoStats.jdTotal.toLocaleString()} 条模拟需求汇总`,
    '',
    ...(summary?['## '+summary[0],...summary.slice(1).map(line=>'- '+line),'']:[]),
    `## 一、宏观：专业布局同质化`,
    `评分模型 S = 0.3×课程Jaccard + 0.4×知识点重叠率 + 0.3×图拓扑相似度。`,
    ...topSim.map((r) => `- ${r.a} ↔ ${r.b}：综合 ${r.score}（J ${r.jaccard} / K ${r.knowledgeOverlap} / G ${r.topology}）${r.score >= 0.6 ? '⚠️ 高风险' : ''}`),
    '',
    `## 二、中观：培养目标与岗位能力偏差`,
    `- 培养不足：${weakComp.map((c) => c.name).join('、') || '无'}`,
    `- 过度培养：${overComp.map((c) => c.name).join('、') || '无'}`,
    ...weakComp.slice(0, 3).map((c) => `- ${c.name}（偏差 +${c.gap}）：${c.suggestion}`),
    '',
    `## 三、微观：${course} 知识点缺口`,
    `- 需调整 ${needChange.length} 项：应新增 ${needChange.filter((g) => g.label === '应新增').length} / 应加强 ${needChange.filter((g) => g.label === '应加强').length} / 可精简 ${needChange.filter((g) => g.label === '可精简').length}`,
    ...needChange.slice(0, 8).map((g) => `- **${g.label}｜${g.name}**：${g.reason}（证据：${g.evidence.join('、') || '领域词频统计'}）`),
    '',
    '## 四、复核建议',
    ROLE_HINT[role],
    ...actions.map(([k,v])=>'- '+k+' · '+v),
    '',
    '## 五、数据范围',
    '依据平台教学样本计算，招聘需求为模拟汇总量。请结合学校原始材料复核。',
  ].join('\n'), [major, course, role, topSim, weakComp, overComp, needChange, actions,summary]);

  if(importing) return <Loading text="正在读取报告参数…" />;
  if(invalid) return <div role="alert">无法还原推演方案，请返回沙盘重新生成。 <a className="lab-gain" href="/report">打开普通报告</a></div>;

  const copy = async () => {
    try{await navigator.clipboard.writeText(markdown);setCopyError(false);}catch{setCopyError(true);return;}
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <button className="lab-config-toggle" aria-expanded={open} onClick={()=>toggle(!open)}>{open?'收起配置':'调整报告与导出'}　{role} {open?'−':'+'}</button>
      <div className="lab-paper">
        {/* 配置侧栏 */}
        <div className="lab-settings" data-open={open}>
          <Card>
            <SectionHeader title="报告配置" icon={<FileText size={15} />} />
            <div className="space-y-3">
              <div><div className="label mb-1.5">目标受众</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(ROLE_HINT) as Role[]).map((r) => (
                    <button key={r} aria-pressed={role===r} onClick={() => setRole(r)} className={`rounded-lg border px-2 py-2 text-[11px] font-medium transition-all ${role === r ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-ink-200 text-ink-500 hover:border-brand-300'}`}>{r}</button>
                  ))}
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-ink-400">{ROLE_HINT[role]}</p>
              </div>
              <div><div className="label mb-1.5">目标专业</div>
                <select aria-label="目标专业" className="input !text-xs" value={major} onChange={e=>{
                  const name=e.target.value;
                  const options=majors.find(m=>m.name===name)?.courses||[];
                  setMajor(name);
                  if(!options.includes(course))setCourse(courses.find(c=>options.includes(c.name))?.name||'');
                }}>{majors.map((m) => <option key={m.id}>{m.name}</option>)}</select></div>
              <div><div className="label mb-1.5">目标课程</div>
                <select aria-label="目标课程" className="input !text-xs" value={course} onChange={(e) => setCourse(e.target.value)}>{available.map((c) => <option key={c.id}>{c.name}</option>)}</select></div>
            </div>
          </Card>
          <Card>
            <SectionHeader title="导出报告" icon={<Download size={15} />} />
            <div className="space-y-2">
              <button disabled={loading||!!fault} onClick={() => window.print()} className="btn-primary w-full !text-xs"><Printer size={14} /> 打印 / 导出 PDF</button>
              <button disabled={loading||!!fault} onClick={copy} className="btn-ghost w-full !text-xs">{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? '已复制 Markdown' : '复制 Markdown'}</button>
              <a href={`/copilot?q=${encodeURIComponent(`请生成${major}面向${role}的诊断报告，重点分析《${course}》`)}`} className="btn-soft w-full !text-xs"><Sparkles size={14} /> 交给 AI 扩写</a>
            </div>
            {copyError&&<p role="alert">未获得剪贴板权限，请选择打印或手动复制。</p>}
          </Card>
        </div>

        {/* 报告正文 */}
        <Card className="lab-document" pad={false}>
          <header>
            <small>谱合产教　 /　 教学样本诊断报告</small>
            <h2>{major}</h2>
            <p>《{course}》　·　{role}　·　{new Date().toLocaleDateString('zh-CN')}</p>
          </header>
          {fault?<div role="alert">{fault} <button onClick={()=>refresh(n=>n+1)}>重新加载</button></div>:
          loading ? <div className="p-7"><Loading text="正在汇总三维诊断结果…" /></div> : (
            <div className="space-y-7 px-7 py-6 text-[12.5px] leading-relaxed text-ink-700">
              {summary && <section className="break-inside-avoid border-b border-ink-200 pb-5" data-plan-summary>
                <h3 className="mb-3 text-sm font-semibold text-ink-900">{summary[0]}</h3>
                <div className="mb-3 flex flex-wrap justify-between gap-2 font-semibold tabular-nums text-brand-700">
                  <span>{summary[1]}</span><span>{summary[2]}</span>
                </div>
                <p>{summary[3]}</p>
                <p className="mt-2 text-xs text-ink-500">{summary[4]}</p>
              </section>}
              <section>
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">1</span>执行摘要</h3>
                <p>与{major}相似度最高的 {topSim.length} 个样本中，有 {topSim.filter(r=>r.score>=0.6).length} 个达到预警阈值。能力分析提示 {weakComp.length} 项培养不足，《{course}》有 {needChange.length} 项知识点建议复核。{ROLE_HINT[role]}</p>
              </section>

              <section>
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">2</span>宏观诊断 · 专业同质化</h3>
                <p className="mb-3 text-[11.5px] text-ink-500">J 代表课程重合，K 代表知识点重叠，G 代表图谱结构相似度。<code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11px]">S = 0.3×J + 0.4×K + 0.3×G</code>，综合分 ≥ 0.6 提示复核课程重合情况。</p>
                {topSim.length ? <table className="lab-similarity w-full text-left text-[11.5px]"><thead><tr className="border-b border-ink-200 text-[10.5px] text-ink-400"><th className="pb-2 font-medium">对比专业</th><th className="pb-2 font-medium">J</th><th className="pb-2 font-medium">K</th><th className="pb-2 font-medium">G</th><th className="pb-2 font-medium">S</th><th className="pb-2 font-medium">判定</th></tr></thead>
                  <tbody>{topSim.map((r, i) => <tr key={i} className="border-b border-ink-50"><td className="py-2">{r.a === major ? r.b : r.a}</td><td className="py-2 font-mono">{r.jaccard}</td><td className="py-2 font-mono">{r.knowledgeOverlap}</td><td className="py-2 font-mono">{r.topology}</td><td className="py-2 font-mono font-semibold text-brand-700">{r.score}</td><td className="py-2">{r.score >= 0.6 ? <Badge tone="red">高风险</Badge> : <Badge tone="green">可接受</Badge>}</td></tr>)}</tbody></table> : <Empty text="暂无对比数据" />}
              </section>

              <section>
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">3</span>中观诊断 · 培养目标偏差</h3>
                <p>依据工程教育认证 12 项毕业要求构建统一能力词表，对比校内覆盖度与产业需求强度：<strong className="text-rose-600">培养不足</strong> {weakComp.map((c) => c.name).join('、') || '无'}；<strong className="text-brand-700">过度培养</strong> {overComp.map((c) => c.name).join('、') || '无'}。</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">{weakComp.slice(0, 4).map((c) => (
                  <div key={c.id} className="rounded-xl border border-rose-100 bg-rose-50/50 p-3"><div className="text-[11.5px] font-semibold text-ink-800">{c.name} <span className="font-mono text-rose-600">+{c.gap}</span></div><p className="mt-1 text-[10.5px] leading-relaxed text-ink-600">{c.suggestion}</p></div>
                ))}</div>
              </section>

              <section>
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">4</span>微观诊断 · {course} 知识点调整</h3>
                <p className="mb-3">共 {gaps.length} 个知识点参与跨域语义对齐，其中 {needChange.length} 项需调整。</p>
                <div className="space-y-2">{needChange.slice(0, 8).map((g) => (
                  <div key={g.name} className="flex flex-wrap items-start gap-2 rounded-xl border border-ink-100 p-3">
                    <span className={`chip ${g.label === '应新增' ? 'border-rose-200 bg-rose-50 text-rose-700' : g.label === '应加强' ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>{g.label}</span>
                    <div className="min-w-0 flex-1"><div className="text-[11.5px] font-semibold text-ink-800">{g.name} <span className="font-mono text-[10px] font-normal text-ink-400">需求 {g.demand} / {g.hours} 学时</span></div>
                      <p className="mt-1 text-[10.5px] leading-relaxed text-ink-600">{g.reason}</p>
                      <p className="mt-1 text-[10px] text-brand-700">证据：{g.evidence.join('、') || '领域词频统计'}</p></div>
                  </div>
                ))}</div>
              </section>

              <section>
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-ink-900"><span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-100 text-[11px] text-brand-700">5</span>复核建议</h3>
                <div className="space-y-2">
                  {actions.map(([k, v]) => <div key={k} className="flex gap-3 rounded-xl bg-ink-50 p-3"><span className="chip h-fit border-brand-100 bg-white text-[10px] text-brand-700">{k}</span><span className="text-[11.5px] leading-relaxed text-ink-600">{v}</span></div>)}
                </div>
              </section>

              <section className="border-t border-ink-100 pt-5">
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink-800"><BookOpen size={14} className="text-brand-600" />证据溯源</h3>
                <p className="text-[11px] leading-relaxed text-ink-500">平台样本含 {demoStats.sampledMajors} 个专业、{demoStats.courseCount} 门课程和 {demoStats.jobCount} 类岗位。{demoStats.jdTotal.toLocaleString()} 为模拟需求汇总量。请结合实际培养方案及招聘公告核查。</p>
              </section>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
