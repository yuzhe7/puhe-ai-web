import { NextRequest } from 'next/server';
import { importJobsFromInput, listImportedBatches, deleteImportedBatch } from '@/lib/job-import-store';
import { checkRateLimit, clientIp, rateLimitResponse, serverError } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return Response.json({ batches: listImportedBatches() });
  } catch (e) {
    return serverError('job-import', e);
  }
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`job-import:${clientIp(req.headers)}`, 20, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfter);
  try {
    const ct = req.headers.get('content-type') || '';
    let payload: Parameters<typeof importJobsFromInput>[0];
    if (ct.includes('multipart/form-data')) {
      const fd = await req.formData();
      const file = fd.get('file');
      const sourceName = String(fd.get('sourceName') || (file instanceof File ? file.name.replace(/\.(xlsx|csv)$/i, '') : '导入职位表'));
      const year = Number(fd.get('year') || new Date().getFullYear());
      const region = String(fd.get('region') || '河北');
      const noticeUrl = String(fd.get('noticeUrl') || '');
      if (file instanceof File) {
        if (file.size > 8 * 1024 * 1024) return Response.json({ error: '文件不能超过 8MB' }, { status: 400 });
        if (/\.xlsx$/i.test(file.name)) {
          const b64 = Buffer.from(await file.arrayBuffer()).toString('base64');
          payload = { sourceName, year, region, noticeUrl, base64Xlsx: b64 };
        } else {
          payload = { sourceName, year, region, noticeUrl, csvText: await file.text() };
        }
      } else {
        return Response.json({ error: '请选择 .xlsx 或 .csv 文件' }, { status: 400 });
      }
    } else {
      payload = await req.json();
    }
    const r = await importJobsFromInput(payload);
    return Response.json({ ok: true, ...r, batches: listImportedBatches() });
  } catch (e) {
    return Response.json({ error: (e as Error)?.message || '导入失败' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('batchId') || '';
    if (!id) return Response.json({ error: '缺少 batchId' }, { status: 400 });
    deleteImportedBatch(id);
    return Response.json({ ok: true, batches: listImportedBatches() });
  } catch (e) {
    return serverError('job-import', e);
  }
}
