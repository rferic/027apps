package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.content.Context
import androidx.fragment.app.FragmentActivity
import java.io.File

/**
 * Factory that wires the production encrypted store: new auth-bound Android
 * Keystore key, per-action BiometricPrompt, private `filesDir/027apps/papers` root.
 */
object PaperLocalAttachments {
    fun createStore(
        context: Context,
        activityProvider: () -> FragmentActivity?,
        title: () -> String,
        subtitle: () -> String,
    ): PaperAttachmentStore {
        val applicationContext = context.applicationContext
        val authenticator = AndroidPaperAuthenticator(
            context = applicationContext,
            activityProvider = activityProvider,
            title = title,
            subtitle = subtitle,
        )
        val rootDir = PaperAttachmentPaths.root(applicationContext.filesDir)
        val crypto = KeystorePaperAttachmentCrypto(rootDir, authenticator)
        return PaperAttachmentStore(
            filesDir = applicationContext.filesDir,
            crypto = crypto,
            authenticator = authenticator,
        )
    }

    fun createStore(
        activity: Activity,
        title: () -> String,
        subtitle: () -> String,
    ): PaperAttachmentStore = createStore(
        context = activity,
        activityProvider = { activity.findFragmentActivity() },
        title = title,
        subtitle = subtitle,
    )

    /** Whether this phone holds any local encrypted attachment files. */
    fun hasStoredAttachments(filesDir: File): Boolean =
        PaperAttachmentPaths.hasStoredAttachments(PaperAttachmentPaths.root(filesDir))
}
