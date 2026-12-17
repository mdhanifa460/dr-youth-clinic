import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/app/lib/mongodb';
import { requirePermission } from '@/app/lib/adminAuth';
import { ALL_SERVICE_CITIES } from '@/app/lib/serviceSeo';
import { getTakenSlugs, nextFreeSlug } from '@/app/lib/serviceBranches';

export async function GET(req: NextRequest) {
  const denied = await requirePermission('services', 'view');
  if (denied) return denied;

  try {
    await connectDB();
    const { searchParams } = new URL(req.url);
    const slug = searchParams.get('slug');
    // `locations` (comma-separated, new multi-city form) takes priority;
    // `location` (single value, legacy) is still accepted for compatibility.
    const locationsParam = searchParams.get('locations');
    const location = searchParams.get('location');
    const excludeId = searchParams.get('excludeId');

    const targetCities = locationsParam
      ? locationsParam.split(',').map((c) => c.trim().toLowerCase()).filter(Boolean)
      : location === 'all' ? [...ALL_SERVICE_CITIES] : location ? [location] : [];

    if (!slug || targetCities.length === 0) {
      return NextResponse.json(
        { success: false, message: 'slug and location(s) are required' },
        { status: 400 }
      );
    }

    const existingSlugs = await getTakenSlugs(targetCities, excludeId || undefined);

    if (!existingSlugs.has(slug)) {
      return NextResponse.json({ success: true, available: true });
    }

    const suggestion = nextFreeSlug(slug, existingSlugs);

    return NextResponse.json({ success: true, available: false, suggestion });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Failed to check slug' },
      { status: 500 }
    );
  }
}
