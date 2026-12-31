package dev.xmoruto.app.util

import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToInt

private val recordedFormatter = DateTimeFormatter.ofPattern("MMM d, yyyy, h:mm a", Locale.US)
    .withZone(ZoneOffset.UTC)
private val recordedDateFormatter = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)
    .withZone(ZoneOffset.UTC)

fun formatDuration(ms: Long?): String {
    if (ms == null || ms < 0) return "--:--"
    val total = (ms / 1000.0).roundToInt().coerceAtLeast(0).toLong()
    val hours = total / 3600
    val minutes = (total % 3600) / 60
    val seconds = total % 60
    return if (hours > 0) {
        String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
    } else {
        String.format(Locale.US, "%d:%02d", minutes, seconds)
    }
}

fun formatSeekOffset(deltaMs: Long): String {
    if (deltaMs == 0L) return "0:00"
    return (if (deltaMs > 0) "+" else "-") + formatDuration(abs(deltaMs))
}

fun formatTimePrecise(ms: Long): String {
    val clamped = ms.coerceAtLeast(0)
    val totalSeconds = clamped / 1000
    val minutes = totalSeconds / 60
    val seconds = totalSeconds % 60
    val tenths = (clamped % 1000) / 100
    return String.format(Locale.US, "%d:%02d.%d", minutes, seconds, tenths)
}

fun formatBytes(bytes: Long?): String {
    if (bytes == null || bytes < 0) return "—"
    if (bytes < 1024) return "$bytes B"
    val units = listOf("KB", "MB", "GB", "TB")
    var value = bytes / 1024.0
    var index = 0
    while (value >= 1024 && index < units.lastIndex) {
        value /= 1024
        index++
    }
    return if (value >= 100) {
        "${value.roundToInt()} ${units[index]}"
    } else {
        String.format(Locale.US, "%.1f %s", value, units[index])
    }
}

fun formatBitrate(bps: Long?): String {
    if (bps == null || bps <= 0) return "—"
    return if (bps >= 1_000_000) {
        String.format(Locale.US, "%.1f Mbps", bps / 1_000_000.0)
    } else {
        "${(bps / 1000.0).roundToInt()} kbps"
    }
}

private fun parseInstant(iso: String?): Instant? {
    if (iso.isNullOrBlank()) return null
    return runCatching { Instant.parse(iso) }.getOrNull()
        ?: runCatching { LocalDate.parse(iso).atStartOfDay(ZoneOffset.UTC).toInstant() }.getOrNull()
}

fun formatRecorded(iso: String?, dateOnly: Boolean = false): String {
    val instant = parseInstant(iso) ?: return ""
    return (if (dateOnly) recordedDateFormatter else recordedFormatter).format(instant)
}

fun formatRelative(iso: String?, now: Instant = Instant.now()): String {
    val instant = parseInstant(iso) ?: return "—"
    val diff = Duration.between(instant, now)
    if (diff.isNegative) return "just now"
    val minutes = diff.toMinutes()
    if (minutes < 1) return "just now"
    if (minutes < 60) return "${minutes}m ago"
    val hours = minutes / 60
    if (hours < 24) return "${hours}h ago"
    val days = hours / 24
    if (days < 30) return "${days}d ago"
    return recordedDateFormatter.format(instant)
}

fun formatCount(value: Int): String = String.format(Locale.US, "%,d", value)

fun formatHours(hours: Double): String {
    if (!hours.isFinite() || hours <= 0) return "0"
    return if (hours >= 100) hours.roundToInt().toString() else {
        String.format(Locale.US, "%.1f", hours).removeSuffix(".0")
    }
}

fun resolutionLabel(width: Int?, height: Int?): String {
    if (width == null || height == null || width <= 0 || height <= 0) return ""
    return "${width}×${height}"
}

fun formatFps(fps: Double?): String {
    if (fps == null || !fps.isFinite() || fps <= 0) return ""
    return if (fps == fps.toLong().toDouble()) {
        fps.toLong().toString()
    } else {
        String.format(Locale.US, "%.2f", fps).trimEnd('0').trimEnd('.')
    }
}

fun errorText(error: Throwable?): String = when (error) {
    null -> "Something went wrong."
    is dev.xmoruto.app.data.ApiException -> error.message
    else -> error.message?.takeIf { it.isNotBlank() } ?: error.javaClass.simpleName
}
