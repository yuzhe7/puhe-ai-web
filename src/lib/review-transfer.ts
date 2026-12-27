export interface Transfer {
  major:string;
  job:string;
  budget:number;
  modules:{name:string;status:string;location:string}[];
}
export const transferKey='puhe:review-transfer:v1';
export function readTransfer():Transfer|null{
  try{
    const data=JSON.parse(sessionStorage.getItem(transferKey)||'null');
    if(!data || typeof data.major!=='string'||typeof data.job!=='string'||
      ![16,32,48,64,80,96].includes(data.budget)||!Array.isArray(data.modules)||
      !data.modules.length||data.modules.length*16>data.budget||
      !data.modules.every((m:Transfer['modules'][number])=>m&&typeof m.name==='string'&&typeof m.status==='string'&&typeof m.location==='string'))return null;
    return data;
  }catch{return null;}
}
