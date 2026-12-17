"use client";

import { PortalButton } from "@/components/portal/primitives";
import { printElement } from "@/lib/print";

/** Prints the element with the given id on its own page (receipts, certificates). */
export function PrintSectionButton({ targetId, title, label = "Print / save PDF" }: { targetId: string; title: string; label?: string }) {
  return (
    <PortalButton icon="print" onClick={() => printElement(document.getElementById(targetId), title)}>
      {label}
    </PortalButton>
  );
}
