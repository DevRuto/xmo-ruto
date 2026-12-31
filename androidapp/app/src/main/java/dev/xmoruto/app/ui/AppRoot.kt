package dev.xmoruto.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material.icons.rounded.CollectionsBookmark
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import dev.xmoruto.app.AppUiState
import dev.xmoruto.app.AppViewModel
import dev.xmoruto.app.ui.collections.CollectionDetailScreen
import dev.xmoruto.app.ui.collections.CollectionsScreen
import dev.xmoruto.app.ui.collections.CollectionsViewModel
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.deck.DeckScreen
import dev.xmoruto.app.ui.deck.DeckViewModel
import dev.xmoruto.app.ui.library.LibraryScreen
import dev.xmoruto.app.ui.library.LibraryViewModel
import dev.xmoruto.app.ui.settings.SettingsScreen
import dev.xmoruto.app.ui.settings.SettingsViewModel
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.LineSoft
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.video.VideoScreen

private enum class RootTab(
    val route: String,
    val label: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector,
) {
    DECK("deck", "Deck", Icons.Outlined.Home, Icons.Rounded.Home),
    LIBRARY("library", "Library", Icons.Outlined.VideoLibrary, Icons.Rounded.VideoLibrary),
    COLLECTIONS(
        "collections",
        "Collections",
        Icons.Outlined.CollectionsBookmark,
        Icons.Rounded.CollectionsBookmark,
    ),
    SETTINGS("settings", "Settings", Icons.Outlined.Settings, Icons.Rounded.Settings),
}

@Composable
fun AppRoot(
    appViewModel: AppViewModel,
    appState: AppUiState,
    baseUrl: String,
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val route = backStackEntry?.destination?.route
    val selectedTab = when {
        route == RootTab.DECK.route -> RootTab.DECK
        route?.startsWith("library") == true -> RootTab.LIBRARY
        route == RootTab.COLLECTIONS.route -> RootTab.COLLECTIONS
        route == RootTab.SETTINGS.route -> RootTab.SETTINGS
        else -> null
    }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = Surface0,
        contentColor = MaterialTheme.colorScheme.onSurface,
        bottomBar = {
            if (selectedTab != null) {
                XmoBottomBar(
                    selected = selectedTab,
                    onSelect = { tab -> navController.navigateToTab(tab) },
                )
            }
        },
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = RootTab.DECK.route,
            modifier = Modifier.fillMaxSize().padding(innerPadding),
        ) {
            composable(RootTab.DECK.route) {
                val viewModel = rememberAppViewModel("deck:$baseUrl") { DeckViewModel(it.api) }
                val state by viewModel.state.collectAsStateWithLifecycle()
                LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refresh() }
                DeckScreen(
                    state = state,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    onRefresh = viewModel::refresh,
                    onReshuffle = viewModel::reshuffle,
                    onScan = viewModel::startScan,
                    onOpenVideo = { videoId -> navController.navigate("video/$videoId") },
                    onOpenRoot = { rootId ->
                        navController.navigate("library?rootId=$rootId") { launchSingleTop = true }
                    },
                    onOpenLibrary = { navController.navigateToTab(RootTab.LIBRARY) },
                )
            }

            composable(
                route = "library?rootId={rootId}",
                arguments = listOf(
                    navArgument("rootId") {
                        type = NavType.LongType
                        defaultValue = -1L
                    },
                ),
            ) { entry ->
                val rootId = entry.arguments?.getLong("rootId")?.takeIf { it > 0 }
                val viewModel = rememberAppViewModel("library:$baseUrl:${rootId ?: 0}") {
                    LibraryViewModel(it.api, rootId)
                }
                val state by viewModel.state.collectAsStateWithLifecycle()
                LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.refresh() }
                LibraryScreen(
                    state = state,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    onQueryChange = viewModel::setQuery,
                    onToggleFavorite = viewModel::toggleFavorite,
                    onLoadMore = viewModel::loadMore,
                    onRefresh = viewModel::refresh,
                    onClearFilters = viewModel::clearFilters,
                    onSetSort = viewModel::setSort,
                    onSetOrder = viewModel::setOrder,
                    onSetRoot = viewModel::setRoot,
                    onSetWatch = viewModel::setWatch,
                    onSetFavoriteOnly = viewModel::setFavoriteOnly,
                    onSetHasMarkers = viewModel::setHasMarkers,
                    onSetMinRating = viewModel::setMinRating,
                    onToggleTag = viewModel::toggleTag,
                    onApplySavedFilter = viewModel::applySavedFilter,
                    onOpenVideo = { videoId -> navController.navigate("video/$videoId") },
                )
            }

            composable(RootTab.COLLECTIONS.route) {
                val viewModel = rememberAppViewModel("collections:$baseUrl") { CollectionsViewModel(it.api) }
                val state by viewModel.state.collectAsStateWithLifecycle()
                CollectionsScreen(
                    state = state,
                    onRefresh = viewModel::refresh,
                    onCreate = viewModel::create,
                    onOpenCollection = { collectionId ->
                        navController.navigate("collection/$collectionId")
                    },
                )
            }

            composable(
                route = "collection/{id}",
                arguments = listOf(navArgument("id") { type = NavType.LongType }),
            ) { entry ->
                val collectionId = entry.arguments?.getLong("id") ?: return@composable
                CollectionDetailScreen(
                    collectionId = collectionId,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    onBack = { navController.popBackStack() },
                    onOpenVideo = { videoId -> navController.navigate("video/$videoId") },
                )
            }

            composable(RootTab.SETTINGS.route) {
                val viewModel = rememberAppViewModel("settings:$baseUrl") { SettingsViewModel(it.api) }
                val state by viewModel.state.collectAsStateWithLifecycle()
                SettingsScreen(
                    state = state,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    mutePlayback = appState.mutePlayback,
                    onRefresh = viewModel::refresh,
                    onScan = viewModel::startScan,
                    onMaintenance = viewModel::startMaintenance,
                    onCancelActive = viewModel::cancelActive,
                    onBlurChange = appViewModel::setBlurPreviews,
                    onMuteChange = appViewModel::setMutePlayback,
                    onPair = appViewModel::pair,
                    onForgetServer = appViewModel::clearServer,
                )
            }

            composable(
                route = "video/{id}",
                arguments = listOf(navArgument("id") { type = NavType.LongType }),
            ) { entry ->
                val videoId = entry.arguments?.getLong("id") ?: return@composable
                VideoScreen(
                    videoId = videoId,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    mutePlayback = appState.mutePlayback,
                    onBack = { navController.popBackStack() },
                    onOpenVideo = { nextId -> navController.navigate("video/$nextId") },
                )
            }
        }
    }
}

@Composable
private fun XmoBottomBar(
    selected: RootTab,
    onSelect: (RootTab) -> Unit,
) {
    Column(modifier = Modifier.background(Surface1)) {
        HorizontalDivider(color = LineSoft)
        NavigationBar(
            containerColor = Surface1,
            tonalElevation = 0.dp,
        ) {
            RootTab.entries.forEach { tab ->
                val isSelected = tab == selected
                NavigationBarItem(
                    selected = isSelected,
                    onClick = { onSelect(tab) },
                    icon = {
                        Icon(
                            imageVector = if (isSelected) tab.selectedIcon else tab.icon,
                            contentDescription = tab.label,
                            modifier = Modifier.size(22.dp),
                        )
                    },
                    label = {
                        Text(
                            text = tab.label,
                            style = MaterialTheme.typography.labelSmall.copy(
                                fontSize = 10.sp,
                                letterSpacing = 0.3.sp,
                            ),
                        )
                    },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = Amber,
                        selectedTextColor = AmberSoft,
                        indicatorColor = Amber.copy(alpha = 0.16f),
                        unselectedIconColor = TextFaint,
                        unselectedTextColor = TextFaint,
                    ),
                )
            }
        }
    }
}

private fun NavHostController.navigateToTab(tab: RootTab) {
    navigate(tab.route) {
        popUpTo(graph.findStartDestination().id) {
            saveState = true
        }
        launchSingleTop = true
        restoreState = true
    }
}

@Composable
fun SplashScreen() {
    androidx.compose.foundation.layout.Box(
        modifier = Modifier.fillMaxSize().background(Surface0),
        contentAlignment = androidx.compose.ui.Alignment.Center,
    ) {
        LoadingPane()
    }
}
