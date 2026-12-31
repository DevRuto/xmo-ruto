package dev.xmoruto.app.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import java.io.IOException

private val Context.dataStore by preferencesDataStore(name = "xmo_settings")

data class AppPrefs(
    val loaded: Boolean = false,
    val baseUrl: String? = null,
    val authLabel: String? = null,
    val blurPreviews: Boolean = false,
    val mutePlayback: Boolean = false,
)

class SettingsStore(context: Context) {
    private val dataStore = context.applicationContext.dataStore

    @Volatile
    var cachedBaseUrl: String? = null
        private set

    @Volatile
    var cachedAuth: AuthConfig? = null
        private set

    val prefs: Flow<AppPrefs> = dataStore.data
        .catch { error ->
            if (error is IOException) emit(emptyPreferences()) else throw error
        }
        .map { values ->
            val baseUrl = values[Keys.BASE_URL]?.takeIf { it.isNotBlank() }
            val auth = readAuth(values)
            val paired = baseUrl != null && auth != null
            cachedBaseUrl = if (paired) baseUrl else null
            cachedAuth = if (paired) auth else null
            AppPrefs(
                loaded = true,
                baseUrl = if (paired) baseUrl else null,
                authLabel = if (paired) auth?.label() else null,
                blurPreviews = values[Keys.BLUR_PREVIEWS] ?: false,
                mutePlayback = values[Keys.MUTE_PLAYBACK] ?: false,
            )
        }

    suspend fun setPairing(baseUrl: String, auth: AuthConfig) {
        cachedBaseUrl = baseUrl
        cachedAuth = auth
        dataStore.edit { values ->
            values[Keys.BASE_URL] = baseUrl
            values[Keys.AUTH_MODE] = auth.mode.name
            values[Keys.AUTH_USERNAME] = auth.username
            values[Keys.AUTH_SECRET] = auth.secret
        }
    }

    suspend fun clearServer() {
        cachedBaseUrl = null
        cachedAuth = null
        dataStore.edit { values ->
            values.remove(Keys.BASE_URL)
            values.remove(Keys.AUTH_MODE)
            values.remove(Keys.AUTH_USERNAME)
            values.remove(Keys.AUTH_SECRET)
        }
    }

    suspend fun setBlurPreviews(enabled: Boolean) {
        dataStore.edit { values -> values[Keys.BLUR_PREVIEWS] = enabled }
    }

    suspend fun setMutePlayback(enabled: Boolean) {
        dataStore.edit { values -> values[Keys.MUTE_PLAYBACK] = enabled }
    }

    private fun readAuth(values: androidx.datastore.preferences.core.Preferences): AuthConfig? {
        val mode = values[Keys.AUTH_MODE]?.let { raw ->
            runCatching { AuthMode.valueOf(raw) }.getOrNull()
        } ?: return null
        val secret = values[Keys.AUTH_SECRET]?.takeIf { it.isNotEmpty() } ?: return null
        val username = values[Keys.AUTH_USERNAME].orEmpty().trim()
        if (mode == AuthMode.PASSWORD && username.isBlank()) return null
        return AuthConfig(mode = mode, username = username, secret = secret)
    }

    private object Keys {
        val BASE_URL = stringPreferencesKey("base_url")
        val AUTH_MODE = stringPreferencesKey("auth_mode")
        val AUTH_USERNAME = stringPreferencesKey("auth_username")
        val AUTH_SECRET = stringPreferencesKey("auth_secret")
        val BLUR_PREVIEWS = booleanPreferencesKey("blur_previews")
        val MUTE_PLAYBACK = booleanPreferencesKey("mute_playback")
    }
}
