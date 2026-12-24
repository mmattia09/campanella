"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useDrawer } from "./drawer";
import { keepDraft, pageKey, readKeptDraft } from "./saves";

/**
 * What was typed in a form of the drawer, kept when it is closed without
 * saving and given back when the same form is opened again. Only in the
 * drawer, which is never part of the server's HTML: elsewhere the first render
 * has to match it.
 */
export function useKeptDraft<T>(): { kept: T | null; keep: (data: T | null) => void } {
  const url = pageKey(usePathname(), useSearchParams().toString());
  const inDrawer = !!useDrawer();
  const [kept] = useState(() => (inDrawer ? readKeptDraft<T>(url) : null));
  const keep = useCallback((data: T | null) => keepDraft(url, data), [url]);
  return { kept, keep };
}

/** Keep `data` up to date while there is something in it worth keeping. */
export function useKeepTyped<T>(keep: (data: T | null) => void, data: T, typed: boolean) {
  const json = JSON.stringify(data);
  useEffect(() => {
    keep(typed ? (JSON.parse(json) as T) : null);
  }, [keep, json, typed]);
}
