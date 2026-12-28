import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/server/auth";

export const metadata = { title: "Administration" };

export default async function Layout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return <div className="space-y-6"><h1 className="text-2xl font-semibold tracking-tight">Administration</h1><AdminNav />{children}</div>;
}
