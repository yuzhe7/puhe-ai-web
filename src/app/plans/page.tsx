'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BookOpenCheck, Upload, Check, Trash2, Eye, Sparkles, FileSpreadsheet, ArrowRight, ShieldCheck, RotateCcw } from 'lucide-react';
import { Card, SectionHeader, Badge, StatCard, Loading, Empty } from '@/components/ui';
import type { SchoolPlan, SchoolPlanCourse } from '@/lib/school-plans';

interface SchoolExcerpt { name: string; code: string; coursesText: string; url: string }
interface BootRes { plans: SchoolPlan[]; schoolExcerptMajors: SchoolExcerpt[] }

const SAMPLE_TEXT = `课程代码 课程名称 学分 总学时 开课学期
B01001 高等数学 4 64 1
B01002 程序设计基础 3 48 1
B02003 线性代数 3 48 2
B02004 数据结构 3.5 56 3
B02005 数字电子技术 3 48 3
B03006 数据库原理 3 48 4
B03007 计算机网络 3 48 4
B03008 软件工程 2.5 40 4
B04009 机器学习导论 2.5 40 5
B04010 Java程序设计 2 32 5
B04011 软件测试技术 2 32 6
B05012 云计算架构 2 32 5
B05013 专业综合实训 2 32 6
B06014 毕业设计 8 128 8`;

export default function SchoolPlansPage() {
  const [plans, setPlans] = useState<SchoolPlan[]>([]);
  const [schoolExcerpts, setSchoolExcerpts] = useState<SchoolExcerpt[]>([]);
  const [majorOptions, setMajorOptions] = useState<{ code: string; name: string }[]>([]);
  const [majorKey, setMajorKey] = useState('080902');
  const [title, setTitle] = useState('');
  const [text, setText] = useState(SAMPLE_TEXT);
  const [source, setSource] = useState('文本粘贴');
  const [preview, setPreview] = useState<SchoolPlanCourse[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [expandId, setExpandId] = useState<string | null>(null);
  const [q, setQ] = useState('');

  const loadPlans = useCallback(async () => {
    const r = await fetch('/api/school-plans', { cache: 'no-store' });
    const d = await r.json() as BootRes;
    setPlans(d.plans || []);
    setSchoolExcerpts(d.schoolExcerptMajors || []);
  }, []);

  useEffect(() => {
    void loadPlans();
    fetch('/api/employability?kind=boot').then((r) => r.json()).then((d) => {
      if (Array.isArray(d.catalogMajors)) setMajorOptions(d.catalogMajors);
    }).catch(() => null);
  }, [loadPlans]);

  // OCR 页一键带入：从 sessionStorage 读取 OCR 解析文本
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('from') === 'ocr') {
      const t = sessionStorage.getItem('puhe-ocr-text');
      if (t && t.trim().length > 10) {
        setText(t); setSource('OCR识别'); setNotice('已载入 OCR 解析文本，正在自动识别课程…');
        void previewText(t);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previewText = async (txt: string) => {
    setBusy(true);
    try {
      const r = await fetch('/api/school-plans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'preview', text: txt }),
      });
      const d = await r.json();
      if (Array.isArray(d.courses)) setPreview(d.courses);
    } finally { setBusy(false); }
  };

  const loadSchoolExcerpt = (code: string) => {
    const ex = schoolExcerpts.find((e) => e.code === code || e.name === code);
    if (!ex) return;
    setMajorKey(ex.code);
    const clean = ex.coursesText.replace(/等(课程)?$/, '').replace(/[、，,；;]/g, '\n');
    setText(clean);
    setSource('本校公开课程摘录');
    setTitle(`${ex.name}课程方案（基于官网公开摘录）`);
    setNotice(`已载入「${ex.name}」招生网公开课程摘录（仅主要课程，非完整培养方案），请核对后保存。`);
    void previewText(clean);
  };

  const save = async (activate: boolean) => {
    if (!preview || !preview.length) { setNotice('请先解析课程预览'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/school-plans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ majorKey, title: title || undefined, courses: preview, source, activate }),
      });
      const d = await r.json();
      if (!r.ok) { setNotice(d.error || '保存失败'); return; }
      setNotice(activate ? `已保存并启用「${d.plan.title}」。该专业的技能缺口、处方单与报告已自动切换为这份校本课表。` : '已保存为草稿方案（未启用）。');
      await loadPlans();
    } finally { setBusy(false); }
  };

  const act = async (id: string, action: 'activate' | 'deactivate' | 'delete') => {
    await fetch('/api/school-plans', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    await loadPlans();
  };

  const editRow = (idx: number, field: keyof SchoolPlanCourse, val: string | number | boolean) => {
    setPreview((p) => p ? p.map((c, i) => i === idx ? { ...c, [field]: val } : c) : p);
  };

  const activePlans = useMemo(() => plans.filter((p) => p.active), [plans]);
  const schoolOptions = schoolExcerpts.length ? schoolExcerpts : [];
  const filteredMajors = useMemo(() => majorOptions.filter((m) => !q || m.name.includes(q) || m.code.includes(q)).slice(0, 120), [majorOptions, q]);
  const currentMajorName = majorOptions.find((m) => m.code === majorKey)?.name || schoolExcerpts.find((s) => s.code === majorKey)?.name || '计算机科学与技术';

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="tech-panel glow-border rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="green"><BookOpenCheck size={11} /> 校本培养方案库</Badge>
              <Badge tone="blue">替代「目录推算」</Badge>
              <Badge tone="orange">自动同步 RAG 与处方单</Badge>
            </div>
            <h2 className="mt-3 text-[21px] font-bold tracking-tight text-ink-900 sm:text-[25px]">把学校真实的培养方案放进来，而不是只看推算课表</h2>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-500">
              支持粘贴培养方案课程表文本、上传课程清单文件、读取 OCR 识别结果，或直接以学校官网 37 个专业的公开课程摘录为起点。
              解析后可逐门修改学分、学时和开课学期；设为「启用」后，<strong>技能缺口、处方单（含改前改后匹配率与 8 学期路线图）、报告中心</strong>全部优先采用这份课表。
            </p>
          </div>
          <Link href={`/employability/prescription?major=${encodeURIComponent(majorKey)}`} className="btn-primary !text-xs">
            查看当前专业处方单 <ArrowRight size={14} />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <StatCard label="已保存校本方案" value={plans.length} unit="份" tone="brand" icon={<FileSpreadsheet size={24} />} />
          <StatCard label="当前生效专业数" value={new Set(activePlans.map((p) => p.majorCode)).size} unit="个" tone="green" icon={<ShieldCheck size={24} />} hint="已覆盖目录推算/公开摘录" />
          <StatCard label="支持的本校专业" value={37} unit="个公开专业" tone="orange" icon={<BookOpenCheck size={24} />} hint="可一键载入官网课程摘录" />
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-2.5 text-xs text-brand-800">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="text-brand-500 hover:text-brand-800">✕</button>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-12">
        {/* 左侧：导入与解析 */}
        <Card className="xl:col-span-7">
          <SectionHeader title="1. 导入培养方案文本并解析" sub="支持表格行（课程名 学分 学时 学期）、顿号分隔清单、OCR 原文" icon={<Upload size={15} />}
            extra={<label className="btn-ghost cursor-pointer !px-2.5 !py-1 !text-[11px]">上传 .txt / .csv 文件
              <input type="file" accept=".txt,.csv,.md,.text" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                f.text().then((t) => { setText(t); setSource(`文件导入:${f.name.slice(0, 20)}`); void previewText(t); });
                e.target.value = '';
              }} />
            </label>} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="label mb-1.5">所属专业</div>
              <div className="mb-1.5 flex items-center gap-2">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索 883 专业名称或代码" className="input !py-1 !text-[11px]" />
              </div>
              <select value={majorKey} onChange={(e) => setMajorKey(e.target.value)} className="input !text-xs">
                {schoolOptions.length > 0 && (
                  <optgroup label="河北水利电力学院公开专业（37）">
                    {schoolOptions.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
                  </optgroup>
                )}
                <optgroup label={q ? `搜索结果（最多显示120条）` : '教育部全目录专业'}>
                  {filteredMajors.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
                </optgroup>
              </select>
            </div>
            <div>
              <div className="label mb-1.5">方案标题</div>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`${currentMajorName}校本培养方案`} className="input !text-xs" />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button onClick={() => setText(SAMPLE_TEXT)} className="btn-soft !px-2 !py-1 !text-[10px]"><RotateCcw size={10} /> 填入示例课表</button>
                <select onChange={(e) => e.target.value && loadSchoolExcerpt(e.target.value)} value="" className="input !w-auto !px-2 !py-1 !text-[10px]">
                  <option value="">快捷载入本校公开摘录…</option>
                  {schoolExcerpts.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} className="input mt-3 w-full font-mono !text-[11px] leading-relaxed" placeholder="粘贴培养方案中的课程设置表或核心课程列表…" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={() => previewText(text)} disabled={busy} className="btn-primary !text-xs"><Sparkles size={14} /> 解析课程清单</button>
            {preview && (
              <>
                <button onClick={() => save(true)} disabled={busy} className="btn-primary !bg-emerald-600 !text-xs"><Check size={14} /> 保存并启用为校本方案</button>
                <button onClick={() => save(false)} disabled={busy} className="btn-ghost !text-xs">仅保存不启用</button>
              </>
            )}
            {busy && <Loading text="正在解析…" />}
          </div>

          {preview && (
            <div className="mt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between text-[11px] text-ink-500">
                <span>解析出 <strong className="text-ink-900">{preview.length}</strong> 门课程，可直接在表格里修改学分 / 学时 / 学期（带「估算」标记的表示原文未写学分，按规则推断）</span>
                <button onClick={() => setPreview(null)} className="text-ink-400 hover:text-rose-600">收起预览</button>
              </div>
              <div className="max-h-[420px] overflow-auto rounded-xl border border-ink-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="sticky top-0 bg-surface-2 text-ink-500">
                    <tr><th className="p-2">课程名称</th><th className="p-2">学分</th><th className="p-2">学时</th><th className="p-2">学期</th><th className="p-2">口径</th><th className="p-2"></th></tr>
                  </thead>
                  <tbody>
                    {preview.map((c, i) => (
                      <tr key={`${c.name}-${i}`} className="border-t border-ink-100">
                        <td className="p-2 font-medium text-ink-800">{c.name}</td>
                        <td className="p-1.5"><input type="number" step="0.5" min="0.5" max="20" value={c.credits} onChange={(e) => editRow(i, 'credits', +e.target.value)} className="input w-16 !px-1.5 !py-1 !text-[11px]" /></td>
                        <td className="p-1.5"><input type="number" step="8" min="8" max="400" value={c.hours} onChange={(e) => editRow(i, 'hours', +e.target.value)} className="input w-16 !px-1.5 !py-1 !text-[11px]" /></td>
                        <td className="p-1.5">
                          <select value={c.semester} onChange={(e) => editRow(i, 'semester', +e.target.value)} className="input !w-auto !px-1.5 !py-1 !text-[11px]">
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => <option key={s} value={s}>第{s}学期</option>)}
                          </select>
                        </td>
                        <td className="p-2">{c.metaEstimated ? <Badge tone="amber">学分估算</Badge> : <Badge tone="green">原文/课程库</Badge>}</td>
                        <td className="p-1.5"><button onClick={() => setPreview((p) => p ? p.filter((_, j) => j !== i) : p)} className="text-ink-400 hover:text-rose-600"><Trash2 size={13} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>

        {/* 右侧：已保存方案 */}
        <Card className="xl:col-span-5">
          <SectionHeader title="2. 已保存的校本方案" sub="每个专业同一时间最多一份「启用中」方案" icon={<BookOpenCheck size={15} />}
            extra={<Badge tone="blue">{plans.length} 份</Badge>} />
          {!plans.length ? <Empty text="尚未导入校本方案。保存后，相关专业的诊断与处方单将优先使用你的课表。" /> : (
            <div className="max-h-[680px] space-y-2.5 overflow-y-auto pr-1">
              {plans.map((p) => (
                <div key={p.id} className={`rounded-xl border p-3 ${p.active ? 'border-emerald-200 bg-emerald-50/40' : 'border-ink-200 bg-surface'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] font-semibold text-ink-900">{p.title}</span>
                        {p.active ? <Badge tone="green">启用中</Badge> : <Badge tone="gray">未启用</Badge>}
                      </div>
                      <p className="mt-1 text-[10.5px] text-ink-500">{p.majorName}（{p.majorCode}）· {p.courses.length} 门课 · 来源：{p.source} · {p.createdAt.slice(0, 16).replace('T', ' ')}</p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {!p.active ? <button onClick={() => act(p.id, 'activate')} className="btn-soft !px-2 !py-1 !text-[10.5px]"><Check size={11} /> 设为启用</button>
                      : <button onClick={() => act(p.id, 'deactivate')} className="btn-ghost !px-2 !py-1 !text-[10.5px]">停用（回退默认口径）</button>}
                    <Link href={`/employability/prescription?major=${p.majorCode}`} className="btn-ghost !px-2 !py-1 !text-[10.5px] text-brand-700">生成处方单</Link>
                    <Link href={`/employability?major=${p.majorCode}&tab=gap`} className="btn-ghost !px-2 !py-1 !text-[10.5px]">技能缺口</Link>
                    <button onClick={() => setExpandId(expandId === p.id ? null : p.id)} className="btn-ghost !px-2 !py-1 !text-[10.5px]"><Eye size={11} /> 课程</button>
                    <button onClick={() => act(p.id, 'delete')} className="ml-auto text-rose-500 hover:text-rose-700"><Trash2 size={13} /></button>
                  </div>
                  {expandId === p.id && (
                    <div className="mt-2 flex flex-wrap gap-1 border-t border-ink-100 pt-2">
                      {p.courses.map((c) => <span key={c.name} className="rounded bg-ink-100/70 px-1.5 py-0.5 text-[10px] text-ink-700" title={`${c.credits}学分 / ${c.hours}学时 / 第${c.semester}学期`}>{c.name} <span className="text-ink-400">{c.credits}分</span></span>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 rounded-xl bg-ink-50 p-3 text-[10.5px] leading-relaxed text-ink-500">
            <strong className="text-ink-700">口径优先级规则：</strong>已启用校本培养方案 &gt; 本校官网公开课程摘录 &gt; 主引擎精选课程 &gt; 目录推算。
            本功能仅在校本课表内做匹配计算；传统「三维诊断」的同质化矩阵与沙盘滑杆仍基于 62 精选/课程库口径运行，系统会在处方单中明确标注来源。
          </div>
        </Card>
      </div>
    </div>
  );
}
