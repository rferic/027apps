package com.rferic.zero27apps.data

import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Test

class NetworkEnginesTest {
    @Test
    fun `production engines ping idle HTTP-2 connections every 15 seconds`() {
        val client = OkHttpClient.Builder().keepalivePings().build()

        assertEquals(15_000, client.pingIntervalMillis)
    }

    @Test
    fun `the shared keepalive engine builds with the OkHttp factory`() {
        val engine = keepaliveOkHttpEngine()

        engine.close()
    }
}
