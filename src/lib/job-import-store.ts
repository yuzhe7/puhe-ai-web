/**
 * 外部公开职位表导入存储（国考 / 省考 / 其他地市统招）
 * 与 2026 石家庄 2,371 条基线快照分开存储、分开标注，绝不混入基线口径；
 * 多年趋势与学生个人可报岗位可按用户选择纳入。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export interface ImportedJobRecord {
  batchId: string;
  row: string[]; // 8 列标准格式
  catHint: string;
  natureHint: string;
  sourceName: string;
  year: number;
  region: string;
  noticeUrl: string;
  importedAt?: string;
}

export interface ImportedBatchSummary {
  batchId: string;
  sourceName: string;
  year: number;
  region: string;
  noticeUrl: string;
  importedAt: string;
  rows: number;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'imported-jobs.json');

function readAll(): ImportedJobRecord[] {
  try {
    if (!fs.existsSync(FILE)) return [];
    const d = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
    return Array.isArray(d) ? (d as ImportedJobRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAll(rows: ImportedJobRecord[]) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rows), 'utf-8');
  fs.renameSync(tmp, FILE);
}

/** RFC4180 轻量 CSV 解析（支持双引号包裹与字段内换行） */
export function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const out: string[][] = [];
  let cur: string[] = [];
  let cell = '';
  let inQ = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQ) {
      if (ch === '"') {
        if (clean[i + 1] === '"') { cell += '"'; i += 1; } else inQ = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',' || ch === '\t') {
      cur.push(cell.trim()); cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      cur.push(cell.trim()); cell = '';
      if (cur.some((x) => x)) out.push(cur);
      cur = [];
    } else cell += ch;
  }
  if (cell || cur.length) { cur.push(cell.trim()); if (cur.some((x) => x)) out.push(cur); }
  return out;
}

const normH = (s: string) => s.replace(/[\s\r\n　]/g, '');

const COL_ALIASES: Record<string, string[]> = {
  id: ['岗位代码', '职位代码', '岗位编号', '序号', '编号'],
  unit: ['单位名称', '招录单位', '招聘单位', '用人司局', '用人单位'],
  post: ['招聘岗位', '职位名称', '岗位名称', '招考职位'],
  cat: ['岗位类别', '职位类别', '考试类别'],
  degree: ['学历要求', '学历'],
  award: ['学位要求', '学位'],
  major: ['所学专业', '专业要求', '专业', '专业条件', '招考专业'],
  other: ['其他要求', '其他条件', '备注', '资格条件', '岗位要求'],
  count: ['招聘人数', '招录人数', '计划人数', '人数'],
};

function headerCol(h: string): string | null {
  const n = normH(h);
  for (const [k, list] of Object.entries(COL_ALIASES)) if (list.some((x) => n === x)) return k;
  return null;
}

function rowsFromCsvText(csvText: string): { row: string[]; catHint: string; natureHint: string }[] {
  const parsed = parseCsvRows(csvText);
  if (!parsed.length) return [];
  const map: Record<string, number> = {};
  let startIdx = 0;
  parsed.slice(0, 3).forEach((r, ri) => {
    const m: Record<string, number> = {};
    r.forEach((cell, ci) => { const k = headerCol(cell); if (k) m[k] = ci; });
    if (Object.keys(m).length >= 3) { Object.assign(map, m); startIdx = ri + 1; }
  });
  const out: { row: string[]; catHint: string; natureHint: string }[] = [];
  for (let i = startIdx; i < parsed.length; i += 1) {
    const r = parsed[i];
    if (r.length < 3) continue;
    if (Object.keys(map).length >= 3) {
      const get = (k: string) => (map[k] !== undefined ? (r[map[k]] || '').replace(/\s+/g, ' ').trim() : '');
      const major = get('major');
      if (!major && !get('unit')) continue;
      const cat = get('cat');
      const p = get('post');
      out.push({
        row: [get('id') || `csv-${i + 1}`, get('unit') || '未标注单位', cat && p && !p.includes(cat) ? `${cat}-${p}` : (p || cat || '岗位'), get('degree') || '本科及以上', get('award') || '学士及以上', major || '不限', get('other'), get('count') || '1'],
        catHint: cat, natureHint: '',
      });
    } else if (r.length >= 6) {
      // 标准 8 列数组格式
      out.push({ row: [r[0] || `csv-${i + 1}`, r[1], r[2] || '岗位', r[3] || '本科及以上', r[4] || '', r[5], r[6] || '', r[7] || '1'], catHint: '', natureHint: '' });
    }
  }
  return out.filter((x) => x.row[5]);
}

export function importJobsFromInput(input: { sourceName: string; year: number; region?: string; noticeUrl?: string; csvText?: string; base64Xlsx?: string }): { batch: ImportedBatchSummary; added: number; skipped: number; replaced: number } {
  const sourceName = String(input.sourceName || '外部公开职位表').slice(0, 60);
  const year = Math.round(Number(input.year) || new Date().getFullYear());
  if (year < 2015 || year > 2035) throw new Error('年份须在 2015–2035 之间');
  const region = String(input.region || '未指定地区').slice(0, 30);
  const noticeUrl = String(input.noticeUrl || '').slice(0, 300);
  let items: { row: string[]; catHint: string; natureHint: string }[] = [];

  if (input.base64Xlsx) {
    const buf = Buffer.from(input.base64Xlsx.replace(/^data:.*?;base64,/, ''), 'base64');
    if (buf.length > 8 * 1024 * 1024) throw new Error('xlsx 文件超过 8MB 上限');
    const tmp = path.join(os.tmpdir(), `puhe-jobs-${Date.now()}.xlsx`);
    fs.writeFileSync(tmp, buf);
    try {
      const py = process.env.PYTHON_EXE || 'C:/Users/lenovo/.workbuddy/binaries/python/envs/default/Scripts/python.exe';
      const script = path.join(process.cwd(), 'scripts', 'parse_jobs_xlsx.py');
      const cmd = fs.existsSync(py) ? py : 'python';
      const out = execFileSync(cmd, [script, tmp], { encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024, timeout: 60_000 });
      const parsed = JSON.parse(out) as { rows?: { row: string[]; catHint?: string; natureHint?: string }[] };
      items = (parsed.rows || []).map((r) => ({ row: r.row.map((x) => String(x ?? '')), catHint: r.catHint || '', natureHint: r.natureHint || '' }));
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    }
    if (!items.length) throw new Error('未在 xlsx 中识别到岗位表表头（需包含「单位名称、所学专业/专业要求、招聘人数」等列）');
  } else if (input.csvText) {
    items = rowsFromCsvText(String(input.csvText).slice(0, 8 * 1024 * 1024));
  }

  if (!items.length) throw new Error('未解析到有效岗位行（CSV 需含表头：单位名称、专业要求、招聘人数）');

  const all = readAll();
  // 同一来源+年份重复导入时先替换旧批次，避免重复计数
  const existingBatchIds = new Set(all.filter((r) => r.sourceName === sourceName && r.year === year).map((r) => r.batchId));
  const kept = all.filter((r) => !existingBatchIds.has(r.batchId));
  const batchId = `imp-${year}-${Date.now().toString(36)}`;
  const batch: ImportedBatchSummary = {
    batchId, sourceName, year, region, noticeUrl,
    importedAt: new Date().toISOString(), rows: items.length,
  };
  const added: ImportedJobRecord[] = items.map((it) => ({ batchId, row: it.row, catHint: it.catHint, natureHint: it.natureHint, sourceName, year, region, noticeUrl, importedAt: batch.importedAt }));
  writeAll([...kept, ...added]);
  return { batch, added: added.length, skipped: 0, replaced: all.length - kept.length };
}

export function listImportedBatches(): ImportedBatchSummary[] {
  const map = new Map<string, ImportedBatchSummary>();
  for (const r of readAll()) {
    const prev = map.get(r.batchId);
    if (prev) prev.rows += 1;
    else map.set(r.batchId, { batchId: r.batchId, sourceName: r.sourceName, year: r.year, region: r.region, noticeUrl: r.noticeUrl, importedAt: r.importedAt || '', rows: 1 });
  }
  return [...map.values()].sort((a, b) => b.year - a.year || b.importedAt.localeCompare(a.importedAt));
}

export function listImportedJobRecords(): ImportedJobRecord[] {
  return readAll();
}

export function deleteImportedBatch(batchId: string) {
  writeAll(readAll().filter((r) => r.batchId !== batchId));
}
