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

<<<<<<< HEAD
  const isRunner = user.role === "RUNNER";
  const isVolunteer = user.role === "VOLUNTEER";
  const isInfluencer = user.role === "INFLUENCER";
  const isTeam = user.role === "TEAM_CAPTAIN";
  const isCorporate = user.role === "CORPORATE_MANAGER";
  const isSchool = user.role === "SCHOOL_COORDINATOR";
  const isSponsor = user.role === "SPONSOR";
  const isVendor = user.role === "VENDOR";
  const isTourism = user.role === "TOURISM_PARTNER";

  const items: DashboardNavItem[] = isRunner
    ? [
      { href: "/dashboard/runner", label: "Overview Hub", icon: "overview" },
      { href: "/dashboard/runner/bib", label: "Digital Bib Pass", icon: "bib" },
      { href: "/dashboard/runner/splits", label: "Race & Splits", icon: "splits" },
      { href: "/dashboard/runner/medical", label: "Medical Profile", icon: "medical" },
      { href: "/dashboard/runner/training", label: "Training Plan", icon: "training" },
      { href: "/dashboard/runner/invoice", label: "Invoice & Certificate", icon: "invoice" },
      { href: "/dashboard/runner/race", label: "Races & Registration", icon: "flag" },
      { href: "/dashboard/communities", label: "My Communities", icon: "community" },
      { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
      { href: "/dashboard/runner/profile", label: "Profile & Account", icon: "profile" },
      { href: "/dashboard/runner/support", label: "Support & Helpdesk", icon: "help" },
      { href: "/", label: "Marathon Home", icon: "home" },
    ]
    : isVolunteer
      ? [
        { href: "/dashboard/volunteer", label: "Overview Hub", icon: "overview" },
        { href: "/dashboard/volunteer/shift", label: "Duty & Shift Control", icon: "shift" },
        { href: "/dashboard/volunteer/badge", label: "Accreditation Badge", icon: "badge" },
        { href: "/dashboard/volunteer/checklist", label: "Station Checklist", icon: "checklist" },
        { href: "/dashboard/volunteer/incidents", label: "Incident Desk", icon: "incidents" },
        { href: "/dashboard/volunteer/sop", label: "Field SOP Manual", icon: "sop" },
        { href: "/dashboard/volunteer/application", label: "My Application", icon: "registration" },
        { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
        { href: "/dashboard/volunteer/profile", label: "Profile & Account", icon: "profile" },
        { href: "/dashboard/volunteer/support", label: "Support & Helpdesk", icon: "help" },
        { href: "/", label: "Marathon Home", icon: "home" },
      ]
      : isInfluencer
        ? [
          { href: "/dashboard/influencer", label: "Overview Hub", icon: "overview" },
          { href: "/dashboard/influencer/pass", label: "Media Accreditation Pass", icon: "pass" },
          { href: "/dashboard/influencer/deliverables", label: "Campaign Deliverables", icon: "deliverables" },
          { href: "/dashboard/influencer/brand-kit", label: "Brand Kit & Promo Code", icon: "brand" },
          { href: "/dashboard/influencer/application", label: "My Application", icon: "registration" },
          { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
          { href: "/dashboard/influencer/profile", label: "Profile & Account", icon: "profile" },
          { href: "/dashboard/influencer/support", label: "PR & Media Helpdesk", icon: "help" },
          { href: "/", label: "Marathon Home", icon: "home" },
        ]
        : isTeam
          ? [
            { href: "/dashboard/team", label: "Overview Hub", icon: "overview" },
            { href: "/dashboard/team/roster", label: "Squad Roster & Add Runners", icon: "users" },
            { href: "/dashboard/communities", label: "My Communities", icon: "community" },
            { href: "/dashboard/communities/new", label: "Create Community", icon: "userplus" },
            { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
            { href: "/dashboard/team/profile", label: "Club Profile & Settings", icon: "profile" },
            { href: "/dashboard/team/support", label: "Organizer Helpdesk", icon: "help" },
            { href: "/", label: "Marathon Home", icon: "home" },
          ]
          : isCorporate
            ? [
              { href: "/dashboard/corporate", label: "Overview Hub", icon: "overview" },
              { href: "/dashboard/corporate/roster", label: "Employee Roster & Upload", icon: "users" },
              { href: "/dashboard/corporate/billing", label: "GST & Billing", icon: "invoice" },
              { href: "/dashboard/communities", label: "My Communities", icon: "community" },
              { href: "/dashboard/communities/new", label: "Create Community", icon: "userplus" },
              { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
              { href: "/dashboard/corporate/profile", label: "Company Profile & Settings", icon: "building" },
              { href: "/dashboard/corporate/support", label: "Corporate Helpdesk", icon: "help" },
              { href: "/", label: "Marathon Home", icon: "home" },
            ]
            : isSchool
              ? [
                { href: "/dashboard/school", label: "Overview Hub", icon: "overview" },
                { href: "/dashboard/school/roster", label: "Student Roster & Upload", icon: "users" },
                { href: "/dashboard/school/compliance", label: "Consent & Compliance", icon: "checklist" },
                { href: "/dashboard/communities", label: "My Communities", icon: "community" },
                { href: "/dashboard/communities/new", label: "Create Community", icon: "userplus" },
                { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
                { href: "/dashboard/school/profile", label: "School Profile & Settings", icon: "school" },
                { href: "/dashboard/school/support", label: "School Helpdesk", icon: "help" },
                { href: "/", label: "Marathon Home", icon: "home" },
              ]
              : isSponsor
                ? [
                  { href: "/dashboard/sponsor", label: "Overview Hub", icon: "overview" },
                  { href: "/dashboard/sponsor/deliverables", label: "Brand Deliverables & Passes", icon: "brand" },
                  { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
                  { href: "/dashboard/sponsor/profile", label: "Brand Profile & Settings", icon: "profile" },
                  { href: "/dashboard/sponsor/support", label: "Sponsorship Desk", icon: "help" },
                  { href: "/", label: "Marathon Home", icon: "home" },
                ]
                : isVendor
                  ? [
                    { href: "/dashboard/vendor", label: "Overview Hub", icon: "overview" },
                    { href: "/dashboard/vendor/stalls", label: "Book a Stall", icon: "store" },
                    { href: "/dashboard/vendor/stall", label: "My Stall & Move-in", icon: "stall" },
                    { href: "/dashboard/vendor/compliance", label: "Food-Safety Compliance", icon: "checklist" },
                    { href: "/dashboard/vendor/payments", label: "Payments & Receipts", icon: "invoice" },
                    { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
                    { href: "/dashboard/vendor/profile", label: "Business Profile & Settings", icon: "profile" },
                    { href: "/dashboard/vendor/support", label: "Expo Desk", icon: "help" },
                    { href: "/", label: "Marathon Home", icon: "home" },
                  ]
                  : isTourism
                    ? [
                      { href: "/dashboard/tourism", label: "Overview Hub", icon: "overview" },
                      { href: "/dashboard/tourism/packages", label: "Packages & Listings", icon: "hotel" },
                      { href: "/dashboard/tourism/bookings", label: "Booking Requests", icon: "bookings" },
                      { href: "/dashboard/notifications", label: "Notifications", icon: "bell" },
                      { href: "/dashboard/tourism/profile", label: "Partner Profile & Settings", icon: "profile" },
                      { href: "/dashboard/tourism/support", label: "Hospitality Desk", icon: "help" },
                      { href: "/", label: "Marathon Home", icon: "home" },
                    ]
                    : [
                      { href: "/dashboard", label: "Overview", icon: "overview" },
                      { href: registerPathForRole(user.role), label: "My registration", icon: "registration" },
                      { href: "/contact", label: "Contact and help", icon: "help" },
                      { href: "/", label: "Home", icon: "home" },
                    ];
=======
  const roleLabel =
    user.role === "VOLUNTEER"
      ? "Volunteer Crew"
      : user.role === "INFLUENCER"
        ? "Media Creator"
        : user.role === "RUNNER"
          ? "Registered Runner"
          : undefined;
>>>>>>> ea5d64d8c5010c7d3643e6acfd2fda215f6c23b3

  return (
    <div className="pt">
      <PortalShell
        groups={nav.groups}
        menu={nav.menu}
        user={{ name: user.name, role, roleLabel: nav.roleLabel, email: user.email, avatarUrl: user.avatarUrl ?? null }}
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
