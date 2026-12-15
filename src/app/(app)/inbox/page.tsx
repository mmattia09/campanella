import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { DeleteInboxButton } from "@/components/inbox-actions";
import { Empty, PageHeader, SubjectTag } from "@/components/ui";
import { listInbox } from "@/lib/inbox";
import { formatDateShort, formatHours, relativeDay, toRome } from "@/lib/time";

export const metadata = { title: "Inbox" };

export default function InboxPage() {
  const items = listInbox();
  return (
    <div className="space-y-4">
      <PageHeader title="Inbox" subtitle="Compiti salvati al volo, da sistemare nel calendario" />
      {items.length === 0 ? (
        <Empty>
          Inbox vuota. Aggiungi compiti al volo con un Comando Rapido:{" "}
          <Link href="/impostazioni#api" className="text-accent underline">
            come si fa
          </Link>
          .
        </Empty>
      ) : (
        <div className="card divide-y divide-border">
          {items.map((i) => (
            <div key={i.id} className="flex items-center gap-1 pr-2">
              <Link href={`/inbox/${i.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 active:bg-surface-2 transition-colors hover:bg-surface-2">
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="flex min-w-0 items-center gap-2">
                    {i.subject && <SubjectTag subject={i.subject} />}
                    <span className="min-w-0 truncate font-medium">{i.title}</span>
                  </span>
                  <span className="flex flex-wrap gap-x-2 text-[13px] text-muted">
                    {i.due && <span>per {formatDateShort(i.due)}</span>}
                    {i.hours ? <span>{formatHours(i.hours)}</span> : null}
                    <span>aggiunto {relativeDay(toRome(i.created_at).date)}</span>
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted" />
              </Link>
              <DeleteInboxButton id={i.id} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
