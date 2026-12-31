package dev.xmoruto.app.ui.creators

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.CreatorDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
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
}
