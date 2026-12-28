import { Film } from "lucide-react";
import Link from "next/link";
import type { SearchResult } from "@/lib/types";
import { cn, mediaPath } from "@/lib/utils";
import { KindBadge, posterState } from "./badges";

const DOT = { neutral: "bg-muted", accent: "bg-accent", anime: "bg-anime", ok: "bg-ok", info: "bg-info", bad: "bg-bad" };

export function PosterImage({ src, title, className }: { src: string | null; title: string; className?: string }) {
  return (
    <div className={cn("relative aspect-[2/3] overflow-hidden rounded-xl bg-raised", className)}>
      {src ? (
        // Provider CDNs already serve resized images, so no server-side optimiser is needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted"><Film className="size-6" />{title}</div>
      )}
    </div>
  );
}

export function PosterCard({ item, className }: { item: SearchResult; className?: string }) {
  const state = posterState(item.library, item.request);
  return (
    <Link href={mediaPath(item.id)} prefetch={false} className={cn("group block min-w-0", className)}>
      <div className="relative">
        <PosterImage src={item.poster} title={item.title} className="ring-1 ring-line transition duration-200 group-hover:ring-2 group-hover:ring-accent" />
        {state && (
          <span className="absolute inset-x-2 bottom-2 flex items-center gap-1.5 rounded-md bg-black/80 px-2 py-1 text-xs font-medium">
            <span className={cn("size-2 shrink-0 rounded-full", DOT[state.tone])} />{state.label}
          </span>
        )}
      </div>
      <p className="mt-2 truncate text-sm font-medium group-hover:text-accent" title={item.title}>{item.title}</p>
      <p className="mt-1 flex items-center gap-2 text-xs text-muted">
        <span className="tabular-nums">{item.year ?? "TBA"}</span><span>{item.type === "movie" ? "Movie" : "Series"}</span>
        <span className="ml-auto"><KindBadge level={item.anime.level} /></span>
      </p>
    </Link>
  );
}

export const PosterRow = ({ items }: { items: SearchResult[] }) => (
  <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 py-1 sm:-mx-6 sm:scroll-px-6 sm:px-6">
    {items.map((i) => <PosterCard key={i.id} item={i} className="w-36 shrink-0 snap-start sm:w-44" />)}
  </div>
);
