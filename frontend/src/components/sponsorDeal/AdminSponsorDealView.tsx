"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuArrowLeft, LuBanknote, LuCheck, LuCircleAlert, LuClipboardCheck, LuFileText, LuGift, LuHandshake, LuMessageSquare, LuSend, LuWallet, LuX } from "react-icons/lu";
import { releaseSponsorPaymentAction, reviewSponsorApplicationAction, reviewSponsorItemAction, sendSponsorTermsAction } from "@/app/actions/sponsorDeals";
import { SectionCard } from "@/components/dashboard/DashboardParts";
import { Badge, Button, Field, Notice, StatStrip, TextInput, Textarea } from "@/components/ui";
import type { ApiAdminSponsorDeal, ApiSponsorGiveaway, ApiSponsorOffer } from "@/lib/api";
import { Checklist } from "./Checklist";
import { DealMessages } from "./DealMessages";
import { APPLICATION_STATUS, STAGE, inr, when } from "./labels";
import { PaymentRequests } from "./PaymentRequests";
import { TermsHistory } from "./TermsHistory";

export type SponsorDealTab = "application" | "messages" | "terms" | "payments" | "checklist" | "items";

type Flash = { tone: "success" | "error"; text: string } | null;
const ITEM_STATUS: Record<string, { label: string; tone: "warning" | "info" | "success" | "error" }> = {
  PENDING: { label: "Pending", tone: "warning" },
  IN_DISCUSSION: { label: "In discussion", tone: "info" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "error" },
};

const TIER_PRESETS = [
  {
    tier: "Title Sponsor",
    amount: "1000000",
    inclusions:
      "Primary logo on finish line arch & race bibs\nExclusive main stage naming rights\n10x10m premium expo booth\nLogo on website header, emails & press releases\n10 complimentary race registrations",
    paymentTerms: "50% on signing, 50% 30 days before race day",
  },
  {
    tier: "Gold Partner",
    amount: "500000",
    inclusions:
      "Route & start-area branding banners\nLogo on official event jersey & race bibs\n6x3m expo booth\n2 dedicated social media spotlights\nRace-bag flyer insert",
    paymentTerms: "50% on signing, 50% by 31 Jan 2027",
  },
  {
    tier: "Hydration Partner",
    amount: "250000",
    inclusions:
      "Exclusive branding at all water & electrolyte stations\nVolunteer station tee co-branding\n3x3m expo sampling booth\nProduct sampling rights in recovery zone",
    paymentTerms: "100% within 15 days of signing",
  },
  {
    tier: "Community Partner",
    amount: "100000",
    inclusions:
      "Logo listed on official website sponsors section\n1 social media thank-you post\nRace-bag flyer insert\n2 complimentary race registrations",
    paymentTerms: "100% on signing",
  },
];

/** One sponsor's deal workspace for staff, split into real dedicated pages per tab. */
export function AdminSponsorDealView({ deal, activeTab = "application" }: { deal: ApiAdminSponsorDeal; activeTab?: SponsorDealTab }) {
  const router = useRouter();
  const s = deal.sponsor;
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [appNote, setAppNote] = useState("");
  const latest = deal.terms[0];
  const accepted = deal.terms.find((t) => t.status === "ACCEPTED");
  const remaining = Math.max(0, (deal.summary.agreedInr ?? 0) - deal.summary.paidInr - deal.summary.requestedInr);
  const defaultRelease =
    accepted && remaining > 0
      ? {
          title:
            deal.summary.paidInr + deal.summary.requestedInr > 0
              ? `${accepted.tier} — remaining balance (Terms v${accepted.version})`
              : `${accepted.tier} (Terms v${accepted.version})`,
          amount: String(remaining),
          due: "",
          note: accepted.paymentTerms ?? "",
        }
      : { title: "", amount: "", due: "", note: "" };
  const [terms, setTerms] = useState({
    tier: latest?.tier ?? s.tierInterest,
    amount: latest ? String(latest.amountInr) : "",
    inclusions: latest?.inclusions ?? s.proposalDeliverables ?? "",
    paymentTerms: latest?.paymentTerms ?? "",
  });
  const [release, setRelease] = useState(defaultRelease);
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});

  const app = APPLICATION_STATUS[s.status] ?? { label: s.status, tone: "neutral" as const };
  const stage = STAGE[deal.stage];

  const done = async (key: string, run: () => Promise<{ success: boolean; error?: string }>, ok: string) => {
    setBusy(key);
    const res = await run();
    setBusy(null);
    setFlash(res.success ? { tone: "success", text: ok } : { tone: "error", text: res.error ?? "Please reload and try again." });
    router.refresh();
    return res.success;
  };

  const decideApplication = (decision: "approve" | "reject" | "discuss") => {
    void done(
      `app-${decision}`,
      () => reviewSponsorApplicationAction(s.id, decision, appNote),
      decision === "approve" ? "Application approved." : decision === "discuss" ? "Marked in discussion." : "Application rejected.",
    ).then((ok) => ok && setAppNote(""));
  };

  const sendTerms = () => {
    const amount = Number(terms.amount);
    if (!terms.tier.trim() || !Number.isInteger(amount) || amount < 1 || terms.inclusions.trim().length < 3) {
      return setFlash({ tone: "error", text: "Enter the tier, a whole rupee amount and what is included (one item per line)." });
    }
    void done(
      "terms",
      () =>
        sendSponsorTermsAction(s.id, {
          tier: terms.tier.trim(),
          amountInr: amount,
          inclusions: terms.inclusions.trim(),
          paymentTerms: terms.paymentTerms.trim() || undefined,
        }),
      "Terms sent. The sponsor has been notified.",
    );
  };

  const releasePayment = () => {
    const amount = Number(release.amount);
    if (!release.title.trim() || !Number.isInteger(amount) || amount < 1) {
      return setFlash({ tone: "error", text: "Enter what the payment is for and a whole rupee amount." });
    }
    void done(
      "release",
      () =>
        releaseSponsorPaymentAction(s.id, {
          title: release.title.trim(),
          amountInr: amount,
          ...(release.due ? { dueDate: release.due } : {}),
          ...(release.note.trim() ? { note: release.note.trim() } : {}),
        }),
      `Payment of ${inr(amount)} requested. The sponsor has been notified.`,
    ).then((ok) => ok && setRelease({ title: "", amount: "", due: "", note: "" }));
  };

  const decideItem = (kind: "offer" | "giveaway", item: ApiSponsorOffer | ApiSponsorGiveaway, decision: "approve" | "discuss" | "reject") => {
    void done(`${item.id}-${decision}`, () => reviewSponsorItemAction(kind, item.id, decision, itemNotes[item.id], item.updatedAt), `Decision saved for "${item.title}".`);
  };

  const items: Array<{ kind: "offer" | "giveaway"; item: ApiSponsorOffer | ApiSponsorGiveaway; detail: string }> = [
    ...deal.offers.map((o) => ({ kind: "offer" as const, item: o, detail: `${o.offerCategory}${o.estimatedValue ? ` · ${o.estimatedValue}` : ""}` })),
    ...deal.giveaways.map((g) => ({
      kind: "giveaway" as const,
      item: g,
      detail: `${g.distributionChannel.replace(/_/g, " ").toLowerCase()} · ${g.quantity}${g.isActive ? "" : " · paused"}`,
    })),
  ];

  const base = `/admin/sponsor-deals/${s.id}`;
  const TABS: Array<{ key: SponsorDealTab; href: string; label: string; icon: typeof LuFileText; count?: number }> = [
    { key: "application", href: base, label: "Application", icon: LuFileText },
    { key: "messages", href: `${base}/messages`, label: "Messages", icon: LuMessageSquare, count: deal.unread > 0 ? deal.unread : undefined },
    { key: "terms", href: `${base}/terms`, label: "Terms", icon: LuHandshake },
    { key: "payments", href: `${base}/payments`, label: "Payments", icon: LuBanknote },
    { key: "checklist", href: `${base}/checklist`, label: "Checklist", icon: LuClipboardCheck },
    { key: "items", href: `${base}/items`, label: "Offers & giveaways", icon: LuGift },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/admin/sponsor-deals" className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-charcoal-500 hover:text-brand-red">
            <LuArrowLeft className="h-3.5 w-3.5" aria-hidden /> All sponsor deals
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-charcoal-900">{s.brandName}</h1>
            <Badge tone={app.tone}>Application: {app.label}</Badge>
            <Badge tone={stage.tone}>{stage.label}</Badge>
            {s.accountStatus === "SUSPENDED" ? <Badge tone="error">Account suspended</Badge> : null}
          </div>
          <p className="mt-0.5 text-xs text-charcoal-600">
            {s.industry} · {s.tierInterest} · {s.budgetBand} · {s.contact.fullName} ({s.contact.email}
            {s.contact.phone ? `, ${s.contact.phone}` : ""})
            {s.brandWebsite ? (
              <>
                {" · "}
                <a href={s.brandWebsite} target="_blank" rel="noreferrer noopener" className="text-brand-red hover:underline">
                  website
                </a>
              </>
            ) : null}
          </p>
        </div>
      </div>

      {flash ? (
        <Notice tone={flash.tone} title={flash.tone === "success" ? "Saved" : "Not saved"}>
          {flash.text}
        </Notice>
      ) : null}

      <StatStrip
        items={[
          { label: "Agreed", value: inr(deal.summary.agreedInr), hint: deal.acceptedVersion ? `v${deal.acceptedVersion}` : undefined, icon: LuHandshake },
          { label: "Paid", value: inr(deal.summary.paidInr), icon: LuWallet },
          { label: "Requested", value: inr(deal.summary.requestedInr), hint: deal.summary.openRequests ? `(${deal.summary.openRequests})` : undefined, icon: LuBanknote },
          { label: "Overdue", value: String(deal.summary.overdueCount), icon: LuCircleAlert, tone: deal.summary.overdueCount > 0 ? "danger" : "default" },
        ]}
      />

      {/* Real route-based tab navigation */}
      <nav aria-label="Sponsor deal sections" className="flex flex-wrap items-center gap-1 border-b border-charcoal-200">
        {TABS.map((t) => {
          const active = activeTab === t.key;
          const Icon = t.icon;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition ${
                active
                  ? "border-brand-red text-brand-red-dark"
                  : "border-transparent text-charcoal-600 hover:border-charcoal-300 hover:text-charcoal-900"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              <span>{t.label}</span>
              {t.count ? (
                <span className="rounded-full bg-brand-red px-1.5 text-[11px] font-bold leading-5 text-white tabular-nums">{t.count}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {activeTab === "application" ? (
        <SectionCard title="Application" description={`Submitted ${when(s.submittedAt)}.`}>
          <div className="space-y-3 text-sm">
            {s.proposalDeliverables ? (
              <p className="whitespace-pre-wrap rounded-lg bg-surface-soft p-3 text-charcoal-800">
                <span className="font-semibold">Proposal: </span>
                {s.proposalDeliverables}
              </p>
            ) : null}
            {s.decisionNote ? <p className="text-charcoal-700">Last decision note: {s.decisionNote}</p> : null}
            {s.status !== "approved" ? (
              <div className="space-y-2">
                <Field label="Note to the sponsor (reason, or what to discuss)" htmlFor="app-note">
                  <Textarea id="app-note" rows={2} maxLength={500} value={appNote} onChange={(e) => setAppNote(e.target.value)} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" icon={LuCheck} loading={busy === "app-approve"} disabled={!!busy} onClick={() => decideApplication("approve")}>
                    Approve
                  </Button>
                  {s.status !== "discussion" ? (
                    <Button type="button" size="sm" variant="secondary" icon={LuMessageSquare} loading={busy === "app-discuss"} disabled={!!busy} onClick={() => decideApplication("discuss")}>
                      In discussion
                    </Button>
                  ) : null}
                  {s.status !== "rejected" ? (
                    <Button type="button" size="sm" variant="secondary" icon={LuX} loading={busy === "app-reject"} disabled={!!busy} onClick={() => decideApplication("reject")}>
                      Reject
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-charcoal-600">Application is approved. Use the tabs above to message the sponsor, send terms, request payments, or track deliverables.</p>
            )}
          </div>
        </SectionCard>
      ) : null}

      {activeTab === "messages" ? (
        <SectionCard title="Messages" description="The full conversation and every decision, in order. Staff-only notes are highlighted and never shown to the sponsor.">
          <DealMessages messages={deal.messages} viewer="staff" sponsorId={s.id} />
        </SectionCard>
      ) : null}

      {activeTab === "terms" ? (
        <SectionCard title="Terms" description="Send the sponsorship tier, total fee, deliverables, and payment schedule. Each send creates a new immutable version.">
          <div className="space-y-6">
            {s.status === "approved" || s.status === "discussion" ? (
              <div className="space-y-4 rounded-xl border border-charcoal-200 bg-surface-soft p-4 sm:p-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Quick tier presets</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {TIER_PRESETS.map((preset) => (
                      <button
                        key={preset.tier}
                        type="button"
                        onClick={() => setTerms({ tier: preset.tier, amount: preset.amount, inclusions: preset.inclusions, paymentTerms: preset.paymentTerms })}
                        className="rounded-full border border-charcoal-300 bg-white px-3 py-1 text-xs font-semibold text-charcoal-700 transition hover:border-brand-red hover:text-brand-red-dark"
                      >
                        {preset.tier} ({inr(Number(preset.amount))})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Tier" htmlFor="t-tier" required>
                    <TextInput id="t-tier" maxLength={64} value={terms.tier} onChange={(e) => setTerms({ ...terms, tier: e.target.value })} />
                  </Field>
                  <Field label="Total amount (₹)" htmlFor="t-amount" required>
                    <TextInput id="t-amount" inputMode="numeric" value={terms.amount} onChange={(e) => setTerms({ ...terms, amount: e.target.value.replace(/\D/g, "") })} />
                  </Field>
                </div>
                <Field label="What is included (one deliverable per line — auto-added to Checklist once accepted)" htmlFor="t-inc" required>
                  <Textarea id="t-inc" rows={5} maxLength={5000} value={terms.inclusions} onChange={(e) => setTerms({ ...terms, inclusions: e.target.value })} />
                </Field>
                <Field label="Payment schedule (optional)" htmlFor="t-pay">
                  <TextInput id="t-pay" maxLength={500} placeholder="e.g. 50% on signing, 50% by 31 Jan 2027" value={terms.paymentTerms} onChange={(e) => setTerms({ ...terms, paymentTerms: e.target.value })} />
                </Field>
                <Button type="button" icon={LuSend} loading={busy === "terms"} disabled={!!busy} onClick={sendTerms}>
                  Send {latest ? `version ${latest.version + 1}` : "terms"}
                </Button>
              </div>
            ) : (
              <Notice tone="warning" title="Application not approved yet">
                Go to the <strong>Application</strong> tab and approve the sponsor (or mark them <strong>In discussion</strong>) before sending terms.
              </Notice>
            )}
            <TermsHistory terms={deal.terms} viewer="staff" />
          </div>
        </SectionCard>
      ) : null}

      {activeTab === "payments" ? (
        <SectionCard title="Payments" description="Release an amount for the sponsor to pay online. You can edit or cancel a request until it is paid.">
          <div className="space-y-5">
            {s.status === "approved" ? (
              <div className="space-y-3 rounded-xl border border-charcoal-200 bg-surface-soft p-4">
                {accepted && remaining > 0 ? (
                  <p className="text-xs font-medium text-emerald-800">
                    Auto-filled from accepted <strong>Terms v{accepted.version}</strong> ({accepted.tier}) — remaining balance <strong>{inr(remaining)}</strong>. Adjust the amount if requesting an instalment.
                  </p>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="For" htmlFor="r-title">
                    <TextInput id="r-title" maxLength={160} placeholder="e.g. Gold tier, first instalment" value={release.title} onChange={(e) => setRelease({ ...release, title: e.target.value })} />
                  </Field>
                  <Field label="Amount (₹)" htmlFor="r-amount" hint="Up to ₹2 crore per request">
                    <TextInput id="r-amount" inputMode="numeric" value={release.amount} onChange={(e) => setRelease({ ...release, amount: e.target.value.replace(/\D/g, "") })} />
                  </Field>
                  <Field label="Due date (optional)" htmlFor="r-due">
                    <TextInput id="r-due" type="date" value={release.due} onChange={(e) => setRelease({ ...release, due: e.target.value })} />
                  </Field>
                </div>
                <Field label="Note to the sponsor (optional)" htmlFor="r-note">
                  <TextInput id="r-note" maxLength={500} value={release.note} onChange={(e) => setRelease({ ...release, note: e.target.value })} />
                </Field>
                <Button type="button" icon={LuBanknote} loading={busy === "release"} disabled={!!busy} onClick={releasePayment}>
                  Request payment
                </Button>
              </div>
            ) : (
              <p className="text-sm text-charcoal-600">Payments can be requested once the sponsor is approved.</p>
            )}
            <PaymentRequests payments={deal.payments} viewer="staff" />
          </div>
        </SectionCard>
      ) : null}

      {activeTab === "checklist" ? (
        <SectionCard title="Deliverables checklist" description="What was promised, item by item. Mark items done with a proof link; the sponsor is notified.">
          <Checklist items={deal.deliverables} viewer="staff" sponsorId={s.id} />
        </SectionCard>
      ) : null}

      {activeTab === "items" ? (
        <SectionCard title="Offers & giveaways" description="Approve, discuss, or reject offers and giveaways submitted by the sponsor.">
          {items.length === 0 ? <p className="text-sm text-charcoal-500">No offers or giveaways submitted.</p> : null}
          <ul className="space-y-3">
            {items.map(({ kind, item, detail }) => {
              const st = ITEM_STATUS[item.status] ?? { label: item.status, tone: "warning" as const };
              return (
                <li key={item.id} className="rounded-xl border border-charcoal-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">{kind}</p>
                      <p className="font-semibold text-charcoal-900">{item.title}</p>
                      <p className="text-xs text-charcoal-500">{detail}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-charcoal-700">{item.description}</p>
                      {item.adminNote ? <p className="mt-1 text-sm text-charcoal-600">Last note: {item.adminNote}</p> : null}
                    </div>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label htmlFor={`note-${item.id}`} className="sr-only">
                      Note to the sponsor
                    </label>
                    <TextInput
                      id={`note-${item.id}`}
                      className="max-w-sm"
                      maxLength={500}
                      placeholder="Note to the sponsor (optional)"
                      value={itemNotes[item.id] ?? ""}
                      onChange={(e) => setItemNotes({ ...itemNotes, [item.id]: e.target.value })}
                    />
                    {item.status !== "APPROVED" ? (
                      <Button type="button" size="sm" icon={LuCheck} loading={busy === `${item.id}-approve`} disabled={!!busy} onClick={() => decideItem(kind, item, "approve")}>
                        Approve
                      </Button>
                    ) : null}
                    {item.status !== "IN_DISCUSSION" ? (
                      <Button type="button" size="sm" variant="secondary" icon={LuMessageSquare} loading={busy === `${item.id}-discuss`} disabled={!!busy} onClick={() => decideItem(kind, item, "discuss")}>
                        Discuss
                      </Button>
                    ) : null}
                    {item.status !== "REJECTED" ? (
                      <Button type="button" size="sm" variant="secondary" icon={LuX} loading={busy === `${item.id}-reject`} disabled={!!busy} onClick={() => decideItem(kind, item, "reject")}>
                        Reject
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </SectionCard>
      ) : null}
    </div>
  );
}
