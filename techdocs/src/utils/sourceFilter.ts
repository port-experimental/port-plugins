/**
 * Filtering tech docs by the `source` property on the tech doc blueprint
 * (e.g. `github`, `confluence`, `notion`). An empty selection means "all sources".
 */

export const SOURCE_PROPERTY = "source";

/** The doc's `source` value, or `null` when it has none. */
export function sourceOf(
  properties: Record<string, unknown> | undefined
): string | null {
  const v = properties?.[SOURCE_PROPERTY];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Port search rule restricting results to the selected sources, or `null` for all. */
export function buildSourceRule(
  sources: string[]
): Record<string, unknown> | null {
  if (sources.length === 0) return null;
  return { property: SOURCE_PROPERTY, operator: "in", value: sources };
}

/** Client-side equivalent of {@link buildSourceRule} (used by dev mocks). */
export function matchesSourceFilter(
  properties: Record<string, unknown> | undefined,
  sources: string[]
): boolean {
  if (sources.length === 0) return true;
  const v = sourceOf(properties);
  return v != null && sources.includes(v);
}

/** localStorage key for the viewer's dropdown choice, one per Port page. */
export function sourceStorageKey(pageId: string | undefined): string {
  return `techdocs-source:${pageId?.trim() || "default"}`;
}

/** Saved dropdown choice for this page, or `""` (All) when nothing is saved. */
export function readSelectedSource(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Save the dropdown choice; choosing All clears it. */
export function writeSelectedSource(key: string, source: string): void {
  try {
    if (source) localStorage.setItem(key, source);
    else localStorage.removeItem(key);
  } catch {
    /* storage blocked: the choice just won't persist */
  }
}
