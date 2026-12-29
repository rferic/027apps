package com.rferic.zero27apps.ui

import android.app.Application
import android.util.Log
import androidx.glance.appwidget.updateAll
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.rferic.zero27apps.BuildConfig
import com.rferic.zero27apps.InstanceStore
import com.rferic.zero27apps.ServerUrl
import com.rferic.zero27apps.auth.EncryptedStringStore
import com.rferic.zero27apps.auth.InvitationLink
import com.rferic.zero27apps.auth.JoinLink
import com.rferic.zero27apps.auth.MigrationLink
import com.rferic.zero27apps.auth.sessionIdOf
import com.rferic.zero27apps.auth.KeystoreSecretCipher
import com.rferic.zero27apps.auth.SupabaseFactory
import com.rferic.zero27apps.auth.SessionRefresher
import com.rferic.zero27apps.auth.SessionRenewal
import com.rferic.zero27apps.auth.SessionRestore
import com.rferic.zero27apps.auth.RestoreOutcome
import com.rferic.zero27apps.auth.RenewalOutcome
import com.rferic.zero27apps.auth.refreshOutcome
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.ApiException
import com.rferic.zero27apps.data.AuthConfig
import com.rferic.zero27apps.data.ModuleDto
import com.rferic.zero27apps.data.UserDto
import com.rferic.zero27apps.data.WidgetDto
import com.rferic.zero27apps.data.FinancesExtractionRunner
import com.rferic.zero27apps.data.FinancesExtractionStore
import com.rferic.zero27apps.data.FinancesReviewDraftStore
import com.rferic.zero27apps.papers.local.PaperLocalAttachments
import com.rferic.zero27apps.data.PatchMeRequest
import com.rferic.zero27apps.data.RedeemRequest
import com.rferic.zero27apps.data.RefreshResult
import com.rferic.zero27apps.data.keepaliveOkHttpEngine
import io.github.jan.supabase.auth.OtpType
import io.github.jan.supabase.auth.SignOutScope
import com.rferic.zero27apps.prefs.PrefsStringStore
import com.rferic.zero27apps.ui.screens.PaperViewPreference
import com.rferic.zero27apps.ui.screens.PaperViewPreferenceStore
import com.rferic.zero27apps.ui.screens.loadAllPaperDocuments
import com.rferic.zero27apps.update.UpdateThrottle
import com.rferic.zero27apps.update.Updater
import com.rferic.zero27apps.FcmRegistrar
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.user.UserSession
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class LoginError { WRONG_CREDENTIALS, EMAIL_UNCONFIRMED, GENERIC }

/** Result of the last login attempt, so the form can show a message. */
data class LoginState(val pending: Boolean = false, val error: LoginError? = null)

/**
 * Owns the session: boots against the build-time instance, restores the
 * encrypted Supabase session, and loads the profile and modules through the
 * Core API. Everything the UI does is one method here, so previews and tests
 * never build their own clients.
 */
class AppViewModel(application: Application) : AndroidViewModel(application) {
    private companion object {
        const val PRIVACY_KEY = "privacy.masked"
        const val LOCATION_KEY = "shell.location"
    }

    private val prefs = PrefsStringStore(application)
    private val paperViewStore = PaperViewPreferenceStore(prefs)
    private val instanceStore = InstanceStore(prefs, BuildConfig.DEFAULT_INSTANCE_URL)
    private val sessionStore = EncryptedStringStore(
        KeystoreSecretCipher(),
        prefs,
        "session",
    )
    private val supabaseFactory = SupabaseFactory(sessionStore)

    private val _state = MutableStateFlow<AppState>(AppState.Loading)
    val state: StateFlow<AppState> = _state.asStateFlow()

    private val _login = MutableStateFlow(LoginState())
    val login: StateFlow<LoginState> = _login.asStateFlow()

    private val updater = Updater(application)
    private val updateThrottle = UpdateThrottle(prefs)
    /** The eye: only amounts are masked; the choice is remembered (default open). */
    private val _privacyMasked = MutableStateFlow(prefs.get(PRIVACY_KEY) == "true")
    val privacyMasked: StateFlow<Boolean> = _privacyMasked.asStateFlow()

    private val _update = MutableStateFlow<UpdateState>(UpdateState.None)
    val update: StateFlow<UpdateState> = _update.asStateFlow()

    private val _invite = MutableStateFlow(InviteState())
    val invite: StateFlow<InviteState> = _invite.asStateFlow()

    private val _migration = MutableStateFlow(MigrationState())
    val migration: StateFlow<MigrationState> = _migration.asStateFlow()

    /** The `/join/<code>` deep-link exchange, in flight or failed. */
    private val _joinLink = MutableStateFlow(JoinLinkState())
    val joinLink: StateFlow<JoinLinkState> = _joinLink.asStateFlow()

    /** The invitation screen's state machine, in a plain class the tests can drive. */
    private val inviteStore = InviteMembersStore(
        scope = viewModelScope,
        api = { if (_state.value is AppState.SignedIn) client else null },
        isAdmin = {
            val role = (_state.value as? AppState.SignedIn)?.user?.role
            role == "admin" || role == "super_admin"
        },
        instanceBase = { instanceStore.current() },
    )
    val inviteMembers: StateFlow<InviteMembersState> = inviteStore.state
    val joinCode: StateFlow<JoinCodeState> = inviteStore.joinCode
    val shareLink: StateFlow<InvitationShareLink?> = inviteStore.shareLink

    private var pendingLink: InvitationLink? = null
    /** The boot in flight; a deep link cancels it so it cannot overwrite the invite. */
    private var bootJob: Job? = null
    private var migrationWatchJob: Job? = null

    /** Instances the chooser offers: the build default plus the saved ones. */
    private val _instances = MutableStateFlow(instanceStore.known())
    val instances: StateFlow<List<String>> = _instances.asStateFlow()

    private var supabase: SupabaseClient? = null
    private var client: ApiClient? = null
    private var revalidating = false
    /**
     * The instance's public Supabase coordinates, read once at boot. A session
     * restore needs them to build a brand new client when the one in memory is
     * the part that got stuck.
     */
    private var authConfig: AuthConfig? = null

    /**
     * The only place the session is renewed. The boot, a 401 retry and the login
     * flow used to renew independently and could leave with the same refresh
     * token; Supabase reads the second use as theft and ends the whole session.
     */
    private val sessionRefresher = SessionRefresher(
        session = { supabase?.auth?.currentSessionOrNull() },
        refresh = {
            val current = supabase ?: error("no Supabase client")
            current.auth.refreshCurrentSession()
        },
    )

    init {
        refresh()
    }

    /** Retry from a failure screen, or after changing the instance. */
    /**
     * Asks the instance for its latest Android build. Silent on failure: an
     * updater that cannot check is not worth a screen.
     */
    private var bootCheckDone = false

    fun checkForUpdate(manual: Boolean = false) {
        val api = client ?: return
        // The first check of a launch always runs, so a new build shows up as
        // soon as the app opens; later automatic checks keep the six-hour throttle.
        val firstOfLaunch = !manual && !bootCheckDone
        if (!manual && !firstOfLaunch && !updateThrottle.shouldCheck()) return
        bootCheckDone = true
        updateThrottle.markChecked()
        if (manual) _update.value = UpdateState.Checking
        viewModelScope.launch {
            runCatching { api.androidApp() }
                .onSuccess { release ->
                    _update.value = if (release.versionCode > BuildConfig.VERSION_CODE) {
                        UpdateState.Available(release.versionName, release.apkUrl, release.sha256)
                    } else {
                        // A successful check always leaves the row settled: no button
                        // inviting a second check seconds later.
                        UpdateState.UpToDate
                    }
                }
                .onFailure {
                    // The automatic check is silent; a manual one must answer.
                    if (manual) _update.value = UpdateState.Failed
                }
        }
    }

    /** Downloads the new APK and hands it to the system installer. */
    fun installUpdate() {
        val available = _update.value as? UpdateState.Available ?: return
        _update.value = UpdateState.Downloading
        updater.downloadAndInstall(available.apkUrl, instanceStore.current(), available.sha256) { result ->
            _update.value = result.fold(
                onSuccess = { UpdateState.Installing },
                onFailure = { UpdateState.Failed },
            )
        }
    }

    /** The signed-in API client, for module screens (null before boot). */
    fun api(): ApiClient? = client

    /** Email of the current Supabase session, for the migration QR card. */
    fun currentEmail(): String? = supabase?.auth?.currentUserOrNull()?.email

    /** The active instance, for screens that are not signed in yet. */
    fun currentInstance(): String = instanceStore.current()

    fun refresh() {
        bootJob?.cancel()
        bootJob = viewModelScope.launch { boot() }
    }

    /** The signed-in shell, with the Papers list its home widget may list. */
    private suspend fun signedInState(
        instance: String,
        api: ApiClient,
        user: UserDto,
        modules: List<ModuleDto>,
        widgets: List<WidgetDto>,
    ): AppState.SignedIn {
        val papers = if (modules.any { it.key == "papers" }) {
            try {
                loadAllPaperDocuments(api, user.locale.ifBlank { "en" })
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                emptyList()
            }
        } else {
            emptyList()
        }
        return AppState.SignedIn(instance, user, modules, widgets, papers)
    }

    /** Refreshes the Papers documents the home widget lists, keeping the last list on failure. */
    fun refreshPaperRenewals() {
        val current = _state.value as? AppState.SignedIn ?: return
        if (current.modules.none { it.key == "papers" }) return
        val api = client ?: return
        viewModelScope.launch {
            val papers = try {
                loadAllPaperDocuments(api, current.user.locale.ifBlank { "en" })
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                return@launch
            }
            val latest = _state.value as? AppState.SignedIn ?: return@launch
            if (latest.instance != current.instance || latest.user.id != current.user.id) {
                return@launch
            }
            _state.value = latest.copy(paperRenewals = papers)
        }
    }

    /** Entry point for an invitation deep link, from either activity callback. */
    fun onInviteLink(raw: String) {
        val link = InvitationLink.parse(raw) ?: return
        handleInvite(link)
    }

    /**
     * Entry point for a `/join/<code>` link. The exchange is the user opening
     * the QR, never a prefetch; it turns the code into a 15-minute invitation
     * and then walks the same path as [onInviteLink]. False means the link was
     * not a join link and the caller should try the invitation parser.
     */
    fun onJoinLink(raw: String): Boolean {
        val link = JoinLink.parse(raw) ?: return false
        bootJob?.cancel()
        // A join QR is for a brand-new member. A phone signed in to another
        // instance must not hand its session (or the code) to that host: refuse
        // instead of switching silently, matching the invite flow's confirmation.
        if (link.crossesInstance(instanceStore.current(), hasStoredSession())) {
            _joinLink.value = JoinLinkState(error = JoinLinkError.WRONG_INSTANCE)
            return true
        }
        _joinLink.value = JoinLinkState(loading = true)
        viewModelScope.launch {
            try {
                // The exchange is public: a throwaway authless client, never the
                // signed-in session's bearer.
                val exchanged = publicApi(link.instance).use { it.exchangeJoinCode(link.code) }
                _joinLink.value = JoinLinkState()
                handleInvite(InvitationLink(exchanged.token, link.instance))
            } catch (error: ApiException) {
                _joinLink.value = JoinLinkState(error = joinLinkError(error))
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                _joinLink.value = JoinLinkState(
                    error = if (error.isNetworkFailure()) JoinLinkError.NETWORK else JoinLinkError.GENERIC,
                )
            }
        }
        return true
    }

    /** The join-code exchange failed: close the notice and stay on the shell. */
    fun dismissJoinLink() {
        _joinLink.value = JoinLinkState()
    }

    private fun handleInvite(link: InvitationLink) {
        // The link wins over a boot that is still resolving the session.
        bootJob?.cancel()
        val current = _state.value
        if (hasStoredSession()) {
            // Accepting would replace this session behind the person's back: ask
            // first. The preview is fetched before the dialog so the question is
            // written in the invitation's language, like the form behind it.
            // On a cold start the email is unknown; the dialog says "a session".
            pendingLink = link
            val account = supabase?.auth?.currentUserOrNull()?.email
                ?: (current as? AppState.SignedIn)?.user?.displayName
                ?: ""
            viewModelScope.launch {
                val preview = runCatching {
                    publicApi(link.instance).use { it.invitationPreview(link.token) }
                }.getOrNull()
                _invite.value = InviteState(confirmSwitch = account, switchInstance = link.instance, preview = preview)
            }
            return
        }
        openInvite(link)
    }

    /** The confirmation dialog: sign the open session out and continue. */
    fun confirmInviteSwitch() {
        val link = pendingLink ?: return
        viewModelScope.launch {
            endSession(revoked = false)
            openInvite(link)
        }
    }

    private fun openInvite(link: InvitationLink) {
        pendingLink = link
        _invite.value = InviteState(loading = true)
        _state.value = AppState.NeedsInvite(link)
        viewModelScope.launch {
            try {
                val preview = publicApi(link.instance).use { it.invitationPreview(link.token) }
                _invite.value = InviteState(preview = preview)
            } catch (error: ApiException) {
                _invite.value = InviteState(error = inviteError(error))
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                _invite.value = InviteState(error = InviteError.GENERIC)
            }
        }
    }

    /** The invitation preview failed (usually offline); try it again. */
    fun retryInvitePreview() {
        val link = pendingLink ?: return
        _invite.value = InviteState(loading = true)
        viewModelScope.launch {
            try {
                val preview = publicApi(link.instance).use { it.invitationPreview(link.token) }
                _invite.value = InviteState(preview = preview)
            } catch (error: ApiException) {
                _invite.value = InviteState(error = inviteError(error))
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                _invite.value = InviteState(error = InviteError.GENERIC)
            }
        }
    }

    fun cancelInvite() {
        pendingLink = null
        _invite.value = InviteState()
        refresh()
    }

    /**
     * Old phone: mints a 60-second QR and polls its state while the screen is
     * open. A used code means the new phone entered; the old session is then
     * revoked server-side by the new phone.
     */
    fun startMigration() {
        val api = client ?: return
        if (_state.value !is AppState.SignedIn) return
        migrationWatchJob?.cancel()
        // Keep the code on screen while the renewal is in flight: the previous
        // one stays valid until its own TTL, so there is nothing to hide.
        _migration.value = _migration.value.copy(loading = true, error = null)
        viewModelScope.launch {
            try {
                val created = api.createDeviceTransfer()
                _migration.value = MigrationState(
                    token = created.token,
                    transferId = created.transfer.id,
                    expiresAt = created.transfer.expiresAt,
                )
                watchMigration(api, created.transfer.id)
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                _migration.value = MigrationState(
                    error = if (error.isNetworkFailure()) MigrationError.NETWORK else MigrationError.GENERIC,
                )
            }
        }
    }

    private fun watchMigration(api: ApiClient, id: String) {
        migrationWatchJob?.cancel()
        migrationWatchJob = viewModelScope.launch {
            while (true) {
                delay(2_000)
                val status = runCatching { api.deviceTransferStatus(id) }.getOrNull() ?: continue
                _migration.value = _migration.value.copy(state = status.state)
                if (status.state != "pending") break
            }
            // A used code means the new phone is in. This one forgets the
            // session now instead of waiting for the token to be rejected: a
            // phone left signed in would keep its widget and its data visible.
            if (_migration.value.state == "used") {
                migrationWatchJob = null
                endSession(revoked = true)
            }
        }
    }

    /** Leaving the QR screen stops polling and forgets the code. */
    fun stopMigration() {
        migrationWatchJob?.cancel()
        migrationWatchJob = null
        _migration.value = MigrationState()
    }

    /**
     * New phone: a `/migrate` deep link accepts directly; a signed-in app
     * refuses. False means the link was not a migration one and the caller
     * should try the invitation parser.
     */
    fun onMigrationLink(raw: String): Boolean {
        val link = MigrationLink.parse(raw) ?: return false
        beginMigration(link)
        return true
    }

    /**
     * Scanner entry. A QR is a user action, but the host is not visible on it:
     * the same confirmation as an external link applies before moving the
     * account to a different instance.
     */
    fun onScannedMigration(link: MigrationLink) {
        beginMigration(link)
    }

    private fun beginMigration(link: MigrationLink) {
        if (hasStoredSession()) {
            _migration.value = MigrationState(error = MigrationError.SIGNED_IN, pendingLink = link)
            return
        }
        if (link.instance != instanceStore.current()) {
            _migration.value = MigrationState(confirmInstance = link.instance, pendingLink = link)
            return
        }
        // The link wins over a boot that is still resolving the session.
        bootJob?.cancel()
        acceptMigration(link)
    }

    /** The scan flow and the confirmation dialog land here; both are explicit. */
    fun confirmMigrationLink() {
        val link = _migration.value.pendingLink ?: return
        _migration.value = MigrationState()
        acceptMigration(link)
    }

    /**
     * A session on disk counts even while `boot()` is still running: on a cold
     * start the state is `Loading`, and a link processed in that window used to
     * clear the stored session before the app noticed it existed.
     */
    private fun hasStoredSession(): Boolean =
        _state.value is AppState.SignedIn ||
            runCatching { sessionStore.load() != null }.getOrDefault(false)

    /**
     * New phone: exchange the code for a Supabase magic-link hash, verify it,
     * open the shell, register this device, revoke the other devices and sign
     * the old phone's sessions out. No password and no refresh token travel.
     */
    fun acceptMigration(link: MigrationLink) {
        bootJob?.cancel()
        if (hasStoredSession()) {
            _migration.value = MigrationState(error = MigrationError.SIGNED_IN)
            return
        }
        _migration.value = MigrationState(loading = true)
        viewModelScope.launch {
            try {
                val api = apiFor(link.instance)
                val exchanged = api.exchangeDeviceTransfer(link.token)
                if (instanceStore.current() != link.instance) {
                    supabase = null
                }
                val instance = api.instance()
                val auth = instance.auth ?: throw ApiException("auth_unavailable", 503)
                val supabaseClient = supabaseFactory.create(auth.supabaseUrl, auth.supabaseAnonKey)
                supabase = supabaseClient
                supabaseClient.auth.awaitInitialization()
                supabaseClient.auth.verifyEmailOtp(
                    OtpType.Email.MAGIC_LINK,
                    exchanged.tokenHash,
                )
                api.resetSessionState()
                val me = api.me()
                val modules = api.myModules().modules
                val widgets = runCatching { api.dashboard("app").widgets }.getOrDefault(emptyList())
                instanceStore.save(link.instance)
                _instances.value = instanceStore.known()
                _migration.value = MigrationState(email = exchanged.email)
                _state.value = signedInState(link.instance, api, me, modules, widgets)

                // The old phone is expelled only after this one is fully in:
                // the new push device stays, the others are revoked and the old
                // sessions are signed out.
                val deviceId = registerPushAndWait(link.instance, supabaseClient)
                // Without a device id (no Play Services, FCM off) the old
                // phone still has to stop receiving push.
                runCatching { api.revokeOtherDevices(deviceId) }
                // The old phone's session is ended **on the server**: a real
                // migration showed the client-side signOut(OTHERS) leaving the
                // old refresh token alive. The session id in this JWT is what
                // keeps our own session out of the delete.
                val sessionId = sessionIdOf(supabaseClient.auth.currentSessionOrNull()?.accessToken)
                if (sessionId != null) runCatching { api.revokeOtherSessions(sessionId) }
                runCatching { supabaseClient.auth.signOut(SignOutScope.OTHERS) }
            } catch (error: ApiException) {
                _migration.value = MigrationState(
                    error = when {
                        // A code that is unknown, used or expired is a 404 by
                        // design; a revoked session is a 401.
                        error.status == 404 || error.status == 401 -> MigrationError.AUTH
                        error.network -> MigrationError.NETWORK
                        else -> MigrationError.GENERIC
                    },
                )
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                _migration.value = MigrationState(
                    error = if (error.isNetworkFailure()) MigrationError.NETWORK else MigrationError.GENERIC,
                )
            }
        }
    }

    /** Registers this install and waits for the server device id (push may fail). */
    private suspend fun registerPushAndWait(
        instance: String,
        client: SupabaseClient?,
    ): String? = suspendCancellableCoroutine { continuation ->
        val jwt = client?.auth?.currentSessionOrNull()?.accessToken
        if (jwt == null) {
            continuation.resume(null)
            return@suspendCancellableCoroutine
        }
        FcmRegistrar(getApplication()).configure(instance, jwt) { result ->
            if (continuation.isActive) {
                continuation.resume(
                    if (result.isSuccess) FcmRegistrar(getApplication()).deviceId() else null,
                )
            }
        }
    }

    /**
     * Redeems the invitation on the link's own instance and opens the shell.
     *
     * Session first (D21): an existing account signs in with its current
     * password **before** the redemption, so a wrong password never consumes
     * the invitation. A new account redeems first and signs in afterwards; if
     * that sign-in fails the account still exists and the user is sent to login
     * once, never a second redemption.
     *
     * An anonymous member invitation carries no name or email, so the form
     * supplies them. Typing an address that already has an account answers
     * `existing_account_signin_required`: the screens then ask for that
     * account's current password ([InviteState.signInRequired]) instead of
     * reporting a bare wrong password on a "choose a password" form.
     */
    /**
     * The person changed the email on an anonymous invitation: the previous
     * "existing account" answer and its error no longer describe this attempt.
     */
    fun editInviteIdentity() {
        _invite.value = _invite.value.withEditedIdentity()
    }

    fun acceptInvite(password: String, name: String, email: String) {
        val link = pendingLink ?: return
        val preview = _invite.value.preview ?: return
        if (preview.state != "pending" || _invite.value.pending) return
        // A named invitation carries the address; an anonymous one takes it
        // from the form. Same for the name, which only a new profile uses.
        val accountEmail = preview.email ?: email.trim()
        if (accountEmail.isEmpty()) return
        val signInRequired = _invite.value.signInRequired
        _invite.value = _invite.value.copy(pending = true, error = null)

        viewModelScope.launch {
            try {
                // Always the link's instance: `client` may belong to another one
                // after the person changed instances, and signing in there would
                // report a perfectly good password as wrong.
                if (instanceStore.current() != link.instance) {
                    sessionStore.clear()
                    clearWidget()
                    com.rferic.zero27apps.routines.RoutineSyncWorker.clear(getApplication())
                    supabase = null
                }
                val api = apiFor(link.instance)

                if (preview.accountExists || signInRequired) {
                    val supabaseClient = try {
                        signInForInvite(api, accountEmail, password)
                    } catch (error: Exception) {
                        if (error is kotlinx.coroutines.CancellationException) throw error
                        _invite.value = InviteState(
                            preview = preview,
                            signInRequired = signInRequired,
                            error = when {
                                isWrongCredentials(error) && signInRequired -> InviteError.EXISTING_SIGNIN_REQUIRED
                                isWrongCredentials(error) -> InviteError.WRONG_CREDENTIALS
                                error.isNetworkFailure() -> InviteError.NETWORK
                                else -> InviteError.GENERIC
                            },
                        )
                        return@launch
                    }
                    api.resetSessionState()
                    api.redeemInvitation(link.token, RedeemRequest(email = accountEmail))
                    openInvitationSession(api, link, supabaseClient)
                    return@launch
                }

                try {
                    api.redeemInvitation(
                        link.token,
                        RedeemRequest(
                            email = accountEmail,
                            name = if (preview.requiresIdentity) name.trim() else null,
                            password = password,
                        ),
                    )
                } catch (error: ApiException) {
                    // Anonymous invitation with an email that already has an
                    // account. The app never signs in on the invitee's behalf:
                    // it says so and switches the form to that account's
                    // current password, so the next tap is an explicit
                    // confirmation. The invitation stays pending.
                    if (preview.requiresIdentity && error.code == "existing_account_signin_required") {
                        _invite.value = InviteState(
                            preview = preview,
                            pending = false,
                            error = InviteError.EXISTING_SIGNIN_REQUIRED,
                            signInRequired = true,
                        )
                        return@launch
                    }
                    throw error
                }
                val supabaseClient = try {
                    signInForInvite(api, accountEmail, password)
                } catch (error: Exception) {
                    if (error is kotlinx.coroutines.CancellationException) throw error
                    // The account exists: a failed sign-in is a login notice, not
                    // another redemption attempt.
                    _invite.value = InviteState()
                    instanceStore.save(link.instance)
                    _instances.value = instanceStore.known()
                    _state.value = AppState.NeedsLogin(
                        link.instance,
                        LoginNotice.INVITATION_ACCEPTED,
                    )
                    return@launch
                }
                api.resetSessionState()
                openInvitationSession(api, link, supabaseClient)
            } catch (error: ApiException) {
                _invite.value = InviteState(
                    preview = preview,
                    error = inviteError(error),
                    signInRequired = signInRequired,
                )
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                _invite.value = InviteState(
                    preview = preview,
                    error = if (error.isNetworkFailure()) InviteError.NETWORK else InviteError.GENERIC,
                    signInRequired = signInRequired,
                )
            }
        }
    }

    /** Creates the link instance's Supabase client and signs in with its password. */
    private suspend fun signInForInvite(
        api: ApiClient,
        email: String,
        password: String,
    ): SupabaseClient {
        val instance = api.instance()
        val auth = instance.auth ?: throw ApiException("auth_unavailable", 503)
        val supabaseClient = supabaseFactory.create(auth.supabaseUrl, auth.supabaseAnonKey)
        supabase = supabaseClient
        supabaseClient.auth.awaitInitialization()
        supabaseClient.auth.signInWith(Email) {
            this.email = email
            this.password = password
        }
        return supabaseClient
    }

    /** Loads the shell after a redemption and remembers the link's instance. */
    private suspend fun openInvitationSession(
        api: ApiClient,
        link: InvitationLink,
        supabaseClient: SupabaseClient,
    ) {
        val me = api.me()
        val modules = api.myModules().modules
        val widgets = runCatching { api.dashboard("app").widgets }.getOrDefault(emptyList())
        instanceStore.save(link.instance)
        _instances.value = instanceStore.known()
        pendingLink = null
        _invite.value = InviteState()
        _state.value = signedInState(link.instance, api, me, modules, widgets)
        registerPush(link.instance, supabaseClient)
    }

    fun login(email: String, password: String) {
        _login.value = LoginState(pending = true)
        viewModelScope.launch {
            try {
                val api = ensureAuth()
                val auth = supabase ?: error("Supabase client is not ready")
                auth.auth.signInWith(Email) {
                    this.email = email.trim()
                    this.password = password
                }
                api.resetSessionState()
                val me = api.me()
                val modules = api.myModules().modules
                val widgets = runCatching { api.dashboard("app").widgets }.getOrDefault(emptyList())
                _login.value = LoginState()
                _state.value = signedInState(instanceStore.current(), api, me, modules, widgets)
                registerPush(instanceStore.current(), supabase)
            } catch (error: Exception) {
                _login.value = LoginState(error = loginError(error))
            }
        }
    }

    /**
     * The login screen can outlive the clients (a logout, an instance change or
     * a session that ended while the app was open). Rebuilds whatever is
     * missing for the current instance instead of signing in against nothing.
     */
    private suspend fun ensureAuth(): ApiClient {
        client?.let { api -> if (supabase != null) return api }
        val api = client ?: apiFor(instanceStore.current())
        val instance = api.instance()
        val auth = instance.auth ?: throw ApiException("auth_unavailable", 503)
        val created = supabaseFactory.create(auth.supabaseUrl, auth.supabaseAnonKey)
        supabase = created
        created.auth.awaitInitialization()
        return api
    }

    fun signOut() {
        viewModelScope.launch { endSession(revoked = false) }
    }

    /**
     * The migration dialog's "sign out and scan": the person accepted losing
     * this session, so the code they opened is redeemed right after.
     */
    fun signOutAndMigrate() {
        val link = _migration.value.pendingLink ?: return
        viewModelScope.launch {
            endSession(revoked = false)
            _migration.value = MigrationState()
            acceptMigration(link)
        }
    }

    /**
     * Ends the session in this device only. `revoked` explains it on the login
     * screen: the account was deactivated, deleted or its device revoked, so
     * the user did not log out.
     *
     * The API and Supabase clients belong to the instance, not to the session:
     * they stay alive so the login screen can sign in again. Closing them here
     * left `login()` without a client and it returned in silence.
     */
    private suspend fun endSession(revoked: Boolean) {
        // F-05: clear the signed-out user's persisted financial data (statement
        // bytes, chunk plan and review draft) before the session is forgotten,
        // so a later account on a shared device cannot read the previous one's
        // statements.
        clearFinancesDrafts()
        // F-03: wipe the in-memory Papers unlock session so the next account's
        // protected operations prompt again instead of reusing the key.
        PaperLocalAttachments.clearUnlockSession()
        // Logging out ends any in-memory statement extraction and its foreground service.
        FinancesExtractionRunner.shared.reset()
        if (!revoked) {
            // Revoke the device while the session is still valid: otherwise the
            // server keeps pushing a signed-out account's groups to this phone.
            // The API client refreshes a stale token and retries the 401.
            val registrar = FcmRegistrar(getApplication())
            registrar.deviceId()?.let { id -> runCatching { client?.revokeOwnDevice(id) } }
            registrar.forgetLocalDevice()
            runCatching { supabase?.auth?.signOut(SignOutScope.LOCAL) }
        }
        // Either way this device forgets the session, in memory and on disk.
        // After a revocation a network sign-out would only fail against the
        // dead token, so `clearSession` does the local part without the round trip.
        runCatching { supabase?.auth?.clearSession() }
        sessionStore.clear()
        clearWidget()
        com.rferic.zero27apps.routines.RoutineSyncWorker.clear(getApplication())
        prefs.remove(LOCATION_KEY)
        _login.value = LoginState()
        awaitLogin(if (revoked) LoginNotice.SESSION_REVOKED else null)
    }

    /** Deletes the signed-out user's persisted statement and review draft (F-05). */
    private fun clearFinancesDrafts() {
        val userId = (_state.value as? AppState.SignedIn)?.user?.id ?: return
        FinancesExtractionStore(getApplication(), userId).clear()
        FinancesReviewDraftStore(getApplication(), userId).clear()
    }

    /**
     * Coming back to the app is when a revoked session should disappear: the
     * Core already rejects a deactivated profile on every request, but a screen
     * that fetches nothing would keep showing old data until the next launch.
     */
    fun revalidateSession() {
        if (revalidating) return
        if (_state.value !is AppState.SignedIn) return
        val api = client ?: return
        revalidating = true
        viewModelScope.launch {
            try {
                api.me()
            } catch (_: ApiException) {
                // A network failure keeps the session; a revoked one already
                // ended it through the ApiClient callback.
            } finally {
                revalidating = false
            }
        }
    }

    fun lastUpdateCheckAt(): Long? = updateThrottle.lastCheckAt()

    /** Where the shell was: "home", "modules", "settings" or "module:<key>". */
    fun lastLocation(): String? = prefs.get(LOCATION_KEY)

    fun rememberLocation(value: String) {
        prefs.put(LOCATION_KEY, value)
    }

    /** Last Papers list view on this device; All when unset or invalid. */
    fun paperViewPreference(): PaperViewPreference = paperViewStore.load()

    fun rememberPaperViewPreference(preference: PaperViewPreference) {
        paperViewStore.save(preference)
    }

    fun togglePrivacy() {
        val next = !_privacyMasked.value
        _privacyMasked.value = next
        prefs.put(PRIVACY_KEY, next.toString())
        // The launcher widget follows the same switch, without waiting for the timer.
        com.rferic.zero27apps.widget.OweWidgetWorker.refreshNow(getApplication())
    }

    /** The live client, so a screen can subscribe to its realtime channel. */
    fun supabase(): SupabaseClient? = supabase

    /** The session token, for authenticated image requests (module icons). */
    fun accessToken(): String? = supabase?.auth?.currentSessionOrNull()?.accessToken

    /** Last push registration outcome, shown in Ajustes when it fails. */
    private val _pushStatus = MutableStateFlow<String?>(null)
    val pushStatus: StateFlow<String?> = _pushStatus.asStateFlow()

    /** Retries the push registration from Ajustes. */
    fun retryPush() {
        val instance = instanceStore.current()
        registerPush(instance, supabase)
    }

    /** Registers this installation for push once there is a session. */
    private fun registerPush(instance: String, supabaseClient: SupabaseClient?) {
        val jwt = supabaseClient?.auth?.currentSessionOrNull()?.accessToken
        if (jwt == null) {
            _pushStatus.value = "no_session"
            Log.w("Push", "no session token yet; skipping FCM registration")
            return
        }
        _pushStatus.value = "registering"
        FcmRegistrar(getApplication()).configure(instance, jwt) { result ->
            _pushStatus.value = result.fold(
                onSuccess = { "ok" },
                onFailure = { error ->
                    Log.w("Push", "FCM registration failed", error)
                    error.message ?: error::class.simpleName ?: "failed"
                },
            )
        }
    }

    /** Forgets the widget's data and repaints it, so nothing of the old session stays. */
    private suspend fun clearWidget() {
        val context = getApplication<Application>()
        com.rferic.zero27apps.widget.WidgetSnapshotStore(context).clear()
        // Repaint with the empty snapshot: the launcher kept the old balances.
        runCatching { com.rferic.zero27apps.widget.OweWidget().updateAll(context) }
    }

    /** Theme or locale: PATCH /me and refresh the cached profile. */
    fun updateProfile(theme: String? = null, locale: String? = null) {
        val api = client ?: return
        val current = _state.value as? AppState.SignedIn ?: return
        viewModelScope.launch {
            try {
                val user = api.patchMe(PatchMeRequest(theme = theme, locale = locale))
                _state.value = current.copy(user = user)
            } catch (_: ApiException) {
                // Keep the old value: the picker re-renders from the state.
            }
        }
    }

    // --- Invitations (sprint 18: quota, QR and requests) ---------------------

    /** Loads the invitation screen: quota, invitations, invitees and requests. */
    fun loadInvitations() = inviteStore.load()

    /** `POST /me/invitations`: mints a link and hands its full URL to the screen to copy. */
    fun createInviteLink() = inviteStore.createLink()

    /** Consumes the link the screen copied, so a re-open does not copy it twice. */
    /** Re-issues a pending invitation's link so the screen can show its QR. */
    fun revealInvitationLink(id: String) = inviteStore.revealLink(id)

    fun dismissShareLink() = inviteStore.dismissShareLink()

    /** Revokes the pending invitation whose QR dialog is open. */
    fun revokeFromShareLink(id: String) = inviteStore.revokeFromDialog(id)

    /** Clears the one-shot failure the invitation screen has already shown. */
    fun consumeInviteError() = inviteStore.consumeError()

    /** `DELETE /me/invitations/{id}`: revokes one of the caller's pending invitations. */
    fun revokeInvitation(id: String) = inviteStore.revoke(id)

    /** `POST /me/invitation-requests`: ask the administrator for more seats. */
    fun requestQuota(amount: Int, reason: String?) = inviteStore.request(amount, reason)

    /** `POST /me/invitation-requests/{id}/cancel`: withdraw a pending request. */
    fun cancelRequest(id: String) = inviteStore.cancelRequest(id)

    /** `POST /me/join-codes`: mints a 90-second QR code; the screen renews it. */
    fun createJoinCode() = inviteStore.createJoinCode()

    /** Leaving the QR screen forgets the code; the token is never persisted. */
    fun stopJoinCode() = inviteStore.stopJoinCode()

    /**
     * Adds an instance to the chooser without switching to it. Returns the
     * normalised URL, or null when the build cannot accept it.
     */
    fun rememberInstance(raw: String): String? {
        val normalized = ServerUrl.normalize(raw, requireHttps = !BuildConfig.DEBUG) ?: return null
        instanceStore.remember(normalized)
        _instances.value = instanceStore.known()
        return normalized
    }

    /**
     * Forgets a saved instance. The active one cannot be removed: the picker
     * hides the action for it, and the store would silently fall back.
     */
    fun forgetInstance(url: String): Boolean {
        if (url == instanceStore.current()) return false
        instanceStore.forget(url)
        _instances.value = instanceStore.known()
        return true
    }

    /** Points the app at another instance and starts signed out. */
    fun changeInstance(raw: String): Boolean {
        val normalized = ServerUrl.normalize(raw, requireHttps = !BuildConfig.DEBUG) ?: return false
        viewModelScope.launch {
            clearFinancesDrafts()
            PaperLocalAttachments.clearUnlockSession()
            FinancesExtractionRunner.shared.reset()
            val registrar = FcmRegistrar(getApplication())
            registrar.deviceId()?.let { id -> runCatching { client?.revokeOwnDevice(id) } }
            registrar.forgetLocalDevice()
            runCatching { supabase?.auth?.signOut(SignOutScope.LOCAL) }
            sessionStore.clear()
            clearWidget()
            com.rferic.zero27apps.routines.RoutineSyncWorker.clear(getApplication())
            prefs.remove(LOCATION_KEY)
            client?.close()
            client = null
            supabase = null
            instanceStore.save(normalized)
            _instances.value = instanceStore.known()
            boot()
        }
        return true
    }

    private suspend fun boot() {
        // A pending invitation wins over the session boot: a boot that finishes
        // after the link must not replace the invite screen with the shell.
        if (pendingLink != null) return
        _state.value = AppState.Loading
        try {
            bootInternal()
        } finally {
            pendingLink?.let { link ->
                if (_state.value !is AppState.NeedsInvite) {
                    _state.value = AppState.NeedsInvite(link)
                }
            }
        }
    }

    private suspend fun bootInternal() {
        // Pin on first boot so an update never moves the install to another
        // instance just because the new build compiled a different default.
        val base = instanceStore.pinDefault()
        try {
            val api = apiFor(base)
            val instance = api.instance()
            val auth = instance.auth ?: throw ApiException("auth_unavailable", 503)
            authConfig = auth
            // An unreadable blob is not the same as no session: Android can
            // invalidate the keystore key behind our back (a lock-screen change,
            // a restored backup), and the app used to say nothing about it.
            val storedSession = runCatching { sessionStore.load() }
            val unreadableSession = storedSession.isFailure
            if (unreadableSession) {
                android.util.Log.w(
                    "027apps",
                    "stored session unreadable: ${storedSession.exceptionOrNull()?.javaClass?.simpleName}",
                )
            }
            val supabaseClient = supabaseFactory.create(auth.supabaseUrl, auth.supabaseAnonKey)
            supabase = supabaseClient
            try {
                supabaseClient.auth.awaitInitialization()
            } catch (error: Exception) {
                if (error is kotlinx.coroutines.CancellationException) throw error
                // An init that finds no session is not a rejection: the blob may
                // still be fine, so it gets the same treatment as the boot below.
                when (renewal(unreadableSession).apply(refreshOutcome(error))) {
                    RenewalOutcome.USABLE -> Unit
                    RenewalOutcome.REVOKED -> {
                        _state.value = AppState.NeedsLogin(
                            base,
                            if (unreadableSession) LoginNotice.SESSION_UNREADABLE else LoginNotice.SESSION_REVOKED,
                        )
                        return
                    }
                    RenewalOutcome.PLAIN_LOGIN -> {
                        _state.value = AppState.NeedsLogin(
                            base,
                            if (unreadableSession) LoginNotice.SESSION_UNREADABLE else null,
                        )
                        return
                    }
                    RenewalOutcome.UNREACHABLE -> {
                        _state.value = AppState.Failure(FailureReason.NETWORK)
                        return
                    }
                }
            }
            // Before the session branch: a fresh install must be able to update
            // from the login screen, without signing in first.
            checkForUpdate()
            // A boot can come up without a session even when the blob is fine
            // (Android killed the process while the app was in the background),
            // and the SDK instance itself can be the part that got stuck. Put it
            // back, one retry on a brand new client, and keep the blob either
            // way: a failed import is not a rejection, and Supabase is the only
            // one allowed to call a session dead.
            if (!unreadableSession && supabase?.auth?.currentSessionOrNull() == null) {
                restoreStoredSession()
            }
            if (supabase?.auth?.currentSessionOrNull() == null) {
                // No rejection to report and no blob to destroy: the login is
                // shown plain. Only a blob Android can no longer decrypt is
                // worth a notice.
                _state.value = AppState.NeedsLogin(
                    base,
                    if (unreadableSession) LoginNotice.SESSION_UNREADABLE else null,
                )
                return
            }
            // A revoked refresh token must fail now, not after the first API
            // call; a token that is still inside its useful life is not renewed
            // at all, because a second rotation of the same token is what
            // Supabase reads as theft.
            when (renewal(unreadableSession).apply(sessionRefresher.ensure())) {
                RenewalOutcome.USABLE -> Unit
                RenewalOutcome.REVOKED -> {
                    _state.value = AppState.NeedsLogin(base, LoginNotice.SESSION_REVOKED)
                    return
                }
                RenewalOutcome.PLAIN_LOGIN -> {
                    _state.value = AppState.NeedsLogin(
                        base,
                        if (unreadableSession) LoginNotice.SESSION_UNREADABLE else null,
                    )
                    return
                }
                RenewalOutcome.UNREACHABLE -> {
                    _state.value = AppState.Failure(FailureReason.NETWORK)
                    return
                }
            }
            val me = try {
                api.me()
            } catch (error: ApiException) {
                when (error.code) {
                    "unauthorized" -> {
                        sessionStore.clear()
                        clearWidget()
                        com.rferic.zero27apps.routines.RoutineSyncWorker.clear(getApplication())
                        _state.value = AppState.NeedsLogin(base, LoginNotice.SESSION_REVOKED)
                        return
                    }
                    // No credential to send and nothing restorable: a plain
                    // login, without clearing a blob that was never rejected.
                    "session_missing" -> {
                        _state.value = AppState.NeedsLogin(base, null)
                        return
                    }
                }
                throw error
            }
            val modules = api.myModules().modules
            val widgets = runCatching { api.dashboard("app").widgets }.getOrDefault(emptyList())
            _state.value = signedInState(base, api, me, modules, widgets)
            registerPush(base, supabase)
        } catch (error: ApiException) {
            _state.value = AppState.Failure(failureReason(error))
        } catch (error: Exception) {
            if (error is kotlinx.coroutines.CancellationException) throw error
            _state.value = AppState.Failure(FailureReason.UNKNOWN)
        }
    }

    private suspend fun awaitLogin(notice: LoginNotice? = null) {
        FinancesExtractionRunner.shared.reset()
        _state.value = AppState.NeedsLogin(instanceStore.current(), notice)
    }

    private fun apiFor(base: String): ApiClient {
        client?.close()
        val api = ApiClient(
            baseUrl = base,
            engine = keepaliveOkHttpEngine(),
            token = { supabase?.auth?.currentSessionOrNull()?.accessToken },
            // One renewal at a time, and none while the token is still good:
            // two clients rotating the same refresh token is what ends the
            // session for everybody (SessionRefresher).
            refresh = { sessionRefresher.ensure() },
            onSessionEnded = { endSession(revoked = true) },
            // A request with no session to send is not a rejection: the server
            // never judged it, so the app shows the plain login instead of
            // clearing a stored session and calling it revoked.
            onNeedsLogin = { awaitLogin() },
            restoreSession = { restoreStoredSession() },
            protectionBypass = BuildConfig.VERCEL_PROTECTION_BYPASS,
        )
        client = api
        return api
    }

    /**
     * What a failed init or renewal may do with the stored session. An unreadable
     * blob cannot be restored, so it never reaches the import.
     */
    private fun renewal(unreadableBlob: Boolean) = SessionRenewal(
        restore = { if (unreadableBlob) false else restoreStoredSession() },
        clear = { sessionStore.clear() },
    )

    /**
     * Puts the stored session back into the SDK when it lost it without a
     * rejection: a resume can leave the in-memory session empty while the
     * encrypted blob is fine. The first attempt uses the client that is there,
     * and a brand new one gets exactly one more chance: after a resume the SDK
     * instance itself can be the part that got stuck.
     *
     * Never touches the disk, so a blob that does not come back stays where it
     * is. One line per failed branch reaches logcat with the exception class
     * and never a token, so a recurrence tells us which one fired.
     */
    private suspend fun restoreStoredSession(): Boolean =
        SessionRestore(
            store = sessionStore,
            currentSession = { supabase?.auth?.currentSessionOrNull() },
            importInto = { session, fresh -> importStored(session, fresh) },
        ).run() == RestoreOutcome.RESTORED

    /**
     * Imports [session] into the client in place, or into a brand new one when
     * [fresh], and answers what it threw — null once the SDK has a session. A
     * successful fresh import replaces the client the app uses; one that fails
     * is closed, so it cannot become a second owner of the same refresh token.
     */
    private suspend fun importStored(session: UserSession, fresh: Boolean): Throwable? {
        var created: SupabaseClient? = null
        return try {
            val client = if (fresh) {
                val auth = authConfig ?: error("no auth config to build a client from")
                supabaseFactory.create(auth.supabaseUrl, auth.supabaseAnonKey).also { created = it }
                    .also { it.auth.awaitInitialization() }
            } else {
                supabase ?: error("no Supabase client")
            }
            client.auth.importSession(session)
            val restored = client.auth.currentSessionOrNull() != null
            if (restored && fresh) supabase = client
            if (restored) null else IllegalStateException("the import left no session")
        } catch (error: Exception) {
            created?.let { runCatching { it.close() } }
            if (error is kotlinx.coroutines.CancellationException) throw error
            error
        }
    }

    /**
     * A throwaway client with no session and no token, for public endpoints such
     * as the join-code exchange. It never touches [client], so a public call
     * against another host cannot reuse (or leak) the signed-in bearer.
     */
    private fun publicApi(base: String): ApiClient =
        ApiClient(
            baseUrl = base,
            engine = keepaliveOkHttpEngine(),
            token = { null },
            refresh = { RefreshResult.Rejected },
            onSessionEnded = {},
            protectionBypass = BuildConfig.VERCEL_PROTECTION_BYPASS,
        )

    private fun failureReason(error: ApiException): FailureReason = when {
        error.network -> FailureReason.NETWORK
        error.code == "auth_unavailable" -> FailureReason.AUTH_UNAVAILABLE
        else -> FailureReason.UNKNOWN
    }

    private fun inviteError(error: ApiException): InviteError = when {
        error.code == "invitation_expired" -> InviteError.EXPIRED
        error.code == "invitation_used" -> InviteError.USED
        error.code == "not_found" -> InviteError.NOT_FOUND
        error.code == "existing_account_signin_required" -> InviteError.EXISTING_SIGNIN_REQUIRED
        error.code == "validation_failed" -> InviteError.VALIDATION
        error.code == "rate_limited" -> InviteError.RATE_LIMITED
        error.code == "conflict" -> InviteError.CONFLICT
        error.network -> InviteError.NETWORK
        else -> InviteError.GENERIC
    }

    private fun joinLinkError(error: ApiException): JoinLinkError = when {
        error.code == "join_code_used" -> JoinLinkError.USED
        error.code == "invitation_quota_exhausted" -> JoinLinkError.QUOTA_EXHAUSTED
        // An unknown or expired code is a `not_found` by design.
        error.code == "not_found" -> JoinLinkError.EXPIRED
        error.code == "rate_limited" -> JoinLinkError.RATE_LIMITED
        error.network -> JoinLinkError.NETWORK
        else -> JoinLinkError.GENERIC
    }

    /** Supabase Auth says the password is wrong (as opposed to a network error). */
    private fun isWrongCredentials(error: Exception): Boolean {
        val text = error.message.orEmpty()
        return text.contains("Invalid login", ignoreCase = true) ||
            text.contains("invalid_grant", ignoreCase = true) ||
            text.contains("Invalid credentials", ignoreCase = true)
    }

    private fun Exception.isNetworkFailure(): Boolean =
        this is java.io.IOException || cause is java.io.IOException

    private fun loginError(error: Exception): LoginError {
        val text = error.message.orEmpty()
        return when {
            text.contains("Invalid login", ignoreCase = true) -> LoginError.WRONG_CREDENTIALS
            text.contains("Email not confirmed", ignoreCase = true) -> LoginError.EMAIL_UNCONFIRMED
            else -> LoginError.GENERIC
        }
    }

    override fun onCleared() {
        client?.close()
        super.onCleared()
    }
}
