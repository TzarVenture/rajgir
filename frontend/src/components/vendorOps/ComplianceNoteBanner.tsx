"use client";

import { useEffect, useState } from "react";
import { LuTrash2 } from "react-icons/lu";
import { Button, Notice } from "@/components/ui";

export function ComplianceNoteBanner({ note }: { note: string }) {
  const storageKey = `vendor-compliance-note-dismissed:${note}`;
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(storageKey) === "1") setHidden(true);
    } catch {
      /* ignore storage errors */
    }
  }, [storageKey]);

  if (hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      /* ignore storage errors */
    }
  };

  return (
    <Notice tone="warning" title="Note from the expo team">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{note}</span>
        <Button type="button" size="sm" variant="tertiary" icon={LuTrash2} onClick={dismiss}>
          Delete
        </Button>
      </div>
    </Notice>
  );
}
