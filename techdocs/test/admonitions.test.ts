import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { convertAdmonitions } from "../src/utils/admonitions.ts";

const md = (...lines: string[]) => lines.join("\n");

describe("convertAdmonitions", () => {
  it("turns a basic admonition into a GitHub alert", () => {
    assert.equal(
      convertAdmonitions(md("!!! warning", "    Don't deploy on Fridays.")),
      md("> [!WARNING]", "> Don't deploy on Fridays.")
    );
  });

  it("maps MkDocs types to the closest GitHub type", () => {
    for (const [mkdocs, gfm] of [
      ["note", "NOTE"],
      ["info", "NOTE"],
      ["tip", "TIP"],
      ["success", "TIP"],
      ["important", "IMPORTANT"],
      ["caution", "WARNING"],
      ["danger", "CAUTION"],
      ["bug", "CAUTION"],
      ["Warning", "WARNING"],
      ["custom-type", "NOTE"],
    ]) {
      assert.equal(
        convertAdmonitions(md(`!!! ${mkdocs}`, "    x")),
        md(`> [!${gfm}]`, "> x"),
        mkdocs
      );
    }
  });

  it("keeps a custom title as a bold first line, and drops an empty one", () => {
    assert.equal(
      convertAdmonitions(md('!!! danger "Heads up"', "    Body")),
      md("> [!CAUTION]", "> **Heads up**", ">", "> Body")
    );
    assert.equal(
      convertAdmonitions(md('!!! note ""', "    Body")),
      md("> [!NOTE]", "> Body")
    );
  });

  it("keeps multi-paragraph bodies and lists, and following content", () => {
    assert.equal(
      convertAdmonitions(
        md("!!! tip", "    First.", "", "    - a", "    - b", "", "After.")
      ),
      md("> [!TIP]", "> First.", ">", "> - a", "> - b", "", "After.")
    );
  });

  it("converts collapsible and nested admonitions", () => {
    assert.equal(
      convertAdmonitions(
        md('??? tip "More"', "    Outer.", "", "    !!! note", "        Inner.")
      ),
      md("> [!TIP]", "> **More**", ">", "> Outer.", ">", "> > [!NOTE]", "> > Inner.")
    );
    assert.equal(
      convertAdmonitions(md("???+ info", "    Open by default.")),
      md("> [!NOTE]", "> Open by default.")
    );
  });

  it("keeps an indented admonition's indentation (e.g. inside a list)", () => {
    assert.equal(
      convertAdmonitions(md("- item", "", "    !!! note", "        Inside.")),
      md("- item", "", "    > [!NOTE]", "    > Inside.")
    );
  });

  it("handles tab-indented bodies", () => {
    assert.equal(
      convertAdmonitions(md("!!! note", "\tTabbed.")),
      md("> [!NOTE]", "> Tabbed.")
    );
  });

  it("leaves code blocks alone", () => {
    const src = md("```md", "!!! warning", "    keep", "```", "~~~", "??? note", "~~~");
    assert.equal(convertAdmonitions(src), src);
  });

  it("leaves docs without admonitions unchanged", () => {
    for (const src of ["# Title\n\nText!!! here", "Wow!!! no", "", "> [!NOTE]\n> hi"]) {
      assert.equal(convertAdmonitions(src), src);
    }
  });

  it("doesn't treat a sentence starting with !!! as a header", () => {
    for (const src of [
      "!!! Warning: the API changed in v2",
      '!!! note "unclosed title',
      "!!! note, then more",
    ]) {
      assert.equal(convertAdmonitions(src), src);
    }
  });

  it("accepts extra classes and no space after the marker, like MkDocs", () => {
    assert.equal(
      convertAdmonitions(md('!!! note inline end "Side"', "    x")),
      md("> [!NOTE]", "> **Side**", ">", "> x")
    );
    assert.equal(
      convertAdmonitions(md("!!!warning", "    x")),
      md("> [!WARNING]", "> x")
    );
  });

  it("handles Windows line endings", () => {
    assert.equal(
      convertAdmonitions("!!! warning\r\n    Don't deploy.\r\n"),
      md("> [!WARNING]", "> Don't deploy.", "")
    );
  });

  it("separates the alert from a following line or admonition", () => {
    assert.equal(
      convertAdmonitions(md("!!! note", "    Inside.", "Outside.")),
      md("> [!NOTE]", "> Inside.", "", "Outside.")
    );
    assert.equal(
      convertAdmonitions(md("!!! note", "    a", "!!! warning", "    b")),
      md("> [!NOTE]", "> a", "", "> [!WARNING]", "> b")
    );
  });

  it("only closes a code fence on a bare fence line", () => {
    const src = md("```md", "```js", "!!! warning", "    keep", "```");
    assert.equal(convertAdmonitions(src), src);
  });
});
