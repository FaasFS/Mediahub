import { AdminNav } from "@/components/admin-nav";
import { PasswordForm } from "@/components/admin-forms";
import { requireUser } from "@/server/auth";

export const metadata = { title: "Account" };
export default async function Page() {
  const user = await requireUser();
  return <div className="space-y-6"><h1 className="text-2xl font-semibold tracking-tight">{user.username}</h1>{user.role === "ADMIN" && <AdminNav />}<PasswordForm /></div>;
}
