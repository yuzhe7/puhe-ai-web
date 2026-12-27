import { getLlmConfig, llmComplete } from '@/lib/ai/llm';
import { checkRateLimit, clientIp, rateLimitResponse } from '@/lib/validation';
import { NextRequest } from 'next/server';
import {
  MODULE_HOURS, listMajors, listJobs, curriculumOf, moduleCandidates, baselinePlan, simulate, optimizeReform, buildReformScenarios, validateReformPlan,
} from '@/lib/simulator';
import type { SimPlan } from '@/lib/simulator';
import {
  LIMITS, safeNumber, validMajor, validJob, validHours, validModules, validRemoved, serverError,
} from '@/lib/validation';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const major = validMajor(req.nextUrl.searchParams.get('major'));
  const job = validJob(req.nextUrl.searchParams.get('job'));
  return Response.json({
    majors: listMajors(), jobs: listJobs(),
    curriculum: curriculumOf(major), modules: moduleCandidates(major, job),
    baseline: baselinePlan(major, job),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as Record<string, unknown>;
    if (!body || typeof body !== 'object') return Response.json({ error: '请求体格式错误' }, { status: 400 });
    const major = validMajor(body.major);
    const targetJob = validJob(body.targetJob);
    const budget = Math.round(safeNumber(body.budget, 0, LIMITS.BUDGET_MAX, 48));
    const optimize = body.optimize === true;

    if (body.scenarios === true) {
      const scenarios = buildReformScenarios(major, targetJob, body.budget === undefined ? undefined : budget).map((scenario) => ({
        ...scenario,
        result: simulate(scenario.optimization.plan),
      }));
      return Response.json({ scenarios });
    }

    // 所有外部可控数组/数值先收敛到白名单与有限区间，杜绝 NaN 指标与学时溢出
    const base = baselinePlan(major, targetJob);
    let plan: SimPlan = {
      ...base,
      hours: { ...base.hours, ...validHours(body.hours, major) },
      modules: validModules(body.modules),
      removed: validRemoved(body.removed, major),
    };
    let trace: string[] = [];
    let optimization: ReturnType<typeof optimizeReform> | null = null;
    if (optimize) {
      optimization = optimizeReform(major, targetJob, { extraHoursBudget: budget, initialPlan: plan });
      plan = optimization.plan;
      trace = optimization.trace;
    }
    const result = simulate(plan);
    const violations = optimization?.violations ?? validateReformPlan(plan, budget);
    // 兜底：任何一路出现非有限数值都拒绝返回，而不是把 NaN 推给前端渲染
    if (Object.values(result.after).some((v) => typeof v === 'number' && !Number.isFinite(v))) {
      return Response.json({ error: '模拟结果包含非有限数值，已拒绝返回', code: 'INVALID_METRICS' }, { status: 500 });
    }
    if (body.curriculum === true) {
      const rows = result.courseRows.map(c => '- '+c.name+' · '+c.hours+' 学时（'+c.action+'）');
      const missing = result.skillRows.filter(s=>s.after<45).map(s=>s.name);
      const markdown = [
        '# '+major+' · 培养方案草案', '教学演示样本，仅供教研复核。',
        '## 培养目标', '面向'+targetJob+'，通过项目交付验证 '+result.skillRows.map(s=>s.name).join('、')+'。',
        '## 课程安排', ...rows, ...plan.modules.map(m=>'- 新增模块 · '+m+' · '+MODULE_HOURS+' 学时'),
        '合计 '+result.after.totalHours+' 学时，匹配度 '+result.before.match+' → '+result.after.match+' 分。',
        '约束检查：'+(violations.join('；')||'通过'),
        '## 评价与改进', ...result.skillRows.map(s=>'- '+s.name+'（覆盖 '+s.after+'%） · '+s.coveredBy+'，'+(s.after<45?'安排专项实训并复核作品。':'通过项目演示和答辩验收。')),
        '优先复核：'+(missing.join('、')||'无低于 45% 的技能。'),
      ].join('\n');
      if(body.ai !== true) return Response.json({markdown});
      const rl = checkRateLimit('curriculum:'+clientIp(req.headers), 6);
      if(!rl.ok) return rateLimitResponse(rl.retryAfter);
      const cfg=getLlmConfig();
      if(!cfg) return Response.json({markdown:markdown+'\n\n未配置模型，已采用本地方案。'});
      try {
        const advice=await llmComplete(cfg,'你是高校课程负责人。按给定草案写中文分阶段教学任务、项目和验收标准，禁止修改学时或编造数据。',markdown,req.signal);
        return Response.json({markdown:markdown+(advice?'\n\n## AI 教学建议（待复核）\n'+advice:'\n\n模型未返回内容，已保留本地方案。')});
      } catch { return Response.json({markdown:markdown+'\n\n模型调用失败，已保留本地方案。'}); }
    }
    return Response.json({ plan, trace, result, optimization, violations });
  } catch (e) {
    return serverError('simulate', e);
  }
}
