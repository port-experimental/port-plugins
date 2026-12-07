import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  fetchTechDocSources,
  fetchTechDocsByIdentifiers,
  fetchTechDocsPage,
} from "../api/fetchDocs";
import { resolveNavigation, type NavigationHost } from "../api/fetchNavigation";
import { sourceOf } from "../utils/sourceFilter";
import { collectMappedDocIds } from "../utils/navigation";
import type { NavigationMap, PluginConfig, TechDocEntity } from "../types";
import { usePostMessageData } from "./usePostMessageData";
import { fetchTechDocsRelatedToEntityPage } from "../api/fetchRelatedTechDocSearch";

export function useDocs(config: PluginConfig) {
    const { portApiBaseUrl, portToken, entity } = usePostMessageData();
    const entityBlueprintId =
        entity?.blueprint?.trim() || undefined;
    const entityIdentifier =
        entity?.identifier?.trim() || undefined;

    const isEntityPage = useMemo(
        () => !!entityBlueprintId && !!entityIdentifier,
        [entityBlueprintId, entityIdentifier]
    );

    const host: NavigationHost | null =
        isEntityPage && entityBlueprintId && entityIdentifier
            ? {
                  blueprint: entityBlueprintId,
                  identifier: entityIdentifier,
                  direction: config.relatedToDirection,
              }
            : null;

    // A missing or unreadable map is not an error: the widget falls back to the file tree
    const navigationQuery = useQuery({
        queryKey: [
            "techDocNavigation",
            config.navigationBlueprint,
            config.navigationIdentifier,
            host?.blueprint,
            host?.identifier,
            host?.direction,
        ],
        queryFn: async (): Promise<NavigationMap | null> => {
            try {
                return await resolveNavigation(
                    portApiBaseUrl!,
                    portToken!,
                    config.navigationBlueprint,
                    config.navigationIdentifier,
                    host
                );
            } catch (err) {
                console.warn("TechDocs navigation map could not be loaded", err);
                return null;
            }
        },
        enabled: !!portToken && !!portApiBaseUrl,
        staleTime: 5 * 60 * 1000,
    });
    const navigation = navigationQuery.data ?? null;
    const usingMap = navigation !== null;

    // With a map the widget shows only what the map names, so the catalog scan is
    // skipped; it runs once the lookup has settled without finding a map
    const scanEnabled = navigationQuery.isFetched && !usingMap;

    const docsQuery = useInfiniteQuery({
        queryKey: [
            "techDocs",
            config.techDocBlueprint,
            config.techdocsSourceBlueprint,
            config.sources,
        ],
        queryFn: ({ pageParam }) =>
            fetchTechDocsPage(
                portApiBaseUrl!,
                portToken!,
                config.techDocBlueprint,
                config.techdocsSourceBlueprint,
                config.sources,
                pageParam as string | undefined
            ),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (lastPage) => lastPage.next ?? undefined,
        enabled: !isEntityPage && scanEnabled && !!portToken && !!portApiBaseUrl,
        staleTime: 5 * 60 * 1000,
        // Keep showing the current list while another source loads
        placeholderData: keepPreviousData,
    });

    const relatedDocsQuery = useInfiniteQuery({
        queryKey: [
            "techDocsRelatedToEntity",
            entityIdentifier,
            entityBlueprintId,
            config.techDocBlueprint,
            config.techdocsSourceBlueprint,
            config.relatedToDirection,
            config.sources,
        ],
        queryFn: ({ pageParam }) =>
            fetchTechDocsRelatedToEntityPage(
                portApiBaseUrl!,
                portToken!,
                {
                    hostEntityIdentifier: entityIdentifier!,
                    hostBlueprint: entityBlueprintId!,
                    techDocBlueprint: config.techDocBlueprint,
                    techdocsSourceBlueprint: config.techdocsSourceBlueprint,
                    direction: config.relatedToDirection,
                    sources: config.sources,
                },
                pageParam as string | undefined
            ),
        initialPageParam: undefined as string | undefined,
        getNextPageParam: (lastPage) => lastPage.next ?? undefined,
        enabled: isEntityPage && scanEnabled && !!portToken && !!portApiBaseUrl,
        staleTime: 5 * 60 * 1000,
        placeholderData: keepPreviousData,
    });

    // All source values on the blueprint, for the sidebar dropdown
    const sourcesQuery = useQuery({
        queryKey: ["techDocSources", config.techDocBlueprint],
        queryFn: () =>
            fetchTechDocSources(portApiBaseUrl!, portToken!, config.techDocBlueprint),
        enabled: !!portToken && !!portApiBaseUrl,
        staleTime: 5 * 60 * 1000,
        // Fails with 422 when the blueprint has no `source` property; retrying won't help
        retry: false,
    });

    const mappedIds = useMemo(
        () => (navigation ? [...collectMappedDocIds(navigation.items)].sort() : []),
        [navigation]
    );

    // Docs the map names are loaded by identifier, so they don't depend on the paged scan
    const mappedDocsQuery = useQuery({
        queryKey: [
            "techDocsByIdentifiers",
            config.techDocBlueprint,
            config.techdocsSourceBlueprint,
            config.sources,
            mappedIds,
        ],
        queryFn: () =>
            fetchTechDocsByIdentifiers(
                portApiBaseUrl!,
                portToken!,
                config.techDocBlueprint,
                config.techdocsSourceBlueprint,
                mappedIds,
                config.sources
            ),
        enabled: mappedIds.length > 0 && !!portToken && !!portApiBaseUrl,
        staleTime: 5 * 60 * 1000,
        placeholderData: keepPreviousData,
    });

    const activeQuery = isEntityPage ? relatedDocsQuery : docsQuery;

    const pagedDocs = useMemo(() => {
        const pages = activeQuery.data?.pages ?? [];
        const seen = new Set<string>();
        const out: TechDocEntity[] = [];
        for (const p of pages) {
            for (const e of p.entities) {
                if (!seen.has(e.identifier)) {
                    seen.add(e.identifier);
                    out.push(e);
                }
            }
        }
        return out;
    }, [activeQuery.data]);

    const docs = useMemo(
        () => (usingMap ? (mappedDocsQuery.data ?? []) : pagedDocs),
        [usingMap, mappedDocsQuery.data, pagedDocs]
    );

    // Union with sources on loaded docs, so the dropdown still works if the
    // sources request fails
    const sourceOptions = useMemo(() => {
        const set = new Set(sourcesQuery.data ?? []);
        for (const d of docs) {
            const s = sourceOf(d.properties);
            if (s) set.add(s);
        }
        return [...set].sort((a, b) => a.localeCompare(b));
    }, [sourcesQuery.data, docs]);

    return {
        docs,
        navigation,
        isLoading:
            navigationQuery.isLoading ||
            (usingMap ? mappedDocsQuery.isLoading : activeQuery.isLoading),
        error: usingMap ? mappedDocsQuery.error : activeQuery.error,
        fetchMoreDocs: activeQuery.fetchNextPage,
        hasMoreDocs: !usingMap && Boolean(activeQuery.hasNextPage),
        isFetchingMoreDocs: !usingMap && activeQuery.isFetchingNextPage,
        isSwitchingSource: usingMap
            ? mappedDocsQuery.isPlaceholderData
            : activeQuery.isPlaceholderData,
        sourceOptions,
        /**
         * True only once the full source list loaded. Stays false if that request
         * fails, so a saved source isn't reset to All based on partial options.
         */
        sourceOptionsReady: sourcesQuery.isSuccess,
    };
}
