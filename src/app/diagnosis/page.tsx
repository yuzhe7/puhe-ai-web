'use client';

import d from './comparison.module.css';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Layers3, GitBranch, Zap, ArrowRight, BookOpen, AlertTriangle, CheckCircle2,
  TrendingDown, TrendingUp, FileDown, Sparkles,
} from 'lucide-react';
import { Card, SectionHeader, Badge, Segmented, Loading, Empty } from '@/components/ui';
import { heatmapOption, radarOption, gapBarOption, sankeyOption } from '@/lib/charts';
import { majors, courses, skills } from '@/lib/dataset';
import { autoMatchCompare } from '@/lib/major-context';
import type { SimilarityCell, GapItem } from '@/lib/types';
import type { CompetencyRow } from '@/lib/graph';

const EChart = dynamic(() => import('@/components/EChart'), { ssr: false, loading: () => <Loading /> });

type Tab = 'macro' | 'meso' | 'micro';

export default function DiagnosisPage() {
  const [tab, setTab] = useState<Tab>('macro');
  const [simRows, setSimRows] = useState<SimilarityCell[]>([]);
  const [compRows, setCompRows] = useState<CompetencyRow[]>([]);
  const [gapRows, setGapRows] = useState<GapItem[]>([]);
  const [course, setCourse] = useState('数据结构');
  const [majorA, setMajorA] = useState('计算机科学与技术');
  const [majorB, setMajorB] = useState('软件工程');
  const [loading, setLoading] = useState(true);
  const [autoHint, setAutoHint] = useState('');

  const matchTicket=useRef(0);
  const suggestCompare=(name:string)=>{
    const ticket=++matchTicket.current;
    setMajorB(current=>current===name ? majors.find(m=>m.name!==name)!.name : current);
    void autoMatchCompare(name,(value,hint)=>{
      if(ticket!==matchTicket.current || value===name) return;
      setMajorB(value); setAutoHint(hint);
    });
  };

  // 深链接 /diagnosis?major=xxx&compare=yyy：只带专业时自动匹配同质化最高的对比专业
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('tab');
    if (q === 'meso' || q === 'micro' || q === 'macro') setTab(q);
    const courseParam = params.get('course');
    if (courseParam && courses.some((c) => c.name === courseParam)) setCourse(courseParam);
    const majorParam = params.get('major');
    const validMajor = majorParam && majors.some((m) => m.name === majorParam) ? majorParam : null;
    if (validMajor) setMajorA(validMajor);
    const compareParam = params.get('compare');
    const validCompare = compareParam && compareParam!==(validMajor??"计算机科学与技术") && majors.some((m) => m.name === compareParam) ? compareParam : null;
    if (validCompare) setMajorB(validCompare);
    if (validMajor && !validCompare) {
      suggestCompare(validMajor);
    } else if (validMajor && validCompare) {
      setAutoHint(`已按专业目录自动带入对比专业「${validCompare}」`);
    }
  }, []);

  // 手动切换专业 A 时联动重匹配对比专业；手动改专业 B 则保留用户选择
  const switchMajorA = (next: string) => {
    setMajorA(next);
    setAutoHint('');
    suggestCompare(next);
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope: 'all', kind: 'similarity' }) }).then((r) => r.json()),
      fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope: 'all', kind: 'competency' }) }).then((r) => r.json()),
    ]).then(([a, b]) => { setSimRows(a.rows || []); setCompRows(b.rows || []); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetch('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scope: 'all', kind: 'gap', course }) })
      .then((r) => r.json()).then((d) => setGapRows(d.rows || [])).catch(() => null);
  }, [course]);

  const names = useMemo(() => majors.map((m) => m.name), []);
  const [full,setFull]=useState(false);
  const visibleNames=useMemo(()=>{
    if(full)return names;
    const related=simRows.filter(r=>r.a===majorA||r.b===majorA)
      .sort((a,b)=>b.score-a.score).map(r=>r.a===majorA?r.b:r.a);
    return [...new Set([majorA,majorB,...related])].slice(0,8);
  },[full,names,majorA,majorB,simRows]);
  const heat=useMemo(()=>simRows.length?heatmapOption(simRows,visibleNames):null,[simRows,visibleNames]);
  const radar = useMemo(() => compRows.length ? radarOption(compRows) : null, [compRows]);
  const gapBar = useMemo(() => gapRows.length ? gapBarOption(gapRows.map((g) => ({ name: g.name, demand: g.demand, hours: g.hours, label: g.label }))) : null, [gapRows]);
  const sankey = useMemo(() => gapRows.length ? sankeyOption(gapRows.map((g) => ({ name: g.name, label: g.label, demand: g.demand })), skills.filter((s) => s.demand >= 88).map((s) => s.name)) : null, [gapRows]);

  const left=majors.find(m=>m.name===majorA)?.courses||[];
  const right=majors.find(m=>m.name===majorB)?.courses||[];
  const common=left.filter(c=>right.includes(c));
  const pair = useMemo(() => simRows.find((r) => (r.a === majorA && r.b === majorB) || (r.a === majorB && r.b === majorA)), [simRows, majorA, majorB]);
  const topRisk = useMemo(() => simRows.filter((r) => r.a !== r.b).sort((a, b) => b.score - a.score).slice(0, 8), [simRows]);
  const plotScroll=useRef<HTMLDivElement>(null);
  const [matrix,showMatrix]=useState(false);
  const [preview,peek]=useState('');
  const peers=useMemo(()=>{
    const ends:number[]=[];
    return simRows.filter(r=>r.a!==r.b&&(r.a===majorA||r.b===majorA))
      .sort((a,b)=>b.score-a.score).map(r=>{
        const free=ends.findIndex(x=>x-r.score>=.023);
        const lane=free<0?ends.length:free;
        ends[lane]=r.score;
        return {name:r.a===majorA?r.b:r.a,score:r.score,lane};
      });
  },[simRows,majorA]);
  const active=peers.find(r=>r.name===preview)??peers.find(r=>r.name===majorB);
  useEffect(()=>{
    const box=plotScroll.current;
    const dot=box?.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
    if(!box || !dot) return;
    const center=()=>{ box.scrollLeft=dot.offsetLeft+16-box.clientWidth/2; };
    const observer=new ResizeObserver(center);
    observer.observe(box);
    center();
    return ()=>observer.disconnect();
  },[majorB,majorA,matrix,loading,tab]);
  const compare=(name:string)=>{
    matchTicket.current++;setMajorB(name);setAutoHint('');peek('');
  };
  const selectPair=(a:string,b:string)=>{
    setMajorA(a);compare(b);
    document.getElementById('comparison')?.scrollIntoView({block:'start'});
  };
  const gapCounts = useMemo(() => ({
    应新增: gapRows.filter((g) => g.label === '应新增').length,
    应加强: gapRows.filter((g) => g.label === '应加强').length,
    可精简: gapRows.filter((g) => g.label === '可精简').length,
    保持: gapRows.filter((g) => g.label === '保持').length,
  }), [gapRows]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="study-toolbar">
        <Link href={`/majors/profile?major=${encodeURIComponent(majorA)}`}>{majorA} · 专业画像 ↗</Link>
        <Link className="study-action" href={`/diagnosis/plan?major=${encodeURIComponent(majorA)}`}>审查培养方案 →</Link>
      </div>
      <div className="study-switch">
          <Segmented value={tab} onChange={setTab} options={[
            { value: 'macro', label: '专业同质化' },
            { value: 'meso', label: '能力偏差' },
            { value: 'micro', label: '知识点缺口' },
          ]} />
      </div>

      {/* ---------------- 宏观 ---------------- */}
      {tab === 'macro' && (
        <section className={d.sheet} id="comparison">
          <div className={d.controls}>
            <label>主专业<select aria-label="主专业" value={majorA} onChange={e=>switchMajorA(e.target.value)}>
              {names.map(n=><option key={n}>{n}</option>)}
            </select></label>
            <button aria-label="交换专业" onClick={()=>selectPair(majorB,majorA)}>⇄</button>
            <label>对比专业<select aria-label="对比专业" value={majorB} onChange={e=>compare(e.target.value)}>
              {names.filter(n=>n!==majorA).map(n=><option key={n}>{n}</option>)}
            </select></label>
          </div>
          {autoHint&&<p className={d.hint}>{autoHint}</p>}
          {loading?<Loading/>:!pair?<Empty text="暂无该组合的样本数据"/>:
          <div className={d.spread}>
            <div className={d.readout} aria-live="polite">
              <h2>综合相似度</h2>
              <strong>{pair.score.toFixed(3)}</strong>
              <p>{pair.score>=.6?'达到复核线，建议对照课程大纲':'未达到样本复核线'}</p>
              {([['课程 Jaccard 相似度',30,pair.jaccard],['知识点重叠率',40,pair.knowledgeOverlap],['图拓扑余弦相似度',30,pair.topology]] as const).map(([name,w,value])=>
                <div key={name}><span>{name}</span><small>权重 {w}%</small><b>{value.toFixed(3)}</b></div>)}
            </div>
            <div className={d.chart}>
              <header><h2>{matrix?'专业相似度矩阵':'相似度分布'}</h2>
                <button onClick={()=>showMatrix(!matrix)}>{matrix?'返回分布图':'查看矩阵'} ↗</button>
              </header>
              {matrix?<div className="study-matrix">
              <div className="study-toolbar mb-3">
                <span>样本范围</span>
                <button className="text-xs font-semibold" aria-pressed={full} onClick={()=>setFull(!full)}>{full?'返回相近专业':'查看全部 '+names.length+' 个专业'}</button>
              </div>
              <p className="mb-3 text-xs leading-6 text-ink-500">{full?'可在图内横向滚动查看全部样本。':'显示所选专业与相近样本。'}课程重合占 30%，知识点重叠占 40%，图谱结构占 30%。</p>
              <div className="overflow-auto" style={{maxHeight:full?620:460}}>
                <div style={{minWidth:full?1180:430}}>
                  {loading ? <Loading /> : heat ? <EChart option={heat} height={full?1150:406} /> : <Empty text="暂无数据" />}
                </div>
              </div>
              </div>:<>
                <p>与{majorA}对照的 {peers.length} 个专业中，{peers.filter(r=>r.score>=.6).length} 个达到复核线。</p>
                <div className={d.scroll} ref={plotScroll}>
                  <div className={d.plot} style={{height:Math.max(164,Math.max(0,...peers.map(r=>r.lane))*12+50)}}>
                    {[0,20,40,60,80,100].map(t=><span key={t} style={{left:t+'%'}}><small>{(t/100).toFixed(1)}</small>{t===60&&<em>复核线</em>}</span>)}
                    {active && <div className={d.flag} style={{left:`clamp(84px, ${active.score*100}%, 100% - 84px)`}}>{active.name}　{active.score.toFixed(3)}</div>}
                    {peers.map(r=><button key={r.name} aria-label={r.name+' '+r.score} aria-pressed={majorB===r.name}
                      style={{left:r.score*100+'%',bottom:r.lane*12+4}} onClick={()=>compare(r.name)}
                      onMouseEnter={()=>peek(r.name)} onMouseLeave={()=>peek('')} onFocus={()=>peek(r.name)} onBlur={()=>peek('')}/>)}
                  </div>
                </div>
                <div className={d.legend}><b>{active?.name}　{active?.score.toFixed(3)}</b><span>点选圆点切换对比专业</span></div>
              </>}
            </div>
          </div>}
          <div className={d.courses}>
            <header><h2>课程差异</h2><span>按课程名称对照，内容需结合大纲核实</span></header>
            <div>{([[majorA,left],[majorB,right],['同名课程',common]] as const).map(([name,list],i)=>{
              const items=i===2?list:list.filter(n=>!common.includes(n));
              return <details key={name+i} open={i!==2}><summary>{name}{i!==2?' · 独有':''}　{items.length} 门</summary>
                <p>{items.join('、')||'无'}</p></details>;
            })}</div>
          </div>
          <div className={d.ranking}>
            <header><h2>相似度最高的 8 组样本</h2><span>点击专业名称载入对比</span></header>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead><tr className="border-b border-ink-100 text-[11px] text-ink-400">
                    <th className="pb-2 font-medium">专业 A</th><th className="pb-2 font-medium">专业 B</th>
                    <th className="pb-2 font-medium">Jaccard</th><th className="pb-2 font-medium">知识点重叠</th>
                    <th className="pb-2 font-medium">拓扑相似</th><th className="pb-2 font-medium">综合评分</th><th className="pb-2 font-medium">判定</th>
                  </tr></thead>
                  <tbody>{topRisk.map((r, i) => (
                    <tr key={i} className="border-b border-ink-50 last:border-0">
                      <td className="py-2 text-ink-700"><button className={d.pick} onClick={()=>selectPair(r.a,r.b)} aria-label={`对比${r.a}与${r.b}`}>{r.a} ↗</button></td><td className="py-2 text-ink-700">{r.b}</td>
                      <td className="py-2 font-mono text-ink-500">{r.jaccard}</td><td className="py-2 font-mono text-ink-500">{r.knowledgeOverlap}</td>
                      <td className="py-2 font-mono text-ink-500">{r.topology}</td>
                      <td className="py-2"><span className="font-mono font-semibold text-brand-700">{r.score}</span></td>
                      <td className="py-2"><Badge tone={r.score >= 0.6 ? 'red' : r.score >= 0.45 ? 'amber' : 'green'}>{r.score >= 0.6 ? '高风险' : r.score >= 0.45 ? '需关注' : '差异化良好'}</Badge></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
          </div>
        </section>
      )}

      {/* ---------------- 中观 ---------------- */}
      {tab === 'meso' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <div className="space-y-4">
            <Card>
              <SectionHeader title="培养目标 — 岗位能力偏差雷达" sub="依据工程教育认证 12 项毕业要求构建统一能力词表，蓝校内 / 橙产业" icon={<GitBranch size={16} />} />
              {loading ? <Loading /> : radar ? <EChart option={radar} height={380} /> : <Empty text="暂无数据" />}
            </Card>
            <Card>
              <SectionHeader title="四态偏差判定规则" icon={<Layers3 size={15} />} />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { t: '培养不足', d: '产业 − 校内 ≥ 20', c: 'border-rose-100 bg-rose-50/60' },
                  { t: '部分匹配', d: '偏差 10 ~ 20', c: 'border-amber-100 bg-amber-50/60' },
                  { t: '高度匹配', d: '|偏差| ≤ 10', c: 'border-emerald-100 bg-emerald-50/60' },
                  { t: '过度培养', d: '校内 − 产业 ≥ 20', c: 'border-brand-100 bg-brand-50/60' },
                ].map((x) => (
                  <div key={x.t} className={`rounded-xl border p-3 ${x.c}`}>
                    <div className="text-[12px] font-semibold text-ink-800">{x.t}</div>
                    <div className="mt-1 font-mono text-[10.5px] text-ink-500">{x.d}</div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
          <Card>
            <SectionHeader title="12 项毕业要求偏差清单" sub="偏差 = 产业岗位需求强度 − 高校培养目标覆盖度" extra={<Badge tone="orange">中观层</Badge>} />
            <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
              {compRows.map((r) => (
                <div key={r.id} className="rounded-xl border border-ink-100 p-3 transition-colors hover:border-brand-200 hover:bg-brand-50/30">
                  <div className="flex items-center gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-ink-100 font-mono text-[11px] font-semibold text-ink-600">{r.code}</span>
                    <span className="text-[12.5px] font-semibold text-ink-800">{r.name}</span>
                    <span className={`ml-auto chip ${r.state === '培养不足' ? 'border-rose-200 bg-rose-50 text-rose-700' : r.state === '过度培养' ? 'border-brand-200 bg-brand-50 text-brand-700' : r.state === '高度匹配' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{r.state}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-[10.5px] text-ink-500">
                    <span className="w-20 shrink-0">校内 {r.schoolWeight}</span>
                    <div className="relative h-1.5 flex-1 rounded-full bg-ink-100">
                      <div className="absolute h-full rounded-full bg-brand-400" style={{ width: `${r.schoolWeight}%` }} />
                      <div className="absolute top-[-2px] h-[10px] w-[2px] bg-orange-500" style={{ left: `${r.industryWeight}%` }} />
                    </div>
                    <span className="w-24 shrink-0 text-right">产业 {r.industryWeight} · 偏差 {r.gap > 0 ? '+' : ''}{r.gap}</span>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-500">{r.suggestion}</p>
                  <p className="mt-1 text-[10px] text-ink-400">证据：{r.evidence}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* ---------------- 微观 ---------------- */}
      {tab === 'micro' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { l: '应新增', v: gapCounts.应新增, c: 'text-rose-600', bg: 'bg-rose-50 border-rose-100', icon: TrendingUp, d: '课程体系完全缺失的高需求技能' },
              { l: '应加强', v: gapCounts.应加强, c: 'text-orange-600', bg: 'bg-orange-50 border-orange-100', icon: Zap, d: '高需求但课时/深度不足的知识点' },
              { l: '可精简', v: gapCounts.可精简, c: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-100', icon: TrendingDown, d: '低频或衰退技能，建议压缩学时' },
              { l: '保持', v: gapCounts.保持, c: 'text-ink-600', bg: 'bg-ink-50 border-ink-100', icon: CheckCircle2, d: '供需基本平衡，维持现有安排' },
            ].map((x) => {
              const Icon = x.icon;
              return <div key={x.l} className={`card border p-4 ${x.bg}`}><div className="flex items-center justify-between"><span className="text-[12px] font-semibold">{x.l}</span><Icon size={16} className={x.c} /></div><div className={`mt-1 text-[28px] font-bold leading-none ${x.c}`}>{x.v}</div><p className="mt-1.5 text-[10.5px] opacity-70">{x.d}</p></div>;
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[12px] text-ink-500">选择课程：</span>
            <select className="input !w-auto min-w-[220px] !py-2 !text-xs" value={course} onChange={(e) => setCourse(e.target.value)}>
              {courses.map((c) => <option key={c.id} value={c.name}>{c.name}（{c.hours} 学时）</option>)}
            </select>
            <Badge tone="blue">{course} · {gapRows.length} 个知识点参与对齐</Badge>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <SectionHeader title="知识点产业需求 vs 教学覆盖" sub="柱高为产业需求强度，浅蓝为当前教学覆盖折算；颜色标识改革指令" icon={<Zap size={16} />} />
              {gapBar ? <EChart option={gapBar} height={330} /> : <Loading />}
            </Card>
            <Card>
              <SectionHeader title="知识点 → 改革指令 → 产业技能 流向" sub="桑基图呈现跨域语义对齐后的三级映射关系" icon={<GitBranch size={16} />} />
              {sankey ? <EChart option={sankey} height={330} /> : <Loading />}
            </Card>
          </div>

          <Card>
            <SectionHeader title={`${course} · 课程改革指令清单`} sub="每条建议均带匹配证据，可直接用于课程大纲修订" icon={<BookOpen size={16} />} extra={<Badge tone="green">可追溯</Badge>} />
            <div className="grid gap-2.5 md:grid-cols-2">
              {gapRows.map((g) => (
                <div key={g.name} className="rounded-xl border border-ink-100 p-3.5">
                  <div className="flex items-center gap-2">
                    <span className={`chip ${g.label === '应新增' ? 'border-rose-200 bg-rose-50 text-rose-700' : g.label === '应加强' ? 'border-orange-200 bg-orange-50 text-orange-700' : g.label === '可精简' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-ink-200 bg-ink-50 text-ink-500'}`}>{g.label}</span>
                    <span className="text-[12.5px] font-semibold text-ink-800">{g.name}</span>
                    <span className="ml-auto font-mono text-[10.5px] text-ink-400">需求 {g.demand} · {g.hours} 学时</span>
                  </div>
                  <p className="mt-2 text-[11.5px] leading-relaxed text-ink-600">{g.reason}</p>
                  <p className="mt-1.5 text-[10.5px] text-brand-700">证据：{g.evidence.join('、') || '领域词频统计'}</p>
                </div>
              ))}
            </div>
          </Card>

          <div className="card flex flex-wrap items-center justify-between gap-3 border-brand-100 bg-gradient-to-r from-brand-50 to-white p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles size={17} className="mt-0.5 text-brand-600" />
              <div><div className="text-[13px] font-semibold text-ink-900">让 AI 把诊断结论写成完整报告</div>
                <p className="mt-0.5 text-[11px] text-ink-500">Copilot 会调用 RAG 检索 + 三维工具链，生成带证据溯源的诊断报告</p></div>
            </div>
            <div className="flex gap-2">
              <a href={`/copilot?q=${encodeURIComponent(`请生成${course}课程改革诊断报告`)}`} className="btn-primary !py-2 !text-xs">交给 AI Copilot <ArrowRight size={13} /></a>
              <a href="/report" className="btn-ghost !py-2 !text-xs"><FileDown size={13} /> 报告中心</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
