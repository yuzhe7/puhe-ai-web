import { redirect } from 'next/navigation';
import Landing from '@/components/Landing';

export default async function Home({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams;
  if(params.major || params.job){
    const query=new URLSearchParams();
    for(const key of ['major','job','scope']) if(typeof params[key]==='string') query.set(key,params[key]);
    redirect('/workspace?'+query.toString());
  }
  return <Landing/>;
}
