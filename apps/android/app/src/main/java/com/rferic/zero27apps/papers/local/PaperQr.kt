package com.rferic.zero27apps.papers.local

import android.graphics.Bitmap
import android.graphics.Color
import androidx.core.graphics.scale
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.EncodeHintType
import com.google.zxing.InvertedLuminanceSource
import com.google.zxing.MultiFormatReader
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeWriter
import java.net.URI
import java.util.Locale

/**
 * Local QR support for Papers attachments.
 *
 * The QR payload is sensitive: it is decoded in memory only after the
 * attachment unlock prompt, never logged, never sent to the server, and never
 * written to a clear file. The encrypted local index only keeps a boolean flag
 * saying an image holds a QR ([PaperAttachment.qr]).
 */
enum class PaperQrKind {
    /** Official Google Wallet save link (`https://pay.google.com/gp/v/save/...`). */
    WALLET_SAVE,

    /** Plain `http` or `https` link. */
    WEB_URL,

    /** Any other readable text, including BCBP boarding-pass payloads. */
    TEXT,

    /** A dangerous or unknown URI scheme that must never be opened. */
    UNSUPPORTED,
}

data class PaperQrContent(
    val raw: String,
    val kind: PaperQrKind,
    val url: String? = null,
    val host: String? = null,
    val isBoardingPass: Boolean = false,
) {
    val isOpenable: Boolean
        get() = kind == PaperQrKind.WALLET_SAVE || kind == PaperQrKind.WEB_URL

    val canAddToWallet: Boolean
        get() = kind == PaperQrKind.WALLET_SAVE

    /**
     * Bounded one-line preview for the actions dialog: long or sensitive
     * payloads are never rendered in full on screen.
     */
    fun preview(maxLength: Int = 72): String {
        val compact = raw.trim().replace(Regex("\\s+"), " ")
        if (maxLength <= 1 || compact.length <= maxLength) return compact
        return compact.take(maxLength - 1).trimEnd() + "…"
    }
}

/** Classifies a decoded QR payload without touching Android APIs or the network. */
object PaperQrClassifier {
    private val URI_CANDIDATE = Regex("^([A-Za-z][A-Za-z0-9+.-]*):(\\S.*)$")
    private const val WALLET_HOST = "pay.google.com"
    private const val WALLET_PATH_PREFIX = "/gp/v/save/"

    fun classify(raw: String): PaperQrContent {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return PaperQrContent(raw, PaperQrKind.TEXT)
        val candidate = URI_CANDIDATE.matchEntire(trimmed)
            ?: return textContent(raw, trimmed)
        val scheme = candidate.groupValues[1].lowercase(Locale.ROOT)
        if (scheme != "http" && scheme != "https") {
            // javascript:, file:, intent:, content:, data:, mailto: and any
            // other scheme are never offered as an open action.
            return PaperQrContent(raw, PaperQrKind.UNSUPPORTED)
        }
        val uri = runCatching { URI(trimmed) }.getOrNull()
        val host = uri?.host?.lowercase(Locale.ROOT)?.takeIf { it.isNotBlank() }
        if (uri == null || host == null) {
            return PaperQrContent(raw, PaperQrKind.UNSUPPORTED)
        }
        val path = runCatching { uri.normalize().path }.getOrNull().orEmpty()
        val isWallet = scheme == "https" &&
            host == WALLET_HOST &&
            path.startsWith(WALLET_PATH_PREFIX) &&
            path.length > WALLET_PATH_PREFIX.length
        return PaperQrContent(
            raw = raw,
            kind = if (isWallet) PaperQrKind.WALLET_SAVE else PaperQrKind.WEB_URL,
            url = trimmed,
            host = host,
        )
    }

    private fun textContent(raw: String, trimmed: String): PaperQrContent {
        // IATA BCBP payloads start with M followed by the leg count and are long.
        val bcbp = trimmed.length >= 20 && trimmed[0] == 'M' && trimmed[1] in '1'..'8'
        return PaperQrContent(raw, PaperQrKind.TEXT, isBoardingPass = bcbp)
    }
}

/**
 * Decodes a QR from an image. Large images are sampled/downscaled before
 * reading; rotations and inverted colors are tried so screenshots and photos
 * of boarding passes or tickets work. Any failure returns null.
 */
object PaperQrDecoder {
    private const val MAX_DIMENSION = 2048
    private const val MAX_DECODE_DIMENSION = 1600
    private val FORMATS = listOf(BarcodeFormat.QR_CODE)

    fun containsQr(bytes: ByteArray): Boolean = decode(bytes) != null

    fun decode(bytes: ByteArray): String? {
        if (bytes.isEmpty()) return null
        return try {
            val bitmap = PaperImageDecoder.decode(bytes, maxDimension = MAX_DIMENSION)
            try {
                decode(bitmap)
            } finally {
                bitmap.recycle()
            }
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
    }

    fun decode(bitmap: Bitmap): String? {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return null
        val scaled = downscale(bitmap)
        try {
            var pixels = IntArray(scaled.width * scaled.height)
            scaled.getPixels(pixels, 0, scaled.width, 0, 0, scaled.width, scaled.height)
            var width = scaled.width
            var height = scaled.height
            for (turn in 0 until 4) {
                if (turn > 0) {
                    val rotated = rotate90(pixels, width, height)
                    pixels = rotated.pixels
                    width = rotated.width
                    height = rotated.height
                }
                decodePixels(pixels, width, height)?.let { return it }
            }
            return null
        } catch (_: Exception) {
            return null
        } finally {
            if (scaled !== bitmap) scaled.recycle()
        }
    }

    private fun downscale(bitmap: Bitmap): Bitmap {
        val largest = maxOf(bitmap.width, bitmap.height)
        if (largest <= MAX_DECODE_DIMENSION) return bitmap
        val scale = MAX_DECODE_DIMENSION.toFloat() / largest
        val width = (bitmap.width * scale).toInt().coerceAtLeast(1)
        val height = (bitmap.height * scale).toInt().coerceAtLeast(1)
        return bitmap.scale(width, height)
    }

    private fun decodePixels(pixels: IntArray, width: Int, height: Int): String? {
        val source = RGBLuminanceSource(width, height, pixels)
        val candidates = listOf(source, InvertedLuminanceSource(source))
        for (luminance in candidates) {
            val reader = MultiFormatReader().apply {
                setHints(
                    mapOf(
                        DecodeHintType.POSSIBLE_FORMATS to FORMATS,
                        DecodeHintType.TRY_HARDER to true,
                    ),
                )
            }
            try {
                val text = reader.decodeWithState(
                    BinaryBitmap(HybridBinarizer(luminance)),
                ).text
                if (!text.isNullOrEmpty()) return text
            } catch (_: Exception) {
                // NotFound/Format/Checksum: try the next orientation or inversion.
            } finally {
                reader.reset()
            }
        }
        return null
    }

    private class Rotated(val pixels: IntArray, val width: Int, val height: Int)

    private fun rotate90(pixels: IntArray, width: Int, height: Int): Rotated {
        val next = IntArray(width * height)
        for (y in 0 until height) {
            val row = y * width
            for (x in 0 until width) {
                next[x * height + (height - 1 - y)] = pixels[row + x]
            }
        }
        return Rotated(next, height, width)
    }
}

/** Re-generates a crisp black-on-white QR from its content for full-screen display. */
object PaperQrGenerator {
    const val DEFAULT_SIZE = 1024

    fun render(content: String, size: Int = DEFAULT_SIZE): Bitmap? {
        if (content.isEmpty() || size <= 0) return null
        return try {
            val matrix = QRCodeWriter().encode(
                content,
                BarcodeFormat.QR_CODE,
                size,
                size,
                mapOf(
                    EncodeHintType.CHARACTER_SET to "UTF-8",
                    EncodeHintType.MARGIN to 4,
                ),
            )
            val width = matrix.width
            val height = matrix.height
            val pixels = IntArray(width * height)
            for (y in 0 until height) {
                val row = y * width
                for (x in 0 until width) {
                    pixels[row + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
                }
            }
            Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
    }
}
