package dev.xmoruto.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import dev.xmoruto.app.ui.AppRoot
import dev.xmoruto.app.ui.SplashScreen
import dev.xmoruto.app.ui.pairing.PairingScreen
import dev.xmoruto.app.ui.theme.Surface0
import dev.xmoruto.app.ui.theme.XmoTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        setContent {
            val appViewModel: AppViewModel = viewModel()
            val appState by appViewModel.uiState.collectAsStateWithLifecycle()
            XmoTheme {
                Surface(modifier = Modifier.fillMaxSize().background(Surface0), color = Surface0) {
                    XmoRoot(appViewModel, appState)
                }
            }
        }
    }
}

@Composable
private fun XmoRoot(appViewModel: AppViewModel, appState: AppUiState) {
    val baseUrl = appState.baseUrl
    when {
        !appState.loaded -> SplashScreen()
        baseUrl == null -> PairingScreen(appViewModel)
        else -> key(baseUrl) {
            AppRoot(
                appViewModel = appViewModel,
                appState = appState,
                baseUrl = baseUrl,
            )
        }
    }
}
