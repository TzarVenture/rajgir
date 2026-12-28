"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuCamera, LuCircleCheck, LuCircleX, LuLogIn, LuLogOut, LuScanLine } from "react-icons/lu";
import { staffVolunteerCheckInAction, staffVolunteerCheckOutAction, verifyVolunteerBadgeAction } from "@/app/actions/volunteerOps";
import { Badge, Button, Field, Modal, Notice, TextInput } from "@/components/ui";
import type { ApiBadgeCheck } from "@/lib/api";
import { istDate, istTime } from "@/lib/volunteerAttendance";

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

/**
 * Checks a volunteer's badge QR. The code on each badge is signed by the server, so a printed or edited code that the
 * server did not issue is rejected. On phones with a QR reader in the browser (Chrome on Android) the camera scans it;
 * anywhere else, a handheld scanner or typing the code into the box works the same way. A real badge shows who it is
 * and their shift now, with Check in / Check out buttons.
 */
export function BadgeScanner() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiBadgeCheck | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [camera, setCamera] = useState<"off" | "on" | "unsupported">("off");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCamera((c) => (c === "on" ? "off" : c));
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const verify = useCallback(async (value: string) => {
    const c = value.trim();
    if (!c) return;
    setBusy(true);
    setError(null);
    setDone(null);
    const res = await verifyVolunteerBadgeAction(c);
    setBusy(false);
    if (!res.success || !res.data) {
      setResult(null);
      return setError(res.error ?? "Could not check the badge.");
    }
    setResult(res.data);
  }, []);

  async function startCamera() {
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) return setCamera("unsupported");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      stream.current = media;
      setCamera("on");
      setResult(null);
      setError(null);
      const detector = new Ctor({ formats: ["qr_code"] });
      // Wait a frame so the <video> is mounted.
      requestAnimationFrame(() => {
        if (!video.current) return;
        video.current.srcObject = media;
        void video.current.play();
        timer.current = window.setInterval(async () => {
          if (!video.current || video.current.readyState < 2) return;
          try {
            const found = await detector.detect(video.current);
            if (found[0]?.rawValue) {
              stopCamera();
              setCode(found[0].rawValue);
              void verify(found[0].rawValue);
            }
          } catch {
            /* keep scanning */
          }
        }, 350);
      });
    } catch {
      setCamera("off");
      setError("The camera could not be opened. Allow camera access, or type the code below.");
    }
  }

  function close() {
    stopCamera();
    setOpen(false);
    setCode("");
    setResult(null);
    setError(null);
    setDone(null);
    setCamera("off");
  }

  async function act(kind: "in" | "out") {
    if (!result || !result.valid) return;
    setBusy(true);
    setError(null);
    const res =
      kind === "in"
        ? await staffVolunteerCheckInAction(result.volunteer.id, result.shift?.id ?? result.nextShift?.id, "Badge scanned at the desk")
        : await staffVolunteerCheckOutAction(result.openAttendance!.id);
    setBusy(false);
    if (!res.success) return setError(res.error ?? "Could not save.");
    setDone(`${result.volunteer.fullName} ${kind === "in" ? "checked in" : "checked out"}.`);
    router.refresh();
    await verify(code);
  }

  const shift = result && result.valid ? (result.shift ?? result.nextShift) : null;

  return (
    <>
      <Button type="button" variant="secondary" size="sm" icon={LuScanLine} onClick={() => setOpen(true)}>
        Scan badge
      </Button>
      <Modal open={open} onClose={close} title="Check a volunteer badge">
        <div className="space-y-4">
          {camera === "on" ? (
            <div className="space-y-2">
              <video ref={video} muted playsInline className="aspect-square w-full rounded-lg bg-charcoal-900 object-cover" />
              <Button type="button" variant="secondary" size="sm" onClick={stopCamera}>
                Stop camera
              </Button>
            </div>
          ) : (
            <Button type="button" icon={LuCamera} onClick={startCamera}>
              Scan with camera
            </Button>
          )}
          {camera === "unsupported" ? (
            <Notice tone="info">This browser cannot read QR codes from the camera. Use Chrome on an Android phone, a handheld scanner, or type the code.</Notice>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify(code);
            }}
            className="flex items-end gap-2"
          >
            <Field htmlFor="badge-code" label="Badge code" className="flex-1">
              <TextInput id="badge-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="RMV1...." autoComplete="off" />
            </Field>
            <Button type="submit" variant="secondary" loading={busy && !result}>
              Check
            </Button>
          </form>

          {error ? <Notice tone="error">{error}</Notice> : null}
          {done ? <Notice tone="success">{done}</Notice> : null}

          {result && !result.valid ? (
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
              <LuCircleX className="mt-0.5 h-6 w-6 shrink-0 text-red-600" aria-hidden />
              <div>
                <p className="font-bold text-red-800">Not a valid badge</p>
                <p className="text-sm text-red-700">{result.reason}</p>
              </div>
            </div>
          ) : null}

          {result && result.valid ? (
            <div className={`space-y-3 rounded-lg border p-4 ${result.approved ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
              <div className="flex items-start gap-3">
                {result.approved ? <LuCircleCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-hidden /> : <LuCircleX className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" aria-hidden />}
                <div className="min-w-0">
                  <p className="font-bold text-charcoal-900">{result.volunteer.fullName}</p>
                  <p className="text-sm text-charcoal-700">
                    {result.approved ? "Genuine badge, approved volunteer." : `Genuine badge, but this volunteer is ${result.volunteer.status ?? "not approved"}.`}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {result.volunteer.role ? <Badge tone="neutral">{result.volunteer.role}</Badge> : null}
                    <Badge tone={result.openAttendance ? "info" : "neutral"}>{result.openAttendance ? `On duty since ${istTime(result.openAttendance.checkInAt)}` : "Not checked in"}</Badge>
                  </div>
                </div>
              </div>
              <p className="text-sm text-charcoal-700">
                {shift
                  ? `${result.shift ? "Shift now" : "Next shift"}: ${shift.station} · ${shift.role} · ${istDate(shift.startsAt)} ${istTime(shift.startsAt)}–${istTime(shift.endsAt)}`
                  : "No shift today."}
              </p>
              {result.approved ? (
                <div className="flex flex-wrap gap-2">
                  {result.openAttendance ? (
                    <Button size="sm" icon={LuLogOut} loading={busy} onClick={() => act("out")}>
                      Check out
                    </Button>
                  ) : (
                    <Button size="sm" icon={LuLogIn} loading={busy} onClick={() => act("in")}>
                      Check in
                    </Button>
                  )}
                  <Link href={`/admin/volunteer-attendance?volunteer=${result.volunteer.id}`} onClick={close} className="self-center text-sm font-semibold text-brand-red hover:underline">
                    Attendance history
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
