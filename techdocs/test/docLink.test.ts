import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { portAppOrigin, techDocEntityUrl } from "../src/utils/docLink.ts";

describe("portAppOrigin", () => {
  it("uses the embedding Port page's origin when the referrer is Port", () => {
    assert.equal(
      portAppOrigin("https://api.us.port.io", "https://app.us.port.io/"),
      "https://app.us.port.io"
    );
    assert.equal(
      portAppOrigin(null, "https://app.getport.io/some/page?x=1"),
      "https://app.getport.io"
    );
  });

  it("derives the app origin from the API URL otherwise", () => {
    for (const [api, app] of [
      ["https://api.port.io", "https://app.port.io"],
      ["https://api.us.port.io", "https://app.us.port.io"],
      ["https://api.getport.io/", "https://app.getport.io"],
      ["https://api.port.io/v1", "https://app.port.io"],
    ]) {
      assert.equal(portAppOrigin(api, ""), app, api);
    }
  });

  it("ignores a non-Port referrer, such as local development", () => {
    assert.equal(
      portAppOrigin("https://api.port.io", "http://localhost:9000/"),
      "https://app.port.io"
    );
    assert.equal(
      portAppOrigin("https://api.port.io", "https://evil.example/port.io"),
      "https://app.port.io"
    );
  });

  it("returns null when it can't tell", () => {
    assert.equal(portAppOrigin(null, null), null);
    assert.equal(portAppOrigin("https://custom.example.com", ""), null);
    assert.equal(portAppOrigin("not a url", "also not"), null);
  });
});

describe("techDocEntityUrl", () => {
  it("builds the Port entity page URL", () => {
    assert.equal(
      techDocEntityUrl(
        "https://app.us.port.io",
        "techDoc",
        "deepwiki-skill-wiki-01_overview-md"
      ),
      "https://app.us.port.io/techDocEntity?identifier=deepwiki-skill-wiki-01_overview-md"
    );
  });

  it("encodes identifiers with special characters", () => {
    const url = new URL(
      techDocEntityUrl("https://app.port.io", "techDoc", "a b/c&d=e#f")
    );
    assert.equal(url.pathname, "/techDocEntity");
    assert.equal(url.searchParams.get("identifier"), "a b/c&d=e#f");
  });
});
