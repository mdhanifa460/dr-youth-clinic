import { ensureCategory } from '@/app/lib/ensureCategory';
import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { connectDB } from '@/app/lib/mongodb';
import { deleteImage } from '@/app/lib/cloudinary';
import { Service, computeSeoScore } from '@/app/models/Service';
import type { IService } from '@/app/models/Service';
import { requirePermission } from '@/app/lib/adminAuth';
import { removeChunk } from '@/app/lib/rag/KnowledgeBase';
import { getServiceCities, getEffectiveSlug } from '@/app/lib/serviceSeo';
import { branchRuleError, getTakenSlugs, imagesOnlyUsedBy } from '@/app/lib/serviceBranches';

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requirePermission('services', 'view');
  if (denied) return denied;

  try {
    await connectDB();

    const service: IService | null = await (Service as any).findById(params.id);

    if (!service) {
      return NextResponse.json(
        { success: false, message: 'Service not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: service });
  } catch (error) {
    console.error('Error fetching service:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to fetch service' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requirePermission('services', 'full');
  if (denied) return denied;

  try {
    await connectDB();

    const body = await req.json();
    // Optional enum field — the admin form sends '' when left unanswered,
    // which Mongoose's enum validator rejects (unlike `required`, it doesn't
    // treat '' as "not set"). findByIdAndUpdate is a query, not a document
    // save, so the schema-level setter for this isn't guaranteed to run here.
    if (body.painLevel === '') delete body.painLevel;

    const existing = (await (Service as any).findById(params.id).select('location targetLocations urlSlug locationSeo status').lean()) as any;
    if (!existing) return NextResponse.json({ success: false, message: 'Service not found' }, { status: 404 });
    if (body.location !== undefined || body.targetLocations !== undefined) {
      const branchError = branchRuleError({ ...existing, ...body }, existing);
      if (branchError) return NextResponse.json({ success: false, message: branchError }, { status: 400 });
    }
    const cities = getServiceCities({ ...existing, ...body });
    if (cities.length === 1) {
      body.location = cities[0];
      body.targetLocations = cities;
      const oldSlug = getEffectiveSlug(existing, cities[0]);
      const newSlug = getEffectiveSlug({ ...existing, ...body }, cities[0]);
      const moved = !getServiceCities(existing).includes(cities[0]);
      const goingLive = existing.status !== 'active' && body.status === 'active';
      if ((newSlug !== oldSlug || moved || goingLive) && (await getTakenSlugs(cities, params.id)).has(newSlug)) {
        return NextResponse.json(
          { success: false, message: `The URL "${newSlug}" is already used by another ${cities[0]} service` },
          { status: 400 }
        );
      }
    }

    // Computed directly against the request body, not via a pre-hook — see
    // the removed-hook comment in Service.ts for why a findOneAndUpdate
    // hook silently failed to persist this under this Mongoose version.
    body.seoScore = computeSeoScore(body);

    await ensureCategory(body.category);
    const service: IService | null = await (Service as any).findByIdAndUpdate(
      params.id,
      body,
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );

    if (!service) {
      return NextResponse.json(
        { success: false, message: 'Service not found' },
        { status: 404 }
      );
    }

    revalidateTag('services');

    return NextResponse.json({
      success: true,
      data: service,
      message: 'Service updated successfully',
    });
  } catch (error: any) {
    console.error('Error updating service:', error);

    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e: any) => e.message);
      return NextResponse.json(
        { success: false, message: messages.join(', ') },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, message: 'Failed to update service' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requirePermission('services', 'full');
  if (denied) return denied;

  try {
    await connectDB();

    const service: IService | null = await (Service as any).findById(params.id);

    if (!service) {
      return NextResponse.json(
        { success: false, message: 'Service not found' },
        { status: 404 }
      );
    }

    // Delete images from Cloudinary — except ones another branch's service
    // still shows (branch copies share the original's photos).
    const removable = await imagesOnlyUsedBy(params.id, [
      service.heroImage?.publicId,
      ...(service.beforeAfterImages || []).flatMap((p) => [p.before?.publicId, p.after?.publicId]),
    ]);
    for (const publicId of removable) await deleteImage(publicId).catch(console.error);

    await (Service as any).findByIdAndDelete(params.id);
    removeChunk('service', params.id).catch(console.error);
    revalidateTag('services');

    return NextResponse.json({
      success: true,
      message: 'Service deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting service:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to delete service' },
      { status: 500 }
    );
  }
}
