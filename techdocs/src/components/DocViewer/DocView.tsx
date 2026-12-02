import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TechDocEntity } from "../../types";
import { pickLastUpdatedRaw } from "../../utils/techDocProperties";
import { copyText } from "../../utils/clipboard";
import {
  buildDocPathIndex,
  type InternalDocTarget,
} from "../../utils/internalDocLinks";
import type { MarkdownNavigate } from "./markdownComponents";
import { TechDocsMarkdownPreview } from "./MarkdownPreview/TechDocsMarkdownPreview";

interface DocViewerProps {
  doc: TechDocEntity | null;
  docs: TechDocEntity[];
  resolveLinkTarget: (
    href: string | undefined,
    currentDoc: TechDocEntity
  ) => Promise<InternalDocTarget | null>;
  onSelectDoc: (docId: string) => void;
  /** Link to share for the open doc (its Port entity page), or null if unknown. */
  shareUrl?: string | null;
}

type CopyState = "idle" | "copied" | "failed";

/** "Copy link" button that copies `url`; shows it for manual copy if the clipboard is blocked. */
function CopyLinkButton({ url }: { url: string }) {
  const [state, setState] = useState<CopyState>("idle");

  // A different doc resets the button
  useEffect(() => setState("idle"), [url]);

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  const handleClick = async () => {
    setState((await copyText(url)) ? "copied" : "failed");
  };

  const copied = state === "copied";
  return (
    <>
      <button
        type="button"
        className="doc-source-file-link doc-copy-link"
        onClick={() => void handleClick()}
        title={copied ? "Link copied" : "Copy link to this doc"}
        aria-label="Copy link to this doc"
      >
        <span className="doc-source-file-cta">
          {copied ? "Copied" : "Copy link"}
        </span>
        {copied ? (
          <svg
            className="doc-source-file-icon"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg
            className="doc-source-file-icon"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        )}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {copied ? "Link copied" : ""}
      </span>
      {state === "failed" ? (
        <input
          className="doc-copy-link-fallback"
          readOnly
          value={url}
          aria-label="Link to this doc. Copy it manually."
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
        />
      ) : null}
    </>
  );
}

function formatDisplayDate(iso: string): string {
  const d = new Date(iso.trim());
  if (Number.isNaN(d.getTime())) return iso.trim();
  return d.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

type PendingDocScroll = { docId: string; hash: string };

function scrollToHash(hash: string) {
  const id = decodeURIComponent(hash);
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

export function DocViewer({
  doc,
  docs,
  resolveLinkTarget,
  onSelectDoc,
  shareUrl,
}: DocViewerProps) {
  if (!doc) {
    return (
      <div className="doc-viewer doc-empty">
        <div className="doc-empty-card">
          <p className="doc-empty-title">Choose a document</p>
          <p className="doc-empty-sub">
            Pick a page from the sidebar to read the documentation.
          </p>
        </div>
      </div>
    );
  }

  return (
    <DocViewerContent
      doc={doc}
      docs={docs}
      resolveLinkTarget={resolveLinkTarget}
      onSelectDoc={onSelectDoc}
      shareUrl={shareUrl}
    />
  );
}

function DocViewerContent({
  doc,
  docs,
  resolveLinkTarget,
  onSelectDoc,
  shareUrl,
}: {
  doc: TechDocEntity;
  docs: TechDocEntity[];
  resolveLinkTarget: (
    href: string | undefined,
    currentDoc: TechDocEntity
  ) => Promise<InternalDocTarget | null>;
  shareUrl?: string | null;
  onSelectDoc: (docId: string) => void;
}) {
  const pendingScrollRef = useRef<PendingDocScroll | null>(null);

  const onNavigate: MarkdownNavigate = useCallback(
    (target: InternalDocTarget) => {
      if (target.kind === "hash") {
        scrollToHash(target.hash);
        return;
      }
      if (target.hash) {
        pendingScrollRef.current = { docId: target.docId, hash: target.hash };
      } else {
        pendingScrollRef.current = null;
      }
      onSelectDoc(target.docId);
    },
    [onSelectDoc]
  );

  const docPathIndex = useMemo(() => buildDocPathIndex(docs), [docs]);

  useEffect(() => {
    const pending = pendingScrollRef.current;
    if (!pending || pending.docId !== doc.identifier) return;
    pendingScrollRef.current = null;
    requestAnimationFrame(() => scrollToHash(pending.hash));
  }, [doc.identifier]);

  const { content, filePath, url } = doc.properties;
  const breadcrumb = filePath || "README.md";

  const props = doc.properties as Record<string, unknown>;
  const lastUpdateRaw = pickLastUpdatedRaw(props, doc.updatedAt);
  const lastUpdateLabel = lastUpdateRaw ? formatDisplayDate(lastUpdateRaw) : null;

  return (
    <div className="doc-viewer">
      <div className="doc-body">
        <div className="doc-main">
          <div className="doc-content-surface">
            <header className="doc-header">
              <div className="doc-header-left">
                <p className="doc-header-eyebrow">Documentation</p>
                <h1 className="doc-title">{doc.title}</h1>
                <div className="doc-header-row">
                  <div className="doc-header-row-start">
                    {lastUpdateLabel ? (
                      <div className="doc-meta" aria-label="Document metadata">
                        <span className="doc-meta-item">
                          <svg
                            className="doc-meta-svg"
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden
                          >
                            <circle cx="12" cy="12" r="10" />
                            <path d="M12 6v6l4 2" />
                          </svg>
                          Last update: {lastUpdateLabel}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <div className="doc-header-row-end">
                    {shareUrl ? <CopyLinkButton url={shareUrl} /> : null}
                    {url ? (
                      <a
                        href={url}
                        className="doc-source-file-link"
                        target="_blank"
                        rel="noopener noreferrer"
                        title={url}
                        aria-label={`View source (${breadcrumb}) in new tab`}
                      >
                        <span className="doc-source-file-cta">View source</span>
                        <svg
                          className="doc-source-file-icon"
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden
                        >
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                          <polyline points="15 3 21 3 21 9" />
                          <line x1="10" y1="14" x2="21" y2="3" />
                        </svg>
                      </a>
                    ) : (
                      <span className="doc-source-file-path--solo">
                        {breadcrumb}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </header>
            <div className="doc-prose-region">
              <article className="doc-content">
                <TechDocsMarkdownPreview
                  value={content || "*No content available.*"}
                  currentDoc={doc}
                  docPathIndex={docPathIndex}
                  resolveLinkTarget={resolveLinkTarget}
                  onNavigate={onNavigate}
                />
              </article>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
