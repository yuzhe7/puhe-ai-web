'use client';
import {useEffect,useRef,useState} from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

import Link from 'next/link';

const areas = [['专业同质化','/majors'],['岗位技能缺口','/graph?side=demand'],['知识点溯源','/graph']] as const;

export default function Sculpture(){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [paused,setPaused]=useState(false);
  const reset=useRef(()=>{});
  const stop=useRef(false);
  useEffect(()=>{
    const c=canvas.current!;
    const ctx=c.getContext('2d');
    if(!ctx)return;
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduce){stop.current=true;setPaused(true);}
    const tau=Math.PI*2, sin=Math.sin,cos=Math.cos;
    let seed=324;
    const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    // A torus knot with a locally perpendicular cross-section.
    function center(t:number){
      const r=152+61*cos(3*t);
      return [r*cos(2*t), r*sin(2*t),92*sin(3*t)];
    }
    type Point={x:number;y:number;z:number;r:number;color:number;alpha:number};
    const points:Point[]=[];
    const connections:number[][]=[];
    const bands=42,steps=260;
    for(let i=0;i<steps;i++){
      const t=i/steps*tau,[x,y,z]=center(t),[a,b,d]=center(t+.001);
      const len=Math.hypot(a-x,b-y,d-z),u=(a-x)/len,v=(b-y)/len,w=(d-z)/len,h=Math.hypot(u,v);
      for(let j=0;j<bands;j++){
        const p=tau*j/bands+t*2.5,rr=32+9*sin(3*t+.7)+random()*3;
        const m=rr*cos(p),n=rr*sin(p),k=points.length;
        points.push({x:x+(-v*m-u*w*n)/h,y:y+(u*m-v*w*n)/h,z:z+h*n,r:j%6===0?1.32:.84,color:(sin(t*2+.8)+1)/2,alpha:.94});
        if(j%2===0)connections.push([k,(k+bands)%(steps*bands)]);
        if(i%4===0)connections.push([k,i*bands+(j+1)%bands]);
      }
    }
    const satellites=points.length;
    for(let i=0;i<195;i++){
      const a=random()*tau, r=165+random()*136, z=(random()-.5)*375;
      points.push({x:r*cos(a),y:r*sin(a),z,r:i%11?random()*1.9+.4:4+random()*4,color:random(),alpha:.5+random()*.45});
    }
    for(let i=satellites;i<points.length;i++){
      const a=points[i];
      for(let j=i+1;j<points.length;j++){
        const b=points[j];
        if(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<115)connections.push([i,j]);
      }
    }
    const projected=points.map(()=>({x:0,y:0,k:1}));
    let angle=.25,tilt=-.24,frame=0,last=0,visible=true,dirty=true;
    let drag:{x:number;y:number;a:number;b:number}|null=null;
    function draw(){
      if(!ctx)return;
      const size=Math.min(1550,Math.round(c.clientWidth*Math.min(devicePixelRatio,2)));
      if(!size)return;
      if(c.width!==size)c.width=c.height=size;
      ctx.setTransform(size/690,0,0,size/690,size/2,size/2);
      ctx.clearRect(-345,-345,690,690);
      const l=cos(angle),m=sin(angle),s=sin(tilt),t=cos(tilt);
      points.forEach((p,i)=>{
        const z=p.z*l+p.x*m,k=920/(1020-(z*t+p.y*s)),x=(p.x*l-p.z*m)*k,y=(p.y*t-z*s)*k;
        const v=projected[i];v.x=x*.94+y*.34;v.y=y*.94-x*.34;v.k=k;
      });
      const gradient=ctx.createLinearGradient(-205,-140,235,110);
      gradient.addColorStop(0,'#349eea');gradient.addColorStop(.42,'#3845de');gradient.addColorStop(.8,'#7346ed');gradient.addColorStop(1,'#a67afa');
      ctx.strokeStyle=gradient;ctx.lineWidth=.8;
      for(let pass=0;pass<2;pass++){
        ctx.beginPath();
        for(const [a,b] of connections){
          if((a>=satellites)!==!!pass)continue;
          ctx.moveTo(projected[a].x,projected[a].y);ctx.lineTo(projected[b].x,projected[b].y);
        }
        ctx.globalAlpha=pass?.20:.34;ctx.stroke();
      }
      ctx.fillStyle=gradient;
      for(let i=0;i<points.length;i++){
        const p=points[i],{x,y,k}=projected[i],r=p.r*k;
        ctx.globalAlpha=Math.min(1,p.alpha*(k-.45)*1.55);
        if(i<satellites)ctx.fillRect(x-r,y-r,2*r,2*r);
        else{
          ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
          if(r>3){ctx.globalAlpha=.12;ctx.beginPath();ctx.arc(x,y,r*1.9,0,tau);ctx.fill();}
        }
      }
    }
    function loop(now:number){
      if(visible&&(dirty||(!stop.current&&!drag&&now-last>42))){
        if(!stop.current&&!drag)angle+=Math.min(70,now-last)*.000095;
        last=now;dirty=false;draw();
      }
      frame=requestAnimationFrame(loop);
    }

    let moved=false,timer=0;
    reset.current=()=>{window.clearTimeout(timer);angle=.25;tilt=-.24;dirty=true;};
    const start=(e:PointerEvent)=>{
      if(e.button!==0||!e.isPrimary)return;
      window.clearTimeout(timer);
      moved=false;
      c.setPointerCapture(e.pointerId);
      drag={x:e.clientX,y:e.clientY,a:angle,b:tilt};
    };
    const move=(e:PointerEvent)=>{
      if(!drag || !e.isPrimary)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.hypot(dx,dy)>5)moved=true;
      if(moved){angle=drag.a+dx/120;tilt=drag.b+dy/120;dirty=true;}
    };
    const finish=(e:PointerEvent)=>{
      if(!drag||!e.isPrimary||moved)return;
      const box=c.getBoundingClientRect();
      const x=((e.clientX-box.left)/box.width-.5)*690;
      const y=((e.clientY-box.top)/box.height-.5)*690;
      if(!projected.some((p,i)=>i<satellites && (p.x-x)**2+(p.y-y)**2<225))return;
      const zone=Math.abs(x)<78?2:x<0?0:1;
      timer=window.setTimeout(()=>c.parentElement?.querySelector<HTMLAnchorElement>('.orbit-'+zone)?.click(),320);
    };
    const restore=()=>reset.current();
    c.addEventListener('pointerup',finish);
    c.addEventListener('dblclick',restore);
    const end=()=>{drag=null;};
    const obs=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;});
    const resize=new ResizeObserver(()=>{dirty=true;});
    obs.observe(c);resize.observe(c);
    c.addEventListener('pointerdown',start);c.addEventListener('pointermove',move);c.addEventListener('lostpointercapture',end);
    frame=requestAnimationFrame(loop);
    return ()=>{window.clearTimeout(timer);c.removeEventListener('pointerup',finish);c.removeEventListener('dblclick',restore);cancelAnimationFrame(frame);obs.disconnect();resize.disconnect();c.removeEventListener('pointerdown',start);c.removeEventListener('pointermove',move);c.removeEventListener('lostpointercapture',end);};
  },[]);
  return <div className="ph-sculpt">
    <div className="ph-rings" aria-hidden/>
    <canvas ref={canvas} aria-label="可拖动旋转的三维知识网络示意"/>

    {areas.map(([label,url],i)=><Link key={url} className={'orbit-link orbit-'+i} href={url}>{label}</Link>)}
    <div className="orbit-tools">
      <span className="orbit-hint">拖动旋转 · 点击节点进入</span>
      <button aria-label="恢复初始视角" title="恢复初始视角" onClick={()=>reset.current()}><RotateCcw size={14}/></button>
      <button className="ph-motion" onClick={()=>{stop.current=!paused;setPaused(!paused);}}>{paused?<Play size={12}/>:<Pause size={12}/>} {paused?'继续旋转':'暂停旋转'}</button>
    </div>
  </div>;
}
