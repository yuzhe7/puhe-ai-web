/**
 * 端侧轻量 RAG 引擎（检索增强生成）
 *
 * 1. 纯 TypeScript、零外部依赖；中文按字二元组、英文按词切分。
 * 2. 别名 canonical 索引与文档向量范数只构建一次；上传后确定性重建统计量。
 * 3. BM25 + 余弦 + 标题命中统一到 [0, 1] 区间，检索结果保留分项以便解释。
 * 4. 上传文本按段落/句子切片并重叠；入库与输出侧均执行注入防护。
 */
import { buildRagCorpus, skills, knowledgePoints } from './dataset';
import { hasInjection, sanitizeUntrustedText } from './ai/safety';
import type { RagChunk, RagHit } from './types';

type IndexedChunk = RagChunk & {
  documentId?: string;
  chunkIndex?: number;
  section?: string;
  ownerId?: string;
};

export interface RagRetrievalMetadata {
  bm25Score: number;
  bm25NormalizedScore: number;
  cosineScore: number;
  titleScore: number;
  matchedTerms: string[];
  indexRevision: number;
}

/** 结构上仍兼容 RagHit；元数据字段允许旧调用方原样使用。 */
export type RagSearchHit = RagHit & RagRetrievalMetadata & {
  documentId?: string;
  chunkIndex?: number;
  section?: string;
};

/** WHY: BM25 负责精确词与词频，余弦补充别名语义，标题仅作较小实体先验。 */
const HYBRID_WEIGHTS = Object.freeze({ bm25: 0.5, cosine: 0.35, title: 0.15 });
const BM25_K1 = 1.2; // WHY: 抑制高频词重复出现的收益。
const BM25_B = 0.75; // WHY: 避免长文档仅因包含更多词而占优。
const MIN_SCORE = 0.01;

const CHUNK_TARGET_CHARS = 480;
const CHUNK_MAX_CHARS = 720;
const CHUNK_OVERLAP_CHARS = 80; // WHY: 覆盖跨句边界，同时限制重复上下文。
export const MAX_INGEST_BYTES = 5 * 1024 * 1024;

/** 全局内存语料上限：防止反复上传导致无界内存增长（多实例部署需外置向量库） */
export const CORPUS_LIMIT = 2000;
export const OWNER_CORPUS_LIMIT = 400;

interface TermStats {
  tf: Map<string, number>;
  length: number;
}

interface SearchIndex {
  docs: IndexedChunk[];
  idf: Map<string, number>;
  vectors: Map<string, number>[];
  vectorNorms: number[];
  termStats: TermStats[];
  documentFrequency: Map<string, number>;
  documentLengths: number[];
  averageDocumentLength: number;
}

interface RagStore {
  corpus: IndexedChunk[] | null;
  indexRevision: number;
  scopeIndexes: Map<string, { revision: number; index: SearchIndex }>;
  scopeRevisions: Map<string, number>;
}

// Next.js 路由分包可能生成多个模块实例，进程级存储保证上传与聊天看到同一份索引。
const RAG_STORE = Symbol.for('puhe.rag.store.v1');
const ragGlobal = globalThis as typeof globalThis & { [key: symbol]: RagStore | undefined };
const store = ragGlobal[RAG_STORE] ||= {
  corpus: null,
  indexRevision: 0,
  scopeIndexes: new Map(),
  scopeRevisions: new Map(),
};
store.scopeIndexes ||= new Map();
store.scopeRevisions ||= new Map();

/** 模块加载时构建一次 alias -> canonical[]，避免每次查询 flatMap 全量词典。 */
const aliasIndex = new Map<string, string[]>();
[...knowledgePoints, ...skills].forEach((item) => {
  item.aliases.forEach((alias) => {
    const key = alias.toLowerCase();
    if (!key) return;
    const canonical = aliasIndex.get(key) || [];
    if (!canonical.includes(item.name)) canonical.push(item.name);
    aliasIndex.set(key, canonical);
  });
});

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

function countTerms(text: string): Map<string, number> {
  const tf = new Map<string, number>();
  tokenize(text).forEach((t) => tf.set(t, (tf.get(t) || 0) + 1));
  return tf;
}

function vectorNorm(vector: Map<string, number>): number {
  let sum = 0;
  vector.forEach((value) => { sum += value * value; });
  return Math.sqrt(sum);
}

function cosineSparse(a: Map<string, number>, aNorm: number, b: Map<string, number>, bNorm: number): number {
  let dot = 0;
  a.forEach((value, key) => {
    const other = b.get(key);
    if (other) dot += value * other;
  });
  const denominator = aNorm * bNorm;
  return denominator ? dot / denominator : 0;
}

function buildSearchIndex(docs: IndexedChunk[]): SearchIndex {
  const df = new Map<string, number>();
  const stats = docs.map((chunk) => {
    const tf = countTerms(`${chunk.title} ${chunk.text}`);
    let length = 0;
    tf.forEach((frequency, term) => {
      length += frequency;
      df.set(term, (df.get(term) || 0) + 1);
    });
    return { tf, length };
  });

  const idf = new Map<string, number>();
  df.forEach((frequency, term) => {
    idf.set(term, Math.log((docs.length + 1) / (frequency + 1)) + 1);
  });
  const vectors = stats.map(({ tf }) => {
    const vector = new Map<string, number>();
    tf.forEach((frequency, term) => {
      vector.set(term, (1 + Math.log(frequency)) * (idf.get(term) || 1));
    });
    return vector;
  });
  const documentLengths = stats.map(({ length }) => length);

  return {
    docs,
    idf,
    vectors,
    vectorNorms: vectors.map(vectorNorm),
    termStats: stats,
    documentFrequency: df,
    documentLengths,
    averageDocumentLength: documentLengths.reduce((sum, length) => sum + length, 0) / Math.max(1, docs.length),
  };
}

function buildIndex() {
  store.corpus = buildRagCorpus();
  store.indexRevision = 0;
  store.scopeIndexes.clear();
  store.scopeRevisions.clear();
}

function ensureIndex() {
  if (!store.corpus) buildIndex();
}

function scopeKey(ownerId?: string) {
  return ownerId ? `owner:${ownerId}` : 'public';
}

function getSearchIndex(ownerId?: string): SearchIndex {
  ensureIndex();
  const key = scopeKey(ownerId);
  const revision = store.scopeRevisions.get(key) || 0;
  const cached = store.scopeIndexes.get(key);
  if (cached?.revision === revision) return cached.index;
  const docs = store.corpus!.filter((chunk) => visibleChunk(chunk, ownerId));
  const index = buildSearchIndex(docs);
  store.scopeIndexes.set(key, { revision, index });
  return index;
}

function vectorize(text: string, weights: Map<string, number>): Map<string, number> {
  const vector = new Map<string, number>();
  countTerms(text).forEach((frequency, term) => {
    vector.set(term, (1 + Math.log(frequency)) * (weights.get(term) || 1));
  });
  return vector;
}

/** 查询扩展：把产业侧口语化表述映射到教育侧术语（跨域语义对齐词典） */
export function expandQuery(query: string): string {
  const lowerQuery = query.toLowerCase();
  const extra: string[] = [];
  const seen = new Set<string>();
  aliasIndex.forEach((canonicalTerms, alias) => {
    if (!lowerQuery.includes(alias)) return;
    canonicalTerms.forEach((canonical) => {
      if (seen.has(canonical)) return;
      seen.add(canonical);
      extra.push(canonical);
    });
  });
  return extra.length ? `${query} ${extra.join(' ')}` : query;
}

function normalizeTitle(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function titleHit(chunk: IndexedChunk, query: string): number {
  const normalizedQuery = normalizeTitle(query);
  const title = normalizeTitle(chunk.title.replace(/\s·.*/, ''));
  return normalizedQuery && title && (normalizeTitle(chunk.title).includes(normalizedQuery) || normalizedQuery.includes(title)) ? 1 : 0;
}

/** 先按本查询最大 BM25 归一化，避免原始 BM25 跨度压过另外两个信号。 */
function bm25Score(tf: Map<string, number>, length: number, queryIdf: Map<string, number>, averageDocumentLength: number): number {
  const lengthRatio = length / Math.max(1, averageDocumentLength);
  let score = 0;
  tf.forEach((frequency, term) => {
    const weight = queryIdf.get(term);
    if (!weight || !frequency) return;
    const denominator = frequency + BM25_K1 * (1 - BM25_B + BM25_B * lengthRatio);
    score += weight * (frequency * (BM25_K1 + 1)) / denominator;
  });
  return score;
}

function visibleChunk(chunk: IndexedChunk, ownerId?: string): boolean {
  return !chunk.id.startsWith('user-') || chunk.ownerId === ownerId;
}

export function retrieve(query: string, topK = 5, ownerId?: string): RagSearchHit[] {
  ensureIndex();
  const trimmedQuery = query.trim();
  const limit = Number.isFinite(topK) ? Math.max(0, Math.floor(topK)) : 5;
  if (!trimmedQuery || !limit) return [];

  const index = getSearchIndex(ownerId);
  const docs = index.docs;
  const docVectors = index.vectors;
  const norms = index.vectorNorms;
  const stats = index.termStats;
  const df = index.documentFrequency;
  const expandedQuery = expandQuery(trimmedQuery);
  const queryVector = vectorize(expandedQuery, index.idf);
  const queryNorm = vectorNorm(queryVector);
  const queryTerms = Array.from(new Set(tokenize(expandedQuery)));
  const queryIdf = new Map<string, number>();
  queryTerms.forEach((term) => {
    const frequency = df.get(term) || 0;
    queryIdf.set(term, Math.log(1 + (docs.length - frequency + 0.5) / (frequency + 0.5)));
  });

  const ranked = docs.map((chunk, order) => ({
    chunk,
    order,
    bm25: bm25Score(stats[order].tf, index.documentLengths[order], queryIdf, index.averageDocumentLength),
    cosine: cosineSparse(queryVector, queryNorm, docVectors[order], norms[order]),
    title: titleHit(chunk, trimmedQuery),
  }));
  const maxBm25 = ranked.reduce((max, item) => Math.max(max, item.bm25), 0);
  const scored = ranked.map((item) => {
    const normalizedBm25 = maxBm25 ? item.bm25 / maxBm25 : 0;
    return {
      ...item,
      normalizedBm25,
      score: HYBRID_WEIGHTS.bm25 * normalizedBm25
        + HYBRID_WEIGHTS.cosine * item.cosine
        + HYBRID_WEIGHTS.title * item.title,
    };
  });

  return scored
    .filter((item) => item.score > MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map(({ chunk, order, bm25, cosine, title, normalizedBm25, score }) => {
      const { ownerId: _ownerId, ...publicChunk } = chunk;
      const clean = sanitizeUntrustedText(chunk.text);
      return {
        ...publicChunk,
        text: clean,
        score: +score.toFixed(4),
        bm25Score: +bm25.toFixed(6),
        bm25NormalizedScore: +normalizedBm25.toFixed(6),
        cosineScore: +cosine.toFixed(6),
        titleScore: title,
        matchedTerms: queryTerms.filter((term) => stats[order].tf.has(term)),
        indexRevision: store.scopeRevisions.get(scopeKey(ownerId)) || 0,
      };
    });
}

const SENTENCE_BOUNDARY = /(?<=[。；！？\n])|(?<=[.!?])(?=\s|$)/;

function splitSentenceSegments(text: string): string[] {
  return text.split(SENTENCE_BOUNDARY).filter((segment) => segment.trim());
}

function headingOf(paragraph: string): { heading: string; body: string } | null {
  const lines = paragraph.split('\n');
  const first = lines[0].trim();
  const markdown = first.match(/^#{1,6}\s+(.+?)\s*#*$/);
  const numbered = first.match(/^(?:第[\d一二三四五六七八九十百]+[章节篇部]|[\d一二三四五六七八九十百]+[、.．)])\s*(.{1,60})$/);
  if (!markdown && !numbered) return null;
  return {
    heading: (markdown?.[1] || numbered?.[1] || first).trim(),
    body: lines.slice(1).join('\n').trim(),
  };
}

function overlapOf(text: string): string {
  if (text.length <= CHUNK_OVERLAP_CHARS) return text;
  const tail = text.slice(-CHUNK_OVERLAP_CHARS);
  const boundary = /[。！？；.!?]\s*/.exec(tail);
  return boundary && boundary.index < CHUNK_OVERLAP_CHARS / 2
    ? tail.slice(boundary.index + boundary[0].length).trimStart()
    : tail;
}

function splitLongUnit(text: string): string[] {
  const maxUnit = CHUNK_MAX_CHARS - CHUNK_OVERLAP_CHARS - 1;
  const parts: string[] = [];
  let rest = text;
  while (rest.length > maxUnit) {
    const window = rest.slice(0, maxUnit);
    const breaks = [window.lastIndexOf('。'), window.lastIndexOf('；'), window.lastIndexOf(' '), window.lastIndexOf('.')];
    const end = Math.max(...breaks);
    const cut = end >= maxUnit / 2 ? end + 1 : maxUnit;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** WHY: 段落优先保留语义边界，超长段回退到句子/定长窗口，80 字重叠降低边界漏召回。 */
function chunkUploadedText(text: string): { text: string; section: string }[] {
  const chunks: { text: string; section: string }[] = [];
  const paragraphs = text.split(/\n\s*\n+/).map((paragraph) => paragraph.trim()).filter(Boolean);
  let section = '正文';
  let buffer = '';
  let bufferSection = section;
  let overlap = '';
  let overlapSection = '';

  const flush = () => {
    const content = buffer.trim();
    if (!content) return;
    chunks.push({ text: content, section: bufferSection });
    overlap = overlapOf(content);
    overlapSection = bufferSection;
    buffer = '';
  };
  const append = (unit: string) => {
    if (buffer && buffer.length + unit.length + 1 > CHUNK_TARGET_CHARS) flush();
    if (buffer && buffer.length + unit.length + 1 > CHUNK_MAX_CHARS) flush();
    const prefix = buffer ? `${buffer}\n` : overlapSection === section ? `${overlap}\n` : '';
    buffer = prefix + unit;
    bufferSection = section;
  };

  paragraphs.forEach((paragraph) => {
    const parsedHeading = headingOf(paragraph);
    if (parsedHeading) {
      section = parsedHeading.heading;
      overlap = '';
      overlapSection = '';
      paragraph = parsedHeading.body ? `${parsedHeading.heading}\n${parsedHeading.body}` : parsedHeading.heading;
    }
    splitSentenceSegments(paragraph).forEach((sentence) => {
      const clean = sentence.trim();
      if (!clean || hasInjection(clean)) return;
      const units = clean.length > CHUNK_MAX_CHARS - CHUNK_OVERLAP_CHARS - 1 ? splitLongUnit(clean) : [clean];
      units.forEach(append);
    });
    flush();
  });
  flush();
  return chunks;
}

function stableHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `${text.length.toString(36)}-${a.toString(36)}-${b.toString(36)}`;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export interface IngestChunkAudit {
  id: string;
  chunkIndex: number;
  section: string;
  chars: number;
}

export interface IngestAudit {
  accepted: number;
  rejected: number;
  /** 每次实际新增切片只递增一次；重复/超限/满库不改变版本。 */
  indexRevision: number;
  addedTerms: number;
  vocabularySize: number;
  documentId?: string;
  chunks: IngestChunkAudit[];
  reason?: 'empty' | 'too-large' | 'corpus-full' | 'duplicate' | 'corpus-limit';
}

function ingestWithAudit(title: string, text: string, sourceType: RagChunk['sourceType'], rejected = 0, ownerId = 'anonymous'): IngestAudit {
  ensureIndex();
  const revision = store.indexRevision;
  const safeOwner = ownerId.trim().slice(0, 64) || 'anonymous';
  const ownerIndex = getSearchIndex(safeOwner);
  const vocabularySize = ownerIndex.documentFrequency.size;
  const audit = (accepted: number, extra: Partial<IngestAudit> = {}): IngestAudit => ({
    accepted, rejected, indexRevision: revision, addedTerms: 0, vocabularySize, chunks: [], ...extra,
  });
  if (utf8Bytes(text) > MAX_INGEST_BYTES) return audit(0, { reason: 'too-large' });

  const safeTitle = (hasInjection(title) ? '未命名文档' : sanitizeUntrustedText(title)).trim().slice(0, 120) || '未命名文档';
  const safeText = sanitizeUntrustedText(text.replace(/\r\n?/g, '\n'));
  const parts = chunkUploadedText(safeText);
  if (!parts.length) return audit(0, { reason: 'empty' });

  const remaining = Math.max(0, CORPUS_LIMIT - store.corpus!.length);
  const documentId = `user-${stableHash(`${safeOwner}\n${sourceType}\n${safeTitle}\n${safeText}`)}`;
  const existingIds = new Set(store.corpus!.map((chunk) => chunk.id));
  const candidates: IndexedChunk[] = parts.map((part, chunkIndex) => ({
    id: `${documentId}-${chunkIndex}`,
    documentId,
    chunkIndex,
    ownerId: safeOwner,
    section: part.section,
    source: `用户上传/${safeTitle}`,
    sourceType,
    title: safeTitle,
    text: part.text,
  })).filter((chunk) => !existingIds.has(chunk.id));
  if (!candidates.length) return audit(0, { documentId, reason: 'duplicate' });

  const knownTerms = new Set(ownerIndex.documentFrequency.keys());
  const ownChunks = store.corpus!.filter((chunk) => chunk.id.startsWith('user-') && chunk.ownerId === safeOwner);
  const ownerRemaining = Math.max(0, OWNER_CORPUS_LIMIT - ownChunks.length);
  const desired = candidates.length;
  const evictCount = Math.max(0, desired - remaining, desired - ownerRemaining);
  const evicted = ownChunks.slice(0, evictCount);
  const evictedIds = new Set(evicted.map((chunk) => chunk.id));
  const accepted = candidates.slice(0, Math.min(desired, remaining + evictedIds.size, ownerRemaining + evictedIds.size));
  if (evictedIds.size) store.corpus = store.corpus!.filter((chunk) => !evictedIds.has(chunk.id));
  if (!accepted.length && !evictedIds.size) return audit(0, { documentId, reason: 'corpus-full' });
  store.corpus!.push(...accepted);
  store.indexRevision += 1;
  const key = scopeKey(safeOwner);
  store.scopeRevisions.set(key, (store.scopeRevisions.get(key) || 0) + 1);
  store.scopeIndexes.delete(key);
  const nextOwnerIndex = getSearchIndex(safeOwner);
  const addedTerms = Array.from(nextOwnerIndex.documentFrequency.keys()).filter((term) => !knownTerms.has(term)).length;
  return {
    accepted: accepted.length,
    rejected,
    indexRevision: store.indexRevision,
    addedTerms,
    vocabularySize: nextOwnerIndex.documentFrequency.size,
    documentId,
    chunks: accepted.map((chunk) => ({
      id: chunk.id,
      chunkIndex: chunk.chunkIndex!,
      section: chunk.section!,
      chars: chunk.text.length,
    })),
    reason: accepted.length < candidates.length ? (accepted.length === 0 ? 'corpus-full' : 'corpus-limit') : undefined,
  };
}

/** 用户上传文档实时切片入库（多模态采集 → 知识库）；保持原有 number 返回契约。 */
export function ingestDocument(title: string, text: string, sourceType: RagChunk['sourceType'] = '用户上传', ownerId = 'anonymous'): number {
  return ingestWithAudit(title, text, sourceType, 0, ownerId).accepted;
}

/**
 * 带审计的入库入口：按句检测并丢弃「间接提示词注入」内容。
 * 保留原始分隔符，避免清洗破坏段落/标题；统计与索引版本一并返回。
 */
export function ingestDocumentGuarded(title: string, text: string, sourceType: RagChunk['sourceType'] = '用户上传', ownerId = 'anonymous'): IngestAudit {
  if (utf8Bytes(text) > MAX_INGEST_BYTES) return ingestWithAudit(title, text, sourceType, 0, ownerId);
  let rejected = 0;
  const kept = splitSentenceSegments(text).filter((sentence) => {
    if (hasInjection(sentence)) { rejected += 1; return false; }
    return true;
  });
  return ingestWithAudit(title, kept.join(''), sourceType, rejected, ownerId);
}

export function corpusStats(ownerId?: string) {
  const index = getSearchIndex(ownerId);
  const byType: Record<string, number> = {};
  index.docs.forEach((chunk) => { byType[chunk.sourceType] = (byType[chunk.sourceType] || 0) + 1; });
  const uploaded = index.docs.filter((chunk) => chunk.id.startsWith('user-')).length;
  return {
    total: index.docs.length,
    byType,
    uploaded,
    remaining: Math.max(0, OWNER_CORPUS_LIMIT - uploaded),
    indexRevision: store.scopeRevisions.get(scopeKey(ownerId)) || 0,
    vocabularySize: index.documentFrequency.size,
    averageDocumentLength: +index.averageDocumentLength.toFixed(2),
    chunking: { targetChars: CHUNK_TARGET_CHARS, maxChars: CHUNK_MAX_CHARS, overlapChars: CHUNK_OVERLAP_CHARS },
  };
}
