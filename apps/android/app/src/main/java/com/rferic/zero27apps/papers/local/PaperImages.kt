package com.rferic.zero27apps.papers.local

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.ByteArrayOutputStream

/** Decodes images in memory, downsampling while reading to keep memory bounded. */
object PaperImageDecoder {
    fun decode(bytes: ByteArray, maxDimension: Int = PaperPhotoCompressor.MAX_DIMENSION): Bitmap {
        if (bytes.isEmpty()) throw PaperAttachmentException(PaperAttachmentError.EMPTY_FILE)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
        }
        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxDimension)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            ?: throw PaperAttachmentException(PaperAttachmentError.READ_FAILED)
        val largest = maxOf(decoded.width, decoded.height)
        if (largest <= maxDimension) return decoded
        val scale = maxDimension.toFloat() / largest
        val width = (decoded.width * scale).toInt().coerceAtLeast(1)
        val height = (decoded.height * scale).toInt().coerceAtLeast(1)
        val scaled = Bitmap.createScaledBitmap(decoded, width, height, true)
        if (scaled !== decoded) decoded.recycle()
        return scaled
    }

    internal fun sampleSize(width: Int, height: Int, maxDimension: Int): Int {
        var sample = 1
        while (maxOf(width, height) / (sample * 2) >= maxDimension) sample *= 2
        return sample
    }
}

/** Compresses a captured photo to a reasonable JPEG: at most 2048 px, quality 85. */
object PaperPhotoCompressor {
    const val MAX_DIMENSION = 2048
    const val JPEG_QUALITY = 85

    fun compressJpeg(
        source: ByteArray,
        maxDimension: Int = MAX_DIMENSION,
        quality: Int = JPEG_QUALITY,
    ): ByteArray {
        val bitmap = PaperImageDecoder.decode(source, maxDimension)
        try {
            val output = ByteArrayOutputStream()
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output)) {
                throw PaperAttachmentException(PaperAttachmentError.WRITE_FAILED)
            }
            return output.toByteArray()
        } finally {
            bitmap.recycle()
        }
    }
}

/** Loads a photo from the encrypted store in memory; the decrypted bytes are wiped. */
object PaperAttachmentPhotos {
    suspend fun load(store: PaperAttachmentStore, attachmentId: String): Bitmap {
        val stored = store.readAttachment(attachmentId)
        if (stored.attachment.mime == PaperAttachmentMimes.PDF) {
            stored.bytes.fill(0)
            throw PaperAttachmentException(PaperAttachmentError.UNSUPPORTED_TYPE)
        }
        return try {
            PaperImageDecoder.decode(stored.bytes)
        } catch (error: PaperAttachmentException) {
            throw error
        } catch (error: Exception) {
            throw PaperAttachmentException(PaperAttachmentError.READ_FAILED, error)
        } finally {
            stored.bytes.fill(0)
        }
    }
}

/** Pending photos in a CameraX multi-photo session: add, count, discard any, save. */
class PaperPhotoSession(
    private val maxPhotos: Int = PAPER_MAX_ATTACHMENTS_PER_DOCUMENT,
    private val newPhotoId: () -> String = { java.util.UUID.randomUUID().toString() },
) {
    private val items = mutableListOf<PaperPendingPhoto>()

    val photos: List<PaperPendingPhoto> get() = items.toList()
    val count: Int get() = items.size

    fun add(jpeg: ByteArray): PaperPendingPhoto {
        if (jpeg.isEmpty()) throw PaperAttachmentException(PaperAttachmentError.EMPTY_FILE)
        if (items.size >= maxPhotos) {
            throw PaperAttachmentException(PaperAttachmentError.TOO_MANY_ATTACHMENTS)
        }
        val photo = PaperPendingPhoto(newPhotoId(), jpeg)
        items += photo
        return photo
    }

    fun discard(photoId: String): Boolean = items.removeAll { it.id == photoId }

    fun snapshot(): List<PaperPendingPhoto> = items.toList()

    fun clear() {
        items.clear()
    }
}

data class PaperPendingPhoto(
    val id: String,
    val jpeg: ByteArray,
)
