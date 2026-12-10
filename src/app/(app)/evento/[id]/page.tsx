import { EventDetail } from "@/components/event-detail";

export const metadata = { title: "Evento" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventDetail id={decodeURIComponent(id)} />;
}
