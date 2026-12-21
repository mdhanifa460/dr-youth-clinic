import "./admin-utilities.css";
import "./admin-theme.css";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAdminUser } from "@/app/lib/adminAuth";
import { canAccess, type AdminModule } from "@/app/lib/permissions";
import AdminSidebar from "./components/AdminSidebar";
import IdleWatcher from "./components/IdleWatcher";
import CommandPalette from "./components/CommandPalette";
import AdminThemeProvider from "./components/AdminThemeProvider";
import AdminAnalyticsStrip from "./components/AdminAnalyticsStrip";

// Maps URL prefix → required module (longest prefix wins)
const MODULE_MAP: [string, AdminModule][] = [
  ["/admin/intelligence",  "intelligence"],
  ["/admin/appointments",        "bookings"],
  ["/admin/doctor-availability", "bookings"],
  ["/admin/bookings",            "bookings"],
  ["/admin/leads",               "leads"],
  ["/admin/partner-finder",      "leads"],
  ["/admin/services",      "services"],
  ["/admin/doctors",       "doctors"],
  ["/admin/homepage",      "homepage"],
  ["/admin/locations",     "locations"],
  ["/admin/offers",        "offers"],
  ["/admin/reviews",       "reviews"],
  ["/admin/blog",          "blog"],
  ["/admin/seo",           "seo"],
  ["/admin/landing-pages", "landing-pages"],
  ["/admin/videos",        "videos"],
  ["/admin/quiz",          "ai-assessment"],
  ["/admin/ai-assessment", "ai-assessment"],
  ["/admin/ai",            "ai"],
  ["/admin/media",         "services"],
  ["/admin/cloudinary-test", "settings"],
  ["/admin/settings",      "settings"],
  ["/admin/team",          "team"],
  ["/admin/profile",       "dashboard"],
  // Added — each of these previously had no dedicated prefix here, so
  // every one of these pages was gated on "dashboard" access instead of
  // its own module (see the API routes under each, which already checked
  // the correct module all along — only this page-level gate was wrong).
  // A role with dashboard access but not the specific module could open
  // the page shell only to have every data fetch 403; a role with the
  // module but not dashboard access would incorrectly see "Access Denied"
  // on a page they're actually authorized for.
  ["/admin/results",            "results"],
  ["/admin/journey",            "journey"],
  ["/admin/legal",              "legal"],
  ["/admin/stories",            "stories"],
  ["/admin/faqs",               "faqs"],
  ["/admin/banners",            "banners"],
  ["/admin/courses",            "courses"],
  ["/admin/animation-library",  "animation-library"],
  ["/admin/booking-success",    "booking-success"],
  ["/admin/integrations",       "integrations"],
  ["/admin/lead-sources",       "integrations"],
  ["/admin/analytics",          "analytics"],
  ["/admin",               "dashboard"],
];

function moduleForPath(pathname: string): AdminModule | null {
  // Sort by descending prefix length so most specific wins
  const sorted = [...MODULE_MAP].sort((a, b) => b[0].length - a[0].length);
  for (const [prefix, mod] of sorted) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) return mod;
  }
  return null;
}

function AccessDenied({ module }: { module: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <div className="text-5xl mb-4">🔒</div>
      <h1 className="text-2xl font-bold text-gray-800 mb-2">Access Restricted</h1>
      <p className="text-gray-500 max-w-sm">
        Your role does not have permission to access <strong>{module}</strong>. Contact your admin if you need access.
      </p>
    </div>
  );
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = (await headers()).get("x-pathname") ?? "";
  const isLoginPage =
    pathname === "/admin/login" || pathname === "/admin/forgot-password" || pathname === "/admin/reset-password";

  if (isLoginPage) {
    return <>{children}</>;
  }

  const user = await getAdminUser();
  if (!user) {
    redirect("/admin/login");
  }

  const requiredModule = moduleForPath(pathname);
  const allowed = !requiredModule || canAccess(user.role, requiredModule, "view", user.permissionOverrides);
  // The dashboard itself already shows its own (richer) stat cards —
  // showing the strip there too would just duplicate them.
  const isDashboardRoot = pathname === "/admin";

  return (
    <>
      {/* Runs synchronously as the browser parses it, before anything below
          paints — applies the saved dark-mode preference immediately instead
          of waiting for React to hydrate and flashing light theme first. A
          plain inline script (not next/script beforeInteractive, which only
          nested layouts can't use — that strategy is root-layout-only). */}
      <script
        dangerouslySetInnerHTML={{
          __html: `(function(){try{var p=localStorage.getItem("admin-theme")||"system";var d=p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("admin-theme-dark");}catch(e){}})();`,
        }}
      />
      <AdminThemeProvider>
        <div className="flex min-h-screen bg-gray-100">
          <IdleWatcher />
          <CommandPalette />
          <AdminSidebar user={user} />
          {/* min-w-0 lets the page shrink to the screen; wide tables then scroll
              sideways inside it instead of running off the edge. */}
          <main className="flex-1 min-w-0 overflow-x-auto p-6 pt-20 lg:pt-6">
            {allowed && !isDashboardRoot && <AdminAnalyticsStrip />}
            {allowed ? children : <AccessDenied module={requiredModule ?? ""} />}
          </main>
        </div>
      </AdminThemeProvider>
    </>
  );
}
