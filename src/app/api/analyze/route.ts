import { NextRequest } from 'next/server';
import { similarityMatrix, competencyDiagnosis, knowledgeGaps, buildGraph, layerNames } from '@/lib/graph';
import { majors, courses, jobs, skills, knowledgePoints, demoStats } from '@/lib/dataset';
import { coursesInScope, majorsInScope, scopeLabel } from '@/lib/data-scope';
import type { DataScope } from '@/lib/data-scope';
import {
  validCourse, validLayer, validSides, validScope, safeString,
  checkRateLimit, clientIp, rateLimitResponse, serverError,
} from '@/lib/validation';

export const runtime = 'nodejs';

const ALLOWED = new Set(['overview', 'similarity', 'competency', 'gap', 'graph', 'catalog']);
const scopeFields = (scope: DataScope) => ({ scope, scopeLabel: scopeLabel(scope) });

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`analyze:${clientIp(req.headers)}`, 120);
  if (!rl.ok) return rateLimitResponse(rl.retryAfter);
  try {
    const raw = await req.json() as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') return Response.json({ error: '请求体格式错误' }, { status: 400 });
    const kind = safeString(raw.kind, 32, 'overview');
    if (!ALLOWED.has(kind)) return Response.json({ error: `不支持的分析类型：${kind}` }, { status: 400 });

    // 诊断默认本校；全国观察池分析必须显式 scope=all。
    const scope = validScope(raw.scope, 'school');
    const scopedMajors = majorsInScope(scope);
    const scopedCourses = coursesInScope(scope);
    const requestedMajor = safeString(raw.focusMajor, 60);
    const major = scopedMajors.find((m) => m.name === requestedMajor)?.name
      || scopedMajors.find((m) => m.name === '计算机科学与技术')?.name
      || scopedMajors[0]?.name || '';
    const requestedCourse = validCourse(raw.course);
    const course = scopedCourses.find((c) => c.name === requestedCourse)?.name
      || scopedCourses.find((c) => c.name === '数据结构')?.name
      || scopedCourses[0]?.name || '';

    if (kind === 'overview') {
      const courseNames = new Set(scopedCourses.map((c) => c.name));
      const scopedKpCount = knowledgePoints.filter((k) => k.courseNames.some((n) => courseNames.has(n))).length;
      return Response.json({
        ...scopeFields(scope),
        stats: { ...demoStats, sampledMajors: scopedMajors.length, courseCount: scopedCourses.length, knowledgePointCount: scopedKpCount },
        majorNames: scopedMajors.slice(0, 10).map((m) => m.name),
        topRisk: similarityMatrix(scope).filter((c) => c.a !== c.b).sort((a, b) => b.score - a.score).slice(0, 6),
        competency: competencyDiagnosis(),
        gaps: knowledgeGaps(course, { scope }),
      });
    }
    if (kind === 'similarity') return Response.json({ ...scopeFields(scope), rows: similarityMatrix(scope), majors: scopedMajors.map((m) => m.name) });
    if (kind === 'competency') return Response.json({ ...scopeFields(scope), major, rows: competencyDiagnosis(major) });
    if (kind === 'gap') return Response.json({ ...scopeFields(scope), course, rows: knowledgeGaps(course, { scope }) });
    if (kind === 'catalog') {
      return Response.json({
        ...scopeFields(scope),
        majors: scopedMajors.map((m) => ({ name: m.name, college: m.college, category: m.category })),
        courses: scopedCourses.map((c) => ({ name: c.name, hours: c.hours, credits: c.credits, category: c.category })),
        jobs: jobs.map((j) => ({ title: j.title, count: j.count, salary: j.salary, industry: j.industry })),
        skills: skills.map((s) => ({ name: s.name, demand: s.demand, trend: s.trend })),
      });
    }
    const layer = validLayer(raw.layer);
    const sides = validSides(raw.sides);
    return Response.json({
      ...scopeFields(scope), layer, layerName: layerNames[layer], focusMajor: major,
      graph: buildGraph(layer, sides, major, scope),
    });
  } catch (e) {
    return serverError('analyze', e);
  }
}
