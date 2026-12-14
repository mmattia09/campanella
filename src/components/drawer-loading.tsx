import { Spinner } from "@/components/ui";

/** Spinner in the drawer while its page loads. */
export default function DrawerLoading() {
  return (
    <div className="flex justify-center py-16 text-muted">
      <Spinner className="size-6" />
    </div>
  );
}
