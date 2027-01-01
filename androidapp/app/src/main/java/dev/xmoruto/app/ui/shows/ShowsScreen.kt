package dev.xmoruto.app.ui.shows

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import coil3.compose.AsyncImage
import dev.xmoruto.app.data.ShowDto
import dev.xmoruto.app.data.thumbnailUrl
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.util.formatCount

@Composable
fun ShowsScreen(
    state: ShowsUiState,
    baseUrl: String,
    onRefresh: () -> Unit,
    onOpenShow: (String) -> Unit,
) {
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { onRefresh() }

    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = 164.dp),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 22.dp, bottom = 28.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize().background(Surface0),
    ) {
        item(key = "header", span = { GridItemSpan(maxLineSpan) }) {
            ScreenHeader(
                kicker = "XMO-RUTO / SHOWS",
                title = "Shows",
                subtitle = "Hentai folder shows, grouped by show folder and ordered by episode.",
            )
        }

        if (state.error != null) {
            item(key = "error", span = { GridItemSpan(maxLineSpan) }) {
                ErrorBanner(message = state.error, onRetry = onRefresh)
            }
        }

        if (state.loading && state.shows.isEmpty()) {
            item(key = "loading", span = { GridItemSpan(maxLineSpan) }) {
                Box(Modifier.fillMaxWidth().height(240.dp)) { LoadingPane() }
            }
        } else if (state.shows.isEmpty()) {
            item(key = "empty", span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(
                    icon = Icons.Rounded.Tv,
                    title = "No shows yet",
                    description = "Videos inside a folder named Hentai are grouped into shows by their show folder.",
                    actionLabel = "Refresh",
                    onAction = onRefresh,
                )
            }
        } else {
            items(state.shows, key = { it.id }) { show ->
                ShowCard(
                    show = show,
                    baseUrl = baseUrl,
                    onClick = { onOpenShow(show.id) },
                )
            }
        }
    }
}

@Composable
private fun ShowCard(
    show: ShowDto,
    baseUrl: String,
    onClick: () -> Unit,
) {
    XmoCard(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(topStart = 15.dp, topEnd = 15.dp))
                .background(Surface2),
            contentAlignment = Alignment.Center,
        ) {
            val coverVideoId = show.coverVideoId
            val coverKey = show.coverThumbKey
            if (coverVideoId != null && coverKey != null) {
                AsyncImage(
                    model = thumbnailUrl(baseUrl, coverVideoId, coverKey),
                    contentDescription = show.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize(),
                )
            } else {
                Icon(
                    Icons.Rounded.Tv,
                    contentDescription = null,
                    tint = TextFaint,
                    modifier = Modifier.size(34.dp),
                )
            }
            Box(
                modifier = Modifier.matchParentSize().background(
                    Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.45f))),
                ),
            )
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = Color.Black.copy(alpha = 0.68f),
                modifier = Modifier.align(Alignment.TopStart).padding(8.dp),
            ) {
                MonoLabel(
                    text = "${show.videoCount} ep${if (show.videoCount == 1) "" else "s"}",
                    color = Color(0xFFF2EEE7),
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
        }
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(
                text = show.name,
                style = MaterialTheme.typography.titleSmall,
                color = Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(4.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = show.rootName,
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                MonoLabel(
                    text = formatCount(show.videoCount),
                    color = TextFaint,
                )
            }
            if (show.folder.isNotBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(
                    text = show.folder,
                    style = MaterialTheme.typography.labelSmall,
                    color = TextFaint,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
