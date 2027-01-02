package dev.xmoruto.app.ui.video

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.VideoDetail
import dev.xmoruto.app.data.VideoPatch
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.data.apiOrDefault
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class VideoUiState(
    val loading: Boolean = true,
    val video: VideoDetail? = null,
    val playbackUrl: String? = null,
    val playbackStrategy: String? = null,
    val playbackFallbackUrl: String? = null,
    val playbackError: String? = null,
    val similar: List<VideoSummary> = emptyList(),
    val error: String? = null,
    val actionError: String? = null,
    val saving: Boolean = false,
    val deleting: Boolean = false,
    val deleteProgress: String? = null,
    val misakaConfigured: Boolean = false,
    val movingToMisaka: Boolean = false,
    val misakaNotice: String? = null,
)

class VideoViewModel(
    private val videoId: Long,
    private val api: XmoApi,
    private val appScope: CoroutineScope,
) : ViewModel() {
    private val _state = MutableStateFlow(VideoUiState())
    val state: StateFlow<VideoUiState> = _state.asStateFlow()

    private var lastSavedPosition = -1L
    private var lastSavedAt = 0L
    private var autoPlayed = false

    init {
        load()
    }

    fun load() {
        _state.update {
            it.copy(
                loading = it.video == null,
                error = null,
                playbackUrl = null,
                playbackFallbackUrl = null,
                playbackError = null,
            )
        }
        viewModelScope.launch {
            try {
                val video = api.video(videoId)
                _state.update {
                    it.copy(
                        loading = false,
                        video = video,
                        error = null,
                        actionError = null,
                    )
                }
                loadPlayback()
                loadSimilar()
                loadMisakaStatus()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(loading = false, error = errorText(error)) }
            }
        }
    }

    private fun loadPlayback() {
        viewModelScope.launch {
            try {
                val info = api.playback(videoId)
                val url = api.absoluteUrl(info.url)
                if (url == null) {
                    _state.update { it.copy(playbackError = "No playable file is available for this video.") }
                } else {
                    val fallbackUrl = if (info.strategy == "direct") {
                        api.absoluteUrl("/api/media/videos/$videoId/hls/index.m3u8")
                    } else {
                        null
                    }
                    _state.update {
                        it.copy(
                            playbackUrl = url,
                            playbackStrategy = info.strategy,
                            playbackFallbackUrl = fallbackUrl,
                            playbackError = null,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(playbackError = errorText(error)) }
            }
        }
    }

    private fun loadSimilar() {
        viewModelScope.launch {
            val items = apiOrDefault(emptyList<VideoSummary>()) { api.similar(videoId) }
            _state.update { it.copy(similar = items.filter { item -> item.id != videoId }) }
        }
    }

    private fun loadMisakaStatus() {
        viewModelScope.launch {
            val status = apiOrDefault(null) { api.misakaStatus() } ?: return@launch
            _state.update { it.copy(misakaConfigured = status.configured) }
        }
    }

    fun moveToMisaka() {
        if (_state.value.movingToMisaka) return
        _state.update {
            it.copy(movingToMisaka = true, actionError = null, misakaNotice = null)
        }
        viewModelScope.launch {
            try {
                val job = api.moveVideoToMisaka(videoId)
                _state.update {
                    it.copy(
                        movingToMisaka = false,
                        misakaNotice = "Move to Misaka queued (job #${job.id})",
                    )
                }
                waitForMisakaJob(job.id)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(movingToMisaka = false, actionError = errorText(error)) }
            }
        }
    }

    private suspend fun waitForMisakaJob(jobId: Long) {
        repeat(600) {
            delay(2000)
            val job = try {
                api.job(jobId)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                return
            }
            when (job.status) {
                "done" -> {
                    val updated = try {
                        api.video(videoId)
                    } catch (error: CancellationException) {
                        throw error
                    } catch (_: Exception) {
                        null
                    }
                    _state.update { current ->
                        current.copy(
                            video = updated ?: current.video,
                            misakaNotice = if (updated?.onMisaka == true) "Moved to Misaka" else "Move to Misaka finished",
                            actionError = null,
                        )
                    }
                    return
                }
                "error", "cancelled" -> {
                    _state.update {
                        it.copy(
                            actionError = job.error ?: if (job.status == "cancelled") "Move cancelled" else "Move to Misaka failed",
                        )
                    }
                    return
                }
                else -> {
                    val pct = (job.progress.coerceIn(0.0, 1.0) * 100).toInt()
                    _state.update {
                        it.copy(
                            misakaNotice = "${job.message.ifBlank { "Moving to Misaka" }} ($pct%)",
                        )
                    }
                }
            }
        }
    }

    fun dismissActionError() {
        _state.update { it.copy(actionError = null, deleteProgress = null) }
    }

    fun toggleFavorite() {
        val video = _state.value.video ?: return
        if (_state.value.saving) return
        _state.update { it.copy(saving = true, actionError = null) }
        viewModelScope.launch {
            try {
                val updated = api.updateVideo(videoId, VideoPatch(favorite = !video.favorite))
                _state.update { it.copy(video = updated, saving = false) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(saving = false, actionError = errorText(error)) }
            }
        }
    }

    fun setRating(rating: Int) {
        if (_state.value.saving) return
        _state.update { it.copy(saving = true, actionError = null) }
        viewModelScope.launch {
            try {
                val updated = api.updateVideo(videoId, VideoPatch(rating = rating.coerceIn(0, 5)))
                _state.update { it.copy(video = updated, saving = false) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(saving = false, actionError = errorText(error)) }
            }
        }
    }

    fun moveToTrash(onMoved: () -> Unit) {
        if (_state.value.deleting) return
        _state.update { it.copy(deleting = true, deleteProgress = "Queuing delete…", actionError = null) }
        viewModelScope.launch {
            try {
                val job = api.trashVideo(videoId)
                if (waitForDeleteJob(job.id)) {
                    _state.update { it.copy(deleting = false, deleteProgress = null) }
                    onMoved()
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(deleting = false, deleteProgress = null, actionError = errorText(error))
                }
            }
        }
    }

    private suspend fun waitForDeleteJob(jobId: Long): Boolean {
        repeat(600) {
            delay(1500)
            val job = try {
                api.job(jobId)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(deleting = false, deleteProgress = null, actionError = errorText(error))
                }
                return false
            }
            when (job.status) {
                "done" -> return true
                "error", "cancelled" -> {
                    val message = job.error
                        ?: if (job.status == "cancelled") "Delete cancelled" else "Delete failed"
                    _state.update {
                        it.copy(deleting = false, deleteProgress = null, actionError = message)
                    }
                    return false
                }
                else -> {
                    val pct = (job.progress.coerceIn(0.0, 1.0) * 100).toInt()
                    val label = job.message.ifBlank { "Flagging for deletion" }
                    _state.update { it.copy(deleteProgress = "$label ($pct%)") }
                }
            }
        }
        _state.update {
            it.copy(
                deleting = false,
                deleteProgress = null,
                actionError = "Delete is still running on the server. Check Settings → Jobs.",
            )
        }
        return false
    }

    fun markPlayed() {
        if (_state.value.saving) return
        _state.update { it.copy(saving = true, actionError = null) }
        viewModelScope.launch {
            try {
                val updated = api.markPlayed(videoId)
                applyPlayed(updated)
                _state.update { it.copy(saving = false) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(saving = false, actionError = errorText(error)) }
            }
        }
    }

    fun onPlaybackStarted() {
        if (autoPlayed) return
        autoPlayed = true
        viewModelScope.launch {
            try {
                applyPlayed(api.markPlayed(videoId))
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                autoPlayed = false
            }
        }
    }

    private fun applyPlayed(updated: VideoDetail) {
        _state.update { current ->
            val video = current.video ?: return@update current
            current.copy(
                video = video.copy(
                    playCount = updated.playCount,
                    lastPlayedAt = updated.lastPlayedAt,
                    updatedAt = updated.updatedAt,
                ),
            )
        }
    }

    fun saveProgress(positionMs: Long, completed: Boolean = false) {
        val position = positionMs.coerceAtLeast(0)
        if (!completed && position < 500) return
        val now = System.currentTimeMillis()
        if (!completed && position == lastSavedPosition && now - lastSavedAt < 1500) return
        if (!completed && now - lastSavedAt < 600) return
        lastSavedPosition = position
        lastSavedAt = now
        viewModelScope.launch {
            try {
                val updated = api.progress(videoId, position, if (completed) true else null)
                applyProgress(updated)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
            }
        }
    }

    fun saveProgressDetached(positionMs: Long) {
        val position = positionMs.coerceAtLeast(0)
        if (position < 500) return
        lastSavedPosition = position
        appScope.launch {
            try {
                api.progress(videoId, position, null)
            } catch (_: Exception) {
            }
        }
    }

    private fun applyProgress(updated: VideoDetail) {
        _state.update { current ->
            val video = current.video ?: return@update current
            current.copy(
                video = video.copy(
                    resumeMs = updated.resumeMs,
                    playCount = updated.playCount,
                    lastPlayedAt = updated.lastPlayedAt,
                    updatedAt = updated.updatedAt,
                ),
            )
        }
    }
}
