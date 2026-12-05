"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { markTourSeen } from "@/actions/tutorial";
import { resolveStops, TOURS, type TourStop } from "@/lib/tours";
import type { TourKey } from "@/lib/tutorial";
import { PageTour } from "./page-tour";

/**
 * Runs the tour named by `?tour=` on the page the member is looking at. Mounted once in the app shell, so a
 * checklist button or the Help menu only has to link to `<page>?tour=<key>`.
 */
export function TourHost() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("tour");
  const key = raw && raw in TOURS ? (raw as TourKey) : null;
  const [stops, setStops] = useState<TourStop[]>([]);

  useEffect(() => {
    if (!key) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears stops when the ?tour= parameter goes away
      setStops([]);
      return;
    }
    // Wait a frame so the page has mounted its data-tour elements, then keep only the stops that exist.
    const frame = requestAnimationFrame(() => {
      const found = resolveStops(TOURS[key].stops, (t) => document.querySelector(`[data-tour="${t}"]`) !== null);
      if (found.length === 0) {
        // Nothing to show on this page (an empty board, say). Count it as seen so the checklist never stalls.
        void markTourSeen(key);
        router.replace("/portal");
        return;
      }
      setStops(found);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, router]);

  if (!key) return null;

  return (
    <PageTour
      key={key}
      stops={stops}
      run={stops.length > 0}
      onPause={() => router.replace("/portal")}
      onFinish={() => {
        void markTourSeen(key);
        router.replace("/portal");
      }}
    />
  );
}
