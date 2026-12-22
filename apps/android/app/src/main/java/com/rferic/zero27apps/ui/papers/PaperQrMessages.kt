package com.rferic.zero27apps.ui.papers

import com.rferic.zero27apps.papers.local.PaperQrContent
import com.rferic.zero27apps.papers.local.PaperQrKind
import com.rferic.zero27apps.ui.i18n.Strings

/** Localized type label shown at the top of the QR actions dialog. */
fun paperQrTypeLabel(content: PaperQrContent, strings: Strings): String = when {
    content.kind == PaperQrKind.WALLET_SAVE -> strings.paperQrTypeWallet
    content.kind == PaperQrKind.WEB_URL -> strings.paperQrTypeWebLink
    content.kind == PaperQrKind.UNSUPPORTED -> strings.paperQrTypeUnsupported
    content.isBoardingPass -> strings.paperQrTypeBoardingPass
    else -> strings.paperQrTypeText
}
