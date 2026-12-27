const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage({viewport:{width:1440,height:900}});
 const base=process.env.LIBRARY_BASE;
 await p.goto(base+'/simulate?major='+encodeURIComponent('软件工程'),{timeout:60000});
 const link=p.getByText('生成诊断报告');
 await link.waitFor();
 await p.locator('[title="移除课程"]').first().click();
 await p.waitForTimeout(650);
 const [q]=await Promise.all([p.waitForEvent('popup'),link.click()]);
 const summary=q.locator('[data-plan-summary]');
 await summary.waitFor();
 console.log(await summary.innerText());
 assert.match(await summary.innerText(),/移除/);
 assert.equal(await q.locator('.lab-document h2').innerText(),'软件工程');
 await q.screenshot({path:'.ui-audit/reform-report.png'});
 await q.emulateMedia({media:'print'});
 assert(await summary.isVisible()); await q.screenshot({path:'.ui-audit/reform-print.png'});
 await q.emulateMedia({media:'screen'});
 await q.context().grantPermissions(['clipboard-read','clipboard-write']);
 await q.getByText('复制 Markdown',{exact:true}).click();
 await q.getByText('已复制 Markdown').waitFor();
 assert.match(await q.evaluate(()=>navigator.clipboard.readText()),/移除/);
 await q.getByLabel('目标专业',{exact:true}).selectOption({label:'计算机科学与技术'});
 await summary.waitFor({state:'detached'});
 await q.reload();await summary.waitFor();
 await q.setViewportSize({width:320,height:900});
 await q.waitForTimeout(700);assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth),320);
 await q.screenshot({path:'.ui-audit/reform-mobile.png'});
 }finally{await b.close()}
})();

