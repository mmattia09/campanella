import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { Bell, Settings } from "lucide-react";
import { Suspense } from "react";
import { AppNav, SideNav } from "@/components/app-nav";
import { CalendarSync, RefreshButton } from "@/components/calendar-sync";
import { DrawerShell } from "@/components/drawer";
import { Toaster } from "@/components/toast";
import { eventsVersion } from "@/lib/events";
import { getCalendar } from "@/lib/config";
import { googleStatus } from "@/lib/google";
import { countInbox } from "@/lib/inbox";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children, drawer }: { children: React.ReactNode; drawer: React.ReactNode }) {
  await requireUser();
  const status = googleStatus();
  const path = (await headers()).get("x-pathname") ?? "";
  const calendar = getCalendar();
  if (!calendar && status === "ok" && !path.startsWith("/impostazioni")) redirect("/impostazioni/calendario");

  return (
    <div className="pt-safe min-h-dvh pb-28 lg:pb-12 lg:pl-60">
      <SideNav inboxCount={countInbox()} calendarName={calendar?.name ?? "Nessun calendario"} />
      {/* Narrow pages by default; [data-wide] gets a desktop's width, [data-full] all of it (on tablets too). */}
      <div className="mx-auto max-w-xl md:px-3 md:has-[[data-wide]]:max-w-3xl md:has-[[data-full]]:max-w-none lg:max-w-3xl lg:px-8 lg:pt-8 lg:has-[[data-wide]]:max-w-7xl lg:has-[[data-full]]:max-w-none">
        <div className="flex items-center justify-between px-4 pb-1 pt-3 lg:hidden">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-muted">
            <span className="flex size-6 items-center justify-center rounded-md bg-accent text-accent-text">
              <Bell className="size-3.5" strokeWidth={2.5} />
            </span>
            {calendar?.name ?? "Campanella"}
          </Link>
          <span className="flex items-center">
            <RefreshButton />
            <Link href="/impostazioni" className="rounded-full p-2 text-muted active:bg-surface-2 hover:bg-surface-2" aria-label="Impostazioni">
              <Settings className="size-5" />
            </Link>
          </span>
        </div>
        {status !== "ok" && (
          <div className="mx-4 mb-3 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">
            {status === "invalid" ? "Il collegamento con Google è scaduto." : "Google non è collegato."}{" "}
            <a href="/api/auth/login" className="font-semibold text-accent underline">
              Ricollega
            </a>
          </div>
        )}
        <main className="px-4">{children}</main>
      </div>
      <AppNav inboxCount={countInbox()} />
      <DrawerShell>{drawer}</DrawerShell>
      <Toaster>
        {calendar && status === "ok" && (
          <Suspense>
            <CalendarSync version={eventsVersion()} />
          </Suspense>
        )}
      </Toaster>
    </div>
  );
}
