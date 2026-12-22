package com.rferic.zero27apps.ui.screens

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.rferic.zero27apps.data.ApiClient
import com.rferic.zero27apps.data.FinancesAccountDto
import com.rferic.zero27apps.data.FinancesBankAccountDto
import com.rferic.zero27apps.data.FinancesResetAccountResponse
import com.rferic.zero27apps.ui.components.AppSheet
import com.rferic.zero27apps.ui.components.WordsKeyboardOptions
import com.rferic.zero27apps.ui.i18n.Strings
import com.rferic.zero27apps.ui.theme.LocalPalette
import kotlinx.coroutines.launch

/** Keyboard options for Finances name fields: start every word capitalized. */
internal val financesNameKeyboardOptions = WordsKeyboardOptions

/** Bottom-sheet form that creates a shared account; the caller becomes its owner. */
@Composable
internal fun FinancesCreateAccountSheet(
    api: ApiClient,
    strings: Strings,
    defaultCurrency: String,
    onCreated: (FinancesAccountDto) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var currency by remember(defaultCurrency) { mutableStateOf(defaultCurrency) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val currencyInvalid = currency.isNotBlank() && !financesValidCurrency(currency)

    fun submit() {
        if (busy) return
        val normalizedName = financesCapitalizeName(name)
        name = normalizedName
        if (!financesValidAccountName(normalizedName)) {
            error = strings.financesCheckValues
            return
        }
        if (!financesValidCurrency(currency)) {
            error = strings.financesCurrencyInvalid
            return
        }
        busy = true
        error = null
        scope.launch {
            runCatching { api.financesCreateAccount(normalizedName, currency.trim().uppercase()) }
                .onSuccess { onCreated(it) }
                .onFailure { error = financesErrorText(it, strings) }
            busy = false
        }
    }

    AppSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        title = strings.financesNewAccount,
        primaryLabel = if (busy) strings.financesSaving else strings.financesCreateAccount,
        onPrimary = { submit() },
        primaryEnabled = !busy && name.isNotBlank() && financesValidCurrency(currency),
        secondaryLabel = strings.cancel,
        onSecondary = { if (!busy) onDismiss() },
    ) {
        OutlinedTextField(
            value = name,
            onValueChange = { value ->
                name = value.take(80)
                error = null
            },
            label = { Text(strings.financesName, fontSize = 12.sp) },
            singleLine = true,
            keyboardOptions = financesNameKeyboardOptions,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = currency,
            onValueChange = { value ->
                currency = value.take(8).uppercase()
                error = null
            },
            label = { Text(strings.financesCurrency, fontSize = 12.sp) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
            modifier = Modifier.fillMaxWidth(),
        )
        if (currencyInvalid) {
            Text(strings.financesCurrencyInvalid, fontSize = 11.sp, color = palette.destructive)
        }
        Text(strings.financesAccountOwnerNote, fontSize = 11.sp, color = palette.mutedForeground)
        error?.let { FinancesErrorBanner(it) }
    }
}

/** Bottom-sheet form that adds a bank account to an existing shared account. */
@Composable
internal fun FinancesAddBankAccountSheet(
    api: ApiClient,
    account: FinancesAccountDto,
    strings: Strings,
    onCreated: (FinancesBankAccountDto) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf("") }
    var institution by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("checking") }
    var ibanLast4 by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val ibanInvalid = !financesValidIbanLast4(ibanLast4)

    fun submit() {
        if (busy) return
        val normalizedName = financesCapitalizeName(name)
        val normalizedInstitution = financesCapitalizeName(institution)
        name = normalizedName
        institution = normalizedInstitution
        if (!financesValidBankName(normalizedName)) {
            error = strings.financesCheckValues
            return
        }
        if (!financesValidIbanLast4(ibanLast4)) {
            error = strings.financesIbanLast4Invalid
            return
        }
        busy = true
        error = null
        scope.launch {
            runCatching {
                api.financesAddBankAccount(
                    accountId = account.id,
                    name = normalizedName,
                    institution = normalizedInstitution.ifBlank { null },
                    kind = kind,
                    currency = account.baseCurrency,
                    ibanLast4 = ibanLast4.trim().ifBlank { null },
                )
            }
                .onSuccess { onCreated(it) }
                .onFailure { error = financesErrorText(it, strings) }
            busy = false
        }
    }

    AppSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        title = strings.financesAddBankAccount,
        subtitle = account.name,
        primaryLabel = if (busy) strings.financesSaving else strings.financesAddBankAccount,
        onPrimary = { submit() },
        primaryEnabled = !busy && name.isNotBlank() && financesValidIbanLast4(ibanLast4),
        secondaryLabel = strings.cancel,
        onSecondary = { if (!busy) onDismiss() },
    ) {
        OutlinedTextField(
            value = name,
            onValueChange = { value ->
                name = value.take(80)
                error = null
            },
            label = { Text(strings.financesName, fontSize = 12.sp) },
            singleLine = true,
            keyboardOptions = financesNameKeyboardOptions,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = institution,
            onValueChange = { value ->
                institution = value.take(80)
                error = null
            },
            label = { Text(strings.financesInstitution, fontSize = 12.sp) },
            singleLine = true,
            keyboardOptions = financesNameKeyboardOptions,
            modifier = Modifier.fillMaxWidth(),
        )
        Text(
            strings.financesBankKind,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.mutedForeground,
        )
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            for (value in listOf("checking", "savings", "card", "cash")) {
                FinancesChoiceChip(
                    financesBankKindLabel(value, strings),
                    selected = kind == value,
                ) { kind = value }
            }
        }
        OutlinedTextField(
            value = ibanLast4,
            onValueChange = { value ->
                ibanLast4 = value.filter { it.isLetterOrDigit() }.take(4).uppercase()
                error = null
            },
            label = { Text(strings.financesIbanLast4, fontSize = 12.sp) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        if (ibanInvalid) {
            Text(strings.financesIbanLast4Invalid, fontSize = 11.sp, color = palette.destructive)
        }
        error?.let { FinancesErrorBanner(it) }
    }
}

/** Destructive confirmation that clears every movement and import of a group. */
@Composable
internal fun FinancesResetAccountSheet(
    api: ApiClient,
    account: FinancesAccountDto,
    strings: Strings,
    onReset: (FinancesResetAccountResponse) -> Unit,
    onDismiss: () -> Unit,
) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var confirm by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val matches = financesResetConfirmationMatches(account.name, confirm)

    fun submit() {
        if (busy || !matches) return
        busy = true
        error = null
        scope.launch {
            runCatching { api.financesResetAccount(account.id, confirm.trim()) }
                .onSuccess { onReset(it) }
                .onFailure { error = financesErrorText(it, strings) }
            busy = false
        }
    }

    AppSheet(
        onDismissRequest = { if (!busy) onDismiss() },
        title = strings.financesClearImportedData,
        subtitle = account.name,
        primaryLabel = if (busy) strings.financesClearing else strings.financesClearImportedData,
        onPrimary = { submit() },
        primaryEnabled = !busy && matches,
        destructive = true,
        secondaryLabel = strings.cancel,
        onSecondary = { if (!busy) onDismiss() },
    ) {
        Text(
            strings.financesClearImportedDataBody.replace("{name}", account.name),
            fontSize = 12.sp,
            color = palette.mutedForeground,
        )
        OutlinedTextField(
            value = confirm,
            onValueChange = { value ->
                confirm = value.take(80)
                error = null
            },
            label = {
                Text(
                    strings.financesClearImportedDataConfirmLabel.replace("{name}", account.name),
                    fontSize = 12.sp,
                )
            },
            singleLine = true,
            keyboardOptions = WordsKeyboardOptions,
            modifier = Modifier.fillMaxWidth(),
        )
        error?.let { FinancesErrorBanner(it) }
    }
}
