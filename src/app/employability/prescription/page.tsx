import Link from 'next/link';
import { buildPrescription } from '@/lib/prescription';
import { jobCatalog } from '@/lib/reform-lab';
import { schoolMajorNames, catalogList } from '@/lib/job-market';
import PrescriptionActions from './Actions';
import DeptFeedback from './DeptFeedback';
import DraftBanner from '@/components/DraftBanner';

export const dynamic = 'force-dynamic';

export default async function PrescriptionPage({ searchParams }: { searchParams: Promise<{ major?: string; job?: string; cap?: string }> }) {
  const sp = await searchParams;
  const majorKey = (sp.major || '080902').slice(0, 40);
  const jobKey = (sp.job || '').slice(0, 40) || undefined;
  const semesterCap = Math.min(24, Math.max(2, Number(sp.cap) || 8));
  const d = buildPrescription(majorKey, jobKey, semesterCap);
  const { jobs } = jobCatalog();
  const schoolNames = new Set(schoolMajorNames());
  const opts = [
    ...schoolMajorNames().map((n) => ({ code: catalogList.find(([, nn]) => nn === n)?.[0] || n, name: `${n}（本校）` })),
    ...catalogList.filter(([, n]) => !schoolNames.has(n)).map(([c, n]) => ({ code: c, name: n })),
  ];
  // 当前选中项确保在 option 列表中匹配
  const selCode = catalogList.find(([c, n]) => c === majorKey || n === majorKey)?.[0] || majorKey;

  const rx = d.demoReform;
  const pe = d.publicEvidence;
  const delta = +(rx.afterMatch - rx.beforeMatch).toFixed(1);
  const totalPlannedAdd = rx.roadmap.reduce((s, r) => s + r.addedCredits, 0);

  return (
    <div className="mx-auto max-w-[1020px]">
      <style dangerouslySetInnerHTML={{
        __html: `
        @media print {
          aside, header, footer, .no-print, .tech-backdrop { display: none !important; }
          body, html { background: #fff !important; }
          [class*="lg:pl-"] { padding-left: 0 !important; }
          main { padding: 0 !important; margin: 0 !important; }
          #prescription-sheet { box-shadow: none !important; border: none !important; border-radius: 0 !important; }
          #prescription-sheet, #prescription-sheet * { color: #0f172a !important; background: transparent !important; border-color: #cbd5e1 !important; box-shadow: none !important; }
          #prescription-sheet th { background: #f1f5f9 !important; }
          tr, .rx-block { break-inside: avoid; page-break-inside: avoid; }
          h2 { break-after: avoid; page-break-after: avoid; }
        }`,
      }} />

      <PrescriptionActions
        major={selCode} jobId={jobKey || ''} semesterCap={semesterCap}
        majorOptions={opts.map((o) => ({ code: o.code, name: o.name.replace('（本校）', '') }))}
        jobOptions={jobs.map((j) => ({ id: j.id, title: j.title }))}
        draft={d.draftForSimulate}
      />
      <div className="no-print mb-4"><DraftBanner currentPage="prescription" /></div>

      <div id="prescription-sheet" className="rounded-2xl border border-ink-200 bg-surface p-6 text-ink-800 shadow-sm sm:p-10">
        {/* 文头 */}
        <div className="border-b-2 border-brand-600 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500">
            <span>谱合产教 AI · 产教融合精准诊断平台</span>
            <span>编号：RX-{d.meta.code}-{d.meta.generatedAt.replace(/-/g, '')}</span>
          </div>
          <h1 className="mt-2 text-[26px] font-bold tracking-tight text-ink-900">{d.meta.name} · 课程改革诊断与处方单</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-500">
            <span>专业代码：{d.meta.code}</span>
            <span>专业属性：{d.meta.majorScopeLabel}</span>
            <span>课程来源：{d.meta.courseOrigin}</span>
            {d.meta.schoolPlanId && <span className="font-semibold text-emerald-700">已优先采用启用中的校本培养方案</span>}
            <span>生成日期：{d.meta.generatedAt}</span>
          </div>
        </div>

        {/* 摘要 KPI 表 */}
        <table className="mt-5 w-full border-collapse text-center text-xs">
          <thead>
            <tr className="bg-surface-2">
              <th className="border border-ink-200 p-2.5 font-semibold text-ink-600">统招精确代码岗位</th>
              <th className="border border-ink-200 p-2.5 font-semibold text-ink-600">含专业类扩展岗位</th>
              <th className="border border-ink-200 p-2.5 font-semibold text-ink-600">参照改革目标岗位</th>
              <th className="border border-ink-200 p-2.5 font-semibold text-ink-600">改前 → 改后匹配率</th>
            </tr>
          </thead>
          <tbody>
            <tr className="font-mono text-base font-bold text-ink-900">
              <td className="border border-ink-200 p-3">{pe.exactJobs} 条</td>
              <td className="border border-ink-200 p-3">{pe.expandedJobs} 条</td>
              <td className="border border-ink-200 p-3 font-sans text-sm">{rx.targetJob.title}</td>
              <td className="border border-ink-200 p-3 text-brand-700">{rx.beforeMatch}% → {rx.afterMatch}%</td>
            </tr>
          </tbody>
        </table>

        {/* 一、公开证据 */}
        <section className="mt-7">
          <h2 className="border-b border-ink-200 pb-1.5 text-[17px] font-bold text-ink-900">一、区域统招需求画像（公开证据口径）</h2>
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-700">
            在石家庄 2026 年事业单位公开招聘 2,371 条岗位记录中，本专业本科段被明确点名 <b>{pe.exactJobs}</b> 条；若计入公告以「专业类代码（4 位）」打包招聘的范围，则共可报考 <b>{pe.expandedJobs}</b> 条岗位（其中 {pe.classOnlyJobs} 条仅靠专业类代码命中），覆盖 <b>{pe.units}</b> 家用人单位、计划招聘 <b>{pe.headcount}</b> 人。平均每条岗位同时向 <b>{pe.avgAccepted}</b> 个本科专业开放，专业护城河指数 <b>{pe.moatScore ?? '样本不足'}</b>。此外另有 {pe.unlimitedTotal} 条「不限专业」岗位面向所有专业开放，未摊入上述指标。
          </p>
          {pe.tagsTop.length > 0 && (
            <p className="mt-1.5 text-[11.5px] text-ink-500">该专业可报岗位常见的附加门槛标签：{pe.tagsTop.join('、')}。</p>
          )}
          <h3 className="mt-3 text-[13px] font-semibold text-ink-800">统招资格门槛提示（全库统计参照）</h3>
          <ul className="mt-1 list-disc pl-5 text-[12px] leading-relaxed text-ink-700">
            {pe.barriersHint.map((b) => <li key={b.label}><b>{b.label}</b>：全库 {b.jobs} 条岗位提及（{b.pct}%）。需结合完整培养方案核对课内覆盖与课外第二课堂训练安排。</li>)}
          </ul>
        </section>

        {/* 二、真实岗位原文 */}
        <section className="mt-7">
          <h2 className="border-b border-ink-200 pb-1.5 text-[17px] font-bold text-ink-900">二、可核验招聘原文证据（前 {pe.sampleJobs.length} 条样本）</h2>
          {pe.sampleJobs.length ? (
            <table className="mt-2.5 w-full border-collapse text-[11px]">
              <thead>
                <tr className="bg-surface-2">
                  <th className="border border-ink-200 p-2">序号</th>
                  <th className="border border-ink-200 p-2">招聘单位</th>
                  <th className="border border-ink-200 p-2">岗位/学历/人数</th>
                  <th className="border border-ink-200 p-2">专业要求原文摘录</th>
                  <th className="border border-ink-200 p-2">命中口径</th>
                </tr>
              </thead>
              <tbody>
                {pe.sampleJobs.map((s) => (
                  <tr key={s.id}>
                    <td className="border border-ink-200 p-2 font-mono">{s.id}</td>
                    <td className="border border-ink-200 p-2 font-medium">{s.unit}</td>
                    <td className="border border-ink-200 p-2">{s.post} / {s.degree} / {s.count}人</td>
                    <td className="border border-ink-200 p-2 leading-snug">{s.majorReq.replace(/\s+/g, ' ').slice(0, 130)}{s.majorReq.length > 130 ? '…' : ''}</td>
                    <td className="border border-ink-200 p-2">{s.exact ? '精确代码' : '专业类扩展'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-2 rounded-xl border border-ink-200 bg-surface-2 p-3 text-[12px] text-ink-600">本专业代码在 2,371 条石家庄统招本科段岗位中暂无精确或专业类命中记录，建议优先对照省内/全国市场化岗位需求与不限专业岗位规划就业。</p>
          )}
        </section>

        {/* 三、课程改革处方 */}
        <section className="mt-7">
          <h2 className="border-b border-ink-200 pb-1.5 text-[17px] font-bold text-ink-900">三、课程改革处方清单（改革模拟口径）</h2>
          <div className="mt-2.5 rounded-xl border border-brand-200 bg-brand-50/40 p-3 text-[12px] text-ink-700 rx-block">
            <b>处方目标</b>：对标「{rx.targetJob.title}」（{rx.targetJob.industry}，演示岗位月薪口径 {rx.targetJob.salary}）。在<b>保持现有课程主体框架</b>的前提下，按下列「新增补足清单」投入约 <b>{rx.addCredits} 学分 / {rx.addHours} 学时</b>后，目标岗位技能加权匹配率预计由 <b>{rx.beforeMatch}%</b> 提升至 <b className="text-brand-700">{rx.afterMatch}%</b>（{delta >= 0 ? '+' : ''}{delta} 个百分点）。
          </div>

          <h3 className="mt-4 text-[13px] font-semibold text-ink-800">A. 保持强化清单（主干支撑课程，{rx.keepCourses.length} 门）</h3>
          <table className="mt-1.5 w-full border-collapse text-[11.5px]">
            <thead><tr className="bg-surface-2"><th className="border border-ink-200 p-2 text-left">课程名称</th><th className="border border-ink-200 p-2">学分</th><th className="border border-ink-200 p-2">学时</th><th className="border border-ink-200 p-2 text-left">主要支撑技能</th></tr></thead>
            <tbody>
              {rx.keepCourses.map((c) => <tr key={c.name}><td className="border border-ink-200 p-2 font-medium">{c.name}</td><td className="border border-ink-200 p-2 text-center">{c.credits}</td><td className="border border-ink-200 p-2 text-center">{c.hours}</td><td className="border border-ink-200 p-2">{c.skills.join('、') || '专业基础支撑'}</td></tr>)}
            </tbody>
          </table>

          <h3 className="mt-4 text-[13px] font-semibold text-ink-800">B. 新增补足清单（补技能真空，{rx.addCourses.length} 项）</h3>
          <table className="mt-1.5 w-full border-collapse text-[11.5px]">
            <thead><tr className="bg-surface-2"><th className="border border-ink-200 p-2 text-left">课程 / 模块名称</th><th className="border border-ink-200 p-2">类型</th><th className="border border-ink-200 p-2">学分 / 学时</th><th className="border border-ink-200 p-2 text-left">补缺口依据</th></tr></thead>
            <tbody>
              {rx.addCourses.map((c) => <tr key={c.name}><td className="border border-ink-200 p-2 font-medium">{c.name}</td><td className="border border-ink-200 p-2 text-center">{c.isNewModule ? '拟新设产业模块' : '现有课程增补'}</td><td className="border border-ink-200 p-2 text-center">{c.credits} / {c.hours}</td><td className="border border-ink-200 p-2 leading-snug">{c.reason}</td></tr>)}
            </tbody>
          </table>

          <h3 className="mt-4 text-[13px] font-semibold text-ink-800">C. 学时复核与改造清单（{rx.reviewCourses.length} 门，不主张简单删课）</h3>
          <table className="mt-1.5 w-full border-collapse text-[11.5px]">
            <thead><tr className="bg-surface-2"><th className="border border-ink-200 p-2 text-left">课程名称</th><th className="border border-ink-200 p-2">学分 / 学时</th><th className="border border-ink-200 p-2 text-left">诊断说明与改造建议</th></tr></thead>
            <tbody>
              {rx.reviewCourses.map((c) => <tr key={c.name}><td className="border border-ink-200 p-2 font-medium">{c.name}</td><td className="border border-ink-200 p-2 text-center">{c.credits != null ? `${c.credits} / ${c.hours}` : '按完整培养方案'}</td><td className="border border-ink-200 p-2 leading-snug">{c.reason}</td></tr>)}
            </tbody>
          </table>
        </section>

        {/* 四、8 学期排课路线图与先修校验 */}
        <section className="mt-7">
          <h2 className="border-b border-ink-200 pb-1.5 text-[17px] font-bold text-ink-900">四、8 学期排课路线图与先修校验（新增约束层）</h2>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
            排课规则：单学期新增学分上限 <b>{rx.semesterCap}</b> 学分（第 2–7 学期），使用拓扑排序保证新增课程内部先修课先开；第 1 学期用于基础适应、第 8 学期用于实习与毕业设计，默认不塞入新增课。预计总投入约 <b>{rx.addCredits}</b> 学分，其中已排入路线图的学分合计 <b>{totalPlannedAdd}</b>。
          </p>
          <table className="mt-2.5 w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-surface-2">
                <th className="border border-ink-200 p-2 text-left">学期</th>
                <th className="border border-ink-200 p-2">既有课程规模（估算）</th>
                <th className="border border-ink-200 p-2 text-left">建议安排新增课程 / 模块</th>
                <th className="border border-ink-200 p-2">新增学分</th>
                <th className="border border-ink-200 p-2">备注</th>
              </tr>
            </thead>
            <tbody>
              {rx.roadmap.map((r) => (
                <tr key={r.semester} className="rx-block">
                  <td className="border border-ink-200 p-2 font-semibold whitespace-nowrap">{r.label}</td>
                  <td className="border border-ink-200 p-2 text-center">{r.existingCourses.length} 门 · {r.existingCredits} 学分</td>
                  <td className="border border-ink-200 p-2 leading-snug">
                    {r.addedCourses.length ? r.addedCourses.map((a) => `${a.name}${a.isNewModule ? '［拟新设］' : ''}（${a.credits}学分）`).join('、') : '—'}
                  </td>
                  <td className="border border-ink-200 p-2 text-center font-semibold">{r.addedCredits}</td>
                  <td className="border border-ink-200 p-2 text-center">{r.overCap ? '超出单学期上限，需教研室复核' : r.addedCourses.length ? '满足上限' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rx.prereqIssues.length > 0 ? (
            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50/60 p-3 text-[11.5px] leading-relaxed text-amber-900 rx-block">
              <b>先修关系风险提示（共 {rx.prereqIssues.length} 项，不隐瞒）：</b>
              <ul className="mt-1 list-disc pl-5">
                {rx.prereqIssues.map((iss) => (
                  <li key={iss.course}><b>{iss.course}</b>（建议第 {iss.assignedSemester} 学期）：{iss.hint}{iss.missingPrereqs.length ? ` 未在当前课表中找到的先修课：${iss.missingPrereqs.join('、')}` : ''}{iss.latePrereqs.length ? ` 先修课开课学期偏晚：${iss.latePrereqs.map((l) => `${l.prereq}(第${l.prereqSemester}学期)`).join('、')}` : ''}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-2.5 text-[11.5px] font-medium text-emerald-700">✓ 先修校验通过：本次新增课程之间的显式先修顺序已满足，未检测到与基础课开课学期的先修冲突。</p>
          )}
        </section>

        {/* 五、教研室审议与反馈 */}
        <section className="mt-7">
          <h2 className="border-b border-ink-200 pb-1.5 text-[17px] font-bold text-ink-900">五、教研室审议与反馈意见</h2>
          <p className="mt-2 text-[11.5px] text-ink-500">本栏供教研室在讨论处方单后直接填写，支持本地留存与随单打印归档；下载的 Word 文档同样附带审议意见表。</p>
          <DeptFeedback storageKey={`puhe-rx-feedback-${d.meta.code}-${rx.targetJob.id}`} />
        </section>

        {/* 六、边界说明 */}
        <section className="mt-7 border-t-2 border-ink-200 pt-4">
          <h2 className="text-[13px] font-bold text-ink-800">六、口径说明与使用边界</h2>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-[11px] leading-relaxed text-ink-500">
            {d.disclaimers.map((t, i) => <li key={i}>{t}</li>)}
          </ol>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-400">
            <span>谱合产教 AI · 本地确定性引擎生成 · 数值可复算可溯源</span>
            <Link href={`/majors/profile?major=${encodeURIComponent(d.meta.code)}`} className="no-print text-brand-600 hover:underline">查看该专业公开画像页 →</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
