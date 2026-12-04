"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createProject } from "@/actions/finance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "./simple-select";

const KINDS = [
  { value: "fundraiser", label: "Fundraiser" },
  { value: "event", label: "Event" },
  { value: "other", label: "Other" },
];

export function ProjectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState("fundraiser");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const result = await createProject({ name, kind: kind as "fundraiser" | "event" | "other", event_date: date || null });
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success("Added.");
      setName("");
      setDate("");
      setError(null);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New fundraiser or event</DialogTitle>
          <DialogDescription>Tag entries with it to see what it earned, what it cost, and the profit.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="project-name">Name</Label>
            <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Boba fundraiser" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <SimpleSelect value={kind} onChange={setKind} options={KINDS} placeholder="Type" label="Type" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-date">Date (optional)</Label>
              <Input id="project-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={pending || !name.trim()}>
            {pending ? "Saving…" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
