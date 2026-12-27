import Link from 'next/link';
import { profileFor } from '@/lib/public-profile';
import ProfileView from './ProfileView';

export default async function ProfilePage({searchParams}:{searchParams:Promise<{major?:string}>}){
  const {major}=await searchParams;
  const profile=profileFor(major || '080902');
  if(!profile) return <Link href="/majors/library">未找到该专业，返回全国目录 →</Link>;
  return <ProfileView key={profile.code} profile={profile}/>;
}
