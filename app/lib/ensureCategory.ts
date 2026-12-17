import { revalidateTag } from 'next/cache';
import { Category, DEFAULT_CATEGORIES } from '@/app/models/Category';

// Adds a built-in category (e.g. Plastic Surgery) to an older database the
// first time a treatment uses it, so its page exists and an unused category
// never shows up as an empty card.
export async function ensureCategory(dbKey: string | undefined): Promise<void> {
  const preset = DEFAULT_CATEGORIES.find((c) => c.dbKey === dbKey);
  if (!preset) return;
  // An empty table is seeded with every default (getCachedCategories.ts).
  if ((await (Category as any).countDocuments({})) === 0) return;
  const found = await (Category as any).findOne({ $or: [{ dbKey: preset.dbKey }, { slug: preset.slug }] }).select('_id').lean();
  if (found) return;
  await (Category as any).create(preset);
  revalidateTag('categories');
}
