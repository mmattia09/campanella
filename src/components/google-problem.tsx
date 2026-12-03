"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Link from "next/link";
import { CalendarCog, CloudOff, KeyRound, RefreshCw } from "lucide-react";
import type { Failure } from "@/lib/load";
import { Spinner } from "./ui";

/** What a page shows when Google Calendar can't be read. */
export function GoogleProblem({ failure }: { failure: Failure }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const reconnect = failure.kind === "reconnect";
  if (failure.kind === "setup") {
    return (
      <div className="card flex flex-col items-center gap-3 p-6 text-center">
        <CalendarCog className="size-8 text-muted" />
        <p className="font-semibold">Manca il calendario della scuola</p>
        <p className="text-sm text-muted">{failure.message}</p>
        <Link href="/impostazioni/calendario" className="btn-primary">
          Scegli il calendario
        </Link>
      </div>
    );
  }
  const Icon = reconnect ? KeyRound : CloudOff;
  return (
    <div className="card flex flex-col items-center gap-3 p-6 text-center">
      <Icon className="size-8 text-muted" />
      <p className="font-semibold">{reconnect ? "Google va ricollegato" : "Google Calendar non risponde"}</p>
      <p className="text-sm text-muted">{failure.message}</p>
      {reconnect ? (
        <a href="/api/auth/login" className="btn-primary">
          Ricollega Google
        </a>
      ) : (
        <button className="btn-secondary" disabled={pending} onClick={() => start(() => router.refresh())}>
          {pending ? <Spinner /> : <RefreshCw className="size-4" />} Riprova
        </button>
      )}
    </div>
  );
}
