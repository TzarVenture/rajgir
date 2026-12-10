import Link from "next/link";
import { LuArrowLeft, LuBell } from "react-icons/lu";
import { fetchMyNotificationsAction } from "@/app/actions/notifications";
import { NotificationsCenter } from "@/components/dashboard/NotificationsCenter";
import { requireUser } from "@/lib/auth/session";

export const metadata = {
  title: "Notifications | Rajgir Marathon 2027",
};

export default async function DashboardNotificationsPage() {
  const user = await requireUser("/dashboard/notifications");
  const feed = await fetchMyNotificationsAction("ALL", 100);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="border-b border-charcoal-200 pb-5">
        <Link
          href="/dashboard"
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-600 transition-colors hover:text-brand-red"
        >
          <LuArrowLeft className="h-3.5 w-3.5" aria-hidden />
          <span>Back to Dashboard</span>
        </Link>
        <h1 className="flex items-center gap-2.5 font-barlow text-2xl font-bold text-charcoal-900 sm:text-3xl">
          <LuBell className="h-7 w-7 text-brand-red" aria-hidden />
          <span>Notifications</span>
        </h1>
        <p className="mt-1 text-xs text-charcoal-600 sm:text-sm">
          Stay updated on your race bookings, payments, chat messages, and approval decisions.
        </p>
      </div>

      <NotificationsCenter initialItems={feed.items} initialUnreadCount={feed.unreadCount} role={user.role} />
    </div>
  );
}
