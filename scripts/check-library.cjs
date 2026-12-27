const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const p=await browser.newPage();
 const base=process.env.LIBRARY_BASE||'http://127.0.0.1:3197';
 p.setDefaultTimeout(15000);
 p.on('pageerror',e=>console.log(e.message));
 await p.goto(base+'/majors?q=080902',{timeout:60000});
 await p.getByRole('button',{name:'详情',exact:true}).first().click();
 await p.getByText('河北水利电力学院 · 招生网课程摘录 ↗').first().waitFor();
 await p.locator('a[href^="/majors/library?"]').first().click();
 const api=await (await p.request.get(base+'/api/majors')).json();
 const codes=new Map(require('../public/evidence/catalog.json').map(([c,n])=>[n,c]));
 assert.equal(codes.size,883);
 assert.equal(api.rows.length,62);
 for(const r of api.rows)assert.equal(r.code,codes.get(r.name),r.name);
 const q=p.locator('#library-search');
 await q.fill(''); await p.getByText('883 / 883').waitFor();
 await q.fill('080902');
 await p.getByRole('heading',{name:'软件工程',exact:true}).waitFor();
 await p.getByText('分析样本 →',{exact:true}).first().waitFor();
 await p.getByText('查统招岗位 →').first().click();
 await p.locator('article').first().waitFor();
 console.log('jobs',await p.locator('main').last().innerText().then(t=>t.slice(0,170)));
 await p.setViewportSize({width:390,height:844});
 for(const [name,word] of [['本校课程','JavaWeb'],['美国职业','Software Developers'],['欧盟技能','water']]){
 await p.getByRole('button',{name,exact:true}).click();
 await q.fill(word);
 await p.locator('article').first().waitFor();
 console.log(name,await p.locator('article h3').first().innerText(),await p.evaluate(()=>document.documentElement.scrollWidth));
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

