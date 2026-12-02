import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { fetchTechDocSources, fetchTechDocsPage } from "../api/fetchDocs";
import { sourceOf } from "../utils/sourceFilter";
import type { PluginConfig, TechDocEntity } from "../types";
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
        enabled: !isEntityPage && !!portToken && !!portApiBaseUrl,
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
        enabled: isEntityPage && !!portToken && !!portApiBaseUrl,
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

    const activeQuery = isEntityPage ? relatedDocsQuery : docsQuery;

    const docs = useMemo(() => {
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
        isLoading: activeQuery.isLoading,
        error: activeQuery.error,
        fetchMoreDocs: activeQuery.fetchNextPage,
        hasMoreDocs: Boolean(activeQuery.hasNextPage),
        isFetchingMoreDocs: activeQuery.isFetchingNextPage,
        isSwitchingSource: activeQuery.isPlaceholderData,
        sourceOptions,
        /** True on an entity page (docs scoped to that entity), false on dashboards. */
        isEntityPage,
        /**
         * True only once the full source list loaded. Stays false if that request
         * fails, so a saved source isn't reset to All based on partial options.
         */
        sourceOptionsReady: sourcesQuery.isSuccess,
    };
}
