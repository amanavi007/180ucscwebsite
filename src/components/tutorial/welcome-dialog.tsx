"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { markWelcomed } from "@/actions/tutorial";

/** Shown once, on a member's first sign-in. Either button lands on Home, where the checklist is already waiting. */
export function WelcomeDialog({ show, firstName }: { show: boolean; firstName: string }) {
  const [dismissed, setDismissed] = useState(false);

  function close() {
    setDismissed(true);
    void markWelcomed();
  }

  return (
    <Dialog open={show && !dismissed} onOpenChange={(open) => !open && close()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Welcome to 180DC, {firstName}</DialogTitle>
          <DialogDescription>
            Your portal is where your project, tasks and meetings live. We&apos;ll walk you through four quick steps.
            Nothing gets lost: they wait for you on Home.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="items-center sm:justify-between">
          <button
            type="button"
            onClick={close}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            I&apos;ll look around first
          </button>
          <Button onClick={close}>Let&apos;s go</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
