import { EventDetail } from "@/components/event-detail";

/** An event opened from inside the app: in the drawer, over the page it came from. */
export default async function EventInDrawer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventDetail id={decodeURIComponent(id)} />;
}
