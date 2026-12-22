package com.rferic.zero27apps.papers.local

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * Writes to a sibling temp file first and renames over the target, so an
 * interrupted write never leaves a half-written index or attachment. The temp
 * file is ciphertext only and is removed if anything fails.
 */
internal fun writeFileAtomically(target: File, bytes: ByteArray) {
    val parent = target.parentFile ?: throw IOException("target has no parent")
    if (!parent.exists() && !parent.mkdirs()) throw IOException("cannot create ${parent.path}")
    val temp = File(
        parent,
        ".${target.name}.${System.nanoTime()}.${Thread.currentThread().hashCode()}.tmp",
    )
    try {
        FileOutputStream(temp).use { output ->
            output.write(bytes)
            output.fd.sync()
        }
        try {
            Files.move(
                temp.toPath(),
                target.toPath(),
                StandardCopyOption.ATOMIC_MOVE,
                StandardCopyOption.REPLACE_EXISTING,
            )
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(temp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    } finally {
        if (temp.exists()) temp.delete()
    }
}
