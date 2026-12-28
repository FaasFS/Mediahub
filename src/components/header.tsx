"use client";
import { Bell, LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ago, api, cn } from "@/lib/utils";
import { SearchBar } from "./search-bar";
import { Button } from "./ui";

interface Item { id: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }

export function Header({ user, pending }: { user: { username: string; role: string }; pending: number }) {
  const path = usePathname();
  const router = useRouter();
  const admin = user.role === "ADMIN";
  const nav = [["/", "Home"], ["/search", "Browse"], ["/library", "Library"], ["/requests", "Requests"]] as const;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
        <Link href="/" className="text-base font-semibold tracking-tight">Media<span className="text-accent">Hub</span></Link>
        <nav className="no-scrollbar order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
          {nav.map(([href, label]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={cn("rounded-lg px-3 py-1.5 text-sm text-muted hover:text-ink", path === href && "bg-raised text-ink")}>
              {label}
              {href === "/requests" && pending > 0 && <span className="ml-2 rounded-full bg-accent px-1.5 text-xs font-semibold text-black tabular-nums">{pending}</span>}
            </Link>
          ))}
        </nav>
        {path !== "/" && <div className="order-4 w-full md:order-none md:mx-auto md:max-w-xl md:flex-1"><SearchBar /></div>}
        <div className="ml-auto flex items-center">
          <Notifications />
          <Button asChild variant="ghost" size="icon"><Link href={admin ? "/admin" : "/account"} aria-label={admin ? "Administration" : "Account"}><Settings /></Link></Button>
          <Button variant="ghost" size="icon" aria-label={`Sign out ${user.username}`} title={`Sign out ${user.username}`}
            onClick={async () => { await api("/auth/logout", "POST").catch(() => {}); router.replace("/login"); router.refresh(); }}><LogOut /></Button>
        </div>
      </div>
    </header>
  );
}

function Notifications() {
  const [data, setData] = useState<{ items: Item[]; unread: number }>({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = () => { if (!document.hidden) api<typeof data>("/notifications").then(setData, () => {}); };
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const toggle = () => {
    setOpen(!open);
    if (!open && data.unread) api("/notifications", "POST").then(() => setData((d) => ({ ...d, unread: 0 })), () => {});
  };

  return (
    <div ref={box} className="relative">
      <Button variant="ghost" size="icon" onClick={toggle} aria-expanded={open} aria-label={data.unread ? `Notifications, ${data.unread} unread` : "Notifications"}>
        <Bell />
        {data.unread > 0 && <span className="absolute top-0.5 right-0 min-w-4 rounded-full bg-accent px-1 text-[10px] leading-4 font-bold text-black">{data.unread > 99 ? "99+" : data.unread}</span>}
      </Button>
      {open && (
        <div className="fixed inset-x-4 top-16 z-40 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96">
          {data.items.length === 0 && <p className="p-6 text-center text-sm text-muted">No notifications yet.</p>}
          {data.items.map((n) => (
            <Link key={n.id} href={n.link ?? "/requests"} onClick={() => setOpen(false)} className="block border-b border-line px-4 py-3 last:border-0 hover:bg-raised">
              <p className="text-sm font-medium">{n.title}</p>
              <p className="mt-0.5 text-xs text-muted">{n.body}</p>
              <p className="mt-1 text-xs text-muted/80">{ago(n.createdAt)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
