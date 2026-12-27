const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage();const assert=require('node:assert/strict');
p.setDefaultTimeout(12000);
if(process.env.PHASE==='light-')await p.addInitScript(()=>localStorage.setItem('puhe-theme','light')); p.on('pageerror',e=>console.log(e.message.slice(0,90)));
for(const [name,url] of Object.entries({directory:'majors',route:'path',assets:'data'})){
await p.setViewportSize({width:1440,height:900});
await p.goto(process.env.LIBRARY_BASE+'/'+url,{timeout:60000});
await p.waitForTimeout(1600);
for(const width of [1440,390,320]){
await p.setViewportSize({width,height:900});await p.waitForTimeout(400);
console.log(name,width,await p.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll('main')].map(m=>m.scrollWidth-m.clientWidth)]));
if(width!==320)await p.screenshot({path:'.ui-audit/'+process.env.PHASE+name+width+'.png'});
}
if(name==='directory'){
 await p.getByRole('button',{name:'分类与数据来源'}).click();
 await p.getByText('数据来源与口径',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),320);
 await p.getByRole('button',{name:'专业清单',exact:true}).click();
 await p.getByLabel('筛选分析样本').fill('080902');
 await p.waitForFunction(()=>document.querySelectorAll('.directory-row').length===1);
 await p.getByRole('button',{name:'详情',exact:true}).click();
 await p.getByText(/招生网课程摘录/).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),320);
}
if(name==='route'){
 await p.getByLabel('所在专业').selectOption({label:'软件工程'});
 await p.locator('#known button[aria-pressed]').first().click();
 await p.getByText(/已选 1 个知识点/).waitFor();
 const event=p.waitForEvent('download');
 await p.getByRole('button',{name:'导出学习计划'}).click();
 const md=require('fs').readFileSync(await (await event).path(),'utf8');
 assert(md.includes('软件工程'));
 await p.locator('#skills button[aria-expanded]').first().click();
 await p.locator('#skills button[aria-expanded=true]').waitFor();
}
if(name==='assets'){
 await p.getByRole('button',{name:'检索验证'}).click();
 const res=p.waitForResponse(r=>r.url().endsWith('/api/rag'));
 await p.getByRole('button',{name:'检索',exact:true}).click();
 assert.equal((await res).status(),200);
 await p.getByRole('button',{name:'数据治理'}).click();
 await p.getByText('数据资产全景',{exact:true}).waitFor();
 await p.getByRole('button',{name:'资料入库'}).click();
 await p.locator('input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.alloc(4194305)});
 await p.getByText('图片不能超过 4 MB。').waitFor();
}
console.log(name,'OK');
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
