package dev.xmoruto.app.data

import java.util.Base64

enum class AuthMode {
    PASSWORD,
    API_KEY,
}

data class AuthConfig(
    val mode: AuthMode,
    val username: String = "",
    val secret: String = "",
) {
    fun headerValue(): String = when (mode) {
        AuthMode.PASSWORD ->
            "Basic " + Base64.getEncoder().encodeToString("$username:$secret".toByteArray(Charsets.UTF_8))
        AuthMode.API_KEY -> "Bearer $secret"
    }

    fun label(): String = when (mode) {
        AuthMode.PASSWORD -> username
        AuthMode.API_KEY -> "API key"
    }
}
