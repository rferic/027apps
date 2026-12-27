package com.rferic.zero27apps.ui.components

import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.text.selection.SelectionState
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit

/**
 * Read-only text that the user can select with a long press and copy, keeping
 * the exact look and layout of a plain [Text]. It wraps the text in Compose's
 * [SelectionContainer], so no extra "Copy" button is added: selection is the
 * long-press gesture users already expect from any native text.
 *
 * Use it for labels, values and status lines that are not inside a clickable
 * row or a drag gesture, where the long press would fight the interaction.
 *
 * [selectionState] is optional and only exists so tests can drive and inspect
 * the selection without the system selection toolbar.
 */
@Composable
fun SelectableText(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontStyle: FontStyle? = null,
    fontWeight: FontWeight? = null,
    fontFamily: FontFamily? = null,
    letterSpacing: TextUnit = TextUnit.Unspecified,
    textDecoration: TextDecoration? = null,
    textAlign: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    overflow: TextOverflow = TextOverflow.Clip,
    softWrap: Boolean = true,
    maxLines: Int = Int.MAX_VALUE,
    minLines: Int = 1,
    onTextLayout: ((TextLayoutResult) -> Unit)? = null,
    style: TextStyle = LocalTextStyle.current,
    selectionState: SelectionState? = null,
) {
    val content: @Composable () -> Unit = {
        Text(
            text = text,
            color = color,
            fontSize = fontSize,
            fontStyle = fontStyle,
            fontWeight = fontWeight,
            fontFamily = fontFamily,
            letterSpacing = letterSpacing,
            textDecoration = textDecoration,
            textAlign = textAlign,
            lineHeight = lineHeight,
            overflow = overflow,
            softWrap = softWrap,
            maxLines = maxLines,
            minLines = minLines,
            onTextLayout = onTextLayout,
            style = style,
        )
    }
    if (selectionState != null) {
        SelectionContainer(selectionState, modifier = modifier, content = content)
    } else {
        SelectionContainer(modifier = modifier, content = content)
    }
}

/**
 * Wraps a block of read-only text composables in one [SelectionContainer] so a
 * long press can select across its lines without changing their layout. Use it
 * instead of repeating [SelectableText] when the children need to share one
 * selection.
 */
@Composable
fun SelectableTextContainer(
    modifier: Modifier = Modifier,
    selectionState: SelectionState? = null,
    content: @Composable () -> Unit,
) {
    if (selectionState != null) {
        SelectionContainer(selectionState, modifier = modifier, content = content)
    } else {
        SelectionContainer(modifier = modifier, content = content)
    }
}
