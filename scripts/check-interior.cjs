const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage();
p.setDefaultTimeout(12000);
if(process.env.PHASE==='light-')await p.addInitScript(()=>localStorage.setItem('puhe-theme','light')); p.on('pageerror',e=>console.log(e.message.slice(0,90)));
for(const [name,url] of Object.entries({desk:'workspace',portrait:'majors/profile?major=080902',graph:'graph',diag:'diagnosis'})){
await p.setViewportSize({width:1440,height:900});
await p.goto(process.env.LIBRARY_BASE+'/'+url,{timeout:60000});
await p.waitForTimeout(1600);
for(const width of [1440,390,320]){
await p.setViewportSize({width,height:900});await p.waitForTimeout(400);
console.log(name,width,await p.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll('main')].map(m=>m.scrollWidth-m.clientWidth)]));
if(width!==320)await p.screenshot({path:'.ui-audit/'+process.env.PHASE+name+width+'.png'});
}
if(name==='desk'){
  await p.getByRole('button',{name:'数据库管理',exact:true}).click();
  await p.getByLabel('研究专业').selectOption({label:'水利水电工程'});
  await p.getByRole('button',{name:'切换',exact:true}).click();
  await p.getByRole('heading',{name:'水利水电工程'}).waitFor();
  await p.goto(process.env.LIBRARY_BASE+'/workspace');
  await p.locator('a[href*="#job-"]').first().click();
  await p.locator('details[open][id^=job-]').first().waitFor();
}
if(name==='diag'){
  await p.getByText(/查看全部 62 个专业/).click();
  await p.getByText('返回相近专业').click();
  await p.getByText('能力偏差',{exact:true}).click();
  await p.getByText('知识点缺口',{exact:true}).click();
}
}
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
