package com.rferic.zero27apps.papers.local

import java.io.File
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Contract checks for the local attachments pieces: the provider is private
 * with temporary grants, the app asks for no external storage permission, and
 * source files in the papers packages keep files private (no external storage,
 * network or clear cache copies) even though the user can send them through
 * the system share sheet.
 */
class PaperAttachmentManifestTest {
    private fun repoFile(vararg candidates: String): File {
        val file = candidates.map { File(it) }.firstOrNull { it.isFile }
            ?: error("file not found from ${File(".").absolutePath}: ${candidates.toList()}")
        return file
    }

    private fun manifest(): String = repoFile(
        "src/main/AndroidManifest.xml",
        "app/src/main/AndroidManifest.xml",
        "apps/android/app/src/main/AndroidManifest.xml",
    ).readText()

    @Test
    fun `declares a non-exported provider with temporary URI permissions`() {
        val xml = manifest()
        val provider = Regex(
            "<provider\\b[^>]*PaperAttachmentProvider[^>]*>",
            RegexOption.DOT_MATCHES_ALL,
        ).find(xml)?.value
        assertNotNull("PaperAttachmentProvider must be declared", provider)
        val tag = provider!!
        assertTrue(tag.contains("android:exported=\"false\""))
        assertTrue(tag.contains("android:grantUriPermissions=\"true\""))
        assertTrue(tag.contains("android:authorities=\"\${applicationId}.papers.attachments\""))
    }

    @Test
    fun `requests no external storage or media permissions`() {
        val xml = manifest()
        val forbidden = listOf(
            "READ_EXTERNAL_STORAGE",
            "WRITE_EXTERNAL_STORAGE",
            "MANAGE_EXTERNAL_STORAGE",
            "READ_MEDIA_IMAGES",
            "READ_MEDIA_VIDEO",
            "READ_MEDIA_AUDIO",
        )
        forbidden.forEach { permission ->
            assertFalse("manifest must not request $permission", xml.contains(permission))
        }
    }

    @Test
    fun `declares no share intent filter for receiving attachments`() {
        val xml = manifest()
        assertFalse(xml.contains("android.intent.action.SEND"))
        assertFalse(xml.contains("android.intent.action.SEND_MULTIPLE"))
    }

    @Test
    fun `papers sources avoid external storage and network and confine cache use to the view cache`() {
        val sourceRoots = listOf(
            "src/main/java/com/rferic/zero27apps/papers",
            "app/src/main/java/com/rferic/zero27apps/papers",
            "apps/android/app/src/main/java/com/rferic/zero27apps/papers",
            "src/main/java/com/rferic/zero27apps/ui/papers",
            "app/src/main/java/com/rferic/zero27apps/ui/papers",
            "apps/android/app/src/main/java/com/rferic/zero27apps/ui/papers",
        ).map { File(it) }.filter { it.isDirectory }
        assertTrue("papers source directories not found", sourceRoots.isNotEmpty())
        val forbidden = listOf(
            "MediaStore",
            "getExternalFilesDir",
            "getExternalStorage",
            "READ_EXTERNAL_STORAGE",
            "WRITE_EXTERNAL_STORAGE",
            "HttpClient",
            "OkHttp",
            "io.ktor",
            "ApiClient",
        )
        val files = sourceRoots.flatMap { root ->
            root.walkTopDown().filter { it.isFile && it.extension == "kt" }.toList()
        }
        assertTrue(files.isNotEmpty())
        for (file in files) {
            val text = file.readText()
            for (token in forbidden) {
                assertFalse("${file.path} must not use $token", text.contains(token))
            }
            if (file.name != "PaperAttachmentViewCache.kt") {
                assertFalse(
                    "${file.path} must not use cacheDir; only the image view cache does",
                    text.contains("cacheDir"),
                )
            }
        }
    }
}
