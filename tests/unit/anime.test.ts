import { describe, expect, it } from "vitest";
import type { AniListMatch } from "@/lib/types";
import { classifyAnime, type AnimeInput } from "@/server/anime/engine";
import { matchAniList } from "@/server/metadata/anilist";
import { decideRoute } from "@/server/routing/route";

const ani = (o: Partial<AniListMatch> = {}): AniListMatch => ({
  id: 1, malId: 1, titles: ["Title"], synonyms: [], format: "TV", year: 2013, country: "JP", studios: [], score: 80, source: "MANGA", ...o,
});
const input = (genres: string[], lang: string, countries: string[], o: Partial<AnimeInput> = {}): AnimeInput => ({
  media: { genres, originalLanguage: lang, countries, originalTitle: "x" }, ...o,
});

describe("anime classification", () => {
  it("is certain about Japanese animation listed on AniList", () => {
    expect(classifyAnime(input(["Animation"], "ja", ["JP"], { anilist: ani() })).level).toBe("DEFINITELY");
  });
  it("still routes Japanese animation to anime when AniList is unavailable", () => {
    const c = classifyAnime(input(["Animation"], "ja", ["JP"]));
    expect(c.level).toBe("LIKELY");
    expect(c.isAnime).toBe(true);
  });
  it("never treats Japanese live-action as anime, even with every other signal", () => {
    const c = classifyAnime(input(["Drama", "Action"], "ja", ["JP"], { anilist: ani(), malListed: true, keywords: ["anime"], studios: ["Toei Animation"], library: "anime" }));
    expect(c.level).toBe("NOT");
  });
  it("does not treat Western animation as anime", () => {
    for (const [lang, country] of [["en", "US"], ["fr", "FR"], ["en", "CA"]] as const)
      expect(classifyAnime(input(["Animation", "Action"], lang, [country])).level).toBe("NOT");
  });
  it("is not fooled by an AniList title that happens to match a Western film", () => {
    expect(classifyAnime(input(["Animation"], "en", ["US"], { anilist: ani({ format: "MOVIE" }) })).isAnime).toBe(false);
  });
  it("detects anime produced outside Japan", () => {
    expect(classifyAnime(input(["Animation"], "zh", ["CN"], { anilist: ani({ country: "CN" }) })).isAnime).toBe(true);
    expect(classifyAnime(input(["Animation"], "ko", ["KR"], { anilist: ani({ country: "KR" }) })).isAnime).toBe(true);
  });
  it("handles English-language co-productions made by an anime studio", () => {
    const c = classifyAnime(input(["Animation"], "en", ["US", "JP"], { studios: ["Trigger"], anilist: ani() }));
    expect(c.isAnime).toBe(true);
  });
  it("leaves unlisted Chinese animation out of the anime route", () => {
    expect(classifyAnime(input(["Animation"], "zh", ["CN"])).isAnime).toBe(false);
  });
  it("only reaches 'possibly' when genres are missing entirely", () => {
    expect(classifyAnime(input([], "ja", ["JP"], { anilist: ani() })).level).toBe("POSSIBLY");
  });
  it("obeys a manual correction in both directions", () => {
    expect(classifyAnime(input(["Drama"], "en", ["US"], { override: true })).isAnime).toBe(true);
    expect(classifyAnime(input(["Animation"], "ja", ["JP"], { anilist: ani(), override: false })).isAnime).toBe(false);
  });
  it("lists the evidence, and the points add up to the score", () => {
    const c = classifyAnime(input(["Drama"], "ja", ["JP"], { anilist: ani() }));
    expect(c.signals.reduce((n, s) => n + s.points, 0)).toBe(c.score);
  });
});

describe("AniList matching", () => {
  const target = { type: "movie" as const, title: "Death Note", originalTitle: "デスノート", year: 2006 };
  it("rejects a TV anime for a film with the same name", () => {
    expect(matchAniList(target, [ani({ titles: ["Death Note"], format: "TV", year: 2006 })])).toBeNull();
  });
  it("rejects the same name from a different year", () => {
    expect(matchAniList({ ...target, type: "tv", year: 2023 }, [ani({ titles: ["Death Note"], year: 2006 })])).toBeNull();
  });
  it("matches on the native title", () => {
    expect(matchAniList({ ...target, type: "tv", title: "Something Else" }, [ani({ titles: ["Desu Nooto", "デスノート"], year: 2006 })])).not.toBeNull();
  });
});

describe("routing", () => {
  const yes = classifyAnime(input(["Animation"], "ja", ["JP"], { anilist: ani() }));
  const no = classifyAnime(input(["Drama"], "en", ["US"]));
  const maybe = classifyAnime(input([], "ja", ["JP"], { anilist: ani() }));

  it("maps the four combinations to four instances", () => {
    expect(decideRoute("movie", no).slot).toBe("radarr");
    expect(decideRoute("movie", yes).slot).toBe("radarr-anime");
    expect(decideRoute("tv", no).slot).toBe("sonarr");
    expect(decideRoute("tv", yes).slot).toBe("sonarr-anime");
  });
  it("holds uncertain titles for review", () => {
    expect(decideRoute("tv", maybe).needsReview).toBe(true);
    expect(decideRoute("tv", maybe, true)).toMatchObject({ needsReview: false, slot: "sonarr-anime" });
  });
  it("flags an override only when it changes the outcome", () => {
    expect(decideRoute("movie", yes, true).overridden).toBe(false);
    expect(decideRoute("movie", yes, false)).toMatchObject({ overridden: true, slot: "radarr" });
  });
});
