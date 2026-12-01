import Link from "next/link";
import { LuArrowLeft, LuLifeBuoy, LuMail, LuPhoneCall } from "react-icons/lu";
import { Badge } from "@/components/ui";
import { SectionCard } from "@/components/dashboard/DashboardParts";
import { SupportFaqAccordion } from "@/components/dashboard/support/SupportFaqAccordion";
import { SupportTicketForm } from "@/components/dashboard/support/SupportTicketForm";
import { MyTickets } from "@/components/dashboard/support/MyTickets";
import type { PortalSupportConfig } from "@/lib/portalSupportConfig";

export function PortalSupportView({
  config,
  contactName,
  contactEmail,
  contactPhone,
  organizationName,
}: {
  config: PortalSupportConfig;
  contactName: string;
  contactEmail: string;
  contactPhone?: string | null;
  organizationName: string;
}) {
  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="border-b border-charcoal-200 pb-5">
        <Link
          href={config.backHref}
          className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-600 transition-colors hover:text-brand-red"
        >
          <LuArrowLeft className="h-3.5 w-3.5" aria-hidden />
          <span>Back to Overview Hub</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <Badge tone="brand">{config.badge}</Badge>
          <Badge tone="neutral">{organizationName}</Badge>
        </div>
        <h1 className="font-barlow text-2xl sm:text-3xl font-bold text-charcoal-900 flex items-center gap-2.5">
          <LuLifeBuoy className="h-7 w-7 text-brand-red" aria-hidden />
          <span>{config.title}</span>
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-charcoal-600">{config.subtitle}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-card border border-charcoal-200 bg-white p-4 flex items-start gap-3">
          <LuMail className="h-5 w-5 shrink-0 text-brand-red mt-0.5" aria-hidden />
          <div>
            <p className="text-xs font-bold uppercase text-charcoal-500">Direct Desk Email</p>
            <p className="text-sm font-bold text-charcoal-900">{config.deskEmail}</p>
            <p className="text-xs text-charcoal-500">{config.slaNote}</p>
          </div>
        </div>
        <div className="rounded-card border border-charcoal-200 bg-white p-4 flex items-start gap-3">
          <LuPhoneCall className="h-5 w-5 shrink-0 text-brand-red mt-0.5" aria-hidden />
          <div>
            <p className="text-xs font-bold uppercase text-charcoal-500">Coordinator Helpline</p>
            <p className="text-sm font-bold text-charcoal-900">{config.deskPhone}</p>
            <p className="text-xs text-charcoal-500">Mon–Sat, 9:00 AM – 6:30 PM IST</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Submit a Helpdesk Ticket">
          <SupportTicketForm
            context={{
              athleteName: `${contactName} (${organizationName})`,
              email: contactEmail,
              phone: contactPhone ?? undefined,
              roleLabel: config.badge,
            }}
            topics={config.topics}
          />
        </SectionCard>

        <SectionCard title="Frequently Asked Questions">
          <SupportFaqAccordion faqs={config.faqs} categories={config.categories} />
        </SectionCard>
      </div>

      <MyTickets />
    </div>
  );
}
