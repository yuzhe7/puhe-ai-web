import Link from 'next/link';
import { ArrowRight, Database, ShieldCheck } from 'lucide-react';

/**
 * 公开证据层规模带
 * 与演示估算数据集（62 专业 / 28,640 JD 样本）严格分层，不混算。
 * 所有数字来自 public/evidence/ 与 public/evidence/public-apis/ 的离线快照。
 */
const ITEMS = [
  { label: '石家庄统招原文', value: '2,371', unit: '条', note: '2026 公开公告' },
  { label: '本校公开课程', value: '37', unit: '个专业', note: '学校招生页' },
  { label: 'ESCO 技能库', value: '14,696', unit: '项', note: '欧盟技能分类' },
  { label: 'O*NET 职业库', value: '1,016', unit: '个', note: '美国劳工部 31.0' },
  { label: 'BLS 薪资职业', value: '1,008', unit: '个', note: 'OEWS May 2025' },
  { label: '中国高校名录', value: '399', unit: '所', note: '域名与官网对照' },
];

export default function EvidenceStrip({ compact = false }: { compact?: boolean }) {
  return (
    <section className="card px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[12.5px] font-semibold text-ink-900">公开证据层</span>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600"><ShieldCheck size={12} /> 全量离线接入 · 与演示估算分层不混算</span>
          {!compact && <span className="text-[11px] text-ink-400">另有 160 条 TryHired 职业前景、16 条显式岗位对标、12 词技能释义</span>}
        </div>
        <div className="flex items-center gap-4 text-[11.5px] font-medium text-brand-600">
          <Link href="/workspace" className="flex items-center gap-0.5 hover:underline">公开证据工作台 <ArrowRight size={12} /></Link>
          <Link href="/data?tab=sources" className="flex items-center gap-0.5 hover:underline">来源与许可 <ArrowRight size={12} /></Link>
        </div>
      </div>
      <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-ink-100 pt-3.5 sm:grid-cols-3 lg:grid-cols-6">
        {ITEMS.map((x) => (
          <div key={x.label}>
            <div className="flex items-center gap-1 text-[10.5px] text-ink-500"><Database size={10.5} className="text-ink-400" /> {x.label}</div>
            <div className="mt-1 text-[20px] font-semibold leading-none tracking-[-0.02em] text-ink-900 tabular-nums">
              {x.value}<span className="ml-1 text-[11px] font-normal text-ink-400">{x.unit}</span>
            </div>
            <div className="mt-1 text-[10px] text-ink-400">{x.note}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
