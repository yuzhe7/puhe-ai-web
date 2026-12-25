/**
 * 常驻 Python Worker 池（单进程串行队列 + 按 id 关联响应）
 * - 预加载 python-docx / openpyxl，省去每次派生解释器与 import 的冷启动开销；
 * - 非阻塞异步通信，不再用 execFileSync 卡死 Node 事件循环；
 * - 子进程崩溃/超时自动清理并支持重试一次；极端环境下回退到异步 execFile（同样不阻塞事件循环）。
 */
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const SCRIPTS_DIR = path.join(process.cwd(), 'scripts');

interface Pending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface WorkerSlot {
  child: ChildProcessWithoutNullStreams;
  pending: Map<string, Pending>;
  lineBuf: string;
  stderrTail: string;
  ready: boolean;
}

class InfraError extends Error {}

type GlobalWithWorker = typeof globalThis & { __puhePyWorkerSlot?: WorkerSlot | null };
const g = globalThis as GlobalWithWorker;

function resolvePython(): string {
  const preferred = process.env.PYTHON_EXE || 'C:/Users/lenovo/.workbuddy/binaries/python/envs/default/Scripts/python.exe';
  return fs.existsSync(preferred) ? preferred : 'python';
}

function failAll(slot: WorkerSlot, err: Error) {
  for (const p of slot.pending.values()) {
    clearTimeout(p.timer);
    p.reject(err);
  }
  slot.pending.clear();
  syncWorkerRef(slot);
}

function killWorker(slot: WorkerSlot) {
  try { slot.child.kill(); } catch { /* ignore */ }
  if (g.__puhePyWorkerSlot === slot) g.__puhePyWorkerSlot = null;
}

/** 有未决请求时保持事件循环引用；空闲时 unref，避免常驻 worker 阻止 CLI/测试进程自然退出 */
function syncWorkerRef(slot: WorkerSlot) {
  const method = slot.pending.size > 0 ? 'ref' : 'unref';
  try {
    slot.child[method]();
    (slot.child.stdin as unknown as { ref?: () => void; unref?: () => void })[method]?.();
    (slot.child.stdout as unknown as { ref?: () => void; unref?: () => void })[method]?.();
    (slot.child.stderr as unknown as { ref?: () => void; unref?: () => void })[method]?.();
  } catch { /* ignore */ }
}

function getWorker(): WorkerSlot {
  const existing = g.__puhePyWorkerSlot;
  if (existing && existing.child.exitCode === null && !existing.child.killed) return existing;

  const workerScript = path.join(SCRIPTS_DIR, 'py_worker.py');
  const child = spawn(resolvePython(), ['-u', '-B', workerScript], {
    cwd: process.cwd(),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONUNBUFFERED: '1',
      PYTHONDONTWRITEBYTECODE: '1',
      PYTHONUTF8: '1',
    },
  });
  const slot: WorkerSlot = { child, pending: new Map(), lineBuf: '', stderrTail: '', ready: false };
  g.__puhePyWorkerSlot = slot;

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    slot.lineBuf += chunk;
    if (slot.lineBuf.length > 64 * 1024 * 1024) {
      // 异常失控输出保护：避免无限拼接拖垮内存
      failAll(slot, new InfraError('Python worker stdout 超出缓冲上限'));
      killWorker(slot);
      return;
    }
    let nl = slot.lineBuf.indexOf('\n');
    while (nl >= 0) {
      const line = slot.lineBuf.slice(0, nl).trim();
      slot.lineBuf = slot.lineBuf.slice(nl + 1);
      nl = slot.lineBuf.indexOf('\n');
      if (!line) continue;
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
      if (msg.ready === true) { slot.ready = true; continue; }
      const id = typeof msg.id === 'string' ? msg.id : '';
      const p = slot.pending.get(id);
      if (!p) continue;
      clearTimeout(p.timer);
      slot.pending.delete(id);
      syncWorkerRef(slot);
      if (msg.ok === true) p.resolve(msg);
      else p.reject(new Error(String(msg.error || 'Python 任务执行失败')));
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (s: string) => {
    // 持续消费 stderr 防止管道写满反压，仅保留末尾 2KB 用于排障
    slot.stderrTail = (slot.stderrTail + s).slice(-2048);
  });
  child.on('error', (err) => {
    if (g.__puhePyWorkerSlot === slot) g.__puhePyWorkerSlot = null;
    failAll(slot, new InfraError(`Python worker 启动失败: ${err.message}`));
  });
  child.on('close', (code) => {
    if (g.__puhePyWorkerSlot === slot) g.__puhePyWorkerSlot = null;
    const tail = slot.stderrTail.trim();
    failAll(slot, new InfraError(`Python worker 意外退出 (code=${code})${tail ? `: ${tail.slice(-300)}` : ''}`));
  });
  return slot;
}

let seq = 0;
function callWorker(op: 'docx' | 'xlsx', body: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> {
  const slot = getWorker();
  const id = `w${Date.now().toString(36)}-${++seq}`;
  const payload = JSON.stringify({ id, op, ...body }) + '\n';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (!slot.pending.has(id)) return;
      // 串行 worker 超时说明该任务已卡死后续全部队列，直接杀掉重建
      killWorker(slot);
      reject(new InfraError(`Python worker ${op} 超时 (${timeoutMs}ms)`));
    }, timeoutMs);
    timer.unref?.();
    slot.pending.set(id, { resolve, reject, timer });
    syncWorkerRef(slot);
    slot.child.stdin.write(payload, 'utf-8', (err) => {
      if (err && slot.pending.has(id)) {
        clearTimeout(timer);
        slot.pending.delete(id);
        syncWorkerRef(slot);
        killWorker(slot);
        reject(new InfraError(`Python worker stdin 写入失败: ${err.message}`));
      }
    });
  });
}

async function callWithRetry(op: 'docx' | 'xlsx', body: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await callWorker(op, body, timeoutMs);
    } catch (e) {
      lastErr = e;
      if (!(e instanceof InfraError)) throw e; // Python 业务异常不重试、不降级
    }
  }
  throw lastErr;
}

/** 生成处方单 docx，优先走常驻 worker 内存流；worker 不可用时回退异步 execFile + 临时目录。 */
export async function renderPrescriptionDocx(d: unknown): Promise<Buffer> {
  try {
    const res = await callWithRetry('docx', { data: d }, 45_000);
    return Buffer.from(String(res.b64 || ''), 'base64');
  } catch (e) {
    if (!(e instanceof InfraError)) throw e;
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puhe-rx-'));
  try {
    const inJson = path.join(tmpDir, 'prescription.json');
    const outDocx = path.join(tmpDir, 'prescription.docx');
    fs.writeFileSync(inJson, JSON.stringify(d), 'utf-8');
    await execFileAsync(resolvePython(), [path.join(SCRIPTS_DIR, 'make_prescription_docx.py'), inJson, outDocx], {
      timeout: 45_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024,
    });
    return fs.readFileSync(outDocx);
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

export interface ParsedXlsxRows { rows?: { row: string[]; catHint?: string; natureHint?: string }[] }

/** 解析职位 xlsx：优先常驻 worker 内存 BytesIO（免临时文件）；失败回退异步 execFile。 */
export async function parseJobsXlsxBuffer(buf: Buffer): Promise<ParsedXlsxRows> {
  try {
    const res = await callWithRetry('xlsx', { b64: buf.toString('base64') }, 60_000);
    return (res.result as ParsedXlsxRows) || { rows: [] };
  } catch (e) {
    if (!(e instanceof InfraError)) throw e;
  }
  const tmp = path.join(os.tmpdir(), `puhe-jobs-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.xlsx`);
  fs.writeFileSync(tmp, buf);
  try {
    const { stdout } = await execFileAsync(resolvePython(), [path.join(SCRIPTS_DIR, 'parse_jobs_xlsx.py'), tmp], {
      encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024, timeout: 60_000, windowsHide: true,
    });
    return JSON.parse(stdout) as ParsedXlsxRows;
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}
