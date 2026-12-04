"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface SelectOption {
  value: string;
  label: string;
  /** Greyed out and not pickable. */
  disabled?: boolean;
}

/** A labelled single-choice dropdown. The trigger shows the option's label, never its raw value. */
export function SimpleSelect({
  value,
  onChange,
  options,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder: string;
  /** Accessible name when no visible label sits next to it. */
  label?: string;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => v !== null && onChange(v)}>
      <SelectTrigger className={className ?? "w-full"} aria-label={label}>
        <SelectValue placeholder={placeholder}>
          {(v: string) => options.find((o) => o.value === v)?.label ?? placeholder}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
