package dev.xmoruto.app.ui.deck

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import dev.xmoruto.app.data.RootStats
import dev.xmoruto.app.data.StatsDto
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.thumbnailUrl
import dev.xmoruto.app.ui.components.Dot
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ProgressBar
import dev.xmoruto.app.ui.components.SectionHeader
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.components.XmoChip
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.LineSoft
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.util.formatBytes
import dev.xmoruto.app.util.formatCount
import dev.xmoruto.app.util.formatDuration
import dev.xmoruto.app.util.formatHours
import dev.xmoruto.app.util.formatRecorded
import kotlin.math.roundToInt

@Composable
fun DeckScreen(
    state: DeckUiState,
    baseUrl: String,
    blurPreviews: Boolean,
    onRefresh: () -> Unit,
    onReshuffle: () -> Unit,
    onScan: () -> Unit,
    onOpenVideo: (Long) -> Unit,
    onOpenRoot: (Long) -> Unit,
    onOpenLibrary: () -> Unit,
) {
    val stats = state.stats
    val upNext = state.continueVideos.drop(1)
    val hero = state.continueVideos.firstOrNull()
    val hasUpNext = upNext.isNotEmpty()
    val randomIndex = if (hasUpNext) "02" else "01"
    val recentIndex = if (hasUpNext) "03" else "02"
    val favoriteIndex = if (hasUpNext) "04" else "03"
    val shelvesIndex = if (hasUpNext) "05" else "04"

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(Surface0),
        contentPadding = PaddingValues(bottom = 28.dp),
    ) {
        item(key = "header") {
            DeckHeader(
                state = state,
                onRefresh = onRefresh,
                onScan = onScan,
            )
        }

        if (state.error != null) {
            item(key = "error") {
                ErrorBanner(
                    message = state.error,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                )
            }
        }

        if (state.loading && stats == null) {
            item(key = "loading") {
                Box(
                    modifier = Modifier.fillMaxWidth().height(220.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = Amber, strokeWidth = 2.5.dp)
                }
            }
        } else if (stats != null && stats.videos == 0) {
            item(key = "empty") {
                EmptyState(
                    icon = Icons.Rounded.Movie,
                    title = "Your deck is empty",
                    description = "Add a folder of videos in the webapp Settings, run a scan, then come back. xmo-ruto indexes files in place — it never copies or moves them.",
                    actionLabel = if (state.scanStarting) "Starting scan…" else "Scan now",
                    onAction = onScan,
                    modifier = Modifier.padding(top = 18.dp),
                )
            }
        } else if (stats != null) {
            if (hero != null) {
                item(key = "hero") {
                    HeroCard(
                        video = hero,
                        baseUrl = baseUrl,
                        blurPreviews = blurPreviews,
                        onClick = { onOpenVideo(hero.id) },
                    )
                }
            }

            if (hasUpNext) {
                item(key = "up-next") {
                    DeckRowSection(
                        index = "01",
                        title = "Up next",
                        videos = upNext,
                        baseUrl = baseUrl,
                        blurPreviews = blurPreviews,
                        onOpenVideo = onOpenVideo,
                    )
                }
            }

            item(key = "random") {
                DeckRowSection(
                    index = randomIndex,
                    title = "Random",
                    videos = state.randomVideos,
                    baseUrl = baseUrl,
                    blurPreviews = blurPreviews,
                    onOpenVideo = onOpenVideo,
                    loading = state.randomVideos.isEmpty() && (state.loading || state.refreshing || state.shuffling),
                    action = {
                        XmoChip(
                            label = if (state.shuffling) "Shuffling…" else "Reshuffle",
                            onClick = onReshuffle,
                            enabled = !state.shuffling,
                            leading = Icons.Rounded.Shuffle,
                        )
                    },
                )
            }

            if (state.recentVideos.isNotEmpty()) {
                item(key = "recent") {
                    DeckRowSection(
                        index = recentIndex,
                        title = "Fresh from the scanner",
                        videos = state.recentVideos,
                        baseUrl = baseUrl,
                        blurPreviews = blurPreviews,
                        onOpenVideo = onOpenVideo,
                        action = { SeeAllButton(onClick = onOpenLibrary) },
                    )
                }
            }

            if (state.favoriteVideos.isNotEmpty()) {
                item(key = "starred") {
                    DeckRowSection(
                        index = favoriteIndex,
                        title = "Starred",
                        videos = state.favoriteVideos,
                        baseUrl = baseUrl,
                        blurPreviews = blurPreviews,
                        onOpenVideo = onOpenVideo,
                        action = { SeeAllButton(onClick = onOpenLibrary) },
                    )
                }
            }

            if (stats.roots.isNotEmpty()) {
                item(key = "shelves") {
                    ShelvesSection(
                        index = shelvesIndex,
                        roots = stats.roots,
                        baseUrl = baseUrl,
                        blurPreviews = blurPreviews,
                        onOpenRoot = onOpenRoot,
                    )
                }
            }
        }
    }
}

@Composable
private fun DeckHeader(
    state: DeckUiState,
    onRefresh: () -> Unit,
    onScan: () -> Unit,
) {
    Column {
        Column(modifier = Modifier.padding(horizontal = 20.dp).padding(top = 22.dp)) {
            Kicker("XMO-RUTO / HOME")
            Spacer(Modifier.height(7.dp))
            Text(
                text = "Your deck.",
                style = MaterialTheme.typography.displayLarge,
                color = Ink,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = "Everything you've recorded, indexed and ready to replay.",
                style = MaterialTheme.typography.bodyMedium,
                color = TextMuted,
            )
            Spacer(Modifier.height(16.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                SecondaryButton(
                    text = if (state.refreshing) "Refreshing…" else "Refresh",
                    onClick = onRefresh,
                    enabled = !state.refreshing,
                    icon = Icons.Rounded.Refresh,
                )
                PrimaryButton(
                    text = if (state.scanStarting) "Starting…" else "Scan",
                    onClick = onScan,
                    loading = state.scanStarting,
                    icon = Icons.Rounded.Refresh,
                )
            }
        }

        state.stats?.let { stats ->
            Spacer(Modifier.height(16.dp))
            HorizontalDivider(color = LineSoft)
            StatsTicker(stats)
            HorizontalDivider(color = LineSoft)
        }

        state.activeJob?.let { job ->
            val label = when (job.type) {
                "scan" -> "Scanning library"
                "thumbs-backfill" -> "Rebuilding thumbnails"
                "sprites-backfill" -> "Rebuilding scrub previews"
                "clean" -> "Cleaning caches"
                else -> job.type
            }
            Surface(
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 12.dp).fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                color = Amber.copy(alpha = 0.09f),
                border = androidx.compose.foundation.BorderStroke(1.dp, Amber.copy(alpha = 0.25f)),
            ) {
                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = AmberSoft,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = "${(job.progress * 100).roundToInt()}%",
                            style = MaterialTheme.typography.labelSmall,
                            color = AmberLight,
                        )
                    }
                    Spacer(Modifier.height(7.dp))
                    ProgressBar(job.progress.toFloat())
                    if (job.message.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = job.message,
                            style = MaterialTheme.typography.bodySmall,
                            color = TextMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatsTicker(stats: StatsDto) {
    val items = listOf(
        formatCount(stats.videos) to "videos",
        "${formatHours(stats.hours)} h" to "recorded",
        formatCount(stats.plays) to "plays",
        formatCount(stats.favorites) to "starred",
        formatCount(stats.tags) to "tags",
        formatBytes(stats.bytes) to "on disk",
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items.forEachIndexed { index, (value, label) ->
            if (index > 0) Dot()
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = AmberSoft, fontWeight = FontWeight.SemiBold)) { append(value) }
                    append(" ")
                    append(label)
                },
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.8.sp),
                color = TextMuted,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun HeroCard(
    video: VideoSummary,
    baseUrl: String,
    blurPreviews: Boolean,
    onClick: () -> Unit,
) {
    val thumb = thumbnailUrl(baseUrl, video)
    val duration = video.durationMs ?: 0L
    val fraction = if (duration > 0) (video.resumeMs.toFloat() / duration).coerceIn(0f, 1f) else 0f
    val pct = (fraction * 100).roundToInt()
    val meta = buildList {
        formatRecorded(video.recordedAt).takeIf { it.isNotBlank() }?.let(::add)
        add(if (video.height != null) "${video.height}p" else "video")
        add(formatDuration(video.durationMs))
        video.tags.take(2).forEach { add(it.name) }
    }.joinToString(" · ")

    XmoCard(
        onClick = onClick,
        modifier = Modifier.padding(horizontal = 20.dp).padding(top = 20.dp),
        contentPadding = PaddingValues(10.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(12.dp))
                .background(Surface2),
            contentAlignment = Alignment.Center,
        ) {
            if (thumb != null) {
                AsyncImage(
                    model = thumb,
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .matchParentSize()
                        .then(if (blurPreviews) Modifier.blur(22.dp, BlurredEdgeTreatment.Unbounded) else Modifier),
                )
            } else {
                Icon(Icons.Rounded.Movie, contentDescription = null, tint = TextFaint, modifier = Modifier.size(40.dp))
            }
            Box(
                modifier = Modifier.matchParentSize().background(
                    Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.5f))),
                ),
            )
            if (blurPreviews) {
                Surface(
                    shape = CircleShape,
                    color = Color.Black.copy(alpha = 0.55f),
                    modifier = Modifier.align(Alignment.TopStart).padding(9.dp).size(28.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            Icons.Outlined.VisibilityOff,
                            contentDescription = "Preview blurred",
                            tint = AmberSoft,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            }
            if (video.durationMs != null && video.durationMs > 0) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = Color.Black.copy(alpha = 0.68f),
                    modifier = Modifier.align(Alignment.BottomEnd).padding(9.dp),
                ) {
                    Text(
                        text = formatDuration(video.durationMs),
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFFF2EEE7),
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
            ProgressBar(
                progress = fraction,
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
            )
        }

        Column(modifier = Modifier.padding(horizontal = 6.dp, vertical = 12.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Box(Modifier.size(6.dp).clip(CircleShape).background(Amber))
                Kicker("On deck")
            }
            Spacer(Modifier.height(8.dp))
            Text(
                text = video.title,
                style = MaterialTheme.typography.displaySmall,
                color = Ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = meta,
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.3.sp),
                color = TextMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(14.dp))
            ProgressBar(progress = fraction, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(7.dp))
            Text(
                text = "Paused at ${formatDuration(video.resumeMs)} · $pct% watched",
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.4.sp),
                color = TextFaint,
            )
            Spacer(Modifier.height(14.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                PrimaryButton(
                    text = "Resume",
                    onClick = onClick,
                    icon = Icons.Rounded.PlayArrow,
                )
                Text(
                    text = "${video.playCount} play${if (video.playCount == 1) "" else "s"} so far",
                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.3.sp),
                    color = TextFaint,
                )
            }
        }
    }
}

@Composable
private fun SeeAllButton(onClick: () -> Unit) {
    TextButton(
        onClick = onClick,
        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp),
    ) {
        Text("See all", color = AmberSoft, style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
private fun DeckRowSection(
    index: String,
    title: String,
    videos: List<VideoSummary>,
    baseUrl: String,
    blurPreviews: Boolean,
    onOpenVideo: (Long) -> Unit,
    modifier: Modifier = Modifier,
    loading: Boolean = false,
    action: @Composable () -> Unit = {},
) {
    Column(modifier = modifier.fillMaxWidth().padding(top = 26.dp)) {
        SectionHeader(
            index = index,
            title = title,
            modifier = Modifier.padding(horizontal = 20.dp),
            action = { action() },
        )
        Spacer(Modifier.height(10.dp))
        if (loading) {
            Box(
                modifier = Modifier.fillMaxWidth().height(196.dp),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(color = Amber, strokeWidth = 2.5.dp)
            }
        } else if (videos.isEmpty()) {
            Text(
                text = if (title == "Random") "Nothing to shuffle yet." else "Nothing here yet.",
                style = MaterialTheme.typography.bodySmall,
                color = TextFaint,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
            )
        } else {
            LazyRow(
                contentPadding = PaddingValues(horizontal = 20.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(videos, key = { it.id }) { video ->
                    VideoCard(
                        video = video,
                        baseUrl = baseUrl,
                        blurPreviews = blurPreviews,
                        onClick = { onOpenVideo(video.id) },
                        modifier = Modifier.width(252.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun ShelvesSection(
    index: String,
    roots: List<RootStats>,
    baseUrl: String,
    blurPreviews: Boolean,
    onOpenRoot: (Long) -> Unit,
) {
    Column(modifier = Modifier.fillMaxWidth().padding(top = 26.dp)) {
        SectionHeader(
            index = index,
            title = "Shelves",
            modifier = Modifier.padding(horizontal = 20.dp),
        )
        Spacer(Modifier.height(10.dp))
        LazyRow(
            contentPadding = PaddingValues(horizontal = 20.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            items(roots, key = { it.id }) { root ->
                ShelfCard(
                    root = root,
                    baseUrl = baseUrl,
                    blurPreviews = blurPreviews,
                    onClick = { onOpenRoot(root.id) },
                )
            }
        }
    }
}

@Composable
private fun ShelfCard(
    root: RootStats,
    baseUrl: String,
    blurPreviews: Boolean,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(176.dp)
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(bottom = 4.dp),
    ) {
        Box(modifier = Modifier.fillMaxWidth().height(106.dp)) {
            if (root.thumbs.isEmpty()) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Surface2,
                    border = androidx.compose.foundation.BorderStroke(1.dp, Line),
                    modifier = Modifier.width(142.dp).height(88.dp).align(Alignment.BottomStart),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            Icons.Rounded.FolderOpen,
                            contentDescription = null,
                            tint = TextFaint,
                            modifier = Modifier.size(30.dp),
                        )
                    }
                }
            } else {
                val rotations = listOf(-6f, 0f, 6f)
                root.thumbs.take(3).forEachIndexed { index, thumb ->
                    val url = thumbnailUrl(baseUrl, thumb.videoId, thumb.thumbKey)
                    AsyncImage(
                        model = url,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(start = (index * 17).dp)
                            .rotate(rotations.getOrElse(index) { 0f })
                            .width(128.dp)
                            .height(80.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .border(1.dp, Line, RoundedCornerShape(10.dp))
                            .background(Surface2)
                            .then(if (blurPreviews) Modifier.blur(14.dp, BlurredEdgeTreatment.Unbounded) else Modifier),
                    )
                }
            }
        }
        Spacer(Modifier.height(5.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = root.name,
                style = MaterialTheme.typography.titleSmall,
                color = Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${root.videos} vid${if (root.videos == 1) "" else "s"}",
                style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.5.sp),
                color = TextFaint,
                maxLines = 1,
            )
        }
        Spacer(Modifier.height(2.dp))
        Text(
            text = buildString {
                append(root.path)
                if (root.missing > 0) append(" · ${root.missing} missing")
            },
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.5.sp, letterSpacing = 0.2.sp),
            color = TextFaint,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
