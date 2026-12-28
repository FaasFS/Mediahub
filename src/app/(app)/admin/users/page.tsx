import { NewUserForm, UserActions } from "@/components/admin-forms";
import { Badge } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { db } from "@/server/db";

export default async function Page() {
  const me = await requireAdmin();
  const users = await db.user.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, username: true, role: true, disabled: true, _count: { select: { requests: true } } } });
  return (
    <div className="max-w-4xl space-y-6">
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="flex items-center gap-2 text-sm"><b className="font-medium">{u.username}</b><Badge tone={u.role === "ADMIN" ? "accent" : "neutral"}>{u.role === "ADMIN" ? "Administrator" : "User"}</Badge>{u.disabled && <Badge tone="bad">Disabled</Badge>}<span className="text-muted">{u._count.requests} requests</span></span>
            <UserActions id={u.id} username={u.username} role={u.role} disabled={u.disabled} self={u.id === me.id} />
          </li>
        ))}
      </ul>
      <NewUserForm />
    </div>
  );
}
