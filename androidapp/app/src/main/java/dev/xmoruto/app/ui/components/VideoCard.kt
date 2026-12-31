package dev.xmoruto.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurredEdgeTreatment
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.thumbnailUrl
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Danger
import dev.xmoruto.app.ui.theme.Gold
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.util.formatDuration
import dev.xmoruto.app.util.formatRecorded
import dev.xmoruto.app.util.resolutionLabel

@Composable
fun VideoCard(
    video: VideoSummary,
    baseUrl: String,
    blurPreviews: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onToggleFavorite: (() -> Unit)? = null,
    favoritePending: Boolean = false,
) {
    val shape = RoundedCornerShape(16.dp)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val thumb = remember(baseUrl, video.id, video.thumbKey) { thumbnailUrl(baseUrl, video) }
    val resumeFraction = remember(video.resumeMs, video.durationMs) {
        val duration = video.durationMs ?: 0L
        if (duration > 0 && video.resumeMs > 0) (video.resumeMs.toFloat() / duration).coerceIn(0f, 1f) else 0f
    }
    val meta = remember(video) {
        buildList {
            formatRecorded(video.recordedAt, dateOnly = true).takeIf { it.isNotBlank() }?.let(::add)
            add(resolutionLabel(video.width, video.height).ifBlank { "Video" })
            if (video.fileStatus == "missing") add("Missing")
        }.joinToString(" · ")
    }
    val tagLine = remember(video.tags, video.creators) {
        val tags = video.tags.take(2).joinToString("  ") { "· ${it.name}" }
        tags.ifBlank { video.creators.take(1).joinToString("") { "· ${it.name}" } }
    }

    Column(
        modifier = modifier
            .clip(shape)
            .background(Surface1)
            .border(1.dp, Line, shape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = onClick,
            ),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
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
                        .then(
                            if (blurPreviews && !pressed) {
                                Modifier.blur(18.dp, BlurredEdgeTreatment.Unbounded)
                            } else {
                                Modifier
                            },
                        ),
                )
            } else {
                Icon(
                    Icons.Rounded.Movie,
                    contentDescription = null,
                    tint = TextFaint,
                    modifier = Modifier.size(32.dp),
                )
            }

            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Transparent, Color.Black.copy(alpha = 0.45f)),
                        ),
                    ),
            )

            if (blurPreviews && !pressed) {
                Surface(
                    shape = CircleShape,
                    color = Color.Black.copy(alpha = 0.55f),
                    modifier = Modifier.align(Alignment.TopStart).padding(8.dp).size(28.dp),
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

            if (onToggleFavorite != null) {
                Surface(
                    onClick = onToggleFavorite,
                    enabled = !favoritePending,
                    shape = CircleShape,
                    color = Color.Black.copy(alpha = 0.55f),
                    modifier = Modifier.align(Alignment.TopEnd).padding(8.dp).size(32.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = if (video.favorite) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                            contentDescription = if (video.favorite) "Unstar video" else "Star video",
                            tint = if (video.favorite) Gold else Color.White.copy(alpha = if (favoritePending) 0.4f else 0.85f),
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            } else if (video.favorite) {
                Icon(
                    Icons.Rounded.Star,
                    contentDescription = "Starred",
                    tint = Gold,
                    modifier = Modifier.align(Alignment.TopEnd).padding(10.dp).size(18.dp),
                )
            }

            if (video.durationMs != null && video.durationMs > 0) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = Color.Black.copy(alpha = 0.68f),
                    modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp),
                ) {
                    Text(
                        text = formatDuration(video.durationMs),
                        style = MaterialTheme.typography.labelSmall.copy(
                            letterSpacing = 0.4.sp,
                            fontWeight = FontWeight.Medium,
                        ),
                        color = Color(0xFFF2EEE7),
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }

            if (resumeFraction > 0.001f) {
                ProgressBar(
                    progress = resumeFraction,
                    modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
                )
            }
        }

        Column(
            modifier = Modifier.padding(start = 11.dp, end = 11.dp, top = 9.dp, bottom = 10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = video.title,
                style = MaterialTheme.typography.titleSmall,
                color = Ink,
                maxLines = 2,
                minLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = meta,
                    style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.3.sp, fontSize = 10.sp),
                    color = if (video.fileStatus == "missing") Danger else TextMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (video.markerCount > 0) {
                    Text(
                        text = "${video.markerCount} mark${if (video.markerCount == 1) "" else "s"}",
                        style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.2.sp, fontSize = 10.sp),
                        color = Amber.copy(alpha = 0.85f),
                        maxLines = 1,
                    )
                }
            }
            Spacer(Modifier.height(1.dp))
            Text(
                text = tagLine,
                style = MaterialTheme.typography.bodySmall,
                color = AmberSoft.copy(alpha = 0.82f),
                maxLines = 1,
                minLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
