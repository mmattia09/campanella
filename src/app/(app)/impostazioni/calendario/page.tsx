import { GoogleProblem } from "@/components/google-problem";
import { CalendarList } from "@/components/settings";
import { PageHeader } from "@/components/ui";
import { getCalendar } from "@/lib/config";
import { listCalendars } from "@/lib/events";
import { load } from "@/lib/load";

export const metadata = { title: "Calendario della scuola" };

export default async function ChooseCalendarPage() {
  const result = await load(listCalendars);
  return (
    <>
      <PageHeader title="Calendario" subtitle="Scegli il calendario Google dedicato alla scuola" />
      {result.ok ? <CalendarList calendars={result.data} current={getCalendar()?.id} /> : <GoogleProblem failure={result} />}
      <p className="mt-3 px-1 text-xs text-muted">Compaiono solo i calendari su cui puoi scrivere.</p>
    </>
  );
}
