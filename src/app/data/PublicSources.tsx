'use client';

import { useEffect, useMemo, useState } from 'react';
import { Database } from 'lucide-react';
import { Card, SectionHeader } from '@/components/ui';
import {
  CALIBER_LEVELS, formatGrowth, formatUsd, publicApiMeta, publicBenchmark,
  type PaycrunchJob, type TryhiredCareer, type UniversityRecord,
} from '@/lib/public-apis';

type Blobs = {
  paycrunch: PaycrunchJob[];
  tryhired: TryhiredCareer[];
  universities: UniversityRecord[];
};

export default function PublicSources() {
  const [blobs, setBlobs] = useState<Blobs | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [q, setQ] = useState('');
  const [blsOnly, setBlsOnly] = useState(false);
  const [usQ, setUsQ] = useState('');
  const [uniQ, setUniQ] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/evidence/public-apis/paycrunch.json').then((r) => r.json()),
      fetch('/evidence/public-apis/tryhired.json').then((r) => r.json()),
      fetch('/evidence/public-apis/universities.json').then((r) => r.json()),
    ]).then(([p, t, u]) => {
      if (!alive) return;
      setBlobs({ paycrunch: p.jobs || [], tryhired: t.careers || [], universities: u.schools || [] });
    }).catch(() => { if (alive) setLoadErr('本地快照读取失败，请检查 public/evidence/public-apis/'); });
    return () => { alive = false; };
  }, []);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return publicBenchmark.filter((r) => {
      if (blsOnly && !r.blsVerified) return false;
      if (!s) return true;
      return [r.label, r.usOccupation, r.soc, r.note].some((x) => (x || '').toLowerCase().includes(s));
    });
  }, [q, blsOnly]);

  const usJobs = useMemo(() => {
    const list = blobs?.paycrunch || [];
    const s = usQ.trim().toLowerCase();
    const hit = s ? list.filter((j) => (j.name + ' ' + (j.soc || '')).toLowerCase().includes(s)) : [];
    return (s ? hit : list.filter((j) => !j.estimated)).slice(0, 20);
  }, [blobs, usQ]);

  const uniList = useMemo(() => {
    const list = blobs?.universities || [];
    const s = uniQ.trim().toLowerCase();
    return (s ? list.filter((u) => (u.name + ' ' + (u.domains || []).join(' ')).toLowerCase().includes(s)) : list).slice(0, 20);
  }, [blobs, uniQ]);

  const fetchedAt = publicApiMeta.fetchedAt ? publicApiMeta.fetchedAt.slice(0, 10) : '—';

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader title="三层数据口径" sub="不同来源严格分层，不混算、不互推" icon={<Database size={16} />} />
        <div className="grid gap-3 md:grid-cols-3">
          {CALIBER_LEVELS.map((c, i) => (
            <div key={c.key} className={`rounded-xl border p-3.5 ${i === 2 ? 'border-amber-200 bg-amber-50/40' : 'border-ink-100 bg-ink-50/40'}`}>
              <div className="text-[11px] font-semibold tracking-wide text-brand-700">{c.label}</div>
              <div className="mt-1.5 text-[11px] leading-relaxed text-ink-600">{c.desc}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <SectionHeader title="公共 API 离线快照" sub={`来源 ${fetchedAt} 一次性拉取，本地确定性读取；运行时零外部请求、无需密钥`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-ink-100 text-ink-400">
                <th className="py-2 pr-3 font-medium">来源</th>
                <th className="py-2 pr-3 font-medium">条目</th>
                <th className="py-2 pr-3 font-medium">许可</th>
                <th className="py-2 font-medium">用途与口径</th>
              </tr>
            </thead>
            <tbody>
              {publicApiMeta.sources.map((s) => (
                <tr key={s.id} className="border-b border-ink-50 last:border-0">
                  <td className="py-2.5 pr-3">
                    {s.url.startsWith('http')
                      ? <a href={s.url} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline">{s.name} ↗</a>
                      : <span className="font-medium text-ink-800">{s.name}</span>}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-ink-700">{s.status.ok ? s.status.count : '失败'}</td>
                  <td className="py-2.5 pr-3 text-ink-500">{s.license}</td>
                  <td className="py-2.5 text-ink-500">{s.data}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[10.5px] leading-relaxed text-ink-400">
          未纳入：{publicApiMeta.unavailable.map((u) => `${u.name}（${u.reason}）`).join('；')}。
        </p>
      </Card>

      <Card>
        <SectionHeader title="岗位国际对标" sub="项目岗位 ↔ 美国 BLS/O*NET 职业显式映射（年薪 USD，仅作参照，不参与诊断计算）" />
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <input className="input !max-w-[300px] !text-xs" placeholder="搜索岗位或 SOC 代码…" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="flex items-center gap-1.5 text-[11px] text-ink-500">
            <input type="checkbox" checked={blsOnly} onChange={(e) => setBlsOnly(e.target.checked)} className="accent-brand-600" />
            仅看 BLS 原文
          </label>
          <span className="ml-auto font-mono text-[10.5px] text-ink-400">{rows.length} / {publicBenchmark.length} 条</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-ink-100 text-ink-400">
                <th className="py-2 pr-3 font-medium">平台岗位</th>
                <th className="py-2 pr-3 font-medium">美国参照职业</th>
                <th className="py-2 pr-3 font-medium">SOC</th>
                <th className="py-2 pr-3 font-medium">年薪中位数</th>
                <th className="py-2 pr-3 font-medium">2025–35 增长</th>
                <th className="py-2 pr-3 font-medium">典型学历</th>
                <th className="py-2 font-medium">证据</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.job} className="border-b border-ink-50 last:border-0">
                  <td className="py-2.5 pr-3 font-medium text-ink-800">{r.label}</td>
                  <td className="py-2.5 pr-3 text-ink-700">{r.usOccupation || '—'}</td>
                  <td className="py-2.5 pr-3 font-mono text-ink-500">{r.soc || '—'}</td>
                  <td className="py-2.5 pr-3 font-mono text-ink-800">{formatUsd(r.medianUsd)}</td>
                  <td className="py-2.5 pr-3 font-mono text-ink-700">{formatGrowth(r.growthPct)}</td>
                  <td className="py-2.5 pr-3 text-ink-500">{r.entryEducation || '—'}</td>
                  <td className="py-2.5 text-ink-500">
                    {r.blsVerified ? <span className="text-emerald-700">BLS 原文</span> : <span className="text-amber-700">估算·不作 BLS 引用</span>}
                    {r.paycrunchUrl && <a href={r.paycrunchUrl} target="_blank" rel="noreferrer" className="ml-2 text-brand-700 hover:underline">↗</a>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[10.5px] leading-relaxed text-ink-400">
          PayCrunch 与 TryHired 均基于 BLS OEWS May 2025 / Employment Projections 2025–35 / O*NET 31.0；标注「估算」的条目须与 BLS 原文区分。{publicApiMeta.caliberNotice}
        </p>
      </Card>

      {loadErr && <p className="text-xs text-amber-700">{loadErr}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <SectionHeader title="美国职业 Salary Index" sub={blobs ? `${blobs.paycrunch.length} 个职业（BLS OEWS May 2025）` : '加载中…'} />
          <input className="input !text-xs" placeholder="搜索职业名称或 SOC，如 Software Engineer…" value={usQ} onChange={(e) => setUsQ(e.target.value)} />
          <div className="mt-3 max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
            {usJobs.map((j) => (
              <div key={j.slug} className="flex items-center gap-2 rounded-lg border border-ink-100 px-2.5 py-1.5 text-[11px]">
                <span className="min-w-0 flex-1 truncate text-ink-800">{j.name}</span>
                <span className="font-mono text-[10px] text-ink-400">{j.soc || '—'}</span>
                <span className="font-mono font-medium text-ink-700">{formatUsd(j.median)}</span>
                {j.estimated && <span className="rounded bg-amber-50 px-1 text-[9.5px] text-amber-700">估算</span>}
              </div>
            ))}
            {blobs && usJobs.length === 0 && <p className="py-4 text-center text-[11px] text-ink-400">无匹配职业</p>}
          </div>
        </Card>

        <Card>
          <SectionHeader title="中国高校名录对照" sub={blobs ? `${blobs.universities.length} 所（域名与官网校验）` : '加载中…'} />
          <input className="input !text-xs" placeholder="搜索院校名称或域名…" value={uniQ} onChange={(e) => setUniQ(e.target.value)} />
          <div className="mt-3 max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
            {uniList.map((u) => (
              <div key={u.name} className="flex items-center gap-2 rounded-lg border border-ink-100 px-2.5 py-1.5 text-[11px]">
                <span className="min-w-0 flex-1 truncate text-ink-800">{u.name}</span>
                <span className="truncate font-mono text-[10px] text-ink-400">{u.domains?.[0] || '—'}</span>
              </div>
            ))}
            {blobs && uniList.length === 0 && <p className="py-4 text-center text-[11px] text-ink-400">无匹配院校</p>}
          </div>
          <p className="mt-2 text-[10px] text-ink-400">仅作名称与域名对照，不代表教育部最新备案名单。</p>
        </Card>
      </div>
    </div>
  );
}
