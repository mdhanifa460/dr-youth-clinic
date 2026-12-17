import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { connectDB } from '@/app/lib/mongodb';
import { requirePermission } from '@/app/lib/adminAuth';
import { Service } from '@/app/models/Service';
import { ensureCategory } from '@/app/lib/ensureCategory';
import { CATEGORY_MAP } from '@/app/lib/serviceCategories';

// POST { ids, category } — refile treatments. Their old category URLs
// redirect to the new ones (see the treatment page).
export async function POST(req: NextRequest) {
  const denied = await requirePermission('services', 'full');
  if (denied) return denied;

  try {
    const { ids, category } = await req.json();
    const valid = Array.isArray(ids) && ids.length > 0 && ids.length <= 200 && ids.every((i) => /^[a-f0-9]{24}$/i.test(String(i)));
    if (!valid || !Object.values(CATEGORY_MAP).includes(category)) {
      return NextResponse.json({ success: false, message: 'Choose treatments and a valid category' }, { status: 400 });
    }
    await connectDB();
    await ensureCategory(category);
    let moved = 0;
    for (const id of ids) {
      const doc = await (Service as any).findByIdAndUpdate(id, { $set: { category } }, { returnDocument: 'after', runValidators: true });
      if (doc) moved++;
    }
    revalidateTag('services');
    return NextResponse.json({ success: true, moved });
  } catch (error) {
    console.error('Error moving services:', error);
    return NextResponse.json({ success: false, message: 'Failed to move treatments' }, { status: 500 });
  }
}
