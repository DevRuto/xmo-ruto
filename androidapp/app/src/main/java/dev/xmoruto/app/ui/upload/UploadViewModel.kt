package dev.xmoruto.app.ui.upload

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.xmoruto.app.data.UploadResultDto
import dev.xmoruto.app.data.XmoApi
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MediaType.Companion.toMediaTypeOrNull

enum class UploadStatus { QUEUED, UPLOADING, DONE, FAILED }

data class UploadItemUi(
    val id: Long,
    val uri: Uri,
    val name: String,
    val sizeBytes: Long?,
    val status: UploadStatus = UploadStatus.QUEUED,
    val progress: Float = 0f,
    val result: UploadResultDto? = null,
    val error: String? = null,
)

data class UploadUiState(
    val items: List<UploadItemUi> = emptyList(),
    val uploading: Boolean = false,
)

class UploadViewModel(
    private val api: XmoApi,
    private val context: Context,
) : ViewModel() {
    private val _state = MutableStateFlow(UploadUiState())
    val state: StateFlow<UploadUiState> = _state.asStateFlow()

    private var nextId = 0L

    fun add(uris: List<Uri>) {
        if (uris.isEmpty()) return
        val additions = uris.map { uri ->
            val (name, size) = queryMeta(uri)
            nextId += 1
            UploadItemUi(id = nextId, uri = uri, name = name, sizeBytes = size)
        }
        _state.update { current -> current.copy(items = current.items + additions) }
        processQueue()
    }

    fun clearFinished() {
        if (_state.value.uploading) return
        _state.update { current ->
            current.copy(
                items = current.items.filter {
                    it.status == UploadStatus.QUEUED || it.status == UploadStatus.UPLOADING
                },
            )
        }
    }

    private fun processQueue() {
        if (_state.value.uploading) return
        val first = _state.value.items.firstOrNull { it.status == UploadStatus.QUEUED } ?: return
        _state.update { it.copy(uploading = true) }
        viewModelScope.launch {
            try {
                var candidate: UploadItemUi? = first
                while (candidate != null) {
                    uploadItem(candidate)
                    candidate = _state.value.items.firstOrNull { it.status == UploadStatus.QUEUED }
                }
            } finally {
                _state.update { it.copy(uploading = false) }
            }
        }
    }

    private suspend fun uploadItem(item: UploadItemUi) {
        updateItem(item.id) { it.copy(status = UploadStatus.UPLOADING, progress = 0f, error = null) }
        val contentType = context.contentResolver.getType(item.uri)?.toMediaTypeOrNull()
            ?: "application/octet-stream".toMediaType()
        val body = ContentUriRequestBody(context, item.uri, contentType, item.sizeBytes ?: -1L)
        try {
            val result = api.uploadVideo(item.name, body) { fraction ->
                val clamped = fraction.coerceIn(0f, 1f)
                updateItem(item.id) { current ->
                    if (current.status == UploadStatus.UPLOADING && clamped >= current.progress) {
                        current.copy(progress = clamped)
                    } else {
                        current
                    }
                }
            }
            updateItem(item.id) { it.copy(status = UploadStatus.DONE, progress = 1f, result = result) }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            updateItem(item.id) { it.copy(status = UploadStatus.FAILED, error = errorText(error)) }
        }
    }

    private fun updateItem(id: Long, transform: (UploadItemUi) -> UploadItemUi) {
        _state.update { current ->
            current.copy(items = current.items.map { if (it.id == id) transform(it) else it })
        }
    }

    private fun queryMeta(uri: Uri): Pair<String, Long?> {
        var name = uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() } ?: "video"
        var size: Long? = null
        runCatching {
            context.contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nameIndex >= 0) {
                        cursor.getString(nameIndex)?.takeIf { it.isNotBlank() }?.let { name = it }
                    }
                    val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                        size = cursor.getLong(sizeIndex)
                    }
                }
            }
        }
        return name to size
    }
}
