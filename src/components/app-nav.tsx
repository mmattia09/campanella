"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { RefreshButton } from "./calendar-sync";
import { isDateStr, startOfWeek, todayRome } from "@/lib/time";
import { Bell, CalendarDays, Home, Inbox, ListChecks, Plus, Settings } from "lucide-react";

const TABS = [
  { href: "/", label: "Oggi", icon: Home },
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
  { href: "/aggiungi", label: "Aggiungi", icon: Plus, primary: true },
  { href: "/compiti", label: "Compiti", icon: ListChecks },
  { href: "/inbox", label: "Inbox", icon: Inbox },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

/** Where "Aggiungi" goes: from another day or week of the calendar, on that day (or that Monday). */
function useAddHref(): string {
  const path = usePathname();
  const params = useSearchParams();
  const date = params.get("data");
  if (path !== "/calendario" || !isDateStr(date)) return "/aggiungi";
  const today = todayRome();
  const day = params.get("vista") === "giorno" ? date : startOfWeek(date) === startOfWeek(today) ? today : startOfWeek(date);
  return day === today ? "/aggiungi" : `/aggiungi?data=${day}`;
}

/** Bottom tab bar on phones and tablets. */
export function AppNav({ inboxCount }: { inboxCount: number }) {
  const path = usePathname();
  const add = useAddHref();
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/90 backdrop-blur-lg lg:hidden">
      <ul className="mx-auto flex max-w-xl items-stretch justify-around px-2 pt-1.5">
        {TABS.map(({ href, label, icon: Icon, primary }) => {
          const active = isActive(path, href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={primary ? add : href}
                className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1 text-[11px] font-medium ${active ? "text-accent" : "text-muted"}`}
                aria-current={active ? "page" : undefined}
              >
                {primary ? (
                  <span className="-mt-0.5 flex size-8 items-center justify-center rounded-full bg-accent text-accent-text">
                    <Icon className="size-5" strokeWidth={2.5} />
                  </span>
                ) : (
                  <Icon className="size-6" strokeWidth={active ? 2.3 : 1.8} />
                )}
                {label}
                {href === "/inbox" && inboxCount > 0 && (
                  <span className="absolute right-[calc(50%-22px)] top-0 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 text-accent-text">
                    {inboxCount}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Sidebar on large screens: the same destinations, plus settings. */
export function SideNav({ inboxCount, calendarName }: { inboxCount: number; calendarName: string }) {
  const path = usePathname();
  const add = useAddHref();
  const items = [...TABS.filter((t) => !t.primary), { href: "/impostazioni", label: "Impostazioni", icon: Settings }];
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface px-3 py-5 lg:flex">
      <Link href="/" className="mb-6 flex items-center gap-2.5 px-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-text">
          <Bell className="size-4" strokeWidth={2.5} />
        </span>
        <span className="min-w-0">
          <span className="block text-[15px] font-bold leading-tight">Campanella</span>
          <span className="block truncate text-xs text-muted">{calendarName}</span>
        </span>
      </Link>
      <Link href={add} className="btn-primary mb-4 w-full">
        <Plus className="size-4" strokeWidth={2.5} /> Aggiungi
      </Link>
      <ul className="space-y-0.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] font-medium transition ${
                  active ? "bg-accent-soft text-accent" : "text-muted hover:bg-surface-2 hover:text-text"
                }`}
              >
                <Icon className="size-5" strokeWidth={active ? 2.3 : 1.8} />
                <span className="flex-1">{label}</span>
                {href === "/inbox" && inboxCount > 0 && (
                  <span className="min-w-5 rounded-full bg-accent px-1.5 text-center text-xs leading-5 text-accent-text">{inboxCount}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto">
        <RefreshButton label />
      </div>
    </aside>
  );
}
