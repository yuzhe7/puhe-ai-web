/** 试点校本校范围与全国学科目录观察池的统一口径。 */
import { majors, courses } from './dataset';
import { groupOf } from './hot-majors';
import type { Course, Major } from './types';

export type DataScope = 'school' | 'all';

const SCOPE_LABELS: Record<DataScope, string> = {
  school: '本校范围（试点校抽样专业）',
  all: '全部范围（本校 + 全国观察池）',
};

/** sourceId=pilot 是本校专业的唯一判定依据；未登记名称不误判为试点专业。 */
export function isPilotMajor(major: Major | string): boolean {
  const name = typeof major === 'string' ? major : major.name;
  const registered = majors.find((m) => m.name === name);
  return registered !== undefined && groupOf(registered.name).sourceId === 'pilot';
}

/** school 仅返回试点校专业；all 保留完整目录。返回副本，避免调用方污染静态数据。 */
export function majorsInScope(scope: DataScope): Major[] {
  return scope === 'all' ? majors.slice() : majors.filter((m) => isPilotMajor(m));
}

/** 课程按其所归属的专业范围隔离；产业岗位与技能仍作为全国需求侧观察数据。 */
export function coursesInScope(scope: DataScope): Course[] {
  if (scope === 'all') return courses.slice();
  const names = new Set(majorsInScope(scope).flatMap((m) => m.courses));
  return courses.filter((c) => names.has(c.name));
}

export function scopeLabel(scope: DataScope): string {
  return SCOPE_LABELS[scope];
}
