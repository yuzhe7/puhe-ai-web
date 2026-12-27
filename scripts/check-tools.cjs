const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage();const assert=require('node:assert/strict');
p.setDefaultTimeout(12000);
if(process.env.PHASE==='light-')await p.addInitScript(()=>localStorage.setItem('puhe-theme','light')); p.on('pageerror',e=>console.log(e.message.slice(0,90)));
for(const [name,url] of Object.entries({sim:'simulate',chat:'copilot',paper:'report'})){
await p.setViewportSize({width:1440,height:900});
await p.goto(process.env.LIBRARY_BASE+'/'+url,{timeout:60000});
await p.waitForTimeout(1600);
for(const width of [1440,390,320]){
await p.setViewportSize({width,height:900});await p.waitForTimeout(400);
console.log(name,width,await p.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll('main')].map(m=>m.scrollWidth-m.clientWidth)]));
if(width!==320)await p.screenshot({path:'.ui-audit/'+process.env.PHASE+name+width+'.png'});
}
if(name==='sim'){
  await p.getByText('预算内寻优',{exact:true}).click();
  await p.getByText('导出方案',{exact:true}).waitFor();
  const download=p.waitForEvent('download');
  await p.getByText('导出方案',{exact:true}).click();
  const file=JSON.parse(require('fs').readFileSync(await (await download).path(),'utf8'));
  assert(file.result.after.totalHours<=file.result.before.totalHours+file.budget);
  await p.locator('#outcome summary').click();
  await p.locator('#outcome canvas').first().waitFor();
}
if(name==='chat'&&await p.getByText('本地分析模式',{exact:true}).count()){
  await p.locator('.lab-intro button').first().click();
  await p.locator('.lab-history').getByText(/次工具调用/).first().waitFor();
  await p.locator('.lab-chatbar button').click();
  await p.locator('.lab-intro').waitFor();
  console.log('local chat OK');
}
if(name==='paper'){
  await p.locator('.lab-config-toggle').click();
  await p.getByLabel('目标专业').selectOption({label:'水利水电工程'});
  await p.getByText('课程负责人',{exact:true}).first().click();
  await p.getByText('执行摘要',{exact:false}).first().waitFor();
  assert.notEqual(await p.getByLabel('目标课程').inputValue(),'数据结构');
  assert.equal(await p.locator('.lab-document h2').innerText(),'水利水电工程');
  await p.emulateMedia({media:'print'});
  assert(!await p.locator('.lab-settings').isVisible());
  assert((await p.pdf({format:'A4'})).length>5000);
  console.log('print OK');
}
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
