package dev.xmoruto.app.ui.shows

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
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.rememberAppViewModel
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatCount

@Composable
fun ShowDetailScreen(
    showId: String,
    baseUrl: String,
    blurPreviews: Boolean,
    onBack: () -> Unit,
    onOpenVideo: (Long) -> Unit,
) {
    val viewModel = rememberAppViewModel("show:$showId:$baseUrl") {
        ShowDetailViewModel(showId, it.api)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val show = state.show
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
            Kicker("SHOW")
        }

        when {
            state.loading && show == null -> LoadingPane()
            show == null -> Column(modifier = Modifier.padding(20.dp)) {
                if (error != null) {
                    ErrorBanner(message = error, onRetry = { viewModel.load() })
                    Spacer(Modifier.height(16.dp))
                }
                EmptyState(
                    icon = Icons.Rounded.Tv,
                    title = "Show not found",
                    description = error ?: "It may have no videos in the catalog.",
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
                            text = show.name,
                            style = MaterialTheme.typography.displaySmall,
                            color = Ink,
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = buildString {
                                append(show.rootName)
                                if (show.folder.isNotBlank()) append(" · ${show.folder}")
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = TextMuted,
                        )
                        Spacer(Modifier.height(14.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            MonoLabel(
                                text = "${formatCount(show.videos.size)} episode${if (show.videos.size == 1) "" else "s"}",
                                color = TextFaint,
                                modifier = Modifier.weight(1f),
                            )
                            if (show.videos.isNotEmpty()) {
                                PrimaryButton(
                                    text = "Play first",
                                    onClick = { onOpenVideo(show.videos.first().id) },
                                    icon = Icons.Rounded.PlayArrow,
                                )
                            }
                        }
                        if (error != null) {
                            Spacer(Modifier.height(10.dp))
                            ErrorBanner(message = error, onRetry = { viewModel.load() })
                        }
                    }
                }

                if (show.videos.isEmpty()) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        EmptyState(
                            icon = Icons.Rounded.Tv,
                            title = "No episodes found",
                            description = "This show has no present video files in the catalog.",
                            actionLabel = "Back to shows",
                            onAction = onBack,
                        )
                    }
                } else {
                    items(show.videos, key = { it.id }) { video ->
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
}
