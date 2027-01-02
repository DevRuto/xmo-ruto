package dev.xmoruto.app.data

import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.io.File
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.util.concurrent.TimeUnit

class XmoApiTest {
    private data class CapturedRequest(
        val method: String,
        val path: String,
        val rawQuery: String?,
        val body: String,
    ) {
        fun queryParam(name: String): String? = rawQuery
            ?.split("&")
            ?.mapNotNull { part ->
                val index = part.indexOf('=')
                if (index < 0) null else part.substring(0, index) to part.substring(index + 1)
            }
            ?.firstOrNull { (key, _) -> key == name }
            ?.second
            ?.let { URLDecoder.decode(it, "UTF-8") }
    }

    private data class StubResponse(val code: Int, val body: String)

    private lateinit var http: HttpServer
    private lateinit var api: XmoApi
    private lateinit var baseUrl: String
    private val responses = ArrayDeque<StubResponse>()
    private val requests = mutableListOf<CapturedRequest>()

    @Before
    fun setUp() {
        http = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        http.createContext("/") { exchange ->
            val requestBody = exchange.requestBody.readBytes().toString(Charsets.UTF_8)
            val captured = CapturedRequest(
                method = exchange.requestMethod,
                path = exchange.requestURI.path,
                rawQuery = exchange.requestURI.rawQuery,
                body = requestBody,
            )
            val response = synchronized(responses) {
                requests += captured
                responses.removeFirst()
            }
            val bytes = response.body.toByteArray(Charsets.UTF_8)
            exchange.responseHeaders.add("Content-Type", "application/json; charset=utf-8")
            exchange.sendResponseHeaders(response.code, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        http.start()
        baseUrl = "http://127.0.0.1:${http.address.port}"
        api = XmoApi(
            OkHttpClient.Builder()
                .connectTimeout(2, TimeUnit.SECONDS)
                .readTimeout(2, TimeUnit.SECONDS)
                .build(),
        ) { baseUrl }
    }

    @After
    fun tearDown() {
        http.stop(0)
    }

    private fun enqueue(code: Int, body: String) {
        synchronized(responses) { responses.addLast(StubResponse(code, body)) }
    }

    private fun takeRequest(): CapturedRequest = synchronized(requests) { requests.removeAt(0) }

    @Test
    fun parsesHealthAndActiveJob() = runBlocking {
        enqueue(
            200,
            """
            {
              "ok": true,
              "version": "0.4.0",
              "dbVersion": 7,
              "ffmpeg": { "available": true, "version": "7.1" },
              "ffprobe": { "available": true },
              "storage": { "totalBytes": 1000, "b2Bytes": 600, "misakaBytes": 200, "hentaiBytes": 150, "javBytes": 50 },
              "activeJob": {
                "id": 12, "type": "scan", "status": "running", "progress": 0.42,
                "message": "Indexing /videos", "error": null, "paramsJson": "{}",
                "createdAt": "2026-12-31T06:00:00.000Z"
              }
            }
            """.trimIndent(),
        )

        val health = api.health()

        assertTrue(health.ok)
        assertEquals("0.4.0", health.version)
        assertEquals(7, health.dbVersion)
        assertTrue(health.ffmpeg.available)
        assertEquals(1000L, health.storage.totalBytes)
        assertEquals(600L, health.storage.b2Bytes)
        assertEquals(200L, health.storage.misakaBytes)
        assertEquals(150L, health.storage.hentaiBytes)
        assertEquals(50L, health.storage.javBytes)
        assertEquals("scan", health.activeJob?.type)
        assertTrue(health.activeJob?.isActive == true)
        assertEquals("/api/health", takeRequest().path)
    }

    @Test
    fun videosSendsSharedFilterParametersAndDecodesList() = runBlocking {
        enqueue(
            200,
            """
            {
              "videos": [
                {
                  "id": 4, "title": "Late night replay",
                  "recordedAt": "2026-12-30T22:15:00.000Z",
                  "favorite": true, "durationMs": 93000, "width": 1920, "height": 1080,
                  "resumeMs": 31000, "playCount": 2, "thumbKey": "v4",
                  "fileStatus": "present", "onMisaka": true,
                  "tags": [{ "id": 2, "name": "ambient", "color": "#63e6be" }],
                  "unknownFutureField": "ignored"
                }
              ],
              "total": 1, "limit": 24, "offset": 24
            }
            """.trimIndent(),
        )

        val result = api.videos(
            VideoFilter(
                q = "late night & rain",
                tagsAny = listOf(2, 3),
                favorite = true,
                inProgress = false,
                rootId = 9,
                folder = "Archive/2026",
                sort = SortField.LAST_PLAYED,
                limit = 24,
                offset = 24,
            ),
        )

        val request = takeRequest()
        assertEquals("/api/videos", request.path)
        assertEquals("late night & rain", request.queryParam("q"))
        assertEquals("2,3", request.queryParam("tagsAny"))
        assertEquals("true", request.queryParam("favorite"))
        assertEquals("false", request.queryParam("inProgress"))
        assertEquals("9", request.queryParam("rootId"))
        assertEquals("Archive/2026", request.queryParam("folder"))
        assertEquals("lastPlayed", request.queryParam("sort"))
        assertEquals("24", request.queryParam("limit"))
        assertEquals("24", request.queryParam("offset"))

        assertEquals(1, result.total)
        assertEquals(24, result.offset)
        assertEquals("Late night replay", result.videos.single().title)
        assertTrue(result.videos.single().favorite)
        assertTrue(result.videos.single().onMisaka)
        assertEquals(31_000L, result.videos.single().resumeMs)
        assertEquals("ambient", result.videos.single().tags.single().name)
        assertEquals("#63e6be", result.videos.single().tags.single().color)
    }

    @Test
    fun foldersEndpointDecodesNestedTree() = runBlocking {
        enqueue(
            200,
            """
            [
              {
                "rootId": 2, "rootPath": "/videos", "name": "Videos", "path": "", "videos": 3,
                "children": [
                  {
                    "name": "Archive", "path": "Archive", "videos": 2,
                    "children": [
                      { "name": "2026", "path": "Archive/2026", "videos": 2, "children": [] }
                    ]
                  }
                ]
              }
            ]
            """.trimIndent(),
        )

        val folders = api.folders()

        assertEquals("/api/library/folders", takeRequest().path)
        val root = folders.single()
        assertEquals(2L, root.rootId)
        assertEquals("Videos", root.name)
        assertEquals(3, root.videos)
        val archive = root.children.single()
        assertEquals("Archive", archive.name)
        assertEquals("Archive", archive.path)
        assertEquals(2, archive.videos)
        val year = archive.children.single()
        assertEquals("Archive/2026", year.path)
        assertEquals(2, year.videos)
        assertTrue(year.children.isEmpty())
    }

    @Test
    fun updateVideoSendsOnlyProvidedFields() = runBlocking {
        enqueue(
            200,
            """{"id":4,"title":"Late night replay","favorite":true,"files":[],"collectionIds":[]}""",
        )

        val updated = api.updateVideo(4, VideoPatch(favorite = true, rating = 5))

        val request = takeRequest()
        assertEquals("PATCH", request.method)
        assertEquals("/api/videos/4", request.path)
        assertEquals("""{"rating":5,"favorite":true}""", request.body)
        assertFalse(request.body.contains("title"))
        assertTrue(updated.favorite)
    }

    @Test
    fun progressOmitsNullCompletedAndIncludesTrue() = runBlocking {
        enqueue(200, """{"id":4,"title":"A","resumeMs":1200}""")
        enqueue(200, """{"id":4,"title":"A","resumeMs":0}""")

        api.progress(4, 1200)
        api.progress(4, 99_000, completed = true)

        assertEquals("""{"positionMs":1200}""", takeRequest().body)
        assertEquals("""{"positionMs":99000,"completed":true}""", takeRequest().body)
    }

    @Test
    fun markPlayedSendsPostWithEmptyBody() = runBlocking {
        enqueue(200, """{"id":4,"title":"A","playCount":3}""")

        val updated = api.markPlayed(4)

        val request = takeRequest()
        assertEquals("POST", request.method)
        assertEquals("/api/videos/4/played", request.path)
        assertEquals("", request.body)
        assertEquals(3, updated.playCount)
    }

    @Test
    fun scanWithNoRootSendsEmptyObject() = runBlocking {
        enqueue(
            202,
            """{"id":1,"type":"scan","status":"queued","progress":0,"message":""}""",
        )

        val job = api.scan()

        val request = takeRequest()
        assertEquals("POST", request.method)
        assertEquals("/api/library/scan", request.path)
        assertEquals("{}", request.body)
        assertEquals("scan", job.type)
        assertTrue(job.isActive)
    }

    @Test
    fun decodesShowsAndShowDetail() = runBlocking {
        enqueue(
            200,
            """
            [
              {
                "id": "Wy0yLCJzb3ciLCJPbmkgQ2hpY2hpIl0",
                "name": "Oni Chichi",
                "folder": "Oni Chichi Collection/Oni Chichi",
                "rootId": 2,
                "rootName": "Misaka",
                "videoCount": 2,
                "coverVideoId": 585,
                "coverThumbKey": "k585"
              }
            ]
            """.trimIndent(),
        )
        enqueue(
            200,
            """
            {
              "id": "Wy0yLCJzb3ciLCJPbmkgQ2hpY2hpIl0",
              "name": "Oni Chichi",
              "folder": "Oni Chichi Collection/Oni Chichi",
              "rootId": 2,
              "rootName": "Misaka",
              "videoCount": 2,
              "coverVideoId": 585,
              "coverThumbKey": "k585",
              "videos": [
                { "id": 585, "title": "Oni Chichi - 01", "thumbKey": "k585" }
              ]
            }
            """.trimIndent(),
        )

        val shows = api.shows()
        val detail = api.show("Wy0yLCJzb3ciLCJPbmkgQ2hpY2hpIl0")

        assertEquals("/api/shows", takeRequest().path)
        assertEquals("/api/shows/Wy0yLCJzb3ciLCJPbmkgQ2hpY2hpIl0", takeRequest().path)
        assertEquals("Oni Chichi", shows.single().name)
        assertEquals(2, shows.single().videoCount)
        assertEquals("Oni Chichi - 01", detail.videos.single().title)
        assertEquals(585L, detail.coverVideoId)
    }

    @Test
    fun decodesPlaybackAndCollections() = runBlocking {
        enqueue(
            200,
            """{"strategy":"hls","url":"/api/media/videos/4/hls/index.m3u8","fileId":9,"transcoded":true,"subtitles":[{"index":0,"format":"ass","language":"eng","title":"English","default":true,"forced":false,"bitmap":false,"url":"/api/media/videos/4/subtitles/0"},{"index":1,"format":"hdmv_pgs_subtitle","language":"jpn","title":null,"default":false,"forced":false,"bitmap":true,"url":null}]}""",
        )
        enqueue(
            200,
            """{"id":3,"name":"Late night","description":"After hours","videoCount":2,"videos":[]}""",
        )

        val playback = api.playback(4)
        val collection = api.collection(3)

        assertEquals("hls", playback.strategy)
        assertEquals("/api/media/videos/4/hls/index.m3u8", playback.url)
        assertEquals(9L, playback.fileId)
        assertEquals(2, playback.subtitles.size)
        assertEquals("ass", playback.subtitles[0].format)
        assertEquals("eng", playback.subtitles[0].language)
        assertEquals("English", playback.subtitles[0].title)
        assertTrue(playback.subtitles[0].default)
        assertFalse(playback.subtitles[0].bitmap)
        assertEquals("/api/media/videos/4/subtitles/0", playback.subtitles[0].url)
        assertTrue(playback.subtitles[1].bitmap)
        assertNull(playback.subtitles[1].url)
        assertEquals("Late night", collection.name)

        val playbackRequest = takeRequest()
        assertEquals("/api/videos/4/playback", playbackRequest.path)
        assertEquals("1", playbackRequest.queryParam("native"))
        assertEquals("/api/collections/3", takeRequest().path)
    }

    @Test
    fun surfacesServerErrorMessages() = runBlocking {
        enqueue(404, """{"error":"Video not found"}""")

        try {
            api.video(99)
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(404, error.status)
            assertEquals("Video not found", error.message)
        }
    }

    @Test
    fun reportsNonJsonServerAsUnexpectedResponse() = runBlocking {
        enqueue(200, "<html>not xmo-ruto</html>")

        try {
            api.health()
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(0, error.status)
            assertTrue(error.message.contains("unexpected response"))
        }
    }

    @Test
    fun reportsUnreachableServerAsStatusZero() = runBlocking {
        val deadPort = java.net.ServerSocket(0).use { it.localPort }
        val deadApi = XmoApi(
            OkHttpClient.Builder().connectTimeout(500, TimeUnit.MILLISECONDS).build(),
        ) { "http://127.0.0.1:$deadPort" }

        try {
            deadApi.health()
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(0, error.status)
            assertTrue(error.message.contains("Can't reach xmo-ruto"))
        }
    }

    @Test
    fun resolvesPlaybackUrlAgainstPairedServer() {
        val playback = PlaybackInfo(strategy = "hls", url = "/api/media/videos/4/hls/index.m3u8", fileId = 9)
        val absolute = api.absoluteUrl(playback.url)
        assertEquals("$baseUrl/api/media/videos/4/hls/index.m3u8", absolute)
    }

    @Test
    fun authStatusAndReleaseLookupDecodeResponses() = runBlocking {
        enqueue(
            200,
            """{"setupRequired":false,"authenticated":true,"user":{"id":1,"username":"admin"},"authType":"basic"}""",
        )
        enqueue(404, """{"error":"No Android release has been published yet"}""")
        enqueue(
            200,
            """{"id":3,"versionCode":5,"versionName":"0.2.0","notes":"Fixes","sizeBytes":4,"sha256":"abc","downloadUrl":"/api/android/releases/3/download"}""",
        )

        val status = api.authStatus()
        assertFalse(status.setupRequired)
        assertTrue(status.authenticated)
        assertEquals("admin", status.user?.username)
        assertEquals("basic", status.authType)
        assertEquals("/api/auth/status", takeRequest().path)

        assertNull(api.latestAndroidRelease())
        assertEquals("/api/android/releases/latest", takeRequest().path)

        val release = api.latestAndroidRelease()
        assertEquals(5, release?.versionCode)
        assertEquals("0.2.0", release?.versionName)
        assertEquals("/api/android/releases/3/download", release?.downloadUrl)
        assertEquals("/api/android/releases/latest", takeRequest().path)
    }

    @Test
    fun trashEndpointsDecodeItemsAndUseExpectedVerbs() = runBlocking {
        enqueue(
            200,
            """
            [
              {
                "id": 4, "title": "Old clip", "code": "ABC-1", "sizeBytes": 2048,
                "deletedAt": "2026-12-31T10:00:00.000Z", "thumbKey": "v4",
                "files": [
                  { "id": 9, "videoId": 4, "path": "/videos/Old clip.mkv", "status": "trashed", "isPrimary": true }
                ]
              }
            ]
            """.trimIndent(),
        )
        enqueue(200, """{"id":40,"type":"trash-video","status":"queued"}""")
        enqueue(200, """{"ok":true}""")
        enqueue(200, """{"id":41,"type":"delete-video","status":"queued"}""")
        enqueue(200, """{"id":42,"type":"empty-trash","status":"queued"}""")

        val items = api.trash()
        assertEquals("/api/trash", takeRequest().path)
        assertEquals("Old clip", items.single().title)
        assertEquals("ABC-1", items.single().code)
        assertEquals("2026-12-31T10:00:00.000Z", items.single().deletedAt)
        assertEquals("trashed", items.single().files.single().status)

        val trashJob = api.trashVideo(4)
        val trashRequest = takeRequest()
        assertEquals("DELETE", trashRequest.method)
        assertEquals("/api/videos/4", trashRequest.path)
        assertEquals(40L, trashJob.id)
        assertEquals("trash-video", trashJob.type)

        api.restoreTrashVideo(4)
        val restoreRequest = takeRequest()
        assertEquals("POST", restoreRequest.method)
        assertEquals("/api/trash/4/restore", restoreRequest.path)

        val deleteJob = api.deleteTrashVideo(4)
        val deleteRequest = takeRequest()
        assertEquals("DELETE", deleteRequest.method)
        assertEquals("/api/trash/4", deleteRequest.path)
        assertEquals(41L, deleteJob.id)
        assertEquals("delete-video", deleteJob.type)

        val emptyJob = api.emptyTrash()
        val emptyRequest = takeRequest()
        assertEquals("DELETE", emptyRequest.method)
        assertEquals("/api/trash", emptyRequest.path)
        assertEquals(42L, emptyJob.id)
        assertEquals("empty-trash", emptyJob.type)
    }

    @Test
    fun decodesCreatorPortraits() = runBlocking {
        enqueue(
            200,
            """[{"id":1,"name":"Addie Andrews","description":"Bio","imageKey":"abc123.jpg","createdAt":"2026-12-31T10:00:00.000Z","rating":4,"videoCount":4,"misakaVideoCount":3,"javVideoCount":1,"totalSizeBytes":123456789}]""",
        )

        val creators = api.creators()
        assertEquals("/api/creators", takeRequest().path)
        assertEquals(1L, creators.single().id)
        assertEquals("abc123.jpg", creators.single().imageKey)
        assertEquals("2026-12-31T10:00:00.000Z", creators.single().createdAt)
        assertEquals(4, creators.single().rating)
        assertEquals(4, creators.single().videoCount)
        assertEquals(3, creators.single().misakaVideoCount)
        assertEquals(1, creators.single().javVideoCount)
        assertEquals(123456789L, creators.single().totalSizeBytes)
    }

    @Test
    fun patchesCreatorRating() = runBlocking {
        enqueue(
            200,
            """{"id":7,"name":"Addie Andrews","description":"","imageKey":null,"createdAt":"2026-12-31T10:00:00.000Z","rating":5,"videoCount":2}""",
        )

        val updated = api.rateCreator(7, 5)
        val request = takeRequest()
        assertEquals("PATCH", request.method)
        assertEquals("/api/creators/7", request.path)
        assertEquals("""{"rating":5}""", request.body)
        assertEquals(5, updated.rating)
    }

    @Test
    fun deletesCreator() = runBlocking {
        enqueue(202, """{"id":32,"type":"delete-creator","status":"queued"}""")

        val result = api.deleteCreator(7)
        val request = takeRequest()
        assertEquals("DELETE", request.method)
        assertEquals("/api/creators/7", request.path)
        assertEquals(32L, result.id)
        assertEquals("delete-creator", result.type)
        assertTrue(result.isActive)
    }

    @Test
    fun queuesCreatorDeletionJob() = runBlocking {
        enqueue(202, """{"id":33,"type":"delete-creator","status":"queued"}""")

        val job = api.deleteCreatorWithVideos(7)
        val request = takeRequest()
        assertEquals("POST", request.method)
        assertEquals("/api/creators/7/delete-videos", request.path)
        assertEquals("{}", request.body)
        assertEquals(33L, job.id)
        assertEquals("delete-creator", job.type)
        assertTrue(job.isActive)
    }

    @Test
    fun uploadsVideoWithProgressAndDecodesResult() = runBlocking {
        enqueue(
            201,
            """{"fileName":"clip (1).mp4","sizeBytes":11,"outcome":"added","pendingId":null,"videoId":42,"jobId":9}""",
        )
        val progress = mutableListOf<Float>()

        val result = api.uploadVideo(
            "clip.mp4",
            "video-bytes".toByteArray().toRequestBody("video/mp4".toMediaType()),
        ) { progress += it }

        val request = takeRequest()
        assertEquals("POST", request.method)
        assertEquals("/api/library/uploads", request.path)
        assertEquals("clip.mp4", request.queryParam("fileName"))
        assertEquals("video-bytes", request.body)
        assertEquals("clip (1).mp4", result.fileName)
        assertEquals(11L, result.sizeBytes)
        assertEquals("added", result.outcome)
        assertNull(result.pendingId)
        assertEquals(42L, result.videoId)
        assertEquals(9L, result.jobId)
        assertTrue(progress.isNotEmpty())
        assertEquals(1f, progress.last(), 0.0001f)
    }

    @Test
    fun misakaEndpointsDecodeStatusAndJobs() = runBlocking {
        enqueue(200, """{"configured":true,"path":"/media/misaka","rootId":9}""")
        enqueue(
            202,
            """{"id":31,"type":"move-misaka","status":"queued","progress":0.0,"message":"","error":null}""",
        )
        enqueue(202, """{"id":32,"type":"move-misaka","status":"queued"}""")
        enqueue(200, """{"id":31,"type":"move-misaka","status":"done","progress":1.0}""")

        val status = api.misakaStatus()
        val statusRequest = takeRequest()
        assertEquals("GET", statusRequest.method)
        assertEquals("/api/misaka/status", statusRequest.path)
        assertTrue(status.configured)
        assertEquals("/media/misaka", status.path)
        assertEquals(9L, status.rootId)

        val videoJob = api.moveVideoToMisaka(4)
        val videoRequest = takeRequest()
        assertEquals("POST", videoRequest.method)
        assertEquals("/api/videos/4/move-to-misaka", videoRequest.path)
        assertEquals(31L, videoJob.id)
        assertEquals("move-misaka", videoJob.type)
        assertTrue(videoJob.isActive)

        val creatorJob = api.moveCreatorToMisaka(7)
        val creatorRequest = takeRequest()
        assertEquals("POST", creatorRequest.method)
        assertEquals("/api/creators/7/move-to-misaka", creatorRequest.path)
        assertEquals(32L, creatorJob.id)

        val finished = api.job(31)
        val jobRequest = takeRequest()
        assertEquals("GET", jobRequest.method)
        assertEquals("/api/jobs/31", jobRequest.path)
        assertEquals("done", finished.status)
        assertFalse(finished.isActive)
    }

    @Test
    fun downloadReleaseStreamsToFile() = runBlocking {
        enqueue(200, "APK-CONTENT")
        val dir = File(System.getProperty("java.io.tmpdir"), "xmo-api-test-${System.nanoTime()}")
        val destination = File(dir, "update.apk")
        try {
            val result = api.downloadRelease(
                AndroidReleaseDto(id = 3, versionCode = 5, versionName = "0.2.0", downloadUrl = "/api/android/releases/3/download"),
                destination,
            )
            assertEquals(destination, result)
            assertEquals("APK-CONTENT", destination.readText())
            assertEquals("/api/android/releases/3/download", takeRequest().path)
        } finally {
            dir.deleteRecursively()
        }
    }
}
