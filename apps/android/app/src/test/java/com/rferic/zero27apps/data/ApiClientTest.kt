package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondError
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.headersOf
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ApiClientTest {
    private fun ok(body: String) = MockEngine { request ->
        respond(
            content = body,
            status = HttpStatusCode.OK,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    private fun client(
        engine: MockEngine,
        token: () -> String? = { "token" },
        refresh: suspend () -> RefreshResult = { RefreshResult.Rejected },
        onSessionEnded: suspend () -> Unit = {},
        baseUrl: String = "https://example.test",
        protectionBypass: String = "",
        restore: suspend () -> Boolean = { false },
        onNeedsLogin: suspend () -> Unit = {},
    ) = ApiClient(
        baseUrl,
        engine,
        token,
        refresh,
        onSessionEnded,
        protectionBypass,
        restore,
        onNeedsLogin,
    )

    @Test
    fun `parses instance with the auth block and ignores unknown keys`() = runTest {
        val engine = ok(
            """
            {"version":"0.0.1","requires_setup":false,"setup_incomplete":false,
             "auth":{"supabase_url":"https://p.supabase.co","supabase_anon_key":"anon"},
             "settings_public":{"instance.name":"027Apps"},"future_field":true}
            """,
        )
        val instance = client(engine).instance()

        assertEquals("0.0.1", instance.version)
        assertEquals("https://p.supabase.co", instance.auth?.supabaseUrl)
        assertEquals("anon", instance.auth?.supabaseAnonKey)
    }

    @Test
    fun `parses me and the modules list`() = runTest {        val me = ok(
            """{"user":{"id":"u1","display_name":"Ana","locale":"es","theme":"dark","role":"user"}}""",
        )
        assertEquals("Ana", client(me).me().displayName)
        assertEquals("dark", client(me).me().theme)

        val modules = ok(
            """{"modules":[{"key":"owe-no","name":"OweNo","state":"active"}],"total":1,"limit":50,"offset":0}""",
        )
        val list = client(modules).myModules()
        assertEquals(1, list.total)
        assertEquals("owe-no", list.modules.single().key)
    }

    @Test
    fun `the admin module list parses the branding the logo needs`() = runTest {
        val engine = ok(
            """{"modules":[{"key":"owe-no","name":"OweNo","version":"1.9.0","state":"active",
               "branding":{"color":"emerald","icon":"assets/icon.svg"}}],"total":1,"limit":50,"offset":0}""",
        )

        val module = client(engine).adminModules().modules.single()

        assertEquals("emerald", module.branding.color)
        assertEquals("assets/icon.svg", module.branding.icon)
    }

    // A token that was sent and rejected, with nothing restorable, is a real
    // rejection: this is the verdict that still ends the session.
    @Test
    fun `without anything to restore the session still ends`() = runTest {
        var ended = false
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(engine, refresh = { RefreshResult.Rejected }, onSessionEnded = { ended = true }).me()
        }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("unauthorized", (error as ApiException).code)
        assertTrue(ended)
    }

    // The production bug: a resume left the SDK without a session while the
    // encrypted blob was fine. The request left with no bearer at all, the Core
    // answered 401 without judging anything, and the app wiped a live session
    // and called it revoked. No credential means no request.
    @Test
    fun `no credential sends nothing and asks for a login instead of ending the session`() = runTest {
        var ended = 0
        var needsLogin = 0
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(
                engine,
                token = { null },
                onSessionEnded = { ended++ },
                onNeedsLogin = { needsLogin++ },
            ).me()
        }.exceptionOrNull()

        assertTrue(engine.requestHistory.isEmpty())
        assertEquals(0, ended)
        assertEquals(1, needsLogin)
        assertTrue(error is ApiException)
        assertEquals("session_missing", (error as ApiException).code)
        assertEquals(401, (error as ApiException).status)
        assertEquals(false, (error as ApiException).network)
    }

    // A resume can leave the SDK without a session while the encrypted blob is
    // still fine: the request is never sent without a bearer, the stored
    // session is put back, and the retry carries it. No sign-out.
    // (The old flow sent the request without a header, read the Core's 401 as a
    // rejection and wiped a session Supabase still had alive.)
    @Test
    fun `no credential restores the stored session and retries once with it`() = runTest {
        var token: String? = null
        var ended = 0
        var needsLogin = 0
        var restores = 0
        val engine = MockEngine {
            respond(
                content = """{"user":{"id":"u1","display_name":"Ana"}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(
            engine,
            token = { token },
            onSessionEnded = { ended++ },
            restore = {
                restores++
                token = "restored"
                true
            },
            onNeedsLogin = { needsLogin++ },
        )

        assertEquals("Ana", api.me().displayName)
        assertEquals(1, restores)
        assertEquals(1, engine.requestHistory.size)
        assertEquals(
            "Bearer restored",
            engine.requestHistory.single().headers[HttpHeaders.Authorization],
        )
        assertEquals(0, ended)
        assertEquals(0, needsLogin)
    }

    // The widget keeps its own client with no callbacks: a missing token must
    // blank the widget, never end a session the widget does not own.
    @Test
    fun `a missing token without restore callbacks only reports the login`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            ApiClient("https://example.test", engine, { null }, { RefreshResult.Rejected }).me()
        }.exceptionOrNull()

        assertTrue(engine.requestHistory.isEmpty())
        assertEquals("session_missing", (error as ApiException).code)
    }

    // A token the server rejected twice is a real verdict, and neither attempt
    // may fall back to a request with no bearer.
    @Test
    fun `a token the server rejects twice never falls back to an unauthenticated retry`() = runTest {
        var ended = 0
        var needsLogin = 0
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(
                engine,
                token = { "t" },
                refresh = { RefreshResult.Refreshed },
                onSessionEnded = { ended++ },
                onNeedsLogin = { needsLogin++ },
            ).me()
        }.exceptionOrNull()

        assertEquals(2, engine.requestHistory.size)
        assertTrue(
            engine.requestHistory.all { it.headers[HttpHeaders.Authorization] == "Bearer t" },
        )
        assertEquals(1, ended)
        assertEquals(0, needsLogin)
        assertEquals("unauthorized", (error as ApiException).code)
    }

    // A stored token that the server rejects is also a verdict: restoring put a
    // real credential on the wire, so the session ends once.
    @Test
    fun `a restored token the server rejects still ends the session`() = runTest {
        var token: String? = null
        var ended = 0
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(
                engine,
                token = { token },
                onSessionEnded = { ended++ },
                restore = {
                    token = "restored"
                    true
                },
            ).me()
        }.exceptionOrNull()

        assertEquals(1, engine.requestHistory.size)
        assertEquals(1, ended)
        assertEquals("unauthorized", (error as ApiException).code)
    }

    // A refresh that claims success but leaves no token is the same absence as
    // a lost session: restore once, and never send the retry with no bearer.
    @Test
    fun `a refresh that leaves no token never sends an unauthenticated retry`() = runTest {
        var token: String? = "t"
        var ended = 0
        var restores = 0
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(
                engine,
                token = { token },
                refresh = {
                    token = null
                    RefreshResult.Refreshed
                },
                onSessionEnded = { ended++ },
                restore = {
                    restores++
                    false
                },
            ).me()
        }.exceptionOrNull()

        assertEquals(1, engine.requestHistory.size)
        assertEquals(
            "Bearer t",
            engine.requestHistory.single().headers[HttpHeaders.Authorization],
        )
        assertEquals(1, restores)
        assertEquals(0, ended)
        assertEquals("session_missing", (error as ApiException).code)
    }

    // A fresh install has no session before sign-in, and neither has the new
    // phone of a migration: the public doors those screens need must still be
    // sent, with no bearer and no refusal. This is why a missing credential is
    // declared per endpoint instead of guessed from the absence of a token.
    @Test
    fun `the doors the login screen needs are sent without a session`() = runTest {
        val engine = MockEngine { request ->
            val body = when (request.url.encodedPath) {
                "/api/v1/instance" ->
                    """{"version":"0.24.3","requires_setup":false,"setup_incomplete":false}"""
                "/api/v1/app/android" ->
                    """{"version_code":2403,"version_name":"0.24.3","apk_url":"https://example.test/a.apk"}"""
                "/api/v1/invitations/027_inv_abcdefghijklmnop/redeem" ->
                    """{"invitation_id":"i1","user":{"id":"u1"}}"""
                else ->
                    """{"transfer_id":"t1","email":"a@example.test","token_hash":"hash"}"""
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine, token = { null })

        api.instance()
        api.androidApp()
        api.redeemInvitation("027_inv_abcdefghijklmnop", RedeemRequest(email = "a@example.test"))
        api.exchangeDeviceTransfer("027_mig_abcdefghijklmnop")

        assertEquals(4, engine.requestHistory.size)
        assertTrue(
            engine.requestHistory.all { it.headers[HttpHeaders.Authorization] == null },
        )
    }

    @Test
    fun `parses the app dashboard widgets with their data`() = runTest {
        val engine = ok(
            """{"widgets":[{"key":"fixture.notes_app","type":"summary","surface":"app",
                 "title":"Your notes","icon":"note","order":90,"module_key":"fixture",
                 "data":{"value":3,"label":"notes","detail":"owned by you"}}]}""",
        )
        val widget = client(engine).dashboard("app").widgets.single()

        assertEquals("fixture.notes_app", widget.key)
        assertEquals("Your notes", widget.title)
        assertEquals("fixture", widget.moduleKey)
        assertEquals("3", widget.data?.let { (it as kotlinx.serialization.json.JsonObject)["value"]?.jsonPrimitive?.content })
    }

    @Test
    fun `leaves a todo group with a POST to its leave endpoint`() = runTest {
        var seenMethod: HttpMethod? = null
        var seenPath = ""
        val engine = MockEngine { request ->
            seenMethod = request.method
            seenPath = request.url.encodedPath
            respond(content = "", status = HttpStatusCode.NoContent)
        }

        client(engine).todoLeaveGroup("11111111-1111-4111-8111-111111111111")

        assertEquals(HttpMethod.Post, seenMethod)
        assertEquals(
            "/api/v1/todo/groups/11111111-1111-4111-8111-111111111111/leave",
            seenPath,
        )
    }

    @Test
    fun `maps the Core error envelope to a code`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"error":{"code":"invitation_expired","message":"The invitation is past its expiry"}}""",
                status = HttpStatusCode.Conflict,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val error = runCatching { client(engine).me() }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("invitation_expired", (error as ApiException).code)
        assertEquals(409, error.status)
    }

    // The settings screen composes the pair with InstanceSettings.path; this
    // pins the wire path the server rebuilds (PATCH /settings/{category}/{key}).
    @Test
    fun `writing a setting hits the category and key path`() = runTest {
        var seenPath = ""
        val engine = MockEngine { request ->
            seenPath = request.url.encodedPath
            respond(
                content = """{"setting":{"key":"instance.name","category":"instance"}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        client(engine).adminWriteSetting("instance", "name", JsonPrimitive("027Apps"))

        assertEquals("/api/v1/settings/instance/name", seenPath)
    }

    // Some endpoints answer a bare code instead of the Core envelope: the
    // backups credential check sends `{"error":"not_available"}` with a 403, and
    // reading it as `http_403` made the app call it "no access".
    @Test
    fun `maps a bare error code to the exception`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"error":"not_available"}""",
                status = HttpStatusCode.Forbidden,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val error = runCatching { client(engine).me() }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("not_available", (error as ApiException).code)
        assertEquals(403, error.status)
    }

    @Test
    fun `redeems an invitation on the public endpoint`() = runTest {
        var seenPath = ""
        var seenBody = ""
        val engine = MockEngine { request ->
            seenPath = request.url.encodedPath
            seenBody = (request.body as TextContent).text
            respond(
                content = """{"user":{"id":"u1","email":"a@example.test"},"invitation_id":"i1"}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val result = client(engine, token = { null })
            .redeemInvitation("027_inv_abcdefghijklmnop", RedeemRequest("a@example.test", "long-password-123"))

        assertEquals("/api/v1/invitations/027_inv_abcdefghijklmnop/redeem", seenPath)
        assertTrue(seenBody.contains("a@example.test"))
        assertEquals("i1", result.invitationId)
        assertEquals("u1", result.user.id)
    }

    @Test
    fun `parses the public invitation preview`() = runTest {
        var seenPath = ""
        val engine = MockEngine { request ->
            seenPath = request.url.encodedPath
            respond(
                content = """
                    {"invitation":{"state":"pending","email":"ana@example.test","name":"Ana",
                     "role":"admin","role_applies":true,"account_exists":false,"locale":"es",
                     "expires_at":"2026-11-24T12:00:00.000Z","inviter_name":"Eric",
                     "instance_name":"Familia Pérez","timezone":"Europe/Madrid"}}
                """,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val preview = client(engine, token = { null })
            .invitationPreview("027_inv_abcdefghijklmnop")

        assertEquals("/api/v1/invitations/027_inv_abcdefghijklmnop/preview", seenPath)
        assertEquals("pending", preview.state)
        assertEquals("ana@example.test", preview.email)
        assertEquals("admin", preview.role)
        assertTrue(preview.roleApplies)
        assertEquals(false, preview.accountExists)
        assertEquals("Familia Pérez", preview.instanceName)
        assertEquals("Europe/Madrid", preview.timezone)
    }

    @Test
    fun `an anonymous invitation decodes with a null name and email`() = runTest {
        val engine = MockEngine {
            respond(
                content = """
                    {"invitation":{"state":"pending","email":null,"name":null,
                     "requires_identity":true,"role":"user","role_applies":true,
                     "account_exists":false,"locale":"es",
                     "expires_at":"2026-11-24T12:00:00.000Z","inviter_name":"Eric",
                     "instance_name":"Familia Pérez","timezone":"Europe/Madrid"}}
                """,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val preview = client(engine, token = { null }).invitationPreview("027_inv_abcdefghijklmnop")

        // A non-nullable field used to throw here, so the app showed a generic
        // error instead of the form that collects the identity.
        assertEquals(null, preview.email)
        assertEquals(null, preview.name)
        assertTrue(preview.requiresIdentity)
    }

    @Test
    fun `the public invitation preview never sends the session bearer`() = runTest {
        var seenAuth: String? = "unset"
        val engine = MockEngine { request ->
            seenAuth = request.headers[HttpHeaders.Authorization]
            respond(
                content = """{"invitation":{"state":"pending","email":"a@example.test","name":"Ana"}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        // Pointed at a foreign host while a session token exists.
        val api = ApiClient("https://evil.example", engine, { "session-jwt" }, { RefreshResult.Rejected }, {})

        val preview = api.invitationPreview("027_inv_abcdefghijklmnop")

        assertEquals(null, seenAuth)
        assertEquals("a@example.test", preview.email)
    }

    @Test
    fun `the public join exchange never sends the session bearer`() = runTest {
        var seenAuth: String? = "unset"
        val engine = MockEngine { request ->
            seenAuth = request.headers[HttpHeaders.Authorization]
            respond(
                content = """{"token":"027_inv_abcdefghijklmnop","path":"/invite/027_inv_abcdefghijklmnop"}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        // Pointed at a different host than the signed-in instance, with a live token.
        val api = ApiClient("https://evil.example", engine, { "session-jwt" }, { RefreshResult.Rejected }, {})

        val exchanged = api.exchangeJoinCode("027_join_abcdefghijklmnop")

        assertEquals(null, seenAuth)
        assertEquals("027_inv_abcdefghijklmnop", exchanged.token)
    }

    @Test
    fun `the join exchange parses the returned invitation token`() = runTest {
        var seenPath = ""
        val engine = MockEngine { request ->
            seenPath = request.url.encodedPath
            respond(
                content = """{"token":"027_inv_abcdefghijklmnop","path":"/invite/027_inv_abcdefghijklmnop"}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val exchanged = client(engine).exchangeJoinCode("027_join_abcdefghijklmnop")

        assertEquals("/api/v1/join-codes/027_join_abcdefghijklmnop/exchange", seenPath)
        assertEquals("027_inv_abcdefghijklmnop", exchanged.token)
    }

    @Test
    fun `an existing account redeems without a password`() = runTest {
        var seenBody = ""
        val engine = MockEngine { request ->
            seenBody = (request.body as TextContent).text
            respond(
                content = """{"user":{"id":"u1","email":"a@example.test","role":"user"},"invitation_id":"i1"}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        client(engine).redeemInvitation(
            "027_inv_abcdefghijklmnop",
            RedeemRequest(email = "a@example.test"),
        )

        assertTrue(seenBody.contains("a@example.test"))
        assertEquals(false, seenBody.contains("password"))
    }

    @Test
    fun `an anonymous redemption sends the name the invitee typed`() = runTest {
        var seenBody = ""
        val engine = MockEngine { request ->
            seenBody = (request.body as TextContent).text
            respond(
                content = """{"user":{"id":"u1","email":"nueva@example.test","role":"user"},"invitation_id":"i1"}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        client(engine).redeemInvitation(
            "027_inv_abcdefghijklmnop",
            RedeemRequest(email = "nueva@example.test", name = "Invitada", password = "long-password-123"),
        )

        assertTrue(seenBody.contains("\"name\":\"Invitada\""))
        assertTrue(seenBody.contains("nueva@example.test"))
    }

    @Test
    fun `refreshes the session once after a 401 and retries`() = runTest {
        var calls = 0
        var token = "old"
        var refreshed = 0
        val engine = MockEngine {
            calls++
            if (calls == 1) {
                respondError(HttpStatusCode.Unauthorized)
            } else {
                respond(
                    content = """{"user":{"id":"u1","display_name":"Ana"}}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val api = client(
            engine,
            token = { token },
            refresh = {
                refreshed++
                token = "new"
                RefreshResult.Refreshed
            },
        )

        assertEquals("Ana", api.me().displayName)
        assertEquals(2, calls)
        assertEquals(1, refreshed)
        assertEquals("Bearer new", engine.requestHistory.last().headers[HttpHeaders.Authorization])
    }

    @Test
    fun `a second 401 ends the session`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(engine, token = { "t" }, refresh = { RefreshResult.Refreshed }).me()
        }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("unauthorized", (error as ApiException).code)
    }

    @Test
    fun `a revoked refresh reports unauthorized without a network flag`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(engine, refresh = { RefreshResult.Rejected }).me()
        }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("unauthorized", (error as ApiException).code)
        assertEquals(false, (error as ApiException).network)
    }

    // The SDK losing its session is not the server rejecting it: the blob is
    // put back, the request retried, and nobody is signed out.
    @Test
    fun `a renewal that finds no session restores it and retries instead of ending it`() = runTest {
        var calls = 0
        var token: String? = "old"
        var ended = 0
        val engine = MockEngine {
            calls++
            if (calls == 1) {
                respondError(HttpStatusCode.Unauthorized)
            } else {
                respond(
                    content = """{"user":{"id":"u1","display_name":"Ana"}}""",
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        }
        val api = client(
            engine,
            token = { token },
            refresh = {
                token = null
                RefreshResult.Kept
            },
            onSessionEnded = { ended++ },
            restore = {
                token = "restored"
                true
            },
        )

        assertEquals("Ana", api.me().displayName)
        assertEquals(2, calls)
        assertEquals("Bearer restored", engine.requestHistory.last().headers[HttpHeaders.Authorization])
        assertEquals(0, ended)
    }

    @Test
    fun `a renewal that finds no session and cannot restore it asks for a login`() = runTest {
        var ended = 0
        var needsLogin = 0
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(
                engine,
                token = { "t" },
                refresh = { RefreshResult.Kept },
                onSessionEnded = { ended++ },
                onNeedsLogin = { needsLogin++ },
            ).me()
        }.exceptionOrNull()

        assertEquals(1, engine.requestHistory.size)
        assertEquals(0, ended)
        assertEquals(1, needsLogin)
        assertEquals("session_missing", (error as ApiException).code)
    }

    @Test
    fun `a network refresh is retryable and keeps the session`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        val error = runCatching {
            client(engine, refresh = { RefreshResult.Network }).me()
        }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("network_error", (error as ApiException).code)
        assertTrue((error as ApiException).network)
    }

    @Test
    fun `a revoked refresh ends the session once`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        var ended = 0
        val api = client(engine, onSessionEnded = { ended++ })

        repeat(2) { runCatching { api.me() } }

        assertEquals(1, ended)
    }

    @Test
    fun `a 401 that survives the refresh ends the session`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        var ended = 0
        val error = runCatching {
            client(engine, refresh = { RefreshResult.Refreshed }, onSessionEnded = { ended++ }).me()
        }.exceptionOrNull()

        assertEquals(1, ended)
        assertEquals("unauthorized", (error as ApiException).code)
    }

    @Test
    fun `a network refresh never ends the session`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        var ended = 0
        runCatching {
            client(engine, refresh = { RefreshResult.Network }, onSessionEnded = { ended++ }).me()
        }

        assertEquals(0, ended)
    }

    @Test
    fun `a new session re-arms the revoked signal`() = runTest {
        val engine = MockEngine { respondError(HttpStatusCode.Unauthorized) }
        var ended = 0
        val api = client(engine, onSessionEnded = { ended++ })

        runCatching { api.me() }
        api.resetSessionState()
        runCatching { api.me() }

        assertEquals(2, ended)
    }

    @Test
    fun `reports a network failure separately from an API error`() = runTest {
        val engine = MockEngine { throw IOException("offline") }
        val error = runCatching { client(engine).instance() }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("network_error", (error as ApiException).code)
        assertTrue(error.network)
    }

    // The three writes that create something need an Idempotency-Key: a tap
    // repeated on a flaky network must not count twice. The header is per call,
    // never reused between different actions.
    @Test
    fun `every creating NotNow write carries an idempotency key`() = runTest {
        val keys = mutableListOf<String>()
        val engine = MockEngine { request ->
            keys += request.headers["Idempotency-Key"] ?: ""
            respond(
                content = """{"task":{"id":"t1","groupId":"g1","title":"Sacar la basura"},
                              "request":{"id":"r1","groupId":"g1","taskId":"t1"}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)
        api.todoCreateTask("g1", TodoCreateTaskBody(title = "Sacar la basura"))
        api.todoComplete("t1")
        api.todoRequest("t1")

        assertEquals(3, keys.size)
        assertTrue(keys.all { it.isNotBlank() })
        assertEquals(3, keys.toSet().size)
    }

    @Test
    fun `the request inbox carries the task, the group and who asks`() = runTest {
        val engine = ok(
            """
            {"requests":[{"id":"r1","groupId":"g1","taskId":"t1","requesterId":"u2",
              "state":"pending","createdAt":"2026-11-28T08:00:00Z","expiresAt":"2026-11-29T08:00:00Z",
              "resolvedAt":null,"taskTitle":"Sacar la basura","groupName":"Casa","requesterName":"Luis"}]}
            """,
        )
        val request = client(engine).todoRequests("incoming").single()
        assertEquals("Sacar la basura", request.taskTitle)
        assertEquals("Casa", request.groupName)
        assertEquals("Luis", request.requesterName)
    }

    // A push tap or a widget shortcut names a group before the list has loaded.
    @Test
    fun `a group is read by id, not only from the list`() = runTest {
        var seenPath = ""
        val engine = MockEngine { request ->
            seenPath = request.url.encodedPath
            respond(
                content = """{"group":{"id":"g7","name":"Casa","kind":"group"},
                              "members":[{"userId":"u1","displayName":"Ana","role":"owner"}]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val group = client(engine).todoGroup("g7")

        assertEquals("/api/v1/todo/groups/g7", seenPath)
        assertEquals("Casa", group.name)
    }

    // The owner's picker: the module's own route, and the name fragment travels
    // encoded so an accent or a space reaches the server as typed.
    @Test
    fun `the member search asks the group route with the name encoded`() = runTest {
        var seenUrl = ""
        val engine = MockEngine { request ->
            seenUrl = request.url.toString()
            respond(
                content = """{"candidates":[{"id":"u2","displayName":"Luis Pérez"}]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val candidate = client(engine).todoCandidates("g1", "Luis Pérez").single()

        assertEquals("/api/v1/todo/groups/g1/member-candidates", java.net.URI(seenUrl).path)
        assertTrue(seenUrl.contains("q=Luis%20P%C3%A9rez"))
        assertEquals("u2", candidate.id)
        assertEquals("Luis Pérez", candidate.displayName)
    }

    // Spec §10: the group's list is filtered by "mine" on the server.
    @Test
    fun `the task list sends the mine filter`() = runTest {
        var seenUrl = ""
        val engine = MockEngine { request ->
            seenUrl = request.url.toString()
            respond(
                content = """{"tasks":[{"id":"t1","groupId":"g1","title":"Sacar la basura"}]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val task = client(engine).todoTasks("g1", mine = true).single()

        assertEquals("Sacar la basura", task.title)
        assertTrue(seenUrl.contains("assignee=me"))
        assertTrue(seenUrl.contains("limit=100"))
    }

    @Test
    fun `without filters the task list asks for the group only`() = runTest {
        var seenUrl = ""
        val engine = MockEngine { request ->
            seenUrl = request.url.toString()
            respond(
                content = """{"tasks":[]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        client(engine).todoTasks("g1")

        assertEquals(false, seenUrl.contains("category="))
        assertEquals(false, seenUrl.contains("assignee="))
        assertEquals(false, seenUrl.contains("planned="))
    }

    // Spec 2026-11-29 §2.4/§6: the "planned" filter travels to the API.
    @Test
    fun `the planned filter asks the server for the tasks with a day`() = runTest {
        var seenUrl = ""
        val engine = MockEngine { request ->
            seenUrl = request.url.toString()
            respond(
                content = """{"tasks":[{"id":"t1","groupId":"g1","title":"Llamar",
                              "plannedOn":"2026-12-03","plannedTime":"18:00"}]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val task = client(engine).todoTasks("g1", planned = true).single()

        assertTrue(seenUrl.contains("planned=1"))
        assertEquals("2026-12-03", task.plannedOn)
        assertEquals("18:00", task.plannedTime)
    }

    // An edited date travels whole: a Kotlin null would be dropped from the
    // body (`explicitNulls = false`), so clearing a date sends an explicit null.
    @Test
    fun `an edit sends the four dates, and a null clears one`() = runTest {
        var seenBody = ""
        val engine = MockEngine { request ->
            seenBody = (request.body as TextContent).text
            respond(
                content = """{"task":{"id":"t1","groupId":"g1","title":"Llamar"}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        client(engine).todoUpdateTask(
            "t1",
            TodoUpdateTaskBody(
                title = "Llamar",
                plannedOn = todoDateField("2026-12-03"),
                plannedTime = todoDateField("18:00"),
                dueOn = todoDateField(""),
                dueTime = todoDateField(null),
            ),
        )

        assertTrue(seenBody.contains("\"planned_on\":\"2026-12-03\""))
        assertTrue(seenBody.contains("\"planned_time\":\"18:00\""))
        assertTrue(seenBody.contains("\"due_on\":null"))
        assertTrue(seenBody.contains("\"due_time\":null"))
        // Power was not touched: it is absent, not null. The retired category
        // never travels either.
        assertEquals(false, seenBody.contains("category_id"))
        assertEquals(false, seenBody.contains("\"power\""))
    }
    @Test
    fun `parses the assistant connections with their modules and access`() = runTest {
        var seenUrl: String? = null
        val engine = MockEngine { request ->
            seenUrl = request.url.toString()
            respond(
                """
                {"grants":[
                  {"client_id":"claude-desktop","client_name":"Claude Desktop",
                   "created_at":"2026-12-01T10:00:00.000Z",
                   "modules":[{"key":"todo","name":"NotNow","access":"read"},
                              {"key":"owe-no","name":"OweNo","access":"read_write"}]},
                  {"client_id":"openai-connector","client_name":"ChatGPT",
                   "created_at":"2026-11-20T09:00:00.000Z","modules":[]}
                ]}
                """,
                HttpStatusCode.OK,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val grants = client(engine).myConnections("es")

        assertEquals(
            "https://example.test/api/v1/me/oauth-grants?locale=es",
            seenUrl,
        )
        assertEquals(listOf("claude-desktop", "openai-connector"), grants.map { it.clientId })
        assertEquals("Claude Desktop", grants[0].clientName)
        assertEquals("2026-12-01T10:00:00.000Z", grants[0].createdAt)
        assertEquals(listOf("todo", "owe-no"), grants[0].modules.map { it.key })
        assertEquals("read_write", grants[0].modules[1].access)
        assertTrue(grants[1].modules.isEmpty())
    }

    @Test
    fun `disconnecting one assistant sends a delete to its grant`() = runTest {
        var seenMethod: HttpMethod? = null
        var seenPath: String? = null
        val engine = MockEngine { request ->
            seenMethod = request.method
            seenPath = request.url.encodedPath
            respond("", HttpStatusCode.NoContent)
        }

        client(engine).revokeConnection("claude-desktop")

        assertEquals(HttpMethod.Delete, seenMethod)
        assertEquals("/api/v1/me/oauth-grants/claude-desktop", seenPath)
    }

    @Test
    fun `parses the installable packages the picker lists`() = runTest {
        val engine = ok(
            """
            {"packages":[
              {"key":"finanzas","name":"Finanzas","version":"0.1.0",
               "description":"Control de gastos","branding":{"color":"emerald","icon":"assets/icon.svg"},
               "valid":true,"reason":null,"installed":true,"state":"active","update_available":false},
              {"key":"broken","name":"Broken","valid":false,"reason":"key_mismatch",
               "installed":false,"state":null,"update_available":false},
              {"key":"new","name":"New","installed":false,"state":null,"update_available":false}
            ]}
            """,
        )
        val packages = client(engine).adminModulePackages()

        assertEquals(3, packages.size)
        val finanzas = packages[0]
        assertEquals("finanzas", finanzas.key)
        assertEquals("Finanzas", finanzas.name)
        assertEquals("0.1.0", finanzas.version)
        assertEquals("Control de gastos", finanzas.description)
        assertEquals("emerald", finanzas.branding.color)
        assertEquals("assets/icon.svg", finanzas.branding.icon)
        assertEquals(true, finanzas.valid)
        assertEquals(null, finanzas.reason)
        assertEquals(true, finanzas.installed)
        assertEquals("active", finanzas.state)
        assertEquals(false, finanzas.updateAvailable)

        assertEquals(false, packages[1].valid)
        assertEquals("key_mismatch", packages[1].reason)
        assertEquals(false, packages[2].installed)
    }

    @Test
    fun `installing, upgrading and activating hit their module routes`() = runTest {
        val engine = MockEngine { request ->
            respond(
                content = """{"module":{"key":"finanzas","name":"Finanzas","state":"active"}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)

        api.adminInstallModule("finanzas")
        api.adminUpgradeModule("finanzas")
        api.adminActivateModule("finanzas")

        assertEquals(3, engine.requestHistory.size)
        assertEquals(
            listOf(
                Triple(HttpMethod.Post, "/api/v1/modules/finanzas/install", "finanzas"),
                Triple(HttpMethod.Post, "/api/v1/modules/finanzas/upgrade", "finanzas"),
                Triple(HttpMethod.Post, "/api/v1/modules/finanzas/activate", "finanzas"),
            ),
            engine.requestHistory.map {
                Triple(it.method, it.url.encodedPath, "finanzas")
            },
        )
    }

    @Test
    fun `the package list is read from the packages route`() = runTest {
        var seenPath = ""
        val engine = MockEngine { request ->
            seenPath = request.url.encodedPath
            respond(
                content = """{"packages":[]}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        assertEquals(emptyList<AdminModulePackageDto>(), client(engine).adminModulePackages())
        assertEquals("/api/v1/modules/packages", seenPath)
    }
}

/** The debug log must never carry a credential: only ids and tokens are redacted. */
class ApiPathRedactionTest {
    private val client = ApiClient(
        "https://example.test",
        MockEngine { respond("{}", HttpStatusCode.OK) },
        { "token" },
        { RefreshResult.Rejected },
        {},
    )

    @Test
    fun `invitation and migration tokens become a placeholder`() {
        assertEquals(
            "/api/v1/invitations/:token/redeem",
            client.redactPath("/api/v1/invitations/027_inv_abcdEFGH123456789012345/redeem"),
        )
        assertEquals(
            "/api/v1/device-transfers/:token/exchange",
            client.redactPath("/api/v1/device-transfers/027_mig_abcdEFGH123456789012345/exchange"),
        )
        assertEquals(
            "/api/v1/join-codes/:token/exchange",
            client.redactPath("/api/v1/join-codes/027_join_abcdEFGH123456789012345/exchange"),
        )
    }

    @Test
    fun `ids become a placeholder and short routes stay readable`() {
        assertEquals(
            "/api/v1/me/device-transfers/:id",
            client.redactPath("/api/v1/me/device-transfers/0fc652bc-e7fd-401e-af76-a0332f71d27b"),
        )
        assertEquals("/api/v1/me", client.redactPath("/api/v1/me"))
    }

    @Test
    fun `a vercel preview gets the protection bypass header and production does not`() = runTest {
        var seen: String? = "unset"
        val engine = MockEngine { request ->
            seen = request.headers["x-vercel-protection-bypass"]
            respond(
                """{"invitation":{"state":"pending","email":null,"name":null,"requires_identity":true}}""",
                HttpStatusCode.OK,
                headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        ApiClient(
            "https://027apps-git-staging-eric-rf.vercel.app",
            engine,
            { null },
            { RefreshResult.Rejected },
            {},
            "bypass-secret",
        ).invitationPreview("027_inv_abcdefghijklmnop")
        assertEquals("bypass-secret", seen)

        // The token is for staging only: a real instance must never receive it.
        ApiClient(
            "https://027apps.ericrf.com",
            engine,
            { null },
            { RefreshResult.Rejected },
            {},
            "bypass-secret",
        ).invitationPreview("027_inv_abcdefghijklmnop")
        assertEquals(null, seen)
    }

    // Regression: the push registrar made its own HTTP call without the
    // bypass, so on a protected preview it never reached the instance and no
    // FCM token was ever registered.
    @Test
    fun `the shared bypass helper answers only for a protected preview`() {
        assertEquals(
            "bypass-secret",
            vercelProtectionBypass("https://027apps-git-staging-eric-rf.vercel.app", "bypass-secret"),
        )
        assertNull(vercelProtectionBypass("https://027apps.ericrf.com", "bypass-secret"))
        assertNull(vercelProtectionBypass("https://027apps-git-staging-eric-rf.vercel.app", ""))
        assertNull(vercelProtectionBypass("not a url", "bypass-secret"))
    }

    @Test
    fun `reveals the document number through its own route`() = runTest {
        val id = "11111111-1111-4111-8111-111111111111"
        var path: String? = null
        var method: HttpMethod? = null
        val engine = MockEngine { request ->
            path = request.url.encodedPath
            method = request.method
            respond(
                content = """{"number":"12345678Z"}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }

        val number = ApiClient(
            "https://example.test",
            engine,
            { "token" },
            { RefreshResult.Rejected },
            {},
        ).documentNumber(id)

        assertEquals("12345678Z", number)
        assertEquals("/api/v1/papers/$id/number", path)
        assertEquals(HttpMethod.Get, method)
    }
}
