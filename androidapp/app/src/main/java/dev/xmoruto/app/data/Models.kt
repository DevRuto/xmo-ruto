package dev.xmoruto.app.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

@Serializable
data class SpriteMeta(
    val tileW: Int = 160,
    val tileH: Int = 90,
    val cols: Int = 10,
    val rows: Int = 10,
    val intervalMs: Long = 0,
    val frameCount: Int = 0,
    val sheetCount: Int = 0,
)

@Serializable
data class TagDto(
    val id: Long,
    val name: String,
    val color: String? = null,
    val description: String = "",
    val videoCount: Int? = null,
)

@Serializable
data class CreatorDto(
    val id: Long,
    val name: String,
    val description: String = "",
    val imageKey: String? = null,
    val createdAt: String = "",
    val rating: Int = 0,
    val videoCount: Int? = null,
    val misakaVideoCount: Int? = null,
    val javVideoCount: Int? = null,
    val totalSizeBytes: Long? = null,
)

@Serializable
data class VideoSummary(
    val id: Long,
    val title: String,
    val details: String = "",
    val recordedAt: String? = null,
    val rating: Int = 0,
    val favorite: Boolean = false,
    val durationMs: Long? = null,
    val width: Int? = null,
    val height: Int? = null,
    val fps: Double? = null,
    val videoCodec: String? = null,
    val audioCodec: String? = null,
    val container: String? = null,
    val bitRate: Long? = null,
    val sizeBytes: Long = 0,
    val resumeMs: Long = 0,
    val playCount: Int = 0,
    val lastPlayedAt: String? = null,
    val thumbKey: String? = null,
    val thumbState: String = "pending",
    val spriteKey: String? = null,
    val spriteMeta: SpriteMeta? = null,
    val spriteState: String = "pending",
    val fileStatus: String = "none",
    val onMisaka: Boolean = false,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val tags: List<TagDto> = emptyList(),
    val creators: List<CreatorDto> = emptyList(),
)

@Serializable
data class VideoFileDto(
    val id: Long,
    val videoId: Long,
    val path: String,
    val sizeBytes: Long = 0,
    val mtimeMs: Long = 0,
    val quickHash: String? = null,
    val status: String = "present",
    val isPrimary: Boolean = false,
)

@Serializable
data class VideoDetail(
    val id: Long,
    val title: String,
    val details: String = "",
    val recordedAt: String? = null,
    val rating: Int = 0,
    val favorite: Boolean = false,
    val durationMs: Long? = null,
    val width: Int? = null,
    val height: Int? = null,
    val fps: Double? = null,
    val videoCodec: String? = null,
    val audioCodec: String? = null,
    val container: String? = null,
    val bitRate: Long? = null,
    val sizeBytes: Long = 0,
    val resumeMs: Long = 0,
    val playCount: Int = 0,
    val lastPlayedAt: String? = null,
    val thumbKey: String? = null,
    val thumbState: String = "pending",
    val spriteKey: String? = null,
    val spriteMeta: SpriteMeta? = null,
    val spriteState: String = "pending",
    val fileStatus: String = "none",
    val onMisaka: Boolean = false,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val tags: List<TagDto> = emptyList(),
    val creators: List<CreatorDto> = emptyList(),
    val phash: String? = null,
    val files: List<VideoFileDto> = emptyList(),
    val collectionIds: List<Long> = emptyList(),
)

@Serializable
data class TrashItemDto(
    val id: Long,
    val title: String,
    val code: String = "",
    val details: String = "",
    val recordedAt: String? = null,
    val durationMs: Long? = null,
    val sizeBytes: Long = 0,
    val thumbKey: String? = null,
    val deletedAt: String? = null,
    val tags: List<TagDto> = emptyList(),
    val creators: List<CreatorDto> = emptyList(),
    val files: List<VideoFileDto> = emptyList(),
)

@Serializable
data class VideoListResult(
    val videos: List<VideoSummary> = emptyList(),
    val total: Int = 0,
    val limit: Int = 48,
    val offset: Int = 0,
)

@Serializable
data class SubtitleTrackDto(
    val index: Int = 0,
    val format: String = "",
    val language: String? = null,
    val title: String? = null,
    val default: Boolean = false,
    val forced: Boolean = false,
    val bitmap: Boolean = false,
    val url: String? = null,
)

@Serializable
data class PlaybackInfo(
    val strategy: String = "direct",
    val url: String,
    val container: String? = null,
    val videoCodec: String? = null,
    val audioCodec: String? = null,
    val durationMs: Long? = null,
    val fileId: Long = 0,
    val transcoded: Boolean = false,
    val subtitles: List<SubtitleTrackDto> = emptyList(),
)

@Serializable
data class CollectionDto(
    val id: Long,
    val name: String,
    val description: String = "",
    val videoCount: Int? = null,
    val createdAt: String? = null,
)

@Serializable
data class CollectionDetail(
    val id: Long,
    val name: String,
    val description: String = "",
    val videoCount: Int? = null,
    val createdAt: String? = null,
    val videos: List<VideoSummary> = emptyList(),
)

@Serializable
data class ShowDto(
    val id: String = "",
    val name: String = "",
    val folder: String = "",
    val rootId: Long = 0,
    val rootName: String = "",
    val videoCount: Int = 0,
    val coverVideoId: Long? = null,
    val coverThumbKey: String? = null,
)

@Serializable
data class ShowDetailDto(
    val id: String = "",
    val name: String = "",
    val folder: String = "",
    val rootId: Long = 0,
    val rootName: String = "",
    val videoCount: Int = 0,
    val coverVideoId: Long? = null,
    val coverThumbKey: String? = null,
    val videos: List<VideoSummary> = emptyList(),
)

@Serializable
data class SavedFilterDto(
    val id: Long,
    val name: String,
    val filterJson: String = "{}",
    val createdAt: String? = null,
)

@Serializable
data class LibraryRootDto(
    val id: Long,
    val path: String,
    val name: String,
    val scanEnabled: Boolean = true,
    val kind: String = "library",
    val createdAt: String? = null,
    val videoCount: Int? = null,
    val missingCount: Int? = null,
)

@Serializable
data class MisakaStatusDto(
    val configured: Boolean = false,
    val path: String? = null,
    val rootId: Long? = null,
)

@Serializable
data class LibraryFolderDto(
    val name: String = "",
    val path: String = "",
    val videos: Int = 0,
    val children: List<LibraryFolderDto> = emptyList(),
)

@Serializable
data class LibraryRootFolderDto(
    val rootId: Long = 0,
    val rootPath: String = "",
    val name: String = "",
    val path: String = "",
    val videos: Int = 0,
    val children: List<LibraryFolderDto> = emptyList(),
)

@Serializable
data class JobDto(
    val id: Long,
    val type: String,
    val status: String = "queued",
    val progress: Double = 0.0,
    val message: String = "",
    val error: String? = null,
    val paramsJson: String? = null,
    val createdAt: String? = null,
    val startedAt: String? = null,
    val finishedAt: String? = null,
) {
    val isActive: Boolean get() = status == "queued" || status == "running"
}

@Serializable
data class ToolInfo(
    val available: Boolean = false,
    val version: String? = null,
)

@Serializable
data class SettingsDto(
    val watchEnabled: Boolean = true,
    val cacheBudgetMb: Int = 2048,
    val autoplay: Boolean = true,
    val defaultVolume: Double = 1.0,
    val ignorePatterns: List<String> = emptyList(),
)

@Serializable
data class UserDto(
    val id: Long = 0,
    val username: String = "",
    val createdAt: String? = null,
)

@Serializable
data class AuthStatusDto(
    val setupRequired: Boolean = false,
    val authenticated: Boolean = false,
    val user: UserDto? = null,
    val authType: String? = null,
)

@Serializable
data class UploadResultDto(
    val fileName: String = "",
    val sizeBytes: Long = 0,
    val outcome: String = "pending",
    val pendingId: Long? = null,
    val videoId: Long? = null,
    val jobId: Long? = null,
)

@Serializable
data class AndroidReleaseDto(
    val id: Long,
    val versionCode: Int,
    val versionName: String,
    val notes: String = "",
    val fileName: String = "",
    val sizeBytes: Long = 0,
    val sha256: String = "",
    val createdAt: String? = null,
    val downloadUrl: String = "",
)

@Serializable
data class StorageStatsDto(
    val totalBytes: Long = 0,
    val b2Bytes: Long = 0,
    val misakaBytes: Long = 0,
    val hentaiBytes: Long = 0,
    val javBytes: Long = 0,
)

@Serializable
data class HealthDto(
    val ok: Boolean = false,
    val version: String = "",
    val dbVersion: Int = 0,
    val ffmpeg: ToolInfo = ToolInfo(),
    val ffprobe: ToolInfo = ToolInfo(),
    val storage: StorageStatsDto = StorageStatsDto(),
    val activeJob: JobDto? = null,
)

@Serializable
data class RootThumb(
    val videoId: Long,
    val thumbKey: String = "",
)

@Serializable
data class RootStats(
    val id: Long,
    val name: String,
    val path: String = "",
    val videos: Int = 0,
    val missing: Int = 0,
    val thumbs: List<RootThumb> = emptyList(),
)

@Serializable
data class StatsDto(
    val videos: Int = 0,
    val trash: Int = 0,
    val durationMs: Long = 0,
    val hours: Double = 0.0,
    val bytes: Long = 0,
    val plays: Int = 0,
    val favorites: Int = 0,
    val inProgress: Int = 0,
    val tags: Int = 0,
    val creators: Int = 0,
    val collections: Int = 0,
    val roots: List<RootStats> = emptyList(),
)

@Serializable
data class SimilarResult(
    val items: List<VideoSummary> = emptyList(),
)

@Serializable
data class ProgressBody(
    val positionMs: Long,
    val completed: Boolean? = null,
)

@Serializable
data class CreatorRatingBody(
    val rating: Int,
)

@Serializable
data class CollectionCreateBody(
    val name: String,
    val description: String = "",
)

@Serializable
data class CollectionVideosBody(
    val videoIds: List<Long>,
)

@Serializable
data class ScanBody(
    val rootId: Long? = null,
)

@Serializable
data class MaintenanceBody(
    val task: String,
)

@Serializable
data class OkResponse(
    val ok: Boolean = true,
)

data class VideoPatch(
    val title: String? = null,
    val details: String? = null,
    val recordedAt: String? = null,
    val clearRecordedAt: Boolean = false,
    val rating: Int? = null,
    val favorite: Boolean? = null,
    val tagIds: List<Long>? = null,
    val creatorIds: List<Long>? = null,
) {
    fun toJson(): JsonObject = buildJsonObject {
        title?.let { put("title", it) }
        details?.let { put("details", it) }
        when {
            clearRecordedAt -> put("recordedAt", JsonNull)
            recordedAt != null -> put("recordedAt", recordedAt)
        }
        rating?.let { put("rating", it) }
        favorite?.let { put("favorite", it) }
        tagIds?.let { ids -> put("tagIds", JsonArray(ids.map { JsonPrimitive(it) })) }
        creatorIds?.let { ids -> put("creatorIds", JsonArray(ids.map { JsonPrimitive(it) })) }
    }
}
