import { redirect } from "next/navigation";
import { getAdminUser } from "@/app/lib/adminAuth";
import PartnerFinderClient from "./PartnerFinderClient";

export const dynamic = "force-dynamic";

export default async function PartnerFinderPage() {
  const user = await getAdminUser();
  if (!user) redirect("/admin/login");
  return <PartnerFinderClient />;
}
