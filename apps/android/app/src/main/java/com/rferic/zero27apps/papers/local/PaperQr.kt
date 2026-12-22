package com.rferic.zero27apps.papers.local

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.core.graphics.scale
import com.google.zxing.BarcodeFormat
import com.google.zxing.Binarizer
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.EncodeHintType
import com.google.zxing.InvertedLuminanceSource
import com.google.zxing.LuminanceSource
import com.google.zxing.MultiFormatReader
import com.google.zxing.common.GlobalHistogramBinarizer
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
 * Decodes a machine-readable code (QR, Aztec, PDF417 or Data Matrix) from an
 * image. Boarding passes and travel tickets often use Aztec codes instead of
 * QR. Full-resolution pixels are tried first: dense codes inside screenshots
 * lose their modules when resampled, so the decoder never shrinks an image
 * that is already within [MAX_DIMENSION]. Both hybrid and global histogram
 * binarizers are tried on normal and inverted luminance across all four
 * orientations, trying QR first and the other formats next. If nothing
 * decodes, a bounded pass over overlapping native-resolution tiles with a
 * white quiet zone around each crop catches codes that a full-screenshot
 * detector misses. Then it retries at a higher bounded resolution for large
 * screenshots, a bounded 2x upscale for tiny dense codes and a downscaled pass
 * for large noisy photos. Any failure returns null and scanning stays bounded
 * in memory and time.
 */
object PaperQrDecoder {
    private const val MAX_DIMENSION = 2048
    private const val FALLBACK_SOURCE_DIMENSION = 3072
    private const val FALLBACK_DECODE_DIMENSION = 1600
    private const val MAX_UPSCALE_SOURCE_PIXELS = 2_000_000L
    private const val MAX_TILE_ATTEMPTS = 96
    private const val TILE_QUIET_ZONE = 16
    private val FORMATS = listOf(
        BarcodeFormat.QR_CODE,
        BarcodeFormat.AZTEC,
        BarcodeFormat.PDF_417,
        BarcodeFormat.DATA_MATRIX,
    )
    private val BINARIZERS: List<(LuminanceSource) -> Binarizer> = listOf(
        { HybridBinarizer(it) },
        { GlobalHistogramBinarizer(it) },
    )

    fun containsQr(bytes: ByteArray): Boolean = decode(bytes) != null

    fun decode(bytes: ByteArray): String? {
        if (bytes.isEmpty()) return null
        decodeBytes(bytes, MAX_DIMENSION)?.let { return it }
        if (!sourceExceeds(bytes, MAX_DIMENSION)) return null
        return decodeBytes(bytes, FALLBACK_SOURCE_DIMENSION)
    }

    private fun decodeBytes(bytes: ByteArray, maxDimension: Int): String? {
        return try {
            val bitmap = PaperImageDecoder.decode(bytes, maxDimension = maxDimension)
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

    private fun sourceExceeds(bytes: ByteArray, dimension: Int): Boolean {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            maxOf(bounds.outWidth, bounds.outHeight) > dimension
        } catch (_: Exception) {
            false
        }
    }

    fun decode(bitmap: Bitmap): String? {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return null
        val native = cap(bitmap, MAX_DIMENSION)
        try {
            val luminance = luminanceOf(native)
            decodeLuminance(luminance, native.width, native.height)?.let { return it }
            decodeTiles(luminance, native.width, native.height)?.let { return it }
            if (maxOf(native.width, native.height) > FALLBACK_DECODE_DIMENSION) {
                val smaller = cap(native, FALLBACK_DECODE_DIMENSION)
                try {
                    if (smaller !== native) {
                        val scaled = luminanceOf(smaller)
                        decodeLuminance(scaled, smaller.width, smaller.height)?.let { return it }
                    }
                } finally {
                    if (smaller !== native) smaller.recycle()
                }
            }
            if (native.width.toLong() * native.height <= MAX_UPSCALE_SOURCE_PIXELS) {
                val upscaled = upscale2x(luminance, native.width, native.height)
                decodeLuminance(upscaled.luminance, upscaled.width, upscaled.height)?.let { return it }
            }
            return null
        } catch (_: Exception) {
            return null
        } catch (_: OutOfMemoryError) {
            return null
        } finally {
            if (native !== bitmap) native.recycle()
        }
    }

    private fun cap(bitmap: Bitmap, maxDimension: Int): Bitmap {
        val largest = maxOf(bitmap.width, bitmap.height)
        if (largest <= maxDimension) return bitmap
        val scale = maxDimension.toFloat() / largest
        val width = (bitmap.width * scale).toInt().coerceAtLeast(1)
        val height = (bitmap.height * scale).toInt().coerceAtLeast(1)
        return bitmap.scale(width, height)
    }

    private fun luminanceOf(bitmap: Bitmap): ByteArray {
        val width = bitmap.width
        val height = bitmap.height
        val luminance = ByteArray(width * height)
        val row = IntArray(width)
        for (y in 0 until height) {
            bitmap.getPixels(row, 0, width, 0, y, width, 1)
            val offset = y * width
            for (x in 0 until width) {
                val pixel = row[x]
                val r = (pixel shr 16) and 0xff
                val g = (pixel shr 8) and 0xff
                val b = pixel and 0xff
                luminance[offset + x] = ((r + g + g + b) shr 2).toByte()
            }
        }
        return luminance
    }

    private fun decodeLuminance(
        luminance: ByteArray,
        width: Int,
        height: Int,
        budget: AttemptBudget? = null,
    ): String? {
        var current = luminance
        var currentWidth = width
        var currentHeight = height
        for (turn in 0 until 4) {
            if (turn > 0) {
                current = rotate90(current, currentWidth, currentHeight)
                val previousWidth = currentWidth
                currentWidth = currentHeight
                currentHeight = previousWidth
            }
            decodeOrientation(current, currentWidth, currentHeight, budget)?.let { return it }
            if (budget?.exhausted == true) return null
        }
        return null
    }

    private fun decodeOrientation(
        luminance: ByteArray,
        width: Int,
        height: Int,
        budget: AttemptBudget?,
    ): String? {
        val source = ByteLuminanceSource(width, height, luminance)
        val candidates = listOf(source, InvertedLuminanceSource(source))
        for (candidate in candidates) {
            for (binarizerFor in BINARIZERS) {
                if (budget != null && !budget.tryConsume()) return null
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
                        BinaryBitmap(binarizerFor(candidate)),
                    ).text
                    if (!text.isNullOrEmpty()) return text
                } catch (_: Exception) {
                    // NotFound/Format/Checksum: try the next binarizer or inversion.
                } finally {
                    reader.reset()
                }
            }
        }
        return null
    }

    private data class Tile(val left: Int, val top: Int, val width: Int, val height: Int)

    private fun decodeTiles(luminance: ByteArray, width: Int, height: Int): String? {
        val tiles = tilesFor(width, height)
        if (tiles.isEmpty()) return null
        val budget = AttemptBudget(MAX_TILE_ATTEMPTS)
        for (tile in tiles) {
            if (budget.exhausted) break
            val crop = cropWithQuietZone(luminance, width, tile)
            decodeLuminance(crop.luminance, crop.width, crop.height, budget)?.let { return it }
        }
        return null
    }

    /**
     * Bounded overlapping regions at native resolution. The 2×2 tiles cover
     * 70% of each axis, so a code up to 30% of a dimension fits whole in at
     * least one tile; the right and bottom halves catch tall screenshots that
     * place the code on one side. Screenshots usually place codes toward the
     * bottom right, so those tiles are tried first.
     */
    private fun tilesFor(width: Int, height: Int): List<Tile> {
        if (width <= 0 || height <= 0) return emptyList()
        val tiles = LinkedHashSet<Tile>()
        val tileWidth = maxOf(1, (width * 7) / 10)
        val tileHeight = maxOf(1, (height * 7) / 10)
        val lefts = listOf(width - tileWidth, 0).distinct()
        val tops = listOf(height - tileHeight, 0).distinct()
        for (top in tops) {
            for (left in lefts) {
                tiles += Tile(left, top, tileWidth, tileHeight)
            }
        }
        val halfWidth = width - width / 2
        val halfHeight = height - height / 2
        if (halfWidth < width) {
            tiles += Tile(width / 2, 0, halfWidth, height)
        }
        if (halfHeight < height) {
            tiles += Tile(0, height / 2, width, halfHeight)
        }
        tiles.remove(Tile(0, 0, width, height))
        return tiles.toList()
    }

    /** Copies a tile into a fresh buffer with a white quiet zone around it. */
    private fun cropWithQuietZone(luminance: ByteArray, width: Int, tile: Tile): LuminanceImage {
        val pad = TILE_QUIET_ZONE
        val outWidth = tile.width + pad * 2
        val outHeight = tile.height + pad * 2
        val out = ByteArray(outWidth * outHeight) { 0xff.toByte() }
        for (y in 0 until tile.height) {
            val source = (tile.top + y) * width + tile.left
            val target = (y + pad) * outWidth + pad
            System.arraycopy(luminance, source, out, target, tile.width)
        }
        return LuminanceImage(out, outWidth, outHeight)
    }

    private class AttemptBudget(private var remaining: Int) {
        val exhausted: Boolean
            get() = remaining <= 0

        fun tryConsume(): Boolean {
            if (remaining <= 0) return false
            remaining -= 1
            return true
        }
    }

    private fun rotate90(luminance: ByteArray, width: Int, height: Int): ByteArray {
        val next = ByteArray(width * height)
        for (y in 0 until height) {
            val row = y * width
            val targetColumn = height - 1 - y
            for (x in 0 until width) {
                next[x * height + targetColumn] = luminance[row + x]
            }
        }
        return next
    }

    private class LuminanceImage(val luminance: ByteArray, val width: Int, val height: Int)

    /** Bilinear 2x upscale over luminance only so tiny dense codes stay bounded. */
    private fun upscale2x(luminance: ByteArray, width: Int, height: Int): LuminanceImage {
        val midWidth = width * 2
        val horizontal = ByteArray(midWidth * height)
        for (y in 0 until height) {
            val srcRow = y * width
            val dstRow = y * midWidth
            for (x in 0 until midWidth) {
                val value = when {
                    x == 0 -> luminance[srcRow].toInt() and 0xff
                    x == midWidth - 1 -> luminance[srcRow + width - 1].toInt() and 0xff
                    (x and 1) == 1 -> {
                        val left = luminance[srcRow + (x - 1) / 2].toInt() and 0xff
                        val right = luminance[srcRow + (x + 1) / 2].toInt() and 0xff
                        (3 * left + right + 2) shr 2
                    }
                    else -> {
                        val k = x / 2
                        val left = luminance[srcRow + k - 1].toInt() and 0xff
                        val right = luminance[srcRow + k].toInt() and 0xff
                        (left + 3 * right + 2) shr 2
                    }
                }
                horizontal[dstRow + x] = value.toByte()
            }
        }
        val fullHeight = height * 2
        val vertical = ByteArray(midWidth * fullHeight)
        for (y in 0 until fullHeight) {
            val dstRow = y * midWidth
            when {
                y == 0 -> System.arraycopy(horizontal, 0, vertical, dstRow, midWidth)
                y == fullHeight - 1 -> System.arraycopy(
                    horizontal,
                    (height - 1) * midWidth,
                    vertical,
                    dstRow,
                    midWidth,
                )
                (y and 1) == 1 -> {
                    val topRow = ((y - 1) / 2) * midWidth
                    val bottomRow = ((y + 1) / 2) * midWidth
                    for (x in 0 until midWidth) {
                        val top = horizontal[topRow + x].toInt() and 0xff
                        val bottom = horizontal[bottomRow + x].toInt() and 0xff
                        vertical[dstRow + x] = ((3 * top + bottom + 2) shr 2).toByte()
                    }
                }
                else -> {
                    val k = y / 2
                    val topRow = (k - 1) * midWidth
                    val bottomRow = k * midWidth
                    for (x in 0 until midWidth) {
                        val top = horizontal[topRow + x].toInt() and 0xff
                        val bottom = horizontal[bottomRow + x].toInt() and 0xff
                        vertical[dstRow + x] = ((top + 3 * bottom + 2) shr 2).toByte()
                    }
                }
            }
        }
        return LuminanceImage(vertical, midWidth, fullHeight)
    }

    private class ByteLuminanceSource(
        private val rowWidth: Int,
        rowHeight: Int,
        private val luminance: ByteArray,
    ) : LuminanceSource(rowWidth, rowHeight) {
        override fun getRow(y: Int, row: ByteArray?): ByteArray {
            val target = if (row != null && row.size >= rowWidth) row else ByteArray(rowWidth)
            System.arraycopy(luminance, y * rowWidth, target, 0, rowWidth)
            return target
        }

        override fun getMatrix(): ByteArray = luminance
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
