'use client';

import { useEffect, useState } from 'react';
import { MessageSquarePlus, Save, Check } from 'lucide-react';

interface FeedbackState {
  dept: string;
  reviewer: string;
  verdict: '同意试行' | '修改后试行' | '暂缓' | '';
  comment: string;
  date: string;
}

export default function DeptFeedback({ storageKey }: { storageKey: string }) {
  const [st, setSt] = useState<FeedbackState>({ dept: '', reviewer: '', verdict: '', comment: '', date: new Date().toISOString().slice(0, 10) });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) setSt({ dept: '', reviewer: '', verdict: '', comment: '', date: new Date().toISOString().slice(0, 10), ...JSON.parse(raw) });
    } catch { /* ignore */ }
  }, [storageKey]);

  const persist = (next: FeedbackState) => {
    setSt(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch { /* ignore */ }
  };

  return (
    <div className="mt-3 rounded-xl border border-ink-200 bg-surface-2/40 p-4">
      {/* 屏幕交互区 */}
      <div className="no-print space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-ink-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink-700"><MessageSquarePlus size={14} /> 在线填写教研室意见（自动保存在本机浏览器，打印时输出下方定稿文本）</span>
          <button onClick={() => persist(st)} className="btn-ghost !px-2.5 !py-1 !text-[11px]">{saved ? <Check size={12} className="text-emerald-600" /> : <Save size={12} />} {saved ? '已保存' : '保存意见'}</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input value={st.dept} onChange={(e) => persist({ ...st, dept: e.target.value })} placeholder="教研室 / 系部名称（如：软件工程教研室）" className="input !py-2 !text-xs" />
          <div className="flex flex-wrap items-center gap-1.5">
            {(['同意试行', '修改后试行', '暂缓'] as const).map((v) => (
              <button key={v} onClick={() => persist({ ...st, verdict: st.verdict === v ? '' : v })}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${st.verdict === v ? 'border-brand-400 bg-brand-50 font-semibold text-brand-700' : 'border-ink-200 bg-surface text-ink-600'}`}>{v}</button>
            ))}
          </div>
        </div>
        <textarea rows={3} value={st.comment} onChange={(e) => persist({ ...st, comment: e.target.value })}
          placeholder="请填写具体审议意见：如同意增设哪些课程/模块、建议压缩或置换哪些学时、先修关系或开课学期调整建议、师资与实训条件缺口等…"
          className="input resize-y !text-xs leading-relaxed" />
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-600">
          <span>审议人（签字）：</span>
          <input value={st.reviewer} onChange={(e) => persist({ ...st, reviewer: e.target.value })} placeholder="姓名" className="input !w-36 !py-1.5 !text-xs" />
          <span>日期：</span>
          <input type="date" value={st.date} onChange={(e) => persist({ ...st, date: e.target.value })} className="input !w-40 !py-1.5 !text-xs" />
        </div>
      </div>

      {/* 打印输出区 */}
      <div className="hidden print:block">
        <div className="flex flex-wrap gap-6 text-[12px] text-ink-800">
          <span>教研室：{st.dept || '____________________'}</span>
          <span>审议结论：{st.verdict ? `☑ ${st.verdict}` : '□ 同意试行   □ 修改后试行   □ 暂缓'}</span>
        </div>
        <div className="mt-2 min-h-[54px] whitespace-pre-wrap border-b border-dashed border-ink-300 pb-2 text-[12px] leading-relaxed text-ink-900">
          审议意见：{st.comment || '（现场填写）'}
        </div>
        <div className="mt-3 flex justify-between text-[12px] text-ink-800">
          <span>教研室主任/负责人签字：{st.reviewer || '________________'}</span>
          <span>日期：{st.date}</span>
        </div>
      </div>
    </div>
  );
}
