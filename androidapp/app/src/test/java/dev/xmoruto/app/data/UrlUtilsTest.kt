package dev.xmoruto.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlUtilsTest {
    @Test
    fun normalizesServerAddresses() {
        assertEquals("http://10.0.2.2:8420", normalizeBaseUrl(" 10.0.2.2:8420 "))
        assertEquals("http://10.0.2.2:8420", normalizeBaseUrl("http://10.0.2.2:8420/"))
        assertEquals("https://deck.example.com/xmo", normalizeBaseUrl("https://deck.example.com/xmo/?a=1#frag"))
        assertEquals("http://192.168.1.20:8420", normalizeBaseUrl("http://192.168.1.20:8420/"))
    }

    @Test
    fun rejectsInvalidAddresses() {
        assertNull(normalizeBaseUrl(""))
        assertNull(normalizeBaseUrl("   "))
        assertNull(normalizeBaseUrl("ftp://example.com"))
        assertNull(normalizeBaseUrl("http://"))
    }

    @Test
    fun resolvesRelativeServerPaths() {
        assertEquals(
            "http://10.0.2.2:8420/api/media/files/4/stream",
            resolveUrl("http://10.0.2.2:8420/", "/api/media/files/4/stream"),
        )
        assertEquals(
            "https://example.com/stream.mp4",
            resolveUrl("http://10.0.2.2:8420", "https://example.com/stream.mp4"),
        )
    }

    @Test
    fun buildsEncodedApiUrls() {
        val url = buildApiUrl(
            "http://10.0.2.2:8420",
            "/api/videos",
            listOf("q" to "late night & rain", "limit" to "48"),
        )
        assertEquals(
            "http://10.0.2.2:8420/api/videos?q=late%20night%20%26%20rain&limit=48",
            url,
        )
    }

    @Test
    fun keepsBasePathForReverseProxy() {
        val url = buildApiUrl("https://example.com/xmo", "/api/health")
        assertEquals("https://example.com/xmo/api/health", url)
    }

    @Test
    fun buildsThumbnailUrls() {
        val video = VideoSummary(id = 7, title = "Test", thumbKey = "abc def")
        val url = thumbnailUrl("http://10.0.2.2:8420", video)
        assertEquals("http://10.0.2.2:8420/api/media/thumbs/7?v=abc+def", url)
        assertTrue(thumbnailUrl("http://10.0.2.2:8420", 8, "k").endsWith("/api/media/thumbs/8?v=k"))
        assertNull(thumbnailUrl("http://10.0.2.2:8420", VideoSummary(id = 9, title = "No thumb")))
    }

    @Test
    fun buildsCreatorImageUrls() {
        val creator = CreatorDto(id = 3, name = "Addie", imageKey = "abc def.jpg")
        val url = creatorImageUrl("http://10.0.2.2:8420", creator)
        assertEquals("http://10.0.2.2:8420/api/media/creators/3/image?v=abc+def.jpg", url)
        assertNull(creatorImageUrl("http://10.0.2.2:8420", CreatorDto(id = 4, name = "No image")))
    }
}
