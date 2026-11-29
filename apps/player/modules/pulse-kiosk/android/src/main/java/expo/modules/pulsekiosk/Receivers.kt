package expo.modules.pulsekiosk

import android.app.admin.DeviceAdminReceiver
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Backup auto-start: launches the player after power-on and after the app
 * itself is updated. (As the HOME launcher it normally starts anyway.)
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      "android.intent.action.QUICKBOOT_POWERON",
      Intent.ACTION_MY_PACKAGE_REPLACED -> {
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
          context.startActivity(launch)
        } catch (_: Exception) {
          // Some ROMs block background starts; the HOME launcher role covers boot there.
        }
      }
    }
  }
}

/** Device-admin component used to provision the app as device owner (kiosk). */
class PulseDeviceAdminReceiver : DeviceAdminReceiver()
