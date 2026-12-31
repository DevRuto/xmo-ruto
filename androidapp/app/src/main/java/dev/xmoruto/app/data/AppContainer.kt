package dev.xmoruto.app.data

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class AppContainer(context: Context) {
    val settings = SettingsStore(context)

    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val imageClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val apiClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build()

    val api = XmoApi(apiClient) { settings.cachedBaseUrl }

    suspend fun pair(rawUrl: String): HealthDto {
        val normalized = normalizeBaseUrl(rawUrl)
            ?: throw ApiException(0, "Enter a server address like http://192.168.1.20:8420")
        val health = XmoApi(apiClient) { normalized }.health()
        if (!health.ok) {
            throw ApiException(0, "The server answered but is not ready. Check the webapp logs.")
        }
        settings.setBaseUrl(normalized)
        return health
    }
}
