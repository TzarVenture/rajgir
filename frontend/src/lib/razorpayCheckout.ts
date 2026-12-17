"use client";

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/**
 * Loads Razorpay's Checkout script once (shared with the runner and vendor payment buttons, which add the same tag).
 * Resolves false if it cannot be loaded (offline, blocked by an ad blocker).
 */
export function loadRazorpayCheckout(): Promise<boolean> {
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
