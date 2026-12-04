import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { TodoItem } from "@/lib/finance/todo";

const TONE_WORD = { bad: "Late", warn: "To do", info: "Soon" } as const;

/** The top of Finance: what needs an exec today, each with one link to do it. */
export function TodoList({ items }: { items: TodoItem[] }) {
  return (
    <section aria-labelledby="todo-heading" className="rounded-[22px] border bg-card p-6">
      <h2 id="todo-heading" className="text-xl">
        Needs you
      </h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">All clear. Nothing is waiting on you.</p>
      ) : (
        <ul className="mt-3 divide-y">
          {items.map((item) => (
            <li key={item.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <Badge variant={item.tone}>{TONE_WORD[item.tone]}</Badge>
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-semibold break-words">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.detail}</p>
              </div>
              <Link href={item.href} className="text-sm font-semibold text-link underline-offset-4 hover:underline">
                {item.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
