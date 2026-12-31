"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuCheck, LuCreditCard, LuSearch, LuUsers } from "react-icons/lu";
import { confirmGroupPayment, startGroupPayment } from "@/app/actions/payments";
import type { ApiManagedRunner } from "@/lib/api";
import type { RaceCategoryView } from "@/lib/raceCategory";
import { buildCheckoutOptions } from "@/lib/payments";
import { loadRazorpayCheckout } from "@/lib/razorpayCheckout";
import { Badge, Button, ChoiceChip, EmptyState, Notice, TextInput } from "@/components/ui";

const fmtInr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

function statusOf(r: ApiManagedRunner): "NOT_ENTERED" | "PAYMENT_PENDING" | "PAID" {
  if (r.entryStatus) return r.entryStatus;
  if (r.paymentStatus === "CONFIRMED") return "PAID";
  if (!r.distance && !r.registrationNumber) return "NOT_ENTERED";
  return "PAYMENT_PENDING";
}

/**
 * Shared bulk race registration & payment component for Team, School, and Corporate portals.
 * - Draft runners ("Not entered yet", created with no race category) let the organiser pick a race category
 *   here and pay once via Razorpay to create confirmed registrations + issue numeric bibs.
 * - Legacy unpaid runners ("Payment pending") can also be paid in bulk right here.
 */
export function GroupRacePayments({
  runners,
  categories,
  orgLabel,
}: {
  runners: ApiManagedRunner[];
  categories: RaceCategoryView[];
  orgLabel: string;
}) {
  const router = useRouter();
  const openCategories = useMemo(() => categories.filter((c) => c.bookable), [categories]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(openCategories[0]?.id ?? "");
  const [raceFilter, setRaceFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<"NOT_ENTERED" | "PAYMENT_PENDING" | "PAID" | "ALL">(() => {
    const hasDraft = runners.some((r) => statusOf(r) === "NOT_ENTERED");
    if (hasDraft) return "NOT_ENTERED";
    return runners.some((r) => statusOf(r) === "PAYMENT_PENDING") ? "PAYMENT_PENDING" : "ALL";
  });
  const [query, setQuery] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "error"; title: string; text: string } | null>(null);
  const busy = useRef(false);

  const selectedCategory = useMemo(
    () => openCategories.find((c) => c.id === selectedCategoryId) ?? null,
    [openCategories, selectedCategoryId],
  );

  const counts = useMemo(() => {
    let notEntered = 0;
    let pending = 0;
    let paid = 0;
    for (const r of runners) {
      const s = statusOf(r);
      if (s === "NOT_ENTERED") notEntered += 1;
      else if (s === "PAYMENT_PENDING") pending += 1;
      else paid += 1;
    }
    return { notEntered, pending, paid, all: runners.length };
  }, [runners]);

  const distances = useMemo(() => Array.from(new Set(runners.map((r) => r.distance).filter(Boolean))).sort(), [runners]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runners
      .filter((r) => (raceFilter === "ALL" ? true : r.distance === raceFilter))
      .filter((r) => (statusFilter === "ALL" ? true : statusOf(r) === statusFilter))
      .filter((r) =>
        !q ? true : `${r.fullName} ${r.email} ${r.registrationNumber} ${r.distance}`.toLowerCase().includes(q),
      );
  }, [runners, raceFilter, statusFilter, query]);

  const selectableShown = useMemo(() => filtered.filter((r) => statusOf(r) !== "PAID"), [filtered]);
  const selectedRunners = useMemo(
    () => runners.filter((r) => statusOf(r) !== "PAID" && selectedUserIds.includes(r.userId)),
    [runners, selectedUserIds],
  );
  const selectedDrafts = useMemo(() => selectedRunners.filter((r) => statusOf(r) === "NOT_ENTERED"), [selectedRunners]);
  const selectedPending = useMemo(() => selectedRunners.filter((r) => statusOf(r) === "PAYMENT_PENDING"), [selectedRunners]);

  const totalInr = useMemo(() => {
    const draftTotal = selectedDrafts.length * (selectedCategory?.fee ?? 0);
    const pendingTotal = selectedPending.reduce((s, r) => s + (r.netAmount || 0), 0);
    return draftTotal + pendingTotal;
  }, [selectedDrafts, selectedPending, selectedCategory]);

  const allShownSelected =
    selectableShown.length > 0 && selectableShown.every((r) => selectedUserIds.includes(r.userId));

  const toggleOne = (userId: string) => {
    setSelectedUserIds((prev) => (prev.includes(userId) ? prev.filter((x) => x !== userId) : [...prev, userId]));
  };

  const toggleAllShown = () => {
    if (allShownSelected) {
      const drop = new Set(selectableShown.map((r) => r.userId));
      setSelectedUserIds((prev) => prev.filter((x) => !drop.has(x)));
    } else {
      const add = selectableShown.map((r) => r.userId);
      setSelectedUserIds((prev) => Array.from(new Set([...prev, ...add])));
    }
  };

  const reset = () => {
    busy.current = false;
    setPaying(false);
  };

  const canPay =
    selectedRunners.length > 0 && (selectedDrafts.length === 0 || Boolean(selectedCategory)) && totalInr >= 1;

  const paySelected = async () => {
    if (busy.current || !canPay) return;
    busy.current = true;
    setPaying(true);
    setNotice(null);

    try {
      const started = await startGroupPayment({
        registrationIds: selectedPending.map((r) => r.id),
        draftUserIds: selectedDrafts.map((r) => r.userId),
        raceCategoryId: selectedDrafts.length > 0 ? selectedCategory?.id : undefined,
      });
      if (!started.ok) {
        setNotice({ tone: "error", title: "Could not start payment", text: started.error });
        reset();
        return;
      }
      if (!(await loadRazorpayCheckout()) || !window.Razorpay) {
        setNotice({ tone: "error", title: "Checkout unavailable", text: "Check your connection or ad blocker and try again." });
        reset();
        return;
      }
      const { order } = started;
      const rzp = new window.Razorpay(
        buildCheckoutOptions(
          { ...order, description: `${orgLabel} — ${order.runnerCount} runner(s)` },
          {
            onSuccess: async (response) => {
              const confirmed = await confirmGroupPayment(response);
              reset();
              if (!confirmed.ok) {
                setNotice({
                  tone: "error",
                  title: "Confirmation delayed",
                  text: `${confirmed.error} If money was deducted, payment will confirm automatically.`,
                });
                return;
              }
              setSelectedUserIds([]);
              if (confirmed.status === "REFUND_DUE") {
                setNotice({
                  tone: "error",
                  title: "Payment received — refund due",
                  text: confirmed.reason
                    ? `Entries could not be completed: ${confirmed.reason} Our team has been alerted for a full refund.`
                    : "Entries could not be completed after payment. Our team has been alerted for a full refund.",
                });
              } else {
                setNotice({
                  tone: "success",
                  title: "Payment successful — bibs issued!",
                  text: `Confirmed ${confirmed.confirmedCount} runner(s) and assigned ${confirmed.bibsAssigned} bib number(s).`,
                });
              }
              router.refresh();
            },
            onDismiss: reset,
          },
        ),
      );
      rzp.on("payment.failed", (evt) => {
        reset();
        setNotice({ tone: "error", title: "Payment failed", text: evt.error?.description ?? "Please try again." });
      });
      rzp.open();
    } catch {
      reset();
      setNotice({ tone: "error", title: "Error", text: "Could not open Razorpay Checkout. Please try again." });
    }
  };

  if (runners.length === 0) {
    return (
      <EmptyState
        icon={LuUsers}
        title="No roster runners yet"
        description={`Add runners to your ${orgLabel.toLowerCase()} roster first, then assign race categories and pay for them here.`}
      />
    );
  }

  return (
    <div className="space-y-5">
      {notice ? (
        <Notice tone={notice.tone} title={notice.title}>
          {notice.text}
        </Notice>
      ) : null}

      {/* Summary checkout bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-charcoal-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-charcoal-500">Bulk race registration &amp; checkout</p>
          <p className="text-lg font-extrabold text-charcoal-900 tabular-nums">
            {selectedRunners.length > 0 ? (
              <>
                {fmtInr(totalInr)}{" "}
                <span className="text-sm font-medium text-charcoal-600">
                  for {selectedRunners.length} selected runner{selectedRunners.length === 1 ? "" : "s"}
                </span>
              </>
            ) : (
              "Select runners below"
            )}
          </p>
          <p className="text-xs text-charcoal-500">
            Race entries, registration numbers, bibs, and QR passes are issued immediately after payment is confirmed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedDrafts.length > 0 || statusFilter === "NOT_ENTERED" ? (
            <div className="flex flex-col gap-1">
              <label htmlFor="grp-race-cat" className="text-[11px] font-semibold uppercase tracking-wide text-charcoal-500">
                Race category for new entries
              </label>
              <select
                id="grp-race-cat"
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="rounded-lg border border-charcoal-300 bg-white px-3 py-2 text-sm font-semibold text-charcoal-900"
              >
                {openCategories.length === 0 ? <option value="">No open race categories</option> : null}
                {openCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.distance} — {c.title} ({fmtInr(c.fee)}/runner)
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <Button
            type="button"
            variant="primary"
            icon={LuCreditCard}
            loading={paying}
            disabled={paying || !canPay}
            onClick={paySelected}
          >
            {paying ? "Opening..." : selectedRunners.length > 0 && canPay ? `Pay ${fmtInr(totalInr)} & Issue Bibs` : "Pay & Issue Bibs"}
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ChoiceChip selected={statusFilter === "NOT_ENTERED"} onClick={() => setStatusFilter("NOT_ENTERED")}>
            Not entered yet ({counts.notEntered})
          </ChoiceChip>
          {counts.pending > 0 ? (
            <ChoiceChip selected={statusFilter === "PAYMENT_PENDING"} onClick={() => setStatusFilter("PAYMENT_PENDING")}>
              Payment pending ({counts.pending})
            </ChoiceChip>
          ) : null}
          <ChoiceChip selected={statusFilter === "PAID"} onClick={() => setStatusFilter("PAID")}>
            Paid &amp; Bibs Issued ({counts.paid})
          </ChoiceChip>
          <ChoiceChip selected={statusFilter === "ALL"} onClick={() => setStatusFilter("ALL")}>
            All ({counts.all})
          </ChoiceChip>
          {distances.length > 1 ? (
            <select
              value={raceFilter}
              onChange={(e) => setRaceFilter(e.target.value)}
              className="rounded-lg border border-charcoal-300 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-800"
              aria-label="Filter by race category"
            >
              <option value="ALL">All categories</option>
              {distances.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <div className="relative w-full sm:w-64">
          <LuSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400" aria-hidden />
          <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search runner or reg..." className="pl-9" />
        </div>
      </div>

      {/* Roster table */}
      <div className="overflow-x-auto rounded-2xl border border-charcoal-200 bg-white">
        <table className="min-w-full divide-y divide-charcoal-200 text-sm">
          <thead className="bg-surface-soft text-left text-xs font-semibold uppercase tracking-wide text-charcoal-600">
            <tr>
              <th className="w-10 px-4 py-3">
                {selectableShown.length > 0 ? (
                  <input
                    type="checkbox"
                    checked={allShownSelected}
                    onChange={toggleAllShown}
                    aria-label="Select all selectable runners shown"
                    className="h-4 w-4 cursor-pointer rounded border border-charcoal-300 accent-brand-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                  />
                ) : null}
              </th>
              <th className="px-4 py-3">Runner</th>
              <th className="px-4 py-3">Race Category</th>
              <th className="px-4 py-3">Status / Bib</th>
              <th className="px-4 py-3 text-right">Fee</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-charcoal-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-sm text-charcoal-500">
                  No runners match this filter.
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const st = statusOf(r);
                const paid = st === "PAID";
                const checked = selectedUserIds.includes(r.userId);
                const feeDisplay = st === "NOT_ENTERED" ? (selectedCategory?.fee ?? 0) : (r.netAmount || 0);
                return (
                  <tr key={r.userId} className={checked ? "bg-brand-red-light/20" : undefined}>
                    <td className="px-4 py-3">
                      {!paid ? (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(r.userId)}
                          aria-label={`Select ${r.fullName}`}
                          className="h-4 w-4 cursor-pointer rounded border border-charcoal-300 accent-brand-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                        />
                      ) : (
                        <LuCheck className="h-4 w-4 text-emerald-600" aria-hidden />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-charcoal-900">{r.fullName}</p>
                      <p className="text-xs text-charcoal-500">
                        {r.registrationNumber ? `${r.registrationNumber} · ` : ""}
                        {r.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-medium text-charcoal-800">
                      {st === "NOT_ENTERED" ? (
                        <span className="text-charcoal-500">
                          {selectedCategory && checked ? `${selectedCategory.distance} (selected)` : "Not selected yet"}
                        </span>
                      ) : (
                        r.distance
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {st === "PAID" ? (
                        <Badge tone="success">{r.bibNumber ? `Paid · Bib ${r.bibNumber}` : "Paid"}</Badge>
                      ) : st === "PAYMENT_PENDING" ? (
                        <Badge tone="warning">Payment pending</Badge>
                      ) : (
                        <Badge tone="neutral">Not entered yet</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-charcoal-900">
                      {feeDisplay > 0 ? fmtInr(feeDisplay) : "—"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
