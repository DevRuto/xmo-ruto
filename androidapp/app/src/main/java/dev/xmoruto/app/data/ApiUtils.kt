package dev.xmoruto.app.data

import kotlinx.coroutines.CancellationException

suspend fun <T> apiOrDefault(default: T, block: suspend () -> T): T = try {
    block()
} catch (error: CancellationException) {
    throw error
} catch (_: Exception) {
    default
}
