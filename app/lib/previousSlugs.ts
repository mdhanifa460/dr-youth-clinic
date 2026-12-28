// Old page addresses kept after a slug change, so each one can permanently
// redirect to the current page (results, web stories). Services keep theirs
// through nextPreviousSlugs in app/lib/serviceSeo.ts, which also handles
// per-city slugs.
export function keepOldSlug(
  existing: { slug?: string; previousSlugs?: string[] } | null | undefined,
  newSlug: string | undefined,
): string[] | undefined {
  if (!existing || !newSlug) return existing?.previousSlugs;
  const all = [...(existing.previousSlugs || []), ...(existing.slug ? [existing.slug] : [])];
  return Array.from(new Set(all)).filter((s) => s && s !== newSlug);
}
