import Link from "next/link";
import { CalendarPlus, Coins, MessageSquareReply, Receipt, UserPlus, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { withQuarterParam } from "@/lib/admin-nav";
import { actionByLabel } from "@/lib/portal-find";

/** The jobs done most often, one per place. Addresses come from the shared action list, so they cannot drift from ⌘K. */
const PICKS: { label: string; icon: LucideIcon }[] = [
  { label: "Add members", icon: UserPlus },
  { label: "Add a receipt", icon: Receipt },
  { label: "Mark dues paid", icon: Coins },
  { label: "Answer a company's reply", icon: MessageSquareReply },
  { label: "Add availability for interviews or calls", icon: Users },
  { label: "Add a meeting day", icon: CalendarPlus },
];

/** Actions that open a quarter-scoped page keep the quarter being looked at. */
const QUARTER_SCOPED = new Set(["Add a meeting day"]);

export function QuickActions({ quarterId }: { quarterId: string | null }) {
  const actions = PICKS.flatMap(({ label, icon }) => {
    const a = actionByLabel(label);
    if (!a) return [];
    const [path, hash] = a.href.split("#");
    const withQuarter = QUARTER_SCOPED.has(label) ? withQuarterParam(path, quarterId) : path;
    return [{ label, icon, where: a.where, href: hash ? `${withQuarter}#${hash}` : withQuarter }];
  });

  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <h2 id="quick-actions-heading" className="text-lg">
        Quick actions
      </h2>
      <div className="flex flex-wrap gap-2.5">
        {actions.map(({ label, href, icon: Icon, where }) => (
          <Button key={label} variant="outline" nativeButton={false} render={<Link href={href} title={where} />}>
            <Icon />
            {label.replace(" for interviews or calls", "")}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Looking for something else? Press <kbd className="rounded-md border border-border px-1.5 py-0.5 font-mono text-xs">⌘K</kbd> and type what you want to do.
      </p>
    </section>
  );
}
