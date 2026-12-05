"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { NavPendingWatcher } from "@/components/nav-loading";
import { AssistantDrawer } from "@/components/assistant/assistant-drawer";
import { cn } from "@/lib/utils";
import { SidebarNav } from "./sidebar-nav";
import { NotificationBell } from "./notification-bell";
import { CommandPalette } from "./command-palette";
import { AttendanceMovedDialog } from "./attendance-moved-dialog";
import { TourHost } from "@/components/tutorial/tour-host";
import { WelcomeDialog } from "@/components/tutorial/welcome-dialog";
import { logout } from "@/actions/auth";
import { roleLabel } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/supabase/database.types";
import type { RailAttention } from "@/lib/rail-attention";

function SidebarBody({
  collapsed,
  isExec,
  attention,
  pinned,
  onTogglePinned,
  onNavigate,
}: {
  collapsed: boolean;
  isExec: boolean;
  attention: Promise<RailAttention> | null;
  pinned?: boolean;
  onTogglePinned?: () => void;
  onNavigate?: () => void;
}) {
  return (
    <>
      <div className={cn("flex items-center gap-2 px-4 py-4", collapsed && "justify-center px-0")}>
        <Link
          href="/"
          prefetch={false}
          aria-label="180 Degrees Consulting, view public site"
          className="flex items-center gap-2 transition-opacity hover:opacity-75"
        >
          {collapsed ? (
            <Image src="/logo-icon.png" alt="" width={987} height={1006} className="h-7 w-auto" />
          ) : (
            <Image
              src="/logo-banner-light.svg"
              alt="180 Degrees Consulting UC Santa Cruz"
              width={1610}
              height={538}
              className="h-16 w-auto"
            />
          )}
          <NavPendingWatcher />
        </Link>
      </div>
      <SidebarNav isExec={isExec} collapsed={collapsed} attention={attention} pinned={pinned} onTogglePinned={onTogglePinned} onNavigate={onNavigate} />
    </>
  );
}

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function AppShell({
  name,
  role,
  isExec,
  showWelcome,
  showAttendanceNotice,
  railAttention,
  children,
}: {
  name: string;
  role: UserRole;
  isExec: boolean;
  showWelcome: boolean;
  showAttendanceNotice: boolean;
  /** Exec only: what is waiting in each admin place, as a promise so the page never waits for it. */
  railAttention: Promise<RailAttention> | null;
  children: React.ReactNode;
}) {
  const togglePinnedRef = useRef<() => void>(() => {});
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const pathname = usePathname();
  // Home is the assistant, full size, so the side panel is for every other page.
  const onHome = pathname === "/portal";
  const assistantShown = assistantOpen && !onHome;
  // The sidebar is always minimized at rest -- there's no pinned/expanded
  // state anymore. Hovering it reveals a floating full-width preview over
  // the page content; moving away snaps it back.
  const [expanded, setExpanded] = useState(false);
  // "Keep open" pins the rail at full width and moves the page over. Remembered on this device.
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved choice once after mount
      setPinned(window.localStorage.getItem("portal-rail-pinned") === "1");
    } catch {
      // Storage blocked: the rail simply starts slim.
    }
  }, []);
  useEffect(() => {
    togglePinnedRef.current = togglePinned;
  });
  function togglePinned() {
    setPinned((p) => {
      const next = !p;
      try {
        window.localStorage.setItem("portal-rail-pinned", next ? "1" : "0");
      } catch {
        // Not remembered; still works for this visit.
      }
      return next;
    });
    setExpanded(false);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
      if (e.key === "[" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
        if (!typing) {
          e.preventDefault();
          togglePinnedRef.current();
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setAssistantOpen((o) => !o);
      }
    }
    function onOpenRequest() {
      setCommandOpen(true);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("open-command-palette", onOpenRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("open-command-palette", onOpenRequest);
    };
  }, []);

  // ⌘K's "Ask the assistant": open the side panel (Home already is the assistant), then hand it the question.
  useEffect(() => {
    function onAsk(e: Event) {
      const text = (e as CustomEvent<{ text: string }>).detail?.text;
      if (!text) return;
      if (!onHome) setAssistantOpen(true);
      window.setTimeout(() => window.dispatchEvent(new CustomEvent("assistant-submit", { detail: { text } })), onHome ? 0 : 350);
    }
    window.addEventListener("ask-assistant", onAsk);
    return () => window.removeEventListener("ask-assistant", onAsk);
  }, [onHome]);

  return (
    <div className="flex h-svh">
      {/* One rail. At rest it is 72px and the page keeps its width. Pointing at it or tabbing into it opens it over the
          page (nothing shifts); "Keep open" pins it open and the page moves over. It closes again when the pointer
          leaves, focus leaves, you pick a page, or you press Esc. */}
      <aside
        aria-label="Navigation"
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        onFocus={() => setExpanded(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setExpanded(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setExpanded(false);
        }}
        className={cn("relative z-20 hidden min-h-0 shrink-0 transition-[width] duration-200 ease-out md:block", pinned ? "w-[248px]" : "w-[72px]")}
      >
        <div
          className={cn(
            "glass-sidebar absolute inset-y-0 left-0 flex min-h-0 flex-col overflow-hidden transition-[width,box-shadow] duration-200 ease-out",
            pinned || expanded ? "w-[248px]" : "w-[72px]",
            expanded && !pinned && "z-30 rounded-r-3xl shadow-2xl",
          )}
        >
          <SidebarBody
            collapsed={!(pinned || expanded)}
            isExec={isExec}
            attention={railAttention}
            pinned={pinned}
            onTogglePinned={togglePinned}
            onNavigate={() => setExpanded(false)}
          />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="z-10 flex h-16 shrink-0 items-center justify-between border-b bg-background px-4 md:px-10">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </Button>
          <Link
            href="/"
            prefetch={false}
            aria-label="180 Degrees Consulting, view public site"
            className="flex items-center md:hidden"
          >
            <Image
              src="/logo-banner-dark.svg"
              alt="180 Degrees Consulting UC Santa Cruz"
              width={1610}
              height={538}
              className="h-9 w-auto dark:hidden"
            />
            <Image
              src="/logo-banner-light.svg"
              alt="180 Degrees Consulting UC Santa Cruz"
              width={1610}
              height={538}
              className="hidden h-9 w-auto dark:block"
            />
            <NavPendingWatcher />
          </Link>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCommandOpen(true)}
            className="ml-2 hidden w-80 justify-start gap-2 border border-border bg-card font-medium text-muted-foreground hover:bg-muted md:flex"
          >
            <Search className="size-3.5" />
            Search...
            <kbd className="ml-auto rounded-md border border-border px-1.5 py-0.5 font-mono text-xs">
              ⌘K
            </kbd>
          </Button>

          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCommandOpen(true)}
              aria-label="Search"
              className="md:hidden"
            >
              <Search className="size-4.5" />
            </Button>
            {!onHome && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAssistantOpen((o) => !o)}
                aria-label={assistantShown ? "Close the assistant" : "Open the assistant"}
                aria-expanded={assistantShown}
                className="gap-2 px-2"
              >
                <Image src="/logo-icon.png" alt="" aria-hidden width={987} height={1006} className="h-6 w-auto" />
                <span className="hidden text-sm font-medium lg:inline">Assistant</span>
                <kbd className="hidden rounded-md border border-border px-1.5 py-0.5 font-mono text-xs text-muted-foreground xl:inline">⌘J</kbd>
              </Button>
            )}
            <NotificationBell />
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="ghost" className="gap-2 px-2">
                    <Avatar className="size-7">
                      <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                        {initials(name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden text-sm font-medium sm:inline">
                      {name}
                    </span>
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  <div className="font-medium">{name}</div>
                  <div className="text-xs font-normal text-muted-foreground">
                    {roleLabel(role)}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href="/portal/profile" />}>
                  My profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => logout()}>
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto p-4 md:px-10 md:py-8">{children}</main>
      </div>

      <AssistantDrawer
        open={assistantShown}
        onClose={() => setAssistantOpen(false)}
        firstName={name.split(" ")[0]}
        hint={isExec && pathname.startsWith("/portal/admin/finance") ? "Paste receipts, Venmo messages or a list of purchases and I'll draft the ledger entries for you to approve." : undefined}
      />

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 bg-sidebar p-0 text-sidebar-foreground">
          <SheetTitle className="px-4 py-4">
            <Image
              src="/logo-banner-light.svg"
              alt="180 Degrees Consulting UC Santa Cruz"
              width={1610}
              height={538}
              className="h-14 w-auto"
            />
          </SheetTitle>
          <SidebarNav isExec={isExec} onNavigate={() => setMobileOpen(false)} attention={railAttention} />
        </SheetContent>
      </Sheet>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} isExec={isExec} />
      <WelcomeDialog show={showWelcome} firstName={name.split(" ")[0]} />
      <Suspense fallback={null}>
        <TourHost />
      </Suspense>
      <AttendanceMovedDialog show={showAttendanceNotice && !showWelcome} />
    </div>
  );
}
