package dev.xmoruto.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VideoFilterTest {
    @Test
    fun defaultsOnlySendLimit() {
        assertEquals(listOf("limit" to "48"), VideoFilter.Default.queryParams())
        assertEquals(0, VideoFilter.Default.activeFilterCount())
    }

    @Test
    fun encodesFullFilterLikeTheWebapp() {
        val filter = VideoFilter(
            q = "late night",
            tagsAll = listOf(1, 2),
            tagsAny = listOf(3),
            tagsExclude = listOf(4),
            creators = listOf(5),
            collections = listOf(6, 7),
            ratingMin = 3.5,
            ratingMax = 5.0,
            favorite = true,
            played = false,
            inProgress = true,
            rootId = 9,
            folder = "Archive/2026",
            minDurationMs = 60_000,
            maxDurationMs = 600_000,
            minHeight = 720,
            recordedFrom = "2026-01-01",
            recordedTo = "2026-12-31",
            addedFrom = "2026-02-01",
            addedTo = "2026-03-01",
            sort = SortField.DURATION,
            order = SortOrder.ASC,
            limit = 24,
            offset = 48,
        )

        val params = filter.queryParams().toMap()

        assertEquals("late night", params["q"])
        assertEquals("1,2", params["tagsAll"])
        assertEquals("3", params["tagsAny"])
        assertEquals("4", params["tagsExclude"])
        assertEquals("5", params["creators"])
        assertEquals("6,7", params["collections"])
        assertEquals("3.5", params["ratingMin"])
        assertEquals("5", params["ratingMax"])
        assertEquals("true", params["favorite"])
        assertEquals("false", params["played"])
        assertEquals("true", params["inProgress"])
        assertEquals("9", params["rootId"])
        assertEquals("Archive/2026", params["folder"])
        assertEquals("60000", params["minDurationMs"])
        assertEquals("600000", params["maxDurationMs"])
        assertEquals("720", params["minHeight"])
        assertEquals("2026-01-01", params["recordedFrom"])
        assertEquals("2026-12-31", params["recordedTo"])
        assertEquals("2026-02-01", params["addedFrom"])
        assertEquals("2026-03-01", params["addedTo"])
        assertEquals("duration", params["sort"])
        assertEquals("asc", params["order"])
        assertEquals("24", params["limit"])
        assertEquals("48", params["offset"])
    }

    @Test
    fun watchFilterMapsToServerFlags() {
        val filter = VideoFilter.Default
        assertEquals(WatchFilter.ANY, filter.watchFilter)
        assertNull(filter.withWatch(WatchFilter.IN_PROGRESS).played)
        assertEquals(true, filter.withWatch(WatchFilter.IN_PROGRESS).inProgress)
        assertEquals(false, filter.withWatch(WatchFilter.UNPLAYED).played)
        assertEquals(true, filter.withWatch(WatchFilter.PLAYED).played)
        assertNull(filter.withWatch(WatchFilter.ANY).played)
        assertNull(filter.withWatch(WatchFilter.ANY).inProgress)
    }

    @Test
    fun parsesSavedFiltersFromSearchJson() {
        val json = """
            {
              "q": "moon",
              "tagsAny": "2,5",
              "ratingMin": "4",
              "favorite": "true",
              "played": "false",
              "rootId": "3",
              "folder": "Archive/2026",
              "minHeight": "1080",
              "sort": "lastPlayed",
              "order": "asc",
              "limit": "12",
              "offset": "24"
            }
        """.trimIndent()

        val filter = VideoFilter.fromSavedFilter(json)

        assertEquals("moon", filter.q)
        assertEquals(listOf(2L, 5L), filter.tagsAny)
        assertEquals(4.0, filter.ratingMin)
        assertEquals(true, filter.favorite)
        assertEquals(false, filter.played)
        assertEquals(3L, filter.rootId)
        assertEquals("Archive/2026", filter.folder)
        assertEquals(1080, filter.minHeight)
        assertEquals(SortField.LAST_PLAYED, filter.sort)
        assertEquals(SortOrder.ASC, filter.order)
        assertEquals(12, filter.limit)
        assertEquals(24, filter.offset)
        assertEquals(8, filter.activeFilterCount())
    }

    @Test
    fun toleratesBadSavedFilters() {
        assertEquals(VideoFilter.Default, VideoFilter.fromSavedFilter("not json"))
        val filter = VideoFilter.fromSavedFilter(
            """{"tagsAny":"1,abc,-4,2,2","ratingMin":"99","favorite":"maybe","rootId":"0","sort":"bogus","limit":"10000"}""",
        )
        assertEquals(listOf(1L, 2L), filter.tagsAny)
        assertNull(filter.ratingMin)
        assertNull(filter.favorite)
        assertNull(filter.rootId)
        assertEquals(SortField.ADDED, filter.sort)
        assertEquals(500, filter.limit)
        assertTrue(filter.activeFilterCount() == 1)
    }
}
