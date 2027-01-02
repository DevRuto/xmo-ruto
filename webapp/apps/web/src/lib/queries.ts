import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { filterKey, type VideoFilter } from "@xmo/shared";
import { useCallback } from "react";
import { api } from "./api";

export function useVideos(filter: VideoFilter) {
  return useInfiniteQuery({
    queryKey: ["videos", filterKey(filter)],
    queryFn: ({ pageParam }) => api.videos({ ...filter, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.offset + last.videos.length < last.total ? last.offset + last.videos.length : undefined,
    placeholderData: (previous) => previous,
  });
}

export function useVideo(id: number) {
  return useQuery({
    queryKey: ["video", id],
    queryFn: () => api.video(id),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });
}

export function useSimilar(id: number) {
  return useQuery({
    queryKey: ["similar", id],
    queryFn: () => api.similar(id),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function usePlayback(id: number, forceHls = false) {
  return useQuery({
    queryKey: ["playback", id, forceHls],
    queryFn: () => api.playback(id, forceHls),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
    staleTime: 0,
  });
}

export function useTags() {
  return useQuery({ queryKey: ["tags"], queryFn: api.tags });
}

export function useCreators() {
  return useQuery({ queryKey: ["creators"], queryFn: api.creators });
}

export function useCollections() {
  return useQuery({ queryKey: ["collections"], queryFn: api.collections });
}

export function useCollection(id: number) {
  return useQuery({
    queryKey: ["collection", id],
    queryFn: () => api.collection(id),
    enabled: Number.isInteger(id) && id > 0,
    retry: false,
  });
}

export function useShows() {
  return useQuery({ queryKey: ["shows"], queryFn: api.shows });
}

export function useShow(id: string) {
  return useQuery({
    queryKey: ["show", id],
    queryFn: () => api.show(id),
    enabled: Boolean(id),
    retry: false,
  });
}

export function useSavedFilters() {
  return useQuery({ queryKey: ["savedFilters"], queryFn: api.savedFilters });
}

export function useRoots() {
  return useQuery({ queryKey: ["roots"], queryFn: api.roots });
}

export function useFolders() {
  return useQuery({ queryKey: ["folders"], queryFn: api.folders });
}

export function useHealth() {
  return useQuery({ queryKey: ["health"], queryFn: api.health });
}

export function useJobs(limit = 20) {
  return useQuery({ queryKey: ["jobs", limit], queryFn: () => api.jobs(limit) });
}

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: api.settings });
}

export function useMisakaStatus() {
  return useQuery({ queryKey: ["misakaStatus"], queryFn: api.misakaStatus });
}

export function useMisakaOverview() {
  return useQuery({ queryKey: ["misaka"], queryFn: api.misakaOverview });
}

export function useStats() {
  return useQuery({ queryKey: ["stats"], queryFn: api.stats });
}

export function useTrash() {
  return useQuery({ queryKey: ["trash"], queryFn: api.trash });
}

export function usePendingFiles(includeIgnored = false) {
  return useQuery({
    queryKey: ["pending", includeIgnored],
    queryFn: () => api.pendingFiles(includeIgnored),
  });
}

export function useApiKeys() {
  return useQuery({ queryKey: ["apiKeys"], queryFn: api.apiKeys });
}

export function useAndroidReleases() {
  return useQuery({ queryKey: ["androidReleases"], queryFn: api.androidReleases });
}

export function useInvalidateLibrary() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({
      predicate: (query) =>
        [
          "videos",
          "video",
          "tags",
          "creators",
          "collections",
          "collection",
          "shows",
          "show",
          "savedFilters",
          "similar",
          "jobs",
          "stats",
          "pending",
          "trash",
          "roots",
          "folders",
          "misaka",
        ].includes(String(query.queryKey[0])),
    });
  }, [qc]);
}
