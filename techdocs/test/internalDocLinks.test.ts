// Run with `npm test` (Node's built-in test runner, no extra dependencies).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildDocPathIndex,
  confluenceAbsoluteHref,
  confluencePageRef,
  resolveInternalDocTarget,
} from "../src/utils/internalDocLinks.ts";
import type { TechDocEntity } from "../src/types.ts";

const CLOUD = "https://getport-dev-pages.atlassian.net";
const DC = "https://confluence.acme.com/confluence";

function doc(
  identifier: string,
  url: string,
  repository = "",
  filePath = ""
): TechDocEntity {
  return {
    identifier,
    title: identifier,
    properties: { content: "", filePath, folderPath: "", url },
    relations: { repository },
  };
}

const dataFlow = doc(
  "confluence-5701633",
  `${CLOUD}/wiki/spaces/ENG/pages/5701633/Data+flow`
);
const guestAccess = doc(
  "confluence-6160409",
  `${CLOUD}/wiki/spaces/ITOPS/pages/6160409/Office+guest+access`
);
const dcRunbook = doc("dc-777", `${DC}/spaces/OPS/pages/777/Runbook`);
const ghReadme = doc(
  "gh-readme",
  "https://github.com/o/r/blob/main/README.md",
  "o/r",
  "README.md"
);
const ghGuide = doc(
  "gh-guide",
  "https://github.com/o/r/blob/main/docs/guide.md",
  "o/r",
  "docs/guide.md"
);

const index = buildDocPathIndex([
  dataFlow,
  guestAccess,
  dcRunbook,
  ghReadme,
  ghGuide,
]);

const opens = (docId: string) => ({ kind: "doc", docId, hash: null });

describe("confluencePageRef", () => {
  it("reads host and page ID from Cloud page URLs", () => {
    assert.deepEqual(
      confluencePageRef(`${CLOUD}/wiki/spaces/ENG/pages/5701633/Data+flow`),
      { host: "getport-dev-pages.atlassian.net", pageId: "5701633" }
    );
  });

  it("reads viewpage.action?pageId=", () => {
    assert.equal(
      confluencePageRef(`${CLOUD}/wiki/pages/viewpage.action?pageId=5701633`)
        ?.pageId,
      "5701633"
    );
  });

  it("reads Data Center URLs with a context path", () => {
    assert.equal(
      confluencePageRef(`${DC}/pages/viewpage.action?pageId=777`)?.pageId,
      "777"
    );
    assert.equal(
      confluencePageRef(`${DC}/spaces/OPS/pages/777/Runbook`)?.pageId,
      "777"
    );
  });

  it("lowercases the host", () => {
    assert.equal(
      confluencePageRef("https://Example.Atlassian.NET/wiki/spaces/A/pages/1/X")
        ?.host,
      "example.atlassian.net"
    );
  });

  it("resolves root-relative links only when given a base", () => {
    assert.equal(confluencePageRef("/wiki/spaces/ENG/pages/5701633/X"), null);
    assert.equal(
      confluencePageRef("/wiki/spaces/ENG/pages/5701633/X", `${CLOUD}/wiki/`)
        ?.pageId,
      "5701633"
    );
  });

  it("returns null for anything that isn't a page link", () => {
    for (const url of [
      undefined,
      "",
      `${CLOUD}/wiki/x/AbCd`,
      `${CLOUD}/wiki/pages/viewpage.action?pageId=abc`,
      "https://github.com/o/r/blob/main/docs/guide.md",
      "mailto:someone@example.com",
      "docs/guide.md",
    ]) {
      assert.equal(confluencePageRef(url), null, String(url));
    }
  });
});

describe("resolveInternalDocTarget: Confluence links", () => {
  it("opens a loaded page in the widget", () => {
    assert.deepEqual(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/spaces/ENG/pages/5701633/Data+flow`,
        guestAccess,
        index
      ),
      opens("confluence-5701633")
    );
  });

  it("matches by page ID, ignoring an outdated title", () => {
    assert.deepEqual(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/spaces/ENG/pages/5701633/Old+name`,
        guestAccess,
        index
      ),
      opens("confluence-5701633")
    );
  });

  it("drops the anchor and opens the page at the top", () => {
    assert.deepEqual(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/spaces/ENG/pages/5701633#Section`,
        guestAccess,
        index
      ),
      opens("confluence-5701633")
    );
  });

  it("matches viewpage.action links", () => {
    assert.deepEqual(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/pages/viewpage.action?pageId=5701633`,
        guestAccess,
        index
      ),
      opens("confluence-5701633")
    );
  });

  it("resolves root-relative links against the current doc's site", () => {
    assert.deepEqual(
      resolveInternalDocTarget(
        "/wiki/spaces/ENG/pages/5701633/Data+flow",
        guestAccess,
        index
      ),
      opens("confluence-5701633")
    );
    assert.deepEqual(
      resolveInternalDocTarget(
        "/confluence/pages/viewpage.action?pageId=777",
        dcRunbook,
        index
      ),
      opens("dc-777")
    );
  });

  it("opens from a GitHub doc too", () => {
    assert.deepEqual(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/spaces/ENG/pages/5701633/Data+flow`,
        ghReadme,
        index
      ),
      opens("confluence-5701633")
    );
  });

  it("stays external when the page isn't loaded", () => {
    assert.equal(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/spaces/ENG/pages/5079041/System+overview`,
        guestAccess,
        index
      ),
      null
    );
    assert.equal(
      resolveInternalDocTarget(
        "/wiki/spaces/ENG/pages/5079041/System+overview",
        guestAccess,
        index
      ),
      null
    );
  });

  it("stays external for the same page ID on another site", () => {
    assert.equal(
      resolveInternalDocTarget(
        "https://other.atlassian.net/wiki/spaces/ENG/pages/5701633/Data+flow",
        guestAccess,
        index
      ),
      null
    );
  });

  it("stays external for short links", () => {
    assert.equal(
      resolveInternalDocTarget(`${CLOUD}/wiki/x/AbCd`, guestAccess, index),
      null
    );
  });
});

describe("resolveInternalDocTarget: existing GitHub behaviour is unchanged", () => {
  it("resolves relative and repo-root links", () => {
    assert.deepEqual(
      resolveInternalDocTarget("docs/guide.md", ghReadme, index),
      opens("gh-guide")
    );
    assert.deepEqual(
      resolveInternalDocTarget("/docs/guide.md", ghReadme, index),
      opens("gh-guide")
    );
  });

  it("keeps full GitHub URLs and other sites external", () => {
    assert.equal(
      resolveInternalDocTarget(
        "https://github.com/o/r/blob/main/docs/guide.md",
        ghReadme,
        index
      ),
      null
    );
    assert.equal(
      resolveInternalDocTarget("https://docs.port.io", ghReadme, index),
      null
    );
  });

  it("does not treat /wiki paths in a GitHub doc as Confluence", () => {
    assert.equal(
      resolveInternalDocTarget(
        "/wiki/spaces/ENG/pages/5701633/Data+flow",
        ghReadme,
        index
      ),
      null
    );
  });

  it("returns same-page anchors", () => {
    assert.deepEqual(resolveInternalDocTarget("#intro", ghReadme, index), {
      kind: "hash",
      hash: "intro",
    });
  });
});

describe("buildDocPathIndex", () => {
  it("indexes Confluence docs without a repository", () => {
    const only = buildDocPathIndex([dataFlow]);
    assert.equal(only.size, 1);
    assert.deepEqual(
      resolveInternalDocTarget(
        `${CLOUD}/wiki/spaces/ENG/pages/5701633/X`,
        dataFlow,
        only
      ),
      opens("confluence-5701633")
    );
  });

  it("skips docs whose url isn't a Confluence page", () => {
    const only = buildDocPathIndex([doc("no-url", ""), ghGuide]);
    assert.equal(only.size, 1);
  });
});

describe("confluenceAbsoluteHref", () => {
  it("makes root-relative links in a Confluence doc absolute", () => {
    assert.equal(
      confluenceAbsoluteHref(
        "/wiki/spaces/ENG/pages/5079041/System+overview",
        guestAccess
      ),
      `${CLOUD}/wiki/spaces/ENG/pages/5079041/System+overview`
    );
    assert.equal(
      confluenceAbsoluteHref("/confluence/display/OPS/X", dcRunbook),
      "https://confluence.acme.com/confluence/display/OPS/X"
    );
  });

  it("leaves everything else unchanged", () => {
    const cases: [string | undefined, TechDocEntity][] = [
      [undefined, guestAccess],
      ["#a", guestAccess],
      ["//cdn.example.com/x", guestAccess],
      ["docs/x.md", guestAccess],
      ["https://docs.port.io", guestAccess],
      ["/docs/guide.md", ghReadme],
    ];
    for (const [href, current] of cases) {
      assert.equal(confluenceAbsoluteHref(href, current), href, String(href));
    }
  });
});
