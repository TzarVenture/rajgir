"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuBan, LuEllipsis, LuMessageCircle } from "react-icons/lu";
import type { ActionResult } from "@/app/actions/dashboard";
import { acceptRequestAction, blockRunnerAction, connectAction, declineRequestAction, disconnectAction } from "@/app/actions/connections";
import ConfirmDialog from "@/components/chat/ConfirmDialog";
import { primary, secondary } from "@/components/community/ui";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiConnection, ApiRunnerCard } from "@/lib/api";
import { chatApi } from "@/lib/chat/client";
import type { ConnectTab } from "@/lib/connect/tabs";

interface Props {
  person: ApiRunnerCard;
  /** The list this card is in; null in search results. */
  tab: ConnectTab | null;
  onChanged: (id: string, connection: ApiConnection, text: string, gone?: "list" | "everywhere") => void;
  onError: (text: string) => void;
}

type Ask = "disconnect" | "block";

/** One runner. The button always shows where things stand between us. */
export default function RunnerCard({ person, tab, onChanged, onError }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const cancelAsk = useCallback(() => setAsk(null), []);
  const { id, name, connection } = person;

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menu]);

  async function act(call: (id: string) => Promise<ActionResult<ApiConnection>>, text: string, gone?: "list" | "everywhere") {
    setAsk(null);
    setBusy(true);
    const res = await call(id).catch(() => null);
    setBusy(false);
    if (!res?.success || !res.data) return onError(res?.error ?? "That did not work. Please try again.");
    onChanged(id, res.data, text, gone);
  }

  async function connect() {
    setBusy(true);
    const res = await connectAction(id).catch(() => null);
    setBusy(false);
    if (!res?.success || !res.data) return onError(res?.error ?? "That did not work. Please try again.");
    onChanged(id, res.data, res.data.connection === "CONNECTED" ? `You are now connected with ${name}.` : `Request sent to ${name}.`);
  }

  async function message() {
    setBusy(true);
    try {
      const { channelId } = await chatApi.direct(id);
      router.push(`/chat?c=${channelId}`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "The chat could not be opened.");
      setBusy(false);
    }
  }

  const small = "!h-10 !px-3 !text-[13px]";
  const item = "flex min-h-11 w-full cursor-pointer items-center gap-2.5 px-3 text-left text-[14px] text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]";
  const asking = connection === "INCOMING";
  const about = asking ? "Wants to connect with you" : null;
  const shared = person.sharedCommunities;

  const confirm: Record<Ask, { title: string; message: string; label: string; run: () => void }> = {
    disconnect: {
      title: `Disconnect from ${name}?`,
      message: "You will no longer see each other's statuses. To connect again one of you needs to send a new request. They are not told.",
      label: "Disconnect",
      run: () => void act(disconnectAction, `You are no longer connected with ${name}.`, tab === "connections" ? "list" : undefined),
    },
    block: {
      title: `Block ${name}?`,
      message: "You will not see each other here, in status or in search, and you cannot message each other. They are not told.",
      label: "Block",
      run: () => void act(blockRunnerAction, `${name} is blocked.`, "everywhere"),
    },
  };

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <Avatar name={name} src={person.avatarUrl} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold leading-5 text-[var(--rd-ink)]">{name}</p>
        {about ? <p className="text-[13px] leading-5 text-[var(--rd-text)]">{about}</p> : null}
        {shared.length ? (
          <p className="truncate text-[12px] leading-5 text-[var(--rd-mute)]">
            {shared[0]}
            {shared.length > 1 ? ` and ${shared.length - 1} more` : ""}
          </p>
        ) : null}
      </div>

      <div className={`flex items-center gap-1.5 ${asking ? "order-last w-full sm:order-none sm:w-auto" : ""}`}>
        {asking ? (
          <>
            <button type="button" className={`${primary} ${small} flex-1`} disabled={busy} onClick={() => void act(acceptRequestAction, `You are now connected with ${name}.`)}>
              Accept
            </button>
            <button type="button" className={`${secondary} ${small} flex-1`} disabled={busy} onClick={() => void act(declineRequestAction, "Request declined.", tab === "requests" ? "list" : undefined)}>
              Decline
            </button>
          </>
        ) : null}
        {connection === "REQUESTED" ? (
          <button type="button" className={`${secondary} ${small}`} disabled={busy} onClick={() => void act(disconnectAction, "Request cancelled.", tab === "requests" ? "list" : undefined)} aria-label={`Cancel your request to ${name}`}>
            Cancel request
          </button>
        ) : connection === "CONNECTED" ? (
          <button type="button" className={`${secondary} ${small}`} disabled={busy} onClick={() => setAsk("disconnect")} aria-label={`Connected with ${name}. Disconnect`}>
            Disconnect
          </button>
        ) : connection === "NONE" ? (
          <button type="button" className={`${primary} ${small}`} disabled={busy} onClick={() => void connect()} aria-label={`Connect with ${name}`}>
            Connect
          </button>
        ) : null}
      </div>

      <div ref={menuRef} className="relative -mr-2">
        <button type="button" onClick={() => setMenu((o) => !o)} aria-expanded={menu} aria-label={`More for ${name}`} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-[var(--rd-mute)] hover:bg-[var(--rd-soft)]">
          <LuEllipsis className="h-5 w-5" aria-hidden />
        </button>
        {menu ? (
          <div className="absolute right-0 top-11 z-20 w-48 overflow-hidden rounded-lg border border-[var(--rd-line)] bg-white py-1 shadow-lg" onClick={() => setMenu(false)}>
            <button type="button" className={item} disabled={busy} onClick={() => void message()}>
              <LuMessageCircle className="h-4 w-4" aria-hidden /> Message
            </button>
            <button type="button" className={`${item} !text-[#B4141A]`} onClick={() => setAsk("block")}>
              <LuBan className="h-4 w-4" aria-hidden /> Block
            </button>
          </div>
        ) : null}
      </div>

      {ask ? <ConfirmDialog title={confirm[ask].title} message={confirm[ask].message} confirmLabel={confirm[ask].label} danger={ask === "block"} onConfirm={confirm[ask].run} onCancel={cancelAsk} /> : null}
    </li>
  );
}
