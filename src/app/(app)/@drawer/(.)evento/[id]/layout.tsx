import { Drawer } from "@/components/drawer";

/** The drawer stays mounted while its content loads, so it slides in once. */
export default function EventDrawerLayout({ children }: { children: React.ReactNode }) {
  return <Drawer>{children}</Drawer>;
}
