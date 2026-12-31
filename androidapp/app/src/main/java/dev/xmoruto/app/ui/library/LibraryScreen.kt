package dev.xmoruto.app.ui.library

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Shuffle
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import dev.xmoruto.app.data.LibraryRootDto
import dev.xmoruto.app.data.SavedFilterDto
import dev.xmoruto.app.data.SortField
import dev.xmoruto.app.data.SortOrder
import dev.xmoruto.app.data.TagDto
import dev.xmoruto.app.data.VideoFilter
import dev.xmoruto.app.data.VideoSummary
import dev.xmoruto.app.data.WatchFilter
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.SecondaryButton
import dev.xmoruto.app.ui.components.SectionLabel
import dev.xmoruto.app.ui.components.VideoCard
import dev.xmoruto.app.ui.components.XmoChip
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.formatCount

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LibraryScreen(
    state: LibraryUiState,
    baseUrl: String,
    blurPreviews: Boolean,
    onQueryChange: (String) -> Unit,
    onToggleFavorite: (VideoSummary) -> Unit,
    onLoadMore: () -> Unit,
    onRefresh: () -> Unit,
    onClearFilters: () -> Unit,
    onSetSort: (SortField) -> Unit,
    onShuffle: () -> Unit,
    onSetOrder: (SortOrder) -> Unit,
    onSetRoot: (Long?) -> Unit,
    onSetWatch: (WatchFilter) -> Unit,
    onSetFavoriteOnly: (Boolean) -> Unit,
    onSetMinRating: (Double?) -> Unit,
    onToggleTag: (Long) -> Unit,
    onApplySavedFilter: (SavedFilterDto) -> Unit,
    onOpenVideo: (Long) -> Unit,
) {
    var showFilters by rememberSaveable { mutableStateOf(false) }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val filter = state.filter
    val activeCount = filter.activeFilterCount()

    Column(modifier = Modifier.fillMaxSize().background(Surface0)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(top = 22.dp),
        ) {
            ScreenHeader(
                kicker = "XMO-RUTO / LIBRARY",
                title = "Library",
                subtitle = "Search, filter and play everything in your deck.",
            )
            Spacer(Modifier.height(16.dp))
            LibrarySearchField(
                value = filter.q.orEmpty(),
                onValueChange = onQueryChange,
                onClear = { onQueryChange("") },
            )
            Spacer(Modifier.height(10.dp))
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(end = 8.dp),
            ) {
                item {
                    XmoChip(
                        label = if (activeCount > 0) "Filters · $activeCount" else "Filters",
                        selected = activeCount > 0,
                        onClick = { showFilters = true },
                        leading = Icons.Rounded.Tune,
                    )
                }
                item {
                    XmoChip(
                        label = if (filter.sort == SortField.RANDOM && state.loading && state.videos.isNotEmpty()) {
                            "Shuffling…"
                        } else {
                            "Shuffle"
                        },
                        selected = filter.sort == SortField.RANDOM,
                        onClick = onShuffle,
                        enabled = !state.loading,
                        leading = Icons.Rounded.Shuffle,
                    )
                }
                item {
                    XmoChip(
                        label = "Sort: ${filter.sort.label}",
                        selected = filter.sort != SortField.ADDED || filter.order != SortOrder.DESC,
                        onClick = { showFilters = true },
                    )
                }
                item {
                    XmoChip(
                        label = "Starred",
                        selected = filter.favorite == true,
                        onClick = { onSetFavoriteOnly(filter.favorite != true) },
                    )
                }
                item {
                    XmoChip(
                        label = "In progress",
                        selected = filter.inProgress == true,
                        onClick = {
                            onSetWatch(if (filter.inProgress == true) WatchFilter.ANY else WatchFilter.IN_PROGRESS)
                        },
                    )
                }
                item {
                    XmoChip(
                        label = "Unplayed",
                        selected = filter.played == false,
                        onClick = {
                            onSetWatch(if (filter.played == false) WatchFilter.ANY else WatchFilter.UNPLAYED)
                        },
                    )
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                MonoLabel(
                    text = "${formatCount(state.total)} video${if (state.total == 1) "" else "s"}" +
                        if (activeCount > 0) " · $activeCount filter${if (activeCount == 1) "" else "s"}" else "",
                    color = TextFaint,
                )
                if (state.loading || state.loadingMore) {
                    CircularProgressIndicator(
                        color = Amber,
                        strokeWidth = 1.8.dp,
                        modifier = Modifier.size(12.dp),
                    )
                }
            }
        }

        if (state.error != null) {
            ErrorBanner(
                message = state.error,
                onRetry = onRefresh,
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 8.dp),
            )
        }

        Box(modifier = Modifier.fillMaxSize().padding(top = 6.dp)) {
            when {
                state.loading && state.videos.isEmpty() -> LoadingPane()
                state.videos.isEmpty() -> EmptyState(
                    icon = Icons.Rounded.Movie,
                    title = if (activeCount > 0) "No videos match these filters" else "Your library is empty",
                    description = if (activeCount > 0) {
                        "Try removing a filter or clearing your search."
                    } else {
                        "Add library folders in the webapp Settings and run a scan. Videos you index will show up here."
                    },
                    actionLabel = if (activeCount > 0) "Clear filters" else "Refresh",
                    onAction = if (activeCount > 0) onClearFilters else onRefresh,
                )
                else -> LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 164.dp),
                    contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 6.dp, bottom = 28.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    items(state.videos, key = { it.id }) { video ->
                        VideoCard(
                            video = video,
                            baseUrl = baseUrl,
                            blurPreviews = blurPreviews,
                            onClick = { onOpenVideo(video.id) },
                            onToggleFavorite = { onToggleFavorite(video) },
                            favoritePending = video.id in state.favoritePending,
                        )
                    }
                    if (state.videos.size < state.total) {
                        item(span = { GridItemSpan(maxLineSpan) }) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                            ) {
                                MonoLabel(
                                    text = "Showing ${state.videos.size} of ${state.total}",
                                    color = TextFaint,
                                )
                                Spacer(Modifier.height(8.dp))
                                SecondaryButton(
                                    text = if (state.loadingMore) "Loading…" else "Load more",
                                    onClick = onLoadMore,
                                    enabled = !state.loadingMore,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showFilters) {
        ModalBottomSheet(
            onDismissRequest = { showFilters = false },
            sheetState = sheetState,
            containerColor = Surface1,
            contentColor = TextPrimary,
            dragHandle = { BottomSheetDefaults.DragHandle(color = Line) },
        ) {
            FilterSheetContent(
                state = state,
                onSetSort = onSetSort,
                onSetOrder = onSetOrder,
                onSetRoot = onSetRoot,
                onSetWatch = onSetWatch,
                onSetFavoriteOnly = onSetFavoriteOnly,
                onSetMinRating = onSetMinRating,
                onToggleTag = onToggleTag,
                onApplySavedFilter = {
                    onApplySavedFilter(it)
                    showFilters = false
                },
                onClearFilters = onClearFilters,
                onDone = { showFilters = false },
            )
        }
    }
}

@Composable
private fun LibrarySearchField(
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
        placeholder = { Text("Search titles and details…", color = TextFaint) },
        leadingIcon = {
            Icon(Icons.Rounded.Search, contentDescription = null, tint = TextFaint, modifier = Modifier.size(19.dp))
        },
        trailingIcon = {
            if (value.isNotEmpty()) {
                IconButton(onClick = onClear) {
                    Icon(Icons.Rounded.Close, contentDescription = "Clear search", tint = TextMuted, modifier = Modifier.size(18.dp))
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

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterSheetContent(
    state: LibraryUiState,
    onSetSort: (SortField) -> Unit,
    onSetOrder: (SortOrder) -> Unit,
    onSetRoot: (Long?) -> Unit,
    onSetWatch: (WatchFilter) -> Unit,
    onSetFavoriteOnly: (Boolean) -> Unit,
    onSetMinRating: (Double?) -> Unit,
    onToggleTag: (Long) -> Unit,
    onApplySavedFilter: (SavedFilterDto) -> Unit,
    onClearFilters: () -> Unit,
    onDone: () -> Unit,
) {
    val filter = state.filter
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp)
            .padding(bottom = 24.dp),
    ) {
        Kicker("FILTERS")
        Spacer(Modifier.height(5.dp))
        Text("Shape your library.", style = MaterialTheme.typography.headlineMedium, color = Ink)

        if (state.savedFilters.isNotEmpty()) {
            Spacer(Modifier.height(20.dp))
            SectionLabel("Saved filters")
            Spacer(Modifier.height(8.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.savedFilters.forEach { saved ->
                    XmoChip(label = saved.name, onClick = { onApplySavedFilter(saved) })
                }
            }
        }

        Spacer(Modifier.height(20.dp))
        SectionLabel("Sort")
        Spacer(Modifier.height(8.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SortField.entries.forEach { field ->
                XmoChip(
                    label = field.label,
                    selected = filter.sort == field,
                    onClick = { onSetSort(field) },
                )
            }
        }

        Spacer(Modifier.height(18.dp))
        SectionLabel("Order")
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SortOrder.entries.forEach { order ->
                XmoChip(
                    label = if (order == SortOrder.DESC) "Descending" else "Ascending",
                    selected = filter.order == order,
                    onClick = { onSetOrder(order) },
                )
            }
        }

        if (state.roots.isNotEmpty()) {
            Spacer(Modifier.height(18.dp))
            SectionLabel("Folder")
            Spacer(Modifier.height(8.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                XmoChip(
                    label = "All folders",
                    selected = filter.rootId == null,
                    onClick = { onSetRoot(null) },
                )
                state.roots.forEach { root: LibraryRootDto ->
                    XmoChip(
                        label = root.name,
                        selected = filter.rootId == root.id,
                        onClick = { onSetRoot(if (filter.rootId == root.id) null else root.id) },
                    )
                }
            }
        }

        Spacer(Modifier.height(18.dp))
        SectionLabel("Watch state")
        Spacer(Modifier.height(8.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            WatchFilter.entries.forEach { watch ->
                XmoChip(
                    label = watch.label,
                    selected = filter.watchFilter == watch,
                    onClick = { onSetWatch(watch) },
                )
            }
        }

        Spacer(Modifier.height(18.dp))
        SectionLabel("Minimum rating")
        Spacer(Modifier.height(8.dp))
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(null, 3.0, 4.0, 5.0).forEach { rating ->
                XmoChip(
                    label = if (rating == null) "Any" else "${rating.toInt()}+ stars",
                    selected = filter.ratingMin == rating,
                    onClick = { onSetMinRating(if (filter.ratingMin == rating) null else rating) },
                )
            }
        }

        Spacer(Modifier.height(18.dp))
        SectionLabel("More")
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            XmoChip(
                label = "Starred only",
                selected = filter.favorite == true,
                onClick = { onSetFavoriteOnly(filter.favorite != true) },
            )
        }

        if (state.tags.isNotEmpty()) {
            Spacer(Modifier.height(18.dp))
            SectionLabel("Tags · match any")
            Spacer(Modifier.height(8.dp))
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.tags.forEach { tag: TagDto ->
                    XmoChip(
                        label = tag.name,
                        selected = tag.id in filter.tagsAny,
                        onClick = { onToggleTag(tag.id) },
                    )
                }
            }
        }

        Spacer(Modifier.height(26.dp))
        Row(
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SecondaryButton(
                text = "Clear all",
                onClick = onClearFilters,
                enabled = filter.activeFilterCount() > 0 || filter.sort != SortField.ADDED || filter.order != SortOrder.DESC,
                modifier = Modifier.weight(1f),
            )
            PrimaryButton(
                text = "Show results",
                onClick = onDone,
                modifier = Modifier.weight(1f),
            )
        }
    }
}
