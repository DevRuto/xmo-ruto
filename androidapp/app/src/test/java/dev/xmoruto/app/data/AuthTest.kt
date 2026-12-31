package dev.xmoruto.app.data

import org.junit.Assert.assertEquals
import org.junit.Test

class AuthTest {
    @Test
    fun passwordAuthUsesBasicHeader() {
        val auth = AuthConfig(AuthMode.PASSWORD, username = "admin", secret = "secret")
        assertEquals("Basic YWRtaW46c2VjcmV0", auth.headerValue())
        assertEquals("admin", auth.label())
    }

    @Test
    fun apiKeyAuthUsesBearerHeader() {
        val auth = AuthConfig(AuthMode.API_KEY, secret = "xmo_test_key")
        assertEquals("Bearer xmo_test_key", auth.headerValue())
        assertEquals("API key", auth.label())
    }
}
