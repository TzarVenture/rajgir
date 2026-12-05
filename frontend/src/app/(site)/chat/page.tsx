import type { Metadata } from "next";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import ChatApp from "@/components/chat/ChatApp";
import { requireUser } from "@/lib/auth/session";
import { isStaffRole } from "@/lib/navigation/memberNav";

export const metadata: Metadata = {
  title: "Chat | Rajgir Marathon",
  description: "Message runners, volunteers, partners and organisers one to one.",
};

/** Chat: signed-in members only. One-to-one text messages; people are found by name. */
export default async function ChatPage() {
  const user = await requireUser("/chat");

  return (
    <div className="rd flex min-h-screen w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="flex-1 bg-[var(--rd-soft)]">
        <div className="w-full px-3 pb-8 pt-5 sm:px-5">
          <h1 className="mb-1 text-[24px] font-semibold leading-8 tracking-[-0.02em] text-[var(--rd-ink)]">Messages</h1>
          <p className="mb-4 text-[14px] text-[var(--rd-text)]">Search for anyone on the platform by name and chat one to one.</p>
          <ChatApp me={{ id: user.id, name: user.name, staff: isStaffRole(user.role) }} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
