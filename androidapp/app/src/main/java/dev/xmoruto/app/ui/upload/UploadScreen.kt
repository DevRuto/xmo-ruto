package dev.xmoruto.app.ui.upload

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ProgressBar
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Mint
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatBytes
import kotlin.math.roundToInt

@Composable
fun UploadScreen(
    state: UploadUiState,
    onBack: () -> Unit,
    onAdd: (List<Uri>) -> Unit,
    onClearFinished: () -> Unit,
) {
    val launcher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        if (uris.isNotEmpty()) onAdd(uris)
    }
    val finished = state.items.count {
        it.status == UploadStatus.DONE || it.status == UploadStatus.FAILED
    }
    val remaining = state.items.count {
        it.status == UploadStatus.QUEUED || it.status == UploadStatus.UPLOADING
    }

    Column(modifier = Modifier.fillMaxSize().background(Surface0)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 20.dp, top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "Back",
                    tint = TextPrimary,
                )
            }
            Kicker("XMO-RUTO / UPLOAD")
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 34.dp),
        ) {
            item(key = "header") {
                ScreenHeader(
                    kicker = "Library",
                    title = "Upload videos",
                    subtitle = "Send videos from this device to the server's Uploads library folder.",
                    modifier = Modifier.padding(top = 6.dp),
                )
            }

            item(key = "actions") {
                XmoCard(
                    modifier = Modifier.fillMaxWidth().padding(top = 16.dp),
                    contentPadding = PaddingValues(16.dp),
                ) {
                    Text(
                        text = "Pick one or more videos from this device. Uploads are stored in the managed Uploads folder on the server; depending on the server's review setting they either wait in Review or join the library automatically.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                    Spacer(Modifier.height(14.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        PrimaryButton(
                            text = "Choose videos",
                            onClick = {
                                launcher.launch(arrayOf("video/*", "application/octet-stream"))
                            },
                            icon = Icons.Rounded.CloudUpload,
                        )
                        if (finished > 0) {
                            SecondaryButton(
                                text = "Clear finished",
                                onClick = onClearFinished,
                                enabled = !state.uploading,
                            )
                        }
                    }
                    if (state.items.isNotEmpty()) {
                        Spacer(Modifier.height(10.dp))
                        MonoLabel(
                            text = when {
                                state.uploading -> "$remaining remaining · ${state.items.size} total"
                                else -> "${state.items.size} file${if (state.items.size == 1) "" else "s"}"
                            },
                            color = TextFaint,
                        )
                    }
                }
            }

            if (state.items.isEmpty()) {
                item(key = "empty") {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Surface2,
                        border = BorderStroke(1.dp, Line),
                        modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(
                                Icons.Rounded.Movie,
                                contentDescription = null,
                                tint = TextFaint,
                                modifier = Modifier.size(24.dp),
                            )
                            Text(
                                text = "No uploads yet. Choose videos to start sending them to the server.",
                                style = MaterialTheme.typography.bodySmall,
                                color = TextMuted,
                            )
                        }
                    }
                }
            } else {
                items(state.items, key = { it.id }) { item ->
                    UploadRow(item = item, modifier = Modifier.padding(top = 10.dp))
                }
            }
        }
    }
}

@Composable
private fun UploadRow(item: UploadItemUi, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = Surface2.copy(alpha = 0.7f),
        border = BorderStroke(1.dp, Line),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 11.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = item.name,
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                MonoLabel(text = formatBytes(item.sizeBytes), color = TextFaint)
            }
            Spacer(Modifier.height(6.dp))
            when (item.status) {
                UploadStatus.QUEUED -> MonoLabel(text = "Queued", color = TextFaint)
                UploadStatus.UPLOADING -> {
                    ProgressBar(progress = item.progress)
                    Spacer(Modifier.height(4.dp))
                    MonoLabel(
                        text = "Uploading ${(item.progress * 100).roundToInt()}%",
                        color = AmberSoft,
                    )
                }
                UploadStatus.DONE -> {
                    val result = item.result
                    val color = when (result?.outcome) {
                        "pending" -> AmberSoft
                        "added", "relinked" -> Mint
                        else -> TextMuted
                    }
                    MonoLabel(text = uploadOutcomeLabel(result?.outcome), color = color)
                    if (result != null && result.fileName.isNotBlank() && result.fileName != item.name) {
                        Spacer(Modifier.height(3.dp))
                        Text(
                            text = "Saved as ${result.fileName}",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextFaint,
                        )
                    }
                }
                UploadStatus.FAILED -> Text(
                    text = item.error ?: "Upload failed",
                    style = MaterialTheme.typography.bodySmall,
                    color = Danger,
                )
            }
        }
    }
}

private fun uploadOutcomeLabel(outcome: String?): String = when (outcome) {
    "pending" -> "Waiting in Review"
    "added" -> "Added to library"
    "relinked" -> "Restored existing video"
    "duplicate" -> "Duplicate — linked to existing video"
    else -> "Uploaded"
}
