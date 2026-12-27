const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage({viewport:{width:390,height:844}});
 p.setDefaultTimeout(25000);
 const base=process.env.LIBRARY_BASE||'http://127.0.0.1:3197';
 await p.goto(base+'/diagnosis/plan?major=081101',{timeout:60000});
 await p.waitForFunction(()=>document.querySelector('select')?.value==='水利水电工程');
 const box=p.getByLabel('方案原文');
 await p.getByText('试读水工建筑物大纲').click();
 await p.getByText(/找到 1 \/ 17/).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 const resp=p.waitForResponse(r=>r.url().endsWith('/api/ingest'));
 await p.getByLabel('上传培养方案').setInputFiles(process.env.PLAN_FILE||{name:'课程.txt',mimeType:'text/plain',buffer:Buffer.from('《水工建筑物》课程大纲\n重点：水工建筑物\n第二章 岩基上的重力坝（6 学时）')});
 const r=await resp;
 const data=await r.json();
 console.log(r.status(),data.error||data.text?.slice(0,130));
 assert.equal(r.status(),200);
 assert.equal(r.headers()['cache-control'],'no-store');
 await p.waitForFunction(()=>document.querySelector('textarea')?.value.includes('重力坝')&&!document.querySelector('textarea').disabled);
 await p.getByLabel('证据类型').selectOption({label:'章节'});
 console.log((await p.locator('summary').allTextContents()).slice(0,4));
 await p.locator('summary').filter({hasText:'重力坝'}).first().waitFor();
 await box.fill('课程：水工建筑物、材料力学、结构力学\n知识点：水闸、坝体稳定\n学分 2');
 await p.getByText(/找到 3 \/ 17/).waitFor();
 const download=p.waitForEvent('download');
 await p.getByText('导出审查记录 ↓').click();
 const report=JSON.parse(require('fs').readFileSync(await (await download).path(),'utf8'));
 assert.equal(report.items.filter(r=>r.kind==='知识点候选').length,2);
 await box.fill('先修课程：材料力学、结构力学');
 await p.getByText(/另有 2 门/).waitFor();
 if(process.env.PLAN_TABLE){
   await p.getByLabel('上传培养方案').setInputFiles(process.env.PLAN_TABLE);

   await p.waitForFunction(()=>document.querySelector('textarea')?.value.includes('电路实验'));
   await p.getByLabel('证据类型').selectOption({label:'学时与学分'});
   const next=p.getByText(/显示更多依据/);
   while(await next.count()) await next.click();
   await p.locator('summary').filter({hasText:'电路 · 4.5 学分 / 72 学时'}).first().waitFor();
 }
 await box.fill('课程：软件测试\n知识点：边界值分析、回归测试\n学时 32');
 await p.getByLabel('岗位关键词').fill('回归测试、软件测试、SQL、sql');
 await p.getByText('将当前原文设为旧版').click();
 await box.fill('课程：软件测试\n知识点：边界值分析\n课程：数据库\n知识点：SQL\n学时 48');
 await p.getByText(/旧版 1 \/ 3.*当前 1 \/ 3/).waitFor();
 await p.getByText(/旧版 第 2 行/).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 const exported=p.waitForEvent('download');
 await p.getByText('导出审查记录 ↓').click();
 const diff=JSON.parse(require('fs').readFileSync(await (await exported).path(),'utf8')).analysis;
 assert.equal(diff.changes[0].added[0].value,'数据库');
 assert.equal(diff.now.hits[2].evidence[0].course,'数据库');
 assert.equal(diff.before.hits[0].evidence[0].course,'软件测试');
 assert.equal(diff.now.hits[1].status,'仅课程名命中');
 await p.getByText('取消对比').click();
 assert.equal(await p.getByText('两版方案变化').count(),0);
 console.log('plan OK');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
