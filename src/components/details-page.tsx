import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ACTIVE_STATUSES, resolutionLabel, type AnimeClassification, type MediaKind, type QualityRecommendation, type StatusName } from "@/lib/types";
import { listInstances } from "@/server/arr/instances";
import { requireUser } from "@/server/auth";
import { db } from "@/server/db";
import { UpstreamError, AppError, messageOf } from "@/server/errors";
import { getDetails, libraryFor } from "@/server/metadata/service";
import { advisor } from "@/server/quality/advisor";
import { recommendFor } from "@/server/quality/service";
import { enqueueMaintenance } from "@/server/queue";
import { decideRoute } from "@/server/routing/route";
import { getSettings } from "@/server/settings";
import { KindBadge, LEVEL_LABEL, QualityBadge } from "./badges";
import { PosterImage } from "./poster";
import { ClassificationEditor, RequestPanel, SourceSpecEditor } from "./request-panel";
import { SeasonList } from "./season-list";
import { Badge, Card, Notice } from "./ui";

const FACT = { verified: ["Verified", "ok"], estimated: ["Estimate", "accent"], unknown: ["Unknown", "neutral"] } as const;
const CONFIDENCE = { high: "High confidence: based on a confirmed master", medium: "Medium confidence: a 4K release is listed, the master is not confirmed", low: "Low confidence: estimated from era, format and genre" };

function Quality({ rec, children }: { rec: QualityRecommendation; children?: ReactNode }) {
  return (
    <Card>
      <h2 className="text-sm font-medium text-muted">Recommended quality</h2>
      <p className="mt-1 text-3xl font-semibold tracking-tight">{resolutionLabel(rec.resolution)}</p>
      <p className="mt-2 text-sm">{rec.headline}</p>
      <div className="mt-4">
        <div className="relative h-2 rounded-full bg-raised" role="img" aria-label={`4K value ${rec.score} of 100, 4K is recommended from ${rec.threshold}`}>
          <div className="h-full rounded-full bg-accent" style={{ width: `${rec.score}%` }} />
          <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: `${rec.threshold}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">4K value {rec.score} of 100. The marker at {rec.threshold} is where 4K is recommended.</p>
      </div>
      {rec.reasons.length > 0 && <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-muted">{rec.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      <dl className="mt-5 divide-y divide-line border-y border-line">
        {rec.facts.map((f, n) => (
          <div key={n} className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr_auto] sm:gap-4">
            <dt className="text-sm text-muted">{f.label}</dt>
            <dd className="text-sm">{f.value}{f.status !== "unknown" && <span className="block text-xs break-words text-muted">{f.source}</span>}</dd>
            <dd><Badge tone={FACT[f.status][1]}>{FACT[f.status][0]}</Badge></dd>
          </div>
        ))}
        {rec.size && (
          <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr_auto] sm:gap-4">
            <dt className="text-sm text-muted">Storage</dt>
            <dd className="text-sm tabular-nums">4K {rec.size.p2160}<br />1080p {rec.size.p1080}<span className="block text-xs text-muted">{rec.size.basis}</span></dd>
            <dd><Badge tone="accent">Estimate</Badge></dd>
          </div>
        )}
      </dl>
      <p className="mt-3 text-xs text-muted">{CONFIDENCE[rec.confidence]}.</p>
      {children}
    </Card>
  );
}

function Anime({ c, routeReason, children }: { c: AnimeClassification; routeReason: string | null; children?: ReactNode }) {
  return (
    <Card>
      <h2 className="text-sm font-medium text-muted">Classification</h2>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{LEVEL_LABEL[c.level]}</p>
      <p className="mt-1 text-sm text-muted">{c.overridden ? "Set by an administrator" : `Anime score ${c.score} of 100`}</p>
      {c.signals.length > 0 && (
        <ul className="mt-4 space-y-2 text-sm">
          {c.signals.map((s, n) => (
            <li key={n} className="flex gap-3"><span className={`w-10 shrink-0 text-right tabular-nums ${s.points < 0 ? "text-bad" : "text-ok"}`}>{s.points > 0 ? `+${s.points}` : s.points || ""}</span><span>{s.detail} <span className="text-muted">({s.source})</span></span></li>
          ))}
        </ul>
      )}
      {routeReason && <p className="mt-4 text-xs text-muted">{routeReason}</p>}
      {children}
    </Card>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) =>
  children ? <div><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 text-sm">{children}</dd></div> : null;
const Ext = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4 hover:decoration-accent">{children}</a>;
const compact = (n: number) => new Intl.NumberFormat("en", { notation: "compact" }).format(n);

export async function DetailsPage({ type, id }: { type: MediaKind; id: string }) {
  const user = await requireUser();
  const admin = user.role === "ADMIN";
  if (!/^\d{1,9}$/.test(id)) notFound();
  let details;
  try {
    details = await getDetails(`${type}:${id}`);
  } catch (e) {
    if (e instanceof UpstreamError && e.kind === "not_found") notFound();
    if (e instanceof AppError) return <Notice tone="bad" className="mx-auto mt-16 max-w-xl">This title could not be loaded. {messageOf(e)}</Notice>;
    throw e;
  }
  const { media: m, row, anime } = details;
  const route = decideRoute(type, anime);
  const [rec, instances, library, request, spec, settings] = await Promise.all([
    recommendFor(m, row, anime.isAnime), listInstances(), libraryFor([m]),
    db.request.findFirst({ where: { mediaId: m.id, status: { in: [...ACTIVE_STATUSES, "FAILED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, status: true } }),
    admin ? db.sourceSpec.findUnique({ where: { mediaId: m.id } }) : null, getSettings(),
  ]);
  if (settings.aiAdvisor && !row.aiEstimate && (await advisor.enabled())) void enqueueMaintenance("ai-estimate", { mediaId: m.id }).catch(() => {});
  const destination = instances.find((i) => i.id === route.slot)!;
  const lib = library.get(m.id) ?? [];
  const slots = type === "movie" ? { anime: "radarr-anime", regular: "radarr" } : { anime: "sonarr-anime", regular: "sonarr" };
  const crew = Object.entries(Object.groupBy(m.crew, (c) => c.job));

  return (
    <article>
      {m.backdrop && (
        <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[34rem] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={m.backdrop} alt="" className="size-full object-cover object-top opacity-35" />
          <div className="absolute inset-0 bg-gradient-to-b from-bg/40 to-bg" />
        </div>
      )}
      <div className="grid gap-6 pt-4 md:grid-cols-[14rem_1fr] md:gap-8 lg:grid-cols-[17rem_1fr_21rem] lg:pt-16">
        <PosterImage src={m.poster} title={m.title} className="w-40 shadow-2xl ring-1 ring-line md:w-full" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><Badge>{type === "movie" ? "Movie" : "Series"}</Badge><KindBadge level={anime.level} /><QualityBadge resolution={rec.resolution} /></div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">{m.title}</h1>
          {m.originalTitle && m.originalTitle !== m.title && <p className="mt-2 text-lg text-muted" lang={m.originalLanguage ?? undefined}>{m.originalTitle}</p>}
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <span>{m.year ?? "Release date unknown"}</span>
            {m.runtime && <span>{type === "movie" ? `${Math.floor(m.runtime / 60)} h ${m.runtime % 60} min` : `${m.runtime} min per episode`}</span>}
            {type === "tv" && <span>{m.seasons.filter((s) => s.number > 0).length} seasons</span>}
            <span>{m.genres.join(", ")}</span>
          </p>
          <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {m.rating !== null && <span><span className="text-muted">TMDB</span> <b>{m.rating.toFixed(1)}</b> <span className="text-muted">({compact(m.votes)})</span></span>}
            {m.imdbRating && <span><span className="text-muted">IMDb</span> <b>{m.imdbRating.rating.toFixed(1)}</b> <span className="text-muted">({compact(m.imdbRating.votes)})</span></span>}
            {m.anilist?.score && <span><span className="text-muted">AniList</span> <b>{m.anilist.score}%</b></span>}
            {m.mal?.score && <span><span className="text-muted">MyAnimeList</span> <b>{m.mal.score.toFixed(2)}</b></span>}
          </p>
          <p className="mt-5 max-w-prose leading-relaxed">{m.overview || "No description available."}</p>
        </div>
        <Card className="self-start md:col-span-2 lg:col-span-1">
          <RequestPanel mediaId={m.id} type={type} admin={admin} isAnime={anime.isAnime} needsReview={route.needsReview} destination={destination.name} destinationReady={destination.enabled}
            slots={slots} resolution={rec.resolution} seasons={m.seasons} library={lib} request={request as { id: string; status: StatusName } | null} />
        </Card>
      </div>

      {m.warnings.length > 0 && <Notice className="mt-8">Some information may be missing. {m.warnings.join(" ")}</Notice>}

      <div className="mt-12 grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Quality rec={rec}>{admin && <SourceSpecEditor key={spec?.updatedAt.toISOString()} mediaId={m.id} spec={spec && { native4k: spec.native4k, masterNote: spec.masterNote, hdrFormats: spec.hdrFormats, sourceUrl: spec.sourceUrl }} />}</Quality>
        <Anime c={anime} routeReason={admin ? `${route.reason} Destination: ${destination.name}.` : null}>{admin && <ClassificationEditor mediaId={m.id} override={row.animeOverride} reason={row.overrideReason} />}</Anime>
      </div>

      {m.seasons.length > 0 && <section className="mt-12 space-y-3"><h2 className="text-lg font-semibold">Seasons and episodes</h2><SeasonList mediaId={m.id} seasons={m.seasons} /></section>}

      {m.cast.length > 0 && (
        <section className="mt-12 space-y-3">
          <h2 className="text-lg font-semibold">Cast</h2>
          <ul className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
            {m.cast.map((c, n) => <li key={n} className="w-28 shrink-0"><PosterImage src={c.photo} title={c.name} /><p className="mt-2 text-sm font-medium">{c.name}</p><p className="text-xs text-muted">{c.role}</p></li>)}
          </ul>
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-lg font-semibold">Details</h2>
        <dl className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          {crew.map(([job, people]) => <Fact key={job} label={job}>{[...new Set(people!.map((x) => x.name))].join(", ")}</Fact>)}
          <Fact label="Status">{m.status}</Fact>
          <Fact label="Release date">{m.releaseDate}</Fact>
          <Fact label="Original language">{m.originalLanguage && new Intl.DisplayNames("en", { type: "language" }).of(m.originalLanguage)}</Fact>
          <Fact label="Country of origin">{m.countries.map((c) => new Intl.DisplayNames("en", { type: "region" }).of(c)).join(", ")}</Fact>
          <Fact label="Studios">{m.studios.join(", ")}</Fact>
          <Fact label="Networks">{m.networks.join(", ")}</Fact>
          <Fact label="Also known as">{m.altTitles.slice(0, 6).join(", ")}</Fact>
          <Fact label="Identifiers">
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              <Ext href={`https://www.themoviedb.org/${type}/${m.tmdbId}`}>TMDB {m.tmdbId}</Ext>
              {m.imdbId && <Ext href={`https://www.imdb.com/title/${m.imdbId}/`}>IMDb {m.imdbId}</Ext>}
              {m.tvdbId && <Ext href={`https://thetvdb.com/dereferrer/series/${m.tvdbId}`}>TVDB {m.tvdbId}</Ext>}
              {m.anilist && <Ext href={`https://anilist.co/anime/${m.anilist.id}`}>AniList {m.anilist.id}</Ext>}
              {m.mal && <Ext href={`https://myanimelist.net/anime/${m.mal.id}`}>MAL {m.mal.id}</Ext>}
            </span>
          </Fact>
        </dl>
      </section>
    </article>
  );
}
