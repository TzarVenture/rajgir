import Link from "next/link";
import { LuCircleCheck, LuCircleDashed, LuCircleAlert, LuReceipt, LuShieldCheck, LuStore } from "react-icons/lu";
import type { IconType } from "react-icons";
import { loadVendorPortal } from "@/lib/vendorPortal";
import { EVENT } from "@/lib/event";
import { PRODUCT_LIST_STATUS_LABEL, VENDOR_STATUS_LABEL, defaultMoveInLabel, isFoodVendor, vendorCategoryLabel } from "@/lib/vendors";
import { DashboardHeading, DetailList, SectionCard } from "@/components/dashboard/DashboardParts";
import { ProgressBarCard, QuickActionsCard } from "@/components/dashboard/overview/OverviewWidgets";
import { Badge, StatCard, buttonClasses } from "@/components/ui";

export const metadata = {
  title: "Expo & Food Vendor Dashboard | Rajgir Marathon 2027",
};

type StepState = "done" | "todo" | "blocked" | "skip";

const STEP_ICON: Record<StepState, IconType> = { done: LuCircleCheck, todo: LuCircleDashed, blocked: LuCircleAlert, skip: LuCircleCheck };
const STEP_TONE: Record<StepState, string> = {
  done: "text-emerald-600",
  todo: "text-amber-600",
  blocked: "text-red-600",
  skip: "text-charcoal-400",
};

/** Vendor home: where the vendor stands, and the one next thing to do. Each step links to its own sidebar page. */
export default async function VendorOverviewPage() {
  const { dashboard: data, stalls, orders, products } = await loadVendorPortal({ stalls: true, orders: true, products: true });
  const p = data.profile;
  const status = String(p.status ?? "pending");
  const food = isFoodVendor(String(p.stallCategory ?? ""), String(p.stallSize ?? ""));
  const hasDoc = Boolean(p.hasFssaiDocument);
  const verified = Boolean(p.complianceVerifiedAt);
  const stall = stalls?.allocatedStall ?? null;
  const refundDue = (orders ?? []).filter((o) => o.status === "REFUND_DUE").length;
  const paid = (orders ?? []).filter((o) => o.status === "PAID");
  const listStatus = products?.status ?? String(p.productsStatus ?? "DRAFT");
  const listApproved = listStatus === "APPROVED";
  const unread = products?.unreadMessages ?? 0;

  const steps: Array<{ title: string; detail: string; state: StepState; href?: string; cta?: string }> = [
    {
      title: "Application approved",
      detail:
        status === "pending"
          ? "The expo team is reviewing your application. You will be notified."
          : status === "rejected"
            ? "Your application was not approved. Contact the expo desk."
            : "Your vendor account is active.",
      state: status === "pending" ? "todo" : status === "rejected" ? "blocked" : "done",
      href: status === "rejected" ? "/dashboard/vendor/support" : undefined,
      cta: "Contact expo desk",
    },
    {
      title: "Food-safety compliance",
      detail: !food
        ? "Not needed for your category."
        : verified
          ? `FSSAI ${String(p.fssaiNumber ?? "")} verified by the expo team.`
          : !p.fssaiNumber
            ? "Add your 14-digit FSSAI number."
            : !hasDoc
              ? "Upload your FSSAI certificate for verification."
              : "Certificate uploaded — waiting for the expo team to verify it.",
      state: !food ? "skip" : verified ? "done" : "todo",
      href: food && !verified ? "/dashboard/vendor/compliance" : undefined,
      cta: "Open compliance",
    },
    {
      title: "Product list approved",
      detail: listApproved
        ? `${products?.products.filter((x) => x.status === "APPROVED").length ?? ""} product(s) approved by the organisers.`.trim()
        : listStatus === "SUBMITTED"
          ? "Sent. The organisers are reviewing what you will sell."
          : listStatus === "CHANGES_REQUESTED"
            ? `The organisers asked for changes${products?.reviewNote ? `: ${products.reviewNote}` : "."}`
            : listStatus === "REJECTED"
              ? "Not approved. Change the list and send it again, or message the expo desk."
              : "List what you will sell and send it for review.",
      state: listApproved ? "done" : listStatus === "REJECTED" ? "blocked" : "todo",
      href: listApproved ? undefined : "/dashboard/vendor/products",
      cta: "Open My products",
    },
    {
      title: "Stall booked",
      detail: stall
        ? `Stall ${stall.stallNumber} in ${stall.expoZone}.`
        : status === "approved" && listApproved
          ? "Pick a released stall and pay online to lock it."
          : status === "approved"
            ? "Opens once your product list is approved."
            : "Opens once you are approved.",
      state: stall ? "done" : status === "approved" && listApproved ? "todo" : "skip",
      href: stall ? "/dashboard/vendor/stall" : status === "approved" && listApproved ? "/dashboard/vendor/stalls" : undefined,
      cta: stall ? "View my stall" : "Book a stall",
    },
    {
      title: "Move-in & setup",
      detail: stall ? `Report for setup: ${stall.moveInSlot || String(p.moveInSlot || defaultMoveInLabel())} at ${EVENT.expo.venue}.` : "Shown here once your stall is confirmed.",
      state: stall ? "done" : "skip",
      href: stall ? "/dashboard/vendor/stall" : undefined,
      cta: "Move-in details",
    },
  ];

  return (
    <div className="space-y-6 lg:space-y-8">
      <DashboardHeading
        eyebrow={
          <>
            <Badge tone="brand">Expo &amp; Food Stall Vendor</Badge>
            <Badge tone={status === "rejected" ? "error" : status === "pending" ? "warning" : "success"}>{VENDOR_STATUS_LABEL[status] ?? status}</Badge>
          </>
        }
        title={String(p.businessName ?? "Expo Vendor")}
        subtitle={`Owner / Contact: ${data.identity.fullName} • ${data.identity.email}`}
        actions={
          status === "approved" ? (
            <Link href="/dashboard/vendor/stalls" className={buttonClasses({ variant: "primary", size: "md" })}>
              <LuStore className="h-4 w-4" aria-hidden />
              Book a Stall
            </Link>
          ) : stall ? (
            <Link href="/dashboard/vendor/stall" className={buttonClasses({ variant: "primary", size: "md" })}>
              <LuStore className="h-4 w-4" aria-hidden />
              My Stall
            </Link>
          ) : null
        }
      />

      {unread > 0 ? (
        <Link href="/dashboard/vendor/messages" className="block rounded-card border border-sky-300 bg-sky-50 p-4 text-sm text-sky-900 hover:bg-sky-100">
          <strong>
            {unread} new message{unread > 1 ? "s" : ""} from the expo desk.
          </strong>{" "}
          Open Messages to read and reply.
        </Link>
      ) : null}
      {!listApproved && listStatus !== "SUBMITTED" ? (
        <Link href="/dashboard/vendor/products" className="block rounded-card border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 hover:bg-amber-100">
          <strong>Product list: {PRODUCT_LIST_STATUS_LABEL[listStatus] ?? listStatus}.</strong> The organisers approve what you will sell before you can pay for a stall.
        </Link>
      ) : null}

      {refundDue > 0 ? (
        <Link href="/dashboard/vendor/payments" className="block rounded-card border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 hover:bg-amber-100">
          <strong>{refundDue} payment{refundDue > 1 ? "s" : ""} will be refunded.</strong> See Payments &amp; Receipts for details.
        </Link>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="My Stall" value={stall ? `Stall ${stall.stallNumber}` : "Not booked"} hint={stall ? stall.expoZone : vendorCategoryLabel(String(p.stallCategory ?? ""), p.categoryOther as string | null)} icon={LuStore} />
        <StatCard
          label="Compliance"
          value={!food ? "Not required" : verified ? "Verified" : "Action needed"}
          hint={food ? `FSSAI: ${String(p.fssaiNumber || "missing")}` : "Non-food category"}
          icon={LuShieldCheck}
        />
        <StatCard
          label="Payments"
          value={paid.length ? `₹${paid.reduce((n, o) => n + o.amount, 0).toLocaleString("en-IN")}` : "None yet"}
          hint={refundDue ? `${refundDue} refund due` : `${paid.length} paid`}
          icon={LuReceipt}
        />
      </div>

      <ProgressBarCard
        title="Expo Readiness"
        value={steps.filter((s) => s.state === "done" || s.state === "skip").length}
        max={Math.max(1, steps.length)}
        color="#137a45"
        subtitle="Complete approval, compliance, your product list & stall booking before move-in"
      />

      <QuickActionsCard
        actions={[
          { label: "My Products", description: "List what you will sell & send it for review", href: "/dashboard/vendor/products" },
          { label: "Book a Stall", description: "Browse released stalls & pay online", href: "/dashboard/vendor/stalls" },
          { label: "My Stall & Move-In", description: "View assigned booth & schedule", href: "/dashboard/vendor/stall" },
          { label: "Food-Safety Compliance", description: "Manage FSSAI details & document", href: "/dashboard/vendor/compliance" },
          { label: "Payments & Receipts", description: "Track stall payments & refunds", href: "/dashboard/vendor/payments" },
        ]}
      />

      <SectionCard title="Your expo checklist" description="Each step opens its own page from the sidebar.">
        <ol className="space-y-3">
          {steps.map((s, i) => {
            const Icon = STEP_ICON[s.state];
            return (
              <li key={s.title} className="flex flex-col gap-3 rounded-card border border-charcoal-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${STEP_TONE[s.state]}`} aria-hidden />
                  <div>
                    <p className="text-sm font-bold text-charcoal-900">
                      {i + 1}. {s.title}
                      <span className="sr-only"> — {s.state === "done" ? "done" : s.state === "todo" ? "to do" : s.state === "blocked" ? "blocked" : "not needed yet"}</span>
                    </p>
                    <p className="text-sm text-charcoal-600">{s.detail}</p>
                  </div>
                </div>
                {s.href ? (
                  <Link href={s.href} className={buttonClasses({ variant: s.state === "todo" || s.state === "blocked" ? "primary" : "secondary", size: "sm" })}>
                    {s.cta}
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ol>
      </SectionCard>

      <SectionCard
        title="Registration summary"
        tag={
          <Link href="/dashboard/vendor/profile" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            Edit Business Profile
          </Link>
        }
      >
        <DetailList
          rows={[
            { label: "Business Name", value: String(p.businessName ?? "—") },
            { label: "Category", value: vendorCategoryLabel(String(p.stallCategory ?? ""), p.categoryOther as string | null) },
            { label: "Requested Size", value: String(p.stallSize ?? "—") },
            { label: "Electrical Power", value: p.electricPowerRequired ? "Requested" : "Not needed" },
            { label: "FSSAI Number", value: String(p.fssaiNumber || (food ? "Missing — required" : "Not applicable")) },
          ]}
        />
      </SectionCard>
    </div>
  );
}
