package dev.xmoruto.app.ui.shows

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.ShowDetailDto
import dev.xmoruto.app.data.ShowDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ShowsUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val shows: List<ShowDto> = emptyList(),
    val error: String? = null,
)

class ShowsViewModel(private val api: XmoApi) : ViewModel() {
    private val _state = MutableStateFlow(ShowsUiState())
    val state: StateFlow<ShowsUiState> = _state.asStateFlow()

    private var loading = false

    init {
        refresh()
    }

    fun refresh() {
        if (loading) return
        loading = true
        val hasItems = _state.value.shows.isNotEmpty()
        _state.update {
            it.copy(
                loading = !hasItems,
                refreshing = hasItems,
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                val shows = api.shows()
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        shows = shows,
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
}

data class ShowDetailUiState(
    val loading: Boolean = true,
    val show: ShowDetailDto? = null,
    val error: String? = null,
)

class ShowDetailViewModel(
    private val showId: String,
    private val api: XmoApi,
) : ViewModel() {
    private val _state = MutableStateFlow(ShowDetailUiState())
    val state: StateFlow<ShowDetailUiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        _state.update { it.copy(loading = it.show == null, error = null) }
        viewModelScope.launch {
            try {
                val show = api.show(showId)
                _state.update { it.copy(loading = false, show = show, error = null) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(loading = false, error = errorText(error)) }
            }
        }
    }
}
