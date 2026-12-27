const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
for(const theme of ['dark','light']){
 const p=await b.newPage();
 p.setDefaultTimeout(7000);
 await p.addInitScript(t=>localStorage.setItem('puhe-theme',t),theme);
 await p.goto(process.env.LIBRARY_BASE+'/diagnosis',{timeout:60000});
 await p.getByText('综合相似度').waitFor();
 for(const width of [1440,390,320]){
 await p.setViewportSize({width,height:940});await p.waitForTimeout(600);
 console.log(theme,width,await p.evaluate(()=>document.documentElement.scrollWidth));
 await p.screenshot({path:'.ui-audit/compare-'+theme+width+'.png'});
 }
 await p.locator('#comparison table button').first().click();
 const a=p.getByLabel('主专业',{exact:true}),other=p.getByLabel('对比专业',{exact:true});
 const value=await other.inputValue();
 await p.getByLabel('交换专业').click();assert.equal(await a.inputValue(),value);
 await p.getByText('查看矩阵',{exact:false}).click();await p.getByText(/查看全部 62/).click();await p.getByText(/返回分布图/).click();
 await p.locator('#comparison button[aria-pressed=false]').first().click();
}
}finally{await b.close()}})();
