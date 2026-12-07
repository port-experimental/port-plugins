export type Page = {
  identifier?: string;
  pageFilters?: unknown;
};

export type User = {
  firstName?: string;
  lastName?: string;
  email?: string;
  picture?: string;
};

export type Entity = {
  identifier: string;
  title?: string;
  icon?: string;
  team?: string;
  blueprint?: string;
  createdAt?: string;
  updatedAt?: string;
  properties?: Record<string, unknown>;
  relations?: Record<string, unknown>;
};

export type ParamValue = {
  type?: string;
  value?: unknown;
};

export type Params = Record<string, ParamValue>;

export type RelatedToDirection = "upstream" | "downstream";

export type PluginConfig = {
  techDocBlueprint: string;
  techdocsSourceBlueprint: string;
  /** Blueprint holding navigation maps (`techDocNavigation` by default). */
  navigationBlueprint: string;
  /** Navigation entity to use on dashboards; empty means none. */
  navigationIdentifier: string;
  /**
   * Direction for Port `relatedTo` when resolving tech docs for the current entity page
   * (`POST /v1/entities/search`).
   */
  relatedToDirection: RelatedToDirection;
  /**
   * Values of the tech doc `source` property to include (e.g. `github`, `confluence`).
   * Empty means all sources.
   */
  sources: string[];
};

export type TechDocEntity = {
  identifier: string;
  title: string;
  /** Port catalog entity timestamp; used when `properties.lastUpdated` is empty */
  updatedAt?: string;
  properties: {
    content: string;
    filePath: string;
    folderPath: string;
    url: string;
    lastUpdated?: string;
  } & Record<string, unknown>;
  relations: {
    repository: string;
    service?: string | string[];
  } & Record<string, unknown>;
};

export type SidebarNode = {
  label: string;
  docId?: string;
  children: SidebarNode[];
};

export type RepoGroup = {
  repoName: string;
  nodes: SidebarNode[];
};

export type NavNode =
  | { kind: "section"; title: string; docId?: string; items: NavNode[] }
  | { kind: "doc"; title?: string; docId: string }
  | { kind: "link"; title: string; url: string };

export type NavigationMap = {
  title: string;
  items: NavNode[];
  /** Problems found while reading the map; nodes that could not be used are skipped. */
  warnings: string[];
};
