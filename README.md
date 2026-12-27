# 谱合产教 · AI Native 产教融合智能诊断平台

面向高校专业建设与产业需求匹配的 **AI Native 全栈 Web 应用**（Next.js 15 + TypeScript）。
以双侧三层知识图谱为数据底座，将高校侧的「专业—培养目标—课程/知识点」与产业侧的「岗位类别—能力要求—技能点」对齐到同一本体，所有诊断数值均由本地确定性算法产出、可逐层溯源复算，大模型负责工具编排与语言组织。

- **在线演示**：https://puhe-edu-graph-ui.app.workbuddy.host/?sharecode=P33WR5ZZCH （访问时请保留 `?sharecode=P33WR5ZZCH`）
- **技术文档**：[`docs/谱合产教-技术文档.pdf`](docs/谱合产教-技术文档.pdf)（30 页正式提交版 PDF，含 5 张原创架构图与 14 张实拍截图；Word 可编辑版同名 `.docx`，Markdown 源稿见 `docs/02-技术文档.md`）
- **演示账号**：打开链接直接进入「总览驾驶舱」无需登录；若访问 `/login`，点击「填入演示账号」即可（演示密码 `puhe-demo`，任意非空密码均可进入）。
- **开源许可与数据说明**：仓库不含任何 API 密钥，密钥一律通过环境变量注入；未配置密钥时自动使用本地确定性引擎，全部核心算法与页面照常运行。

## 一、项目介绍

平台面向高校专业设置重复、培养目标与岗位需求脱节、课程改革缺少量化依据三类痛点，提供「数据接入 → 三维诊断 → 证据实验 → 方案落地 → 报告交付」完整闭环。

### 核心模块（分组侧边栏导航，21 个功能页面）

| 分组 | 页面（路由） | 说明 |
| --- | --- | --- |
| 门户与总览 | 登录门户 `/login`、总览驾驶舱 `/` | 双旋转轨道环与 3D 知识网络视觉门户；平台核心指标与全局态势总览 |
| 总览与实证 | 专业目录 `/majors`、专业画像 `/majors/profile`、专业库 `/majors/library`、公开证据工作台 `/workspace`、`/workspace/overview`、公开数据检索 `/data` | 全国 883 种专业目录检索、62 个精选样本画像、Public APIs 公开数据检索与证据溯源 |
| 诊断与决策 | 三维诊断工作台 `/diagnosis`、诊断方案 `/diagnosis/plan`、双侧三层图谱 `/graph`、就业证据实验室 `/employability`、改革沙盘 `/simulate`、岗位能力路径 `/path`、校本方案库 `/plans`、课程改革处方单 `/employability/prescription` | 宏观同质化/中观毕业要求偏差/微观知识点缺口三维诊断；统招护城河、技能缺口、0/1 背包优化；课时时长滑杆实时重算与预算内寻优；一页纸处方单 PDF/Word 导出 |
| AI 与交付 | AI 诊断 Copilot `/copilot`、Deep Research `/research`、报告中心 `/report` | RAG 证据检索 + Function Calling 工具编排；多步骤专题研究报告；报告预览、溯源与打印导出 |
| 数据与配置 | OCR 文档解析 `/ocr`、模型接入配置 `/models` | 培养方案/图片 OCR 解析并入库 RAG；网页端配置魔搭/DeepSeek/通义等兼容 OpenAI 协议的大模型 |

### 数据规模与工程组成
- **数据规模**：全国专业目录 883 种（62 个精选分析样本）、课程 109 门、知识点 334 个、岗位 38 类、技能 84 项、招聘岗位需求样本 28,640 条。
- **系统组成**：21 个页面路由、18 个 REST API 路由、15 个 Function Calling 工具（同一套工具经 `/api/mcp` 暴露为 MCP JSON-RPC 服务）。

## 二、技术架构

- **前端与框架**：Next.js 15.5.29（App Router，前后端同工程）、React 18.3.1、TypeScript、Tailwind CSS、ECharts 可视化、分组可折叠侧边栏设计系统。
- **确定性算法层**：课程/知识点语义对齐矩阵（相似度矩阵 1,953 组首次计算约 23ms，缓存命中约 0ms）、专业同质化加权评分、毕业要求覆盖度偏差、知识点缺口判定、0/1 背包优化、图最短路径与约束寻优。
- **AI 层**：
  - **RAG 检索增强**：TF-IDF + 余弦相似度检索培养方案、课程大纲、岗位 JD、政策文件与跨域术语；校本方案/文档增量入库后全量重算 IDF 与倒排索引权重，避免排序漂移。
  - **15 个 Function Calling 工具**：统一封装 RAG 检索、图谱查询、同质化分析、能力诊断、缺口定位、护城河分析、背包优化、处方单生成等能力；未配置大模型时由本地意图路由兜底调用同一套工具，保证结论一致。
  - **MCP 服务端**：`/api/mcp` 实现 `initialize` / `tools/list` / `tools/call`，支持外部 Agent 直接调用。
- **安全与可靠性**：服务端 API 限流（默认不信任 `X-Forwarded-For`，仅在 `TRUST_PROXY=1` 时采信代理头最右侧合法 IP）；密钥仅存服务端环境变量或内存；处方单 Word 导出与 Excel 解析通过常驻 Python Worker（`py-worker.ts` + `scripts/py_worker.py`）非阻塞执行，并支持在无 Python 的纯 Node 云端托管环境切换为同接口纯 JS `jszip` 实现（本在线演示实例即采用纯 JS 实现）；Docker 单容器监听 `7860`（含 `HEALTHCHECK` 与非 root 用户）。

## 三、安装运行指南

### 环境要求
- Node.js **20 及以上**（推荐 Node 22，与 Dockerfile 一致）与 npm。

### 本地运行
```bash
npm ci                 # 依据 package-lock.json 安装依赖
npm run dev            # 开发模式启动 http://localhost:3000
# 或生产模式：
npm run build
npm start
```

### 常用校验脚本（定义于 `package.json`）
```bash
npm run typecheck      # TypeScript 全量类型检查
npm run lint           # ESLint 代码规范检查
npm run audit:data     # 数据完整性与引用一致性审计（当前 0 引用错误、0 警告）
npm run verify:oss     # 开源风险门禁检查
npm run verify:majors  # 专业目录完整性校验
npm run verify:links   # 深链接匹配校验
```

### Docker 部署（单容器 7860 端口）
```bash
docker build -t puhe-ai-web .
docker run --rm -p 7860:7860 -e MODELSCOPE_SDK_TOKEN=ms-your-token puhe-ai-web
# 浏览器访问 http://localhost:7860 ，健康检查接口 /api/status
```

## 四、环境配置说明

- **环境变量模板**：仓库根目录 `.env.example`（复制为 `.env.local` 后填写，`.env*` 已被 `.gitignore` 排除，仅 `.env.example` 可提交）。
- **依赖清单**：`package.json`（依赖声明）与 `package-lock.json`（精确锁定版本）。
- **主要环境变量**：

| 变量 | 是否必填 | 说明 |
| --- | --- | --- |
| `AI_PROVIDER` | 否 | `modelscope`（默认推荐）/ `deepseek` / `zhipu` / `qwen` / `openai` / `custom`；留空或无密钥时自动用本地引擎 |
| `MODELSCOPE_SDK_TOKEN` | 否 | 魔搭 SDK Token（`ms-` 开头，形如 `ms-xxx`），用于魔搭 API-Inference 免费推理 |
| `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` | 否 | 自定义或第三方 OpenAI 兼容端点、模型名与密钥 |
| `DEMO_MODE` | 否 | `true` 强制完全离线本地演示，不消耗任何 token |
| `OCR_BASE_URL` / `OCR_MODEL` / `OCR_API_KEY` | 否 | OCR 解析端点配置（也可在 `/ocr` 页面网页端配置） |
| `TRUST_PROXY` / `TRUST_PROXY_HOPS` | 否 | 部署在可信反向代理后设为 `TRUST_PROXY=1`，限流按真实客户端 IP 分桶；默认 `0` 防伪造 |
| `PORT` / `HOSTNAME` | 否 | 监听端口与地址（Docker 内默认 `7860` / `0.0.0.0`） |

> **密钥安全红线**：严禁将真实 `ms-*`、`sk-*` 等密钥写入源码或提交到公开仓库。生产环境请通过平台 Secrets 或环境变量注入。在线演示链接未注入密钥时默认使用本地确定性引擎。

## 五、测试与验证

- TypeScript `typecheck` 0 错误、生产构建通过；21 个页面路由实测 HTTP 200。
- 数据审计 `audit:data`：引用错误 0 项、警告 0 项、非有限相似度评分 0 组，结论通过。
- 开源风险检查：Docker 契约、`/api/status` 探活、`.env.local` 忽略规则全部通过。
- 正确性专项修复（已随 Git 历史提交）：
  1. 图谱最高风险专业选取按最高分而非首条记录（`fb4c698`）；
  2. 限流客户端身份默认忽略伪造代理头（`6cdee6e`）；
  3. RAG 增量入库全量重算 IDF，消除检索排序漂移（`78b9ad0`）。

## 六、目录结构

```
src/
  app/            21 个页面路由（含 /login、/employability、/plans 等）与 18 个 API 路由
  components/     分组侧边栏 AppShell、ECharts 图表、就业实验室组件与通用 UI
  lib/            数据集、图谱与相似度算法、三维诊断、RAG、15 个 AI 工具、处方单生成
public/           公开证据数据（全国专业目录、ESCO、O*NET、岗位样本、Public APIs 索引）
scripts/          数据审计、专业校验、链接校验、开源风险检查与打包脚本
docs/             技术文档、部署手册与演示材料源稿
Dockerfile        魔搭/通用容器单容器构建文件（端口 7860，非 root + 健康检查）
.env.example      环境变量模板
```

## 七、团队信息

| 项目 | 信息 |
| --- | --- |
| 参赛赛事 | 第九届传智杯全国大学生数智创新与 AI 应用大赛 · AI WEB 网页开发挑战赛 |
| 学校 | 河北水利电力学院 |
| 指导教师 | 丁建川、王伟伟 |
| 团队成员 | 奚广睿、王紫童、杨锦熙 |
| 作品名称 | 谱合产教 · AI Native 产教融合智能诊断平台 |

## 八、许可与合规

本作品由团队原创大创项目《基于多层知识图谱的高校人才培养与产业需求精准分析平台》改造重构而来，代码、数据整理与算法实现均为原创；招聘岗位与专业目录用于教学科研与竞赛演示，不包含真实学生个人信息。仓库完整保留 Git 提交历史以呈现真实开发过程。
