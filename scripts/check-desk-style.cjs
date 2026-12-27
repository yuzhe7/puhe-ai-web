const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
for(const theme of ['dark','light']){
const p=await b.newPage();
await p.addInitScript(t=>localStorage.setItem('puhe-theme',t),theme);
for(const route of ['workspace','diagnosis']){
await p.goto(process.env.LIBRARY_BASE+'/'+route,{timeout:60000});
await p.waitForTimeout(1400);
for(const width of [1440,390,320]){
await p.setViewportSize({width,height:920});await p.waitForTimeout(650);
console.log(theme,route,width,await p.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth]));
if(width!==320)await p.screenshot({path:'.ui-audit/'+theme+route+width+'.png'});
}
if(route==='workspace'){
await p.getByRole('button',{name:'数据库管理'}).click();
assert.match(await p.locator('main [aria-live]').first().innerText(),/数据库原理/);
const q=p.getByLabel('筛选招聘条件');
await q.fill('不存在的单位');await p.getByText(/未找到记录/).click();
await p.getByText(/再看 8/).click();await q.fill('新乐市档案馆');
assert(await p.locator('main a').filter({hasText:'新乐市档案馆'}).count());
}
}
}
}finally{await b.close()}})();
