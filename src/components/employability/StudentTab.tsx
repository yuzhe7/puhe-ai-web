'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { UserCheck, GraduationCap, Award, ExternalLink, Sparkles, ArrowRight, Route, ScanSearch } from 'lucide-react';
import { Card, SectionHeader, Badge, StatCard, Loading, Empty } from '@/components/ui';
import type { StudentProfileInput, EligibilityResult } from '@/lib/job-market';

interface StudentResp extends EligibilityResult {
  courseAdvice: {
    demoCaliber: boolean;
    targetJob: { id: string; title: string };
    currentMatchPct: number;
    hasCourses: boolean;
    recommended: { skill: string; course: string; credits: number; fit: number; isNew?: boolean }[];
    note: string;
  };
}

const CERT_OPTIONS: { key: string; label: string }[] = [
  { key: 'teacherCert', label: '教师资格证' },
  { key: 'cet4', label: '英语四级' },
  { key: 'cet6', label: '英语六级' },
  { key: 'puter2', label: '计算机二级' },
  { key: 'putonghua', label: '普通话证书' },
  { key: 'putonghua2a', label: '普通话二甲' },
  { key: 'law', label: '法律职业资格' },
  { key: 'medical', label: '医师/护士执业资格' },
];

export default function StudentTab() {
  const [catalogMajors, setCatalogMajors] = useState<{ code: string; name: string }[]>([]);
  const [schoolNames, setSchoolNames] = useState<string[]>([]);
  const [importCount, setImportCount] = useState(0);
  const [majorKey, setMajorKey] = useState('080902');
  const [q, setQ] = useState('');
  const [certs, setCerts] = useState<string[]>(['cet4']);
  const [isFresh, setIsFresh] = useState(true);
  const [isParty, setIsParty] = useState(false);
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [hasLocalHukou, setHasLocalHukou] = useState(true);
  const [sector, setSector] = useState('all');
  const [includeImported, setIncludeImported] = useState(false);
  const [coursesText, setCoursesText] = useState('');
  const [autoLoadedPlan, setAutoLoadedPlan] = useState('');
  const [res, setRes] = useState<StudentResp | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyExact, setOnlyExact] = useState(false);
  const [jobId, setJobId] = useState('');
  const [jobOpts, setJobOpts] = useState<{ id: string; title: string; industry: string }[]>([]);

  useEffect(() => {
    Promise.all([
      fetch('/api/employability?kind=boot').then((r) => r.json()),
      fetch('/api/job-import').then((r) => r.json()),
    ]).then(([b, imp]) => {
      if (Array.isArray(b.catalogMajors)) setCatalogMajors(b.catalogMajors);
      if (Array.isArray(b.schoolMajors)) setSchoolNames(b.schoolMajors);
      if (Array.isArray(b.jobs)) setJobOpts(b.jobs);
      if (Array.isArray(imp.batches)) setImportCount(imp.batches.reduce((s: number, x: { rows: number }) => s + x.rows, 0));
      const m = new URLSearchParams(window.location.search).get('major');
      if (m) setMajorKey(m);
    }).catch(() => null);
  }, []);

  const resolvedCode = useMemo(() => {
    const hit = catalogMajors.find((c) => c.code === majorKey || c.name === majorKey);
    return hit?.code || majorKey;
  }, [majorKey, catalogMajors]);

  // 专业切换时自动带入已启用的校本培养方案课程（若存在）
  useEffect(() => {
    if (!resolvedCode) return;
    let dead = false;
    fetch(`/api/school-plans?major=${encodeURIComponent(resolvedCode)}`).then((r) => r.json()).then((d) => {
      if (dead) return;
      if (d.active && Array.isArray(d.active.courses)) {
        setCoursesText(d.active.courses.map((c: { name: string }) => c.name).join('、'));
        setAutoLoadedPlan(`已自动载入「${d.active.title}」的 ${d.active.courses.length} 门校本课程`);
      } else {
        setAutoLoadedPlan('');
      }
    }).catch(() => null);
    return () => { dead = true; };
  }, [resolvedCode]);

  const run = useCallback(() => {
    setBusy(true);
    const courses = coursesText.split(/[、，,；;\n\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 90);
    fetch('/api/employability', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'studentEligibility', majorKey: resolvedCode, certs, isFresh, isParty, gender, hasLocalHukou,
        sector, includeImported, courses, jobId: jobId || undefined,
      }),
    })
      .then((r) => r.json()).then((d: StudentResp) => { if (d.matchedJobs) setRes(d); })
      .catch(() => null).finally(() => setBusy(false));
  }, [resolvedCode, certs, isFresh, isParty, gender, hasLocalHukou, sector, includeImported, coursesText, jobId]);

  useEffect(() => { if (catalogMajors.length) { const t = setTimeout(run, 200); return () => clearTimeout(t); } }, [run, catalogMajors]);

  const toggleCert = (k: string) => setCerts((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));

  const schoolSet = useMemo(() => new Set(schoolNames), [schoolNames]);
  const schoolOpts = useMemo(() => catalogMajors.filter((m) => schoolSet.has(m.name)), [catalogMajors, schoolSet]);
  const filteredOthers = useMemo(() => catalogMajors.filter((m) => !schoolSet.has(m.name) && (!q || m.name.includes(q) || m.code.includes(q))).slice(0, 120), [catalogMajors, q, schoolSet]);

  const shownJobs = res?.matchedJobs.filter((j) => !onlyExact || j.matchKind === '精确代码命中') || [];
  const maxReason = Math.max(1, ...(res?.excludedByReason.map((r) => r.count) || [1]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/40 px-4 py-3 text-xs text-emerald-900">
        <div className="flex items-center gap-2"><UserCheck size={15} /><strong>学生个人版护城河</strong><span>把「专业、证书、身份」变成硬条件，算你真正能报的岗位，而不是专业平均数。</span></div>
        <Link href="/ocr" className="btn-ghost !py-1 !text-[11px]"><ScanSearch size={12} /> 用 OCR 识别成绩单/证书图片</Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        {/* 输入卡 */}
        <Card className="xl:col-span-4">
          <SectionHeader title="我的条件" sub="修改后自动重算（本地确定性规则）" icon={<GraduationCap size={15} />} />
          <div className="space-y-3 text-xs">
            <div>
              <div className="label mb-1">本科专业</div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="筛选其他专业名称/代码…" className="input mb-1.5 !py-1.5 !text-[11px]" />
              <select value={majorKey} onChange={(e) => setMajorKey(e.target.value)} className="input !py-2">
                {schoolOpts.length > 0 && (
                  <optgroup label="本校 37 专业">
                    {schoolOpts.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
                  </optgroup>
                )}
                <optgroup label="全目录专业">
                  {filteredOthers.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
                </optgroup>
              </select>
            </div>

            <div>
              <div className="label mb-1.5 flex items-center gap-1"><Award size={12} /> 我已有的证书（多选）</div>
              <div className="flex flex-wrap gap-1.5">
                {CERT_OPTIONS.map((c) => {
                  const on = certs.includes(c.key);
                  return (
                    <button key={c.key} onClick={() => toggleCert(c.key)} className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition-all ${on ? 'border-brand-500 bg-brand-600 text-white' : 'border-ink-200 bg-surface text-ink-600 hover:border-brand-300'}`}>
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-2/70 p-3">
              <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={isFresh} onChange={(e) => setIsFresh(e.target.checked)} className="accent-brand-600" /> 应届/择业期</label>
              <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={isParty} onChange={(e) => setIsParty(e.target.checked)} className="accent-brand-600" /> 中共党员</label>
              <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={hasLocalHukou} onChange={(e) => setHasLocalHukou(e.target.checked)} className="accent-brand-600" /> 本地户籍/生源</label>
              <label className="flex items-center gap-1.5">性别
                <select value={gender} onChange={(e) => setGender(e.target.value as 'male' | 'female' | '')} className="input !w-auto !px-1.5 !py-0.5 !text-[11px]">
                  <option value="">不限</option><option value="male">男</option><option value="female">女</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="label mb-1">岗位分层口径</div>
                <select value={sector} onChange={(e) => setSector(e.target.value)} className="input !py-1.5 !text-[11px]">
                  <option value="all">全部统招口径</option>
                  <option value="edu">只看教育教学岗</option>
                  <option value="med">只看医疗卫生岗</option>
                  <option value="mgmt">只看综合管理岗</option>
                  <option value="tech">只看其他专技岗</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className={`flex items-center gap-1.5 text-[11px] ${importCount ? 'cursor-pointer' : 'opacity-50'}`} title={importCount ? '' : '暂无外部导入职位表，可前往「趋势与导入」标签上传国考/省考/往年 xlsx'}>
                  <input type="checkbox" disabled={!importCount} checked={includeImported} onChange={(e) => setIncludeImported(e.target.checked)} className="accent-brand-600" />
                  并入外部导入岗位（{importCount}）
                </label>
              </div>
            </div>

            <div>
              <div className="label mb-1">已修课程（用于演示口径补课建议，可粘贴成绩单课程）</div>
              <textarea value={coursesText} onChange={(e) => setCoursesText(e.target.value)} rows={3} placeholder="如：程序设计基础、数据结构、计算机网络…（不填则只算可报岗位）" className="input w-full !text-[11px]" />
              {autoLoadedPlan && <p className="mt-1 text-[10.5px] text-emerald-700">✓ {autoLoadedPlan}</p>}
            </div>
          </div>
        </Card>

        {/* 结果区 */}
        <div className="space-y-4 xl:col-span-8">
          {!res ? <Card><Loading text="正在按硬条件过滤真实岗位…" /></Card> : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label="专业匹配岗位" value={res.majorMatchedRows} unit="条" tone="brand" hint="已剔除仅限研究生学历的岗位" />
                <StatCard label="我可报的岗位" value={res.eligibleRows} unit="条" tone="green" hint={`合计计划招聘 ${res.eligibleHeadcount} 人`} />
                <StatCard label="精确代码可报" value={res.eligibleBreakdown.exact} unit="条" tone="brand" hint={`专业类扩展 ${res.eligibleBreakdown.classOnly} 条`} />
                <StatCard label="不限专业可报" value={res.eligibleBreakdown.unlimited} unit="条" tone="orange" hint="所有专业均可竞争" />
              </div>
              <p className="px-1 text-[11px] text-ink-400">{res.poolNote}。{res.majorName}（{res.majorCode}）。</p>

              {/* 解锁机会 */}
              <Card>
                <SectionHeader title="投入产出最高：拿下哪项证书 / 身份最能解锁岗位？" sub="精确重算「只多这一条件、其余不变」能多报多少个岗位；点击卡片直接套用该条件" icon={<Sparkles size={15} />} />
                {res.unlockOpportunities.length ? (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {res.unlockOpportunities.slice(0, 6).map((u) => (
                      <button key={u.key} onClick={() => {
                        if (u.key === 'party') setIsParty(true);
                        else if (u.key === 'putonghua') setCerts((c) => Array.from(new Set([...c, 'putonghua', 'putonghua2a'])));
                        else setCerts((c) => Array.from(new Set([...c, u.key])));
                      }} className="rounded-xl border border-brand-100 bg-brand-50/40 p-3 text-left transition-all hover:border-brand-300 hover:bg-brand-50">
                        <div className="flex items-center justify-between"><span className="font-semibold text-ink-900">{u.label}</span><Badge tone="green">+{u.unlockRows} 岗</Badge></div>
                        <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-500">{u.actionHint}</p>
                        <div className="mt-2 text-[10.5px] font-medium text-brand-700">点击套用此条件，模拟可报 {u.afterEligible} 条 →</div>
                      </button>
                    ))}
                  </div>
                ) : <p className="text-xs text-ink-500">当前已具备全部可量化的证书与身份条件（剩余岗位主要受专业目录、服务期或定向条件约束）。</p>}
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <SectionHeader title="专业匹配却被挡在门外的岗位：卡在哪里？" sub={`共 ${res.majorMatchedRows - res.eligibleRows} 条专业对口但因条件不符未纳入（一岗多限制按单项分别计数）`} icon={<Award size={15} />} />
                  <div className="space-y-2.5">
                    {res.excludedByReason.length ? res.excludedByReason.map((r) => (
                      <div key={r.key || r.label}>
                        <div className="mb-1 flex justify-between text-[11.5px]"><span className="text-ink-700">{r.label}</span><span className="font-mono font-semibold text-rose-600">{r.count} 条</span></div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-rose-400" style={{ width: `${Math.max(3, (r.count / maxReason) * 100)}%` }} /></div>
                      </div>
                    )) : <p className="text-xs text-emerald-700">专业匹配岗位全部可报！</p>}
                  </div>
                  {res.softWarnings.length > 0 && (
                    <div className="mt-3 border-t border-ink-100 pt-2.5">
                      <div className="mb-1.5 text-[10.5px] text-ink-400">可报但需核对原文的软条件：</div>
                      <div className="flex flex-wrap gap-1.5">{res.softWarnings.map((s) => <Badge key={s.label} tone="amber">{s.label} · {s.count}</Badge>)}</div>
                    </div>
                  )}
                </Card>

                <Card>
                  <SectionHeader
                    title="个人技能与补课建议（演示岗位口径）"
                    sub="可切换任意演示岗位测算你当前课表的缺口"
                    icon={<GraduationCap size={15} />}
                    extra={
                      <select value={jobId} onChange={(e) => setJobId(e.target.value)} className="input !w-auto !max-w-[210px] !py-1 !text-[11px]">
                        <option value="">自动推荐参照岗位（当前：{res.courseAdvice.targetJob.title}）</option>
                        {jobOpts.map((j) => <option key={j.id} value={j.id}>{j.title}（{j.industry}）</option>)}
                      </select>
                    }
                  />
                  {!res.courseAdvice.hasCourses ? (
                    <div>
                      <p className="text-xs text-ink-500">在左侧填入你已修课程（或先到「校本方案库」导入你专业的课表），即可获得个人技能缺口分析。</p>
                      <Link href="/plans" className="btn-soft mt-3 !text-xs">去导入我的课表 <ArrowRight size={12} /></Link>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="text-xs text-ink-600">当前已修课程对该演示岗位匹配率：<strong className="font-mono text-base text-brand-700">{res.courseAdvice.currentMatchPct}%</strong></div>
                      {res.courseAdvice.recommended.length ? res.courseAdvice.recommended.map((r, i) => (
                        <div key={i} className="flex items-center gap-2 rounded-lg bg-surface-2 p-2.5 text-[11.5px]">
                          <Badge tone="orange">{r.skill}</Badge>
                          <span className="font-medium text-ink-800">{r.course}</span>
                          <span className="ml-auto text-ink-400">{r.isNew ? '新设建议' : `${r.credits} 学分`}</span>
                        </div>
                      )) : <p className="text-xs text-emerald-700">已修课程对该目标技能覆盖良好，建议加强项目实践。</p>}
                      <Link href={`/path?major=${encodeURIComponent(res.majorName)}&job=${encodeURIComponent(res.courseAdvice.targetJob.title)}`} className="btn-ghost mt-2 !text-xs"><Route size={13} /> 生成到「{res.courseAdvice.targetJob.title}」的分学期学习路径</Link>
                    </div>
                  )}
                  <p className="mt-2 text-[10px] leading-relaxed text-ink-400">{res.courseAdvice.note}</p>
                </Card>
              </div>

              {/* 可报岗位表 */}
              <Card pad={false}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-4">
                  <div>
                    <div className="text-sm font-semibold text-ink-900">我能报的真实岗位清单（显示前 {shownJobs.length} 条，共 {res.eligibleRows} 条可报）</div>
                    <div className="text-[11px] text-ink-400">包含本科段匹配方式、岗位来源与限制条件摘录；可点击链接核对人社局/官方公告原文。</div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-600">
                    <input type="checkbox" checked={onlyExact} onChange={(e) => setOnlyExact(e.target.checked)} className="accent-brand-600" /> 只看精确 6 位代码
                  </label>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-surface-2 text-ink-500"><tr><th className="px-3 py-2">单位 / 岗位</th><th className="px-2 py-2">名额</th><th className="px-2 py-2">匹配方式</th><th className="px-2 py-2">来源 / 分层</th><th className="px-2 py-2">其他条件摘录</th><th className="px-2 py-2">链接</th></tr></thead>
                    <tbody>
                      {shownJobs.map((j) => (
                        <tr key={`${j.sourceLabel}-${j.id}`} className="border-t border-ink-50 align-top hover:bg-brand-50/30">
                          <td className="px-3 py-2.5"><div className="font-semibold text-ink-800">{j.unit}</div><div className="text-ink-500">{j.post}</div></td>
                          <td className="px-2 py-2.5 font-mono font-bold text-ink-900">{j.count}</td>
                          <td className="px-2 py-2.5"><Badge tone={j.matchKind === '精确代码命中' ? 'green' : j.matchKind === '专业类扩展命中' ? 'blue' : 'gray'}>{j.matchKind.replace('命中', '')}</Badge></td>
                          <td className="px-2 py-2.5 text-[10.5px] text-ink-500">{j.sourceLabel}<br />{j.sectorLabel}</td>
                          <td className="max-w-[260px] px-2 py-2.5 text-[10.5px] leading-relaxed text-ink-600">
                            {j.other || '—'}
                            {j.softNotes.length > 0 && <div className="mt-0.5 text-amber-600">{j.softNotes.join('；')}</div>}
                          </td>
                          <td className="px-2 py-2.5"><a href={j.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">{j.urlKind === 'row' ? '岗位页' : '公告原页'} <ExternalLink size={10} /></a></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!shownJobs.length && <div className="p-6"><Empty text="当前条件下没有可报岗位（可尝试勾选其他证书或切换分层口径）" /></div>}
              </Card>
              {busy && <div className="text-center text-xs text-brand-600">正在重算个人条件…</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
