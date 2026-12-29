"use client";

/* eslint-disable @next/next/no-img-element -- photos come from short-lived signed links, already sized for the web */

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuEye, LuFlag, LuLoaderCircle, LuPause, LuPlay, LuVolume2, LuVolumeX, LuX } from "react-icons/lu";
import { reportStatusAction } from "@/app/actions/statuses";
import { ReportDialog } from "@/components/feed/ReportPostDialog";
import { Avatar } from "@/components/profile/Avatar";
import type { ApiStatus } from "@/lib/api";
import { plural, timeAgo } from "@/lib/feed/format";
import { STATUS_COLOURS, buildQueue, nextPerson, nextPosition, previousPerson, previousPosition, type Position, type StatusGroup } from "@/lib/status/status";

interface Props {
  groups: StatusGroup[];
  /** Open on this person; everyone after them follows. */
  startPersonId: string;
  /** Showing my own statuses: no "seen" marks and no report. */
  mine?: boolean;
  /** Open on this status instead of the person's first unseen one. */
  startStatusId?: string;
  onSeen?: (id: string) => void;
  /** Loads fresh links; signed links stop working after an hour. */
  onRefresh: () => Promise<boolean>;
  onReported?: (id: string) => void;
  onClose: () => void;
}

const HOLD_MS = 250;
const SWIPE_PX = 60;
const round = "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/20";

/** How long a text or photo stays: long texts need longer. */
const readingMs = (status: ApiStatus) => Math.min(15_000, 5000 + status.body.length * 40);

/**
 * Full-screen statuses. Tap right or left (or arrow keys) to move, swipe to change person, hold or press space to
 * pause, swipe down or Escape to close. With reduced motion switched on it opens paused, so nothing moves by itself.
 */
export default function StatusViewer({ groups, startPersonId, startStatusId, mine, onSeen, onRefresh, onReported, onClose }: Props) {
  const [queue] = useState(() => buildQueue(groups));
  const [at, setAt] = useState<Position>(() => {
    const person = Math.max(queue.findIndex((q) => q.personId === startPersonId), 0);
    const item = startStatusId ? (queue[person]?.ids.indexOf(startStatusId) ?? -1) : -1;
    return { person, item: item >= 0 ? item : (queue[person]?.start ?? 0) };
  });
  const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [held, setHeld] = useState(false);
  const [muted, setMuted] = useState(false);
  const [reporting, setReporting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const press = useRef<{ x: number; y: number; time: number } | null>(null);

  const entry = queue[at.person];
  const group = groups.find((g) => g.person.id === entry?.personId);
  const statusId = entry?.ids[at.item];
  const status = group?.statuses.find((s) => s.id === statusId);
  // The name stays on screen even if the person's last status has just gone.
  const [names] = useState(() => new Map(groups.map((g) => [g.person.id, g.person])));
  const person = names.get(entry?.personId ?? "");

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      node?.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  const go = (to: Position | null) => (to ? setAt(to) : onClose());
  const next = () => go(nextPosition(queue, at));
  const back = () => setAt(previousPosition(queue, at));

  function onKeyDown(e: React.KeyboardEvent) {
    if (reporting) return;
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") back();
    else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      setPaused((p) => !p);
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const start = press.current;
    press.current = null;
    setHeld(false);
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? go(nextPerson(queue, at)) : setAt(previousPerson(queue, at));
    if (dy > SWIPE_PX * 1.5) return onClose();
    if (e.timeStamp - start.time > HOLD_MS || Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX - box.left < box.width / 3) back();
    else next();
  }

  const onProgress = useCallback((fraction: number) => {
    if (bar.current) bar.current.style.width = `${Math.min(fraction, 1) * 100}%`;
  }, []);
  const closeReport = useCallback(() => setReporting(false), []);

  return (
    <dialog
      ref={dialog}
      aria-label={`${mine ? "Your status" : `Status of ${person?.name ?? "a runner"}`}, ${at.item + 1} of ${entry?.ids.length ?? 1}`}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black/95 p-0 text-white backdrop:bg-black"
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // a file picker or similar inside
        e.preventDefault();
        if (!reporting) onClose(); // the report form closes itself on Escape
      }}
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
    >
      <div className="relative mx-auto flex h-full w-full max-w-[480px] flex-col sm:py-4">
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#101014] sm:rounded-2xl">
          <div className="absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/70 to-transparent px-3 pb-6 pt-3">
            <div className="flex gap-1" aria-hidden>
              {entry?.ids.map((id, i) => (
                <span key={id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                  <span key={i === at.item ? "now" : "rest"} ref={i === at.item ? bar : undefined} className="block h-full bg-white" style={{ width: i < at.item ? "100%" : "0%" }} />
                </span>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2.5">
              <Avatar name={person?.name} src={person?.avatarUrl} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold leading-5 text-white">{mine ? "Your status" : person?.name}</p>
                {status ? (
                  <p className="text-[12px] leading-4 text-white/80">
                    {timeAgo(status.createdAt)}
                    {status.editedAt ? " · Edited" : ""}
                  </p>
                ) : null}
              </div>
              <button type="button" className={round} onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play" : "Pause"}>
                {paused ? <LuPlay className="h-5 w-5" aria-hidden /> : <LuPause className="h-5 w-5" aria-hidden />}
              </button>
              {status?.kind === "VIDEO" ? (
                <button type="button" className={round} onClick={() => setMuted((m) => !m)} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
                  {muted ? <LuVolumeX className="h-5 w-5" aria-hidden /> : <LuVolume2 className="h-5 w-5" aria-hidden />}
                </button>
              ) : null}
              {status && !mine ? (
                <button type="button" className={round} onClick={() => setReporting(true)} aria-label="Report this status">
                  <LuFlag className="h-5 w-5" aria-hidden />
                </button>
              ) : null}
              <button type="button" className={round} onClick={onClose} aria-label="Close">
                <LuX className="h-6 w-6" aria-hidden />
              </button>
            </div>
          </div>

          <div
            className="flex min-h-0 flex-1 touch-none select-none"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              press.current = { x: e.clientX, y: e.clientY, time: e.timeStamp };
              e.currentTarget.setPointerCapture(e.pointerId);
              setHeld(true);
            }}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              press.current = null;
              setHeld(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <Slide
              key={statusId}
              status={status}
              paused={paused || held || reporting}
              muted={muted}
              onMuted={() => setMuted(true)}
              onProgress={onProgress}
              onShown={() => {
                if (status && !mine && !status.seen) onSeen?.(status.id);
              }}
              onDone={next}
              onRefresh={onRefresh}
            />
          </div>

          {status && status.kind !== "TEXT" && status.body ? (
            <p className="pointer-events-none absolute inset-x-0 bottom-0 max-h-[40%] overflow-hidden whitespace-pre-wrap break-words bg-gradient-to-t from-black/85 to-transparent px-5 pb-6 pt-12 text-center text-[15px] leading-6 text-white">
              {status.body}
            </p>
          ) : null}
        </div>

        {mine && status ? (
          <p className="flex h-12 shrink-0 items-center justify-center gap-2 text-[14px] text-white">
            <LuEye className="h-4 w-4" aria-hidden /> {plural(status.viewCount ?? 0, "view")}
          </p>
        ) : null}

        <button type="button" onClick={back} aria-label="Previous status" className={`${round} absolute -left-16 top-1/2 hidden bg-white/15 sm:flex`}>
          <LuChevronLeft className="h-6 w-6" aria-hidden />
        </button>
        <button type="button" onClick={next} aria-label="Next status" className={`${round} absolute -right-16 top-1/2 hidden bg-white/15 sm:flex`}>
          <LuChevronRight className="h-6 w-6" aria-hidden />
        </button>
      </div>

      {reporting && status ? (
        <ReportDialog
          noun="status"
          send={(reason, details) => reportStatusAction(status.id, reason, details)}
          onClose={closeReport}
          onReported={() => {
            setReporting(false);
            onReported?.(status.id);
            next();
          }}
        />
      ) : null}
    </dialog>
  );
}

interface SlideProps {
  /** Missing when it was deleted, reported or has expired since the viewer opened. */
  status: ApiStatus | undefined;
  paused: boolean;
  muted: boolean;
  /** The browser refused to play with sound. */
  onMuted: () => void;
  onProgress: (fraction: number) => void;
  onShown: () => void;
  onDone: () => void;
  onRefresh: () => Promise<boolean>;
}

function Slide({ status, paused, muted, onMuted, onProgress, onShown, onDone, onRefresh }: SlideProps) {
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const retried = useRef(false);

  const kind = status?.kind;
  const failed = broken || (!!status && kind !== "TEXT" && !status.mediaUrl);
  const shown = kind === "TEXT" || (loaded && !failed);
  // A video keeps its own time; everything else, including "no longer available", is timed here.
  const duration = kind === "VIDEO" && !failed ? null : !status || failed ? 2500 : readingMs(status);
  const running = !paused && (shown || failed || !status);

  const progress = useEffectEvent(onProgress);
  const done = useEffectEvent(onDone);
  const seen = useEffectEvent(onShown);
  const soundBlocked = useEffectEvent(onMuted);

  useEffect(() => {
    if (shown) seen();
  }, [shown]);

  const elapsed = useRef(0);
  useEffect(() => {
    if (!running || duration === null) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(time) {
      elapsed.current += Math.max(time - last, 0);
      last = time;
      progress(elapsed.current / duration);
      if (elapsed.current >= duration) done();
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running, duration]);

  useEffect(() => {
    const node = video.current;
    if (!node || failed) return;
    if (paused) node.pause();
    else
      node.play().catch((e: unknown) => {
        // Some browsers only start a video by themselves without sound.
        if (e instanceof DOMException && e.name === "NotAllowedError" && !node.muted) soundBlocked();
      });
  }, [paused, failed, muted, status?.mediaUrl]);

  /** Most likely the signed link has run out: fetch new ones once, then give up. */
  async function onError() {
    if (retried.current) return setBroken(true);
    retried.current = true;
    if (!(await onRefresh())) setBroken(true);
  }

  if (!status || failed) {
    return <p className="m-auto px-8 text-center text-[15px] text-white/85">{status ? "This photo or video could not be loaded." : "This status is no longer available."}</p>;
  }
  if (kind === "TEXT") {
    const size = status.body.length > 220 ? "text-[18px] leading-7" : status.body.length > 90 ? "text-[22px] leading-8" : "text-[28px] leading-10";
    return (
      <div className="flex w-full overflow-y-auto px-7 pb-10 pt-24" style={{ background: STATUS_COLOURS[status.background]?.css ?? STATUS_COLOURS.ink.css }}>
        <p className={`m-auto w-full whitespace-pre-wrap break-words text-center font-semibold text-white ${size}`}>{status.body}</p>
      </div>
    );
  }
  return (
    <>
      {loaded ? null : <LuLoaderCircle className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 animate-spin text-white/80" aria-label="Loading" />}
      {kind === "IMAGE" ? (
        <img src={status.mediaUrl!} alt={status.body || "Photo status"} draggable={false} onLoad={() => setLoaded(true)} onError={() => void onError()} className="pointer-events-none h-full w-full object-contain" />
      ) : (
        <video
          ref={video}
          src={status.mediaUrl!}
          muted={muted}
          playsInline
          preload="auto"
          aria-label={status.body || "Video status"}
          onLoadedData={() => setLoaded(true)}
          onTimeUpdate={(e) => e.currentTarget.duration > 0 && onProgress(e.currentTarget.currentTime / e.currentTarget.duration)}
          onEnded={onDone}
          onError={() => void onError()}
          className="pointer-events-none h-full w-full object-contain"
        />
      )}
    </>
  );
}
