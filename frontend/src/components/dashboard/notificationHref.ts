import type { ApiNotification } from "@/lib/api";
import { ROLE_KEY } from "@/lib/navigation";

/**
 * Resolves the target route for a notification, normalizing legacy or generic paths
 * (such as CHAT -> /chat and /dashboard/support -> role-specific support page).
 */
export function resolveNotificationHref(n: ApiNotification, role?: string | null): string | null {
  const cat = n.category.toUpperCase();
  const raw = n.href?.trim() || "";
  const roleKey = role ? ROLE_KEY[role] : undefined;

  if (cat === "CHAT" && (!raw || raw === "/dashboard")) return "/chat";
  if (raw === "/dashboard/support") return roleKey ? `/dashboard/${roleKey}/support` : "/dashboard";
  if (raw === "/dashboard/notifications") return null;
  if (raw === "/dashboard" && roleKey) return `/dashboard/${roleKey}`;
  return raw || null;
}
