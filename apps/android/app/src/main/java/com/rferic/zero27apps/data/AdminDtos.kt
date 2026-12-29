package com.rferic.zero27apps.data

import io.ktor.http.encodeURLParameter
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** One category the person belongs to, as the people list returns it. */
@Serializable
data class AdminUserCategoryDto(val id: String, val name: String)

/**
 * A profile as `/api/v1/users` returns it. `email` is only present for a
 * `super_admin` caller: the server decides, the app never asks for more.
 */
@Serializable
data class AdminUserDto(
    val id: String,
    @SerialName("display_name") val displayName: String,
    val email: String? = null,
    val locale: String = "en",
    val timezone: String = "UTC",
    val theme: String = "system",
    val role: String = "user",
    @SerialName("invite_level") val inviteLevel: Int? = null,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("deactivated_at") val deactivatedAt: String? = null,
    val categories: List<AdminUserCategoryDto> = emptyList(),
)

@Serializable
data class AdminUserListDto(
    val users: List<AdminUserDto> = emptyList(),
    val total: Int = 0,
    @SerialName("active_total") val activeTotal: Int = 0,
    val limit: Int = 20,
    val offset: Int = 0,
)

@Serializable
data class AdminUserResponse(val user: AdminUserDto)

/**
 * The people-list query. One builder for both the client and the screen: the
 * server's enums, the page, and `q` only when it has content.
 */
data class AdminUsersQuery(
    val q: String = "",
    val role: String? = null,
    val state: String = "active",
    val limit: Int = 20,
    val offset: Int = 0,
) {
    fun params(): List<Pair<String, String>> = buildList {
        if (q.isNotBlank()) add("q" to q.trim())
        role?.let { add("role" to it) }
        add("state" to state)
        add("limit" to limit.toString())
        add("offset" to offset.toString())
    }

    fun path(): String = "/api/v1/users?" + params().joinToString("&") { (key, value) ->
        "$key=${value.encodeURLParameter()}"
    }
}

/** `PATCH /users/{id}`: only the fields the app writes. */
@Serializable
data class AdminUserPatch(
    @SerialName("display_name") val displayName: String? = null,
    val role: String? = null,
) {
    /** An empty patch is a 400 from the server; the app should not send it. */
    fun isEmpty(): Boolean = displayName == null && role == null
}

// --- Administración: módulos (sprint 21) ------------------------------------

@Serializable
data class AdminModuleDto(
    val key: String,
    val name: String,
    @SerialName("default_name") val defaultName: String? = null,
    val version: String = "0.0.0",
    val state: String = "installed",
    val delegable: Boolean = false,
    @SerialName("is_public") val isPublic: Boolean = false,
    @SerialName("mcp_exposed") val mcpExposed: String = "none",
    @SerialName("installed_at") val installedAt: String = "",
    @SerialName("admin_screens") val adminScreens: List<AdminModuleScreenDto> = emptyList(),
    /** The module's own colour and icon, the same the app's launcher paints. */
    val branding: ModuleBrandingDto = ModuleBrandingDto(),
)

/** One administration screen the module offers; the app only lists it for now. */
@Serializable
data class AdminModuleScreenDto(
    val key: String,
    val title: String,
    @SerialName("api_route") val apiRoute: String? = null,
)

@Serializable
data class AdminModuleListDto(
    val modules: List<AdminModuleDto> = emptyList(),
    val total: Int = 0,
    val limit: Int = 50,
    val offset: Int = 0,
)

@Serializable
data class AdminModuleResponse(val module: AdminModuleDto)

/** The detail response: `module` carries the view plus its settings and screens. */
@Serializable
data class AdminModuleDetailDto(val module: AdminModuleDto)

/** One localized choice of a select module setting. */
@Serializable
data class AdminModuleSettingOptionDto(val value: String, val label: String)

/**
 * A setting as the server lists it. The value's runtime type is usually the
 * only type; a `select` setting also carries its control and translated options.
 */
@Serializable
data class AdminModuleSettingDto(
    val key: String,
    val label: String,
    val help: String? = null,
    @SerialName("category_key") val categoryKey: String = "",
    val configured: Boolean = false,
    @SerialName("is_secret") val isSecret: Boolean = false,
    @SerialName("is_public") val isPublic: Boolean = false,
    @SerialName("mcp_access") val mcpAccess: String = "none",
    @SerialName("sort_order") val sortOrder: Int = 0,
    val value: kotlinx.serialization.json.JsonElement? = null,
    val control: String? = null,
    val options: List<AdminModuleSettingOptionDto> = emptyList(),
)

@Serializable
data class AdminModuleSettingsDto(val settings: List<AdminModuleSettingDto> = emptyList())

@Serializable
data class AdminModuleSettingWrite(val key: String, val value: kotlinx.serialization.json.JsonElement)

@Serializable
data class AdminModuleJobsDto(val runs: List<AdminModuleJobRunDto> = emptyList())

@Serializable
data class AdminModuleJobRunDto(
    @SerialName("job_key") val jobKey: String,
    @SerialName("module_key") val moduleKey: String = "",
    val status: String = "ok",
    val error: String? = null,
    @SerialName("duration_ms") val durationMs: Int = 0,
)

@Serializable
data class AdminModuleReorder(val keys: List<String>)

@Serializable
data class AdminModuleUpdate(
    val delegable: Boolean? = null,
    @SerialName("is_public") val isPublic: Boolean? = null,
    @SerialName("mcp_exposed") val mcpExposed: String? = null,
)

@Serializable
data class ModuleSettingResponseDto(val setting: AdminModuleSettingDto)

@Serializable
data class AdminModuleReorderResponseDto(val modules: List<AdminModuleDto> = emptyList())

/**
 * One package the server has on disk, installable or not. `key` is both the
 * package identity and the value used in `POST /modules/{key}/install` /
 * `/activate` / `/upgrade`. `state` is null when the package is not installed.
 */
@Serializable
data class AdminModulePackageDto(
    val key: String,
    val name: String,
    val version: String = "0.0.0",
    val description: String = "",
    val branding: ModuleBrandingDto = ModuleBrandingDto(),
    val valid: Boolean = true,
    val reason: String? = null,
    val installed: Boolean = false,
    val state: String? = null,
    @SerialName("update_available") val updateAvailable: Boolean = false,
)

@Serializable
data class AdminModulePackageListDto(val packages: List<AdminModulePackageDto> = emptyList())

// --- Administración: categorías y accesos (sprint 21) -----------------------

@Serializable
data class AdminModuleRefDto(val key: String, val name: String)

@Serializable
data class AdminCategoryDto(
    val id: String,
    val name: String,
    val slug: String = "",
    @SerialName("member_count") val memberCount: Int = 0,
    val modules: List<AdminModuleRefDto> = emptyList(),
    val members: List<AdminCategoryMemberDto> = emptyList(),
    @SerialName("created_at") val createdAt: String = "",
)

/** One person inside a category; the detail endpoint is the one that sends them. */
@Serializable
data class AdminCategoryMemberDto(
    val id: String,
    @SerialName("display_name") val displayName: String,
    val role: String = "user",
)

@Serializable
data class AdminCategoryResponseDto(val category: AdminCategoryDto)

@Serializable
data class AdminCategoryListDto(
    val categories: List<AdminCategoryDto> = emptyList(),
    val total: Int = 0,
    val limit: Int = 50,
    val offset: Int = 0,
)

@Serializable
data class AdminCategoryCreate(val name: String, val slug: String)

@Serializable
data class AdminCategoryRename(val name: String)

@Serializable
data class AdminUserModulesDto(val modules: List<AdminModuleRefDto> = emptyList())

// --- Administración: claves API (sprint 21) --------------------------------

@Serializable
data class AdminApiKeyDto(
    val id: String,
    val name: String,
    val kind: String = "delegated",
    val prefix: String = "",
    val scopes: List<String> = emptyList(),
    @SerialName("role_cap") val roleCap: String? = null,
    @SerialName("user_id") val userId: String? = null,
    @SerialName("expires_at") val expiresAt: String? = null,
    @SerialName("revoked_at") val revokedAt: String? = null,
    @SerialName("last_used_at") val lastUsedAt: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class AdminApiKeyListDto(
    @SerialName("api_keys") val apiKeys: List<AdminApiKeyDto> = emptyList(),
    val total: Int = 0,
    val limit: Int = 50,
    val offset: Int = 0,
)

@Serializable
data class AdminApiKeyCreatedDto(
    @SerialName("api_key") val apiKey: AdminApiKeyDto,
    val secret: String = "",
)

@Serializable
data class AdminApiKeyCreateBody(
    val kind: String,
    val name: String,
    val scopes: List<String>,
    @SerialName("role_cap") val roleCap: String? = null,
    @SerialName("user_id") val userId: String? = null,
    @SerialName("expires_at") val expiresAt: String? = null,
)

@Serializable
data class AdminApiKeyUpdateBody(
    val name: String? = null,
    val scopes: List<String>? = null,
    @SerialName("expires_at") val expiresAt: String? = null,
)

/** The allowlist the Core enforces; the app never repeats it. */
@Serializable
data class AdminApiKeyScopesDto(
    val delegated: List<String> = emptyList(),
    val service: AdminApiKeyServiceScopesDto = AdminApiKeyServiceScopesDto(),
)

@Serializable
data class AdminApiKeyServiceScopesDto(
    val admin: List<String> = emptyList(),
    @SerialName("super_admin") val superAdmin: List<String> = emptyList(),
)

@Serializable
data class AdminApiKeyResponseDto(@SerialName("api_key") val apiKey: AdminApiKeyDto)

// --- Administración: ajustes de la instancia (sprint 21) -------------------

@Serializable
data class AdminSettingDto(
    val category: String = "",
    val key: String,
    val label: String = "",
    val help: String = "",
    val isPublic: Boolean = false,
    val isSecret: Boolean = false,
    val configured: Boolean = false,
    val sortOrder: Int = 0,
    val value: kotlinx.serialization.json.JsonElement? = null,
)

@Serializable
data class AdminSettingCategoryDto(
    val categoryKey: String,
    val label: String = "",
    val help: String = "",
    val icon: String = "",
    val settings: List<AdminSettingDto> = emptyList(),
)

@Serializable
data class AdminSettingsCategoriesDto(val categories: List<AdminSettingCategoryDto> = emptyList())

@Serializable
data class AdminSettingResponseDto(val setting: AdminSettingDto)

@Serializable
data class AdminSettingPatch(val value: kotlinx.serialization.json.JsonElement)

@Serializable
data class AdminInvitationRequestResult(val request: AdminInvitationRequestDto = AdminInvitationRequestDto())

// --- Administración: copias (sprint 20, llevadas a la app en el 21) ---------

/**
 * One backup run as `GET /api/v1/backups` returns it. `schemaVersion` is the
 * migration the dump was taken at, and only the server sets it.
 */
@Serializable
data class AdminBackupRunDto(
    val id: String,
    val trigger: String = "manual",
    val status: String = "running",
    @SerialName("claimed_at") val claimedAt: String = "",
    @SerialName("finished_at") val finishedAt: String? = null,
    @SerialName("requested_by") val requestedBy: String? = null,
    @SerialName("snapshot_id") val snapshotId: String? = null,
    @SerialName("size_bytes") val sizeBytes: Long? = null,
    @SerialName("duration_ms") val durationMs: Long? = null,
    @SerialName("schema_version") val schemaVersion: Int? = null,
    val retention: kotlinx.serialization.json.JsonElement? = null,
    @SerialName("target_counts") val targetCounts: Map<String, Int>? = null,
    @SerialName("source_counts") val sourceCounts: Map<String, Int>? = null,
    val error: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class AdminBackupOverviewDto(
    val runs: List<AdminBackupRunDto> = emptyList(),
    @SerialName("last_backup") val lastBackup: AdminBackupRunDto? = null,
    @SerialName("last_drill") val lastDrill: AdminBackupRunDto? = null,
    @SerialName("drill_age_days") val drillAgeDays: Int? = null,
    @SerialName("drill_stale") val drillStale: Boolean = false,
    @SerialName("stale_days") val staleDays: Int = 0,
    val maintenance: Boolean = false,
)

/** `POST /backups/run`, `/drill` and `/restore` answer with the claimed run id. */
@Serializable
data class AdminBackupRunResponseDto(@SerialName("run_id") val runId: String = "")

@Serializable
data class AdminBackupDrillBody(val snapshot: String = "latest")

/** The URL is sent once and never returned or logged by the server. */
@Serializable
data class AdminBackupRestoreBody(
    val snapshot: String,
    @SerialName("target_url") val targetUrl: String,
)
