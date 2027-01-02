package dev.xmoruto.app.ui.video

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.VolumeDown
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.BrightnessHigh
import androidx.compose.material.icons.rounded.BrightnessMedium
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.FastForward
import androidx.compose.material.icons.rounded.FastRewind
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.FullscreenExit
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.ScreenRotation
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.Storage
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView
import dev.xmoruto.app.XmoApplication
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
import dev.xmoruto.app.ui.components.TagPill
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.components.XmoChip
import dev.xmoruto.app.ui.rememberAppViewModel
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Gold
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.LineSoft
import dev.xmoruto.app.ui.theme.Mint
import dev.xmoruto.app.ui.theme.MonoFont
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
import dev.xmoruto.app.util.formatSeekOffset
import dev.xmoruto.app.util.resolutionLabel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.roundToInt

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
    onOpenCreator: (Long) -> Unit,
) {
    val viewModel = rememberAppViewModel("video:$videoId:$baseUrl") {
        VideoViewModel(videoId, it.api, it.appScope)
    }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val playerHandle = remember(videoId) { PlayerHandle() }
    var showDelete by rememberSaveable { mutableStateOf(false) }
    var showMoveMisaka by rememberSaveable { mutableStateOf(false) }
    var fullscreen by rememberSaveable { mutableStateOf(false) }
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    val brightness = remember(context) { PlayerBrightnessController(context) }

    DisposableEffect(brightness) {
        onDispose { brightness.restore() }
    }

    val playerSession = rememberPlayerSession(
        url = state.playbackUrl,
        fallbackUrl = state.playbackFallbackUrl,
        startPositionMs = state.video?.resumeMs ?: 0L,
        muted = mutePlayback,
        handle = playerHandle,
        onStarted = viewModel::onPlaybackStarted,
        onProgress = { position -> viewModel.saveProgress(position) },
        onCompleted = { viewModel.saveProgress(state.video?.durationMs ?: 0L, completed = true) },
        onFinalPosition = { position -> viewModel.saveProgressDetached(position) },
    )

    fun rotateVideo() {
        val act = activity ?: return
        val isLandscape = act.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        act.requestedOrientation = if (isLandscape) {
            ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        } else {
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        }
    }

    DisposableEffect(fullscreen, activity) {
        if (activity == null || !fullscreen) {
            onDispose {}
        } else {
            val window = activity.window
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            val previousOrientation = activity.requestedOrientation
            activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
            onDispose {
                activity.requestedOrientation = previousOrientation
                controller.show(WindowInsetsCompat.Type.systemBars())
            }
        }
    }

    BackHandler(enabled = fullscreen) { fullscreen = false }

    Box(modifier = Modifier.fillMaxSize().background(Surface0)) {
        Column(modifier = Modifier.fillMaxSize()) {
            if (!fullscreen) {
                VideoTopBar(
                    title = state.video?.title.orEmpty(),
                    saving = state.saving,
                    deleting = state.deleting,
                    canDelete = state.video != null,
                    onBack = onBack,
                    onDelete = {
                        viewModel.dismissActionError()
                        showDelete = true
                    },
                )
            }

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
                                    .aspectRatio(16f / 9f)
                                    .background(Color.Black),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (playerSession != null && !fullscreen) {
                                    PlayerViewport(
                                        session = playerSession,
                                        brightness = brightness,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                    FullscreenButton(
                                        onClick = { fullscreen = true },
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .padding(10.dp),
                                    )
                                } else if (playerSession == null) {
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
                                onMoveToMisaka = {
                                    viewModel.dismissActionError()
                                    showMoveMisaka = true
                                },
                                onOpenCreator = onOpenCreator,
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

        if (fullscreen && playerSession != null) {
            Box(modifier = Modifier.fillMaxSize().background(Color.Black)) {
                PlayerViewport(
                    session = playerSession,
                    brightness = brightness,
                    modifier = Modifier.fillMaxSize(),
                )
                Row(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(12.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PlayerOverlayButton(
                        icon = Icons.Rounded.ScreenRotation,
                        contentDescription = "Rotate video",
                        onClick = { rotateVideo() },
                    )
                    PlayerOverlayButton(
                        icon = Icons.Rounded.FullscreenExit,
                        contentDescription = "Exit fullscreen",
                        onClick = { fullscreen = false },
                    )
                }
            }
        }
    }

    if (showMoveMisaka) {
        AlertDialog(
            onDismissRequest = { if (!state.movingToMisaka) showMoveMisaka = false },
            containerColor = Surface1,
            title = {
                Text("Move to Misaka", style = MaterialTheme.typography.headlineSmall, color = Ink)
            },
            text = {
                Column {
                    Text(
                        text = "Copy “${state.video?.title.orEmpty()}” to the local Misaka folder? The library will point to the new file, playback stays the same, and the B2 copy is deleted after the move completes.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                    state.actionError?.let { message ->
                        Spacer(Modifier.height(10.dp))
                        ErrorBanner(message = message)
                    }
                }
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
                TextButton(onClick = { showMoveMisaka = false }, enabled = !state.movingToMisaka) {
                    Text("Cancel", color = TextMuted)
                }
            },
        )
    }

    if (showDelete) {
        AlertDialog(
            onDismissRequest = { if (!state.deleting) showDelete = false },
            containerColor = Surface1,
            title = {
                Text("Flag for deletion", style = MaterialTheme.typography.headlineSmall, color = Ink)
            },
            text = {
                Column {
                    Text(
                        text = "Flag “${state.video?.title.orEmpty()}” for deletion? It is hidden from the library but its file stays where it is. You can restore it or permanently delete it later.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                    state.deleteProgress?.let { progress ->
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
                                text = progress,
                                style = MaterialTheme.typography.labelSmall,
                                color = AmberLight,
                            )
                        }
                    }
                    state.actionError?.let { message ->
                        Spacer(Modifier.height(10.dp))
                        ErrorBanner(message = message)
                    }
                }
            },
            confirmButton = {
                PrimaryButton(
                    text = if (state.deleting) "Flagging…" else "Flag for deletion",
                    onClick = {
                        viewModel.moveToTrash {
                            showDelete = false
                            onBack()
                        }
                    },
                    enabled = !state.deleting,
                    loading = state.deleting,
                    icon = Icons.Rounded.DeleteOutline,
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

@Composable
private fun VideoTopBar(
    title: String,
    saving: Boolean,
    deleting: Boolean,
    canDelete: Boolean,
    onBack: () -> Unit,
    onDelete: () -> Unit,
) {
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
        if (canDelete) {
            IconButton(onClick = onDelete, enabled = !deleting) {
                if (deleting) {
                    CircularProgressIndicator(
                        color = Amber,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(17.dp),
                    )
                } else {
                    Icon(
                        Icons.Rounded.DeleteOutline,
                        contentDescription = "Flag for deletion",
                        tint = TextPrimary,
                    )
                }
            }
        }
    }
}

private fun isDecoderPlaybackError(error: PlaybackException): Boolean =
    when (error.errorCode) {
        PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
        PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
        PlaybackException.ERROR_CODE_DECODING_FAILED,
        PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
        PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
        PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
        PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
        -> true
        else -> false
    }

private val BITMAP_SUBTITLE_MIME_TYPES = setOf(
    MimeTypes.APPLICATION_PGS,
    MimeTypes.APPLICATION_VOBSUB,
    MimeTypes.APPLICATION_DVBSUBS,
)

private data class SubtitleCandidate(
    val group: Tracks.Group,
    val trackIndex: Int,
    val format: Format,
    val supported: Boolean,
)

private fun Format.isBitmapSubtitle(): Boolean = sampleMimeType in BITMAP_SUBTITLE_MIME_TYPES

private fun normalizeSubtitleLanguage(language: String?): String? {
    val normalized = language?.trim()?.lowercase().orEmpty()
    return normalized.takeIf { it.isNotEmpty() && it != "und" }
}

private fun preferredTextSubtitleOverride(tracks: Tracks): TrackSelectionOverride? {
    val textGroups = tracks.groups.filter { it.type == C.TRACK_TYPE_TEXT }
    val selectedBitmap = textGroups.asSequence()
        .flatMap { group -> (0 until group.length).asSequence().map { group to it } }
        .firstOrNull { (group, index) ->
            group.isTrackSelected(index) && group.getTrackFormat(index).isBitmapSubtitle()
        } ?: return null
    val bitmapLanguage = normalizeSubtitleLanguage(
        selectedBitmap.first.getTrackFormat(selectedBitmap.second).language,
    )

    val candidates = textGroups.flatMap { group ->
        (0 until group.length).mapNotNull { index ->
            val format = group.getTrackFormat(index)
            if (format.isBitmapSubtitle()) {
                null
            } else {
                SubtitleCandidate(group, index, format, group.isTrackSupported(index))
            }
        }
    }
    if (candidates.isEmpty()) return null

    val supported = candidates.filter { it.supported }.ifEmpty { candidates }
    val languageMatched =
        if (bitmapLanguage == null) {
            supported
        } else {
            supported
                .filter { normalizeSubtitleLanguage(it.format.language) == bitmapLanguage }
                .ifEmpty { supported }
        }
    val nonForced = languageMatched
        .filter { (it.format.selectionFlags and C.SELECTION_FLAG_FORCED) == 0 }
        .ifEmpty { languageMatched }
    val chosen = nonForced.firstOrNull {
        (it.format.selectionFlags and C.SELECTION_FLAG_DEFAULT) != 0
    } ?: nonForced.first()
    return TrackSelectionOverride(chosen.group.getMediaTrackGroup(), chosen.trackIndex)
}

private class PlayerSession(val player: ExoPlayer) {
    var errorMessage by mutableStateOf<String?>(null)
    var attachedView: PlayerView? = null
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun rememberPlayerSession(
    url: String?,
    fallbackUrl: String?,
    startPositionMs: Long,
    muted: Boolean,
    handle: PlayerHandle,
    onStarted: () -> Unit,
    onProgress: (Long) -> Unit,
    onCompleted: () -> Unit,
    onFinalPosition: (Long) -> Unit,
): PlayerSession? {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val currentOnStarted by rememberUpdatedState(onStarted)
    val currentOnProgress by rememberUpdatedState(onProgress)
    val currentOnCompleted by rememberUpdatedState(onCompleted)
    val currentOnFinalPosition by rememberUpdatedState(onFinalPosition)
    val player = remember(url) {
        url?.let {
            val container = (context.applicationContext as XmoApplication).container
            val dataSourceFactory = OkHttpDataSource.Factory(container.mediaClient)
            ExoPlayer.Builder(context)
                .setMediaSourceFactory(DefaultMediaSourceFactory(dataSourceFactory))
                .build()
        }
    }
    val session = remember(player) { player?.let { PlayerSession(it) } }

    DisposableEffect(url, player) {
        val activePlayer = player
        if (url == null || activePlayer == null || session == null) {
            onDispose {}
        } else {
            var ended = false
            var startedReported = false
            var resumeApplied = false
            var pendingResumeMs = startPositionMs
            var usingFallback = false
            var autoSubtitleOverride: TrackSelectionOverride? = null
            val listener = object : Player.Listener {
                override fun onTracksChanged(tracks: Tracks) {
                    val overrides = activePlayer.trackSelectionParameters.overrides
                    if (overrides.any { it != autoSubtitleOverride }) {
                        autoSubtitleOverride = null
                        return
                    }
                    val desired = preferredTextSubtitleOverride(tracks) ?: return
                    if (desired == autoSubtitleOverride) return
                    autoSubtitleOverride = desired
                    activePlayer.trackSelectionParameters =
                        activePlayer.trackSelectionParameters.buildUpon()
                            .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                            .setOverrideForType(desired)
                            .build()
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    when (playbackState) {
                        Player.STATE_READY -> {
                            if (!resumeApplied) {
                                resumeApplied = true
                                val duration = activePlayer.duration
                                if (pendingResumeMs > 1000 && (duration <= 0 || pendingResumeMs < duration - 3000)) {
                                    activePlayer.seekTo(pendingResumeMs)
                                }
                                activePlayer.playWhenReady = true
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
                        val position = activePlayer.currentPosition
                        if (position > 500) currentOnProgress(position)
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    val fallback = fallbackUrl
                    if (!usingFallback && fallback != null && isDecoderPlaybackError(error)) {
                        usingFallback = true
                        pendingResumeMs =
                            activePlayer.currentPosition.takeIf { it > 500 } ?: pendingResumeMs
                        resumeApplied = false
                        ended = false
                        startedReported = false
                        autoSubtitleOverride?.let {
                            autoSubtitleOverride = null
                            activePlayer.trackSelectionParameters =
                                activePlayer.trackSelectionParameters.buildUpon()
                                    .clearOverridesOfType(C.TRACK_TYPE_TEXT)
                                    .build()
                        }
                        session.errorMessage = null
                        activePlayer.setMediaItem(MediaItem.fromUri(fallback))
                        activePlayer.prepare()
                        activePlayer.playWhenReady = true
                        return
                    }
                    session.errorMessage = error.message ?: error.errorCodeName
                }
            }

            activePlayer.volume = if (muted) 0f else 1f
            activePlayer.addListener(listener)
            activePlayer.setMediaItem(MediaItem.fromUri(url))
            activePlayer.prepare()

            handle.currentPositionMs = { activePlayer.currentPosition.coerceAtLeast(0L) }
            handle.seekToMs = { target ->
                activePlayer.seekTo(target.coerceAtLeast(0L))
                activePlayer.playWhenReady = true
            }

            onDispose {
                handle.currentPositionMs = { 0L }
                handle.seekToMs = {}
                val position = activePlayer.currentPosition
                activePlayer.removeListener(listener)
                activePlayer.release()
                if (!ended && position > 500) currentOnFinalPosition(position)
            }
        }
    }

    LaunchedEffect(player, muted) {
        if (player != null) player.volume = if (muted) 0f else 1f
    }

    LaunchedEffect(player) {
        if (player == null) return@LaunchedEffect
        while (isActive) {
            delay(5000)
            if (player.isPlaying && player.currentPosition > 500) {
                currentOnProgress(player.currentPosition)
            }
        }
    }

    DisposableEffect(lifecycleOwner, player) {
        val activePlayer = player
        if (activePlayer == null) {
            onDispose {}
        } else {
            val observer = LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_PAUSE) activePlayer.pause()
            }
            lifecycleOwner.lifecycle.addObserver(observer)
            onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
        }
    }

    return session
}

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
private fun PlayerViewport(
    session: PlayerSession,
    brightness: PlayerBrightnessController,
    modifier: Modifier = Modifier,
) {
    val hudState = remember { PlayerHudState() }
    DisposableEffect(hudState) {
        onDispose { hudState.reset() }
    }
    Box(modifier = modifier.background(Color.Black)) {
        AndroidView(
            factory = { ctx ->
                SeekablePlayerView(ctx, hudState, brightness).apply {
                    useController = true
                    setShowSubtitleButton(true)
                    keepScreenOn = true
                    setShowBuffering(PlayerView.SHOW_BUFFERING_WHEN_PLAYING)
                    setKeepContentOnPlayerReset(true)
                    subtitleView?.apply {
                        setStyle(
                            CaptionStyleCompat(
                                android.graphics.Color.WHITE,
                                android.graphics.Color.TRANSPARENT,
                                android.graphics.Color.TRANSPARENT,
                                CaptionStyleCompat.EDGE_TYPE_OUTLINE,
                                android.graphics.Color.BLACK,
                                null,
                            ),
                        )
                        setApplyEmbeddedStyles(true)
                        setApplyEmbeddedFontSizes(true)
                        setBottomPaddingFraction(0.1f)
                        setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * 1.1f)
                    }
                }
            },
            update = { view ->
                session.attachedView = view
                if (view.player !== session.player) view.player = session.player
            },
            onRelease = { view ->
                hudState.reset()
                if (session.attachedView === view) {
                    session.attachedView = null
                    if (view.player === session.player) view.player = null
                }
            },
            modifier = Modifier.fillMaxSize(),
        )

        if (hudState.active) {
            PlayerGestureHud(hudState)
        }

        val errorMessage = session.errorMessage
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
                        text = errorMessage,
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

@Composable
private fun PlayerGestureHud(state: PlayerHudState) {
    Box(
        modifier = Modifier.fillMaxSize(),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = Color.Black.copy(alpha = 0.78f),
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.padding(horizontal = 22.dp, vertical = 14.dp),
            ) {
                when (state.kind) {
                    PlayerHudKind.SEEK -> {
                        val delta = state.targetPositionMs - state.startPositionMs
                        HudIcon(if (delta < 0) Icons.Rounded.FastRewind else Icons.Rounded.FastForward)
                        Spacer(Modifier.height(4.dp))
                        HudValue(formatDuration(state.targetPositionMs))
                        Spacer(Modifier.height(2.dp))
                        HudCaption("${formatSeekOffset(delta)} Â· ${formatDuration(state.durationMs)}")
                    }
                    PlayerHudKind.BRIGHTNESS -> {
                        HudIcon(
                            if (state.fraction <= 0.5f) Icons.Rounded.BrightnessMedium else Icons.Rounded.BrightnessHigh,
                        )
                        Spacer(Modifier.height(4.dp))
                        HudValue("${(state.fraction * 100f).roundToInt()}%")
                        Spacer(Modifier.height(2.dp))
                        HudCaption("Brightness")
                    }
                    PlayerHudKind.VOLUME -> {
                        HudIcon(
                            when {
                                state.fraction <= 0f -> Icons.AutoMirrored.Rounded.VolumeOff
                                state.fraction < 0.5f -> Icons.AutoMirrored.Rounded.VolumeDown
                                else -> Icons.AutoMirrored.Rounded.VolumeUp
                            },
                        )
                        Spacer(Modifier.height(4.dp))
                        HudValue("${(state.fraction * 100f).roundToInt()}%")
                        Spacer(Modifier.height(2.dp))
                        HudCaption("Volume")
                    }
                    PlayerHudKind.PLAYBACK -> {
                        HudIcon(if (state.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = if (state.playing) "Playing" else "Paused",
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = Color.White,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HudIcon(icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Icon(
        imageVector = icon,
        contentDescription = null,
        tint = AmberLight,
        modifier = Modifier.size(26.dp),
    )
}

@Composable
private fun HudValue(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineMedium.copy(
            fontFamily = MonoFont,
            fontWeight = FontWeight.SemiBold,
        ),
        color = Color.White,
    )
}

@Composable
private fun HudCaption(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium.copy(fontFamily = MonoFont),
        color = AmberSoft,
    )
}

@Composable
private fun FullscreenButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    IconButton(
        onClick = onClick,
        modifier = modifier
            .size(38.dp)
            .background(Color.Black.copy(alpha = 0.5f), CircleShape),
    ) {
        Icon(
            Icons.Rounded.Fullscreen,
            contentDescription = "Fullscreen",
            tint = Color.White,
            modifier = Modifier.size(22.dp),
        )
    }
}

@Composable
private fun PlayerOverlayButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
) {
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .size(42.dp)
            .background(Color.Black.copy(alpha = 0.55f), CircleShape),
    ) {
        Icon(
            icon,
            contentDescription = contentDescription,
            tint = Color.White,
            modifier = Modifier.size(24.dp),
        )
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
    onMoveToMisaka: () -> Unit,
    onOpenCreator: (Long) -> Unit,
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
            if (video.onMisaka) {
                Dot()
                MonoLabel(text = "MISAKA", color = Mint)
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
                    XmoChip(
                        label = creator.name,
                        leading = Icons.Rounded.Person,
                        onClick = { onOpenCreator(creator.id) },
                    )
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
            if (state.misakaConfigured && !video.onMisaka) {
                SecondaryButton(
                    text = "Move to Misaka",
                    onClick = onMoveToMisaka,
                    enabled = !state.movingToMisaka,
                    icon = Icons.Rounded.Storage,
                )
            }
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

        if (state.misakaNotice != null) {
            Spacer(Modifier.height(10.dp))
            Text(
                text = state.misakaNotice,
                style = MaterialTheme.typography.bodySmall,
                color = Mint,
            )
        }

        if (state.actionError != null) {
            Spacer(Modifier.height(10.dp))
            ErrorBanner(message = state.actionError)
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

