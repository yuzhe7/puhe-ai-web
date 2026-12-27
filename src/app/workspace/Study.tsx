'use client';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import s from './desk.module.css';

export type FocusGroup = {
  key: string;
  ability: string;
  hits: string[];
  evidence: '规则命中' | '语义推断';
  score?: number;
  extra: string;
  keywords: string[];
};

export default function Study({
  groups, courses, unlinked, url, focus, onFocus,
}: {
  groups: FocusGroup[];
  courses: string[];
  unlinked: string[];
  url: string;
  focus: string | null;
  onFocus: (key: string | null) => void;
}) {
  const ruled = groups.filter((g) => g.evidence === '规则命中').length;
  const inferred = groups.length - ruled;
  const shown = groups.slice(0, 6);
  const nodes = shown.flatMap((g, i) => g.hits.slice(0, 2).map((name) => ({ name, i })));
  const y = (i: number, n: number) => (i + 0.5) * 100 / n;
  const active = groups.find((g) => g.key === focus) || null;

  return <div className={s.study}>
    <header>
      <b>课程与候选能力</b>
      <span className={s.studyStat}>
        规则命中 {ruled} · 语义对齐 {inferred} · 待核对 {unlinked.length}
      </span>
      <Link href={url}>公开图谱 <ArrowUpRight size={14}/></Link>
    </header>
    <div className={s.diagramHead}><span>学校公开课程 · {courses.length} 门</span><span>候选能力 · ESCO / 主引擎技能</span></div>
    <div className={s.diagram} style={{ height: Math.max(205, nodes.length * 38) }}>
      <div>{nodes.map(({ name, i }) => (
        <button key={name + i} aria-pressed={focus === shown[i].key} onClick={() => onFocus(focus === shown[i].key ? null : shown[i].key)}>{name}</button>
      ))}</div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {nodes.map(({ i, name }, j) => {
          const a = y(j, nodes.length), b = y(i, shown.length);
          return <g key={name + i} className={focus === shown[i].key ? s.current : undefined}>
            <path d={`M0,${a} C44,${a} 56,${b} 100,${b}`} fill="none" stroke="currentColor" strokeOpacity=".13" strokeWidth="12" vectorEffect="non-scaling-stroke"/>
            <path d={`M0,${a} C44,${a} 56,${b} 100,${b}`} vectorEffect="non-scaling-stroke" fill="none" stroke={focus === shown[i].key ? 'var(--sea)' : 'rgb(var(--ink-300))'} strokeWidth={focus === shown[i].key ? 2 : 1}/>
            <path d={`M0,${a} C44,${a} 56,${b} 100,${b}`} vectorEffect="non-scaling-stroke" stroke="currentColor" fill="none" strokeWidth="4" strokeDasharray="3 1400" pathLength="1400" strokeLinecap="round"/>
          </g>;
        })}
      </svg>
      <div>{shown.map((g) => (
        <button key={g.key} aria-pressed={focus === g.key} onClick={() => onFocus(focus === g.key ? null : g.key)}>{g.ability}</button>
      ))}</div>
    </div>
    {groups.length > shown.length && <small className={s.moreHint}>另有 {groups.length - shown.length} 项候选能力，未映射课程 {unlinked.length} 门（未建立关联不代表教学缺失）。</small>}
    {active ? <div className={s.note} aria-live="polite">
      <div className={s.noteTop}>
        <strong>{active.ability}</strong>
        <span className={`${s.badge} ${active.evidence === '规则命中' ? s.badgeRule : s.badgeInfer}`}>{active.evidence}{active.score ? ` · ${active.score.toFixed(2)}` : ''}</span>
      </div>
      <small>{active.hits.join('、')}</small>
      <small>{active.extra}</small>
      <button type="button" className={s.linkBtn} onClick={() => onFocus(null)}>取消能力关联</button>
    </div> : <div className={s.note}>
      <small>点击任一课程或候选能力，可查看证据等级并在下方招聘条件中联动筛选相关记录。</small>
    </div>}
    {unlinked.length > 0 && <details className={s.unlinked}>
      <summary>待核对课程 · {unlinked.length} 门</summary>
      <p>{unlinked.join('、')}</p>
      <small>未建立关联不代表教学缺失；规则命中为课程名证据，语义对齐为对齐度推断，均需人工复核。</small>
    </details>}
  </div>;
}
