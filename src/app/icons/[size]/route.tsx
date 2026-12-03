import { ImageResponse } from "next/og";
import { IconArt } from "@/lib/icon-art";

const SIZES = new Set([192, 512]);

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const maskable = size.endsWith("-maskable");
  const n = Number(size.replace("-maskable", ""));
  if (!SIZES.has(n)) return new Response("Not found", { status: 404 });
  return new ImageResponse(<IconArt size={n} rounded={!maskable} />, {
    width: n,
    height: n,
    headers: { "Cache-Control": "public, max-age=604800, immutable" },
  });
}
