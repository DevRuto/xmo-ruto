package dev.xmoruto.app.ui.trash

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.TrashItemDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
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
    val deleteProgress: String? = null,
    val emptying: Boolean = false,
    val emptyProgress: String? = null,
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
        if (_state.value.busyId != null || _state.value.emptying) return
        _state.update {
            it.copy(
                busyId = id,
                busyAction = "delete",
                deleteProgress = "Queuing delete…",
                actionError = null,
            )
        }
        viewModelScope.launch {
            try {
                val job = api.deleteTrashVideo(id)
                val ok = awaitDeleteJob(job.id, "Deleting video") { label ->
                    _state.update { it.copy(deleteProgress = label) }
                }
                if (ok) {
                    _state.update { current ->
                        current.copy(
                            items = current.items.filterNot { it.id == id },
                            busyId = null,
                            busyAction = null,
                            deleteProgress = null,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                failDelete(errorText(error))
            }
        }
    }

    fun emptyTrash() {
        val current = _state.value
        if (current.busyId != null || current.emptying || current.items.isEmpty()) return
        _state.update {
            it.copy(
                emptying = true,
                emptyProgress = "Queuing delete…",
                actionError = null,
            )
        }
        viewModelScope.launch {
            try {
                val job = api.emptyTrash()
                val ok = awaitDeleteJob(job.id, "Deleting videos") { label ->
                    _state.update { it.copy(emptyProgress = label) }
                }
                if (ok) {
                    _state.update { state ->
                        state.copy(
                            items = emptyList(),
                            emptying = false,
                            emptyProgress = null,
                        )
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                failDelete(errorText(error))
            }
        }
    }

    private suspend fun awaitDeleteJob(
        jobId: Long,
        fallbackLabel: String,
        onProgress: (String) -> Unit,
    ): Boolean {
        repeat(600) {
            delay(1500)
            val job = try {
                api.job(jobId)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                failDelete(errorText(error))
                return false
            }
            when (job.status) {
                "done" -> return true
                "error", "cancelled" -> {
                    failDelete(
                        job.error
                            ?: if (job.status == "cancelled") "Delete cancelled" else "Delete failed",
                    )
                    return false
                }
                else -> {
                    val pct = (job.progress.coerceIn(0.0, 1.0) * 100).toInt()
                    val label = job.message.ifBlank { fallbackLabel }
                    onProgress("$label ($pct%)")
                }
            }
        }
        failDelete("Delete is still running on the server. Check Settings → Jobs.")
        return false
    }

    private fun failDelete(message: String) {
        _state.update {
            it.copy(
                busyId = null,
                busyAction = null,
                deleteProgress = null,
                emptying = false,
                emptyProgress = null,
                actionError = message,
            )
        }
    }

    private fun runAction(id: Long, action: String, block: suspend () -> Unit) {
        if (_state.value.busyId != null || _state.value.emptying) return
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
