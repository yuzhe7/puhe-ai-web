import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

function watchPageErrors(page: import('@playwright/test').Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test('报告全国范围深链保留专业与 Copilot 范围', async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.goto('/report?scope=all&major=%E6%B3%95%E5%AD%A6');

  await expect(page.getByText('全国观察池范围', { exact: true })).toBeVisible();
  await expect(page.locator('select').nth(0).locator('option')).toHaveCount(62);
  await expect(page.locator('select').nth(0)).toHaveValue('法学');
  const handoff = page.getByRole('link', { name: '交给 AI 扩写' });
  await expect(handoff).toHaveAttribute('href', /\/copilot\?q=.*scope=all$/);
  await expect(page.getByRole('heading', { name: '法学 · 产教融合诊断报告' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('诊断全国范围深链保留法学与全量矩阵', async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.goto('/diagnosis?scope=all&major=%E6%B3%95%E5%AD%A6');

  await expect(page.getByRole('button', { name: '全国观察池 · 62 专业' })).toHaveClass(/bg-brand-600/);
  await expect(page.locator('select').nth(0).locator('option')).toHaveCount(62);
  await expect(page.locator('select').nth(0)).toHaveValue('法学');
  await expect(page.getByText('全量 62 专业两两计算', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('图谱请求失败后可重试恢复', async ({ page }) => {
  const errors = watchPageErrors(page);
  let simulateFailure = true;
  await page.route('**/api/analyze', async (route) => {
    if (simulateFailure) {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: '模拟图谱故障' }) });
      return;
    }
    await route.continue();
  });

  await page.goto('/graph?scope=all');
  const graphAlert = page.locator('main').getByRole('alert');
  await expect(graphAlert).toContainText('模拟图谱故障');
  simulateFailure = false;
  await page.getByRole('button', { name: '重试' }).click();
  await expect(page.getByText('223 节点', { exact: true })).toBeVisible();
  await expect(graphAlert).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Copilot 多轮请求保留用户与助手历史', async ({ page }) => {
  const errors = watchPageErrors(page);
  const bodies: { query: string; history: { role: string; content: string }[] }[] = [];
  await page.route('**/api/chat', async (route) => {
    bodies.push(route.request().postDataJSON());
    const reply = bodies.length === 1 ? '第一轮助手回答' : '第二轮助手回答';
    const events = [
      { type: 'delta', text: reply },
      { type: 'done', mode: 'local' },
    ].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: events });
  });

  await page.goto('/copilot');
  const input = page.getByPlaceholder('例如：计算机科学与技术和软件工程的同质化风险有多高？《数据结构》哪些知识点该精简？');
  await input.fill('第一轮问题');
  await input.press('Enter');
  await expect(page.getByRole('button', { name: '朗读结论' })).toBeVisible();
  await input.fill('第二轮问题');
  await input.press('Enter');
  await expect(page.getByText('第二轮助手回答', { exact: true })).toBeVisible();

  expect(bodies).toHaveLength(2);
  expect(bodies[0].history).toEqual([]);
  expect(bodies[1].history).toEqual([
    { role: 'user', content: '第一轮问题' },
    { role: 'assistant', content: '第一轮助手回答' },
  ]);
  expect(errors).toEqual([]);
});

test('上传会话在两个浏览器上下文间隔离', async ({ browser, baseURL }) => {
  const markerA = `puhe-e2e-a-${randomUUID()}`;
  const markerB = `puhe-e2e-b-${randomUUID()}`;
  const contextA = await browser.newContext({ baseURL });
  const contextB = await browser.newContext({ baseURL });
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const errorsA = watchPageErrors(pageA);
  const errorsB = watchPageErrors(pageB);

  async function upload(page: import('@playwright/test').Page, marker: string) {
    await page.goto('/data');
    await page.getByPlaceholder('文档标题（如：2026版计算机科学与技术培养方案）').fill(marker);
    await page.getByPlaceholder('粘贴培养方案、课程大纲或招聘 JD 正文…').fill(`${marker} 是一门实践课程，重点培养系统设计与工程交付能力。`);
    await page.getByRole('button', { name: '解析并入库' }).click();
    await expect(page.getByText('入库成功', { exact: true })).toBeVisible();
  }

  async function retrieve(page: import('@playwright/test').Page, marker: string) {
    await page.getByRole('button', { name: 'RAG 检索验证' }).click();
    await page.getByPlaceholder('例如：数据结构课程里哪些知识点已经过时？').fill(marker);
    await page.getByRole('button', { name: '检索', exact: true }).click();
    await expect(page.getByText(marker, { exact: true })).toBeVisible();
  }

  async function askCopilot(page: import('@playwright/test').Page, marker: string, expectPrivate: boolean) {
    await page.goto('/copilot');
    const evidence = page.getByRole('heading', { name: '证据溯源（RAG）' }).locator('xpath=ancestor::section[1]');
    await page.getByPlaceholder('例如：计算机科学与技术和软件工程的同质化风险有多高？《数据结构》哪些知识点该精简？').fill(marker);
    await page.getByPlaceholder('例如：计算机科学与技术和软件工程的同质化风险有多高？《数据结构》哪些知识点该精简？').press('Enter');
    await expect(page.getByRole('button', { name: '朗读结论' })).toBeVisible();
    if (expectPrivate) await expect(evidence.getByText(marker, { exact: true })).toBeVisible();
    else await expect(evidence.getByText(marker, { exact: true })).toHaveCount(0);
  }

  try {
    await Promise.all([upload(pageA, markerA), upload(pageB, markerB)]);
    await retrieve(pageA, markerA);
    await expect(pageA.getByText(markerB, { exact: true })).toHaveCount(0);
    await retrieve(pageB, markerB);
    await expect(pageB.getByText(markerA, { exact: true })).toHaveCount(0);
    await askCopilot(pageA, markerA, true);
    await askCopilot(pageB, markerB, true);
    await askCopilot(pageA, markerB, false);
    await askCopilot(pageB, markerA, false);
    expect(errorsA).toEqual([]);
    expect(errorsB).toEqual([]);
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test('沙盘版本库保存重命名删除撤销与对比闭环', async ({ page }) => {
  const errors = watchPageErrors(page);
  await page.goto('/simulate');

  const savedCount = page.getByText('1 个已存版本', { exact: true });
  await page.getByRole('button', { name: '保存当前快照' }).click();
  await expect(savedCount).toBeVisible();
  await expect(page.getByText('已保存', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: /^重命名 方案 1/ }).click();
  await page.getByLabel('新版本名称').fill('激进改革版');
  await page.getByLabel('新版本名称').press('Enter');
  await expect(page.getByText('激进改革版', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '删除 激进改革版' }).click();
  await expect(page.getByText('0 个已存版本', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(savedCount).toBeVisible();
  await expect(page.getByText('已恢复「激进改革版」', { exact: true })).toBeVisible();

  await page.reload();
  await expect(savedCount).toBeVisible();
  await expect(page.getByText('激进改革版', { exact: true })).toBeVisible();

  const compareButtons = page.getByRole('button', { name: '对比', exact: true });
  await compareButtons.nth(0).click();
  await compareButtons.nth(1).click();
  await expect(page.getByText('两方案在学时、产业模块与移除课程上完全一致', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: '清除对比' }).click();
  await expect(page.getByText('两方案在学时、产业模块与移除课程上完全一致', { exact: false })).toHaveCount(0);

  await page.getByRole('button', { name: '应用', exact: true }).nth(1).click();
  await expect(page.getByText('已应用「激进改革版」', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});
