import { test,expect } from '@playwright/test';
import {parseCourses,courseHeader,parseCsv,header,ranking,postings,benchmark} from '../src/app/studio/cases';

test('导入校验拒绝重复课程、非法日期及非 HTTPS 来源',()=>{
  const course='软件工程,软件测试,32,单元测试,2026校内版';
  expect(()=>parseCourses([courseHeader,course,course].join('\n'),['软件工程'])).toThrow('重复');
  const row='开发,样本公司,2026-02-29,上海,1,https://example.org,Java,Java,示例';
  expect(()=>parseCsv(header+'\n'+row,['示例'])).toThrow('日期');
  expect(()=>parseCsv(header+'\n'+row.replace('02-29','02-28').replace('https:','http:'),['示例'])).toThrow('HTTPS');
});

test('实验指标区分并列与无命中，Java 不误匹配 JavaScript',()=>{
  const r={...postings[0],tags:['Java'],summary:'JavaScript',reference:'A'};
  expect(benchmark([r],['Java'],false).table[0].correct).toBe(0);
  const result=ranking([r],[{title:'A',skills:['Java']},{title:'B',skills:['Java']}]);
  expect(result.mrr).toBe('0.500');
  expect(ranking([r],[{title:'A',skills:['Python']}]).hit).toBe('0.0%');
});

test('改革任务按指令保留预算、生成带来源报告和可恢复快照',async ({page})=>{
  await page.goto('/studio');
  await page.getByLabel('任务指令').fill('软件工程专业面向数据分析师，不增加学时');
  await page.getByText('应用指令',{exact:true}).click();
  await page.getByText('运行诊断并生成报告',{exact:true}).click();
  const article=page.locator('article');
  await expect(article).toContainText('116279.html');
  await expect(article).toContainText('新增上限 0 学时');
  await expect(article).toContainText('软件工程');
  await page.reload();
  await page.getByText('本机项目',{exact:true}).click();
  await expect(page.getByText(/项目快照 · 1/)).toBeVisible();
});

test('学校课程导入与演示沙盘隔离且不超预算',async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/studio');
  await page.getByText(/学校课程 ·/).click();
  await page.getByLabel('导入课程 CSV',{exact:true}).setInputFiles({name:'courses.csv',mimeType:'text/csv',buffer:Buffer.from(courseHeader+'\n软件工程,程序设计,40,Java|Go,独立测试')});
  await expect(page.getByText('导入课程复核',{exact:true})).toBeVisible();
  await page.getByLabel('允许新增学时').fill('9');
  await page.getByText('运行诊断并生成报告',{exact:true}).click();
  await expect(page.locator('article')).toContainText('建议总量 48 学时');
  await expect(page.locator('article')).not.toContainText('稳妥方案');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(390);
});
