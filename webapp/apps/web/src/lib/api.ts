import {
  type AndroidReleaseDto,
  type ApiKeyCreatedDto,
  type ApiKeyDto,
  type AuthStatusDto,
  type CollectionDetail,
  type CollectionDto,
  type CreatorDto,
  filterToQuery,
  type HealthDto,
  type JobDto,
  type LibraryRootDto,
  type LibraryRootFolderDto,
  type MarkerDto,
  type MisakaOverviewDto,
  type MisakaRecoveryReportDto,
  type MisakaStatusDto,
  type PendingFileDto,
  type PlaybackInfo,
  type SavedFilterDto,
  type SettingsDto,
  type ShowDetailDto,
  type ShowDto,
  type StatsDto,
  type TagDto,
  type TrashItemDto,
  type UploadResultDto,
  type UserDto,
  type VideoDetail,
  type VideoFilter,
  type VideoListResult,
  type VideoSummary,
} from "@xmo/shared";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new ApiError(0, "Network error — is the server running?");
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    if (
      res.status === 401 &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/setup") &&
      !path.startsWith("/api/auth/status")
    ) {
      unauthorizedHandler?.();
    }
    const message =
      data && typeof data === "object" && typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

function jsonInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

export interface VideoPatchBody {
  title?: string;
  code?: string;
  details?: string;
  recordedAt?: string | null;
  rating?: number;
  favorite?: boolean;
  tagIds?: number[];
  creatorIds?: number[];
}

export interface BulkBody {
  ids: number[];
  addTagIds?: number[];
  removeTagIds?: number[];
  addCollectionId?: number;
  removeCollectionId?: number;
  rating?: number;
  favorite?: boolean;
}

export const api = {
  authStatus: () => request<AuthStatusDto>("/api/auth/status"),
  setup: (username: string, password: string) =>
    request<{ user: UserDto }>("/api/auth/setup", jsonInit("POST", { username, password })),
  login: (username: string, password: string) =>
    request<{ user: UserDto }>("/api/auth/login", jsonInit("POST", { username, password })),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>(
      "/api/auth/password",
      jsonInit("POST", { currentPassword, newPassword }),
    ),

  apiKeys: () => request<ApiKeyDto[]>("/api/keys"),
  createApiKey: (name: string) =>
    request<ApiKeyCreatedDto>("/api/keys", jsonInit("POST", { name })),
  deleteApiKey: (id: number) => request<{ ok: boolean }>(`/api/keys/${id}`, { method: "DELETE" }),

  androidReleases: () => request<AndroidReleaseDto[]>("/api/android/releases"),
  publishAndroidRelease: (form: FormData) =>
    request<AndroidReleaseDto>("/api/android/releases", { method: "POST", body: form }),
  deleteAndroidRelease: (id: number) =>
    request<{ ok: boolean }>(`/api/android/releases/${id}`, { method: "DELETE" }),

  health: () => request<HealthDto>("/api/health"),
  stats: () => request<StatsDto>("/api/stats"),
  settings: () => request<SettingsDto>("/api/settings"),
  updateSettings: (patch: Partial<SettingsDto>) =>
    request<SettingsDto>("/api/settings", jsonInit("PATCH", patch)),

  videos: (filter: VideoFilter) => request<VideoListResult>(`/api/videos?${filterToQuery(filter)}`),
  video: (id: number) => request<VideoDetail>(`/api/videos/${id}`),
  patchVideo: (id: number, patch: VideoPatchBody) =>
    request<VideoDetail>(`/api/videos/${id}`, jsonInit("PATCH", patch)),
  deleteVideo: (id: number) => request<JobDto>(`/api/videos/${id}`, { method: "DELETE" }),
  trash: () => request<TrashItemDto[]>("/api/trash"),
  emptyTrash: () => request<JobDto>("/api/trash", { method: "DELETE" }),
  restoreTrashVideo: (id: number) =>
    request<{ ok: boolean }>(`/api/trash/${id}/restore`, { method: "POST" }),
  deleteTrashVideo: (id: number) => request<JobDto>(`/api/trash/${id}`, { method: "DELETE" }),
  bulk: (body: BulkBody) =>
    request<{ updated: number }>("/api/videos/bulk", jsonInit("POST", body)),
  progress: (id: number, body: { positionMs: number; completed?: boolean }) =>
    request<VideoDetail>(`/api/videos/${id}/progress`, jsonInit("POST", body)),
  played: (id: number) => request<VideoDetail>(`/api/videos/${id}/played`, { method: "POST" }),
  reparse: (id: number) => request<VideoDetail>(`/api/videos/${id}/reparse`, { method: "POST" }),
  similar: (id: number) => request<{ items: VideoSummary[] }>(`/api/videos/${id}/similar`),
  playback: (id: number, forceHls = false) =>
    request<PlaybackInfo>(`/api/videos/${id}/playback${forceHls ? "?forceHls=1" : ""}`),
  misakaStatus: () => request<MisakaStatusDto>("/api/misaka/status"),
  misakaOverview: () => request<MisakaOverviewDto>("/api/misaka/overview"),
  runMisakaCheck: () => request<MisakaRecoveryReportDto>("/api/misaka/check", { method: "POST" }),
  moveVideoToMisaka: (id: number) =>
    request<JobDto>(`/api/videos/${id}/move-to-misaka`, { method: "POST" }),
  moveCreatorToMisaka: (id: number) =>
    request<JobDto>(`/api/creators/${id}/move-to-misaka`, { method: "POST" }),

  createMarker: (
    videoId: number,
    body: { startMs: number; endMs?: number | null; title?: string; tagId?: number | null },
  ) => request<MarkerDto>(`/api/videos/${videoId}/markers`, jsonInit("POST", body)),
  patchMarker: (
    id: number,
    body: { startMs?: number; endMs?: number | null; title?: string; tagId?: number | null },
  ) => request<MarkerDto>(`/api/markers/${id}`, jsonInit("PATCH", body)),
  deleteMarker: (id: number) =>
    request<{ ok: boolean }>(`/api/markers/${id}`, { method: "DELETE" }),

  tags: () => request<TagDto[]>("/api/tags"),
  createTag: (body: { name: string; color?: string | null; description?: string }) =>
    request<TagDto>("/api/tags", jsonInit("POST", body)),
  patchTag: (
    id: number,
    body: { name?: string; color?: string | null; description?: string; mergeIntoId?: number },
  ) => request<TagDto | { ok: boolean }>(`/api/tags/${id}`, jsonInit("PATCH", body)),
  deleteTag: (id: number) => request<{ ok: boolean }>(`/api/tags/${id}`, { method: "DELETE" }),

  creators: () => request<CreatorDto[]>("/api/creators"),
  createCreator: (body: { name: string; description?: string; rating?: number }) =>
    request<CreatorDto>("/api/creators", jsonInit("POST", body)),
  patchCreator: (id: number, body: { name?: string; description?: string; rating?: number }) =>
    request<CreatorDto>(`/api/creators/${id}`, jsonInit("PATCH", body)),
  deleteCreator: (id: number) => request<JobDto>(`/api/creators/${id}`, { method: "DELETE" }),
  uploadCreatorImage: (id: number, image: Blob, filename = "image") => {
    const form = new FormData();
    form.append("image", image, filename);
    return request<CreatorDto>(`/api/creators/${id}/image`, { method: "PUT", body: form });
  },
  importCreatorImage: (id: number, imageBase64: string) =>
    request<CreatorDto>(`/api/creators/${id}/image`, jsonInit("PUT", { imageBase64 })),
  deleteCreatorImage: (id: number) =>
    request<CreatorDto>(`/api/creators/${id}/image`, { method: "DELETE" }),

  collections: () => request<CollectionDto[]>("/api/collections"),
  collection: (id: number) => request<CollectionDetail>(`/api/collections/${id}`),
  createCollection: (body: { name: string; description?: string }) =>
    request<CollectionDto>("/api/collections", jsonInit("POST", body)),
  patchCollection: (id: number, body: { name?: string; description?: string }) =>
    request<CollectionDto>(`/api/collections/${id}`, jsonInit("PATCH", body)),
  deleteCollection: (id: number) =>
    request<{ ok: boolean }>(`/api/collections/${id}`, { method: "DELETE" }),
  addCollectionVideos: (id: number, videoIds: number[]) =>
    request<{ added: number }>(`/api/collections/${id}/videos`, jsonInit("POST", { videoIds })),
  removeCollectionVideo: (id: number, videoId: number) =>
    request<{ ok: boolean }>(`/api/collections/${id}/videos/${videoId}`, { method: "DELETE" }),
  reorderCollection: (id: number, videoIds: number[]) =>
    request<{ ok: boolean }>(`/api/collections/${id}/order`, jsonInit("PATCH", { videoIds })),

  shows: () => request<ShowDto[]>("/api/shows"),
  show: (id: string) => request<ShowDetailDto>(`/api/shows/${encodeURIComponent(id)}`),

  savedFilters: () => request<SavedFilterDto[]>("/api/saved-filters"),
  createSavedFilter: (body: { name: string; filter: Record<string, string> }) =>
    request<SavedFilterDto>("/api/saved-filters", jsonInit("POST", body)),
  patchSavedFilter: (id: number, body: { name?: string; filter?: Record<string, string> }) =>
    request<SavedFilterDto>(`/api/saved-filters/${id}`, jsonInit("PATCH", body)),
  deleteSavedFilter: (id: number) =>
    request<{ ok: boolean }>(`/api/saved-filters/${id}`, { method: "DELETE" }),

  roots: () => request<LibraryRootDto[]>("/api/library/roots"),
  folders: () => request<LibraryRootFolderDto[]>("/api/library/folders"),
  addRoot: (body: { path: string; name?: string }) =>
    request<LibraryRootDto>("/api/library/roots", jsonInit("POST", body)),
  patchRoot: (id: number, body: { name?: string; scanEnabled?: boolean }) =>
    request<LibraryRootDto>(`/api/library/roots/${id}`, jsonInit("PATCH", body)),
  deleteRoot: (id: number) =>
    request<{ ok: boolean }>(`/api/library/roots/${id}`, { method: "DELETE" }),
  scan: (body?: { rootId?: number }) =>
    request<JobDto>("/api/library/scan", jsonInit("POST", body ?? {})),
  maintenance: (task: "thumbs" | "sprites" | "clean") =>
    request<JobDto>("/api/library/maintenance", jsonInit("POST", { task })),
  uploadVideo: (
    file: File,
    opts: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
  ) =>
    new Promise<UploadResultDto>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/library/uploads?fileName=${encodeURIComponent(file.name)}`);
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          opts.onProgress?.(Math.min(1, event.loaded / event.total));
        }
      };
      xhr.onload = () => {
        let data: any = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          data = xhr.responseText;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          opts.onProgress?.(1);
          resolve(data as UploadResultDto);
          return;
        }
        if (xhr.status === 401) unauthorizedHandler?.();
        const message =
          data && typeof data === "object" && typeof data.error === "string"
            ? data.error
            : `Upload failed (${xhr.status})`;
        reject(new ApiError(xhr.status, message));
      };
      xhr.onerror = () => reject(new ApiError(0, "Network error — is the server running?"));
      xhr.onabort = () => reject(new ApiError(0, "Upload cancelled"));
      opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
      xhr.send(file);
    }),

  pendingFiles: (includeIgnored = false) =>
    request<PendingFileDto[]>(`/api/pending${includeIgnored ? "?includeIgnored=1" : ""}`),
  patchPending: (id: number, body: { title?: string; code?: string; performers?: string[] }) =>
    request<PendingFileDto>(`/api/pending/${id}`, jsonInit("PATCH", body)),
  acceptPending: (id: number, body?: { title?: string; code?: string; performers?: string[] }) =>
    request<{ videoId: number; fileId: number; path: string }>(
      `/api/pending/${id}/accept`,
      jsonInit("POST", body ?? {}),
    ),
  acceptAllPending: (body?: { onlyMatched?: boolean }) =>
    request<{ accepted: number; videoIds: number[]; job: JobDto | null }>(
      "/api/pending/accept-all",
      jsonInit("POST", body ?? {}),
    ),
  ignorePending: (id: number) =>
    request<{ ok: boolean }>(`/api/pending/${id}/ignore`, { method: "POST" }),
  restorePending: (id: number) =>
    request<PendingFileDto>(`/api/pending/${id}/restore`, { method: "POST" }),
  ignoreAllPending: () =>
    request<{ ignored: number }>("/api/pending/ignore-all", { method: "POST" }),
  reparsePending: () => request<{ updated: number }>("/api/pending/reparse", { method: "POST" }),

  jobs: (limit = 20) => request<JobDto[]>(`/api/jobs?limit=${limit}`),
  cancelJob: (id: number) => request<JobDto>(`/api/jobs/${id}/cancel`, { method: "POST" }),
};
