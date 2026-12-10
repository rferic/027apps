package com.rferic.zero27apps.ui.screens

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Where each public page of the instance lives, always on the instance the app
 * is signed in to. The browser opens them: they are documentation, not a screen
 * the app ships.
 */
object SupportLinks {
    const val AI_INTEGRATION_PATH = "/integrations/ai"
    const val FAQ_ANCHOR = "#faq"

    /**
     * The web app's Connections screen: the assistants this member approved,
     * with a button to disconnect each one. The grants backend is live, so the
     * entry is shown.
     */
    const val CONNECTIONS_PATH = "/app/settings/connections"
    const val CONNECTIONS_READY = true

    /** The public AI integration page of this instance. */
    fun aiIntegration(instance: String): String = instance.trimEnd('/') + AI_INTEGRATION_PATH

    /** The same page, scrolled to the questions. */
    fun faq(instance: String): String = aiIntegration(instance) + FAQ_ANCHOR

    /** The web app's Connections screen on this instance. */
    fun connections(instance: String): String = instance.trimEnd('/') + CONNECTIONS_PATH

    /** The rows Soporte shows, in order; `connections` only when it works. */
    fun entries(connectionsReady: Boolean = CONNECTIONS_READY): List<String> = buildList {
        add("ai")
        add("faq")
        if (connectionsReady) add("connections")
    }
}

/**
 * Soporte: the public pages an ordinary member needs, opened in the browser.
 * API keys and the instance's ceiling stay in the panel, for administrators.
 */
@Composable
fun SupportScreen(
    instance: String,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val strings = LocalStrings.current
    val context = LocalContext.current

    Column(
        modifier = modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = strings.back,
                    tint = palette.foreground,
                )
            }
            Text(strings.support, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        }
        Text(strings.supportLead, color = palette.mutedForeground, fontSize = 12.sp)

        SupportRow(
            title = strings.supportAi,
            note = strings.supportAiNote,
            onClick = { openUrl(context, SupportLinks.aiIntegration(instance)) },
        )
        SupportRow(
            title = strings.supportFaq,
            note = strings.supportFaqNote,
            onClick = { openUrl(context, SupportLinks.faq(instance)) },
        )
        if ("connections" in SupportLinks.entries()) {
            SupportRow(
                title = strings.supportConnections,
                note = strings.supportConnectionsNote,
                onClick = { openUrl(context, SupportLinks.connections(instance)) },
            )
        }
    }
}

@Composable
private fun SupportRow(title: String, note: String, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(palette.surface, RoundedCornerShape(16.dp))
            .border(1.dp, palette.border, RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Text(note, color = palette.mutedForeground, fontSize = 12.sp)
        }
        Icon(
            Icons.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = palette.mutedForeground,
        )
    }
}

private fun openUrl(context: Context, url: String) {
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
}
