'use client';

export interface PlanDraft {
  id: string;
  majorCode: string;
  majorName: string;
  simMajorName: string;
  targetJobTitle: string;
  jobId: string;
  addCourseNames: string[];
  addSkills: string[];
  removeCourseNames: string[];
  beforeMatch: number;
  afterMatch: number;
  note: string;
  createdAt: string;
}

const KEY = 'puhe-plan-draft-v1';

export function loadDraft(): PlanDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as PlanDraft;
    if (!d || typeof d.simMajorName !== 'string') return null;
    return d;
  } catch {
    return null;
  }
}

export function saveDraft(d: Omit<PlanDraft, 'id' | 'createdAt'>): PlanDraft {
  const full: PlanDraft = { ...d, id: `draft-${Date.now().toString(36)}`, createdAt: new Date().toISOString() };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(full));
    window.dispatchEvent(new CustomEvent('puhe-draft-change', { detail: full }));
  } catch { /* storage full / private mode */ }
  return full;
}

export function clearDraft() {
  try {
    window.localStorage.removeItem(KEY);
    window.dispatchEvent(new CustomEvent('puhe-draft-change', { detail: null }));
  } catch { /* ignore */ }
}
