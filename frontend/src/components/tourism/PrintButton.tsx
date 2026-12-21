"use client";

import { LuPrinter } from "react-icons/lu";
import { Button } from "@/components/ui";

/** Opens the browser's print dialog (choose "Save as PDF" to download). */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <Button size="md" icon={LuPrinter} onClick={() => window.print()} className="print:hidden">
      {label}
    </Button>
  );
}
