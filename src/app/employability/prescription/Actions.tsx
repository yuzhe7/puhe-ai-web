'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Printer, Download, ArrowLeft, Check, FlaskConical, RefreshCw, BookOpenCheck } from 'lucide-react';
import { saveDraft } from '@/lib/draft-store';
import type { PrescriptionData } from '@/lib/prescription';

export default function PrescriptionActions({
  major, jobId, semesterCap, majorOptions, jobOptions, draft,
}: {
  major: string; jobId: string; semesterCap: number;
  majorOptions: { code: string; name: string }[];
  jobOptions: { id: string; title: string }[];
  draft: PrescriptionData['draftForSimulate'];
}) {
  const router = useRouter();
  const [selMajor, setSelMajor] = useState(major);
  const [selJob, setSelJob] = useState(jobId);
  const [wordBusy, setWordBusy] = useState(false);
  const [wordDone, setWordDone] = useState(false);
  const [err, setErr] = useState('');

  const applyParams = (m: string, j: string, cap: number) => {
    setSelMajor(m); setSelJob(j);
    router.push(`/employability/prescription?major=${encodeURIComponent(m)}${j ? `&job=${encodeURIComponent(j)}` : ''}${cap !== 8 ? `&cap=${cap}` : ''}`);
  };

  const downloadWord = async () => {
    setWordBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/prescription/docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ major: selMajor, jobId: selJob || undefined, semesterCap }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `导出失败（HTTP ${res.status}）`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_');
      const cd = res.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename\*=UTF-8''([^;]+)/i);
      const majorTitle = draft.majorName || '专业';
      a.href = url;
      a.download = m ? decodeURIComponent(m[1]) : `${clean(majorTitle)}-课程改革处方单.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setWordDone(true);
      setTimeout(() => setWordDone(false), 2500);
    } catch (e) {
      setErr((e as Error)?.message || 'Word 导出异常');
    } finally {
      setWordBusy(false);
    }
  };

  const sendToSimulate = () => {
    saveDraft(draft);
    const mParam = encodeURIComponent(draft.simMajorName);
    const jParam = encodeURIComponent(draft.targetJobTitle);
    router.push(`/simulate?draft=1&major=${mParam}&job=${jParam}`);
  };

  return (
    <div className="no-print mb-4 space-y-2 rounded-2xl border border-ink-200 bg-surface p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
          <button onClick={() => router.push(`/employability?major=${encodeURIComponent(selMajor)}`)} className="btn-ghost !px-2.5 !py-1.5 !text-xs">
            <ArrowLeft size={13} /> 返回实验室
          </button>
          <span className="ml-1">专业</span>
          <select value={selMajor} onChange={(e) => applyParams(e.target.value, selJob, semesterCap)} className="input !w-auto !max-w-[210px] !py-1.5 !text-xs">
            {majorOptions.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
          </select>
          <span className="ml-1">参照岗位</span>
          <select value={selJob} onChange={(e) => applyParams(selMajor, e.target.value, semesterCap)} className="input !w-auto !max-w-[210px] !py-1.5 !text-xs">
            <option value="">自动匹配最优岗位</option>
            {jobOptions.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
          <span className="ml-1">单学期新增上限</span>
          <select value={semesterCap} onChange={(e) => applyParams(selMajor, selJob, Number(e.target.value))} className="input !w-auto !py-1.5 !text-xs">
            {[4, 6, 8, 10, 12, 16].map((c) => <option key={c} value={c}>{c} 学分</option>)}
          </select>
          <a href={`/plans?major=${encodeURIComponent(selMajor)}`} className="btn-ghost !px-2 !py-1.5 !text-[11px] text-brand-700" title="导入并启用真实校本培养方案后，本处方单自动改用校本课表">
            <BookOpenCheck size={12} /> 校本方案
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={sendToSimulate} className="btn-ghost border-brand-200 !px-3.5 !py-2 !text-xs font-semibold text-brand-700 hover:!bg-brand-50" title="把新增课程与拟新设模块写入方案草稿箱，跳转沙盘实时重算并联动学习路径与报告">
            <FlaskConical size={14} /> 送入沙盘验证闭环
          </button>
          <button onClick={downloadWord} disabled={wordBusy} className="btn-ghost !px-3.5 !py-2 !text-xs disabled:opacity-60">
            {wordBusy ? <RefreshCw size={14} className="animate-spin" /> : wordDone ? <Check size={14} className="text-emerald-600" /> : <Download size={14} />}
            {wordBusy ? '正在生成 .docx…' : wordDone ? '已下载 .docx' : '下载标准 Word (.docx)'}
          </button>
          <button onClick={() => window.print()} className="btn-primary !px-4 !py-2 !text-xs">
            <Printer size={14} /> 打印 / 另存为 PDF
          </button>
        </div>
      </div>
      {err && <p className="text-[11px] text-rose-600">导出失败：{err}（可改用右侧「打印 / 另存为 PDF」）</p>}
    </div>
  );
}
