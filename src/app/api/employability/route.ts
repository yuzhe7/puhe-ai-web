import { NextRequest } from 'next/server';
import { serverError } from '@/lib/validation';
import {
  moatDetail, moatRanking, moatForCode, qualificationBarriers, schoolMajorNames,
  catalogList, unlimitedJobCount, exactMatchedRowCount, expandedMatchedRowCount, ugJobs,
  SECTOR_OPTIONS, sectorSummary, studentEligibility, trendOverview, majorWarningBoard,
  type JobSector, type StudentProfileInput,
} from '@/lib/job-market';
import { jobCatalog, computeSkillGap, optimizeKnapsack, auditSyllabus, SYLLABUS_SAMPLE, courseSkillFit, jobMatchPercent } from '@/lib/reform-lab';
import { intlBenchmarkList, intlCompare } from '@/lib/intl-compare';
import { buildPrescription } from '@/lib/prescription';
import { majors as coreMajors, courses as coreCourses, skills as coreSkills, jobs as coreJobs } from '@/lib/dataset';
import { listSchoolPlans } from '@/lib/school-plans';
import { listImportedBatches } from '@/lib/job-import-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const sectorArg = (v: unknown): JobSector => (SECTOR_OPTIONS.some((s) => s.key === v) ? v as JobSector : 'all');

function bootPayload() {
  const { jobs, industries } = jobCatalog();
  const plans = listSchoolPlans();
  return {
    schoolMajors: schoolMajorNames(),
    activeSchoolPlanCodes: Array.from(new Set(plans.filter((p) => p.active).map((p) => p.majorCode))),
    curatedMajors: coreMajors.slice(0, 62).map((m) => ({ name: m.name, code: m.code })),
    catalogMajors: catalogList.map(([code, name]) => ({ code, name })),
    jobs, industries,
    publicStats: {
      total: ugJobs.length,
      exactRowTotal: exactMatchedRowCount,
      expandedRowTotal: expandedMatchedRowCount,
      unlimited: unlimitedJobCount,
    },
    sectorOptions: SECTOR_OPTIONS,
    sectorTotals: sectorSummary(),
    moatSchool: moatRanking('school', 'all'),
    moatAll: moatRanking('all', 'all').slice(0, 80),
    barriers: qualificationBarriers(),
    intlList: intlBenchmarkList(),
    syllabusSample: SYLLABUS_SAMPLE,
    importedBatches: listImportedBatches(),
    warningBoard: majorWarningBoard(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const kind = req.nextUrl.searchParams.get('kind') || 'boot';
    const sector = sectorArg(req.nextUrl.searchParams.get('sector'));
    if (kind === 'boot') return Response.json(bootPayload());
    if (kind === 'moat') return Response.json(moatDetail(req.nextUrl.searchParams.get('major') || '计算机科学与技术', sector));
    if (kind === 'trend') return Response.json(trendOverview(req.nextUrl.searchParams.get('majorCode') || undefined));
    return Response.json({ error: '未知 kind' }, { status: 400 });
  } catch (e) {
    return serverError('employability', e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as Record<string, unknown>;
    const kind = str(body.kind, 32);
    if (kind === 'moat') {
      return Response.json(moatDetail(str(body.major) || '计算机科学与技术', sectorArg(body.sector)));
    }
    if (kind === 'moatRankingSector') {
      return Response.json({ school: moatRanking('school', sectorArg(body.sector)), all: moatRanking('all', sectorArg(body.sector)).slice(0, 80) });
    }
    if (kind === 'skillGap') {
      return Response.json(computeSkillGap(str(body.major) || '计算机科学与技术', str(body.jobId) || undefined, str(body.industry) || undefined));
    }
    if (kind === 'knapsack') {
      const budget = Number(body.budget);
      return Response.json(optimizeKnapsack(str(body.jobId) || undefined, budget, str(body.baseMajor) || undefined, { semesterCap: Number(body.semesterCap) || 8 }));
    }
    if (kind === 'syllabusAudit') {
      return Response.json(auditSyllabus(str(body.text, 12000) || SYLLABUS_SAMPLE, str(body.jobId) || undefined));
    }
    if (kind === 'intlCompare') {
      return Response.json(intlCompare(str(body.job) || undefined));
    }
    if (kind === 'prescription') {
      return Response.json(buildPrescription(str(body.major) || '计算机科学与技术', str(body.jobId) || undefined));
    }
    if (kind === 'studentEligibility') {
      const certs = Array.isArray(body.certs) ? (body.certs as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 20) : [];
      const courses = Array.isArray(body.courses) ? (body.courses as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 90) : [];
      const input: StudentProfileInput = {
        majorKey: str(body.majorKey) || str(body.major) || '080902',
        certs, courses,
        isFresh: body.isFresh !== false,
        isParty: body.isParty === true,
        gender: body.gender === 'male' || body.gender === 'female' ? body.gender : '',
        hasLocalHukou: body.hasLocalHukou !== false,
        sector: sectorArg(body.sector),
        includeImported: body.includeImported === true,
      };
      const res = studentEligibility(input);
      // 个人课程对参照岗位的技能缺口建议（演示岗位口径，明确标注）
      let job = coreJobs.find((j) => j.id === body.jobId);
      if (!job) {
        const topPosts = res.matchedJobs.slice(0, 40).map((m) => m.post).join(' ');
        const KW = ['Java','前端','软件','AI','算法','数据','大数据','嵌入式','电气','电网','水利','GIS','BIM','测试','芯片','半导体','智能制造','机器人','储能','光伏','无人机','时空','医学','临床','金融','教育','建造','合规','法律','网络'];
        const kwHits = (title: string) => KW.filter((w) => title.includes(w) && topPosts.includes(w)).length;
        job = [...coreJobs].sort((a, b) => {
          const sa = jobMatchPercent(courses, a) + Math.min(24, kwHits(a.title) * 6);
          const sb = jobMatchPercent(courses, b) + Math.min(24, kwHits(b.title) * 6);
          return sb - sa;
        })[0];
      }
      let recs: { skill: string; course: string; credits: number; fit: number; isNew?: boolean }[] = [];
      if (courses.length) {
        const used = new Set(courses);
        for (const sn of job.skills) {
          const sk = coreSkills.find((s) => s.name === sn);
          if (!sk) continue;
          const bestExisting = courses.reduce((mx, cn) => Math.max(mx, courseSkillFit(cn, sk)), 0);
          if (bestExisting >= 0.65) continue;
          const cand = coreCourses
            .filter((c) => !used.has(c.name))
            .map((c) => ({ course: c.name, credits: c.credits, fit: courseSkillFit(c.name, sk) }))
            .sort((a, b) => b.fit - a.fit)[0];
          if (cand && cand.fit >= 0.5) {
            recs.push({ skill: sn, course: cand.course, credits: cand.credits, fit: +cand.fit.toFixed(2) });
            used.add(cand.course);
          } else {
            recs.push({ skill: sn, course: `${sk.name}专题实训（拟新设）`, credits: 2, fit: +bestExisting.toFixed(2), isNew: true });
          }
          if (recs.length >= 3) break;
        }
      }
      return Response.json({
        ...res,
        courseAdvice: {
          demoCaliber: true,
          targetJob: { id: job.id, title: job.title },
          currentMatchPct: courses.length ? jobMatchPercent(courses, job) : 0,
          hasCourses: courses.length > 0,
          recommended: recs,
          note: '以下补课建议基于主引擎演示岗位技能库（演示口径）测算，与上方「可报岗位数」的统招公开证据口径分开呈现。',
        },
      });
    }
    if (kind === 'trend') {
      return Response.json(trendOverview(str(body.majorCode, 20) || undefined));
    }
    if (kind === 'majorWarnings') {
      return Response.json({ rows: majorWarningBoard() });
    }
    if (kind === 'moatCompare') {
      const sector = sectorArg(body.sector);
      const codes = Array.isArray(body.codes) ? body.codes.map((c) => str(c, 12)).filter(Boolean).slice(0, 37) : [];
      return Response.json({ rows: codes.map((c) => moatForCode(c, sector)) });
    }
    return Response.json({ error: `不支持的 kind：${kind}` }, { status: 400 });
  } catch (e) {
    if (process.env.NODE_ENV !== 'production') {
      return Response.json({ error: String((e as Error)?.message || e), stack: String((e as Error)?.stack || '').split('\n').slice(0, 5) }, { status: 500 });
    }
    return serverError('employability', e);
  }
}
