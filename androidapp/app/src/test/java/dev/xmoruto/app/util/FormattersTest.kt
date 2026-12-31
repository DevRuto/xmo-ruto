package dev.xmoruto.app.util

import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant

class FormattersTest {
    @Test
    fun formatsDurations() {
        assertEquals("--:--", formatDuration(null))
        assertEquals("0:00", formatDuration(0))
        assertEquals("0:01", formatDuration(500))
        assertEquals("1:05", formatDuration(65_000))
        assertEquals("1:00:05", formatDuration(3_605_000))
        assertEquals("0:00", formatSeekOffset(0))
        assertEquals("+0:15", formatSeekOffset(15_000))
        assertEquals("-1:05", formatSeekOffset(-65_000))
        assertEquals("+1:00:05", formatSeekOffset(3_605_000))
    }

    @Test
    fun formatsBytesAndBitrates() {
        assertEquals("—", formatBytes(null))
        assertEquals("900 B", formatBytes(900))
        assertEquals("1.5 KB", formatBytes(1536))
        assertEquals("1.0 MB", formatBytes(1_048_576))
        assertEquals("2.0 GB", formatBytes(2_147_483_648))
        assertEquals("—", formatBitrate(null))
        assertEquals("850 kbps", formatBitrate(850_000))
        assertEquals("4.2 Mbps", formatBitrate(4_200_000))
    }

    @Test
    fun formatsRecordedTimestampsAsUtcWallClock() {
        assertEquals("Dec 31, 2026, 6:36 AM", formatRecorded("2026-12-31T06:36:00.000Z"))
        assertEquals("Dec 31, 2026", formatRecorded("2026-12-31T23:59:00.000Z", dateOnly = true))
        assertEquals("Feb 5, 2024", formatRecorded("2024-02-05", dateOnly = true))
        assertEquals("", formatRecorded(null))
        assertEquals("", formatRecorded("garbage"))
    }

    @Test
    fun formatsRelativeTimes() {
        val now = Instant.parse("2026-12-31T12:00:00Z")
        assertEquals("just now", formatRelative("2026-12-31T11:59:30Z", now))
        assertEquals("5m ago", formatRelative("2026-12-31T11:55:00Z", now))
        assertEquals("3h ago", formatRelative("2026-12-31T09:00:00Z", now))
        assertEquals("2d ago", formatRelative("2026-12-29T12:00:00Z", now))
        assertEquals("Nov 1, 2026", formatRelative("2026-11-01T12:00:00Z", now))
        assertEquals("—", formatRelative(null, now))
    }

    @Test
    fun formatsCountsHoursAndTechnicalLabels() {
        assertEquals("1,234", formatCount(1234))
        assertEquals("0", formatHours(0.0))
        assertEquals("12.5", formatHours(12.5))
        assertEquals("100", formatHours(100.0))
        assertEquals("12", formatHours(12.0))
        assertEquals("1920×1080", resolutionLabel(1920, 1080))
        assertEquals("", resolutionLabel(null, 1080))
        assertEquals("60", formatFps(60.0))
        assertEquals("29.97", formatFps(29.97))
        assertEquals("", formatFps(null))
    }
}
