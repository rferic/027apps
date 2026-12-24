package com.rferic.zero27apps.papers.local

import android.app.Activity
import android.content.Context
import androidx.fragment.app.FragmentActivity
import java.io.File

/**
 * Factory that wires the production encrypted store: new auth-bound Android
 * Keystore key, one in-memory unlock session shared by every store instance in
 * the process (cleared on background and cleared by process death), and the
 * private `filesDir/027apps/papers` root.
 */
object PaperLocalAttachments {
    /**
     * Process-wide unlock session: one authentication covers every protected
     * local-attachment operation until two minutes of inactivity, the app goes
     * to the background or the process dies. It is never persisted.
     */
    private val unlockSession = PaperUnlockSession()

    fun createStore(
        context: Context,
        activityProvider: () -> FragmentActivity?,
        title: () -> String,
        subtitle: () -> String,
        instance: String?,
        userId: String?,
    ): PaperAttachmentStore {
        val applicationContext = context.applicationContext
        val authenticator = AndroidPaperAuthenticator(
            context = applicationContext,
            activityProvider = activityProvider,
            title = title,
            subtitle = subtitle,
        )
        // F-03: scope files, wrapped key and metadata to this instance+user, so
        // a later account on a shared phone cannot read, export or prune the
        // previous account's scans. Existing flat-layout installs migrate in.
        val namespace = if (instance.isNullOrBlank() || userId.isNullOrBlank()) {
            null
        } else {
            PaperAttachmentPaths.namespaceOf(instance, userId)
        }
        val rootDir = PaperAttachmentPaths.root(applicationContext.filesDir, namespace)
        if (namespace != null) {
            PaperAttachmentPaths.migrateLegacyRoot(applicationContext.filesDir, rootDir)
        }
        val crypto = KeystorePaperAttachmentCrypto(
            rootDir = rootDir,
            authenticator = authenticator,
            unlockSession = unlockSession,
        )
        return PaperAttachmentStore(
            filesDir = applicationContext.filesDir,
            crypto = crypto,
            authenticator = authenticator,
            namespace = namespace,
        )
    }

    fun createStore(
        activity: Activity,
        title: () -> String,
        subtitle: () -> String,
        instance: String?,
        userId: String?,
    ): PaperAttachmentStore = createStore(
        context = activity,
        activityProvider = { activity.findFragmentActivity() },
        title = title,
        subtitle = subtitle,
        instance = instance,
        userId = userId,
    )

    /** Whether this phone holds any local encrypted attachment files. */
    fun hasStoredAttachments(filesDir: File): Boolean =
        PaperAttachmentPaths.hasStoredAttachments(PaperAttachmentPaths.root(filesDir))

    /**
     * Called when the app goes to the background: wipes the in-memory unlock
     * session so the next protected operation asks for authentication again,
     * except across a just-armed external viewer or share handoff.
     */
    fun onAppStopped() {
        unlockSession.onAppStopped()
    }

    /**
     * Wipes the in-memory unlock session unconditionally so the next protected
     * operation asks for authentication again.
     */
    fun clearUnlockSession() {
        unlockSession.clear()
    }

    /**
     * Deletes leftover decrypted image viewer copies from the private cache,
     * keeping any live view session; called when the app returns to the
     * foreground.
     */
    fun pruneViewCache(context: Context) {
        PaperAttachmentOpener.pruneViewCache(context, purgeOrphans = true)
    }
}
