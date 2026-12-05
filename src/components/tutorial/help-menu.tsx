"use client";

import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HelpCircle } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { reopenChecklist } from "@/actions/tutorial";
import { tourForPath, tourHref } from "@/lib/tours";

/** The "?" at the bottom of the sidebar: tour this page, reopen the checklist, or find a person. */
export function HelpMenu({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const tour = tourForPath(pathname);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex size-7 items-center justify-center rounded-md text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
            aria-label="Help"
          >
            <HelpCircle className="size-4" />
          </button>
        }
      />
      <DropdownMenuContent side="right" align="end">
        <DropdownMenuLabel>Help</DropdownMenuLabel>
        <DropdownMenuItem
          disabled={!tour}
          onClick={() => {
            if (!tour) return;
            onNavigate?.();
            // A project page's tour opens in place; the others have a fixed address.
            router.push(tour === "project" ? `${pathname}?tour=project` : tourHref(tour));
          }}
        >
          {tour ? "Tour this page" : "No tour for this page"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            startTransition(async () => {
              await reopenChecklist();
              onNavigate?.();
              router.push("/portal");
            })
          }
        >
          Reopen &quot;Get set up&quot;
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div className="max-w-56 px-2 py-1.5 text-xs text-muted-foreground">
          Need a person? Ask in Slack or email an exec.
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
