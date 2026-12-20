package com.rferic.zero27apps.data

import kotlinx.serialization.Serializable

/**
 * Documents module DTOs. The full number only ever arrives through the explicit
 * reveal route `GET /api/v1/documents/{id}/number`; listings carry only
 * `number_last4`.
 */
@Serializable
data class DocumentNumberDto(val number: String)
