import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.ui-audit');
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1512, height: 945 } });
const base = process.env.BASE_URL || 'http://127.0.0.1:3210';

async function shot(path, name, theme) {
  await page.goto(base + path, { waitUntil: 'networkidle' });
  if (theme) await page.evaluate((t) => {
    document.documentElement.dataset.theme = t;
    localStorage.setItem('puhe-theme', t);
    window.dispatchEvent(new Event('puhe-theme-change'));
  }, theme);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

await shot('/', 'home-light', 'light');
await shot('/', 'home-dark', 'dark');
await shot('/copilot', 'copilot-dark', 'dark');
await shot('/majors', 'majors-light', 'light');
await shot('/simulate', 'simulate-light', 'light');
await shot('/simulate', 'simulate-dark', 'dark');
await page.screenshot({ path: `${OUT}/simulate-dark-full.png`, fullPage: true });
await shot('/diagnosis', 'diagnosis-dark', 'dark');
await shot('/graph', 'graph-dark', 'dark');

// 沙盘实时重算交互：把第一门课学时拉到最大，验证 KPI / 雷达随滑杆更新
await page.goto(base + '/simulate', { waitUntil: 'networkidle' });
await page.evaluate(() => {
  const slider = document.querySelector('input[aria-label$=" 学时"]');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(slider, slider.max);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(1800);
await page.screenshot({ path: `${OUT}/simulate-dark-adjusted.png` });

// 方案版本库：保存快照 + 双选对比（现行基准 ↔ 调整后版本），验证 diff 面板
await page.getByRole('button', { name: '保存当前快照' }).click();
await page.waitForTimeout(400);
const compareBtns = page.getByRole('button', { name: '对比', exact: true });
await compareBtns.nth(0).click();
await compareBtns.nth(1).click();
await page.waitForTimeout(400);
await page.getByText('方案版本库', { exact: true }).scrollIntoViewIfNeeded();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/simulate-dark-versions.png` });
await page.evaluate(() => {
  document.documentElement.dataset.theme = 'light';
  localStorage.setItem('puhe-theme', 'light');
  window.dispatchEvent(new Event('puhe-theme-change'));
});
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/simulate-light-versions.png` });

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(base + '/', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(1000);
await mobile.screenshot({ path: `${OUT}/home-mobile.png` });
await mobile.goto(base + '/simulate', { waitUntil: 'networkidle' });
await mobile.waitForTimeout(1500);
await mobile.screenshot({ path: `${OUT}/simulate-mobile.png` });
await mobile.getByText('还没有保存过改革版本', { exact: false }).scrollIntoViewIfNeeded();
await mobile.waitForTimeout(500);
await mobile.screenshot({ path: `${OUT}/simulate-mobile-versions.png` });
await mobile.close();
await browser.close();
console.log('screenshots saved to', OUT);