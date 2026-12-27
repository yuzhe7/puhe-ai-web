'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Route, GraduationCap, BriefcaseBusiness, Download, Sparkles, Clock3,
  Check, X, Search, ArrowRight, BookOpen, Loader2, Info, Map,
} from 'lucide-react';
import { Card, SectionHeader, Badge, Loading, MarkdownLite, ProgressBar } from '@/components/ui';
import { pathGraphOption } from '@/lib/charts';
import { autoMatchJob } from '@/lib/major-context';
import type { PathResult } from '@/lib/pathway';

const EChart = dynamic(() => import('@/components/EChart'), { ssr: false, loading: () => <Loading /> });

interface Catalog {
  jobs: { title: string; industry: string; count: number; skills: string[] }[];
  majors: string[];
  knowledgePoints: { name: string; hours: number; demand: number; course: string }[];
}

const PRESETS: { label: string; pick: (list: Catalog['knowledgePoints']) => string[] }[] = [
  { label: '零基础', pick: () => [] },
  { label: '已修基础课', pick: (l) => l.filter((k) => k.demand < 70).slice(0, 10).map((k) => k.name) },
  { label: '已修核心课', pick: (l) => l.filter((k) => k.demand >= 60).slice(0, 16).map((k) => k.name) },
];

export default function PathPage() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [job, setJob] = useState('AI应用开发工程师');
  const [major, setMajor] = useState('计算机科学与技术');
  const [known, setKnown] = useState<string[]>([]);
  const [result, setResult] = useState<PathResult | null>(null);
  const serial=useRef(0);
  const selection=useRef(0);
  const [catalogFailure,setCatalogFailure]=useState(false);
  const [failure,fail]=useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [activeSkill, setActiveSkill] = useState<string | null>(null);
  const [autoHint, setAutoHint] = useState('');

  // 深链接 /path?job=xxx&major=xxx：只带专业时自动匹配契合度最高的目标岗位
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const j = p.get('job'), m = p.get('major');
    if (j) setJob(j);
    if (m) setMajor(m);
    const initial=++selection.current;
    if (m && !j) void autoMatchJob(m, (value, hint) => { if(initial!==selection.current)return; setJob(value); setAutoHint(hint); });
    if (m && j) setAutoHint(`已按专业目录自动带入目标岗位「${j}」`);
  }, []);

  // 手动切换专业时联动重匹配目标岗位并清空已掌握知识点；手动改岗位则保留用户选择
  const switchMajor = (next: string) => {
    setMajor(next);setFilter('');setActiveSkill(null);
    setKnown([]);
    setAutoHint('');
    const ticket=++selection.current;
    void autoMatchJob(next, (value, hint) => { if(ticket!==selection.current)return; setJob(value); setAutoHint(hint); });
  };

  useEffect(() => {
    let live=true;setCatalog(null);setCatalogFailure(false);
    fetch(`/api/path?major=${encodeURIComponent(major)}`).then((r) => r.json()).then((d: Catalog) => {if(live){if(!Array.isArray(d.jobs)||!Array.isArray(d.majors)||!Array.isArray(d.knowledgePoints))throw Error();setCatalog(d);}}).catch(() => {if(live)setCatalogFailure(true);});
    return ()=>{live=false;};
  }, [major]);

  const plan = useCallback(async (j: string, m: string, k: string[]) => {
    const request=++serial.current;
    setBusy(true);setResult(null);fail('');
    try {
      const res = await fetch('/api/path', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job: j, major: m, known: k }),
      });
      const next=await res.json();
      if(!res.ok||!next.graph)throw Error(next.error||'规划失败，请重试');
      if(serial.current===request)setResult(next);
    } catch(e) {
      if(serial.current===request){setResult(null);fail(e instanceof Error?e.message:'规划失败，请重试');}
    } finally { if(serial.current===request)setBusy(false); }
  }, []);

  useEffect(() => { void plan(job, major, known); }, [job, major, known, plan]);

  const graph = useMemo(() => result ? pathGraphOption(result.graph) : null, [result]);
  const filteredKps = useMemo(() => (catalog?.knowledgePoints || []).filter((k) => !filter || k.name.includes(filter) || k.course.includes(filter)), [catalog, filter]);
  const jobMeta = catalog?.jobs.find((j) => j.title === job);

  const exportMd = () => {
    if (!result) return;
    const lines = [
      `# ${result.job} · 岗位能力补强学习计划`, '',
      `- 专业：${result.major}`, `- 加权能力就绪度：${result.readiness}%`, `- 预计补强学时：${result.estimatedHours}h`, '',
      `## 技能路径`, ...result.skillPaths.map((s) => `- **${s.skill}**（需求 ${s.demand}｜就绪 ${s.readiness}%）：${s.path.join(' → ') || '需新建产业模块'}｜${s.action}`), '',
      `## 分学期计划`, ...result.semesters.flatMap((s) => [`### ${s.name} · ${s.focus}（${s.hours}h）`, ...s.items.map((i) => `- ${i.type}：${i.name}（${i.course}，${i.hours}h）— ${i.note}`)]), '',
      `## 说明`, ...result.advice.map((a) => `- ${a.replace(/\*/g, '')}`), '',
      `> 由谱合产教 AI Native 平台生成，路径基于知识点共现图 + 跨域语义对齐的多源 Dijkstra 最短路径。`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `puhe-path-${result.job}.md`; a.click();
    URL.revokeObjectURL(url);
  };

  const first=result?.semesters.find(s=>s.items.length)?.items[0];
  return (
    <div className="study-path mx-auto max-w-[1400px] space-y-5">
      <div>
        <div className="lab-head">
          <div><h2>岗位学习计划</h2>
            <p>勾选已掌握的知识点，按样本岗位的技能要求重新安排学习顺序。</p>
          </div>
          <div className="flex gap-2">
            <button onClick={exportMd} disabled={!result||busy} className="btn-ghost !text-xs"><Download size={14} /> 导出学习计划</button>
            <button onClick={() => void plan(job, major, known)} disabled={busy} className="btn-primary !text-xs">
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} 重新规划
            </button>
          </div>
        </div>
        <div className="lab-controls mt-5 flex flex-wrap items-center gap-3 border-t border-ink-200/70 pt-4">
          <label className="flex items-center gap-2 text-[11.5px] text-ink-500">目标岗位
            <select aria-label="目标岗位" value={job} onChange={(e) => { selection.current++;setJob(e.target.value);setActiveSkill(null); setAutoHint(''); }} className="input !w-auto !py-1.5 !text-xs">
              {catalog?.jobs.map((j) => <option key={j.title} value={j.title}>{j.title}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-[11.5px] text-ink-500">所在专业
            <select value={major} aria-label="所在专业" onChange={(e) => switchMajor(e.target.value)} className="input !w-auto !py-1.5 !text-xs">
              {catalog?.majors.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          {jobMeta && <span className="chip border-ink-200 bg-surface-2 text-[10px] text-ink-500"><BriefcaseBusiness size={11} /> 模拟需求 {jobMeta.count.toLocaleString()} · {jobMeta.skills.length} 项核心技能</span>}
          <span className="chip border-brand-200 bg-brand-50 text-[10px] text-brand-700"><GraduationCap size={11} /> 已选 {known.length} 个知识点</span>
          {autoHint && <div className="w-full text-[10.5px] text-brand-700"><Sparkles size={11} className="mr-1 inline" />{autoHint} · 已自动重新规划学习路径</div>}
        </div>
      </div>

      {catalogFailure&&<p role="alert">专业清单读取失败，请刷新页面。</p>}
      {failure&&<p role="alert">{failure}</p>}
      <section className="path-next" aria-live="polite" aria-busy={busy}>
        <div><small>建议先学</small>
          <h3>{busy?'正在规划…':first?.name||(result?'暂无待排任务':'暂无结果')}</h3>
          {first&&!busy&&<p>{first.course} · {first.hours} 学时　{first.note}</p>}
        </div>
        <dl>
          <div><dt>样本就绪度</dt><dd>{result?result.readiness+'%':'—'}</dd></div>
          <div><dt>预计学时</dt><dd>{result?.estimatedHours??'—'}</dd></div>
          <div><dt>学期</dt><dd>{result?.semesters.length??'—'}</dd></div>
          <div><dt>待补技能</dt><dd>{result?.skillPaths.filter(x=>x.readiness<70).length??'—'}</dd></div>
        </dl>
      </section>
      <nav className="path-jumps"><a href="#known">已掌握知识</a><a href="#schedule">学期安排</a><a href="#skills">技能路径</a></nav>
      <div className="grid gap-5 lg:grid-cols-12">
        {/* 已掌握知识点 */}
        <div id="known" className="space-y-5 lg:col-span-4">
          <Card className="animate-fade-up">
            <SectionHeader title="我已掌握的知识点" sub="勾选后即时重算最短补强路径" icon={<Check size={16} />}
              extra={<button onClick={() => setKnown([])} className="chip border-ink-200 bg-surface-2 text-[10px] text-ink-500 hover:text-rose-600"><X size={10} /> 清空</button>} />
            <div className="mb-3 flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button key={p.label} onClick={() => setKnown(p.pick(catalog?.knowledgePoints || []))}
                  className="chip border-ink-200 bg-surface-2 text-[10px] text-ink-500 hover:border-brand-300 hover:text-brand-700">{p.label}</button>
              ))}
            </div>
            <div className="relative mb-3">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="搜索知识点 / 课程…" className="input !py-2 !pl-8 !text-xs" />
            </div>
            <div className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
              {filteredKps.map((k) => {
                const on = known.includes(k.name);
                return (
                  <button key={k.name} aria-pressed={on} onClick={() => setKnown((prev) => on ? prev.filter((x) => x !== k.name) : [...prev, k.name])}
                    className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${on ? 'border-emerald-300 bg-emerald-50/70' : 'border-ink-200/70 bg-surface-2/50 hover:border-brand-300'}`}>
                    <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${on ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-ink-300'}`}>{on && <Check size={10} />}</span>
                    <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-700">{k.name}</span>
                    <span className="mono-num shrink-0 text-[9.5px] text-ink-400">{k.demand}</span>
                  </button>
                );
              })}
              {!filteredKps.length && <div className="py-6 text-center text-[11px] text-ink-400">没有匹配的知识点</div>}
            </div>
          </Card>
          <div id="schedule" />
          <Card>
            <SectionHeader title="分学期学习计划" sub="按课程类别安排，重复任务只计一次，每学期预算 96 学时" icon={<GraduationCap size={16} />} />
            <div className="grid gap-3 grid-cols-1">
              {result?.semesters.map((s, i) => (
                <div key={s.name} className="term-row relative">
                  <div className="mono-num absolute right-3 top-2 text-[26px] font-bold text-ink-100">0{i + 1}</div>
                  <div className="text-[12.5px] font-semibold text-ink-900">{s.name}</div>
                  <div className="mt-0.5 text-[10.5px] text-brand-700">{s.focus}</div>
                  <div className="mono-num mt-2 text-[10px] text-ink-400">{s.items.length} 项 · {s.hours}h</div>
                  <div className="mt-2 space-y-1.5">
                    {s.items.map((it, k) => (
                      <div key={`${it.name}-${k}`} className="flex items-start gap-1.5 rounded-lg bg-surface px-2 py-1.5 text-[10px] leading-snug text-ink-600">
                        <span className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${it.type === '产业模块' ? 'bg-orange-500' : 'bg-brand-500'}`} />
                        <span className="min-w-0 flex-1"><b className="font-medium text-ink-800">{it.name}</b><br /><span className="text-ink-400">{it.course} · {it.hours}h</span></span>
                      </div>
                    ))}
                    {!s.items.length && <div className="rounded-lg bg-surface px-2 py-3 text-center text-[10px] text-ink-400">能力已达标 · 参与企业级项目巩固</div>}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* 规划结果 */}
        <div id="skills" className="space-y-5 lg:col-span-8">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <SectionHeader title="补强路径图" sub="绿：已掌握｜蓝：待补强｜橙：目标技能" icon={<Map size={16} />} extra={<Badge tone="blue">{result?.graph.nodes.length ?? 0} 节点</Badge>} />
              {graph ? <EChart option={graph} height={300} /> : <Loading />}
            </Card>
            <Card>
              <SectionHeader title="规划依据" sub="数值由图算法产出，可逐项复算" icon={<Sparkles size={16} />} />
              {result ? <MarkdownLite text={result.advice.map((a, i) => `${i + 1}. ${a}`).join('\n')} /> : <Loading />}
              <div className="mt-4 space-y-2">
                {result?.evidence.map((e) => (
                  <div key={e.label} className="flex gap-2 rounded-lg border border-ink-200/70 bg-surface-2/60 p-2.5">
                    <span className="chip h-fit shrink-0 border-brand-100 bg-brand-50 text-[9px] text-brand-700">{e.label}</span>
                    <span className="text-[10.5px] leading-relaxed text-ink-600">{e.text}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card>
            <SectionHeader title="按技能查看补强路径" sub="点击任一技能查看路径细节" icon={<Route size={16} />}
              extra={<Badge tone="gray">{result?.skillPaths.length ?? 0} 项技能</Badge>} />
            <div className="space-y-2">
              {result?.skillPaths.map((s) => {
                const expanded = activeSkill === s.skill;
                return (
                  <button key={s.skill} aria-expanded={expanded} onClick={() => setActiveSkill(expanded ? null : s.skill)}
                    className="w-full rounded-xl border border-ink-200/70 bg-surface-2/50 p-3 text-left transition-colors hover:border-brand-300">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[12px] font-medium text-ink-800">{s.skill}</span>
                      <span className={`chip border-ink-200 bg-surface px-1.5 py-0.5 text-[9px] ${s.trend === 'up' ? 'text-orange-700' : 'text-ink-400'}`}>需求 {s.demand} · {s.trend === 'up' ? '↑ 上升' : '→ 平稳'}</span>
                      <span className="chip border-ink-200 bg-surface px-1.5 py-0.5 text-[9px] text-ink-400">置信 {s.confidence}%</span>
                      <span className="mono-num ml-auto text-[11px] text-ink-500">就绪 <b className={s.readiness >= 70 ? 'text-emerald-600' : s.readiness >= 40 ? 'text-amber-600' : 'text-rose-600'}>{s.readiness}%</b></span>
                    </div>
                    <div className="mt-2"><ProgressBar value={s.readiness} tone={s.readiness >= 70 ? 'green' : s.readiness >= 40 ? 'orange' : 'red'} /></div>
                    {expanded && (
                      <div className="mt-3 animate-fade-up rounded-lg border border-brand-100 bg-brand-50/50 p-3">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                          {s.path.length ? s.path.map((p, i) => (
                            <span key={`${p}-${i}`} className="flex items-center gap-1.5">
                              {i > 0 && <ArrowRight size={11} className="text-brand-500" />}
                              <span className="rounded-md bg-surface px-1.5 py-1 text-ink-700">{p}</span>
                            </span>
                          )) : <span className="text-ink-500">未找到可用的补强路径，建议通过实训核查技能。</span>}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-ink-500">
                          <span className="flex items-center gap-1"><BookOpen size={11} /> {s.courses.join(' / ') || '企业实训'}</span>
                          <span className="flex items-center gap-1"><Clock3 size={11} /> {s.hours}h</span>
                          <span className="flex items-center gap-1"><Info size={11} /> {s.action}</span>
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
