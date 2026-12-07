import { useCallback, useMemo, useState, type UIEvent } from "react";
import type { NavigationMap, TechDocEntity } from "../types";
import { buildNavRenderTree, type NavRenderNode } from "../utils/navigation";

interface SidebarProps {
  docs: TechDocEntity[];
  /** Curated navigation map; when absent the sidebar shows the file tree. */
  navigation?: NavigationMap | null;
  activeDocId: string | null;
  onSelect: (docId: string) => void;
  /** When true, more catalog pages can be loaded (API returned a non-empty `next`). */
  hasMoreDocs?: boolean;
  isFetchingMoreDocs?: boolean;
  onLoadMoreDocs?: () => void;
  /** Distinct `source` values for the dropdown; hidden when empty. */
  sourceOptions?: string[];
  /** Selected source, or `""` for All. */
  selectedSource?: string;
  onSourceChange?: (source: string) => void;
  /** True while docs for a newly selected source are loading. */
  isSwitchingSource?: boolean;
}

/** Case-insensitive match on title, file path and markdown content. */
function matchesSearch(doc: TechDocEntity, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [doc.title, doc.properties.filePath, doc.properties.content].some(
    (v) => typeof v === "string" && v.toLowerCase().includes(q)
  );
}

interface TreeNode {
  label: string;
  docId?: string;
  children: Map<string, TreeNode>;
}

function buildTree(docs: TechDocEntity[]): Map<string, TreeNode> {
  const repos = new Map<string, TreeNode>();

  for (const doc of docs) {
    const repoName = doc.relations.repository;
    if (!repos.has(repoName)) {
      repos.set(repoName, { label: repoName, children: new Map() });
    }
    const repoNode = repos.get(repoName)!;

    const folderPath = doc.properties.folderPath;
    if (!folderPath) {
      repoNode.children.set(doc.identifier, {
        label: doc.title,
        docId: doc.identifier,
        children: new Map(),
      });
      continue;
    }

    const segments = folderPath.split("/");
    let current = repoNode;
    for (const seg of segments) {
      if (!current.children.has(seg)) {
        current.children.set(seg, { label: seg, children: new Map() });
      }
      current = current.children.get(seg)!;
    }

    current.children.set(doc.identifier, {
      label: doc.title,
      docId: doc.identifier,
      children: new Map(),
    });
  }

  return repos;
}

function TreeItem({
  node,
  depth,
  activeDocId,
  onSelect,
}: {
  node: TreeNode;
  depth: number;
  activeDocId: string | null;
  onSelect: (docId: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = node.children.size > 0;
  const isDoc = !!node.docId;
  const isActive = isDoc && node.docId === activeDocId;

  const handleClick = () => {
    if (isDoc) {
      onSelect(node.docId!);
    } else if (hasChildren) {
      setExpanded(!expanded);
    }
  };

  return (
    <li className="tree-item">
      <button
        className={`tree-button ${isActive ? "tree-active" : ""} ${isDoc ? "tree-doc" : "tree-folder"}`}
        style={{ paddingLeft: `${12 + depth * 16}px` }}
        onClick={handleClick}
        title={node.label}
      >
        {!isDoc && hasChildren && (
          <span className={`tree-chevron ${expanded ? "expanded" : ""}`}>
            &#9654;
          </span>
        )}
        <span className="tree-label">{node.label}</span>
      </button>
      {hasChildren && expanded && (
        <ul className="tree-list">
          {Array.from(node.children.values()).map((child) => (
            <TreeItem
              key={child.docId ?? child.label}
              node={child}
              depth={depth + 1}
              activeDocId={activeDocId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function NavSection({
  node,
  depth,
  activeDocId,
  onSelect,
}: {
  node: Extract<NavRenderNode, { kind: "section" }>;
  depth: number;
  activeDocId: string | null;
  onSelect: (docId: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <li className="tree-item">
      <button
        className="tree-button tree-folder"
        style={{ paddingLeft: `${12 + depth * 16}px` }}
        onClick={() => setExpanded(!expanded)}
        title={node.title}
        aria-expanded={expanded}
      >
        <span className={`tree-chevron ${expanded ? "expanded" : ""}`}>&#9654;</span>
        <span className="tree-label">{node.title}</span>
      </button>
      {expanded && (
        <ul className="tree-list">
          {node.children.map((child) => (
            <NavItem
              key={child.key}
              node={child}
              depth={depth + 1}
              activeDocId={activeDocId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function NavItem({
  node,
  depth,
  activeDocId,
  onSelect,
}: {
  node: NavRenderNode;
  depth: number;
  activeDocId: string | null;
  onSelect: (docId: string) => void;
}) {
  const indent = { paddingLeft: `${12 + depth * 16}px` };
  switch (node.kind) {
    case "section":
      return (
        <NavSection
          node={node}
          depth={depth}
          activeDocId={activeDocId}
          onSelect={onSelect}
        />
      );
    case "doc":
      return (
        <li className="tree-item">
          <button
            className={`tree-button tree-doc ${node.docId === activeDocId ? "tree-active" : ""}`}
            style={indent}
            onClick={() => onSelect(node.docId)}
            title={node.title}
          >
            <span className="tree-label">{node.title}</span>
          </button>
        </li>
      );
    case "missing":
      return (
        <li className="tree-item">
          <button
            className="tree-button tree-doc tree-missing"
            style={indent}
            disabled
            title={`"${node.docId}" is in the navigation map but was not found in Port`}
          >
            <span className="tree-label">{node.title}</span>
          </button>
        </li>
      );
    case "link":
      return (
        <li className="tree-item">
          <a
            className="tree-button tree-link"
            style={indent}
            href={node.url}
            target="_blank"
            rel="noopener noreferrer"
            title={node.url}
          >
            <span className="tree-label">{node.title}</span>
            <span aria-hidden="true" className="tree-external">&#8599;</span>
          </a>
        </li>
      );
    default: {
      const unreachable: never = node;
      throw new Error(`Unhandled navigation node: ${JSON.stringify(unreachable)}`);
    }
  }
}

const SCROLL_LOAD_THRESHOLD_PX = 72;

export function Sidebar({
  docs,
  navigation = null,
  activeDocId,
  onSelect,
  hasMoreDocs = false,
  isFetchingMoreDocs = false,
  onLoadMoreDocs,
  sourceOptions = [],
  selectedSource = "",
  onSourceChange,
  isSwitchingSource = false,
}: SidebarProps) {
  const [search, setSearch] = useState("");
  const visibleDocs = useMemo(
    () => docs.filter((d) => matchesSearch(d, search)),
    [docs, search]
  );
  const tree = useMemo(
    () => (navigation ? null : buildTree(visibleDocs)),
    [navigation, visibleDocs]
  );
  const navTree = useMemo(() => {
    if (!navigation) return null;
    const visibleIds = new Set(visibleDocs.map((d) => d.identifier));
    const docsById = new Map(docs.map((d) => [d.identifier, d]));
    const searching = search.trim() !== "";
    return buildNavRenderTree(navigation.items, {
      docsById,
      visibleIds,
      searching,
    });
  }, [navigation, docs, visibleDocs, search]);

  const options =
    selectedSource && !sourceOptions.includes(selectedSource)
      ? [...sourceOptions, selectedSource]
      : sourceOptions;

  const handleScroll = useCallback(
    (e: UIEvent<HTMLElement>) => {
      if (!hasMoreDocs || isFetchingMoreDocs || !onLoadMoreDocs) return;
      const el = e.currentTarget;
      const distanceToBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight;
      if (distanceToBottom <= SCROLL_LOAD_THRESHOLD_PX) {
        onLoadMoreDocs();
      }
    },
    [hasMoreDocs, isFetchingMoreDocs, onLoadMoreDocs]
  );

  const nothingToShow = navTree ? navTree.length === 0 : visibleDocs.length === 0;

  return (
    <nav className="sidebar" onScroll={handleScroll}>
      <div className="sidebar-header">{navigation?.title ?? "Documentation"}</div>
      {navigation && navigation.warnings.length > 0 ? (
        <div
          className="sidebar-warnings"
          role="status"
          title={navigation.warnings.join("\n")}
        >
          {navigation.warnings.length} issue
          {navigation.warnings.length === 1 ? "" : "s"} in the navigation map
        </div>
      ) : null}
      <div className="sidebar-controls">
        {options.length > 0 && onSourceChange ? (
          <label className="sidebar-field">
            <span className="sidebar-field-label">Source</span>
            <select
              className="sidebar-select"
              value={selectedSource}
              onChange={(e) => onSourceChange(e.target.value)}
            >
              <option value="">All</option>
              {options.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <input
          type="search"
          className="sidebar-search"
          placeholder="Search docs…"
          aria-label="Search docs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {isSwitchingSource ? (
        // Hide the previous source's docs while the new ones load
        <p className="sidebar-empty" role="status" aria-live="polite">
          Loading…
        </p>
      ) : nothingToShow ? (
        <p className="sidebar-empty">
          {docs.length === 0
            ? "No documents found."
            : "No loaded documents match your search."}
        </p>
      ) : navTree ? (
        <ul className="tree-list tree-root">
          {navTree.map((node) => (
            <NavItem
              key={node.key}
              node={node}
              depth={0}
              activeDocId={activeDocId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      ) : (
        <ul className="tree-list tree-root">
          {Array.from(tree!.values()).map((repoNode) => (
            <li key={repoNode.label} className="tree-repo">
              <div className="tree-repo-label">{repoNode.label}</div>
              <ul className="tree-list">
                {Array.from(repoNode.children.values()).map((child) => (
                  <TreeItem
                    key={child.docId ?? child.label}
                    node={child}
                    depth={0}
                    activeDocId={activeDocId}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {isFetchingMoreDocs ? (
        <div className="sidebar-loading-more" role="status" aria-live="polite">
          Loading more…
        </div>
      ) : null}
    </nav>
  );
}
