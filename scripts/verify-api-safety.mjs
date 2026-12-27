import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const { prepareSettingsUpdate, validateSettings, validateEndpointSecurity, runtimeConfigActionsEnabled } = require('../src/lib/ai/runtime-config.ts');
const { clientIp, checkRateLimit, ownerJson, requestOwner, readBodyBytesLimited } = require('../src/lib/validation.ts');
const { secureFetch } = require('../src/lib/secure-fetch.ts');
const { runTool } = require('../src/lib/ai/tools.ts');
const { ingestDocumentGuarded, retrieve, corpusStats } = require('../src/lib/rag.ts');
const { isGroundedResearchReport } = require('../src/lib/ai/research.ts');
const { baselinePlan, optimizeReform } = require('../src/lib/simulator.ts');
const { llmComplete } = require('../src/lib/ai/llm.ts');
const { runLocalAgent } = require('../src/lib/ai/local-agent.ts');

const checks = [];
const check = (name, pass, detail = '') => checks.push({ name, pass: Boolean(pass), detail: String(detail) });

const existing = {
  provider: 'custom', apiKey: 'secret123', baseUrl: 'https://api.example.com', model: 'old-model', visionModel: '', updatedAt: 1,
};
const sameEndpoint = prepareSettingsUpdate({ provider: 'custom', baseUrl: 'https://api.example.com/', model: 'new-model' }, existing);
check('同端点换模型可沿用密钥', sameEndpoint.ok && sameEndpoint.value.apiKey === 'secret123');
const crossOrigin = prepareSettingsUpdate({ provider: 'custom', baseUrl: 'https://evil.example.com', model: 'new-model' }, existing);
check('跨端点留空密钥被拒绝', !crossOrigin.ok && /重新输入/.test(crossOrigin.error));
const privateLiteral = validateSettings({ provider: 'custom', apiKey: 'secret123', baseUrl: 'https://10.1.2.3', model: 'x' });
check('内网字面量端点被拒绝', !privateLiteral.ok);
check('本机网关仍可用于演示', await validateEndpointSecurity('http://127.0.0.1:11434/v1') === null);
check('内网 IP 安全校验生效', await validateEndpointSecurity('https://192.168.1.8/v1') !== null);

check('生产环境默认关闭运行时配置写入', runtimeConfigActionsEnabled({ NODE_ENV: 'production' }) === false);
check('本地开发默认允许运行时配置写入', runtimeConfigActionsEnabled({ NODE_ENV: 'development' }) === true);
check('受控环境可显式开启运行时配置写入', runtimeConfigActionsEnabled({ NODE_ENV: 'production', RUNTIME_CONFIG_ENABLED: 'true' }) === true);
check('任意环境均可显式关闭运行时配置写入', runtimeConfigActionsEnabled({ NODE_ENV: 'development', RUNTIME_CONFIG_ENABLED: 'false' }) === false);

const oldTrust = process.env.TRUST_PROXY;
const oldHops = process.env.TRUST_PROXY_HOPS;
delete process.env.TRUST_PROXY;
delete process.env.TRUST_PROXY_HOPS;
check('默认不信任可伪造转发头', clientIp(new Headers({ 'x-forwarded-for': '1.1.1.1' })) === 'local');
process.env.TRUST_PROXY = 'true';
process.env.TRUST_PROXY_HOPS = '1';
check('单跳代理从右侧取客户端地址', clientIp(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' })) === '2.2.2.2');
process.env.TRUST_PROXY_HOPS = '2';
check('多跳代理按配置剥离可信层', clientIp(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' })) === '2.2.2.2');
if (oldTrust === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = oldTrust;
if (oldHops === undefined) delete process.env.TRUST_PROXY_HOPS; else process.env.TRUST_PROXY_HOPS = oldHops;

for (let i = 0; i < 5000; i += 1) checkRateLimit(`cap:${i}`, 1, 60_000);
check('限流桶数量达到硬上限', !checkRateLimit('cap:overflow', 1, 60_000).ok);

const ranking = (hits) => JSON.stringify(hits.map(({ indexRevision: _revision, ...hit }) => hit));
const rankingQuery = '数据结构 课程 改革';
const publicRankingBefore = ranking(retrieve(rankingQuery, 5));
const otherRankingBefore = ranking(retrieve(rankingQuery, 5, 'owner-b'));
const publicStatsBefore = corpusStats();
const otherStatsBefore = corpusStats('owner-b');
check('公共检索基线存在有效证据', retrieve(rankingQuery, 5).length > 0);

const owned = ingestDocumentGuarded(
  '隔离回归文档',
  '客户端甲独有的检索标记 quartzite。数据结构课程改革 数据结构课程改革 数据结构课程改革。',
  '用户上传',
  'owner-a',
);
check('上传文档可归客户端所有', owned.accepted > 0);
check('私有上传不改变公共检索排名与分数', ranking(retrieve(rankingQuery, 5)) === publicRankingBefore);
check('私有上传不改变其他会话检索排名与分数', ranking(retrieve(rankingQuery, 5, 'owner-b')) === otherRankingBefore);
check('私有上传不改变公共语料统计', JSON.stringify(corpusStats()) === JSON.stringify(publicStatsBefore));
check('私有上传不改变其他会话语料统计', JSON.stringify(corpusStats('owner-b')) === JSON.stringify(otherStatsBefore));
check('所属会话语料统计只计入自己的上传', corpusStats('owner-a').uploaded === 1 && corpusStats('owner-a').total === publicStatsBefore.total + 1);
check('其他客户端无法检索上传文档', retrieve('quartzite', 5, 'owner-b').length === 0 && retrieve('quartzite', 5).length === 0);
check('所属客户端可检索上传文档', retrieve('quartzite', 5, 'owner-a').some((hit) => hit.text.includes('quartzite')));
const ragModulePath = require.resolve('../src/lib/rag.ts');
delete require.cache[ragModulePath];
const reloadedRag = require(ragModulePath);
check('重新加载的 RAG 模块共享上传语料', reloadedRag.retrieve('quartzite', 5, 'owner-a').some((hit) => hit.text.includes('quartzite')));
check('原 RAG 模块可见新模块写入的语料', reloadedRag.ingestDocumentGuarded('跨模块文档', '跨模块共享标记 crossmodulequartz。', '用户上传', 'owner-c').accepted > 0 && retrieve('crossmodulequartz', 5, 'owner-c').some((hit) => hit.text.includes('crossmodulequartz')));
check('工具检索仅使用服务端会话身份', runTool('retrieve_knowledge', { query: 'quartzite' }, 'school', 'owner-a').content.includes('quartzite'));
check('模型不能伪造 owner 参数越权', !runTool('retrieve_knowledge', { query: 'quartzite', ownerId: 'owner-a' }, 'school', 'owner-b').content.includes('quartzite'));
check('MCP 等公共调用不读取上传文档', !runTool('retrieve_knowledge', { query: 'quartzite' }).content.includes('quartzite'));
async function agentEvidence(ownerId) {
  const events = [];
  for await (const event of runLocalAgent('quartzite', [], 'school', ownerId)) {
    if (event.type === 'citations' || event.type === 'card') events.push(event);
  }
  return JSON.stringify(events);
}
const ownerEvidence = await agentEvidence('owner-a');
const otherEvidence = await agentEvidence('owner-b');
const publicEvidence = await agentEvidence();
check('本地 Agent 证据链包含所属上传文档', ownerEvidence.includes('quartzite'));
check('本地 Agent 不串用其他会话证据', !otherEvidence.includes('quartzite') && !publicEvidence.includes('quartzite'));

const firstSession = ownerJson(new Request('http://localhost/api/rag'), { ok: true }, {}, '11111111-1111-4111-8111-111111111111');
const firstCookie = firstSession.headers.get('set-cookie') || '';
check('首次会话写入 HttpOnly 上传身份', firstSession.headers.get('cache-control') === 'no-store' && firstCookie.includes('puhe_owner=11111111-1111-4111-8111-111111111111') && /HttpOnly/i.test(firstCookie) && /SameSite=Lax/i.test(firstCookie));
check('HTTP 本地演示不发送 Secure Cookie', !/;\s*Secure/i.test(firstCookie));
const repeatSession = ownerJson(new Request('https://localhost/api/rag', { headers: { cookie: firstCookie.split(';')[0] } }), { ok: true });
check('已有会话复用身份且不重复种 Cookie', !repeatSession.headers.get('set-cookie'));
const httpsSession = ownerJson(new Request('https://localhost/api/rag'), { ok: true });
check('HTTPS 会话自动附加 Secure', /;\s*Secure/i.test(httpsSession.headers.get('set-cookie') || ''));
check('伪造非 UUID 身份被拒绝', requestOwner(new Request('http://localhost', { headers: { cookie: 'puhe_owner=forged' } })) === null);

let bodyCancelled = false;
const oversizedBody = new ReadableStream({
  start(controller) {
    controller.enqueue(new Uint8Array(8));
    controller.enqueue(new Uint8Array(8));
  },
  cancel() { bodyCancelled = true; },
});
const limitedBody = await readBodyBytesLimited(new Request('http://localhost', { method: 'POST', body: oversizedBody, duplex: 'half' }), 10);
check('请求体流式读取超限返回拒绝', !limitedBody.ok && bodyCancelled);
const boundedBody = new ReadableStream({
  start(controller) {
    controller.enqueue(new Uint8Array([1, 2, 3]));
    controller.close();
  },
});
const validBody = await readBodyBytesLimited(new Request('http://localhost', { method: 'POST', body: boundedBody, duplex: 'half' }), 10);
check('请求体流式读取保留完整字节', validBody.ok && Array.from(validBody.bytes).join(',') === '1,2,3');

await assert.rejects(() => secureFetch('https://10.1.2.3/v1'));
check('安全出站拒绝私网字面量地址', true);
const scopedSchool = runTool('analyze_similarity', { major: '法学' }, 'school').card.payload;
const scopedAll = runTool('analyze_similarity', { major: '法学' }, 'all').card.payload;
check('工具参数不能越出试点校范围', scopedSchool.major !== '法学' && scopedSchool.rows.every((row) => row.a !== '法学' && row.b !== '法学'));
check('全国观察池保留完整专业目录', scopedAll.major === '法学' && scopedAll.rows.some((row) => row.a === '法学' || row.b === '法学'));

const grounded = isGroundedResearchReport(`## 结论\n根据已核验的培养方案与岗位证据，建议优先推进项目式实践改革，并持续观察课程结构变化。${'这是一段用于满足长度要求的说明。'.repeat(5)}`, '实践改革');
check('无虚构数字的研究简报可通过', grounded);
check('研究简报中的未溯源数字触发降级', !isGroundedResearchReport(`${'证据约束下的研究结论与改革建议。'.repeat(8)}匹配度99.7%。`, '匹配度 77.5%'));

const major = '计算机科学与技术';
const targetJob = '前端开发工程师';
const initialPlan = baselinePlan(major, targetJob);
initialPlan.hours['计算机网络'] = 40;
initialPlan.modules = ['Git与CI/CD'];
initialPlan.removed = ['数据结构'];
const optimized = optimizeReform(major, targetJob, { extraHoursBudget: 48, initialPlan });
check('自动优化不丢弃用户学时', optimized.plan.hours['计算机网络'] === 40);
check('自动优化不丢弃用户模块', optimized.plan.modules.includes('Git与CI/CD'));
check('自动优化不丢弃用户移除课程', optimized.plan.removed.includes('数据结构'));
check('非法初始方案被标记为不可行', optimized.status === 'infeasible' && optimized.violations.some((item) => item.includes('先修课程')));
const feasibleBaseline = optimizeReform(major, targetJob, { initialPlan: baselinePlan(major, targetJob), extraHoursBudget: 0, maxSteps: 0 });
check('原始基准方案在预算内可判定收敛', feasibleBaseline.status === 'converged' && feasibleBaseline.violations.length === 0);
const overBudgetInitial = baselinePlan(major, targetJob);
overBudgetInitial.hours['计算机网络'] = 96;
const overBudget = optimizeReform(major, targetJob, { initialPlan: overBudgetInitial, extraHoursBudget: 0, maxSteps: 0 });
check('超预算初始方案不再误判为已收敛', overBudget.status === 'infeasible' && overBudget.violations.includes('总学时超出预算'));

let receivedResolve;
const received = new Promise((resolve) => { receivedResolve = resolve; });
const server = createServer((req, res) => {
  if (req.url === '/redirect') {
    res.writeHead(302, { Location: '/v1' });
    res.end();
    return;
  }
  receivedResolve();
  req.resume();
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const controller = new AbortController();
try {
  const pending = llmComplete({
    apiKey: 'test', baseUrl: `http://127.0.0.1:${address.port}/v1`, model: 'test', provider: 'custom', providerName: 'test', throttleProne: false,
  }, 'test', 'test', controller.signal);
  await received;
  controller.abort();
  await assert.rejects(pending, (error) => error.name === 'AbortError');
  check('客户端断开会取消上游请求', true);
} catch (error) {
  check('客户端断开会取消上游请求', false, error.message);
} finally {
  try {
    await assert.rejects(() => secureFetch(`http://127.0.0.1:${address.port}/redirect`));
    check('安全出站拒绝重定向', true);
  } catch (error) {
    check('安全出站拒绝重定向', false, error.message);
  }
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

const passed = checks.filter((item) => item.pass).length;
checks.filter((item) => !item.pass).forEach((item) => console.log(`  FAIL ${item.name} (${item.detail})`));
console.log(`VERIFY_API_SAFETY ${passed}/${checks.length} passed`);
process.exitCode = passed === checks.length ? 0 : 1;
