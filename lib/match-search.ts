export type MatchSearchCategory = "township" | "venue" | "team" | "match" | "detail";

export type MatchSearchFacet = {
  id: string;
  category: MatchSearchCategory;
  labelEn: string;
  labelMm?: string | null;
  metaEn?: string;
  metaMm?: string;
  searchValues: string[];
  matchIds: string[];
};

export type RankedMatchSearchFacet = MatchSearchFacet & { score: number };

export function normalizeSearchValue(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[၊။,.;:!?()[\]{}'"/\\|_+*=~`@#$%^&<>-]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function editDistance(left: string, right: string) {
  const a = Array.from(left);
  const b = Array.from(right);
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let row = 1; row <= a.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= b.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (a[row - 1] === b[column - 1] ? 0 : 1),
      );
    }
    previous.splice(0, previous.length, ...current);
  }

  return previous[b.length];
}

function valueScore(normalizedQuery: string, rawCandidate: string) {
  const candidate = normalizeSearchValue(rawCandidate);
  if (!candidate) return 0;
  if (candidate === normalizedQuery) return 100;
  if (candidate.startsWith(normalizedQuery)) return 88;

  const words = candidate.split(" ").filter(Boolean);
  if (words.some((word) => word.startsWith(normalizedQuery))) return 82;
  if (candidate.includes(normalizedQuery)) return 72;

  const compactQuery = normalizedQuery.replace(/\s/gu, "");
  const compactCandidate = candidate.replace(/\s/gu, "");
  if (compactCandidate === compactQuery) return 96;
  if (compactCandidate.startsWith(compactQuery)) return 85;
  if (compactCandidate.includes(compactQuery)) return 69;
  if (Array.from(compactQuery).length < 3) return 0;

  const queryLength = Array.from(compactQuery).length;
  const maxDistance = queryLength <= 5 ? 1 : queryLength <= 9 ? 2 : 3;
  const candidates = [
    ...words,
    ...words.slice(0, -1).map((word, index) => `${word}${words[index + 1]}`),
    compactCandidate.slice(0, queryLength),
  ].filter((value) => Math.abs(Array.from(value).length - queryLength) <= maxDistance);
  const distance = candidates.reduce((best, value) => Math.min(best, editDistance(compactQuery, value)), Number.POSITIVE_INFINITY);
  return distance <= maxDistance ? 58 - distance * 7 : 0;
}

export function rankMatchSearchFacet(facet: MatchSearchFacet, rawQuery: string): RankedMatchSearchFacet | null {
  const query = normalizeSearchValue(rawQuery);
  if (!query) return null;
  const score = facet.searchValues.reduce((best, value) => Math.max(best, valueScore(query, value)), 0);
  return score > 0 ? { ...facet, score } : null;
}

