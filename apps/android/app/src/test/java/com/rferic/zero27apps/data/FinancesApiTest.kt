package com.rferic.zero27apps.data

import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockEngineConfig
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.OutgoingContent
import io.ktor.http.headersOf
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FinancesApiTest {
    private val account = "11111111-1111-4111-8111-111111111111"
    private val bank = "22222222-2222-4222-8222-222222222222"
    private val envelope = "77777777-7777-4777-8777-777777777777"
    private val member = "33333333-3333-4333-8333-333333333333"

    private fun client(engine: MockEngine) = ApiClient(
        "https://example.test",
        engine,
        { "token" },
        { RefreshResult.Rejected },
    )

    private fun jsonOk(body: String) = MockEngine { request ->
        respond(
            content = body,
            status = HttpStatusCode.OK,
            headers = headersOf(HttpHeaders.ContentType, "application/json"),
        )
    }

    /**
     * A server that answers after [millis]. Its dispatcher is the test
     * scheduler, so the delay and Ktor's timeout share virtual time instead of
     * holding the suite for real minutes.
     */
    private fun TestScope.delayedOk(
        millis: Long,
        body: String = """{"format":"pdf","row_count":0,"review_token":"token"}""",
    ) = MockEngine(
        MockEngineConfig().apply {
            dispatcher = StandardTestDispatcher(testScheduler)
            addHandler {
                delay(millis)
                respond(
                    content = body,
                    status = HttpStatusCode.OK,
                    headers = headersOf(HttpHeaders.ContentType, "application/json"),
                )
            }
        },
    )

    @Test
    fun `loads accounts, catalogue and members with their shapes`() = runTest {
        val accountsEngine = MockEngine { request ->
            val body = when (request.url.encodedPath) {
                "/api/v1/finances/accounts" ->
                    """
                    {"accounts":[{"id":"$account","name":"Familia","base_currency":"EUR","role":"owner",
                      "is_member":true,"orphaned":false,"created_by":"u1","archived_at":null,
                      "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z",
                      "bank_accounts":[{"id":"$bank","account_id":"$account","name":"Nómina","institution":"CaixaBank",
                        "kind":"checking","currency":"EUR","iban_last4":"4821","archived_at":null,
                        "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"}]}]}
                    """
                "/api/v1/finances/envelopes" ->
                    """{"envelopes":[{"id":"$envelope","account_id":"$account","name":"Casa","color_slot":"teal"}]}"""
                else -> error("unexpected path ${request.url.encodedPath}")
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val accounts = client(accountsEngine).financesAccounts()
        assertEquals("Familia", accounts.accounts.single().name)
        assertEquals("owner", accounts.accounts.single().effectiveRole)
        assertEquals("4821", accounts.accounts.single().bankAccounts.single().ibanLast4)
        assertEquals("Casa", accounts.envelopes.single().name)
        assertEquals(
            listOf("/api/v1/finances/accounts", "/api/v1/finances/envelopes"),
            accountsEngine.requestHistory.map { it.url.encodedPath },
        )
        assertTrue(accountsEngine.requestHistory.all { it.method == HttpMethod.Get })

        val catalogueEngine = jsonOk(
            """
            {"locale":"es","groups":[{"key":"food","label":"Alimentación","sort_order":1,"color_slot":"amber","icon":"utensils"}],
             "leaves":[{"key":"food.groceries","group_key":"food","direction":"expense","label":"Supermercado","sort_order":1,"icon":"shopping-cart"}],
             "categories":[{"key":"food.groceries","group_key":"food","direction":"expense","label":"Supermercado","sort_order":1,"icon":"shopping-cart"}],
             "attribute_domains":{"nature":["one_off"],"recurring":["yes","no"],"cost_type":["fixed","variable"],
               "beneficiary":["household"],"reimbursable":["yes","no","pending"]}}
            """,
        )
        val catalogue = client(catalogueEngine).financesCatalogue("es")
        assertEquals("Supermercado", catalogue.allLeaves.single().label)
        assertEquals("shopping-cart", catalogue.allLeaves.single().icon)
        assertEquals("amber", catalogue.groups.single().colorSlot)
        assertEquals("utensils", catalogue.groups.single().icon)
        assertEquals("es", catalogueEngine.requestHistory.single().url.parameters["locale"])

        val membersEngine = jsonOk(
            """
            {"members":[{"id":"$member","account_id":"$account","user_id":"$member","role":"owner",
              "state":"active","display_name":"Ana","email":"ana@example.test","joined_at":null,
              "left_at":null,"created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"}]}
            """,
        )
        val members = client(membersEngine).financesMembers(account)
        assertEquals("owner", members.single().role)
        assertEquals("ana@example.test", members.single().email)
    }

    @Test
    fun `extracts a multipart statement and confirms with an Idempotency-Key`() = runTest {
        val reviewBody =
            """
            {"format":"pdf","account_id":"$account","bank_account_id":"$bank",
             "period_start":"2026-11-01","period_end":"2026-11-30","currency":"EUR",
             "rows":[{"row_id":"55555555-5555-4555-8555-555555555555","occurred_on":"2026-11-03",
               "amount_minor":-4250,"direction":"debit","concept":"COMPRA MERCADONA",
               "normalized_concept":"mercadona","normalization_version":1,"category_key":"food.groceries",
               "nature":"one_off","recurring":"no","cost_type":"variable","beneficiary":"household",
               "reimbursable":"no","envelope_id":null,"matched_rule_id":null,"rule_source":"none",
               "confidence":"high","confidence_reasons":["rule_matched"],"identical_in_batch":false,
               "occurrence":2,
               "category_variable":false,"model_estimate":null,"balance_after_minor":null}],
             "row_count":1,"already_imported_count":1,"already_imported_all":false,
             "checksum":{"status":"ok","ok":true,"ack_required":false,
               "opening_balance_minor":1000,"closing_balance_minor":2000,
               "declared":{"opening_balance_minor":1000,"closing_balance_minor":2000,
                 "total_in_minor":null,"total_out_minor":null,"period_start":null,"period_end":null},
               "calculated":{"sum_minor":1000,"in_minor":1000,"out_minor":-4250},
               "checks":[],"continuity":{"checked":0,"mismatches":0,"ok":null},"differences":{}},
             "checksum_ok":true,"checksum_ack_required":false,"profile_detected":false,
             "warnings":[],"dropped_rows":0,"review_token":"token","token_expires_at":"2026-12-15T12:00:00Z"}
            """
        val extractEngine = jsonOk(reviewBody)
        val api = client(extractEngine)
        val review = api.financesExtract(account, bank, "extracto.pdf", "application/pdf", byteArrayOf(1, 2, 3))
        assertEquals("token", review.reviewToken)
        assertEquals(-4250L, review.rows.single().amountMinor)
        assertEquals(2, review.rows.single().occurrence)
        assertEquals(1, review.alreadyImportedCount)
        assertEquals(false, review.alreadyImportedAll)
        val request = extractEngine.requestHistory.single()
        assertEquals(HttpMethod.Post, request.method)
        assertEquals("/api/v1/finances/extract", request.url.encodedPath)
        assertTrue(request.body is OutgoingContent)
        assertTrue(request.body.contentType?.toString().orEmpty().startsWith("multipart/form-data"))

        val confirmEngine = MockEngine { request ->
            val body = Json.parseToJsonElement((request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString())
            val json = body.jsonObject
            assertEquals("token", json["review_token"]?.jsonPrimitive?.content)
            assertEquals("mismatch", json["reason"]?.jsonPrimitive?.content)
            assertEquals("true", json["acknowledge_checksum"]?.jsonPrimitive?.content)
            val row = json["rows"]!!.jsonArray.single().jsonObject
            assertEquals("2", row["occurrence"]?.jsonPrimitive?.content)
            assertEquals("key-123", request.headers["Idempotency-Key"])
            respond(
                content = """{"import_id":"44444444-4444-4444-8444-444444444444","created":1,"skipped":[]}""",
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val confirmApi = client(confirmEngine)
        val response = confirmApi.financesConfirm(
            FinancesConfirmBody(
                reviewToken = "token",
                rows = listOf(
                    FinancesConfirmRowBody(
                        rowId = "55555555-5555-4555-8555-555555555555",
                        occurredOn = "2026-11-03",
                        amountMinor = -4250,
                        concept = "COMPRA MERCADONA",
                        categoryKey = "food.groceries",
                        nature = "one_off",
                        recurring = "no",
                        costType = "variable",
                        beneficiary = "household",
                        reimbursable = "no",
                        occurrence = 2,
                        learnRule = true,
                    ),
                ),
                acknowledgeChecksum = true,
                reason = "mismatch",
            ),
            "key-123",
        )
        assertEquals(1, response.created)
        assertTrue(response.skipped.isEmpty())
    }

    @Test
    fun `extraction waits for the server's five minute budget`() = runTest {
        // Large statements call the provider in parallel chunks and may take
        // up to the server's 300 s maxDuration; the client must wait for that
        // answer or its 504 instead of reporting the instance unreachable at
        // three minutes. Virtual time proves a 310 s answer still lands while
        // ordinary requests keep their shorter timeout.
        val slow = delayedOk(310_000)
        val review = client(slow).financesExtract(account, bank, "extracto.pdf", "application/pdf", byteArrayOf(1))

        assertEquals("token", review.reviewToken)
    }

    @Test
    fun `extraction gives up past its five minute budget plus margin`() = runTest {
        val tooSlow = delayedOk(330_000)
        val error = runCatching {
            client(tooSlow).financesExtract(account, bank, "extracto.pdf", "application/pdf", byteArrayOf(1))
        }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("network_error", (error as ApiException).code)
    }

    @Test
    fun `ordinary requests keep the shorter request timeout`() = runTest {
        val slow = delayedOk(
            35_000,
            """{"user":{"id":"u1","display_name":"Ana","locale":"es","theme":"light","role":"user"}}""",
        )
        val error = runCatching { client(slow).me() }.exceptionOrNull()

        assertTrue(error is ApiException)
        assertEquals("network_error", (error as ApiException).code)
    }

    @Test
    fun `movement filters and report go out as query parameters`() = runTest {
        val engine = jsonOk("""{"movements":[],"total":0}""")
        client(engine).financesMovements(
            accountId = account,
            from = "2026-11-01",
            to = "2026-11-30",
            concept = "mercadona",
            categories = listOf("food.groceries", "vehicle.fuel"),
            nature = "one_off",
            beneficiary = "children",
            envelopeId = envelope,
            limit = 50,
            offset = 10,
        )
        val request = engine.requestHistory.single()
        assertEquals("/api/v1/finances/movements", request.url.encodedPath)
        assertEquals(account, request.url.parameters["account_id"])
        assertEquals("2026-11-01", request.url.parameters["from"])
        assertEquals("mercadona", request.url.parameters["concept"])
        assertEquals("food.groceries,vehicle.fuel", request.url.parameters["category"])
        assertEquals("one_off", request.url.parameters["nature"])
        assertEquals("children", request.url.parameters["beneficiary"])
        assertEquals(envelope, request.url.parameters["envelope_id"])
        assertEquals("50", request.url.parameters["limit"])
        assertEquals("10", request.url.parameters["offset"])

        val reportEngine = jsonOk(
            """
            {"from":"2026-01-01","to":"2026-12-31","group_by":"category","personal_total_minor":1234,
             "groups":[],"category_groups":[{"key":"food","label":"Alimentación","amount_minor":1234,
               "movement_count":1,"leaves":[{"category_key":"food.groceries","label":"Supermercado",
               "amount_minor":1234,"movement_count":1}]}],
             "envelopes":[{"key":null,"label":"No envelope","amount_minor":1234,"movement_count":1}],
             "beneficiaries":[{"key":"household","label":"household","amount_minor":1234,"movement_count":1}],
             "by_cost_type":[{"key":"fixed","amount_minor":1000,"count":1},{"key":"none","amount_minor":234,"count":1}],
             "by_nature":[{"key":"subscription","amount_minor":1234,"count":1}],
             "by_recurring":[{"key":"yes","amount_minor":1234,"count":1}],
             "by_reimbursable":[{"key":"no","amount_minor":1234,"count":1}],
             "monthly_categories":[{"month":"2026-11","total_minor":1234,
               "by_group":[{"key":"food","amount_minor":1234,"count":1}]}],
             "yearly":{"year":2026,"from":"2026-01-01","to":"2026-12-31",
               "envelopes":[{"key":null,"label":"No envelope",
                 "months":[{"month":"2026-12-01","amount_minor":1234,"movement_count":1}],
                 "total_minor":1234,"movement_count":1}]},
             "work":{"total_minor":0,"by_category":[],"by_reimbursable":[]},
             "banca":{"total_minor":0,"by_category":[]},
             "income":{"total_minor":0,"by_category":[]},
             "internal":{"total_minor":0,"by_category":[]},
             "currencies":["EUR"]}
            """,
        )
        val report = client(reportEngine).financesReport(
            from = "2026-01-01",
            to = "2026-12-31",
            concept = "mercadona",
            categories = listOf("food", "vehicle.fuel"),
            nature = "subscription",
            recurring = "yes",
            costType = "fixed",
            beneficiary = "household",
            reimbursable = "no",
            envelopeId = envelope,
            year = 2026,
            groupBy = "category",
            locale = "es",
        )
        assertEquals(1234L, report.personalTotalMinor)
        assertEquals("Alimentación", report.categoryGroups.single().label)
        assertEquals("food.groceries", report.categoryGroups.single().leaves.single().categoryKey)
        assertEquals(listOf("fixed", "none"), report.byCostType.map { it.key })
        assertEquals(1000L, report.byCostType.first().amountMinor)
        assertEquals(1, report.byCostType.first().count)
        assertEquals("subscription", report.byNature.single().key)
        assertEquals("yes", report.byRecurring.single().key)
        assertEquals("no", report.byReimbursable.single().key)
        assertEquals("2026-11", report.monthlyCategories.single().month)
        assertEquals(1234L, report.monthlyCategories.single().totalMinor)
        assertEquals("food", report.monthlyCategories.single().byGroup.single().key)
        assertEquals(1234L, report.monthlyCategories.single().byGroup.single().amountMinor)
        assertEquals(1, report.monthlyCategories.single().byGroup.single().count)
        assertEquals(1234L, report.yearly.envelopes.single().months.single().amountMinor)
        val reportReq = reportEngine.requestHistory.single()
        assertEquals("/api/v1/finances/report", reportReq.url.encodedPath)
        assertEquals("mercadona", reportReq.url.parameters["concept"])
        assertEquals("food,vehicle.fuel", reportReq.url.parameters["categories"])
        assertEquals("subscription", reportReq.url.parameters["nature"])
        assertEquals("yes", reportReq.url.parameters["recurring"])
        assertEquals("fixed", reportReq.url.parameters["cost_type"])
        assertEquals("household", reportReq.url.parameters["beneficiary"])
        assertEquals("no", reportReq.url.parameters["reimbursable"])
        assertEquals(envelope, reportReq.url.parameters["envelope"])
        assertEquals("category", reportReq.url.parameters["group_by"])
        assertEquals("es", reportReq.url.parameters["locale"])
        assertEquals("2026", reportReq.url.parameters["year"])
        assertNull(reportReq.url.parameters["account_id"])
    }

    @Test
    fun `correcting a movement patches classification with an Idempotency-Key`() = runTest {
        val engine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            assertEquals("food.groceries", body["category_key"]?.jsonPrimitive?.content)
            assertEquals("household", body["beneficiary"]?.jsonPrimitive?.content)
            assertEquals("idem-patch", request.headers["Idempotency-Key"])
            respond(
                content =
                    """
                    {"movement":{"id":"44444444-4444-4444-8444-444444444444","import_id":"55555555-5555-4555-8555-555555555555",
                     "account_id":"$account","bank_account_id":"$bank","occurred_on":"2026-11-03",
                     "amount_minor":-4250,"currency":"EUR","concept":"COMPRA MERCADONA",
                     "normalized_concept":"mercadona","category_key":"food.groceries","nature":"one_off",
                     "recurring":"no","cost_type":"variable","beneficiary":"household","reimbursable":"no",
                     "envelope_id":null,"matched_rule_id":null,"occurrence":1,
                     "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-15T10:00:00Z"}}
                    """,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val movement = client(engine).financesCorrectMovement(
            movementId = "44444444-4444-4444-8444-444444444444",
            categoryKey = "food.groceries",
            nature = "one_off",
            recurring = "no",
            costType = "variable",
            beneficiary = "household",
            reimbursable = "no",
            envelopeId = null,
            idempotencyKey = "idem-patch",
        )
        assertEquals("food.groceries", movement.categoryKey)
        val req = engine.requestHistory.single()
        assertEquals(HttpMethod.Patch, req.method)
        assertEquals("/api/v1/finances/movements/44444444-4444-4444-8444-444444444444", req.url.encodedPath)
    }

    @Test
    fun `bulk reclassification posts filters, partial changes and dry-run flag`() = runTest {
        var sort: String? = null
        val engine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            assertEquals(HttpMethod.Post, request.method)
            assertEquals("/api/v1/finances/movements/bulk", request.url.encodedPath)
            assertEquals(account, body["account_id"]?.jsonPrimitive?.content)
            val filters = body["filters"]!!.jsonObject
            assertEquals("2026-11-01", filters["from"]?.jsonPrimitive?.content)
            assertEquals("food.groceries", filters["categories"]!!.jsonArray.single().jsonPrimitive.content)
            assertEquals("one_off", filters["nature"]?.jsonPrimitive?.content)
            assertEquals(envelope, filters["envelope_id"]?.jsonPrimitive?.content)
            val changes = body["changes"]!!.jsonObject
            assertEquals("home.goods", changes["category_key"]?.jsonPrimitive?.content)
            assertEquals("household", changes["beneficiary"]?.jsonPrimitive?.content)
            assertEquals("null", changes["envelope_id"].toString())
            sort = body["dry_run"]?.jsonPrimitive?.content
            respond(
                content =
                    """
                    {"dry_run":true,"matched_count":2,"updated_count":0,"rule_updated":false,
                     "distinct_concepts":1,"learn_rule_possible":true,"truncated":false,
                     "sample":[{"id":"44444444-4444-4444-8444-444444444444","occurred_on":"2026-11-03",
                       "concept":"COMPRA MERCADONA","amount_minor":-4250,"currency":"EUR",
                       "category_key":"food.groceries","normalized_concept":"mercadona"}]}
                    """,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val result = client(engine).financesBulkMovements(
            accountId = account,
            from = "2026-11-01",
            to = "2026-11-30",
            categories = listOf("food.groceries"),
            nature = "one_off",
            envelopeId = envelope,
            changes = FinancesBulkChanges(
                categoryKey = "home.goods",
                beneficiary = "household",
                clearEnvelope = true,
            ),
            dryRun = true,
        )
        assertEquals(2, result.matchedCount)
        assertEquals(1, result.distinctConcepts)
        assertEquals(true, result.learnRulePossible)
        assertEquals(-4250L, result.sample.single().amountMinor)
        assertEquals("true", sort)
    }

    @Test
    fun `bank and group filters travel on movements, report, budgets, recurring and bulk`() = runTest {
        val engine = MockEngine { request ->
            val path = request.url.encodedPath
            val body = when (path) {
                "/api/v1/finances/movements" -> """{"movements":[],"total":0}"""
                "/api/v1/finances/report" -> """{"from":"2026-01-01","to":"2026-12-31","group_by":"category"}"""
                "/api/v1/finances/budgets" ->
                    """{"account_id":"$account","currency":"EUR","month":"2026-12","budgets":[]}"""
                "/api/v1/finances/recurring" ->
                    """{"account_id":"$account","currency":"EUR","monthly_total_minor":0,"annual_total_minor":0,"series":[]}"""
                "/api/v1/finances/movements/bulk" ->
                    """{"dry_run":true,"matched_count":0,"updated_count":0,"rule_updated":false,"distinct_concepts":0,"learn_rule_possible":false,"truncated":false,"sample":[]}"""
                else -> "{}"
            }
            respond(
                content = body,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val api = client(engine)
        api.financesMovements(accountId = account, bankAccountId = bank)
        api.financesReport(
            from = "2026-01-01",
            to = "2026-12-31",
            accountId = account,
            bankAccountId = bank,
        )
        api.financesBudgets(account, "2026-12", bank)
        api.financesRecurring(account, includeMuted = false, bankAccountId = bank)
        api.financesBulkMovements(
            accountId = account,
            bankAccountId = bank,
            changes = FinancesBulkChanges(categoryKey = "home.goods"),
            dryRun = true,
        )
        val history = engine.requestHistory
        assertEquals("/api/v1/finances/movements", history[0].url.encodedPath)
        assertEquals(bank, history[0].url.parameters["bank_account_id"])
        assertEquals(account, history[0].url.parameters["account_id"])
        assertEquals("/api/v1/finances/report", history[1].url.encodedPath)
        assertEquals(account, history[1].url.parameters["account_id"])
        assertEquals(bank, history[1].url.parameters["bank_account_id"])
        assertEquals("/api/v1/finances/budgets", history[2].url.encodedPath)
        assertEquals(bank, history[2].url.parameters["bank_account_id"])
        assertEquals("/api/v1/finances/recurring", history[3].url.encodedPath)
        assertEquals(bank, history[3].url.parameters["bank_account_id"])
        val bulkBody = Json.parseToJsonElement(
            (history[4].body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
        ).jsonObject
        val filters = bulkBody["filters"]!!.jsonObject
        assertEquals(bank, filters["bank_account_id"]?.jsonPrimitive?.content)
    }

    @Test
    fun `creates a shared account and adds a bank account with Idempotency-Key`() = runTest {
        val createEngine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            assertEquals("Familia", body["name"]?.jsonPrimitive?.content)
            assertEquals("EUR", body["base_currency"]?.jsonPrimitive?.content)
            assertTrue(request.headers["Idempotency-Key"]?.isNotBlank() == true)
            respond(
                content =
                    """
                    {"account":{"id":"$account","name":"Familia","base_currency":"EUR","role":"owner",
                     "is_member":true,"orphaned":false,"created_by":"u1","archived_at":null,
                     "created_at":"2026-12-15T10:00:00Z","updated_at":"2026-12-15T10:00:00Z","bank_accounts":[]}}
                    """,
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val created = client(createEngine).financesCreateAccount(" Familia ", "eur")
        assertEquals(account, created.id)
        assertEquals("Familia", created.name)
        assertEquals("owner", created.effectiveRole)
        val createReq = createEngine.requestHistory.single()
        assertEquals(HttpMethod.Post, createReq.method)
        assertEquals("/api/v1/finances/accounts", createReq.url.encodedPath)

        val bankEngine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            assertEquals("Nómina", body["name"]?.jsonPrimitive?.content)
            assertEquals("savings", body["kind"]?.jsonPrimitive?.content)
            assertEquals("CaixaBank", body["institution"]?.jsonPrimitive?.content)
            assertEquals("4821", body["iban_last4"]?.jsonPrimitive?.content)
            assertEquals("EUR", body["currency"]?.jsonPrimitive?.content)
            assertTrue(request.headers["Idempotency-Key"]?.isNotBlank() == true)
            respond(
                content =
                    """
                    {"bank_account":{"id":"$bank","account_id":"$account","name":"Nómina","institution":"CaixaBank",
                     "kind":"savings","currency":"EUR","iban_last4":"4821","archived_at":null,
                     "created_at":"2026-12-15T10:00:00Z","updated_at":"2026-12-15T10:00:00Z"}}
                    """,
                status = HttpStatusCode.Created,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val bankAccount = client(bankEngine).financesAddBankAccount(
            accountId = account,
            name = " Nómina ",
            institution = "CaixaBank",
            kind = "savings",
            currency = "eur",
            ibanLast4 = "4821",
        )
        assertEquals(bank, bankAccount.id)
        assertEquals("4821", bankAccount.ibanLast4)
        val bankReq = bankEngine.requestHistory.single()
        assertEquals(HttpMethod.Post, bankReq.method)
        assertEquals("/api/v1/finances/accounts/$account/bank-accounts", bankReq.url.encodedPath)
    }

    @Test
    fun `adds a bank account with the default checking kind still sends kind`() = runTest {
        val engine = jsonOk(
            """
            {"bank_account":{"id":"$bank","account_id":"$account","name":"Nómina","kind":"checking",
             "currency":"EUR","created_at":"2026-12-15T10:00:00Z","updated_at":"2026-12-15T10:00:00Z"}}
            """,
        )
        val bankAccount = client(engine).financesAddBankAccount(account, "Nómina")
        assertEquals(bank, bankAccount.id)
        assertEquals("checking", bankAccount.kind)
        val body = Json.parseToJsonElement(
            (engine.requestHistory.single().body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
        ).jsonObject
        assertEquals("Nómina", body["name"]?.jsonPrimitive?.content)
        assertEquals("checking", body["kind"]?.jsonPrimitive?.content)
        assertNull(body["institution"])
        assertNull(body["currency"])
        assertNull(body["iban_last4"])
    }

    @Test
    fun `adds a bank account with only the required fields and omits nulls`() = runTest {
        val engine = jsonOk(
            """
            {"bank_account":{"id":"$bank","account_id":"$account","name":"Efectivo","kind":"cash",
             "currency":"EUR","created_at":"2026-12-15T10:00:00Z","updated_at":"2026-12-15T10:00:00Z"}}
            """,
        )
        val bankAccount = client(engine).financesAddBankAccount(account, "Efectivo", kind = "cash")
        assertEquals("Efectivo", bankAccount.name)
        val body = Json.parseToJsonElement(
            (engine.requestHistory.single().body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
        ).jsonObject
        assertEquals("Efectivo", body["name"]?.jsonPrimitive?.content)
        assertEquals("cash", body["kind"]?.jsonPrimitive?.content)
        assertNull(body["institution"])
        assertNull(body["iban_last4"])
        assertNull(body["currency"])
    }

    @Test
    fun `turns one bank account's missing-statement reminder off with a PATCH`() = runTest {
        val engine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            assertEquals("false", body["statement_reminder_enabled"]?.jsonPrimitive?.content)
            assertEquals(HttpMethod.Patch, request.method)
            assertEquals(
                "/api/v1/finances/accounts/$account/bank-accounts/$bank",
                request.url.encodedPath,
            )
            respond(
                content =
                    """
                    {"bank_account":{"id":"$bank","account_id":"$account","name":"Nómina","kind":"checking",
                     "currency":"EUR","statement_reminder_enabled":false,
                     "created_at":"2026-12-15T10:00:00Z","updated_at":"2026-12-15T10:00:00Z"}}
                    """,
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val updated = client(engine).financesSetBankAccountReminder(account, bank, false)
        assertEquals(false, updated.statementReminderEnabled)
        val req = engine.requestHistory.single()
        assertEquals(HttpMethod.Patch, req.method)
        assertEquals("/api/v1/finances/accounts/$account/bank-accounts/$bank", req.url.encodedPath)
    }

    @Test
    fun `loads the enabled currencies and default for the account form`() = runTest {
        val engine = jsonOk(
            """
            {"default":"EUR","currencies":[{"code":"EUR","enabled":true,"isDefault":true},
             {"code":"USD","enabled":false,"isDefault":false}]}
            """,
        )
        val currencies = client(engine).currencies()
        assertEquals("EUR", currencies.default)
        assertEquals(listOf("EUR", "USD"), currencies.currencies.map { it.code })
        assertTrue(currencies.currencies.first().isDefault)
        assertTrue(!currencies.currencies.last().enabled)
        val req = engine.requestHistory.single()
        assertEquals(HttpMethod.Get, req.method)
        assertEquals("/api/v1/currencies", req.url.encodedPath)
    }

    @Test
    fun `clears a group's imported data with the exact confirmation and idempotency key`() = runTest {
        val engine = MockEngine { request ->
            val body = Json.parseToJsonElement(
                (request.body as OutgoingContent.ByteArrayContent).bytes().decodeToString(),
            ).jsonObject
            assertEquals("Familia", body["confirm_name"]?.jsonPrimitive?.content)
            assertTrue(request.headers["Idempotency-Key"]?.isNotBlank() == true)
            assertTrue(request.url.encodedPath == "/api/v1/finances/accounts/$account/reset")
            assertTrue(request.method == HttpMethod.Post)
            respond(
                content = """{"account_id":"$account","deleted":{"movements":38,"imports":3}}""",
                status = HttpStatusCode.OK,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val result = client(engine).financesResetAccount(account, " Familia ")
        assertEquals(account, result.accountId)
        assertEquals(38, result.deleted.movements)
        assertEquals(3, result.deleted.imports)
    }

    @Test
    fun `error envelopes expose details reason for Finances errors`() = runTest {
        val engine = MockEngine {
            respond(
                content = """{"error":{"code":"conflict","message":"State conflict","request_id":"req",
                  "details":{"reason":"review_expired"}}}""",
                status = HttpStatusCode.Conflict,
                headers = headersOf(HttpHeaders.ContentType, "application/json"),
            )
        }
        val error = runCatching { client(engine).financesMembers(account) }.exceptionOrNull()
        assertTrue(error is ApiException)
        val api = error as ApiException
        assertEquals("conflict", api.code)
        assertEquals("review_expired", api.reason)
        assertNull(api.detailsCode)
    }

    @Test
    fun `no-envelope filter uses no_envelope on movements and bulk and envelope none on reports`() = runTest {
        val engine = jsonOk("""{"movements":[],"total":0}""")
        client(engine).financesMovements(accountId = account, noEnvelope = true)
        val request = engine.requestHistory.single()
        assertEquals("true", request.url.parameters["no_envelope"])
        assertNull(request.url.parameters["envelope_id"])

        val reportEngine = jsonOk(
            """{"from":"2026-01-01","to":"2026-12-31","group_by":"category"}""",
        )
        client(reportEngine).financesReport(
            from = "2026-01-01",
            to = "2026-12-31",
            envelopeId = "none",
        )
        assertEquals("none", reportEngine.requestHistory.single().url.parameters["envelope"])

        val bulkEngine = jsonOk(
            """{"dry_run":true,"matched_count":0,"updated_count":0,"rule_updated":false,
               "distinct_concepts":0,"learn_rule_possible":false,"truncated":false,"sample":[]}""",
        )
        client(bulkEngine).financesBulkMovements(
            accountId = account,
            noEnvelope = true,
            changes = FinancesBulkChanges(categoryKey = "home.goods"),
            dryRun = true,
        )
        val body = Json.parseToJsonElement(
            (bulkEngine.requestHistory.single().body as OutgoingContent.ByteArrayContent)
                .bytes()
                .decodeToString(),
        ).jsonObject
        assertEquals("true", body["filters"]!!.jsonObject["no_envelope"]!!.jsonPrimitive.content)
    }
}
