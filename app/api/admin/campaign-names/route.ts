import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { connectDB } from '@/app/lib/mongodb';
import { requirePermission } from '@/app/lib/adminAuth';
import { Settings } from '@/app/models/Settings';
import { MAX_CAMPAIGN_NAME, setCampaignName } from '@/app/lib/attribution/campaignNames';

// Saves the readable name for one ad campaign ID. An empty name removes it.
export async function PUT(req: NextRequest) {
  const denied = await requirePermission('intelligence', 'full');
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : null;
  if (!id || id.length > 200 || name === null || name.length > MAX_CAMPAIGN_NAME) {
    return NextResponse.json(
      { success: false, message: `Enter a campaign name of up to ${MAX_CAMPAIGN_NAME} characters.` },
      { status: 400 },
    );
  }

  try {
    await connectDB();
    const doc = await (Settings as any).findOne({}).select('campaignNames').lean();
    const campaignNames = setCampaignName(doc?.campaignNames ?? [], id, name);
    await (Settings as any).updateOne({}, { $set: { campaignNames } }, { upsert: true });
    revalidateTag('settings');
    return NextResponse.json({ success: true, name });
  } catch {
    return NextResponse.json({ success: false, message: 'Could not save the campaign name. Try again.' }, { status: 500 });
  }
}
