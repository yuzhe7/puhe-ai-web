import { NextRequest, NextResponse } from 'next/server';
import { buildPrescription } from '@/lib/prescription';
import { renderPrescriptionDocx } from '@/lib/py-worker';
import { checkRateLimit, clientIp, rateLimitResponse, serverError } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`rx-docx:${clientIp(req.headers)}`, 30, 60_000);
  if (!rl.ok) return rateLimitResponse(rl.retryAfter);
  try {
    const body = await req.json() as { major?: string; jobId?: string; semesterCap?: number };
    const d = buildPrescription(String(body.major || '080902').slice(0, 40), body.jobId ? String(body.jobId).slice(0, 40) : undefined, body.semesterCap);
    const buf = await renderPrescriptionDocx(d);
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
  }
}
