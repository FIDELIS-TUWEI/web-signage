package expo.modules.pulsekiosk

import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.Debug
import android.os.SystemClock
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PulseKioskModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val dpm: DevicePolicyManager
    get() = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

  private val activityManager: ActivityManager
    get() = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager

  private val admin: ComponentName
    get() = ComponentName(context, PulseDeviceAdminReceiver::class.java)

  private fun isOwner(): Boolean = dpm.isDeviceOwnerApp(context.packageName)

  override fun definition() = ModuleDefinition {
    Name("PulseKiosk")

    // Install the crash → relaunch handler as soon as the module loads.
    OnCreate {
      appContext.reactContext?.let { CrashRestart.install(it) }
    }

    Function("isDeviceOwner") {
      isOwner()
    }

    Function("isKioskActive") {
      activityManager.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
    }

    /** Pin the app (lock task). Without device owner Android shows a "screen pinned" prompt instead. */
    AsyncFunction("startKiosk") {
      val activity = appContext.throwingActivity
      if (isOwner()) {
        dpm.setLockTaskPackages(admin, arrayOf(context.packageName))
        // Keep the panel awake and the status bar out of reach while pinned.
        dpm.setStatusBarDisabled(admin, true)
        dpm.setKeyguardDisabled(admin, true)
      }
      activity.runOnUiThread { activity.startLockTask() }
      true
    }

    /** Maintenance: leave kiosk so a technician can reach Android settings. */
    AsyncFunction("stopKiosk") {
      val activity = appContext.throwingActivity
      if (isOwner()) {
        dpm.setStatusBarDisabled(admin, false)
        dpm.setKeyguardDisabled(admin, false)
      }
      activity.runOnUiThread {
        try {
          activity.stopLockTask()
        } catch (_: Exception) {
          // Not in lock task — nothing to do.
        }
      }
      if (isOwner()) dpm.setLockTaskPackages(admin, arrayOf())
      true
    }

    /** Give up device-owner status (needed before the app can be uninstalled). */
    AsyncFunction("clearDeviceOwner") {
      if (isOwner()) {
        dpm.setLockTaskPackages(admin, arrayOf())
        dpm.clearDeviceOwnerApp(context.packageName)
      }
      true
    }

    Function("getMemoryInfo") {
      val info = ActivityManager.MemoryInfo()
      activityManager.getMemoryInfo(info)
      val pss = Debug.MemoryInfo()
      Debug.getMemoryInfo(pss)
      mapOf(
        "totalMb" to info.totalMem / 1_048_576.0,
        "availMb" to info.availMem / 1_048_576.0,
        "lowMemory" to info.lowMemory,
        "appPssMb" to pss.totalPss / 1024.0,
        "jsHeapLimitMb" to Runtime.getRuntime().maxMemory() / 1_048_576.0
      )
    }

    Function("getDeviceUptimeSec") {
      SystemClock.elapsedRealtime() / 1000.0
    }

    // ── Sideload self-update (no-ops in Play builds: canSelfUpdate() is false there) ──

    Function("canSelfUpdate") {
      ApkInstaller.canSelfUpdate(context)
    }

    AsyncFunction("sha256File") { uri: String ->
      ApkInstaller.sha256(uri)
    }

    AsyncFunction("installApk") { uri: String ->
      if (!ApkInstaller.canSelfUpdate(context)) {
        throw IllegalStateException("Self-update is disabled in this build")
      }
      ApkInstaller.install(context, uri)
    }

    Function("getLastInstallStatus") {
      ApkInstaller.lastStatus(context)
    }

    /** Remote "reload app". */
    AsyncFunction("restartApp") {
      Restarter.restartNow(context)
    }
  }
}
