import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/app/lib/adminAuth';
import { cleanMetaPixelId } from '@/app/lib/lpMetaPixel';
import { getMetaCapiToken, sendMetaLead } from '@/app/lib/metaCapi';

// Admin check that a pixel's Conversions API token works:
//   GET /api/admin/meta-capi/check?pixel=<pixel id>
// Sends Meta one Lead marked with a test event code, so it shows only in
// Events Manager → Test events and never in reports or ad optimisation.
// No booking is created. Returns whether Meta accepted it; never the token.
export async function GET(req: NextRequest) {
  const denied = await requirePermission('integrations', 'full');
  if (denied) return denied;

  const pixel = cleanMetaPixelId(req.nextUrl.searchParams.get('pixel'));
  if (!pixel) return NextResponse.json({ success: false, message: 'Pass ?pixel=<10-20 digit pixel ID>' }, { status: 400 });
  if (!getMetaCapiToken(pixel)) {
    // Names only, never values: shows a near-miss such as a stray space,
    // lower case, or a variable saved for another environment.
    const similarNames = Object.keys(process.env)
      .filter((k) => /meta|capi|token|pixel|fb|facebook|conversion|\d{10,}/i.test(k))
      .map((k) => JSON.stringify(k));
    return NextResponse.json({
      success: false,
      tokenFound: false,
      expectedName: `META_CAPI_TOKEN_${pixel}`,
      similarNames,
      envVarCount: Object.keys(process.env).length,
      vercelEnv: process.env.VERCEL_ENV || 'unknown',
      commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7),
      message: `META_CAPI_TOKEN_${pixel} is not set on this deployment. Add it in Vercel (Production) and redeploy.`,
    });
  }

  const site = (process.env.NEXT_PUBLIC_SITE_URL || 'https://dryouthclinics.com').replace(/\/$/, '');
  const testEventCode = (process.env.META_CAPI_TEST_EVENT_CODE || '').trim() || 'TEST_SETUP_CHECK';
  const result = await sendMetaLead(pixel, {
    bookingId: `setup-check-${Date.now()}`,
    phone: '9000000000',
    eventSourceUrl: `${site}/admin`,
    userAgent: req.headers.get('user-agent') || undefined,
  }, { testEventCode });

  return NextResponse.json({ success: result.sent, tokenFound: true, testEventCode, result });
}
