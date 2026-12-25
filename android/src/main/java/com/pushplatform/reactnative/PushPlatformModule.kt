package com.pushplatform.reactnative

import android.Manifest
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import com.facebook.react.modules.core.DeviceEventManagerModule
import android.os.Bundle
import com.facebook.react.bridge.LifecycleEventListener
import com.pushplatform.sdk.Environment
import com.pushplatform.sdk.PushPlatform
import com.pushplatform.sdk.PushPlatformDelegate
import com.pushplatform.sdk.core.UserManager
import com.pushplatform.sdk.models.SdkError
import com.pushplatform.sdk.NotificationDisplay
import com.pushplatform.sdk.notifications.ParsedNotification
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class PushPlatformModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), PushPlatformDelegate, LifecycleEventListener {

    private val eventLock = Any()
    private val observedEvents = mutableSetOf<String>()
    private val pendingEvents = mutableMapOf<String, MutableList<WritableMap?>>()
    private val pushPlatform = PushPlatform.getInstance()
    private val pendingDisplays = ConcurrentHashMap<String, NotificationDisplay>()
    @Volatile private var willDisplayObserved = false
    private var permissionPromise: Promise? = null
    private val permissionRequestCode = 1001
    private val permissionListener = PermissionListener { requestCode, _, grantResults ->
        if (requestCode != permissionRequestCode) {
            false
        } else {
            pushPlatform.onRequestPermissionsResult(requestCode, grantResults)
            permissionPromise?.resolve(
                grantResults.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED
            )
            permissionPromise = null
            true
        }
    }

    private val notificationIntents = object : BaseActivityEventListener() {
        override fun onNewIntent(intent: Intent) {
            if (pushPlatform.handleNotificationIntent(intent)) {
                reactApplicationContext.currentActivity?.intent = intent
            }
        }
    }

    init {
        pushPlatform.delegate = this
        reactContext.addLifecycleEventListener(this)
        reactContext.addActivityEventListener(notificationIntents)
    }

    override fun getConstants(): MutableMap<String, Any> = mutableMapOf("serverURL" to pushPlatform.getServerURL())

    override fun getName(): String {
        return "PushPlatformBridge"
    }

    override fun onHostResume() {
        val activity = reactApplicationContext.currentActivity ?: return
        val intent = activity.intent ?: return
        if (pushPlatform.handleNotificationIntent(intent)) return
        if (intent.getBooleanExtra(OPENED_EMITTED, false)) return
        if (!intent.hasExtra("event_id") && !intent.hasExtra("call_id") && !intent.hasExtra(NOTIFICATION_ID)) return

        val extras: Bundle? = intent.extras
        val data = Arguments.createMap()
        extras?.keySet()?.forEach { key ->
            if (key != "event_id" && key != "call_id" && key != NOTIFICATION_ID) {
                val value = extras.get(key)
                if (value is String) data.putString(key, value)
            }
        }
        val notification = Arguments.createMap().apply {
            putString("id", extras?.getString("event_id") ?: extras?.getString("call_id") ?: "android-notification")
            extras?.getString("call_id")?.let { putString("callId", it) }
            extras?.getString(NOTIFICATION_ID)?.let { putString("notificationId", it) }
            putMap("data", data)
        }
        val event = Arguments.createMap().apply {
            putMap("notification", notification)
            putBoolean("foreground", false)
            putBoolean("userInteraction", true)
        }
        sendEvent("onNotificationOpened", event)
        intent.putExtra(OPENED_EMITTED, true)
    }

    override fun onHostPause() = Unit

    override fun onHostDestroy() = Unit

    @ReactMethod
    fun initialize(config: ReadableMap, promise: Promise) {
        try {
            val applicationId = config.getString("applicationId")
                ?: return promise.reject("INVALID_CONFIG", "applicationId is required")
            val environment = if (config.hasKey("environment") && !config.isNull("environment")) {
                when (config.getString("environment")?.lowercase()) {
                    "development" -> Environment.DEVELOPMENT
                    "production" -> Environment.PRODUCTION
                    else -> return promise.reject("INVALID_ENVIRONMENT", "Invalid environment value")
                }
            } else null
            val url = if (config.hasKey("url") && !config.isNull("url")) config.getString("url") else null
            val debugMode = if (config.hasKey("debugMode")) config.getBoolean("debugMode") else false
            val foregroundBannerFallback = if (config.hasKey("foregroundBannerFallback") && !config.isNull("foregroundBannerFallback")) {
                config.getDouble("foregroundBannerFallback")
            } else 0.0
            if (!foregroundBannerFallback.isFinite() || foregroundBannerFallback < 0) {
                return promise.reject("INVALID_CONFIG", "foregroundBannerFallback must be a non-negative number of seconds")
            }

            pushPlatform.setDiagnosticWrapper("rn_android", "2.0.6")
            pushPlatform.initialize(
                reactApplicationContext,
                PushPlatform.InitializeOptions(applicationId, url, environment, debugMode, foregroundBannerFallback),
                completion = { result ->
                    result.fold(
                        onSuccess = { installationId ->
                            val response = Arguments.createMap().apply {
                                putString("installationId", installationId)
                                putString("platform", "android")
                            }
                            promise.resolve(response)
                        },
                        onFailure = { error ->
                            val code = (error as? SdkError)?.let(::errorCode) ?: "INITIALIZATION_FAILED"
                            promise.reject(code, error.message, error)
                        }
                    )
                }
            )
        } catch (e: Exception) {
            promise.reject("INITIALIZATION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun login(userId: String, userData: ReadableMap?, promise: Promise) {
        val metadata = userData?.toHashMap()
        pushPlatform.login(userId, metadata) { result ->
            when (result) {
                is UserManager.Result.Success -> promise.resolve(null)
                is UserManager.Result.Failure -> {
                    promise.reject(
                        errorCode(result.error),
                        result.error.message,
                        result.error
                    )
                }
            }
        }
    }

    @ReactMethod
    fun logout(promise: Promise) {
        pushPlatform.logout { result ->
            when (result) {
                is UserManager.Result.Success -> promise.resolve(null)
                is UserManager.Result.Failure -> {
                    promise.reject(
                        errorCode(result.error),
                        result.error.message,
                        result.error
                    )
                }
            }
        }
    }

    @ReactMethod
    fun getInstallationId(promise: Promise) {
        val installationId = pushPlatform.getInstallationId()
        if (installationId != null) {
            promise.resolve(installationId)
        } else {
            promise.reject("NOT_INITIALIZED", "SDK not initialized")
        }
    }

    @ReactMethod
    fun requestPermissions(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || pushPlatform.hasNotificationPermission()) {
            promise.resolve(true)
            return
        }

        val activity = reactApplicationContext.currentActivity as? PermissionAwareActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "A foreground activity is required to request notification permission")
            return
        }
        if (permissionPromise != null) {
            promise.reject("PERMISSION_IN_PROGRESS", "A notification permission request is already in progress")
            return
        }

        permissionPromise = promise
        activity.requestPermissions(
            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
            permissionRequestCode,
            permissionListener
        )
    }

    @ReactMethod
    fun getPermissionStatus(promise: Promise) {
        val status = when {
            pushPlatform.hasNotificationPermission() -> "granted"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                reactApplicationContext.currentActivity?.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) == true -> "denied"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> "not-determined"
            else -> "denied"
        }
        promise.resolve(status)
    }

    @ReactMethod
    fun getDeviceToken(promise: Promise) {
        promise.resolve(pushPlatform.getDeviceToken())
    }

    @ReactMethod
    fun setNotificationWillDisplayObserved(observed: Boolean) {
        willDisplayObserved = observed
    }

    @ReactMethod
    fun completeNotificationDisplay(displayId: String, prevented: Boolean) {
        val event = pendingDisplays.remove(displayId) ?: return
        if (prevented) event.preventDefault()
        event.finish()
    }

    private fun errorCode(error: SdkError): String {
        return when (error) {
            is SdkError.NotConfigured -> "NOT_CONFIGURED"
            is SdkError.NetworkError -> "NETWORK_ERROR"
            is SdkError.ApiError -> "API_ERROR"
            is SdkError.InvalidToken -> "INVALID_TOKEN"
            is SdkError.MaxRetriesExceeded -> "MAX_RETRIES_EXCEEDED"
            is SdkError.StorageError -> "STORAGE_ERROR"
        }
    }

    private fun serializeNotification(notification: ParsedNotification): WritableMap {
        return Arguments.createMap().apply {
            notification.title?.let { putString("title", it) }
            notification.body?.let { putString("body", it) }
            notification.eventId?.let { putString("id", it) }
            notification.callId?.let { putString("callId", it) }
            notification.notificationId?.let { putString("notificationId", it) }

            val dataMap = Arguments.createMap()
            notification.customData.forEach { (key, value) ->
                dataMap.putString(key, value)
            }
            putMap("data", dataMap)
        }
    }

    @ReactMethod
    fun setEventObserved(eventName: String, observed: Boolean) {
        val events = synchronized(eventLock) {
            if (!observed) { observedEvents.remove(eventName); return }
            observedEvents.add(eventName)
            pendingEvents.remove(eventName).orEmpty().toList()
        }
        events.forEach { emitNativeEvent(eventName, it) }
    }

    private fun emitNativeEvent(eventName: String, params: WritableMap?) {
        reactApplicationContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(eventName, params)
    }

    private fun sendEvent(eventName: String, params: WritableMap?) {
        val ready = synchronized(eventLock) {
            if (eventName == "onNotificationWillDisplay" || eventName in observedEvents) true
            else {
                val pending = pendingEvents.getOrPut(eventName) { mutableListOf() }
                if (pending.size >= 100) pending.removeAt(0)
                pending.add(params)
                false
            }
        }
        if (ready) emitNativeEvent(eventName, params)
    }

    // MARK: - PushPlatformDelegate

    override fun didInitialize(installationId: String) {
        // Already handled in initialize() method
    }

    override fun didUpdateFcmToken() {
        val body = Arguments.createMap().apply {
            putBoolean("success", true)
            putString("type", "fcm")
            pushPlatform.getInstallationId()?.let { putString("installationId", it) }
            pushPlatform.getDeviceToken()?.let { putString("token", it) }
        }
        sendEvent("onRegistrationUpdated", body)
    }

    override fun didUpdateDeviceToken(token: String) {
        // getDeviceToken exposes OS tokens. didUpdateFcmToken reports backend acceptance.
    }

    override fun notificationWillDisplay(event: NotificationDisplay) {
        if (!willDisplayObserved) return
        val displayId = UUID.randomUUID().toString()
        pendingDisplays[displayId] = event
        event.deferDecision()
        val body = Arguments.createMap().apply {
            putString("id", displayId)
            putMap("notification", serializeNotification(event.notification))
        }
        sendEvent("onNotificationWillDisplay", body)
    }

    override fun didOpenNotification(notification: ParsedNotification) {
        val body = Arguments.createMap().apply {
            putMap("notification", serializeNotification(notification))
            putBoolean("foreground", false)
            putBoolean("userInteraction", true)
        }
        sendEvent("onNotificationOpened", body)
        // The tap intent is still the activity's; onHostResume must not emit it again.
        reactApplicationContext.currentActivity?.intent?.putExtra(OPENED_EMITTED, true)
    }

    override fun didFailToRegisterFcmToken(error: SdkError) {
        val errorMap = Arguments.createMap().apply {
            putString("code", errorCode(error))
            putString("message", error.message ?: "Unknown error")
        }
        val body = Arguments.createMap().apply {
            putBoolean("success", false)
            putMap("error", errorMap)
        }
        sendEvent("onRegistrationUpdated", body)
    }

    override fun didReceiveNotification(notification: ParsedNotification, isInForeground: Boolean) {
        val body = Arguments.createMap().apply {
            putMap("notification", serializeNotification(notification))
            putBoolean("foreground", isInForeground)
        }
        sendEvent("onNotificationReceived", body)
    }

    override fun onNotificationPermissionResult(granted: Boolean) {
        // Not exposed to JS per ADR-0014 - permission checks handled by native SDK
    }

    private companion object {
        const val OPENED_EMITTED = "com.pushplatform.opened_emitted"
        const val NOTIFICATION_ID = "notification_id"
    }
}
