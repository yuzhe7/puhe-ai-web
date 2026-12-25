/**
 * 就业证据实验室图表配置构造器（颜色 token 与 EChart 深色重映射表保持一致）
 */
import type { EChartsOption } from 'echarts';
import type { SkillGapPoint } from './reform-lab';

const FONT = '"PingFang SC","Microsoft YaHei",sans-serif';
const TEXT = '#334155', MUTED = '#94a3b8', GRID = '#e9eef6';
const tooltipBase = {
  backgroundColor: 'rgba(255,255,255,.97)', borderColor: '#e2e8f0', borderWidth: 1,
  textStyle: { color: TEXT, fontSize: 12, fontFamily: FONT },
  extraCssText: 'box-shadow:0 8px 28px rgba(15,23,42,.14);border-radius:10px;',
};

export function moatQuadrantOption(points: { name: string; courseSim: number; jobOverlap: number; coJobs: number; expandedJobs: number; tag: string }[]): EChartsOption {
  const groups = [
    { tag: '双高真内卷', color: '#e11d48' },
    { tag: '课程像·岗位错位', color: '#3461f4' },
    { tag: '跨界抢岗', color: '#8b5cf6' },
    { tag: '低重叠参照', color: '#94a3b8' },
  ];
  const xMean = +(points.reduce((s, p) => s + p.courseSim, 0) / Math.max(1, points.length)).toFixed(2);
  const yMean = +(points.reduce((s, p) => s + p.jobOverlap, 0) / Math.max(1, points.length)).toFixed(1);
  return ({
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...tooltipBase,
      formatter: (p: { data: Record<string, unknown> }) => {
        const d = p.data;
        return `<b>${String(d.name)}</b><br/>象限：${String(d.tag)}<br/>课程相似度：${Number(d.value0 ?? (Array.isArray(d.value) ? d.value[0] : 0)).toFixed(2)}<br/>就业竞争重叠率：${Array.isArray(d.value) ? d.value[1] : 0}%<br/>共同可报岗位：${String(d.coJobs)} 条 · 自身岗位命中：${String(d.jobs)} 条`;
      },
    },
    legend: { bottom: 0, textStyle: { color: MUTED, fontSize: 10 }, itemWidth: 10, itemHeight: 10 },
    grid: { left: 48, right: 26, top: 32, bottom: 56 },
    xAxis: { name: '课程相似度 →', nameTextStyle: { color: MUTED, fontSize: 10 }, min: 0, max: 1, axisLabel: { color: MUTED, fontSize: 10 }, splitLine: { lineStyle: { color: GRID } } },
    yAxis: { name: '岗位竞争重叠率 % →', nameTextStyle: { color: MUTED, fontSize: 10 }, min: 0, axisLabel: { color: MUTED, fontSize: 10, formatter: '{value}%' }, splitLine: { lineStyle: { color: GRID } } },
    series: groups.map((g) => ({
      name: g.tag, type: 'scatter' as const,
      itemStyle: { color: g.color, opacity: 0.82, borderColor: '#fff', borderWidth: 1 },
      data: points.filter((p) => p.tag === g.tag).map((p) => ({
        name: p.name, value: [p.courseSim, p.jobOverlap], coJobs: p.coJobs, jobs: p.expandedJobs, tag: p.tag, value0: p.courseSim,
      })),
      symbolSize: (val: number[], param: { data?: { jobs?: number } }) => Math.min(30, 9 + Math.sqrt(param.data?.jobs || 1) * 1.3),
      emphasis: { label: { show: true, position: 'top' as const, formatter: '{b}', fontSize: 11, fontWeight: 'bold' as const, color: TEXT } },
      markLine: {
        silent: true, symbol: 'none', animation: false,
        lineStyle: { color: MUTED, type: 'dashed' as const, width: 1 },
        label: { color: MUTED, fontSize: 9.5 },
        data: [
          ...(g.tag === groups[0].tag ? [
            { xAxis: xMean, label: { formatter: `均值 ${xMean}`, position: 'end' as const } },
            { yAxis: yMean, label: { formatter: `均值 ${yMean}%`, position: 'end' as const } },
          ] : []),
        ],
      },
    })),
  }) as unknown as EChartsOption;
}

export function skillGapOption(points: SkillGapPoint[], xMean: number, yThreshold: number): EChartsOption {
  const groups: { q: SkillGapPoint['quadrant']; color: string }[] = [
    { q: '真空带', color: '#ef4444' },
    { q: '优势区', color: '#3461f4' },
    { q: '高覆盖低急需', color: '#10b981' },
    { q: '观察区', color: '#94a3b8' },
  ];
  return ({
    textStyle: { fontFamily: FONT },
    tooltip: {
      ...tooltipBase,
      formatter: (p: { data: { name: string; value: number[]; extra: SkillGapPoint } }) => {
        const s = p.data.extra;
        return `<b>${s.name}</b>（${s.category}）<br/>需求强度指数：${s.x} · 课程覆盖：${s.y}<br/>行业岗位提及：${s.mentions}/${s.industryJobs} 个岗位<br/>覆盖课程：${s.hits.join('、') || '暂无高契合课程'}<br/>象限：${s.quadrant}`;
      },
    },
    legend: { bottom: 0, textStyle: { color: MUTED, fontSize: 10 }, itemWidth: 10, itemHeight: 10 },
    grid: { left: 46, right: 30, top: 30, bottom: 54 },
    xAxis: { name: '需求强度综合指数 →', nameTextStyle: { color: MUTED, fontSize: 10 }, min: 20, max: 100, axisLabel: { color: MUTED, fontSize: 10 }, splitLine: { lineStyle: { color: GRID } } },
    yAxis: { name: '课程覆盖分 →', nameTextStyle: { color: MUTED, fontSize: 10 }, min: 0, max: 100, axisLabel: { color: MUTED, fontSize: 10 }, splitLine: { lineStyle: { color: GRID } } },
    series: groups.map((g) => ({
      name: g.q, type: 'scatter' as const,
      itemStyle: { color: g.color, opacity: g.q === '真空带' ? 0.9 : 0.75, borderColor: '#fff', borderWidth: 1.2 },
      data: points.filter((p) => p.quadrant === g.q).map((p) => ({ name: p.name, value: [p.x, p.y], extra: p })),
      symbolSize: (_val: number[], param: { data?: { extra: SkillGapPoint } }) => (param.data?.extra.quadrant === '真空带' ? 14 : 11),
      label: { show: false },
      emphasis: { label: { show: true, position: 'top' as const, fontSize: 11, fontWeight: 'bold' as const, color: TEXT, formatter: '{b}' } },
      markLine: {
        silent: true, symbol: 'none', animation: false,
        lineStyle: { color: MUTED, type: 'dashed' as const, width: 1 },
        label: { color: MUTED, fontSize: 9.5 },
        data: g.q === '真空带' ? [
          { xAxis: xMean, label: { formatter: `需求均值 ${xMean}`, position: 'end' as const } },
          { yAxis: yThreshold, label: { formatter: `覆盖阈值 ${yThreshold}`, position: 'end' as const } },
        ] : [],
      },
    })),
  }) as unknown as EChartsOption;
}

export function frontierOption(frontier: { budget: number; score: number }[], budget: number): EChartsOption {
  return ({
    textStyle: { fontFamily: FONT },
    tooltip: { ...tooltipBase, trigger: 'axis' },
    grid: { left: 46, right: 24, top: 30, bottom: 40 },
    xAxis: { type: 'category', name: '学分预算', data: frontier.map((f) => String(f.budget)), axisLabel: { color: MUTED, fontSize: 10 }, axisLine: { lineStyle: { color: GRID } } },
    yAxis: { type: 'value', name: '最优总价值', axisLabel: { color: MUTED, fontSize: 10 }, splitLine: { lineStyle: { color: GRID } } },
    series: [{
      type: 'line', smooth: true, symbol: 'none',
      data: frontier.map((f) => f.score),
      lineStyle: { color: '#3461f4', width: 2.5 },
      areaStyle: { color: 'rgba(52,97,244,0.10)' },
      markLine: {
        symbol: 'none',
        lineStyle: { color: '#e8843c', width: 1.5 },
        label: { formatter: `当前预算 ${budget} 学分`, color: '#e8843c', fontSize: 10 },
        data: [{ xAxis: String(budget) }],
      },
    }],
  }) as unknown as EChartsOption;
}

export function salaryUsdOption(p10: number | null, median: number | null, p90: number | null): EChartsOption {
  return ({
    textStyle: { fontFamily: FONT },
    tooltip: { ...tooltipBase, trigger: 'axis', formatter: (ps: { name: string; value: number }[]) => `${ps[0]?.name}<br/>年薪：$${Number(ps[0]?.value || 0).toLocaleString('en-US')}` },
    grid: { left: 74, right: 40, top: 20, bottom: 30 },
    xAxis: { type: 'value', axisLabel: { color: MUTED, fontSize: 10, formatter: (v: number) => `$${v / 1000}k` }, splitLine: { lineStyle: { color: GRID } } },
    yAxis: { type: 'category', data: ['P10 低位', 'P50 中位', 'P90 高位'], axisLabel: { color: TEXT, fontSize: 11 }, axisLine: { lineStyle: { color: GRID } } },
    series: [{
      type: 'bar', barWidth: 22,
      data: [
        { value: p10 ?? 0, itemStyle: { color: '#94a3b8', borderRadius: [0, 6, 6, 0] } },
        { value: median ?? 0, itemStyle: { color: '#3461f4', borderRadius: [0, 6, 6, 0] } },
        { value: p90 ?? 0, itemStyle: { color: '#22c1dc', borderRadius: [0, 6, 6, 0] } },
      ],
      label: { show: true, position: 'right' as const, color: TEXT, fontSize: 11, formatter: (p: { value: number }) => `$${Math.round(p.value).toLocaleString('en-US')}` },
    }],
  }) as unknown as EChartsOption;
}
