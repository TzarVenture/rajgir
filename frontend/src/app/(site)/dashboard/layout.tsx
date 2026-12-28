import React from "react";
import { requireUser } from "@/lib/auth/session";
import { PortalShell } from "@/components/dashboard/PortalShell";
import { Notice } from "@/components/ui";
import { DashboardSupportDrawer } from "@/components/dashboard/support/DashboardSupportDrawer";
import { portalNavForRole } from "@/lib/navigation/portalNav";
import { startDateTime } from "@/lib/event";
import "../portal-theme.css";

export default async function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser("/dashboard");
  const role = user.role ?? "";
  const nav = portalNavForRole(role);

  const roleLabel =
    user.role === "VOLUNTEER"
      ? "Volunteer Crew"
      : user.role === "INFLUENCER"
        ? "Media Creator"
        : user.role === "RUNNER"
          ? "Registered Runner"
          : undefined;

  return (
    <div className="pt">
      <PortalShell
        groups={nav.groups}
        menu={nav.menu}
        user={{ name: user.name, role, roleLabel: nav.roleLabel, email: user.email, status: user.status, avatarUrl: user.avatarUrl ?? null }}
        raceIso={startDateTime("00:00")}
      >
        {user.status === "PENDING_APPROVAL" ? (
          <Notice tone="warning" title="Your application is under review" className="mb-4">
            The organizing committee is reviewing your registration. You can look around now, and we will email you as soon as it is approved.
          </Notice>
        ) : null}
        {children}
        <DashboardSupportDrawer
          context={{
            athleteName: user.name,
            email: user.email,
            phone: user.phone ?? undefined,
            roleLabel,
          }}
          helpdeskHref={nav.helpdeskHref}
        />
      </PortalShell>
    </div>
  );
}
