"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addCollectionRows, createCollection } from "@/actions/finance";
import { parseMoney } from "@/lib/finance/money";
import type { CollectionKind } from "@/lib/finance/collections";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SimpleSelect } from "../simple-select";

const KINDS = [
  { value: "dues", label: "Member dues" },
  { value: "merch", label: "Jackets or merch" },
  { value: "other", label: "Something else" },
];

/** Used for both "New collection" (no existing) and "Add people" (existing: the collection to add to). */
export function CollectionDialog({
  open,
  onOpenChange,
  members,
  quarterId,
  existing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: { id: string; name: string }[];
  quarterId: string | null;
  existing?: { id: string; name: string; takenNames: string[] };
}) {
  const adding = !!existing;
  const taken = new Set((existing?.takenNames ?? []).map((n) => n.trim().toLowerCase()));
  const pickable = members.filter((m) => !taken.has(m.name.trim().toLowerCase()));

  const [name, setName] = useState("");
  const [kind, setKind] = useState<string>("dues");
  const [amount, setAmount] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(adding ? [] : members.map((m) => m.id)));
  const [extra, setExtra] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const shown = pickable.filter((m) => m.name.toLowerCase().includes(search.trim().toLowerCase()));
  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  function save() {
    const extraNames = extra.split("\n");
    startTransition(async () => {
      if (existing) {
        const result = await addCollectionRows(existing.id, [...chosen], extraNames);
        if (result.error) return setError(result.error);
        toast.success("Added.");
      } else {
        const cents = parseMoney(amount);
        if (cents === null || cents <= 0) return setError("Enter an amount above $0.");
        const result = await createCollection({
          name,
          kind: kind as CollectionKind,
          amount: cents / 100,
          quarter_id: quarterId,
          member_ids: [...chosen],
          extra_names: extraNames,
        });
        if (result.error) return setError(result.error);
        toast.success("Collection created.");
        setName("");
        setAmount("");
        setExtra("");
      }
      setError(null);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{adding ? `Add people to ${existing.name}` : "New collection"}</DialogTitle>
          <DialogDescription>
            {adding ? "They owe the same amount as everyone else on it." : "One fixed amount that everyone on the list owes, like dues or a jacket."}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[62dvh] space-y-4 overflow-y-auto pr-1">
          {!adding && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="collection-name">Name</Label>
                <Input id="collection-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Winter dues" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Type</Label>
                  <SimpleSelect value={kind} onChange={setKind} options={KINDS} placeholder="Type" label="Type" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="collection-amount">Amount each</Label>
                  <Input id="collection-amount" inputMode="decimal" placeholder="$0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
              </div>
            </>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Who is on it ({chosen.size})</Label>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="xs" onClick={() => setChosen(new Set(pickable.map((m) => m.id)))}>
                  Everyone
                </Button>
                <Button type="button" variant="ghost" size="xs" onClick={() => setChosen(new Set())}>
                  No one
                </Button>
              </div>
            </div>
            <Input aria-label="Search members" placeholder="Search members" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul className="max-h-48 divide-y overflow-y-auto rounded-[14px] border">
              {shown.length === 0 ? (
                <li className="px-3 py-2 text-sm text-muted-foreground">No members to show.</li>
              ) : (
                shown.map((m) => (
                  <li key={m.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm">
                      <Checkbox checked={chosen.has(m.id)} onCheckedChange={() => toggle(m.id)} aria-label={m.name} />
                      {m.name}
                    </label>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="collection-extra">People without an account (optional, one name per line)</Label>
            <Textarea id="collection-extra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={"New JC name\nAnother name"} />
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
          <Button onClick={save} disabled={pending || (!adding && !name.trim())}>
            {pending ? "Saving…" : adding ? "Add them" : "Create collection"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
