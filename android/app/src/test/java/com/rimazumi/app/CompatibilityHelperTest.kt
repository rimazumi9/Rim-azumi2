package com.rimazumi.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CompatibilityHelperTest {

    private val baseUrl = "https://api.rimazumi.example"

    @Test
    fun internalOrigin_matchesAppHostAndLocalAssets() {
        assertTrue(CompatibilityHelper.isInternalOrigin("api.rimazumi.example", baseUrl))
        assertTrue(CompatibilityHelper.isInternalOrigin("appassets.androidplatform.net", ""))
        assertTrue(CompatibilityHelper.isInternalOrigin("appassets.androidplatform.net", baseUrl))
        assertFalse(CompatibilityHelper.isInternalOrigin("evil.example.com", baseUrl))
        assertFalse(CompatibilityHelper.isInternalOrigin(null, baseUrl))
    }

    @Test
    fun oauthHost_recognizesSupportedProviders() {
        assertTrue(CompatibilityHelper.isOAuthHost("accounts.google.com"))
        assertTrue(CompatibilityHelper.isOAuthHost("www.facebook.com"))
        assertTrue(CompatibilityHelper.isOAuthHost("m.facebook.com"))
        assertTrue(CompatibilityHelper.isOAuthHost("x.com"))
        assertTrue(CompatibilityHelper.isOAuthHost("twitter.com"))
        assertFalse(CompatibilityHelper.isOAuthHost("example.org"))
        assertFalse(CompatibilityHelper.isOAuthHost(""))
    }

    @Test
    fun requiredImageReadPermissions_returnsAtLeastOnePermission() {
        val perms = CompatibilityHelper.requiredImageReadPermissions()
        assertTrue(perms.isNotEmpty())
    }

    @Test
    fun requiredImageWritePermissions_isSafeAcrossSdkLevels() {
        val perms = CompatibilityHelper.requiredImageWritePermissions()
        assertTrue(perms.size <= 1)
    }
}
