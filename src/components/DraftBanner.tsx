'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { GitCompareArrows, X, SlidersHorizontal, Route, FileText } from 'lucide-react';
import { loadDraft, clearDraft, type PlanDraft } from '@/lib/draft-store';
import { Badge } from '@/components/ui';

export default function DraftBanner({ currentPage }: { currentPage: 'simulate' | 'path' | 'report' | 'prescription' }) {
  const [draft, setDraft] = useState<PlanDraft | null>(null);

  useEffect(() => {
    setDraft(loadDraft());
    const onChange = () => setDraft(loadDraft());
    window.addEventListener('puhe-draft-change', onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener('puhe-draft-change', onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  if (!draft) return null;
  const mParam = encodeURIComponent(draft.simMajorName);
  const jParam = encodeURIComponent(draft.targetJobTitle);

  return (
    <div className="no-print rounded-2xl border border-brand-200 bg-brand-50/60 p-3.5 text-xs text-ink-700">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <GitCompareArrows size={14} className="text-brand-600" />
            <span className="font-semibold text-ink-900">方案草稿箱正在联动</span>
            <Badge tone="blue">{draft.majorName}</Badge>
            <Badge tone="orange">目标：{draft.targetJobTitle}</Badge>
            <span className="text-[11px] text-ink-500">处方单演示口径匹配率 {draft.beforeMatch}% → {draft.afterMatch}%</span>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-500">
            {draft.note}
            {draft.addCourseNames.length > 0 && ` 带入课程：${draft.addCourseNames.slice(0, 5).join('、')}${draft.addCourseNames.length > 5 ? ' 等' : ''}。`}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-medium">
            {currentPage !== 'simulate' && <Link href={`/simulate?draft=1&major=${mParam}&job=${jParam}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><SlidersHorizontal size={12} /> 在沙盘重算</Link>}
            {currentPage !== 'path' && <Link href={`/path?draft=1&major=${mParam}&job=${jParam}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><Route size={12} /> 看学生补强路径</Link>}
            {currentPage !== 'report' && <Link href={`/report?draft=1&major=${mParam}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline"><FileText size={12} /> 生成对比报告</Link>}
            {currentPage !== 'prescription' && <Link href={`/employability/prescription?major=${encodeURIComponent(draft.majorCode)}&job=${encodeURIComponent(draft.jobId)}`} className="text-ink-500 hover:text-brand-700 hover:underline">回到处方单</Link>}
          </div>
        </div>
        <button onClick={clearDraft} className="btn-ghost !px-2 !py-1 !text-[11px]" title="清除草稿（不影响已保存的校本培养方案）">
          <X size={12} /> 结束联动
        </button>
      </div>
    </div>
  );
}
