"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuFlag } from "react-icons/lu";
import { createPackageReportAction } from "@/app/actions/tourism";
import { Button, Field, Modal, Notice, Select, Textarea } from "@/components/ui";
import type { ApiTourismPackageReport, ApiTourismPackageReportCategory } from "@/lib/api";
import { PACKAGE_REPORT_CATEGORIES } from "@/lib/tourismPackages";

/**
 * Clean, unobtrusive "Report this package" action for any signed-in user (except the package owner).
 * Once submitted, links cleanly to the user's dedicated /dashboard/reports section to track, edit, or withdraw it.
 */
export function ReportPackageButton({
  packageId,
  packageTitle,
  signedIn,
  isOwner,
  existingReport,
}: {
  packageId: string;
  packageTitle: string;
  signedIn: boolean;
  isOwner: boolean;
  existingReport: ApiTourismPackageReport | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ApiTourismPackageReportCategory>("MISLEADING_DETAILS");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (isOwner) return null;

  if (!signedIn) {
    return (
      <Link
        href={`/login?redirect=${encodeURIComponent(`/tourism/${packageId}`)}`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-500 hover:text-brand-red hover:underline"
      >
        <LuFlag className="h-3.5 w-3.5" aria-hidden /> Report this package
      </Link>
    );
  }

  if (existingReport || submitted) {
    return (
      <p className="inline-flex flex-wrap items-center gap-1.5 text-xs text-charcoal-600">
        <LuFlag className="h-3.5 w-3.5 text-amber-600" aria-hidden />
        <span>Report submitted.</span>
        <Link href="/dashboard/reports" className="font-semibold text-brand-red hover:underline">
          View in My reports
        </Link>
      </p>
    );
  }

  const submit = async () => {
    setError(null);
    if (reason.trim().length < 3) {
      setError("Describe what seems wrong (at least 3 characters).");
      return;
    }
    setBusy(true);
    const res = await createPackageReportAction(packageId, { category, reason });
    setBusy(false);
    if (!res.success) {
      setError(res.error ?? "We could not submit your report.");
      return;
    }
    setOpen(false);
    setSubmitted(true);
    router.refresh();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-charcoal-500 hover:text-brand-red hover:underline"
      >
        <LuFlag className="h-3.5 w-3.5" aria-hidden /> Report this package
      </button>

      <Modal
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="Report this package"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="md" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button size="md" onClick={submit} loading={busy}>
              Submit report
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-charcoal-600">
            Tell the organisers what looks wrong with <strong>{packageTitle}</strong>. You can track, edit, or withdraw it anytime in{" "}
            <Link href="/dashboard/reports" className="font-semibold text-brand-red hover:underline">
              My reports
            </Link>
            .
          </p>
          <Field label="What is the issue?" htmlFor="pkg-rep-cat" required>
            <Select id="pkg-rep-cat" value={category} onChange={(e) => setCategory(e.target.value as ApiTourismPackageReportCategory)}>
              {PACKAGE_REPORT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Details" htmlFor="pkg-rep-reason" required hint="Include anything helpful (3–500 characters).">
            <Textarea
              id="pkg-rep-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder="Example: The Google Maps link points to another town, or the host asked for extra money off-platform."
            />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </div>
      </Modal>
    </>
  );
}
