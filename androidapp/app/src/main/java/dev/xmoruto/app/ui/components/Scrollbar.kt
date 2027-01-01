package dev.xmoruto.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.Line
import kotlin.math.roundToInt

@Composable
private fun ScrollbarCore(
    progress: Float,
    thumbFraction: Float,
    onScrollByProgress: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    var trackHeight by remember { mutableIntStateOf(0) }
    var dragging by remember { mutableStateOf(false) }
    var dragProgress by remember { mutableFloatStateOf(0f) }
    val currentProgress by rememberUpdatedState(progress)
    val currentOnScrollBy by rememberUpdatedState(onScrollByProgress)
    val density = LocalDensity.current

    if (thumbFraction >= 0.999f) {
        return
    }

    val thumbFractionClamped = thumbFraction.coerceIn(0.05f, 1f)
    val minThumbPx = with(density) { 36.dp.toPx() }
    val thumbHeightPx = (trackHeight * thumbFractionClamped)
        .coerceAtLeast(minThumbPx)
        .coerceAtMost(trackHeight.toFloat().coerceAtLeast(1f))
    val usablePx = (trackHeight - thumbHeightPx).coerceAtLeast(1f)

    val shownProgress = (if (dragging) dragProgress else progress).coerceIn(0f, 1f)
    val thumbTopPx = usablePx * shownProgress

    Box(
        modifier = modifier
            .width(24.dp)
            .fillMaxHeight()
            .onSizeChanged { trackHeight = it.height }
            .pointerInput(trackHeight, thumbFractionClamped) {
                detectDragGestures(
                    onDragStart = { offset ->
                        val target = ((offset.y - thumbHeightPx / 2f) / usablePx).coerceIn(0f, 1f)
                        val delta = target - currentProgress
                        dragging = true
                        dragProgress = target
                        if (delta != 0f) currentOnScrollBy(delta)
                    },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        val next = (dragProgress + dragAmount.y / usablePx).coerceIn(0f, 1f)
                        val delta = next - dragProgress
                        dragProgress = next
                        if (delta != 0f) currentOnScrollBy(delta)
                    },
                    onDragEnd = { dragging = false },
                    onDragCancel = { dragging = false },
                )
            },
        contentAlignment = Alignment.TopCenter,
    ) {
        Box(
            modifier = Modifier
                .width(4.dp)
                .fillMaxHeight()
                .clip(RoundedCornerShape(50))
                .background(Line.copy(alpha = 0.7f)),
        )
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .offset { IntOffset(0, thumbTopPx.roundToInt()) }
                .width(6.dp)
                .height(with(density) { thumbHeightPx.toDp() })
                .clip(RoundedCornerShape(50))
                .background(Amber.copy(alpha = 0.92f)),
        )
    }
}

@Composable
fun GridScrollbar(
    state: LazyGridState,
    modifier: Modifier = Modifier,
) {
    val layoutInfo = state.layoutInfo
    val total = layoutInfo.totalItemsCount
    val visible = layoutInfo.visibleItemsInfo
    val viewport = (layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset).coerceAtLeast(1)
    val avgSize = if (visible.isEmpty()) 0f else visible.sumOf { it.size.height }.toFloat() / visible.size
    val minTop = visible.minOfOrNull { it.offset.y }
    val maxBottom = visible.maxOfOrNull { it.offset.y + it.size.height }
    val maxIndex = visible.maxOfOrNull { it.index }

    val scrollPos = if (minTop == null) 0f else (layoutInfo.viewportStartOffset - minTop).toFloat().coerceAtLeast(0f)
    val contentHeight = if (maxBottom == null || maxIndex == null) {
        0f
    } else {
        scrollPos + (maxBottom - layoutInfo.viewportStartOffset).toFloat() + avgSize * (total - 1 - maxIndex)
    }
    val scrollable = (contentHeight - viewport.toFloat()).coerceAtLeast(0f)
    val thumbFraction = if (total == 0 || contentHeight <= viewport || scrollable <= 0f) {
        1f
    } else {
        (viewport / contentHeight).coerceIn(0.05f, 1f)
    }
    val progress = if (scrollable <= 0f) 0f else (scrollPos / scrollable).coerceIn(0f, 1f)

    ScrollbarCore(
        progress = progress,
        thumbFraction = thumbFraction,
        onScrollByProgress = { delta -> state.dispatchRawDelta(delta * scrollable) },
        modifier = modifier,
    )
}

@Composable
fun ListScrollbar(
    state: LazyListState,
    modifier: Modifier = Modifier,
) {
    val layoutInfo = state.layoutInfo
    val total = layoutInfo.totalItemsCount
    val visible = layoutInfo.visibleItemsInfo
    val viewport = (layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset).coerceAtLeast(1)
    val avgSize = if (visible.isEmpty()) 0f else visible.sumOf { it.size }.toFloat() / visible.size
    val minTop = visible.minOfOrNull { it.offset }
    val maxBottom = visible.maxOfOrNull { it.offset + it.size }
    val maxIndex = visible.maxOfOrNull { it.index }

    val scrollPos = if (minTop == null) 0f else (layoutInfo.viewportStartOffset - minTop).toFloat().coerceAtLeast(0f)
    val contentHeight = if (maxBottom == null || maxIndex == null) {
        0f
    } else {
        scrollPos + (maxBottom - layoutInfo.viewportStartOffset).toFloat() + avgSize * (total - 1 - maxIndex)
    }
    val scrollable = (contentHeight - viewport.toFloat()).coerceAtLeast(0f)
    val thumbFraction = if (total == 0 || contentHeight <= viewport || scrollable <= 0f) {
        1f
    } else {
        (viewport / contentHeight).coerceIn(0.05f, 1f)
    }
    val progress = if (scrollable <= 0f) 0f else (scrollPos / scrollable).coerceIn(0f, 1f)

    ScrollbarCore(
        progress = progress,
        thumbFraction = thumbFraction,
        onScrollByProgress = { delta -> state.dispatchRawDelta(delta * scrollable) },
        modifier = modifier,
    )
}
