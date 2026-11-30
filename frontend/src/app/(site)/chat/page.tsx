import type { Metadata } from "next";
import { LuHash, LuSend } from "react-icons/lu";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Badge, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Chat | Rajgir Marathon",
  description: "Talk to fellow runners, volunteers and the organisers.",
};

/** SAMPLE data: replace with the real chat service when it exists. */
const CHANNELS = [
  { id: "general", name: "general", blurb: "Everyone", unread: 3 },
  { id: "full-marathon", name: "42k-runners", blurb: "Full marathon", unread: 0 },
  { id: "half-marathon", name: "21k-runners", blurb: "Half marathon", unread: 1 },
  { id: "travel", name: "travel-and-stay", blurb: "Trains, hotels, lifts", unread: 0 },
  { id: "volunteers", name: "volunteers", blurb: "Crew only", unread: 0 },
];

const MESSAGES = [
  { who: "Organising team", time: "09:12", text: "Welcome to the Rajgir Marathon community. Be kind, be curious, and ask anything about race week here.", staff: true },
  { who: "Aarav", time: "09:40", text: "Anyone travelling from Patna by train? Looking to share a cab to Rajgir on the 19th." },
  { who: "Meera", time: "09:44", text: "Yes! I land at Patna Junction at 2 pm. Happy to share." },
  { who: "Organising team", time: "10:05", text: "Reminder: the expo opens on the 19th at 10 am. Carry your ID and your bib pass.", staff: true },
];

/** Chat: signed-in members only. Sample conversation for now; sending is switched off until the chat service is built. */
export default async function ChatPage() {
  await requireUser("/chat");

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-manrope text-charcoal-900">
      <SiteHeader />
      <main className="flex-1 bg-surface-soft">
        <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-8 sm:px-6 lg:px-8">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <h1 className="font-barlow text-[32px] font-bold uppercase leading-none tracking-tight text-charcoal-900 sm:text-[40px]">Chat</h1>
            <Badge tone="warning">Preview</Badge>
          </div>
          <Notice tone="info" className="mb-5">
            This is a preview with sample messages. Live chat with runners, volunteers and the organisers is coming soon.
          </Notice>

          <div className="grid overflow-hidden rounded-feature border border-[#EFE6D2] bg-white md:grid-cols-[260px_1fr]">
            <aside aria-label="Channels" className="border-b border-[#EFE6D2] bg-[#FBF8F1] md:border-b-0 md:border-r">
              <p className="px-4 pb-2 pt-4 text-[11px] font-bold uppercase tracking-wider text-charcoal-400">Channels</p>
              <ul className="flex gap-1 overflow-x-auto px-2 pb-3 md:block md:overflow-visible">
                {CHANNELS.map((c, i) => (
                  <li key={c.id} className="shrink-0">
                    <button
                      type="button"
                      aria-current={i === 0 ? "true" : undefined}
                      className={`flex w-full items-center gap-2 rounded-btn px-3 py-2 text-left text-sm ${i === 0 ? "bg-[#FBF3E0] font-bold text-[#7A4F05]" : "text-charcoal-700 hover:bg-white"}`}
                    >
                      <LuHash className="h-4 w-4 shrink-0 text-[#B7791F]" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      {c.unread ? <span className="rounded-full bg-[#E31B23] px-1.5 text-[10px] font-bold text-white">{c.unread}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </aside>

            <section aria-label="Conversation" className="flex min-h-[420px] flex-col">
              <div className="border-b border-[#EFE6D2] px-5 py-3">
                <p className="font-bold text-charcoal-900"># general</p>
                <p className="text-xs text-charcoal-500">Everyone</p>
              </div>
              <ul className="flex-1 space-y-4 overflow-y-auto p-5">
                {MESSAGES.map((m) => (
                  <li key={m.time} className="flex gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${m.staff ? "bg-[#C78A12]" : "bg-charcoal-500"}`}>{m.who[0]}</span>
                    <div>
                      <p className="text-sm">
                        <span className="font-bold text-charcoal-900">{m.who}</span> <span className="text-xs text-charcoal-400">{m.time}</span>
                      </p>
                      <p className="text-sm text-charcoal-700">{m.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <form className="flex items-center gap-2 border-t border-[#EFE6D2] p-3" aria-label="Send a message">
                <input
                  disabled
                  aria-label="Message"
                  placeholder="Messaging opens soon"
                  className="h-11 min-w-0 flex-1 rounded-full border border-[#E3D5B4] bg-[#FDFBF6] px-4 text-sm text-charcoal-700 outline-none placeholder:text-charcoal-400 disabled:cursor-not-allowed"
                />
                <button type="button" disabled aria-label="Send" className="flex h-11 w-11 items-center justify-center rounded-full bg-charcoal-200 text-charcoal-500">
                  <LuSend className="h-5 w-5" aria-hidden />
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
