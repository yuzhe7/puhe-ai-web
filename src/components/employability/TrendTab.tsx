'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Upload, FileSpreadsheet, Trash2, Download, ExternalLink, TrendingUp,
  CalendarClock, Info, CheckCircle2, AlertTriangle, RefreshCw, ShieldCheck,
} from 'lucide-react';
import { Card, SectionHeader, Badge, StatCard, Loading, Empty } from '@/components/ui';
import EChart from '@/components/EChart';
import type { EChartsOption } from 'echarts';
import type { YearDatasetStats } from '@/lib/job-market';

interface BatchSummary {
  batchId: string; sourceName: string; year: number; region: string;
  noticeUrl: string; importedAt: string; rows: number;
}

interface TrendResp {
  datasets: YearDatasetStats[];
  pairs: { fromYear: number; toYear: number; label: string; comparable: boolean; rowChangePct: number | null; headcountChangePct: number | null; note: string }[];
  targetCode: string | null;
  targetSeries: { year: number; label: string; exactJobs: number; expandedJobs: number; moatScore: number | null; region: string }[];
  yearsCovered: number[];
  coverageNote: string;
  parserMeta: { version: string };
}

const tooltipStyle = {
  backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e2e8f0', borderWidth: 1,
  textStyle: { color: '#334155', fontSize: 12 }, extraCssText: 'border-radius:10px;',
};

export default function TrendTab() {
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [trend, setTrend] = useState<TrendResp | null>(null);
  const [catalog, setCatalog] = useState<{ code: string; name: string }[]>([]);
  const [schoolNames, setSchoolNames] = useState<string[]>([]);
  const [targetCode, setTargetCode] = useState('080902');

  // 上传表单
  const [file, setFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [year, setYear] = useState(2025);
  const [region, setRegion] = useState('石家庄');
  const [noticeUrl, setNoticeUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshTrend = useCallback(async (mCode: string) => {
    const r = await fetch('/api/employability', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'trend', majorCode: mCode }),
    });
    const d = (await r.json()) as TrendResp;
    if (d.datasets) setTrend(d);
  }, []);

  const refreshBatches = useCallback(async () => {
    const r = await fetch('/api/job-import');
    const d = await r.json();
    setBatches(d.batches || []);
  }, []);

  useEffect(() => {
    refreshBatches();
    refreshTrend('080902');
    fetch('/api/employability?kind=boot').then((r) => r.json()).then((d) => {
      setCatalog(d.catalogMajors || []);
      setSchoolNames(d.schoolMajors || []);
    }).catch(() => null);
  }, [refreshBatches, refreshTrend]);

  const onUpload = async () => {
    if (!file) { setMsg({ ok: false, text: '请先选择从人社局官网下载的 .xlsx 或 .csv 岗位表文件。' }); return; }
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('sourceName', sourceName.trim() || file.name.replace(/\.(xlsx|csv)$/i, ''));
      fd.append('year', String(year));
      fd.append('region', region.trim() || '未指定地区');
      fd.append('noticeUrl', noticeUrl.trim());
      const r = await fetch('/api/job-import', { method: 'POST', body: fd });
      const d = await r.json();
      if (!r.ok || !d.ok) {
        setMsg({ ok: false, text: d.error || '导入失败，请检查表头与文件格式。' });
      } else {
        setMsg({
          ok: true,
          text: `成功导入「${d.batch.sourceName}」${d.batch.rows} 条岗位（${d.batch.year} 年 · ${d.batch.region}）${d.replaced ? `，已自动替换同来源同年份旧记录 ${d.replaced} 条避免重复计数` : ''}。`,
        });
        setFile(null);
        await refreshBatches();
        await refreshTrend(targetCode);
      }
    } catch (e) {
      setMsg({ ok: false, text: `上传异常：${(e as Error)?.message || e}` });
    } finally {
      setUploading(false);
    }
  };

  const onDelete = async (b: BatchSummary) => {
    if (!window.confirm(`确定删除导入批次「${b.sourceName}（${b.year}）」的 ${b.rows} 条岗位吗？石家庄 2026 基线 2,371 条不受影响。`)) return;
    await fetch(`/api/job-import?batchId=${encodeURIComponent(b.batchId)}`, { method: 'DELETE' });
    await refreshBatches();
    await refreshTrend(targetCode);
  };

  const downloadCsvTemplate = () => {
    const header = '单位名称,招聘岗位,岗位类别,学历要求,学位要求,所学专业,其他条件,招聘人数';
    const sample = '示例市水利局（导入前请删除本行）,水利工程技术岗,专技岗,本科及以上,学士,本科：水利水电工程（081101）、水文与水资源工程（081102）；研究生：水利工程,35周岁以下,2';
    const blob = new Blob(['\ufeff' + header + '\n' + sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = '职位表导入模板.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const schoolCodes = useMemo(() => {
    const s = new Set<string>();
    for (const n of schoolNames) {
      const hit = catalog.find((c) => c.name === n);
      if (hit) s.add(hit.code);
    }
    return s;
  }, [catalog, schoolNames]);

  const overviewOption = useMemo<EChartsOption>(() => {
    const ds = trend?.datasets || [];
    return {
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { bottom: 0, textStyle: { color: '#334155', fontSize: 11 }, data: ['岗位记录数', '计划招聘人数'] },
      grid: { left: 48, right: 48, top: 32, bottom: 56 },
      xAxis: { type: 'category', data: ds.map((d) => `${d.year}年${d.isBaseline ? '\n(基线)' : ''}`), axisLabel: { color: '#334155', fontSize: 11 } },
      yAxis: [
        { type: 'value', name: '岗位数', nameTextStyle: { color: '#94a3b8' }, axisLabel: { color: '#334155' }, splitLine: { lineStyle: { color: '#e9eef6' } } },
        { type: 'value', name: '人数', nameTextStyle: { color: '#94a3b8' }, axisLabel: { color: '#334155' }, splitLine: { show: false } },
      ],
      series: [
        { name: '岗位记录数', type: 'bar', barWidth: 38, itemStyle: { color: '#3461f4', borderRadius: [6, 6, 0, 0] }, data: ds.map((d) => d.totalRows) },
        { name: '计划招聘人数', type: 'line', yAxisIndex: 1, smooth: false, itemStyle: { color: '#e8843c' }, lineStyle: { width: 2.5, color: '#e8843c' }, symbolSize: 8, data: ds.map((d) => d.headcount) },
      ],
    } as unknown as EChartsOption;
  }, [trend]);

  const targetOption = useMemo<EChartsOption>(() => {
    const ts = trend?.targetSeries || [];
    return {
      tooltip: { trigger: 'axis', ...tooltipStyle },
      legend: { bottom: 0, textStyle: { color: '#334155', fontSize: 11 } },
      grid: { left: 44, right: 44, top: 32, bottom: 56 },
      xAxis: { type: 'category', data: ts.map((t) => `${t.year}年`), axisLabel: { color: '#334155' } },
      yAxis: [
        { type: 'value', name: '可报岗位', axisLabel: { color: '#334155' }, splitLine: { lineStyle: { color: '#e9eef6' } } },
        { type: 'value', name: '护城河', max: 100, axisLabel: { color: '#334155' }, splitLine: { show: false } },
      ],
      series: [
        { name: '精确代码岗位', type: 'bar', barWidth: 24, itemStyle: { color: '#3461f4', borderRadius: [4, 4, 0, 0] }, data: ts.map((t) => t.exactJobs) },
        { name: '含专业类扩展', type: 'bar', barWidth: 24, itemStyle: { color: '#94a3b8', borderRadius: [4, 4, 0, 0] }, data: ts.map((t) => t.expandedJobs) },
        { name: '护城河指数', type: 'line', yAxisIndex: 1, connectNulls: false, itemStyle: { color: '#10b981' }, lineStyle: { color: '#10b981', width: 2.5 }, symbolSize: 8, data: ts.map((t) => t.moatScore) },
      ],
    } as unknown as EChartsOption;
  }, [trend]);

  return (
    <div className="space-y-4">
      {/* 导入区 */}
      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Card>
          <SectionHeader
            title="导入公开职位表（国考 / 省考 / 其他地市事业单位）"
            sub="全程本地解析，不上传外部服务器；导入数据单独存放，绝不混入石家庄 2026 的 2,371 条基线口径"
            icon={<Upload size={15} />}
            extra={<Badge tone="green">不混入基线</Badge>}
          />
          <div className="mt-3 rounded-xl border border-blue-200/70 bg-blue-50/40 p-3 text-[11.5px] leading-relaxed text-ink-700">
            <b>为什么需要手动上传？</b>各地人社局官网（如 rsj.sjz.gov.cn）对附件直链启用了 JS 反爬验证，程序直接下载只会拿到验证页。请你在浏览器中打开公告页下载官方 <b>.xlsx</b> 岗位表后拖到这里，解析器会自动识别「合并单元格表头、两行表头、单位名称/招聘岗位/岗位类别/学历/学位/所学专业/其他条件/招聘人数」12 列官方格式，也兼容下方模板 CSV。
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-600">岗位表文件（.xlsx / .csv，≤8MB）</label>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-ink-200 bg-surface-2 px-3 py-2.5 text-xs text-ink-700 hover:border-brand-300">
                <FileSpreadsheet size={16} className="shrink-0 text-brand-600" />
                <span className="truncate">{file ? file.name : '点击选择或拖入文件'}</span>
                <input type="file" accept=".xlsx,.csv,.tsv,.txt" className="hidden" onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setFile(f);
                  if (f && !sourceName) setSourceName(f.name.replace(/\.(xlsx|csv)$/i, ''));
                  const ym = (f?.name || '').match(/(20\d{2})\s*年?/);
                  if (ym) setYear(Number(ym[1]));
                }} />
              </label>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-600">来源名称（如：石家庄市事业单位公开招聘岗位信息表）</label>
              <input value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="留空则默认用文件名" className="input !py-2 !text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-600">招聘年度</label>
                <input type="number" min={2015} max={2035} value={year} onChange={(e) => setYear(Number(e.target.value))} className="input font-mono !py-2 !text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-ink-600">地区（同比按此对齐）</label>
                <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="如：石家庄 / 唐山 / 河北" className="input !py-2 !text-xs" />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-ink-600">官方公告链接（可选，便于溯源）</label>
              <input value={noticeUrl} onChange={(e) => setNoticeUrl(e.target.value)} placeholder="https://..." className="input !py-2 !text-xs" />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={onUpload} disabled={uploading || !file} className="btn-primary !px-4 !py-2 !text-xs disabled:opacity-50">
              {uploading ? <RefreshCw size={13} className="animate-spin" /> : <Upload size={13} />} {uploading ? '本地解析中…' : '解析并导入职位表'}
            </button>
            <button onClick={downloadCsvTemplate} className="btn-ghost !px-3 !py-2 !text-xs"><Download size={13} /> 下载 CSV 模板</button>
            <button onClick={() => { refreshBatches(); refreshTrend(targetCode); }} className="btn-ghost !px-3 !py-2 !text-xs"><RefreshCw size={13} /> 刷新</button>
          </div>

          {msg && (
            <div className={`mt-3 flex items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed ${msg.ok ? 'border-emerald-200 bg-emerald-50/60 text-emerald-800' : 'border-rose-200 bg-rose-50/60 text-rose-700'}`}>
              {msg.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
              <span>{msg.text}</span>
            </div>
          )}
        </Card>

        {/* 已导入批次管理 */}
        <Card pad={false}>
          <div className="border-b border-ink-100 p-4">
            <SectionHeader
              title="已导入的外部职位表批次"
              sub="同一来源名称 + 年份重复导入会自动替换旧批次；删除只删导入数据，不影响官方基线"
              icon={<CalendarClock size={15} />}
              extra={<Badge tone="blue">{batches.length} 个批次</Badge>}
            />
          </div>
          <div className="max-h-[390px] overflow-y-auto p-4">
            {batches.length ? (
              <div className="space-y-2.5">
                {batches.map((b) => (
                  <div key={b.batchId} className="flex items-start justify-between gap-3 rounded-xl border border-ink-100 p-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="orange">{b.year} 年</Badge>
                        <span className="text-xs font-semibold text-ink-800">{b.sourceName}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-ink-500">地区：{b.region} · {b.rows} 条岗位 · 导入于 {b.importedAt ? b.importedAt.slice(0, 16).replace('T', ' ') : '—'}</div>
                      {b.noticeUrl && /^https?:\/\//.test(b.noticeUrl) && (
                        <a href={b.noticeUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-brand-600 hover:underline">官方公告链接 <ExternalLink size={10} /></a>
                      )}
                    </div>
                    <button onClick={() => onDelete(b)} className="btn-ghost shrink-0 !px-2.5 !py-1.5 !text-[11px] text-rose-600 hover:!bg-rose-50" title="删除该批次">
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-6 text-center text-xs leading-relaxed text-ink-500">
                <Empty text="尚未导入外部年份职位表，当前仅有石家庄 2026 基线数据" />
                <p className="mt-2 px-4 text-[11px] text-ink-400">建议测试：先用上方「下载 CSV 模板」另存一份，修改年份/地区后导入，即可在下方看到跨年对比与目标专业趋势如何工作。</p>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* 趋势分析区 */}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-700">
          <TrendingUp size={16} className="text-brand-600" />
          <b>多年时间维度与目标专业跨年走势</b>
          <Badge tone="blue">覆盖年份：{trend?.yearsCovered.join('、') || '2026'}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-600">
          <span>追踪专业</span>
          <select value={targetCode} onChange={(e) => { setTargetCode(e.target.value); refreshTrend(e.target.value); }} className="input !w-auto !max-w-[260px] !py-1.5 !text-xs">
            {catalog.length ? (
              <>
                <optgroup label="河北水利电力学院公开专业（37）">
                  {catalog.filter((c) => schoolCodes.has(c.code)).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </optgroup>
                <optgroup label="教育部全目录其他专业">
                  {catalog.filter((c) => !schoolCodes.has(c.code)).map((c) => <option key={c.code} value={c.code}>{c.name}（{c.code}）</option>)}
                </optgroup>
              </>
            ) : <option value={targetCode}>{targetCode}</option>}
          </select>
        </div>
      </Card>

      {!trend ? <Card><Loading text="正在汇总多年岗位统计…" /></Card> : (
        <>
          <div className="flex flex-wrap items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/50 px-4 py-3 text-[11.5px] leading-relaxed text-amber-900">
            <Info size={15} className="mt-0.5 shrink-0" />
            <div>
              <p>{trend.coverageNote}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-amber-800/80"><ShieldCheck size={11} /> 本科段专业代码解析规则版本：{trend.parserMeta.version}（跨年对比使用同一解析器版本，保证口径一致）</p>
            </div>
          </div>

          {/* 同比卡片 */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {trend.pairs.map((p) => (
              <Card key={`${p.fromYear}-${p.toYear}`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-800">相邻年度对比：{p.label}</span>
                  <Badge tone={p.comparable ? 'green' : 'gray'}>{p.comparable ? '同地区可比' : '跨地区不同比'}</Badge>
                </div>
                {p.comparable ? (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-surface-2 p-2.5">
                      <div className="text-[10.5px] text-ink-500">岗位记录数变化</div>
                      <div className={`mt-0.5 font-mono text-lg font-bold ${(p.rowChangePct || 0) >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{p.rowChangePct == null ? '—' : `${p.rowChangePct > 0 ? '+' : ''}${p.rowChangePct}%`}</div>
                    </div>
                    <div className="rounded-xl bg-surface-2 p-2.5">
                      <div className="text-[10.5px] text-ink-500">计划招聘人数变化</div>
                      <div className={`mt-0.5 font-mono text-lg font-bold ${(p.headcountChangePct || 0) >= 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{p.headcountChangePct == null ? '—' : `${p.headcountChangePct > 0 ? '+' : ''}${p.headcountChangePct}%`}</div>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-500">因两批数据来自不同地区，岗位结构不可直接相除求涨跌，下方仅作并列规模与专业需求结构对照。</p>
                )}
                <p className="mt-2 text-[10.5px] text-ink-400">{p.note}</p>
              </Card>
            ))}
            {!trend.pairs.length && (
              <Card className="sm:col-span-2 lg:col-span-3">
                <p className="text-xs leading-relaxed text-ink-500">当前只有 2026 一个真实年份数据集，不产生任何「同比涨跌」数字。导入至少一个其他年份的同地区职位表后，此处自动计算相邻年份岗位数与招聘人数同比。</p>
              </Card>
            )}
          </div>

          {/* 图 */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card pad={false}>
              <div className="border-b border-ink-100 p-4">
                <SectionHeader title="各年度真实岗位规模与招聘人数" sub="柱：岗位记录条数；线：计划招聘人数总和" />
              </div>
              <EChart height={310} option={overviewOption} />
            </Card>
            <Card pad={false}>
              <div className="border-b border-ink-100 p-4">
                <SectionHeader title="目标专业跨年可报岗位与护城河走势" sub={`追踪代码 ${trend.targetCode} · 各年份独立按本科段代码解析，未覆盖年份不连线`} />
              </div>
              <EChart height={310} option={targetOption} />
            </Card>
          </div>

          {/* 各数据集明细卡 */}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {trend.datasets.map((d) => (
              <Card key={d.key}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-sm font-bold text-ink-900">{d.label}</span>
                  {d.isBaseline ? <Badge tone="green">官方基线快照</Badge> : <Badge tone="orange">用户导入</Badge>}
                </div>
                <p className="mt-1 line-clamp-1 text-[11px] text-ink-500" title={d.sourceName}>来源：{d.sourceName} · 地区：{d.region}</p>
                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-lg bg-surface-2 p-2"><div className="font-mono text-base font-bold text-ink-900">{d.totalRows}</div><div className="text-[10px] text-ink-400">岗位条数</div></div>
                  <div className="rounded-lg bg-surface-2 p-2"><div className="font-mono text-base font-bold text-ink-900">{d.headcount}</div><div className="text-[10px] text-ink-400">招聘人数</div></div>
                  <div className="rounded-lg bg-surface-2 p-2"><div className="font-mono text-base font-bold text-brand-600">{d.expandedRows}</div><div className="text-[10px] text-ink-400">指定专业岗</div></div>
                  <div className="rounded-lg bg-surface-2 p-2"><div className="font-mono text-base font-bold text-ink-700">{d.unlimitedRows}</div><div className="text-[10px] text-ink-400">不限专业</div></div>
                </div>
                <div className="mt-3">
                  <div className="text-[10.5px] font-medium text-ink-500">岗位类别结构</div>
                  <div className="mt-1 flex flex-wrap gap-1">{d.sectorBreakdown.map((s) => <span key={s.label} className="chip border-ink-200 bg-surface-2 text-[10px] text-ink-600">{s.label} {s.rows}</span>)}</div>
                </div>
                <div className="mt-3">
                  <div className="text-[10.5px] font-medium text-ink-500">被点名次数最多的本科专业 Top 5</div>
                  <div className="mt-1 flex flex-wrap gap-1">{d.topMajors.slice(0, 5).map((m) => <span key={m.code} className="chip border-brand-100 bg-brand-50/50 text-[10px] text-brand-700">{m.name} {m.count}</span>)}</div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-2.5 text-[11px]">
                  {d.noticeUrl ? <a href={d.noticeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline">核对原始公告 <ExternalLink size={11} /></a> : <span className="text-ink-400">未填写公告链接</span>}
                  <Link href={`/employability?tab=moat&major=${encodeURIComponent(targetCode)}`} className="text-ink-500 hover:text-brand-600">去护城河看该专业 →</Link>
                </div>
              </Card>
            ))}
          </div>

          {/* 领域词频矩阵 */}
          <Card pad={false}>
            <div className="border-b border-ink-100 p-4">
              <SectionHeader title="十大行业领域关键词命中岗位数对照" sub="按各专业要求原文/岗位名称正则命中统计（一个岗位可命中多个领域词），仅反映对应真实文件中的字面出现频次" />
            </div>
            <div className="overflow-x-auto p-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-ink-100 text-[11px] text-ink-500">
                    <th className="py-2 pr-3">领域方向</th>
                    {trend.datasets.map((d) => <th key={d.key} className="px-3 py-2 text-right font-medium">{d.year} 年{d.isBaseline ? '（基线）' : ''}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {Array.from(new Set(trend.datasets.flatMap((d) => d.fieldMentions.map((f) => f.field)))).map((field) => (
                    <tr key={field} className="border-b border-ink-50">
                      <td className="py-2 pr-3 font-medium text-ink-800">{field}</td>
                      {trend.datasets.map((d) => {
                        const v = d.fieldMentions.find((f) => f.field === field)?.jobs ?? 0;
                        return <td key={d.key} className="px-3 py-2 text-right font-mono text-ink-700">{v}<span className="ml-1 text-[10px] text-ink-400">({((v / Math.max(1, d.totalRows)) * 100).toFixed(1)}%)</span></td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
