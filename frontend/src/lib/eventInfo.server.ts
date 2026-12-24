import { api } from "@/lib/api";
import { mergeEventInfo, type EventInfo } from "@/lib/event";

/**
 * Event name and expo details as staff set them in the admin console (GET /content/event), cached briefly and
 * refreshed when a setting is saved. Anything missing, or an API that cannot be reached, keeps the built-in value.
 */
export async function loadEventInfo(): Promise<EventInfo> {
  const res = await api.content.event().catch(() => null);
  return mergeEventInfo(res?.success ? res.data : null);
}
