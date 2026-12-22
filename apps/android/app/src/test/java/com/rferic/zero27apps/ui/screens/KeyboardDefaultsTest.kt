package com.rferic.zero27apps.ui.screens

import androidx.compose.ui.text.input.KeyboardCapitalization
import com.rferic.zero27apps.ui.components.SentencesKeyboardOptions
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import org.junit.Assert.assertEquals
import org.junit.Test

class KeyboardDefaultsTest {
    @Test
    fun `shared free text options capitalize sentences and names`() {
        assertEquals(KeyboardCapitalization.Sentences, SentencesKeyboardOptions.capitalization)
        assertEquals(KeyboardCapitalization.Words, WordsKeyboardOptions.capitalization)
        assertEquals(KeyboardCapitalization.Words, financesNameKeyboardOptions.capitalization)
    }
}
