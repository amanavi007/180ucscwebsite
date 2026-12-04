"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChatPanel } from "./chat-panel";

/**
 * The assistant, docked on the right of any portal page. On wide screens it pushes the page over; on narrow ones it
 * slides over it. The chat is mounted the first time it opens and then kept (just hidden), so closing it or moving
 * to another page never loses the conversation.
 */
export function AssistantDrawer({
  open,
  onClose,
  firstName,
  hint,
}: {
  open: boolean;
  onClose: () => void;
  firstName: string;
  /** One line of what to try here, shown above the suggestions. */
  hint?: string;
}) {
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);

  return (
    <aside
      aria-label="Assistant"
      aria-hidden={!open}
      inert={!open}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className={cn(
        "shrink-0 overflow-hidden bg-background transition-[width] duration-200 ease-out",
        "max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40",
        open ? "w-[min(420px,100vw)] border-l max-xl:shadow-2xl" : "w-0",
      )}
    >
      <div className="flex h-full w-[min(420px,100vw)] min-w-0 flex-col">
        <div className="flex h-16 shrink-0 items-center justify-between border-b px-4">
          <h2 className="text-lg">Assistant</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close the assistant">
            <X className="size-4.5" />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col px-4 py-3">
          {everOpened && <ChatPanel compact greeting="" firstName={firstName} execUsage={null} hint={hint} />}
        </div>
      </div>
    </aside>
  );
}
