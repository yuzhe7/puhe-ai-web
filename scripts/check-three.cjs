const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage();const assert=require('node:assert/strict');
p.setDefaultTimeout(12000);
if(process.env.PHASE==='light-')await p.addInitScript(()=>localStorage.setItem('puhe-theme','light')); p.on('pageerror',e=>console.log(e.message.slice(0,90)));
for(const [name,url] of Object.entries({graph:'graph',diagnosis:'diagnosis',simulate:'simulate'})){
await p.setViewportSize({width:1440,height:900});
await p.goto(process.env.LIBRARY_BASE+'/'+url,{timeout:60000});
await p.waitForTimeout(1600);
for(const width of [1440,390,320]){
await p.setViewportSize({width,height:900});await p.waitForTimeout(400);
console.log(name,width,await p.evaluate(()=>[document.documentElement.scrollWidth,...[...document.querySelectorAll('main')].map(m=>m.scrollWidth-m.clientWidth)]));
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
if(width!==320)await p.screenshot({path:'.ui-audit/'+process.env.PHASE+name+width+'.png'});
}
if(name==='graph'){
 await p.getByPlaceholder(/搜索节点或属性/).fill('计算机科学与技术');
 await p.getByText(/直接关联 [1-9]/).first().waitFor();
 await p.getByRole('button',{name:'清除',exact:true}).click();
}else if(name==='diagnosis'){
 const a=p.getByLabel('主专业',{exact:true}), other=p.getByLabel('对比专业',{exact:true});
 await a.selectOption({label:'软件工程'});
 await other.selectOption({label:'计算机科学与技术'});
 await p.waitForTimeout(500);
 assert.equal(await other.inputValue(),'计算机科学与技术');
 assert.equal(await other.locator('option').filter({hasText:/^软件工程$/}).count(),0);
}else{
 const hours=p.locator('.lab-live b').nth(1);
 const original=await hours.innerText();
 await p.locator('[title="移除课程"]').first().click();
 await p.waitForFunction(v=>Number(document.querySelectorAll('.lab-live b')[1].textContent)<Number(v),original);
 await p.getByRole('button',{name:'撤销',exact:true}).click();
 await p.waitForFunction(v=>document.querySelectorAll('.lab-live b')[1].textContent===v,original);
}
console.log(name,'OK');
}}finally{await b.close()}})()
