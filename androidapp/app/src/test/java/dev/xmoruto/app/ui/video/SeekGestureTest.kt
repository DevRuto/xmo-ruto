package dev.xmoruto.app.ui.video

import org.junit.Assert.assertEquals
import org.junit.Test

class SeekGestureTest {
    @Test
    fun mapsFullWidthDragToFixedSeekWindow() {
        assertEquals(90_000L, seekTargetForDrag(0L, 400f, 400, 600_000L))
        assertEquals(145_000L, seekTargetForDrag(100_000L, 200f, 400, 600_000L))
        assertEquals(55_000L, seekTargetForDrag(100_000L, -200f, 400, 600_000L))
    }

    @Test
    fun clampsTargetToDurationAndStart() {
        assertEquals(0L, seekTargetForDrag(5_000L, -400f, 400, 600_000L))
        assertEquals(600_000L, seekTargetForDrag(590_000L, 400f, 400, 600_000L))
        assertEquals(590_000L, seekTargetForDrag(590_000L, 0f, 400, 600_000L))
    }

    @Test
    fun handlesUnknownDurationOrWidth() {
        assertEquals(0L, seekTargetForDrag(12_000L, 100f, 400, 0L))
        assertEquals(12_000L, seekTargetForDrag(12_000L, 100f, 0, 600_000L))
        assertEquals(0L, seekTargetForDrag(0L, 100f, 400, -1L))
    }

    @Test
    fun respectsCustomSeekWindow() {
        assertEquals(15_000L, seekTargetForDrag(0L, 100f, 400, 600_000L, fullWidthSeekMs = 60_000L))
    }

    @Test
    fun doubleTapOffsetsClampToClipBounds() {
        assertEquals(15_000L, seekTargetForOffset(5_000L, DOUBLE_TAP_SEEK_MS, 600_000L))
        assertEquals(0L, seekTargetForOffset(5_000L, -DOUBLE_TAP_SEEK_MS, 600_000L))
        assertEquals(600_000L, seekTargetForOffset(595_000L, DOUBLE_TAP_SEEK_MS, 600_000L))
        assertEquals(585_000L, seekTargetForOffset(595_000L, -DOUBLE_TAP_SEEK_MS, 600_000L))
        assertEquals(0L, seekTargetForOffset(0L, DOUBLE_TAP_SEEK_MS, 0L))
    }

    @Test
    fun classifiesDoubleTapRegions() {
        assertEquals(DoubleTapRegion.REWIND, classifyDoubleTap(10f, 300f))
        assertEquals(DoubleTapRegion.CENTER, classifyDoubleTap(150f, 300f))
        assertEquals(DoubleTapRegion.FORWARD, classifyDoubleTap(290f, 300f))
        assertEquals(DoubleTapRegion.CENTER, classifyDoubleTap(10f, 0f))
    }

    @Test
    fun classifiesHorizontalAndSideVerticalDrags() {
        assertEquals(PlayerDragMode.SEEK, classifyPlayerDrag(150f, 400f, dx = 60f, dy = 10f))
        assertEquals(PlayerDragMode.BRIGHTNESS, classifyPlayerDrag(20f, 400f, dx = 5f, dy = 60f))
        assertEquals(PlayerDragMode.VOLUME, classifyPlayerDrag(380f, 400f, dx = 5f, dy = 60f))
        assertEquals(PlayerDragMode.NONE, classifyPlayerDrag(200f, 400f, dx = 5f, dy = 60f))
        assertEquals(PlayerDragMode.NONE, classifyPlayerDrag(200f, 400f, dx = 30f, dy = 30f))
    }

    @Test
    fun verticalDragAdjustsLevelAndClamps() {
        assertEquals(0.75f, verticalLevelTarget(0.5f, -100f, 400), 0.0001f)
        assertEquals(0.25f, verticalLevelTarget(0.5f, 100f, 400), 0.0001f)
        assertEquals(1f, verticalLevelTarget(0.9f, -100f, 400), 0.0001f)
        assertEquals(0f, verticalLevelTarget(0.1f, 100f, 400), 0.0001f)
        assertEquals(0.5f, verticalLevelTarget(0.5f, 100f, 0), 0.0001f)
    }

    @Test
    fun momentumRangeIsCappedByWidthAndClipEnds() {
        assertEquals(0..480, momentumPxRange(100_000L, 600_000L, 1_200f, 400))
        assertEquals(0..200, momentumPxRange(100_000L, 600_000L, 500f, 400))
        assertEquals(0..500, momentumPxRange(100_000L, 600_000L, 4_000f, 400))
        assertEquals(-44..0, momentumPxRange(10_000L, 600_000L, -1_200f, 400))
        assertEquals(0..22, momentumPxRange(595_000L, 600_000L, 1_200f, 400))
        assertEquals((IntRange.EMPTY), momentumPxRange(600_000L, 600_000L, 1_200f, 400))
        assertEquals((IntRange.EMPTY), momentumPxRange(0L, 600_000L, -1_200f, 400))
        assertEquals((IntRange.EMPTY), momentumPxRange(100_000L, 600_000L, 0f, 400))
        assertEquals((IntRange.EMPTY), momentumPxRange(100_000L, 0L, 1_200f, 400))
        assertEquals((IntRange.EMPTY), momentumPxRange(100_000L, 600_000L, 1_200f, 0))
    }
}
