package com.rferic.zero27apps.papers.local

/**
 * Identifies accepted content from its bytes instead of trusting a provider's
 * declared MIME. Only raster photos/images and PDF pass; everything else is
 * rejected with a clear warning (§2.1.2).
 */
object PaperMimeSniffer {
    fun canonicalMime(bytes: ByteArray): String? {
        if (startsWithAscii(bytes, "%PDF-")) return PaperAttachmentMimes.PDF
        if (startsWith(bytes, 0xFF, 0xD8, 0xFF)) return PaperAttachmentMimes.JPEG
        if (startsWith(bytes, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)) return "image/png"
        if (startsWithAscii(bytes, "GIF87a") || startsWithAscii(bytes, "GIF89a")) return "image/gif"
        if (bytes.size >= 12 && startsWithAscii(bytes, "RIFF") && ascii(bytes, 8, 4) == "WEBP") {
            return "image/webp"
        }
        if (startsWith(bytes, 0x42, 0x4D)) return "image/bmp"
        if (bytes.size >= 12 && ascii(bytes, 4, 4) == "ftyp") {
            return when (ascii(bytes, 8, 4)) {
                "avif", "avis" -> "image/avif"
                "heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1" ->
                    "image/heic"
                else -> null
            }
        }
        return null
    }

    private fun startsWith(bytes: ByteArray, vararg prefix: Int): Boolean =
        bytes.size >= prefix.size && prefix.indices.all { bytes[it] == prefix[it].toByte() }

    private fun startsWithAscii(bytes: ByteArray, prefix: String): Boolean =
        bytes.size >= prefix.length && prefix.indices.all { bytes[it] == prefix[it].code.toByte() }

    private fun ascii(bytes: ByteArray, offset: Int, length: Int): String =
        buildString(length) {
            for (index in offset until offset + length) {
                append(bytes[index].toInt().toChar())
            }
        }
}
