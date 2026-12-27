'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui';
import type { MoatDetail } from '@/lib/job-market';

export default function MoatTraceModal({ detail, onClose }: { detail: MoatDetail; onClose: () => void }) {
  const [selectedJob, setSelectedJob] = useState<string>('');
  const s = detail.summary;
  const f = detail.formula;
  const jobs = detail.sampleJobs.filter((j) => !selectedJob || j.id === selectedJob);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-6" onClick={onClose}>
      <div className="max-h-[88vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink-100 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="blue"><ShieldCheck size={11} /> 计算溯源 · 公开证据口径</Badge>
              <Badge tone="gray">{detail.sectorLabel}</Badge>
              <Badge tone="gray">规则版本 {detail.parserMeta.version}</Badge>
            </div>
            <h3 className="mt-2 text-lg font-bold text-ink-900">{s.name}（{s.code}）· 分数怎么算出来的？</h3>
          </div>
          <button onClick={onClose} className="btn-ghost !p-1.5"><X size={16} /></button>
        </div>

        {/* 公式拆解 */}
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-ink-100 bg-surface-2/60 p-3">
            <div className="text-[11px] text-ink-400">机会广度（权重 50%）</div>
            <div className="mt-1 font-mono text-xl font-bold text-brand-600">{f.breadth}</div>
            <p className="mt-1 text-[10.5px] text-ink-500">log2({s.expandedJobs}+1) / log2(61) = {Math.round((f.breadth / 100) * 1000) / 1000}</p>
          </div>
          <div className="rounded-xl border border-ink-100 bg-surface-2/60 p-3">
            <div className="text-[11px] text-ink-400">竞争排他度（权重 50%）</div>
            <div className="mt-1 font-mono text-xl font-bold text-orange-500">{f.exclusivity}</div>
            <p className="mt-1 text-[10.5px] text-ink-500">1 - ({f.avgAcceptedRaw} - 1)/10（截断 0–1）</p>
          </div>
          <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3">
            <div className="text-[11px] text-brand-700">护城河指数 = 100 × 两者均值</div>
            <div className="mt-1 font-mono text-xl font-bold text-ink-900">{s.moatScore ?? '样本不足'}</div>
            <p className="mt-1 text-[10.5px] text-ink-500">样本下限 {f.minSamples} 条；当前 {s.expandedJobs} 条</p>
          </div>
          <div className="rounded-xl border border-ink-100 bg-surface-2/60 p-3">
            <div className="text-[11px] text-ink-400">当前检索池（{detail.sectorLabel}）</div>
            <div className="mt-1 font-mono text-xl font-bold text-ink-900">{detail.totalPublicJobs} 条</div>
            <p className="mt-1 text-[10.5px] text-ink-500">其中「不限专业」{detail.unlimitedCount} 条（不摊入）</p>
          </div>
        </div>

        <p className="mt-3 rounded-xl bg-ink-50 p-3 text-[11px] leading-relaxed text-ink-600">{f.note} {detail.parserMeta.ruleSummary}</p>

        {/* 分口径对照 */}
        <div className="mt-4">
          <h4 className="mb-2 text-xs font-semibold text-ink-800">同一专业在不同岗位分层口径下的表现（揭示「全口径偏科」）：</h4>
          <div className="grid gap-2 sm:grid-cols-5">
            {detail.sectorStats.map((x) => (
              <div key={x.sector} className={`rounded-xl border p-2.5 text-center ${x.sector === detail.sector ? 'border-brand-400 bg-brand-50/50' : 'border-ink-100'}`}>
                <div className="text-[11px] text-ink-600">{x.label}</div>
                <div className="mt-1 font-mono text-base font-bold text-ink-900">{x.count} 条</div>
                <div className="text-[10px] text-ink-400">护城河 {x.moatScore ?? '不足'}</div>
              </div>
            ))}
          </div>
        </div>

        {/* 岗位逐行解析明细 */}
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-ink-800">岗位逐行解析明细（展示本科段原文截取结果与代码命中方式，共 {detail.sampleJobs.length} 条样例）</h4>
            {selectedJob && <button onClick={() => setSelectedJob('')} className="btn-ghost !px-2 !py-1 !text-[11px]">显示全部样例</button>}
          </div>
          <div className="space-y-2">
            {jobs.map((j) => (
              <div key={j.id} className="rounded-xl border border-ink-100 p-3 text-[11px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink-900">ID {j.id} · {j.unit}</span>
                  <span className="text-ink-500">{j.post} · {j.degree} · 招 {j.count} 人</span>
                  <Badge tone={j.exact ? 'green' : 'blue'}>{j.exact ? '6位精确代码' : '4位专业类扩展'}</Badge>
                  <Badge tone="gray">{j.sector}</Badge>
                  <a href={j.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-brand-700 hover:underline">
                    {j.urlKind === 'row' ? '岗位原页' : '公告原页'} <ExternalLink size={10} />
                  </a>
                </div>
                <div className="mt-1.5 rounded bg-surface-2 p-2 font-mono text-[10.5px] text-ink-600">
                  本科段截取：{j.ugText || '（本科段为空：该岗仅招研究生）'}
                </div>
                <div className="mt-1 text-[10.5px] text-ink-500">
                  命中本专业方式：{j.exactCodes.includes(s.code) ? `本科段直接出现 ${s.code}（6 位精确代码）` : j.classCodes.some((cc) => s.code.startsWith(cc)) ? `本科段含专业类（${j.classCodes.filter((cc) => s.code.startsWith(cc)).join('、')}）展开后覆盖 ${s.code}` : '—'}
                  {j.other && <span className="ml-2 text-amber-700">｜其他条件：{j.other}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
