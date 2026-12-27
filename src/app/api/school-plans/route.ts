import { NextRequest } from 'next/server';
import { listSchoolPlans, saveSchoolPlan, updateSchoolPlan, getActiveSchoolPlan } from '@/lib/school-plans';
import { parseCoursesFromText } from '@/lib/course-meta';
import { schoolMajorNames, catalogList } from '@/lib/job-market';
import { ingestDocument } from '@/lib/rag';
import { checkRateLimit, clientIp, rateLimitResponse, serverError } from '@/lib/validation';
import school from '../../../../public/evidence/school.json';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const major = req.nextUrl.searchParams.get('major') || undefined;
    const schoolExcerptMajors = schoolMajorNames().map((n) => ({
      name: n,
      code: catalogList.find(([, nn]) => nn === n)?.[0] || '',
      coursesText: (school as Record<string, string[]>)[n]?.[1] || '',
      url: (school as Record<string, string[]>)[n]?.[0] || '',
    }));
    return Response.json({ plans: listSchoolPlans(major), active: major ? getActiveSchoolPlan(major) : null, schoolExcerptMajors });
  } catch (e) {
    return serverError('school-plans', e);
  }
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`school-plans:${clientIp(req.headers)}`, 60);
  if (!rl.ok) return rateLimitResponse(rl.retryAfter);
  try {
    const body = await req.json() as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : 'save';
    if (action === 'preview') {
      const text = String(body.text || '').slice(0, 80_000);
      return Response.json(parseCoursesFromText(text));
    }
    if (action === 'activate' || action === 'deactivate' || action === 'delete') {
      const ok = updateSchoolPlan(String(body.id || ''), action);
      return ok ? Response.json({ ok: true }) : Response.json({ error: '方案不存在' }, { status: 404 });
    }
    const majorKey = String(body.majorKey || '').slice(0, 40);
    if (!majorKey) return Response.json({ error: '请指定专业' }, { status: 400 });
    const plan = saveSchoolPlan({
      majorKey,
      title: typeof body.title === 'string' ? body.title.slice(0, 60) : undefined,
      text: typeof body.text === 'string' ? body.text.slice(0, 80_000) : undefined,
      courses: Array.isArray(body.courses) ? (body.courses as never[]) : undefined,
      source: typeof body.source === 'string' ? body.source : '文本粘贴',
      activate: body.activate !== false,
    });
    // 同步切片入库 RAG，让 Copilot 能检索到刚导入的校本课表
    try {
      ingestDocument(`校本培养方案/${plan.majorName}`, `${plan.majorName}（专业代码 ${plan.majorCode}）校本培养方案，来源：${plan.source}。主要课程：${plan.courses.map((c) => `${c.name}（${c.credits}学分/${c.hours}学时）`).join('、')}。`, '培养方案');
    } catch { /* RAG 入库失败不影响方案保存 */ }
    return Response.json({ ok: true, plan, active: getActiveSchoolPlan(plan.majorCode) });
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || '保存失败' }, { status: 400 });
  }
}
