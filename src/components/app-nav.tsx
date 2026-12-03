"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Home, Inbox, ListChecks, Plus } from "lucide-react";

const TABS = [
  { href: "/", label: "Oggi", icon: Home },
  { href: "/calendario", label: "Calendario", icon: CalendarDays },
  { href: "/aggiungi", label: "Aggiungi", icon: Plus, primary: true },
  { href: "/compiti", label: "Compiti", icon: ListChecks },
  { href: "/inbox", label: "Inbox", icon: Inbox },
];

export function AppNav({ inboxCount }: { inboxCount: number }) {
  const path = usePathname();
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/90 backdrop-blur-lg">
      <ul className="mx-auto flex max-w-xl items-stretch justify-around px-2 pt-1.5">
        {TABS.map(({ href, label, icon: Icon, primary }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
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
