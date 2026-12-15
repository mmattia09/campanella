"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { dropDraft, pageKey, peekFailedDraft } from "./saves";

/**
 * A form opened again after its save failed (CalendarSync brings it back):
 * what was typed, and why the save failed. Read once, on mount, by the
 * router's address: while a navigation renders, `location` still holds the
 * page being left.
 */
export function useFailedDraft<T>(): { data: T; message: string } | null {
  const url = pageKey(usePathname(), useSearchParams().toString());
  const [draft] = useState(() => (typeof window === "undefined" ? null : peekFailedDraft<T>(url)));
  useEffect(() => {
    if (draft) dropDraft(url);
  }, [draft, url]);
  return draft;
}
