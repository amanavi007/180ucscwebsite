import Link from "next/link";
import type { TodoItem } from "@/lib/finance/todo";

/** One row of short links for what needs an exec. Nothing to show means nothing is rendered. */
export function NeedsYou({ items }: { items: TodoItem[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Needs you" className="flex flex-wrap items-center gap-2">
      <h2 className="mr-1 text-sm font-bold">Needs you</h2>
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          title={item.detail}
          className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-[0.8125rem] font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className={`size-2 shrink-0 rounded-full ${item.tone === "bad" ? "bg-destructive" : item.tone === "warn" ? "bg-warning" : "bg-muted-foreground"}`} aria-hidden />
          {item.title}
        </Link>
      ))}
    </section>
  );
}
