package dev.xmoruto.app.ui.video

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import dev.xmoruto.app.data.MarkerDto
import dev.xmoruto.app.data.VideoFileDto
import dev.xmoruto.app.ui.components.Divider
import dev.xmoruto.app.ui.components.Dot
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.InfoRow
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.SectionHeader
import dev.xmoruto.app.ui.components.SurfaceMessage
import dev.xmoruto.app.ui.components.TagPill
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.components.XmoChip
import dev.xmoruto.app.ui.components.XmoTextField
import dev.xmoruto.app.ui.rememberAppViewModel
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Gold
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.LineSoft
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatBitrate
import dev.xmoruto.app.util.formatBytes
import dev.xmoruto.app.util.formatDuration
import dev.xmoruto.app.util.formatFps
import dev.xmoruto.app.util.formatRecorded
import dev.xmoruto.app.util.formatRelative
import dev.xmoruto.app.util.resolutionLabel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

private class PlayerHandle {
    var currentPositionMs: () -> Long = { 0L }
    var seekToMs: (Long) -> Unit = {}
}

@Composable
fun VideoScreen(
    videoId: Long,
    baseUrl: String,
    blurPreviews: Boolean,
    mutePlayback: Boolean,
    onBack: () -> Unit,
    onOpenVideo: (Long) -> Unit,
) {
    val viewModel = rememberAppViewModel("video:$videoId:$baseUrl") {
        VideoViewModel(videoId, it.api, it.appScope)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val playerHandle = remember(videoId) { PlayerHandle() }
    var addMarkerOpen by remember { mutableStateOf(false) }
    var markerPosition by remember { mutableLongStateOf(0L) }

    Column(modifier = Modifier.fillMaxSize().background(Surface0)) {
        VideoTopBar(
            title = state.video?.title.orEmpty(),
            saving = state.saving,
            onBack = onBack,
        )

        val video = state.video
        val playbackError = state.playbackError
        val loadError = state.error
        when {
            state.loading && video == null -> LoadingPane()
            video == null -> Column(modifier = Modifier.padding(20.dp)) {
                if (loadError != null) {
                    ErrorBanner(message = loadError, onRetry = { viewModel.load() })
                    Spacer(Modifier.height(12.dp))
                }
                EmptyState(
                    icon = Icons.Rounded.CloudOff,
                    title = "Video not available",
                    description = loadError ?: "It may have been removed from the catalog.",
                    actionLabel = "Back",
                    onAction = onBack,
                )
            }
            else -> {
                val primaryFile = video.files.firstOrNull { it.isPrimary } ?: video.files.firstOrNull()
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 34.dp),
                ) {
                    item(key = "player") {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 20.dp)
                                .padding(top = 4.dp)
                                .aspectRatio(16f / 9f)
                                .clip(RoundedCornerShape(16.dp))
                                .background(Color.Black)
                                .border(1.dp, Line, RoundedCornerShape(16.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            val playbackUrl = state.playbackUrl
                            if (playbackUrl != null) {
                                PlayerSurface(
                                    url = playbackUrl,
                                    startPositionMs = video.resumeMs,
                                    muted = mutePlayback,
                                    handle = playerHandle,
                                    onStarted = viewModel::onPlaybackStarted,
                                    onProgress = { position -> viewModel.saveProgress(position) },
                                    onCompleted = {
                                        viewModel.saveProgress(video.durationMs ?: 0L, completed = true)
                                    },
                                    onFinalPosition = { position -> viewModel.saveProgressDetached(position) },
                                )
                            } else {
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    modifier = Modifier.padding(16.dp),
                                ) {
                                    if (playbackError != null) {
                                        Icon(
                                            Icons.Rounded.CloudOff,
                                            contentDescription = null,
                                            tint = AmberLight,
                                            modifier = Modifier.size(30.dp),
                                        )
                                        Spacer(Modifier.height(8.dp))
                                        Text(
                                            text = playbackError,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = TextMuted,
                                            textAlign = TextAlign.Center,
                                        )
                                    } else {
                                        CircularProgressIndicator(
                                            color = Amber,
                                            strokeWidth = 2.5.dp,
                                            modifier = Modifier.size(28.dp),
                                        )
                                        Spacer(Modifier.height(10.dp))
                                        Text(
                                            text = "Preparing playback…",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = TextMuted,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item(key = "info") {
                        VideoInfoSection(
                            state = state,
                            playerHandle = playerHandle,
                            onToggleFavorite = viewModel::toggleFavorite,
                            onSetRating = viewModel::setRating,
                            onMarkPlayed = viewModel::markPlayed,
                            onAddMarker = {
                                markerPosition = playerHandle.currentPositionMs()
                                addMarkerOpen = true
                            },
                        )
                    }

                    item(key = "markers") {
                        MarkersSection(
                            markers = video.markers,
                            markerBusy = state.markerBusy,
                            onSeek = { marker -> playerHandle.seekToMs(marker.startMs) },
                            onDelete = viewModel::deleteMarker,
                            onAdd = {
                                markerPosition = playerHandle.currentPositionMs()
                                addMarkerOpen = true
                            },
                        )
                    }

                    item(key = "details") {
                        DetailsSection(
                            video = video,
                            primaryFile = primaryFile,
                        )
                    }

                    if (state.similar.isNotEmpty()) {
                        item(key = "similar") {
                            Column(modifier = Modifier.fillMaxWidth().padding(top = 26.dp)) {
                                Kicker("MORE LIKE THIS", modifier = Modifier.padding(horizontal = 20.dp))
                                Spacer(Modifier.height(5.dp))
                                Text(
                                    text = "Similar",
                                    style = MaterialTheme.typography.headlineSmall,
                                    color = Ink,
                                    modifier = Modifier.padding(horizontal = 20.dp),
                                )
                                Spacer(Modifier.height(10.dp))
                                LazyRow(
                                    contentPadding = PaddingValues(horizontal = 20.dp),
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    items(state.similar, key = { it.id }) { item ->
                                        VideoCard(
                                            video = item,
                                            baseUrl = baseUrl,
                                            blurPreviews = blurPreviews,
                                            onClick = { onOpenVideo(item.id) },
                                            modifier = Modifier.width(232.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (addMarkerOpen) {
        AddMarkerDialog(
            positionMs = markerPosition,
            busy = state.markerBusy,
            onDismiss = { addMarkerOpen = false },
            onAdd = { title ->
                viewModel.addMarker(markerPosition, title)
                addMarkerOpen = false
            },
        )
    }
}

@Composable
private fun VideoTopBar(title: String, saving: Boolean, onBack: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 8.dp, end = 16.dp, top = 8.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = "Back", tint = TextPrimary)
        }
        Column(modifier = Modifier.weight(1f)) {
            Kicker("NOW PLAYING")
            if (title.isNotBlank()) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    color = TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (saving) {
            CircularProgressIndicator(
                color = Amber,
                strokeWidth = 2.dp,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun PlayerSurface(
    url: String,
    startPositionMs: Long,
    muted: Boolean,
    handle: PlayerHandle,
    onStarted: () -> Unit,
    onProgress: (Long) -> Unit,
    onCompleted: () -> Unit,
    onFinalPosition: (Long) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentOnStarted by rememberUpdatedState(onStarted)
    val currentOnProgress by rememberUpdatedState(onProgress)
    val currentOnCompleted by rememberUpdatedState(onCompleted)
    val currentOnFinalPosition by rememberUpdatedState(onFinalPosition)
    val player = remember(url) { ExoPlayer.Builder(context).build() }
    var errorMessage by remember(url) { mutableStateOf<String?>(null) }

    DisposableEffect(url, player) {
        var ended = false
        var startedReported = false
        var resumeApplied = false
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                when (playbackState) {
                    Player.STATE_READY -> {
                        if (!resumeApplied) {
                            resumeApplied = true
                            val duration = player.duration
                            if (startPositionMs > 1000 && (duration <= 0 || startPositionMs < duration - 3000)) {
                                player.seekTo(startPositionMs)
                            }
                            player.playWhenReady = true
                        }
                    }
                    Player.STATE_ENDED -> {
                        ended = true
                        currentOnCompleted()
                    }
                    else -> Unit
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) {
                    if (!startedReported) {
                        startedReported = true
                        currentOnStarted()
                    }
                } else if (!ended) {
                    val position = player.currentPosition
                    if (position > 500) currentOnProgress(position)
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                errorMessage = error.message ?: error.errorCodeName
            }
        }

        player.volume = if (muted) 0f else 1f
        player.addListener(listener)
        player.setMediaItem(MediaItem.fromUri(url))
        player.prepare()

        handle.currentPositionMs = { player.currentPosition.coerceAtLeast(0L) }
        handle.seekToMs = { target ->
            player.seekTo(target.coerceAtLeast(0L))
            player.playWhenReady = true
        }

        onDispose {
            handle.currentPositionMs = { 0L }
            handle.seekToMs = {}
            val position = player.currentPosition
            player.removeListener(listener)
            player.release()
            if (!ended && position > 500) currentOnFinalPosition(position)
        }
    }

    LaunchedEffect(player, muted) {
        player.volume = if (muted) 0f else 1f
    }

    LaunchedEffect(player) {
        while (isActive) {
            delay(5000)
            if (player.isPlaying && player.currentPosition > 500) {
                currentOnProgress(player.currentPosition)
            }
        }
    }

    DisposableEffect(lifecycleOwner, player) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_PAUSE) player.pause()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    useController = true
                    setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
                    setKeepContentOnPlayerReset(true)
                }
            },
            update = { view ->
                if (view.player !== player) view.player = player
            },
            modifier = Modifier.fillMaxSize(),
        )

        if (errorMessage != null) {
            Box(
                modifier = Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.78f)),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(18.dp),
                ) {
                    Icon(Icons.Rounded.CloudOff, contentDescription = null, tint = Danger, modifier = Modifier.size(28.dp))
                    Spacer(Modifier.height(8.dp))
                    Text("Playback failed", style = MaterialTheme.typography.titleSmall, color = Ink)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = errorMessage.orEmpty(),
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                        textAlign = TextAlign.Center,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VideoInfoSection(
    state: VideoUiState,
    playerHandle: PlayerHandle,
    onToggleFavorite: () -> Unit,
    onSetRating: (Int) -> Unit,
    onMarkPlayed: () -> Unit,
    onAddMarker: () -> Unit,
) {
    val video = state.video ?: return
    Column(modifier = Modifier.padding(horizontal = 20.dp).padding(top = 16.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            MonoLabel(
                text = formatRecorded(video.recordedAt).ifBlank { "No recorded date" },
                color = TextFaint,
            )
            Dot()
            MonoLabel(
                text = "${video.playCount} play${if (video.playCount == 1) "" else "s"}",
                color = TextFaint,
            )
            if (video.fileStatus == "missing") {
                Dot()
                MonoLabel(text = "FILE MISSING", color = Danger)
            } else if (video.fileStatus == "mixed") {
                Dot()
                MonoLabel(text = "SOME FILES MISSING", color = AmberLight)
            }
        }
        Spacer(Modifier.height(9.dp))
        Text(
            text = video.title,
            style = MaterialTheme.typography.displaySmall,
            color = Ink,
        )
        if (video.details.isNotBlank()) {
            Spacer(Modifier.height(9.dp))
            Text(
                text = video.details,
                style = MaterialTheme.typography.bodyMedium,
                color = TextMuted,
            )
        }
        if (video.tags.isNotEmpty() || video.creators.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                video.creators.forEach { creator ->
                    XmoChip(label = creator.name, leading = Icons.Rounded.Person)
                }
                video.tags.forEach { tag -> TagPill(tag = tag) }
            }
        }

        if (video.resumeMs > 1000) {
            Spacer(Modifier.height(14.dp))
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = Amber.copy(alpha = 0.08f),
                border = BorderStroke(1.dp, Amber.copy(alpha = 0.22f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = "Resume point ${formatDuration(video.resumeMs)}",
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium),
                        color = AmberSoft,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { playerHandle.seekToMs(video.resumeMs) }) {
                        Text("Jump", color = AmberLight, style = MaterialTheme.typography.labelLarge)
                    }
                    TextButton(onClick = { playerHandle.seekToMs(0L) }) {
                        Text("Start over", color = TextMuted, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SecondaryButton(
                text = if (video.favorite) "Starred" else "Star",
                onClick = onToggleFavorite,
                enabled = !state.saving,
                icon = if (video.favorite) Icons.Rounded.Star else Icons.Rounded.StarBorder,
            )
            SecondaryButton(
                text = "Mark played",
                onClick = onMarkPlayed,
                enabled = !state.saving,
                icon = Icons.Rounded.CheckCircle,
            )
            SecondaryButton(
                text = "Add marker",
                onClick = onAddMarker,
                enabled = !state.markerBusy,
                icon = Icons.Rounded.Add,
            )
        }

        Spacer(Modifier.height(10.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            MonoLabel(text = "RATING", color = TextFaint)
            Spacer(Modifier.width(6.dp))
            (1..5).forEach { star ->
                IconButton(
                    onClick = { onSetRating(if (video.rating == star) 0 else star) },
                    enabled = !state.saving,
                    modifier = Modifier.size(36.dp),
                ) {
                    Icon(
                        imageVector = if (star <= video.rating) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                        contentDescription = if (star <= video.rating) "Rated $star of 5" else "Rate $star of 5",
                        tint = if (star <= video.rating) Gold else TextFaint,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
            if (video.rating > 0) {
                Spacer(Modifier.width(6.dp))
                MonoLabel(text = "${video.rating}/5", color = TextMuted)
            }
        }

        if (state.actionError != null) {
            Spacer(Modifier.height(10.dp))
            ErrorBanner(message = state.actionError)
        }
    }
}

@Composable
private fun MarkersSection(
    markers: List<MarkerDto>,
    markerBusy: Boolean,
    onSeek: (MarkerDto) -> Unit,
    onDelete: (Long) -> Unit,
    onAdd: () -> Unit,
) {
    Column(modifier = Modifier.padding(horizontal = 20.dp).padding(top = 26.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Kicker("Markers")
            MonoLabel(text = "${markers.size}", color = TextFaint)
            Spacer(Modifier.weight(1f))
            TextButton(
                onClick = onAdd,
                enabled = !markerBusy,
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
            ) {
                Text("+ Add at playhead", color = AmberSoft, style = MaterialTheme.typography.labelLarge)
            }
        }
        Spacer(Modifier.height(8.dp))
        if (markers.isEmpty()) {
            SurfaceMessage(
                text = "No markers yet. Pause at a moment and drop one at the playhead — it syncs to the webapp.",
                modifier = Modifier.fillMaxWidth(),
            )
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                markers.forEach { marker ->
                    Surface(
                        onClick = { onSeek(marker) },
                        shape = RoundedCornerShape(12.dp),
                        color = Surface1,
                        border = BorderStroke(1.dp, Line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(start = 10.dp, end = 2.dp, top = 7.dp, bottom = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = Amber.copy(alpha = 0.13f),
                                border = BorderStroke(1.dp, Amber.copy(alpha = 0.25f)),
                            ) {
                                Text(
                                    text = formatDuration(marker.startMs),
                                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.3.sp),
                                    color = AmberSoft,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = marker.title.ifBlank { "Marker" },
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = TextPrimary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (!marker.tagName.isNullOrBlank()) {
                                    Text(
                                        text = "#${marker.tagName}",
                                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.2.sp),
                                        color = TextMuted,
                                    )
                                }
                            }
                            IconButton(
                                onClick = { onDelete(marker.id) },
                                enabled = !markerBusy,
                            ) {
                                Icon(
                                    Icons.Rounded.DeleteOutline,
                                    contentDescription = "Delete marker",
                                    tint = if (markerBusy) TextFaint.copy(alpha = 0.4f) else TextFaint,
                                    modifier = Modifier.size(19.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DetailsSection(video: dev.xmoruto.app.data.VideoDetail, primaryFile: VideoFileDto?) {
    val resolution = buildList {
        resolutionLabel(video.width, video.height).takeIf { it.isNotBlank() }?.let(::add)
        formatFps(video.fps).takeIf { it.isNotBlank() }?.let { add("$it fps") }
    }.joinToString(" · ")
    Column(modifier = Modifier.padding(horizontal = 20.dp).padding(top = 26.dp)) {
        Kicker("Details")
        Spacer(Modifier.height(10.dp))
        XmoCard(contentPadding = PaddingValues(horizontal = 14.dp, vertical = 7.dp), modifier = Modifier.fillMaxWidth()) {
            InfoRow("Recorded", formatRecorded(video.recordedAt).ifBlank { "—" })
            Divider(color = LineSoft)
            InfoRow("Resolution", resolution)
            Divider(color = LineSoft)
            InfoRow("Duration", formatDuration(video.durationMs))
            Divider(color = LineSoft)
            InfoRow(
                label = "Video",
                value = listOfNotNull(video.videoCodec, video.container).joinToString(" · "),
                mono = true,
            )
            Divider(color = LineSoft)
            InfoRow("Audio", video.audioCodec ?: "—", mono = true)
            Divider(color = LineSoft)
            InfoRow("Bitrate", formatBitrate(video.bitRate), mono = true)
            Divider(color = LineSoft)
            InfoRow("Size", formatBytes(video.sizeBytes), mono = true)
            Divider(color = LineSoft)
            InfoRow(
                label = "Plays",
                value = buildString {
                    append(video.playCount)
                    if (video.lastPlayedAt != null) append(" · last ${formatRelative(video.lastPlayedAt)}")
                },
            )
            Divider(color = LineSoft)
            InfoRow(
                label = "File",
                value = primaryFile?.path ?: "${video.files.size} file${if (video.files.size == 1) "" else "s"} · none present",
                mono = true,
            )
        }
    }
}

@Composable
private fun AddMarkerDialog(
    positionMs: Long,
    busy: Boolean,
    onDismiss: () -> Unit,
    onAdd: (String) -> Unit,
) {
    var title by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        containerColor = Surface1,
        shape = RoundedCornerShape(18.dp),
        title = {
            Text("Add marker", style = MaterialTheme.typography.headlineSmall, color = Ink)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Drop a marker at ${formatDuration(positionMs)}. It appears in the webapp timeline too.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
                XmoTextField(
                    value = title,
                    onValueChange = { title = it.take(200) },
                    label = "Title",
                    placeholder = "Optional label",
                    enabled = !busy,
                )
            }
        },
        confirmButton = {
            PrimaryButton(
                text = "Add marker",
                onClick = { onAdd(title) },
                loading = busy,
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !busy) {
                Text("Cancel", color = TextMuted)
            }
        },
    )
}
