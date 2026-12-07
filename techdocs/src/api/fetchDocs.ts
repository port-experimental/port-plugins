import { DEV_MOCK } from "../hooks/usePostMessageData";
import { relationIdList } from "../utils/relationIdList";
import type { TechDocEntity } from "../types";
import {
  filePathSearchCandidates,
  normalizeRepoPath,
} from "../utils/internalDocLinks";
import { MOCK_DOCS } from "../utils/mocks";
import { chunk } from "../utils/navigation";
import { portFetch } from "./portFetch";
import {
  buildSourceRule,
  matchesSourceFilter,
  sourceOf,
  SOURCE_PROPERTY,
} from "../utils/sourceFilter";

/** Matches Port entity scan / search pagination (`limit` + `from` cursor). */
const TECH_DOCS_SCAN_LIMIT = 200;

export type TechDocsPage = {
  entities: TechDocEntity[];
  /** Value from `next` in the API response; pass as `from` on the following request. */
  next: string | null;
};

function normalizeNext(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  return t === "" ? null : t;
}

export function mapSearchEntity(
  e: Record<string, unknown>,
  techdocsSourceBlueprint: string
): TechDocEntity {
  const rel = (e.relations ?? {}) as Record<string, unknown>;
  const repository =
    relationIdList(rel[techdocsSourceBlueprint])[0] ??
    relationIdList(rel.repository)[0] ??
    relationIdList(rel.githubRepository)[0] ??
    "";

  return {
    identifier: e.identifier as string,
    title: e.title as string,
    updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : undefined,
    properties: e.properties,
    relations: { ...rel, repository },
  } as TechDocEntity;
}

/**
 * One page of tech docs from `POST /v1/blueprints/:id/entities/search`,
 * same shape as `client.entities().scan(blueprint, query, { limit, from })`:
 * request uses `limit` and optional `from`; response returns `next` (use as `from` until falsy).
 */
export async function fetchTechDocsPage(
  baseUrl: string,
  token: string,
  techDocBlueprint: string,
  techdocsSourceBlueprint: string,
  sources: string[],
  from?: string | null
): Promise<TechDocsPage> {
  if (DEV_MOCK) {
    await new Promise((r) => setTimeout(r, 300));
    const PAGE_SIZE = 2;
    const pageIndex =
      from == null || from === ""
        ? 0
        : Math.max(0, parseInt(from, 10) || 0);
    const start = pageIndex * PAGE_SIZE;
    const docs = MOCK_DOCS.filter((d) =>
      matchesSourceFilter(d.properties, sources)
    );
    const slice = docs.slice(start, start + PAGE_SIZE);
    const more = start + PAGE_SIZE < docs.length;
    return {
      entities: slice,
      next: more ? String(pageIndex + 1) : null,
    };
  }

  const sourceRule = buildSourceRule(sources);
  const path = `/v1/blueprints/${encodeURIComponent(techDocBlueprint)}/entities/search`;
  const body: Record<string, unknown> = {
    query: {
      combinator: "and",
      rules: sourceRule ? [sourceRule] : [],
    },
    limit: TECH_DOCS_SCAN_LIMIT,
    ...(from && from.trim() ? { from: from.trim() } : {}),
  };

  const response = await portFetch(baseUrl, token, path, {
    method: "POST",
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Failed to fetch docs (${response.status}):\n${errorBody}`
    );
  }

  const data = await response.json();
  const entities = data.entities ?? [];
  const next = normalizeNext(data.next);

  return {
    entities: entities.map((e: Record<string, unknown>) =>
      mapSearchEntity(e, techdocsSourceBlueprint)
    ),
    next,
  };
}

/** Safety cap on pages scanned when listing sources (200 entities per page). */
const SOURCE_SCAN_MAX_PAGES = 25;

/**
 * Distinct `source` values across all tech docs, sorted, for the sidebar dropdown.
 * Uses `include` so only identifiers and `source` come back, not doc content.
 */
export async function fetchTechDocSources(
  baseUrl: string,
  token: string,
  techDocBlueprint: string
): Promise<string[]> {
  const found = new Set<string>();

  if (DEV_MOCK) {
    for (const d of MOCK_DOCS) {
      const s = sourceOf(d.properties);
      if (s) found.add(s);
    }
    return [...found].sort((a, b) => a.localeCompare(b));
  }

  const path = `/v1/blueprints/${encodeURIComponent(techDocBlueprint)}/entities/search`;
  let from: string | null = null;
  for (let page = 0; page < SOURCE_SCAN_MAX_PAGES; page++) {
    const response = await portFetch(baseUrl, token, path, {
      method: "POST",
      body: JSON.stringify({
        query: { combinator: "and", rules: [] },
        // Port expects plain property identifiers here (`source`), not `properties.source`
        include: ["$identifier", SOURCE_PROPERTY],
        limit: TECH_DOCS_SCAN_LIMIT,
        ...(from ? { from } : {}),
      }),
    });
    const data = await response.json();
    for (const e of (data.entities ?? []) as Record<string, unknown>[]) {
      const s = sourceOf(e.properties as Record<string, unknown> | undefined);
      if (s) found.add(s);
    }
    from = normalizeNext(data.next);
    if (!from) break;
  }

  return [...found].sort((a, b) => a.localeCompare(b));
}

/**
 * Fallback when a markdown link targets a techDoc not yet in the sidebar list.
 * Uses the same blueprint search endpoint as {@link fetchTechDocsPage}.
 */
export async function fetchTechDocByFilePath(
  baseUrl: string,
  token: string,
  techDocBlueprint: string,
  techdocsSourceBlueprint: string,
  repository: string,
  filePath: string,
  sources: string[] = []
): Promise<TechDocEntity | null> {
  const candidates = filePathSearchCandidates(filePath);

  if (DEV_MOCK) {
    await new Promise((r) => setTimeout(r, 120));
    for (const fp of candidates) {
      const found = MOCK_DOCS.find(
        (d) =>
          d.relations.repository === repository &&
          matchesSourceFilter(d.properties, sources) &&
          normalizeRepoPath(d.properties.filePath ?? "") === fp
      );
      if (found) return found;
    }
    return null;
  }

  const filePathRules = candidates.map((fp) => ({
    property: "filePath",
    operator: "=",
    value: fp,
  }));

  const sourceRule = buildSourceRule(sources);
  const path = `/v1/blueprints/${encodeURIComponent(techDocBlueprint)}/entities/search`;
  const response = await portFetch(baseUrl, token, path, {
    method: "POST",
    body: JSON.stringify({
      query: {
        combinator: "and",
        rules: [
          ...(filePathRules.length === 1
            ? filePathRules
            : [{ combinator: "or", rules: filePathRules }]),
          ...(sourceRule ? [sourceRule] : []),
        ],
      },
      limit: 20,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Failed to resolve doc by path (${response.status}):\n${errorBody}`
    );
  }

  const data = await response.json();
  const entities = (data.entities ?? []) as Record<string, unknown>[];

  for (const row of entities) {
    const entity = mapSearchEntity(row, techdocsSourceBlueprint);
    if (entity.relations.repository !== repository) continue;
    const entityPath = normalizeRepoPath(
      entity.properties.filePath?.trim() ?? ""
    );
    if (candidates.includes(entityPath)) return entity;
  }

  return null;
}

/** Identifiers per search request; keeps each request and its `limit` small. */
const IDENTIFIER_BATCH_SIZE = 50;

/**
 * Loads specific docs by identifier, in batches, for docs a navigation map names
 * that the paged scan has not reached yet.
 */
export async function fetchTechDocsByIdentifiers(
  baseUrl: string,
  token: string,
  techDocBlueprint: string,
  techdocsSourceBlueprint: string,
  identifiers: string[],
  sources: string[] = []
): Promise<TechDocEntity[]> {
  if (identifiers.length === 0) return [];

  if (DEV_MOCK) {
    return MOCK_DOCS.filter(
      (d) =>
        identifiers.includes(d.identifier) &&
        matchesSourceFilter(d.properties, sources)
    );
  }

  const path = `/v1/blueprints/${encodeURIComponent(techDocBlueprint)}/entities/search`;
  const sourceRule = buildSourceRule(sources);
  const batches = chunk(identifiers, IDENTIFIER_BATCH_SIZE);

  const results = await Promise.all(
    batches.map(async (batch) => {
      const rules = [
        { property: "$identifier", operator: "in", value: batch },
        ...(sourceRule ? [sourceRule] : []),
      ];
      const response = await portFetch(baseUrl, token, path, {
        method: "POST",
        body: JSON.stringify({
          query: { combinator: "and", rules },
          limit: IDENTIFIER_BATCH_SIZE,
        }),
      });
      const data = await response.json();
      return ((data.entities ?? []) as Record<string, unknown>[]).map((e) =>
        mapSearchEntity(e, techdocsSourceBlueprint)
      );
    })
  );

  return results.flat();
}
