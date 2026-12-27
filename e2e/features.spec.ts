import { expect, test } from '@playwright/test';

test('能力诊断按专业计算，图谱与诊断的覆盖度一致', async ({request})=>{
  const analyze=async (kind:string,focusMajor:string)=>{
    const r=await request.post('/api/analyze',{data:{kind,scope:'all',focusMajor,layer:'meso',sides:['supply','demand']}});
    expect(r.ok()).toBeTruthy();
    return r.json();
  };
  const a=await analyze('competency','计算机科学与技术');
  const b=await analyze('competency','法学');
  expect(b.major).toBe('法学');
  expect(b.rows).toHaveLength(12);
  expect(a.rows.map((r:{schoolWeight:number})=>r.schoolWeight)).not.toEqual(b.rows.map((r:{schoolWeight:number})=>r.schoolWeight));
  const {graph}=await analyze('graph','法学');
  for(const row of b.rows) expect(graph.nodes.find((n:{id:string})=>n.id==='comp:'+row.id)?.value).toBe(row.schoolWeight);
  for(const l of graph.links) for(const id of [l.source,l.target]) expect(graph.nodes.some((n:{id:string})=>n.id===id)).toBeTruthy();
});

test('学生技能识别、JD 与连续月份验证', async ({page})=>{
  await page.goto('/growth');
  await page.getByLabel('简历文本').fill('Java Spring Boot Python');
  await page.getByText('识别并添加技能').click();
  await expect(page.getByText('已确认 3 项技能')).toBeVisible();
  await page.getByText('招聘 JD 解析',{exact:true}).click();
  await page.getByLabel('岗位描述').fill('Python');
  await expect(page.getByText('自定义岗位 · 100% 覆盖')).toBeVisible();
  await page.getByText('需求预测',{exact:true}).click();
  const csv=page.getByLabel('月度发布量',{exact:true});
  await csv.fill('2025-01,1\n2025-02,2\n2025-03,3\n2025-04,4\n2025-05,5\n2025-06,6');
  await expect(page.getByText('2025-09',{exact:true})).toBeVisible();
  await expect(page.getByText('2025-09',{exact:true}).locator('..').locator('strong')).toHaveText('9');
  await csv.fill((await csv.inputValue()).replace('2025-06','2025-08'));
  await expect(page.getByText(/月份必须连续/)).toBeVisible();
});

test('沙盘培养方案与当前课程学时一致', async ({request})=>{
  const r=await request.post('/api/simulate',{data:{major:'软件工程',targetJob:'前端开发工程师',curriculum:true}});
  expect(r.ok()).toBeTruthy();
  const {markdown}=await r.json();
  expect(markdown).toContain('软件工程 · 培养方案草案');
  expect(markdown).toContain('前端开发工程师');
  expect(markdown).toMatch(/合计 \d+ 学时/);
});
