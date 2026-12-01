import { useState, type ComponentProps } from "react";
import type { TechDocEntity } from "../../types";
import {
  confluenceAbsoluteHref,
  isExternalHref,
  resolveInternalDocTarget,
  resolveInternalHrefSpec,
  type InternalDocTarget,
} from "../../utils/internalDocLinks";

export type MarkdownNavigate = (target: InternalDocTarget) => void;

type AnchorProps = ComponentProps<"a">;

type MarkdownLinkProps = AnchorProps & {
  currentDoc: TechDocEntity;
  docPathIndex: Map<string, string>;
  resolveLinkTarget: (
    href: string | undefined,
    currentDoc: TechDocEntity
  ) => Promise<InternalDocTarget | null>;
  onNavigate: MarkdownNavigate;
};

export function MarkdownLink({
  href,
  children,
  className,
  currentDoc,
  docPathIndex,
  resolveLinkTarget,
  onNavigate,
  ...rest
}: MarkdownLinkProps) {
  const [resolving, setResolving] = useState(false);

  const loadedTarget = resolveInternalDocTarget(href, currentDoc, docPathIndex);
  const hrefSpec = loadedTarget ? null : resolveInternalHrefSpec(href, currentDoc);
  const isInternal = Boolean(loadedTarget || hrefSpec);

  const handleClick = async () => {
    if (loadedTarget) {
      onNavigate(loadedTarget);
      return;
    }
    if (!hrefSpec || resolving) return;
    if (hrefSpec.kind === "hash") {
      onNavigate(hrefSpec);
      return;
    }
    setResolving(true);
    try {
      const target = await resolveLinkTarget(href, currentDoc);
      if (target) onNavigate(target);
    } finally {
      setResolving(false);
    }
  };

  if (isInternal) {
    return (
      <button
        type="button"
        className={["doc-inline-link", className].filter(Boolean).join(" ")}
        disabled={resolving}
        aria-busy={resolving}
        onClick={() => void handleClick()}
      >
        {children}
      </button>
    );
  }

  // Root-relative Confluence links become absolute so they open Confluence
  const linkHref = confluenceAbsoluteHref(href, currentDoc);
  const external = linkHref && isExternalHref(linkHref);
  return (
    <a
      {...rest}
      href={linkHref}
      className={className}
      {...(external
        ? { target: "_blank", rel: "noopener noreferrer" }
        : undefined)}
    >
      {children}
    </a>
  );
}

