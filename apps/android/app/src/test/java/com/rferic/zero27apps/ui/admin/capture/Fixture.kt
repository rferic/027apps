package com.rferic.zero27apps.ui.admin.capture

/**
 * The canonical answers the Administración screens read, in Spanish and shaped
 * like the Core's contract (`packages/core`). Names, amounts and states are the
 * ones a real family instance shows; nothing here is a placeholder.
 *
 * Field names follow the app's DTOs exactly: a JSON key the DTO does not declare
 * is ignored, and a screenshot would then show a default instead of the truth.
 */
internal object Fixture {
    fun body(path: String): String = when {
        path == "/api/v1/instance" -> INSTANCE
        path == "/api/v1/users" -> PEOPLE
        path.startsWith("/api/v1/users/") && path.endsWith("/modules") -> USER_MODULES
        path == "/api/v1/modules" -> MODULES
        path == "/api/v1/modules/owe-no" -> MODULE_DETAIL
        path == "/api/v1/modules/owe-no/settings" -> MODULE_SETTINGS
        path == "/api/v1/modules/owe-no/jobs" -> MODULE_JOBS
        path == "/api/v1/invitations" -> INVITATIONS
        path == "/api/v1/invitation-requests" -> INVITATION_REQUESTS
        path == "/api/v1/user-categories" -> CATEGORIES
        path == "/api/v1/user-categories/cat-adultos" -> CATEGORY_DETAIL
        path == "/api/v1/api-keys" -> API_KEYS
        path == "/api/v1/api-keys/scopes" -> API_KEY_SCOPES
        path == "/api/v1/settings-categories" -> SETTINGS
        path == "/api/v1/backups" -> BACKUPS
        else -> "{}"
    }

    /** A person as the people list and the file show it. */
    fun person(
        id: String,
        name: String,
        email: String,
        role: String,
        createdAt: String,
        categories: List<Pair<String, String>> = emptyList(),
    ): String = """
        {"id":"$id","display_name":"$name","email":"$email","locale":"es","timezone":"Europe/Madrid",
         "theme":"system","role":"$role","invite_level":3,"created_at":"$createdAt",
         "categories":[${categories.joinToString(",") { (id, n) -> """{"id":"$id","name":"$n"}""" }}]}
    """.trimIndent()

    private val INSTANCE = """
        {"version":"0.21.0","requires_setup":false,"setup_incomplete":false,
         "auth":{"supabase_url":"https://casa.supabase.co","supabase_anon_key":"public-anon-key"},
         "settings_public":{"instance.name":"Casa Ferrer","instance.locale":"es"}}
    """

    private val PEOPLE = """
        {"users":[
          ${person("u-lucia", "Lucía Ferrer", "lucia.ferrer@correo.es", "super_admin", "2025-02-11T09:20:00Z", listOf("cat-adultos" to "Adultos"))},
          ${person("u-marta", "Marta Ibáñez", "marta.ibanez@correo.es", "admin", "2025-03-04T18:05:00Z", listOf("cat-adultos" to "Adultos"))},
          ${person("u-diego", "Diego Salazar", "diego.salazar@correo.es", "user", "2025-05-19T07:44:00Z", listOf("cat-adolescentes" to "Adolescentes"))},
          ${person("u-ana", "Ana María Prats", "ana.prats@correo.es", "user", "2025-06-02T20:10:00Z", listOf("cat-adultos" to "Adultos", "cat-peques" to "Peques"))},
          ${person("u-nerea", "Nerea Cortés", "nerea.cortes@correo.es", "user", "2025-09-27T16:32:00Z", listOf("cat-adolescentes" to "Adolescentes"))},
          ${person("u-ruben", "Rubén Ortega", "ruben.ortega@correo.es", "user", "2025-10-08T11:15:00Z", listOf("cat-peques" to "Peques"))}
        ],"total":128,"active_total":121,"limit":20,"offset":0}
    """.trimIndent()

    private val USER_MODULES = """
        {"modules":[{"key":"owe-no","name":"OweNo"},{"key":"todo","name":"NotNow"}]}
    """

    /** Three modules, one inactive, so the catalogue shows every state. */
    private val MODULES = """
        {"modules":[
          {"key":"owe-no","name":"OweNo","default_name":"OweNo","version":"1.9.0","state":"active",
           "delegable":true,"is_public":false,"mcp_exposed":"read","installed_at":"2025-02-11T09:30:00Z",
           "branding":{"color":"emerald","icon":"assets/icon.svg"},
           "admin_screens":[{"key":"overview","title":"Resumen de gastos","api_route":"/admin/owe-no"}]},
          {"key":"todo","name":"NotNow","default_name":"NotNow","version":"1.11.0","state":"active",
           "delegable":true,"is_public":true,"mcp_exposed":"none","installed_at":"2025-02-11T09:31:00Z",
           "branding":{"color":"indigo","icon":"assets/icon.svg"},
           "admin_screens":[]},
          {"key":"fixture","name":"Demo","default_name":"Demo","version":"1.5.0","state":"installed",
           "delegable":false,"is_public":false,"mcp_exposed":"none","installed_at":"2026-11-30T21:02:00Z",
           "branding":{"color":"emerald","icon":null},
           "admin_screens":[]}
        ],"total":3,"limit":50,"offset":0}
    """.trimIndent()

    private val MODULE_DETAIL = """
        {"module":{"key":"owe-no","name":"OweNo","default_name":"OweNo","version":"1.9.0","state":"active",
         "delegable":true,"is_public":false,"mcp_exposed":"read","installed_at":"2025-02-11T09:30:00Z",
         "branding":{"color":"emerald","icon":"assets/icon.svg"},
         "admin_screens":[{"key":"overview","title":"Resumen de gastos","api_route":"/admin/owe-no"}]}}
    """.trimIndent()

    private val MODULE_SETTINGS = """
        {"settings":[
          {"key":"currency","label":"Moneda","help":"La que se muestra en los balances",
           "category_key":"general","configured":true,"is_secret":false,"is_public":true,
           "mcp_access":"read","sort_order":1,"value":"EUR"},
          {"key":"monthly_budget","label":"Presupuesto mensual","help":"En euros; 0 desactiva el aviso",
           "category_key":"general","configured":true,"is_secret":false,"is_public":false,
           "mcp_access":"none","sort_order":2,"value":1800},
          {"key":"round_up","label":"Redondear al céntimo","help":"Los repartos no dejan fracciones de céntimo",
           "category_key":"reparto","configured":true,"is_secret":false,"is_public":false,
           "mcp_access":"none","sort_order":3,"value":true},
          {"key":"telegram_token","label":"Token de Telegram","help":"Para los avisos de deuda",
           "category_key":"avisos","configured":true,"is_secret":true,"is_public":false,
           "mcp_access":"none","sort_order":4,"value":"123456:AAH"}
        ]}
    """.trimIndent()

    private val MODULE_JOBS = """
        {"runs":[
          {"job_key":"reminders","module_key":"owe-no","status":"ok","duration_ms":842},
          {"job_key":"monthly-close","module_key":"owe-no","status":"ok","duration_ms":2310},
          {"job_key":"reminders","module_key":"owe-no","status":"skipped","duration_ms":0},
          {"job_key":"exchange-rates","module_key":"owe-no","status":"error",
           "error":"El proveedor no respondió en 10 s","duration_ms":10012}
        ]}
    """.trimIndent()

    private val INVITATIONS = """
        {"invitations":[
          {"id":"inv-1","email":"elena.vidal@correo.es","name":"Elena Vidal","role":"user","status":"pending",
           "mode":"sent","source":"admin","expires_at":"2026-12-11T10:00:00Z","expires_in_days":5,
           "created_at":"2026-12-04T10:00:00Z"},
          {"id":"inv-2","email":"javier.molina@correo.es","name":"Javier Molina","role":"user","status":"pending",
           "mode":"link","source":"admin","expires_at":"2026-12-08T19:40:00Z","expires_in_days":2,
           "created_at":"2026-12-01T19:40:00Z"},
          {"id":"inv-3","email":"sofia.ramos@correo.es","name":"Sofía Ramos","role":"user","status":"used",
           "mode":"sent","source":"admin","expires_at":"2026-11-30T12:00:00Z","expires_in_days":0,
           "created_at":"2026-11-20T12:00:00Z","used_at":"2026-11-22T08:15:00Z"},
          {"id":"inv-4","email":"pablo.gil@correo.es","name":"Pablo Gil","role":"user","status":"expired",
           "mode":"link","source":"admin","expires_at":"2026-11-18T09:00:00Z","expires_in_days":0,
           "created_at":"2026-11-04T09:00:00Z"}
        ],"total":4,"limit":20,"offset":0}
    """.trimIndent()

    private val INVITATION_REQUESTS = """
        {"requests":[
          {"id":"req-1","requester":{"id":"u-marta","display_name":"Marta Ibáñez","level":2},"amount":2,
           "reason":"La familia de acogida","state":"pending","created_at":"2026-12-02T08:12:00Z"},
          {"id":"req-2","requester":{"id":"u-diego","display_name":"Diego Salazar","level":3},"amount":1,
           "reason":"","state":"pending","created_at":"2026-12-04T17:39:00Z"},
          {"id":"req-3","requester":{"id":"u-nerea","display_name":"Nerea Cortés","level":3},"amount":3,
           "reason":"Cumpleaños de junio","state":"pending","created_at":"2026-12-05T21:05:00Z"}
        ]}
    """.trimIndent()

    private val CATEGORIES = """
        {"categories":[
          {"id":"cat-adultos","name":"Adultos","slug":"adultos","member_count":4,
           "modules":[{"key":"owe-no","name":"OweNo"}],"created_at":"2025-02-11T09:40:00Z"},
          {"id":"cat-adolescentes","name":"Adolescentes","slug":"adolescentes","member_count":3,
           "modules":[{"key":"owe-no","name":"OweNo"},{"key":"todo","name":"NotNow"}],
           "created_at":"2025-02-11T09:41:00Z"},
          {"id":"cat-peques","name":"Peques","slug":"peques","member_count":5,
           "modules":[{"key":"todo","name":"NotNow"}],"created_at":"2025-02-11T09:42:00Z"}
        ],"total":3,"limit":50,"offset":0}
    """.trimIndent()

    private val CATEGORY_DETAIL = """
        {"category":{"id":"cat-adultos","name":"Adultos","slug":"adultos","member_count":4,
         "modules":[{"key":"owe-no","name":"OweNo"}],
         "members":[
           {"id":"u-lucia","display_name":"Lucía Ferrer","role":"super_admin"},
           {"id":"u-marta","display_name":"Marta Ibáñez","role":"admin"},
           {"id":"u-ana","display_name":"Ana María Prats","role":"user"},
           {"id":"u-pablo","display_name":"Pablo Gil","role":"user"}
         ],"created_at":"2025-02-11T09:40:00Z"}}
    """.trimIndent()

    private val API_KEYS = """
        {"api_keys":[
          {"id":"key-1","name":"Automatización de copias","kind":"service","prefix":"set_9f3a",
           "scopes":["admin:backups","admin:read"],"role_cap":"super_admin","user_id":null,
           "expires_at":null,"revoked_at":null,"last_used_at":"2026-12-05T21:40:00Z",
           "created_at":"2026-10-01T08:00:00Z"},
          {"id":"key-2","name":"Panel de casa","kind":"delegated","prefix":"del_2c71",
           "scopes":["users:read","modules:read"],"role_cap":"admin","user_id":"u-lucia",
           "expires_at":null,"revoked_at":null,"last_used_at":"2026-12-05T19:12:00Z",
           "created_at":"2026-09-14T16:30:00Z"},
          {"id":"key-3","name":"Integración calendario","kind":"delegated","prefix":"del_77b0",
           "scopes":["todo:write"],"role_cap":"admin","user_id":"u-marta",
           "expires_at":"2026-09-01T00:00:00Z","revoked_at":null,"last_used_at":"2026-08-28T07:05:00Z",
           "created_at":"2026-05-02T11:00:00Z"},
          {"id":"key-4","name":"Script de importación","kind":"delegated","prefix":"del_1a44",
           "scopes":["owe:read"],"role_cap":"admin","user_id":"u-lucia",
           "expires_at":null,"revoked_at":"2026-11-18T09:00:00Z","last_used_at":"2026-11-17T22:31:00Z",
           "created_at":"2026-04-20T13:00:00Z"}
        ],"total":4,"limit":50,"offset":0}
    """.trimIndent()

    private val API_KEY_SCOPES = """
        {"delegated":["users:read","users:write","modules:read","modules:write","owe:read","owe:write",
         "todo:read","todo:write"],
         "service":{"admin":["admin:read","admin:backups"],
         "super_admin":["admin:read","admin:write","admin:backups","admin:keys"]}}
    """.trimIndent()

    /** Six sections, the same catalogue the panel shows; `security` is superadmin only. */
    private val SETTINGS = """
        {"categories":[
          {"categoryKey":"instance","label":"Instancia","help":"Nombre, idioma y zona horaria","icon":"home",
           "settings":[
             {"category":"instance","key":"instance.name","label":"Nombre","help":"Aparece en la app y en los correos",
              "isPublic":true,"isSecret":false,"configured":true,"sortOrder":1,"value":"Casa Ferrer"},
             {"category":"instance","key":"instance.locale","label":"Idioma","help":"",
              "isPublic":true,"isSecret":false,"configured":true,"sortOrder":2,"value":"es"},
             {"category":"instance","key":"instance.timezone","label":"Zona horaria","help":"Decide qué día es «hoy»",
              "isPublic":true,"isSecret":false,"configured":true,"sortOrder":3,"value":"Europe/Madrid"}
           ]},
          {"categoryKey":"invitations","label":"Invitaciones","help":"Cupos y caducidad","icon":"mail",
           "settings":[
             {"category":"invitations","key":"invitations.expiry_days","label":"Días de validez",
              "help":"Una invitación sin usar caduca y hay que renovarla","isPublic":false,"isSecret":false,
              "configured":true,"sortOrder":1,"value":7},
             {"category":"invitations","key":"invitations.daily_quota","label":"Cupo diario",
              "help":"Invitaciones por persona y día","isPublic":false,"isSecret":false,
              "configured":true,"sortOrder":2,"value":3}
           ]},
          {"categoryKey":"email","label":"Correo","help":"Remitente y servidor SMTP","icon":"send",
           "settings":[
             {"category":"email","key":"email.from","label":"Remitente","help":"",
              "isPublic":false,"isSecret":false,"configured":true,"sortOrder":1,"value":"casa@ericrf.com"},
             {"category":"email","key":"email.smtp_password","label":"Contraseña SMTP","help":"",
              "isPublic":false,"isSecret":true,"configured":true,"sortOrder":2,"value":"x"}
           ]},
          {"categoryKey":"backups","label":"Copias","help":"Destino y retención","icon":"archive",
           "settings":[
             {"category":"backups","key":"backups.retention_days","label":"Retención","help":"Días que se guardan",
              "isPublic":false,"isSecret":false,"configured":true,"sortOrder":1,"value":30},
             {"category":"backups","key":"backups.schedule","label":"Frecuencia","help":"",
              "isPublic":false,"isSecret":false,"configured":true,"sortOrder":2,"value":"diaria"}
           ]},
          {"categoryKey":"notifications","label":"Notificaciones","help":"Qué se empuja al móvil","icon":"bell",
           "settings":[
             {"category":"notifications","key":"notifications.quiet_hours","label":"Horas de silencio",
              "help":"Entre estas horas no se empuja nada","isPublic":false,"isSecret":false,
              "configured":true,"sortOrder":1,"value":"23:00-08:00"}
           ]},
          {"categoryKey":"security","label":"Seguridad","help":"Solo superadministración","icon":"lock",
           "settings":[
             {"category":"security","key":"security.require_mfa","label":"Exigir segundo factor",
              "help":"Para todos los roles de administración","isPublic":false,"isSecret":false,
              "configured":false,"sortOrder":1,"value":false},
             {"category":"security","key":"security.session_days","label":"Duración de la sesión",
              "help":"Días antes de volver a entrar","isPublic":false,"isSecret":false,
              "configured":true,"sortOrder":2,"value":30}
           ]}
        ]}
    """.trimIndent()

    private val BACKUPS = """
        {"runs":[
          {"id":"run-9812","trigger":"schedule","status":"success","claimed_at":"2026-12-05T02:00:00Z",
           "finished_at":"2026-12-05T02:03:41Z","requested_by":null,"snapshot_id":"b7f4c902",
           "size_bytes":48234496,"duration_ms":221400,"schema_version":214,
           "target_counts":{"users":128,"owe_no_expenses":6412,"todo_tasks":1980},
           "source_counts":{"users":128,"owe_no_expenses":6410,"todo_tasks":1975},
           "created_at":"2026-12-05T02:00:00Z"},
          {"id":"run-9811","trigger":"drill","status":"success","claimed_at":"2026-11-26T09:00:00Z",
           "finished_at":"2026-11-26T09:04:12Z","requested_by":"u-lucia","snapshot_id":"a1c47e31",
           "size_bytes":47800320,"duration_ms":252000,"schema_version":213,
           "created_at":"2026-11-26T09:00:00Z"},
          {"id":"run-9810","trigger":"manual","status":"success","claimed_at":"2026-11-24T18:30:00Z",
           "finished_at":"2026-11-24T18:33:05Z","requested_by":"u-marta","snapshot_id":"f0d9b128",
           "size_bytes":47654320,"duration_ms":185000,"schema_version":213,
           "created_at":"2026-11-24T18:30:00Z"},
          {"id":"run-9809","trigger":"schedule","status":"failed","claimed_at":"2026-11-24T02:00:00Z",
           "finished_at":"2026-11-24T02:00:38Z","requested_by":null,"snapshot_id":null,
           "error":"El destino rechazó la escritura: 403 Forbidden","created_at":"2026-11-24T02:00:00Z"}
        ],
        "last_backup":{"id":"run-9812","trigger":"schedule","status":"success",
         "claimed_at":"2026-12-05T02:00:00Z","finished_at":"2026-12-05T02:03:41Z",
         "snapshot_id":"b7f4c902","size_bytes":48234496,"duration_ms":221400,"schema_version":214,
         "created_at":"2026-12-05T02:00:00Z"},
        "last_drill":{"id":"run-9811","trigger":"drill","status":"success",
         "claimed_at":"2026-11-26T09:00:00Z","finished_at":"2026-11-26T09:04:12Z",
         "snapshot_id":"a1c47e31","size_bytes":47800320,"duration_ms":252000,"schema_version":213,
         "created_at":"2026-11-26T09:00:00Z"},
        "drill_age_days":9,"drill_stale":true,"stale_days":7,"maintenance":false}
    """.trimIndent()
}
