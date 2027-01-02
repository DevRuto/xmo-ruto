package dev.xmoruto.app.ui.settings

import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.CleaningServices
import androidx.compose.material.icons.rounded.CloudUpload
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import dev.xmoruto.app.BuildConfig
import dev.xmoruto.app.UpdateUiState
import dev.xmoruto.app.data.AuthMode
import dev.xmoruto.app.data.HealthDto
import dev.xmoruto.app.data.JobDto
import dev.xmoruto.app.ui.components.Divider
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.InfoRow
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ProgressBar
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.SectionLabel
import dev.xmoruto.app.ui.components.StatusDot
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.pairing.PairServerDialog
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberInk
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.LineSoft
import dev.xmoruto.app.ui.theme.Mint
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.Surface3
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatBytes
import dev.xmoruto.app.util.formatRelative
import kotlin.math.roundToInt

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    state: SettingsUiState,
    baseUrl: String,
    authLabel: String? = null,
    blurPreviews: Boolean,
    mutePlayback: Boolean,
    update: UpdateUiState = UpdateUiState(),
    onRefresh: () -> Unit,
    onScan: () -> Unit,
    onMaintenance: (String) -> Unit,
    onCancelActive: () -> Unit,
    onBlurChange: (Boolean) -> Unit,
    onMuteChange: (Boolean) -> Unit,
    onPair: suspend (String, AuthMode, String, String) -> Result<HealthDto>,
    onForgetServer: () -> Unit,
    onOpenTrash: () -> Unit = {},
    onOpenUpload: () -> Unit = {},
    onCheckUpdate: () -> Unit = {},
    onInstallUpdate: () -> Unit = {},
) {
    val context = LocalContext.current
    var showPair by rememberSaveable { mutableStateOf(false) }
    var showForget by rememberSaveable { mutableStateOf(false) }
    val health = state.health
    val activeJob = health?.activeJob

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { onRefresh() }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(Surface0),
        contentPadding = PaddingValues(bottom = 34.dp),
    ) {
        item(key = "header") {
            ScreenHeader(
                kicker = "XMO-RUTO / SETTINGS",
                title = "Settings",
                subtitle = "Pairing, library jobs and playback preferences.",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 22.dp),
            )
        }

        if (state.error != null) {
            item(key = "error") {
                ErrorBanner(
                    message = state.error,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(horizontal = 20.dp).padding(top = 12.dp),
                )
            }
        }

        item(key = "connection") {
            SettingsCard(
                kicker = "Server",
                title = "Connection",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 16.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    val connected = health?.ok == true && state.error == null
                    if (state.loading) {
                        CircularProgressIndicator(
                            color = Amber,
                            strokeWidth = 1.8.dp,
                            modifier = Modifier.size(12.dp),
                        )
                    } else {
                        StatusDot(if (connected) Mint else Amber)
                    }
                    Text(
                        text = when {
                            state.loading -> "Checking connection…"
                            connected -> "Live · paired with xmo-ruto"
                            else -> "Not reachable"
                        },
                        style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                        color = if (connected) Mint else AmberSoft,
                        modifier = Modifier.weight(1f),
                    )
                    if (state.refreshing) {
                        CircularProgressIndicator(
                            color = Amber,
                            strokeWidth = 1.8.dp,
                            modifier = Modifier.size(12.dp),
                        )
                    }
                }
                Spacer(Modifier.height(9.dp))
                Surface(
                    shape = RoundedCornerShape(9.dp),
                    color = Surface2,
                    border = BorderStroke(1.dp, Line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = baseUrl,
                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.2.sp, fontSize = 11.sp),
                        color = AmberSoft,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                }
                Spacer(Modifier.height(10.dp))
                InfoRow("Server version", health?.version?.takeIf { it.isNotBlank() } ?: "—", mono = true)
                Divider(color = LineSoft)
                InfoRow("Signed in as", authLabel?.takeIf { it.isNotBlank() } ?: "—", mono = true)
                Divider(color = LineSoft)
                InfoRow("Catalog schema", health?.let { "v${it.dbVersion}" } ?: "—", mono = true)
                Divider(color = LineSoft)
                InfoRow(
                    label = "ffmpeg",
                    value = when {
                        health == null -> "—"
                        health.ffmpeg.available -> "Ready"
                        else -> "Missing"
                    },
                    valueColor = if (health?.ffmpeg?.available == false) AmberLight else TextPrimary,
                )
                Divider(color = LineSoft)
                InfoRow(
                    label = "ffprobe",
                    value = when {
                        health == null -> "—"
                        health.ffprobe.available -> "Ready"
                        else -> "Missing"
                    },
                    valueColor = if (health?.ffprobe?.available == false) AmberLight else TextPrimary,
                )
                Divider(color = LineSoft)
                InfoRow(
                    label = "Library size",
                    value = health?.let { formatBytes(it.storage.totalBytes) } ?: "—",
                    mono = true,
                )
                Divider(color = LineSoft)
                InfoRow(
                    label = "B2 size",
                    value = health?.let { formatBytes(it.storage.b2Bytes) } ?: "—",
                    mono = true,
                )
                Divider(color = LineSoft)
                InfoRow(
                    label = "Misaka size",
                    value = health?.let { formatBytes(it.storage.misakaBytes) } ?: "—",
                    mono = true,
                )
                Divider(color = LineSoft)
                InfoRow(
                    label = "Hentai size",
                    value = health?.let { formatBytes(it.storage.hentaiBytes) } ?: "—",
                    mono = true,
                )
                Divider(color = LineSoft)
                InfoRow(
                    label = "JAV size",
                    value = health?.let { formatBytes(it.storage.javBytes) } ?: "—",
                    mono = true,
                )
                Spacer(Modifier.height(12.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PrimaryButton(
                        text = "Open web UI",
                        onClick = {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, baseUrl.toUri()))
                            }
                        },
                        icon = Icons.AutoMirrored.Rounded.OpenInNew,
                    )
                    SecondaryButton(
                        text = "Pair another server",
                        onClick = { showPair = true },
                        icon = Icons.Rounded.Link,
                    )
                    SecondaryButton(
                        text = "Refresh",
                        onClick = onRefresh,
                        enabled = !state.refreshing,
                        icon = Icons.Rounded.Refresh,
                    )
                }
            }
        }

        item(key = "library") {
            SettingsCard(
                kicker = "Library",
                title = "Scan & maintenance",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 14.dp),
            ) {
                Text(
                    text = "Jobs run on the webapp server against its library folders. Progress and history show up here.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
                Spacer(Modifier.height(12.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    PrimaryButton(
                        text = if (state.starting == "scan") "Starting…" else "Scan library",
                        onClick = onScan,
                        enabled = state.starting == null,
                        loading = state.starting == "scan",
                        icon = Icons.Rounded.Sync,
                    )
                    SecondaryButton(
                        text = "Upload videos",
                        onClick = onOpenUpload,
                        icon = Icons.Rounded.CloudUpload,
                    )
                    SecondaryButton(
                        text = if (state.starting == "thumbs") "Starting…" else "Thumbnails",
                        onClick = { onMaintenance("thumbs") },
                        enabled = state.starting == null,
                        icon = Icons.Rounded.PhotoLibrary,
                    )
                    SecondaryButton(
                        text = if (state.starting == "sprites") "Starting…" else "Sprites",
                        onClick = { onMaintenance("sprites") },
                        enabled = state.starting == null,
                        icon = Icons.Rounded.PhotoLibrary,
                    )
                    SecondaryButton(
                        text = if (state.starting == "clean") "Starting…" else "Clean cache",
                        onClick = { onMaintenance("clean") },
                        enabled = state.starting == null,
                        icon = Icons.Rounded.CleaningServices,
                    )
                }

                if (activeJob != null) {
                    Spacer(Modifier.height(14.dp))
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Amber.copy(alpha = 0.09f),
                        border = BorderStroke(1.dp, Amber.copy(alpha = 0.25f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = jobLabel(activeJob.type),
                                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = AmberSoft,
                                    modifier = Modifier.weight(1f),
                                )
                                MonoLabel(text = "${(activeJob.progress * 100).roundToInt()}%", color = AmberLight)
                            }
                            Spacer(Modifier.height(7.dp))
                            ProgressBar(progress = activeJob.progress.toFloat())
                            if (activeJob.message.isNotBlank()) {
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    text = activeJob.message,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextMuted,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            Row(horizontalArrangement = Arrangement.End, modifier = Modifier.fillMaxWidth()) {
                                TextButton(
                                    onClick = onCancelActive,
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                                ) {
                                    Text("Cancel job", color = AmberLight, style = MaterialTheme.typography.labelLarge)
                                }
                            }
                        }
                    }
                }

                Spacer(Modifier.height(14.dp))
                SectionLabel("Recent jobs")
                Spacer(Modifier.height(7.dp))
                if (state.jobs.isEmpty()) {
                    Text(
                        text = if (state.loading) "Loading jobs…" else "No jobs yet. Run a scan to index your folders.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextFaint,
                    )
                } else {
                    state.jobs.take(8).forEachIndexed { index, job ->
                        if (index > 0) Divider(color = LineSoft)
                        JobRow(job)
                    }
                }
            }
        }

        item(key = "trash") {
            SettingsCard(
                kicker = "Manage",
                title = "Trash",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 14.dp),
            ) {
                Text(
                    text = "Deleted videos are flagged for deletion on the server and hidden from the library; their files stay where they are. Review them to restore a video or permanently delete its source file and catalog record.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
                Spacer(Modifier.height(12.dp))
                SecondaryButton(
                    text = "Review trash",
                    onClick = onOpenTrash,
                    icon = Icons.Rounded.DeleteOutline,
                )
            }
        }

        item(key = "playback") {
            SettingsCard(
                kicker = "Playback",
                title = "Preview & audio",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 14.dp),
            ) {
                PreferenceSwitch(
                    title = "Blur previews",
                    description = "Blur every thumbnail and shelf preview. Press and hold a card to peek at it.",
                    checked = blurPreviews,
                    onCheckedChange = onBlurChange,
                )
                Divider(color = LineSoft)
                Spacer(Modifier.height(10.dp))
                PreferenceSwitch(
                    title = "Mute playback",
                    description = "Start every player muted. Unmute with the player controls or turn this off.",
                    checked = mutePlayback,
                    onCheckedChange = onMuteChange,
                )
            }
        }

        item(key = "about") {
            SettingsCard(
                kicker = "About",
                title = "xmo-ruto for Android",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 14.dp),
            ) {
                Text(
                    text = "Version ${BuildConfig.VERSION_NAME}. This app is a companion for the self-hosted xmo-ruto webapp: it talks to the same REST API as the browser UI, so there is no separate account or library.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
                Spacer(Modifier.height(12.dp))
                InfoRow("Installed version", BuildConfig.VERSION_NAME, mono = true)
                Divider(color = LineSoft)
                val latestUpdate = update.available
                if (latestUpdate != null) {
                    InfoRow(
                        label = "Update available",
                        value = "v${latestUpdate.versionName} (code ${latestUpdate.versionCode})",
                        valueColor = AmberLight,
                    )
                    if (latestUpdate.notes.isNotBlank()) {
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = latestUpdate.notes,
                            style = MaterialTheme.typography.bodySmall,
                            color = TextMuted,
                        )
                    }
                    if (update.downloading) {
                        Spacer(Modifier.height(8.dp))
                        ProgressBar(progress = update.progress)
                        Spacer(Modifier.height(4.dp))
                        MonoLabel(text = "Downloading ${(update.progress * 100).roundToInt()}%", color = AmberSoft)
                    }
                }
                if (!update.error.isNullOrBlank()) {
                    Spacer(Modifier.height(8.dp))
                    ErrorBanner(message = update.error)
                }
                if (!update.message.isNullOrBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = update.message,
                        style = MaterialTheme.typography.bodySmall,
                        color = AmberSoft,
                    )
                }
                Spacer(Modifier.height(12.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (latestUpdate != null) {
                        PrimaryButton(
                            text = if (update.downloading) "Downloading…" else "Download & install",
                            onClick = onInstallUpdate,
                            enabled = !update.downloading,
                            loading = update.downloading,
                            icon = Icons.Rounded.SystemUpdate,
                        )
                    }
                    SecondaryButton(
                        text = if (update.checking) "Checking…" else "Check for updates",
                        onClick = onCheckUpdate,
                        enabled = !update.checking && !update.downloading,
                        icon = Icons.Rounded.Refresh,
                    )
                }
                Spacer(Modifier.height(12.dp))
                SecondaryButton(
                    text = "Forget this server",
                    onClick = { showForget = true },
                    icon = Icons.Rounded.DeleteOutline,
                )
            }
        }
    }

    if (showPair) {
        PairServerDialog(
            currentUrl = baseUrl,
            onDismiss = { showPair = false },
            onPair = onPair,
        )
    }

    if (showForget) {
        AlertDialog(
            onDismissRequest = { showForget = false },
            containerColor = Surface1,
            shape = RoundedCornerShape(18.dp),
            title = {
                Text("Forget this server?", style = MaterialTheme.typography.headlineSmall, color = Ink)
            },
            text = {
                Text(
                    "The app returns to the pairing screen. Your library, jobs and the webapp stay untouched.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                    textAlign = TextAlign.Start,
                )
            },
            confirmButton = {
                PrimaryButton(
                    text = "Forget server",
                    onClick = {
                        showForget = false
                        onForgetServer()
                    },
                )
            },
            dismissButton = {
                TextButton(onClick = { showForget = false }) {
                    Text("Cancel", color = TextMuted)
                }
            },
        )
    }
}

@Composable
private fun SettingsCard(
    kicker: String,
    title: String,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    XmoCard(modifier = modifier.fillMaxWidth(), contentPadding = PaddingValues(16.dp)) {
        SectionLabel(kicker)
        Spacer(Modifier.height(5.dp))
        Text(text = title, style = MaterialTheme.typography.titleMedium, color = Ink)
        Spacer(Modifier.height(12.dp))
        content()
    }
}

@Composable
private fun PreferenceSwitch(
    title: String,
    description: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = TextPrimary,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = TextMuted,
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = AmberInk,
                checkedTrackColor = Amber,
                uncheckedThumbColor = TextMuted,
                uncheckedTrackColor = Surface3,
                uncheckedBorderColor = Line,
            ),
        )
    }
}

@Composable
private fun JobRow(job: JobDto) {
    val statusColor: Color = when (job.status) {
        "done" -> Mint
        "error" -> Danger
        "cancelled" -> TextFaint
        "running", "queued" -> AmberLight
        else -> TextMuted
    }
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = jobLabel(job.type),
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                    color = TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = job.status,
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.5.sp, letterSpacing = 0.6.sp),
                    color = statusColor,
                )
            }
            val detail = when {
                job.status == "error" && !job.error.isNullOrBlank() -> job.error
                job.isActive && job.message.isNotBlank() -> "${job.message} · ${(job.progress * 100).roundToInt()}%"
                else -> null
            }
            if (!detail.isNullOrBlank()) {
                Spacer(Modifier.height(2.dp))
                Text(
                    text = detail,
                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.2.sp, fontSize = 10.sp),
                    color = if (job.status == "error") Danger.copy(alpha = 0.85f) else TextFaint,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        MonoLabel(text = formatRelative(job.createdAt), color = TextFaint)
    }
}

private fun jobLabel(type: String): String = when (type) {
    "scan" -> "Scan library"
    "thumbs-backfill" -> "Thumbnails"
    "sprites-backfill" -> "Scrub previews"
    "clean" -> "Clean cache"
    "move-misaka" -> "Move to Misaka"
    "trash-video" -> "Flag video for deletion"
    "delete-video" -> "Delete video"
    "empty-trash" -> "Empty trash"
    "delete-creator" -> "Delete creator"
    else -> type
}
