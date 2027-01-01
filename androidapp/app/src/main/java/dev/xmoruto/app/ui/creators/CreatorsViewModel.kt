package dev.xmoruto.app.ui.creators

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.CreatorDto
import dev.xmoruto.app.data.VideoFilter
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.data.apiOrDefault
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CreatorsUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val creators: List<CreatorDto> = emptyList(),
    val error: String? = null,
)

class CreatorsViewModel(private val api: XmoApi) : ViewModel() {
    private val _state = MutableStateFlow(CreatorsUiState())
    val state: StateFlow<CreatorsUiState> = _state.asStateFlow()

    private var loading = false

    init {
        refresh()
    }

    fun refresh() {
        if (loading) return
        loading = true
        val hasItems = _state.value.creators.isNotEmpty()
        _state.update {
            it.copy(
                loading = !hasItems,
                refreshing = hasItems,
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                val creators = api.creators()
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        creators = creators,
                        error = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(loading = false, refreshing = false, error = errorText(error))
                }
            } finally {
                loading = false
            }
        }
    }

    fun rateCreator(creatorId: Long, rating: Int) {
        val previous = _state.value.creators.firstOrNull { it.id == creatorId } ?: return
        if (previous.rating == rating) return
        _state.update { current ->
            current.copy(
                creators = current.creators.map { if (it.id == creatorId) it.copy(rating = rating) else it },
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                val updated = api.rateCreator(creatorId, rating)
                _state.update { current ->
                    current.copy(
                        creators = current.creators.map { if (it.id == creatorId) updated else it },
                        error = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { current ->
                    current.copy(
                        creators = current.creators.map { if (it.id == creatorId) previous else it },
                        error = errorText(error),
                    )
                }
            }
        }
    }
}

data class CreatorDetailUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val creator: CreatorDto? = null,
    val videos: List<VideoSummary> = emptyList(),
    val total: Int = 0,
    val loadingMore: Boolean = false,
    val error: String? = null,
    val misakaConfigured: Boolean = false,
    val movingToMisaka: Boolean = false,
    val misakaNotice: String? = null,
    val deleting: Boolean = false,
    val deleteProgress: String? = null,
    val deleteError: String? = null,
)

class CreatorDetailViewModel(
    private val creatorId: Long,
    private val api: XmoApi,
) : ViewModel() {
    private val _state = MutableStateFlow(CreatorDetailUiState())
    val state: StateFlow<CreatorDetailUiState> = _state.asStateFlow()

    private var loading = false

    init {
        refresh()
    }

    fun refresh() {
        if (loading) return
        loading = true
        val hasCreator = _state.value.creator != null
        _state.update {
            it.copy(
                loading = !hasCreator,
                refreshing = hasCreator,
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                coroutineScope {
                    val creators = async { api.creators() }
                    val result = async {
                        api.videos(
                            VideoFilter(
                                creators = listOf(creatorId),
                                limit = 48,
                                offset = 0,
                            ),
                        )
                    }
                    val misaka = async { apiOrDefault(null) { api.misakaStatus() } }
                    val creator = creators.await().firstOrNull { it.id == creatorId }
                    val videos = result.await()
                    val misakaStatus = misaka.await()
                    _state.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            creator = creator,
                            videos = videos.videos,
                            total = videos.total,
                            error = null,
                            misakaConfigured = misakaStatus?.configured == true,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(loading = false, refreshing = false, error = errorText(error))
                }
            } finally {
                loading = false
            }
        }
    }

    fun loadMore() {
        val current = _state.value
        if (current.loading || current.loadingMore || current.videos.size >= current.total) return
        _state.update { it.copy(loadingMore = true) }
        viewModelScope.launch {
            try {
                val result = api.videos(
                    VideoFilter(
                        creators = listOf(creatorId),
                        limit = 48,
                        offset = current.videos.size,
                    ),
                )
                _state.update { latest ->
                    latest.copy(
                        videos = (latest.videos + result.videos).distinctBy { it.id },
                        total = result.total,
                        loadingMore = false,
                        error = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(loadingMore = false, error = errorText(error)) }
            }
        }
    }

    fun rateCreator(rating: Int) {
        val previous = _state.value.creator ?: return
        if (previous.rating == rating) return
        _state.update { it.copy(creator = previous.copy(rating = rating), error = null) }
        viewModelScope.launch {
            try {
                val updated = api.rateCreator(creatorId, rating)
                _state.update { current ->
                    current.copy(creator = updated, error = null)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { current ->
                    current.copy(creator = previous, error = errorText(error))
                }
            }
        }
    }

    fun clearDeleteError() {
        _state.update { it.copy(deleteError = null) }
    }

    fun deleteCreatorAndVideos(onDeleted: () -> Unit) {
        if (_state.value.deleting) return
        _state.update { it.copy(deleting = true, deleteProgress = "Queuing delete…", deleteError = null) }
        viewModelScope.launch {
            try {
                val job = api.deleteCreatorWithVideos(creatorId)
                if (waitForDeleteJob(job.id)) {
                    _state.update { it.copy(deleting = false, deleteProgress = null, deleteError = null) }
                    onDeleted()
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(deleting = false, deleteProgress = null, deleteError = errorText(error))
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
                    it.copy(deleting = false, deleteProgress = null, deleteError = errorText(error))
                }
                return false
            }
            when (job.status) {
                "done" -> return true
                "error", "cancelled" -> {
                    val message = job.error
                        ?: if (job.status == "cancelled") "Delete cancelled" else "Delete failed"
                    _state.update {
                        it.copy(deleting = false, deleteProgress = null, deleteError = message)
                    }
                    return false
                }
                else -> {
                    val pct = (job.progress.coerceIn(0.0, 1.0) * 100).toInt()
                    val label = job.message.ifBlank { "Deleting creator" }
                    _state.update {
                        it.copy(deleteProgress = "$label ($pct%)")
                    }
                }
            }
        }
        _state.update {
            it.copy(
                deleting = false,
                deleteProgress = null,
                deleteError = "Delete is still running on the server. Check Settings → Jobs.",
            )
        }
        return false
    }

    fun moveToMisaka() {
        if (_state.value.movingToMisaka) return
        _state.update {
            it.copy(movingToMisaka = true, error = null, misakaNotice = null)
        }
        viewModelScope.launch {
            try {
                val job = api.moveCreatorToMisaka(creatorId)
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
                _state.update { it.copy(movingToMisaka = false, error = errorText(error)) }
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
                    _state.update { it.copy(misakaNotice = "Moved to Misaka") }
                    refresh()
                    return
                }
                "error", "cancelled" -> {
                    _state.update {
                        it.copy(
                            error = job.error ?: if (job.status == "cancelled") "Move cancelled" else "Move to Misaka failed",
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
}
