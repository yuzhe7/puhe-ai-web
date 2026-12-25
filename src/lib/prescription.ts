/**
 * 《专业课程改革处方单》数据组装：公开证据与主引擎演示口径分栏呈现，不混算。
 */
import { jobs as coreJobs, courses as coreCourses } from './dataset';
import { moatDetail, catalogList, qualificationBarriers } from './job-market';
import { computeSkillGap, jobMatchPercent } from './reform-lab';
import { profileFor } from './public-profile';

export interface PrescriptionData {
  meta: {
    name: string; code: string; generatedAt: string;
    courseOrigin: string; isSchool: boolean; url: string;
    majorScopeLabel: string;
  };
  publicEvidence: {
    exactJobs: number; expandedJobs: number; classOnlyJobs: number;
    units: number; headcount: number; avgAccepted: number;
    moatScore: number | null; tagsTop: string[];
    sampleJobs: { id: string; unit: string; post: string; degree: string; count: number; majorReq: string; other: string; exact: boolean; url: string }[];
    unlimitedTotal: number;
    barriersHint: { label: string; pct: number; jobs: number }[];
  };
  demoReform: {
    targetJob: { id: string; title: string; industry: string; salary: string };
    xMean: number; yThreshold: number; summary: ReturnType<typeof computeSkillGap>['summary'];
    keepCourses: { name: string; credits: number; hours: number; skills: string[] }[];
    addCourses: { name: string; credits: number; hours: number; reason: string; targetSkill: string; isNewModule?: boolean; fit?: number }[];
    reviewCourses: { name: string; credits: number | null; hours: number | null; reason: string }[];
    vacuumSkills: { name: string; x: number; y: number; mentions: number }[];
    beforeMatch: number; afterMatch: number;
    addCredits: number; addHours: number;
  };
  disclaimers: string[];
}

export function buildPrescription(majorKey: string, jobId?: string): PrescriptionData {
  const moat = moatDetail(majorKey);
  const prof = profileFor(moat.summary.code);
  const name = moat.summary.name;

  // 选择处方参照岗位：未指定时选与该专业主引擎课程匹配分最高的演示岗位
  let focusJob = coreJobs.find((j) => j.id === jobId || j.title === jobId);
  if (!focusJob) {
    const cList = prof?.courses || [];
    focusJob = [...coreJobs].sort((a, b) => jobMatchPercent(cList, b) - jobMatchPercent(cList, a))[0];
  }
  const gap = computeSkillGap(majorKey, focusJob.id);

  const baseCourses = gap.courses;
  const afterCourses = Array.from(new Set([...baseCourses, ...gap.addCourses.map((c) => c.name)]));
  const beforeMatch = jobMatchPercent(baseCourses, focusJob);
  const afterMatch = jobMatchPercent(afterCourses, focusJob);

  const courseObj = (cn: string) => coreCourses.find((c) => c.name === cn);
  const addCredits = +gap.addCourses.reduce((s, c) => s + (courseObj(c.name)?.credits ?? c.credits), 0).toFixed(1);
  const addHours = gap.addCourses.reduce((s, c) => s + (courseObj(c.name)?.hours ?? c.hours), 0);

  const pair = catalogList.find(([c]) => c === moat.summary.code);
  const barriers = qualificationBarriers()
    .filter((b) => b.kind === '资格/能力')
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4)
    .map((b) => ({ label: b.label, pct: b.pct, jobs: b.jobs }));

  void pair;
  return {
    meta: {
      name, code: moat.summary.code,
      generatedAt: new Date().toISOString().slice(0, 10),
      courseOrigin: gap.courseOrigin,
      isSchool: moat.summary.isSchool,
      url: prof?.url || '',
      majorScopeLabel: moat.summary.isSchool ? '河北水利电力学院公开招生专业' : '教育部本科专业目录收录专业',
    },
    publicEvidence: {
      exactJobs: moat.summary.exactJobs,
      expandedJobs: moat.summary.expandedJobs,
      classOnlyJobs: moat.summary.classOnlyJobs,
      units: moat.summary.units,
      headcount: moat.summary.headcount,
      avgAccepted: moat.summary.avgAccepted,
      moatScore: moat.summary.moatScore,
      tagsTop: moat.summary.tagsTop,
      sampleJobs: moat.sampleJobs.slice(0, 8).map(({ id, unit, post, degree, count, majorReq, other, exact, url }) => ({ id, unit, post, degree, count, majorReq, other, exact, url })),
      unlimitedTotal: moat.unlimitedCount,
      barriersHint: barriers,
    },
    demoReform: {
      targetJob: { id: focusJob.id, title: focusJob.title, industry: focusJob.industry, salary: focusJob.salary },
      xMean: gap.xMean, yThreshold: gap.yThreshold, summary: gap.summary,
      keepCourses: gap.keepCourses.length ? gap.keepCourses : baseCourses.slice(0, 6).map((cn) => ({ name: cn, credits: courseObj(cn)?.credits ?? 2, hours: courseObj(cn)?.hours ?? 32, skills: [] })),
      addCourses: gap.addCourses,
      reviewCourses: gap.reviewCourses,
      vacuumSkills: gap.points.filter((p) => p.quadrant === '真空带').sort((a, b) => b.x - a.x).slice(0, 5).map((p) => ({ name: p.name, x: p.x, y: p.y, mentions: p.mentions })),
      beforeMatch, afterMatch, addCredits, addHours,
    },
    disclaimers: [
      '公开证据口径：岗位数据取自石家庄 2026 年事业单位公开招聘岗位信息表（本地离线快照 2,371 条），仅统计公告「本科」专业要求段的 6 位专业代码与括号内 4 位专业类代码；「不限专业」岗位单独列出，不摊入本专业指标。',
      '课程来源：本校专业取自学校招生网公开专业介绍所列主要课程（官网仅列主要课程，非完整培养方案）；非本校专业若无公开摘录则按目录门类规则推算，卡片与正文已标注。',
      '改革模拟口径：技能缺口与「改前/改后岗位匹配率」基于本地演示岗位库与课程—技能确定性契合算法（courseSkillFit，字二元余弦+别名子串+已登记知识点对齐）计算，用于方案预演与讨论，不等同于真实毕业生就业结果。',
      '处方单中「学时复核」课程仅表示与当前目标岗位群词面/知识点直接关联较弱，公共基础课、通识课与长线基础理论不可仅凭单一岗位词频删减。',
    ],
  };
}
