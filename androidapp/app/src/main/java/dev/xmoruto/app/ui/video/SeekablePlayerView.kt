package dev.xmoruto.app.ui.video

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.media.AudioManager
import android.os.SystemClock
import android.provider.Settings
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.ViewConfiguration
import android.view.WindowManager
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.util.Util
import androidx.media3.ui.PlayerView
import kotlin.math.abs
import kotlin.math.roundToInt

internal enum class PlayerHudKind { SEEK, BRIGHTNESS, VOLUME, PLAYBACK }

internal class PlayerHudState {
    var active by mutableStateOf(false)
    var kind by mutableStateOf(PlayerHudKind.SEEK)
    var startPositionMs by mutableStateOf(0L)
    var targetPositionMs by mutableStateOf(0L)
    var durationMs by mutableStateOf(0L)
    var fraction by mutableStateOf(0f)
    var playing by mutableStateOf(true)

    fun showSeek(startPositionMs: Long, targetPositionMs: Long, durationMs: Long) {
        this.startPositionMs = startPositionMs
        this.targetPositionMs = targetPositionMs
        this.durationMs = durationMs
        kind = PlayerHudKind.SEEK
        active = true
    }

    fun showLevel(kind: PlayerHudKind, fraction: Float) {
        this.kind = kind
        this.fraction = fraction.coerceIn(0f, 1f)
        active = true
    }

    fun showPlayback(playing: Boolean) {
        kind = PlayerHudKind.PLAYBACK
        this.playing = playing
        active = true
    }

    fun reset() {
        active = false
    }
}

internal class PlayerBrightnessController(context: Context) {
    private val appContext = context.applicationContext
    private val hostContext = context
    private var saved = false
    private var previousBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE

    fun currentFraction(): Float {
        val window = hostContext.findActivity()?.window ?: return DEFAULT_FRACTION
        val override = window.attributes.screenBrightness
        if (override >= 0f) return override.coerceIn(0f, 1f)
        val system = runCatching {
            Settings.System.getInt(appContext.contentResolver, Settings.System.SCREEN_BRIGHTNESS)
        }.getOrDefault(128)
        return (system / 255f).coerceIn(0f, 1f)
    }

    fun setFraction(value: Float): Float {
        val coerced = value.coerceIn(MIN_FRACTION, 1f)
        val window = hostContext.findActivity()?.window ?: return coerced
        if (!saved) {
            previousBrightness = window.attributes.screenBrightness
            saved = true
        }
        val attributes = window.attributes
        attributes.screenBrightness = coerced
        window.attributes = attributes
        return coerced
    }

    fun restore() {
        if (!saved) return
        hostContext.findActivity()?.window?.let { window ->
            val attributes = window.attributes
            attributes.screenBrightness = previousBrightness
            window.attributes = attributes
        }
        saved = false
    }

    private companion object {
        const val MIN_FRACTION = 0.02f
        const val DEFAULT_FRACTION = 0.5f
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
internal class SeekablePlayerView(
    context: Context,
    private val hudState: PlayerHudState,
    private val brightness: PlayerBrightnessController,
) : PlayerView(context) {
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val maxFlingVelocity = ViewConfiguration.get(context).scaledMaximumFlingVelocity.toFloat()
    private val audioManager = context.getSystemService(AudioManager::class.java)
    private var downX = 0f
    private var downY = 0f
    private var mode = PlayerDragMode.NONE
    private var tracking = false
    private var canSeek = false
    private var startPositionMs = 0L
    private var durationMs = 0L
    private var startLevel = 0f
    private var velocityTracker: VelocityTracker? = null
    private var momentumActive = false
    private var momentumBaseDragPx = 0f
    private var momentumTravelPx = 0f
    private var momentumStartTimeMs = 0L
    private var momentumDurationMs = 1L

    private val hideHudRunnable = Runnable { hudState.reset() }

    private val momentumRunnable = object : Runnable {
        override fun run() {
            if (!momentumActive) return
            val elapsed = SystemClock.uptimeMillis() - momentumStartTimeMs
            val fraction = (elapsed.toFloat() / momentumDurationMs).coerceIn(0f, 1f)
            val eased = 1f - (1f - fraction) * (1f - fraction) * (1f - fraction)
            updateSeekTarget(momentumBaseDragPx + momentumTravelPx * eased)
            if (fraction < 1f) {
                postOnAnimation(this)
            } else {
                stopMomentum(commit = true)
            }
        }
    }

    private val gestureDetector = GestureDetector(
        context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean = true

            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                if (isControllerFullyVisible) hideController() else showController()
                return true
            }

            override fun onDoubleTap(e: MotionEvent): Boolean = handleDoubleTap(e.x)
        },
    )

    init {
        getVideoSurfaceView()?.let { surface ->
            surface.setOnClickListener(null)
            surface.isClickable = false
        }
    }

    override fun onTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (momentumActive) stopMomentum(commit = true)
                cancelScheduledHudHide()
                startVelocityTracking(ev)
                mode = PlayerDragMode.NONE
                tracking = true
                downX = ev.x
                downY = ev.y
                val activePlayer = player
                val duration = activePlayer?.duration ?: 0L
                durationMs = duration
                canSeek = activePlayer != null &&
                    activePlayer.isCurrentMediaItemSeekable &&
                    duration > 0L
                startPositionMs = if (duration > 0L) {
                    activePlayer!!.currentPosition.coerceIn(0L, duration)
                } else {
                    0L
                }
            }
            MotionEvent.ACTION_MOVE -> {
                trackVelocity(ev)
                if (mode != PlayerDragMode.NONE) {
                    if (ev.pointerCount > 1) {
                        releaseVelocityTracking()
                        finishDrag(commitSeek = false)
                    } else {
                        updateDrag(ev)
                    }
                } else if (tracking) {
                    val dx = ev.x - downX
                    val dy = ev.y - downY
                    if (maxOf(abs(dx), abs(dy)) > touchSlop) {
                        val classified = classifyPlayerDrag(downX, width.toFloat(), dx, dy)
                        val nextMode = if (classified == PlayerDragMode.SEEK && !canSeek) {
                            PlayerDragMode.NONE
                        } else {
                            classified
                        }
                        if (nextMode == PlayerDragMode.NONE) {
                            tracking = false
                            gestureDetector.onTouchEvent(ev)
                            return false
                        }
                        mode = nextMode
                        tracking = false
                        beginDrag()
                        updateDrag(ev)
                    }
                }
            }
            MotionEvent.ACTION_POINTER_DOWN -> {
                tracking = false
                releaseVelocityTracking()
                if (mode != PlayerDragMode.NONE) finishDrag(commitSeek = false)
            }
            MotionEvent.ACTION_UP -> {
                if (mode == PlayerDragMode.SEEK) {
                    trackVelocity(ev)
                    val velocityX = releaseVelocityTracking()
                    if (!startSeekMomentum(ev.x - downX, velocityX)) {
                        finishDrag(commitSeek = true)
                    }
                    gestureDetector.onTouchEvent(ev)
                    return true
                }
                if (mode != PlayerDragMode.NONE) {
                    releaseVelocityTracking()
                    finishDrag(commitSeek = true)
                    gestureDetector.onTouchEvent(ev)
                    return true
                }
                if (tracking) {
                    releaseVelocityTracking()
                    tracking = false
                    gestureDetector.onTouchEvent(ev)
                    return true
                }
                releaseVelocityTracking()
                return false
            }
            MotionEvent.ACTION_CANCEL -> {
                tracking = false
                releaseVelocityTracking()
                if (mode != PlayerDragMode.NONE) finishDrag(commitSeek = false)
                gestureDetector.onTouchEvent(ev)
                return true
            }
        }
        if (mode == PlayerDragMode.NONE && !tracking) return false
        gestureDetector.onTouchEvent(ev)
        return true
    }

    override fun onDetachedFromWindow() {
        if (momentumActive) stopMomentum(commit = true)
        releaseVelocityTracking()
        removeCallbacks(hideHudRunnable)
        hudState.reset()
        super.onDetachedFromWindow()
    }

    private fun beginDrag() {
        cancelScheduledHudHide()
        when (mode) {
            PlayerDragMode.SEEK -> {
                hudState.showSeek(startPositionMs, startPositionMs, durationMs)
            }
            PlayerDragMode.BRIGHTNESS -> {
                startLevel = brightness.currentFraction()
                hudState.showLevel(PlayerHudKind.BRIGHTNESS, startLevel)
            }
            PlayerDragMode.VOLUME -> {
                startLevel = currentVolumeFraction()
                hudState.showLevel(PlayerHudKind.VOLUME, startLevel)
            }
            PlayerDragMode.NONE -> Unit
        }
        parent?.requestDisallowInterceptTouchEvent(true)
    }

    private fun updateDrag(ev: MotionEvent) {
        when (mode) {
            PlayerDragMode.SEEK -> updateSeekTarget(ev.x - downX)
            PlayerDragMode.BRIGHTNESS -> {
                val target = verticalLevelTarget(startLevel, ev.y - downY, height)
                hudState.showLevel(PlayerHudKind.BRIGHTNESS, brightness.setFraction(target))
            }
            PlayerDragMode.VOLUME -> {
                val target = verticalLevelTarget(startLevel, ev.y - downY, height)
                hudState.showLevel(PlayerHudKind.VOLUME, setVolumeFraction(target))
            }
            PlayerDragMode.NONE -> Unit
        }
    }

    private fun updateSeekTarget(dragDistancePx: Float) {
        hudState.showSeek(
            startPositionMs = startPositionMs,
            targetPositionMs = seekTargetForDrag(
                startPositionMs = startPositionMs,
                dragDistancePx = dragDistancePx,
                viewportWidthPx = width,
                durationMs = durationMs,
            ),
            durationMs = durationMs,
        )
    }

    private fun startSeekMomentum(releaseDragPx: Float, velocityX: Float): Boolean {
        if (abs(velocityX) < MIN_MOMENTUM_VELOCITY || width <= 0 || durationMs <= 0L) return false
        val range = momentumPxRange(
            currentTargetMs = hudState.targetPositionMs,
            durationMs = durationMs,
            velocityPxPerSec = velocityX,
            viewportWidthPx = width,
        )
        if (range.isEmpty()) return false
        cancelScheduledHudHide()
        mode = PlayerDragMode.NONE
        tracking = false
        momentumActive = true
        momentumBaseDragPx = releaseDragPx
        momentumTravelPx = if (velocityX > 0f) range.last.toFloat() else range.first.toFloat()
        momentumStartTimeMs = SystemClock.uptimeMillis()
        momentumDurationMs = MOMENTUM_DURATION_MS
        postOnAnimation(momentumRunnable)
        return true
    }

    private fun stopMomentum(commit: Boolean) {
        if (!momentumActive) return
        momentumActive = false
        removeCallbacks(momentumRunnable)
        val target = hudState.targetPositionMs
        hudState.reset()
        parent?.requestDisallowInterceptTouchEvent(false)
        if (commit) player?.seekTo(target)
    }

    private fun startVelocityTracking(ev: MotionEvent) {
        releaseVelocityTracking()
        velocityTracker = VelocityTracker.obtain().also { it.addMovement(ev) }
    }

    private fun trackVelocity(ev: MotionEvent) {
        velocityTracker?.addMovement(ev)
    }

    private fun releaseVelocityTracking(): Float {
        val tracker = velocityTracker ?: return 0f
        velocityTracker = null
        tracker.computeCurrentVelocity(1000, maxFlingVelocity)
        val velocityX = tracker.xVelocity
        tracker.recycle()
        return velocityX
    }

    private fun finishDrag(commitSeek: Boolean) {
        val previousMode = mode
        mode = PlayerDragMode.NONE
        if (previousMode != PlayerDragMode.NONE) {
            val target = hudState.targetPositionMs
            hudState.reset()
            parent?.requestDisallowInterceptTouchEvent(false)
            if (previousMode == PlayerDragMode.SEEK && commitSeek) {
                player?.seekTo(target)
            }
        }
    }

    private fun handleDoubleTap(x: Float): Boolean = when (classifyDoubleTap(x, width.toFloat())) {
        DoubleTapRegion.REWIND -> doubleTapSeek(-DOUBLE_TAP_SEEK_MS)
        DoubleTapRegion.FORWARD -> doubleTapSeek(DOUBLE_TAP_SEEK_MS)
        DoubleTapRegion.CENTER -> togglePlayPause()
    }

    private fun doubleTapSeek(offsetMs: Long): Boolean {
        val activePlayer = player ?: return false
        val duration = activePlayer.duration
        if (!activePlayer.isCurrentMediaItemSeekable || duration <= 0L) return false
        val start = activePlayer.currentPosition.coerceIn(0L, duration)
        val target = seekTargetForOffset(start, offsetMs, duration)
        activePlayer.seekTo(target)
        cancelScheduledHudHide()
        hudState.showSeek(start, target, duration)
        postDelayed(hideHudRunnable, SEEK_HUD_MS)
        return true
    }

    private fun togglePlayPause(): Boolean {
        val activePlayer = player ?: return false
        if (!Util.handlePlayPauseButtonAction(activePlayer)) return false
        val playing = activePlayer.playWhenReady && activePlayer.playbackState != Player.STATE_ENDED
        cancelScheduledHudHide()
        hudState.showPlayback(playing)
        postDelayed(hideHudRunnable, PLAYBACK_HUD_MS)
        return true
    }

    private fun currentVolumeFraction(): Float {
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        return (current.toFloat() / max.toFloat()).coerceIn(0f, 1f)
    }

    private fun setVolumeFraction(value: Float): Float {
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val coerced = value.coerceIn(0f, 1f)
        val volume = (coerced * max).roundToInt().coerceIn(0, max)
        audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, volume, 0)
        return (volume.toFloat() / max.toFloat()).coerceIn(0f, 1f)
    }

    private fun cancelScheduledHudHide() {
        removeCallbacks(hideHudRunnable)
    }

    private companion object {
        const val SEEK_HUD_MS = 700L
        const val PLAYBACK_HUD_MS = 600L
        const val MIN_MOMENTUM_VELOCITY = 350f
        const val MOMENTUM_DURATION_MS = 180L
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}
