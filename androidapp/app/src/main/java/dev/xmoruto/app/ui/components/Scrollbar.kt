package dev.xmoruto.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.Line
import kotlin.math.max
import kotlin.math.roundToInt

private val TouchStripWidth = 40.dp
private val GrabberWidth = 32.dp
private val MinThumbLength = 36.dp
private val MinGrabberLength = 48.dp
private val MaxGrabberLength = 96.dp
private val TrackThickness = 4.dp
private val ThumbThickness = 6.dp
private val VisualCenterFromEnd = 12.dp

private data class GridMetrics(
    val progress: Float = 0f,
    val thumbFraction: Float = 1f,
    val total: Int = 0,
    val columns: Int = 1,
    val avgSize: Int = 1,
    val scrollableItems: Float = 0f,
)

private data class ListMetrics(
    val progress: Float = 0f,
    val thumbFraction: Float = 1f,
    val total: Int = 0,
    val avgSize: Int = 1,
    val scrollableItems: Float = 0f,
)

private fun gridMetrics(state: LazyGridState): GridMetrics {
    val layoutInfo = state.layoutInfo
    val total = layoutInfo.totalItemsCount
    val visible = layoutInfo.visibleItemsInfo
    if (total == 0 || visible.isEmpty()) return GridMetrics(total = total)

    val viewport = (layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset).coerceAtLeast(1)
    val columns = layoutInfo.maxSpan.coerceAtLeast(1)
    val spacing = layoutInfo.mainAxisItemSpacing.coerceAtLeast(0)
    val cardItems = if (columns > 1) visible.filter { it.span < columns } else visible
    val sample = if (cardItems.isNotEmpty()) cardItems else visible
    val avgSize = (sample.sumOf { it.size.height }.toFloat() / sample.size).coerceAtLeast(1f)
    val avgRow = (avgSize + spacing).coerceAtLeast(1f)
    val visibleRows = ((viewport + spacing) / avgRow).coerceAtLeast(1f)
    val visibleItems = (visibleRows * columns).coerceAtMost(total.toFloat()).coerceAtLeast(1f)
    val scrollableItems = (total - visibleItems).coerceAtLeast(0f)
    val thumbFraction = if (scrollableItems <= 0f) 1f else (visibleItems / total).coerceIn(0f, 1f)

    val firstIndex = state.firstVisibleItemIndex.coerceIn(0, (total - 1).coerceAtLeast(0))
    val firstItem = visible.firstOrNull { it.index == firstIndex }
    val firstSize = (firstItem?.size?.height ?: avgSize.roundToInt()).coerceAtLeast(1)
    val inItem = if (firstItem == null) {
        0f
    } else {
        (state.firstVisibleItemScrollOffset.toFloat() / firstSize).coerceIn(0f, 1f)
    }
    val virtualPos = firstIndex + inItem * columns
    val progress = if (scrollableItems <= 0f) 0f else (virtualPos / scrollableItems).coerceIn(0f, 1f)

    return GridMetrics(
        progress = progress,
        thumbFraction = thumbFraction,
        total = total,
        columns = columns,
        avgSize = avgSize.roundToInt().coerceAtLeast(1),
        scrollableItems = scrollableItems,
    )
}

private fun listMetrics(state: LazyListState): ListMetrics {
    val layoutInfo = state.layoutInfo
    val total = layoutInfo.totalItemsCount
    val visible = layoutInfo.visibleItemsInfo
    if (total == 0 || visible.isEmpty()) return ListMetrics(total = total)

    val viewport = (layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset).coerceAtLeast(1)
    val spacing = layoutInfo.mainAxisItemSpacing.coerceAtLeast(0)
    val avgSize = (visible.sumOf { it.size }.toFloat() / visible.size).coerceAtLeast(1f)
    val avgRow = (avgSize + spacing).coerceAtLeast(1f)
    val visibleItems = ((viewport + spacing) / avgRow)
        .coerceAtLeast(1f)
        .coerceAtMost(total.toFloat())
    val scrollableItems = (total - visibleItems).coerceAtLeast(0f)
    val thumbFraction = if (scrollableItems <= 0f) 1f else (visibleItems / total).coerceIn(0f, 1f)

    val firstIndex = state.firstVisibleItemIndex.coerceIn(0, (total - 1).coerceAtLeast(0))
    val firstItem = visible.firstOrNull { it.index == firstIndex }
    val firstSize = (firstItem?.size ?: avgSize.roundToInt()).coerceAtLeast(1)
    val inItem = if (firstItem == null) {
        0f
    } else {
        (state.firstVisibleItemScrollOffset.toFloat() / firstSize).coerceIn(0f, 1f)
    }
    val virtualPos = firstIndex + inItem
    val progress = if (scrollableItems <= 0f) 0f else (virtualPos / scrollableItems).coerceIn(0f, 1f)

    return ListMetrics(
        progress = progress,
        thumbFraction = thumbFraction,
        total = total,
        avgSize = avgSize.roundToInt().coerceAtLeast(1),
        scrollableItems = scrollableItems,
    )
}

private fun scrollGridToProgress(state: LazyGridState, metrics: GridMetrics, target: Float) {
    if (metrics.total <= 0 || metrics.scrollableItems <= 0f) return
    val targetVirtual = target * metrics.scrollableItems
    val index = targetVirtual.toInt().coerceIn(0, metrics.total - 1)
    val fraction = (targetVirtual - index).coerceIn(0f, 1f)
    val offset = (fraction / metrics.columns * metrics.avgSize).roundToInt()
    state.requestScrollToItem(index, offset)
}

private fun scrollListToProgress(state: LazyListState, metrics: ListMetrics, target: Float) {
    if (metrics.total <= 0 || metrics.scrollableItems <= 0f) return
    val targetVirtual = target * metrics.scrollableItems
    val index = targetVirtual.toInt().coerceIn(0, metrics.total - 1)
    val fraction = (targetVirtual - index).coerceIn(0f, 1f)
    val offset = (fraction * metrics.avgSize).roundToInt()
    state.requestScrollToItem(index, offset)
}

private fun thumbLengthPx(trackHeight: Float, fraction: Float, minLengthPx: Float): Float {
    if (trackHeight <= 0f) return 1f
    return (trackHeight * fraction.coerceIn(0.0001f, 1f))
        .coerceAtLeast(minLengthPx)
        .coerceAtMost(trackHeight)
}

private fun grabberLengthPx(
    thumbLength: Float,
    trackHeight: Float,
    minLengthPx: Float,
    maxLengthPx: Float,
): Float {
    if (trackHeight <= 0f) return 1f
    return max(thumbLength, minLengthPx)
        .coerceAtMost(maxLengthPx)
        .coerceAtMost(trackHeight)
}

private fun grabberTopPx(
    trackHeight: Float,
    thumbLength: Float,
    grabberLength: Float,
    progress: Float,
): Float {
    val usable = (trackHeight - thumbLength).coerceAtLeast(1f)
    val thumbTop = usable * progress.coerceIn(0f, 1f)
    return (thumbTop + thumbLength / 2f - grabberLength / 2f)
        .coerceIn(0f, (trackHeight - grabberLength).coerceAtLeast(0f))
}

@Composable
private fun Scrollbar(
    progress: () -> Float,
    thumbFraction: () -> Float,
    onDragProgress: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    val currentProgress by rememberUpdatedState(progress)
    val currentThumbFraction by rememberUpdatedState(thumbFraction)
    val currentOnDragProgress by rememberUpdatedState(onDragProgress)
    val scrollable by remember { derivedStateOf { currentThumbFraction() < 0.999f } }
    if (!scrollable) return

    val density = LocalDensity.current
    val minThumbPx = with(density) { MinThumbLength.toPx() }
    val minGrabberPx = with(density) { MinGrabberLength.toPx() }
    val maxGrabberPx = with(density) { MaxGrabberLength.toPx() }
    val grabberWidthPx = with(density) { GrabberWidth.roundToPx() }
    val visualCenterFromEndPx = with(density) { VisualCenterFromEnd.toPx() }
    val trackThicknessPx = with(density) { TrackThickness.toPx() }
    val thumbThicknessPx = with(density) { ThumbThickness.toPx() }

    var trackHeight by remember { mutableIntStateOf(0) }
    var dragging by remember { mutableStateOf(false) }
    var dragProgress by remember { mutableFloatStateOf(0f) }
    var dragAnchorTop by remember { mutableFloatStateOf(0f) }
    var dragAnchorHeight by remember { mutableIntStateOf(0) }

    Box(
        modifier = modifier
            .width(TouchStripWidth)
            .fillMaxHeight()
            .onSizeChanged { trackHeight = it.height },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val fraction = currentThumbFraction()
            if (fraction >= 0.999f) return@Canvas
            val height = size.height
            if (height <= 0f) return@Canvas

            val thumbLength = thumbLengthPx(height, fraction, minThumbPx)
            val usable = (height - thumbLength).coerceAtLeast(1f)
            val shown = (if (dragging) dragProgress else currentProgress()).coerceIn(0f, 1f)
            val thumbTop = usable * shown
            val centerX = size.width - visualCenterFromEndPx

            drawRoundRect(
                color = Line.copy(alpha = 0.7f),
                topLeft = Offset(centerX - trackThicknessPx / 2f, 0f),
                size = Size(trackThicknessPx, height),
                cornerRadius = CornerRadius(trackThicknessPx / 2f),
            )
            drawRoundRect(
                color = Amber.copy(alpha = 0.92f),
                topLeft = Offset(centerX - thumbThicknessPx / 2f, thumbTop),
                size = Size(thumbThicknessPx, thumbLength),
                cornerRadius = CornerRadius(thumbThicknessPx / 2f),
            )
        }

        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .offset {
                    if (dragging) {
                        IntOffset(0, dragAnchorTop.roundToInt())
                    } else {
                        val height = trackHeight.toFloat()
                        if (height <= 0f) {
                            IntOffset.Zero
                        } else {
                            val thumbLength = thumbLengthPx(height, currentThumbFraction(), minThumbPx)
                            val grabberLength = grabberLengthPx(
                                thumbLength = thumbLength,
                                trackHeight = height,
                                minLengthPx = minGrabberPx,
                                maxLengthPx = maxGrabberPx,
                            )
                            val top = grabberTopPx(
                                trackHeight = height,
                                thumbLength = thumbLength,
                                grabberLength = grabberLength,
                                progress = currentProgress(),
                            )
                            IntOffset(0, top.roundToInt())
                        }
                    }
                }
                .layout { measurable, constraints ->
                    val width = constraints.maxWidth.coerceAtMost(grabberWidthPx).coerceAtLeast(1)
                    val height = constraints.maxHeight.coerceAtLeast(1).toFloat()
                    val grabberHeight = if (dragging) {
                        dragAnchorHeight
                    } else {
                        val thumbLength = thumbLengthPx(height, currentThumbFraction(), minThumbPx)
                        grabberLengthPx(
                            thumbLength = thumbLength,
                            trackHeight = height,
                            minLengthPx = minGrabberPx,
                            maxLengthPx = maxGrabberPx,
                        ).roundToInt()
                    }.coerceIn(1, constraints.maxHeight.coerceAtLeast(1))
                    val placeable = measurable.measure(Constraints.fixed(width, grabberHeight))
                    layout(width, grabberHeight) {
                        placeable.place(0, 0)
                    }
                }
                .systemGestureExclusion()
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        val height = trackHeight.toFloat()
                        if (height <= 0f) return@awaitEachGesture

                        val thumbLength = thumbLengthPx(height, currentThumbFraction(), minThumbPx)
                        val usable = (height - thumbLength).coerceAtLeast(1f)
                        val progress = currentProgress().coerceIn(0f, 1f)
                        val thumbTop = usable * progress
                        val grabberLength = grabberLengthPx(
                            thumbLength = thumbLength,
                            trackHeight = height,
                            minLengthPx = minGrabberPx,
                            maxLengthPx = maxGrabberPx,
                        )
                        val grabberTop = grabberTopPx(
                            trackHeight = height,
                            thumbLength = thumbLength,
                            grabberLength = grabberLength,
                            progress = progress,
                        )
                        val localThumbTop = thumbTop - grabberTop
                        val downY = down.position.y
                        val onThumb = downY >= localThumbTop && downY <= localThumbTop + thumbLength
                        val grabOffset = if (onThumb) downY - localThumbTop else thumbLength / 2f
                        val target = ((downY + grabberTop - grabOffset) / usable).coerceIn(0f, 1f)

                        dragAnchorTop = grabberTop
                        dragAnchorHeight = grabberLength.roundToInt().coerceAtMost(trackHeight.coerceAtLeast(1))
                        dragging = true
                        dragProgress = target
                        currentOnDragProgress(target)
                        down.consume()

                        try {
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) break
                                val delta = change.positionChange().y
                                if (delta != 0f) {
                                    val next = (dragProgress + delta / usable).coerceIn(0f, 1f)
                                    if (next != dragProgress) {
                                        dragProgress = next
                                        currentOnDragProgress(next)
                                    }
                                }
                                change.consume()
                            }
                        } finally {
                            dragging = false
                        }
                    }
                },
        )
    }
}

@Composable
fun GridScrollbar(
    state: LazyGridState,
    modifier: Modifier = Modifier,
) {
    val metrics = remember(state) { derivedStateOf { gridMetrics(state) } }
    Scrollbar(
        progress = { metrics.value.progress },
        thumbFraction = { metrics.value.thumbFraction },
        onDragProgress = { target -> scrollGridToProgress(state, metrics.value, target) },
        modifier = modifier,
    )
}

@Composable
fun ListScrollbar(
    state: LazyListState,
    modifier: Modifier = Modifier,
) {
    val metrics = remember(state) { derivedStateOf { listMetrics(state) } }
    Scrollbar(
        progress = { metrics.value.progress },
        thumbFraction = { metrics.value.thumbFraction },
        onDragProgress = { target -> scrollListToProgress(state, metrics.value, target) },
        modifier = modifier,
    )
}
