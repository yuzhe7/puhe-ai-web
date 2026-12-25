import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildPrescription } from '@/lib/prescription';
import { checkRateLimit, clientIp, rateLimitResponse, serverError } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`rx-docx:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfter);
  let tmpDir = '';
  try {
    const body = await req.json() as { major?: string; jobId?: string; semesterCap?: number };
    const d = buildPrescription(String(body.major || '080902').slice(0, 40), body.jobId ? String(body.jobId).slice(0, 40) : undefined, body.semesterCap);
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'puhe-rx-'));
    const inJson = path.join(tmpDir, 'prescription.json');
    const outDocx = path.join(tmpDir, 'prescription.docx');
    fs.writeFileSync(inJson, JSON.stringify(d), 'utf-8');
    const script = path.join(process.cwd(), 'scripts', 'make_prescription_docx.py');
    const preferredPy = process.env.PYTHON_EXE || 'C:/Users/lenovo/.workbuddy/binaries/python/envs/default/Scripts/python.exe';
    const py = fs.existsSync(preferredPy) ? preferredPy : 'python';
    execFileSync(py, [script, inJson, outDocx], { timeout: 45_000, stdio: 'pipe' });
    const buf = fs.readFileSync(outDocx);
    const filename = encodeURIComponent(`${d.meta.name}-课程改革处方单.docx`);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="prescription.docx"; filename*=UTF-8''${filename}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return serverError('prescription-docx', e);
  } finally {
    if (tmpDir) {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}
