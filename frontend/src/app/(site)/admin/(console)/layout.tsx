import type { ReactNode } from "react";
import SiteHeader from "@/components/layout/SiteHeader";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { requireUser } from "@/lib/auth/session";
import { ADMIN_NAV } from "@/lib/navigation";

/** Routed admin console (light theme) under the site header (no footer). The staff-only gate is in the parent admin/layout.tsx. */
export default async function AdminConsoleLayout({ children }: Readonly<{ children: ReactNode }>) {
  await requireUser("/admin");
  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <DashboardShell items={ADMIN_NAV}>{children}</DashboardShell>
    </div>
  );
}
