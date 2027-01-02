package dev.xmoruto.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.People
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material.icons.rounded.CollectionsBookmark
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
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
import dev.xmoruto.app.BuildConfig
import dev.xmoruto.app.UpdateUiState
import dev.xmoruto.app.ui.collections.CollectionDetailScreen
import dev.xmoruto.app.ui.collections.CollectionsScreen
import dev.xmoruto.app.ui.collections.CollectionsViewModel
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ProgressBar
import dev.xmoruto.app.ui.creators.CreatorDetailScreen
import dev.xmoruto.app.ui.creators.CreatorsScreen
import dev.xmoruto.app.ui.creators.CreatorsViewModel
import dev.xmoruto.app.ui.deck.DeckScreen
import dev.xmoruto.app.ui.deck.DeckViewModel
import dev.xmoruto.app.ui.library.LibraryScreen
import dev.xmoruto.app.ui.library.LibraryViewModel
import dev.xmoruto.app.ui.settings.SettingsScreen
import dev.xmoruto.app.ui.settings.SettingsViewModel
import dev.xmoruto.app.ui.shows.ShowDetailScreen
import dev.xmoruto.app.ui.shows.ShowsScreen
import dev.xmoruto.app.ui.shows.ShowsViewModel
import dev.xmoruto.app.ui.trash.TrashScreen
import dev.xmoruto.app.ui.trash.TrashViewModel
import dev.xmoruto.app.ui.upload.UploadScreen
import dev.xmoruto.app.ui.upload.UploadViewModel
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberSoft
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.LineSoft
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.video.VideoScreen

private enum class RootTab(
    val route: String,
    val label: String,
    val icon: ImageVector,
    val selectedIcon: ImageVector,
) {
    DECK("deck", "Deck", Icons.Outlined.Home, Icons.Rounded.Home),
    LIBRARY("library", "Library", Icons.Outlined.VideoLibrary, Icons.Rounded.VideoLibrary),
    SHOWS("shows", "Shows", Icons.Outlined.Tv, Icons.Rounded.Tv),
    CREATORS("creators", "Creators", Icons.Outlined.People, Icons.Rounded.People),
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
    val updateState by appViewModel.update.collectAsStateWithLifecycle()
    var dismissedUpdateCode by rememberSaveable { mutableStateOf<Int?>(null) }
    val availableUpdate = updateState.available
    val route = backStackEntry?.destination?.route
    val selectedTab = when {
        route == RootTab.DECK.route -> RootTab.DECK
        route?.startsWith("library") == true -> RootTab.LIBRARY
        route == RootTab.SHOWS.route -> RootTab.SHOWS
        route == RootTab.CREATORS.route -> RootTab.CREATORS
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
                route = "library?rootId={rootId}&creatorId={creatorId}",
                arguments = listOf(
                    navArgument("rootId") {
                        type = NavType.LongType
                        defaultValue = -1L
                    },
                    navArgument("creatorId") {
                        type = NavType.LongType
                        defaultValue = -1L
                    },
                ),
            ) { entry ->
                val rootId = entry.arguments?.getLong("rootId")?.takeIf { it > 0 }
                val creatorId = entry.arguments?.getLong("creatorId")?.takeIf { it > 0 }
                val viewModel = rememberAppViewModel("library:$baseUrl:${rootId ?: 0}:${creatorId ?: 0}") {
                    LibraryViewModel(it.api, rootId, creatorId)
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
                    onShuffle = viewModel::shuffle,
                    onSetOrder = viewModel::setOrder,
                    onSetRoot = viewModel::setRoot,
                    onSetFolder = viewModel::setFolder,
                    onSetWatch = viewModel::setWatch,
                    onSetFavoriteOnly = viewModel::setFavoriteOnly,
                    onSetMinRating = viewModel::setMinRating,
                    onToggleTag = viewModel::toggleTag,
                    onApplySavedFilter = viewModel::applySavedFilter,
                    onOpenVideo = { videoId -> navController.navigate("video/$videoId") },
                )
            }

            composable(RootTab.SHOWS.route) {
                val viewModel = rememberAppViewModel("shows:$baseUrl") { ShowsViewModel(it.api) }
                val state by viewModel.state.collectAsStateWithLifecycle()
                ShowsScreen(
                    state = state,
                    baseUrl = baseUrl,
                    onRefresh = viewModel::refresh,
                    onOpenShow = { showId ->
                        navController.navigate("show/$showId")
                    },
                )
            }

            composable(
                route = "show/{id}",
                arguments = listOf(navArgument("id") { type = NavType.StringType }),
            ) { entry ->
                val showId = entry.arguments?.getString("id") ?: return@composable
                ShowDetailScreen(
                    showId = showId,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    onBack = { navController.popBackStack() },
                    onOpenVideo = { videoId -> navController.navigate("video/$videoId") },
                )
            }

            composable(RootTab.CREATORS.route) {
                val viewModel = rememberAppViewModel("creators:$baseUrl") { CreatorsViewModel(it.api) }
                val state by viewModel.state.collectAsStateWithLifecycle()
                CreatorsScreen(
                    state = state,
                    baseUrl = baseUrl,
                    onRefresh = viewModel::refresh,
                    onRateCreator = viewModel::rateCreator,
                    onOpenCreator = { creatorId ->
                        navController.navigate("creator/$creatorId")
                    },
                )
            }

            composable(
                route = "creator/{id}",
                arguments = listOf(navArgument("id") { type = NavType.LongType }),
            ) { entry ->
                val creatorId = entry.arguments?.getLong("id") ?: return@composable
                CreatorDetailScreen(
                    creatorId = creatorId,
                    baseUrl = baseUrl,
                    blurPreviews = appState.blurPreviews,
                    onBack = { navController.popBackStack() },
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
                    authLabel = appState.authLabel,
                    blurPreviews = appState.blurPreviews,
                    mutePlayback = appState.mutePlayback,
                    update = updateState,
                    onRefresh = viewModel::refresh,
                    onScan = viewModel::startScan,
                    onMaintenance = viewModel::startMaintenance,
                    onCancelActive = viewModel::cancelActive,
                    onBlurChange = appViewModel::setBlurPreviews,
                    onMuteChange = appViewModel::setMutePlayback,
                    onPair = appViewModel::pair,
                    onForgetServer = appViewModel::clearServer,
                    onOpenTrash = { navController.navigate("trash") },
                    onOpenUpload = { navController.navigate("upload") },
                    onCheckUpdate = { appViewModel.checkForUpdates(manual = true) },
                    onInstallUpdate = appViewModel::downloadUpdate,
                )
            }

            composable("upload") {
                val context = LocalContext.current
                val viewModel = rememberAppViewModel("upload:$baseUrl") {
                    UploadViewModel(it.api, context.applicationContext)
                }
                val state by viewModel.state.collectAsStateWithLifecycle()
                UploadScreen(
                    state = state,
                    onBack = { navController.popBackStack() },
                    onAdd = viewModel::add,
                    onClearFinished = viewModel::clearFinished,
                )
            }

            composable("trash") {
                val viewModel = rememberAppViewModel("trash:$baseUrl") { TrashViewModel(it.api) }
                val state by viewModel.state.collectAsStateWithLifecycle()
                TrashScreen(
                    state = state,
                    baseUrl = baseUrl,
                    onBack = { navController.popBackStack() },
                    onRefresh = viewModel::refresh,
                    onRestore = viewModel::restore,
                    onDeleteForever = viewModel::deleteForever,
                    onEmptyTrash = viewModel::emptyTrash,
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
                    onOpenCreator = { creatorId ->
                        navController.navigate("creator/$creatorId")
                    },
                )
            }
        }
    }

    if (availableUpdate != null && dismissedUpdateCode != availableUpdate.versionCode) {
        UpdateDialog(
            update = updateState,
            currentVersion = BuildConfig.VERSION_NAME,
            onDismiss = {
                if (!updateState.downloading) {
                    dismissedUpdateCode = availableUpdate.versionCode
                }
            },
            onInstall = appViewModel::downloadUpdate,
        )
    }
}

@Composable
private fun UpdateDialog(
    update: UpdateUiState,
    currentVersion: String,
    onDismiss: () -> Unit,
    onInstall: () -> Unit,
) {
    val release = update.available ?: return
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Surface1,
        title = {
            Text("Update available", style = MaterialTheme.typography.headlineSmall, color = Ink)
        },
        text = {
            Column {
                Text(
                    text = "xmo-ruto v${release.versionName} is on the server. You have v$currentVersion.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Ink,
                )
                if (release.notes.isNotBlank()) {
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = release.notes,
                        style = MaterialTheme.typography.bodySmall,
                        color = TextMuted,
                    )
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "${(release.sizeBytes / 1024 / 1024).coerceAtLeast(1)} MB · built for Android 8+",
                    style = MaterialTheme.typography.labelSmall,
                    color = TextFaint,
                )
                if (update.downloading) {
                    Spacer(Modifier.height(12.dp))
                    ProgressBar(progress = update.progress)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "Downloading… ${(update.progress * 100).toInt()}%",
                        style = MaterialTheme.typography.labelSmall,
                        color = AmberSoft,
                    )
                }
                if (!update.error.isNullOrBlank()) {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = update.error,
                        style = MaterialTheme.typography.bodySmall,
                        color = dev.xmoruto.app.ui.theme.Danger,
                    )
                }
                if (!update.message.isNullOrBlank()) {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = update.message,
                        style = MaterialTheme.typography.bodySmall,
                        color = AmberSoft,
                        textAlign = TextAlign.Start,
                    )
                }
            }
        },
        confirmButton = {
            PrimaryButton(
                text = if (update.downloading) "Downloading…" else "Download & install",
                onClick = onInstall,
                enabled = !update.downloading,
                loading = update.downloading,
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !update.downloading) {
                Text("Later", color = TextMuted)
            }
        },
    )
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
