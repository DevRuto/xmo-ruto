package dev.xmoruto.app.ui.creators

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import coil3.compose.AsyncImage
import dev.xmoruto.app.data.CreatorDto
import dev.xmoruto.app.data.creatorImageUrl
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.GridScrollbar
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.SectionLabel
import dev.xmoruto.app.ui.components.XmoChip
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.Gold
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Mint
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatBytes
import dev.xmoruto.app.util.formatCount

private enum class CreatorSort(val label: String) {
    ALPHABET("Alphabet"),
    ADDED("Date added"),
    COUNT("Video count"),
    RATING("Rating"),
    SIZE("Total size"),
}

private enum class CreatorRatingFilter(val label: String) {
    ANY("Any rating"),
    UNRATED("Unrated"),
    ONE_PLUS("1+ stars"),
    TWO_PLUS("2+ stars"),
    THREE_PLUS("3+ stars"),
    FOUR_PLUS("4+ stars"),
    FIVE("5 stars"),
}

private fun CreatorRatingFilter.matches(rating: Int): Boolean = when (this) {
    CreatorRatingFilter.ANY -> true
    CreatorRatingFilter.UNRATED -> rating == 0
    CreatorRatingFilter.ONE_PLUS -> rating >= 1
    CreatorRatingFilter.TWO_PLUS -> rating >= 2
    CreatorRatingFilter.THREE_PLUS -> rating >= 3
    CreatorRatingFilter.FOUR_PLUS -> rating >= 4
    CreatorRatingFilter.FIVE -> rating >= 5
}

private enum class CreatorMisakaFilter(val label: String) {
    ANY("All"),
    ONLY("Only on Misaka"),
    NOT_ONLY("Not only on Misaka"),
}

private fun CreatorMisakaFilter.matches(creator: CreatorDto): Boolean {
    val total = creator.videoCount ?: 0
    val onMisaka = creator.misakaVideoCount ?: 0
    val onlyMisaka = total > 0 && onMisaka >= total
    return when (this) {
        CreatorMisakaFilter.ANY -> true
        CreatorMisakaFilter.ONLY -> onlyMisaka
        CreatorMisakaFilter.NOT_ONLY -> !onlyMisaka
    }
}

private fun compareCreators(a: CreatorDto, b: CreatorDto, sort: CreatorSort): Int {
    val result = when (sort) {
        CreatorSort.ALPHABET -> a.name.compareTo(b.name, ignoreCase = true)
        CreatorSort.ADDED -> a.createdAt.compareTo(b.createdAt)
        CreatorSort.COUNT -> (a.videoCount ?: 0).compareTo(b.videoCount ?: 0)
        CreatorSort.RATING -> a.rating.compareTo(b.rating)
        CreatorSort.SIZE -> (a.totalSizeBytes ?: 0L).compareTo(b.totalSizeBytes ?: 0L)
    }
    if (result != 0) return result
    val byName = a.name.compareTo(b.name, ignoreCase = true)
    return if (byName != 0) byName else a.id.compareTo(b.id)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CreatorsScreen(
    state: CreatorsUiState,
    baseUrl: String,
    onRefresh: () -> Unit,
    onRateCreator: (Long, Int) -> Unit,
    onOpenCreator: (Long) -> Unit,
) {
    var query by rememberSaveable { mutableStateOf("") }
    var sort by rememberSaveable { mutableStateOf(CreatorSort.COUNT) }
    var ascending by rememberSaveable { mutableStateOf(false) }
    var ratingFilter by rememberSaveable { mutableStateOf(CreatorRatingFilter.ANY) }
    var misakaFilter by rememberSaveable { mutableStateOf(CreatorMisakaFilter.ANY) }
    var showJav by rememberSaveable { mutableStateOf(true) }
    val filtered = remember(state.creators, query, ratingFilter, misakaFilter, showJav, sort, ascending) {
        val needle = query.trim().lowercase()
        state.creators
            .filter { creator ->
                (needle.isEmpty() || creator.name.lowercase().contains(needle)) &&
                    ratingFilter.matches(creator.rating) &&
                    misakaFilter.matches(creator) &&
                    (showJav || (creator.javVideoCount ?: 0) == 0)
            }
            .sortedWith { a, b ->
                val result = compareCreators(a, b, sort)
                if (ascending) result else -result
            }
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { onRefresh() }

    val gridState = rememberLazyGridState()
    Box(modifier = Modifier.fillMaxSize().background(Surface0)) {
        LazyVerticalGrid(
            columns = GridCells.Adaptive(minSize = 148.dp),
            state = gridState,
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 22.dp, bottom = 28.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
        item(key = "header", span = { GridItemSpan(maxLineSpan) }) {
            ScreenHeader(
                kicker = "XMO-RUTO / CREATORS",
                title = "Creators",
                subtitle = "People, channels and groups from the same catalog as the webapp.",
            )
        }
        item(key = "search", span = { GridItemSpan(maxLineSpan) }) {
            CreatorSearchField(
                value = query,
                onValueChange = { query = it.take(80) },
                onClear = { query = "" },
            )
        }
        item(key = "controls", span = { GridItemSpan(maxLineSpan) }) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SectionLabel("Sort")
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CreatorSort.entries.forEach { option ->
                        XmoChip(
                            label = option.label,
                            selected = sort == option,
                            onClick = {
                                sort = option
                                ascending = option == CreatorSort.ALPHABET
                            },
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    XmoChip(
                        label = "Ascending",
                        selected = ascending,
                        onClick = { ascending = true },
                    )
                    XmoChip(
                        label = "Descending",
                        selected = !ascending,
                        onClick = { ascending = false },
                    )
                }
                SectionLabel("Rating")
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CreatorRatingFilter.entries.forEach { option ->
                        XmoChip(
                            label = option.label,
                            selected = ratingFilter == option,
                            onClick = { ratingFilter = option },
                        )
                    }
                }
                SectionLabel("Misaka")
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CreatorMisakaFilter.entries.forEach { option ->
                        XmoChip(
                            label = option.label,
                            selected = misakaFilter == option,
                            onClick = { misakaFilter = option },
                        )
                    }
                }
                SectionLabel("Category")
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    XmoChip(
                        label = "JAV",
                        selected = showJav,
                        onClick = { showJav = !showJav },
                    )
                }
            }
        }
        item(key = "status", span = { GridItemSpan(maxLineSpan) }) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                MonoLabel(
                    text = "${formatCount(filtered.size)} creator${if (filtered.size == 1) "" else "s"}" +
                        if (query.isNotBlank()) " matching “${query.trim()}”" else "",
                    color = TextFaint,
                )
                if (state.loading || state.refreshing) {
                    CircularProgressIndicator(
                        color = Amber,
                        strokeWidth = 1.8.dp,
                        modifier = Modifier.size(12.dp),
                    )
                }
            }
        }

        if (state.error != null) {
            item(key = "error", span = { GridItemSpan(maxLineSpan) }) {
                ErrorBanner(message = state.error, onRetry = onRefresh)
            }
        }

        if (state.loading && state.creators.isEmpty()) {
            item(key = "loading", span = { GridItemSpan(maxLineSpan) }) {
                Box(Modifier.fillMaxWidth().height(240.dp)) { LoadingPane() }
            }
        } else if (state.creators.isEmpty()) {
            item(key = "empty", span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(
                    icon = Icons.Rounded.People,
                    title = "No creators yet",
                    description = "Creators are people, channels or groups. Add them from a video in the webapp or accept performers from the review queue.",
                    actionLabel = "Refresh",
                    onAction = onRefresh,
                )
            }
        } else if (filtered.isEmpty()) {
            item(key = "no-match", span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(
                    icon = Icons.Rounded.People,
                    title = if (query.isNotBlank()) "No creators match “${query.trim()}”" else "No creators match these filters",
                    description = "Try a different name, rating, Misaka or JAV filter, or clear the search.",
                    actionLabel = "Clear filters",
                    onAction = {
                        query = ""
                        ratingFilter = CreatorRatingFilter.ANY
                        misakaFilter = CreatorMisakaFilter.ANY
                        showJav = true
                    },
                )
            }
        } else {
            items(filtered, key = { it.id }) { creator ->
                CreatorCard(
                    creator = creator,
                    baseUrl = baseUrl,
                    onRate = { rating -> onRateCreator(creator.id, rating) },
                    onClick = { onOpenCreator(creator.id) },
                )
            }
        }
    }
        GridScrollbar(
            state = gridState,
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .fillMaxHeight()
                .padding(vertical = 10.dp).padding(end = 2.dp),
        )
    }
}

@Composable
private fun CreatorCard(
    creator: CreatorDto,
    baseUrl: String,
    onRate: (Int) -> Unit,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    val image = remember(baseUrl, creator.id, creator.imageKey) { creatorImageUrl(baseUrl, creator) }
    val count = creator.videoCount ?: 0
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Surface1)
            .border(1.dp, Line, shape)
            .clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(4f / 5f)
                .background(Surface2),
            contentAlignment = Alignment.Center,
        ) {
            if (image != null) {
                AsyncImage(
                    model = image,
                    contentDescription = creator.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.matchParentSize(),
                )
            } else {
                Box(
                    modifier = Modifier
                        .matchParentSize()
                        .background(
                            Brush.linearGradient(listOf(Surface2, Surface0)),
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = initials(creator.name),
                        style = MaterialTheme.typography.displaySmall,
                        color = TextFaint,
                    )
                }
            }
            Surface(
                shape = RoundedCornerShape(7.dp),
                color = Color.Black.copy(alpha = 0.72f),
                modifier = Modifier.align(Alignment.TopStart).padding(8.dp),
            ) {
                Text(
                    text = "$count video${if (count == 1) "" else "s"}",
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium),
                    color = TextPrimary,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
            val onlyMisaka = count > 0 && (creator.misakaVideoCount ?: 0) >= count
            if (onlyMisaka) {
                Surface(
                    shape = RoundedCornerShape(7.dp),
                    color = Color.Black.copy(alpha = 0.72f),
                    modifier = Modifier.align(Alignment.TopEnd).padding(8.dp),
                ) {
                    MonoLabel(text = "MISAKA", color = Mint)
                }
            }
            Surface(
                shape = RoundedCornerShape(7.dp),
                color = Color.Black.copy(alpha = 0.72f),
                modifier = Modifier.align(Alignment.BottomStart).padding(8.dp),
            ) {
                MonoLabel(
                    text = formatBytes(creator.totalSizeBytes),
                    color = TextPrimary,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
        }
        Column(modifier = Modifier.padding(horizontal = 11.dp, vertical = 10.dp)) {
            Text(
                text = creator.name,
                style = MaterialTheme.typography.titleSmall,
                color = Ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                (1..5).forEach { star ->
                    IconButton(
                        onClick = { onRate(if (creator.rating == star) 0 else star) },
                        modifier = Modifier.size(26.dp),
                    ) {
                        Icon(
                            imageVector = if (star <= creator.rating) Icons.Rounded.Star else Icons.Rounded.StarBorder,
                            contentDescription = if (star <= creator.rating) "Rated $star of 5" else "Rate $star of 5",
                            tint = if (star <= creator.rating) Gold else TextFaint,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
            Spacer(Modifier.height(2.dp))
            Text(
                text = creator.description.ifBlank { "No details yet." },
                style = MaterialTheme.typography.bodySmall,
                color = if (creator.description.isBlank()) TextFaint else TextMuted,
                minLines = 3,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

private fun initials(name: String): String {
    return name.split(Regex("\\s+"))
        .filter { it.isNotBlank() }
        .take(2)
        .mapNotNull { it.firstOrNull()?.uppercaseChar() }
        .joinToString("")
}

@Composable
private fun CreatorSearchField(
    value: String,
    onValueChange: (String) -> Unit,
    onClear: () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
        placeholder = { Text("Filter creators…", color = TextFaint) },
        leadingIcon = {
            Icon(Icons.Rounded.Search, contentDescription = null, tint = TextFaint, modifier = Modifier.size(19.dp))
        },
        trailingIcon = {
            if (value.isNotEmpty()) {
                IconButton(onClick = onClear) {
                    Icon(Icons.Rounded.Close, contentDescription = "Clear filter", tint = TextMuted, modifier = Modifier.size(18.dp))
                }
            }
        },
        shape = RoundedCornerShape(12.dp),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(
            onSearch = {
                keyboard?.hide()
                focusManager.clearFocus()
            },
        ),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = TextPrimary,
            unfocusedTextColor = TextPrimary,
            focusedContainerColor = Surface2,
            unfocusedContainerColor = Surface2,
            cursorColor = Amber,
            focusedBorderColor = Amber,
            unfocusedBorderColor = Line,
            focusedPlaceholderColor = TextFaint,
            unfocusedPlaceholderColor = TextFaint,
        ),
    )
}
