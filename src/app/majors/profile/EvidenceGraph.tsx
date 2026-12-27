'use client';
import dynamic from 'next/dynamic';
import {useMemo,useState} from 'react';
import type {EChartsOption} from 'echarts';
import type {Profile} from '@/lib/public-profile';
import links from '../../../../public/evidence/links.json';

const Chart=dynamic(()=>import('@/components/EChart'),{ssr:false});
export default function EvidenceGraph({p}:{p:Profile}){
  const [picked,pick]=useState('major');
  const [offset,move]=useState(0);
  const {nodes,option}=useMemo(()=>{
    const nodes:{id:string;name:string;detail:string;url:string;symbolSize:number;itemStyle:{color:string}}[]=[];
    const edges:{source:string;target:string;lineStyle:{type:'solid'|'dashed';color:string}}[]=[];
    const add=(id:string,name:string,detail:string,url:string,color:string)=>{
      nodes.push({id,name,detail,url,symbolSize:id==='major'?38:17,itemStyle:{color}});
    };
    const connect=(source:string,target:string,inferred=false)=>edges.push({source,target,lineStyle:{type:inferred?'dashed':'solid',color:inferred?'#98682a':'#648ba8'}});
    add('major',p.name,p.code+' · 教育部 2026 年本科专业目录',links[2],'#203d74');
    for(const course of p.courses){
      add('c'+course,course,'河北水利电力学院招生网列出的课程',p.url,'#13776d');
      connect('major','c'+course);
    }
    for(const path of p.paths){
      add(path.skill,path.ability,'课程名推断 · ESCO '+path.label,'https://data.europa.eu/esco/skill/'+path.skill,'#ae7623');
      for(const n of path.hits)connect('c'+n,path.skill,true);
      if(!nodes.some(n=>n.id===path.soc)){
        add(path.soc,path.occupation,'国际职业参照 · O*NET '+path.soc,links[40],'#815e42');
      }
      connect(path.skill,path.soc,true);
    }
    for(const [id,unit,post,degree,award,condition,other] of p.records.slice(offset,offset+8)){
      add('j'+id,unit+' · '+post,'统招表第 '+id+' 行 · '+[degree,award,condition,other].join(' '),links[32],'#4366b0');
      connect('major','j'+id);
    }
    const option:EChartsOption={series:[{type:'graph',layout:'force',roam:true,draggable:true,
      data:nodes,links:edges,force:{repulsion:220,edgeLength:[65,115],gravity:0.14},
      label:{show:true,position:'right',color:'#334155',width:115,overflow:'truncate'},
      labelLayout:{hideOverlap:true},emphasis:{focus:'adjacency'},lineStyle:{opacity:0.8,width:1.3}}]};
    return {nodes,option};
  },[p,offset]);
  const node=nodes.find(n=>n.id===picked) || nodes[0];
  return <section id="graph">
    <header><h3>公开数据图谱</h3>
      {p.records.length>8 && <button onClick={()=>{move(offset+8>=p.records.length?0:offset+8);pick('major')}}>切换岗位组 · {offset+1}–{Math.min(offset+8,p.records.length)} / {p.records.length}</button>}
    </header>
    {nodes.length===1?<p>暂无可连接的课程或招聘记录。</p>:<>
      <p>实线连接学校课程和明确列出专业代码的岗位。虚线表示推断关系。拖动节点调整布局，点击核对来源。</p>
      <Chart height={420} option={option} onEvent={event=>{
        const e=event as {dataType?:string;data?:{id:string}};
        if(e.dataType==='node' && e.data)pick(e.data.id);
      }}/>
      <a href={node.url} target="_blank" rel="noreferrer">{node.name} ↗</a>
      <p>{node.detail}</p>
    </>}
  </section>;
}
