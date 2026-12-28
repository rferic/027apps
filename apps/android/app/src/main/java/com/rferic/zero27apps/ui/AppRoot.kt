package com.rferic.zero27apps.ui

import android.content.Intent
import android.net.Uri
import androidx.core.net.toUri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Button
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.rferic.zero27apps.StartAction
import com.rferic.zero27apps.StartTarget
import com.rferic.zero27apps.ui.components.AppAlertDialog
import com.rferic.zero27apps.ui.components.BrandWordmark
import com.rferic.zero27apps.ui.components.DialogConfirmButton
import com.rferic.zero27apps.ui.components.DialogDismissButton
import com.rferic.zero27apps.ui.components.AppBottomBar
import com.rferic.zero27apps.ui.components.ModuleActionsSheet
import com.rferic.zero27apps.data.InvitationQuotaDto
import com.rferic.zero27apps.papers.local.PaperLocalAttachments
import com.rferic.zero27apps.ui.i18n.AppStrings
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.migration.MigrationProgressScreen
import com.rferic.zero27apps.ui.migration.MigrationQrScreen
import com.rferic.zero27apps.ui.migration.MigrationScanScreen
import com.rferic.zero27apps.ui.admin.AdminAccess
import com.rferic.zero27apps.ui.admin.AdminScreen
import com.rferic.zero27apps.ui.admin.AiAdminScreen
import com.rferic.zero27apps.ui.admin.ApiKeysScreen
import com.rferic.zero27apps.ui.admin.BackupsScreen
import com.rferic.zero27apps.ui.admin.CategoriesScreen
import com.rferic.zero27apps.ui.admin.InvitationRequestsScreen
import com.rferic.zero27apps.ui.admin.InstanceSettingsScreen
import com.rferic.zero27apps.ui.admin.AdminSection
import com.rferic.zero27apps.ui.admin.LocalAdminTabSelect
import com.rferic.zero27apps.ui.admin.InvitationsScreen
import com.rferic.zero27apps.ui.admin.ModulesScreen
import com.rferic.zero27apps.ui.admin.PeopleScreen
import com.rferic.zero27apps.ui.screens.HomeScreen
import com.rferic.zero27apps.ui.screens.InviteScreen
import com.rferic.zero27apps.ui.screens.InviteMembersScreen
import com.rferic.zero27apps.ui.screens.NotificationsScreen
import com.rferic.zero27apps.ui.screens.LoginScreen
import com.rferic.zero27apps.ui.screens.quotaFraction
import com.rferic.zero27apps.ui.screens.OweNoScreen
import com.rferic.zero27apps.ui.screens.DatesScreen
import com.rferic.zero27apps.ui.screens.RoutinesScreen
import com.rferic.zero27apps.ui.screens.PapersScreen
import com.rferic.zero27apps.ui.screens.TodoScreen
import com.rferic.zero27apps.ui.screens.FinancesScreen
import com.rferic.zero27apps.ui.screens.ModulesScreen
import com.rferic.zero27apps.ui.screens.ConnectionsScreen
import com.rferic.zero27apps.ui.screens.SettingsScreen
import com.rferic.zero27apps.ui.screens.SupportScreen
import androidx.compose.ui.graphics.Color
import com.rferic.zero27apps.ui.components.LoadingIndicator
import com.rferic.zero27apps.ui.theme.LocalPalette
import com.rferic.zero27apps.ui.theme.ModuleTheme
import com.rferic.zero27apps.ui.theme.moduleAccent
import com.rferic.zero27apps.ui.theme.appGradient
import com.rferic.zero27apps.ui.theme.ThemePreference
import com.rferic.zero27apps.ui.theme.Zero27AppsTheme
import java.util.Locale
import kotlinx.coroutines.launch

/**
 * The whole app renders from [AppViewModel.state]. A signed-in user gets the
 * three-tab shell; everything else is a full screen, so there is no way to
 * reach a tab without a session. The copy follows the device language.
 */
@Composable
fun AppRoot(
    deepLink: String? = null,
    startAction: String? = null,
    startGroup: String? = null,
    startEvent: String? = null,
    onStartConsumed: () -> Unit = {},
    viewModel: AppViewModel = viewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val login by viewModel.login.collectAsStateWithLifecycle()
    val invite by viewModel.invite.collectAsStateWithLifecycle()
    val instances by viewModel.instances.collectAsStateWithLifecycle()
    val privacyMasked by viewModel.privacyMasked.collectAsStateWithLifecycle()
    val update by viewModel.update.collectAsStateWithLifecycle()
    val migration by viewModel.migration.collectAsStateWithLifecycle()
    val inviteMembers by viewModel.inviteMembers.collectAsStateWithLifecycle()
    val joinCode by viewModel.joinCode.collectAsStateWithLifecycle()
    val shareLink by viewModel.shareLink.collectAsStateWithLifecycle()
    val joinLink by viewModel.joinLink.collectAsStateWithLifecycle()
    val pushStatus by viewModel.pushStatus.collectAsStateWithLifecycle()
    var scanningMigration by rememberSaveable { mutableStateOf(false) }
    var showingMigrationQr by rememberSaveable { mutableStateOf(false) }
    var showingInviteMembers by rememberSaveable { mutableStateOf(false) }
    var showingNotifications by rememberSaveable { mutableStateOf(false) }
    var showingAdmin by rememberSaveable { mutableStateOf(false) }
    var showingPeople by rememberSaveable { mutableStateOf(false) }
    var showingInvitations by rememberSaveable { mutableStateOf(false) }
    var showingModules by rememberSaveable { mutableStateOf(false) }
    var showingCategories by rememberSaveable { mutableStateOf(false) }
    var showingApiKeys by rememberSaveable { mutableStateOf(false) }
    var showingInstanceSettings by rememberSaveable { mutableStateOf(false) }
    var showingRequests by rememberSaveable { mutableStateOf(false) }
    var showingBackups by rememberSaveable { mutableStateOf(false) }
    var showingAdminAi by rememberSaveable { mutableStateOf(false) }
    var showingSupport by rememberSaveable { mutableStateOf(false) }
    var showingConnections by rememberSaveable { mutableStateOf(false) }

    // Signing out is a clean slate: the next sign-in starts on the shell, not on
    // whatever full screen the previous session left open.
    LaunchedEffect(state is AppState.SignedIn) {
        if (state !is AppState.SignedIn) {
            showingInviteMembers = false
            showingNotifications = false
            showingAdmin = false
            showingPeople = false
            showingInvitations = false
            showingModules = false
            showingCategories = false
            showingApiKeys = false
            showingInstanceSettings = false
            showingRequests = false
            showingBackups = false
            showingAdminAi = false
            showingSupport = false
            showingConnections = false
            showingMigrationQr = false
            scanningMigration = false
        }
    }

    LaunchedEffect(deepLink) {
        val link = deepLink ?: return@LaunchedEffect
        if (!viewModel.onMigrationLink(link) && !viewModel.onJoinLink(link)) viewModel.onInviteLink(link)
    }

    // A push for an invitation request or its resolution opens the invitation
    // screen; no role check here because the server only sends the request push
    // to administrators. The action is one-shot: consuming it lets an identical
    // next push re-fire this effect instead of being swallowed by the same value.
    LaunchedEffect(startAction) {
        if (StartAction.targetOf(startAction) == StartTarget.INVITE) {
            showingInviteMembers = true
            onStartConsumed()
        }
    }

    // Coming back to the app is the natural moment to ask for a newer build and
    // to notice that the session was revoked while the app was in the
    // background; the view model throttles the update check. Going to the
    // background wipes the Papers in-memory unlock session, except across the
    // one-shot handoff right after launching an external viewer or share.
    val lifecycleOwner = LocalLifecycleOwner.current
    val lifecycleContext = LocalContext.current.applicationContext
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) {
                viewModel.checkForUpdate()
                viewModel.revalidateSession()
                viewModel.refreshPaperRenewals()
                PaperLocalAttachments.pruneViewCache(lifecycleContext)
            } else if (event == Lifecycle.Event.ON_STOP) {
                PaperLocalAttachments.onAppStopped()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val theme = (state as? AppState.SignedIn)?.user?.theme?.toThemePreference()
        ?: ThemePreference.SYSTEM
    val profileLocale = (state as? AppState.SignedIn)?.user?.locale
    val language = profileLocale ?: Locale.getDefault().language
    val strings = remember(language) { AppStrings.forLanguage(language) }

    // The bottom bar stays visible while an Administración screen is open: a
    // tab tap closes the admin surface and lands the shell on that tab.
    val adminTabSelect: (Int) -> Unit = { index ->
        showingAdmin = false
        showingPeople = false
        showingInvitations = false
        showingModules = false
        showingCategories = false
        showingApiKeys = false
        showingInstanceSettings = false
        showingRequests = false
        showingBackups = false
        showingAdminAi = false
        viewModel.rememberLocation(
            when (index) {
                ShellNavigation.HOME -> "home"
                ShellNavigation.MODULES -> "modules"
                else -> "settings"
            },
        )
    }

    Zero27AppsTheme(preference = theme) {
        Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
            CompositionLocalProvider(
                LocalStrings provides strings,
                com.rferic.zero27apps.ui.privacy.LocalPrivacyMasked provides privacyMasked,
                com.rferic.zero27apps.ui.components.LocalTogglePrivacy provides viewModel::togglePrivacy,
                LocalAdminTabSelect provides adminTabSelect,
            ) {
                when (val current = state) {
                    AppState.Loading -> Splash(viewModel.currentInstance())
                    is AppState.NeedsLogin -> if (scanningMigration) {
                        MigrationScanScreen(
                            state = migration,
                            onScanned = { link ->
                                scanningMigration = false
                                viewModel.onScannedMigration(link)
                            },
                            onCancel = { scanningMigration = false },
                        )
                    } else if (migration.loading) {
                        // The exchange takes a moment: showing the login form
                        // while it happens reads as "it failed".
                        MigrationProgressScreen()
                    } else {
                        LoginScreen(
                            instance = current.instance,
                            knownInstances = instances,
                            state = login,
                            update = update,
                            notice = current.notice,
                            onLogin = viewModel::login,
                            onScanMigration = { scanningMigration = true },
                            onRememberInstance = viewModel::rememberInstance,
                            onChangeInstance = viewModel::changeInstance,
                            onForgetInstance = viewModel::forgetInstance,
                            onInstallUpdate = viewModel::installUpdate,
                        )
                    }
                    is AppState.NeedsInvite -> InviteScreen(
                        link = current.link,
                        state = invite,
                        onSubmit = viewModel::acceptInvite,
                        onEmailChanged = viewModel::editInviteIdentity,
                        onRetry = viewModel::retryInvitePreview,
                        onCancel = viewModel::cancelInvite,
                    )
                    is AppState.SignedIn -> if (showingInviteMembers) {
                        androidx.activity.compose.BackHandler { showingInviteMembers = false }
                        InviteMembersScreen(
                            instance = current.instance,
                            user = current.user,
                            state = inviteMembers,
                            realtime = viewModel.supabase(),
                            joinCode = joinCode,
                            shareLink = shareLink,
                            onBack = { showingInviteMembers = false },
                            onRefresh = viewModel::loadInvitations,
                            onCreateLink = viewModel::createInviteLink,
                            onRevealLink = viewModel::revealInvitationLink,
                            onDismissShareLink = viewModel::dismissShareLink,
                            onRevokeFromShareLink = viewModel::revokeFromShareLink,
                            onRequest = viewModel::requestQuota,
                            onCancelRequest = viewModel::cancelRequest,
                            onConsumeError = viewModel::consumeInviteError,
                            onMintQr = viewModel::createJoinCode,
                            onStopQr = viewModel::stopJoinCode,
                        )
                    } else if (showingNotifications) {
                        androidx.activity.compose.BackHandler { showingNotifications = false }
                        NotificationsScreen(
                            api = viewModel.api()!!,
                            token = viewModel.accessToken(),
                            pushStatus = pushStatus,
                            onRetryPush = viewModel::retryPush,
                            onBack = { showingNotifications = false },
                            iconUrl = { key -> viewModel.api()?.moduleIconUrl(key) },
                        )
                    } else if (showingRequests) {
                        androidx.activity.compose.BackHandler { showingRequests = false }
                        InvitationRequestsScreen(
                            api = viewModel.api()!!,
                            onBack = { showingRequests = false },
                        )
                    } else if (showingInstanceSettings) {
                        androidx.activity.compose.BackHandler { showingInstanceSettings = false }
                        InstanceSettingsScreen(
                            api = viewModel.api()!!,
                            callerRole = current.user.role,
                            onBack = { showingInstanceSettings = false },
                        )
                    } else if (showingApiKeys) {
                        androidx.activity.compose.BackHandler { showingApiKeys = false }
                        ApiKeysScreen(
                            api = viewModel.api()!!,
                            callerRole = current.user.role,
                            onBack = { showingApiKeys = false },
                        )
                    } else if (showingCategories) {
                        androidx.activity.compose.BackHandler { showingCategories = false }
                        CategoriesScreen(
                            api = viewModel.api()!!,
                            onBack = { showingCategories = false },
                        )
                    } else if (showingModules) {
                        androidx.activity.compose.BackHandler { showingModules = false }
                        ModulesScreen(
                            api = viewModel.api()!!,
                            onBack = { showingModules = false },
                            locale = current.user.locale,
                            onOpenAiAdmin = {
                                showingModules = false
                                showingAdminAi = true
                            },
                        )
                    } else if (showingAdminAi) {
                        androidx.activity.compose.BackHandler { showingAdminAi = false }
                        AiAdminScreen(
                            api = viewModel.api()!!,
                            locale = current.user.locale,
                            onBack = { showingAdminAi = false },
                        )
                    } else if (showingInvitations) {
                        androidx.activity.compose.BackHandler { showingInvitations = false }
                        InvitationsScreen(
                            api = viewModel.api()!!,
                            instance = current.instance,
                            onBack = { showingInvitations = false },
                        )
                    } else if (showingPeople) {
                        androidx.activity.compose.BackHandler { showingPeople = false }
                        PeopleScreen(
                            api = viewModel.api()!!,
                            callerId = current.user.id,
                            callerRole = current.user.role,
                            onBack = { showingPeople = false },
                        )
                    } else if (showingBackups) {
                        androidx.activity.compose.BackHandler { showingBackups = false }
                        BackupsScreen(
                            api = viewModel.api()!!,
                            onBack = { showingBackups = false },
                        )
                    } else if (showingAdmin) {
                        androidx.activity.compose.BackHandler { showingAdmin = false }
                        AdminScreen(
                            role = current.user.role,
                            api = viewModel.api()!!,
                            onBack = { showingAdmin = false },
                            onOpenSection = { section ->
                                when (section) {
                                    AdminSection.PEOPLE -> showingPeople = true
                                    AdminSection.INVITATIONS -> showingInvitations = true
                                    AdminSection.REQUESTS -> showingRequests = true
                                    AdminSection.ACCESS -> showingCategories = true
                                    AdminSection.MODULES -> showingModules = true
                                    AdminSection.BACKUPS -> showingBackups = true
                                    AdminSection.AI -> showingAdminAi = true
                                    AdminSection.KEYS -> showingApiKeys = true
                                    AdminSection.SETTINGS -> showingInstanceSettings = true
                                }
                            },
                        )
                    } else if (showingSupport) {
                        androidx.activity.compose.BackHandler { showingSupport = false }
                        SupportScreen(
                            instance = current.instance,
                            onBack = { showingSupport = false },
                        )
                    } else if (showingConnections) {
                        androidx.activity.compose.BackHandler { showingConnections = false }
                        ConnectionsScreen(
                            api = viewModel.api()!!,
                            locale = current.user.locale,
                            onBack = { showingConnections = false },
                        )
                    } else if (showingMigrationQr) {
                        androidx.activity.compose.BackHandler { showingMigrationQr = false }
                        MigrationQrScreen(
                            instance = current.instance,
                            email = viewModel.currentEmail() ?: current.user.displayName,
                            userId = current.user.id,
                            state = migration,
                            onStart = viewModel::startMigration,
                            onStop = viewModel::stopMigration,
                            onClose = { showingMigrationQr = false },
                        )
                    } else {
                        Shell(
                            current,
                            viewModel,
                            instances,
                            update,
                            startAction,
                            startGroup,
                            startEvent,
                            onStartConsumed = onStartConsumed,
                            onMigrate = { showingMigrationQr = true },
                            onOpenInviteMembers = { showingInviteMembers = true },
                            onOpenNotifications = { showingNotifications = true },
                            onOpenAdmin = { showingAdmin = true },
                            onOpenSupport = { showingSupport = true },
                            onOpenConnections = { showingConnections = true },
                        )
                    }
                    is AppState.Failure -> FailureScreen(
                        reason = current.reason,
                        knownInstances = instances,
                        currentInstance = viewModel.currentInstance(),
                        onRememberInstance = viewModel::rememberInstance,
                        onChangeInstance = viewModel::changeInstance,
                        onForgetInstance = viewModel::forgetInstance,
                        onRetry = viewModel::refresh,
                    )
                }

                // An invitation opened while another account is signed in must
                // not replace that session silently.
                val inviteSwitch = invite.confirmSwitch
                if (inviteSwitch != null) {
                    // The invitation's language, not the app's: the person just
                    // came from a form written in it and the app follows the
                    // device while signed out.
                    val inviteStrings = remember(invite.preview?.locale) {
                        invite.preview?.locale?.let { AppStrings.forLanguage(it) } ?: strings
                    }
                    AppAlertDialog(
                        onDismissRequest = viewModel::cancelInvite,
                        title = { Text(inviteStrings.inviteTitle) },
                        text = {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text(
                                    if (inviteSwitch.isEmpty()) {
                                        inviteStrings.inviteSwitchStored
                                    } else {
                                        inviteStrings.inviteSwitchAccount.replace("{account}", inviteSwitch)
                                    },
                                )
                                // F-09: name the destination host before the
                                // destructive sign-out, so a crafted link cannot
                                // hide where the session is going.
                                invite.switchInstance?.let { instance ->
                                    Text(
                                        inviteStrings.inviteSwitchInstance.replace(
                                            "{instance}",
                                            instance.removePrefix("https://").removePrefix("http://"),
                                        ),
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        },
                        confirmButton = {
                            DialogConfirmButton(
                                label = inviteStrings.inviteSignOutAndContinue,
                                onClick = viewModel::confirmInviteSwitch,
                            )
                        },
                        dismissButton = {
                            DialogDismissButton(
                                label = inviteStrings.cancel,
                                onClick = viewModel::cancelInvite,
                            )
                        },
                    )
                }

                // A link from a browser may name any host: when it is not the
                // instance this install uses, the person confirms first.
                val confirmInstance = migration.confirmInstance
                if (confirmInstance != null) {
                    AppAlertDialog(
                        onDismissRequest = viewModel::stopMigration,
                        title = { Text(strings.migrationTitle) },
                        text = {
                            Text(
                                strings.migrationConfirmInstance.replace(
                                    "{instance}",
                                    confirmInstance.removePrefix("https://").removePrefix("http://"),
                                ),
                            )
                        },
                        confirmButton = {
                            DialogConfirmButton(
                                label = strings.confirm,
                                onClick = viewModel::confirmMigrationLink,
                            )
                        },
                        dismissButton = {
                            DialogDismissButton(
                                label = strings.cancel,
                                onClick = viewModel::stopMigration,
                            )
                        },
                    )
                }

                // A migration link that could not finish (this phone is already
                // signed in, or the code was used or expired) says why, instead
                // of silently ignoring the link.
                val migrationError = migration.error
                if (migrationError != null && !scanningMigration && !showingMigrationQr) {
                    AppAlertDialog(
                        onDismissRequest = viewModel::stopMigration,
                        title = { Text(strings.migrationTitle) },
                        text = {
                            Text(
                                when (migrationError) {
                                    MigrationError.SIGNED_IN -> strings.migrationSignedIn
                                    MigrationError.AUTH -> strings.migrationInvalid
                                    MigrationError.NETWORK -> strings.failureNetwork
                                    MigrationError.GENERIC -> strings.inviteFailed
                                },
                            )
                        },
                        confirmButton = {
                            if (migrationError == MigrationError.SIGNED_IN) {
                                DialogConfirmButton(
                                    label = strings.migrationSignOutAndScan,
                                    onClick = viewModel::signOutAndMigrate,
                                )
                            } else {
                                DialogConfirmButton(
                                    label = strings.migrationClose,
                                    onClick = viewModel::stopMigration,
                                )
                            }
                        },
                        dismissButton = if (migrationError == MigrationError.SIGNED_IN) {
                            {
                                DialogDismissButton(
                                    label = strings.cancel,
                                    onClick = viewModel::stopMigration,
                                )
                            }
                        } else {
                            null
                        },
                    )
                }

                // A scanned join code that could not be exchanged (expired, used,
                // or the inviter ran out of seats) says why, and asks for a new QR.
                val joinLinkError = joinLink.error
                if (joinLinkError != null) {
                    AppAlertDialog(
                        onDismissRequest = viewModel::dismissJoinLink,
                        title = { Text(strings.joinCodeErrorTitle) },
                        text = {
                            Text(
                                when (joinLinkError) {
                                    JoinLinkError.USED -> strings.joinCodeUsed
                                    JoinLinkError.QUOTA_EXHAUSTED -> strings.joinCodeQuota
                                    JoinLinkError.EXPIRED -> strings.joinCodeExpired
                                    JoinLinkError.WRONG_INSTANCE -> strings.joinCodeWrongInstance
                                    JoinLinkError.RATE_LIMITED -> strings.inviteRateLimited
                                    JoinLinkError.NETWORK -> strings.failureNetwork
                                    JoinLinkError.GENERIC -> strings.inviteFailed
                                },
                            )
                        },
                        confirmButton = {
                            DialogConfirmButton(
                                label = strings.inviteClose,
                                onClick = viewModel::dismissJoinLink,
                            )
                        },
                    )
                }
            }
        }
    }
}

/** Splash: the logo, the instance it is connecting to and a quiet spinner. */
@Composable
private fun Splash(instance: String) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    // The system splash already showed the mark; repeating it here would flash
    // the logo twice, so this screen is just the instance and a quiet spinner.
    Column(
        modifier = Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        LoadingIndicator(size = 40.dp)
        Spacer(Modifier.height(18.dp))
        Text(
            "${strings.connecting} $instance",
            fontSize = 13.sp,
            color = palette.mutedForeground,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun FailureScreen(
    reason: FailureReason,
    knownInstances: List<String>,
    currentInstance: String,
    onRememberInstance: (String) -> String?,
    onChangeInstance: (String) -> Boolean,
    onForgetInstance: (String) -> Unit,
    onRetry: () -> Unit,
) {
    var showPicker by rememberSaveable { mutableStateOf(false) }
    val strings = LocalStrings.current
    if (showPicker) {
        InstancePickerDialog(
            known = knownInstances,
            current = currentInstance,
            onAdd = onRememberInstance,
            onPick = { url ->
                showPicker = false
                onChangeInstance(url)
            },
            onRemove = onForgetInstance,
            onDismiss = { showPicker = false },
        )
    }
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        val message = when (reason) {
            FailureReason.NETWORK -> strings.failureNetwork
            FailureReason.AUTH_UNAVAILABLE -> strings.failureAuthUnavailable
            FailureReason.UNKNOWN -> strings.failureNetwork
        }
        BrandWordmark(height = 26.dp)
        Spacer(Modifier.height(24.dp))
        Text(message, textAlign = TextAlign.Center)
        Spacer(Modifier.height(10.dp))
        // Which instance failed is the first thing to know here.
        Text(
            currentInstance,
            fontSize = 12.sp,
            color = LocalPalette.current.mutedForeground,
            textAlign = TextAlign.Center,
        )
        Button(onClick = onRetry, modifier = Modifier.padding(top = 16.dp)) {
            Text(strings.tryAgain)
        }
        TextButton(onClick = { showPicker = true }) { Text(strings.changeInstance) }
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun Shell(
    state: AppState.SignedIn,
    viewModel: AppViewModel,
    instances: List<String>,
    update: UpdateState,
    initialAction: String? = null,
    initialGroup: String? = null,
    initialEvent: String? = null,
    onStartConsumed: () -> Unit = {},
    onMigrate: () -> Unit,
    onOpenInviteMembers: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenAdmin: () -> Unit,
    onOpenSupport: () -> Unit,
    onOpenConnections: () -> Unit,
) {
    val pushStatus by viewModel.pushStatus.collectAsStateWithLifecycle()
    val inviteMembers by viewModel.inviteMembers.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { viewModel.loadInvitations() }
    // D18: the shell restores the last place, but a module always opens at its root.
    val saved = viewModel.lastLocation()
    val savedModule = saved?.takeIf { it.startsWith("module:") }?.removePrefix("module:")
        ?.takeIf { key -> state.modules.any { it.key == key } }
    var nav by rememberSaveable(stateSaver = ShellNavigation.Saver) {
        mutableStateOf(ShellNavigation.restore(saved, savedModule))
    }
    val strings = LocalStrings.current
    val basePalette = LocalPalette.current
    val context = LocalContext.current
    // Inside a module the whole shell takes its colour: buttons, links and the wash.
    val openBranding = state.modules.firstOrNull { it.key == nav.openModule }?.branding
    val palette = basePalette.copy(
        accent = if (nav.openModule == null) basePalette.accent else moduleAccent(openBranding?.color),
        successSubtle = if (nav.openModule == null) {
            basePalette.successSubtle
        } else {
            moduleAccent(openBranding?.color).copy(alpha = 0.12f)
        },
    )

    LaunchedEffect(nav) {
        viewModel.rememberLocation(nav.location)
    }
    // A signed-in device with Routines active keeps the 15-minute snapshot
    // sync and the 48 h alarm queue armed even before the module is opened.
    LaunchedEffect(state.modules) {
        if (state.modules.any { it.key == "routines" }) {
            com.rferic.zero27apps.routines.RoutineSyncWorker.schedule(context)
            com.rferic.zero27apps.routines.RoutineAlarmScheduler.scheduleNext(context)
        }
    }

    val actions = state.modules.flatMap { module -> module.appActions }.distinctBy { it.key }
    var showActions by remember { mutableStateOf(false) }
    var startAction by remember { mutableStateOf<String?>(null) }
    var targetGroup by remember { mutableStateOf<String?>(null) }
    var targetEvent by remember { mutableStateOf<String?>(null) }
    var targetPaper by remember { mutableStateOf<String?>(null) }

    // Home is the moment the Papers widget can be stale (a document was just
    // created, renewed or deleted, or the app came back): refresh its list.
    LaunchedEffect(nav.openModule, nav.tab) {
        if (nav.openModule == null && nav.tab == ShellNavigation.HOME) {
            viewModel.refreshPaperRenewals()
        }
    }
    // System back from Modules or Settings returns to Home instead of exiting.
    androidx.activity.compose.BackHandler(
        enabled = nav.openModule == null && nav.tab != ShellNavigation.HOME,
    ) {
        nav = nav.selectTab(ShellNavigation.HOME)
    }
    // A one-shot action: consuming it lets an identical next action re-fire the
    // effect (the widget's "+" and group notifications repeat without a new UUID).
    LaunchedEffect(initialAction, initialGroup, initialEvent) {
        when (StartAction.targetOf(initialAction)) {
            StartTarget.OWE_EXPENSE -> {
                startAction = "expense"
                nav = nav.open("owe-no")
                onStartConsumed()
            }
            StartTarget.OWE_GROUP -> {
                targetGroup = initialGroup
                nav = nav.open("owe-no")
                onStartConsumed()
            }
            StartTarget.TODO_GROUP -> {
                targetGroup = initialGroup
                nav = nav.open("todo")
                onStartConsumed()
            }
            StartTarget.TODO_NEW_TASK -> {
                startAction = "new_task"
                nav = nav.open("todo")
                onStartConsumed()
            }
            StartTarget.FINANCES_GROUP -> {
                targetGroup = initialGroup
                nav = nav.open("finances")
                onStartConsumed()
            }
            StartTarget.DATE_EVENT -> {
                targetEvent = initialEvent
                nav = nav.open("dates")
                onStartConsumed()
            }
            StartTarget.ROUTINES -> {
                nav = nav.open("routines")
                onStartConsumed()
            }
            StartTarget.INVITE, null -> Unit
        }
    }
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val handleModuleAction: (com.rferic.zero27apps.data.AppActionDto) -> Unit = { action ->
        val route = actionRoute(action.screen)
        if (route != null) {
            startAction = route.startAction
            nav = nav.open(route.moduleKey)
        } else {
            scope.launch { snackbar.showSnackbar(strings.actionSoon) }
        }
    }

    Scaffold(
        modifier = Modifier.background(appGradient(palette)),
        containerColor = Color.Transparent,
        snackbarHost = { SnackbarHost(snackbar) },
        floatingActionButton = {
            if (actions.isNotEmpty() && nav.openModule == null && nav.tab == ShellNavigation.HOME) {
                FloatingActionButton(
                    onClick = { showActions = true },
                    containerColor = palette.accent,
                    contentColor = palette.background,
                ) {
                    Icon(Icons.Filled.Add, contentDescription = strings.add)
                }
            }
        },
        bottomBar = {
            Column {
                val available = update as? UpdateState.Available
                if (available != null) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(basePalette.accent.copy(alpha = 0.14f))
                            .clickable { viewModel.installUpdate() }
                            .padding(horizontal = 20.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            strings.newVersion.replace("{version}", available.version),
                            modifier = Modifier.weight(1f),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = basePalette.accent,
                        )
                        Text(
                            strings.updateInstall,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = basePalette.accent,
                        )
                    }
                }
                AppBottomBar(
                    selected = nav.selectedTab,
                    homeLabel = strings.home,
                    modulesLabel = strings.modules,
                    settingsLabel = strings.settings,
                    palette = basePalette,
                    onSelect = { index -> nav = nav.selectTab(index) },
                )
            }
        },
    ) { padding ->
        val language = (state as? AppState.SignedIn)?.user?.locale ?: Locale.getDefault().language
        Box(Modifier.padding(padding)) {
            when {
                // A module with screens opens in place of the launcher, under its
                // own palette: inside it the module colour is the primary too.
                nav.openModule == "owe-no" && viewModel.api() != null -> ModuleTheme(openBranding?.color) {
                    OweNoScreen(
                        api = viewModel.api()!!,
                        userId = (state as? AppState.SignedIn)?.user?.id,
                        locale = language,
                        moduleName = (state as? AppState.SignedIn)?.modules
                            ?.firstOrNull { it.key == "owe-no" }?.name ?: "OweNo",
                        moduleIconUrl = viewModel.api()?.moduleIconUrl("owe-no"),
                        moduleIconHeaders = viewModel.api()?.imageHeaders() ?: emptyMap(),
                        onBack = { nav = nav.closeModule() },
                        startAction = startAction,
                        onStartConsumed = { startAction = null },
                        realtime = viewModel.supabase(),
                        initialGroupId = targetGroup,
                        onInitialGroupConsumed = { targetGroup = null },
                    )
                }
                nav.openModule == "todo" && viewModel.api() != null -> ModuleTheme(openBranding?.color) {
                    TodoScreen(
                        api = viewModel.api()!!,
                        userId = (state as? AppState.SignedIn)?.user?.id,
                        moduleName = (state as? AppState.SignedIn)?.modules
                            ?.firstOrNull { it.key == "todo" }?.name ?: "NotNow",
                        moduleIconUrl = viewModel.api()?.moduleIconUrl("todo"),
                        moduleIconHeaders = viewModel.api()?.imageHeaders() ?: emptyMap(),
                        locale = language,
                        onBack = { nav = nav.closeModule() },
                        startAction = startAction,
                        onStartConsumed = { startAction = null },
                        initialGroupId = targetGroup,
                        onInitialGroupConsumed = { targetGroup = null },
                    )
                }
                nav.openModule == "finances" && viewModel.api() != null -> ModuleTheme(openBranding?.color) {
                    FinancesScreen(
                        api = viewModel.api()!!,
                        userId = (state as? AppState.SignedIn)?.user?.id,
                        locale = language,
                        moduleName = (state as? AppState.SignedIn)?.modules
                            ?.firstOrNull { it.key == "finances" }?.name ?: "Finanzas",
                        moduleIconUrl = viewModel.api()?.moduleIconUrl("finances"),
                        moduleIconHeaders = viewModel.api()?.imageHeaders() ?: emptyMap(),
                        onBack = { nav = nav.closeModule() },
                        startAction = startAction,
                        onStartConsumed = { startAction = null },
                        initialGroupId = targetGroup,
                        onInitialGroupConsumed = { targetGroup = null },
                    )
                }
                nav.openModule == "routines" && viewModel.api() != null -> ModuleTheme(openBranding?.color) {
                    RoutinesScreen(
                        api = viewModel.api()!!,
                        userId = (state as? AppState.SignedIn)?.user?.id,
                        userName = (state as? AppState.SignedIn)?.user?.displayName,
                        locale = language,
                        timezone = (state as? AppState.SignedIn)?.user?.timezone?.ifBlank { "UTC" } ?: "UTC",
                        moduleName = (state as? AppState.SignedIn)?.modules
                            ?.firstOrNull { it.key == "routines" }?.name ?: "Routines",
                        moduleIconUrl = viewModel.api()?.moduleIconUrl("routines"),
                        moduleIconHeaders = viewModel.api()?.imageHeaders() ?: emptyMap(),
                        onBack = { nav = nav.closeModule() },
                        startAction = startAction,
                        onStartConsumed = { startAction = null },
                    )
                }
                nav.openModule == "dates" && viewModel.api() != null -> ModuleTheme(openBranding?.color) {
                    DatesScreen(
                        api = viewModel.api()!!,
                        userId = (state as? AppState.SignedIn)?.user?.id,
                        timezone = (state as? AppState.SignedIn)?.user?.timezone?.ifBlank { "UTC" } ?: "UTC",
                        locale = language,
                        moduleName = (state as? AppState.SignedIn)?.modules
                            ?.firstOrNull { it.key == "dates" }?.name ?: "Dates",
                        moduleIconUrl = viewModel.api()?.moduleIconUrl("dates"),
                        moduleIconHeaders = viewModel.api()?.imageHeaders() ?: emptyMap(),
                        onBack = { nav = nav.closeModule() },
                        startAction = startAction,
                        onStartConsumed = { startAction = null },
                        initialEventId = targetEvent,
                        onInitialEventConsumed = { targetEvent = null },
                        onOpenOrigin = { moduleKey ->
                            if (moduleKey == "owe-no" || moduleKey == "todo" || moduleKey == "dates" || moduleKey == "papers") {
                                nav = nav.open(moduleKey)
                            } else {
                                val url = "${state.instance.trimEnd('/')}/panel/${Uri.encode(moduleKey)}"
                                runCatching {
                                    context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
                                }
                            }
                        },
                    )
                }
                nav.openModule == "papers" && viewModel.api() != null -> ModuleTheme(openBranding?.color) {
                    PapersScreen(
                        api = viewModel.api()!!,
                        locale = language,
                        eventsAvailable = state.modules.any { it.key == "dates" },
                        instance = (state as? AppState.SignedIn)?.instance,
                        callerId = (state as? AppState.SignedIn)?.user?.id,
                        moduleName = (state as? AppState.SignedIn)?.modules
                            ?.firstOrNull { it.key == "papers" }?.name ?: "Papers",
                        moduleIconUrl = viewModel.api()?.moduleIconUrl("papers"),
                        moduleIconHeaders = viewModel.api()?.imageHeaders() ?: emptyMap(),
                        onBack = { nav = nav.closeModule() },
                        startAction = startAction,
                        onStartConsumed = { startAction = null },
                        initialDocumentId = targetPaper,
                        onInitialDocumentConsumed = { targetPaper = null },
                        initialViewPreference = viewModel.paperViewPreference(),
                        onViewPreferenceChange = viewModel::rememberPaperViewPreference,
                    )
                }
                nav.tab == ShellNavigation.MODULES -> ModulesScreen(
                    modules = state.modules,
                    onOpen = { key -> nav = nav.open(key) },
                    iconUrl = { key -> viewModel.api()?.moduleIconUrl(key) },
                    headers = viewModel.api()?.imageHeaders() ?: emptyMap(),
                    widgets = state.widgets,
                    onAction = handleModuleAction,
                    locale = language,
                )
                nav.openModule != null -> LaunchedEffect(nav.openModule) {
                    // A module without screens yet still answers, honestly.
                    nav = nav.closeModule()
                    scope.launch { snackbar.showSnackbar(strings.actionSoon) }
                }
                nav.tab == ShellNavigation.SETTINGS -> SettingsScreen(
                    instance = state.instance,
                    knownInstances = instances,
                    user = state.user,
                    onRememberInstance = viewModel::rememberInstance,
                    onChangeInstance = viewModel::changeInstance,
                    onForgetInstance = viewModel::forgetInstance,
                    update = update,
                    pushStatus = pushStatus,
                    onOpenNotifications = onOpenNotifications,
                    onOpenSupport = onOpenSupport,
                    onOpenConnections = onOpenConnections,
                    onCheckUpdates = { viewModel.checkForUpdate(manual = true) },
                    onInstallUpdate = viewModel::installUpdate,
                    lastCheckAt = viewModel.lastUpdateCheckAt(),
                    onTheme = { viewModel.updateProfile(theme = it) },
                    onLocale = { viewModel.updateProfile(locale = it) },
                    onMigrate = onMigrate,
                    onSignOut = viewModel::signOut,
                    adminRow = {
                        if (AdminAccess.canOpen(state.user.role)) {
                            AdminSettingsRow(
                                adminPending = inviteMembers.adminRequests.size,
                                onOpen = onOpenAdmin,
                            )
                        }
                    },
                    clubRow = {
                        InviteSettingsRow(
                            quota = inviteMembers.quota,
                            adminPending = inviteMembers.adminRequests.size,
                            isAdmin = AdminAccess.canOpen(state.user.role),
                            onOpen = onOpenInviteMembers,
                        )
                    },
                )
                else -> HomeScreen(
                    user = state.user,
                    modules = state.modules,
                    widgets = state.widgets,
                    update = update,
                    onInstallUpdate = viewModel::installUpdate,
                    paperRenewals = state.paperRenewals,
                    onOpenPaper = { id ->
                        startAction = null
                        targetPaper = id
                        nav = nav.open("papers")
                    },
                    onOpenModule = { key ->
                        if (key == "owe-no") {
                            startAction = null
                            nav = nav.open("owe-no")
                        } else if (key == "todo") {
                            startAction = null
                            nav = nav.open("todo")
                        } else if (key == "finances") {
                            startAction = null
                            nav = nav.open("finances")
                        } else if (key == "dates") {
                            startAction = null
                            nav = nav.open("dates")
                        } else if (key == "papers") {
                            startAction = null
                            targetPaper = null
                            nav = nav.open("papers")
                        } else if (key == "routines") {
                            startAction = null
                            nav = nav.open("routines")
                        } else {
                            scope.launch { snackbar.showSnackbar(strings.actionSoon) }
                        }
                    },
                    onAddExpense = {
                        startAction = "expense"
                        nav = nav.open("owe-no")
                    },
                    iconUrl = { key -> viewModel.api()?.moduleIconUrl(key) },
                    headers = viewModel.api()?.imageHeaders() ?: emptyMap(),
                    clubCard = {
                        InviteClubCard(
                            quota = inviteMembers.quota,
                            adminPending = inviteMembers.adminRequests.size,
                            isAdmin = state.user.role == "admin" || state.user.role == "super_admin",
                            onOpen = onOpenInviteMembers,
                        )
                    },
                )
            }
        }
    }

    if (showActions) {
        ModuleActionsSheet(
            actions = actions,
            onDismiss = { showActions = false },
            onAction = { action ->
                showActions = false
                handleModuleAction(action)
            },
        )
    }
}

/** The module and one-shot start action an `app_actions` screen opens. */
internal data class ActionRoute(val moduleKey: String, val startAction: String)

/** Maps a manifest `screen` to the module screen and its start action. */
internal fun actionRoute(screen: String): ActionRoute? = when (screen) {
    "owe_expense", "owe_movement" -> ActionRoute("owe-no", "expense")
    "new_task" -> ActionRoute("todo", "new_task")
    "finances_import" -> ActionRoute("finances", "finances_import")
    "new_event" -> ActionRoute("dates", "new_event")
    "new_routine" -> ActionRoute("routines", "new_routine")
    "new_document" -> ActionRoute("papers", "new_document")
    else -> null
}

/** A module action label in the user's language; the manifest ships English. */
internal fun actionLabel(
    action: com.rferic.zero27apps.data.AppActionDto,
    strings: com.rferic.zero27apps.ui.i18n.Strings,
): String = when (action.key) {
    "add_expense" -> strings.addExpense
    "new_task" -> strings.todoNewTask
    "finances_import" -> strings.financesTabImport
    "new_event" -> strings.datesNewEvent
    "new_routine" -> strings.routinesNew
    "new_document" -> strings.paperNewDocument
    else -> action.label
}

/**
 * Inicio's club card, always present for members: the quota bar plus the
 * Invite/Ask action. An administrator sees the pending-request count instead,
 * since the panel is where those are resolved.
 */
@Composable
private fun InviteClubCard(
    quota: InvitationQuotaDto?,
    adminPending: Int,
    isAdmin: Boolean,
    onOpen: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.accent, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                strings.inviteClub,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                color = palette.accentForeground,
                modifier = Modifier
                    .background(palette.accent, RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            Spacer(Modifier.weight(1f))
            Text("›", fontSize = 18.sp, color = palette.mutedForeground)
        }
        if (isAdmin) {
            Text(
                strings.inviteAdminPending.replace("{count}", "$adminPending"),
                fontWeight = FontWeight.SemiBold,
                fontSize = 15.sp,
            )
        } else if (quota == null) {
            Text(strings.inviteClub, color = palette.mutedForeground, fontSize = 13.sp)
        } else {
            val used = quota.used + quota.reserved
            val total = quota.base + quota.granted
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(
                        if (quota.remaining > 0) {
                            strings.inviteFreeSeats.replace("{count}", "${quota.remaining}")
                        } else {
                            strings.inviteNoSeats
                        },
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp,
                    )
                    Text(
                        strings.inviteHomeNote
                            .replace("{used}", "${quota.used}")
                            .replace("{pending}", "${quota.reserved}"),
                        fontSize = 12.sp,
                        color = palette.mutedForeground,
                    )
                }
                Text(
                    if (quota.remaining > 0) strings.inviteInviteButton else strings.inviteAskButton,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.accent,
                    modifier = Modifier
                        .background(palette.accent.copy(alpha = 0.12f), RoundedCornerShape(10.dp))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .background(palette.muted, RoundedCornerShape(999.dp)),
            ) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(quotaFraction(quota))
                        .background(
                            if (quota.remaining > 0) palette.accent else palette.destructive,
                            RoundedCornerShape(999.dp),
                        ),
                )
            }
            Text(
                strings.inviteSeatsOf.replace("{used}", "$used").replace("{total}", "$total"),
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
    }
}

/** Ajustes' Administración row: the only door to the admin section. */
@Composable
private fun AdminSettingsRow(adminPending: Int, onOpen: () -> Unit) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.accent, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                strings.admin,
                fontWeight = FontWeight.SemiBold,
                fontSize = 14.sp,
            )
            Text(
                if (adminPending > 0) {
                    strings.inviteAdminPending.replace("{count}", "$adminPending")
                } else {
                    strings.adminSubtitle
                },
                fontSize = 11.sp,
                color = palette.mutedForeground,
            )
        }
        if (adminPending > 0) {
            Text(
                adminPending.toString(),
                modifier = Modifier
                    .padding(end = 8.dp)
                    .background(palette.warning.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 2.dp),
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                color = palette.warning,
            )
        }
        Icon(
            Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
        )
    }
}

/** Ajustes' club row: the same quota bar, always visible, opening the screen. */
@Composable
private fun InviteSettingsRow(
    quota: InvitationQuotaDto?,
    adminPending: Int,
    isAdmin: Boolean,
    onOpen: () -> Unit,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen)
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(strings.invitations, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, modifier = Modifier.weight(1f))
                if (isAdmin) {
                    Text(
                        strings.inviteAdminPending.replace("{count}", "$adminPending"),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                } else if (quota != null) {
                    Text(
                        strings.inviteSeatsOf
                            .replace("{used}", "${quota.used + quota.reserved}")
                            .replace("{total}", "${quota.base + quota.granted}"),
                        fontSize = 11.sp,
                        color = palette.mutedForeground,
                    )
                }
            }
            if (quota != null) {
                Text(
                    strings.inviteSettingsNote
                        .replace("{free}", "${quota.remaining}")
                        .replace("{pending}", "${quota.reserved}"),
                    fontSize = 12.sp,
                    color = palette.mutedForeground,
                )
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .background(palette.muted, RoundedCornerShape(999.dp)),
                ) {
                    Box(
                        Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(quotaFraction(quota))
                            .background(
                                if (quota.remaining > 0) palette.accent else palette.destructive,
                                RoundedCornerShape(999.dp),
                            ),
                    )
                }
            }
        }
        Text("›", fontSize = 18.sp, color = palette.mutedForeground)
    }
}
