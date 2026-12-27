/**
 * 《专业课程改革处方单》数据组装：公开证据与主引擎演示口径分栏呈现，不混算。
 * 若该专业存在已启用的「校本培养方案」，课表与改前/改后匹配率优先基于校本方案计算并明确标注。
 */
import { jobs as coreJobs, courses as coreCourses, skills as coreSkills, majors as coreMajors } from './dataset';
import { moatDetail, catalogList, qualificationBarriers } from './job-market';
import { computeSkillGap, jobMatchPercent, buildCourseRoadmap, resolveMajorCoursesWithPlan, type SemesterRoadmapRow, type PrereqIssue } from './reform-lab';
import { excerptFor } from './public-profile';

export interface PrescriptionData {
  meta: {
    name: string; code: string; generatedAt: string;
    courseOrigin: string; isSchool: boolean; url: string;
    majorScopeLabel: string; schoolPlanId: string | null;
    parserVersion: string;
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
    semesterCap: number;
    roadmap: SemesterRoadmapRow[];
    prereqIssues: PrereqIssue[];
  };
  draftForSimulate: {
    majorCode: string; majorName: string; simMajorName: string;
    targetJobTitle: string; jobId: string;
    addCourseNames: string[]; addSkills: string[]; removeCourseNames: string[];
    beforeMatch: number; afterMatch: number; note: string;
  };
  disclaimers: string[];
}

export function buildPrescription(majorKey: string, jobId?: string, semesterCapRaw?: number): PrescriptionData {
  const semesterCap = Math.min(24, Math.max(2, Math.round(Number(semesterCapRaw) || 8)));
  const moat = moatDetail(majorKey);
  const prof = excerptFor(moat.summary.code);
  const name = moat.summary.name;
  const resolved = resolveMajorCoursesWithPlan(majorKey);

  // 选择处方参照岗位：未指定时选与该专业当前有效课程匹配分最高的演示岗位（分数预计算一次）
  let focusJob = coreJobs.find((j) => j.id === jobId || j.title === jobId);
  if (!focusJob) {
    const cList = resolved.courses.length ? resolved.courses : (prof?.courses || []);
    focusJob = coreJobs.map((j) => ({ j, score: jobMatchPercent(cList, j) })).sort((a, b) => b.score - a.score)[0].j;
  }
  const gap = computeSkillGap(majorKey, focusJob.id);

  const baseCourses = gap.courses;
  const afterCourses = Array.from(new Set([...baseCourses, ...gap.addCourses.map((c) => c.name)]));
  const beforeMatch = jobMatchPercent(baseCourses, focusJob);
  const afterMatch = jobMatchPercent(afterCourses, focusJob);

  const courseObj = (cn: string) => coreCourses.find((c) => c.name === cn);
  const addCredits = +gap.addCourses.reduce((s, c) => s + (resolved.creditMap.get(c.name) ?? courseObj(c.name)?.credits ?? c.credits), 0).toFixed(1);
  const addHours = gap.addCourses.reduce((s, c) => s + (resolved.hoursMap.get(c.name) ?? courseObj(c.name)?.hours ?? c.hours), 0);

  const rm = buildCourseRoadmap(baseCourses, resolved.semMap, resolved.creditMap, gap.addCourses, semesterCap);

  // 映射为沙盘可直接接收的草稿参数：
  // - 主引擎已有同名课程 → addedCourses（直接作为课程进入沙盘重算）
  // - 拟新设产业实训模块 → addSkills（取 targetSkill 中主引擎技能名，进入沙盘「新增产业模块」）
  const simMajorObj = coreMajors.find((m) => m.code === moat.summary.code || m.name === name);
  const validSimMajor = (simMajorObj || resolved.major || coreMajors[0]).name;
  const addSkills = Array.from(new Set(
    gap.addCourses.map((c) => c.targetSkill).filter((sn) => coreSkills.some((s) => s.name === sn)),
  )).slice(0, 6);
  const addCourseNames = Array.from(new Set(
    gap.addCourses.map((c) => c.name).filter((n) => coreCourses.some((c) => c.name === n)),
  )).slice(0, 8);

  const barriers = qualificationBarriers()
    .filter((b) => b.kind === '资格/能力')
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4)
    .map((b) => ({ label: b.label, pct: b.pct, jobs: b.jobs }));

  return {
    meta: {
      name, code: moat.summary.code,
      generatedAt: new Date().toISOString().slice(0, 10),
      courseOrigin: gap.courseOrigin,
      isSchool: moat.summary.isSchool,
      url: prof?.url || '',
      majorScopeLabel: moat.summary.isSchool ? '河北水利电力学院公开招生专业' : '教育部本科专业目录收录专业',
      schoolPlanId: resolved.schoolPlanId,
      parserVersion: moat.parserMeta.version,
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
      keepCourses: gap.keepCourses.length ? gap.keepCourses : baseCourses.slice(0, 6).map((cn) => ({ name: cn, credits: resolved.creditMap.get(cn) ?? courseObj(cn)?.credits ?? 2, hours: resolved.hoursMap.get(cn) ?? courseObj(cn)?.hours ?? 32, skills: [] })),
      addCourses: gap.addCourses,
      reviewCourses: gap.reviewCourses,
      vacuumSkills: gap.points.filter((p) => p.quadrant === '真空带').sort((a, b) => b.x - a.x).slice(0, 5).map((p) => ({ name: p.name, x: p.x, y: p.y, mentions: p.mentions })),
      beforeMatch, afterMatch, addCredits, addHours,
      semesterCap: rm.semesterCap, roadmap: rm.semesters, prereqIssues: rm.issues,
    },
    draftForSimulate: {
      majorCode: moat.summary.code, majorName: name, simMajorName: validSimMajor,
      targetJobTitle: focusJob.title, jobId: focusJob.id,
      addCourseNames, addSkills, removeCourseNames: [],
      beforeMatch, afterMatch,
      note: `来自处方单：目标岗位「${focusJob.title}」，拟增 ${gap.addCourses.length} 门课/模块（其中 ${addCourseNames.length} 门已入主引擎课程库可直接排入沙盘，${addSkills.length} 项映射为产业模块）。${simMajorObj ? '' : ` 注：主引擎沙盘无「${name}」同名基底，已回退到最接近的主引擎演示专业「${validSimMajor}」。`}`,
    },
    disclaimers: [
      '公开证据口径：岗位数据取自石家庄 2026 年事业单位公开招聘岗位信息表（本地离线快照 2,371 条），仅统计公告「本科」专业要求段的 6 位专业代码与括号内 4 位专业类代码；「不限专业」岗位单独列出，不摊入本专业指标。',
      resolved.schoolPlanId
        ? `课程来源：本处方单优先采用已导入并启用的校本培养方案（共 ${baseCourses.length} 门课程）。若该方案由文本/OCR 自动解析生成，学分学时未在原文显式标出的条目已按课程库或类型规则估算，正式执行前须由教研室核对原件。`
        : '课程来源：本校专业取自学校招生网公开专业介绍所列主要课程（官网仅列主要课程，非完整培养方案）；非本校专业若无公开摘录则按目录门类规则推算，卡片与正文已标注。导入真实校本培养方案后，本单将自动切换为校本课表计算。',
      '改革模拟口径：技能缺口与「改前/改后岗位匹配率」基于本地演示岗位库与课程—技能确定性契合算法（courseSkillFit，字二元余弦+别名子串+已登记知识点自身别名对齐）计算，用于方案预演与讨论，不等同于真实毕业生就业结果。',
      `排课约束口径：8 学期路线图按「单学期新增学分上限 ${semesterCap} 学分（第 2–7 学期）+ 显式先修关系优先前置」排布；现有课程学期在导入课表未注明学期时按课程层级推断，需结合实际开课学期核对。`,
      '处方单中「学时复核」课程仅表示与当前目标岗位群词面/知识点直接关联较弱，公共基础课、通识课与长线基础理论不可仅凭单一岗位词频删减。',
    ],
  };
}
