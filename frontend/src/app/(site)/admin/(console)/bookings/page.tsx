import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminBookingsView } from "@/components/admin/AdminBookingsView";
import { api } from "@/lib/api";
import { authContext, requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Bookings | Admin | Rajgir Marathon",
};

export default async function AdminBookingsPage() {
  await requireUser("/admin/bookings");
  const ctx = await authContext();
  if (!ctx) redirect("/login");
  const res = await api.tourism.adminBookings(ctx);

  return (
    <AdminBookingsView
      bookings={res.success ? (res.data ?? []) : null}
      error={res.success ? null : (res.error ?? "Could not load tourism bookings.")}
    />
  );
}
