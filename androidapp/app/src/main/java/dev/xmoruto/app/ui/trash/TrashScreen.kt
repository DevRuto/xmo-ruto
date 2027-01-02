package dev.xmoruto.app.ui.trash

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import coil3.compose.AsyncImage
import dev.xmoruto.app.data.TrashItemDto
import dev.xmoruto.app.data.thumbnailUrl
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatBytes
import dev.xmoruto.app.util.formatDuration
import dev.xmoruto.app.util.formatRelative

@Composable
fun TrashScreen(
    state: TrashUiState,
    baseUrl: String,
    onBack: () -> Unit,
    onRefresh: () -> Unit,
    onRestore: (Long) -> Unit,
    onDeleteForever: (Long) -> Unit,
    onEmptyTrash: () -> Unit,
) {
    var pendingDelete by remember { mutableStateOf<TrashItemDto?>(null) }
    var confirmEmpty by remember { mutableStateOf(false) }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { onRefresh() }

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
            Kicker("XMO-RUTO / TRASH")
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 34.dp),
        ) {
            item(key = "header") {
                ScreenHeader(
                    kicker = "Manage",
                    title = "Trash",
                    subtitle = "Videos moved out of the library. Restore them or delete them forever.",
                    modifier = Modifier.padding(top = 6.dp),
                    actions = {
                        TextButton(
                            onClick = { confirmEmpty = true },
                            enabled = state.items.isNotEmpty() && !state.emptying && state.busyId == null,
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                        ) {
                            Icon(
                                Icons.Rounded.DeleteOutline,
                                contentDescription = null,
                                tint = Danger,
                                modifier = Modifier.size(17.dp),
                            )
                            Spacer(Modifier.width(5.dp))
                            Text(
                                text = if (state.emptying) "Emptying…" else "Empty trash",
                                color = Danger,
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                    },
                )
            }

            if (state.error != null) {
                item(key = "error") {
                    ErrorBanner(
                        message = state.error,
                        onRetry = onRefresh,
                        modifier = Modifier.padding(top = 14.dp),
                    )
                }
            }

            if (state.actionError != null) {
                item(key = "actionError") {
                    ErrorBanner(
                        message = state.actionError,
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
            }

            if (state.loading && state.items.isEmpty()) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().height(240.dp)) { LoadingPane() }
                }
            } else if (state.items.isEmpty()) {
                item(key = "empty") {
                    EmptyState(
                        icon = Icons.Rounded.DeleteOutline,
                        title = "Trash is empty",
                        description = "When you delete a video, it is flagged for deletion on the server and shows up here for review.",
                        actionLabel = "Back",
                        onAction = onBack,
                    )
                }
            } else {
                item(key = "summary") {
                    Spacer(Modifier.height(12.dp))
                    MonoLabel(
                        text = "${state.items.size} video${if (state.items.size == 1) "" else "s"} · ${formatBytes(state.items.sumOf { it.sizeBytes })}",
                        color = TextFaint,
                    )
                    if (state.emptyProgress != null) {
                        Spacer(Modifier.height(6.dp))
                        MonoLabel(text = state.emptyProgress, color = AmberSoft)
                    }
                    Spacer(Modifier.height(10.dp))
                }
                items(state.items, key = { it.id }) { item ->
                    TrashCard(
                        item = item,
                        baseUrl = baseUrl,
                        busyAction = if (state.busyId == item.id) state.busyAction else null,
                        progress = if (state.busyId == item.id) state.deleteProgress else null,
                        anyBusy = state.busyId != null || state.emptying,
                        onRestore = { onRestore(item.id) },
                        onDelete = { pendingDelete = item },
                        modifier = Modifier.padding(bottom = 12.dp),
                    )
                }
            }
        }
    }

    val deleting = pendingDelete
    if (deleting != null) {
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            containerColor = Surface1,
            shape = RoundedCornerShape(18.dp),
            title = {
                Text("Delete forever", style = MaterialTheme.typography.headlineSmall, color = Ink)
            },
            text = {
                Text(
                    text = "Permanently delete “${deleting.title}”? The source file and its database record will be removed. This cannot be undone.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
            },
            confirmButton = {
                PrimaryButton(
                    text = "Delete forever",
                    onClick = {
                        pendingDelete = null
                        onDeleteForever(deleting.id)
                    },
                    icon = Icons.Rounded.DeleteForever,
                )
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) {
                    Text("Cancel", color = TextMuted)
                }
            },
        )
    }

    if (confirmEmpty) {
        AlertDialog(
            onDismissRequest = { confirmEmpty = false },
            containerColor = Surface1,
            shape = RoundedCornerShape(18.dp),
            title = {
                Text("Empty trash", style = MaterialTheme.typography.headlineSmall, color = Ink)
            },
            text = {
                Text(
                    text = "Permanently delete all ${state.items.size} video${if (state.items.size == 1) "" else "s"} in trash? The source files and database records will be removed. This cannot be undone.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
            },
            confirmButton = {
                PrimaryButton(
                    text = "Empty trash",
                    onClick = {
                        confirmEmpty = false
                        onEmptyTrash()
                    },
                    icon = Icons.Rounded.DeleteForever,
                )
            },
            dismissButton = {
                TextButton(onClick = { confirmEmpty = false }) {
                    Text("Cancel", color = TextMuted)
                }
            },
        )
    }
}

@Composable
private fun TrashCard(
    item: TrashItemDto,
    baseUrl: String,
    busyAction: String?,
    progress: String?,
    anyBusy: Boolean,
    onRestore: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val primaryFile = item.files.firstOrNull { it.isPrimary } ?: item.files.firstOrNull()
    val thumb = item.thumbKey?.let { thumbnailUrl(baseUrl, item.id, it) }
    val meta = buildList {
        item.deletedAt?.takeIf { it.isNotBlank() }?.let { add("trashed ${formatRelative(it)}") }
        item.durationMs?.let { add(formatDuration(it)) }
        add(formatBytes(item.sizeBytes))
    }.joinToString(" · ")

    XmoCard(modifier = modifier.fillMaxWidth(), contentPadding = PaddingValues(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(
                modifier = Modifier
                    .width(104.dp)
                    .height(66.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Surface2)
                    .border(1.dp, Line, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                if (thumb != null) {
                    AsyncImage(
                        model = thumb,
                        contentDescription = item.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Icon(
                        Icons.Rounded.Movie,
                        contentDescription = null,
                        tint = TextFaint,
                        modifier = Modifier.size(26.dp),
                    )
                }
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = item.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = Ink,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (item.code.isNotBlank()) {
                    Spacer(Modifier.height(2.dp))
                    MonoLabel(text = item.code, color = AmberSoft)
                }
                Spacer(Modifier.height(4.dp))
                MonoLabel(text = meta, color = TextFaint)
                if (progress != null) {
                    Spacer(Modifier.height(4.dp))
                    MonoLabel(text = progress, color = AmberSoft)
                }
                if (primaryFile != null) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = primaryFile.path,
                        style = MaterialTheme.typography.labelSmall,
                        color = TextMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            SecondaryButton(
                text = if (busyAction == "restore") "Restoring…" else "Restore",
                onClick = onRestore,
                enabled = !anyBusy,
                icon = Icons.Rounded.Restore,
            )
            TextButton(
                onClick = onDelete,
                enabled = !anyBusy,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
            ) {
                Icon(
                    Icons.Rounded.DeleteOutline,
                    contentDescription = null,
                    tint = Danger,
                    modifier = Modifier.size(17.dp),
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    text = if (busyAction == "delete") "Deleting…" else "Delete forever",
                    color = Danger,
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
    }
}
