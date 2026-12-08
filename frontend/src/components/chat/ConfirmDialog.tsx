"use client";

import { useEffect, useRef } from "react";

interface Props {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Small in-page replacement for window.confirm. Escape or a click outside cancels. */
export default function ConfirmDialog({ title, message, confirmLabel, danger, onConfirm, onCancel }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text" className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[18vh]" onClick={onCancel}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl">
        <h2 id="confirm-title" className="text-[16px] font-semibold text-[var(--rd-ink)]">
          {title}
        </h2>
        <p id="confirm-text" className="mt-1 text-[14px] text-[var(--rd-text)]">
          {message}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} className="h-10 cursor-pointer rounded-lg border border-[var(--rd-line)] px-4 text-[14px] font-medium text-[var(--rd-ink)] hover:bg-[var(--rd-soft)]">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={`h-10 cursor-pointer rounded-lg px-4 text-[14px] font-medium text-white ${danger ? "bg-[#B4141A] hover:bg-[#8F1015]" : "bg-[var(--rd-ink)] hover:bg-black"}`}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
