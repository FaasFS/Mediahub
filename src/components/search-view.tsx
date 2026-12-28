"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { SearchResult } from "@/lib/types";
import { api } from "@/lib/utils";
import { PosterCard } from "./poster";
import { Button, Empty, Input, Notice, Select } from "./ui";

interface Page { results: SearchResult[]; warnings: string[]; hasMore: boolean }

const LANGUAGES = [["en", "English"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"], ["nl", "Dutch"], ["fr", "French"], ["de", "German"], ["es", "Spanish"], ["it", "Italian"], ["hi", "Hindi"], ["sv", "Swedish"], ["da", "Danish"]];
const GENRES = ["Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy", "Horror", "Mystery", "Romance", "Science Fiction", "Thriller", "War", "Western"];

export function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const key = params.toString();
  const [state, setState] = useState<{ key: string; page: number; data: Page } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError("");
    api<Page>(`/search?${key}`, "GET", undefined, abort.signal)
      .then((data) => { setState({ key, page: 1, data }); setLoading(false); })
      .catch((e: Error) => { if (!abort.signal.aborted) { setError(e.message); setLoading(false); } });
    return () => abort.abort();
  }, [key]);

  const more = async () => {
    if (!state) return;
    setLoading(true);
    try {
      const p = new URLSearchParams(key);
      p.set("page", String(state.page + 1));
      const next = await api<Page>(`/search?${p}`);
      setState((s) => {
        if (!s || s.key !== key) return s; // the search changed meanwhile
        const seen = new Set(s.data.results.map((r) => r.id));
        return { key, page: s.page + 1, data: { ...next, results: [...s.data.results, ...next.results.filter((r) => !seen.has(r.id))] } };
      });
    } catch (e) { setError((e as Error).message); }
    setLoading(false);
  };

  const set = (name: string, value: string) => {
    const p = new URLSearchParams(key);
    if (value) p.set(name, value); else p.delete(name);
    router.replace(`/search?${p}`, { scroll: false });
  };
  const filter = (name: string, label: string, options: string[][]) => (
    <Select aria-label={label} value={params.get(name) ?? ""} onChange={(e) => set(name, e.target.value)} className="w-auto">
      <option value="">{label}</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </Select>
  );
  const q = params.get("q");
  const filtered = [...params.keys()].some((k) => k !== "q");

  return (
    <div className="space-y-6">
      <h1 className="sr-only">{q ? `Results for ${q}` : "Browse"}</h1>
      <div className="flex flex-wrap items-center gap-2">
        {filter("type", "Movies and series", [["movie", "Movies"], ["tv", "Series"]])}
        {filter("anime", "Anime and regular", [["anime", "Anime"], ["regular", "Regular"]])}
        {filter("genre", "All genres", GENRES.map((g) => [g, g]))}
        {filter("language", "All languages", LANGUAGES)}
        {filter("status", "Any status", [["available", "Available"], ["requested", "Requested"], ["missing", "Not in library"]])}
        <Input key={params.get("year") ?? ""} type="number" min={1880} max={2100} placeholder="Year" aria-label="Release year" className="w-24"
          defaultValue={params.get("year") ?? ""} onBlur={(e) => set("year", e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") set("year", e.currentTarget.value); }} />
        {filtered && <Button variant="ghost" onClick={() => router.replace(q ? `/search?q=${encodeURIComponent(q)}` : "/search")}>Clear filters</Button>}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {state && state.data.warnings.length > 0 && <Notice>Some sources did not respond, so results may be incomplete. {state.data.warnings.join(" ")}</Notice>}
      {!state && loading && (
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]" aria-label="Loading">
          {Array.from({ length: 12 }, (_, i) => <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-raised" />)}
        </div>
      )}
      {state && !error && (state.data.results.length ? (
        <div className={`grid grid-cols-2 gap-x-4 gap-y-6 transition-opacity sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] ${state.key !== key ? "opacity-50" : ""}`}>
          {state.data.results.map((r) => <PosterCard key={r.id} item={r} />)}
        </div>
      ) : (
        !loading && <Empty>{filtered ? "Nothing matches these filters. Try removing one." : "No titles found. Check the spelling, or try the original title."}</Empty>
      ))}
      {state?.data.hasMore && !error && <div className="text-center"><Button variant="secondary" onClick={more} disabled={loading}>Load more</Button></div>}
    </div>
  );
}
