package dev.xmoruto.app.ui.library

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.LibraryRootDto
import dev.xmoruto.app.data.LibraryRootFolderDto
import dev.xmoruto.app.data.SavedFilterDto
import dev.xmoruto.app.data.SortField
import dev.xmoruto.app.data.SortOrder
import dev.xmoruto.app.data.TagDto
import dev.xmoruto.app.data.VideoFilter
import dev.xmoruto.app.data.VideoPatch
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.WatchFilter
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.data.apiOrDefault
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
import kotlinx.coroutines.launch

data class LibraryUiState(
    val filter: VideoFilter = VideoFilter.Default,
    val videos: List<VideoSummary> = emptyList(),
    val total: Int = 0,
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val error: String? = null,
    val tags: List<TagDto> = emptyList(),
    val roots: List<LibraryRootDto> = emptyList(),
    val folders: List<LibraryRootFolderDto> = emptyList(),
    val savedFilters: List<SavedFilterDto> = emptyList(),
    val metadataLoaded: Boolean = false,
    val favoritePending: Set<Long> = emptySet(),
)

class LibraryViewModel(
    private val api: XmoApi,
    initialRootId: Long? = null,
    initialCreatorId: Long? = null,
) : ViewModel() {
    private val initialFilter = VideoFilter(
        rootId = initialRootId,
        creators = listOfNotNull(initialCreatorId),
    )

    private val _state = MutableStateFlow(LibraryUiState(filter = initialFilter))
    val state: StateFlow<LibraryUiState> = _state.asStateFlow()

    private var loadJob: Job? = null
    private var searchJob: Job? = null
    private var loadSequence = 0L

    init {
        reload(initialFilter)
        loadMetadata()
    }

    fun refresh() {
        if (_state.value.loading) return
        reload(_state.value.filter)
        loadMetadata()
    }

    fun setQuery(query: String) {
        val next = _state.value.filter.copy(q = query.trim().takeIf { it.isNotEmpty() }, offset = 0)
        _state.update { it.copy(filter = next) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(350)
            reload(next)
        }
    }

    fun updateFilter(transform: (VideoFilter) -> VideoFilter) {
        searchJob?.cancel()
        val next = transform(_state.value.filter).copy(offset = 0)
        reload(next)
    }

    fun applySavedFilter(saved: SavedFilterDto) {
        searchJob?.cancel()
        val next = VideoFilter.fromSavedFilter(saved.filterJson).copy(limit = 48, offset = 0)
        reload(next)
    }

    fun clearFilters() {
        searchJob?.cancel()
        reload(VideoFilter.Default)
    }

    fun setSort(sort: SortField) = updateFilter { it.copy(sort = sort) }
    fun shuffle() {
        val current = _state.value.filter
        if (current.sort == SortField.RANDOM) {
            reload(current)
        } else {
            updateFilter { it.copy(sort = SortField.RANDOM) }
        }
    }
    fun setOrder(order: SortOrder) = updateFilter { it.copy(order = order) }
    fun setRoot(rootId: Long?) = updateFilter {
        it.copy(rootId = rootId, folder = if (rootId == it.rootId) it.folder else null)
    }
    fun setFolder(rootId: Long?, folder: String?) =
        updateFilter { it.copy(rootId = rootId, folder = folder) }
    fun setWatch(watch: WatchFilter) = updateFilter { it.withWatch(watch) }
    fun setFavoriteOnly(enabled: Boolean) = updateFilter { it.copy(favorite = if (enabled) true else null) }
    fun setMinRating(rating: Double?) = updateFilter { it.copy(ratingMin = rating) }

    fun toggleTag(tagId: Long) = updateFilter { current ->
        val tags = if (tagId in current.tagsAny) current.tagsAny - tagId else current.tagsAny + tagId
        current.copy(tagsAny = tags)
    }

    fun loadMore() {
        if (searchJob?.isActive == true) return
        val current = _state.value
        if (current.loading || current.loadingMore || current.videos.size >= current.total) return
        val requestFilter = current.filter.copy(offset = current.videos.size, limit = 48)
        _state.update { it.copy(loadingMore = true) }
        loadJob = viewModelScope.launch {
            try {
                val result = api.videos(requestFilter)
                _state.update { latest ->
                    if (latest.filter != current.filter) {
                        latest.copy(loadingMore = false)
                    } else {
                        latest.copy(
                            videos = (latest.videos + result.videos).distinctBy { it.id },
                            total = result.total,
                            loadingMore = false,
                            error = null,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(loadingMore = false, error = errorText(error)) }
            }
        }
    }

    fun toggleFavorite(video: VideoSummary) {
        if (video.id in _state.value.favoritePending) return
        _state.update { it.copy(favoritePending = it.favoritePending + video.id, error = null) }
        viewModelScope.launch {
            try {
                val updated = api.updateVideo(video.id, VideoPatch(favorite = !video.favorite))
                _state.update { current ->
                    current.copy(
                        videos = current.videos.map { item ->
                            if (item.id == updated.id) item.copy(favorite = updated.favorite) else item
                        },
                        favoritePending = current.favoritePending - video.id,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(favoritePending = it.favoritePending - video.id, error = errorText(error))
                }
            }
        }
    }

    fun dismissError() {
        _state.update { it.copy(error = null) }
    }

    private fun reload(filter: VideoFilter) {
        loadJob?.cancel()
        val sequence = ++loadSequence
        val requestFilter = filter.copy(offset = 0, limit = 48)
        _state.update {
            it.copy(
                filter = requestFilter,
                loading = true,
                loadingMore = false,
                error = null,
            )
        }
        loadJob = viewModelScope.launch {
            try {
                val result = api.videos(requestFilter)
                if (sequence != loadSequence) return@launch
                _state.update {
                    it.copy(
                        videos = result.videos,
                        total = result.total,
                        loading = false,
                        error = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (sequence != loadSequence) return@launch
                _state.update { it.copy(loading = false, error = errorText(error)) }
            }
        }
    }

    private fun loadMetadata() {
        viewModelScope.launch {
            try {
                coroutineScope {
                    val tags = async { apiOrDefault(emptyList<TagDto>()) { api.tags() } }
                    val roots = async { apiOrDefault(emptyList<LibraryRootDto>()) { api.roots() } }
                    val folders = async { apiOrDefault(emptyList<LibraryRootFolderDto>()) { api.folders() } }
                    val saved = async { apiOrDefault(emptyList<SavedFilterDto>()) { api.savedFilters() } }
                    _state.update {
                        it.copy(
                            tags = tags.await(),
                            roots = roots.await(),
                            folders = folders.await(),
                            savedFilters = saved.await(),
                            metadataLoaded = true,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                _state.update { it.copy(metadataLoaded = true) }
            }
        }
    }
}
