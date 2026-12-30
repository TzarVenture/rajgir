import { redirect } from "next/navigation";

/** Hidden until it works with real data. Referral links replace the promo code. */
export default function HiddenPage() {
  redirect("/dashboard/influencer/referrals");
}
