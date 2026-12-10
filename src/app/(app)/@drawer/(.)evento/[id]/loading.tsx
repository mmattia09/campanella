import { Spinner } from "@/components/ui";

export default function Loading() {
  return (
    <div className="flex justify-center py-16 text-muted">
      <Spinner className="size-6" />
    </div>
  );
}
