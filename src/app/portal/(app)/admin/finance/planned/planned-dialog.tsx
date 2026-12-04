"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createPlanned } from "@/actions/finance";
import { parseMoney } from "@/lib/finance/money";
import { FINANCE_CATEGORIES, type Pool } from "@/lib/finance/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "../simple-select";

const POOLS = [
  { value: "unofficial", label: "Unofficial" },
  { value: "official", label: "Official (SOMeCA)" },
];

/** A tentative future cost. It doesn't change any balance; it only shows what is coming. */
export function PlannedDialog({
  open,
  onOpenChange,
  projects,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: { id: string; name: string }[];
}) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [pool, setPool] = useState<Pool>("unofficial");
  const [project, setProject] = useState("none");
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const cents = parseMoney(amount);
    if (cents === null || cents <= 0) {
      setError("Enter an amount above $0.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await createPlanned({
        description,
        amount: cents / 100,
        target_date: targetDate || null,
        pool,
        project_id: project === "none" ? null : project,
        category: category || null,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success("Plan added.");
      setDescription("");
      setAmount("");
      setTargetDate("");
      setCategory("");
      setProject("none");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Plan an expense</DialogTitle>
          <DialogDescription>A rough idea of money you expect to spend. It never changes a balance until you turn it into a real expense.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] space-y-4 overflow-y-auto pr-1">
          <div className="space-y-1.5">
            <Label htmlFor="plan-desc">What is it?</Label>
            <Input id="plan-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Speaker gift" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="plan-amount">Estimate</Label>
              <Input id="plan-amount" inputMode="decimal" placeholder="$0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-date">Around when (optional)</Label>
              <Input id="plan-date" type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Which pool</Label>
              <SimpleSelect value={pool} onChange={(v) => setPool(v as Pool)} options={POOLS} placeholder="Pool" label="Pool" />
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <SimpleSelect value={category} onChange={setCategory} placeholder="Pick one" label="Category" options={FINANCE_CATEGORIES.map((c) => ({ value: c, label: c }))} />
            </div>
          </div>
          {projects.length > 0 && (
            <div className="space-y-1.5">
              <Label>Fundraiser or event (optional)</Label>
              <SimpleSelect
                value={project}
                onChange={setProject}
                placeholder="None"
                label="Fundraiser or event"
                options={[{ value: "none", label: "None" }, ...projects.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </div>
          )}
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
          <Button onClick={save} disabled={pending}>
            {pending ? "Saving…" : "Add plan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
