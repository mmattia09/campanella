import { QuickAdd } from "@/components/quick-add";
import { PageHeader } from "@/components/ui";
import { getColors, getSchedule } from "@/lib/config";
import { subjectsFrom } from "@/lib/event-model";
import { listEvents } from "@/lib/events";
import { addDays, isDateStr, isTimeStr, todayRome } from "@/lib/time";

export const metadata = { title: "Aggiungi" };

export default async function AddPage({ searchParams }: { searchParams: Promise<{ data?: string; ore?: string; tipo?: string; inizio?: string; fine?: string; materia?: string }> }) {
  const sp = await searchParams;
  const today = todayRome();
  // Subjects only help autocomplete: a Google hiccup must not block adding.
  const subjects = await listEvents(addDays(today, -21), addDays(today, 7))
    .then(subjectsFrom)
    .catch(() => []);
  // ?ore=3 or ?ore=2-3 (periods), or ?inizio=10:25&fine=11:15 (free time).
  const [from, to] = (sp.ore ?? "").split("-").map(Number);
  const period = (n: number | undefined) => (n !== undefined && Number.isInteger(n) && n > 0 ? n : undefined);
  const time = isTimeStr(sp.inizio) && isTimeStr(sp.fine) && sp.inizio < sp.fine ? { start: sp.inizio, end: sp.fine } : undefined;
  return (
    <>
      <PageHeader title="Aggiungi" subtitle="Una verifica, una supplenza o un evento, su un'ora di scuola o in orario libero" />
      <QuickAdd
        schedule={getSchedule()}
        colors={getColors()}
        subjects={subjects}
        initialDate={isDateStr(sp.data) ? sp.data : today}
        initialPeriod={period(from)}
        initialPeriodTo={period(to)}
        initialTime={time}
        initialSubject={sp.materia?.slice(0, 80)}
        initialKind={sp.tipo === "evento" || sp.tipo === "supplenza" ? sp.tipo : "verifica"}
      />
    </>
  );
}
