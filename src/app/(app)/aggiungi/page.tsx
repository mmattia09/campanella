import { QuickAdd } from "@/components/quick-add";
import { PageHeader } from "@/components/ui";
import { getColors, getSchedule } from "@/lib/config";
import { subjectsFrom } from "@/lib/event-model";
import { listEvents } from "@/lib/events";
import { addDays, isDateStr, todayRome } from "@/lib/time";

export const metadata = { title: "Aggiungi" };

export default async function AddPage({ searchParams }: { searchParams: Promise<{ data?: string; ore?: string; tipo?: string }> }) {
  const sp = await searchParams;
  const today = todayRome();
  // Subjects only help autocomplete: a Google hiccup must not block adding.
  const subjects = await listEvents(addDays(today, -21), addDays(today, 7))
    .then(subjectsFrom)
    .catch(() => []);
  const period = Number(sp.ore);
  return (
    <>
      <PageHeader title="Aggiungi" subtitle="Una verifica, una supplenza o un evento, su un'ora di scuola o in orario libero" />
      <QuickAdd
        schedule={getSchedule()}
        colors={getColors()}
        subjects={subjects}
        initialDate={isDateStr(sp.data) ? sp.data : today}
        initialPeriod={Number.isInteger(period) && period > 0 ? period : undefined}
        initialKind={sp.tipo === "evento" || sp.tipo === "supplenza" ? sp.tipo : "verifica"}
      />
    </>
  );
}
