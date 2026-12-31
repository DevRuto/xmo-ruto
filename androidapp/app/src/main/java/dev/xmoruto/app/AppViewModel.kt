package dev.xmoruto.app

import android.app.Application
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.provider.Settings
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.AndroidReleaseDto
import dev.xmoruto.app.data.ApiException
import dev.xmoruto.app.data.AuthMode
import dev.xmoruto.app.data.HealthDto
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

data class AppUiState(
    val loaded: Boolean = false,
    val baseUrl: String? = null,
    val authLabel: String? = null,
    val blurPreviews: Boolean = false,
    val mutePlayback: Boolean = false,
)

data class UpdateUiState(
    val checking: Boolean = false,
    val available: AndroidReleaseDto? = null,
    val downloading: Boolean = false,
    val progress: Float = 0f,
    val apkPath: String? = null,
    val error: String? = null,
    val message: String? = null,
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
    val container = (application as XmoApplication).container

    val uiState: StateFlow<AppUiState> = container.settings.prefs
        .map { prefs ->
            AppUiState(
                loaded = prefs.loaded,
                baseUrl = prefs.baseUrl,
                authLabel = prefs.authLabel,
                blurPreviews = prefs.blurPreviews,
                mutePlayback = prefs.mutePlayback,
            )
        }
        .stateIn(viewModelScope, SharingStarted.Eagerly, AppUiState())

    private val _update = MutableStateFlow(UpdateUiState())
    val update: StateFlow<UpdateUiState> = _update.asStateFlow()

    init {
        viewModelScope.launch {
            installEvents.collect { (success, message) ->
                _update.update {
                    if (success) it.copy(message = message, error = null)
                    else it.copy(error = message)
                }
            }
        }
        viewModelScope.launch {
            container.settings.prefs
                .map { it.baseUrl }
                .distinctUntilChanged()
                .collect { baseUrl ->
                    if (baseUrl == null) {
                        _update.value = UpdateUiState()
                    } else {
                        checkForUpdates(manual = false)
                    }
                }
        }
    }

    suspend fun pair(
        rawUrl: String,
        mode: AuthMode,
        username: String,
        secret: String,
    ): Result<HealthDto> = try {
        Result.success(container.pair(rawUrl, mode, username, secret))
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        Result.failure(error)
    }

    fun clearServer() {
        viewModelScope.launch { container.settings.clearServer() }
    }

    fun setBlurPreviews(enabled: Boolean) {
        viewModelScope.launch { container.settings.setBlurPreviews(enabled) }
    }

    fun setMutePlayback(enabled: Boolean) {
        viewModelScope.launch { container.settings.setMutePlayback(enabled) }
    }

    fun checkForUpdates(manual: Boolean = true) {
        if (uiState.value.baseUrl == null) return
        if (_update.value.checking || _update.value.downloading) return
        _update.update {
            it.copy(
                checking = true,
                error = null,
                message = if (manual) null else it.message,
            )
        }
        viewModelScope.launch {
            try {
                val latest = container.api.latestAndroidRelease()
                val available = latest?.takeIf { release -> release.versionCode > BuildConfig.VERSION_CODE }
                _update.update { current ->
                    current.copy(
                        checking = false,
                        available = available,
                        error = null,
                        message = when {
                            !manual -> null
                            latest == null -> "No Android release has been published on the server yet."
                            available == null -> "You're up to date (v${BuildConfig.VERSION_NAME})."
                            else -> null
                        },
                    )
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _update.update {
                    it.copy(checking = false, error = errorText(error))
                }
            }
        }
    }

    fun downloadUpdate() {
        val context = getApplication<Application>()
        val release = _update.value.available ?: return
        if (_update.value.downloading) return
        val existingPath = _update.value.apkPath
        if (existingPath != null) {
            val existing = File(existingPath)
            if (existing.exists() && existing.length() > 0) {
                installApk(context, existing)
                return
            }
        }
        _update.update {
            it.copy(downloading = true, progress = 0f, error = null, message = null, apkPath = null)
        }
        viewModelScope.launch {
            try {
                val dir = File(context.cacheDir, "updates").apply { mkdirs() }
                val destination = File(dir, "xmo-ruto-${release.versionName}-${release.versionCode}.apk")
                if (destination.exists()) destination.delete()
                container.api.downloadRelease(release, destination) { progress ->
                    _update.update { current ->
                        if (current.downloading) current.copy(progress = progress) else current
                    }
                }
                if (destination.length() != release.sizeBytes) {
                    throw ApiException(
                        0,
                        "The downloaded update is incomplete (${destination.length()} of ${release.sizeBytes} bytes).",
                    )
                }
                _update.update {
                    it.copy(downloading = false, progress = 1f, apkPath = destination.absolutePath)
                }
                installApk(context, destination)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                _update.update {
                    it.copy(downloading = false, error = errorText(error))
                }
            }
        }
    }

    private fun installApk(context: Context, file: File) {
        if (!context.packageManager.canRequestPackageInstalls()) {
            _update.update {
                it.copy(message = "Allow xmo-ruto to install updates, then tap Download & install again.")
            }
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { context.startActivity(settingsIntent) }
            return
        }
        runCatching {
            val installer = context.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL,
            ).apply {
                setSize(file.length())
            }
            val sessionId = installer.createSession(params)
            try {
                installer.openSession(sessionId).use { session ->
                    session.openWrite("base.apk", 0, file.length()).use { output ->
                        file.inputStream().use { input ->
                            input.copyTo(output, DEFAULT_BUFFER_SIZE)
                        }
                        session.fsync(output)
                    }
                    val resultIntent = Intent(context, ApkInstallReceiver::class.java)
                    val pending = PendingIntent.getBroadcast(
                        context,
                        sessionId,
                        resultIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
                    )
                    session.commit(pending.intentSender)
                }
            } catch (error: Exception) {
                runCatching { installer.abandonSession(sessionId) }
                throw error
            }
            _update.update { it.copy(message = "Confirm the update in the installer.", error = null) }
        }.onFailure { error ->
            _update.update {
                it.copy(error = "Could not open the installer: ${error.message ?: "unknown error"}")
            }
        }
    }

    companion object {
        private val installEvents = MutableSharedFlow<Pair<Boolean, String>>(extraBufferCapacity = 8)

        fun reportInstallResult(success: Boolean, message: String) {
            installEvents.tryEmit(success to message)
        }
    }
}
