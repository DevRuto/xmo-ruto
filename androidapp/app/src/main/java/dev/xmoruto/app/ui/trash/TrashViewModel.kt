package dev.xmoruto.app.ui.trash

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.TrashItemDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class TrashUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val items: List<TrashItemDto> = emptyList(),
    val error: String? = null,
    val busyId: Long? = null,
    val busyAction: String? = null,
    val actionError: String? = null,
)

class TrashViewModel(private val api: XmoApi) : ViewModel() {
    private val _state = MutableStateFlow(TrashUiState())
    val state: StateFlow<TrashUiState> = _state.asStateFlow()

    private var loading = false

    init {
        refresh()
    }

    fun refresh() {
        if (loading) return
        loading = true
        val hasItems = _state.value.items.isNotEmpty()
        _state.update {
            it.copy(
                loading = !hasItems,
                refreshing = hasItems,
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                val items = api.trash()
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        items = items,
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

    fun restore(id: Long) {
        runAction(id, "restore") { api.restoreTrashVideo(id) }
    }

    fun deleteForever(id: Long) {
        runAction(id, "delete") { api.deleteTrashVideo(id) }
    }

    private fun runAction(id: Long, action: String, block: suspend () -> Unit) {
        if (_state.value.busyId != null) return
        _state.update { it.copy(busyId = id, busyAction = action, actionError = null) }
        viewModelScope.launch {
            try {
                block()
                _state.update { current ->
                    current.copy(
                        items = current.items.filterNot { it.id == id },
                        busyId = null,
                        busyAction = null,
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update {
                    it.copy(busyId = null, busyAction = null, actionError = errorText(error))
                }
            }
        }
    }
}
