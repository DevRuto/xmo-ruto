package dev.xmoruto.app.ui.collections

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.CollectionsBookmark
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import dev.xmoruto.app.ui.components.EmptyState
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.LoadingPane
import dev.xmoruto.app.ui.components.MonoLabel
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.ScreenHeader
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.components.XmoTextField
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted

@Composable
fun CollectionsScreen(
    state: CollectionsUiState,
    onRefresh: () -> Unit,
    onCreate: (String, String) -> Unit,
    onOpenCollection: (Long) -> Unit,
) {
    var showCreate by rememberSaveable { mutableStateOf(false) }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { onRefresh() }

    LazyColumn(
        modifier = Modifier.fillMaxSize().background(Surface0),
        contentPadding = PaddingValues(bottom = 28.dp),
    ) {
        item(key = "header") {
            ScreenHeader(
                kicker = "XMO-RUTO / COLLECTIONS",
                title = "Collections",
                subtitle = "Curated shelves from the same catalog as the webapp.",
                modifier = Modifier.padding(horizontal = 20.dp).padding(top = 22.dp),
                actions = {
                    PrimaryButton(
                        text = "New",
                        onClick = { showCreate = true },
                        icon = Icons.Rounded.Add,
                    )
                },
            )
        }

        if (state.error != null) {
            item(key = "error") {
                ErrorBanner(
                    message = state.error,
                    onRetry = onRefresh,
                    modifier = Modifier.padding(horizontal = 20.dp).padding(top = 12.dp),
                )
            }
        }

        if (state.loading && state.collections.isEmpty()) {
            item(key = "loading") {
                Box(Modifier.fillMaxWidth().height(240.dp)) { LoadingPane() }
            }
        } else if (state.collections.isEmpty()) {
            item(key = "empty") {
                EmptyState(
                    icon = Icons.Rounded.CollectionsBookmark,
                    title = "No collections yet",
                    description = "Group videos into collections to build shelves that show up here and in the webapp.",
                    actionLabel = "New collection",
                    onAction = { showCreate = true },
                    modifier = Modifier.padding(top = 18.dp),
                )
            }
        } else {
            items(state.collections, key = { it.id }) { collection ->
                XmoCard(
                    onClick = { onOpenCollection(collection.id) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp)
                        .padding(top = 12.dp),
                    contentPadding = PaddingValues(14.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Amber.copy(alpha = 0.11f))
                                .border(1.dp, Amber.copy(alpha = 0.25f), RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Rounded.CollectionsBookmark,
                                contentDescription = null,
                                tint = AmberLight,
                                modifier = Modifier.size(21.dp),
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = collection.name,
                                style = MaterialTheme.typography.titleMedium,
                                color = Ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (collection.description.isNotBlank()) {
                                Spacer(Modifier.height(3.dp))
                                Text(
                                    text = collection.description,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = TextMuted,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.height(5.dp))
                            MonoLabel(
                                text = "${collection.videoCount ?: 0} video${if (collection.videoCount == 1) "" else "s"}",
                                color = TextFaint,
                            )
                        }
                        Icon(
                            Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = TextFaint,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        }
    }

    if (showCreate) {
        CreateCollectionDialog(
            creating = state.creating,
            onDismiss = { showCreate = false },
            onCreate = { name, description ->
                onCreate(name, description)
                showCreate = false
            },
        )
    }
}

@Composable
private fun CreateCollectionDialog(
    creating: Boolean,
    onDismiss: () -> Unit,
    onCreate: (String, String) -> Unit,
) {
    var name by rememberSaveable { mutableStateOf("") }
    var description by rememberSaveable { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = { if (!creating) onDismiss() },
        containerColor = Surface1,
        shape = RoundedCornerShape(18.dp),
        title = {
            Text("New collection", style = MaterialTheme.typography.headlineSmall, color = Ink)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Name a shelf for related videos. You can add videos from the webapp or the library.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
                XmoTextField(
                    value = name,
                    onValueChange = { name = it.take(120) },
                    label = "Name",
                    placeholder = "Late night replays",
                    enabled = !creating,
                )
                XmoTextField(
                    value = description,
                    onValueChange = { description = it.take(4000) },
                    label = "Description",
                    placeholder = "Optional",
                    enabled = !creating,
                    singleLine = false,
                    minLines = 3,
                )
            }
        },
        confirmButton = {
            PrimaryButton(
                text = "Create",
                onClick = { onCreate(name, description) },
                enabled = name.isNotBlank(),
                loading = creating,
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !creating) {
                Text("Cancel", color = TextMuted)
            }
        },
    )
}
