package dev.xmoruto.app.data

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.net.URLEncoder

const val EMULATOR_SERVER_URL = "http://10.0.2.2:8420"

fun normalizeBaseUrl(input: String): String? {
    val trimmed = input.trim()
    if (trimmed.isEmpty()) return null
    val withScheme = if ("://" in trimmed) trimmed else "http://$trimmed"
    val url = withScheme.toHttpUrlOrNull() ?: return null
    if (url.scheme != "http" && url.scheme != "https") return null
    if (url.host.isBlank()) return null
    return url.newBuilder().query(null).fragment(null).build().toString().trimEnd('/')
}

fun resolveUrl(baseUrl: String, pathOrUrl: String): String {
    if (pathOrUrl.startsWith("http://", ignoreCase = true) ||
        pathOrUrl.startsWith("https://", ignoreCase = true)
    ) {
        return pathOrUrl
    }
    return baseUrl.trimEnd('/') + "/" + pathOrUrl.trimStart('/')
}

fun buildApiUrl(baseUrl: String, path: String, query: List<Pair<String, String>> = emptyList()): String {
    val base = resolveUrl(baseUrl, path).toHttpUrlOrNull()
        ?: throw ApiException(0, "Server address is not valid.")
    val builder = base.newBuilder()
    query.forEach { (name, value) -> builder.addQueryParameter(name, value) }
    return builder.build().toString()
}

fun creatorImageUrl(baseUrl: String, creator: CreatorDto): String? {
    val key = creator.imageKey ?: return null
    val encoded = URLEncoder.encode(key, "UTF-8")
    return resolveUrl(baseUrl, "/api/media/creators/${creator.id}/image?v=$encoded")
}

fun thumbnailUrl(baseUrl: String, video: VideoSummary): String? {
    val key = video.thumbKey ?: return null
    val encoded = URLEncoder.encode(key, "UTF-8")
    return resolveUrl(baseUrl, "/api/media/thumbs/${video.id}?v=$encoded")
}

fun thumbnailUrl(baseUrl: String, videoId: Long, thumbKey: String): String {
    val encoded = URLEncoder.encode(thumbKey, "UTF-8")
    return resolveUrl(baseUrl, "/api/media/thumbs/$videoId?v=$encoded")
}
