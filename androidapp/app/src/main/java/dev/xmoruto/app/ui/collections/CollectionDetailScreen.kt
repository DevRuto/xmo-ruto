package dev.xmoruto.app.ui.collections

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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.CollectionsBookmark
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.rememberAppViewModel
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatCount

@Composable
fun CollectionDetailScreen(
    collectionId: Long,
    baseUrl: String,
    blurPreviews: Boolean,
    onBack: () -> Unit,
    onOpenVideo: (Long) -> Unit,
) {
    val viewModel = rememberAppViewModel("collection:$collectionId:$baseUrl") {
        CollectionDetailViewModel(collectionId, it.api)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    var showDelete by rememberSaveable { mutableStateOf(false) }
    val collection = state.collection
    val error = state.error

    Column(modifier = Modifier.fillMaxSize().background(Surface0)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 20.dp, top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            Kicker("COLLECTION")
        }

        when {
            state.loading && collection == null -> LoadingPane()
            collection == null -> Column(modifier = Modifier.padding(20.dp)) {
                if (error != null) {
                    ErrorBanner(message = error, onRetry = { viewModel.load() })
                    Spacer(Modifier.height(16.dp))
                }
                EmptyState(
                    icon = Icons.Rounded.CollectionsBookmark,
                    title = "Collection not found",
                    description = error ?: "It may have been removed from the catalog.",
                    actionLabel = "Back",
                    onAction = onBack,
                )
            }
            else -> LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = 164.dp),
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 28.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(modifier = Modifier.padding(bottom = 6.dp)) {
                        Text(
                            text = collection.name,
                            style = MaterialTheme.typography.displaySmall,
                            color = Ink,
                        )
                        if (collection.description.isNotBlank()) {
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = collection.description,
                                style = MaterialTheme.typography.bodyMedium,
                                color = TextMuted,
                            )
                        }
                        Spacer(Modifier.height(14.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            MonoLabel(
                                text = "${formatCount(collection.videos.size)} video${if (collection.videos.size == 1) "" else "s"}",
                                color = TextFaint,
                                modifier = Modifier.weight(1f),
                            )
                            if (collection.videos.isNotEmpty()) {
                                PrimaryButton(
                                    text = "Play first",
                                    onClick = { onOpenVideo(collection.videos.first().id) },
                                    icon = Icons.Rounded.PlayArrow,
                                )
                            }
                            SecondaryButton(
                                text = "Delete",
                                onClick = { showDelete = true },
                                icon = Icons.Rounded.DeleteOutline,
                            )
                        }
                        if (error != null) {
                            Spacer(Modifier.height(10.dp))
                            ErrorBanner(message = error, onRetry = { viewModel.load() })
                        }
                    }
                }

                if (collection.videos.isEmpty()) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        EmptyState(
                            icon = Icons.Rounded.CollectionsBookmark,
                            title = "This collection is empty",
                            description = "Add videos to it from the webapp, or pick videos from your library.",
                            actionLabel = "Back to collections",
                            onAction = onBack,
                        )
                    }
                } else {
                    items(collection.videos, key = { it.id }) { video ->
                        VideoCard(
                            video = video,
                            baseUrl = baseUrl,
                            blurPreviews = blurPreviews,
                            onClick = { onOpenVideo(video.id) },
                        )
                    }
                }
            }
        }
    }

    if (showDelete) {
        AlertDialog(
            onDismissRequest = { if (!state.deleting) showDelete = false },
            containerColor = Surface1,
            shape = RoundedCornerShape(18.dp),
            title = {
                Text("Delete collection?", style = MaterialTheme.typography.headlineSmall, color = Ink)
            },
            text = {
                Text(
                    "This removes the shelf from the catalog. The videos and their files stay in your library.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                    textAlign = TextAlign.Start,
                )
            },
            confirmButton = {
                PrimaryButton(
                    text = "Delete",
                    onClick = {
                        viewModel.delete {
                            showDelete = false
                            onBack()
                        }
                    },
                    loading = state.deleting,
                )
            },
            dismissButton = {
                TextButton(onClick = { showDelete = false }, enabled = !state.deleting) {
                    Text("Cancel", color = TextMuted)
                }
            },
        )
    }
}
