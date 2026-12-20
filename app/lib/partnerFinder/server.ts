import { PartnerSearchLog } from "@/app/models/PartnerSearchLog";
import { canAccessBranch } from "@/app/lib/branchAccess";
import { PartnerFinderSettings } from "@/app/models/PartnerFinderSettings";
import { PARTNER_BRANCHES, type PartnerBranch } from "./catalog";
import { catalogFromStored, type PartnerFinderCatalog } from "./settings";

// Each Text Search page or Place Details call is one billable Google request.
// Default cap keeps a month's spend predictable. Setup → Search options
// overrides it; otherwise the env var, otherwise 300.
export const DEFAULT_MONTHLY_REQUESTS = 300;

export function placesApiKey(): string {
  return process.env.GOOGLE_PLACES_API_KEY || "";
}

/** The server's default cap, used when Setup leaves it empty. */
export function defaultMonthlyRequestLimit(): number {
  const n = Number(process.env.PARTNER_FINDER_MONTHLY_REQUESTS);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_MONTHLY_REQUESTS;
}

export function startOfMonthIst(now = new Date()): Date {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const firstUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1);
  return new Date(firstUtc - 330 * 60_000);
}

export async function requestsUsedThisMonth(): Promise<number> {
  const [row] = await (PartnerSearchLog as any).aggregate([
    { $match: { createdAt: { $gte: startOfMonthIst() } } },
    { $group: { _id: null, n: { $sum: "$requests" } } },
  ]);
  return row?.n ?? 0;
}

type BranchUser = { assignedClinics?: string[] };

/** Branches this user may see, turned-off ones included (for saved partners). */
export function branchesFor(user: BranchUser, branches: PartnerBranch[] = PARTNER_BRANCHES): PartnerBranch[] {
  return branches.filter((b) => canAccessBranch(user as any, b.slug));
}

export function monthlyRequestLimit(catalog?: { monthlyLimit?: number | null }): number {
  return catalog?.monthlyLimit ?? defaultMonthlyRequestLimit();
}

/** The live catalogue: Setup's edits, or the built-in lists. */
export async function loadCatalog(): Promise<PartnerFinderCatalog> {
  const doc = await (PartnerFinderSettings as any).findOne({ key: "default" }).lean();
  return catalogFromStored(doc);
}
