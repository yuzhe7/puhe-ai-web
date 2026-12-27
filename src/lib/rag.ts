/**
 * 端侧轻量 RAG 引擎（检索增强生成）
 *
 * 设计要点：
 * 1. 纯 TypeScript、零外部依赖，浏览器端即可运行 —— 对应赛道「Transformers.js / 端侧 AI / 端云协同推理」的前瞻方向。
 * 2. 中文按「字二元组」切分 + 英文按词切分，构建稀疏 TF-IDF 向量，余弦相似度检索。
 * 3. 检索结果强制作为 citation 注入 Prompt，模型只能基于证据作答（AI 安全与可解释性）。
 * 4. 用户上传的文档可实时切片入库，演示「数据 → 知识 → 回答」的完整链路。
 */
import { buildRagCorpus, skills, knowledgePoints, curatedMajors } from './dataset';
import { hasInjection, sanitizeUntrustedText } from './ai/safety';
import type { RagChunk, RagHit } from './types';

let corpus: RagChunk[] | null = null;
let idf: Map<string, number> | null = null;
// 倒排索引：词项 -> [(文档下标, 权重)]，避免每次查询遍历全部文档 Map 做交集
let postings: Map<string, Array<[number, number]>> | null = null;
let docNorms: number[] = [];
let docDerived: boolean[] = [];
let bonusTitles: string[] = [];

/** 全局内存语料上限：倒排索引内存占用远低于逐文档 Map 向量，上限从 2,000 扩到 200,000 */
export const CORPUS_LIMIT = 200_000;

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const latin = text.toLowerCase().match(/[a-z0-9+#.]{2,}/g) || [];
  latin.forEach((w) => tokens.push(`w:${w}`));
  const clean = text.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  for (let i = 0; i < clean.length - 1; i += 1) {
    const bg = clean.slice(i, i + 2);
    if (/[\u4e00-\u9fa5]/.test(bg)) tokens.push(`b:${bg}`);
  }
  return tokens;
}

function addToIndex(v: Map<string, number>, c: RagChunk) {
  const idx = docNorms.length;
  // 范数求值顺序与原 cosineSparse 的 reduce 完全一致
  const norm = Math.sqrt(Array.from(v.values()).reduce((s, x) => s + x * x, 0));
  docNorms.push(norm);
  docDerived.push(isDerivedMajorChunk(c));
  bonusTitles.push(c.title.replace(/\s·.*/, ''));
  v.forEach((val, t) => {
    let list = postings!.get(t);
    if (!list) { list = []; postings!.set(t, list); }
    list.push([idx, val]);
  });
}

function buildIndex(base?: RagChunk[]) {
  corpus = base || buildRagCorpus();
  postings = new Map();
  docNorms = [];
  docDerived = [];
  bonusTitles = [];
  const df = new Map<string, number>();
  const tokVectors = corpus.map((c) => {
    const tf = new Map<string, number>();
    tokenize(`${c.title} ${c.text}`).forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
    tf.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1));
    return tf;
  });
  idf = new Map<string, number>();
  df.forEach((n, t) => idf!.set(t, Math.log((corpus!.length + 1) / (n + 1)) + 1));
  tokVectors.forEach((tf, i) => {
    const v = new Map<string, number>();
    tf.forEach((n, t) => v.set(t, (1 + Math.log(n)) * (idf!.get(t) || 1)));
    addToIndex(v, corpus![i]);
  });
}

function vectorize(text: string): Map<string, number> {
  if (!idf) buildIndex();
  const tf = new Map<string, number>();
  tokenize(text).forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
  const v = new Map<string, number>();
  tf.forEach((n, t) => v.set(t, (1 + Math.log(n)) * (idf!.get(t) || 1)));
  return v;
}

const ALIAS_PAIRS: Array<[string, string, string]> = [
  ...knowledgePoints.flatMap((k) => k.aliases.map((a): [string, string, string] => [a, k.name, a.toLowerCase()])),
  ...skills.flatMap((s) => s.aliases.map((a): [string, string, string] => [a, s.name, a.toLowerCase()])),
];

/** 查询扩展：把产业侧口语化表述映射到教育侧术语（跨域语义对齐词典） */
export function expandQuery(query: string): string {
  const extra: string[] = [];
  const qLower = query.toLowerCase();
  for (const [alias, canonical, aliasLower] of ALIAS_PAIRS) {
    if (query.includes(alias) || qLower.includes(aliasLower)) extra.push(canonical);
  }
  return extra.length ? `${query} ${extra.join(' ')}` : query;
}

const CURATED_MAJOR_NAMES = new Set(curatedMajors.map((m) => m.name));
function isDerivedMajorChunk(c: RagChunk): boolean {
  if (!c.source.startsWith('培养方案/')) return false;
  return !CURATED_MAJOR_NAMES.has(c.source.slice('培养方案/'.length));
}

export function retrieve(query: string, topK = 5, opts?: { includeDerived?: boolean }): RagHit[] {
  if (!corpus || !postings) buildIndex();
  const q = vectorize(expandQuery(query));
  // 点积按查询向量的 Map 插入顺序逐项累加（与原版 cosineSparse 的 a.forEach 顺序完全一致），保证 IEEE-754 浮点和逐位相等
  const dots = new Float64Array(corpus!.length);
  q.forEach((qv, k) => {
    const list = postings!.get(k);
    if (!list) return;
    for (let j = 0; j < list.length; j += 1) {
      const pair = list[j];
      if (pair[1]) dots[pair[0]] += qv * pair[1];
    }
  });
  const qNorm = Math.sqrt(Array.from(q.values()).reduce((s, v) => s + v * v, 0));
  // 默认只检索 62 个精选专业培养方案、课程库、JD、政策与用户文档；821 个目录推算专业默认剔除以防语义噪声
  const includeDerived = opts?.includeDerived === true;
  const scored: RagHit[] = [];
  for (let i = 0; i < corpus!.length; i += 1) {
    if (!includeDerived && docDerived[i]) continue; // 原逻辑返回 score: 0，随后被 score > 0.01 过滤
    const c = corpus![i];
    const denom = qNorm * docNorms[i];
    let score = denom ? dots[i] / denom : 0;
    if (c.title.includes(query) || query.includes(bonusTitles[i])) score += 0.08;
    const rounded = +score.toFixed(4);
    if (rounded > 0.01) scored.push({ ...c, score: rounded });
  }
  const hits = scored.sort((a, b) => b.score - a.score).slice(0, topK);
  // 输出侧二次净化：即便历史语料被污染，注入片段也无法进入大模型上下文
  return hits.map((h) => {
    const clean = sanitizeUntrustedText(h.text);
    return clean === h.text ? h : { ...h, text: clean };
  });
}

/** 用户上传文档实时切片入库（多模态采集 → 知识库） */
export function ingestDocument(title: string, text: string, sourceType: RagChunk['sourceType'] = '用户上传'): number {
  if (!corpus || !postings || !idf) buildIndex();
  // 兜底净化：任何调用方直接传入的原始文本都先清除指令型片段
  const safeText = sanitizeUntrustedText(text);
  const sentences = safeText.split(/(?<=[。；！？\n])|(?<=[.!?])\s+/).filter((s) => s.trim().length > 4 && !hasInjection(s));
  const chunks: RagChunk[] = [];
  let buf = '';
  sentences.forEach((s) => {
    if (buf.length + s.length > 200 && buf) {
      chunks.push({ id: `user-${Date.now()}-${chunks.length}`, source: `用户上传/${title}`, sourceType, title, text: buf.trim() });
      buf = '';
    }
    buf += s;
  });
  if (buf.trim()) chunks.push({ id: `user-${Date.now()}-${chunks.length}`, source: `用户上传/${title}`, sourceType, title, text: buf.trim() });
  if (!chunks.length) return 0;
  const remaining = Math.max(0, CORPUS_LIMIT - corpus!.length);
  if (!remaining) return 0;
  const accepted = chunks.slice(0, remaining);
  if (!accepted.length) return 0;
  // 语料数变化后全量重算 IDF 与全部文档的 TF-IDF 权重/范数，
  // 避免沿用旧 IDF 导致新旧文档权重口径不一致、检索排序随入库漂移。
  buildIndex(corpus!.concat(accepted));
  return accepted.length;
}

export interface IngestAudit { accepted: number; rejected: number }

/**
 * 带审计的入库入口：按句检测并丢弃「间接提示词注入」内容，返回被拦截的句子数。
 * 供 /api/ingest 使用，前端可展示「已拦截 N 段可疑指令」作为 AI 安全举证。
 */
export function ingestDocumentGuarded(title: string, text: string, sourceType: RagChunk['sourceType'] = '用户上传'): IngestAudit {
  const sentences = text.split(/(?<=[。；！？\n])|(?<=[.!?])\s+/).filter((s) => s.trim().length > 4);
  let rejected = 0;
  const kept = sentences.filter((s) => {
    if (hasInjection(s)) { rejected += 1; return false; }
    return true;
  });
  return { accepted: ingestDocument(title, kept.join(''), sourceType), rejected };
}

export function corpusStats() {
  if (!corpus) buildIndex();
  const byType: Record<string, number> = {};
  corpus!.forEach((c) => { byType[c.sourceType] = (byType[c.sourceType] || 0) + 1; });
  return { total: corpus!.length, byType };
}
