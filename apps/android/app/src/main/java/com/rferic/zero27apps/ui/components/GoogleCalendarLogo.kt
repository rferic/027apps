package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.rferic.zero27apps.R

/**
 * Official multicolour Google Calendar mark for the Dates→Google Calendar
 * screen. Brand art keeps its own colours in light and dark themes; the rest
 * of the screen stays on the dates module accent.
 */
@Composable
fun GoogleCalendarLogo(
    size: Dp = 28.dp,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
    testTag: String = "google-calendar-logo",
) {
    Image(
        painter = painterResource(R.drawable.ic_google_calendar),
        contentDescription = contentDescription,
        modifier = modifier
            .size(size)
            .testTag(testTag),
    )
}
