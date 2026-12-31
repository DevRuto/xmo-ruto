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
    val playbackError: String? = null,
    val similar: List<VideoSummary> = emptyList(),
    val error: String? = null,
    val actionError: String? = null,
    val saving: Boolean = false,
    val markerBusy: Boolean = false,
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
                    _state.update {
                        it.copy(
                            playbackUrl = url,
                            playbackStrategy = info.strategy,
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

    fun dismissActionError() {
        _state.update { it.copy(actionError = null) }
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

    fun addMarker(positionMs: Long, title: String) {
        if (_state.value.markerBusy) return
        _state.update { it.copy(markerBusy = true, actionError = null) }
        viewModelScope.launch {
            try {
                val marker = api.createMarker(
                    videoId = videoId,
                    startMs = positionMs.coerceAtLeast(0),
                    title = title.trim().take(200),
                )
                _state.update { current ->
                    val video = current.video ?: return@update current
                    val markers = (video.markers + marker).sortedBy { it.startMs }
                    current.copy(
                        video = video.copy(markers = markers, markerCount = markers.size),
                        markerBusy = false,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(markerBusy = false, actionError = errorText(error)) }
            }
        }
    }

    fun deleteMarker(markerId: Long) {
        if (_state.value.markerBusy) return
        _state.update { it.copy(markerBusy = true, actionError = null) }
        viewModelScope.launch {
            try {
                api.deleteMarker(markerId)
                _state.update { current ->
                    val video = current.video ?: return@update current
                    val markers = video.markers.filterNot { it.id == markerId }
                    current.copy(
                        video = video.copy(markers = markers, markerCount = markers.size),
                        markerBusy = false,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(markerBusy = false, actionError = errorText(error)) }
            }
        }
    }
}
