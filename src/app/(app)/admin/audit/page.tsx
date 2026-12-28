import { requireAdmin } from "@/server/auth";
import { db } from "@/server/db";

export default async function Page() {
  await requireAdmin();
  const rows = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[48rem] text-left text-sm">
        <thead className="text-xs text-muted"><tr><th className="p-3 font-medium">Time (UTC)</th><th className="p-3 font-medium">Who</th><th className="p-3 font-medium">Action</th><th className="p-3 font-medium">Target</th><th className="p-3 font-medium">Details</th></tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="align-top">
              <td className="p-3 whitespace-nowrap text-muted tabular-nums">{r.createdAt.toISOString().slice(0, 19).replace("T", " ")}</td>
              <td className="p-3">{r.actor}</td><td className="p-3 whitespace-nowrap">{r.action}</td><td className="p-3 text-muted">{r.target}</td>
              <td className="max-w-md p-3 font-mono text-xs break-words text-muted">{r.detail ? JSON.stringify(r.detail) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
