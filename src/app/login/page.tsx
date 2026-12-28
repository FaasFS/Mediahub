import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { currentUser } from "@/server/auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function Page() {
  if (await currentUser()) redirect("/");
  if (!(await db.user.count())) redirect("/setup");
  return <AuthForm mode="login" />;
}
