package dev.xmoruto.app.ui.collections

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.CollectionDetail
import dev.xmoruto.app.data.CollectionDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CollectionsUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val collections: List<CollectionDto> = emptyList(),
    val error: String? = null,
    val creating: Boolean = false,
)

class CollectionsViewModel(private val api: XmoApi) : ViewModel() {
    private val _state = MutableStateFlow(CollectionsUiState())
    val state: StateFlow<CollectionsUiState> = _state.asStateFlow()

    private var loading = false

    init {
        refresh()
    }

    fun refresh() {
        if (loading) return
        loading = true
        val hasItems = _state.value.collections.isNotEmpty()
        _state.update {
            it.copy(
                loading = !hasItems,
                refreshing = hasItems,
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                val collections = api.collections().sortedBy { it.name.lowercase() }
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        collections = collections,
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

    fun create(name: String, description: String) {
        if (_state.value.creating) return
        _state.update { it.copy(creating = true, error = null) }
        viewModelScope.launch {
            try {
                val created = api.createCollection(name.trim(), description.trim())
                _state.update {
                    it.copy(
                        creating = false,
                        collections = (it.collections + created).sortedBy { collection ->
                            collection.name.lowercase()
                        },
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(creating = false, error = errorText(error)) }
            }
        }
    }
}

data class CollectionDetailUiState(
    val loading: Boolean = true,
    val collection: CollectionDetail? = null,
    val error: String? = null,
    val deleting: Boolean = false,
)

class CollectionDetailViewModel(
    private val collectionId: Long,
    private val api: XmoApi,
) : ViewModel() {
    private val _state = MutableStateFlow(CollectionDetailUiState())
    val state: StateFlow<CollectionDetailUiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        _state.update { it.copy(loading = it.collection == null, error = null) }
        viewModelScope.launch {
            try {
                val collection = api.collection(collectionId)
                _state.update { it.copy(loading = false, collection = collection, error = null) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(loading = false, error = errorText(error)) }
            }
        }
    }

    fun delete(onDeleted: () -> Unit) {
        if (_state.value.deleting) return
        _state.update { it.copy(deleting = true, error = null) }
        viewModelScope.launch {
            try {
                api.deleteCollection(collectionId)
                _state.update { it.copy(deleting = false) }
                onDeleted()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(deleting = false, error = errorText(error)) }
            }
        }
    }
}
