import type { Metadata } from "next";
import { redirect } from "next/navigation";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { PayNow } from "@/components/payments/PayNow";
import { Card, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";
import { EVENT, formatDate, formatINR } from "@/lib/event";
import { isPaid } from "@/lib/payments";

export const metadata: Metadata = {
  title: "Complete your payment | Rajgir Marathon 2027",
  description: "Pay for your Rajgir Marathon registration securely.",
};

/**
 * Step after the registration form: the registration exists but stays pending until Razorpay confirms the payment.
 * Checkout opens by itself once and the Pay button stays here for retries; the dashboard links back here too.
 */
export default async function PayRunnerRegistrationPage({
  searchParams,
}: {
  searchParams?: Promise<{ reg?: string }>;
}) {
  const user = await requireUser("/register/runner/pay");
  if (user.role !== "RUNNER") redirect(user.role ? "/dashboard" : "/register/runner");

  const resolvedSearch = searchParams ? await searchParams : undefined;
  const reg = resolvedSearch?.reg;
  const ctx = await authContext();
  const res = ctx ? await api.runners.me(ctx, reg) : null;
  if (!res?.success || !res.data) redirect("/register/runner");
  const r = res.data;

  if (isPaid(r.paymentStatus)) redirect(`/register/runner/success?reg_no=${encodeURIComponent(r.registrationNumber)}`);

  const addons = Array.isArray(r.selectedAddons) ? r.selectedAddons : [];
  const discount = r.discountAmount ?? 0;

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft px-4 py-10 sm:px-6">
        <div className="mx-auto w-full max-w-xl">
          <div className="mb-6 text-center">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-charcoal-900 sm:text-[34px]">Complete your payment</h1>
            <p className="mt-2 text-sm text-charcoal-600">
              Registration <span className="font-semibold text-charcoal-800">{r.registrationNumber}</span> is saved. Your place is confirmed once the payment goes through.
            </p>
          </div>

          <Card className="mb-5">
            <h2 className="text-[15px] font-semibold text-charcoal-900">Order summary</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-charcoal-700">
                  {r.distance} {r.raceTitle}
                </dt>
                <dd className="font-semibold text-charcoal-900">{formatINR(r.baseFee)}</dd>
              </div>
              {addons.map((a) => (
                <div key={a.id} className="flex justify-between gap-4">
                  <dt className="text-charcoal-700">{a.title}</dt>
                  <dd className="font-semibold text-charcoal-900">{formatINR(a.price)}</dd>
                </div>
              ))}
              {discount > 0 ? (
                <div className="flex justify-between gap-4 text-emerald-700">
                  <dt>Coupon {r.couponCode ?? ""}</dt>
                  <dd className="font-semibold">-{formatINR(discount)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4 border-t border-charcoal-200 pt-3 text-base">
                <dt className="font-bold text-charcoal-900">Total to pay</dt>
                <dd className="text-2xl font-semibold text-charcoal-900">{formatINR(r.netAmount)}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-charcoal-500">Inclusive of GST. Race on {formatDate(EVENT.raceDate)}, {EVENT.city}.</p>
          </Card>

          <PayNow amountLabel={formatINR(r.netAmount)} registrationNumber={r.registrationNumber} autoOpen />

          <Notice tone="info" className="mt-5">
            Payment window closed or payment failed? Use the button above to try again. If money was deducted, your place is confirmed automatically.
          </Notice>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
