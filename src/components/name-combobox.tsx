"use client";

import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface NameOption {
  label: string;
  /** Small quiet text on the right, such as "Member". */
  hint?: string;
}

/** Names that match what was typed, members first. An exact match is left out: there is nothing to complete. */
export function matchNames(options: NameOption[], typed: string, limit = 8): NameOption[] {
  const q = typed.trim().toLowerCase();
  const seen = new Set<string>();
  const out: NameOption[] = [];
  for (const o of options) {
    const key = o.label.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (q && !key.includes(q)) continue;
    if (q && key === q) continue;
    out.push(o);
    if (out.length === limit) break;
  }
  return out;
}

/**
 * A text box that suggests names as you type. Pick a suggestion or keep typing: anything is allowed,
 * so a business that isn't a member (Costco) still works. The list stops at 8 and scrolls.
 */
export function NameCombobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  className,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: NameOption[];
  placeholder?: string;
  className?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => matchNames(options, value), [options, value]);
  const showList = open && matches.length > 0;

  function pick(o: NameOption) {
    onChange(o.label);
    setOpen(false);
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && matches.length > 0) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % matches.length);
          } else if (e.key === "ArrowUp" && matches.length > 0) {
            e.preventDefault();
            setActive((a) => (a - 1 + matches.length) % matches.length);
          } else if (e.key === "Enter" && showList) {
            e.preventDefault();
            pick(matches[Math.min(active, matches.length - 1)]);
          } else if (e.key === "Escape" && showList) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul id={listId} role="listbox" className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-[14px] border bg-popover p-1 shadow-md">
          {matches.map((o, i) => (
            <li
              key={o.label}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Mouse down, not click: the box would lose focus and close the list before a click landed.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-sm", i === active && "bg-accent text-accent-foreground")}
            >
              <span className="min-w-0 truncate font-semibold">{o.label}</span>
              {o.hint && <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
