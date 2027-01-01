package dev.xmoruto.app.ui.creators

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.DeleteForever
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import dev.xmoruto.app.data.CreatorDto
import dev.xmoruto.app.data.creatorImageUrl
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.SectionLabel
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.rememberAppViewModel
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Gold
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Mint
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatCount

@Composable
fun CreatorDetailScreen(
    creatorId: Long,
    baseUrl: String,
    blurPreviews: Boolean,
    onBack: () -> Unit,
    onOpenVideo: (Long) -> Unit,
) {
    val viewModel = rememberAppViewModel("creator:$creatorId:$baseUrl") {
        CreatorDetailViewModel(creatorId, it.api)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val creator = state.creator
    val error = state.error
    var showMoveMisaka by rememberSaveable { mutableStateOf(false) }
    var showDelete by rememberSaveable { mutableStateOf(false) }
    val onMisakaCount = state.videos.count { it.onMisaka }
    val canMoveToMisaka = state.misakaConfigured && state.total > 0 &&
        !(state.videos.size >= state.total && state.videos.all { it.onMisaka })

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refresh() }

    Column(modifier = Modifier.fillMaxSize().background(Surface0)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 8.dp, end = 20.dp, top = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = TextPrimary)
            }
            Kicker("CREATOR")
            Spacer(Modifier.weight(1f))
            if (creator != null) {
                IconButton(
                    onClick = {
                        viewModel.clearDeleteError()
                        showDelete = true
                    },
                    enabled = !state.deleting,
                ) {
                    if (state.deleting) {
                        CircularProgressIndicator(
                            color = Danger,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(17.dp),
                        )
                    } else {
                        Icon(
                            Icons.Rounded.DeleteForever,
                            contentDescription = "Delete creator and videos",
                            tint = Danger,
                        )
                    }
                }
            }
        }

        when {
            state.loading && creator == null -> LoadingPane()
            creator == null -> Column(modifier = Modifier.padding(20.dp)) {
                if (error != null) {
                    ErrorBanner(message = error, onRetry = viewModel::refresh)
                    Spacer(Modifier.height(16.dp))
                }
                EmptyState(
                    icon = Icons.Rounded.Person,
                    title = "Creator not found",
                    description = error ?: "This creator may have been removed from the catalog.",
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
                    CreatorHero(
                        creator = creator,
                        baseUrl = baseUrl,
                        refreshing = state.refreshing,
                        error = error,
                        onMisakaCount = onMisakaCount,
                        canMoveToMisaka = canMoveToMisaka,
                        movingToMisaka = state.movingToMisaka,
                        misakaNotice = state.misakaNotice,
                        onMoveToMisaka = { showMoveMisaka = true },
                        onRate = viewModel::rateCreator,
                        onRetry = viewModel::refresh,
                    )
                }

                if (state.videos.isEmpty()) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        EmptyState(
                            icon = Icons.Rounded.Person,
                            title = "No videos for this creator",
                            description = "Assign videos to this creator from the webapp, or refresh to check again.",
                            actionLabel = "Refresh",
                            onAction = viewModel::refresh,
                        )
                    }
                } else {
                    items(state.videos, key = { it.id }) { video ->
                        VideoCard(
                            video = video,
                            baseUrl = baseUrl,
                            blurPreviews = blurPreviews,
                            onClick = { onOpenVideo(video.id) },
                        )
                    }
                    if (state.videos.size < state.total) {
                        item(span = { GridItemSpan(maxLineSpan) }) {
                            Box(
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (state.loadingMore) {
                                    CircularProgressIndicator(
                                        color = Amber,
                                        strokeWidth = 2.dp,
                                        modifier = Modifier.size(22.dp),
                                    )
                                } else {
                                    SecondaryButton(text = "Load more", onClick = viewModel::loadMore)
                                }
                            }
                        }
                    }
                }
            }
        }

        if (showMoveMisaka && creator != null) {
            AlertDialog(
                onDismissRequest = { if (!state.movingToMisaka) showMoveMisaka = false },
                containerColor = Surface1,
                title = {
                    Text("Move to Misaka", style = MaterialTheme.typography.headlineSmall, color = Ink)
                },
                text = {
                    Text(
                        text = "Copy all videos by “${creator.name}” to the local Misaka folder? The library will point to the new files, playback stays the same, and the B2 copies are deleted after each move completes.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                },
                confirmButton = {
                    PrimaryButton(
                        text = if (state.movingToMisaka) "Moving…" else "Move to Misaka",
                        onClick = {
                            viewModel.moveToMisaka()
                            showMoveMisaka = false
                        },
                        enabled = !state.movingToMisaka,
                        loading = state.movingToMisaka,
                        icon = Icons.Rounded.Storage,
                    )
                },
                dismissButton = {
                    TextButton(
                        onClick = { showMoveMisaka = false },
                        enabled = !state.movingToMisaka,
                    ) {
                        Text("Cancel", color = TextMuted)
                    }
                },
            )
        }

        if (showDelete && creator != null) {
            val deleteProgress = state.deleteProgress
            val deleteError = state.deleteError
            AlertDialog(
                onDismissRequest = { if (!state.deleting) showDelete = false },
                containerColor = Surface1,
                title = {
                    Text("Delete creator and videos", style = MaterialTheme.typography.headlineSmall, color = Ink)
                },
                text = {
                    Column {
                        Text(
                            text = "Permanently delete “${creator.name}” and all videos by this creator? The video files and database records will be removed, including videos that also list other creators. This cannot be undone.",
                            style = MaterialTheme.typography.bodySmall,
                            color = TextMuted,
                        )
                        if (deleteProgress != null) {
                            Spacer(Modifier.height(10.dp))
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                CircularProgressIndicator(
                                    color = Amber,
                                    strokeWidth = 2.dp,
                                    modifier = Modifier.size(14.dp),
                                )
                                Text(
                                    text = deleteProgress,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = AmberLight,
                                )
                            }
                        }
                        if (deleteError != null) {
                            Spacer(Modifier.height(10.dp))
                            ErrorBanner(message = deleteError)
                        }
                    }
                },
                confirmButton = {
                    PrimaryButton(
                        text = if (state.deleting) "Deleting…" else "Delete permanently",
                        onClick = {
                            viewModel.deleteCreatorAndVideos {
                                showDelete = false
                                onBack()
                            }
                        },
                        enabled = !state.deleting,
                        loading = state.deleting,
                        icon = Icons.Rounded.DeleteForever,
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
}

@Composable
private fun CreatorHero(
    creator: CreatorDto,
    baseUrl: String,
    refreshing: Boolean,
    error: String?,
    onMisakaCount: Int,
    canMoveToMisaka: Boolean,
    movingToMisaka: Boolean,
    misakaNotice: String?,
    onMoveToMisaka: () -> Unit,
    onRate: (Int) -> Unit,
    onRetry: () -> Unit,
) {
    val shape = RoundedCornerShape(14.dp)
    val image = remember(baseUrl, creator.id, creator.imageKey) { creatorImageUrl(baseUrl, creator) }
    val count = creator.videoCount ?: 0
    Column(modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Box(
                modifier = Modifier
                    .width(112.dp)
                    .aspectRatio(4f / 5f)
                    .clip(shape)
                    .background(Surface2)
                    .border(1.dp, Line, shape),
                contentAlignment = Alignment.Center,
            ) {
                if (image != null) {
                    AsyncImage(
                        model = image,
                        contentDescription = creator.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.matchParentSize(),
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .background(Brush.linearGradient(listOf(Surface2, Surface0))),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = creatorInitials(creator.name),
                            style = MaterialTheme.typography.displaySmall,
                            color = TextFaint,
                        )
                    }
                }
            }
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = creator.name,
                    style = MaterialTheme.typography.displaySmall,
                    color = Ink,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    (1..5).forEach { star ->
                        IconButton(
                            onClick = { onRate(if (creator.rating == star) 0 else star) },
                            modifier = Modifier.size(32.dp),
                        ) {
                            Icon(
                                imageVector = if (star <= creator.rating) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                                contentDescription = if (star <= creator.rating) "Rated $star of 5" else "Rate $star of 5",
                                tint = if (star <= creator.rating) Gold else TextFaint,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    MonoLabel(
                        text = "${formatCount(count)} video${if (count == 1) "" else "s"}",
                        color = TextFaint,
                    )
                    if (onMisakaCount > 0) {
                        MonoLabel(
                            text = "$onMisakaCount ON MISAKA",
                            color = Mint,
                        )
                    }
                    if (refreshing) {
                        CircularProgressIndicator(
                            color = Amber,
                            strokeWidth = 1.8.dp,
                            modifier = Modifier.size(12.dp),
                        )
                    }
                }
            }
        }
        if (creator.description.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            CreatorDescription(creatorId = creator.id, text = creator.description)
        }
        if (canMoveToMisaka) {
            Spacer(Modifier.height(12.dp))
            SecondaryButton(
                text = "Move to Misaka",
                onClick = onMoveToMisaka,
                enabled = !movingToMisaka,
                icon = Icons.Rounded.Storage,
            )
        }
        if (misakaNotice != null) {
            Spacer(Modifier.height(8.dp))
            Text(
                text = misakaNotice,
                style = MaterialTheme.typography.bodySmall,
                color = Mint,
            )
        }
        Spacer(Modifier.height(14.dp))
        SectionLabel("Videos")
        if (error != null) {
            Spacer(Modifier.height(10.dp))
            ErrorBanner(message = error, onRetry = onRetry)
        }
    }
}

@Composable
private fun CreatorDescription(creatorId: Long, text: String) {
    var expanded by rememberSaveable(creatorId) { mutableStateOf(false) }
    var hasOverflow by remember(creatorId) { mutableStateOf(false) }
    Column(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            color = TextMuted,
            maxLines = if (expanded) Int.MAX_VALUE else 3,
            overflow = TextOverflow.Ellipsis,
            onTextLayout = { result ->
                if (!expanded) hasOverflow = result.hasVisualOverflow
            },
        )
        if (hasOverflow) {
            TextButton(
                onClick = { expanded = !expanded },
                contentPadding = PaddingValues(horizontal = 0.dp, vertical = 2.dp),
            ) {
                Text(
                    text = if (expanded) "Show less" else "Show more",
                    style = MaterialTheme.typography.labelMedium,
                    color = AmberLight,
                )
            }
        }
    }
}

private fun creatorInitials(name: String): String {
    return name.split(Regex("\\s+"))
        .filter { it.isNotBlank() }
        .take(2)
        .mapNotNull { it.firstOrNull()?.uppercaseChar() }
        .joinToString("")
}
