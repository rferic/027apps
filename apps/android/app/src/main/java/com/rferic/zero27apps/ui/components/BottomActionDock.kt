package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.ui.i18n.LocalStrings
import com.rferic.zero27apps.ui.theme.LocalPalette

/**
 * Emphasis of one action in the shared bottom dock and dialog rows.
 *
 * - [Primary]: the single filled accent action, always at the far end.
 * - [Secondary]: a soft accent action to the left of the primary.
 * - [Ghost]: a neutral surface action, used for overflow and quiet options.
 * - [Text]: a text-only action (Cancelar or a secondary dismissal).
 * - [Destructive]: a soft red action isolated at the start of the dock.
 * - [Danger]: a filled red confirmation button for destructive dialogs/sheets.
 */
enum class DockActionStyle { Primary, Secondary, Ghost, Text, Destructive, Danger }

/**
 * One action rendered by [ActionDockRow] / [BottomActionDock]. [label] is the
 * visible text, or the accessibility label when [iconOnly] is true.
 */
data class DockAction(
    val label: String,
    val onClick: () -> Unit,
    val icon: ImageVector? = null,
    val enabled: Boolean = true,
    val style: DockActionStyle = DockActionStyle.Secondary,
    val iconOnly: Boolean = false,
    val testTag: String? = null,
)

private val DockShape = RoundedCornerShape(13.dp)

/**
 * The shared bottom action dock: a sticky surface footer with a hairline top
 * border, safe-area padding and the standard action hierarchy. Leading actions
 * (text Cancelar or a destructive icon/button) sit at the start; secondary
 * actions and one primary are grouped at the end with 8 dp gaps; anything past
 * the visible budget folds into the «Más» overflow menu.
 */
@Composable
fun BottomActionDock(
    modifier: Modifier = Modifier,
    leading: List<DockAction> = emptyList(),
    actions: List<DockAction> = emptyList(),
    overflowActions: List<DockAction> = emptyList(),
    moreLabel: String = LocalStrings.current.more,
    navigationBarsPadding: Boolean = true,
    testTag: String = "bottom-action-dock",
) {
    val palette = LocalPalette.current
    Surface(
        modifier = modifier.fillMaxWidth().testTag(testTag),
        color = palette.surface,
        tonalElevation = 0.dp,
        shadowElevation = 0.dp,
    ) {
        androidx.compose.foundation.layout.Column {
            HorizontalDivider(thickness = 1.dp, color = palette.border)
            ActionDockRow(
                leading = leading,
                actions = actions,
                overflowActions = overflowActions,
                moreLabel = moreLabel,
                modifier = Modifier
                    .then(if (navigationBarsPadding) Modifier.navigationBarsPadding() else Modifier)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
            )
        }
    }
}

/**
 * The layout and hierarchy of the dock without the surface or safe-area chrome:
 * used inside dialogs, sheets and inline section footers so they share ordering,
 * gaps, overflow and button styling with the screen dock.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ActionDockRow(
    modifier: Modifier = Modifier,
    leading: List<DockAction> = emptyList(),
    actions: List<DockAction> = emptyList(),
    overflowActions: List<DockAction> = emptyList(),
    moreLabel: String = LocalStrings.current.more,
    moreTestTag: String = "bottom-action-more",
) {
    val primary = actions.lastOrNull {
        it.style == DockActionStyle.Primary || it.style == DockActionStyle.Danger
    }
    val secondary = actions.filter { it !== primary }
    val overflowNeeded = secondary.size > 2 || overflowActions.isNotEmpty()
    val visibleSecondaryCount = if (overflowNeeded) 1 else 2
    val visibleSecondary = secondary.take(visibleSecondaryCount)
    val hidden = secondary.drop(visibleSecondaryCount) + overflowActions

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (leading.isNotEmpty()) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                leading.forEach { action -> DockActionButton(action) }
            }
        }
        FlowRow(
            modifier = Modifier.weight(1f),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (hidden.isNotEmpty()) {
                OverflowMenuButton(
                    label = moreLabel,
                    actions = hidden,
                    testTag = moreTestTag,
                )
            }
            visibleSecondary.forEach { action -> DockActionButton(action) }
            primary?.let { action -> DockActionButton(action) }
        }
    }
}

/** One action styled by the shared dock hierarchy. */
@Composable
fun DockActionButton(
    action: DockAction,
    modifier: Modifier = Modifier,
) {
    val palette = LocalPalette.current
    val tagged = modifier.then(if (action.testTag != null) Modifier.testTag(action.testTag) else Modifier)
    val sizing = if (action.iconOnly) {
        Modifier.size(44.dp)
    } else {
        Modifier.defaultMinSize(minWidth = 44.dp, minHeight = 44.dp).heightIn(min = 44.dp)
    }
    val padding = if (action.iconOnly) {
        PaddingValues(0.dp)
    } else {
        PaddingValues(horizontal = 15.dp, vertical = 10.dp)
    }
    val label: @Composable RowScope.() -> Unit = {
        if (action.icon != null) {
            Icon(
                imageVector = action.icon,
                contentDescription = if (action.iconOnly) action.label else null,
                modifier = Modifier.size(18.dp),
            )
            if (!action.iconOnly) Spacer(Modifier.width(7.dp))
        }
        if (!action.iconOnly) {
            Text(
                text = action.label,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                softWrap = false,
            )
        }
    }
    val base = tagged.then(sizing)
    val disabledContainer = palette.muted
    val disabledContent = palette.mutedForeground

    if (action.style == DockActionStyle.Text) {
        TextButton(
            onClick = action.onClick,
            enabled = action.enabled,
            modifier = base,
            shape = DockShape,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
            colors = ButtonDefaults.textButtonColors(
                contentColor = palette.mutedForeground,
                disabledContentColor = disabledContent.copy(alpha = 0.45f),
            ),
            content = label,
        )
        return
    }

    val container: Color
    val content: Color
    val border: BorderStroke?
    when (action.style) {
        DockActionStyle.Primary -> {
            container = palette.primary
            content = palette.primaryForeground
            border = null
        }
        DockActionStyle.Danger -> {
            container = palette.destructive
            content = palette.destructiveForeground
            border = null
        }
        DockActionStyle.Secondary -> {
            container = palette.accent.copy(alpha = 0.13f)
            content = palette.foreground
            border = BorderStroke(1.dp, palette.accent.copy(alpha = 0.38f))
        }
        DockActionStyle.Ghost -> {
            container = palette.muted
            content = palette.foreground
            border = BorderStroke(1.dp, palette.border)
        }
        DockActionStyle.Destructive -> {
            container = palette.destructive.copy(alpha = 0.12f)
            content = palette.destructive
            border = BorderStroke(1.dp, palette.destructive.copy(alpha = 0.38f))
        }
        DockActionStyle.Text -> error("handled above")
    }
    Button(
        onClick = action.onClick,
        enabled = action.enabled,
        modifier = base,
        shape = DockShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = if (action.style == DockActionStyle.Primary || action.style == DockActionStyle.Danger) {
                disabledContainer
            } else {
                container.copy(alpha = 0.5f)
            },
            disabledContentColor = if (action.style == DockActionStyle.Destructive) {
                disabledContent
            } else {
                disabledContent
            },
        ),
        border = border,
        contentPadding = padding,
        content = label,
    )
}

/** Convenience constructors keep screen call sites short and readable. */
fun primaryDockAction(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    testTag: String? = null,
): DockAction = DockAction(
    label = label,
    onClick = onClick,
    enabled = enabled,
    icon = icon,
    style = DockActionStyle.Primary,
    testTag = testTag,
)

fun secondaryDockAction(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    testTag: String? = null,
): DockAction = DockAction(
    label = label,
    onClick = onClick,
    enabled = enabled,
    icon = icon,
    style = DockActionStyle.Secondary,
    testTag = testTag,
)

fun ghostDockAction(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    testTag: String? = null,
): DockAction = DockAction(
    label = label,
    onClick = onClick,
    enabled = enabled,
    icon = icon,
    style = DockActionStyle.Ghost,
    testTag = testTag,
)

fun textDockAction(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    testTag: String? = null,
): DockAction = DockAction(
    label = label,
    onClick = onClick,
    enabled = enabled,
    style = DockActionStyle.Text,
    testTag = testTag,
)

fun destructiveDockAction(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    iconOnly: Boolean = false,
    testTag: String? = null,
): DockAction = DockAction(
    label = label,
    onClick = onClick,
    enabled = enabled,
    icon = icon,
    style = DockActionStyle.Destructive,
    iconOnly = iconOnly,
    testTag = testTag,
)

/** Confirm button for Material `AlertDialog` / `DatePickerDialog` slots (filled or red). */
@Composable
fun DialogConfirmButton(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    destructive: Boolean = false,
    testTag: String? = null,
) {
    DockActionButton(
        DockAction(
            label = label,
            onClick = onClick,
            enabled = enabled,
            style = if (destructive) DockActionStyle.Danger else DockActionStyle.Primary,
            testTag = testTag,
        ),
    )
}

/** Dismiss button for Material dialog slots: quiet text to the left of confirm. */
@Composable
fun DialogDismissButton(
    label: String,
    onClick: () -> Unit,
    enabled: Boolean = true,
    testTag: String? = null,
) {
    DockActionButton(
        DockAction(
            label = label,
            onClick = onClick,
            enabled = enabled,
            style = DockActionStyle.Text,
            testTag = testTag,
        ),
    )
}

@Composable
private fun OverflowMenuButton(
    label: String,
    actions: List<DockAction>,
    testTag: String,
) {
    val palette = LocalPalette.current
    var expanded by remember { mutableStateOf(false) }
    Box {
        DockActionButton(
            DockAction(
                label = label,
                onClick = { expanded = true },
                icon = Icons.Filled.MoreVert,
                style = DockActionStyle.Ghost,
                testTag = testTag,
            ),
        )
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
            containerColor = palette.surface,
        ) {
            actions.forEach { action ->
                DropdownMenuItem(
                    text = {
                        Text(
                            action.label,
                            fontSize = 14.sp,
                            color = when (action.style) {
                                DockActionStyle.Destructive, DockActionStyle.Danger -> palette.destructive
                                else -> palette.foreground
                            },
                        )
                    },
                    leadingIcon = action.icon?.let { icon ->
                        {
                            Icon(
                                imageVector = icon,
                                contentDescription = null,
                                tint = if (action.style == DockActionStyle.Destructive) {
                                    palette.destructive
                                } else {
                                    palette.mutedForeground
                                },
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    },
                    enabled = action.enabled,
                    onClick = {
                        expanded = false
                        action.onClick()
                    },
                    modifier = if (action.testTag != null) Modifier.testTag("${action.testTag}-menu") else Modifier,
                )
            }
        }
    }
}
