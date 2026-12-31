package dev.xmoruto.app.ui.pairing

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.xmoruto.app.AppViewModel
import dev.xmoruto.app.data.AuthMode
import dev.xmoruto.app.data.EMULATOR_SERVER_URL
import dev.xmoruto.app.data.HealthDto
import dev.xmoruto.app.ui.components.Divider
import dev.xmoruto.app.ui.components.ErrorBanner
import dev.xmoruto.app.ui.components.Kicker
import dev.xmoruto.app.ui.components.PrimaryButton
import dev.xmoruto.app.ui.components.SectionLabel
import dev.xmoruto.app.ui.components.XmoCard
import dev.xmoruto.app.ui.components.XmoChip
import dev.xmoruto.app.ui.theme.Amber
import dev.xmoruto.app.ui.theme.AmberInk
import dev.xmoruto.app.ui.theme.AmberLight
import dev.xmoruto.app.ui.theme.Ink
import dev.xmoruto.app.ui.theme.Line
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.Surface1
import dev.xmoruto.app.ui.theme.Surface2
import dev.xmoruto.app.ui.theme.TextFaint
import dev.xmoruto.app.ui.theme.TextMuted
import dev.xmoruto.app.ui.theme.TextPrimary
import dev.xmoruto.app.util.errorText
import kotlinx.coroutines.launch

@Composable
fun PairingScreen(appViewModel: AppViewModel) {
    var input by rememberSaveable { mutableStateOf(EMULATOR_SERVER_URL) }
    var mode by rememberSaveable { mutableStateOf(AuthMode.PASSWORD) }
    var username by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var apiKey by rememberSaveable { mutableStateOf("") }
    var pairing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun submit() {
        if (pairing) return
        pairing = true
        error = null
        scope.launch {
            val secret = if (mode == AuthMode.PASSWORD) password else apiKey
            val result = appViewModel.pair(input, mode, username, secret)
            if (result.isFailure) {
                error = errorText(result.exceptionOrNull())
                pairing = false
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Surface0)
            .background(
                Brush.radialGradient(
                    colors = listOf(Amber.copy(alpha = 0.11f), Color.Transparent),
                    radius = 760f,
                ),
            )
            .systemBarsPadding()
            .imePadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(46.dp)
                            .clip(RoundedCornerShape(13.dp))
                            .background(Brush.linearGradient(listOf(AmberLight, Amber))),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            tint = AmberInk,
                            modifier = Modifier.size(28.dp),
                        )
                    }
                    Column {
                        Kicker("XMO-RUTO / ANDROID")
                        Text(
                            "replay deck",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextFaint,
                        )
                    }
                }

                Spacer(Modifier.height(34.dp))
                Text(
                    "Pair with\nyour deck.",
                    style = MaterialTheme.typography.displayLarge,
                    color = Ink,
                )
                Spacer(Modifier.height(12.dp))
                Text(
                    "Point this app at your xmo-ruto webapp server and sign in with your account or an API key. It shares the same library, resume positions, tags and collections.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = TextMuted,
                )

                Spacer(Modifier.height(28.dp))
                ServerUrlField(
                    value = input,
                    onValueChange = { input = it },
                    enabled = !pairing,
                    onGo = { submit() },
                )
                Spacer(Modifier.height(10.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    XmoChip(
                        label = "Emulator · 10.0.2.2:8420",
                        selected = input == EMULATOR_SERVER_URL,
                        onClick = { input = EMULATOR_SERVER_URL },
                        enabled = !pairing,
                    )
                }
                Spacer(Modifier.height(12.dp))
                AuthModeChips(
                    mode = mode,
                    enabled = !pairing,
                    onChange = { mode = it },
                )
                Spacer(Modifier.height(10.dp))
                if (mode == AuthMode.PASSWORD) {
                    PairField(
                        value = username,
                        onValueChange = { username = it },
                        label = "Username",
                        placeholder = "admin",
                        enabled = !pairing,
                        keyboardType = KeyboardType.Text,
                        onGo = { submit() },
                    )
                    Spacer(Modifier.height(8.dp))
                    PairField(
                        value = password,
                        onValueChange = { password = it },
                        label = "Password",
                        placeholder = "••••••••",
                        enabled = !pairing,
                        isPassword = true,
                        onGo = { submit() },
                    )
                } else {
                    PairField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        label = "API key",
                        placeholder = "xmo_…",
                        enabled = !pairing,
                        isPassword = true,
                        onGo = { submit() },
                    )
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    "Emulator uses 10.0.2.2 to reach your computer. On a phone, enter your computer's LAN address, for example http://192.168.1.20:8420. Create API keys in the web UI under Settings → API keys.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextFaint,
                )

                if (error != null) {
                    Spacer(Modifier.height(14.dp))
                    ErrorBanner(message = error.orEmpty())
                }

                Spacer(Modifier.height(18.dp))
                PrimaryButton(
                    text = if (pairing) "Testing connection…" else "Test & pair",
                    onClick = { submit() },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    loading = pairing,
                    icon = Icons.Rounded.Link,
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    "The server address and credential are only saved after the server accepts them.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextFaint,
                )

                Spacer(Modifier.height(30.dp))
                XmoCard(contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp)) {
                    SectionLabel("HOW PAIRING WORKS")
                    Spacer(Modifier.height(12.dp))
                    PairingStep(
                        index = "01",
                        title = "Run the webapp",
                        body = "Start xmo-ruto with npm start, or docker compose up, so the API listens on port 8420. On first run, create the owner account in the browser (or set XMO_AUTH_USER/XMO_AUTH_PASSWORD).",
                    )
                    Spacer(Modifier.height(12.dp))
                    Divider()
                    Spacer(Modifier.height(12.dp))
                    PairingStep(
                        index = "02",
                        title = "Reach it from your device",
                        body = "For a phone on the same Wi-Fi, bind the server to 0.0.0.0 (XMO_HOST=0.0.0.0) and allow port 8420 through your firewall.",
                    )
                    Spacer(Modifier.height(12.dp))
                    Divider()
                    Spacer(Modifier.height(12.dp))
                    PairingStep(
                        index = "03",
                        title = "Sign in or use an API key",
                        body = "Sign in with your web account, or paste an API key from Settings → API keys. Plays, resume points, stars and ratings update the same SQLite catalog the web UI uses.",
                    )
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun PairingStep(index: String, title: String, body: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            text = index,
            style = MaterialTheme.typography.labelMedium,
            color = Amber,
            modifier = Modifier.padding(top = 2.dp),
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleSmall,
                color = Ink,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(3.dp))
            Text(text = body, style = MaterialTheme.typography.bodySmall, color = TextMuted)
        }
    }
}

@Composable
fun ServerUrlField(
    value: String,
    onValueChange: (String) -> Unit,
    enabled: Boolean,
    onGo: () -> Unit,
    modifier: Modifier = Modifier,
) {
    PairField(
        value = value,
        onValueChange = onValueChange,
        label = "Server address",
        placeholder = "http://192.168.1.20:8420",
        enabled = enabled,
        onGo = onGo,
        modifier = modifier,
    )
}

@Composable
fun AuthModeChips(
    mode: AuthMode,
    enabled: Boolean,
    onChange: (AuthMode) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        XmoChip(
            label = "Username & password",
            selected = mode == AuthMode.PASSWORD,
            onClick = { onChange(AuthMode.PASSWORD) },
            enabled = enabled,
        )
        XmoChip(
            label = "API key",
            selected = mode == AuthMode.API_KEY,
            onClick = { onChange(AuthMode.API_KEY) },
            enabled = enabled,
        )
    }
}

@Composable
fun PairField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    placeholder: String,
    enabled: Boolean,
    onGo: () -> Unit,
    modifier: Modifier = Modifier,
    isPassword: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Uri,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth(),
        enabled = enabled,
        singleLine = true,
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        visualTransformation = if (isPassword) PasswordVisualTransformation() else VisualTransformation.None,
        shape = RoundedCornerShape(12.dp),
        keyboardOptions = KeyboardOptions(
            keyboardType = if (isPassword) KeyboardType.Password else keyboardType,
            imeAction = ImeAction.Go,
        ),
        keyboardActions = KeyboardActions(onGo = { onGo() }),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = TextPrimary,
            unfocusedTextColor = TextPrimary,
            disabledTextColor = TextMuted,
            focusedContainerColor = Surface2,
            unfocusedContainerColor = Surface2,
            disabledContainerColor = Surface2,
            cursorColor = Amber,
            focusedBorderColor = Amber,
            unfocusedBorderColor = Line,
            disabledBorderColor = Line,
            focusedLabelColor = AmberLight,
            unfocusedLabelColor = TextFaint,
            disabledLabelColor = TextFaint,
            focusedPlaceholderColor = TextFaint,
            unfocusedPlaceholderColor = TextFaint,
        ),
    )
}

@Composable
fun PairServerDialog(
    currentUrl: String?,
    onDismiss: () -> Unit,
    onPair: suspend (String, AuthMode, String, String) -> Result<HealthDto>,
) {
    var input by rememberSaveable { mutableStateOf(currentUrl ?: EMULATOR_SERVER_URL) }
    var mode by rememberSaveable { mutableStateOf(AuthMode.PASSWORD) }
    var username by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var apiKey by rememberSaveable { mutableStateOf("") }
    var pairing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    fun submit() {
        if (pairing) return
        pairing = true
        error = null
        scope.launch {
            val secret = if (mode == AuthMode.PASSWORD) password else apiKey
            val result = onPair(input, mode, username, secret)
            if (result.isSuccess) {
                onDismiss()
            } else {
                error = errorText(result.exceptionOrNull())
                pairing = false
            }
        }
    }

    AlertDialog(
        onDismissRequest = { if (!pairing) onDismiss() },
        containerColor = Surface1,
        shape = RoundedCornerShape(18.dp),
        title = {
            Text("Pair a server", style = MaterialTheme.typography.headlineSmall, color = Ink)
        },
        text = {
            val scrollState = rememberScrollState()
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.verticalScroll(scrollState),
            ) {
                Text(
                    "Enter the address of the xmo-ruto webapp and sign in with your account or an API key. Changing it reloads the app against the new server.",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMuted,
                )
                ServerUrlField(
                    value = input,
                    onValueChange = { input = it },
                    enabled = !pairing,
                    onGo = { submit() },
                )
                AuthModeChips(
                    mode = mode,
                    enabled = !pairing,
                    onChange = { mode = it },
                )
                if (mode == AuthMode.PASSWORD) {
                    PairField(
                        value = username,
                        onValueChange = { username = it },
                        label = "Username",
                        placeholder = "admin",
                        enabled = !pairing,
                        keyboardType = KeyboardType.Text,
                        onGo = { submit() },
                    )
                    PairField(
                        value = password,
                        onValueChange = { password = it },
                        label = "Password",
                        placeholder = "••••••••",
                        enabled = !pairing,
                        isPassword = true,
                        onGo = { submit() },
                    )
                } else {
                    PairField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        label = "API key",
                        placeholder = "xmo_…",
                        enabled = !pairing,
                        isPassword = true,
                        onGo = { submit() },
                    )
                }
                XmoChip(
                    label = "Use emulator address",
                    onClick = { input = EMULATOR_SERVER_URL },
                    enabled = !pairing,
                )
                if (error != null) {
                    ErrorBanner(message = error.orEmpty())
                }
            }
        },
        confirmButton = {
            PrimaryButton(
                text = if (pairing) "Testing…" else "Test & pair",
                onClick = { submit() },
                loading = pairing,
                icon = Icons.Rounded.Link,
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !pairing) {
                Text("Cancel", color = TextMuted)
            }
        },
    )
}
