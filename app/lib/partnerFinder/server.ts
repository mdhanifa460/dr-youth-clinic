import { PartnerSearchLog } from "@/app/models/PartnerSearchLog";
import { canAccessBranch } from "@/app/lib/branchAccess";
import { PARTNER_BRANCHES, type PartnerBranch } from "./catalog";

// Each Text Search page or Place Details call is one billable Google request.
// Default cap keeps a month's spend predictable; raise it with the env var.
export const DEFAULT_MONTHLY_REQUESTS = 300;

export function placesApiKey(): string {
  return process.env.GOOGLE_PLACES_API_KEY || "";
}

export function monthlyRequestLimit(): number {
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

export function branchesFor(user: BranchUser): PartnerBranch[] {
  return PARTNER_BRANCHES.filter((b) => canAccessBranch(user as any, b.slug));
}
