package dev.xmoruto.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.HealthDto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class AppUiState(
    val loaded: Boolean = false,
    val baseUrl: String? = null,
    val blurPreviews: Boolean = false,
    val mutePlayback: Boolean = false,
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
    val container = (application as XmoApplication).container

    val uiState: StateFlow<AppUiState> = container.settings.prefs
        .map { prefs ->
            AppUiState(
                loaded = prefs.loaded,
                baseUrl = prefs.baseUrl,
                blurPreviews = prefs.blurPreviews,
                mutePlayback = prefs.mutePlayback,
            )
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, AppUiState())

    suspend fun pair(rawUrl: String): Result<HealthDto> = try {
        Result.success(container.pair(rawUrl))
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        Result.failure(error)
    }

    fun clearServer() {
        viewModelScope.launch { container.settings.clearBaseUrl() }
    }

    fun setBlurPreviews(enabled: Boolean) {
        viewModelScope.launch { container.settings.setBlurPreviews(enabled) }
    }

    fun setMutePlayback(enabled: Boolean) {
        viewModelScope.launch { container.settings.setMutePlayback(enabled) }
    }
}
