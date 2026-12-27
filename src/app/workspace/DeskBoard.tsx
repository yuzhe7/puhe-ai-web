'use client';
import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Study, { type FocusGroup } from './Study';
import { recordMeta, type RecordMeta } from '@/lib/record-meta';
import type { Profile } from '@/lib/public-profile';
import s from './desk.module.css';

const GENERIC = new Set(['数据', '分析', '处理', '管理', '技术', '系统', '工程', '能力', '基础', '方法', '应用', '开发', '设计', '优化', '治理', '合规', '智能', '服务', '平台', '工具', '流程', '模型', '算法', '网络', '安全', '信息', '计算', '软件', '硬件', '测试', '运维', '产品', '运营', '营销', '沟通', '文档', '规范', '项目', '团队', '学习', '本科', '及以上', '专业']);

function buildGroups(p: Profile): FocusGroup[] {
  const rules: FocusGroup[] = p.paths.map((path) => ({
    key: 'rule:' + path.skill,
    ability: path.ability,
    hits: path.hits,
    evidence: '规则命中',
    extra: `O*NET ${path.soc} · ${path.occupation}`,
    keywords: [path.ability, path.label, ...path.hits].filter((k) => k.length >= 2 && !GENERIC.has(k)),
  }));
  const inferred: FocusGroup[] = p.alignments.slice(0, 12).map((a) => ({
    key: 'core:' + a.ability,
    ability: a.ability,
    hits: a.hits,
    evidence: '语义推断',
    score: a.score,
    extra: `主引擎技能 · ${a.category} · 产业需求强度 ${a.demand}`,
    keywords: [a.ability, ...a.aliases, ...a.hits].filter((k) => k.length >= 2 && !GENERIC.has(k)),
  }));
  return [...rules, ...inferred];
}

function planTarget(rows: RecordMeta[]): string {
  const parts = rows.flatMap((r) => [r.post, r.degree, r.award, r.majorReq, r.other]);
  const tokens = parts
    .flatMap((t) => t.split(/[；;。、，,\n（）()【】\[\]：:]/))
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 24);
  return [...new Set(tokens)].join('、').slice(0, 500);
}

export default function DeskBoard({ profile, profileHref }: { profile: Profile; profileHref: string }) {
  const [focus, setFocus] = useState<string | null>(null);
  const [linkOnly, setLinkOnly] = useState(false);
  const [tag, setTag] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [count, setCount] = useState(5);
  const [checked, setChecked] = useState<string[]>([]);

  const groups = useMemo(() => buildGroups(profile), [profile]);
  const active = groups.find((g) => g.key === focus) || null;
  const metas = useMemo(() => profile.records.map(recordMeta), [profile.records]);
  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    metas.forEach((m) => m.tags.forEach((t) => map.set(t, (map.get(t) || 0) + 1)));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [metas]);

  const relatedCount = useCallback((m: RecordMeta) => active
    ? active.keywords.reduce((n, k) => n + (m.text.toLowerCase().includes(k.toLowerCase()) ? 1 : 0), 0)
    : 0, [active]);

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const scored = metas.filter((m) => {
      if (q && !m.text.toLowerCase().includes(q)) return false;
      if (tag && !m.tags.includes(tag)) return false;
      return true;
    }).map((m) => ({ m, rel: relatedCount(m) }));
    const filtered = active && linkOnly ? scored.filter((x) => x.rel > 0) : scored;
    if (active) filtered.sort((a, b) => b.rel - a.rel || a.m.id.localeCompare(b.m.id));
    return filtered.map((x) => x.m);
  }, [metas, filter, tag, active, linkOnly, relatedCount]);

  const hitCount = useMemo(() => active ? metas.filter((m) => relatedCount(m) > 0).length : 0, [metas, active, relatedCount]);

  const chosen = metas.filter((m) => checked.includes(m.id));
  const reviewHref = chosen.length
    ? '/diagnosis/plan?major=' + encodeURIComponent(profile.name)
      + '&job=' + encodeURIComponent('石家庄 2026 统招 · ' + chosen[0].unit + (chosen.length > 1 ? ` 等 ${chosen.length} 条` : ''))
      + '&target=' + encodeURIComponent(planTarget(chosen))
    : '';

  function toggle(id: string) {
    setChecked((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  return <>
    <section className={s.stage}>
      <div className={s.intro}>
        <small>本科专业　/　{profile.code}</small>
        <h2>{profile.name}</h2>
        <p>学校公开课程共 <strong>{profile.courses.length}</strong> 门。石家庄 2026 年统招中，<strong>{profile.units}</strong> 家单位的 <strong>{profile.records.length}</strong> 条记录列出本专业代码。</p>
        <div className={s.actions}>
          <Link className={s.primary} href={profileHref}>查看专业画像 <ArrowRight size={17}/></Link>
          <Link href={'/diagnosis/plan?major=' + encodeURIComponent(profile.code)}>审查培养方案</Link>
        </div>
      </div>
      <Study
        key={profile.code}
        groups={groups}
        courses={profile.courses}
        unlinked={profile.unlinked}
        url={profileHref + '#graph'}
        focus={focus}
        onFocus={setFocus}
      />
    </section>

    <section className={s.records}>
      <header>
        <h3>招聘条件 <small>{list.length} / {metas.length} 条</small></h3>
        <div className={s.headLinks}>
          {active && hitCount > 0 && <button type="button" className={s.linkToggle} aria-pressed={linkOnly} onClick={() => setLinkOnly(!linkOnly)}>
            {linkOnly ? '仅看关联' : '关联优先'}「{active.ability}」· 命中 {hitCount} 条
          </button>}
          {active && hitCount === 0 && <span className={s.noRel}>统招公告以专业代码为主，未直接出现「{active.ability}」<Link href={'/diagnosis?major=' + encodeURIComponent(profile.name)}>去三维诊断 →</Link></span>}
          <Link href={profileHref + '#jobs'}>核对全部记录 <ArrowUpRight size={15}/></Link>
        </div>
      </header>

      {metas.length > 0 ? <>
        {tagCounts.length > 0 && <div className={s.tags} aria-label="按条件标签筛选">
          {tagCounts.map(([t, n]) => <button key={t} type="button" aria-pressed={tag === t} onClick={() => { setTag(tag === t ? null : t); setCount(5); }}>
            {t} <span>{n}</span>
          </button>)}
          {tag && <button type="button" className={s.clear} onClick={() => setTag(null)}>清除标签</button>}
        </div>}
        <div className={s.find}>
          <input type="search" aria-label="筛选招聘条件" placeholder="搜索单位、岗位、专业要求或限制条件" value={filter} onChange={(e) => { setFilter(e.target.value); setCount(5); }}/>
          <span role="status">{list.length} 条记录</span>
        </div>
        <div className={s.columns}><span/><span>招聘单位 / 岗位</span><span>学历学位</span><span>命中代码</span><span>计划人数</span></div>
        {list.slice(0, count).map((m, i) => <div key={m.id + i} className={s.record}>
          <label className={s.row}>
            <input type="checkbox" checked={checked.includes(m.id)} onChange={() => toggle(m.id)} aria-label={`选择 ${m.unit} ${m.post}`}/>
            <span className={s.unitCell}>
              <b>{m.unit}</b>
              <small>{m.post}</small>
              {active && relatedCount(m) > 0 && <span className={s.relTag}>关联「{active.ability}」· {relatedCount(m)} 项</span>}
              {m.tags.length > 0 && <span className={s.rowTags}>{m.tags.join(' · ')}</span>}
            </span>
            <span>{[m.degree, m.award].filter(Boolean).join(' / ')}</span>
            <span className={s.codes}>{m.codes.length ? m.codes.join('、') : '—'}</span>
            <span>{m.count} 人</span>
          </label>
          <details className={s.raw}>
            <summary>查看专业要求与条件原文</summary>
            <p><b>专业要求：</b>{m.majorReq}</p>
            {m.other && <p><b>其他条件：</b>{m.other}</p>}
            <Link href={profileHref + '#job-' + m.id}>在专业画像中定位原记录 <ArrowUpRight size={12}/></Link>
          </details>
        </div>)}
        {!list.length && <button className={s.more} onClick={() => { setFilter(''); setTag(null); setFocus(null); }}>未找到记录，清除全部筛选</button>}
        {list.length > count && <button className={s.more} onClick={() => setCount(count + 8)}>再看 {Math.min(8, list.length - count)} 条 ↓</button>}

        {chosen.length > 0 && <div className={s.reviewBar} role="status">
          <span>已选 <strong>{chosen.length}</strong> 条统招记录 · 提取 {planTarget(chosen).split('、').filter(Boolean).length} 项条件关键词</span>
          <div>
            <button type="button" onClick={() => setChecked([])}>清空</button>
            <Link className={s.reviewGo} href={reviewHref}>送入培养方案审查 <ArrowRight size={15}/></Link>
          </div>
        </div>}
      </> : <p>暂无明确列出该代码的记录。可在全国目录检索大类或相近专业。</p>}
    </section>
  </>;
}
