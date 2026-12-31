package dev.xmoruto.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build

class ApkInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_INTENT)
                }
                if (confirm != null) {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    runCatching { context.startActivity(confirm) }.onFailure { error ->
                        AppViewModel.reportInstallResult(
                            false,
                            "Could not open the installer: ${error.message ?: "unknown error"}",
                        )
                    }
                } else {
                    AppViewModel.reportInstallResult(false, "Could not open the installer.")
                }
            }
            PackageInstaller.STATUS_SUCCESS -> {
                AppViewModel.reportInstallResult(
                    true,
                    "Update installed. Reopen xmo-ruto to use the new version.",
                )
            }
            else -> {
                val detail = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
                val reason = statusLabel(
                    intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE),
                )
                AppViewModel.reportInstallResult(
                    false,
                    "Install failed: $reason${if (detail.isNullOrBlank()) "" else " ($detail)"}",
                )
            }
        }
    }

    private fun statusLabel(status: Int): String = when (status) {
        PackageInstaller.STATUS_FAILURE_BLOCKED -> "blocked by the system"
        PackageInstaller.STATUS_FAILURE_ABORTED -> "aborted"
        PackageInstaller.STATUS_FAILURE_INVALID -> "the downloaded file is not a valid update"
        PackageInstaller.STATUS_FAILURE_CONFLICT -> "package conflict with the installed app"
        PackageInstaller.STATUS_FAILURE_STORAGE -> "not enough storage"
        PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "incompatible with this device"
        PackageInstaller.STATUS_FAILURE_TIMEOUT -> "timed out"
        else -> "unknown error"
    }
}
