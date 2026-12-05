"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const STORAGE_KEY = "portal-quarter";

/** The quarter you last chose, remembered on this device. Only an older quarter is worth remembering; the active one is the default. */
function readRemembered(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function remember(id: string | null) {
  try {
    if (id) window.localStorage.setItem(STORAGE_KEY, id);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode or blocked storage: the picker still works, it just forgets.
  }
}

export function QuarterSelect({
  quarters,
  selectedId,
  basePath,
}: {
  quarters: { id: string; name: string; is_active: boolean }[];
  selectedId: string;
  basePath: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const hasParam = searchParams.has("quarter");

  function hrefFor(quarterId: string) {
    // Keep every other parameter (?tab=, ?stage=...) so changing the quarter never changes the view.
    const next = new URLSearchParams(searchParams.toString());
    next.set("quarter", quarterId);
    next.delete("page");
    return `${basePath}?${next.toString()}`;
  }

  // Arriving without ?quarter= (from the rail, a link, ⌘K): go to the quarter you were last looking at.
  useEffect(() => {
    if (hasParam) return;
    const stored = readRemembered();
    if (stored && stored !== selectedId && quarters.some((q) => q.id === stored)) {
      router.replace(hrefFor(stored));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on arrival only
  }, [hasParam, basePath]);

  return (
    <Select
      value={selectedId}
      onValueChange={(v) => {
        if (!v) return;
        remember(quarters.find((q) => q.id === v)?.is_active ? null : v);
        router.push(hrefFor(v));
      }}
    >
      <SelectTrigger size="sm" className="w-56">
        <SelectValue>
          {(value: string) => {
            const q = quarters.find((qq) => qq.id === value);
            return q ? `${q.name}${q.is_active ? " (active)" : ""}` : "Select a quarter";
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {quarters.map((q) => (
          <SelectItem key={q.id} value={q.id}>
            {q.name}
            {q.is_active ? " (active)" : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
