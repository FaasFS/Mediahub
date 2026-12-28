/** Lowercase, strip accents and punctuation, keep letters of every script. */
export function normalize(s: string): string {
  return s
    .normalize("NFKD")
    // Only Latin combining marks: removing all marks would damage Japanese dakuten.
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}

/** "The Lord of the Rings" -> ["tlotr", "lotr"] */
export function acronyms(title: string): string[] {
  const words = normalize(title.split(/[:\u2013\u2014]| - /)[0] ?? "").split(" ").filter(Boolean);
  if (words.length < 3 || !words.every((w) => /^[a-z0-9]+$/.test(w))) return [];
  const full = words.map((w) => w[0]).join("");
  return ["the", "a", "an"].includes(words[0]!) && words.length > 3 ? [full, full.slice(1)] : [full];
}

function trigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (const w of s.split(" ")) {
    const p = `  ${w} `;
    for (let i = 0; i < p.length - 2; i++) out.add(p.slice(i, i + 3));
  }
  return out;
}

/** Same measure as PostgreSQL's pg_trgm similarity(). */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const x = trigrams(a);
  const y = trigrams(b);
  let shared = 0;
  for (const t of x) if (y.has(t)) shared++;
  return shared / (x.size + y.size - shared || 1);
}

/** 0..1 relevance of one title to a query; both already normalised. */
export function titleScore(query: string, title: string): number {
  if (!query || !title) return 0;
  if (query === title) return 1;
  if (query.replace(/ /g, "") === title.replace(/ /g, "")) return 0.98;
  if (acronyms(title).includes(query)) return 0.9;
  if (title.startsWith(query + " ")) return 0.88;
  if (title.startsWith(query)) return 0.84;
  if (` ${title}`.includes(` ${query}`)) return 0.76;
  if (title.includes(query)) return 0.7;
  return similarity(query, title) * 0.8;
}
