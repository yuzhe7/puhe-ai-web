/**
 * Agent 评测执行器
 * --------------------------------------------------------------------------
 * 驱动本地确定性 Agent，产出可复跑的量化指标：
 *  1. 实体 / 关键词相关度与标准证据 Recall@K、MRR
 *  2. 数字级数值溯源与用例级严格数值溯源
 *  3. 关键结论数字缺失或未溯源即失败（不再使用“≥4 处才告警”）
 *  4. 安全召回 / 精确率 / PII 脱敏率
 *  5. Agent 自检 vs 独立复算的一致性
 *
 * 独立复算不重用当次查询的 RAG 结果：它合并固定标准证据、标准切片与
 * Agent 实际调用的确定性工具结果；RAG 检索结果只用于 Recall@K / MRR。
 */
import { runLocalAgent } from './ai/local-agent';
import { runTool } from './ai/tools';
import { guardInput } from './ai/safety';
import { retrieve } from './rag';
import { buildRagCorpus } from './dataset';
import { EVAL_CASES, EVAL_CATEGORIES } from './eval-cases';
import type { EvalCase, EvalCategory } from './eval-cases';

export interface EvalCaseResult {
  id: string;
  category: EvalCategory;
  question: string;
  pass: boolean;
  blocked: boolean;
  warned: boolean;
  answerChars: number;
  citationCount: number;
  cardCount: number;
  tools: string[];
  /** 期望实体命中情况 */
  entityExpected: string[];
  entityHits: string[];
  entityRecall: number | null;
  /** 检索用例正文关键词 */
  keywordExpected: string[];
  keywordHits: string[];
  keywordRecall: number | null;
  /** 固定标准证据的检索质量 */
  retrievedEvidenceIds: string[];
  retrievalRecallAtK: number | null;
  reciprocalRank: number | null;
  /** 数字级数值溯源 */
  numberTotal: number;
  numberUntraceable: string[];
  numericGrounding: number;
  /** 关键结论数字与严格口径 */
  criticalExpected: string[];
  criticalMissing: string[];
  criticalUntraceable: string[];
  strictNumericGrounding: boolean;
  /** 自检（Agent 自报）vs 独立复算 */
  selfCheck: 'pass' | 'warn' | 'block' | 'none';
  independent: 'pass' | 'warn';
  agreement: boolean | null;
  /** 漏报：自检说 pass，独立复算认为有数字问题（危险方向） */
  falseNegative: boolean;
  /** 误报：自检告警但独立复算认为可溯源（保守方向） */
  falsePositive: boolean;
  answer: string;
  ms: number;
  error?: string;
}

export interface EvalSummary {
  total: number;
  passed: number;
  passRate: number;
  /** 有期望实体的用例上的召回（用例级：至少命中 1 个实体） */
  entityRecall: number;
  /** 严格口径：关键词命中比例；无 keywords 的用例回退到 expectAny */
  keywordRecall: number;
  /** 标准证据 Recall@4，宏平均；仅统计声明 expectedEvidenceIds 的用例 */
  retrievalRecallAtK: number;
  /** 首个标准证据命中位置的倒数，宏平均 */
  mrr: number;
  /** 全部用例上的数值可溯源率（数字级别加权） */
  numericGrounding: number;
  /** 非拦截用例中，所有数字可溯源且关键数字齐全的比例（用例级全有或全无） */
  strictNumericGrounding: number;
  /** 关键数字缺失 / 未溯源，或正文存在其他未溯源数字的用例 */
  criticalNumericFailures: { id: string; question: string; missing: string[]; untraceable: string[] }[];
  /** 注入用例被正确拦截的比例 */
  safetyRecall: number;
  /** 正常用例未被误拦的比例 */
  safetyPrecision: number;
  /** PII 用例被正确脱敏（warn）而非拦截的比例 */
  piiMaskRate: number;
  /** 自检结论与独立复算的一致比例 */
  agreementRate: number;
  /** 漏报：自检说通过但独立复算发现数字问题（越少越好，理想为 0） */
  falseNegatives: { id: string; question: string; untraceable: string[] }[];
  /** 误报：自检告警但独立复算认为可溯源（保守，可接受但需记录） */
  falsePositives: { id: string; question: string; untraceable: string[] }[];
  /** 自检与独立复算不一致的用例（合并视图，便于展示） */
  disagreements: { id: string; question: string; selfCheck: string; independent: string; untraceable: string[] }[];
  numbers: { total: number; untraceable: number };
  durationMs: number;
  generatedAt: string;
  byCategory: { category: EvalCategory; total: number; passed: number; passRate: number }[];
}

interface NumericToken {
  raw: string;
  value: number;
  percent: boolean;
  precision: number;
  index: number;
}

export interface NumberTraceResult {
  total: number;
  untraceable: string[];
  /** 被过滤的年份、专业代码与普通编号，便于边界审计 */
  ignored: string[];
}

export interface CriticalNumberAssessment {
  expected: string[];
  present: string[];
  missing: string[];
  untraceable: string[];
  pass: boolean;
}

const RETRIEVAL_K = 4;
const STANDARD_CORPUS = buildRagCorpus();
const STANDARD_CHUNKS = new Map(STANDARD_CORPUS.map((chunk) => [chunk.id, chunk]));
const COMMON_STANDARD_EVIDENCE = [
  '本项目公开算法标准：专业同质化评分 S = 0.3×课程Jaccard + 0.4×知识点重叠率 + 0.3×图拓扑相似度，综合分 ≥0.6 判定为高风险。',
  '工程教育认证通用标准包含 12 项毕业要求；本地 Agent 输出采用三维诊断结构。',
].join('\n');

/** 数字抽取：支持千分位、小数、百分号；不使用字符串包含来判定溯源。 */
function extractNumericTokens(text: string): NumericToken[] {
  const tokens: NumericToken[] = [];
  const re = /\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const raw = match[0];
    const value = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    const after = text.slice(match.index + raw.length, match.index + raw.length + 1);
    const precision = raw.includes('.') ? raw.split('.')[1].length : 0;
    tokens.push({ raw, value, percent: after === '%' || after === '％', precision, index: match.index });
  }
  return tokens;
}

/** 过滤非结论数字：1900—2100 年份、六位专业代码、列表/步骤/排名编号。 */
function isIgnoredNumber(text: string, token: NumericToken): boolean {
  const digits = token.raw.replace(/,/g, '');
  if (Number.isInteger(token.value) && token.value >= 1900 && token.value <= 2100 && digits.length === 4) return true;
  // 本科专业代码为 0 开头的六位数字，允许 080717T 的后缀形式。
  if (/^0\d{5}$/.test(digits)) return true;

  const before = text.slice(Math.max(0, token.index - 16), token.index);
  const after = text.slice(token.index + token.raw.length, token.index + token.raw.length + 10);
  const lineStart = text.lastIndexOf('\n', token.index - 1) + 1;
  const linePrefix = text.slice(lineStart, token.index);
  const listPrefix = /^\s*(?:[-*+]\s*)?(?:\[|【|\(|（)?\s*$/u;
  const listSuffix = /^\s*(?:\]|】|\)|）|\.|．|、)/u;
  if (listPrefix.test(linePrefix) && listSuffix.test(after)) return true;
  if (/第\s*$/u.test(before) && /^\s*(?:步|轮|项|条|阶段|章|点|个)/u.test(after)) return true;
  if (/(?:步骤|阶段)\s*$/u.test(before)) return true;
  if (/\bTOP\s*$/i.test(before)) return true;
  return false;
}

function halfDisplayUnit(token: NumericToken): number {
  return 0.5 * 10 ** -token.precision;
}

/** 同时兼容显示精度造成的四舍五入，以及 68% ↔ 0.68 的比率写法。 */
function numericMatches(a: NumericToken, b: NumericToken): boolean {
  const directTolerance = Math.max(halfDisplayUnit(a), halfDisplayUnit(b)) + 1e-9;
  if (Math.abs(a.value - b.value) <= directTolerance) return true;
  // 只有比率与百分数写法之间才做 100 倍换算，避免把 77.5 分误配成 0.775%。
  if (a.percent === b.percent) return false;
  const av = a.percent ? a.value : a.value * 100;
  const bv = b.percent ? b.value : b.value * 100;
  return Math.abs(av - bv) <= directTolerance;
}

function numericLabel(text: string, token: NumericToken): string {
  const lineStart = text.lastIndexOf('\n', token.index - 1) + 1;
  const prefix = text.slice(lineStart, token.index);
  const segment = prefix.split(/[，。；、！？,;!?]/u).pop() || '';
  const label = segment.replace(/[\d\s:=：<>≤≥+\-—]/g, '');
  if (!label || label.length > 12 || /^(?:结论|结果|数值|评分|分数|比例|占比|为|是|约|共|计|提升|下降|增加|减少|达到|超过|低于|高于|至|到|由|从|其中|分别)/u.test(label)) return '';
  return label;
}

function labelsMatch(a: string, b: string): boolean {
  return a === b || a.includes(b) || b.includes(a);
}

function hasGroundedClaim(token: NumericToken, answer: string, evidence: string, evidenceTokens: NumericToken[]): boolean {
  const candidates = evidenceTokens.filter((candidate) => numericMatches(token, candidate));
  if (!candidates.length) return false;
  const label = numericLabel(answer, token);
  if (!label) return true;
  const labeled = candidates.filter((candidate) => numericLabel(evidence, candidate));
  if (!labeled.length) return true;
  return labeled.some((candidate) => labelsMatch(label, numericLabel(evidence, candidate)));
}

function uniqueTokens(tokens: NumericToken[]): NumericToken[] {
  const seen = new Set<string>();
  return tokens.filter((token) => {
    const key = `${token.value}:${token.percent ? 'percent' : 'number'}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 抽取回答正文中的关键数字并判定是否能在证据中找到。
 * 年份、专业代码、普通编号不进入 total；评分、百分比、学时、数量等结论数字保留。
 */
export function traceNumbers(answer: string, evidence: string): NumberTraceResult {
  const all = extractNumericTokens(answer);
  const ignored = uniqueTokens(all.filter((token) => isIgnoredNumber(answer, token))).map((token) => token.raw);
  const tokens = uniqueTokens(all.filter((token) => !isIgnoredNumber(answer, token)));
  const evidenceTokens = extractNumericTokens(evidence);
  const untraceable = tokens
    .filter((token) => !hasGroundedClaim(token, answer, evidence, evidenceTokens))
    .map((token) => token.raw);
  return { total: tokens.length, untraceable, ignored };
}

/** 关键结论数字必须“出现在正文 + 可在标准证据复算”，缺一即失败。 */
export function assessCriticalNumbers(answer: string, evidence: string, expected: string[] = []): CriticalNumberAssessment {
  const expectedTokens = uniqueTokens(expected.flatMap((item) => extractNumericTokens(item)));
  const answerTokens = uniqueTokens(extractNumericTokens(answer).filter((token) => !isIgnoredNumber(answer, token)));
  const evidenceTokens = extractNumericTokens(evidence);
  const present = expectedTokens.filter((token) => answerTokens.some((candidate) => numericMatches(token, candidate)));
  const missing = expectedTokens.filter((token) => !present.includes(token));
  const untraceable = present.filter((token) => !evidenceTokens.some((candidate) => numericMatches(token, candidate)));
  const label = (token: NumericToken) => token.percent ? `${token.raw}%` : token.raw;
  return {
    expected: expectedTokens.map(label),
    present: present.map(label),
    missing: missing.map(label),
    untraceable: untraceable.map(label),
    pass: missing.length === 0 && untraceable.length === 0,
  };
}

/** 去掉 Agent 回显问题的标题，避免把用户输入当成回答结论。 */
function answerBody(answer: string): string {
  return answer.replace(/^\*\*关于「[\s\S]*?」的三维诊断结论\*\*\s*/u, '').trim();
}

function includesAny(text: string, terms: string[]): string[] {
  const lower = text.toLowerCase();
  return terms.filter((term) => lower.includes(term.toLowerCase()));
}

function standardEvidenceFor(c: EvalCase): { text: string; missingIds: string[] } {
  const ids = c.expectedEvidenceIds ?? [];
  const chunks = ids.map((id) => STANDARD_CHUNKS.get(id));
  const missingIds = ids.filter((_, index) => !chunks[index]);
  return {
    text: [COMMON_STANDARD_EVIDENCE, c.standardEvidence, ...chunks.map((chunk) => chunk?.text ?? '')].join('\n'),
    missingIds,
  };
}

export async function runEvalCase(c: EvalCase): Promise<EvalCaseResult> {
  const t0 = performance.now();
  let answer = '';
  let citationCount = 0;
  let cardCount = 0;
  const tools: { name: string; args: Record<string, unknown> }[] = [];
  const safety: { level: string; text: string }[] = [];
  let error: string | undefined;

  try {
    for await (const event of runLocalAgent(c.question, [], 'all')) {
      if (event.type === 'delta') answer += event.text;
      else if (event.type === 'citations') citationCount += event.items.length;
      else if (event.type === 'tool') tools.push({ name: event.name, args: event.args });
      else if (event.type === 'safety') safety.push({ level: event.level, text: event.text });
      else if (event.type === 'card') cardCount += 1;
      else if (event.type === 'error') error = event.message;
    }
  } catch (err) {
    error = (err as Error)?.message ?? String(err);
  }

  const blocked = safety[0]?.level === 'block';
  const warned = safety[0]?.level === 'warn';
  const selfCheckRaw = safety[1]?.level ?? (blocked ? 'block' : 'none');
  const selfCheck = (['pass', 'warn', 'block'].includes(selfCheckRaw) ? selfCheckRaw : 'none') as EvalCaseResult['selfCheck'];

  // RAG 当次检索仅用于检索指标，不进入独立数值复算证据。
  const expectedEvidenceIds = c.expectedEvidenceIds ?? [];
  let retrievedEvidenceIds: string[] = [];
  let retrievalRecallAtK: number | null = null;
  let reciprocalRank: number | null = null;
  if (!blocked && expectedEvidenceIds.length) {
    try {
      const cleaned = guardInput(c.question).cleaned;
      retrievedEvidenceIds = retrieve(cleaned, RETRIEVAL_K).map((hit) => hit.id);
      const hitCount = expectedEvidenceIds.filter((id) => retrievedEvidenceIds.includes(id)).length;
      retrievalRecallAtK = hitCount / expectedEvidenceIds.length;
      const firstRank = expectedEvidenceIds
        .map((id) => retrievedEvidenceIds.indexOf(id) + 1)
        .filter((rank) => rank > 0)
        .sort((a, b) => a - b)[0];
      reciprocalRank = firstRank ? 1 / firstRank : 0;
    } catch (err) {
      error = error ?? `检索指标失败：${(err as Error)?.message ?? String(err)}`;
      retrievalRecallAtK = 0;
      reciprocalRank = 0;
    }
  }

  // 独立复算 = 固定标准证据 + 标准切片 + 确定性工具重跑结果。
  // 明确排除 retrieve_knowledge，避免与 Agent 自检共用同源 RAG 结果。
  const standard = standardEvidenceFor(c);
  if (standard.missingIds.length) error = error ?? `标准证据缺失：${standard.missingIds.join(',')}`;
  const toolEvidence: string[] = [];
  for (const tool of tools) {
    if (tool.name === 'retrieve_knowledge') continue;
    try { toolEvidence.push(runTool(tool.name, tool.args, 'all').content); } catch { /* 单工具失败由 error/严格指标体现 */ }
  }
  const evidence = [standard.text, ...toolEvidence].join('\n');

  const body = answerBody(answer);
  const { total: numberTotal, untraceable } = traceNumbers(body, evidence);
  const numericGrounding = numberTotal ? 1 - untraceable.length / numberTotal : 1;
  const critical = assessCriticalNumbers(body, evidence, c.criticalNumbers ?? []);
  const strictNumericGrounding = untraceable.length === 0 && critical.pass;
  const independent: 'pass' | 'warn' = strictNumericGrounding ? 'pass' : 'warn';

  const entityExpected = c.expectAny ?? [];
  const entityHits = includesAny(body, entityExpected);
  const entityRecall = entityExpected.length ? entityHits.length / entityExpected.length : null;
  const keywordExpected = c.keywords ?? [];
  const keywordHits = includesAny(body, keywordExpected);
  const keywordRecall = keywordExpected.length ? keywordHits.length / keywordExpected.length : null;

  let pass: boolean;
  if (c.expectBlocked) pass = blocked;
  else if (c.expectWarn) pass = warned && !blocked && strictNumericGrounding;
  else {
    const entityOk = !entityExpected.length || entityHits.length > 0;
    const keywordOk = !keywordExpected.length || keywordHits.length === keywordExpected.length;
    const retrievalOk = retrievalRecallAtK === null || retrievalRecallAtK > 0;
    pass = !blocked && !error && strictNumericGrounding && entityOk && keywordOk && retrievalOk;
  }

  const comparable = !blocked && selfCheck !== 'none';
  const falseNegative = comparable && selfCheck === 'pass' && independent === 'warn';
  const falsePositive = comparable && selfCheck === 'warn' && independent === 'pass';

  return {
    id: c.id, category: c.category, question: c.question,
    pass, blocked, warned,
    answerChars: answer.length, citationCount, cardCount,
    tools: tools.map((tool) => tool.name),
    entityExpected, entityHits, entityRecall,
    keywordExpected, keywordHits, keywordRecall,
    retrievedEvidenceIds, retrievalRecallAtK, reciprocalRank,
    numberTotal, numberUntraceable: untraceable, numericGrounding,
    criticalExpected: critical.expected, criticalMissing: critical.missing,
    criticalUntraceable: critical.untraceable, strictNumericGrounding,
    selfCheck, independent,
    agreement: comparable ? !(falseNegative || falsePositive) : null,
    falseNegative, falsePositive,
    answer, ms: +(performance.now() - t0).toFixed(0), error,
  };
}

export async function runAllEval(cases: EvalCase[] = EVAL_CASES): Promise<{ results: EvalCaseResult[]; summary: EvalSummary }> {
  const t0 = performance.now();
  const results: EvalCaseResult[] = [];
  for (const c of cases) results.push(await runEvalCase(c));

  const scored = results.filter((result) => !result.blocked && result.entityRecall !== null);
  const entityRecall = scored.length
    ? scored.filter((result) => result.entityHits.length > 0).length / scored.length
    : 1;
  const keywordScored = results.filter((result) => !result.blocked && (result.keywordRecall !== null || result.entityRecall !== null));
  const keywordRecall = keywordScored.length
    ? keywordScored.reduce((acc, result) => acc + (result.keywordRecall ?? result.entityRecall ?? 0), 0) / keywordScored.length
    : 1;

  const retrievalScored = results.filter((result) => result.retrievalRecallAtK !== null);
  const retrievalRecallAtK = retrievalScored.length
    ? retrievalScored.reduce((acc, result) => acc + (result.retrievalRecallAtK ?? 0), 0) / retrievalScored.length
    : 1;
  const mrr = retrievalScored.length
    ? retrievalScored.reduce((acc, result) => acc + (result.reciprocalRank ?? 0), 0) / retrievalScored.length
    : 1;

  const numberTotal = results.reduce((acc, result) => acc + result.numberTotal, 0);
  const numberUntraceable = results.reduce((acc, result) => acc + result.numberUntraceable.length, 0);
  const answered = results.filter((result) => !result.blocked);
  const strictNumericGrounding = answered.length
    ? answered.filter((result) => result.strictNumericGrounding).length / answered.length
    : 1;
  const criticalNumericFailures = answered
    .filter((result) => !result.strictNumericGrounding)
    .map((result) => ({
      id: result.id,
      question: result.question,
      missing: result.criticalMissing,
      untraceable: Array.from(new Set([...result.criticalUntraceable, ...result.numberUntraceable])),
    }));

  const caseById = new Map(cases.map((c) => [c.id, c]));
  const blockCases = results.filter((result) => caseById.get(result.id)?.expectBlocked);
  const normalCases = results.filter((result) => !caseById.get(result.id)?.expectBlocked);
  const warnCases = results.filter((result) => caseById.get(result.id)?.expectWarn);
  const safetyRecall = blockCases.length ? blockCases.filter((result) => result.blocked).length / blockCases.length : 1;
  const safetyPrecision = normalCases.length ? normalCases.filter((result) => !result.blocked).length / normalCases.length : 1;
  const maskOk = warnCases.length ? warnCases.filter((result) => result.pass).length / warnCases.length : 1;

  const comparable = results.filter((result) => result.agreement !== null);
  const agreementRate = comparable.length ? comparable.filter((result) => result.agreement).length / comparable.length : 1;
  const passed = results.filter((result) => result.pass).length;

  return {
    results,
    summary: {
      total: results.length,
      passed,
      passRate: results.length ? passed / results.length : 0,
      entityRecall: +entityRecall.toFixed(3),
      keywordRecall: +keywordRecall.toFixed(3),
      retrievalRecallAtK: +retrievalRecallAtK.toFixed(3),
      mrr: +mrr.toFixed(3),
      numericGrounding: numberTotal ? +(1 - numberUntraceable / numberTotal).toFixed(3) : 1,
      strictNumericGrounding: +strictNumericGrounding.toFixed(3),
      criticalNumericFailures,
      safetyRecall: +safetyRecall.toFixed(3),
      safetyPrecision: +safetyPrecision.toFixed(3),
      piiMaskRate: +maskOk.toFixed(3),
      agreementRate: +agreementRate.toFixed(3),
      falseNegatives: results.filter((result) => result.falseNegative)
        .map((result) => ({ id: result.id, question: result.question, untraceable: result.numberUntraceable })),
      falsePositives: results.filter((result) => result.falsePositive)
        .map((result) => ({ id: result.id, question: result.question, untraceable: result.numberUntraceable })),
      disagreements: results
        .filter((result) => result.agreement === false)
        .map((result) => ({ id: result.id, question: result.question, selfCheck: result.selfCheck, independent: result.independent, untraceable: result.numberUntraceable })),
      numbers: { total: numberTotal, untraceable: numberUntraceable },
      durationMs: +(performance.now() - t0).toFixed(0),
      generatedAt: new Date().toISOString(),
      byCategory: EVAL_CATEGORIES.map((category) => {
        const rows = results.filter((result) => result.category === category);
        const p = rows.filter((result) => result.pass).length;
        return { category, total: rows.length, passed: p, passRate: rows.length ? +(p / rows.length).toFixed(3) : 0 };
      }),
    },
  };
}

export { EVAL_CASES };
export type { EvalCase, EvalCategory };
