/**
 * 公共 API 离线快照消费层
 * 所有数字来自 public/evidence/public-apis/ 本地快照，运行时零外部请求。
 * 口径红线：美国 BLS/O*NET 数据仅作国际职业参照，不参与本校诊断与需求样本计算。
 */
import sources from '../../public/evidence/public-apis/sources.json';
import benchmark from '../../public/evidence/public-apis/benchmark.json';

export interface PaycrunchJob {
  slug: string; name: string; soc: string | null; tier: string; estimated: boolean;
  median: number | null; top_end: number | null; top_end_state: string | null;
  source_release: string | null; url: string | null;
}
export interface TryhiredCareer {
  slug: string; career: string; soc_code: string | null; bls_occupation: string | null;
  oews_median_annual_wage: number | null; oews_p10_annual_wage: number | null;
  oews_p90_annual_wage: number | null; ep_typical_entry_education: string | null;
  ep_change_pct_2025_35: number | null; ep_annual_openings: number | null;
  ors_telework_ability: string | null; tryhired_url: string | null;
}
export interface UniversityRecord {
  name: string; domains: string[]; web_pages: string[]; 'state-province': string | null;
}
export interface BenchmarkRow {
  job: string; label: string; note: string; usOccupation: string | null;
  soc: string | null; medianUsd: number | null; p10Usd: number | null; p90Usd: number | null;
  growthPct: number | null; annualOpenings: number | null; entryEducation: string | null;
  teleworkAbility: string | null; blsVerified: boolean;
  sourceRelease: string; paycrunchUrl: string | null; tryhiredUrl: string | null;
}

export const publicApiMeta = sources;
export const publicBenchmark = benchmark.rows as BenchmarkRow[];

export function benchmarkFor(jobId: string): BenchmarkRow | undefined {
  return publicBenchmark.find((r) => r.job === jobId);
}

export function formatUsd(v: number | null | undefined): string {
  return v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US');
}

export function formatGrowth(v: number | null | undefined): string {
  return v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
}

/** 三层口径标签，避免把美国参照与本校/国内证据混算 */
export const CALIBER_LEVELS = [
  { key: 'demo', label: '演示估算口径', desc: '28,640 条岗位需求样本，用于图谱与沙盘演示，非真实招聘统计' },
  { key: 'public', label: '公开证据口径', desc: '2,371 条石家庄 2026 统招公告 + 37 专业学校公开课程，逐条可溯源' },
  { key: 'intl', label: '国际参照口径', desc: '美国 BLS OEWS May 2025 与 O*NET 31.0，仅作职业薪资/增长对标，不参与诊断计算' },
] as const;
