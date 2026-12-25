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
import com.google.zxing.Result
import com.google.zxing.ResultPoint
import com.google.zxing.common.GlobalHistogramBinarizer
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeWriter
import java.net.URI
import java.util.Locale
import kotlin.math.roundToInt
import kotlinx.serialization.Serializable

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
 * Normalized crop of the detected code inside the original attachment image,
 * plus the clockwise rotation (degrees) applied to the image before decoding
 * it (0, 90, 180 or 270). Coordinates are fractions of the image width and
 * height (0..1), already include a small quiet-zone margin around the symbol
 * and are independent of the size at which the image is decoded. The crop is
 * optional metadata so local indexes and exports written before it existed
 * keep loading as `null` and fall back to a regenerated code.
 */
@Serializable
data class PaperQrCrop(
    val left: Float,
    val top: Float,
    val right: Float,
    val bottom: Float,
    val rotation: Int = 0,
) {
    /** Returns a clamped, non-empty copy with a valid quarter-turn, or null. */
    fun sanitized(): PaperQrCrop? {
        if (!left.isFinite() || !top.isFinite() || !right.isFinite() || !bottom.isFinite()) {
            return null
        }
        val safeLeft = left.coerceIn(0f, 1f)
        val safeTop = top.coerceIn(0f, 1f)
        val safeRight = right.coerceIn(0f, 1f)
        val safeBottom = bottom.coerceIn(0f, 1f)
        if (safeRight <= safeLeft || safeBottom <= safeTop) return null
        val normalizedRotation = ((rotation % 360) + 360) % 360
        val safeRotation = if (normalizedRotation in QUARTER_TURNS) normalizedRotation else 0
        return PaperQrCrop(safeLeft, safeTop, safeRight, safeBottom, safeRotation)
    }

    companion object {
        private val QUARTER_TURNS = setOf(0, 90, 180, 270)
    }
}

/** Decoded payload and, when available, the crop of the code in the image. */
data class PaperQrDetection(
    val text: String,
    val crop: PaperQrCrop? = null,
)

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
 *
 * The same decode also reports the bounding box of the symbol in normalized
 * image coordinates (with a small quiet-zone margin) so the enlarged viewer can
 * zoom the original code instead of re-encoding its payload.
 */
object PaperQrDecoder {
    private const val MAX_DIMENSION = 2048
    private const val FALLBACK_SOURCE_DIMENSION = 3072
    private const val FALLBACK_DECODE_DIMENSION = 1600
    private const val MAX_UPSCALE_SOURCE_PIXELS = 2_000_000L
    private const val MAX_TILE_ATTEMPTS = 96
    private const val TILE_QUIET_ZONE = 16
    private const val QUIET_ZONE_FRACTION = 0.08f
    private const val MIN_QR_DIMENSION = 21
    private const val MAX_QR_DIMENSION = 177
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
    private val DECODE_HINTS: Map<DecodeHintType, Any> = mapOf(
        DecodeHintType.POSSIBLE_FORMATS to FORMATS,
        DecodeHintType.TRY_HARDER to true,
    )

    fun containsQr(bytes: ByteArray): Boolean = detect(bytes) != null

    fun decode(bytes: ByteArray): String? = detect(bytes)?.text

    fun detect(bytes: ByteArray): PaperQrDetection? {
        if (bytes.isEmpty()) return null
        detectBytes(bytes, MAX_DIMENSION)?.let { return it }
        if (!sourceExceeds(bytes, MAX_DIMENSION)) return null
        return detectBytes(bytes, FALLBACK_SOURCE_DIMENSION)
    }

    private fun detectBytes(bytes: ByteArray, maxDimension: Int): PaperQrDetection? {
        return try {
            val bitmap = PaperImageDecoder.decode(bytes, maxDimension = maxDimension)
            try {
                detect(bitmap)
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

    fun decode(bitmap: Bitmap): String? = detect(bitmap)?.text

    fun detect(bitmap: Bitmap): PaperQrDetection? {
        if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) return null
        val native = cap(bitmap, MAX_DIMENSION)
        try {
            val luminance = luminanceOf(native)
            detectLuminance(luminance, native.width, native.height)?.let { frame ->
                return frame.toDetection(native.width, native.height)
            }
            detectTiles(luminance, native.width, native.height)?.let { frame ->
                return frame.toDetection(native.width, native.height)
            }
            if (maxOf(native.width, native.height) > FALLBACK_DECODE_DIMENSION) {
                val smaller = cap(native, FALLBACK_DECODE_DIMENSION)
                try {
                    if (smaller !== native) {
                        val scaled = luminanceOf(smaller)
                        detectLuminance(scaled, smaller.width, smaller.height)?.let { frame ->
                            val scaledFrame = frame.scaledBy(
                                native.width.toFloat() / smaller.width,
                                native.height.toFloat() / smaller.height,
                            )
                            return scaledFrame.toDetection(native.width, native.height)
                        }
                    }
                } finally {
                    if (smaller !== native) smaller.recycle()
                }
            }
            if (native.width.toLong() * native.height <= MAX_UPSCALE_SOURCE_PIXELS) {
                val upscaled = upscale2x(luminance, native.width, native.height)
                detectLuminance(upscaled.luminance, upscaled.width, upscaled.height)?.let { frame ->
                    return frame.scaledBy(0.5f, 0.5f).toDetection(native.width, native.height)
                }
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

    private fun detectLuminance(
        luminance: ByteArray,
        width: Int,
        height: Int,
        budget: AttemptBudget? = null,
    ): FrameDetection? {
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
            decodeOrientation(current, currentWidth, currentHeight, budget)?.let { oriented ->
                val bounds = oriented.bounds?.let { unrotateBounds(it, turn, width, height) }
                return FrameDetection(oriented.text, bounds, turn * 90)
            }
            if (budget?.exhausted == true) return null
        }
        return null
    }

    private fun decodeOrientation(
        luminance: ByteArray,
        width: Int,
        height: Int,
        budget: AttemptBudget?,
    ): OrientedDetection? {
        val source = ByteLuminanceSource(width, height, luminance)
        val candidates = listOf(source, InvertedLuminanceSource(source))
        for (candidate in candidates) {
            for (binarizerFor in BINARIZERS) {
                if (budget != null && !budget.tryConsume()) return null
                val binary = BinaryBitmap(binarizerFor(candidate))
                val reader = MultiFormatReader().apply { setHints(DECODE_HINTS) }
                try {
                    val result = reader.decodeWithState(binary)
                    val text = result.text
                    if (!text.isNullOrEmpty()) {
                        return OrientedDetection(text, boundsFor(result, binary))
                    }
                } catch (_: Exception) {
                    // NotFound/Format/Checksum: try the next binarizer or inversion.
                } finally {
                    reader.reset()
                }
            }
        }
        return null
    }

    private fun boundsFor(result: Result, binary: BinaryBitmap): PixelBounds? {
        val points = result.resultPoints?.filterNotNull() ?: return null
        if (points.isEmpty()) return null
        val bounds = try {
            when (result.barcodeFormat) {
                BarcodeFormat.QR_CODE -> qrBounds(points, binary)
                else -> boundsOf(points)
            }
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
        return bounds?.takeIf { it.isValid() }
    }

    /**
     * QR result points are the three finder-pattern centers (3.5 modules in
     * from the edges); the sampled matrix dimension gives the exact module
     * count, so the four symbol corners follow from the finder geometry.
     */
    private fun qrBounds(points: List<ResultPoint>, binary: BinaryBitmap): PixelBounds? {
        if (points.size < 3) return boundsOf(points)
        val topLeft = points[1]
        val sideA = points[0]
        val sideB = points[2]
        val dimension = qrDimension(binary) ?: estimateQrDimension(points) ?: return null
        if (dimension !in MIN_QR_DIMENSION..MAX_QR_DIMENSION) return null
        val span = (dimension - 7).toFloat()
        val ux = (sideA.x - topLeft.x) / span
        val uy = (sideA.y - topLeft.y) / span
        val vx = (sideB.x - topLeft.x) / span
        val vy = (sideB.y - topLeft.y) / span
        if (!ux.isFinite() || !uy.isFinite() || !vx.isFinite() || !vy.isFinite()) return null
        val far = dimension - 3.5f
        return boundsOfCorners(
            listOf(
                (topLeft.x - 3.5f * ux - 3.5f * vx) to (topLeft.y - 3.5f * uy - 3.5f * vy),
                (topLeft.x + far * ux - 3.5f * vx) to (topLeft.y + far * uy - 3.5f * vy),
                (topLeft.x - 3.5f * ux + far * vx) to (topLeft.y - 3.5f * uy + far * vy),
                (topLeft.x + far * ux + far * vx) to (topLeft.y + far * uy + far * vy),
            ),
        )
    }

    private fun qrDimension(binary: BinaryBitmap): Int? {
        return try {
            val detector = com.google.zxing.qrcode.detector.Detector(binary.blackMatrix)
            val result = detector.detect(DECODE_HINTS)
            val width = result.bits.width
            val height = result.bits.height
            if (width == height && width in MIN_QR_DIMENSION..MAX_QR_DIMENSION && width % 4 == 1) {
                width
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } catch (_: OutOfMemoryError) {
            null
        }
    }

    /** Recovers the module dimension from the optional alignment pattern. */
    private fun estimateQrDimension(points: List<ResultPoint>): Int? {
        if (points.size < 4) return null
        val topLeft = points[1]
        val sideA = points[0]
        val sideB = points[2]
        val alignment = points[3]
        val sx = sideA.x + sideB.x - 2f * topLeft.x
        val sy = sideA.y + sideB.y - 2f * topLeft.y
        val dx = alignment.x - topLeft.x
        val dy = alignment.y - topLeft.y
        val lengthSquared = sx * sx + sy * sy
        if (lengthSquared < 1e-6f) return null
        val ratio = (dx * sx + dy * sy) / lengthSquared
        if (ratio <= 0f || ratio >= 1f) return null
        val estimated = 7f + 3f / (1f - ratio)
        val version = ((estimated - 17f) / 4f).roundToInt().coerceIn(1, 40)
        return 17 + 4 * version
    }

    private fun boundsOf(points: List<ResultPoint>): PixelBounds? {
        var left = Float.POSITIVE_INFINITY
        var top = Float.POSITIVE_INFINITY
        var right = Float.NEGATIVE_INFINITY
        var bottom = Float.NEGATIVE_INFINITY
        for (point in points) {
            if (!point.x.isFinite() || !point.y.isFinite()) continue
            if (point.x < left) left = point.x
            if (point.y < top) top = point.y
            if (point.x > right) right = point.x
            if (point.y > bottom) bottom = point.y
        }
        return PixelBounds(left, top, right, bottom).takeIf { it.isValid() }
    }

    private fun boundsOfCorners(corners: List<Pair<Float, Float>>): PixelBounds? {
        return boundsOf(corners.map { (x, y) -> ResultPoint(x, y) })
    }

    private fun unrotateBounds(
        bounds: PixelBounds,
        turns: Int,
        frameWidth: Int,
        frameHeight: Int,
    ): PixelBounds {
        if (turns == 0) return bounds
        val corners = listOf(
            bounds.left to bounds.top,
            bounds.right to bounds.top,
            bounds.left to bounds.bottom,
            bounds.right to bounds.bottom,
        ).map { (x, y) -> unrotatePoint(x, y, turns, frameWidth, frameHeight) }
        return boundsOfCorners(corners) ?: bounds
    }

    private fun unrotatePoint(
        pointX: Float,
        pointY: Float,
        turns: Int,
        frameWidth: Int,
        frameHeight: Int,
    ): Pair<Float, Float> {
        var x = pointX
        var y = pointY
        var width = if (turns % 2 == 0) frameWidth else frameHeight
        var height = if (turns % 2 == 0) frameHeight else frameWidth
        repeat(turns) {
            val previousX = y
            val previousY = width - 1f - x
            x = previousX
            y = previousY
            val previousWidth = height
            val previousHeight = width
            width = previousWidth
            height = previousHeight
        }
        return x to y
    }

    private data class OrientedDetection(val text: String, val bounds: PixelBounds?)

    private data class FrameDetection(
        val text: String,
        val bounds: PixelBounds?,
        val rotation: Int,
    ) {
        fun translated(dx: Float, dy: Float): FrameDetection = copy(
            bounds = bounds?.let {
                PixelBounds(it.left + dx, it.top + dy, it.right + dx, it.bottom + dy)
            },
        )

        fun scaledBy(scaleX: Float, scaleY: Float): FrameDetection = copy(
            bounds = bounds?.let {
                PixelBounds(
                    it.left * scaleX,
                    it.top * scaleY,
                    it.right * scaleX,
                    it.bottom * scaleY,
                )
            },
        )

        fun toDetection(frameWidth: Int, frameHeight: Int): PaperQrDetection =
            PaperQrDetection(text, bounds?.let { cropFrom(it, frameWidth, frameHeight, rotation) })
    }

    private data class PixelBounds(
        val left: Float,
        val top: Float,
        val right: Float,
        val bottom: Float,
    ) {
        val width: Float get() = right - left
        val height: Float get() = bottom - top

        fun isValid(): Boolean =
            left.isFinite() && top.isFinite() && right.isFinite() && bottom.isFinite() &&
                right > left && bottom > top
    }

    private fun cropFrom(
        bounds: PixelBounds,
        frameWidth: Int,
        frameHeight: Int,
        rotation: Int,
    ): PaperQrCrop? {
        if (frameWidth <= 0 || frameHeight <= 0 || !bounds.isValid()) return null
        val margin = maxOf(bounds.width, bounds.height) * QUIET_ZONE_FRACTION
        val left = ((bounds.left - margin) / frameWidth).coerceIn(0f, 1f)
        val top = ((bounds.top - margin) / frameHeight).coerceIn(0f, 1f)
        val right = ((bounds.right + margin) / frameWidth).coerceIn(0f, 1f)
        val bottom = ((bounds.bottom + margin) / frameHeight).coerceIn(0f, 1f)
        return PaperQrCrop(left, top, right, bottom, rotation).sanitized()
    }

    private data class Tile(val left: Int, val top: Int, val width: Int, val height: Int)

    private fun detectTiles(luminance: ByteArray, width: Int, height: Int): FrameDetection? {
        val tiles = tilesFor(width, height)
        if (tiles.isEmpty()) return null
        val budget = AttemptBudget(MAX_TILE_ATTEMPTS)
        for (tile in tiles) {
            if (budget.exhausted) break
            val crop = cropWithQuietZone(luminance, width, tile)
            detectLuminance(crop.luminance, crop.width, crop.height, budget)?.let { frame ->
                return frame.translated(
                    (tile.left - TILE_QUIET_ZONE).toFloat(),
                    (tile.top - TILE_QUIET_ZONE).toFloat(),
                )
            }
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
