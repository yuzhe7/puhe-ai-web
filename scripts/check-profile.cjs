const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage();
 const base=process.env.LIBRARY_BASE||'http://127.0.0.1:3197';
 p.setDefaultTimeout(20000);
 p.on('pageerror',e=>console.log(e.message));
 await p.goto(base+'/majors/library?q=080902',{timeout:60000});
 await p.getByText('专业画像 →',{exact:true}).first().click();
 await p.getByText('执行软件测试',{exact:true}).waitFor();
 await p.getByText('数据库管理',{exact:true}).click();
 await p.getByText('Database Administrators',{exact:true}).waitFor();
 await p.locator('#graph canvas').first().waitFor();
 await p.getByText(/切换岗位组/).click();
 await p.getByText(/9–16/).waitFor();
 assert.match(await p.locator('#jobs').innerText(),/新乐市档案馆/);
 await p.getByLabel('筛选招聘条件').fill('新乐市档案馆');
 assert.equal(await p.locator('#jobs details').count(),1);
 await p.setViewportSize({width:390,height:844});
 for(const name of ['软件工程','水利水电工程','电气工程及其自动化','计算机科学与技术','哲学']){
 await p.goto(base+'/majors/profile?major='+encodeURIComponent(name));
 await p.getByRole('heading',{name,exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 console.log(name,await p.locator('#courses button').count());
 if(name==='计算机科学与技术') await p.getByText(/缺少本校课程依据/).waitFor();
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
