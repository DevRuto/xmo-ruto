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
    val blurPreviews: Boolean = false,
    val mutePlayback: Boolean = false,
)

class SettingsStore(context: Context) {
    private val dataStore = context.applicationContext.dataStore

    @Volatile
    var cachedBaseUrl: String? = null
        private set

    val prefs: Flow<AppPrefs> = dataStore.data
        .catch { error ->
            if (error is IOException) emit(emptyPreferences()) else throw error
        }
        .map { values ->
            val baseUrl = values[Keys.BASE_URL]?.takeIf { it.isNotBlank() }
            cachedBaseUrl = baseUrl
            AppPrefs(
                loaded = true,
                baseUrl = baseUrl,
                blurPreviews = values[Keys.BLUR_PREVIEWS] ?: false,
                mutePlayback = values[Keys.MUTE_PLAYBACK] ?: false,
            )
        }

    suspend fun setBaseUrl(baseUrl: String) {
        cachedBaseUrl = baseUrl
        dataStore.edit { values -> values[Keys.BASE_URL] = baseUrl }
    }

    suspend fun clearBaseUrl() {
        cachedBaseUrl = null
        dataStore.edit { values -> values.remove(Keys.BASE_URL) }
    }

    suspend fun setBlurPreviews(enabled: Boolean) {
        dataStore.edit { values -> values[Keys.BLUR_PREVIEWS] = enabled }
    }

    suspend fun setMutePlayback(enabled: Boolean) {
        dataStore.edit { values -> values[Keys.MUTE_PLAYBACK] = enabled }
    }

    private object Keys {
        val BASE_URL = stringPreferencesKey("base_url")
        val BLUR_PREVIEWS = booleanPreferencesKey("blur_previews")
        val MUTE_PLAYBACK = booleanPreferencesKey("mute_playback")
    }
}
