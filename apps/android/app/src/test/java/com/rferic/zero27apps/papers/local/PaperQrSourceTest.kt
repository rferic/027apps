package com.rferic.zero27apps.papers.local

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Static privacy check: QR payloads are never logged and QR code adds no network path. */
class PaperQrSourceTest {
    private fun source(vararg candidates: String): File {
        val file = candidates.map { File(it) }.firstOrNull { it.isFile }
            ?: error("file not found from ${File(".").absolutePath}: ${candidates.toList()}")
        return file
    }

    @Test
    fun `QR sources never log content or use networking`() {
        val files = listOf(
            listOf(
                "src/main/java/com/rferic/zero27apps/papers/local/PaperQr.kt",
                "app/src/main/java/com/rferic/zero27apps/papers/local/PaperQr.kt",
                "apps/android/app/src/main/java/com/rferic/zero27apps/papers/local/PaperQr.kt",
            ),
            listOf(
                "src/main/java/com/rferic/zero27apps/ui/papers/PaperQrDialogs.kt",
                "app/src/main/java/com/rferic/zero27apps/ui/papers/PaperQrDialogs.kt",
                "apps/android/app/src/main/java/com/rferic/zero27apps/ui/papers/PaperQrDialogs.kt",
            ),
        ).map { source(*it.toTypedArray()) }
        assertTrue(files.isNotEmpty())
        val forbidden = listOf(
            "android.util.Log",
            "println(",
            "printStackTrace",
            "HttpClient",
            "OkHttp",
            "io.ktor",
            "ApiClient",
        )
        for (file in files) {
            val text = file.readText()
            for (token in forbidden) {
                assertFalse("${file.name} must not use $token", text.contains(token))
            }
        }
    }
}
