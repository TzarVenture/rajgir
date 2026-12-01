import { LuTicket } from "react-icons/lu";
import { Badge, Notice } from "@/components/ui";
import { SectionCard } from "@/components/dashboard/DashboardParts";
import { api } from "@/lib/api";
import { authContext } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/event";
import { ticketStatus, topicLabel } from "@/lib/support";

/**
 * "My tickets": the signed-in person's own support tickets with their status and the reply from race operations.
 * Server component, so it always shows the current state when the page opens (and after a new ticket is sent).
 */
export async function MyTickets() {
  const ctx = await authContext();
  const res = ctx ? await api.support.listMine(ctx) : null;
  const tickets = res?.success && res.data ? res.data : null;

  return (
    <SectionCard
      title="My tickets"
      description="Everything you have sent to the helpdesk, and the reply once there is one."
      tag={<Badge tone="neutral">{tickets ? `${tickets.length} total` : "Helpdesk"}</Badge>}
    >
      {!tickets ? (
        <Notice tone="warning" title="We could not load your tickets right now">
          Please refresh the page in a moment. Tickets you already sent are safe.
        </Notice>
      ) : tickets.length === 0 ? (
        <p className="rounded-btn border border-dashed border-charcoal-300 bg-surface-soft p-4 text-center text-sm text-charcoal-600">
          You have not raised any tickets yet. Use the form above and it will appear here.
        </p>
      ) : (
        <ul className="divide-y divide-charcoal-200">
          {tickets.map((t) => {
            const status = ticketStatus(t.status);
            return (
              <li key={t.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-charcoal-800">
                    <LuTicket className="h-3.5 w-3.5" aria-hidden />
                    {t.ticketNumber}
                  </span>
                  <Badge tone={status.tone}>{status.label}</Badge>
                  {t.priority === "URGENT" ? <Badge tone="error">Urgent</Badge> : null}
                  <span className="text-xs text-charcoal-500">{topicLabel(t.category)}</span>
                </div>
                <p className="text-sm font-bold text-charcoal-900">{t.subject}</p>
                <p className="line-clamp-3 whitespace-pre-line break-words text-sm text-charcoal-700">{t.message}</p>
                <p className="text-xs text-charcoal-500">Sent {formatDateTime(t.createdAt)}</p>
                {t.resolutionNote ? (
                  <div className="rounded-btn border border-emerald-200 bg-emerald-50/70 p-3 text-sm text-charcoal-800">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Reply from race operations</p>
                    <p className="mt-1 whitespace-pre-line break-words">{t.resolutionNote}</p>
                  </div>
                ) : status.hint ? (
                  <p className="text-xs italic text-charcoal-500">{status.hint}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
