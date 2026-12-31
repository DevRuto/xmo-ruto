package dev.xmoruto.app.ui.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.HealthDto
import dev.xmoruto.app.data.JobDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class SettingsUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val health: HealthDto? = null,
    val jobs: List<JobDto> = emptyList(),
    val error: String? = null,
    val starting: String? = null,
)

class SettingsViewModel(private val api: XmoApi) : ViewModel() {
    private val _state = MutableStateFlow(SettingsUiState())
    val state: StateFlow<SettingsUiState> = _state.asStateFlow()

    private var refreshing = false
    private var pollJob: Job? = null

    init {
        refresh()
    }

    fun refresh() {
        if (refreshing) return
        refreshing = true
        val hasHealth = _state.value.health != null
        _state.update {
            it.copy(
                loading = !hasHealth,
                refreshing = hasHealth,
                error = null,
            )
        }
        viewModelScope.launch {
            try {
                val health = api.health()
                val jobs = api.jobs(12)
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        health = health,
                        jobs = jobs,
                        error = null,
                    )
                }
                if (health.activeJob != null) startPolling()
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

    fun startScan() = startJob("scan") { api.scan() }

    fun startMaintenance(task: String) = startJob(task) { api.maintenance(task) }

    private fun startJob(key: String, block: suspend () -> JobDto) {
        if (_state.value.starting != null) return
        _state.update { it.copy(starting = key, error = null) }
        viewModelScope.launch {
            try {
                val job = block()
                _state.update { current ->
                    current.copy(
                        starting = null,
                        health = current.health?.copy(activeJob = job),
                        jobs = listOf(job) + current.jobs.filterNot { it.id == job.id },
                    )
                }
                startPolling()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(starting = null, error = errorText(error)) }
            }
        }
    }

    fun cancelActive() {
        val active = _state.value.health?.activeJob ?: return
        viewModelScope.launch {
            try {
                api.cancelJob(active.id)
                _state.update { current ->
                    current.copy(health = current.health?.copy(activeJob = null))
                }
                refresh()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _state.update { it.copy(error = errorText(error)) }
            }
        }
    }

    private fun startPolling() {
        if (pollJob?.isActive == true) return
        pollJob = viewModelScope.launch {
            while (isActive) {
                delay(1200)
                val health = try {
                    api.health()
                } catch (error: CancellationException) {
                    throw error
                } catch (_: Exception) {
                    null
                }
                val jobs = try {
                    api.jobs(12)
                } catch (error: CancellationException) {
                    throw error
                } catch (_: Exception) {
                    null
                }
                if (health != null) {
                    _state.update { current ->
                        current.copy(
                            health = health,
                            jobs = jobs ?: current.jobs,
                        )
                    }
                }
                if (health?.activeJob == null) break
            }
            if (isActive) {
                refreshing = false
                refresh()
            }
        }
    }
}
