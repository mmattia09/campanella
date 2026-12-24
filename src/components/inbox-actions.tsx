"use client";

import { Trash2 } from "lucide-react";
import { deleteInboxItem } from "@/app/actions";
import { toastError } from "./toast";
import { useAction } from "./use-action";
import { Spinner } from "./ui";

export function DeleteInboxButton({ id }: { id: string }) {
  const { pending, exec } = useAction();
  return (
    <button
      aria-label="Elimina"
      className="rounded-full p-2 text-muted active:bg-surface-2 hover:bg-surface-2"
      disabled={pending}
      onClick={() => confirm("Eliminare questo elemento dall'inbox?") && exec(() => deleteInboxItem(id), undefined, { onFail: toastError })}
    >
      {pending ? <Spinner /> : <Trash2 className="size-4" />}
    </button>
  );
}
