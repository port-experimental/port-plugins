# TechDocs Plugin

A [Port](https://app.port.io) plugin that provides a documentation browser for your repositories. It fetches `techDoc` entities from your Port catalog and renders their markdown content in a two-pane layout with sidebar navigation grouped by repository and folder. 
Look at the following [guide](https://docs.port.io/guides/all/manage-and-surface-technical-docs/) for more context. 

> Imported from [`port-experimental/port-plugins/techdocs`](https://github.com/port-experimental/port-plugins/tree/main/techdocs) (Apache-2.0, upstream commit `0f7b8db`) as the starting point for enhancements.

![Version](https://img.shields.io/badge/version-0.4.1-blue)
![Widget Type](https://img.shields.io/badge/type-dashboard%20widget-blue)
![React](https://img.shields.io/badge/react-19-blue)
![TypeScript](https://img.shields.io/badge/typescript-5.7-blue)

## Preview image

<img width="1024" height="503" alt="TechDocs widget" src="https://github.com/port-experimental/port-plugins/blob/main/techdocs/assets/preview.png" />

## Features

- Sidebar navigation grouped by repository and folder path
- Markdown rendering aligned with Port’s `MarkdownPreview` (`@uiw/react-md-editor`, GFM, raw HTML, Mermaid, task lists)
- **Internal markdown links** — relative links between ingested `.md` files (e.g. `[guide](docs/guide.md)`, `[root](../README.md)`) open in the sidebar viewer instead of leaving the widget
- **Confluence page links** — full Confluence page URLs open the matching doc in the viewer when it's loaded in the sidebar (see [Confluence links](#internal-and-external-markdown-links)); otherwise they open Confluence
- **External links** — `https://`, `mailto:`, and similar URLs open via Port’s link bridge (`@port-labs/plugins-sdk` ≥ 0.1.1)
- Copy file URL (GitHub) from the **View source** control in the header
- Inherits Port's theme (light/dark mode) automatically
- Configurable blueprint identifiers via widget parameters
- **Source dropdown** — show docs from all sources or just one (e.g. `github`, `confluence`), based on the tech doc `source` property
- **Search** — filter the sidebar by title, file path or content

## Images in ingested READMEs

> **External image URLs do not load in the widget.** Repository README and other markdown ingested as `techDoc` entities often include images via absolute URLs, for example `![Architecture](https://example.com/diagram.png)` or GitHub `user-attachments` links. Port custom widgets run inside a sandboxed iframe with a **Content Security Policy** that blocks loading **external media** (images, video, embeds, and similar remote assets). Those references will appear as broken images in TechDocs even though the same markdown renders correctly on GitHub.
>
> **What to do instead:** Keep diagrams and screenshots as plain text or tables in the markdown, commit images into the repo and link via the **View source** control (readers open the file in GitHub where images work), or avoid relying on inline images inside Port. This limitation applies to **documentation content** shown in the widget, not to badge URLs in this plugin README (shields.io badges are outside the iframe).

## Internal and external markdown links

TechDocs resolves **relative** markdown links against the current document’s `filePath` and the **same** `repository` relation (from your tech doc blueprint / source blueprint wiring). When a matching `techDoc` entity exists, the link navigates in-widget (sidebar selection + viewer update). Otherwise the link is not treated as internal.

| Link type | Example | Behaviour |
|-----------|---------|-----------|
| Internal (same repo) | `[Backend](../apps/Backend/README.md)` | Opens the matching ingested doc in the viewer |
| Repo-root path | `[Guide](/docs/guide.md)` | Resolved from repository root (leading `/`) |
| Same-page hash | `[Endpoints](#endpoints)` | Scrolls within the current doc (when a heading id exists) |
| Cross-repo relative | `[Other](../README.md)` on repo B | Resolves within repo B only — not another repository’s docs |
| External | `[Port](https://docs.port.io)` | Opens via Port’s iframe link bridge |
| Confluence page URL | `[Data flow](https://<site>.atlassian.net/wiki/spaces/ENG/pages/5701633/Data+flow)` | Opens the matching Confluence doc in the viewer when it's loaded in the sidebar; otherwise opens Confluence in a new tab |
| Full GitHub URL | `[Guide](https://github.com/org/repo/blob/main/docs/guide.md)` | Treated as external: opens GitHub in a new tab |

**Requirements for internal links to work in production:**

- The GitHub `file` mapping must ingest the target paths as `techDoc` entities (see [integration mapping](#2-configure-the-github-ocean-integration-mapping)); each entity needs a correct **`filePath`** property.
- If the target is not in the sidebar yet, TechDocs looks it up on click via the same blueprint search API (`filePath` + repository). If no entity exists, the link does nothing (it does not open Port’s external link flow).

**Confluence links:** Confluence exports links between pages as full URLs. TechDocs matches the page ID in the link (`…/spaces/<KEY>/pages/<id>/…`, or `…/pages/viewpage.action?pageId=<id>`) and the Confluence site against the **`url`** of loaded tech docs, so a link from any doc (Confluence or GitHub) to an ingested Confluence page opens in the viewer. Both Confluence Cloud (`/wiki/…`) and Data Center URLs are recognised, and root-relative links inside a Confluence doc (`/wiki/spaces/…`) are resolved against that doc's site. This needs each Confluence doc's `url` to be its page URL.

The link stays external (opens Confluence in a new tab) when:

- the target page isn't loaded in the sidebar yet (scroll to load more), or the selected **Source** excludes it
- it's a Confluence short link (`/wiki/x/…`) or points to another Confluence site

Links with an anchor (`#Section`) open the page at the top, since Confluence anchors don't match the viewer's heading ids. Full GitHub URLs, and links from a Confluence page to a GitHub file, still open externally.

Port’s plugin SDK intercepts ordinary `<a href>` clicks in the iframe. Internal targets are rendered as controls that do not trigger that bridge, so navigation stays inside TechDocs.

## Prerequisites

- A [Port](https://app.port.io) account
- A [GitHub Ocean integration](https://docs.port.io/build-your-software-catalog/sync-data-to-catalog/git/github/) configured to ingest README files
- Node.js >= 20

## Setup

### 1. Create the required blueprints

The widget depends on two blueprints. If you already have a `githubRepository` blueprint from a GitHub integration, you only need to create `techDoc`.

Import them via the Port API or UI using the JSON files in [`blueprints/`](./blueprints/):

| File | Blueprint | Description |
|------|-----------|-------------|
| [`githubRepository.json`](./blueprints/githubRepository.json) | `githubRepository` | Repositories synced from GitHub (likely already exists) |
| [`techDoc.json`](./blueprints/techDoc.json) | `techDoc` | Individual documentation files linked to repositories |

### 2. Configure the GitHub Ocean integration mapping

Add the `file` resource mapping to your GitHub Ocean integration so it ingests README files as `techDoc` entities. The full mapping configuration is in [`blueprints/integration-mapping.yaml`](./blueprints/integration-mapping.yaml) — copy-paste it directly into your integration's mapping configuration.

The mapping defines two resource types:

- **`repository`** — Maps GitHub repos to `githubRepository` entities (includes README content)
- **`file`** — Scans for `**/*.md` files and maps each to a `techDoc` entity with markdown content, **`filePath`**, **`folderPath`**, and a GitHub URL (internal link resolution uses **`filePath`**)

#### Scoping to specific repositories

By default the mapping scans all repositories the GitHub App has access to. To limit to specific repos, populate the `repos` array in the `file` selector:

```yaml
repos:
  - name: my-repo
    branch: main
  - name: another-repo
```

> **Tip:** Omit the `branch` field to let the integration auto-detect the default branch. Specifying a wrong branch causes a 404 during ingestion.

After updating the mapping, trigger a resync from the Port integrations page.

### 3. Build and deploy the widget

```bash
# Install dependencies
npm install

# Build (outputs dist/index.html — single self-contained file)
npm run build
```

### 4. Upload to Port

#### Set environment variables

```bash
export PORT_CLIENT_ID="your-port-client-id"
export PORT_CLIENT_SECRET="your-port-client-secret"
```

You can find these in **Port → Settings → Credentials**.

#### Install the CLI and configure

```bash
npm install -g @port-labs/port-plugins-cli

port-plugins config
```

The `config` command will prompt for your Client ID and Secret interactively (or use the env vars above).

#### Upload the widget

```bash
port-plugins upload \
  --file dist/index.html \
  --identifier techdocs-port-plugin \
  --title "TechDocs Viewer" \
  --params "$(cat upload-params.json)" \
  --upsert
```

> **US region?** Add `--base-url https://api.us.port.io`

### 5. Add to a dashboard

1. Go to any Port dashboard
2. Click **+ Widget** → **Custom Widget**
3. Select **TechDocs Viewer**
4. Optionally set **Tech Doc blueprint** and **Tech Doc related blueprint** (defaults: `techDoc` and `githubRepository`)

### Filtering by source and searching

Tech docs from several tools (GitHub, GitLab, Confluence, Notion, …) can live in the same `techDoc` blueprint. Each entity's **`source`** property records the tool it came from; the GitHub mapping in [`integration-mapping.yaml`](./blueprints/integration-mapping.yaml) sets it to `github`, and each other integration should set its own value in its mapping, for example:

```yaml
# GitLab integration mapping
source: '"gitlab"'
# Confluence integration mapping
source: '"confluence"'
```

In [`techDoc.json`](./blueprints/techDoc.json), `source` is an **enum** with these values: `github`, `gitlab`, `bitbucket`, `azure-devops`, `confluence`, `notion`. Port rejects any other value, so add it to the enum before connecting a new tool. The dropdown shows exactly the values found on your docs, so nothing in the widget needs to change.

The top of the sidebar has two controls for viewers:

- **Source dropdown** — lists **All** (the default) plus every `source` value found on the tech doc blueprint. Picking one reloads the sidebar with only that source's docs. It applies on dashboards, on entity pages, and when resolving internal markdown links. The dropdown is hidden when no doc has a `source`. The choice is remembered in the viewer's browser for each Port page, so it survives refreshes until they change it; if the saved source no longer exists, the widget falls back to **All**.
- **Search box** — filters the sidebar as you type, matching title, file path and markdown content (case-insensitive). It searches the docs already loaded; scroll the sidebar to load more if you have more than 200.

> **Before relying on the dropdown:** make sure your `techDoc` blueprint has the `source` property (see [`techDoc.json`](./blueprints/techDoc.json)) and that every integration writing tech docs sets it, then resync. Docs ingested before `source` existed have no value, so they only appear under **All**.

### Entity page behaviour

When the widget runs on an **entity page** (Port sends `PLUGIN_DATA.entity` with blueprint and identifier), the sidebar lists only **tech docs related to that host entity**. On **dashboards** (no host entity), it loads all ingested tech docs as before.

Related docs are resolved with [`POST /v1/blueprints/{techDocBlueprint}/entities/search`](https://docs.port.io/api-reference/search-entities) using **`relatedTo`** from the host entity on the tech doc blueprint.

> **Tip (Confluence):** add an optional relation from `techDoc` to your Confluence space blueprint and set it in the Confluence mapping. The widget then lists every page in a space when placed on that space's entity page — no widget changes needed.


## Widget Parameters

Configured via `upload-params.json`:

| Label (Port UI) | Parameter key | Type | Required | Default | Description |
|-----------------|---------------|------|----------|---------|-------------|
| Tech Doc blueprint | `techDocBlueprint` | blueprint | No | `techDoc` | Blueprint for documentation entities |
| Tech Doc related blueprint | `techdocsSourceBlueprint` | blueprint | No | `githubRepository` | Blueprint for related repository entities (sidebar grouping) |
| Navigation blueprint | `techDocNavigationBlueprint` | blueprint | No | `techDocNavigation` | Blueprint holding navigation maps |
| Navigation map identifier | `navigationIdentifier` | string | No | (none) | Identifier of the navigation entity to show on a dashboard. On entity pages the map related to the host entity is used instead |

## Navigation maps

A navigation map sets the order, grouping and titles of the sidebar. Without one, the sidebar shows the file tree built from each doc's folder path.

A map is a `navigation` object property on a `techDocNavigation` entity (blueprint draft in [`blueprints/techDocNavigation.json`](./blueprints/techDocNavigation.json)):

```json
{
  "title": "Engineering Handbook",
  "items": [
    { "title": "Platform", "items": [
      { "title": "Security and compliance", "doc": "<techDoc identifier>" }
    ] },
    { "title": "Port documentation", "url": "https://docs.port.io" }
  ]
}
```

- `items` makes a section. A section with `doc` uses that doc as its landing page, shown first.
- `doc` points at a techDoc by entity identifier, so docs can be grouped across folders, repositories and services.
- `url` is an external link. It must be an absolute `http(s)` URL.
- Sections with nothing to show are hidden. Docs that the map names but Port does not have are shown greyed out.
- With a map, the sidebar and search show only what the map names. Docs the map does not reference are not listed, and the full catalog is not scanned.
- Each widget uses one map. Keep several maps as separate `techDocNavigation` entities and point each widget at the one it should show.
- Bad nodes are skipped and counted in a warning at the top of the sidebar, so one mistake does not hide the rest of the map.

A complete example for the sample catalog is in [`samples/navigation-example.json`](./samples/navigation-example.json). A matching `mkdocs.yml` is in [`samples/mkdocs.yml`](./samples/mkdocs.yml); reading that file automatically is not implemented yet.

## Local Development

```bash
npm install
npm run dev   # starts webpack-dev-server at http://localhost:9000
```

The widget includes a **dev mock mode** that activates automatically when running outside Port's iframe (`NODE_ENV=development` and not embedded in Port’s iframe). It renders sample documentation from [`src/utils/mocks.ts`](src/utils/mocks.ts) so you can develop the UI without a live Port connection. Mock responses are **paginated** (two entities per page) like the real API — scroll the sidebar to load more docs before testing links to pages that are not on the first page.

**Internal link examples in mocks** (open **Frontend Docs** after loading the Node repo pages):

- `../../README.md` — repo root from `apps/Frontend/`
- `https://react.dev` — external (opens via Port bridge when embedded; in standalone dev, behaves as a normal browser navigation)

Other mocks: **Node Docs** (links into `apps/…` and `test/`), **Backend**, **test/README2.md**, and **FlameBot** (documents same-repo-only resolution).

To test **entity-page filtering** locally, in [`src/hooks/usePostMessageData.ts`](src/hooks/usePostMessageData.ts) set `MOCK_ENTITY_ID` and `MOCK_ENTITY_BLUEPRINT` (for example `"mock-backend-service"` and `"service"` — only **Backend Docs** mock has a `service` relation).

### Unit tests

```bash
npm test
```

Runs [`test/`](test/) with Node's built-in test runner (Node 22.6+; no extra dependencies). The tests cover link resolution in [`internalDocLinks.ts`](src/utils/internalDocLinks.ts): relative GitHub links and Confluence page matching.

To test inside Port: edit a custom widget → toggle **"Local development"** → the iframe loads `http://localhost:9000`.

## Project Structure

```
techdocs/
├── blueprints/
│   ├── githubRepository.json    # Repository blueprint definition
│   ├── techDoc.json             # Tech Doc blueprint definition
│   └── integration-mapping.yaml # GitHub Ocean integration mapping
├── src/
│   ├── index.html               # HTML shell
│   ├── index.tsx                 # React entry point
│   ├── App.tsx                   # Main widget component
│   ├── App.css                   # Styles (uses Port theme variables)
│   ├── types.ts                  # TypeScript types
│   ├── api/
│   │   ├── fetchDocs.ts          # Port API client for techDoc entities
│   │   ├── fetchRelatedTechDocSearch.ts  # Entity-page search rules + pagination
│   │   └── fetchBlueprintSchema.ts       # Blueprint relations / path discovery
│   ├── components/
│   │   ├── Sidebar.tsx              # Tree navigation sidebar
│   │   ├── DocViewer/
│   │   │   ├── DocView.tsx          # Markdown document viewer
│   │   │   ├── MarkdownPreview/     # Port-aligned renderer (@uiw/react-md-editor)
│   │   │   ├── markdownComponents.tsx  # Internal vs external link rendering
│   │   │   ├── LoadingDocsView.tsx
│   │   │   └── ErrorDocView.tsx
│   │   └── ColumnResizeHandle.tsx
│   ├── hooks/
│   │   ├── usePostMessageData.ts    # Port iframe communication (via plugins-sdk)
│   │   ├── useDocs.ts               # Paginated tech doc loading
│   │   └── useMediaQuery.ts
│   └── utils/
│       ├── internalDocLinks.ts      # Relative path resolution, Confluence site + page ID matching, doc lookup
│       ├── mocks.ts                 # Dev mock entities (incl. link examples)
│       ├── sourceFilter.ts          # `source` search rule + helpers for the sidebar dropdown
│       └── …                        # column widths, relation id helpers, etc.
├── test/
│   └── internalDocLinks.test.ts  # Link resolution unit tests (`npm test`)
├── package.json
├── upload-params.json            # Widget parameter definitions
├── webpack.config.js             # Builds single self-contained HTML
└── tsconfig.json
```

## Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| "Waiting for Port context..." | Running outside iframe without mock | Normal in dev — mock data will render |
| No documents in sidebar | `techDoc` entities not ingested | Check GitHub Ocean integration mapping and trigger resync |
| 422 error on API call | Wrong search body structure | Ensure `combinator`/`rules` are nested inside `{ query: {...} }` |
| Missing repo docs | Wrong branch in integration mapping | Omit `branch` from `repos` to auto-detect, or verify branch name |
| No docs on an **entity** page | Host and tech docs are not connected in the catalog (no shared relation target, traversable path, or `relatedTo` link) | Add or fix **relations** so host and `techDoc` share a bridge (e.g. same `githubRepository`) or link directly; trigger resync if needed |
| `Failed to load blueprint` in console | JWT can’t read blueprint schemas | Ensure the widget token can call **Get a blueprint** for the host and tech doc blueprints |
| Widget ignores Port theme | `applyThemeCss()` not called | Ensure `usePostMessageData` hook calls `sdk.applyThemeCss()` on mount |
| Broken images in doc body | README uses `https://…` image URLs | Port plugin CSP blocks external media; see [Images in ingested READMEs](#images-in-ingested-readmes) |
| Internal markdown link does nothing | Wrong relative path, different `repository`, or target doc not loaded yet | Fix path (e.g. `../../README.md` from `apps/Frontend/`, not `../README.md`); ensure both docs share the same repo relation; scroll sidebar to load more entities |
| Source dropdown missing | No tech doc has a `source` value, or the blueprint has no `source` property | Add `source` to the blueprint and your integration mappings, then resync. Until then the widget shows all docs as before; one `422` for the source list in the browser console is expected |
| Doc missing after picking a source | Its `source` is empty or spelled differently (values are case-sensitive) | Check the entity's `source` in the catalog; resync older entities so they get `source` |
| Search doesn't find a doc | It isn't loaded yet (search covers loaded docs only) | Scroll the sidebar to load more, then search again |
| Internal link opens Port / new tab | Link treated as external | Only same-repo relative paths matching an ingested `filePath` stay in-widget; `https://` links always use the SDK bridge |
| External link fails in Port | Outdated SDK | Use `@port-labs/plugins-sdk` ≥ 0.1.1 (see [Internal and external markdown links](#internal-and-external-markdown-links)) |
