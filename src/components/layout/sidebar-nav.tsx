"use client";

import { Suspense, use } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HelpMenu } from "@/components/tutorial/help-menu";
import { ArrowLeft, ShieldCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_NAV_LINKS, ADMIN_PLACES, NAV_LINKS } from "./nav-links";
import { getAdminLocation } from "@/lib/admin-nav";
import type { RailAttention } from "@/lib/rail-attention";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** Pages that live under another rail item, so that item stays lit while you are on them. */
const ALSO_ACTIVE: Record<string, string[]> = {
  "/portal": ["/portal/attendance"],
  "/portal/projects": ["/portal/tasks"],
  "/portal/resources": ["/portal/quick-links"],
};

type RailItem = {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  outlined?: boolean;
  /** What is in here, shown under the name when the rail is open. */
  hint?: string;
  /** The group this sits under ("Run", "Grow"). A change of group draws a divider, or a label when the rail is open. */
  section?: string;
  /** Admin place key, to look up what is waiting there. */
  placeKey?: string;
};

function WithNotes({ promise, children }: { promise: Promise<RailAttention>; children: (notes: RailAttention) => React.ReactNode }) {
  return <>{children(use(promise))}</>;
}

export function SidebarNav({
  isExec,
  onNavigate,
  collapsed = false,
  attention,
  pinned,
  onTogglePinned,
}: {
  isExec: boolean;
  onNavigate?: () => void;
  collapsed?: boolean;
  /** Admin only: what is waiting in each place. Arrives as a promise so no page waits for it. */
  attention?: Promise<RailAttention> | null;
  /** Where the rail can be kept open (the desktop rail): the current state and its toggle. */
  pinned?: boolean;
  onTogglePinned?: () => void;
}) {
  const pathname = usePathname();
  const inAdmin = isExec && pathname.startsWith("/portal/admin");

  let items: RailItem[];
  let footer: RailItem | null = null;

  if (inAdmin) {
    const areaKey = getAdminLocation(pathname, ADMIN_NAV_LINKS)?.areaKey ?? "admin-today";
    items = ADMIN_PLACES.map((p) => ({
      id: `nav-link-${p.href}`,
      href: p.href,
      label: p.label,
      icon: p.icon,
      active: p.key === areaKey,
      hint: p.hint,
      section: p.section,
      placeKey: p.key,
    }));
    footer = { id: "nav-link-back", href: "/portal", label: "Back to portal", icon: ArrowLeft, active: false, outlined: true };
  } else {
    items = NAV_LINKS.filter((l) => l.rail !== false && l.href !== "/portal/admin" && (!l.execOnly || isExec)).map((l) => ({
      id: `nav-link-${l.href}`,
      href: l.href,
      label: l.label,
      icon: l.icon,
      hint: l.hint,
      active:
        (l.href === "/portal" ? pathname === "/portal" : pathname.startsWith(l.href)) ||
        (ALSO_ACTIVE[l.href] ?? []).some((extra) => pathname.startsWith(extra)),
    }));
    if (isExec) {
      footer = { id: "nav-link-/portal/admin", href: "/portal/admin", label: "Admin", icon: ShieldCheck, active: false, outlined: true };
    }
  }

  function renderItem(item: RailItem, notes: RailAttention) {
    const Icon = item.icon;
    const note = item.placeKey ? notes[item.placeKey as keyof RailAttention] : undefined;
    const dot = !!note?.dot;
    const sub = note?.text ?? item.hint ?? null;
    const linkEl = (
      <Link
        id={item.id}
        href={item.href}
        onClick={onNavigate}
        aria-label={collapsed ? `${item.label}${dot ? ", needs attention" : ""}` : undefined}
        aria-current={item.active ? "page" : undefined}
        className={cn(
          "relative flex items-center gap-2.5 py-2 text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          // The mode switch (Admin / Back to portal) is a filled lime-edged button with its name always showing, so it can't be missed.
          item.outlined
            ? cn(
                "border-[1.5px] border-sidebar-primary/60 bg-sidebar-accent text-sidebar-primary hover:bg-sidebar-primary hover:text-sidebar-primary-foreground",
                collapsed ? "mx-auto h-14 w-[3.75rem] flex-col justify-center gap-0.5 rounded-2xl px-0 py-0 text-xs" : "rounded-xl px-3",
              )
            : cn(
                collapsed ? "mx-auto size-11 justify-center rounded-[14px] px-0" : "rounded-xl px-3",
                item.active
                  ? "bg-sidebar-primary text-sidebar-primary-foreground"
                  : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              ),
        )}
      >
        <Icon className={cn("shrink-0", collapsed && !item.outlined ? "size-[22px]" : item.outlined && collapsed ? "size-5" : "size-4")} />
        {item.outlined && collapsed ? (
          <span className="leading-none">{item.label === "Back to portal" ? "Portal" : item.label}</span>
        ) : (
          !collapsed && (
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate">{item.label}</span>
              {sub && !item.outlined && (
                <span
                  className={cn(
                    "mt-0.5 block truncate text-xs font-normal",
                    item.active ? "text-sidebar-primary-foreground/80" : note?.text ? "text-status-warn" : "text-sidebar-foreground/70",
                  )}
                >
                  {sub}
                </span>
              )}
            </span>
          )
        )}
        {dot && (
          <>
            <span
              aria-hidden
              className={cn(
                "size-2.5 shrink-0 rounded-full bg-status-warn",
                collapsed ? "absolute top-1 right-1 ring-2 ring-sidebar" : "ml-auto",
              )}
            />
            {!collapsed && <span className="sr-only">Needs attention</span>}
          </>
        )}
      </Link>
    );
    return (
      <div key={item.id}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger render={linkEl} />
            <TooltipContent side="right">
              {item.label}
              {note?.text && <span className="block max-w-56 text-xs opacity-80">{note.text}</span>}
            </TooltipContent>
          </Tooltip>
        ) : (
          linkEl
        )}
      </div>
    );
  }

  function renderList(notes: RailAttention) {
    let prevSection: string | undefined;
    return items.map((item, i) => {
      const changed = !!item.section && item.section !== prevSection;
      prevSection = item.section;
      return (
        <div key={item.id}>
          {changed &&
            (collapsed ? (
              i > 0 && <div aria-hidden className="mx-auto my-2 h-px w-8 bg-sidebar-foreground/20" />
            ) : (
              <p className={cn("px-3 pb-1 text-xs font-bold tracking-wider text-sidebar-foreground/75 uppercase", i > 0 ? "pt-3" : "pt-1")}>{item.section}</p>
            ))}
          {renderItem(item, notes)}
        </div>
      );
    });
  }

  return (
    <TooltipProvider delay={200}>
      <div className="flex flex-1 flex-col">
        <nav className="flex flex-col gap-1.5 px-2" aria-label={inAdmin ? "Admin" : "Portal"}>
          {inAdmin && attention ? (
            <Suspense fallback={renderList({})}>
              <WithNotes promise={attention}>{(notes) => renderList(notes)}</WithNotes>
            </Suspense>
          ) : (
            renderList({})
          )}
        </nav>
        <div className={cn("mt-auto flex flex-col gap-2 px-2 pb-3", collapsed && "items-center")}>
          {footer && renderItem(footer, {})}
          <div className={cn("flex", collapsed ? "justify-center" : "items-center justify-between gap-2 px-1")}>
            {!collapsed && onTogglePinned && (
              <button
                type="button"
                role="switch"
                aria-checked={!!pinned}
                onClick={onTogglePinned}
                className="flex items-center gap-2 rounded-md py-1 text-xs font-semibold text-sidebar-foreground/80 outline-none hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
              >
                <span aria-hidden className={cn("relative h-[18px] w-8 rounded-full transition-colors", pinned ? "bg-sidebar-primary" : "bg-sidebar-accent")}>
                  <span className={cn("absolute top-0.5 size-3.5 rounded-full bg-sidebar-foreground transition-all", pinned ? "left-[16px] bg-sidebar-primary-foreground" : "left-0.5")} />
                </span>
                Keep open
                <kbd className="rounded border border-sidebar-foreground/30 px-1 font-mono text-xs">[</kbd>
              </button>
            )}
            <HelpMenu onNavigate={onNavigate} />
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
