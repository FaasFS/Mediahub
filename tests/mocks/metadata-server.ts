/**
 * Minimal stand-in for TMDB and TVDB, for development and end-to-end tests without API keys.
 * IDs are real, so Radarr and Sonarr can resolve them. Run with: npm run mock
 */
import { createServer } from "node:http";

interface Fixture {
  id: number; type: "movie" | "tv"; tvdb?: number; imdb?: string; title: string; original: string; date: string; genres: number[]; lang: string; country: string;
  studios: [string, string][]; alt?: string[]; networks?: string[]; note?: string; keywords?: string[]; pop: number; votes: number; runtime: number; tvdbGenres?: string[]; seasons?: number[]; overview: string;
}

export const FIXTURES: Fixture[] = [
  { id: 438631, type: "movie", imdb: "tt1160419", title: "Dune", original: "Dune", date: "2021-09-15", genres: [878, 12], lang: "en", country: "US", studios: [["Legendary Pictures", "US"]], note: "4K Ultra HD, Dolby Vision", pop: 300, votes: 12000, runtime: 155, overview: "Paul Atreides travels to the most dangerous planet in the universe to ensure the future of his family and his people." },
  { id: 603, type: "movie", imdb: "tt0133093", title: "The Matrix", original: "The Matrix", date: "1999-03-31", genres: [28, 878], lang: "en", country: "US", studios: [["Village Roadshow Pictures", "US"]], note: "4K UHD", pop: 90, votes: 26000, runtime: 136, overview: "A computer hacker joins a group of underground insurgents fighting the powerful computers who now rule the earth." },
  { id: 120, type: "movie", imdb: "tt0120737", title: "The Lord of the Rings: The Fellowship of the Ring", original: "The Lord of the Rings: The Fellowship of the Ring", date: "2001-12-18", genres: [12, 14, 28], lang: "en", country: "NZ", studios: [["New Line Cinema", "US"]], pop: 120, votes: 25000, runtime: 179, overview: "Young hobbit Frodo Baggins must leave his home to keep a mysterious ring from falling into the hands of its evil creator." },
  { id: 129, type: "movie", imdb: "tt0245429", title: "Spirited Away", original: "千と千尋の神隠し", date: "2001-07-20", genres: [16, 10751, 14], lang: "ja", country: "JP", studios: [["Studio Ghibli", "JP"]], alt: ["Sen to Chihiro no Kamikakushi"], keywords: ["anime"], pop: 110, votes: 16000, runtime: 125, overview: "A young girl becomes trapped in a strange new world of spirits." },
  { id: 324857, type: "movie", imdb: "tt4633694", title: "Spider-Man: Into the Spider-Verse", original: "Spider-Man: Into the Spider-Verse", date: "2018-12-06", genres: [28, 12, 16, 878], lang: "en", country: "US", studios: [["Sony Pictures Animation", "US"]], note: "4K Blu-ray", pop: 100, votes: 15000, runtime: 117, overview: "Miles Morales becomes the Spider-Man of his universe and must join with others from across dimensions." },
  { id: 346364, type: "movie", imdb: "tt0758751", title: "Death Note", original: "デスノート", date: "2006-06-17", genres: [28, 18, 9648], lang: "ja", country: "JP", studios: [["Nikkatsu", "JP"]], pop: 20, votes: 800, runtime: 126, overview: "A student finds a notebook that kills anyone whose name is written in it. Live-action adaptation." },
  { id: 1396, type: "tv", tvdb: 81189, imdb: "tt0903747", title: "Breaking Bad", original: "Breaking Bad", date: "2008-01-20", genres: [18, 80], lang: "en", country: "US", studios: [["Sony Pictures Television", "US"]], networks: ["AMC"], pop: 250, votes: 14000, runtime: 47, seasons: [7, 13, 13, 13, 16], overview: "A chemistry teacher diagnosed with cancer turns to manufacturing drugs." },
  { id: 1429, type: "tv", tvdb: 267440, imdb: "tt2560140", title: "Attack on Titan", original: "進撃の巨人", date: "2013-04-07", genres: [16, 10765, 10759], lang: "ja", country: "JP", studios: [["Wit Studio", "JP"], ["MAPPA", "JP"]], alt: ["Shingeki no Kyojin"], networks: ["NHK"], keywords: ["anime"], tvdbGenres: ["Anime", "Action"], pop: 180, votes: 6500, runtime: 24, seasons: [25, 12, 22, 28], overview: "Humanity lives inside cities surrounded by enormous walls that protect them from gigantic man-eating humanoids." },
  { id: 95479, type: "tv", tvdb: 377543, imdb: "tt12343534", title: "Jujutsu Kaisen", original: "呪術廻戦", date: "2020-10-03", genres: [16, 10759, 10765], lang: "ja", country: "JP", studios: [["MAPPA", "JP"]], networks: ["MBS"], keywords: ["anime"], tvdbGenres: ["Anime"], pop: 160, votes: 3900, runtime: 24, seasons: [24, 23], overview: "Yuji Itadori joins a secret organization of sorcerers to eliminate a powerful curse." },
  { id: 111110, type: "tv", tvdb: 392276, imdb: "tt11737520", title: "One Piece", original: "ONE PIECE", date: "2023-08-31", genres: [10759, 10765], lang: "en", country: "US", studios: [["Tomorrow Studios", "US"], ["Shueisha", "JP"]], networks: ["Netflix"], pop: 140, votes: 2400, runtime: 55, seasons: [8], overview: "A young pirate captain sets sail in this live-action adaptation." },
  { id: 246, type: "tv", tvdb: 74852, imdb: "tt0417299", title: "Avatar: The Last Airbender", original: "Avatar: The Last Airbender", date: "2005-02-21", genres: [16, 10759, 10765], lang: "en", country: "US", studios: [["Nickelodeon Animation Studio", "US"]], alt: ["Avatar: The Legend of Aang"], networks: ["Nickelodeon"], pop: 130, votes: 4000, runtime: 24, tvdbGenres: ["Animation"], seasons: [20, 20, 21], overview: "In a war-torn world of elemental magic, a young boy reawakens to undertake a dangerous quest." },
];

const list = (f: Fixture) => ({
  id: f.id, [f.type === "movie" ? "title" : "name"]: f.title, [f.type === "movie" ? "original_title" : "original_name"]: f.original,
  [f.type === "movie" ? "release_date" : "first_air_date"]: f.date, genre_ids: f.genres, original_language: f.lang, ...(f.type === "tv" && { origin_country: [f.country] }),
  overview: f.overview, popularity: f.pop, vote_count: f.votes, vote_average: 8.2, poster_path: null, backdrop_path: null,
});
const details = (f: Fixture) => {
  const { genre_ids: _g, ...base } = list(f);
  return {
    ...base, origin_country: [f.country], genres: f.genres.map((id) => ({ id, name: { 16: "Animation", 878: "Science Fiction", 12: "Adventure", 28: "Action", 14: "Fantasy", 18: "Drama", 80: "Crime", 9648: "Mystery", 10751: "Family", 10759: "Action & Adventure", 10765: "Sci-Fi & Fantasy" }[id] })),
    status: f.type === "movie" ? "Released" : "Ended", runtime: f.type === "movie" ? f.runtime : undefined, episode_run_time: [f.runtime],
    production_companies: f.studios.map(([name, origin_country]) => ({ name, origin_country })), networks: (f.networks ?? []).map((name) => ({ name })),
    external_ids: { imdb_id: f.imdb, tvdb_id: f.tvdb ?? null }, alternative_titles: { [f.type === "movie" ? "titles" : "results"]: (f.alt ?? []).map((title) => ({ title })) },
    keywords: { [f.type === "movie" ? "keywords" : "results"]: (f.keywords ?? []).map((name) => ({ name })) },
    credits: { cast: [{ name: "Example Actor", character: "Lead", profile_path: null }], crew: [{ name: "Example Director", job: "Director" }] },
    release_dates: { results: f.note ? [{ iso_3166_1: "US", release_dates: [{ type: 5, note: f.note, release_date: "2022-01-11T00:00:00.000Z" }] }] : [] },
    seasons: (f.seasons ?? []).map((n, i) => ({ season_number: i + 1, name: `Season ${i + 1}`, episode_count: n, air_date: f.date, poster_path: null })),
  };
};
/** Like TMDB: matches titles and alternative titles, without typo tolerance. */
const matches = (f: Fixture, q: string) => [f.title, f.original, ...(f.alt ?? [])].some((t) => t.toLowerCase().includes(q.toLowerCase()));

createServer((req, res) => {
  const u = new URL(req.url!, "http://x");
  const send = (body: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  const p = u.pathname;
  let m: RegExpExecArray | null;
  if (p.startsWith("/tmdb/") && u.searchParams.get("api_key") === "wrong") return send({ status_message: "Invalid API key: You must be granted a valid key." }, 401);
  if (p === "/tmdb/configuration") return send({ images: {} });
  if ((m = /^\/tmdb\/search\/(movie|tv)$/.exec(p))) {
    const year = u.searchParams.get("year") ?? u.searchParams.get("first_air_date_year");
    return send({ results: u.searchParams.get("page") !== "1" ? [] : FIXTURES.filter((f) => f.type === m![1] && matches(f, u.searchParams.get("query") ?? "") && (!year || f.date.startsWith(year))).map(list) });
  }
  if ((m = /^\/tmdb\/(?:discover\/)?(movie|tv)(?:\/(?:popular|top_rated))?$/.exec(p)))
    return send({ results: u.searchParams.get("page") && u.searchParams.get("page") !== "1" ? [] : FIXTURES.filter((f) => f.type === m![1] && (u.searchParams.get("with_original_language") ?? f.lang) === f.lang && (!u.searchParams.get("with_genres") || f.genres.includes(Number(u.searchParams.get("with_genres"))))).map(list) });
  if ((m = /^\/tmdb\/tv\/(\d+)\/season\/(\d+)$/.exec(p))) {
    const n = FIXTURES.find((f) => f.type === "tv" && f.id === Number(m![1]))?.seasons?.[Number(m[2]) - 1];
    return n ? send({ episodes: Array.from({ length: n }, (_, i) => ({ episode_number: i + 1, name: `Episode ${i + 1}`, overview: "", air_date: "2013-04-07", runtime: 24 })) }) : send({ status_message: "Not found" }, 404);
  }
  if ((m = /^\/tmdb\/(movie|tv)\/(\d+)$/.exec(p))) {
    const f = FIXTURES.find((x) => x.type === m![1] && x.id === Number(m![2]));
    return f ? send(details(f)) : send({ status_message: "The resource you requested could not be found." }, 404);
  }
  if ((m = /^\/tmdb\/find\/(\d+)$/.exec(p))) return send({ tv_results: FIXTURES.filter((f) => f.tvdb === Number(m![1])).map(list) });
  if (p === "/tvdb/login") {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => (JSON.parse(body).apikey === "wrong" ? send({ status: "failure" }, 401) : send({ data: { token: "mock" } })));
    return;
  }
  if (p === "/tvdb/search")
    return send({ data: FIXTURES.filter((f) => f.type === "tv" && matches(f, u.searchParams.get("query") ?? "")).map((f) => ({ type: "series", tvdb_id: String(f.tvdb), name: f.original, translations: { eng: f.title }, aliases: f.alt ?? [], year: f.date.slice(0, 4), remote_ids: [{ id: String(f.id), sourceName: "TheMovieDB.com" }] })) });
  if ((m = /^\/tvdb\/series\/(\d+)\/extended$/.exec(p))) {
    const f = FIXTURES.find((x) => x.tvdb === Number(m![1]));
    return f ? send({ data: { genres: (f.tvdbGenres ?? []).map((name) => ({ name })), aliases: (f.alt ?? []).map((name) => ({ name })) } }) : send({}, 404);
  }
  send({ status_message: "Unknown mock path" }, 404);
}).listen(Number(process.env.MOCK_PORT ?? 3999), "127.0.0.1", () => console.log("mock metadata server ready"));
