package dev.xmoruto.app.data

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

class AppContainer(context: Context) {
    val settings = SettingsStore(context)

    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val authInterceptor = Interceptor { chain ->
        val request = chain.request()
        val auth = settings.cachedAuth
        if (auth != null && request.header("Authorization") == null) {
            chain.proceed(request.newBuilder().header("Authorization", auth.headerValue()).build())
        } else {
            chain.proceed(request)
        }
    }

    val imageClient: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val apiClient: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    val mediaClient: OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(authInterceptor)
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    val api = XmoApi(apiClient) { settings.cachedBaseUrl }

    suspend fun pair(rawUrl: String, mode: AuthMode, username: String, secret: String): HealthDto {
        val normalized = normalizeBaseUrl(rawUrl)
            ?: throw ApiException(0, "Enter a server address like http://192.168.1.20:8420")
        val cleanUser = username.trim()
        if (mode == AuthMode.PASSWORD && cleanUser.isBlank()) {
            throw ApiException(0, "Enter the username for this server.")
        }
        if (secret.isBlank()) {
            throw ApiException(
                0,
                if (mode == AuthMode.PASSWORD) "Enter your password." else "Enter an API key.",
            )
        }
        val config = AuthConfig(mode = mode, username = cleanUser, secret = secret)
        val probeClient = OkHttpClient.Builder()
            .addInterceptor { chain ->
                chain.proceed(
                    chain.request().newBuilder().header("Authorization", config.headerValue()).build(),
                )
            }
            .connectTimeout(6, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
        val probeApi = XmoApi(probeClient) { normalized }
        val status = probeApi.authStatus()
        if (status.setupRequired) {
            throw ApiException(
                0,
                "This server has no owner account yet. Open the web UI and create one first.",
            )
        }
        if (!status.authenticated) {
            throw ApiException(
                401,
                if (mode == AuthMode.PASSWORD) {
                    "Wrong username or password."
                } else {
                    "That API key was rejected. Create one in the web UI under Settings → API keys."
                },
            )
        }
        val health = probeApi.health()
        if (!health.ok) {
            throw ApiException(0, "The server answered but is not ready. Check the webapp logs.")
        }
        settings.setPairing(normalized, config)
        return health
    }
}
