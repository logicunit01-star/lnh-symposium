/**
 * Form A limits that guarantee the workshop flyer fits on one A4 page with nothing cut (4 Dec 2026). Measured on the flyer with
 * the longest venue, a 2-day hybrid workshop and 8 facilitators, every field at its limit. Shared by Form A and the server check.
 */
export const FLYER_LIMITS = {
  title: 100, summary: 140, organiser: 60, director: 40, degrees: 60,
  facilitators: 8, facName: 40, facAffiliation: 45, audienceGroups: 4, audienceGroup: 45,
} as const;
/** Target audience groups as printed under Who Should Attend */
export const audienceGroups = (t: string) => t.split(/[,;\n]/).map((x) => x.trim().replace(/^and\s+/i, "")).filter(Boolean);
/** The first problem with the target audience, or null */
export function audienceProblem(t: string) {
  const g = audienceGroups(t), L = FLYER_LIMITS;
  if (g.length > L.audienceGroups) return `at most ${L.audienceGroups} groups separated by commas (you have ${g.length})`;
  const long = g.find((x) => x.length > L.audienceGroup);
  return long ? `each group at most ${L.audienceGroup} characters: shorten “${long.slice(0, 50)}${long.length > 50 ? "…" : ""}” (${long.length})` : null;
}
