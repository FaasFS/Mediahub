import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Setup" };

export default async function Page() {
  if (await db.user.count()) redirect("/login");
  return <AuthForm mode="setup" />;
}
