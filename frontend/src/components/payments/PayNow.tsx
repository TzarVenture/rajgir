"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LuCreditCard, LuRefreshCw } from "react-icons/lu";
import { confirmRunnerPayment, startRunnerPayment } from "@/app/actions/payments";
import { Button, Notice } from "@/components/ui";
import { buildCheckoutOptions, type CheckoutOptions } from "@/lib/payments";

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", callback: (response: { error?: { description?: string } }) => void): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: CheckoutOptions) => RazorpayInstance;
  }
}

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/** Loads Razorpay's Checkout script once. Resolves false if it cannot be loaded (offline, blocked). */
function loadCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-razorpay-checkout]");
    const script = existing ?? document.createElement("script");
    script.addEventListener("load", () => resolve(true), { once: true });
    script.addEventListener("error", () => resolve(false), { once: true });
    if (!existing) {
      script.src = CHECKOUT_SRC;
      script.async = true;
      script.dataset.razorpayCheckout = "true";
      document.body.appendChild(script);
    }
  });
}

type Phase = "idle" | "starting" | "open" | "verifying";

/**
 * The Pay button of the registration payment page. It asks the server for the order, opens Razorpay Checkout,
 * and sends the result back for verification. Nothing is trusted from the browser: the server checks the
 * signature and decides the amount. Closing the popup or a failed payment leaves the registration pending, so
 * the runner can simply try again.
 */
export function PayNow({
  amountLabel,
  autoOpen = false,
  registrationNumber,
}: {
  amountLabel: string;
  autoOpen?: boolean;
  registrationNumber?: string;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  /** The payment went through at Razorpay but we could not confirm it yet (webhook will confirm it). */
  const [unconfirmed, setUnconfirmed] = useState(false);
  const busy = useRef(false);

  const pay = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    setUnconfirmed(false);
    setPhase("starting");

    try {
      const started = await startRunnerPayment(registrationNumber);
      if (!started.ok) {
        if (started.alreadyPaid) {
          router.refresh();
          return;
        }
        setError(started.error);
        setPhase("idle");
        return;
      }
      if (!(await loadCheckoutScript()) || !window.Razorpay) {
        setError("The secure payment window could not be loaded. Check your connection and try again.");
        setPhase("idle");
        return;
      }

      const options = buildCheckoutOptions(started.order, {
        onSuccess: async (response) => {
          setPhase("verifying");
          const confirmed = await confirmRunnerPayment(response);
          if (confirmed.ok) {
            router.push(`/register/runner/success?reg_no=${encodeURIComponent(confirmed.registrationNumber)}`);
            return;
          }
          setUnconfirmed(true);
          setError(confirmed.error);
          setPhase("idle");
          busy.current = false;
        },
        onDismiss: () => {
          setError("The payment was not completed. You can try again whenever you are ready.");
          setPhase("idle");
          busy.current = false;
        },
      });
      const checkout = new window.Razorpay(options);
      checkout.on("payment.failed", (response) => {
        setError(response.error?.description ?? "The payment failed. Please try again or use another method.");
      });
      setPhase("open");
      checkout.open();
    } catch {
      setError("Something went wrong while starting the payment. Please try again.");
      setPhase("idle");
      busy.current = false;
    }
  }, [router, registrationNumber]);

  // Open Checkout once when the page loads (the button stays available for retries).
  const opened = useRef(false);
  useEffect(() => {
    if (autoOpen && !opened.current) {
      opened.current = true;
      void pay();
    }
  }, [autoOpen, pay]);

  // Release the double-click guard whenever we are back at idle.
  useEffect(() => {
    if (phase === "idle") busy.current = false;
  }, [phase]);

  const working = phase === "starting" || phase === "verifying";

  return (
    <div className="space-y-4">
      {error ? (
        <Notice tone={unconfirmed ? "warning" : "error"} title={unconfirmed ? "We could not confirm your payment yet" : "Payment not completed"}>
          {error}
          {unconfirmed ? " If money was deducted, your registration is confirmed automatically within a few minutes. Check the status below." : ""}
        </Notice>
      ) : null}

      {unconfirmed ? (
        <Button type="button" size="lg" variant="secondary" icon={LuRefreshCw} onClick={() => router.refresh()}>
          Check payment status
        </Button>
      ) : null}

      <Button type="button" size="lg" fullWidth icon={LuCreditCard} onClick={pay} disabled={working || phase === "open"} loading={working}>
        {phase === "verifying" ? "Confirming your payment" : phase === "starting" ? "Opening secure payment" : error ? `Try again: pay ${amountLabel}` : `Pay ${amountLabel}`}
      </Button>
      <p className="text-center text-xs text-charcoal-500">Payments are processed securely by Razorpay. We never see your card or UPI details.</p>
    </div>
  );
}
