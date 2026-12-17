import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { connectDB } from '@/app/lib/mongodb';
import { requirePermission } from '@/app/lib/adminAuth';
import { splitServiceByBranch } from '@/app/lib/serviceBranches';

// POST — turn one shared ("All Locations") service into one per branch.
export async function POST(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const denied = await requirePermission('services', 'full');
  if (denied) return denied;

  try {
    await connectDB();
    const result = await splitServiceByBranch(id);
    if (!result) return NextResponse.json({ success: false, message: 'Service not found' }, { status: 404 });
    revalidateTag('services');
    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error('Error splitting service:', error);
    const message = error?.name === 'ValidationError'
      ? Object.values(error.errors ?? {}).map((e: any) => e.message).join(', ')
      : 'Failed to split service';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
