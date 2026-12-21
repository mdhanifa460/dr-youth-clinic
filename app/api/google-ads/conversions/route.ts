import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/app/lib/mongodb';
import Booking from '@/app/models/Booking';
import { checkRateLimit, getClientIp, tooManyRequestsResponse } from '@/app/lib/rateLimit';
import {
  CONFIRMED_STATUSES, UPLOAD_WINDOW_DAYS,
  buildConversionRows, checkUploadAuth, toGoogleAdsCsv,
} from '@/app/lib/googleAdsConversions';

export const dynamic = 'force-dynamic';

// The list Google Ads downloads on its upload schedule: confirmed bookings
// and clinic visits from Google ad clicks in the last 90 days, in Google's
// CSV template. Password protected; see app/lib/googleAdsConversions.ts.
export async function GET(req: NextRequest) {
  const rl = await checkRateLimit(`google-ads-conversions:${getClientIp(req)}`, 30, 60 * 60 * 1000);
  if (!rl.allowed) return tooManyRequestsResponse(rl.resetAt);

  const auth = checkUploadAuth(req.headers.get('authorization'));
  if (auth === 'not_configured') return new NextResponse('Not found', { status: 404 });
  if (auth === 'denied') {
    return new NextResponse('Unauthorized', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Basic realm="google-ads-conversions"' },
    });
  }

  await connectDB();
  const since = new Date(Date.now() - UPLOAD_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const bookings = await (Booking as any).find({
    clickIdType: 'gclid',
    clickId: { $ne: '' },
    status: { $in: CONFIRMED_STATUSES },
    createdAt: { $gte: since },
  })
    .select('clickId clickIdType status createdAt confirmedAt arrivedAt treatmentValue')
    .lean();

  return new NextResponse(toGoogleAdsCsv(buildConversionRows(bookings)), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
