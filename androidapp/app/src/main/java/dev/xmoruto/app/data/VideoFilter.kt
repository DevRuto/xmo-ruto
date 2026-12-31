package dev.xmoruto.app.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

enum class SortField(val wire: String, val label: String) {
    ADDED("added", "Date added"),
    RECORDED("recorded", "Recorded date"),
    LAST_PLAYED("lastPlayed", "Last played"),
    TITLE("title", "Title"),
    DURATION("duration", "Duration"),
    RATING("rating", "Rating"),
    PLAYS("plays", "Most played"),
    RANDOM("random", "Random");

    companion object {
        fun fromWire(value: String?): SortField = entries.firstOrNull { it.wire == value } ?: ADDED
    }
}

enum class SortOrder(val wire: String, val label: String) {
    ASC("asc", "Ascending"),
    DESC("desc", "Descending");

    companion object {
        fun fromWire(value: String?): SortOrder = entries.firstOrNull { it.wire == value } ?: DESC
    }
}

enum class WatchFilter(val label: String) {
    ANY("Any"),
    UNPLAYED("Unplayed"),
    IN_PROGRESS("In progress"),
    PLAYED("Played"),
}

data class VideoFilter(
    val q: String? = null,
    val tagsAll: List<Long> = emptyList(),
    val tagsAny: List<Long> = emptyList(),
    val tagsExclude: List<Long> = emptyList(),
    val creators: List<Long> = emptyList(),
    val collections: List<Long> = emptyList(),
    val ratingMin: Double? = null,
    val ratingMax: Double? = null,
    val favorite: Boolean? = null,
    val played: Boolean? = null,
    val inProgress: Boolean? = null,
    val rootId: Long? = null,
    val folder: String? = null,
    val minDurationMs: Long? = null,
    val maxDurationMs: Long? = null,
    val minHeight: Int? = null,
    val recordedFrom: String? = null,
    val recordedTo: String? = null,
    val addedFrom: String? = null,
    val addedTo: String? = null,
    val sort: SortField = SortField.ADDED,
    val order: SortOrder = SortOrder.DESC,
    val limit: Int = 48,
    val offset: Int = 0,
) {
    val watchFilter: WatchFilter
        get() = when {
            played == true -> WatchFilter.PLAYED
            inProgress == true -> WatchFilter.IN_PROGRESS
            played == false -> WatchFilter.UNPLAYED
            else -> WatchFilter.ANY
        }

    fun queryParams(): List<Pair<String, String>> {
        val params = mutableListOf<Pair<String, String>>()
        q?.trim()?.takeIf { it.isNotEmpty() }?.let { params += "q" to it }
        if (tagsAll.isNotEmpty()) params += "tagsAll" to tagsAll.joinToString(",")
        if (tagsAny.isNotEmpty()) params += "tagsAny" to tagsAny.joinToString(",")
        if (tagsExclude.isNotEmpty()) params += "tagsExclude" to tagsExclude.joinToString(",")
        if (creators.isNotEmpty()) params += "creators" to creators.joinToString(",")
        if (collections.isNotEmpty()) params += "collections" to collections.joinToString(",")
        ratingMin?.let { params += "ratingMin" to formatNumber(it) }
        ratingMax?.let { params += "ratingMax" to formatNumber(it) }
        favorite?.let { params += "favorite" to it.toString() }
        played?.let { params += "played" to it.toString() }
        inProgress?.let { params += "inProgress" to it.toString() }
        rootId?.let { params += "rootId" to it.toString() }
        folder?.trim()?.takeIf { it.isNotEmpty() }?.let { params += "folder" to it }
        minDurationMs?.let { params += "minDurationMs" to it.toString() }
        maxDurationMs?.let { params += "maxDurationMs" to it.toString() }
        minHeight?.let { params += "minHeight" to it.toString() }
        recordedFrom?.takeIf { it.isNotBlank() }?.let { params += "recordedFrom" to it }
        recordedTo?.takeIf { it.isNotBlank() }?.let { params += "recordedTo" to it }
        addedFrom?.takeIf { it.isNotBlank() }?.let { params += "addedFrom" to it }
        addedTo?.takeIf { it.isNotBlank() }?.let { params += "addedTo" to it }
        if (sort != SortField.ADDED) params += "sort" to sort.wire
        if (order != SortOrder.DESC) params += "order" to order.wire
        params += "limit" to limit.coerceIn(1, 500).toString()
        if (offset > 0) params += "offset" to offset.toString()
        return params
    }

    fun withWatch(watch: WatchFilter): VideoFilter = when (watch) {
        WatchFilter.ANY -> copy(played = null, inProgress = null)
        WatchFilter.UNPLAYED -> copy(played = false, inProgress = null)
        WatchFilter.IN_PROGRESS -> copy(played = null, inProgress = true)
        WatchFilter.PLAYED -> copy(played = true, inProgress = null)
    }

    fun activeFilterCount(): Int {
        var count = 0
        if (!q.isNullOrBlank()) count++
        if (tagsAll.isNotEmpty()) count++
        if (tagsAny.isNotEmpty()) count++
        if (tagsExclude.isNotEmpty()) count++
        if (creators.isNotEmpty()) count++
        if (collections.isNotEmpty()) count++
        if (ratingMin != null) count++
        if (ratingMax != null) count++
        if (favorite != null) count++
        if (played != null) count++
        if (inProgress != null) count++
        if (rootId != null) count++
        if (!folder.isNullOrBlank()) count++
        if (minDurationMs != null) count++
        if (maxDurationMs != null) count++
        if (minHeight != null) count++
        if (!recordedFrom.isNullOrBlank() || !recordedTo.isNullOrBlank()) count++
        if (!addedFrom.isNullOrBlank() || !addedTo.isNullOrBlank()) count++
        return count
    }

    companion object {
        val Default = VideoFilter()

        fun fromSavedFilter(filterJson: String): VideoFilter {
            val obj = runCatching { Json.parseToJsonElement(filterJson) as? JsonObject }.getOrNull()
                ?: return Default

            fun raw(key: String): String? {
                val value = obj[key] as? JsonPrimitive ?: return null
                return value.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
            }

            fun ids(key: String): List<Long> =
                raw(key)?.split(",")?.mapNotNull { it.trim().toLongOrNull()?.takeIf { id -> id > 0 } }?.distinct()
                    ?: emptyList()

            fun bool(key: String): Boolean? = when (raw(key)?.lowercase()) {
                "true", "1", "yes" -> true
                "false", "0", "no" -> false
                else -> null
            }

            fun long(key: String): Long? = raw(key)?.toLongOrNull()
            fun int(key: String): Int? = raw(key)?.toIntOrNull()
            fun double(key: String): Double? = raw(key)?.toDoubleOrNull()

            return VideoFilter(
                q = raw("q"),
                tagsAll = ids("tagsAll"),
                tagsAny = ids("tagsAny"),
                tagsExclude = ids("tagsExclude"),
                creators = ids("creators"),
                collections = ids("collections"),
                ratingMin = double("ratingMin")?.takeIf { it in 0.0..5.0 },
                ratingMax = double("ratingMax")?.takeIf { it in 0.0..5.0 },
                favorite = bool("favorite"),
                played = bool("played"),
                inProgress = bool("inProgress"),
                rootId = long("rootId")?.takeIf { it > 0 },
                folder = raw("folder"),
                minDurationMs = long("minDurationMs")?.takeIf { it >= 0 },
                maxDurationMs = long("maxDurationMs")?.takeIf { it >= 0 },
                minHeight = int("minHeight")?.takeIf { it >= 0 },
                recordedFrom = raw("recordedFrom"),
                recordedTo = raw("recordedTo"),
                addedFrom = raw("addedFrom"),
                addedTo = raw("addedTo"),
                sort = SortField.fromWire(raw("sort")),
                order = SortOrder.fromWire(raw("order")),
                limit = int("limit")?.coerceIn(1, 500) ?: 48,
                offset = int("offset")?.takeIf { it >= 0 } ?: 0,
            )
        }
    }
}

private fun formatNumber(value: Double): String =
    if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
