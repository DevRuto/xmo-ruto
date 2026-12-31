package dev.xmoruto.app.ui.deck

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.JobDto
import dev.xmoruto.app.data.SortField
import dev.xmoruto.app.data.SortOrder
import dev.xmoruto.app.data.StatsDto
import dev.xmoruto.app.data.VideoFilter
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class DeckUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val stats: StatsDto? = null,
    val continueVideos: List<VideoSummary> = emptyList(),
    val randomVideos: List<VideoSummary> = emptyList(),
    val recentVideos: List<VideoSummary> = emptyList(),
    val favoriteVideos: List<VideoSummary> = emptyList(),
    val activeJob: JobDto? = null,
    val error: String? = null,
    val shuffling: Boolean = false,
    val scanStarting: Boolean = false,
)

class DeckViewModel(private val api: XmoApi) : ViewModel() {
    private val _state = MutableStateFlow(DeckUiState())
    val state: StateFlow<DeckUiState> = _state.asStateFlow()

    private var refreshing = false
    private var pollJob: Job? = null

    init {
        refresh()
    }

    fun refresh() {
        if (refreshing) return
        refreshing = true
        viewModelScope.launch {
            _state.update { current ->
                current.copy(
                    loading = current.stats == null,
                    refreshing = current.stats != null,
                    error = null,
                )
            }
            try {
                coroutineScope {
                    val health = async { api.health() }
                    val stats = async { api.stats() }
                    val cont = async {
                        api.videos(
                            VideoFilter(
                                inProgress = true,
                                sort = SortField.LAST_PLAYED,
                                order = SortOrder.DESC,
                                limit = 18,
                            ),
                        )
                    }
                    val random = async { api.videos(VideoFilter(sort = SortField.RANDOM, limit = 18)) }
                    val recent = async {
                        api.videos(VideoFilter(sort = SortField.ADDED, order = SortOrder.DESC, limit = 18))
                    }
                    val favorites = async {
                        api.videos(VideoFilter(favorite = true, sort = SortField.ADDED, limit = 18))
                    }
                    val healthValue = health.await()
                    _state.update { current ->
                        current.copy(
                            loading = false,
                            refreshing = false,
                            stats = stats.await(),
                            continueVideos = cont.await().videos,
                            randomVideos = random.await().videos,
                            recentVideos = recent.await().videos,
                            favoriteVideos = favorites.await().videos,
                            activeJob = healthValue.activeJob,
                            error = null,
                        )
                    }
                    if (healthValue.activeJob != null) startPolling()
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = errorText(error),
                    )
                }
            } finally {
                refreshing = false
            }
        }
    }

    fun reshuffle() {
        if (_state.value.shuffling) return
        _state.update { it.copy(shuffling = true) }
        viewModelScope.launch {
            try {
                val result = api.videos(VideoFilter(sort = SortField.RANDOM, limit = 18))
                _state.update { it.copy(randomVideos = result.videos, shuffling = false, error = null) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(shuffling = false, error = errorText(error)) }
            }
        }
    }

    fun startScan() {
        if (_state.value.scanStarting) return
        _state.update { it.copy(scanStarting = true, error = null) }
        viewModelScope.launch {
            try {
                val job = api.scan()
                _state.update { it.copy(activeJob = job, scanStarting = false) }
                startPolling()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(scanStarting = false, error = errorText(error)) }
            }
        }
    }

    private fun startPolling() {
        if (pollJob?.isActive == true) return
        pollJob = viewModelScope.launch {
            while (isActive) {
                delay(1500)
                val active = try {
                    api.health().activeJob
                } catch (error: CancellationException) {
                    throw error
                } catch (_: Exception) {
                    null
                }
                _state.update { it.copy(activeJob = active) }
                if (active == null) break
            }
            if (isActive) refresh()
        }
    }
}
