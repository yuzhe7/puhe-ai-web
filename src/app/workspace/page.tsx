import Link from 'next/link';
import {ArrowUpRight, ArrowRight} from 'lucide-react';
import school from '../../../public/evidence/school.json';
import {profileFor} from '@/lib/public-profile';
import DeskBoard from './DeskBoard';
import s from './desk.module.css';

export default async function Workspace({searchParams}:{searchParams:Promise<{major?:string}>}){
  const requested=profileFor((await searchParams).major||'080902');
  const p=requested?.url?requested:profileFor('080902')!;
  const profile='/majors/profile?major='+p.code;
  return <div className={s.desk}>
    <div className={s.bar}>
      <form action="/workspace">
        <label>河北水利电力学院
          <select aria-label="研究专业" name="major" defaultValue={p.name} key={p.name}>
            {Object.keys(school).sort((a,b)=>a.localeCompare(b,'zh-CN')).map(name=><option key={name}>{name}</option>)}
          </select>
        </label>
        <button>切换</button>
      </form>
      <Link href="/majors/library">全国目录 <ArrowUpRight size={15}/></Link>
    </div>
    <DeskBoard key={p.code} profile={p} profileHref={profile}/>
    <footer className={s.bar}><a href={p.url} target="_blank" rel="noreferrer">学校专业介绍 ↗</a>
      <Link href="/workspace/overview">平台总览与演示工具 <ArrowRight size={15}/></Link></footer>
  </div>;
}
