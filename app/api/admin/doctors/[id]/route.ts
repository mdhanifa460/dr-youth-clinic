import { nextDoctorSlugs } from '@/app/lib/doctorUrl';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { connectDB } from '@/app/lib/mongodb';
import { Doctor } from '@/app/models/Doctor';
import { deleteImage } from '@/app/lib/cloudinary';
import { requirePermission } from '@/app/lib/adminAuth';
import { removeChunk } from '@/app/lib/rag/KnowledgeBase';

export async function GET(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requirePermission('doctors', 'view');
  if (denied) return denied;

  try {
    await connectDB();
    const doctor = await (Doctor as any).findById(params.id).lean();
    if (!doctor) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
    return NextResponse.json({ success: true, data: doctor });
  } catch {
    return NextResponse.json({ success: false, message: 'Failed to fetch doctor' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requirePermission('doctors', 'full');
  if (denied) return denied;

  try {
    await connectDB();
    const body = await req.json();
    const existing = await (Doctor as any).findById(params.id).select('name slug previousSlugs').lean();
    if (!existing) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
    const others = await (Doctor as any).find({ _id: { $ne: params.id } }).select('name slug previousSlugs').lean();
    const slugs = nextDoctorSlugs(existing, body.slug, others);
    if ('error' in slugs) return NextResponse.json({ success: false, message: slugs.error }, { status: 400 });
    Object.assign(body, slugs);
    const doctor = await (Doctor as any).findByIdAndUpdate(params.id, body, { returnDocument: 'after', runValidators: true });
    if (!doctor) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
    revalidateTag('doctors');
    return NextResponse.json({ success: true, data: doctor });
  } catch (error: any) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors ?? {}).map((e: any) => e.message);
      return NextResponse.json({ success: false, message: messages.join(', ') }, { status: 400 });
    }
    return NextResponse.json({ success: false, message: 'Failed to update doctor' }, { status: 500 });
  }
}

export async function DELETE(_: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await requirePermission('doctors', 'full');
  if (denied) return denied;

  try {
    await connectDB();
    const doctor = await (Doctor as any).findById(params.id);
    if (!doctor) return NextResponse.json({ success: false, message: 'Not found' }, { status: 404 });
    if (doctor.photo?.publicId) await deleteImage(doctor.photo.publicId).catch(console.error);
    await (Doctor as any).findByIdAndDelete(params.id);
    removeChunk('doctor', params.id).catch(console.error);
    revalidateTag('doctors');
    return NextResponse.json({ success: true, message: 'Doctor deleted' });
  } catch {
    return NextResponse.json({ success: false, message: 'Failed to delete doctor' }, { status: 500 });
  }
}
