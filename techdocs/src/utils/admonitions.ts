/**
 * MkDocs admonitions → GitHub alerts.
 *
 * Docs written for MkDocs (and Backstage TechDocs) use admonitions:
 *
 *     !!! warning "Heads up"
 *         Don't deploy on Fridays.
 *
 * Plain Markdown shows those as raw text. The viewer already renders GitHub
 * alerts (`> [!WARNING]`) as callout boxes, so admonitions are rewritten into
 * that syntax before rendering:
 *
 *     > [!WARNING]
 *     > **Heads up**
 *     >
 *     > Don't deploy on Fridays.
 *
 * - Every MkDocs type maps to the closest of GitHub's five; unknown types → NOTE.
 * - A custom title becomes a bold first line; `""` (no title) is dropped.
 * - Collapsible blocks (`???`, `???+`) render as normal, always-open alerts.
 * - Nested admonitions are converted; fenced code blocks are left alone.
 */

type AlertType = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

const TYPE_MAP: Record<string, AlertType> = {
  note: "NOTE",
  abstract: "NOTE",
  summary: "NOTE",
  tldr: "NOTE",
  info: "NOTE",
  todo: "NOTE",
  question: "NOTE",
  help: "NOTE",
  faq: "NOTE",
  example: "NOTE",
  quote: "NOTE",
  cite: "NOTE",
  tip: "TIP",
  hint: "TIP",
  success: "TIP",
  check: "TIP",
  done: "TIP",
  important: "IMPORTANT",
  warning: "WARNING",
  caution: "WARNING",
  attention: "WARNING",
  danger: "CAUTION",
  error: "CAUTION",
  failure: "CAUTION",
  fail: "CAUTION",
  missing: "CAUTION",
  bug: "CAUTION",
};

/** `!!! type "Optional title"`, `??? type`, `???+ type` */
const HEADER = /^([ \t]*)(?:!!!|\?\?\?\+?)[ \t]+([\w-]+)(.*)$/;
const FENCE = /^[ \t]*(`{3,}|~{3,})/;
const BODY_INDENT = "    ";

/** Quick check so docs without admonitions skip the rewrite entirely. */
const HAS_ADMONITION = /^[ \t]*(?:!!!|\?\?\?)/m;

export function convertAdmonitions(markdown: string): string {
  if (!HAS_ADMONITION.test(markdown)) return markdown;
  return convertLines(markdown.split("\n")).join("\n");
}

function convertLines(lines: string[]): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const fenceMatch = FENCE.exec(line);

    if (fence) {
      out.push(line);
      // A fence closes with the same character, at least as long
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence[0] &&
        fenceMatch[1].length >= fence.length
      ) {
        fence = null;
      }
      i++;
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      out.push(line);
      i++;
      continue;
    }

    const header = HEADER.exec(line);
    if (!header) {
      out.push(line);
      i++;
      continue;
    }

    const [, indent, rawType, rest] = header;
    const type = TYPE_MAP[rawType.toLowerCase()] ?? "NOTE";
    const title = /"(.*)"/.exec(rest)?.[1].trim();
    const bodyIndent = indent.replace(/\t/g, BODY_INDENT) + BODY_INDENT;

    // Body: lines indented one level deeper than the header, with blank lines
    // allowed in between
    i++;
    const body: string[] = [];
    while (i < lines.length) {
      const next = lines[i];
      if (next.trim() === "") {
        body.push("");
        i++;
        continue;
      }
      const expanded = next.replace(/\t/g, BODY_INDENT);
      if (!expanded.startsWith(bodyIndent)) break;
      body.push(expanded.slice(bodyIndent.length));
      i++;
    }
    let trailingBlank = 0;
    while (body.length && body[body.length - 1] === "") {
      body.pop();
      trailingBlank++;
    }

    const inner = body.length ? convertLines(body) : [];
    const block = [`[!${type}]`];
    if (title) block.push(`**${title}**`, ...(inner.length ? [""] : []));
    block.push(...inner);

    for (const b of block) out.push(`${indent}> ${b}`.trimEnd());
    for (let k = 0; k < trailingBlank; k++) out.push("");
  }

  return out;
}
