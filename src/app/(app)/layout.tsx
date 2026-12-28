import { Suspense, type ReactNode } from "react";
import { Header } from "@/components/header";
import { requireUser } from "@/server/auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const pending = user.role === "ADMIN" ? await db.request.count({ where: { status: "PENDING" } }) : 0;
  return (
    <>
      <Suspense><Header user={user} pending={pending} /></Suspense>
      <main className="mx-auto max-w-[1600px] px-4 pt-6 pb-16 sm:px-6">{children}</main>
    </>
  );
}
