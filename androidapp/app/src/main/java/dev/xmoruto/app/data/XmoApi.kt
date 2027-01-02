package dev.xmoruto.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import okio.BufferedSink
import okio.ForwardingSink
import okio.buffer
import java.io.File
import java.io.IOException

class ApiException(
    val status: Int,
    override val message: String,
    val detail: String? = null,
) : Exception(message)

val XmoJson = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
    isLenient = true
    explicitNulls = false
}

private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()

class XmoApi(
    private val client: OkHttpClient,
    private val baseUrlProvider: () -> String?,
) {
    fun withBaseUrl(baseUrl: String): XmoApi = XmoApi(client) { baseUrl }

    fun absoluteUrl(pathOrUrl: String): String? = baseUrlProvider()?.let { resolveUrl(it, pathOrUrl) }

    suspend fun health(): HealthDto = get("/api/health")
    suspend fun authStatus(): AuthStatusDto = get("/api/auth/status")
    suspend fun stats(): StatsDto = get("/api/stats")
    suspend fun settings(): SettingsDto = get("/api/settings")
    suspend fun latestAndroidRelease(): AndroidReleaseDto? = try {
        get("/api/android/releases/latest")
    } catch (error: ApiException) {
        if (error.status == 404) null else throw error
    }

    suspend fun downloadRelease(
        release: AndroidReleaseDto,
        destination: File,
        onProgress: (Float) -> Unit = {},
    ): File = withContext(Dispatchers.IO) {
        val base = baseUrlProvider()
            ?: throw ApiException(0, "Pair this app with an xmo-ruto server first.")
        val url = resolveUrl(base, release.downloadUrl)
        val request = Request.Builder()
            .url(url)
            .header("Accept", "application/octet-stream")
            .build()
        val response = try {
            client.newCall(request).execute()
        } catch (e: IOException) {
            throw ApiException(
                0,
                "Can't reach xmo-ruto. Check the server address and that both devices are on the same network.",
                e.message,
            )
        }
        response.use { res ->
            val text = if (res.isSuccessful) "" else res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                throw ApiException(res.code, parseErrorMessage(text, res.code), text.takeIf { it.isNotBlank() })
            }
            val body = res.body ?: throw ApiException(0, "The server sent an empty download.")
            val total = body.contentLength()
            var received = 0L
            destination.parentFile?.mkdirs()
            destination.outputStream().use { output ->
                body.byteStream().use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        output.write(buffer, 0, count)
                        received += count
                        if (total > 0) onProgress((received.toFloat() / total).coerceIn(0f, 1f))
                    }
                }
            }
            onProgress(1f)
            destination
        }
    }

    suspend fun videos(filter: VideoFilter): VideoListResult =
        get("/api/videos", filter.queryParams())

    suspend fun video(id: Long): VideoDetail = get("/api/videos/$id")
    suspend fun playback(id: Long): PlaybackInfo =
        get("/api/videos/$id/playback", listOf("native" to "1"))
    suspend fun similar(id: Long): List<VideoSummary> = get<SimilarResult>("/api/videos/$id/similar").items

    suspend fun updateVideo(id: Long, patch: VideoPatch): VideoDetail =
        send("PATCH", "/api/videos/$id", patch.toJson().toString())

    suspend fun misakaStatus(): MisakaStatusDto = get("/api/misaka/status")
    suspend fun moveVideoToMisaka(id: Long): JobDto =
        send("POST", "/api/videos/$id/move-to-misaka", "{}")
    suspend fun moveCreatorToMisaka(id: Long): JobDto =
        send("POST", "/api/creators/$id/move-to-misaka", "{}")
    suspend fun job(id: Long): JobDto = get("/api/jobs/$id")

    suspend fun trashVideo(id: Long): JobDto = send("DELETE", "/api/videos/$id")
    suspend fun trash(): List<TrashItemDto> = get("/api/trash")
    suspend fun emptyTrash(): JobDto = send("DELETE", "/api/trash")
    suspend fun restoreTrashVideo(id: Long): OkResponse = send("POST", "/api/trash/$id/restore", "{}")
    suspend fun deleteTrashVideo(id: Long): JobDto = send("DELETE", "/api/trash/$id")

    suspend fun progress(id: Long, positionMs: Long, completed: Boolean? = null): VideoDetail =
        send("POST", "/api/videos/$id/progress", json.encodeToString(ProgressBody(positionMs, completed)))

    suspend fun markPlayed(id: Long): VideoDetail = send("POST", "/api/videos/$id/played")

    suspend fun tags(): List<TagDto> = get("/api/tags")
    suspend fun creators(): List<CreatorDto> = get("/api/creators")
    suspend fun rateCreator(id: Long, rating: Int): CreatorDto =
        send("PATCH", "/api/creators/$id", json.encodeToString(CreatorRatingBody(rating)))
    suspend fun deleteCreator(id: Long): JobDto = send("DELETE", "/api/creators/$id")
    suspend fun deleteCreatorWithVideos(id: Long): JobDto =
        send("POST", "/api/creators/$id/delete-videos", "{}")
    suspend fun collections(): List<CollectionDto> = get("/api/collections")
    suspend fun collection(id: Long): CollectionDetail = get("/api/collections/$id")

    suspend fun shows(): List<ShowDto> = get("/api/shows")
    suspend fun show(id: String): ShowDetailDto = get("/api/shows/$id")

    suspend fun createCollection(name: String, description: String = ""): CollectionDto =
        send("POST", "/api/collections", json.encodeToString(CollectionCreateBody(name, description)))

    suspend fun deleteCollection(id: Long): OkResponse = send("DELETE", "/api/collections/$id")

    suspend fun removeCollectionVideo(collectionId: Long, videoId: Long): OkResponse =
        send("DELETE", "/api/collections/$collectionId/videos/$videoId")

    suspend fun savedFilters(): List<SavedFilterDto> = get("/api/saved-filters")
    suspend fun roots(): List<LibraryRootDto> = get("/api/library/roots")
    suspend fun folders(): List<LibraryRootFolderDto> = get("/api/library/folders")

    suspend fun scan(rootId: Long? = null): JobDto =
        send("POST", "/api/library/scan", json.encodeToString(ScanBody(rootId)))

    suspend fun maintenance(task: String): JobDto =
        send("POST", "/api/library/maintenance", json.encodeToString(MaintenanceBody(task)))

    suspend fun jobs(limit: Int = 20): List<JobDto> = get("/api/jobs", listOf("limit" to limit.toString()))
    suspend fun cancelJob(id: Long): JobDto = send("POST", "/api/jobs/$id/cancel")

    suspend fun uploadVideo(
        fileName: String,
        body: RequestBody,
        onProgress: (Float) -> Unit = {},
    ): UploadResultDto = withContext(Dispatchers.IO) {
        val base = baseUrlProvider()
            ?: throw ApiException(0, "Pair this app with an xmo-ruto server first.")
        val url = buildApiUrl(base, "/api/library/uploads", listOf("fileName" to fileName))
        val request = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
            .post(ProgressRequestBody(body, onProgress))
            .build()
        val response = try {
            client.newCall(request).execute()
        } catch (e: IOException) {
            throw ApiException(
                0,
                "Can't reach xmo-ruto. Check the server address and that both devices are on the same network.",
                e.message,
            )
        }
        response.use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                throw ApiException(res.code, parseErrorMessage(text, res.code), text.takeIf { it.isNotBlank() })
            }
            try {
                val result = json.decodeFromString<UploadResultDto>(text)
                onProgress(1f)
                result
            } catch (e: SerializationException) {
                throw ApiException(0, "The server sent an unexpected response. Is this an xmo-ruto server?", e.message)
            }
        }
    }

    private suspend inline fun <reified T> get(
        path: String,
        query: List<Pair<String, String>> = emptyList(),
    ): T = execute("GET", path, query, null)

    private suspend inline fun <reified T> send(
        method: String,
        path: String,
        body: String? = null,
    ): T = execute(method, path, emptyList(), body)

    private suspend inline fun <reified T> execute(
        method: String,
        path: String,
        query: List<Pair<String, String>>,
        body: String?,
    ): T = withContext(Dispatchers.IO) {
        val base = baseUrlProvider()
            ?: throw ApiException(0, "Pair this app with an xmo-ruto server first.")
        val url = buildApiUrl(base, path, query)
        val builder = Request.Builder()
            .url(url)
            .header("Accept", "application/json")
        val requestBody = body?.toRequestBody(JSON_MEDIA)
            ?: if (method == "POST" || method == "PUT" || method == "PATCH") {
                ByteArray(0).toRequestBody(JSON_MEDIA)
            } else {
                null
            }
        builder.method(method, requestBody)
        val response = try {
            client.newCall(builder.build()).execute()
        } catch (e: IOException) {
            throw ApiException(
                0,
                "Can't reach xmo-ruto. Check the server address and that both devices are on the same network.",
                e.message,
            )
        }
        response.use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) {
                throw ApiException(res.code, parseErrorMessage(text, res.code), text.takeIf { it.isNotBlank() })
            }
            try {
                json.decodeFromString<T>(text)
            } catch (e: SerializationException) {
                throw ApiException(0, "The server sent an unexpected response. Is this an xmo-ruto server?", e.message)
            }
        }
    }

    private fun parseErrorMessage(text: String, code: Int): String {
        val message = runCatching {
            json.parseToJsonElement(text).jsonObject["error"]?.jsonPrimitive?.contentOrNull
        }.getOrNull()
        if (!message.isNullOrBlank()) return message
        return when (code) {
            400 -> "The server rejected the request."
            404 -> "Not found on the server."
            in 500..599 -> "The xmo-ruto server hit an error ($code)."
            else -> "Request failed ($code)."
        }
    }

    private companion object {
        val json: Json = XmoJson
    }
}

private class ProgressRequestBody(
    private val delegate: RequestBody,
    private val onProgress: (Float) -> Unit,
) : RequestBody() {
    override fun contentType(): MediaType? = delegate.contentType()

    override fun contentLength(): Long = delegate.contentLength()

    override fun writeTo(sink: BufferedSink) {
        val total = contentLength()
        var written = 0L
        val counting = object : ForwardingSink(sink) {
            override fun write(source: Buffer, byteCount: Long) {
                super.write(source, byteCount)
                written += byteCount
                if (total > 0) onProgress((written.toFloat() / total).coerceIn(0f, 1f))
            }
        }
        val buffered = counting.buffer()
        delegate.writeTo(buffered)
        buffered.flush()
    }
}
