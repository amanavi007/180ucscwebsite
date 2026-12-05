"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { clampStep, type TourStop } from "@/lib/tours";

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const CALLOUT_WIDTH = 300;
const GAP = 16;

function findTarget(target: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
}

/**
 * A spotlight tour of the current page: a box-shadow ring dims everything except one `data-tour` element while a
 * callout explains it. Unlike the old sidebar tour, clicking outside does nothing; only Pause, Escape or finishing
 * ends it, so one stray click cannot throw the tour away.
 */
export function PageTour({
  stops,
  run,
  onPause,
  onFinish,
}: {
  stops: TourStop[];
  run: boolean;
  onPause: () => void;
  onFinish: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const step = stops[clampStep(index, stops.length)];
  const isLast = index >= stops.length - 1;

  useEffect(() => {
    if (!run || !step) return;
    const el = findTarget(step.target);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });

    function measure() {
      const r = el!.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    }
    measure();
    // Smooth scrolling moves the target after the first measure, so re-measure while it settles.
    const timer = window.setInterval(measure, 150);
    const stop = window.setTimeout(() => window.clearInterval(timer), 900);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [run, step]);

  function next() {
    if (isLast) onFinish();
    else setIndex((i) => clampStep(i + 1, stops.length));
  }

  function back() {
    setIndex((i) => clampStep(i - 1, stops.length));
  }

  useEffect(() => {
    if (!run) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onPause();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, index, stops]);

  if (!run || !step || !rect) return null;

  const left = Math.max(16, Math.min(rect.left + rect.width + GAP, window.innerWidth - CALLOUT_WIDTH - 16));
  const below = rect.top + rect.height + GAP;
  // Prefer beside the target; when it spans the page width, drop under it, and above it if there is no room below.
  const besideFits = rect.left + rect.width + GAP + CALLOUT_WIDTH + 16 <= window.innerWidth;
  const top = besideFits
    ? Math.min(Math.max(rect.top, 16), window.innerHeight - 220)
    : Math.min(below, window.innerHeight - 220);
  const calloutLeft = besideFits ? left : Math.max(16, Math.min(rect.left, window.innerWidth - CALLOUT_WIDTH - 16));

  return (
    <>
      <div
        className="pointer-events-none fixed z-40 rounded-xl transition-all duration-200"
        style={{
          top: rect.top - 4,
          left: rect.left - 4,
          width: rect.width + 8,
          height: rect.height + 8,
          boxShadow: "0 0 0 9999px rgba(20, 48, 26, 0.55)",
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label={`${step.title}, step ${index + 1} of ${stops.length}`}
        className="fixed z-50 max-h-[60dvh] overflow-auto rounded-[18px] border border-border-strong bg-popover p-4 text-popover-foreground shadow-lg transition-all duration-200"
        style={{ top, left: calloutLeft, width: CALLOUT_WIDTH }}
      >
        <Badge variant="info">
          {index + 1} of {stops.length}
        </Badge>
        <p className="mt-2 font-heading text-base">{step.title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            onClick={onPause}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Pause
          </button>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <Button variant="ghost" size="sm" onClick={back}>
                Back
              </Button>
            )}
            <Button size="sm" onClick={next}>
              {isLast ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
