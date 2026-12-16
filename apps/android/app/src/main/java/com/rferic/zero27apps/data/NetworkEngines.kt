package com.rferic.zero27apps.data

import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient

/**
 * How often every production OkHttp engine pings an idle HTTP/2 connection.
 * Long AI extraction answers leave the connection with no bytes for over a
 * minute, which NAT, carrier firewalls and reverse proxies drop as idle even
 * while the server is still working on the request.
 */
internal const val KEEPALIVE_PING_INTERVAL_SECONDS = 15L

/**
 * Enables HTTP/2 keepalive pings on an OkHttp builder. OkHttp ignores this on
 * HTTP/1.1, and TLS, certificates, timeouts and every other default stay as
 * the engine configured them.
 */
internal fun OkHttpClient.Builder.keepalivePings(): OkHttpClient.Builder =
    pingInterval(KEEPALIVE_PING_INTERVAL_SECONDS, TimeUnit.SECONDS)

/**
 * The engine every production [ApiClient] uses: Ktor's OkHttp engine with
 * keepalive pings so a long wait for an AI answer does not look idle on the
 * network. Tests keep using Ktor's MockEngine.
 */
internal fun keepaliveOkHttpEngine(): HttpClientEngine =
    OkHttp.create {
        config { keepalivePings() }
    }
