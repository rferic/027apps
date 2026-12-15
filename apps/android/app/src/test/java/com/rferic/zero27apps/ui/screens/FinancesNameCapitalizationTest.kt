package com.rferic.zero27apps.ui.screens

import androidx.compose.ui.text.input.KeyboardCapitalization
import org.junit.Assert.assertEquals
import org.junit.Test

class FinancesNameCapitalizationTest {
    @Test
    fun `capitalizes the first letter of each lowercase word`() {
        assertEquals("Familia", financesCapitalizeName("familia"))
        assertEquals("Cuenta Nómina", financesCapitalizeName("cuenta nómina"))
        assertEquals("Mi Banco", financesCapitalizeName("mi banco"))
    }

    @Test
    fun `keeps existing uppercase letters and acronyms as typed`() {
        assertEquals("IBERDROLA", financesCapitalizeName("IBERDROLA"))
        assertEquals("Cuenta BBVA", financesCapitalizeName("cuenta BBVA"))
        assertEquals("IBERDROLA", financesCapitalizeName("iBERDROLA"))
        assertEquals("AGUEDA", financesCapitalizeName("aGUEDA"))
    }

    @Test
    fun `handles single letters, empty values and accents`() {
        assertEquals("A", financesCapitalizeName("a"))
        assertEquals("A B", financesCapitalizeName("a b"))
        assertEquals("", financesCapitalizeName(""))
        assertEquals("", financesCapitalizeName("   "))
        assertEquals("Águeda", financesCapitalizeName("águeda"))
        assertEquals("ÁGUEDA", financesCapitalizeName("ÁGUEDA"))
        assertEquals("Ahorro Águeda", financesCapitalizeName("ahorro águeda"))
    }

    @Test
    fun `treats hyphens and repeated spaces as word boundaries and trims edges`() {
        assertEquals("María-José", financesCapitalizeName("maría-josé"))
        assertEquals("Cuenta   Nómina", financesCapitalizeName("  cuenta   nómina  "))
        assertEquals("San-Juan De Dios", financesCapitalizeName("san-juan de dios"))
    }

    @Test
    fun `leaves punctuation and digits in place and still capitalizes the next letter`() {
        assertEquals("(Casa) 2", financesCapitalizeName("(casa) 2"))
        assertEquals("3M", financesCapitalizeName("3m"))
    }

    @Test
    fun `name fields request word capitalization on the keyboard`() {
        assertEquals(KeyboardCapitalization.Words, financesNameKeyboardOptions.capitalization)
    }
}
