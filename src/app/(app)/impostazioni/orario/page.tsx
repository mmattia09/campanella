import { ScheduleEditor } from "@/components/settings";
import { PageHeader } from "@/components/ui";
import { getSchedule, hasSchedule } from "@/lib/config";

export const metadata = { title: "Orario" };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ primo?: string }> }) {
  const { primo } = await searchParams;
  return (
    <>
      <PageHeader title="Orario" subtitle="Ingresso, uscita e fasce delle ore, giorno per giorno" />
      <ScheduleEditor initial={getSchedule()} first={!!primo && !hasSchedule()} />
    </>
  );
}
