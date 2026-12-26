import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { connectDB } from '@/app/lib/mongodb';
import { requirePermission } from '@/app/lib/adminAuth';
import { parseCompetitor } from '@/app/lib/competitors';
import { Competitor } from '@/app/models/Competitor';

type Props = { params: Promise<{ id: string }> };

const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

const CONFLICT = 'Someone else saved this competitor while you were editing. Your changes are not saved. Copy anything you need, then close this form and open it again.';

async function run(save: () => Promise<NextResponse>) {
  try {
    await connectDB();
    return await save();
  } catch (err) {
    console.error('[competitors]', err);
    return fail('Could not save the competitor. Try again.', 500);
  }
}

// Saves the whole form, including its price and offer lists, so it must start
// from the latest version (`__v`) or it would undo someone else's save.
export async function PUT(req: NextRequest, { params }: Props) {
  const denied = await requirePermission('intelligence', 'full');
  if (denied) return denied;

  const { id } = await params;
  if (!isValidObjectId(id)) return fail('Competitor not found', 404);
  const body = await req.json().catch(() => null);
  const { data, error } = parseCompetitor(body);
  if (error) return fail(error, 400);
  const version = body.__v;
  return run(async () => {
    const saved = Number.isInteger(version) && await (Competitor as any).findOneAndUpdate(
      { _id: id, __v: version }, { $set: data, $inc: { __v: 1 } }, { runValidators: true },
    );
    if (saved) return NextResponse.json({ success: true });
    return await (Competitor as any).exists({ _id: id }) ? fail(CONFLICT, 409) : fail('Competitor not found', 404);
  });
}

// Archives ({ active: false }) or restores ({ active: true }). Nothing is deleted.
export async function PATCH(req: NextRequest, { params }: Props) {
  const denied = await requirePermission('intelligence', 'full');
  if (denied) return denied;

  const { id } = await params;
  if (!isValidObjectId(id)) return fail('Competitor not found', 404);
  const body = await req.json().catch(() => null);
  if (typeof body?.active !== 'boolean') return fail('Choose archive or restore', 400);
  return run(async () => {
    const doc = await (Competitor as any).findByIdAndUpdate(id, { $set: { active: body.active } }, { runValidators: true });
    return doc ? NextResponse.json({ success: true }) : fail('Competitor not found', 404);
  });
}
