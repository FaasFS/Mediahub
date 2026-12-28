"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [["/admin", "Instances"], ["/admin/keys", "API keys"], ["/admin/settings", "Approval and quality"], ["/admin/notifications", "Notifications"], ["/admin/routing", "Routing"], ["/admin/users", "Users"], ["/admin/audit", "Audit log"], ["/account", "Your password"]] as const;

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Administration" className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
      {TABS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={cn("border-b-2 border-transparent px-3 py-2.5 text-sm whitespace-nowrap text-muted hover:text-ink", path === href && "border-accent text-ink")}>{label}</Link>)}
    </nav>
  );
}
