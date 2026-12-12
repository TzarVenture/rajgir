import type { Metadata } from "next";
import SiteHeader from "@/components/layout/SiteHeader";
import ChatApp from "@/components/chat/ChatApp";
import { requireUser } from "@/lib/auth/session";
import { isStaffRole } from "@/lib/navigation/memberNav";

export const metadata: Metadata = {
  title: "Messages | Rajgir Marathon",
  description: "Message runners, volunteers, partners and organisers one to one.",
};

/** Chat: signed-in members only. One-to-one text messages; people are found by name. Fills the screen below the header, no footer. */
export default async function ChatPage() {
  const user = await requireUser("/chat");

  return (
    <div className="rd flex h-dvh w-full flex-col bg-white text-[var(--rd-ink)]">
      <SiteHeader />
      <main className="min-h-0 flex-1 bg-[var(--rd-soft)] p-0 sm:p-4">
        <ChatApp me={{ id: user.id, name: user.name, staff: isStaffRole(user.role), avatarUrl: user.avatarUrl ?? null }} />
      </main>
    </div>
  );
}
