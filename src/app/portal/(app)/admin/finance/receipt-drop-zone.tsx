"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { holdDroppedReceipt, isReceiptFile } from "@/lib/finance/dropped-receipt";

const LEDGER = "/portal/admin/finance/ledger";

/** Drop a receipt photo or PDF anywhere in Finance: the Add entry form opens with it attached and read. */
export function ReceiptDropZone({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    // A drop on the assistant panel goes to the assistant, not to the Add entry form.
    const inAssistant = (e: DragEvent) => e.target instanceof Element && !!e.target.closest("[data-assistant-drop]");
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files") && !inAssistant(e);
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = [...(e.dataTransfer?.files ?? [])].find(isReceiptFile);
      if (!file) return;
      holdDroppedReceipt(file);
      const url = new URL(window.location.href);
      if (pathname === LEDGER && url.searchParams.get("new") === "1") return;
      url.searchParams.set("new", "1");
      router.push(pathname === LEDGER ? `${LEDGER}${url.search}` : `${LEDGER}?new=1`);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [pathname, router]);

  return (
    <>
      {children}
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/80 p-6" aria-hidden>
          <div className="rounded-[28px] border-2 border-dashed border-foreground bg-card px-10 py-8 text-center">
            <p className="text-xl font-semibold">Drop the receipt</p>
            <p className="text-sm text-muted-foreground">I&apos;ll start an expense and fill it in from the photo.</p>
          </div>
        </div>
      )}
    </>
  );
}
