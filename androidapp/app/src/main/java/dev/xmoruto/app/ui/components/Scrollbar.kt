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
    onDragProgress: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    var trackHeight by remember { mutableIntStateOf(0) }
    var dragging by remember { mutableStateOf(false) }
    var dragProgress by remember { mutableFloatStateOf(0f) }
    val currentProgress by rememberUpdatedState(progress)
    val currentOnDragProgress by rememberUpdatedState(onDragProgress)
    val density = LocalDensity.current

    if (thumbFraction >= 0.999f) {
        return
    }

    val thumbFractionClamped = thumbFraction.coerceIn(0.0001f, 1f)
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
                var grabOffset = 0f
                detectDragGestures(
                    onDragStart = { offset ->
                        val top = usablePx * currentProgress.coerceIn(0f, 1f)
                        grabOffset = if (offset.y in top..(top + thumbHeightPx)) {
                            offset.y - top
                        } else {
                            thumbHeightPx / 2f
                        }
                        val target = ((offset.y - grabOffset) / usablePx).coerceIn(0f, 1f)
                        dragging = true
                        dragProgress = target
                        currentOnDragProgress(target)
                    },
                    onDrag = { change, dragAmount ->
                        change.consume()
                        val next = (dragProgress + dragAmount.y / usablePx).coerceIn(0f, 1f)
                        if (next != dragProgress) {
                            dragProgress = next
                            currentOnDragProgress(next)
                        }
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
    if (total == 0 || visible.isEmpty()) return
    val viewport = (layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset).coerceAtLeast(1)
    val columns = layoutInfo.maxSpan.coerceAtLeast(1)
    val spacing = layoutInfo.mainAxisItemSpacing.coerceAtLeast(0)
    val cardItems = if (columns > 1) visible.filter { it.span < columns } else visible
    val sample = if (cardItems.isNotEmpty()) cardItems else visible
    val avgSize = sample.sumOf { it.size.height }.toFloat() / sample.size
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

    ScrollbarCore(
        progress = progress,
        thumbFraction = thumbFraction,
        onDragProgress = { target ->
            val targetVirtual = target * scrollableItems
            val index = targetVirtual.toInt().coerceIn(0, total - 1)
            val fraction = (targetVirtual - index).coerceIn(0f, 1f)
            val offset = (fraction / columns * avgSize).roundToInt()
            state.requestScrollToItem(index, offset)
        },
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
    if (total == 0 || visible.isEmpty()) return
    val viewport = (layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset).coerceAtLeast(1)
    val spacing = layoutInfo.mainAxisItemSpacing.coerceAtLeast(0)
    val avgSize = visible.sumOf { it.size }.toFloat() / visible.size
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

    ScrollbarCore(
        progress = progress,
        thumbFraction = thumbFraction,
        onDragProgress = { target ->
            val targetVirtual = target * scrollableItems
            val index = targetVirtual.toInt().coerceIn(0, total - 1)
            val fraction = (targetVirtual - index).coerceIn(0f, 1f)
            val offset = (fraction * avgSize).roundToInt()
            state.requestScrollToItem(index, offset)
        },
        modifier = modifier,
    )
}
