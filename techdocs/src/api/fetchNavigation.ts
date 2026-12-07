import { DEV_MOCK } from "../hooks/usePostMessageData";
import type { NavigationMap, RelatedToDirection } from "../types";
import {
  MOCK_NAVIGATION_ENABLED,
  MOCK_NAVIGATION_PROPERTY,
} from "../utils/mocks";
import { parseNavigation } from "../utils/navigation";
import { fetchBlueprintEntity } from "./fetchEntity";
import { portFetch } from "./portFetch";

export type NavigationHost = {
  blueprint: string;
  identifier: string;
  direction: RelatedToDirection;
};

async function fetchNavigationById(
  baseUrl: string,
  token: string,
  navigationBlueprint: string,
  identifier: string
): Promise<NavigationMap | null> {
  const entity = await fetchBlueprintEntity(
    baseUrl,
    token,
    navigationBlueprint,
    identifier
  );
  return parseNavigation(entity.properties?.navigation);
}

/** Identifier of the navigation entity related to the host entity, or `null`. */
async function findNavigationForHost(
  baseUrl: string,
  token: string,
  navigationBlueprint: string,
  host: NavigationHost
): Promise<string | null> {
  const path = `/v1/blueprints/${encodeURIComponent(navigationBlueprint)}/entities/search`;
  const response = await portFetch(baseUrl, token, path, {
    method: "POST",
    body: JSON.stringify({
      query: {
        combinator: "and",
        rules: [
          {
            operator: "relatedTo",
            value: host.identifier,
            blueprint: host.blueprint,
            direction: host.direction,
          },
        ],
      },
      limit: 1,
    }),
  });
  const data = await response.json();
  const first = (data.entities ?? [])[0] as { identifier?: unknown } | undefined;
  return typeof first?.identifier === "string" ? first.identifier : null;
}

/**
 * The navigation map for this widget instance: the entity named by the
 * `navigationIdentifier` parameter, or on an entity page the one related to the
 * host. Returns `null` when there is none, so the caller falls back to the file tree.
 */
export async function resolveNavigation(
  baseUrl: string,
  token: string,
  navigationBlueprint: string,
  navigationIdentifier: string,
  host: NavigationHost | null
): Promise<NavigationMap | null> {
  if (DEV_MOCK) {
    return MOCK_NAVIGATION_ENABLED
      ? parseNavigation(MOCK_NAVIGATION_PROPERTY)
      : null;
  }
  const identifier =
    navigationIdentifier.trim() ||
    (host ? await findNavigationForHost(baseUrl, token, navigationBlueprint, host) : null);
  if (!identifier) return null;
  return fetchNavigationById(baseUrl, token, navigationBlueprint, identifier);
}
