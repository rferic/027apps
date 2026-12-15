package com.rferic.zero27apps.ui.screens

import com.rferic.zero27apps.data.OweGroupDto
import com.rferic.zero27apps.data.OweMemberDto
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Editing a movement is a member operation: any active member of an open group
 * may edit or delete any movement, not only its author or the group creator.
 */
class OweMovementPermissionsTest {
    private fun group(archived: Boolean = false, role: String = "active") =
        OweGroupDto(
            id = "group-1",
            name = "Casa",
            currency = "EUR",
            archived = archived,
            createdBy = "user-creator",
            role = role,
        )

    private val creator = OweMemberDto(id = "m-creator", displayName = "Creator", state = "active", userId = "user-creator")
    private val other = OweMemberDto(id = "m-ana", displayName = "Ana", state = "active", userId = "user-ana")
    private val invited = OweMemberDto(id = "m-invited", displayName = "Invited", state = "invited", userId = "user-invited")
    private val removed = OweMemberDto(id = "m-removed", displayName = "Removed", state = "removed", userId = "user-removed")

    @Test
    fun `another active member can edit any movement`() {
        assertTrue(canEditMovement(group(), listOf(creator, other), "user-ana"))
    }

    @Test
    fun `the group creator can still edit while active`() {
        assertTrue(canEditMovement(group(), listOf(creator, other), "user-creator"))
    }

    @Test
    fun `invited, removed and non-member accounts cannot edit`() {
        assertFalse(canEditMovement(group(), listOf(creator, invited), "user-invited"))
        assertFalse(canEditMovement(group(), listOf(creator, removed), "user-removed"))
        assertFalse(canEditMovement(group(), listOf(creator, other), "user-stranger"))
        assertFalse(canEditMovement(group(), listOf(creator, other), null))
    }

    @Test
    fun `an archived or non-active group is read-only`() {
        assertFalse(canEditMovement(group(archived = true), listOf(creator, other), "user-ana"))
        assertFalse(canEditMovement(group(role = "invited"), listOf(creator, other), "user-ana"))
    }
}
