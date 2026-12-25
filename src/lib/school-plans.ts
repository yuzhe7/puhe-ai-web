/**
 * 校本培养方案库（服务端持久化到 data/school-plans.json）
 * 口径说明：用户粘贴/导入/OCR 得到的真实校本课表一旦设为「启用」，
 * 该专业的技能缺口、处方单、背包基础课与报告均优先使用这份课表（标记「校本培养方案」）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { catalogList } from './job-market';
import { inferCourseMeta, inferSemester, parseCoursesFromText, type ParsedCourse } from './course-meta';

export interface SchoolPlanCourse extends ParsedCourse {}

export interface SchoolPlan {
  id: string;
  majorCode: string;
  majorName: string;
  title: string;
  source: string;
  courses: SchoolPlanCourse[];
  rawExcerpt: string;
  active: boolean;
  createdAt: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'school-plans.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

let allCache: SchoolPlan[] | null = null;
let allStamp = '';
const activeCache = new Map<string, SchoolPlan | null>();

function readAll(): SchoolPlan[] {
  try {
    const st = fs.statSync(FILE);
    const stamp = `${st.mtimeMs}:${st.size}`;
    if (allCache && allStamp === stamp) return allCache;
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
    allCache = Array.isArray(raw) ? (raw as SchoolPlan[]) : [];
    allStamp = stamp;
    activeCache.clear();
    return allCache;
  } catch {
    if (!allCache || allStamp !== 'missing') { allCache = []; allStamp = 'missing'; activeCache.clear(); }
    return allCache;
  }
}

function writeAll(list: SchoolPlan[]) {
  ensureDir();
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf-8');
  fs.renameSync(tmp, FILE);
  allCache = null;
  allStamp = '';
  activeCache.clear();
}

function resolveMajor(majorKey: string): { code: string; name: string } {
  const hit = catalogList.find(([c, n]) => c === majorKey || n === majorKey)
    || catalogList.find(([, n]) => n.includes(majorKey));
  return hit ? { code: hit[0], name: hit[1] } : { code: majorKey || '080901', name: majorKey || '计算机科学与技术' };
}

export function listSchoolPlans(majorKey?: string): SchoolPlan[] {
  const all = readAll().slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!majorKey) return all;
  const code = resolveMajor(majorKey).code;
  return all.filter((p) => p.majorCode === code);
}

export function getActiveSchoolPlan(majorKey: string): SchoolPlan | null {
  const m = resolveMajor(majorKey);
  const cachedList = readAll(); // 先触发 mtime 失效检查
  if (activeCache.has(m.code)) return activeCache.get(m.code)!;
  const all = cachedList.filter((p) => p.majorCode === m.code);
  const hit = all.find((p) => p.active) || all.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] || null;
  activeCache.set(m.code, hit);
  return hit;
}

export function saveSchoolPlan(input: { majorKey: string; title?: string; text?: string; courses?: ParsedCourse[]; source?: string; activate?: boolean }): SchoolPlan {
  const { code, name } = resolveMajor(input.majorKey);
  const all = readAll().map((p) => ({ ...p }));
  const activate = input.activate !== false;
  const rawText = String(input.text || '').slice(0, 80_000);
  let courses: SchoolPlanCourse[] = [];
  if (Array.isArray(input.courses) && input.courses.length) {
    courses = input.courses.slice(0, 90).filter((c) => c && typeof c.name === 'string' && c.name.trim()).map((c) => {
      const meta = inferCourseMeta(c.name.trim());
      return {
        name: c.name.trim().slice(0, 32),
        credits: Math.min(20, Math.max(0.5, Number(c.credits) || meta.credits)),
        hours: Math.min(400, Math.max(8, Number(c.hours) || meta.hours)),
        semester: Math.min(8, Math.max(1, Number(c.semester) || inferSemester(c.name))),
        metaEstimated: Boolean(c.metaEstimated),
      };
    });
  } else if (rawText) {
    courses = parseCoursesFromText(rawText).courses;
  }
  if (!courses.length) throw new Error('未能从文本中识别出课程，请使用「课程名 学分 学时」每行一门或顿号分隔的课程清单格式');

  // 去重
  const seen = new Set<string>();
  courses = courses.filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)));

  const now = new Date().toISOString();
  if (activate) all.forEach((p) => { if (p.majorCode === code) p.active = false; });
  const plan: SchoolPlan = {
    id: `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    majorCode: code,
    majorName: name,
    title: (input.title || `${name}校本培养方案`).slice(0, 60),
    source: (input.source || '文本粘贴').slice(0, 30),
    courses,
    rawExcerpt: rawText.slice(0, 1500),
    active: activate,
    createdAt: now,
  };
  all.unshift(plan);
  writeAll(all.slice(0, 200));
  return plan;
}

export function updateSchoolPlan(id: string, action: 'activate' | 'deactivate' | 'delete' | 'updateCourses', courses?: ParsedCourse[]): boolean {
  const all = readAll().map((p) => ({ ...p }));
  const idx = all.findIndex((p) => p.id === id);
  if (idx < 0) return false;
  if (action === 'delete') {
    all.splice(idx, 1);
  } else if (action === 'activate') {
    const code = all[idx].majorCode;
    all.forEach((p) => { if (p.majorCode === code) p.active = p.id === id; });
  } else if (action === 'deactivate') {
    all[idx].active = false;
  } else if (action === 'updateCourses' && Array.isArray(courses)) {
    all[idx].courses = courses.slice(0, 90).map((c) => ({ ...c }));
  }
  writeAll(all);
  return true;
}
