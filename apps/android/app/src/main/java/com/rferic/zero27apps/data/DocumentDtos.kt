package com.rferic.zero27apps.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/**
 * Papers module DTOs (`/api/v1/papers`). The full number only ever arrives
 * through the explicit reveal route `GET /api/v1/papers/{id}/number`; listings
 * and details carry only `number_last4`. There are no file fields: local
 * attachments live encrypted on the phone and never travel to the server.
 */
@Serializable
data class DocumentNumberDto(val number: String)

@Serializable
data class DocumentDto(
    val id: String = "",
    @SerialName("holder_id") val holderId: String = "",
    @SerialName("holder_name") val holderName: String? = null,
    @SerialName("category_key") val categoryKey: String = "",
    @SerialName("category_label") val categoryLabel: String = "",
    @SerialName("category_color") val categoryColor: String = "",
    @SerialName("category_icon") val categoryIcon: String = "",
    @SerialName("group_key") val groupKey: String = "",
    @SerialName("group_label") val groupLabel: String = "",
    @SerialName("group_color") val groupColor: String = "",
    @SerialName("group_icon") val groupIcon: String = "",
    val subject: String? = null,
    val issuer: String? = null,
    @SerialName("number_last4") val numberLast4: String? = null,
    @SerialName("issued_on") val issuedOn: String? = null,
    @SerialName("expires_on") val expiresOn: String? = null,
    val state: String = "pending",
    val visibility: String = "household",
    @SerialName("archived_at") val archivedAt: String? = null,
    @SerialName("renewed_at") val renewedAt: String? = null,
    @SerialName("alerts_enabled") val alertsEnabled: Boolean = false,
    @SerialName("days_left") val daysLeft: Int? = null,
    @SerialName("expiry_status") val expiryStatus: String? = null,
    @SerialName("band_days") val bandDays: Int? = null,
    val expiryLabel: String? = null,
    val bandLabel: String? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = "",
) {
    val archived: Boolean get() = archivedAt != null
}

@Serializable
data class DocumentEventLinkDto(
    val status: String = "offered",
    @SerialName("synced_expires_on") val syncedExpiresOn: String? = null,
    @SerialName("last_error") val lastError: String? = null,
    @SerialName("dismissed_at") val dismissedAt: String? = null,
    @SerialName("removal_requested_at") val removalRequestedAt: String? = null,
)

@Serializable
data class DocumentResponse(
    val document: DocumentDto,
    @SerialName("event_link") val eventLink: DocumentEventLinkDto? = null,
)

@Serializable
data class DocumentListResponse(
    val documents: List<DocumentDto> = emptyList(),
    @SerialName("next_cursor") val nextCursor: String? = null,
)

@Serializable
data class DocumentCategoryDto(
    val key: String,
    @SerialName("group_key") val groupKey: String = "",
    @SerialName("sort_order") val sortOrder: Int = 0,
    val label: String = key,
    @SerialName("is_fallback") val isFallback: Boolean = false,
    val color: String = "",
    val icon: String = "",
)

@Serializable
data class DocumentGroupDto(
    val key: String,
    val label: String = key,
    @SerialName("sort_order") val sortOrder: Int = 0,
    val color: String = "",
    val icon: String = "",
)

@Serializable
data class DocumentCatalogueResponse(
    val categories: List<DocumentCategoryDto> = emptyList(),
    val groups: List<DocumentGroupDto> = emptyList(),
    val locale: String = "en",
)

@Serializable
data class DocumentHolderDto(
    val id: String = "",
    @SerialName("display_name") val displayName: String = "",
    @SerialName("user_id") val userId: String? = null,
    @SerialName("archived_at") val archivedAt: String? = null,
    @SerialName("document_count") val documentCount: Int = 0,
)

@Serializable
data class DocumentHoldersResponse(
    val holders: List<DocumentHolderDto> = emptyList(),
    @SerialName("next_cursor") val nextCursor: String? = null,
)

@Serializable
data class DocumentHolderResponse(val holder: DocumentHolderDto)

@Serializable
data class DocumentRenewalCycleDto(
    val id: String = "",
    @SerialName("document_id") val documentId: String = "",
    @SerialName("expires_before") val expiresBefore: String? = null,
    @SerialName("expires_after") val expiresAfter: String? = null,
    @SerialName("started_on") val startedOn: String = "",
    @SerialName("finished_on") val finishedOn: String? = null,
    @SerialName("actor_id") val actorId: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class DocumentRenewalDocumentDto(
    val id: String = "",
    val state: String = "pending",
    @SerialName("expires_on") val expiresOn: String? = null,
    @SerialName("renewed_at") val renewedAt: String? = null,
    @SerialName("archived_at") val archivedAt: String? = null,
)

@Serializable
data class DocumentRenewalResponse(
    val cycle: DocumentRenewalCycleDto = DocumentRenewalCycleDto(),
    val document: DocumentRenewalDocumentDto = DocumentRenewalDocumentDto(),
)

@Serializable
data class DocumentArchiveDocumentDto(
    val id: String = "",
    val archived: Boolean = false,
    @SerialName("archived_at") val archivedAt: String? = null,
    @SerialName("expires_on") val expiresOn: String? = null,
    @SerialName("renewed_at") val renewedAt: String? = null,
    val state: String = "pending",
)

@Serializable
data class DocumentArchiveResponse(val document: DocumentArchiveDocumentDto)

/**
 * `POST /api/v1/papers` body. Nullable fields left null are omitted by the
 * client's `explicitNulls = false` serializer; the server applies defaults.
 */
@Serializable
data class DocumentCreateBody(
    @SerialName("holder_id") val holderId: String,
    @SerialName("category_key") val categoryKey: String,
    val subject: String? = null,
    val issuer: String? = null,
    val number: String? = null,
    @SerialName("issued_on") val issuedOn: String? = null,
    @SerialName("expires_on") val expiresOn: String? = null,
    val state: String? = null,
    @SerialName("alerts_enabled") val alertsEnabled: Boolean? = null,
)

/**
 * `PATCH /api/v1/papers/{id}` body. Nullable editable fields are [JsonElement]
 * so an explicit `JsonNull` clears the stored value while a Kotlin null leaves
 * the field untouched.
 */
@Serializable
data class DocumentUpdateBody(
    @SerialName("category_key") val categoryKey: String? = null,
    val subject: JsonElement? = null,
    val issuer: JsonElement? = null,
    val number: JsonElement? = null,
    @SerialName("issued_on") val issuedOn: JsonElement? = null,
    @SerialName("expires_on") val expiresOn: JsonElement? = null,
    @SerialName("alerts_enabled") val alertsEnabled: Boolean? = null,
)

@Serializable
data class DocumentRenewalBody(
    val action: String,
    @SerialName("expires_on") val expiresOn: String? = null,
)

@Serializable
data class DocumentArchiveBody(val archived: Boolean)

@Serializable
data class DocumentHolderCreateBody(@SerialName("display_name") val displayName: String)
