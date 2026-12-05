"use client";

import { useEffect } from "react";

/**
 * Closes a side panel when Escape is pressed. Does nothing while a dialog, menu or dropdown is open (Escape belongs
 * to that first) or when focus is in a field being edited with a picker open.
 */
export function useEscapeToClose(onClose: () => void) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
}
