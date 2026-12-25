import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { connectDB } from '@/app/lib/mongodb';
import { requirePermission } from '@/app/lib/adminAuth';
import { parseCompetitor } from '@/app/lib/competitors';
import { Competitor } from '@/app/models/Competitor';

type Props = { params: Promise<{ id: string }> };

const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

async function update(id: string, fields: Record<string, unknown>) {
  try {
    await connectDB();
    const doc = await (Competitor as any).findByIdAndUpdate(id, { $set: fields }, { runValidators: true });
    return doc ? NextResponse.json({ success: true }) : fail('Competitor not found', 404);
  } catch (err) {
    console.error('[competitors]', err);
    return fail('Could not save the competitor. Try again.', 500);
  }
}

// Saves the whole form, including its price and offer lists.
export async function PUT(req: NextRequest, { params }: Props) {
  const denied = await requirePermission('intelligence', 'full');
  if (denied) return denied;

  const { id } = await params;
  if (!isValidObjectId(id)) return fail('Competitor not found', 404);
  const { data, error } = parseCompetitor(await req.json().catch(() => null));
  if (error) return fail(error, 400);
  return update(id, data!);
}

// Archives ({ active: false }) or restores ({ active: true }). Nothing is deleted.
export async function PATCH(req: NextRequest, { params }: Props) {
  const denied = await requirePermission('intelligence', 'full');
  if (denied) return denied;

  const { id } = await params;
  if (!isValidObjectId(id)) return fail('Competitor not found', 404);
  const body = await req.json().catch(() => null);
  if (typeof body?.active !== 'boolean') return fail('Choose archive or restore', 400);
  return update(id, { active: body.active });
}
