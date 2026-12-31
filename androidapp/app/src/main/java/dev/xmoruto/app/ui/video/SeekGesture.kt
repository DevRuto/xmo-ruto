package dev.xmoruto.app.ui.video

import kotlin.math.abs
import kotlin.math.roundToLong

internal const val FULL_WIDTH_SEEK_MS = 90_000L
internal const val DOUBLE_TAP_SEEK_MS = 10_000L
internal const val SIDE_GESTURE_FRACTION = 0.30f
private const val GESTURE_AXIS_LOCK_RATIO = 1.35f

internal enum class DoubleTapRegion { REWIND, CENTER, FORWARD }

internal enum class PlayerDragMode { NONE, SEEK, BRIGHTNESS, VOLUME }

internal fun classifyDoubleTap(x: Float, viewportWidthPx: Float): DoubleTapRegion = when {
    viewportWidthPx <= 0f -> DoubleTapRegion.CENTER
    x < viewportWidthPx / 3f -> DoubleTapRegion.REWIND
    x > viewportWidthPx * 2f / 3f -> DoubleTapRegion.FORWARD
    else -> DoubleTapRegion.CENTER
}

internal fun classifyPlayerDrag(
    startX: Float,
    viewportWidthPx: Float,
    dx: Float,
    dy: Float,
): PlayerDragMode {
    if (viewportWidthPx <= 0f) return PlayerDragMode.NONE
    val absDx = abs(dx)
    val absDy = abs(dy)
    return when {
        absDx >= absDy * GESTURE_AXIS_LOCK_RATIO -> PlayerDragMode.SEEK
        absDy >= absDx * GESTURE_AXIS_LOCK_RATIO -> when {
            startX <= viewportWidthPx * SIDE_GESTURE_FRACTION -> PlayerDragMode.BRIGHTNESS
            startX >= viewportWidthPx * (1f - SIDE_GESTURE_FRACTION) -> PlayerDragMode.VOLUME
            else -> PlayerDragMode.NONE
        }
        else -> PlayerDragMode.NONE
    }
}

internal fun verticalLevelTarget(
    startFraction: Float,
    dragDistancePx: Float,
    viewportHeightPx: Int,
): Float {
    val start = startFraction.coerceIn(0f, 1f)
    if (viewportHeightPx <= 0) return start
    return (start - dragDistancePx / viewportHeightPx).coerceIn(0f, 1f)
}

internal fun seekTargetForDrag(
    startPositionMs: Long,
    dragDistancePx: Float,
    viewportWidthPx: Int,
    durationMs: Long,
    fullWidthSeekMs: Long = FULL_WIDTH_SEEK_MS,
): Long {
    val clampedStart = startPositionMs.coerceIn(0L, durationMs.coerceAtLeast(0L))
    if (durationMs <= 0L || viewportWidthPx <= 0) return clampedStart
    val deltaMs = (dragDistancePx / viewportWidthPx * fullWidthSeekMs).roundToLong()
    return (clampedStart + deltaMs).coerceIn(0L, durationMs)
}

internal fun seekTargetForOffset(
    startPositionMs: Long,
    offsetMs: Long,
    durationMs: Long,
): Long {
    val clampedStart = startPositionMs.coerceIn(0L, durationMs.coerceAtLeast(0L))
    if (durationMs <= 0L) return clampedStart
    return (clampedStart + offsetMs).coerceIn(0L, durationMs)
}
