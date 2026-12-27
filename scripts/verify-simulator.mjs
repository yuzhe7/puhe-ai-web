import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server;
let BASE = process.env.BASE_URL;

async function waitForService(base) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${base}/api/status`, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('临时服务启动超时');
}

async function startService() {
  const port = await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [
    path.join(ROOT, 'node_modules/next/dist/bin/next'),
    'dev', '--hostname', '127.0.0.1', '--port', String(port),
  ], {
    cwd: ROOT,
    env: {
      ...process.env,
      DEMO_MODE: 'true',
      NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || '.next-simulator-verify',
    },
    stdio: 'ignore',
  });
  await waitForService(base);
  return base;
}

try {
  BASE ||= await startService();
} catch (error) {
  server?.kill();
  throw error;
}

const major = encodeURIComponent('计算机科学与技术');
const job = encodeURIComponent('AI应用开发工程师');

try {

async function post(body) {
  const response = await fetch(`${BASE}/api/simulate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(response.ok, true, `simulate HTTP ${response.status}`);
  return response.json();
}

const catalog = await fetch(`${BASE}/api/simulate?major=${major}&job=${job}`).then((r) => r.json());
assert.ok(catalog.baseline?.major, 'baseline catalog missing');

const comparison = await post({ major: '计算机科学与技术', targetJob: 'AI应用开发工程师', scenarios: true });
assert.deepEqual(comparison.scenarios.map((s) => s.id), ['steady', 'ambitious']);
for (const scenario of comparison.scenarios) {
  assert.equal(scenario.optimization.violations.length, 0, `${scenario.id} violates constraints`);
  assert.ok(Number.isFinite(scenario.result.after.match), `${scenario.id} match is not finite`);
  assert.ok(scenario.result.sensitivity.match.low <= scenario.result.after.match);
  assert.ok(scenario.result.sensitivity.match.high >= scenario.result.after.match);
  assert.ok(scenario.optimization.trace.length > 0, `${scenario.id} has no search trace`);
}
assert.ok(comparison.scenarios[0].optimization.plan.modules.length <= 2, 'steady scenario exceeds module limit');
assert.ok(comparison.scenarios[1].optimization.plan.modules.length <= 4, 'ambitious scenario exceeds module limit');

const zeroBudget = await post({ major: '计算机科学与技术', targetJob: 'AI应用开发工程师', scenarios: true, budget: 0 });
for (const scenario of zeroBudget.scenarios) {
  assert.ok(scenario.result.after.totalHours <= scenario.result.before.totalHours, `${scenario.id} ignores zero budget`);
  assert.equal(scenario.optimization.constraints.extraHoursBudget, 0, `${scenario.id} does not expose zero budget`);
}

const removedCore = await post({
  major: '计算机科学与技术', targetJob: '前端开发工程师', removed: ['数据结构'], budget: 48,
});
const removedSkill = removedCore.result.skillRows.find((row) => row.name === '数据可视化与BI');
if (removedSkill) assert.ok(!removedSkill.coveredBy.includes('数据结构'), 'removed course still contributes skill coverage');

const optimized = await post({ major: '计算机科学与技术', targetJob: 'AI应用开发工程师', optimize: true, budget: 48 });
assert.ok(optimized.optimization, 'optimization metadata missing');
assert.equal(optimized.optimization.violations.length, 0, 'optimized plan violates constraints');
assert.ok(optimized.result.after.totalHours <= optimized.result.before.totalHours + 48, 'optimized plan exceeds hour budget');

const invalid = await post({
  major: '计算机科学与技术',
  targetJob: 'AI应用开发工程师',
  removed: ['程序设计基础'],
  budget: 48,
});
assert.ok(invalid.violations.some((v) => v.includes('先修课程')), 'prerequisite violation was not detected');

console.log('PASS simulator scenarios, constraints, sensitivity and prerequisite guards');
} finally {
  server?.kill();
}
