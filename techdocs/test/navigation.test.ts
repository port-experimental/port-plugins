// Run with `npm test` (Node's built-in test runner, no extra dependencies).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildNavRenderTree,
  chunk,
  collectMappedDocIds,
  parseNavigation,
  type NavRenderContext,
} from "../src/utils/navigation.ts";
import type { TechDocEntity } from "../src/types.ts";

function doc(identifier: string, title: string): TechDocEntity {
  return {
    identifier,
    title,
    properties: { content: "", filePath: "", folderPath: "", url: "" },
    relations: { repository: "" },
  };
}

const docs = [
  doc("payment-overview", "Payments overview"),
  doc("token-lifecycle", "Token lifecycle"),
  doc("handbook-security", "Security"),
  doc("unmapped-b", "Beta notes"),
  doc("unmapped-a", "Alpha notes"),
];

function ctx(
  visible: string[] = docs.map((d) => d.identifier),
  searching = false
): NavRenderContext {
  return {
    docsById: new Map(docs.map((d) => [d.identifier, d])),
    visibleIds: new Set(visible),
    searching,
  };
}

describe("parseNavigation", () => {
  it("returns null when the property is not a navigation map", () => {
    assert.equal(parseNavigation(undefined), null);
    assert.equal(parseNavigation("items"), null);
    assert.equal(parseNavigation([]), null);
    assert.equal(parseNavigation({ title: "no items" }), null);
  });

  it("keeps the order of nodes as written", () => {
    const map = parseNavigation({
      title: "Handbook",
      items: [
        { title: "Zebra", doc: "z" },
        { title: "Apple", doc: "a" },
      ],
    });
    assert.ok(map);
    assert.equal(map.title, "Handbook");
    assert.deepEqual(
      map.items.map((n) => (n.kind === "doc" ? n.docId : "?")),
      ["z", "a"]
    );
    assert.deepEqual(map.warnings, []);
  });

  it("reads nested sections, doc landing pages and external links", () => {
    const map = parseNavigation({
      items: [
        {
          title: "Services",
          doc: "services-index",
          items: [{ title: "Payments", doc: "payment-overview" }],
        },
        { title: "Radar", url: "https://example.com/radar" },
      ],
    });
    assert.ok(map);
    assert.deepEqual(map.items[0], {
      kind: "section",
      title: "Services",
      docId: "services-index",
      items: [{ kind: "doc", title: "Payments", docId: "payment-overview" }],
    });
    assert.deepEqual(map.items[1], {
      kind: "link",
      title: "Radar",
      url: "https://example.com/radar",
    });
  });

  it("defaults the map title when none is given", () => {
    const map = parseNavigation({ items: [] });
    assert.equal(map?.title, "Documentation");
  });

  it("skips bad nodes and reports a warning for each", () => {
    const map = parseNavigation({
      items: [
        { title: "Good", doc: "good" },
        "not an object",
        { doc: "no-title-section", items: [] },
        { title: "Relative", url: "/wiki/page" },
        { title: "Nothing usable" },
        { title: "Link without url", url: "" },
      ],
    });
    assert.ok(map);
    assert.equal(map.items.length, 1);
    assert.equal(map.warnings.length, 5);
    assert.match(map.warnings[0], /items\[1\]: expected an object/);
    assert.match(map.warnings[1], /items\[2\]: section has no title/);
    assert.match(map.warnings[2], /items\[3\]: link must be an absolute/);
    assert.match(map.warnings[3], /items\[4\]: expected "items", "doc" or "url"/);
  });

  it("skips children of a section that are unusable, keeping the rest", () => {
    const map = parseNavigation({
      items: [
        {
          title: "Platform",
          items: [{ title: "Only one", doc: "one" }, { title: "Broken" }],
        },
      ],
    });
    assert.ok(map);
    const section = map.items[0];
    assert.equal(section.kind, "section");
    if (section.kind === "section") {
      assert.equal(section.items.length, 1);
    }
    assert.equal(map.warnings.length, 1);
  });
});

describe("buildNavRenderTree", () => {
  it("renders the map in its own order, with titles from the map when given", () => {
    const map = parseNavigation({
      items: [
        { title: "Handbook", doc: "handbook-security" },
        {
          title: "Services",
          items: [{ title: "Payments", doc: "payment-overview" }],
        },
      ],
    });
    assert.ok(map);
    const tree = buildNavRenderTree(map.items, ctx());
    assert.deepEqual(tree, [
      { kind: "doc", key: "nav/0", title: "Handbook", docId: "handbook-security" },
      {
        kind: "section",
        key: "nav/1",
        title: "Services",
        children: [
          { kind: "doc", key: "nav/1/0", title: "Payments", docId: "payment-overview" },
        ],
      },
    ]);
  });

  it("puts a section's landing doc first, before its children", () => {
    const map = parseNavigation({
      items: [
        {
          title: "Auth",
          doc: "token-lifecycle",
          items: [{ title: "Payments", doc: "payment-overview" }],
        },
      ],
    });
    assert.ok(map);
    const [section] = buildNavRenderTree(map.items, ctx());
    assert.equal(section.kind, "section");
    if (section.kind === "section") {
      assert.deepEqual(
        section.children.map((c) => (c.kind === "doc" ? c.docId : c.kind)),
        ["token-lifecycle", "payment-overview"]
      );
    }
  });

  it("flags docs the map names but Port did not return", () => {
    const map = parseNavigation({
      items: [{ title: "Gone", doc: "deleted-doc" }],
    });
    assert.ok(map);
    assert.deepEqual(buildNavRenderTree(map.items, ctx()), [
      { kind: "missing", key: "nav/0", title: "Gone", docId: "deleted-doc" },
    ]);
  });

  it("drops docs hidden by search and sections left empty", () => {
    const map = parseNavigation({
      items: [
        { title: "Only hidden", items: [{ doc: "payment-overview" }] },
        { title: "Kept", items: [{ doc: "token-lifecycle" }] },
      ],
    });
    assert.ok(map);
    const tree = buildNavRenderTree(map.items, ctx(["token-lifecycle"]));
    assert.deepEqual(tree, [
      {
        kind: "section",
        key: "nav/1",
        title: "Kept",
        children: [
          { kind: "doc", key: "nav/1/0", title: "Token lifecycle", docId: "token-lifecycle" },
        ],
      },
    ]);
  });

  it("hides missing docs and links while searching", () => {
    const map = parseNavigation({
      items: [
        { title: "Gone", doc: "deleted-doc" },
        { title: "Radar", url: "https://example.com/radar" },
        { title: "Payments", doc: "payment-overview" },
      ],
    });
    assert.ok(map);
    const tree = buildNavRenderTree(map.items, ctx(["payment-overview"], true));
    assert.deepEqual(tree, [
      { kind: "doc", key: "nav/2", title: "Payments", docId: "payment-overview" },
    ]);
  });

  it("keeps external links when not searching", () => {
    const map = parseNavigation({
      items: [{ title: "Radar", url: "https://example.com/radar" }],
    });
    assert.ok(map);
    assert.deepEqual(buildNavRenderTree(map.items, ctx()), [
      { kind: "link", key: "nav/0", title: "Radar", url: "https://example.com/radar" },
    ]);
  });
});

describe("samples/navigation-example.json", () => {
  it("parses without warnings and references every catalog doc once", () => {
    const raw = JSON.parse(
      readFileSync("samples/navigation-example.json", "utf8")
    );
    const map = parseNavigation(raw);
    assert.ok(map);
    assert.deepEqual(map.warnings, []);
    const ids = collectMappedDocIds(map.items);
    assert.equal(ids.size, 17);
  });
});

describe("samples/api-handbook-navigation.json", () => {
  it("parses without warnings and references 29 docs", () => {
    const raw = JSON.parse(
      readFileSync("samples/api-handbook-navigation.json", "utf8")
    );
    const map = parseNavigation(raw);
    assert.ok(map);
    assert.deepEqual(map.warnings, []);
    assert.equal(map.title, "API Engineering Handbook");
    assert.equal(collectMappedDocIds(map.items).size, 29);
  });
});

describe("chunk", () => {
  it("splits into batches of the given size, keeping the last partial batch", () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  });

  it("returns no batches for an empty list", () => {
    assert.deepEqual(chunk([], 50), []);
  });
});

describe("collectMappedDocIds", () => {
  it("collects doc, section landing and nested doc identifiers, not links", () => {
    const map = parseNavigation({
      items: [
        {
          title: "Services",
          doc: "services-index",
          items: [
            { title: "Payments", doc: "payment-overview" },
            { title: "Auth", items: [{ title: "Tokens", doc: "token-lifecycle" }] },
          ],
        },
        { title: "Radar", url: "https://example.com/radar" },
      ],
    });
    assert.ok(map);
    assert.deepEqual(
      [...collectMappedDocIds(map.items)].sort(),
      ["payment-overview", "services-index", "token-lifecycle"]
    );
  });

  it("returns an empty set for an empty map", () => {
    assert.deepEqual([...collectMappedDocIds([])], []);
  });
});
