"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSomecaRules } from "@/actions/finance";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

/** The SOMeCA rules the AI check reads. Edit them when SOMeCA changes its policy; nothing in the code needs to change. */
export function RulesPanel({ rules }: { rules: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(rules);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await saveSomecaRules(text);
      if (result.error) toast.error(result.error);
      else {
        toast.success("Rules saved.");
        setOpen(false);
      }
    });
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        SOMeCA rules
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>SOMeCA rules</SheetTitle>
            <SheetDescription>The Spent form checks what you describe against this text. It is advice, and the text may be out of date, so the SOMeCA advisor has the final word.</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
            <Textarea aria-label="SOMeCA rules" value={text} onChange={(e) => setText(e.target.value)} className="max-h-[60dvh] min-h-64 flex-1 font-mono text-[0.8125rem]" />
            <div className="flex gap-2">
              <Button variant="outline" disabled={pending || !text.trim() || text === rules} onClick={save}>
                {pending ? "Saving…" : "Save rules"}
              </Button>
              <Button variant="ghost" onClick={() => setText(rules)} disabled={text === rules}>
                Undo changes
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
