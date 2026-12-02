import { useState, useMemo, useCallback, useEffect } from "react";
import { flushSync } from "react-dom";
import "./App.css";
import { usePostMessageData } from "./hooks/usePostMessageData";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { Sidebar } from "./components/Sidebar";
import { DocViewer } from "./components/DocViewer/DocView";
import { ColumnResizeHandle } from "./components/ColumnResizeHandle";
import {
  readSidebarWidth,
  writeSidebarWidth,
} from "./utils/columnWidthStorage";
import type { PluginConfig, Params } from "./types";
import { fetchTechDocByFilePath } from "./api/fetchDocs";
import { useDocs } from "./hooks/useDocs";
import type { TechDocEntity } from "./types";
import {
  buildDocPathIndex,
  resolveInternalDocTarget,
  resolveInternalHrefSpec,
  type InternalDocTarget,
} from "./utils/internalDocLinks";
import { LoadingDocsView } from "./components/DocViewer/LoadingDocsView";
import { ErrorDocView } from "./components/DocViewer/ErrorDocView";
import { portAppOrigin, techDocEntityUrl } from "./utils/docLink";
import {
  matchesSourceFilter,
  readSelectedSource,
  sourceStorageKey,
  writeSelectedSource,
} from "./utils/sourceFilter";

function blueprintParamValue(value: unknown, fallback: string): string {
  if (value == null || value === "") return fallback;
  if (typeof value === "string") {
    const t = value.trim();
    return t ? t : fallback;
  }
  if (typeof value === "object" && value !== null && "identifier" in value) {
    const id = (value as { identifier: unknown }).identifier;
    if (typeof id === "string" && id.trim()) return id.trim();
  }
  return fallback;
}

function configFromParams(params: Params, selectedSource: string): PluginConfig {
  const techDocBlueprint = blueprintParamValue(
    params["techDocBlueprint"]?.value,
    "techDoc"
  );
  const techdocsSourceBlueprint = blueprintParamValue(
    params["techdocsSourceBlueprint"]?.value,
    "githubRepository"
  );
  return {
    techDocBlueprint,
    techdocsSourceBlueprint,
    relatedToDirection: "downstream",
    sources: selectedSource ? [selectedSource] : [],
  };
}

export function App() {
  const { params, portToken, portApiBaseUrl, page } = usePostMessageData();
  /** Source picked in the sidebar dropdown; `""` means All. Saved per page. */
  const sourceKey = sourceStorageKey(page?.identifier);
  const [selectedSource, setSelectedSource] = useState(() =>
    readSelectedSource(sourceKey)
  );
  // Port can send the page after the first render, so re-read when it arrives
  useEffect(() => {
    setSelectedSource(readSelectedSource(sourceKey));
  }, [sourceKey]);
  const handleSourceChange = useCallback(
    (source: string) => {
      setSelectedSource(source);
      writeSelectedSource(sourceKey, source);
    },
    [sourceKey]
  );
  const config = configFromParams(params, selectedSource);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const layoutStacked = useMediaQuery("(max-width: 768px)");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(readSidebarWidth);
  const {
    docs: loadedDocs,
    isLoading,
    error,
    fetchMoreDocs,
    hasMoreDocs,
    isFetchingMoreDocs,
    isSwitchingSource,
    sourceOptions,
    sourceOptionsReady,
    isEntityPage,
  } = useDocs(config);

  // A saved source that no longer exists falls back to All
  useEffect(() => {
    if (
      selectedSource &&
      sourceOptionsReady &&
      !sourceOptions.includes(selectedSource)
    ) {
      handleSourceChange("");
    }
  }, [selectedSource, sourceOptions, sourceOptionsReady, handleSourceChange]);

  const [fetchedDocs, setFetchedDocs] = useState<TechDocEntity[]>([]);

  // Docs fetched to resolve internal links belong to the source they were
  // fetched under, so drop them when the source changes
  useEffect(() => {
    setFetchedDocs([]);
  }, [selectedSource]);

  const docs = useMemo(() => {
    const seen = new Set<string>();
    const out: TechDocEntity[] = [];
    for (const doc of [...loadedDocs, ...fetchedDocs]) {
      if (seen.has(doc.identifier)) continue;
      // Guards against any doc outside the selected source reaching the sidebar
      if (!matchesSourceFilter(doc.properties, config.sources)) continue;
      seen.add(doc.identifier);
      out.push(doc);
    }
    return out;
  }, [loadedDocs, fetchedDocs, config.sources]);

  const resolveLinkTarget = useCallback(
    async (
      href: string | undefined,
      currentDoc: TechDocEntity
    ): Promise<InternalDocTarget | null> => {
      const index = buildDocPathIndex(docs);
      const loaded = resolveInternalDocTarget(href, currentDoc, index);
      if (loaded) return loaded;

      const spec = resolveInternalHrefSpec(href, currentDoc);
      if (!spec || spec.kind === "hash") return spec;

      const repository = currentDoc.relations.repository;
      if (!repository || !portApiBaseUrl || !portToken) return null;

      const fetched = await fetchTechDocByFilePath(
        portApiBaseUrl,
        portToken,
        config.techDocBlueprint,
        config.techdocsSourceBlueprint,
        repository,
        spec.filePath,
        config.sources
      );
      if (!fetched) return null;

      flushSync(() => {
        setFetchedDocs((prev) =>
          prev.some((d) => d.identifier === fetched.identifier)
            ? prev
            : [...prev, fetched]
        );
      });

      return { kind: "doc", docId: fetched.identifier, hash: spec.hash };
    },
    [docs, portApiBaseUrl, portToken, config]
  );

  const onSidebarDrag = useCallback((deltaX: number) => {
    setSidebarWidth((w) => {
      const next = Math.min(560, Math.max(180, w + deltaX));
      writeSidebarWidth(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (activeDocId == null) return;
    if (!docs.some((d) => d.identifier === activeDocId)) {
      setActiveDocId(null);
    }
  }, [docs, activeDocId]);

  useEffect(() => {
    if (!layoutStacked) setMobileSidebarOpen(false);
  }, [layoutStacked]);

  useEffect(() => {
    if (!layoutStacked || !mobileSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSidebarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layoutStacked, mobileSidebarOpen]);

  const handleSelectDoc = useCallback(
    (docId: string) => {
      setActiveDocId(docId);
      if (layoutStacked) setMobileSidebarOpen(false);
    },
    [layoutStacked]
  );

  const activeDoc = useMemo(
    () => docs.find((d) => d.identifier === activeDocId) ?? null,
    [docs, activeDocId]
  );

  // Link to the open doc's entity page in Port, for the Copy link button
  const shareUrl = useMemo(() => {
    if (!activeDoc) return null;
    const origin = portAppOrigin(portApiBaseUrl, document.referrer);
    return origin
      ? techDocEntityUrl(origin, config.techDocBlueprint, activeDoc.identifier)
      : null;
  }, [activeDoc, portApiBaseUrl, config.techDocBlueprint]);

  if (!portApiBaseUrl || !portToken) {
    return (
      <div className="shell">
        <p className="muted">
          Waiting for Port context... If you opened this file directly, embed it
          in a Port dashboard or entity page instead.
        </p>
      </div>
    );
  }

  if (isLoading) {
    return <LoadingDocsView />;
  }

  if (error) {
    return <ErrorDocView error={error} />;
  }

  return (
    <div className="layout">
      {layoutStacked ? (
        <div
          className={`layout-sidebar-mobile ${mobileSidebarOpen ? "is-open" : ""}`}
        >
          {!mobileSidebarOpen ? (
            <button
              type="button"
              className="sidebar-mobile-reveal"
              aria-expanded={mobileSidebarOpen}
              aria-controls="sidebar-mobile-panel"
              onClick={() => setMobileSidebarOpen(true)}
            >
              <span className="sidebar-mobile-reveal-label">Documentation</span>
              <span className="sidebar-mobile-reveal-icon" aria-hidden>
                &#9776;
              </span>
            </button>
          ) : null}
          <div
            className="sidebar-mobile-backdrop"
            aria-hidden={!mobileSidebarOpen}
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div
            id="sidebar-mobile-panel"
            className="sidebar-mobile-panel"
            role="dialog"
            aria-modal={mobileSidebarOpen}
            aria-label="Documentation"
            aria-hidden={!mobileSidebarOpen}
          >
            <div className="sidebar-mobile-toolbar">
              <button
                type="button"
                className="sidebar-mobile-close"
                aria-label="Close documentation list"
                onClick={() => setMobileSidebarOpen(false)}
              >
                &#10005;
              </button>
            </div>
            <Sidebar
              docs={docs}
              activeDocId={activeDocId}
              onSelect={handleSelectDoc}
              hasMoreDocs={hasMoreDocs}
              isFetchingMoreDocs={isFetchingMoreDocs}
              onLoadMoreDocs={fetchMoreDocs}
              sourceOptions={sourceOptions}
              selectedSource={selectedSource}
              onSourceChange={handleSourceChange}
              isSwitchingSource={isSwitchingSource}
              collapseFolders={!isEntityPage}
            />
          </div>
        </div>
      ) : (
        <>
          <div
            className="layout-sidebar-column"
            style={{ width: sidebarWidth }}
          >
            <Sidebar
              docs={docs}
              activeDocId={activeDocId}
              onSelect={handleSelectDoc}
              hasMoreDocs={hasMoreDocs}
              isFetchingMoreDocs={isFetchingMoreDocs}
              onLoadMoreDocs={fetchMoreDocs}
              sourceOptions={sourceOptions}
              selectedSource={selectedSource}
              onSourceChange={handleSourceChange}
              isSwitchingSource={isSwitchingSource}
              collapseFolders={!isEntityPage}
            />
          </div>
          <ColumnResizeHandle
            ariaLabel="Resize sidebar"
            onDrag={onSidebarDrag}
          />
        </>
      )}
      <DocViewer
        doc={activeDoc}
        docs={docs}
        resolveLinkTarget={resolveLinkTarget}
        onSelectDoc={handleSelectDoc}
        shareUrl={shareUrl}
      />
    </div>
  );
}
