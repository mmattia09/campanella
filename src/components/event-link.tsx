"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";

/**
 * A link to an event that is prefetched on hover or touch, not as soon as it
 * shows: a week holds dozens of events, and prefetching them all on screen
 * meant dozens of requests per week viewed.
 */
export function EventLink({ id, ...props }: Omit<ComponentProps<typeof Link>, "href" | "prefetch"> & { id: string }) {
  const router = useRouter();
  const href = `/evento/${encodeURIComponent(id)}`;
  const warm = () => router.prefetch(href);
  return <Link {...props} href={href} prefetch={false} onMouseEnter={warm} onTouchStart={warm} />;
}
