import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { connectDB } from '@/app/lib/mongodb';
import { WaRef } from '@/app/models/WaRef';
import { checkRateLimit, getClientIp, tooManyRequestsResponse } from '@/app/lib/rateLimit';
import { parseUtmCookie, UTM_FIRST_COOKIE, UTM_LAST_COOKIE } from '@/app/lib/utmAttribution';
import { generateWaRefCode } from '@/app/lib/whatsappAttribution';

// Returns a short reference code for the visitor's current attribution, to
// append to a WhatsApp CTA's prefilled message. Attribution is read from the
// visitor's own cookies server-side, never from the request body, so a
// caller can't plant arbitrary campaign data. { code: '' } means there is
// nothing to attribute (or something failed) and the message goes out plain.
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`wa-ref:${ip}`, 60, 60 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  try {
    const jar = await cookies();
    const last = parseUtmCookie(jar.get(UTM_LAST_COOKIE)?.value);
    const first = parseUtmCookie(jar.get(UTM_FIRST_COOKIE)?.value);
    const fields = {
      attributionId: (jar.get('visitor_id')?.value || '').slice(0, 64),
      source: (last?.source || first?.source || '').slice(0, 100),
      medium: (last?.medium || first?.medium || '').slice(0, 100),
      campaign: (last?.campaign || first?.campaign || '').slice(0, 200),
      clickId: (last?.clickId || first?.clickId || '').slice(0, 300),
      clickIdType: (last?.clickIdType || first?.clickIdType || '').slice(0, 20),
    };
    if (!Object.values(fields).some(Boolean)) return NextResponse.json({ code: '' });

    await connectDB();
    const existing = await (WaRef as any).findOne(fields).select('code').lean();
    if (existing?.code) return NextResponse.json({ code: existing.code });

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const created = await (WaRef as any).create({ ...fields, code: generateWaRefCode() });
        return NextResponse.json({ code: created.code });
      } catch (err: any) {
        if (err?.code !== 11000) throw err; // retry only on a code collision
      }
    }
    return NextResponse.json({ code: '' });
  } catch {
    // Never block the WhatsApp button over a tracking failure.
    return NextResponse.json({ code: '' });
  }
}
