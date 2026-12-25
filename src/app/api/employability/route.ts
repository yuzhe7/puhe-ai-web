import { NextRequest } from 'next/server';
import { serverError } from '@/lib/validation';
import {
  moatDetail, moatRanking, moatForCode, qualificationBarriers, schoolMajorNames,
  catalogList, unlimitedJobCount, exactMatchedRowCount, expandedMatchedRowCount, ugJobs,
} from '@/lib/job-market';
import { jobCatalog, computeSkillGap, optimizeKnapsack, auditSyllabus, SYLLABUS_SAMPLE } from '@/lib/reform-lab';
import { intlBenchmarkList, intlCompare } from '@/lib/intl-compare';
import { buildPrescription } from '@/lib/prescription';
import { majors as coreMajors } from '@/lib/dataset';

export const runtime = 'nodejs';

const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');

function bootPayload() {
  const { jobs, industries } = jobCatalog();
  return {
    schoolMajors: schoolMajorNames(),
    curatedMajors: coreMajors.map((m) => ({ name: m.name, code: m.code })),
    catalogMajors: catalogList.map(([code, name]) => ({ code, name })),
    jobs, industries,
    publicStats: {
      total: ugJobs.length,
      exactRowTotal: exactMatchedRowCount,
      expandedRowTotal: expandedMatchedRowCount,
      unlimited: unlimitedJobCount,
    },
    moatSchool: moatRanking('school'),
    moatAll: moatRanking('all').slice(0, 80),
    barriers: qualificationBarriers(),
    intlList: intlBenchmarkList(),
    syllabusSample: SYLLABUS_SAMPLE,
  };
}

export async function GET(req: NextRequest) {
  try {
    const kind = req.nextUrl.searchParams.get('kind') || 'boot';
    if (kind === 'boot') return Response.json(bootPayload());
    if (kind === 'moat') return Response.json(moatDetail(req.nextUrl.searchParams.get('major') || '计算机科学与技术'));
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
      return Response.json(moatDetail(str(body.major) || '计算机科学与技术'));
    }
    if (kind === 'skillGap') {
      return Response.json(computeSkillGap(str(body.major) || '计算机科学与技术', str(body.jobId) || undefined, str(body.industry) || undefined));
    }
    if (kind === 'knapsack') {
      const budget = Number(body.budget);
      return Response.json(optimizeKnapsack(str(body.jobId) || undefined, budget, str(body.baseMajor) || undefined));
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
    if (kind === 'moatCompare') {
      const codes = Array.isArray(body.codes) ? body.codes.map((c) => str(c, 12)).filter(Boolean).slice(0, 37) : [];
      return Response.json({ rows: codes.map((c) => moatForCode(c)) });
    }
    return Response.json({ error: `不支持的 kind：${kind}` }, { status: 400 });
  } catch (e) {
    if (process.env.NODE_ENV !== 'production') {
      return Response.json({ error: String((e as Error)?.message || e), stack: String((e as Error)?.stack || '').split('\n').slice(0, 5) }, { status: 500 });
    }
    return serverError('employability', e);
  }
}
