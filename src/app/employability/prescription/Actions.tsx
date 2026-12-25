'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Printer, Download, ArrowLeft, Check } from 'lucide-react';

export default function PrescriptionActions({
  major, jobId, majorOptions, jobOptions,
}: {
  major: string; jobId: string;
  majorOptions: { code: string; name: string }[];
  jobOptions: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [selMajor, setSelMajor] = useState(major);
  const [selJob, setSelJob] = useState(jobId);
  const [wordDone, setWordDone] = useState(false);

  const applyParams = (m: string, j: string) => {
    setSelMajor(m); setSelJob(j);
    router.push(`/employability/prescription?major=${encodeURIComponent(m)}${j ? `&job=${encodeURIComponent(j)}` : ''}`);
  };

  const downloadWord = () => {
    const el = document.getElementById('prescription-sheet');
    if (!el) return;
    // Word 可直接打开的标准 HTML 结构（含 Office 命名空间与 UTF-8 BOM），内部只使用语义标签以便排版完整保留
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>专业课程改革处方单</title>
<style>
  body { font-family: "Microsoft YaHei", "SimSun", sans-serif; color: #1e293b; font-size: 10.5pt; line-height: 1.55; }
  h1 { font-size: 19pt; margin: 0 0 6pt 0; color: #0f172a; }
  h2 { font-size: 13pt; margin: 14pt 0 6pt 0; color: #1d4ed8; border-bottom: 1.5pt solid #1d4ed8; padding-bottom: 3pt; }
  h3 { font-size: 11pt; margin: 8pt 0 4pt 0; color: #0f172a; }
  p { margin: 4pt 0; }
  table { border-collapse: collapse; width: 100%; margin: 4pt 0 8pt 0; }
  th, td { border: 1pt solid #cbd5e1; padding: 5pt 6pt; font-size: 9.5pt; vertical-align: top; text-align: left; }
  th { background: #eff6ff; font-weight: bold; color: #1e3a8a; }
  ul { margin: 4pt 0 4pt 18pt; padding: 0; }
  li { margin-bottom: 3pt; }
</style></head><body>${el.innerHTML}</body></html>`;
    const blob = new Blob(['\ufeff' + html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_');
    const majorTitle = (el.querySelector('h1')?.textContent || '专业').split(' · ')[0];
    a.href = url;
    a.download = `${clean(majorTitle)}-课程改革处方单.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setWordDone(true);
    setTimeout(() => setWordDone(false), 2500);
  };

  return (
    <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-surface p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
        <button onClick={() => router.push(`/employability?major=${encodeURIComponent(selMajor)}`)} className="btn-ghost !px-2.5 !py-1.5 !text-xs">
          <ArrowLeft size={13} /> 返回实验室
        </button>
        <span className="ml-1">专业</span>
        <select value={selMajor} onChange={(e) => applyParams(e.target.value, selJob)} className="input !w-auto !max-w-[220px] !py-1.5 !text-xs">
          {majorOptions.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
        </select>
        <span className="ml-1">参照岗位</span>
        <select value={selJob} onChange={(e) => applyParams(selMajor, e.target.value)} className="input !w-auto !max-w-[230px] !py-1.5 !text-xs">
          <option value="">自动匹配最优岗位</option>
          {jobOptions.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={downloadWord} className="btn-ghost !px-3.5 !py-2 !text-xs">
          {wordDone ? <Check size={14} className="text-emerald-600" /> : <Download size={14} />} {wordDone ? '已下载 Word' : '下载 Word (.doc)'}
        </button>
        <button onClick={() => window.print()} className="btn-primary !px-4 !py-2 !text-xs">
          <Printer size={14} /> 打印 / 另存为 PDF
        </button>
      </div>
    </div>
  );
}
