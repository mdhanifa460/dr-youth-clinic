import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/app/lib/mongodb';
import { getAdminUser, requirePermission } from '@/app/lib/adminAuth';
import { canAccess } from '@/app/lib/permissions';
import { buildOurBranches, parseCompetitor } from '@/app/lib/competitors';
import { getServiceCities } from '@/app/lib/serviceSeo';
import { Competitor } from '@/app/models/Competitor';
import { GoogleReviewSyncState } from '@/app/models/GoogleReviewSyncState';
import { Service } from '@/app/models/Service';

export const dynamic = 'force-dynamic';

// Saved competitors (archived ones included) plus our own figures per branch.
export async function GET() {
  const denied = await requirePermission('intelligence', 'view');
  if (denied) return denied;

  try {
    await connectDB();
    const [user, competitors, syncState, services] = await Promise.all([
      getAdminUser(),
      (Competitor as any).find().select('-__v -createdAt -updatedAt').sort({ name: 1 }).lean(),
      (GoogleReviewSyncState as any).findOne({}).select('businessLocations').lean(),
      (Service as any).find({ status: 'active' }).select('name price currency location targetLocations').lean(),
    ]);
    return NextResponse.json({
      success: true,
      competitors,
      ours: buildOurBranches(
        syncState?.businessLocations ?? [],
        services.map((s: any) => ({ name: s.name, price: s.price, currency: s.currency, cities: getServiceCities(s) })),
      ),
      canEdit: !!user && canAccess(user.role, 'intelligence', 'full', user.permissionOverrides),
    });
  } catch (err) {
    console.error('[competitors]', err);
    return NextResponse.json({ success: false, message: 'Could not load competitors. Try again.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const denied = await requirePermission('intelligence', 'full');
  if (denied) return denied;

  const { data, error } = parseCompetitor(await req.json().catch(() => null));
  if (error) return NextResponse.json({ success: false, message: error }, { status: 400 });

  try {
    await connectDB();
    const created = await (Competitor as any).create(data);
    return NextResponse.json({ success: true, id: String(created._id) }, { status: 201 });
  } catch (err) {
    console.error('[competitors]', err);
    return NextResponse.json({ success: false, message: 'Could not save the competitor. Try again.' }, { status: 500 });
  }
}
