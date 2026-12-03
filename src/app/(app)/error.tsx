"use client";

import { RefreshCw } from "lucide-react";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mt-6 flex flex-col items-center gap-3 p-6 text-center">
      <p className="font-semibold">Qualcosa è andato storto</p>
      <p className="text-sm text-muted">Può essere Google Calendar che non risponde o un problema temporaneo.</p>
      <button className="btn-secondary" onClick={reset}>
        <RefreshCw className="size-4" /> Riprova
      </button>
    </div>
  );
}
