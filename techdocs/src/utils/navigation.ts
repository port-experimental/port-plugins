import type { NavigationMap, NavNode, TechDocEntity } from "../types";

const ABSOLUTE_URL = /^https?:\/\//i;

export type NavRenderNode =
  | { kind: "section"; key: string; title: string; children: NavRenderNode[] }
  | { kind: "doc"; key: string; title: string; docId: string }
  | { kind: "missing"; key: string; title: string; docId: string }
  | { kind: "link"; key: string; title: string; url: string };

export type NavRenderContext = {
  /** Every loaded doc, keyed by identifier. */
  docsById: Map<string, TechDocEntity>;
  /** Docs that pass the current search and source filter. */
  visibleIds: Set<string>;
  /** While searching, missing docs and links are hidden so only matches show. */
  searching: boolean;
};

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  return t ? t : undefined;
}

function parseNode(
  raw: unknown,
  path: string,
  warnings: string[]
): NavNode | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    warnings.push(`${path}: expected an object`);
    return null;
  }
  const node = raw as Record<string, unknown>;
  const title = nonEmptyString(node.title);
  const docId = nonEmptyString(node.doc);

  if (Array.isArray(node.items)) {
    if (!title) {
      warnings.push(`${path}: section has no title`);
      return null;
    }
    const items = node.items
      .map((child, i) => parseNode(child, `${path}.items[${i}]`, warnings))
      .filter((n): n is NavNode => n !== null);
    return { kind: "section", title, docId, items };
  }

  if (docId) {
    return { kind: "doc", title, docId };
  }

  const url = nonEmptyString(node.url);
  if (url) {
    if (!title) {
      warnings.push(`${path}: link has no title`);
      return null;
    }
    if (!ABSOLUTE_URL.test(url)) {
      warnings.push(`${path}: link must be an absolute http(s) URL`);
      return null;
    }
    return { kind: "link", title, url };
  }

  warnings.push(`${path}: expected "items", "doc" or "url"`);
  return null;
}

/**
 * Reads a navigation map stored as a JSON property:
 * `{ title, items: [ { title, items } | { title?, doc } | { title, url } ] }`.
 * Returns `null` when the property is not a map at all; bad nodes are skipped
 * and reported in `warnings`.
 */
export function parseNavigation(raw: unknown): NavigationMap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const map = raw as Record<string, unknown>;
  if (!Array.isArray(map.items)) return null;

  const warnings: string[] = [];
  const items = map.items
    .map((node, i) => parseNode(node, `items[${i}]`, warnings))
    .filter((n): n is NavNode => n !== null);

  return {
    title: nonEmptyString(map.title) ?? "Documentation",
    items,
    warnings,
  };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/** Every techDoc identifier the map references, including section landing pages. */
export function collectMappedDocIds(items: NavNode[]): Set<string> {
  const out = new Set<string>();
  const visit = (nodes: NavNode[]) => {
    for (const node of nodes) {
      switch (node.kind) {
        case "section":
          if (node.docId) out.add(node.docId);
          visit(node.items);
          break;
        case "doc":
          out.add(node.docId);
          break;
        case "link":
          break;
        default: {
          const unreachable: never = node;
          throw new Error(`Unhandled navigation node: ${JSON.stringify(unreachable)}`);
        }
      }
    }
  };
  visit(items);
  return out;
}

/**
 * Turns a parsed map into the tree the sidebar renders. Order follows the map.
 * A section with a landing doc gets that doc as its first child. Sections with
 * nothing left to show are dropped.
 */
export function buildNavRenderTree(
  items: NavNode[],
  ctx: NavRenderContext,
  keyPrefix = "nav"
): NavRenderNode[] {
  const out: NavRenderNode[] = [];
  items.forEach((node, i) => {
    const key = `${keyPrefix}/${i}`;
    switch (node.kind) {
      case "section": {
        const children: NavRenderNode[] = [];
        if (node.docId) {
          const landing = docNode(node.docId, undefined, `${key}/landing`, ctx);
          if (landing) children.push(landing);
        }
        children.push(...buildNavRenderTree(node.items, ctx, key));
        if (children.length > 0) {
          out.push({ kind: "section", key, title: node.title, children });
        }
        break;
      }
      case "doc": {
        const rendered = docNode(node.docId, node.title, key, ctx);
        if (rendered) out.push(rendered);
        break;
      }
      case "link": {
        if (!ctx.searching) {
          out.push({ kind: "link", key, title: node.title, url: node.url });
        }
        break;
      }
      default: {
        const unreachable: never = node;
        throw new Error(`Unhandled navigation node: ${JSON.stringify(unreachable)}`);
      }
    }
  });
  return out;
}

function docNode(
  docId: string,
  titleOverride: string | undefined,
  key: string,
  ctx: NavRenderContext
): NavRenderNode | null {
  const doc = ctx.docsById.get(docId);
  if (!doc) {
    if (ctx.searching) return null;
    return { kind: "missing", key, title: titleOverride ?? docId, docId };
  }
  if (!ctx.visibleIds.has(docId)) return null;
  return { kind: "doc", key, title: titleOverride ?? doc.title, docId };
}
