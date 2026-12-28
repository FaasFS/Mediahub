"use client";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function SearchBar({ hero = false }: { hero?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const live = usePathname() === "/search";
  const current = live ? (params.get("q") ?? "") : "";
  const [value, setValue] = useState(current);
  const sent = useRef(current);
  const input = useRef<HTMLInputElement>(null);

  // Follow back/forward navigation without overwriting what is being typed.
  useEffect(() => {
    if (current !== sent.current) {
      sent.current = current;
      setValue(current);
    }
  }, [current]);

  // "/" focuses the search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (q: string) => {
    if (live && q.trim() === sent.current) return;
    sent.current = q.trim();
    const next = new URLSearchParams(live ? params : undefined);
    if (q.trim()) next.set("q", q.trim());
    else next.delete("q");
    if (live) router.replace(`/search?${next}`, { scroll: false });
    else router.push(`/search?${next}`);
  };

  useEffect(() => {
    if (!live || value.trim() === sent.current) return;
    const t = setTimeout(() => go(value), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, live]);

  return (
    <form role="search" onSubmit={(e) => { e.preventDefault(); go(value); }} className="relative w-full">
      <Search className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted", hero ? "left-5 size-6" : "left-3 size-4")} />
      <input
        ref={input} type="search" value={value} onChange={(e) => setValue(e.target.value)} autoFocus={hero || live}
        aria-label="Search movies, series and anime" placeholder="Search movies, series and anime" maxLength={120} autoComplete="off"
        className={cn(
          "w-full border border-line bg-surface text-ink placeholder:text-muted focus:border-accent focus:outline-none",
          hero ? "h-16 rounded-2xl pr-5 pl-14 text-lg" : "h-10 rounded-lg pr-3 pl-9 text-sm",
        )}
      />
    </form>
  );
}
