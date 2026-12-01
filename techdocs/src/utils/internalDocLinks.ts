import type { TechDocEntity } from "../types";

const EXTERNAL_HREF = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

export type InternalDocTarget =
  | { kind: "doc"; docId: string; hash: string | null }
  | { kind: "hash"; hash: string };

/** True for http(s), mailto, //, etc. Fragment-only hrefs are not external. */
export function isExternalHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#")) return false;
  return EXTERNAL_HREF.test(trimmed);
}

export function splitHrefHash(href: string): {
  pathPart: string;
  hash: string | null;
} {
  const hashIdx = href.indexOf("#");
  if (hashIdx === -1) return { pathPart: href, hash: null };
  return {
    pathPart: href.slice(0, hashIdx),
    hash: href.slice(hashIdx + 1) || null,
  };
}

function dirname(filePath: string): string {
  const idx = filePath.lastIndexOf("/");
  return idx === -1 ? "" : filePath.slice(0, idx);
}

/** Normalize a repo-relative path (POSIX-style, no leading slash). */
export function normalizeRepoPath(path: string): string {
  const parts = path.split("/").filter((p) => p !== "" && p !== ".");
  const stack: string[] = [];
  for (const part of parts) {
    if (part === "..") {
      stack.pop();
      continue;
    }
    stack.push(part);
  }
  return stack.join("/");
}

export function resolveRepoRelativePath(
  baseFilePath: string,
  hrefPath: string
): string {
  const trimmed = hrefPath.trim();
  if (!trimmed) return normalizeRepoPath(baseFilePath);
  if (trimmed.startsWith("/")) {
    return normalizeRepoPath(trimmed.slice(1));
  }
  const baseDir = dirname(baseFilePath);
  const combined = baseDir ? `${baseDir}/${trimmed}` : trimmed;
  return normalizeRepoPath(combined);
}

/**
 * Confluence page reference in a URL: `<host>` plus page ID, from
 * `.../spaces/<KEY>/pages/<id>/...` or `.../pages/viewpage.action?pageId=<id>`.
 * Covers Cloud (`/wiki/...`) and Data Center (no `/wiki`, optional context
 * path). `base` resolves root-relative links (`/wiki/...`) against the site
 * of the doc they appear in.
 * Returns `null` for anything else (including short links `/wiki/x/...`).
 */
export function confluencePageRef(
  url: string | undefined,
  base?: string
): { host: string; pageId: string } | null {
  if (!url?.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim(), base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(parsed.protocol)) return null;
  const fromPath = parsed.pathname.match(/\/spaces\/[^/]+\/pages\/(\d+)(?:\/|$)/);
  const fromQuery =
    /\/pages\/viewpage\.action$/.test(parsed.pathname)
      ? parsed.searchParams.get("pageId")
      : null;
  const pageId = fromPath?.[1] ?? (fromQuery && /^\d+$/.test(fromQuery) ? fromQuery : null);
  if (!pageId) return null;
  return { host: parsed.host.toLowerCase(), pageId };
}

/**
 * Root-relative link (`/wiki/...`) in a Confluence doc, made absolute against
 * that doc's Confluence site so it opens Confluence instead of a path inside
 * the widget's iframe. Any other href is returned unchanged.
 */
export function confluenceAbsoluteHref(
  href: string | undefined,
  currentDoc: TechDocEntity
): string | undefined {
  const trimmed = href?.trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) return href;
  const currentUrl =
    typeof currentDoc.properties.url === "string" ? currentDoc.properties.url : "";
  if (!confluencePageRef(currentUrl)) return href;
  try {
    return new URL(trimmed, currentUrl).toString();
  } catch {
    return href;
  }
}

function confluenceKey(host: string, pageId: string): string {
  return `confluence\0${host}\0${pageId}`;
}

/**
 * Lookup of loaded docs for in-widget links: repo + `filePath` for relative
 * links, plus Confluence host + page ID (from each doc's `url`) for full
 * Confluence page links.
 */
export function buildDocPathIndex(
  docs: TechDocEntity[]
): Map<string, string> {
  const index = new Map<string, string>();
  for (const doc of docs) {
    const page = confluencePageRef(
      typeof doc.properties.url === "string" ? doc.properties.url : undefined
    );
    if (page) index.set(confluenceKey(page.host, page.pageId), doc.identifier);

    const repo = doc.relations.repository;
    const filePath = doc.properties.filePath?.trim();
    if (!repo || !filePath) continue;
    index.set(docPathKey(repo, normalizeRepoPath(filePath)), doc.identifier);
  }
  return index;
}

function docPathKey(repo: string, filePath: string): string {
  return `${repo}\0${filePath}`;
}

/** Normalized paths to try when matching `filePath` in search or the loaded index. */
export function filePathSearchCandidates(resolvedPath: string): string[] {
  const normalized = normalizeRepoPath(resolvedPath);
  const candidates = new Set<string>([normalized]);
  if (!/\.(?:md|markdown)$/i.test(normalized)) {
    candidates.add(`${normalized}.md`);
    candidates.add(`${normalized}/README.md`);
  }
  return [...candidates];
}

function lookupDocId(
  index: Map<string, string>,
  repo: string,
  filePath: string
): string | undefined {
  for (const candidate of filePathSearchCandidates(filePath)) {
    const id = index.get(docPathKey(repo, candidate));
    if (id) return id;
  }
  return undefined;
}

export type InternalHrefSpec =
  | { kind: "hash"; hash: string }
  | { kind: "doc"; filePath: string; hash: string | null };

/** Repo-relative markdown href (same-repo), before checking loaded docs or the API. */
export function resolveInternalHrefSpec(
  href: string | undefined,
  currentDoc: TechDocEntity
): InternalHrefSpec | null {
  if (!href?.trim()) return null;
  if (isExternalHref(href)) return null;
  if (!currentDoc.relations.repository) return null;

  const { pathPart, hash } = splitHrefHash(href);
  const trimmedPath = pathPart.trim();

  if (!trimmedPath) {
    if (hash) return { kind: "hash", hash };
    return null;
  }

  const baseFilePath =
    currentDoc.properties.filePath?.trim() || "README.md";
  const filePath = resolveRepoRelativePath(baseFilePath, trimmedPath);
  return { kind: "doc", filePath, hash };
}

/**
 * Resolves a markdown href to another techDoc in the same repository, if possible.
 */
export function resolveInternalDocTarget(
  href: string | undefined,
  currentDoc: TechDocEntity,
  docPathIndex: Map<string, string>
): InternalDocTarget | null {
  // Confluence page link: open in the widget only if that page is loaded;
  // otherwise return null so it stays an ordinary external link.
  // Root-relative links (`/wiki/...`) resolve against the current doc's
  // Confluence site; other relative links keep the repo-relative handling.
  const currentUrl =
    typeof currentDoc.properties.url === "string" ? currentDoc.properties.url : "";
  const base =
    href?.trim().startsWith("/") && confluencePageRef(currentUrl)
      ? currentUrl
      : undefined;
  const page = confluencePageRef(href, base);
  if (page) {
    const docId = docPathIndex.get(confluenceKey(page.host, page.pageId));
    // Confluence anchors don't match the widget's heading ids, so open at the top
    return docId ? { kind: "doc", docId, hash: null } : null;
  }

  const spec = resolveInternalHrefSpec(href, currentDoc);
  if (!spec) return null;
  if (spec.kind === "hash") return spec;

  const repo = currentDoc.relations.repository;
  const docId = lookupDocId(docPathIndex, repo, spec.filePath);
  if (!docId) return null;

  return { kind: "doc", docId, hash: spec.hash };
}
