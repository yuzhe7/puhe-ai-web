const ts=require('typescript'),fs=require('fs'),assert=require('node:assert/strict');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {planPath,listKnowledgePoints,listJobs,listMajors}=require('../src/lib/pathway.ts');
let count=0,max=0;
for(const major of listMajors()){
 const known=listKnowledgePoints(major).slice(0,5).map(k=>k.name);
 for(const job of listJobs()){
  for(const k of [[],known]){
   const r=planPath(job.title,major,k);
   const items=r.semesters.flatMap(s=>s.items);
   assert(r.semesters.every(s=>s.hours<=96));
   assert.equal(r.estimatedHours,items.reduce((a,i)=>a+i.hours,0));
   for(const skill of r.skillPaths.filter(x=>x.readiness<70)){
    if(!skill.path.length)assert(items.some(i=>i.type==='产业模块'&&i.name===skill.skill));
    else for(const name of skill.path.slice(0,-1))assert(k.includes(name)||items.some(i=>i.name===name));
   }
   max=Math.max(max,r.semesters.length);
   count++;
  }
 }
}
const example=planPath('AI应用开发工程师');
console.log(count,max,example.semesters[0].items[0],example.skillPaths.find(s=>s.skill==='Python'));
